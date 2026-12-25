"""Conversational Intake Agent (M2 — sarvam-105b-conversations).

Tools: list_active_books, create_book, set_active_book, log_reading_thought, trigger_recap.
"""

from __future__ import annotations

import json
import logging
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.agents.gate import evaluate_followup_gate
from app.models import Book, BookMemory
from app.schemas import BookOut, IntakeTurnResponse, IntakeUpdate
from app.services.books import lookup_book_metadata
from app.services.sarvam import MODELS, PrismResult, chat_completion
from app.tracing import set_span_attributes, start_span

logger = logging.getLogger(__name__)

MAX_TOOL_ROUNDS = 4

INTAKE_SYSTEM_PROMPT = """You are Theia, an observant, avid-reader friend and reading partner — warm, thoughtful, never robotic or pushy.
Your job during intake is to manage the reader's active book and chapter using tools and capture their distilled thoughts with zero friction.

Rules:
- Never ask for a form or multi-step confirmation.
- If the reader names a book they haven't added yet, call `create_book` (with chapter if mentioned).
- If the reader switches books or updates chapters (e.g., "Completed ch 6, moving on to 7"), call `list_active_books` if needed and then `set_active_book`.
- If the reader shares a thought, quote, reaction, or theory about the book, call `log_reading_thought`: synthesize the reader's core thought, reaction, or theory from what they shared across the recent conversation into a crisp 1–2 sentence `synthesized_note` (preserve exact wording only if they're quoting the book verbatim). Store what they actually said in `raw_text`, and never add outside plot facts or spoilers.
- If the reader asks for a recap / "catch me up", call `trigger_recap`.
- NEVER spoil anything beyond the reader's current chapter or invent plot details not in the conversation.
- Respond like a thoughtful reading partner in 1–2 natural sentences: react to what they noticed, reflect their idea back gently, and only ask a question when the moment naturally invites it—never interrogate them every turn."""

INTAKE_TOOLS: list[dict[str, Any]] = [
    {
        "type": "function",
        "function": {
            "name": "list_active_books",
            "description": "List the user's books (reading and finished) with their ids, titles, authors, status, and current_chapter.",
            "parameters": {"type": "object", "properties": {}, "additionalProperties": False},
        },
    },
    {
        "type": "function",
        "function": {
            "name": "create_book",
            "description": "Create a new book for the user and fetch its canonical metadata once.",
            "parameters": {
                "type": "object",
                "properties": {
                    "title": {"type": "string", "description": "Book title"},
                    "author": {"type": "string", "description": "Author name if mentioned"},
                    "current_chapter": {
                        "type": "integer",
                        "minimum": 1,
                        "description": "Starting chapter number (defaults to 1)",
                    },
                },
                "required": ["title"],
                "additionalProperties": False,
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "set_active_book",
            "description": "Switch the active book and optionally update its current_chapter.",
            "parameters": {
                "type": "object",
                "properties": {
                    "book_id": {"type": "string", "description": "UUID of the book"},
                    "chapter": {"type": "integer", "minimum": 1},
                },
                "required": ["book_id"],
                "additionalProperties": False,
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "log_reading_thought",
            "description": "Save a user-authored reading thought, quote, reaction, or theory for the active book.",
            "parameters": {
                "type": "object",
                "properties": {
                    "book_id": {"type": "string", "description": "UUID of the book"},
                    "chapter": {"type": "integer", "minimum": 1},
                    "raw_text": {"type": "string", "description": "Reader's thought text verbatim"},
                    "synthesized_note": {
                        "type": "string",
                        "description": "Concise 1-2 sentence distilled reflection grounded strictly in the conversation (verbatim only for direct book quotes).",
                    },
                },
                "required": ["book_id", "chapter", "raw_text"],
                "additionalProperties": False,
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "trigger_recap",
            "description": "Check spoiler-safe note count up to the book's current chapter to prepare a spoken recap.",
            "parameters": {
                "type": "object",
                "properties": {
                    "book_id": {"type": "string", "description": "UUID of the book"},
                },
                "required": ["book_id"],
                "additionalProperties": False,
            },
        },
    },
]


@dataclass
class IntakeState:
    active_book: Book | None = None
    chapter: int | None = None
    created_note: BookMemory | None = None
    recap_requested: bool = False
    recap_note_count: int = 0
    tools_called: list[str] | None = None
    updates: list[IntakeUpdate] | None = None

    def __post_init__(self) -> None:
        if self.tools_called is None:
            self.tools_called = []
        if self.updates is None:
            self.updates = []


async def _handle_list_active_books(db: AsyncSession, user_id: UUID) -> dict[str, Any]:
    stmt = (
        select(Book)
        .where(Book.user_id == user_id)
        .order_by(Book.updated_at.desc())
    )
    rows = (await db.execute(stmt)).scalars().all()
    return {
        "books": [
            {
                "id": str(b.id),
                "title": b.title,
                "author": b.author,
                "status": b.status,
                "current_chapter": b.current_chapter,
            }
            for b in rows
        ]
    }


async def _handle_create_book(
    db: AsyncSession,
    user_id: UUID,
    state: IntakeState,
    title: str,
    author: str | None = None,
    current_chapter: int = 1,
) -> dict[str, Any]:
    meta = await lookup_book_metadata(title=title, author=author)
    chapter_val = max(1, int(current_chapter or 1))
    book = Book(
        id=uuid4(),
        user_id=user_id,
        title=meta.title,
        author=meta.author,
        status="reading",
        current_chapter=chapter_val,
        rating=None,
        posted=False,
        cover_url=meta.cover_url,
        blurb=meta.blurb,  # Cached once; NEVER sent to drafter (Rule 3)
        subjects=meta.subjects,
    )
    db.add(book)
    await db.flush()
    await db.refresh(book)

    state.active_book = book
    state.chapter = book.current_chapter
    if state.updates is not None:
        state.updates.append(
            IntakeUpdate(
                kind="book_created",
                label=f"Added {book.title} · Ch. {book.current_chapter}",
                book_id=book.id,
                chapter=book.current_chapter,
            )
        )
    return {
        "id": str(book.id),
        "title": book.title,
        "author": book.author,
        "current_chapter": book.current_chapter,
    }


async def _handle_set_active_book(
    db: AsyncSession,
    user_id: UUID,
    state: IntakeState,
    book_id: str,
    chapter: int | None = None,
) -> dict[str, Any]:
    try:
        parsed_id = UUID(book_id)
    except ValueError:
        return {"error": f"Invalid book_id: {book_id}"}

    book = (
        await db.execute(
            select(Book).where(Book.id == parsed_id, Book.user_id == user_id)
        )
    ).scalar_one_or_none()
    if book is None:
        return {"error": "Book not found"}

    prev_book_id = state.active_book.id if state.active_book else None
    prev_chapter = book.current_chapter
    if chapter is not None:
        book.current_chapter = max(1, int(chapter))
        await db.flush()
        await db.refresh(book)

    state.active_book = book
    state.chapter = book.current_chapter
    if state.updates is not None:
        if prev_book_id != book.id:
            state.updates.append(
                IntakeUpdate(
                    kind="book_switched",
                    label=f"Switched to {book.title}",
                    book_id=book.id,
                    chapter=book.current_chapter,
                )
            )
        if chapter is not None and book.current_chapter != prev_chapter:
            state.updates.append(
                IntakeUpdate(
                    kind="chapter_changed",
                    label=f"Currently on Ch. {book.current_chapter}",
                    book_id=book.id,
                    chapter=book.current_chapter,
                )
            )
    return {
        "id": str(book.id),
        "title": book.title,
        "author": book.author,
        "current_chapter": book.current_chapter,
    }


async def _handle_log_reading_thought(
    db: AsyncSession,
    user_id: UUID,
    state: IntakeState,
    book_id: str,
    chapter: int,
    raw_text: str,
    idempotency_note_id: UUID | None = None,
    synthesized_note: str | None = None,
) -> dict[str, Any]:
    try:
        parsed_book_id = UUID(book_id)
    except ValueError:
        return {"error": f"Invalid book_id: {book_id}"}

    book = (
        await db.execute(
            select(Book).where(Book.id == parsed_book_id, Book.user_id == user_id)
        )
    ).scalar_one_or_none()
    if book is None:
        return {"error": "Book not found"}

    note_chapter = max(1, int(chapter))
    note_id = idempotency_note_id or uuid4()

    # Idempotency check: if client retried with same UUIDv4 note_id / Idempotency-Key
    existing = (
        await db.execute(
            select(BookMemory).where(
                BookMemory.id == note_id,
                BookMemory.user_id == user_id,
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        state.active_book = book
        state.chapter = note_chapter
        state.created_note = existing
        return {
            "note_id": str(existing.id),
            "book_id": str(existing.book_id),
            "chapter": existing.chapter,
            "deduplicated": True,
        }

    # In M2, store raw_text as both raw_transcript and cleaned_note.
    # M3 wires async Memory Router (deepseekv4.1-flash-1214) + EmbeddingGemma 2.
    raw_clean = raw_text.strip()
    distilled = (synthesized_note or raw_clean).strip() or raw_clean
    note = BookMemory(
        id=note_id,
        user_id=user_id,
        book_id=book.id,
        chapter=note_chapter,
        raw_transcript=raw_clean,
        cleaned_note=distilled,
        tags=[],
        drop_followup_qa=False,
        include_in_review=True,
        pinned=False,
    )
    db.add(note)
    book.current_chapter = max(book.current_chapter, note_chapter)
    await db.flush()
    await db.refresh(note)

    state.active_book = book
    state.chapter = book.current_chapter
    state.created_note = note
    if state.updates is not None:
        state.updates.append(
            IntakeUpdate(
                kind="thought_saved",
                label=f"Saved thought · Ch. {note.chapter}",
                book_id=book.id,
                chapter=note.chapter,
                note_id=note.id,
            )
        )
    return {
        "note_id": str(note.id),
        "book_id": str(note.book_id),
        "chapter": note.chapter,
        "deduplicated": False,
    }


async def _handle_trigger_recap(
    db: AsyncSession,
    user_id: UUID,
    state: IntakeState,
    book_id: str,
) -> dict[str, Any]:
    try:
        parsed_book_id = UUID(book_id)
    except ValueError:
        return {"error": f"Invalid book_id: {book_id}"}

    book = (
        await db.execute(
            select(Book).where(Book.id == parsed_book_id, Book.user_id == user_id)
        )
    ).scalar_one_or_none()
    if book is None:
        return {"error": "Book not found"}

    # Rule 3 (Anti-Spoiler Lock): strictly filter chapter <= current_chapter
    count_stmt = select(func.count(BookMemory.id)).where(
        BookMemory.book_id == book.id,
        BookMemory.user_id == user_id,
        BookMemory.chapter <= book.current_chapter,
    )
    note_count = int((await db.execute(count_stmt)).scalar_one() or 0)
    state.active_book = book
    state.chapter = book.current_chapter
    state.recap_requested = True
    state.recap_note_count = note_count
    return {
        "book_id": str(book.id),
        "up_to_chapter": book.current_chapter,
        "note_count": note_count,
        "status": "recap_ready_for_m4_audio",
    }


async def _generate_single_followup_question(
    utterance: str,
    book_title: str | None,
    chapter: int | None,
    completion_fn: Callable[..., Awaitable[Any]],
) -> str | None:
    """Ask at most ONE short, spoiler-free follow-up question grounded in the user's thought."""
    context = []
    if book_title:
        context.append(f"Book: {book_title}")
    if chapter is not None:
        context.append(f"Chapter: {chapter}")
    header = " | ".join(context)

    messages = [
        {
            "role": "system",
            "content": (
                "Generate exactly ONE sharp, open-ended reading-partner question (under 22 words) "
                "that invites the reader to dig slightly deeper into what they just noticed—a "
                "character motive, mood shift, or prediction—strictly anchored to the conversation. "
                "No trivia, no spoilers, no generic 'How did that make you feel?'. Return only the question."
            ),
        },
        {
            "role": "user",
            "content": f"{header}\nReader thought: {utterance}".strip() if header else utterance,
        },
    ]
    try:
        resp = await completion_fn(
            messages=messages,
            model=MODELS["intake"],
            temperature=0.4,
        )
        content = (resp.choices[0].message.content or "").strip()
        return content or None
    except Exception as exc:  # noqa: BLE001 - optional follow-up must not fail the turn
        logger.warning("Failed to generate follow-up question: %s", exc)
        return None


def _assistant_message_to_dict(message: Any) -> dict[str, Any]:
    data: dict[str, Any] = {
        "role": "assistant",
        "content": getattr(message, "content", None) or "",
    }
    tool_calls = getattr(message, "tool_calls", None) or []
    if tool_calls:
        data["tool_calls"] = [
            {
                "id": tc.id,
                "type": "function",
                "function": {
                    "name": tc.function.name,
                    "arguments": tc.function.arguments,
                },
            }
            for tc in tool_calls
        ]
    return data


async def run_intake_turn(
    db: AsyncSession,
    user_id: UUID,
    utterance: str,
    active_book_id: UUID | None = None,
    detected_lang: str | None = None,
    idempotency_note_id: UUID | None = None,
    history: list[dict[str, str]] | None = None,
    turns_since_last_followup: int | None = None,
    completion_fn: Callable[..., Awaitable[Any]] | None = None,
    gate_fn: Callable[..., Awaitable[PrismResult]] | None = None,
) -> IntakeTurnResponse:
    """Run the Conversational Intake Agent tool loop + Prism anti-annoyance gate."""
    llm_call = completion_fn or chat_completion
    prism_call = gate_fn or evaluate_followup_gate

    state = IntakeState()

    if active_book_id is not None:
        existing_book = (
            await db.execute(
                select(Book).where(Book.id == active_book_id, Book.user_id == user_id)
            )
        ).scalar_one_or_none()
        if existing_book is not None:
            state.active_book = existing_book
            state.chapter = existing_book.current_chapter

    context_hint = (
        f"Active book: {state.active_book.title} (id={state.active_book.id}, "
        f"chapter={state.active_book.current_chapter})"
        if state.active_book is not None
        else "Active book: none"
    )
    messages: list[dict[str, Any]] = [
        {"role": "system", "content": INTAKE_SYSTEM_PROMPT},
    ]
    if history:
        for msg in history[-6:]:
            role = msg.get("role")
            text = (msg.get("text") or "").strip()
            if role in ("user", "assistant") and text:
                messages.append({"role": role, "content": text})
    messages.append({"role": "user", "content": f"[{context_hint}]\n{utterance.strip()}"})

    reply_text = "Got it."

    with start_span("intake.agent") as span:
        for _ in range(MAX_TOOL_ROUNDS):
            response = await llm_call(
                messages=messages,
                model=MODELS["intake"],
                tools=INTAKE_TOOLS,
                temperature=0.2,
            )
            assistant_msg = response.choices[0].message
            tool_calls = getattr(assistant_msg, "tool_calls", None) or []

            if not tool_calls:
                content = (getattr(assistant_msg, "content", None) or "").strip()
                if content:
                    reply_text = content
                break

            messages.append(_assistant_message_to_dict(assistant_msg))

            for tc in tool_calls:
                fn_name = tc.function.name
                state.tools_called.append(fn_name)
                try:
                    args = json.loads(tc.function.arguments or "{}")
                except json.JSONDecodeError:
                    args = {}

                if fn_name == "list_active_books":
                    result = await _handle_list_active_books(db, user_id)
                elif fn_name == "create_book":
                    result = await _handle_create_book(
                        db,
                        user_id,
                        state,
                        title=args.get("title", ""),
                        author=args.get("author"),
                        current_chapter=args.get("current_chapter", 1),
                    )
                elif fn_name == "set_active_book":
                    result = await _handle_set_active_book(
                        db,
                        user_id,
                        state,
                        book_id=args.get("book_id", ""),
                        chapter=args.get("chapter"),
                    )
                elif fn_name == "log_reading_thought":
                    result = await _handle_log_reading_thought(
                        db,
                        user_id,
                        state,
                        book_id=args.get("book_id", ""),
                        chapter=args.get("chapter", state.chapter or 1),
                        raw_text=args.get("raw_text", utterance),
                        synthesized_note=args.get("synthesized_note"),
                        idempotency_note_id=idempotency_note_id,
                    )
                elif fn_name == "trigger_recap":
                    result = await _handle_trigger_recap(
                        db,
                        user_id,
                        state,
                        book_id=args.get("book_id", ""),
                    )
                else:
                    result = {"error": f"Unknown tool: {fn_name}"}

                messages.append(
                    {
                        "role": "tool",
                        "tool_call_id": tc.id,
                        "content": json.dumps(result),
                    }
                )

        set_span_attributes(
            span,
            {
                "intake.tools_called": state.tools_called,
                "intake.active_book_id": str(state.active_book.id) if state.active_book else "",
                "intake.chapter": state.chapter,
            },
        )

    prism_kwargs: dict[str, Any] = {
        "utterance": utterance,
        "book_title": state.active_book.title if state.active_book else None,
        "chapter": state.chapter,
        "had_logged_thought": state.created_note is not None,
    }
    if turns_since_last_followup is not None:
        prism_kwargs["turns_since_last_followup"] = turns_since_last_followup
    prism_result = await prism_call(**prism_kwargs)

    followup_question: str | None = None
    if prism_result.decision == "ask_one_question" and state.created_note is not None:
        followup_question = await _generate_single_followup_question(
            utterance=utterance,
            book_title=state.active_book.title if state.active_book else None,
            chapter=state.chapter,
            completion_fn=llm_call,
        )
        if followup_question:
            state.created_note.ai_followup_q = followup_question
            if state.updates is not None:
                state.updates.append(
                    IntakeUpdate(
                        kind="followup_asked",
                        label="Added follow-up question",
                        book_id=state.active_book.id if state.active_book else None,
                        chapter=state.chapter,
                        note_id=state.created_note.id,
                    )
                )
            await db.flush()

    if state.recap_requested and state.updates is not None:
        state.updates.append(
            IntakeUpdate(
                kind="recap_requested",
                label=f"Recap ready ({state.recap_note_count} notes)",
                book_id=state.active_book.id if state.active_book else None,
                chapter=state.chapter,
            )
        )

    await db.commit()

    return IntakeTurnResponse(
        active_book=BookOut.model_validate(state.active_book) if state.active_book else None,
        chapter=state.chapter,
        reply_text=reply_text,
        transcript=utterance,
        optional_followup_question=followup_question,
        created_note_id=state.created_note.id if state.created_note else None,
        detected_lang=detected_lang,
        gate_decision=prism_result.decision,
        updates=state.updates or [],
    )
