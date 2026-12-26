"""Sarvam AI client wrapper (M2–M4).

Endpoints per .agents/agents.md §5:
- STT:          saaras:v4 (mode="codemix") via sarvamai SDK
- Follow-Up:    sarvam-prism via POST /v2/systemone
- Intake:       sarvam-105b-conversations via /v2/chat/completions
- Memory:       deepseekv4.1-flash-1214 via /v2/chat/completions
- Embeddings:   EmbeddingGemma 2 (768-dim) via /v2/embeddings
- Drafter:      glm5.3 (Outliner + Writer) & deepseekv4.1-flash-1214 (Critic)
- Recap TTS:    bulbul:v4-flash (mp3, 24000 Hz) via sarvamai SDK
"""

from __future__ import annotations

import base64
import logging
import shutil
import subprocess
import tempfile
import time
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Literal

import httpx
from openai import AsyncOpenAI

from app.config import get_settings
from app.tracing import set_span_attributes, start_span

logger = logging.getLogger(__name__)

MODELS = {
    "stt": "saaras:v4",
    "gate": "sarvam-prism",
    "intake": "sarvam-105b-conversations",
    "memory_router": "deepseekv4.1-flash-1214",
    "embeddings": "embeddinggemma-2",
    "drafter": "glm5.3",
    "critic": "deepseekv4.1-flash-1214",
    "tts": "bulbul:v4-flash",
}

MAX_AUDIO_DURATION_SEC = 45.0
STT_CHUNK_DURATION_SEC = 25

# All languages supported by Sarvam saaras:v4 (plus auto-detect "unknown").
SARVAM_LANGUAGES: dict[str, str] = {
    "en-IN": "English",
    "bn-IN": "Bengali",
    "hi-IN": "Hindi",
    "ta-IN": "Tamil",
    "te-IN": "Telugu",
    "kn-IN": "Kannada",
    "ml-IN": "Malayalam",
    "mr-IN": "Marathi",
    "gu-IN": "Gujarati",
    "od-IN": "Odia",
    "pa-IN": "Punjabi",
    "as-IN": "Assamese",
    "ur-IN": "Urdu",
    "ne-IN": "Nepali",
    "kok-IN": "Konkani",
    "ks-IN": "Kashmiri",
    "sd-IN": "Sindhi",
    "sa-IN": "Sanskrit",
    "sat-IN": "Santali",
    "mni-IN": "Manipuri",
    "brx-IN": "Bodo",
    "mai-IN": "Maithili",
    "doi-IN": "Dogri",
    "unknown": "Auto-detect",
}

DEFAULT_VOICE_FOR_LANGUAGE: dict[str, str] = {
    "en-IN": "ishita_enhi_companion",
    "hi-IN": "ishita_enhi_companion",
    "bn-IN": "roopa_bn_conversational",
    "ta-IN": "gokul_ta_narration",
    "te-IN": "kavitha_te_conversation",
    "kn-IN": "chaitra_kn_conversation",
    "ml-IN": "ishita_enhi_companion",
    "mr-IN": "ishita_mr_conversational",
    "gu-IN": "bhavik_gu_conversation",
    "od-IN": "ishita_enhi_companion",
    "pa-IN": "anand_pa_conversation",
}

TTS_SUPPORTED_LANGUAGES: set[str] = {
    "bn-IN",
    "en-IN",
    "gu-IN",
    "hi-IN",
    "kn-IN",
    "ml-IN",
    "mr-IN",
    "od-IN",
    "pa-IN",
    "ta-IN",
    "te-IN",
}


def language_name_for_code(code: str | None) -> str:
    if not code:
        return "English"
    return SARVAM_LANGUAGES.get(code.strip(), "English")


def default_voice_for_language(code: str | None) -> str:
    if not code:
        return "ishita_enhi_companion"
    return DEFAULT_VOICE_FOR_LANGUAGE.get(code.strip(), "ishita_enhi_companion")


def tts_lang_for_preference(pref: str | None) -> str:
    if not pref or pref == "unknown":
        return "en-IN"
    cleaned = pref.strip()
    return cleaned if cleaned in TTS_SUPPORTED_LANGUAGES else "en-IN"

GateDecision = Literal["log_only", "ask_one_question"]

# Maps MIME types / extensions (especially Expo's audio/m4a) to saaras:v4 input_audio_codec values.
_MIME_TO_CODEC: dict[str, str] = {
    "audio/m4a": "x-m4a",
    "audio/x-m4a": "x-m4a",
    "audio/mp4": "mp4",
    "video/mp4": "mp4",
    "audio/aac": "aac",
    "audio/x-aac": "x-aac",
    "audio/wav": "wav",
    "audio/x-wav": "x-wav",
    "audio/wave": "wave",
    "audio/mpeg": "mp3",
    "audio/mp3": "mp3",
    "audio/ogg": "ogg",
    "audio/opus": "opus",
    "audio/flac": "flac",
    "audio/x-flac": "x-flac",
    "audio/webm": "webm",
}

_EXT_TO_CODEC: dict[str, str] = {
    ".m4a": "x-m4a",
    ".mp4": "mp4",
    ".aac": "aac",
    ".wav": "wav",
    ".mp3": "mp3",
    ".mpeg": "mpeg",
    ".ogg": "ogg",
    ".opus": "opus",
    ".flac": "flac",
    ".webm": "webm",
}


@dataclass
class TranscriptionResult:
    transcript: str
    detected_lang: str | None = None
    duration_ms: int = 0


@dataclass
class PrismResult:
    p_log_only: float
    p_ask_question: float
    decision: GateDecision
    raw_scores: dict[str, float] = field(default_factory=dict)


@dataclass
class TTSResult:
    audio_bytes: bytes
    latency_ms: int
    char_count: int


def resolve_audio_codec(filename: str | None, content_type: str | None) -> str | None:
    """Resolve saaras:v4 `input_audio_codec` from MIME type or file extension."""
    if content_type:
        mime = content_type.split(";", 1)[0].strip().lower()
        if mime in _MIME_TO_CODEC:
            return _MIME_TO_CODEC[mime]
    if filename:
        lower = filename.lower()
        for ext, codec in _EXT_TO_CODEC.items():
            if lower.endswith(ext):
                return codec
    return None


def _get_openai_client() -> AsyncOpenAI:
    settings = get_settings()
    if not settings.sarvam_api_key:
        raise RuntimeError("SARVAM_API_KEY is not configured in backend/.env")
    return AsyncOpenAI(
        api_key=settings.sarvam_api_key,
        base_url=settings.sarvam_base_url.rstrip("/"),
    )


def _get_sarvam_client():
    from sarvamai import AsyncSarvamAI

    settings = get_settings()
    if not settings.sarvam_api_key:
        raise RuntimeError("SARVAM_API_KEY is not configured in backend/.env")
    return AsyncSarvamAI(api_subscription_key=settings.sarvam_api_key)


def _extract_duration_ms(response: Any, fallback_ms: int) -> int:
    """Best-effort audio duration extraction from STT timestamps/words if returned."""
    timestamps = getattr(response, "timestamps", None)
    if timestamps is not None:
        end_times = getattr(timestamps, "end_time_seconds", None)
        if end_times:
            return max(0, round(float(end_times[-1]) * 1000))
    segments = getattr(response, "segments", None)
    if segments:
        last_end = getattr(segments[-1], "end_time_seconds", None)
        if last_end is not None:
            return max(0, round(float(last_end) * 1000))
    return fallback_ms


def _guess_suffix(filename: str | None, content_type: str | None) -> str:
    if filename:
        for ext in _EXT_TO_CODEC:
            if filename.lower().endswith(ext):
                return ext
    if content_type:
        mime = content_type.split(";", 1)[0].strip().lower()
        mapping = {
            "audio/webm": ".webm",
            "audio/ogg": ".ogg",
            "audio/mp4": ".mp4",
            "audio/m4a": ".m4a",
            "audio/x-m4a": ".m4a",
            "audio/mpeg": ".mp3",
            "audio/mp3": ".mp3",
            "audio/wav": ".wav",
            "audio/x-wav": ".wav",
            "audio/aac": ".aac",
        }
        if mime in mapping:
            return mapping[mime]
    return ".m4a"


def _probe_audio_duration_sec(audio_bytes: bytes, suffix: str) -> float | None:
    """Best-effort audio duration probe using ffprobe (returns None if unavailable)."""
    ffprobe = shutil.which("ffprobe")
    if not ffprobe:
        return None
    try:
        with tempfile.NamedTemporaryFile(suffix=suffix, delete=True) as tmp:
            tmp.write(audio_bytes)
            tmp.flush()
            proc = subprocess.run(
                [
                    ffprobe,
                    "-v",
                    "error",
                    "-show_entries",
                    "format=duration",
                    "-of",
                    "default=noprint_wrappers=1:nokey=1",
                    tmp.name,
                ],
                capture_output=True,
                text=True,
                timeout=10,
                check=False,
            )
            raw = (proc.stdout or "").strip()
            if proc.returncode == 0 and raw and raw != "N/A":
                return float(raw)
    except Exception as exc:  # noqa: BLE001 - best-effort probe
        logger.debug("ffprobe failed: %s", exc)
    return None


def _split_audio_chunks(
    audio_bytes: bytes,
    suffix: str,
    chunk_sec: int = STT_CHUNK_DURATION_SEC,
) -> list[bytes]:
    """Transcode and split audio into <= chunk_sec MP3 segments using ffmpeg."""
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        raise RuntimeError(
            "Audio is longer than 30 seconds and ffmpeg is not installed to split it."
        )
    with tempfile.TemporaryDirectory(prefix="theia_stt_") as tmpdir:
        in_path = Path(tmpdir) / f"input{suffix}"
        in_path.write_bytes(audio_bytes)
        out_pattern = str(Path(tmpdir) / "chunk_%03d.mp3")
        proc = subprocess.run(
            [
                ffmpeg,
                "-y",
                "-i",
                str(in_path),
                "-vn",
                "-ac",
                "1",
                "-ar",
                "16000",
                "-b:a",
                "64k",
                "-f",
                "segment",
                "-segment_time",
                str(chunk_sec),
                out_pattern,
            ],
            capture_output=True,
            text=True,
            timeout=30,
            check=False,
        )
        if proc.returncode != 0:
            raise ValueError("Could not process audio file. Please try recording again.")
        chunk_files = sorted(Path(tmpdir).glob("chunk_*.mp3"))
        if not chunk_files:
            raise ValueError("Could not extract audio segments from recording.")
        return [p.read_bytes() for p in chunk_files]


def _is_duration_limit_error(exc: Exception) -> bool:
    msg = str(exc).lower()
    return "30 seconds" in msg or "maximum limit" in msg or "duration exceeds" in msg


async def _transcribe_single_call(
    client: Any,
    audio_bytes: bytes,
    filename: str,
    upload_mime: str,
    codec: str | None,
    language_code: str,
) -> Any:
    kwargs: dict[str, Any] = {
        "file": (filename, audio_bytes, upload_mime),
        "model": MODELS["stt"],
        "mode": "codemix",
        "language_code": language_code,
    }
    if codec:
        kwargs["input_audio_codec"] = codec
    return await client.speech_to_text.transcribe(**kwargs)


async def transcribe_audio(
    audio_bytes: bytes,
    filename: str = "recording.m4a",
    content_type: str = "audio/m4a",
    language_code: str = "en-IN",
) -> TranscriptionResult:
    """Transcribe voice note (up to 45s via ffmpeg chunking) via `saaras:v4` (`mode="codemix"`)."""
    if not audio_bytes:
        raise ValueError("Empty audio payload")

    codec = resolve_audio_codec(filename, content_type)
    # saaras:v4 rejects "audio/m4a" (expects "audio/x-m4a" or "audio/mp4").
    raw_mime = (content_type or "audio/x-m4a").split(";", 1)[0].strip().lower()
    upload_mime = "audio/x-m4a" if raw_mime == "audio/m4a" else raw_mime
    effective_lang = (language_code or "en-IN").strip() or "en-IN"
    if effective_lang not in SARVAM_LANGUAGES:
        effective_lang = "en-IN"
    suffix = _guess_suffix(filename, raw_mime)
    started = time.perf_counter()

    probed_sec = _probe_audio_duration_sec(audio_bytes, suffix)
    if probed_sec is not None and probed_sec > MAX_AUDIO_DURATION_SEC + 0.75:
        raise ValueError(
            f"Audio is {round(probed_sec)}s long. Please keep voice notes under "
            f"{int(MAX_AUDIO_DURATION_SEC)} seconds."
        )

    with start_span(
        "stt.saaras",
        attributes={
            "audio.bytes": len(audio_bytes),
            "audio.filename": filename,
            "audio.content_type": upload_mime,
            "audio.codec": codec or "auto",
            "stt.language_code_hint": effective_lang,
            "audio.probed_sec": round(probed_sec, 2) if probed_sec is not None else -1.0,
        },
    ) as span:
        client = _get_sarvam_client()
        chunk_count = 1
        transcript_parts: list[str] = []
        detected_lang: str | None = None
        total_duration_ms = 0

        async def _transcribe_chunked() -> None:
            nonlocal chunk_count, detected_lang, total_duration_ms
            chunks = _split_audio_chunks(audio_bytes, suffix, STT_CHUNK_DURATION_SEC)
            # 2 chunks * 25s covers up to 45-50s safely
            if len(chunks) > 2:
                raise ValueError(
                    f"Audio exceeds the maximum limit of {int(MAX_AUDIO_DURATION_SEC)} seconds. "
                    "Please record a shorter thought."
                )
            chunk_count = len(chunks)
            for idx, chunk_bytes in enumerate(chunks):
                chunk_resp = await _transcribe_single_call(
                    client,
                    chunk_bytes,
                    f"chunk_{idx}.mp3",
                    "audio/mpeg",
                    "mp3",
                    effective_lang,
                )
                part = (getattr(chunk_resp, "transcript", "") or "").strip()
                if part:
                    transcript_parts.append(part)
                if not detected_lang:
                    detected_lang = getattr(chunk_resp, "language_code", None)
                total_duration_ms += _extract_duration_ms(chunk_resp, fallback_ms=0)

        if probed_sec is not None and probed_sec > 27.0:
            await _transcribe_chunked()
        else:
            try:
                response = await _transcribe_single_call(
                    client,
                    audio_bytes,
                    filename,
                    upload_mime,
                    codec,
                    effective_lang,
                )
                transcript_parts.append((getattr(response, "transcript", "") or "").strip())
                detected_lang = getattr(response, "language_code", None)
                total_duration_ms = _extract_duration_ms(
                    response,
                    fallback_ms=int((time.perf_counter() - started) * 1000),
                )
            except Exception as exc:
                if _is_duration_limit_error(exc):
                    logger.info("Audio exceeded 30s REST limit; chunking with ffmpeg (<=45s)")
                    await _transcribe_chunked()
                else:
                    raise

        latency_ms = int((time.perf_counter() - started) * 1000)
        transcript = " ".join(p for p in transcript_parts if p).strip()
        duration_ms = total_duration_ms or (
            round(probed_sec * 1000) if probed_sec is not None else latency_ms
        )

        # If caller locked an explicit language (e.g. bn-IN), never report a drifting wrong code
        final_lang = detected_lang or (effective_lang if effective_lang != "unknown" else None)

        set_span_attributes(
            span,
            {
                "audio.duration_ms": duration_ms,
                "stt.chunk_count": chunk_count,
                "stt.detected_lang": final_lang or "unknown",
                "stt.raw_transcript": transcript,
            },
        )
        return TranscriptionResult(
            transcript=transcript,
            detected_lang=final_lang,
            duration_ms=duration_ms,
        )


def apply_prism_threshold(
    probabilities: dict[str, float],
    threshold: float,
) -> PrismResult:
    """Build a PrismResult strictly enforcing `P(ask_one_question) >= threshold`."""
    p_ask = float(probabilities.get("ask_one_question", 0.0))
    p_log = float(probabilities.get("log_only", max(0.0, 1.0 - p_ask)))
    decision: GateDecision = "ask_one_question" if p_ask >= threshold else "log_only"
    return PrismResult(
        p_log_only=p_log,
        p_ask_question=p_ask,
        decision=decision,
        raw_scores={k: float(v) for k, v in probabilities.items()},
    )


def _parse_systemone_probabilities(payload: dict[str, Any]) -> dict[str, float]:
    answers = payload.get("answers") or {}
    gate_answer = answers.get("gate") or (next(iter(answers.values()), {}) if answers else {})
    probs = gate_answer.get("probabilities")
    if isinstance(probs, dict) and probs:
        return {str(k): float(v) for k, v in probs.items()}
    # Fallback for simplified mock/gateway payloads
    if isinstance(payload.get("probabilities"), dict):
        return {str(k): float(v) for k, v in payload["probabilities"].items()}
    return {"log_only": 1.0, "ask_one_question": 0.0}


async def call_prism_gate(
    prompt: str,
    http_client: httpx.AsyncClient | None = None,
) -> PrismResult:
    """Call Sarvam Prism (`POST /v2/systemone`) to choose `log_only` vs `ask_one_question`."""
    settings = get_settings()
    if not settings.sarvam_api_key and http_client is None:
        raise RuntimeError("SARVAM_API_KEY is not configured in backend/.env")

    endpoint = f"{settings.sarvam_base_url.rstrip('/')}/systemone"
    body = {
        "model": MODELS["gate"],
        "state": prompt,
        "questions": {
            "gate": {
                "type": "choice",
                "instructions": (
                    "Decide whether to silently log this reading thought or ask at most "
                    "one optional follow-up question to deepen the reader's own reflection."
                ),
                "criteria": {
                    "log_only": (
                        "Clear, self-contained note, quick quote, chapter update, "
                        "reaction, or casual check-in where a follow-up would feel annoying."
                    ),
                    "ask_one_question": (
                        "Rich, ambiguous theory, strong critique, or unresolved tension "
                        "where one short question would genuinely help the reader clarify their thought."
                    ),
                },
            }
        },
    }
    headers = {
        "api-subscription-key": settings.sarvam_api_key,
        "Authorization": f"Bearer {settings.sarvam_api_key}",
        "Content-Type": "application/json",
    }

    with start_span("gate.prism") as span:
        owns_client = http_client is None
        client = http_client or httpx.AsyncClient(timeout=15.0)
        try:
            resp = await client.post(endpoint, json=body, headers=headers)
            resp.raise_for_status()
            probs = _parse_systemone_probabilities(resp.json())
        finally:
            if owns_client:
                await client.aclose()

        result = apply_prism_threshold(probs, settings.prism_ask_threshold)
        set_span_attributes(
            span,
            {
                "prism.p_log_only": result.p_log_only,
                "prism.p_ask_question": result.p_ask_question,
                "gate.decision": result.decision,
            },
        )
        return result


async def chat_completion(
    messages: list[dict[str, Any]],
    model: str | None = None,
    tools: list[dict[str, Any]] | None = None,
    temperature: float = 0.2,
    tool_choice: str | None = None,
    response_format: dict[str, Any] | None = None,
    max_tokens: int | None = None,
    reasoning_effort: str | None = None,
) -> Any:
    """OpenAI-compatible `/v2/chat/completions` wrapper for Sarvam Token Factory."""
    client = _get_openai_client()
    kwargs: dict[str, Any] = {
        "model": model or MODELS["intake"],
        "messages": messages,
        "temperature": temperature,
    }
    if tools:
        kwargs["tools"] = tools
        kwargs["tool_choice"] = tool_choice or "auto"
    if response_format is not None:
        kwargs["response_format"] = response_format
    if max_tokens is not None:
        kwargs["max_tokens"] = max_tokens
    if reasoning_effort is not None:
        kwargs["reasoning_effort"] = reasoning_effort
    return await client.chat.completions.create(**kwargs)


async def create_embedding(text: str, model: str | None = None) -> list[float]:
    """Generate a 768-dim embedding vector via `EmbeddingGemma 2` (`/v2/embeddings`)."""
    cleaned = text.strip()
    if not cleaned:
        raise ValueError("Cannot embed empty text")
    client = _get_openai_client()
    resp = await client.embeddings.create(
        model=model or MODELS["embeddings"],
        input=cleaned,
    )
    return [float(x) for x in resp.data[0].embedding]


async def synthesize_speech(
    text: str,
    *,
    note_count: int = 0,
    speaker: str = "ishita_enhi_companion",
    language_code: str = "en-IN",
) -> TTSResult:
    """Synthesize spoken recap audio as 24kHz MP3 via `bulbul:v4-flash`."""
    payload_text = text.strip()[:2450]
    if not payload_text:
        raise ValueError("Cannot synthesize empty text")

    started = time.perf_counter()
    with start_span("tts.bulbul") as span:
        client = _get_sarvam_client()
        response = await client.text_to_speech.convert(
            text=payload_text,
            language_code=language_code,
            speaker=speaker,
            model=MODELS["tts"],
            output_audio_codec="mp3",
            speech_sample_rate=24000,
        )
        audios = getattr(response, "audios", None) or []
        chunks = [base64.b64decode(item) for item in audios if item]
        audio_bytes = b"".join(chunks)
        latency_ms = int((time.perf_counter() - started) * 1000)

        set_span_attributes(
            span,
            {
                "recap.note_count": note_count,
                "tts.char_count": len(payload_text),
                "tts.latency_ms": latency_ms,
            },
        )
        return TTSResult(
            audio_bytes=audio_bytes,
            latency_ms=latency_ms,
            char_count=len(payload_text),
        )
