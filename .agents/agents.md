# AGENTS.md — Reading Companion & Book Review App

## 0. Mandatory Agent Operating Rules (NON-NEGOTIABLE)

### Rule 1: Pre-Build Confirmation Gate (HARD STOP)
**Before building, creating, modifying, refactoring, or deleting ANYTHING (code, schemas, dependencies, configs, or prompts), you MUST stop and present a brief impact check to the user and wait for explicit approval:**
1. **What is being built / changed:** Exact files, modules, endpoints, tables, or UI screens to be created or modified.
2. **What would be affected:** Any downstream screens, local SQLite tables, Postgres schema/migrations, API contracts, agent prompts, or tracing spans impacted by this change.
3. **Wait for confirmation:** Do not execute file writes, shell installs, or migrations until the user confirms.

### Rule 2: UI Context Comes Exclusively From Stitch MCP
- Do **not** invent colors, typography, spacing, or screen layouts from scratch.
- Before implementing or modifying any mobile UI screen, query the connected **Stitch MCP Server** to inspect the project's screens and design tokens, and keep `DESIGN.md` in the repo root synced as the local visual reference.
- Stitch designs are **Light Mode (Warm Editorial Paper)** for a 393px mobile viewport. Translate Stitch layouts into **React Native + NativeWind (Tailwind)**—never emit web HTML/DOM elements (`<div>`, `<span>`, etc.) inside `/mobile`.
- Use `react-native-reanimated` for real mobile micro-interactions (mic pulse/waveform, card dimming on exclude, bottom sheet springs) that Stitch represents as static states.

### Rule 3: Hard Data & Grounding Boundaries
- **Zero Pretraining Bleed in Reviews:** The Review Drafting pipeline (`Outliner`, `Writer`, `Grounding Critic`) may ONLY receive `book_memory` rows where `include_in_review = TRUE`. Never pass Open Library blurbs, Google Books descriptions, Wikipedia text, or external book summaries into review generation.
- **Anti-Spoiler Lock:** Every retrieval query against `book_memory` or `recap` MUST filter `chapter <= current_chapter`.
- **Voice vs. Facts Isolation:** `user_memory` (cross-book taste/tone) is injected strictly as **style guidance**, never as factual book content.
- **No Secrets in Client:** Never bundle `SARVAM_API_KEY`, database URLs, or third-party API keys inside `/mobile`. All AI orchestration runs in `/backend`.

### Rule 4: Trace-First Verification
- Every LLM call, STT/TTS call, decision gate, and memory routing step MUST be wrapped in an OpenTelemetry span exported to **Arize Phoenix**.
- Validate each pipeline stage with a small-scale sanity test (inspecting raw vs. cleaned diffs and Phoenix traces) before moving to the next milestone.

---

## 1. Project Overview

A voice-first mobile reading companion and Letterboxd-style book review generator built for the **Sarvam Year-End Hackathon** (*Read More Books* track).

**Core User Loop:**
1. **Conversational Intake (No Forms):** User opens the app and talks naturally (*"Back to Ch. 4 of Piranesi"* or *"Starting Dune"*). An intake agent calls tools to set/create the book and chapter, surfacing a tappable header pill (`Piranesi · Ch. 4 ▾`) as a quick-fix escape hatch.
2. **Low-Friction Capture + Anti-Annoyance Gate:** User records messy voice thoughts (English / Hinglish / regional) via `saaras:v4`. `sarvam-prism` decides whether to silently save (`log_only`) or ask **at most one** optional follow-up question (`ask_one_question`) with a prominent `Skip` button.
3. **Async Dual-Memory Routing:** A background Memory Router splits each interaction into episodic, chapter-locked `book_memory` vs. slowly evolving `user_memory` (with a `>= 0.80` confidence write-guard).
4. **Audio Recap:** Before starting a new reading session, the user plays a 45–60s spoken recap (`bulbul:v4-flash`) built strictly from their own past notes (`chapter <= current_chapter`), cached locally as an MP3.
5. **Staging Area:** Before drafting, the user curates chapter-grouped Thought Cards: toggle Include/Exclude, Pin lines verbatim, edit STT typos, or detach/drop AI follow-up Q&As.
6. **Comment-Driven Draft Studio:** A 3-agent team (`Outliner` → `Writer` → `Grounding Critic`) generates `v1` with clickable `[Ch. X]` source chips. The user iterates via natural comments (`v1 → v2 → ...`) rather than manually rewriting prose on a phone keyboard.

---

## 2. Tech Stack & Monorepo Layout

```text
repo-root/
├── AGENTS.md                  # This file (universal agent constitution)
├── DESIGN.md                  # Extracted from Stitch MCP (Warm Editorial Paper light mode)
├── mobile/                    # Expo (React Native), TypeScript, Expo Router
│   ├── app/
│   │   ├── _layout.tsx        # Root stack + SQLite/Auth bootstrap provider
│   │   ├── index.tsx          # Screen 1: Agent Home (No-Form Intake)
│   │   ├── capture.tsx        # Screen 2: Active Voice Capture & Minimal Follow-Up Gate
│   │   ├── recap-sheet.tsx    # Screen 3: Audio Recap Bottom Sheet
│   │   ├── stage/[bookId].tsx # Screen 4: Staging Area (Pre-Draft Curation)
│   │   ├── draft/[bookId].tsx # Screen 5: Draft Review & Comment Iteration Studio
│   │   └── shelf.tsx          # Screen 6: Shelf & Reading Memory Profile
│   ├── components/            # Shared UI primitives matching DESIGN.md
│   ├── lib/
│   │   ├── db.ts              # expo-sqlite local mirror + pending_mutations outbox
│   │   ├── api.ts             # Typed HTTP client + UUIDv4 idempotency + Bearer token
│   │   ├── auth.ts            # expo-secure-store session token handling
│   │   └── audio.ts           # expo-av recording + expo-file-system MP3 recap cache
│   └── package.json
└── backend/                   # Python 3.12, FastAPI, SQLAlchemy (asyncpg), pgvector
    ├── app/
    │   ├── main.py            # FastAPI app, routers, CORS, OTel setup
    │   ├── config.py          # Pydantic settings (env vars)
    │   ├── db.py              # Async Postgres engine + session factory
    │   ├── models.py          # SQLAlchemy + pgvector models
    │   ├── schemas.py         # Pydantic request/response contracts
    │   ├── auth.py            # JWT/session verification (derives user_id server-side)
    │   ├── tracing.py         # OpenTelemetry SDK → Arize Phoenix exporter
    │   ├── services/
    │   │   ├── sarvam.py      # Sarvam API wrappers (OpenAI-compat v2, Prism, Saaras, Bulbul)
    │   │   └── books.py       # Open Library (primary), Google Books (fallback), Wikipedia summary
    │   └── agents/
    │       ├── intake.py      # Conversational app-open agent (tool calling)
    │       ├── gate.py        # Sarvam Prism follow-up gate
    │       ├── memory.py      # Async Memory Router (book_memory vs user_memory)
    │       ├── drafter.py     # 3-agent team: Outliner → Writer → Grounding Critic
    │       └── recap.py       # User-grounded spoken recap script + Bulbul TTS
    └── pyproject.toml
```

---

## 3. UI Context & Stitch MCP Protocol

1. **Initial Setup:** Run Stitch MCP tools to list projects, fetch the Warm Editorial Paper 6-screen design, extract tokens (colors, fonts, radii, spacing), and write them to `DESIGN.md`.
2. **Screen-to-Route Mapping:**
   - **Screen 1 (`index.tsx`):** Agent Home — tappable `Piranesi · Ch. 4 ▾` pill, compact `"Catch me up"` recap card, editorial serif prompt, last 2 thought cards, thumb-zone Hold-to-Talk mic + keyboard + `"Stage Review (N)"`.
   - **Screen 2 (`capture.tsx`):** Voice Capture — live cleaned transcript card, `EN / Hinglish` badge, optional single follow-up card with `"Skip · Back to book"`, animated waveform.
   - **Screen 3 (`recap-sheet.tsx`):** Audio Recap Sheet — 70%-height white bottom sheet, synchronized transcript with `[Ch. X]` source chips, play/pause, `-10s`, speed toggle.
   - **Screen 4 (`stage/[bookId].tsx`):** Staging Area — chapter-grouped collapsible Thought Cards, Include/Exclude toggle (45% dim when off), Pin verbatim toggle, inline edit, detachable AI Q&A row (`× Drop Q&A`), sticky bottom bar (`"11 notes selected · 3 pinned"` + `"Generate Draft →"`).
   - **Screen 5 (`draft/[bookId].tsx`):** Draft Studio — version pills (`v1` | `v2`), format selector (`Letterboxd Diary`, `X Thread`, `LinkedIn`), sage grounding banner (`"✓ Grounded in N notes · 0 external plot details added"`), tappable `[Ch. X]` paragraph chips, inline comment chips, sticky bottom comment/mic bar.
   - **Screen 6 (`shelf.tsx`):** Shelf & Memory — `My Shelf` (Currently Reading + 3-column Letterboxd grid) and `Reading Memory` (removable cross-book taste trait pills).
3. **Build Order:** Always scaffold UI screens with typed mock data first for visual verification on Expo Go before wiring live backend calls.

---

## 4. Data Architecture & Persistence (Server vs. Local)

PostgreSQL (`pgvector`) is the **single source of truth** so users recover all data seamlessly upon reinstalling the app or switching devices. No real-time CRDT/WebSocket sync is required.

### 4.1 PostgreSQL Schema (`backend/app/models.py`)

```sql
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE users (
  id UUID PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE books (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  author TEXT,
  status TEXT CHECK (status IN ('reading', 'finished')) DEFAULT 'reading',
  current_chapter INT DEFAULT 1,
  cover_url TEXT,
  blurb TEXT,                  -- From Open Library / Google Books / Wikipedia intro (NEVER sent to drafter)
  subjects TEXT[] DEFAULT '{}',
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Episodic, chapter-locked, strictly user-authored thoughts
CREATE TABLE book_memory (
  id UUID PRIMARY KEY,         -- Client-generated UUIDv4 (idempotency key)
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  book_id UUID NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  chapter INT NOT NULL,
  raw_transcript TEXT NOT NULL,
  cleaned_note TEXT NOT NULL,
  tags TEXT[] DEFAULT '{}',    -- THEORY, QUOTE, REACTION, CRITIQUE
  ai_followup_q TEXT,
  ai_followup_a TEXT,
  drop_followup_qa BOOLEAN DEFAULT FALSE,
  include_in_review BOOLEAN DEFAULT TRUE,
  pinned BOOLEAN DEFAULT FALSE,
  embedding VECTOR(768),       -- EmbeddingGemma 2
  created_at TIMESTAMPTZ DEFAULT now(),
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Semantic cross-book profile (TONE/STYLE ONLY)
CREATE TABLE user_memory (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  category TEXT CHECK (category IN ('writing_voice', 'reading_preference', 'cross_book_anchor')),
  trait TEXT NOT NULL,
  confidence REAL NOT NULL,    -- Write-guard: persist only if >= 0.80
  evidence_count INT DEFAULT 1,
  active BOOLEAN DEFAULT TRUE,
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Append-only draft versions for comment-driven iteration
CREATE TABLE draft_versions (
  id UUID PRIMARY KEY,
  book_id UUID NOT NULL REFERENCES books(id) ON DELETE CASCADE,
  version INT NOT NULL,
  platform TEXT CHECK (platform IN ('letterboxd', 'x_thread', 'linkedin')),
  paragraphs JSONB NOT NULL,   -- [{ "id": "p1", "text": "...", "source_note_ids": ["uuid"] }]
  critic_report JSONB,         -- { "passed": bool, "violations": [...] }
  parent_comment TEXT,
  target_paragraph_id TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);
```

### 4.2 Local Storage & Reinstall Recovery (`/mobile`)
- **Auth Token:** Stored in `expo-secure-store`. Backend derives `user_id` strictly from verified token.
- **Reinstall Hydration:** On cold start with an empty SQLite DB after sign-in, call `GET /v1/bootstrap` and populate local `books`, `book_memory`, `user_memory`, and `draft_versions` in a single SQLite transaction.
- **Write-Through + Offline Outbox:** Generate `UUIDv4` on the client, update SQLite immediately for 0ms UI latency, and send `POST`/`PATCH` with that UUID. If offline, queue in `pending_mutations(id, endpoint, method, payload_json, created_at)` and flush on reconnect.
- **Local-Only Ephemeral Files (NOT backed up to server):**
  - Raw voice recordings (`expo-file-system`): delete after `saaras:v4` transcription succeeds.
  - Bulbul audio recap MP3s (`expo-file-system` cache): regenerate on demand after reinstall from saved `book_memory`.

---

## 5. Sarvam AI & External API Integration Map

All Sarvam LLM/Decision/Embedding endpoints use `SARVAM_API_KEY` via the OpenAI-compatible client (`base_url="https://api.sarvam.ai/v2"`) alongside the official `sarvamai` Python SDK for Saaras & Bulbul.

| Pipeline Stage | Product / Endpoint | Model ID | Notes |
| :--- | :--- | :--- | :--- |
| **Voice → Text** | Sarvam Saaras (`sarvamai`) | `saaras:v4` | `mode="codemix"` for English + Hinglish/Indic voice notes. |
| **Follow-Up Gate** | Sarvam Prism (`POST /v2/systemone`) | `sarvam-prism` | Choices: `["log_only", "ask_one_question"]`. Ask only if `P(ask_one_question) >= 0.72`. |
| **Intake & Chat** | Token Factory (`/v2/chat/completions`) | `sarvam-105b-conversations` | Low-latency tool calling + optional single follow-up question. |
| **Memory Router** | Token Factory (`/v2/chat/completions`) | `deepseekv4.1-flash-1214` | Async structured JSON routing (`book_memory` vs. `user_memory` vs. `discard`). |
| **Embeddings** | Token Factory (`/v2/embeddings`) | `EmbeddingGemma 2` | 768-dim vector stored in `book_memory.embedding`. |
| **Outliner & Writer** | Token Factory (`/v2/chat/completions`) | `glm5.3` | Messy-note synthesis + comment-driven `v1 → v2` revisions. |
| **Grounding Critic** | Token Factory (`/v2/chat/completions`) | `deepseekv4.1-flash-1214` | Fact-checks draft sentences strictly against staged `book_memory`. |
| **Audio Recap TTS** | Sarvam Bulbul (`sarvamai`) | `bulbul:v4-flash` | `output_audio_codec="mp3"`, `speech_sample_rate=24000`, cached locally. |

### External Book Context APIs (`backend/app/services/books.py`)
Called **once** when `create_book` runs and cached on the `books` row:
1. **Open Library API** (primary, no key, include descriptive `User-Agent` header): `GET /search.json?title=...` + `GET /works/{key}.json` for canonical title, author, `cover_url`, subjects, and description.
2. **Google Books API** (fallback if description/cover missing): `volumeInfo.description`, `imageLinks`.
3. **Wikipedia REST Summary API** (optional spoiler-free intro fallback): `GET https://en.wikipedia.org/api/rest_v1/page/summary/{Title}` with mandatory `User-Agent: BookCompanion/1.0 (<contact>)`. Do **not** fetch full `Plot` sections for mid-chapter chat to prevent spoilers.

---

## 6. Agent Specifications & Contracts

### 6.1 Conversational Intake Agent (`agents/intake.py`)
- **Tools:** `list_active_books()`, `create_book(title, author, current_chapter)`, `set_active_book(book_id, chapter)`, `log_reading_thought(book_id, chapter, raw_text)`, `trigger_recap(book_id)`.
- **Response Contract:** Always return `{ active_book, chapter, reply_text, optional_followup_question, created_note_id }` so the client immediately updates the tappable header pill.

### 6.2 Async Memory Router (`agents/memory.py`)
Triggered via FastAPI `BackgroundTasks` right after a turn completes:
- **Output Schema:**
  ```json
  {
    "book_memory_entry": {
      "should_save": true,
      "cleaned_note": "string (preserve user phrasing, fix STT noise only)",
      "tags": ["THEORY"]
    },
    "user_memory_candidates": [
      {
        "category": "reading_preference",
        "trait": "string",
        "confidence": 0.85
      }
    ]
  }
  ```
- **Write-Guard:** Only persist `user_memory_candidates` with `confidence >= 0.80`. Deduplicate/merge against existing active traits by incrementing `evidence_count`.

### 6.3 3-Agent Drafting & Comment-Revision Team (`agents/drafter.py`)
1. **Outliner (`glm5.3`):** Input = staged `book_memory` rows (`include_in_review = TRUE`, excluding Q&A text if `drop_followup_qa = TRUE`), ordered by `(chapter, created_at)`. Output = JSON outline where every bullet cites `source_note_ids`.
2. **Writer (`glm5.3`):** Input = Outliner JSON + active `user_memory` (`category = 'writing_voice'`) + `platform`. Must preserve `pinned = TRUE` notes verbatim and attach `source_note_ids` to every paragraph.
3. **Grounding Critic (`deepseekv4.1-flash-1214`):** Input = `(draft_paragraphs, staged_book_memory)` and **nothing else**. Flags any claim introducing external plot points, character facts, or themes not present in the notes.
4. **Bounded Retry:** If `critic.passed == false`, run **at most 1** revision pass on Writer with the violation list and persist `critic_report` on `draft_versions`.
5. **Comment Revision:** Given `(latest_draft, target_paragraph_id, user_comment, staged_book_memory)`, run Writer → Grounding Critic to append `version + 1`.

---

## 7. Explicit Logging & Tracing (`backend/app/tracing.py`)

Instrument with **OpenTelemetry** + **OpenInference** exporting to local **Arize Phoenix** (`phoenix serve` on `http://localhost:6006`).

- **Root Spans:** `turn.capture`, `draft.generate`, `draft.revise`, `recap.generate`
  - Required attributes: `user.id`, `book.id`, `book.chapter`, `total.latency_ms`.
- **Child Spans & Mandatory Attributes:**
  - `stt.saaras`: `audio.duration_ms`, `stt.detected_lang`, `stt.raw_transcript`
  - `gate.prism`: `prism.p_log_only`, `prism.p_ask_question`, `gate.decision`
  - `intake.agent`: `intake.tools_called`, `intake.active_book_id`, `intake.chapter`
  - `memory.router`: `memory.raw_vs_cleaned_diff`, `memory.saved_book_note`, `memory.user_traits_json`
  - `drafter.outliner` / `drafter.writer` / `drafter.critic`: `tokens.input`, `tokens.output`, `critic.passed`, `critic.violation_count`, `draft.version`
  - `tts.bulbul`: `recap.note_count`, `tts.char_count`, `tts.latency_ms`

---

## 8. Backend REST API Surface

- `GET /v1/bootstrap` — Full user state hydration for fresh installs.
- `POST /v1/intake/turn` — Multipart audio (`saaras:v4`) or text → Intake Agent + Prism Gate + async Memory Router.
- `PATCH /v1/books/{book_id}` — Quick-fix escape hatch for title/author/chapter/status.
- `GET /v1/books/{book_id}/notes` — List `book_memory` cards grouped by chapter.
- `PATCH /v1/notes/{note_id}` — Update `cleaned_note`, `include_in_review`, `pinned`, `drop_followup_qa`.
- `POST /v1/books/{book_id}/recap` — Generate user-grounded recap script + `bulbul:v4-flash` MP3.
- `POST /v1/books/{book_id}/drafts` — Run 3-agent drafting team → creates `v1`.
- `POST /v1/books/{book_id}/drafts/revise` — Apply user paragraph/global comment → creates `vN+1`.
- `GET /v1/memory/user` & `DELETE /v1/memory/user/{trait_id}` — Inspect or remove cross-book taste traits.

---

## 9. Phased Execution Milestones

Execute strictly one milestone at a time, honoring **Rule 1 (Pre-Build Confirmation Gate)** before each step:

1. **M1 — Design & Skeleton:** Fetch Stitch MCP project → generate `DESIGN.md` → scaffold `/mobile` 6 screens with mock data + `/backend` FastAPI + Postgres/pgvector schema + Arize Phoenix tracing.
2. **M2 — Capture & Intake Loop:** Auth + `/v1/bootstrap` + `saaras:v4` upload + Open Library/Google Books metadata lookup + Intake Agent (`sarvam-105b-conversations`) + `sarvam-prism` gate.
3. **M3 — Dual Memory & Staging Area:** Async Memory Router (`deepseekv4.1-flash-1214`) + `EmbeddingGemma 2` vectors + Staging Area toggles/pin/drop-Q&A wired to local SQLite + Postgres.
4. **M4 — Drafting Team & Audio Recap:** 3-agent pipeline (`glm5.3` + Grounding Critic) + comment-driven `v1 → v2` revision loop + `bulbul:v4-flash` Audio Recap with local MP3 cache.
5. **M5 — Trace Audit & Demo Polish:** Audit Phoenix traces across a real multi-chapter Hinglish/English run, tune Prism threshold & grounding prompt if needed, finalize Reanimated transitions, and prepare README + demo.
