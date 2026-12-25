import time
from contextlib import asynccontextmanager
from uuid import NAMESPACE_URL, UUID, uuid5

from fastapi import (
    BackgroundTasks,
    Depends,
    FastAPI,
    File,
    Form,
    Header,
    HTTPException,
    UploadFile,
    status,
)
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.agents.drafter import generate_draft as run_generate_draft
from app.agents.drafter import revise_draft as run_revise_draft
from app.agents.intake import run_intake_turn
from app.agents.memory import (
    normalize_tags,
    reembed_note_background,
    run_memory_router_background,
)
from app.agents.recap import generate_audio_recap, get_recap_cache_path
from app.auth import create_access_token, get_current_user_id
from app.config import get_settings
from app.db import get_db
from app.models import Book, BookMemory, DraftVersion, User, UserMemory
from app.schemas import (
    BookMemoryOut,
    BookMemoryPatch,
    BookOut,
    BookPatch,
    BootstrapResponse,
    DevLoginRequest,
    DevLoginResponse,
    DraftVersionOut,
    GenerateDraftRequest,
    IntakeTurnResponse,
    RecapResponse,
    ReviseDraftRequest,
    UserMemoryOut,
)
from app.services.sarvam import transcribe_audio
from app.tracing import init_tracing, set_span_attributes, start_span

settings = get_settings()


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_tracing()
    yield


app = FastAPI(
    title="Theia API",
    description="Voice-first reading companion and grounded book review studio.",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok", "service": settings.otel_service_name, "env": settings.app_env}


def _parse_optional_uuid(raw: str | None) -> UUID | None:
    if not raw or not raw.strip():
        return None
    try:
        return UUID(raw.strip())
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Invalid UUID header value: {raw}",
        ) from exc


@app.post("/v1/auth/dev-login", response_model=DevLoginResponse)
async def dev_login(
    body: DevLoginRequest,
    db: AsyncSession = Depends(get_db),
):
    """Development-only login returning an HS256 Bearer JWT with `sub = <user_uuid>`."""
    current_settings = get_settings()
    if current_settings.app_env != "development":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="dev-login is only enabled when APP_ENV=development",
        )

    normalized_email = body.email.strip().lower()
    user = (
        await db.execute(select(User).where(User.email == normalized_email))
    ).scalar_one_or_none()
    if user is None:
        user = User(
            id=uuid5(NAMESPACE_URL, f"theia-dev:{normalized_email}"),
            email=normalized_email,
        )
        db.add(user)
        await db.commit()
        await db.refresh(user)

    token = create_access_token(user.id)
    return DevLoginResponse(access_token=token, user_id=user.id)


@app.get("/v1/bootstrap", response_model=BootstrapResponse)
async def bootstrap(
    user_id: UUID = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    """Full user state hydration for fresh installs / reinstall recovery."""
    books = (
        await db.execute(
            select(Book).where(Book.user_id == user_id).order_by(Book.updated_at.desc())
        )
    ).scalars().all()

    # Rule 3 (Anti-Spoiler Lock): filter book_memory strictly to chapter <= current_chapter
    notes = (
        await db.execute(
            select(BookMemory)
            .join(Book, Book.id == BookMemory.book_id)
            .where(
                BookMemory.user_id == user_id,
                Book.user_id == user_id,
                BookMemory.chapter <= Book.current_chapter,
            )
            .order_by(BookMemory.chapter.asc(), BookMemory.created_at.asc())
        )
    ).scalars().all()

    user_memories = (
        await db.execute(
            select(UserMemory)
            .where(UserMemory.user_id == user_id, UserMemory.active.is_(True))
            .order_by(UserMemory.updated_at.desc())
        )
    ).scalars().all()

    drafts = (
        await db.execute(
            select(DraftVersion)
            .join(Book, Book.id == DraftVersion.book_id)
            .where(Book.user_id == user_id)
            .order_by(DraftVersion.version.desc())
        )
    ).scalars().all()

    return BootstrapResponse(
        user_id=user_id,
        books=[BookOut.model_validate(b) for b in books],
        book_memory=[BookMemoryOut.model_validate(n) for n in notes],
        user_memory=[UserMemoryOut.model_validate(m) for m in user_memories],
        draft_versions=[DraftVersionOut.model_validate(d) for d in drafts],
    )


@app.post("/v1/intake/turn", response_model=IntakeTurnResponse)
async def intake_turn(
    background_tasks: BackgroundTasks,
    text: str | None = Form(default=None),
    audio: UploadFile | None = File(default=None),
    active_book_id: UUID | None = Form(default=None),
    note_id: UUID | None = Form(default=None),
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key"),
    user_id: UUID = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    """Multipart audio (saaras:v4) or text -> Intake Agent + Prism Gate + async Memory Router."""
    if (text is None or not text.strip()) and audio is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Provide either `text` or an `audio` file.",
        )

    effective_note_id = note_id or _parse_optional_uuid(idempotency_key)
    started = time.perf_counter()

    with start_span(
        "turn.capture",
        attributes={
            "user.id": str(user_id),
            "book.id": str(active_book_id) if active_book_id else "",
        },
    ) as root_span:
        detected_lang: str | None = None
        utterance = (text or "").strip()

        if audio is not None:
            audio_bytes = await audio.read()
            if not audio_bytes:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="Uploaded audio file is empty.",
                )
            stt = await transcribe_audio(
                audio_bytes=audio_bytes,
                filename=audio.filename or "recording.m4a",
                content_type=audio.content_type or "audio/m4a",
            )
            detected_lang = stt.detected_lang
            utterance = stt.transcript or utterance

        if not utterance:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="Could not extract any text from input.",
            )

        result = await run_intake_turn(
            db=db,
            user_id=user_id,
            utterance=utterance,
            active_book_id=active_book_id,
            detected_lang=detected_lang,
            idempotency_note_id=effective_note_id,
        )

        if result.created_note_id is not None:
            background_tasks.add_task(
                run_memory_router_background,
                note_id=result.created_note_id,
                user_id=user_id,
                book_title=result.active_book.title if result.active_book else None,
            )

        total_latency_ms = int((time.perf_counter() - started) * 1000)
        set_span_attributes(
            root_span,
            {
                "book.id": str(result.active_book.id) if result.active_book else "",
                "book.chapter": result.chapter,
                "total.latency_ms": total_latency_ms,
            },
        )
        return result


@app.patch("/v1/books/{book_id}", response_model=BookOut)
async def patch_book(
    book_id: UUID,
    body: BookPatch,
    user_id: UUID = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    """Quick-fix escape hatch for title/author/chapter/status/rating/posted."""
    book = (
        await db.execute(
            select(Book).where(Book.id == book_id, Book.user_id == user_id)
        )
    ).scalar_one_or_none()
    if book is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Book not found",
        )

    updates = body.model_dump(exclude_unset=True)
    for field_name, value in updates.items():
        setattr(book, field_name, value)

    await db.commit()
    await db.refresh(book)
    return BookOut.model_validate(book)


@app.get("/v1/books/{book_id}/notes", response_model=list[BookMemoryOut])
async def list_book_notes(
    book_id: UUID,
    max_chapter: int | None = None,
    user_id: UUID = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    """List book_memory cards strictly filtered by chapter <= current_chapter."""
    book = (
        await db.execute(
            select(Book).where(Book.id == book_id, Book.user_id == user_id)
        )
    ).scalar_one_or_none()
    if book is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Book not found",
        )

    # Rule 3 (Anti-Spoiler Lock): never return chapters beyond book.current_chapter
    effective_max = (
        min(book.current_chapter, max_chapter)
        if max_chapter is not None
        else book.current_chapter
    )
    notes = (
        await db.execute(
            select(BookMemory)
            .where(
                BookMemory.book_id == book.id,
                BookMemory.user_id == user_id,
                BookMemory.chapter <= effective_max,
            )
            .order_by(BookMemory.chapter.asc(), BookMemory.created_at.asc())
        )
    ).scalars().all()
    return [BookMemoryOut.model_validate(n) for n in notes]


@app.patch("/v1/notes/{note_id}", response_model=BookMemoryOut)
async def patch_note(
    note_id: UUID,
    body: BookMemoryPatch,
    background_tasks: BackgroundTasks,
    user_id: UUID = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    """Update cleaned_note, include_in_review, pinned, drop_followup_qa, tags, or ai_followup_a."""
    note = (
        await db.execute(
            select(BookMemory).where(BookMemory.id == note_id, BookMemory.user_id == user_id)
        )
    ).scalar_one_or_none()
    if note is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Note not found",
        )

    updates = body.model_dump(exclude_unset=True)
    cleaned_changed = False
    if "cleaned_note" in updates and updates["cleaned_note"] is not None:
        new_cleaned = updates["cleaned_note"].strip()
        if new_cleaned != note.cleaned_note:
            note.cleaned_note = new_cleaned
            cleaned_changed = True
    if "tags" in updates and updates["tags"] is not None:
        note.tags = normalize_tags(updates["tags"])
    for field_name in ("include_in_review", "pinned", "drop_followup_qa", "ai_followup_a"):
        if field_name in updates:
            setattr(note, field_name, updates[field_name])

    await db.commit()
    await db.refresh(note)

    if cleaned_changed and note.cleaned_note:
        background_tasks.add_task(reembed_note_background, note_id=note.id, user_id=user_id)

    return BookMemoryOut.model_validate(note)


@app.post("/v1/books/{book_id}/recap", response_model=RecapResponse)
async def generate_recap(
    book_id: UUID,
    user_id: UUID = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    """Generate user-grounded recap script + bulbul:v4-flash MP3."""
    started = time.perf_counter()
    with start_span(
        "recap.generate",
        attributes={"user.id": str(user_id), "book.id": str(book_id)},
    ) as root_span:
        try:
            result = await generate_audio_recap(db=db, user_id=user_id, book_id=book_id)
        except LookupError as exc:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=str(exc),
            ) from exc
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=str(exc),
            ) from exc

        set_span_attributes(
            root_span,
            {
                "book.chapter": result.up_to_chapter,
                "total.latency_ms": int((time.perf_counter() - started) * 1000),
            },
        )
        return result


@app.get("/v1/books/{book_id}/recap/audio")
async def get_recap_audio(
    book_id: UUID,
    up_to_chapter: int | None = None,
    user_id: UUID = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    """Stream the cached MP3 recap for the authenticated user."""
    book = (
        await db.execute(select(Book).where(Book.id == book_id, Book.user_id == user_id))
    ).scalar_one_or_none()
    if book is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Book not found")

    chapter = up_to_chapter if up_to_chapter is not None else book.current_chapter
    cache_path = get_recap_cache_path(user_id, book.id, min(chapter, book.current_chapter))
    if not cache_path.exists():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Recap audio not generated yet for this chapter.",
        )
    return FileResponse(cache_path, media_type="audio/mpeg", filename=cache_path.name)


@app.post("/v1/books/{book_id}/drafts", response_model=DraftVersionOut)
async def generate_draft(
    book_id: UUID,
    body: GenerateDraftRequest,
    user_id: UUID = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    """Run 3-agent drafting team (Outliner -> Writer -> Grounding Critic) -> vN."""
    started = time.perf_counter()
    with start_span(
        "draft.generate",
        attributes={"user.id": str(user_id), "book.id": str(book_id)},
    ) as root_span:
        try:
            result = await run_generate_draft(
                db=db,
                user_id=user_id,
                book_id=book_id,
                platform=body.platform,
            )
        except LookupError as exc:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=str(exc),
            ) from exc
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=str(exc),
            ) from exc

        book_row = (
            await db.execute(select(Book.current_chapter).where(Book.id == book_id))
        ).scalar_one_or_none()
        set_span_attributes(
            root_span,
            {
                "book.chapter": book_row,
                "total.latency_ms": int((time.perf_counter() - started) * 1000),
            },
        )
        return result


@app.post("/v1/books/{book_id}/drafts/revise", response_model=DraftVersionOut)
async def revise_draft(
    book_id: UUID,
    body: ReviseDraftRequest,
    user_id: UUID = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    """Apply user paragraph/global comment -> creates vN+1."""
    started = time.perf_counter()
    with start_span(
        "draft.revise",
        attributes={"user.id": str(user_id), "book.id": str(book_id)},
    ) as root_span:
        try:
            result = await run_revise_draft(
                db=db,
                user_id=user_id,
                book_id=book_id,
                comment=body.comment,
                target_paragraph_id=body.target_paragraph_id,
                platform=body.platform,
            )
        except LookupError as exc:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=str(exc),
            ) from exc
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=str(exc),
            ) from exc

        book_row = (
            await db.execute(select(Book.current_chapter).where(Book.id == book_id))
        ).scalar_one_or_none()
        set_span_attributes(
            root_span,
            {
                "book.chapter": book_row,
                "total.latency_ms": int((time.perf_counter() - started) * 1000),
            },
        )
        return result


@app.get("/v1/memory/user", response_model=list[UserMemoryOut])
async def list_user_memory(
    user_id: UUID = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    """Inspect active cross-book taste/voice traits."""
    traits = (
        await db.execute(
            select(UserMemory)
            .where(UserMemory.user_id == user_id, UserMemory.active.is_(True))
            .order_by(UserMemory.updated_at.desc())
        )
    ).scalars().all()
    return [UserMemoryOut.model_validate(t) for t in traits]


@app.delete("/v1/memory/user/{trait_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_user_memory(
    trait_id: UUID,
    user_id: UUID = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    """Soft-delete/deactivate a cross-book taste trait."""
    trait = (
        await db.execute(
            select(UserMemory).where(UserMemory.id == trait_id, UserMemory.user_id == user_id)
        )
    ).scalar_one_or_none()
    if trait is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User memory trait not found",
        )
    trait.active = False
    await db.commit()
