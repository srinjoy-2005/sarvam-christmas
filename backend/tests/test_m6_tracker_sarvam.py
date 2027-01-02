"""M6 tests — tracker scoring, IST share cap, streak bonus, leaderboard, review modes, rating & Sarvam text APIs."""

from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch
from uuid import UUID, uuid4

import pytest
from fastapi.testclient import TestClient

from app.agents.drafter import generate_draft, suggest_book_rating
from app.auth import create_access_token
from app.db import get_db
from app.main import app
from app.models import Book, BookMemory, DraftVersion, ReadingActivityLog, User
from app.services.tracker import IST, get_leaderboard, get_tracker_summary, record_activity


class _FakeScalars:
    def __init__(self, items):
        self._items = list(items)

    def all(self):
        return list(self._items)


class _FakeResult:
    def __init__(self, scalar=None, items=None, rows=None):
        self._scalar = scalar
        self._items = items if items is not None else []
        self._rows = rows if rows is not None else []

    def scalar_one_or_none(self):
        return self._scalar

    def scalar_one(self):
        return self._scalar

    def scalars(self):
        return _FakeScalars(self._items)

    def all(self):
        return list(self._rows)


class _FakeDB:
    def __init__(self):
        self.users: dict[UUID, User] = {}
        self.books: dict[UUID, Book] = {}
        self.notes: dict[UUID, BookMemory] = {}
        self.drafts: dict[UUID, DraftVersion] = {}
        self.logs: list[ReadingActivityLog] = []

    def add(self, obj):
        if isinstance(obj, User):
            self.users[obj.id] = obj
        elif isinstance(obj, Book):
            self.books[obj.id] = obj
        elif isinstance(obj, BookMemory):
            self.notes[obj.id] = obj
        elif isinstance(obj, DraftVersion):
            self.drafts[obj.id] = obj
        elif isinstance(obj, ReadingActivityLog):
            self.logs.append(obj)

    async def flush(self):
        return None

    async def commit(self):
        return None

    async def refresh(self, obj):
        return None

    async def execute(self, stmt):
        sql = str(stmt)
        params = stmt.compile().params

        if "GROUP BY" in sql and "FROM books" in sql:
            counts: dict[UUID, int] = {}
            for b in self.books.values():
                if b.status == "finished":
                    counts[b.user_id] = counts.get(b.user_id, 0) + 1
            return _FakeResult(rows=list(counts.items()))

        if "GROUP BY" in sql and "FROM book_memory" in sql:
            counts = {}
            for n in self.notes.values():
                counts[n.user_id] = counts.get(n.user_id, 0) + 1
            return _FakeResult(rows=list(counts.items()))

        if "SELECT count(reading_activity_logs.id)" in sql:
            uid = next((v for v in params.values() if isinstance(v, UUID)), None)
            dts = sorted(v for v in params.values() if isinstance(v, datetime))
            start_dt, end_dt = (dts[0], dts[1]) if len(dts) >= 2 else (None, None)
            cnt = sum(
                1
                for row in self.logs
                if (uid is None or row.user_id == uid)
                and row.activity_type == "review_shared"
                and row.points > 0
                and (start_dt is None or row.created_at >= start_dt)
                and (end_dt is None or row.created_at < end_dt)
            )
            return _FakeResult(scalar=cnt)

        if "SELECT count(books.id)" in sql:
            uid = next((v for v in params.values() if isinstance(v, UUID)), None)
            if "finished" in params.values():
                cnt = sum(1 for b in self.books.values() if b.user_id == uid and b.status == "finished")
            else:
                cnt = sum(1 for b in self.books.values() if b.user_id == uid and b.status == "reading")
            return _FakeResult(scalar=cnt)

        if "SELECT count(book_memory.id)" in sql:
            uid = next((v for v in params.values() if isinstance(v, UUID)), None)
            cnt = sum(1 for n in self.notes.values() if n.user_id == uid)
            return _FakeResult(scalar=cnt)

        if "SELECT max(draft_versions.version)" in sql:
            bid = next((v for v in params.values() if isinstance(v, UUID)), None)
            vers = [d.version for d in self.drafts.values() if d.book_id == bid]
            return _FakeResult(scalar=max(vers) if vers else None)

        if "FROM reading_activity_logs" in sql:
            uid = next((v for v in params.values() if isinstance(v, UUID)), None)
            rows = [r for r in self.logs if uid is None or r.user_id == uid]
            rows.sort(key=lambda r: r.created_at or datetime.min.replace(tzinfo=UTC), reverse=True)
            return _FakeResult(items=rows)

        if "FROM users" in sql:
            uid = next((v for v in params.values() if isinstance(v, UUID)), None)
            if "WHERE users.id" in sql and uid is not None:
                return _FakeResult(scalar=self.users.get(uid))
            ordered = sorted(
                self.users.values(),
                key=lambda u: (-int(u.total_points or 0), u.created_at, str(u.id)),
            )
            return _FakeResult(items=ordered)

        if "FROM books" in sql:
            uuids = [v for v in params.values() if isinstance(v, UUID)]
            for b in self.books.values():
                if b.id in uuids:
                    return _FakeResult(scalar=b)
            return _FakeResult(scalar=None, items=[])

        if "FROM book_memory" in sql:
            uuids = [v for v in params.values() if isinstance(v, UUID)]
            matched = [n for n in self.notes.values() if n.book_id in uuids and n.include_in_review]
            return _FakeResult(items=matched)

        if "FROM user_memory" in sql:
            return _FakeResult(items=[])

        if "FROM draft_versions" in sql:
            uuids = [v for v in params.values() if isinstance(v, UUID)]
            matched = [d for d in self.drafts.values() if d.book_id in uuids]
            matched.sort(key=lambda d: d.version, reverse=True)
            return _FakeResult(scalar=matched[0] if matched else None, items=matched)

        return _FakeResult(scalar=None, items=[])


def _make_user(email: str, display_name: str, created_at: datetime | None = None) -> User:
    return User(
        id=uuid4(),
        email=email,
        display_name=display_name,
        preferred_language="en-IN",
        preferred_voice="ishita_enhi_companion",
        auto_speak_replies=True,
        daily_goal_minutes=15,
        current_streak=0,
        longest_streak=0,
        last_active_date=None,
        total_points=0,
        languages_used=[],
        created_at=created_at or datetime(2026, 12, 1, tzinfo=UTC),
    )


@pytest.mark.asyncio
async def test_tracker_scoring_streak_bonus_and_share_cap():
    db = _FakeDB()
    u = _make_user("reader@example.com", "Ritam")
    db.add(u)

    # Simulate 5 consecutive IST days -> day 5 earns +15 bonus
    base_ist = datetime(2026, 12, 20, 10, 0, tzinfo=IST)
    for d in range(5):
        ts = base_ist + timedelta(days=d)
        await record_activity(db, u.id, "thought", language_code="en-IN", now=ts)

    assert u.current_streak == 5
    assert u.longest_streak == 5
    # 5 thoughts (25) + 5 daily streaks (25) + 5-day bonus (15) + 1 lang en-IN (2) = 67
    assert u.total_points == 67

    # Share cap: max 5 shares per IST day earn +4 pts; 6th earns 0
    day5 = base_ist + timedelta(days=4, hours=2)
    pts_list = []
    for _ in range(6):
        log = await record_activity(db, u.id, "review_shared", platform="x_thread", now=day5)
        pts_list.append(log.points)
    assert pts_list == [4, 4, 4, 4, 4, 0]
    assert u.total_points == 67 + 20

    # Unique Indian language cap: max 10 languages earn +2 pts (already have en-IN = 1)
    langs = ["hi-IN", "bn-IN", "ta-IN", "te-IN", "kn-IN", "ml-IN", "mr-IN", "gu-IN", "pa-IN", "od-IN"]
    lang_pts = []
    for code in langs:
        log = await record_activity(db, u.id, "translation", language_code=code, now=day5)
        lang_pts.append(log.points)
    assert lang_pts == [2] * 9 + [0]

    summary = await get_tracker_summary(db, u.id, now=day5)
    assert summary["shares_today"] == 5
    assert summary["shares_daily_limit"] == 5
    assert summary["language_points"] == 20
    assert len(summary["daily_thoughts"]) == 140
    thought_days = [d for d in summary["daily_thoughts"] if d["count"] > 0]
    assert len(thought_days) == 5
    assert all(d["count"] == 1 for d in thought_days)

    # Reading session on day 6 must NOT increment the thought-based streak
    day6 = base_ist + timedelta(days=5)
    await record_activity(db, u.id, "reading_session", minutes=20, now=day6)
    assert u.current_streak == 5


@pytest.mark.asyncio
async def test_leaderboard_tie_breaker_first_come_first_served():
    db = _FakeDB()
    u_early = _make_user("early@example.com", "Early", datetime(2026, 12, 1, 9, 0, tzinfo=UTC))
    u_late = _make_user("late@example.com", "Late", datetime(2026, 12, 2, 9, 0, tzinfo=UTC))
    u_early.total_points = 50
    u_late.total_points = 50
    db.add(u_late)
    db.add(u_early)

    board = await get_leaderboard(db, u_late.id)
    assert board["entries"][0]["display_name"] == "Early"
    assert board["entries"][1]["display_name"] == "Late"
    assert board["current_user_rank"] == 2


@pytest.mark.asyncio
async def test_draft_review_modes_and_grounded_suggest_rating():
    db = _FakeDB()
    u = _make_user("drafter@example.com", "Ritam")
    db.add(u)
    book = Book(
        id=uuid4(),
        user_id=u.id,
        title="Piranesi",
        author="Susanna Clarke",
        status="reading",
        current_chapter=4,
        subjects=["Fantasy"],
    )
    db.add(book)
    note = BookMemory(
        id=uuid4(),
        user_id=u.id,
        book_id=book.id,
        chapter=4,
        raw_transcript="I loved how haunting and peaceful the infinite halls felt.",
        cleaned_note="I loved how haunting and peaceful the infinite halls felt.",
        tags=["REACTION"],
        include_in_review=True,
        pinned=False,
    )
    db.add(note)

    seen_modes: list[str] = []

    async def fake_llm(**kwargs):
        sys_msg = kwargs["messages"][0]["content"]
        usr_raw = kwargs["messages"][1]["content"]
        if "rating assistant" in sys_msg:
            return SimpleNamespace(
                choices=[
                    SimpleNamespace(
                        message=SimpleNamespace(
                            content=json.dumps(
                                {
                                    "suggested_rating": 4.7,
                                    "rationale": "Your note praises the haunting, peaceful mood.",
                                    "highlights": ["haunting and peaceful the infinite halls felt"],
                                }
                            )
                        )
                    )
                ],
                usage=SimpleNamespace(prompt_tokens=10, completion_tokens=10),
            )
        if "Outliner" in sys_msg:
            payload = {"sections": [{"id": "s1", "angle": "mood", "source_note_ids": [str(note.id)]}]}
        elif "Writer" in sys_msg:
            seen_modes.append(json.loads(usr_raw).get("review_mode"))
            payload = {
                "paragraphs": [
                    {
                        "id": "p1",
                        "text": "The infinite halls felt haunting and peaceful.",
                        "source_note_ids": [str(note.id)],
                    }
                ]
            }
        else:
            payload = {"passed": True, "violations": []}
        return SimpleNamespace(
            choices=[SimpleNamespace(message=SimpleNamespace(content=json.dumps(payload)))],
            usage=SimpleNamespace(prompt_tokens=10, completion_tokens=10),
        )

    short_draft = await generate_draft(
        db, u.id, book.id, platform="x_thread", review_mode="short_take", completion_fn=fake_llm
    )
    assert short_draft.review_mode == "short_take"
    assert seen_modes == ["short_take"]

    rating_res = await suggest_book_rating(db, u.id, book.id, completion_fn=fake_llm)
    assert rating_res["suggested_rating"] == 4.5
    assert rating_res["grounded_note_count"] == 1


def test_sarvam_text_endpoints_mocked():
    db = _FakeDB()
    u = _make_user("sarvam@example.com", "Ritam")
    db.add(u)
    token = create_access_token(u.id)

    async def override_db():
        yield db

    app.dependency_overrides[get_db] = override_db
    try:
        client = TestClient(app)
        headers = {"Authorization": f"Bearer {token}"}

        with patch(
            "app.main.translate_text",
            new=AsyncMock(
                return_value={
                    "translated_text": "यह किताब अद्भुत है।",
                    "source_language_code": "en-IN",
                    "target_language_code": "hi-IN",
                    "model": "sarvam-translate:v1",
                }
            ),
        ):
            r = client.post(
                "/v1/sarvam/translate",
                headers=headers,
                json={"text": "This book is amazing.", "source_language_code": "en-IN", "target_language_code": "hi-IN"},
            )
            assert r.status_code == 200
            assert r.json()["translated_text"] == "यह किताब अद्भुत है।"

        with patch(
            "app.main.transliterate_text",
            new=AsyncMock(
                return_value={
                    "transliterated_text": "Yah kitab adbhut hai.",
                    "source_language_code": "hi-IN",
                    "target_language_code": "en-IN",
                }
            ),
        ):
            r = client.post(
                "/v1/sarvam/transliterate",
                headers=headers,
                json={"text": "यह किताब अद्भुत है।", "source_language_code": "hi-IN", "target_language_code": "en-IN"},
            )
            assert r.status_code == 200
            assert r.json()["transliterated_text"] == "Yah kitab adbhut hai."

        with patch(
            "app.main.identify_language",
            new=AsyncMock(return_value={"language_code": "bn-IN", "script_code": "Beng"}),
        ):
            r = client.post(
                "/v1/sarvam/identify-language",
                headers=headers,
                json={"text": "এই বইটি দারুণ।"},
            )
            assert r.status_code == 200
            assert r.json()["language_code"] == "bn-IN"
    finally:
        app.dependency_overrides.pop(get_db, None)
