"""Async Dual-Memory Router (M3 — deepseekv4.1-flash-1214).

Splits each interaction into episodic chapter-locked `book_memory` vs.
slowly evolving `user_memory` (style/taste only, confidence >= 0.80 write-guard).
"""

from __future__ import annotations

import difflib
import json
import logging
import re
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import AsyncSessionLocal
from app.models import BookMemory, UserMemory
from app.services.sarvam import (
    MODELS,
    chat_completion,
    create_embedding,
    language_name_for_code,
)
from app.tracing import set_span_attributes, start_span

logger = logging.getLogger(__name__)

VALID_TAGS: set[str] = {"THEORY", "QUOTE", "REACTION", "CRITIQUE"}
VALID_USER_MEMORY_CATEGORIES: set[str] = {
    "writing_voice",
    "reading_preference",
    "cross_book_anchor",
}
USER_MEMORY_CONFIDENCE_THRESHOLD = 0.80

MEMORY_ROUTER_SYSTEM_PROMPT = """You are the Memory Router for Theia, a voice-first reading companion.
Given a reader's raw utterance (English, Hinglish, or Indic code-mixed) and optional recent conversation context, return STRICT JSON matching this exact schema:

{
  "book_memory_entry": {
    "should_save": true,
    "cleaned_note": "string",
    "tags": ["THEORY"]
  },
  "user_memory_candidates": [
    {
      "category": "writing_voice | reading_preference | cross_book_anchor",
      "trait": "string",
      "confidence": 0.85
    }
  ]
}

Rules:
1. `cleaned_note`: Distill the core insight, reaction, or theory into a clean, natural 1–2 sentence reading note grounded strictly in `raw_transcript` and the recent turn context (keep verbatim only when tagged `QUOTE`). Preserve the reader's script and code-mixing (e.g. Bengali/Benglish, Hindi/Hinglish); NEVER translate or convert into a different Indic script. Strip filler/STT noise and never introduce external book facts, characters, or spoilers.
2. `tags`: Pick 0–3 tags strictly from: ["THEORY", "QUOTE", "REACTION", "CRITIQUE"].
3. `should_save`: Set to false ONLY if the input is pure noise/test/empty command with no reading content.
4. `user_memory_candidates`: Extract ONLY durable cross-book traits about HOW the reader writes/thinks/reads (tone, style, taste, preferred comparisons). NEVER put book-specific plot points, character names, or chapter events into `user_memory_candidates`. Assign calibrated confidence (0.0–1.0); only explicit, clear traits deserve >= 0.80.
5. Output ONLY valid JSON (no markdown fences, no prose)."""


@dataclass
class MemoryRouterResult:
    note_id: UUID
    saved_book_note: bool
    raw_transcript: str
    cleaned_note: str
    tags: list[str] = field(default_factory=list)
    embedding_dim: int | None = None
    persisted_traits: list[dict[str, Any]] = field(default_factory=list)


def normalize_tags(raw_tags: Any) -> list[str]:
    if not isinstance(raw_tags, list):
        return []
    result: list[str] = []
    seen: set[str] = set()
    for tag in raw_tags:
        if not isinstance(tag, str):
            continue
        upper = tag.strip().upper()
        if upper in VALID_TAGS and upper not in seen:
            seen.add(upper)
            result.append(upper)
    return result


def _compute_diff(raw: str, cleaned: str) -> str:
    if raw.strip() == cleaned.strip():
        return "unchanged"
    lines = list(
        difflib.unified_diff(
            [raw.strip()],
            [cleaned.strip()],
            fromfile="raw",
            tofile="cleaned",
            lineterm="",
        )
    )
    return "\n".join(lines) if lines else "unchanged"


def _parse_json_object(content: str) -> dict[str, Any]:
    text = content.strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
    parsed = json.loads(text)
    if not isinstance(parsed, dict):
        raise TypeError("Memory router output must be a JSON object")
    return parsed


async def _call_memory_llm(
    completion_fn: Callable[..., Awaitable[Any]],
    messages: list[dict[str, Any]],
) -> str:
    try:
        resp = await completion_fn(
            messages=messages,
            model=MODELS["memory_router"],
            temperature=0.0,
            response_format={"type": "json_object"},
        )
    except Exception as exc:  # noqa: BLE001 - retry without response_format if gateway rejects it
        logger.debug("Retrying memory router without response_format: %s", exc)
        resp = await completion_fn(
            messages=messages,
            model=MODELS["memory_router"],
            temperature=0.0,
        )
    return (resp.choices[0].message.content or "").strip()


async def run_memory_router(
    db: AsyncSession,
    note_id: UUID,
    user_id: UUID,
    book_title: str | None = None,
    recent_context: str | None = None,
    preferred_language: str | None = None,
    completion_fn: Callable[..., Awaitable[Any]] | None = None,
    embedding_fn: Callable[[str], Awaitable[list[float]]] | None = None,
) -> MemoryRouterResult | None:
    """Clean/tag a saved `book_memory` note, embed it, and route durable `user_memory` traits."""
    llm_call = completion_fn or chat_completion
    embed_call = embedding_fn or create_embedding

    note = (
        await db.execute(
            select(BookMemory).where(BookMemory.id == note_id, BookMemory.user_id == user_id)
        )
    ).scalar_one_or_none()
    if note is None:
        logger.warning("Memory router skipped: note %s not found for user %s", note_id, user_id)
        return None

    context = f"Book: {book_title} | Chapter: {note.chapter}" if book_title else f"Chapter: {note.chapter}"
    user_payload = f"{context}"
    if preferred_language and preferred_language != "unknown":
        user_payload += (
            f"\nReader language preference: {language_name_for_code(preferred_language)} "
            f"({preferred_language}) — preserve this language/script."
        )
    if recent_context and recent_context.strip():
        user_payload += f"\nRecent conversation:\n{recent_context.strip()}"
    user_payload += f"\nRaw transcript: {note.raw_transcript}"
    if note.ai_followup_q and note.ai_followup_a and not note.drop_followup_qa:
        user_payload += f"\nFollow-up Q: {note.ai_followup_q}\nReader A: {note.ai_followup_a}"

    messages = [
        {"role": "system", "content": MEMORY_ROUTER_SYSTEM_PROMPT},
        {"role": "user", "content": user_payload},
    ]

    with start_span("memory.router") as span:
        raw_content = await _call_memory_llm(llm_call, messages)
        try:
            data = _parse_json_object(raw_content)
        except (ValueError, TypeError, json.JSONDecodeError) as exc:
            logger.warning("Memory router returned invalid JSON for note %s: %s", note_id, exc)
            data = {
                "book_memory_entry": {
                    "should_save": True,
                    "cleaned_note": note.raw_transcript,
                    "tags": [],
                },
                "user_memory_candidates": [],
            }

        entry = data.get("book_memory_entry") or {}
        should_save = bool(entry.get("should_save", True))
        cleaned_note = str(entry.get("cleaned_note") or note.raw_transcript).strip()
        tags = normalize_tags(entry.get("tags"))

        note.cleaned_note = cleaned_note or note.raw_transcript
        note.tags = tags
        if not should_save:
            note.include_in_review = False

        embedding_dim: int | None = None
        if should_save and note.cleaned_note:
            try:
                vector = await embed_call(note.cleaned_note)
                if vector:
                    note.embedding = vector
                    embedding_dim = len(vector)
            except Exception as exc:  # noqa: BLE001 - keep cleaned note even if embedding fails
                logger.warning("Embedding generation failed for note %s: %s", note_id, exc)

        # Enforce strict >= 0.80 confidence write-guard & deduplicate active traits
        raw_candidates = data.get("user_memory_candidates") or []
        existing_traits = (
            await db.execute(
                select(UserMemory).where(
                    UserMemory.user_id == user_id,
                    UserMemory.active.is_(True),
                )
            )
        ).scalars().all()
        trait_index: dict[tuple[str, str], UserMemory] = {
            (t.category, t.trait.strip().lower()): t for t in existing_traits
        }

        persisted_traits: list[dict[str, Any]] = []
        if isinstance(raw_candidates, list):
            for cand in raw_candidates:
                if not isinstance(cand, dict):
                    continue
                category = str(cand.get("category") or "").strip()
                trait_text = str(cand.get("trait") or "").strip()
                try:
                    confidence = float(cand.get("confidence", 0.0))
                except (TypeError, ValueError):
                    continue

                if category not in VALID_USER_MEMORY_CATEGORIES or not trait_text:
                    continue
                if confidence < USER_MEMORY_CONFIDENCE_THRESHOLD:
                    continue

                key = (category, trait_text.lower())
                if key in trait_index:
                    existing = trait_index[key]
                    existing.evidence_count = int(existing.evidence_count or 1) + 1
                    existing.confidence = max(float(existing.confidence), confidence)
                    persisted_traits.append(
                        {
                            "id": str(existing.id),
                            "category": existing.category,
                            "trait": existing.trait,
                            "confidence": existing.confidence,
                            "evidence_count": existing.evidence_count,
                            "action": "merged",
                        }
                    )
                else:
                    new_trait = UserMemory(
                        id=uuid4(),
                        user_id=user_id,
                        category=category,
                        trait=trait_text,
                        confidence=confidence,
                        evidence_count=1,
                        active=True,
                    )
                    db.add(new_trait)
                    trait_index[key] = new_trait
                    persisted_traits.append(
                        {
                            "id": str(new_trait.id),
                            "category": new_trait.category,
                            "trait": new_trait.trait,
                            "confidence": new_trait.confidence,
                            "evidence_count": 1,
                            "action": "created",
                        }
                    )

        await db.commit()

        diff_str = _compute_diff(note.raw_transcript, note.cleaned_note)
        set_span_attributes(
            span,
            {
                "memory.raw_vs_cleaned_diff": diff_str,
                "memory.saved_book_note": should_save,
                "memory.user_traits_json": json.dumps(persisted_traits),
            },
        )

        return MemoryRouterResult(
            note_id=note.id,
            saved_book_note=should_save,
            raw_transcript=note.raw_transcript,
            cleaned_note=note.cleaned_note,
            tags=tags,
            embedding_dim=embedding_dim,
            persisted_traits=persisted_traits,
        )


async def run_memory_router_background(
    note_id: UUID,
    user_id: UUID,
    book_title: str | None = None,
    recent_context: str | None = None,
    preferred_language: str | None = None,
) -> None:
    """FastAPI BackgroundTasks entrypoint using a fresh DB session."""
    try:
        async with AsyncSessionLocal() as session:
            await run_memory_router(
                db=session,
                note_id=note_id,
                user_id=user_id,
                book_title=book_title,
                recent_context=recent_context,
                preferred_language=preferred_language,
            )
    except Exception:
        logger.exception("Background memory router failed for note %s", note_id)


async def reembed_note_background(note_id: UUID, user_id: UUID) -> None:
    """Re-compute EmbeddingGemma 2 vector after user edits `cleaned_note`."""
    try:
        async with AsyncSessionLocal() as session:
            note = (
                await session.execute(
                    select(BookMemory).where(
                        BookMemory.id == note_id,
                        BookMemory.user_id == user_id,
                    )
                )
            ).scalar_one_or_none()
            if note is None or not note.cleaned_note.strip():
                return
            vector = await create_embedding(note.cleaned_note)
            if vector:
                note.embedding = vector
                await session.commit()
    except Exception:
        logger.exception("Background re-embedding failed for note %s", note_id)
