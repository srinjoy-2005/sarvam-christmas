"""M4 sanity tests — 3-agent drafting team, Rule 3 grounding, bounded retry, v1->v2 revision, audio recap, and OTel spans."""

from __future__ import annotations

import base64
import json
from types import SimpleNamespace
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import SimpleSpanProcessor
from opentelemetry.sdk.trace.export.in_memory_span_exporter import InMemorySpanExporter

from app.agents.drafter import generate_draft, revise_draft
from app.agents.recap import generate_audio_recap, get_recap_cache_path
from app.auth import create_access_token
from app.db import get_db
from app.main import app
from app.models import Book, BookMemory, DraftVersion, UserMemory
from app.services.sarvam import MODELS, TTSResult
from app.tracing import set_tracer_for_testing


@pytest.fixture
def span_exporter():
    exporter = InMemorySpanExporter()
    provider = TracerProvider()
    provider.add_span_processor(SimpleSpanProcessor(exporter))
    tracer = provider.get_tracer("theia-m4-test")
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


class _FakeM4DB:
    def __init__(self):
        self.books: dict[UUID, Book] = {}
        self.notes: dict[UUID, BookMemory] = {}
        self.traits: dict[UUID, UserMemory] = {}
        self.drafts: list[DraftVersion] = []

    def add(self, obj):
        if isinstance(obj, Book):
            self.books[obj.id] = obj
        elif isinstance(obj, BookMemory):
            self.notes[obj.id] = obj
        elif isinstance(obj, UserMemory):
            self.traits[obj.id] = obj
        elif isinstance(obj, DraftVersion):
            self.drafts.append(obj)

    async def flush(self):
        return None

    async def commit(self):
        return None

    async def refresh(self, obj):
        return None

    async def execute(self, stmt):
        sql = str(stmt)
        params = stmt.compile().params

        if "SELECT books.current_chapter" in sql:
            bid = params.get("id_1")
            b = self.books.get(bid)
            return _FakeExecuteResult(value=b.current_chapter if b else None)

        if "FROM books" in sql:
            bid = params.get("id_1")
            uid = params.get("user_id_1")
            b = self.books.get(bid)
            if b is not None and b.user_id == uid:
                return _FakeExecuteResult(value=b)
            return _FakeExecuteResult(value=None)

        if "FROM book_memory" in sql:
            bid = params.get("book_id_1")
            uid = params.get("user_id_1")
            max_ch = params.get("chapter_1")
            rows = [
                n
                for n in self.notes.values()
                if n.book_id == bid and n.user_id == uid and n.chapter <= max_ch
            ]
            if "include_in_review IS true" in sql:
                rows = [n for n in rows if n.include_in_review is True]
            rows.sort(key=lambda n: n.chapter)
            return _FakeExecuteResult(scalars_list=rows)

        if "FROM user_memory" in sql:
            uid = params.get("user_id_1")
            rows = [
                t
                for t in self.traits.values()
                if t.user_id == uid and t.active is True and t.category == "writing_voice"
            ]
            return _FakeExecuteResult(scalars_list=rows)

        if "max(draft_versions.version)" in sql.lower():
            bid = params.get("book_id_1")
            vers = [d.version for d in self.drafts if d.book_id == bid]
            return _FakeExecuteResult(value=max(vers) if vers else None)

        if "FROM draft_versions" in sql:
            bid = params.get("book_id_1")
            matching = [d for d in self.drafts if d.book_id == bid]
            matching.sort(key=lambda d: d.version, reverse=True)
            return _FakeExecuteResult(value=matching[0] if matching else None)

        return _FakeExecuteResult(scalars_list=[])


def _mk_json_resp(payload: dict, tin: int = 100, tout: int = 50):
    msg = SimpleNamespace(content=json.dumps(payload), tool_calls=[])
    usage = SimpleNamespace(prompt_tokens=tin, completion_tokens=tout)
    return SimpleNamespace(choices=[SimpleNamespace(message=msg)], usage=usage)


@pytest.mark.asyncio
async def test_drafter_rule3_isolation_bounded_retry_and_revision_spans(span_exporter):
    db = _FakeM4DB()
    user_id = uuid4()
    blurb_secret = "EXTERNAL_BLURB_DO_NOT_LEAK_XYZ"

    book = Book(
        id=uuid4(),
        user_id=user_id,
        title="Piranesi",
        author="Susanna Clarke",
        status="reading",
        current_chapter=4,
        blurb=blurb_secret,
        posted=False,
        subjects=["Fantasy"],
    )
    db.add(book)

    included_note = BookMemory(
        id=uuid4(),
        user_id=user_id,
        book_id=book.id,
        chapter=4,
        raw_transcript="The tides feel like clockwork.",
        cleaned_note="The tides feel like clockwork.",
        tags=["REACTION"],
        ai_followup_q="DROPPED_Q_SECRET",
        ai_followup_a="DROPPED_A_SECRET",
        drop_followup_qa=True,
        include_in_review=True,
        pinned=True,
    )
    excluded_note = BookMemory(
        id=uuid4(),
        user_id=user_id,
        book_id=book.id,
        chapter=3,
        raw_transcript="EXCLUDED_NOTE_SECRET",
        cleaned_note="EXCLUDED_NOTE_SECRET",
        tags=[],
        drop_followup_qa=False,
        include_in_review=False,
        pinned=False,
    )
    spoiler_note = BookMemory(
        id=uuid4(),
        user_id=user_id,
        book_id=book.id,
        chapter=9,
        raw_transcript="FUTURE_SPOILER_SECRET",
        cleaned_note="FUTURE_SPOILER_SECRET",
        tags=[],
        drop_followup_qa=False,
        include_in_review=True,
        pinned=False,
    )
    db.add(included_note)
    db.add(excluded_note)
    db.add(spoiler_note)

    db.add(
        UserMemory(
            id=uuid4(),
            user_id=user_id,
            category="writing_voice",
            trait="Keep sentences crisp and warm",
            confidence=0.92,
            evidence_count=2,
            active=True,
        )
    )

    seen_prompts: list[str] = []
    critic_calls = 0

    async def fake_llm(
        messages,
        model=None,
        temperature=0.2,
        response_format=None,
        max_tokens=None,
        reasoning_effort=None,
    ):
        nonlocal critic_calls
        user_content = messages[-1]["content"]
        seen_prompts.append(user_content)

        # Rule 3 hard assertions on EVERY agent prompt
        assert blurb_secret not in user_content
        assert "EXCLUDED_NOTE_SECRET" not in user_content
        assert "FUTURE_SPOILER_SECRET" not in user_content
        assert "DROPPED_Q_SECRET" not in user_content
        assert "DROPPED_A_SECRET" not in user_content

        if model == MODELS["critic"]:
            critic_calls += 1
            assert "writing_voice_style_only" not in user_content
            # Fail once -> triggers bounded 1 retry, then pass on second call
            if critic_calls == 1:
                return _mk_json_resp(
                    {"passed": False, "violations": ["p1 mentions ungrounded lore"]},
                    tin=80,
                    tout=25,
                )
            return _mk_json_resp({"passed": True, "violations": []}, tin=80, tout=15)

        if "outline" not in user_content and "previous_paragraphs" not in user_content:
            return _mk_json_resp(
                {
                    "sections": [
                        {
                            "id": "s1",
                            "angle": "Clockwork tides",
                            "source_note_ids": [str(included_note.id)],
                        }
                    ]
                }
            )

        return _mk_json_resp(
            {
                "paragraphs": [
                    {
                        "id": "p1",
                        "text": "The tides feel like clockwork.",
                        "source_note_ids": [str(included_note.id)],
                    }
                ]
            }
        )

    v1 = await generate_draft(
        db=db,
        user_id=user_id,
        book_id=book.id,
        platform="letterboxd",
        completion_fn=fake_llm,
    )
    assert v1.version == 1
    assert v1.critic_report is not None
    assert v1.critic_report.passed is True
    assert critic_calls == 2  # 1 fail + 1 bounded retry

    # Revise v1 -> v2
    v2 = await revise_draft(
        db=db,
        user_id=user_id,
        book_id=book.id,
        comment="Make p1 feel punchier",
        target_paragraph_id="p1",
        completion_fn=fake_llm,
    )
    assert v2.version == 2
    assert v2.parent_comment == "Make p1 feel punchier"
    assert v2.target_paragraph_id == "p1"

    spans = span_exporter.get_finished_spans()
    names = {s.name for s in spans}
    assert {"drafter.outliner", "drafter.writer", "drafter.critic"}.issubset(names)
    critic_span = next(s for s in spans if s.name == "drafter.critic")
    assert "critic.passed" in critic_span.attributes
    assert "critic.violation_count" in critic_span.attributes
    assert "tokens.input" in critic_span.attributes
    assert "tokens.output" in critic_span.attributes
    assert critic_span.attributes["draft.version"] == 1


@pytest.mark.asyncio
async def test_audio_recap_anti_spoiler_timings_and_stream():
    db = _FakeM4DB()
    user_id = uuid4()
    book = Book(
        id=uuid4(),
        user_id=user_id,
        title="Piranesi",
        status="reading",
        current_chapter=4,
        blurb="BLURB_MUST_NOT_ENTER_RECAP",
        posted=False,
        subjects=[],
    )
    db.add(book)

    note_ch2 = BookMemory(
        id=uuid4(),
        user_id=user_id,
        book_id=book.id,
        chapter=2,
        raw_transcript="Statues line the endless halls.",
        cleaned_note="Statues line the endless halls.",
        tags=[],
        drop_followup_qa=False,
        include_in_review=True,
        pinned=False,
    )
    note_ch8 = BookMemory(
        id=uuid4(),
        user_id=user_id,
        book_id=book.id,
        chapter=8,
        raw_transcript="SPOILER_CH8_TEXT",
        cleaned_note="SPOILER_CH8_TEXT",
        tags=[],
        drop_followup_qa=False,
        include_in_review=True,
        pinned=False,
    )
    db.add(note_ch2)
    db.add(note_ch8)

    async def fake_llm(messages, model=None, temperature=0.3, response_format=None):
        prompt = messages[-1]["content"]
        assert "BLURB_MUST_NOT_ENTER_RECAP" not in prompt
        assert "SPOILER_CH8_TEXT" not in prompt
        return _mk_json_resp(
            {
                "segments": [
                    {
                        "chapter": 2,
                        "text": "Earlier you noticed statues lining the endless halls.",
                        "source_note_ids": [str(note_ch2.id)],
                    },
                    {
                        "chapter": 4,
                        "text": "Keep an eye on what stands out next as you keep reading.",
                        "source_note_ids": [str(note_ch2.id)],
                    },
                ]
            }
        )

    fake_mp3 = b"ID3fake-mp3-bytes"

    async def fake_tts(text: str, note_count: int = 0):
        assert note_count == 1
        return TTSResult(audio_bytes=fake_mp3, latency_ms=120, char_count=len(text))

    recap = await generate_audio_recap(
        db=db,
        user_id=user_id,
        book_id=book.id,
        completion_fn=fake_llm,
        tts_fn=fake_tts,
    )
    assert recap.up_to_chapter == 4
    assert recap.note_count == 1
    assert recap.audio_base64 == base64.b64encode(fake_mp3).decode("ascii")
    assert recap.segments[0].start_sec == 0.0
    assert recap.segments[-1].end_sec == float(recap.duration_seconds)

    cache_path = get_recap_cache_path(user_id, book.id, 4)
    assert cache_path.exists()

    async def _override_db():
        yield db

    app.dependency_overrides[get_db] = _override_db
    try:
        token = create_access_token(user_id)
        client = TestClient(app)
        audio_resp = client.get(
            f"/v1/books/{book.id}/recap/audio",
            headers={"Authorization": f"Bearer {token}"},
        )
        assert audio_resp.status_code == 200
        assert audio_resp.headers["content-type"].startswith("audio/mpeg")
        assert audio_resp.content == fake_mp3
    finally:
        app.dependency_overrides.clear()
        cache_path.unlink(missing_ok=True)
