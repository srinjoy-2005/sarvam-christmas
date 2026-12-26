"""User-grounded Audio Recap generator (M4 — bulbul:v4-flash).

Rule 3 (Anti-Spoiler Lock): queries strictly `book_memory` where
chapter <= current_chapter. Never pulls external plot summaries.
"""

from __future__ import annotations

import base64
import json
import logging
import re
import tempfile
from collections.abc import Awaitable, Callable
from pathlib import Path
from typing import Any
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Book, BookMemory
from app.schemas import RecapResponse, RecapSegment
from app.services.sarvam import (
    MODELS,
    TTSResult,
    chat_completion,
    language_name_for_code,
    synthesize_speech,
)

logger = logging.getLogger(__name__)

RECAP_CACHE_DIR = Path(tempfile.gettempdir()) / "theia_recaps"
WORDS_PER_SECOND = 2.4

RECAP_SCRIPT_SYSTEM_PROMPT = """You are Theia, writing a warm 45–60 second spoken "catch me up" recap strictly from the reader's OWN past notes.

Return STRICT JSON matching:
{
  "segments": [
    {
      "chapter": 4,
      "text": "1–2 natural spoken sentences referencing only the reader's own thoughts.",
      "source_note_ids": ["uuid"]
    }
  ]
}

Hard rules:
- Use ONLY the provided notes (`chapter <= current_chapter`). NEVER add plot details, characters, or spoilers from outside knowledge.
- Keep total script concise (~80–130 words) so it sounds natural spoken aloud.
- Every segment must cite valid `source_note_ids` from the input notes.
- Output ONLY valid JSON."""


def get_recap_cache_path(user_id: UUID, book_id: UUID, up_to_chapter: int) -> Path:
    RECAP_CACHE_DIR.mkdir(parents=True, exist_ok=True)
    return RECAP_CACHE_DIR / f"{user_id}_{book_id}_ch{up_to_chapter}.mp3"


def _parse_json_object(content: str) -> dict[str, Any]:
    text = content.strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
    parsed = json.loads(text)
    if not isinstance(parsed, dict):
        raise TypeError("Recap script output must be a JSON object")
    return parsed


def _estimate_duration_seconds(text: str, audio_bytes: bytes) -> int:
    words = len(text.split())
    by_words = max(1, round(words / WORDS_PER_SECOND))
    # Rough MP3 estimate fallback only if bytes are tiny mock data
    if len(audio_bytes) >= 4096:
        # 24kHz mono MP3 from Bulbul is typically ~32–48 kbps (~4–6 KB/s)
        by_bytes = max(1, round(len(audio_bytes) / 5000))
        return max(by_words, by_bytes) if by_bytes <= by_words * 3 else by_words
    return by_words


def _assign_segment_timings(
    segments: list[RecapSegment],
    total_duration_seconds: int,
) -> list[RecapSegment]:
    if not segments:
        return []
    weights = [max(1, len(seg.text)) for seg in segments]
    total_weight = sum(weights)
    cursor = 0.0
    timed: list[RecapSegment] = []
    for idx, (seg, weight) in enumerate(zip(segments, weights, strict=True)):
        if idx == len(segments) - 1:
            end = float(total_duration_seconds)
        else:
            span = (weight / total_weight) * float(total_duration_seconds)
            end = round(min(float(total_duration_seconds), cursor + span), 2)
        timed.append(
            seg.model_copy(
                update={
                    "start_sec": round(cursor, 2),
                    "end_sec": max(round(cursor, 2), end),
                }
            )
        )
        cursor = end
    return timed


async def generate_audio_recap(
    db: AsyncSession,
    user_id: UUID,
    book_id: UUID,
    completion_fn: Callable[..., Awaitable[Any]] | None = None,
    tts_fn: Callable[..., Awaitable[TTSResult]] | None = None,
    speaker: str | None = None,
    language_code: str | None = None,
) -> RecapResponse:
    """Build a spoiler-safe spoken recap script strictly from user notes and synthesize MP3."""
    llm_call = completion_fn or chat_completion
    speech_call = tts_fn or synthesize_speech

    book = (
        await db.execute(select(Book).where(Book.id == book_id, Book.user_id == user_id))
    ).scalar_one_or_none()
    if book is None:
        raise LookupError("Book not found")

    # Rule 3 (Anti-Spoiler Lock): strictly chapter <= book.current_chapter
    notes = (
        await db.execute(
            select(BookMemory)
            .where(
                BookMemory.book_id == book.id,
                BookMemory.user_id == user_id,
                BookMemory.chapter <= book.current_chapter,
            )
            .order_by(BookMemory.chapter.asc(), BookMemory.created_at.asc())
        )
    ).scalars().all()
    if not notes:
        raise ValueError("No saved notes up to the current chapter to build a recap.")

    note_payload = [
        {
            "id": str(n.id),
            "chapter": n.chapter,
            "note": n.cleaned_note or n.raw_transcript,
        }
        for n in notes
    ]
    valid_ids = {n.id for n in notes}

    recap_prompt = RECAP_SCRIPT_SYSTEM_PROMPT
    if language_code and language_code not in ("unknown", "en-IN"):
        lang_name = language_name_for_code(language_code)
        recap_prompt += (
            f"\n- Write the spoken recap segments naturally in {lang_name} ({language_code}) "
            f"(keeping English book titles where natural)."
        )

    messages = [
        {"role": "system", "content": recap_prompt},
        {
            "role": "user",
            "content": json.dumps(
                {
                    "book_title": book.title,
                    "up_to_chapter": book.current_chapter,
                    "notes": note_payload,
                }
            ),
        },
    ]

    try:
        resp = await llm_call(
            messages=messages,
            model=MODELS["intake"],
            temperature=0.3,
            response_format={"type": "json_object"},
        )
    except Exception as exc:  # noqa: BLE001 - retry without response_format if rejected
        logger.debug("Retrying recap script without response_format: %s", exc)
        resp = await llm_call(
            messages=messages,
            model=MODELS["intake"],
            temperature=0.3,
        )

    raw = (resp.choices[0].message.content or "").strip()
    try:
        data = _parse_json_object(raw)
        raw_segments = data.get("segments") or []
    except (ValueError, TypeError, json.JSONDecodeError):
        raw_segments = [
            {
                "chapter": n.chapter,
                "text": n.cleaned_note or n.raw_transcript,
                "source_note_ids": [str(n.id)],
            }
            for n in notes[-4:]
        ]

    segments: list[RecapSegment] = []
    for seg in raw_segments:
        if not isinstance(seg, dict):
            continue
        text = str(seg.get("text") or "").strip()
        if not text:
            continue
        chapter = max(1, min(book.current_chapter, int(seg.get("chapter") or book.current_chapter)))
        cited: list[UUID] = []
        for raw_id in seg.get("source_note_ids") or []:
            try:
                uid = UUID(str(raw_id))
            except ValueError:
                continue
            if uid in valid_ids and uid not in cited:
                cited.append(uid)
        segments.append(RecapSegment(chapter=chapter, text=text, source_note_ids=cited))

    if not segments:
        segments = [
            RecapSegment(
                chapter=notes[-1].chapter,
                text=notes[-1].cleaned_note or notes[-1].raw_transcript,
                source_note_ids=[notes[-1].id],
            )
        ]

    full_script = " ".join(seg.text for seg in segments)
    tts_kwargs: dict[str, Any] = {"note_count": len(notes)}
    if speaker:
        tts_kwargs["speaker"] = speaker
    if language_code:
        tts_kwargs["language_code"] = language_code
    tts_result = await speech_call(full_script, **tts_kwargs)

    cache_path = get_recap_cache_path(user_id, book.id, book.current_chapter)
    cache_path.write_bytes(tts_result.audio_bytes)

    duration_seconds = _estimate_duration_seconds(full_script, tts_result.audio_bytes)
    timed_segments = _assign_segment_timings(segments, duration_seconds)
    audio_b64 = base64.b64encode(tts_result.audio_bytes).decode("ascii") if tts_result.audio_bytes else None

    return RecapResponse(
        book_id=book.id,
        up_to_chapter=book.current_chapter,
        note_count=len(notes),
        duration_seconds=duration_seconds,
        segments=timed_segments,
        audio_url=f"/v1/books/{book.id}/recap/audio?up_to_chapter={book.current_chapter}",
        audio_base64=audio_b64,
    )
