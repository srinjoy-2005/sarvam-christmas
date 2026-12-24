export type BookStatus = 'reading' | 'finished';
export type NoteTag = 'THEORY' | 'QUOTE' | 'REACTION' | 'CRITIQUE';
export type DraftPlatform = 'letterboxd' | 'x_thread' | 'linkedin';
export type UserMemoryCategory = 'writing_voice' | 'reading_preference' | 'cross_book_anchor';

export interface Book {
  id: string;
  title: string;
  shortTitle?: string;
  author: string;
  status: BookStatus;
  currentChapter: number;
  thoughtCount: number;
  rating?: number;
  posted?: boolean;
  coverPalette: {
    bg: string;
    accent: string;
    text: string;
    band?: string;
  };
  blurb?: string;
  subjects: string[];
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
  tags: NoteTag[];
  aiFollowupQ?: string;
  aiFollowupA?: string;
  dropFollowupQa: boolean;
  includeInReview: boolean;
  pinned: boolean;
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
  groundedNoteCount: number;
  externalDetailsAdded: number;
}
