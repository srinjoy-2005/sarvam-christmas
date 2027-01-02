from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, field_validator

BookStatus = Literal["reading", "finished"]
ReadingMode = Literal["fiction", "nonfiction", "academic"]
Platform = Literal["letterboxd", "x_thread", "linkedin"]
ReviewMode = Literal["short_take", "deep_editorial"]
UserMemoryCategory = Literal["writing_voice", "reading_preference", "cross_book_anchor"]


class DevLoginRequest(BaseModel):
    email: str = Field(min_length=3)


class DevLoginResponse(BaseModel):
    access_token: str
    token_type: Literal["bearer"] = "bearer"
    user_id: UUID


class RegisterRequest(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=6, max_length=128)
    display_name: str | None = Field(default=None, max_length=120)
    preferred_language: str = Field(default="en-IN", max_length=16)
    preferred_voice: str | None = Field(default=None, max_length=64)
    invite_code: str | None = Field(default=None, max_length=128)


class LoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=1, max_length=128)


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
    daily_goal_minutes: int = 15
    current_streak: int = 0
    longest_streak: int = 0
    total_points: int = 0
    languages_used: list[str] = Field(default_factory=list)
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
    display_name: str | None = Field(default=None, max_length=120)
    avatar_url: str | None = Field(default=None, max_length=512)
    bio: str | None = Field(default=None, max_length=500)
    location: str | None = Field(default=None, max_length=120)
    preferred_language: str | None = Field(default=None, max_length=16)
    preferred_voice: str | None = Field(default=None, max_length=64)
    auto_speak_replies: bool | None = None


class BookOut(BaseModel):
    id: UUID
    title: str
    author: str | None = None
    status: BookStatus = "reading"
    reading_mode: ReadingMode = "fiction"
    current_chapter: int = 1
    rating: float | None = None
    posted: bool = False
    cover_url: str | None = None
    blurb: str | None = None
    subjects: list[str] = Field(default_factory=list)
    last_recap_chapter: int | None = None
    last_chatted_at: datetime | None = None
    updated_at: datetime | None = None

    @field_validator("reading_mode", mode="before")
    @classmethod
    def _default_reading_mode(cls, value: object) -> str:
        return value if isinstance(value, str) and value in ("fiction", "nonfiction", "academic") else "fiction"

    model_config = {"from_attributes": True}


class BookPatch(BaseModel):
    title: str | None = None
    author: str | None = None
    status: BookStatus | None = None
    reading_mode: ReadingMode | None = None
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
    review_mode: ReviewMode = "deep_editorial"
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
    review_mode: ReviewMode = "deep_editorial"


class ReviseDraftRequest(BaseModel):
    target_paragraph_id: str | None = None
    comment: str = Field(min_length=1)
    platform: Platform | None = None
    review_mode: ReviewMode | None = None


class SuggestRatingOut(BaseModel):
    book_id: UUID
    suggested_rating: float = Field(ge=0.5, le=5.0)
    rationale: str
    highlights: list[str] = Field(default_factory=list)
    grounded_note_count: int = 0


class ActivityLogOut(BaseModel):
    id: UUID
    activity_type: str
    book_id: UUID | None = None
    platform: str | None = None
    language_code: str | None = None
    minutes: int = 0
    points: int = 0
    created_at: datetime | None = None


class DailyThoughtCount(BaseModel):
    date: str
    count: int = 0


class TrackerSummaryOut(BaseModel):
    current_streak: int = 0
    longest_streak: int = 0
    daily_goal_minutes: int = 15
    today_minutes: int = 0
    total_points: int = 0
    streak_points: int = 0
    reading_points: int = 0
    share_points: int = 0
    language_points: int = 0
    shares_today: int = 0
    shares_daily_limit: int = 5
    languages_used: list[str] = Field(default_factory=list)
    books_read: int = 0
    thoughts_count: int = 0
    daily_thoughts: list[DailyThoughtCount] = Field(default_factory=list)
    recent_activities: list[ActivityLogOut] = Field(default_factory=list)


class TrackerGoalPatch(BaseModel):
    daily_goal_minutes: int = Field(ge=5, le=300)


class LogSessionRequest(BaseModel):
    book_id: UUID | None = None
    minutes: int = Field(ge=1, le=240)


class LogShareRequest(BaseModel):
    book_id: UUID | None = None
    platform: Platform = "x_thread"


class LeaderboardEntryOut(BaseModel):
    rank: int
    user_id: UUID
    display_name: str
    current_streak: int = 0
    books_read: int = 0
    thoughts_count: int = 0
    languages_count: int = 0
    total_points: int = 0
    is_current_user: bool = False


class LeaderboardOut(BaseModel):
    total_readers: int = 0
    current_user_rank: int | None = None
    entries: list[LeaderboardEntryOut] = Field(default_factory=list)


class TranslateRequest(BaseModel):
    text: str = Field(min_length=1)
    source_language_code: str = "auto"
    target_language_code: str = "hi-IN"
    mode: str = "formal"
    output_script: str | None = None


class TranslateResponse(BaseModel):
    translated_text: str
    source_language_code: str
    target_language_code: str
    model: str = "sarvam-translate:v1"


class TransliterateRequest(BaseModel):
    text: str = Field(min_length=1)
    source_language_code: str = "en-IN"
    target_language_code: str = "hi-IN"


class TransliterateResponse(BaseModel):
    transliterated_text: str
    source_language_code: str
    target_language_code: str


class IdentifyLanguageRequest(BaseModel):
    text: str = Field(min_length=1)


class IdentifyLanguageResponse(BaseModel):
    language_code: str | None = None
    script_code: str | None = None


class RecommendationItemOut(BaseModel):
    id: str
    title: str
    author: str
    genres: list[str] = Field(default_factory=list)
    match_tag: str = "Picked for You"
    reason: str
    brief: str = ""
    cover_url: str | None = None


class OnboardingRecommendationsRequest(BaseModel):
    genres: list[str] = Field(default_factory=list, max_length=12)
    limit: int = Field(default=6, ge=1, le=8)


class NextRecommendationsRequest(BaseModel):
    completed_book_id: UUID | None = None
    genres: list[str] = Field(default_factory=list, max_length=12)
    limit: int = Field(default=4, ge=1, le=6)


class RecommendationsResponse(BaseModel):
    case: Literal["onboarding", "post_completion"]
    basis_subtitle: str
    source: Literal["sarvam_ai", "fallback"] = "sarvam_ai"
    items: list[RecommendationItemOut] = Field(default_factory=list)


AllowedProductEvent = Literal[
    "login_page_viewed",
    "auth_mode_register_opened",
    "login_succeeded",
    "login_failed",
    "register_succeeded",
    "onboarding_completed",
    "feature_talk_opened",
    "feature_live_opened",
    "feature_write_opened",
    "feature_recap_opened",
    "feature_stage_opened",
    "feature_draft_opened",
    "feature_picks_opened",
    "feature_shelf_opened",
    "feature_tracker_opened",
    "feature_profile_opened",
    "feature_new_book_opened",
    "feature_book_finished",
]


class TelemetryEventIn(BaseModel):
    name: AllowedProductEvent
    book_id: UUID | None = None
    meta: dict[str, str | int | float | bool | None] = Field(default_factory=dict)


class TelemetryBatchRequest(BaseModel):
    anon_id: str | None = Field(default=None, max_length=64)
    platform: Literal["android", "ios", "web", "backend"] | None = None
    events: list[TelemetryEventIn] = Field(min_length=1, max_length=20)
