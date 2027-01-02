"""Reading Tracker, Gamified Scoring Engine & Leaderboard Service.

Scoring rules (aligned with Sarvam Hackathon leaderboard mechanics):
- thought logged:          +5 pts
- reading session (>=5m):  +5 pts
- book finished:           +30 pts
- review drafted:          +10 pts
- social share (X/etc):    +4 pts per share (capped at 5/day, resets 12:00 AM IST)
- Indian language bonus:   +2 pts per unique Indian language (capped at 10 = 20 pts)
- Daily thought streak:    +5 pts per new IST day with a logged thought + 15 pts bonus every 5-day streak!
Tie-breaker: first come, first served (total_points DESC, created_at ASC).
"""

from __future__ import annotations

from datetime import UTC, date, datetime, timedelta
from typing import Any, Literal
from uuid import UUID, uuid4
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Book, BookMemory, ReadingActivityLog, User
from app.services.sarvam import SARVAM_LANGUAGES

IST = ZoneInfo("Asia/Kolkata")

ActivityType = Literal[
    "thought",
    "chapter",
    "book_finished",
    "review_drafted",
    "review_shared",
    "translation",
    "reading_session",
]

ACTIVITY_BASE_POINTS: dict[str, int] = {
    "thought": 5,
    "chapter": 5,
    "book_finished": 30,
    "review_drafted": 10,
    "review_shared": 4,
    "translation": 0,  # Points awarded via unique Indian language diversity bonus
    "reading_session": 5,
}

DAILY_STREAK_POINTS = 5
STREAK_5DAY_BONUS = 15
LANGUAGE_BONUS_POINTS = 2
MAX_BONUS_LANGUAGES = 10
SHARES_DAILY_LIMIT = 5
MIN_SESSION_MINUTES_FOR_POINTS = 5


def ist_today(now: datetime | None = None) -> date:
    ts = now or datetime.now(UTC)
    if ts.tzinfo is None:
        ts = ts.replace(tzinfo=UTC)
    return ts.astimezone(IST).date()


def _ist_day_bounds_utc(day: date) -> tuple[datetime, datetime]:
    start_ist = datetime(day.year, day.month, day.day, 0, 0, 0, tzinfo=IST)
    end_ist = start_ist + timedelta(days=1)
    return start_ist.astimezone(UTC), end_ist.astimezone(UTC)


def _normalize_lang_code(language_code: str | None) -> str | None:
    if not language_code:
        return None
    cleaned = language_code.strip()
    if cleaned in ("", "unknown", "auto"):
        return None
    if cleaned in SARVAM_LANGUAGES:
        return cleaned
    return None


async def _count_shares_today(
    db: AsyncSession, user_id: UUID, today_ist: date
) -> int:
    start_utc, end_utc = _ist_day_bounds_utc(today_ist)
    count = (
        await db.execute(
            select(func.count(ReadingActivityLog.id)).where(
                ReadingActivityLog.user_id == user_id,
                ReadingActivityLog.activity_type == "review_shared",
                ReadingActivityLog.points > 0,
                ReadingActivityLog.created_at >= start_utc,
                ReadingActivityLog.created_at < end_utc,
            )
        )
    ).scalar_one()
    return int(count or 0)


async def record_activity(
    db: AsyncSession,
    user_id: UUID,
    activity_type: ActivityType,
    *,
    book_id: UUID | None = None,
    platform: str | None = None,
    language_code: str | None = None,
    minutes: int = 0,
    now: datetime | None = None,
) -> ReadingActivityLog:
    """Persist a reading activity log and atomically update streak, languages & total points."""
    user = (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
    if user is None:
        raise LookupError("User not found")

    ts = now or datetime.now(UTC)
    if ts.tzinfo is None:
        ts = ts.replace(tzinfo=UTC)
    today_ist = ist_today(ts)

    # 1. Base action points
    earned = ACTIVITY_BASE_POINTS.get(activity_type, 0)
    if activity_type == "reading_session" and minutes < MIN_SESSION_MINUTES_FOR_POINTS:
        earned = 0
    elif activity_type == "review_shared":
        shares_today = await _count_shares_today(db, user_id, today_ist)
        if shares_today >= SHARES_DAILY_LIMIT:
            earned = 0

    # 2. Daily streak update & bonus — ONLY when user logs a thought (not reading sessions)
    if activity_type == "thought":
        last_active = user.last_active_date
        if last_active != today_ist:
            if last_active == today_ist - timedelta(days=1):
                user.current_streak = int(user.current_streak or 0) + 1
            else:
                user.current_streak = 1
            user.longest_streak = max(int(user.longest_streak or 0), user.current_streak)
            user.last_active_date = today_ist
            earned += DAILY_STREAK_POINTS
            if user.current_streak > 0 and user.current_streak % 5 == 0:
                earned += STREAK_5DAY_BONUS

    # 3. Unique Indian language diversity bonus (+2 pts each, up to 10 languages)
    norm_lang = _normalize_lang_code(language_code)
    existing_langs = list(user.languages_used or [])
    if norm_lang and norm_lang not in existing_langs:
        existing_langs.append(norm_lang)
        user.languages_used = existing_langs
        if len(existing_langs) <= MAX_BONUS_LANGUAGES:
            earned += LANGUAGE_BONUS_POINTS

    user.total_points = int(user.total_points or 0) + earned

    log = ReadingActivityLog(
        id=uuid4(),
        user_id=user_id,
        book_id=book_id,
        activity_type=activity_type,
        platform=platform,
        language_code=norm_lang,
        minutes=max(0, int(minutes or 0)),
        points=earned,
        created_at=ts,
    )
    db.add(log)
    await db.commit()
    await db.refresh(log)
    await db.refresh(user)
    return log


async def get_tracker_summary(
    db: AsyncSession,
    user_id: UUID,
    *,
    now: datetime | None = None,
) -> dict[str, Any]:
    user = (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
    if user is None:
        raise LookupError("User not found")

    today_ist = ist_today(now)
    start_utc, end_utc = _ist_day_bounds_utc(today_ist)

    logs = (
        await db.execute(
            select(ReadingActivityLog)
            .where(ReadingActivityLog.user_id == user_id)
            .order_by(ReadingActivityLog.created_at.desc())
        )
    ).scalars().all()

    today_minutes = 0
    shares_today = 0
    reading_points = 0
    share_points = 0
    for row in logs:
        row_ts = row.created_at
        if row_ts and row_ts.tzinfo is None:
            row_ts = row_ts.replace(tzinfo=UTC)
        in_today = bool(row_ts and start_utc <= row_ts < end_utc)
        if in_today:
            today_minutes += int(row.minutes or 0)
            if row.activity_type == "review_shared" and int(row.points or 0) > 0:
                shares_today += 1
        if row.activity_type == "review_shared":
            share_points += min(int(row.points or 0), ACTIVITY_BASE_POINTS["review_shared"])
        elif row.activity_type in ("thought", "chapter", "book_finished", "review_drafted", "reading_session"):
            reading_points += min(
                int(row.points or 0),
                ACTIVITY_BASE_POINTS.get(row.activity_type, 0),
            )

    langs = list(user.languages_used or [])
    language_points = min(len(langs), MAX_BONUS_LANGUAGES) * LANGUAGE_BONUS_POINTS
    current_streak = int(user.current_streak or 0)
    total_points = int(user.total_points or 0)
    streak_points = max(0, total_points - reading_points - share_points - language_points)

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
    thoughts_count = int(
        (
            await db.execute(
                select(func.count(BookMemory.id)).where(BookMemory.user_id == user_id)
            )
        ).scalar_one()
        or 0
    )

    recent_items = [
        {
            "id": row.id,
            "activity_type": row.activity_type,
            "book_id": row.book_id,
            "platform": row.platform,
            "language_code": row.language_code,
            "minutes": int(row.minutes or 0),
            "points": int(row.points or 0),
            "created_at": row.created_at,
        }
        for row in logs[:15]
    ]

    # Compute 140-day (20-week) daily thought heatmap counts in IST
    heatmap_start = today_ist - timedelta(days=139)
    daily_counts: dict[str, int] = {}
    for row in logs:
        if row.activity_type != "thought" or not row.created_at:
            continue
        r_ts = row.created_at
        if r_ts.tzinfo is None:
            r_ts = r_ts.replace(tzinfo=UTC)
        r_day = r_ts.astimezone(IST).date()
        if heatmap_start <= r_day <= today_ist:
            key = r_day.isoformat()
            daily_counts[key] = daily_counts.get(key, 0) + 1

    daily_thoughts = [
        {"date": (heatmap_start + timedelta(days=offset)).isoformat(), "count": daily_counts.get((heatmap_start + timedelta(days=offset)).isoformat(), 0)}
        for offset in range(140)
    ]

    return {
        "current_streak": current_streak,
        "longest_streak": int(user.longest_streak or 0),
        "daily_goal_minutes": int(user.daily_goal_minutes or 15),
        "today_minutes": today_minutes,
        "total_points": total_points,
        "streak_points": streak_points,
        "reading_points": reading_points,
        "share_points": share_points,
        "language_points": language_points,
        "shares_today": shares_today,
        "shares_daily_limit": SHARES_DAILY_LIMIT,
        "languages_used": langs,
        "books_read": books_read,
        "thoughts_count": thoughts_count,
        "daily_thoughts": daily_thoughts,
        "recent_activities": recent_items,
    }


async def get_leaderboard(
    db: AsyncSession,
    current_user_id: UUID,
    limit: int = 25,
) -> dict[str, Any]:
    """Rank users by total_points DESC, created_at ASC (first-come first-served tie-breaker)."""
    users = (
        await db.execute(
            select(User)
            .order_by(User.total_points.desc(), User.created_at.asc(), User.id.asc())
            .limit(max(1, min(limit, 100)))
        )
    ).scalars().all()

    books_read_rows = (
        await db.execute(
            select(Book.user_id, func.count(Book.id))
            .where(Book.status == "finished")
            .group_by(Book.user_id)
        )
    ).all()
    books_read_map = {uid: int(cnt) for uid, cnt in books_read_rows}

    thoughts_rows = (
        await db.execute(
            select(BookMemory.user_id, func.count(BookMemory.id)).group_by(BookMemory.user_id)
        )
    ).all()
    thoughts_map = {uid: int(cnt) for uid, cnt in thoughts_rows}

    entries: list[dict[str, Any]] = []
    current_user_rank: int | None = None
    for idx, u in enumerate(users, start=1):
        name = (u.display_name or "").strip() or u.email.split("@", 1)[0]
        is_me = u.id == current_user_id
        if is_me:
            current_user_rank = idx
        entries.append(
            {
                "rank": idx,
                "user_id": u.id,
                "display_name": name,
                "current_streak": int(u.current_streak or 0),
                "books_read": books_read_map.get(u.id, 0),
                "thoughts_count": thoughts_map.get(u.id, 0),
                "languages_count": len(list(u.languages_used or [])),
                "total_points": int(u.total_points or 0),
                "is_current_user": is_me,
            }
        )

    return {
        "total_readers": len(entries),
        "current_user_rank": current_user_rank,
        "entries": entries,
    }
