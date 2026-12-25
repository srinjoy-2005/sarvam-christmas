export type BookStatus = 'reading' | 'finished';
export type NoteTag = 'THEORY' | 'QUOTE' | 'REACTION' | 'CRITIQUE';
export type DraftPlatform = 'letterboxd' | 'x_thread' | 'linkedin';
export type UserMemoryCategory = 'writing_voice' | 'reading_preference' | 'cross_book_anchor';

export interface CoverPalette {
  bg: string;
  accent: string;
  text: string;
  band?: string;
}

export interface Book {
  id: string;
  title: string;
  shortTitle?: string;
  author: string;
  status: BookStatus;
  currentChapter: number;
  thoughtCount: number;
  rating?: number | null;
  posted?: boolean;
  coverUrl?: string | null;
  coverPalette: CoverPalette;
  blurb?: string | null;
  subjects: string[];
  updatedAt?: string | null;
}

export interface BookMemoryNote {
  id: string;
  bookId: string;
  chapter: number;
  chapterGroupLabel: string;
  indexLabel?: string;
  title?: string;
  timestampLabel: string;
  rawTranscript: string;
  cleanedNote: string;
  tags: string[];
  aiFollowupQ?: string | null;
  aiFollowupA?: string | null;
  dropFollowupQa: boolean;
  includeInReview: boolean;
  pinned: boolean;
  createdAt?: string | null;
}

export interface UserMemoryTrait {
  id: string;
  category: UserMemoryCategory;
  trait: string;
  confidence: number;
  evidenceCount: number;
  active: boolean;
}

export interface RecapSegment {
  id: string;
  chapter: number;
  label: string;
  text: string;
  startSec: number;
  endSec: number;
  sourceNoteIds: string[];
}

export interface RecapData {
  bookId: string;
  upToChapter: number;
  noteCount: number;
  durationSeconds: number;
  segments: RecapSegment[];
  audioUri: string | null;
}

export interface DraftParagraph {
  id: string;
  text: string;
  sourceLabel: string;
  sourceNoteIds: string[];
  isPinnedSource?: boolean;
  appliedComment?: {
    text: string;
    appliedInVersion: number;
  };
}

export interface DraftVersion {
  id: string;
  bookId: string;
  version: number;
  platform: DraftPlatform;
  paragraphs: DraftParagraph[];
  criticPassed: boolean;
  criticViolations: string[];
  groundedNoteCount: number;
  externalDetailsAdded: number;
  parentComment?: string | null;
  targetParagraphId?: string | null;
}

export interface UserProfile {
  id: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  bio: string;
  location: string;
  preferredLanguage: string;
  preferredVoice: string;
  autoSpeakReplies: boolean;
  booksRead: number;
  booksReading: number;
  notesCount: number;
}

export type IntakeUpdateKind =
  | 'book_created'
  | 'book_switched'
  | 'chapter_changed'
  | 'thought_saved'
  | 'followup_asked'
  | 'recap_requested';

export interface IntakeUpdate {
  kind: IntakeUpdateKind;
  label: string;
  bookId: string | null;
  chapter: number | null;
  noteId: string | null;
}

export interface IntakeTurnResult {
  activeBook: Book | null;
  chapter: number | null;
  replyText: string;
  replyAudioBase64: string | null;
  transcript: string | null;
  optionalFollowupQuestion: string | null;
  createdNoteId: string | null;
  detectedLang: string | null;
  gateDecision: 'log_only' | 'ask_one_question';
  updates: IntakeUpdate[];
}

export const LANGUAGE_OPTIONS: { code: string; label: string; short: string }[] = [
  { code: 'en-IN', label: 'English / Hinglish', short: 'EN' },
  { code: 'hi-IN', label: 'Hindi / Hinglish', short: 'HI' },
  { code: 'unknown', label: 'Auto-detect', short: 'Auto' },
];

export const BULBUL_VOICES: { id: string; label: string; vibe: string }[] = [
  { id: 'ishita_enhi_companion', label: 'Ishita', vibe: 'Warm · EN/HI' },
  { id: 'shubh_enhi_companion', label: 'Shubh', vibe: 'Calm · EN/HI' },
  { id: 'sanchita_enhi_companion', label: 'Sanchita', vibe: 'Soft · EN/HI' },
  { id: 'simran_enhi_companion', label: 'Simran', vibe: 'Expressive · EN/HI' },
  { id: 'shalini_enhi_companion', label: 'Shalini', vibe: 'Chatty · EN/HI' },
  { id: 'shubh_en_audiobook', label: 'Shubh Read', vibe: 'Literary · EN' },
  { id: 'aditi_en_stories', label: 'Aditi', vibe: 'Storyteller · EN' },
  { id: 'dev_en_conversational', label: 'Dev', vibe: 'Friendly · EN' },
  { id: 'roopa_hi_companion', label: 'Roopa', vibe: 'Companion · HI' },
  { id: 'ratan_hi_latenight_warm', label: 'Ratan', vibe: 'Late-night · HI' },
];
