export type BookStatus = 'reading' | 'finished';
export type NoteTag = 'THEORY' | 'QUOTE' | 'REACTION' | 'CRITIQUE';
export type DraftPlatform = 'letterboxd' | 'x_thread' | 'linkedin';
export type ReviewMode = 'short_take' | 'deep_editorial';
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
  reviewMode: ReviewMode;
  paragraphs: DraftParagraph[];
  criticPassed: boolean;
  criticViolations: string[];
  groundedNoteCount: number;
  externalDetailsAdded: number;
  parentComment?: string | null;
  targetParagraphId?: string | null;
}

export interface SuggestedRating {
  bookId: string;
  suggestedRating: number;
  rationale: string;
  highlights: string[];
  groundedNoteCount: number;
}

export interface ActivityLogItem {
  id: string;
  activityType: string;
  bookId: string | null;
  platform: string | null;
  languageCode: string | null;
  minutes: number;
  points: number;
  createdAt: string | null;
}

export interface DailyThoughtCount {
  date: string;
  count: number;
}

export interface TrackerSummary {
  currentStreak: number;
  longestStreak: number;
  dailyGoalMinutes: number;
  todayMinutes: number;
  totalPoints: number;
  streakPoints: number;
  readingPoints: number;
  sharePoints: number;
  languagePoints: number;
  sharesToday: number;
  sharesDailyLimit: number;
  languagesUsed: string[];
  booksRead: number;
  thoughtsCount: number;
  dailyThoughts?: DailyThoughtCount[];
  recentActivities: ActivityLogItem[];
}

export interface LeaderboardEntry {
  rank: number;
  userId: string;
  displayName: string;
  currentStreak: number;
  booksRead: number;
  thoughtsCount: number;
  languagesCount: number;
  totalPoints: number;
  isCurrentUser: boolean;
}

export interface LeaderboardData {
  totalReaders: number;
  currentUserRank: number | null;
  entries: LeaderboardEntry[];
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
  dailyGoalMinutes: number;
  currentStreak: number;
  longestStreak: number;
  totalPoints: number;
  languagesUsed: string[];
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

export interface LanguageOption {
  code: string;
  label: string;
  native: string;
  short: string;
  ttsSupported: boolean;
}

export const LANGUAGE_OPTIONS: LanguageOption[] = [
  { code: 'en-IN', label: 'English (India / Code-Mix)', native: 'EN', short: 'EN', ttsSupported: true },
  { code: 'bn-IN', label: 'Bengali', native: 'বাংলা', short: 'BN', ttsSupported: true },
  { code: 'hi-IN', label: 'Hindi', native: 'हिन्दी', short: 'HI', ttsSupported: true },
  { code: 'ta-IN', label: 'Tamil', native: 'தமிழ்', short: 'TA', ttsSupported: true },
  { code: 'te-IN', label: 'Telugu', native: 'తెలుగు', short: 'TE', ttsSupported: true },
  { code: 'kn-IN', label: 'Kannada', native: 'ಕನ್ನಡ', short: 'KN', ttsSupported: true },
  { code: 'ml-IN', label: 'Malayalam', native: 'മലയാളം', short: 'ML', ttsSupported: true },
  { code: 'mr-IN', label: 'Marathi', native: 'मराठी', short: 'MR', ttsSupported: true },
  { code: 'gu-IN', label: 'Gujarati', native: 'ગુજરાતી', short: 'GU', ttsSupported: true },
  { code: 'pa-IN', label: 'Punjabi', native: 'ਪੰਜਾਬੀ', short: 'PA', ttsSupported: true },
  { code: 'od-IN', label: 'Odia', native: 'ଓଡ଼ିଆ', short: 'OD', ttsSupported: true },
  { code: 'as-IN', label: 'Assamese', native: 'অসমীয়া', short: 'AS', ttsSupported: false },
  { code: 'ur-IN', label: 'Urdu', native: 'اردو', short: 'UR', ttsSupported: false },
  { code: 'ne-IN', label: 'Nepali', native: 'नेपाली', short: 'NE', ttsSupported: false },
  { code: 'kok-IN', label: 'Konkani', native: 'कोंकणी', short: 'KOK', ttsSupported: false },
  { code: 'ks-IN', label: 'Kashmiri', native: 'कॉशुर', short: 'KS', ttsSupported: false },
  { code: 'sd-IN', label: 'Sindhi', native: 'سنڌي', short: 'SD', ttsSupported: false },
  { code: 'sa-IN', label: 'Sanskrit', native: 'संस्कृतम्', short: 'SA', ttsSupported: false },
  { code: 'sat-IN', label: 'Santali', native: 'ᱥᱟᱱᱛᱟᱲᱤ', short: 'SAT', ttsSupported: false },
  { code: 'mni-IN', label: 'Manipuri', native: 'মৈতৈলোন্', short: 'MNI', ttsSupported: false },
  { code: 'brx-IN', label: 'Bodo', native: 'बड़ो', short: 'BRX', ttsSupported: false },
  { code: 'mai-IN', label: 'Maithili', native: 'मैथिली', short: 'MAI', ttsSupported: false },
  { code: 'doi-IN', label: 'Dogri', native: 'डोगरी', short: 'DOI', ttsSupported: false },
  { code: 'unknown', label: 'Auto-detect', native: 'Auto', short: 'AUTO', ttsSupported: false },
];

export const DEFAULT_VOICE_FOR_LANGUAGE: Record<string, string> = {
  'en-IN': 'ishita_enhi_companion',
  'hi-IN': 'ishita_enhi_companion',
  'bn-IN': 'roopa_bn_conversational',
  'ta-IN': 'gokul_ta_narration',
  'te-IN': 'kavitha_te_conversation',
  'kn-IN': 'chaitra_kn_conversation',
  'mr-IN': 'ishita_mr_conversational',
  'gu-IN': 'bhavik_gu_conversation',
  'pa-IN': 'anand_pa_conversation',
};

export function defaultVoiceForLanguage(code: string): string {
  return DEFAULT_VOICE_FOR_LANGUAGE[code] ?? 'ishita_enhi_companion';
}

export function getLanguageOption(code: string | null | undefined): LanguageOption {
  return (
    LANGUAGE_OPTIONS.find((o) => o.code === code) ?? LANGUAGE_OPTIONS[0]
  );
}

export const BULBUL_VOICES: { id: string; label: string; vibe: string; lang?: string }[] = [
  { id: 'ishita_enhi_companion', label: 'Ishita', vibe: 'Warm · EN/HI', lang: 'en-IN' },
  { id: 'shubh_enhi_companion', label: 'Shubh', vibe: 'Calm · EN/HI', lang: 'en-IN' },
  { id: 'sanchita_enhi_companion', label: 'Sanchita', vibe: 'Soft · EN/HI', lang: 'en-IN' },
  { id: 'simran_enhi_companion', label: 'Simran', vibe: 'Expressive · EN/HI', lang: 'en-IN' },
  { id: 'roopa_bn_conversational', label: 'Roopa BN', vibe: 'Warm · বাংলা', lang: 'bn-IN' },
  { id: 'arnab_bn_conversation', label: 'Arnab BN', vibe: 'Friendly · বাংলা', lang: 'bn-IN' },
  { id: 'gokul_ta_narration', label: 'Gokul TA', vibe: 'Story · தமிழ்', lang: 'ta-IN' },
  { id: 'kavitha_te_conversation', label: 'Kavitha TE', vibe: 'Warm · తెలుగు', lang: 'te-IN' },
  { id: 'chaitra_kn_conversation', label: 'Chaitra KN', vibe: 'Calm · ಕನ್ನಡ', lang: 'kn-IN' },
  { id: 'ishita_mr_conversational', label: 'Ishita MR', vibe: 'Warm · मराठी', lang: 'mr-IN' },
  { id: 'bhavik_gu_conversation', label: 'Bhavik GU', vibe: 'Friendly · ગુજરાતી', lang: 'gu-IN' },
  { id: 'anand_pa_conversation', label: 'Anand PA', vibe: 'Warm · ਪੰਜਾਬੀ', lang: 'pa-IN' },
  { id: 'shubh_en_audiobook', label: 'Shubh Read', vibe: 'Literary · EN', lang: 'en-IN' },
  { id: 'aditi_en_stories', label: 'Aditi', vibe: 'Storyteller · EN', lang: 'en-IN' },
  { id: 'roopa_hi_companion', label: 'Roopa HI', vibe: 'Companion · HI', lang: 'hi-IN' },
  { id: 'ratan_hi_latenight_warm', label: 'Ratan HI', vibe: 'Late-night · HI', lang: 'hi-IN' },
];
