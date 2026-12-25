"""3-Agent Drafting & Comment-Revision Team (M4 — glm5.3 + deepseekv4.1-flash-1214).

Rule 3 (Zero Pretraining Bleed): receives ONLY staged `book_memory` rows where
include_in_review = TRUE (excluding Q&A if drop_followup_qa = TRUE).
NEVER passes `books.blurb`, Open Library, Google Books, or Wikipedia text.
`user_memory` (category='writing_voice') is tone/style guidance ONLY.
"""

from __future__ import annotations

import json
import logging
import re
from collections.abc import Awaitable, Callable
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Book, BookMemory, DraftVersion, UserMemory
from app.schemas import CriticReport, DraftParagraph, DraftVersionOut, Platform
from app.services.sarvam import MODELS, chat_completion
from app.tracing import set_span_attributes, start_span

logger = logging.getLogger(__name__)

OUTLINER_SYSTEM_PROMPT = """You are the Outliner in Theia's grounded book review team.
Build a concise JSON outline strictly from the reader's staged notes below.

Schema:
{
  "sections": [
    {
      "id": "s1",
      "angle": "short theme derived ONLY from the notes",
      "source_note_ids": ["uuid"]
    }
  ]
}

Hard rules:
- NEVER introduce plot points, characters, settings, themes, or facts that are NOT explicitly in the staged notes.
- Every section MUST cite at least one valid `source_note_id` from the staged notes.
- Preserve pinned notes as anchor points.
- Output ONLY valid JSON."""

WRITER_SYSTEM_PROMPT = """You are the Writer in Theia's grounded book review team.
Turn the outline and staged notes into a platform-ready review draft using STRICTLY the facts and impressions inside the staged notes.

Schema:
{
  "paragraphs": [
    {
      "id": "p1",
      "text": "string",
      "source_note_ids": ["uuid"]
    }
  ]
}

Hard rules:
- ZERO external knowledge: do NOT add plot details, character backgrounds, comparisons, or themes absent from the staged notes.
- If a note is marked `pinned: true`, include its phrasing verbatim inside one of the paragraphs.
- Style/voice traits (if provided) guide ONLY sentence rhythm, warmth, and register — NEVER add facts from them.
- Attach valid `source_note_ids` from the staged notes to every paragraph.
- Platform guidelines:
  - `letterboxd`: crisp, personal, evocative diary-style paragraphs (2–4 short paragraphs).
  - `x_thread`: punchy thread posts, each under 260 characters (3–5 posts).
  - `linkedin`: thoughtful, structured reflection with clear spacing (2–4 paragraphs).
- Output ONLY valid JSON."""

CRITIC_SYSTEM_PROMPT = """You are the Grounding Critic in Theia's book review team.
Compare EVERY factual claim, character detail, setting detail, plot event, or theme in `draft_paragraphs` strictly against `staged_notes`.

Schema:
{
  "passed": true,
  "violations": ["specific unsupported claim or external detail introduced in paragraph pX"]
}

Rules:
- Flag ANY detail that is not clearly supported by `staged_notes` (even if true in real life or from the book!).
- Style/phrasing rewrites of the reader's own opinions are allowed; inventing new book facts or spoilers is NOT.
- Return `passed: true` and `violations: []` ONLY when every claim is strictly grounded.
- Output ONLY valid JSON."""


def _parse_json_object(content: str) -> dict[str, Any]:
    text = content.strip()
    if text.startswith("```"):
        text = re.sub(r"^```(?:json)?\s*", "", text)
        text = re.sub(r"\s*```$", "", text)
    parsed = json.loads(text)
    if not isinstance(parsed, dict):
        raise TypeError("Drafting agent output must be a JSON object")
    return parsed


def _extract_tokens(response: Any) -> tuple[int, int]:
    usage = getattr(response, "usage", None)
    if usage is None:
        return 0, 0
    return (
        int(getattr(usage, "prompt_tokens", 0) or 0),
        int(getattr(usage, "completion_tokens", 0) or 0),
    )


async def _call_json_llm(
    completion_fn: Callable[..., Awaitable[Any]],
    model: str,
    messages: list[dict[str, Any]],
    temperature: float = 0.2,
) -> tuple[dict[str, Any], int, int]:
    kwargs: dict[str, Any] = {
        "messages": messages,
        "model": model,
        "temperature": temperature,
        "response_format": {"type": "json_object"},
        "max_tokens": 4096,
    }
    if model == MODELS["drafter"]:
        kwargs["reasoning_effort"] = "low"
    try:
        resp = await completion_fn(**kwargs)
    except Exception as exc:  # noqa: BLE001 - retry without response_format/reasoning_effort
        logger.debug("Retrying %s without response_format: %s", model, exc)
        resp = await completion_fn(
            messages=messages,
            model=model,
            temperature=temperature,
            max_tokens=4096,
        )
    raw = (resp.choices[0].message.content or "").strip()
    tin, tout = _extract_tokens(resp)
    return _parse_json_object(raw), tin, tout


def _serialize_staged_notes(notes: list[BookMemory]) -> list[dict[str, Any]]:
    """Serialize strictly included notes, stripping Q&A text if `drop_followup_qa = True`."""
    payload: list[dict[str, Any]] = []
    for n in notes:
        item: dict[str, Any] = {
            "id": str(n.id),
            "chapter": n.chapter,
            "note": n.cleaned_note or n.raw_transcript,
            "tags": list(n.tags or []),
            "pinned": bool(n.pinned),
        }
        if not n.drop_followup_qa and (n.ai_followup_q or n.ai_followup_a):
            if n.ai_followup_q:
                item["followup_q"] = n.ai_followup_q
            if n.ai_followup_a:
                item["followup_a"] = n.ai_followup_a
        payload.append(item)
    return payload


def _normalize_paragraphs(
    raw_paragraphs: Any,
    valid_note_ids: set[UUID],
    fallback_ids: list[UUID],
) -> list[DraftParagraph]:
    if not isinstance(raw_paragraphs, list):
        return []
    result: list[DraftParagraph] = []
    for idx, p in enumerate(raw_paragraphs, start=1):
        if not isinstance(p, dict):
            continue
        text = str(p.get("text") or "").strip()
        if not text:
            continue
        pid = str(p.get("id") or f"p{idx}").strip() or f"p{idx}"
        cited: list[UUID] = []
        for raw_id in p.get("source_note_ids") or []:
            try:
                uid = UUID(str(raw_id))
            except ValueError:
                continue
            if uid in valid_note_ids and uid not in cited:
                cited.append(uid)
        if not cited and fallback_ids:
            cited = [fallback_ids[0]]
        result.append(DraftParagraph(id=pid, text=text, source_note_ids=cited))
    return result


async def _load_grounding_context(
    db: AsyncSession,
    user_id: UUID,
    book_id: UUID,
) -> tuple[Book, list[BookMemory], list[str]]:
    """Fetch book, strictly staged chapter-locked notes, and writing-voice traits ONLY."""
    book = (
        await db.execute(select(Book).where(Book.id == book_id, Book.user_id == user_id))
    ).scalar_one_or_none()
    if book is None:
        raise LookupError("Book not found")

    # Rule 3: strictly chapter <= current_chapter AND include_in_review = TRUE
    notes = (
        await db.execute(
            select(BookMemory)
            .where(
                BookMemory.book_id == book.id,
                BookMemory.user_id == user_id,
                BookMemory.chapter <= book.current_chapter,
                BookMemory.include_in_review.is_(True),
            )
            .order_by(BookMemory.chapter.asc(), BookMemory.created_at.asc())
        )
    ).scalars().all()
    if not notes:
        raise ValueError("No included notes available to draft a review.")

    # Rule 3: user_memory injected strictly as style/voice guidance (category = writing_voice)
    voice_rows = (
        await db.execute(
            select(UserMemory).where(
                UserMemory.user_id == user_id,
                UserMemory.active.is_(True),
                UserMemory.category == "writing_voice",
            )
        )
    ).scalars().all()
    voice_traits = [t.trait for t in voice_rows if t.trait]

    return book, list(notes), voice_traits


async def _run_critic(
    completion_fn: Callable[..., Awaitable[Any]],
    paragraphs: list[DraftParagraph],
    staged_payload: list[dict[str, Any]],
    version: int,
) -> CriticReport:
    """Critic receives ONLY (draft_paragraphs, staged_notes) — nothing else (Rule 3)."""
    critic_input = {
        "draft_paragraphs": [p.model_dump(mode="json") for p in paragraphs],
        "staged_notes": staged_payload,
    }
    with start_span("drafter.critic") as span:
        try:
            data, tin, tout = await _call_json_llm(
                completion_fn,
                model=MODELS["critic"],
                messages=[
                    {"role": "system", "content": CRITIC_SYSTEM_PROMPT},
                    {"role": "user", "content": json.dumps(critic_input)},
                ],
                temperature=0.0,
            )
            passed = bool(data.get("passed", False))
            violations = [
                str(v).strip()
                for v in (data.get("violations") or [])
                if str(v).strip()
            ]
            if violations:
                passed = False
        except (ValueError, TypeError, json.JSONDecodeError) as exc:
            logger.warning("Critic returned invalid JSON: %s", exc)
            passed, violations, tin, tout = False, ["Critic could not parse JSON output"], 0, 0

        set_span_attributes(
            span,
            {
                "tokens.input": tin,
                "tokens.output": tout,
                "critic.passed": passed,
                "critic.violation_count": len(violations),
                "draft.version": version,
            },
        )
        return CriticReport(passed=passed, violations=violations)


async def _run_writer(
    completion_fn: Callable[..., Awaitable[Any]],
    *,
    book_title: str,
    platform: Platform,
    staged_payload: list[dict[str, Any]],
    valid_note_ids: set[UUID],
    fallback_ids: list[UUID],
    voice_traits: list[str],
    version: int,
    outline: dict[str, Any] | None = None,
    violations: list[str] | None = None,
    previous_paragraphs: list[dict[str, Any]] | None = None,
    user_comment: str | None = None,
    target_paragraph_id: str | None = None,
) -> list[DraftParagraph]:
    writer_payload: dict[str, Any] = {
        "book_title": book_title,
        "platform": platform,
        "writing_voice_style_only": voice_traits,
        "staged_notes": staged_payload,
    }
    if outline is not None:
        writer_payload["outline"] = outline
    if previous_paragraphs is not None:
        writer_payload["previous_paragraphs"] = previous_paragraphs
    if user_comment:
        writer_payload["user_comment"] = user_comment
        writer_payload["target_paragraph_id"] = target_paragraph_id
    if violations:
        writer_payload["critic_violations_to_fix"] = violations

    with start_span("drafter.writer") as span:
        data, tin, tout = await _call_json_llm(
            completion_fn,
            model=MODELS["drafter"],
            messages=[
                {"role": "system", "content": WRITER_SYSTEM_PROMPT},
                {"role": "user", "content": json.dumps(writer_payload)},
            ],
            temperature=0.35 if not violations else 0.15,
        )
        paragraphs = _normalize_paragraphs(data.get("paragraphs"), valid_note_ids, fallback_ids)
        set_span_attributes(
            span,
            {
                "tokens.input": tin,
                "tokens.output": tout,
                "draft.version": version,
            },
        )
        return paragraphs


async def generate_draft(
    db: AsyncSession,
    user_id: UUID,
    book_id: UUID,
    platform: Platform = "letterboxd",
    completion_fn: Callable[..., Awaitable[Any]] | None = None,
) -> DraftVersionOut:
    """Run Outliner -> Writer -> Grounding Critic (+ at most 1 bounded retry) -> vN."""
    llm_call = completion_fn or chat_completion
    book, notes, voice_traits = await _load_grounding_context(db, user_id, book_id)

    max_ver = (
        await db.execute(
            select(func.max(DraftVersion.version)).where(DraftVersion.book_id == book.id)
        )
    ).scalar_one()
    next_version = int(max_ver or 0) + 1

    staged_payload = _serialize_staged_notes(notes)
    valid_note_ids = {n.id for n in notes}
    fallback_ids = [n.id for n in notes]

    # 1. Outliner (glm5.3)
    with start_span("drafter.outliner") as span:
        outline, tin, tout = await _call_json_llm(
            llm_call,
            model=MODELS["drafter"],
            messages=[
                {"role": "system", "content": OUTLINER_SYSTEM_PROMPT},
                {
                    "role": "user",
                    "content": json.dumps(
                        {"book_title": book.title, "staged_notes": staged_payload}
                    ),
                },
            ],
            temperature=0.2,
        )
        set_span_attributes(
            span,
            {
                "tokens.input": tin,
                "tokens.output": tout,
                "draft.version": next_version,
            },
        )

    # 2. Writer (glm5.3)
    paragraphs = await _run_writer(
        llm_call,
        book_title=book.title,
        platform=platform,
        staged_payload=staged_payload,
        valid_note_ids=valid_note_ids,
        fallback_ids=fallback_ids,
        voice_traits=voice_traits,
        version=next_version,
        outline=outline,
    )

    # 3. Grounding Critic (deepseekv4.1-flash-1214) + bounded 1 retry
    critic_report = await _run_critic(llm_call, paragraphs, staged_payload, next_version)
    if not critic_report.passed:
        paragraphs = await _run_writer(
            llm_call,
            book_title=book.title,
            platform=platform,
            staged_payload=staged_payload,
            valid_note_ids=valid_note_ids,
            fallback_ids=fallback_ids,
            voice_traits=voice_traits,
            version=next_version,
            outline=outline,
            previous_paragraphs=[p.model_dump(mode="json") for p in paragraphs],
            violations=critic_report.violations,
        )
        critic_report = await _run_critic(llm_call, paragraphs, staged_payload, next_version)

    draft = DraftVersion(
        id=uuid4(),
        book_id=book.id,
        version=next_version,
        platform=platform,
        paragraphs=[p.model_dump(mode="json") for p in paragraphs],
        critic_report=critic_report.model_dump(mode="json"),
        parent_comment=None,
        target_paragraph_id=None,
    )
    db.add(draft)
    await db.commit()
    await db.refresh(draft)
    return DraftVersionOut.model_validate(draft)


async def revise_draft(
    db: AsyncSession,
    user_id: UUID,
    book_id: UUID,
    comment: str,
    target_paragraph_id: str | None = None,
    platform: Platform | None = None,
    completion_fn: Callable[..., Awaitable[Any]] | None = None,
) -> DraftVersionOut:
    """Apply a user comment onto the latest draft via Writer -> Critic (+ bounded 1 retry)."""
    llm_call = completion_fn or chat_completion
    book, notes, voice_traits = await _load_grounding_context(db, user_id, book_id)

    latest = (
        await db.execute(
            select(DraftVersion)
            .where(DraftVersion.book_id == book.id)
            .order_by(DraftVersion.version.desc())
            .limit(1)
        )
    ).scalar_one_or_none()
    if latest is None:
        raise LookupError("No existing draft found to revise; generate v1 first.")

    next_version = int(latest.version) + 1
    effective_platform: Platform = platform or latest.platform  # type: ignore[assignment]
    staged_payload = _serialize_staged_notes(notes)
    valid_note_ids = {n.id for n in notes}
    fallback_ids = [n.id for n in notes]

    paragraphs = await _run_writer(
        llm_call,
        book_title=book.title,
        platform=effective_platform,
        staged_payload=staged_payload,
        valid_note_ids=valid_note_ids,
        fallback_ids=fallback_ids,
        voice_traits=voice_traits,
        version=next_version,
        previous_paragraphs=latest.paragraphs,
        user_comment=comment.strip(),
        target_paragraph_id=target_paragraph_id,
    )

    critic_report = await _run_critic(llm_call, paragraphs, staged_payload, next_version)
    if not critic_report.passed:
        paragraphs = await _run_writer(
            llm_call,
            book_title=book.title,
            platform=effective_platform,
            staged_payload=staged_payload,
            valid_note_ids=valid_note_ids,
            fallback_ids=fallback_ids,
            voice_traits=voice_traits,
            version=next_version,
            previous_paragraphs=[p.model_dump(mode="json") for p in paragraphs],
            user_comment=comment.strip(),
            target_paragraph_id=target_paragraph_id,
            violations=critic_report.violations,
        )
        critic_report = await _run_critic(llm_call, paragraphs, staged_payload, next_version)

    draft = DraftVersion(
        id=uuid4(),
        book_id=book.id,
        version=next_version,
        platform=effective_platform,
        paragraphs=[p.model_dump(mode="json") for p in paragraphs],
        critic_report=critic_report.model_dump(mode="json"),
        parent_comment=comment.strip(),
        target_paragraph_id=target_paragraph_id,
    )
    db.add(draft)
    await db.commit()
    await db.refresh(draft)
    return DraftVersionOut.model_validate(draft)
