from contextlib import asynccontextmanager
from uuid import UUID

from fastapi import Depends, FastAPI, File, Form, HTTPException, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware

from app.auth import get_current_user_id
from app.config import get_settings
from app.schemas import (
    BookMemoryOut,
    BookMemoryPatch,
    BookOut,
    BookPatch,
    BootstrapResponse,
    DraftVersionOut,
    GenerateDraftRequest,
    IntakeTurnResponse,
    RecapResponse,
    ReviseDraftRequest,
    UserMemoryOut,
)
from app.tracing import init_tracing

settings = get_settings()


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_tracing()
    yield


app = FastAPI(
    title="Margin API",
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


def _not_implemented(milestone: str, detail: str) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_501_NOT_IMPLEMENTED,
        detail=f"[{milestone}] {detail}",
    )


@app.get("/v1/bootstrap", response_model=BootstrapResponse)
async def bootstrap(user_id: UUID = Depends(get_current_user_id)):
    """Full user state hydration for fresh installs / reinstall recovery."""
    raise _not_implemented("M2", f"bootstrap hydration not wired yet for {user_id}")


@app.post("/v1/intake/turn", response_model=IntakeTurnResponse)
async def intake_turn(
    text: str | None = Form(default=None),
    audio: UploadFile | None = File(default=None),
    active_book_id: UUID | None = Form(default=None),
    user_id: UUID = Depends(get_current_user_id),
):
    """Multipart audio (saaras:v4) or text -> Intake Agent + Prism Gate + Memory Router."""
    raise _not_implemented("M2", "intake turn pipeline not wired yet")


@app.patch("/v1/books/{book_id}", response_model=BookOut)
async def patch_book(
    book_id: UUID,
    body: BookPatch,
    user_id: UUID = Depends(get_current_user_id),
):
    """Quick-fix escape hatch for title/author/chapter/status."""
    raise _not_implemented("M2", f"book patch not wired yet for {book_id}")


@app.get("/v1/books/{book_id}/notes", response_model=list[BookMemoryOut])
async def list_book_notes(
    book_id: UUID,
    max_chapter: int | None = None,
    user_id: UUID = Depends(get_current_user_id),
):
    """List book_memory cards strictly filtered by chapter <= current_chapter."""
    raise _not_implemented("M3", f"list notes not wired yet for {book_id}")


@app.patch("/v1/notes/{note_id}", response_model=BookMemoryOut)
async def patch_note(
    note_id: UUID,
    body: BookMemoryPatch,
    user_id: UUID = Depends(get_current_user_id),
):
    """Update cleaned_note, include_in_review, pinned, drop_followup_qa."""
    raise _not_implemented("M3", f"note patch not wired yet for {note_id}")


@app.post("/v1/books/{book_id}/recap", response_model=RecapResponse)
async def generate_recap(
    book_id: UUID,
    user_id: UUID = Depends(get_current_user_id),
):
    """Generate user-grounded recap script + bulbul:v4-flash MP3."""
    raise _not_implemented("M4", f"audio recap not wired yet for {book_id}")


@app.post("/v1/books/{book_id}/drafts", response_model=DraftVersionOut)
async def generate_draft(
    book_id: UUID,
    body: GenerateDraftRequest,
    user_id: UUID = Depends(get_current_user_id),
):
    """Run 3-agent drafting team (Outliner -> Writer -> Grounding Critic) -> v1."""
    raise _not_implemented("M4", f"draft generation not wired yet for {book_id}")


@app.post("/v1/books/{book_id}/drafts/revise", response_model=DraftVersionOut)
async def revise_draft(
    book_id: UUID,
    body: ReviseDraftRequest,
    user_id: UUID = Depends(get_current_user_id),
):
    """Apply user paragraph/global comment -> creates vN+1."""
    raise _not_implemented("M4", f"draft revision not wired yet for {book_id}")


@app.get("/v1/memory/user", response_model=list[UserMemoryOut])
async def list_user_memory(user_id: UUID = Depends(get_current_user_id)):
    """Inspect active cross-book taste/voice traits."""
    raise _not_implemented("M3", "user memory listing not wired yet")


@app.delete("/v1/memory/user/{trait_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_user_memory(
    trait_id: UUID,
    user_id: UUID = Depends(get_current_user_id),
):
    """Soft-delete/deactivate a cross-book taste trait."""
    raise _not_implemented("M3", f"user memory deletion not wired yet for {trait_id}")
