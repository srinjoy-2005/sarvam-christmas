"""M3 sanity tests — Memory Router, write-guard, embeddings, anti-spoiler notes, Staging Area, and user memory."""

from __future__ import annotations

import json
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import SimpleSpanProcessor
from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter

from app.agents.memory import normalize_tags, run_memory_router
from app.auth import create_access_token
from app.db import get_db
from app.main import app
from app.models import Book, BookMemory, UserMemory
from app.tracing import set_tracer_for_testing


@pytest.fixture
def span_exporter():
    exporter = InMemorySpanExporter()
    provider = TracerProvider()
    provider.add_span_processor(SimpleSpanProcessor(exporter))
    tracer = provider.get_tracer("theia-m3-test")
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

    def scalars(self):
        return _FakeScalarResult(self._scalars_list)


class _FakeM3DB:
    def __init__(self):
        self.books: dict[UUID, Book] = {}
        self.notes: dict[UUID, BookMemory] = {}
        self.traits: dict[UUID, UserMemory] = {}
        self.commits = 0

    def add(self, obj):
        if isinstance(obj, Book):
            self.books[obj.id] = obj
        elif isinstance(obj, BookMemory):
            self.notes[obj.id] = obj
        elif isinstance(obj, UserMemory):
            self.traits[obj.id] = obj

    async def flush(self):
        return None

    async def commit(self):
        self.commits += 1

    async def refresh(self, obj):
        return None

    async def execute(self, stmt):
        sql = str(stmt)
        params = stmt.compile().params

        if "FROM book_memory" in sql:
            note_id = params.get("id_1")
            book_id = params.get("book_id_1")
            user_id = params.get("user_id_1")
            if note_id is not None:
                note = self.notes.get(note_id)
                if note is not None and note.user_id == user_id:
                    return _FakeExecuteResult(value=note)
                return _FakeExecuteResult(value=None)
            if book_id is not None:
                max_ch = params.get("chapter_1")
                rows = [
                    n
                    for n in self.notes.values()
                    if n.book_id == book_id and n.user_id == user_id and n.chapter <= max_ch
                ]
                rows.sort(key=lambda n: n.chapter)
                return _FakeExecuteResult(scalars_list=rows)

        if "FROM books" in sql:
            book_id = params.get("id_1")
            user_id = params.get("user_id_1")
            book = self.books.get(book_id)
            if book is not None and book.user_id == user_id:
                return _FakeExecuteResult(value=book)
            return _FakeExecuteResult(value=None)

        if "FROM user_memory" in sql:
            trait_id = params.get("id_1")
            user_id = params.get("user_id_1")
            if trait_id is not None:
                trait = self.traits.get(trait_id)
                if trait is not None and trait.user_id == user_id:
                    return _FakeExecuteResult(value=trait)
                return _FakeExecuteResult(value=None)
            rows = [
                t
                for t in self.traits.values()
                if t.user_id == user_id and t.active is True
            ]
            return _FakeExecuteResult(scalars_list=rows)

        return _FakeExecuteResult(scalars_list=[])


def _mk_json_response(payload: dict):
    msg = SimpleNamespace(content=json.dumps(payload), tool_calls=[])
    return SimpleNamespace(choices=[SimpleNamespace(message=msg)])


def test_normalize_tags_filters_and_deduplicates():
    assert normalize_tags(["theory", "THEORY", "unknown", " critique ", 123]) == [
        "THEORY",
        "CRITIQUE",
    ]


@pytest.mark.asyncio
async def test_memory_router_cleans_embeds_writeguard_dedup_and_span(span_exporter):
    db = _FakeM3DB()
    user_id = uuid4()
    book_id = uuid4()
    note_id = uuid4()

    db.add(
        BookMemory(
            id=note_id,
            user_id=user_id,
            book_id=book_id,
            chapter=4,
            raw_transcript="um um yaar the tides feel like clockwork honestly",
            cleaned_note="um um yaar the tides feel like clockwork honestly",
            tags=[],
            drop_followup_qa=False,
            include_in_review=True,
            pinned=False,
        )
    )

    # Pre-seed an active trait that should merge (evidence_count 1 -> 2)
    existing_trait = UserMemory(
        id=uuid4(),
        user_id=user_id,
        category="writing_voice",
        trait="Uses Hinglish casually in reflections",
        confidence=0.82,
        evidence_count=1,
        active=True,
    )
    db.add(existing_trait)

    async def fake_llm(messages, model=None, temperature=0.0, response_format=None):
        return _mk_json_response(
            {
                "book_memory_entry": {
                    "should_save": True,
                    "cleaned_note": "Yaar, the tides feel like clockwork honestly.",
                    "tags": ["theory", "REACTION", "INVALID_TAG"],
                },
                "user_memory_candidates": [
                    {
                        "category": "writing_voice",
                        "trait": "Uses Hinglish casually in reflections",
                        "confidence": 0.90,
                    },
                    {
                        "category": "reading_preference",
                        "trait": "Notices worldbuilding rhythm and structure",
                        "confidence": 0.80,  # Exact threshold -> MUST persist
                    },
                    {
                        "category": "cross_book_anchor",
                        "trait": "Compares books to Borges",
                        "confidence": 0.79,  # Below threshold -> MUST be dropped
                    },
                ],
            }
        )

    async def fake_embed(text: str) -> list[float]:
        assert text == "Yaar, the tides feel like clockwork honestly."
        return [0.01] * 768

    result = await run_memory_router(
        db=db,
        note_id=note_id,
        user_id=user_id,
        book_title="Piranesi",
        completion_fn=fake_llm,
        embedding_fn=fake_embed,
    )

    assert result is not None
    assert result.saved_book_note is True
    assert result.cleaned_note == "Yaar, the tides feel like clockwork honestly."
    assert result.tags == ["THEORY", "REACTION"]
    assert result.embedding_dim == 768

    saved_note = db.notes[note_id]
    assert len(saved_note.embedding) == 768

    # Trait assertions: 1 merged (count=2, conf=0.90), 1 created (conf=0.80), 1 dropped (conf=0.79)
    assert len(db.traits) == 2
    assert existing_trait.evidence_count == 2
    assert existing_trait.confidence == pytest.approx(0.90)
    assert all(t.confidence >= 0.80 for t in db.traits.values())
    assert all("Borges" not in t.trait for t in db.traits.values())

    # Verify Phoenix OTel span attributes per §7
    spans = span_exporter.get_finished_spans()
    mem_span = next(s for s in spans if s.name == "memory.router")
    assert mem_span.attributes["memory.saved_book_note"] is True
    assert "raw" in mem_span.attributes["memory.raw_vs_cleaned_diff"]
    traits_json = json.loads(mem_span.attributes["memory.user_traits_json"])
    assert len(traits_json) == 2


def test_staging_notes_anti_spoiler_patch_reembed_and_user_memory():
    db = _FakeM3DB()
    user_id = uuid4()
    token = create_access_token(user_id)
    headers = {"Authorization": f"Bearer {token}"}

    book = Book(
        id=uuid4(),
        user_id=user_id,
        title="Piranesi",
        status="reading",
        current_chapter=4,
        posted=False,
        subjects=[],
    )
    db.add(book)

    note_ch2 = BookMemory(
        id=uuid4(),
        user_id=user_id,
        book_id=book.id,
        chapter=2,
        raw_transcript="statues feel alive",
        cleaned_note="statues feel alive",
        tags=["REACTION"],
        ai_followup_q="Which statue stood out?",
        ai_followup_a=None,
        drop_followup_qa=False,
        include_in_review=True,
        pinned=False,
    )
    note_ch9 = BookMemory(
        id=uuid4(),
        user_id=user_id,
        book_id=book.id,
        chapter=9,
        raw_transcript="ending spoiler",
        cleaned_note="ending spoiler",
        tags=[],
        drop_followup_qa=False,
        include_in_review=True,
        pinned=False,
    )
    db.add(note_ch2)
    db.add(note_ch9)

    trait = UserMemory(
        id=uuid4(),
        user_id=user_id,
        category="writing_voice",
        trait="Prefers short punchy paragraphs",
        confidence=0.88,
        evidence_count=3,
        active=True,
    )
    db.add(trait)

    async def _override_db():
        yield db

    app.dependency_overrides[get_db] = _override_db
    mock_reembed = AsyncMock()
    try:
        with patch("app.main.reembed_note_background", mock_reembed):
            client = TestClient(app)

            # Anti-spoiler: even with max_chapter=10, must cap at book.current_chapter=4
            listed = client.get(f"/v1/books/{book.id}/notes?max_chapter=10", headers=headers)
            assert listed.status_code == 200
            notes_body = listed.json()
            assert len(notes_body) == 1
            assert notes_body[0]["id"] == str(note_ch2.id)

            # Patch Staging Area toggles + ai_followup_a + cleaned_note (triggers reembed)
            patched = client.patch(
                f"/v1/notes/{note_ch2.id}",
                headers=headers,
                json={
                    "cleaned_note": "The statues feel almost alive.",
                    "pinned": True,
                    "include_in_review": False,
                    "drop_followup_qa": True,
                    "ai_followup_a": "The Woman Carrying a Beehive.",
                    "tags": ["quote", "badtag"],
                },
            )
            assert patched.status_code == 200
            pb = patched.json()
            assert pb["cleaned_note"] == "The statues feel almost alive."
            assert pb["pinned"] is True
            assert pb["include_in_review"] is False
            assert pb["drop_followup_qa"] is True
            assert pb["ai_followup_a"] == "The Woman Carrying a Beehive."
            assert pb["tags"] == ["QUOTE"]
            mock_reembed.assert_awaited_once()

            # List & soft-delete user memory
            mem_list = client.get("/v1/memory/user", headers=headers)
            assert mem_list.status_code == 200
            assert len(mem_list.json()) == 1

            deleted = client.delete(f"/v1/memory/user/{trait.id}", headers=headers)
            assert deleted.status_code == 204
            assert trait.active is False

            mem_after = client.get("/v1/memory/user", headers=headers)
            assert mem_after.status_code == 200
            assert mem_after.json() == []
    finally:
        app.dependency_overrides.clear()
