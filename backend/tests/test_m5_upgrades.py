"""Tests for auth register/login, 45s audio chunking, language lock, and model upgrades."""

from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient

from app.agents import intake as intake_module
from app.auth import hash_password, verify_password
from app.db import get_db
from app.main import app
from app.models import User
from app.services.sarvam import (
    MAX_AUDIO_DURATION_SEC,
    MODELS,
    SARVAM_LANGUAGES,
    PrismResult,
    default_voice_for_language,
    transcribe_audio,
)


class _FakeResult:
    def __init__(self, value=None, scalars_list=None):
        self._value = value
        self._scalars = scalars_list if scalars_list is not None else []

    def scalar_one_or_none(self):
        return self._value

    def scalar_one(self):
        return self._value

    def scalars(self):
        return SimpleNamespace(all=lambda: list(self._scalars))


class _FakeAuthDB:
    def __init__(self):
        self.users_by_email: dict[str, User] = {}
        self.users_by_id: dict[UUID, User] = {}

    def add(self, obj):
        if isinstance(obj, User):
            self.users_by_email[obj.email] = obj
            self.users_by_id[obj.id] = obj

    async def commit(self):
        return None

    async def refresh(self, obj):
        return None

    async def execute(self, stmt):
        sql = str(stmt)
        params = stmt.compile().params
        if "count(" in sql.lower():
            return _FakeResult(value=0)
        if "FROM users" in sql:
            email = next((v for k, v in params.items() if "email" in k), None)
            if email is not None:
                return _FakeResult(value=self.users_by_email.get(email))
            uid = next((v for k, v in params.items() if "id" in k), None)
            return _FakeResult(value=self.users_by_id.get(uid))
        return _FakeResult(scalars_list=[])


def test_models_upgraded_and_languages_complete():
    assert MODELS["memory_router"] == "deepseekv4.1-flash-1214"
    assert MODELS["critic"] == "deepseekv4.1-flash-1214"
    assert MODELS["stt"] == "saaras:v4"
    assert MODELS["intake"] == "sarvam-105b-conversations"
    assert MODELS["drafter"] == "glm5.3"
    assert MAX_AUDIO_DURATION_SEC == 45.0
    assert "bn-IN" in SARVAM_LANGUAGES
    assert "ta-IN" in SARVAM_LANGUAGES
    assert "hi-IN" in SARVAM_LANGUAGES
    assert default_voice_for_language("bn-IN") == "roopa_bn_conversational"
    assert len(SARVAM_LANGUAGES) >= 23


def test_password_hash_and_verify():
    hashed = hash_password("secret123")
    assert hashed.startswith("pbkdf2_sha256$")
    assert verify_password("secret123", hashed) is True
    assert verify_password("wrong", hashed) is False
    assert verify_password("secret123", None) is False


def test_register_and_login_flow():
    fake_db = _FakeAuthDB()

    async def _override_db():
        yield fake_db

    app.dependency_overrides[get_db] = _override_db
    try:
        client = TestClient(app)

        reg = client.post(
            "/v1/auth/register",
            json={
                "email": "Ritam@Example.com",
                "password": "my-strong-password",
                "display_name": "Ritam",
                "preferred_language": "bn-IN",
            },
        )
        assert reg.status_code == 201
        data = reg.json()
        assert data["user"]["preferred_language"] == "bn-IN"
        assert data["user"]["preferred_voice"] == "roopa_bn_conversational"
        assert data["user"]["display_name"] == "Ritam"
        assert data["access_token"]

        # Duplicate -> 409
        dup = client.post(
            "/v1/auth/register",
            json={
                "email": "ritam@example.com",
                "password": "my-strong-password",
                "preferred_language": "bn-IN",
            },
        )
        assert dup.status_code == 409

        # Wrong password -> 401
        bad = client.post(
            "/v1/auth/login",
            json={"email": "ritam@example.com", "password": "wrong-password"},
        )
        assert bad.status_code == 401

        # Valid login -> 200
        ok = client.post(
            "/v1/auth/login",
            json={"email": "ritam@example.com", "password": "my-strong-password"},
        )
        assert ok.status_code == 200
        assert ok.json()["user_id"] == data["user_id"]
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_transcribe_audio_chunks_up_to_45s_and_rejects_over_45s():
    mock_client = MagicMock()
    mock_client.speech_to_text.transcribe = AsyncMock(
        side_effect=[
            SimpleNamespace(transcript="First half in Bengali", language_code="bn-IN"),
            SimpleNamespace(transcript="second half in English.", language_code="bn-IN"),
        ]
    )

    with (
        patch("app.services.sarvam._get_sarvam_client", return_value=mock_client),
        patch("app.services.sarvam._probe_audio_duration_sec", return_value=42.0),
        patch(
            "app.services.sarvam._split_audio_chunks",
            return_value=[b"chunk1", b"chunk2"],
        ),
    ):
        result = await transcribe_audio(
            b"fake-42s-audio",
            filename="recording.webm",
            content_type="audio/webm",
            language_code="bn-IN",
        )

    assert result.transcript == "First half in Bengali second half in English."
    assert result.detected_lang == "bn-IN"
    assert mock_client.speech_to_text.transcribe.await_count == 2
    for call in mock_client.speech_to_text.transcribe.await_args_list:
        assert call.kwargs["language_code"] == "bn-IN"
        assert call.kwargs["mode"] == "codemix"

    with (
        patch("app.services.sarvam._probe_audio_duration_sec", return_value=52.0),
        pytest.raises(ValueError, match="45 seconds"),
    ):
        await transcribe_audio(
            b"fake-52s-audio",
            filename="recording.webm",
            content_type="audio/webm",
            language_code="bn-IN",
        )


@pytest.mark.asyncio
async def test_intake_injects_bengali_language_directive():
    captured_system: list[str] = []

    async def fake_llm(messages, model=None, tools=None, temperature=0.2):
        captured_system.append(messages[0]["content"])
        return SimpleNamespace(
            choices=[
                SimpleNamespace(
                    message=SimpleNamespace(content="দারুণ পর্যবেক্ষণ!", tool_calls=[])
                )
            ]
        )

    async def fake_gate(**kwargs):
        return PrismResult(p_log_only=1.0, p_ask_question=0.0, decision="log_only")

    fake_db = SimpleNamespace(
        execute=AsyncMock(return_value=_FakeResult(value=None)),
        commit=AsyncMock(),
    )
    resp = await intake_module.run_intake_turn(
        db=fake_db,
        user_id=uuid4(),
        utterance="আমার মনে হচ্ছে এই chapter টা খুব রহস্যময়",
        preferred_language="bn-IN",
        completion_fn=fake_llm,
        gate_fn=fake_gate,
    )
    assert resp.reply_text == "দারুণ পর্যবেক্ষণ!"
    assert "Bengali" in captured_system[0]
    assert "bn-IN" in captured_system[0]
    assert "different unrelated Indic language" in captured_system[0]


@pytest.mark.asyncio
async def test_intake_fallback_creates_pather_panchali_without_tagore_hallucination():
    """When primary LLM skips tools on Bengali input, fallback creates book + logs thought."""
    from app.models import Book, BookMemory
    from app.services.books import BookMetadata

    created_books: dict[UUID, Book] = {}
    created_notes: dict[UUID, BookMemory] = {}

    class _FakeIntakeDB:
        def add(self, obj):
            if isinstance(obj, Book):
                created_books[obj.id] = obj
            elif isinstance(obj, BookMemory):
                created_notes[obj.id] = obj

        async def flush(self):
            return None

        async def refresh(self, obj):
            return None

        async def commit(self):
            return None

        async def execute(self, stmt):
            sql = str(stmt)
            if "FROM books" in sql and "books.id =" in sql:
                params = stmt.compile().params
                bid = params.get("id_1")
                return _FakeResult(value=created_books.get(bid))
            if "FROM books" in sql:
                return _FakeResult(scalars_list=list(created_books.values()))
            if "FROM book_memory" in sql:
                return _FakeResult(value=None)
            return _FakeResult(scalars_list=[])

    async def fake_llm(messages, model=None, tools=None, temperature=0.2, response_format=None):
        # Simulate primary intake model skipping tool calls on Bengali input
        if tools is not None:
            return SimpleNamespace(
                choices=[
                    SimpleNamespace(
                        message=SimpleNamespace(content="নোট করে রাখছি।", tool_calls=[])
                    )
                ]
            )
        # Fallback JSON extractor
        if model == MODELS["memory_router"]:
            return SimpleNamespace(
                choices=[
                    SimpleNamespace(
                        message=SimpleNamespace(
                            content=(
                                '{"book_title_en": "Pather Panchali", '
                                '"explicit_author": null, '
                                '"chapter": 1, '
                                '"is_reading_thought": true, '
                                '"synthesized_note": "পথের পাঁচালীতে অপুর শৈশবের বর্ণনা খুব ভিজ্যুয়াল এবং দারুণ লেগেছে।"}'
                            ),
                            tool_calls=[],
                        )
                    )
                ]
            )
        # Grounded reply regeneration receives verified author Bibhutibhushan Bandyopadhyay
        assert "Bibhutibhushan Bandyopadhyay" in messages[0]["content"]
        return SimpleNamespace(
            choices=[
                SimpleNamespace(
                    message=SimpleNamespace(
                        content="বিভূতিভূষণ বন্দ্যোপাধ্যায়ের পথের পাঁচালী বইটি যোগ করেছি এবং তোমার ভাবনাটা সেভ করেছি।",
                        tool_calls=[],
                    )
                )
            ]
        )

    async def fake_gate(**kwargs):
        return PrismResult(p_log_only=1.0, p_ask_question=0.0, decision="log_only")

    fake_meta = BookMetadata(
        title="Pather Panchali",
        author="Bibhutibhushan Bandyopadhyay",
        cover_url="https://covers.openlibrary.org/b/id/12345-L.jpg",
    )

    with patch.object(
        intake_module,
        "lookup_book_metadata",
        AsyncMock(return_value=fake_meta),
    ):
        resp = await intake_module.run_intake_turn(
            db=_FakeIntakeDB(),
            user_id=uuid4(),
            utterance="তো আমি পথের পাঁচালী এটা পড়ছিলাম। অপুর শৈশবটা বেশ great লাগলো।",
            preferred_language="bn-IN",
            completion_fn=fake_llm,
            gate_fn=fake_gate,
        )

    assert resp.active_book is not None
    assert resp.active_book.title == "Pather Panchali"
    assert resp.active_book.author == "Bibhutibhushan Bandyopadhyay"
    assert resp.created_note_id is not None
    assert len(created_books) == 1
    assert len(created_notes) == 1
    assert "রবীন্দ্রনাথ" not in resp.reply_text
    assert "Tagore" not in resp.reply_text
