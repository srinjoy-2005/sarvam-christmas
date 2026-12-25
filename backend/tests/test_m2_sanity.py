"""M2 sanity tests — auth, schemas, metadata fallback, Prism gate, intake tools, and OTel spans."""

from __future__ import annotations

import json
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch
from uuid import UUID, uuid4

import httpx
import pytest
from fastapi.security import HTTPAuthorizationCredentials
from fastapi.testclient import TestClient
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import SimpleSpanProcessor
from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter
from pydantic import ValidationError

from app.agents import intake as intake_module
from app.agents.gate import evaluate_followup_gate
from app.auth import create_access_token, get_current_user_id
from app.config import get_settings
from app.db import get_db
from app.main import app
from app.models import Book, BookMemory, User
from app.schemas import BookOut, BookPatch, RecapSegment
from app.services.books import BookMetadata, lookup_book_metadata
from app.services.sarvam import (
    PrismResult,
    TranscriptionResult,
    apply_prism_threshold,
    call_prism_gate,
    resolve_audio_codec,
)
from app.tracing import set_tracer_for_testing


@pytest.fixture
def span_exporter():
    exporter = InMemorySpanExporter()
    provider = TracerProvider()
    provider.add_span_processor(SimpleSpanProcessor(exporter))
    tracer = provider.get_tracer("theia-test")
    set_tracer_for_testing(tracer)
    try:
        yield exporter
    finally:
        set_tracer_for_testing(None)


class _FakeScalarResult:
    def __init__(self, values):
        self._values = list(values)

    def all(self):
        return list(self._values)


class _FakeExecuteResult:
    def __init__(self, value=None, scalars_list=None):
        self._value = value
        self._scalars_list = scalars_list if scalars_list is not None else []

    def scalar_one_or_none(self):
        return self._value

    def scalar_one(self):
        return self._value

    def scalars(self):
        return _FakeScalarResult(self._scalars_list)


class _FakeAsyncDB:
    """Minimal in-memory fake AsyncSession for unit-testing M2 tool & route logic."""

    def __init__(self):
        self.users: dict[str, User] = {}
        self.books: dict[UUID, Book] = {}
        self.notes: dict[UUID, BookMemory] = {}
        self.commits = 0

    def add(self, obj):
        if isinstance(obj, User):
            self.users[obj.email] = obj
        elif isinstance(obj, Book):
            self.books[obj.id] = obj
        elif isinstance(obj, BookMemory):
            self.notes[obj.id] = obj

    async def flush(self):
        return None

    async def commit(self):
        self.commits += 1

    async def refresh(self, obj):
        return None

    async def execute(self, stmt):
        sql_text = str(stmt)
        params = stmt.compile().params

        if "FROM users" in sql_text:
            email = next((v for k, v in params.items() if "email" in k), None)
            return _FakeExecuteResult(value=self.users.get(email))

        if "count(book_memory.id)" in sql_text.lower():
            book_id = params.get("book_id_1")
            user_id = params.get("user_id_1")
            max_ch = params.get("chapter_1")
            count = sum(
                1
                for n in self.notes.values()
                if n.book_id == book_id and n.user_id == user_id and n.chapter <= max_ch
            )
            return _FakeExecuteResult(value=count)

        if "FROM book_memory" in sql_text:
            if "JOIN books" in sql_text:
                user_id = params.get("user_id_1")
                visible = [
                    n
                    for n in self.notes.values()
                    if n.user_id == user_id
                    and n.book_id in self.books
                    and n.chapter <= self.books[n.book_id].current_chapter
                ]
                return _FakeExecuteResult(scalars_list=visible)
            note_id = params.get("id_1")
            user_id = params.get("user_id_1")
            note = self.notes.get(note_id)
            if note is not None and note.user_id == user_id:
                return _FakeExecuteResult(value=note)
            return _FakeExecuteResult(value=None)

        if "FROM draft_versions" in sql_text:
            return _FakeExecuteResult(scalars_list=[])

        if "FROM user_memory" in sql_text:
            return _FakeExecuteResult(scalars_list=[])

        if "FROM books" in sql_text:
            book_id = params.get("id_1")
            user_id = params.get("user_id_1")
            if book_id is not None:
                book = self.books.get(book_id)
                if book is not None and book.user_id == user_id:
                    return _FakeExecuteResult(value=book)
                return _FakeExecuteResult(value=None)
            books = [b for b in self.books.values() if b.user_id == user_id]
            return _FakeExecuteResult(scalars_list=books)

        return _FakeExecuteResult(scalars_list=[])


# ---------------------------------------------------------------------------
# 1. Auth & dev-login
# ---------------------------------------------------------------------------


def test_jwt_roundtrip_derives_user_id():
    user_id = uuid4()
    token = create_access_token(user_id)
    creds = HTTPAuthorizationCredentials(scheme="Bearer", credentials=token)
    assert get_current_user_id(creds) == user_id


def test_dev_login_creates_user_and_blocks_non_dev(monkeypatch):
    fake_db = _FakeAsyncDB()

    async def _override_db():
        yield fake_db

    app.dependency_overrides[get_db] = _override_db
    try:
        client = TestClient(app)
        resp = client.post("/v1/auth/dev-login", json={"email": "Reader@Example.com"})
        assert resp.status_code == 200
        data = resp.json()
        assert data["token_type"] == "bearer"
        uid = UUID(data["user_id"])
        creds = HTTPAuthorizationCredentials(scheme="Bearer", credentials=data["access_token"])
        assert get_current_user_id(creds) == uid

        monkeypatch.setenv("APP_ENV", "production")
        get_settings.cache_clear()
        denied = client.post("/v1/auth/dev-login", json={"email": "Reader@Example.com"})
        assert denied.status_code == 403
    finally:
        app.dependency_overrides.clear()
        monkeypatch.delenv("APP_ENV", raising=False)
        get_settings.cache_clear()


# ---------------------------------------------------------------------------
# 2. Schema contracts (rating, posted, start_sec, end_sec)
# ---------------------------------------------------------------------------


def test_schema_contract_additions():
    book = BookOut(id=uuid4(), title="Piranesi", rating=4.5, posted=True)
    assert book.rating == 4.5
    assert book.posted is True

    patch_ok = BookPatch(rating=5.0, posted=False)
    assert patch_ok.rating == 5.0
    with pytest.raises(ValidationError):
        BookPatch(rating=5.5)

    seg = RecapSegment(chapter=2, text="The tides returned.", start_sec=0.0, end_sec=8.4)
    assert seg.start_sec == 0.0
    assert seg.end_sec == 8.4


def test_resolve_audio_codec_for_expo_m4a():
    assert resolve_audio_codec("note.m4a", "audio/m4a") == "x-m4a"
    assert resolve_audio_codec("note.m4a", None) == "x-m4a"
    assert resolve_audio_codec("note.bin", "audio/mp4") == "mp4"
    assert resolve_audio_codec("note.wav", "audio/wav") == "wav"


# ---------------------------------------------------------------------------
# 3. Book metadata lookup fallback chain & User-Agent enforcement
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_lookup_book_metadata_fallback_chain():
    seen_user_agents: list[str] = []
    seen_urls: list[str] = []

    def handler(request: httpx.Request) -> httpx.Response:
        seen_user_agents.append(request.headers.get("user-agent", ""))
        seen_urls.append(str(request.url))

        if request.url.host == "openlibrary.org" and "/search.json" in request.url.path:
            return httpx.Response(
                200,
                json={
                    "docs": [
                        {
                            "title": "Piranesi",
                            "author_name": ["Susanna Clarke"],
                            "key": "/works/OL20604056W",
                            "subject": ["Fantasy", "Fiction"],
                            # Intentionally no cover_i to trigger Google Books fallback
                        }
                    ]
                },
            )
        if request.url.host == "openlibrary.org" and "/works/" in request.url.path:
            # Intentionally no description to trigger Google Books / Wikipedia fallback
            return httpx.Response(200, json={"subjects": ["Labyrinths"]})
        if request.url.host == "www.googleapis.com":
            return httpx.Response(
                200,
                json={
                    "items": [
                        {
                            "volumeInfo": {
                                "title": "Piranesi",
                                "imageLinks": {"thumbnail": "http://books.example/cover.jpg"},
                                # Intentionally no description to trigger Wikipedia summary fallback
                            }
                        }
                    ]
                },
            )
        if request.url.host == "en.wikipedia.org":
            assert "/api/rest_v1/page/summary/" in request.url.path
            return httpx.Response(
                200,
                json={
                    "type": "standard",
                    "extract": "Piranesi is a 2020 fantasy novel by Susanna Clarke.",
                },
            )
        return httpx.Response(404)

    transport = httpx.MockTransport(handler)
    async with httpx.AsyncClient(transport=transport) as client:
        meta = await lookup_book_metadata("Piranesi", client=client)

    assert meta.title == "Piranesi"
    assert meta.author == "Susanna Clarke"
    assert meta.cover_url == "https://books.example/cover.jpg"
    assert meta.blurb == "Piranesi is a 2020 fantasy novel by Susanna Clarke."
    assert meta.subjects == ["Fantasy", "Fiction"]
    assert all("TheiaBookCompanion" in ua for ua in seen_user_agents)
    assert all("plot" not in url.lower() for url in seen_urls)


# ---------------------------------------------------------------------------
# 4. Prism gate threshold & spans
# ---------------------------------------------------------------------------


def test_prism_threshold_boundary():
    low = apply_prism_threshold({"log_only": 0.29, "ask_one_question": 0.71}, threshold=0.72)
    assert low.decision == "log_only"

    hit = apply_prism_threshold({"log_only": 0.28, "ask_one_question": 0.72}, threshold=0.72)
    assert hit.decision == "ask_one_question"


@pytest.mark.asyncio
async def test_prism_gate_systemone_call_and_span(span_exporter):
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.path.endswith("/systemone")
        payload = json.loads(request.content.decode())
        assert payload["model"] == "sarvam-prism"
        return httpx.Response(
            200,
            json={
                "model": "sarvam-prism",
                "answers": {
                    "gate": {
                        "type": "choice",
                        "choice": "ask_one_question",
                        "confidence": 0.81,
                        "probabilities": {"log_only": 0.19, "ask_one_question": 0.81},
                    }
                },
                "usage": {},
            },
        )

    async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
        result = await call_prism_gate("Why does Piranesi trust the Other?", http_client=client)

    assert result.decision == "ask_one_question"
    assert result.p_ask_question == pytest.approx(0.81)
    spans = span_exporter.get_finished_spans()
    gate_span = next(s for s in spans if s.name == "gate.prism")
    assert gate_span.attributes["gate.decision"] == "ask_one_question"
    assert gate_span.attributes["prism.p_ask_question"] == pytest.approx(0.81)
    assert gate_span.attributes["prism.p_log_only"] == pytest.approx(0.19)


@pytest.mark.asyncio
async def test_prism_gate_short_circuits_non_thought(span_exporter):
    result = await evaluate_followup_gate(
        utterance="Switching to Dune",
        book_title="Dune",
        chapter=1,
        had_logged_thought=False,
    )
    assert result.decision == "log_only"
    assert result.p_log_only == 1.0
    spans = span_exporter.get_finished_spans()
    assert any(s.name == "gate.prism" for s in spans)


# ---------------------------------------------------------------------------
# 5. Intake Agent tool loop: create_book, idempotent note, anti-spoiler recap
# ---------------------------------------------------------------------------


def _mk_tool_response(tool_name: str, args: dict, call_id: str = "tc_1"):
    tc = SimpleNamespace(
        id=call_id,
        function=SimpleNamespace(name=tool_name, arguments=json.dumps(args)),
    )
    msg = SimpleNamespace(content="", tool_calls=[tc])
    return SimpleNamespace(choices=[SimpleNamespace(message=msg)])


def _mk_text_response(text: str):
    msg = SimpleNamespace(content=text, tool_calls=[])
    return SimpleNamespace(choices=[SimpleNamespace(message=msg)])


@pytest.mark.asyncio
async def test_intake_create_log_idempotent_and_followup_span(span_exporter):
    fake_db = _FakeAsyncDB()
    user_id = uuid4()
    client_note_id = uuid4()

    created_book_id: list[str] = []

    async def fake_llm(messages, model=None, tools=None, temperature=0.2, tool_choice=None):
        if tools is None:
            return _mk_text_response("What made the tides feel uncanny to you?")
        tool_msgs = [m for m in messages if m["role"] == "tool"]
        if len(tool_msgs) == 0:
            return _mk_tool_response(
                "create_book",
                {"title": "Piranesi", "author": "Susanna Clarke", "current_chapter": 4},
                call_id="tc_create",
            )
        if len(tool_msgs) == 1:
            created = json.loads(tool_msgs[0]["content"])
            created_book_id.append(created["id"])
            return _mk_tool_response(
                "log_reading_thought",
                {
                    "book_id": created["id"],
                    "chapter": 4,
                    "raw_text": "The tides feel almost like clockwork.",
                },
                call_id="tc_log",
            )
        return _mk_text_response("Saved your Chapter 4 thought on Piranesi.")

    async def fake_gate(**kwargs):
        assert kwargs["had_logged_thought"] is True
        return PrismResult(
            p_log_only=0.2,
            p_ask_question=0.8,
            decision="ask_one_question",
        )

    fake_meta = BookMetadata(
        title="Piranesi",
        author="Susanna Clarke",
        blurb="External blurb that must never enter drafter.",
    )

    with patch.object(intake_module, "lookup_book_metadata", AsyncMock(return_value=fake_meta)):
        resp1 = await intake_module.run_intake_turn(
            db=fake_db,
            user_id=user_id,
            utterance="Starting Piranesi ch 4 — the tides feel almost like clockwork.",
            idempotency_note_id=client_note_id,
            completion_fn=fake_llm,
            gate_fn=fake_gate,
        )

        # Retry the exact same note_id -> must deduplicate instead of duplicating book_memory
        async def fake_retry_llm(messages, model=None, tools=None, temperature=0.2, tool_choice=None):
            if tools is None:
                return _mk_text_response("Anything else stand out?")
            tool_msgs = [m for m in messages if m["role"] == "tool"]
            if len(tool_msgs) == 0:
                return _mk_tool_response(
                    "log_reading_thought",
                    {
                        "book_id": created_book_id[0],
                        "chapter": 4,
                        "raw_text": "The tides feel almost like clockwork.",
                    },
                    call_id="tc_retry",
                )
            return _mk_text_response("Already saved that thought.")

        resp2 = await intake_module.run_intake_turn(
            db=fake_db,
            user_id=user_id,
            utterance="The tides feel almost like clockwork.",
            active_book_id=UUID(created_book_id[0]),
            idempotency_note_id=client_note_id,
            completion_fn=fake_retry_llm,
            gate_fn=fake_gate,
        )

    assert resp1.active_book is not None
    assert resp1.active_book.title == "Piranesi"
    assert resp1.chapter == 4
    assert resp1.created_note_id == client_note_id
    assert resp1.gate_decision == "ask_one_question"
    assert resp1.optional_followup_question == "What made the tides feel uncanny to you?"

    assert resp2.created_note_id == client_note_id
    assert len(fake_db.notes) == 1

    spans = span_exporter.get_finished_spans()
    intake_span = next(s for s in spans if s.name == "intake.agent")
    assert list(intake_span.attributes["intake.tools_called"]) == [
        "create_book",
        "log_reading_thought",
    ]
    assert intake_span.attributes["intake.active_book_id"] == created_book_id[0]
    assert intake_span.attributes["intake.chapter"] == 4


@pytest.mark.asyncio
async def test_trigger_recap_enforces_anti_spoiler_filter():
    fake_db = _FakeAsyncDB()
    user_id = uuid4()
    book = Book(
        id=uuid4(),
        user_id=user_id,
        title="Piranesi",
        status="reading",
        current_chapter=3,
        subjects=[],
    )
    fake_db.add(book)
    # Two notes at or before chapter 3, one future spoiler note at chapter 7
    fake_db.add(
        BookMemory(
            id=uuid4(),
            user_id=user_id,
            book_id=book.id,
            chapter=2,
            raw_transcript="note ch2",
            cleaned_note="note ch2",
        )
    )
    fake_db.add(
        BookMemory(
            id=uuid4(),
            user_id=user_id,
            book_id=book.id,
            chapter=3,
            raw_transcript="note ch3",
            cleaned_note="note ch3",
        )
    )
    fake_db.add(
        BookMemory(
            id=uuid4(),
            user_id=user_id,
            book_id=book.id,
            chapter=7,
            raw_transcript="future spoiler",
            cleaned_note="future spoiler",
        )
    )

    state = intake_module.IntakeState()
    result = await intake_module._handle_trigger_recap(fake_db, user_id, state, str(book.id))
    assert result["up_to_chapter"] == 3
    assert result["note_count"] == 2


# ---------------------------------------------------------------------------
# 6. HTTP integration: /v1/bootstrap, /v1/books/{id}, /v1/intake/turn
# ---------------------------------------------------------------------------


def test_bootstrap_and_patch_book_and_intake_audio_route(span_exporter):
    fake_db = _FakeAsyncDB()
    user_id = uuid4()
    token = create_access_token(user_id)
    headers = {"Authorization": f"Bearer {token}"}

    book = Book(
        id=uuid4(),
        user_id=user_id,
        title="Dune",
        author="Frank Herbert",
        status="reading",
        current_chapter=2,
        rating=None,
        posted=False,
        subjects=["Sci-Fi"],
    )
    fake_db.add(book)
    # Ch 2 (visible) and Ch 9 (hidden by anti-spoiler lock)
    fake_db.add(
        BookMemory(
            id=uuid4(),
            user_id=user_id,
            book_id=book.id,
            chapter=2,
            raw_transcript="Arrakis feels dry",
            cleaned_note="Arrakis feels dry",
            tags=[],
            drop_followup_qa=False,
            include_in_review=True,
            pinned=False,
        )
    )
    fake_db.add(
        BookMemory(
            id=uuid4(),
            user_id=user_id,
            book_id=book.id,
            chapter=9,
            raw_transcript="Spoiler note",
            cleaned_note="Spoiler note",
            tags=[],
            drop_followup_qa=False,
            include_in_review=True,
            pinned=False,
        )
    )

    async def _override_db():
        yield fake_db

    app.dependency_overrides[get_db] = _override_db
    try:
        client = TestClient(app)

        # Bootstrap anti-spoiler filter
        boot = client.get("/v1/bootstrap", headers=headers)
        assert boot.status_code == 200
        body = boot.json()
        assert len(body["books"]) == 1
        assert len(body["book_memory"]) == 1
        assert body["book_memory"][0]["chapter"] == 2

        # Patch book rating/posted/chapter
        patched = client.patch(
            f"/v1/books/{book.id}",
            headers=headers,
            json={"current_chapter": 4, "rating": 4.5, "posted": True},
        )
        assert patched.status_code == 200
        assert patched.json()["current_chapter"] == 4
        assert patched.json()["rating"] == 4.5
        assert patched.json()["posted"] is True

        # Multipart audio intake turn with Idempotency-Key
        idem_key = str(uuid4())
        mock_stt = AsyncMock(
            return_value=TranscriptionResult(
                transcript="Dune ka worldbuilding mast hai",
                detected_lang="hi-IN",
                duration_ms=2100,
            )
        )
        mock_intake = AsyncMock(
            return_value={
                "active_book": BookOut.model_validate(book).model_dump(mode="json"),
                "chapter": 4,
                "reply_text": "Saved your thought.",
                "optional_followup_question": None,
                "created_note_id": idem_key,
                "detected_lang": "hi-IN",
                "gate_decision": "log_only",
            }
        )
        from app.schemas import IntakeTurnResponse

        mock_intake.return_value = IntakeTurnResponse.model_validate(mock_intake.return_value)

        with (
            patch("app.main.transcribe_audio", mock_stt),
            patch("app.main.run_intake_turn", mock_intake),
        ):
            turn = client.post(
                "/v1/intake/turn",
                headers={**headers, "Idempotency-Key": idem_key},
                data={"active_book_id": str(book.id)},
                files={"audio": ("thought.m4a", b"fake-m4a-bytes", "audio/m4a")},
            )
        assert turn.status_code == 200
        assert turn.json()["detected_lang"] == "hi-IN"
        assert mock_intake.await_args.kwargs["idempotency_note_id"] == UUID(idem_key)

        spans = span_exporter.get_finished_spans()
        root_span = next(s for s in spans if s.name == "turn.capture")
        assert root_span.attributes["user.id"] == str(user_id)
        assert root_span.attributes["book.id"] == str(book.id)
        assert root_span.attributes["book.chapter"] == 4
        assert "total.latency_ms" in root_span.attributes
    finally:
        app.dependency_overrides.clear()
