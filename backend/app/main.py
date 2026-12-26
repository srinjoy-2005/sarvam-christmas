import base64
import time
from contextlib import asynccontextmanager
from uuid import NAMESPACE_URL, UUID, uuid4, uuid5

from fastapi import (
    BackgroundTasks,
    Depends,
    FastAPI,
    File,
    Form,
    Header,
    HTTPException,
    Request,
    UploadFile,
    status,
)
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from sqlalchemy import func, select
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
from app.auth import (
    create_access_token,
    get_current_user_id,
    hash_password,
    verify_password,
)
from app.config import get_settings
from app.db import get_db
from app.models import Book, BookMemory, DraftVersion, User, UserMemory
from app.schemas import (
    AuthResponse,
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
    LoginRequest,
    RecapResponse,
    RegisterRequest,
    ReviseDraftRequest,
    UserMemoryOut,
    UserProfileOut,
    UserProfilePatch,
)
from app.services.sarvam import (
    SARVAM_LANGUAGES,
    default_voice_for_language,
    synthesize_speech,
    transcribe_audio,
    tts_lang_for_preference,
)
from app.tracing import (
    get_recent_trace_events,
    init_tracing,
    record_trace_event,
    set_span_attributes,
    start_span,
)
from app.tracing import logger as trace_logger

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


def _cors_headers_for_request(request: Request) -> dict[str, str]:
    origin = request.headers.get("origin")
    if origin and origin in settings.cors_origin_list:
        return {
            "Access-Control-Allow-Origin": origin,
            "Access-Control-Allow-Credentials": "true",
        }
    return {}


@app.middleware("http")
async def request_trace_middleware(request: Request, call_next):
    request_id = request.headers.get("X-Request-ID") or uuid4().hex[:8]
    started = time.perf_counter()
    client_ip = request.client.host if request.client else "unknown"
    path = request.url.path
    query = f"?{request.url.query}" if request.url.query else ""
    skip_log = path == "/v1/debug/traces"

    if not skip_log:
        trace_logger.info(
            "REQ  [%s] --> %s %s%s from %s",
            request_id,
            request.method,
            path,
            query,
            client_ip,
        )

    try:
        response = await call_next(request)
    except Exception as exc:  # noqa: BLE001 - return JSON with CORS headers on unhandled errors
        latency_ms = int((time.perf_counter() - started) * 1000)
        trace_logger.error(
            "REQ  [%s] <-- 500 %s %s (%dms) error=%s: %s",
            request_id,
            request.method,
            path,
            latency_ms,
            type(exc).__name__,
            exc,
        )
        record_trace_event(
            {
                "kind": "http",
                "request_id": request_id,
                "method": request.method,
                "path": path,
                "status_code": 500,
                "latency_ms": latency_ms,
                "client_ip": client_ip,
                "error": f"{type(exc).__name__}: {exc}",
            }
        )
        headers = {"X-Request-ID": request_id, **_cors_headers_for_request(request)}
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={"detail": f"Internal server error: {type(exc).__name__}: {exc}"},
            headers=headers,
        )

    latency_ms = int((time.perf_counter() - started) * 1000)
    response.headers["X-Request-ID"] = request_id
    if not skip_log:
        trace_logger.info(
            "REQ  [%s] <-- %s %s %s (%dms)",
            request_id,
            response.status_code,
            request.method,
            path,
            latency_ms,
        )
        record_trace_event(
            {
                "kind": "http",
                "request_id": request_id,
                "method": request.method,
                "path": path,
                "status_code": response.status_code,
                "latency_ms": latency_ms,
                "client_ip": client_ip,
            }
        )
    return response


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok", "service": settings.otel_service_name, "env": settings.app_env}


@app.get("/v1/debug/traces")
async def debug_traces(limit: int = 50) -> dict[str, object]:
    """Dev-only ring buffer of recent HTTP requests and agent/AI spans."""
    if get_settings().app_env != "development":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Development only")
    return {"count": len(get_recent_trace_events(limit)), "events": get_recent_trace_events(limit)}


@app.post("/v1/debug/client-log")
async def debug_client_log(request: Request) -> dict[str, str]:
    """Dev-only endpoint so client-side JS errors appear in server terminal & traces."""
    if get_settings().app_env != "development":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Development only")
    payload = await request.json()
    level = str(payload.get("level", "error")).upper()
    source = str(payload.get("source", "mobile"))
    message = str(payload.get("message", ""))
    extra = payload.get("extra")
    trace_logger.error("CLIENT [%s] %s: %s extra=%s", level, source, message, extra)
    record_trace_event(
        {
            "kind": "client",
            "level": level.lower(),
            "source": source,
            "message": message,
            "extra": extra,
            "client_ip": request.client.host if request.client else "unknown",
        }
    )
    return {"status": "logged"}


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


@app.post("/v1/auth/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
async def register(
    body: RegisterRequest,
    db: AsyncSession = Depends(get_db),
):
    """Create a new reader account with preferred Sarvam language & matching voice."""
    normalized_email = body.email.strip().lower()
    if "@" not in normalized_email or "." not in normalized_email.split("@", 1)[-1]:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Enter a valid email address.",
        )

    existing = (
        await db.execute(select(User).where(User.email == normalized_email))
    ).scalar_one_or_none()
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists. Please sign in.",
        )

    pref_lang = body.preferred_language.strip() if body.preferred_language else "en-IN"
    if pref_lang not in SARVAM_LANGUAGES:
        pref_lang = "en-IN"
    pref_voice = (body.preferred_voice or "").strip() or default_voice_for_language(pref_lang)

    user = User(
        id=uuid4(),
        email=normalized_email,
        password_hash=hash_password(body.password),
        display_name=(body.display_name or "").strip() or None,
        preferred_language=pref_lang,
        preferred_voice=pref_voice,
        auto_speak_replies=True,
    )
    db.add(user)
    await db.commit()
    await db.refresh(user)

    profile = await _build_user_profile(db, user.id)
    assert profile is not None
    token = create_access_token(user.id)
    return AuthResponse(access_token=token, user_id=user.id, user=profile)


@app.post("/v1/auth/login", response_model=AuthResponse)
async def login(
    body: LoginRequest,
    db: AsyncSession = Depends(get_db),
):
    """Authenticate an existing reader with email & password."""
    normalized_email = body.email.strip().lower()
    user = (
        await db.execute(select(User).where(User.email == normalized_email))
    ).scalar_one_or_none()
    if user is None or not user.password_hash:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    if not verify_password(body.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    profile = await _build_user_profile(db, user.id)
    assert profile is not None
    token = create_access_token(user.id)
    return AuthResponse(access_token=token, user_id=user.id, user=profile)


def _tts_lang_for_preference(pref: str | None) -> str:
    return tts_lang_for_preference(pref)


async def _build_user_profile(db: AsyncSession, user_id: UUID) -> UserProfileOut | None:
    user = (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
    if user is None:
        return None
    books_read = int(
        (
            await db.execute(
                select(func.count(Book.id)).where(
                    Book.user_id == user_id, Book.status == "finished"
                )
            )
        ).scalar_one()
        or 0
    )
    books_reading = int(
        (
            await db.execute(
                select(func.count(Book.id)).where(
                    Book.user_id == user_id, Book.status == "reading"
                )
            )
        ).scalar_one()
        or 0
    )
    notes_count = int(
        (
            await db.execute(
                select(func.count(BookMemory.id)).where(BookMemory.user_id == user_id)
            )
        ).scalar_one()
        or 0
    )
    return UserProfileOut(
        id=user.id,
        email=user.email,
        display_name=getattr(user, "display_name", None),
        avatar_url=getattr(user, "avatar_url", None),
        bio=getattr(user, "bio", None),
        location=getattr(user, "location", None),
        preferred_language=getattr(user, "preferred_language", None) or "en-IN",
        preferred_voice=getattr(user, "preferred_voice", None) or "ishita_enhi_companion",
        auto_speak_replies=bool(getattr(user, "auto_speak_replies", True)),
        books_read=books_read,
        books_reading=books_reading,
        notes_count=notes_count,
        created_at=getattr(user, "created_at", None),
    )


async def _maybe_synthesize_reply(
    text: str,
    *,
    speaker: str,
    language_code: str,
    enabled: bool,
) -> str | None:
    if not enabled or not text.strip():
        return None
    try:
        tts = await synthesize_speech(
            text=text.strip()[:450],
            note_count=0,
            speaker=speaker,
            language_code=_tts_lang_for_preference(language_code),
        )
        return base64.b64encode(tts.audio_bytes).decode("ascii") if tts.audio_bytes else None
    except Exception as exc:  # noqa: BLE001 - TTS reply is best-effort
        trace_logger.warning("Reply TTS skipped (%s: %s)", type(exc).__name__, exc)
        return None


@app.get("/v1/profile", response_model=UserProfileOut)
async def get_profile(
    user_id: UUID = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    """Fetch authenticated user's profile, reading stats, and voice/language preferences."""
    profile = await _build_user_profile(db, user_id)
    if profile is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    return profile


@app.patch("/v1/profile", response_model=UserProfileOut)
async def patch_profile(
    body: UserProfilePatch,
    user_id: UUID = Depends(get_current_user_id),
    db: AsyncSession = Depends(get_db),
):
    """Update authenticated user's profile and voice/language preferences."""
    user = (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    updates = body.model_dump(exclude_unset=True)
    for field_name, value in updates.items():
        setattr(user, field_name, value)
    await db.commit()
    profile = await _build_user_profile(db, user_id)
    assert profile is not None
    return profile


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

    profile = await _build_user_profile(db, user_id)
    return BootstrapResponse(
        user_id=user_id,
        user=profile,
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
    language_code: str | None = Form(default=None),
    speak_reply: bool | None = Form(default=None),
    history: str | None = Form(default=None),
    turns_since_last_followup: int | None = Form(default=None),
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

    user_row = (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
    pref_lang = (language_code or getattr(user_row, "preferred_language", None) or "en-IN").strip()
    pref_voice = getattr(user_row, "preferred_voice", None) or "ishita_enhi_companion"
    should_speak = (
        bool(speak_reply)
        if speak_reply is not None
        else bool(getattr(user_row, "auto_speak_replies", True))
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
            try:
                stt = await transcribe_audio(
                    audio_bytes=audio_bytes,
                    filename=audio.filename or "recording.m4a",
                    content_type=audio.content_type or "audio/m4a",
                    language_code=pref_lang,
                )
            except ValueError as exc:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail=str(exc),
                ) from exc
            except Exception as exc:
                trace_logger.error("STT failed: %s: %s", type(exc).__name__, exc)
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail=f"Speech transcription failed: {exc}",
                ) from exc
            detected_lang = stt.detected_lang
            utterance = stt.transcript or utterance

        if not utterance:
            # Conversational fallback instead of a harsh 422 crash
            retry_reply = "I didn't quite catch that. Mind saying it again, or typing a quick line?"
            reply_audio = await _maybe_synthesize_reply(
                retry_reply,
                speaker=pref_voice,
                language_code=pref_lang,
                enabled=should_speak,
            )
            set_span_attributes(
                root_span,
                {
                    "stt.empty_fallback": True,
                    "total.latency_ms": int((time.perf_counter() - started) * 1000),
                },
            )
            return IntakeTurnResponse(
                active_book=None,
                chapter=None,
                reply_text=retry_reply,
                reply_audio_base64=reply_audio,
                transcript=None,
                optional_followup_question=None,
                created_note_id=None,
                detected_lang=detected_lang,
                gate_decision="log_only",
                updates=[],
            )

        parsed_history: list[dict[str, str]] = []
        if history:
            try:
                import json as _json

                raw_hist = _json.loads(history)
                if isinstance(raw_hist, list):
                    for item in raw_hist[-6:]:
                        if isinstance(item, dict) and item.get("role") in ("user", "assistant"):
                            parsed_history.append(
                                {
                                    "role": str(item["role"]),
                                    "text": str(item.get("text") or ""),
                                }
                            )
            except Exception:  # noqa: BLE001 - ignore malformed history JSON from client
                parsed_history = []

        recent_context_str = "\n".join(
            f"{m['role'].capitalize()}: {m['text']}"
            for m in parsed_history
            if m["text"].strip()
        )

        result = await run_intake_turn(
            db=db,
            user_id=user_id,
            utterance=utterance,
            active_book_id=active_book_id,
            detected_lang=detected_lang,
            preferred_language=pref_lang,
            idempotency_note_id=effective_note_id,
            history=parsed_history or None,
            turns_since_last_followup=turns_since_last_followup,
        )

        if result.created_note_id is not None:
            background_tasks.add_task(
                run_memory_router_background,
                note_id=result.created_note_id,
                user_id=user_id,
                book_title=result.active_book.title if result.active_book else None,
                recent_context=recent_context_str or None,
                preferred_language=pref_lang,
            )

        if should_speak and audio is not None:
            result.reply_audio_base64 = await _maybe_synthesize_reply(
                result.reply_text,
                speaker=pref_voice,
                language_code=pref_lang if pref_lang != "unknown" else (detected_lang or "en-IN"),
                enabled=True,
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
            user_row = (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
            result = await generate_audio_recap(
                db=db,
                user_id=user_id,
                book_id=book_id,
                speaker=getattr(user_row, "preferred_voice", None) or "ishita_enhi_companion",
                language_code=_tts_lang_for_preference(
                    getattr(user_row, "preferred_language", None)
                ),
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
