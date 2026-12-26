from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field

BookStatus = Literal["reading", "finished"]
Platform = Literal["letterboxd", "x_thread", "linkedin"]
UserMemoryCategory = Literal["writing_voice", "reading_preference", "cross_book_anchor"]


class DevLoginRequest(BaseModel):
    email: str = Field(min_length=3)


class DevLoginResponse(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    user_id: UUID


class RegisterRequest(BaseModel):
    email: str = Field(min_length=3)
    password: str = Field(min_length=6)
    display_name: str | None = None
    preferred_language: str = "en-IN"
    preferred_voice: str | None = None


class LoginRequest(BaseModel):
    email: str = Field(min_length=3)
    password: str = Field(min_length=1)


class UserProfileOut(BaseModel):
    id: UUID
    email: str
    display_name: str | None = None
    avatar_url: str | None = None
    bio: str | None = None
    location: str | None = None
    preferred_language: str = "en-IN"
    preferred_voice: str = "ishita_enhi_companion"
    auto_speak_replies: bool = True
    books_read: int = 0
    books_reading: int = 0
    notes_count: int = 0
    created_at: datetime | None = None

    model_config = {"from_attributes": True}


class AuthResponse(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    user_id: UUID
    user: UserProfileOut


class UserProfilePatch(BaseModel):
    display_name: str | None = None
    avatar_url: str | None = None
    bio: str | None = None
    location: str | None = None
    preferred_language: str | None = None
    preferred_voice: str | None = None
    auto_speak_replies: bool | None = None


class BookOut(BaseModel):
    id: UUID
    title: str
    author: str | None = None
    status: BookStatus = "reading"
    current_chapter: int = 1
    rating: float | None = None
    posted: bool = False
    cover_url: str | None = None
    blurb: str | None = None
    subjects: list[str] = Field(default_factory=list)
    updated_at: datetime | None = None

    model_config = {"from_attributes": True}


class BookPatch(BaseModel):
    title: str | None = None
    author: str | None = None
    status: BookStatus | None = None
    current_chapter: int | None = Field(default=None, ge=1)
    rating: float | None = Field(default=None, ge=0, le=5)
    posted: bool | None = None


class BookMemoryOut(BaseModel):
    id: UUID
    book_id: UUID
    chapter: int
    raw_transcript: str
    cleaned_note: str
    tags: list[str] = Field(default_factory=list)
    ai_followup_q: str | None = None
    ai_followup_a: str | None = None
    drop_followup_qa: bool = False
    include_in_review: bool = True
    pinned: bool = False
    created_at: datetime | None = None
    updated_at: datetime | None = None

    model_config = {"from_attributes": True}


class BookMemoryPatch(BaseModel):
    cleaned_note: str | None = None
    include_in_review: bool | None = None
    pinned: bool | None = None
    drop_followup_qa: bool | None = None
    tags: list[str] | None = None
    ai_followup_a: str | None = None


class UserMemoryOut(BaseModel):
    id: UUID
    category: UserMemoryCategory
    trait: str
    confidence: float
    evidence_count: int = 1
    active: bool = True
    updated_at: datetime | None = None

    model_config = {"from_attributes": True}


class DraftParagraph(BaseModel):
    id: str
    text: str
    source_note_ids: list[UUID] = Field(default_factory=list)


class CriticReport(BaseModel):
    passed: bool
    violations: list[str] = Field(default_factory=list)


class DraftVersionOut(BaseModel):
    id: UUID
    book_id: UUID
    version: int
    platform: Platform
    paragraphs: list[DraftParagraph]
    critic_report: CriticReport | None = None
    parent_comment: str | None = None
    target_paragraph_id: str | None = None
    created_at: datetime | None = None

    model_config = {"from_attributes": True}


class BootstrapResponse(BaseModel):
    user_id: UUID
    user: UserProfileOut | None = None
    books: list[BookOut]
    book_memory: list[BookMemoryOut]
    user_memory: list[UserMemoryOut]
    draft_versions: list[DraftVersionOut]


class IntakeUpdate(BaseModel):
    kind: Literal[
        "book_created",
        "book_switched",
        "chapter_changed",
        "thought_saved",
        "followup_asked",
        "recap_requested",
    ]
    label: str
    book_id: UUID | None = None
    chapter: int | None = None
    note_id: UUID | None = None


class IntakeTurnResponse(BaseModel):
    active_book: BookOut | None = None
    chapter: int | None = None
    reply_text: str
    reply_audio_base64: str | None = None
    transcript: str | None = None
    optional_followup_question: str | None = None
    created_note_id: UUID | None = None
    detected_lang: str | None = None
    gate_decision: Literal["log_only", "ask_one_question"] = "log_only"
    updates: list[IntakeUpdate] = Field(default_factory=list)


class RecapSegment(BaseModel):
    chapter: int
    text: str
    source_note_ids: list[UUID] = Field(default_factory=list)
    start_sec: float | None = None
    end_sec: float | None = None


class RecapResponse(BaseModel):
    book_id: UUID
    up_to_chapter: int
    note_count: int
    duration_seconds: int
    segments: list[RecapSegment]
    audio_url: str | None = None
    audio_base64: str | None = None


class GenerateDraftRequest(BaseModel):
    platform: Platform = "letterboxd"


class ReviseDraftRequest(BaseModel):
    target_paragraph_id: str | None = None
    comment: str = Field(min_length=1)
    platform: Platform | None = None
