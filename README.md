# Theia

### Read a book. Talk it out. Post it when you're done.

A voice-first reading companion built for the **Sarvam AI Hackathon** (*Read More Books* track).

Most reading apps stop at tracking pages. Theia helps you turn what you thought while reading into a finished post after the last chapter—grounded strictly in your own words, with zero outside summaries or spoilers.


<img width="996" height="512" alt="X(" src="https://github.com/user-attachments/assets/4a216907-aafa-48e6-b1ef-d3edafb75797" />


## What makes it different

You finish *The Lightning Thief* and want to post what you thought, without writing a generic "4/5" or pasting an AI summary. Theia takes the notes you captured chapter by chapter, lets you pick which ones to keep, and drafts a ready-to-share review or post in your own voice.

## Features

- **Voice capture, no forms.** Record a quick thought (up to 2:30) or start a live voice call on web or Android. Book and chapter updates happen as you speak.
- **Built for Indian languages.** Speak naturally in English or 22+ Indian languages, including code-mixing like Hindi-English or Bengali-English.
- **Spoiler-free by default.** Notes, recaps, and recommendations stay locked to the chapter you're on.
- **Audio recaps.** Pick up where you left off with a short spoken recap built only from your past notes.
- **Quiet when it should be.** Saves your thought and moves on—asks at most one optional follow-up question when it genuinely adds something.
- **Post studio.** Include, exclude, or pin notes before drafting. Generate posts in your style, from your notes, leave a comment to revise.
- **Next reads & streaks.** Post-book recommendations shaped by what you actually wrote, plus daily reading streaks, a leaderboard, and a 3D bookshelf on web.

---

## Sarvam AI Stack

| Capability | Sarvam Product / Model |
| :--- | :--- |
| **Multilingual STT** | `saaras:v4` (`mode="codemix"`, up to 45s chunked) |
| **Intake & Tool-Calling** | `sarvam-105b-conversations` |
| **Anti-Annoyance Decision Gate** | `sarvam-prism` (`POST /v2/systemone`) |
| **Memory Router, Critic & Recommender** | `deepseekv4.1-flash-1214` (Token Factory) |
| **Embeddings** | `embeddinggemma-2` (768-dim `pgvector`) |
| **Outliner, Writer, Reviewer loop** | `glm5.3` (Token Factory) |
| **Spoken Recap & Reply TTS** | `bulbul:v4-flash` (24 kHz MP3) |
| **Translate / Transliterate / LID** | `sarvam-translate:v1` (Mayura) |
| **Live Voice Agent** | Sarvam Samvaad (`WS /v1/voice/live`) |

---

## Project Structure

```text
├── backend/   # FastAPI, SQLAlchemy (asyncpg), pgvector, Sarvam AI agents, rate limiter, Arize Phoenix OTel
├── mobile/    # Expo Router (React Native), NativeWind, Reanimated, native Live Voice bridge
├── web/       # Dedicated browser layer: Web Audio API live voice, CSS micro-animations, Sanzo Wada #156 theme
└── DESIGN.md  
```

---

## Local Dev Setup

### Prerequisites
- Python **3.12+** (or 3.13)
- Node.js **20+** & npm
- Docker (for PostgreSQL + `pgvector` and Arize Phoenix)
- `ffmpeg` / `ffprobe` (for chunking voice notes > 30s)
- A **Sarvam AI API key**

### 1. Start PostgreSQL (`pgvector`) & Arize Phoenix
```bash
docker run -d --name theia-postgres \
  -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=theia \
  -p 5432:5432 pgvector/pgvector:pg16

docker run -d --name theia-phoenix \
  -e PHOENIX_ENABLE_AUTH=false \
  -p 6006:6006 -p 4317:4317 arizephoenix/phoenix:latest
```

Apply the database schema and migrations:
```bash
docker exec -i theia-postgres psql -U postgres -d theia < backend/sql/schema.sql
docker exec -i theia-postgres psql -U postgres -d theia < backend/sql/migrate_m6_tracker.sql
```

### 2. Configure & Run Backend (`:8000`)
```bash
cd backend
cp .env.example .env   # Add SARVAM_API_KEY, JWT_SECRET, BOOKS_USER_AGENT
python3 -m venv .venv
source .venv/bin/activate   # Windows: .\.venv\Scripts\Activate.ps1
pip install -e .
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```
- API Docs: `http://localhost:8000/docs`
- Health: `http://localhost:8000/health`
- Arize Phoenix Traces: `http://localhost:6006`

### 3. Run Web & Mobile App (`:8081`)
```bash
cd mobile
npm install
npx expo start --port 8081 --clear
```
- Press `w` or open **`http://localhost:8081`** for the **Desktop Web** workspace (with sidebar, hover animations, and Web Audio Live Voice).
- Scan the QR code for **iOS / Android** via Expo Go or your development build (`EXPO_PUBLIC_API_URL=http://<LAN-IP>:8000`).

---

## Security & Verification
- Sliding-window rate limiting (`429` + `Retry-After`) on auth (`15/min`), AI/Sarvam (`30/min`), and general API (`120/min`).
- Security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`), chunked upload size caps (`413`), PBKDF2-HMAC-SHA256 passwords, constant-time timing equalization, and strict JWT `user_id` scoping.

```bash
# Backend lint & tests
cd backend && .venv/bin/ruff check --ignore B008 app/agents/recommender.py app/agents/drafter.py app/middleware/rate_limit.py app/schemas.py tests/ && .venv/bin/pytest -q

# Mobile + Web TypeScript check
cd mobile && npm run typecheck
```
