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

MODELS = {
    "stt": "saaras:v4",
    "gate": "sarvam-prism",
    "intake": "sarvam-105b-conversations",
    "memory_router": "deepseekv4.1-flash-1214",
    "embeddings": "EmbeddingGemma 2",
    "drafter": "glm5.3",
    "critic": "deepseekv4.1-flash-1214",
    "tts": "bulbul:v4-flash",
}
