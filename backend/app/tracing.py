"""OpenTelemetry + OpenInference setup exporting spans to Arize Phoenix,
plus a lightweight structured console request/span tracer for local dev.

Root spans:  turn.capture, draft.generate, draft.revise, recap.generate
Child spans: stt.saaras, gate.prism, intake.agent, memory.router,
             drafter.outliner, drafter.writer, drafter.critic, tts.bulbul
"""

import json
import logging
import time
from collections import deque
from contextlib import nullcontext
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from app.config import BACKEND_DIR, get_settings

logger = logging.getLogger("theia.tracer")
if not logger.handlers:
    handler = logging.StreamHandler()
    handler.setFormatter(logging.Formatter("%(asctime)s | %(levelname)s | %(message)s", "%H:%M:%S"))
    logger.addHandler(handler)
    logger.setLevel(logging.INFO)
    logger.propagate = False

_tracer: Any = None
_recent_events: deque[dict[str, Any]] = deque(maxlen=100)
_LOG_FILE = BACKEND_DIR / "logs" / "events.jsonl"


def record_trace_event(event: dict[str, Any]) -> None:
    """Append a structured trace/request/client record to memory and backend/logs/events.jsonl."""
    payload = {
        "ts": datetime.now(timezone.utc).isoformat(timespec="milliseconds"),
        **event,
    }
    _recent_events.appendleft(payload)
    try:
        _LOG_FILE.parent.mkdir(parents=True, exist_ok=True)
        with _LOG_FILE.open("a", encoding="utf-8") as fh:
            fh.write(json.dumps(payload, default=str) + "\n")
    except OSError:
        # Never break request handling if log file write fails
        pass


def get_recent_trace_events(limit: int = 50) -> list[dict[str, Any]]:
    """Return most recent trace/request events (newest first)."""
    return list(_recent_events)[: max(1, min(limit, 100))]


def _is_collector_reachable(endpoint: str, timeout: float = 0.2) -> bool:
    """Quick TCP probe so we don't spam OTLP retry errors when Phoenix isn't running."""
    import socket
    from urllib.parse import urlsplit

    parsed = urlsplit(endpoint)
    host = parsed.hostname
    port = parsed.port or (443 if parsed.scheme == "https" else 80)
    if not host:
        return False
    try:
        with socket.create_connection((host, port), timeout=timeout):
            return True
    except OSError:
        return False


def init_tracing() -> None:
    """Initialize OTel tracer exporting to local Arize Phoenix if reachable."""
    global _tracer
    settings = get_settings()

    if not _is_collector_reachable(settings.phoenix_collector_endpoint):
        logger.info(
            "Phoenix not reachable at %s — using console + /v1/debug/traces only",
            settings.phoenix_collector_endpoint,
        )
        _tracer = None
        return

    try:
        from opentelemetry import trace
        from opentelemetry.exporter.otlp.proto.http.trace_exporter import (
            OTLPSpanExporter,
        )
        from opentelemetry.sdk.resources import Resource
        from opentelemetry.sdk.trace import TracerProvider
        from opentelemetry.sdk.trace.export import BatchSpanProcessor

        resource = Resource.create({"service.name": settings.otel_service_name})
        provider = TracerProvider(resource=resource)
        exporter = OTLPSpanExporter(endpoint=settings.phoenix_collector_endpoint)
        provider.add_span_processor(BatchSpanProcessor(exporter))
        trace.set_tracer_provider(provider)
        _tracer = trace.get_tracer(settings.otel_service_name)
        logger.info("Tracing initialized -> %s", settings.phoenix_collector_endpoint)
    except Exception as exc:  # noqa: BLE001, pragma: no cover - optional in M1 skeleton
        logger.warning("Arize Phoenix tracing not active yet: %s", exc)
        _tracer = None


def set_tracer_for_testing(tracer: Any) -> None:
    """Inject an OpenTelemetry tracer (e.g., backed by InMemorySpanExporter) in tests."""
    global _tracer
    _tracer = tracer


def _coerce_attr_value(value: Any) -> Any:
    if isinstance(value, (bool, int, float, str)):
        return value
    if isinstance(value, dict):
        return json.dumps(value)
    if isinstance(value, (list, tuple)):
        if all(isinstance(item, (bool, int, float, str)) for item in value):
            return list(value)
        return json.dumps(value, default=str)
    return str(value)


def set_span_attributes(span: Any, attrs: dict[str, Any]) -> None:
    """Safely attach non-None attributes onto an active OpenTelemetry span."""
    if span is None or not hasattr(span, "set_attribute"):
        return
    for key, value in attrs.items():
        if value is None:
            continue
        span.set_attribute(key, _coerce_attr_value(value))


class _LoggedSpan:
    """Wraps an OTel span (or no-op) and logs duration + attributes cleanly."""

    def __init__(self, name: str, attributes: dict[str, Any] | None, inner: Any):
        self._name = name
        self._attrs = dict(attributes or {})
        self._inner = inner
        self._started = 0.0
        self._active_span: Any = None

    def set_attribute(self, key: str, value: Any) -> None:
        self._attrs[key] = value
        if self._active_span is not None and hasattr(self._active_span, "set_attribute"):
            self._active_span.set_attribute(key, _coerce_attr_value(value))

    def __enter__(self):
        self._started = time.perf_counter()
        self._active_span = self._inner.__enter__() if self._inner is not None else None
        logger.info("SPAN start  %-18s attrs=%s", self._name, json.dumps(self._attrs, default=str))
        return self

    def __exit__(self, exc_type, exc, tb):
        latency_ms = int((time.perf_counter() - self._started) * 1000)
        status = "error" if exc_type else "ok"
        if exc_type:
            self._attrs["error"] = f"{exc_type.__name__}: {exc}"
        logger.info(
            "SPAN end    %-18s status=%s %dms attrs=%s",
            self._name,
            status,
            latency_ms,
            json.dumps(self._attrs, default=str),
        )
        record_trace_event(
            {
                "kind": "span",
                "name": self._name,
                "status": status,
                "latency_ms": latency_ms,
                "attrs": self._attrs,
            }
        )
        if self._inner is not None:
            return self._inner.__exit__(exc_type, exc, tb)
        return False


def start_span(name: str, attributes: dict[str, Any] | None = None):
    coerced = (
        {k: _coerce_attr_value(v) for k, v in attributes.items() if v is not None}
        if attributes
        else {}
    )
    inner = _tracer.start_as_current_span(name, attributes=coerced) if _tracer is not None else nullcontext()
    return _LoggedSpan(name=name, attributes=coerced, inner=inner)
