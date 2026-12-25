"""OpenTelemetry + OpenInference setup exporting spans to Arize Phoenix.

Root spans:  turn.capture, draft.generate, draft.revise, recap.generate
Child spans: stt.saaras, gate.prism, intake.agent, memory.router,
             drafter.outliner, drafter.writer, drafter.critic, tts.bulbul
"""

import json
import logging
from contextlib import nullcontext
from typing import Any

from app.config import get_settings

logger = logging.getLogger(__name__)

_tracer: Any = None


def init_tracing() -> None:
    """Initialize OTel tracer exporting to local Arize Phoenix if installed."""
    global _tracer
    settings = get_settings()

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


def start_span(name: str, attributes: dict[str, Any] | None = None):
    if _tracer is None:
        return nullcontext()
    coerced = (
        {k: _coerce_attr_value(v) for k, v in attributes.items() if v is not None}
        if attributes
        else {}
    )
    return _tracer.start_as_current_span(name, attributes=coerced)
