-- Theia PostgreSQL + pgvector Schema (Source of Truth)
-- Keep in sync with backend/app/models.py and .agents/agents.md §4.1

CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY,
  email TEXT UNIQUE NOT NULL,
  password_hash TEXT,
  display_name TEXT,
  avatar_url TEXT,
  bio TEXT,
  location TEXT,
  preferred_language TEXT DEFAULT 'en-IN' NOT NULL,
  preferred_voice TEXT DEFAULT 'ishita_enhi_companion' NOT NULL,
  auto_speak_replies BOOLEAN DEFAULT TRUE NOT NULL,
  created_at TIMESTAMPTZ DEFAULT now()
);

CREATE TABLE IF NOT EXISTS books (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  author TEXT,
  status TEXT CHECK (status IN ('reading', 'finished')) DEFAULT 'reading',
  current_chapter INT DEFAULT 1,
  rating REAL CHECK (rating IS NULL OR (rating >= 0 AND rating <= 5)),
  posted BOOLEAN DEFAULT FALSE NOT NULL,
  cover_url TEXT,
  blurb TEXT,                  -- From Open Library / Google Books / Wikipedia intro (NEVER sent to drafter)
  subjects TEXT[] DEFAULT '{}',
  updated_at TIMESTAMPTZ DEFAULT now()
);

-- Episodic, chapter-locked, strictly user-authored thoughts
CREATE TABLE IF NOT EXISTS book_memory (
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

CREATE INDEX IF NOT EXISTS idx_book_memory_book_chapter
  ON book_memory (book_id, chapter, created_at);

-- Semantic cross-book profile (TONE/STYLE ONLY)
CREATE TABLE IF NOT EXISTS user_memory (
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
CREATE TABLE IF NOT EXISTS draft_versions (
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

CREATE INDEX IF NOT EXISTS idx_draft_versions_book_version
  ON draft_versions (book_id, version DESC);
