"""Sarvam Prism Anti-Annoyance Follow-Up Gate (M2 — sarvam-prism).

Ask at most one follow-up question only when P(ask_one_question) >= PRISM_ASK_THRESHOLD (0.72).
"""

from __future__ import annotations

import logging

import httpx

from app.services.sarvam import PrismResult, call_prism_gate
from app.tracing import set_span_attributes, start_span

logger = logging.getLogger(__name__)


async def evaluate_followup_gate(
    utterance: str,
    book_title: str | None,
    chapter: int | None,
    had_logged_thought: bool,
    turns_since_last_followup: int | None = None,
    http_client: httpx.AsyncClient | None = None,
) -> PrismResult:
    """Decide whether to silently log or ask a single optional follow-up question."""
    on_cooldown = (
        turns_since_last_followup is not None and turns_since_last_followup < 2
    )
    if not had_logged_thought or not utterance.strip() or on_cooldown:
        with start_span("gate.prism") as span:
            result = PrismResult(
                p_log_only=1.0,
                p_ask_question=0.0,
                decision="log_only",
                raw_scores={"log_only": 1.0, "ask_one_question": 0.0},
            )
            set_span_attributes(
                span,
                {
                    "prism.p_log_only": result.p_log_only,
                    "prism.p_ask_question": result.p_ask_question,
                    "gate.decision": result.decision,
                    "gate.cooldown_skipped": on_cooldown,
                },
            )
            return result

    context_parts = []
    if book_title:
        context_parts.append(f"Book: {book_title}")
    if chapter is not None:
        context_parts.append(f"Chapter: {chapter}")
    header = " | ".join(context_parts)
    prompt = f"{header}\nReader thought: {utterance.strip()}" if header else utterance.strip()

    try:
        return await call_prism_gate(prompt, http_client=http_client)
    except Exception as exc:  # noqa: BLE001 - intentional fail-open to log_only
        logger.warning("Prism gate failed; defaulting to log_only: %s", exc)
        with start_span("gate.prism") as span:
            result = PrismResult(
                p_log_only=1.0,
                p_ask_question=0.0,
                decision="log_only",
                raw_scores={"log_only": 1.0, "ask_one_question": 0.0},
            )
            set_span_attributes(
                span,
                {
                    "prism.p_log_only": result.p_log_only,
                    "prism.p_ask_question": result.p_ask_question,
                    "gate.decision": result.decision,
                },
            )
            return result
