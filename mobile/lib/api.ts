import { Platform } from 'react-native';
import { File, UploadType } from 'expo-file-system';
import {
  Book,
  BookMemoryNote,
  BookStatus,
  CoverPalette,
  DraftParagraph,
  DraftPlatform,
  DraftVersion,
  IntakeTurnResult,
  IntakeUpdate,
  UserMemoryCategory,
  UserMemoryTrait,
  UserProfile,
} from './types';

/**
 * Typed HTTP client targeting the live FastAPI backend.
 * Never bundle SARVAM_API_KEY or DB URLs in /mobile — all AI runs in /backend.
 */
export const API_BASE_URL = (
  process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:8000'
).replace(/\/+$/, '');

/**
 * Best-effort client error reporter so JS-only failures (e.g. before fetch leaves
 * the device) appear in the backend terminal and GET /v1/debug/traces.
 */
export function reportClientError(
  source: string,
  error: unknown,
  extra?: Record<string, unknown>
): void {
  const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  const status = typeof extra?.status === 'number' ? extra.status : undefined;
  const isExpectedClientStatus = status !== undefined && status >= 400 && status < 500;
  // Avoid giant RN LogBox red screen for expected 4xx UX states; still save everything to backend logs.
  if (isExpectedClientStatus) {
    console.warn(`[${source}]`, message, extra ?? '');
  } else {
    console.error(`[${source}]`, message, extra ?? '');
  }
  fetch(`${API_BASE_URL}/v1/debug/client-log`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      level: isExpectedClientStatus ? 'warn' : 'error',
      source,
      message,
      extra: { platform: Platform.OS, ...extra },
    }),
  }).catch(() => {
    // Never throw from error reporter
  });
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { token?: string; idempotencyKey?: string } = {}
): Promise<T> {
  const { token, idempotencyKey, headers, body, ...rest } = options;
  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData;
  const isUrlEncoded = typeof URLSearchParams !== 'undefined' && body instanceof URLSearchParams;

  const finalHeaders: Record<string, string> = {
    ...(isFormData
      ? {}
      : isUrlEncoded
      ? { 'Content-Type': 'application/x-www-form-urlencoded' }
      : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
    ...(headers as Record<string, string> | undefined),
  };

  let res: Response;
  try {
    res = await fetch(`${API_BASE_URL}${path}`, {
      ...rest,
      body: isUrlEncoded ? body.toString() : body,
      headers: finalHeaders,
    });
  } catch (err) {
    reportClientError(`apiFetch:${rest.method ?? 'GET'} ${path}`, err);
    throw err;
  }

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    let message = text || `Request failed (${res.status})`;
    try {
      const parsed = JSON.parse(text);
      if (parsed && typeof parsed.detail === 'string') {
        message = parsed.detail;
      }
    } catch {
      // Keep raw text when response isn't JSON
    }
    const err = new Error(message);
    reportClientError(`apiFetch:${rest.method ?? 'GET'} ${path}`, err, {
      status: res.status,
    });
    throw err;
  }

  if (res.status === 204) {
    return undefined as T;
  }

  const contentType = res.headers.get('content-type') ?? '';
  if (!contentType.includes('application/json')) {
    return undefined as T;
  }
  return (await res.json()) as T;
}

// ─── Raw Backend Wire Shapes (snake_case) ────────────────────────────────────

export interface ApiBook {
  id: string;
  title: string;
  author: string | null;
  status: BookStatus;
  current_chapter: number;
  rating: number | null;
  posted: boolean;
  cover_url: string | null;
  blurb: string | null;
  subjects: string[];
  updated_at: string | null;
}

export interface ApiBookMemory {
  id: string;
  book_id: string;
  chapter: number;
  raw_transcript: string;
  cleaned_note: string;
  tags: string[];
  ai_followup_q: string | null;
  ai_followup_a: string | null;
  drop_followup_qa: boolean;
  include_in_review: boolean;
  pinned: boolean;
  created_at: string | null;
  updated_at: string | null;
}

export interface ApiUserMemory {
  id: string;
  category: UserMemoryCategory;
  trait: string;
  confidence: number;
  evidence_count: number;
  active: boolean;
  updated_at: string | null;
}

export interface ApiDraftVersion {
  id: string;
  book_id: string;
  version: number;
  platform: DraftPlatform;
  paragraphs: { id: string; text: string; source_note_ids: string[] }[];
  critic_report: { passed: boolean; violations: string[] } | null;
  parent_comment: string | null;
  target_paragraph_id: string | null;
  created_at: string | null;
}

export interface ApiUserProfile {
  id: string;
  email: string;
  display_name: string | null;
  avatar_url: string | null;
  bio: string | null;
  location: string | null;
  preferred_language: string;
  preferred_voice: string;
  auto_speak_replies: boolean;
  books_read: number;
  books_reading: number;
  notes_count: number;
  created_at: string | null;
}

export interface ApiBootstrap {
  user_id: string;
  user: ApiUserProfile | null;
  books: ApiBook[];
  book_memory: ApiBookMemory[];
  user_memory: ApiUserMemory[];
  draft_versions: ApiDraftVersion[];
}

export interface ApiIntakeUpdate {
  kind: IntakeUpdate['kind'];
  label: string;
  book_id: string | null;
  chapter: number | null;
  note_id: string | null;
}

export interface ApiIntakeTurn {
  active_book: ApiBook | null;
  chapter: number | null;
  reply_text: string;
  reply_audio_base64: string | null;
  transcript: string | null;
  optional_followup_question: string | null;
  created_note_id: string | null;
  detected_lang: string | null;
  gate_decision: 'log_only' | 'ask_one_question';
  updates: ApiIntakeUpdate[];
}

export interface ApiRecap {
  book_id: string;
  up_to_chapter: number;
  note_count: number;
  duration_seconds: number;
  segments: {
    chapter: number;
    text: string;
    source_note_ids: string[];
    start_sec: number | null;
    end_sec: number | null;
  }[];
  audio_url: string | null;
  audio_base64: string | null;
}

// ─── Mappers ─────────────────────────────────────────────────────────────────

const COVER_PALETTES: CoverPalette[] = [
  { bg: '#D5D8D4', accent: '#274342', text: '#172726', band: '#8C9B96' },
  { bg: '#163A3A', accent: '#D7F0ED', text: '#FFFCF6', band: '#DEAD55' },
  { bg: '#1E2A3A', accent: '#90B4D4', text: '#FFFCF6', band: '#B84E1E' },
  { bg: '#7D4E6E', accent: '#FAF4EB', text: '#FFFCF6', band: '#DEAD55' },
  { bg: '#3B5854', accent: '#DEAD55', text: '#FFFCF6', band: '#B84E1E' },
  { bg: '#8C3F28', accent: '#FAF4EB', text: '#FFFCF6', band: '#DEAD55' },
  { bg: '#ECE2D0', accent: '#005552', text: '#172726', band: '#B84E1E' },
];

export function paletteForKey(key: string): CoverPalette {
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return COVER_PALETTES[hash % COVER_PALETTES.length];
}

function formatTimestamp(iso: string | null): string {
  if (!iso) return 'JUST NOW';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'RECENT';
  return d
    .toLocaleString('en-US', {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    })
    .replace(',', ' ·')
    .toUpperCase();
}

export function mapBook(raw: ApiBook, thoughtCount = 0): Book {
  return {
    id: raw.id,
    title: raw.title,
    author: raw.author ?? 'Unknown Author',
    status: raw.status,
    currentChapter: raw.current_chapter,
    thoughtCount,
    rating: raw.rating,
    posted: raw.posted,
    coverUrl: raw.cover_url,
    coverPalette: paletteForKey(raw.title || raw.id),
    blurb: raw.blurb,
    subjects: raw.subjects ?? [],
    updatedAt: raw.updated_at,
  };
}

export function mapNote(raw: ApiBookMemory): BookMemoryNote {
  return {
    id: raw.id,
    bookId: raw.book_id,
    chapter: raw.chapter,
    chapterGroupLabel: `CHAPTER ${raw.chapter}`,
    timestampLabel: formatTimestamp(raw.created_at),
    rawTranscript: raw.raw_transcript,
    cleanedNote: raw.cleaned_note,
    tags: raw.tags ?? [],
    aiFollowupQ: raw.ai_followup_q,
    aiFollowupA: raw.ai_followup_a,
    dropFollowupQa: raw.drop_followup_qa,
    includeInReview: raw.include_in_review,
    pinned: raw.pinned,
    createdAt: raw.created_at,
  };
}

export function mapTrait(raw: ApiUserMemory): UserMemoryTrait {
  return {
    id: raw.id,
    category: raw.category,
    trait: raw.trait,
    confidence: raw.confidence,
    evidenceCount: raw.evidence_count,
    active: raw.active,
  };
}

export function mapDraft(
  raw: ApiDraftVersion,
  notesById: Map<string, BookMemoryNote>
): DraftVersion {
  const uniqueSources = new Set<string>();
  const paragraphs: DraftParagraph[] = raw.paragraphs.map((p) => {
    p.source_note_ids.forEach((id) => uniqueSources.add(id));
    const sourceNotes = p.source_note_ids
      .map((id) => notesById.get(id))
      .filter((n): n is BookMemoryNote => Boolean(n));
    const hasPinned = sourceNotes.some((n) => n.pinned);
    const chapters = Array.from(new Set(sourceNotes.map((n) => n.chapter))).sort(
      (a, b) => a - b
    );
    const sourceLabel = hasPinned
      ? '[Pinned]'
      : chapters.length > 0
      ? `[Ch. ${chapters.join(', ')}]`
      : '[Notes]';

    const isCommentTarget =
      Boolean(raw.parent_comment) &&
      (raw.target_paragraph_id === p.id || !raw.target_paragraph_id);

    return {
      id: p.id,
      text: p.text,
      sourceLabel,
      sourceNoteIds: p.source_note_ids,
      isPinnedSource: hasPinned,
      appliedComment: isCommentTarget && raw.parent_comment
        ? { text: raw.parent_comment, appliedInVersion: raw.version }
        : undefined,
    };
  });

  const violations = raw.critic_report?.violations ?? [];
  return {
    id: raw.id,
    bookId: raw.book_id,
    version: raw.version,
    platform: raw.platform,
    paragraphs,
    criticPassed: raw.critic_report?.passed ?? true,
    criticViolations: violations,
    groundedNoteCount: uniqueSources.size,
    externalDetailsAdded: violations.length,
    parentComment: raw.parent_comment,
    targetParagraphId: raw.target_paragraph_id,
  };
}

export function mapProfile(raw: ApiUserProfile): UserProfile {
  return {
    id: raw.id,
    email: raw.email,
    displayName: raw.display_name ?? '',
    avatarUrl: raw.avatar_url,
    bio: raw.bio ?? '',
    location: raw.location ?? '',
    preferredLanguage: raw.preferred_language || 'en-IN',
    preferredVoice: raw.preferred_voice || 'ishita_enhi_companion',
    autoSpeakReplies: raw.auto_speak_replies ?? true,
    booksRead: raw.books_read ?? 0,
    booksReading: raw.books_reading ?? 0,
    notesCount: raw.notes_count ?? 0,
  };
}

export function mapIntakeTurn(raw: ApiIntakeTurn): IntakeTurnResult {
  return {
    activeBook: raw.active_book ? mapBook(raw.active_book) : null,
    chapter: raw.chapter,
    replyText: raw.reply_text,
    replyAudioBase64: raw.reply_audio_base64 ?? null,
    transcript: raw.transcript,
    optionalFollowupQuestion: raw.optional_followup_question,
    createdNoteId: raw.created_note_id,
    detectedLang: raw.detected_lang,
    gateDecision: raw.gate_decision,
    updates: (raw.updates ?? []).map((u) => ({
      kind: u.kind,
      label: u.label,
      bookId: u.book_id,
      chapter: u.chapter,
      noteId: u.note_id,
    })),
  };
}

// ─── Endpoint Helpers ────────────────────────────────────────────────────────

export interface AuthPayload {
  access_token: string;
  token_type: string;
  user_id: string;
  user: ApiUserProfile;
}

export function registerApi(payload: {
  email: string;
  password: string;
  display_name?: string;
  preferred_language: string;
  preferred_voice?: string;
}) {
  return apiFetch<AuthPayload>('/v1/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function loginApi(payload: { email: string; password: string }) {
  return apiFetch<AuthPayload>('/v1/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function devLogin(email: string) {
  return apiFetch<{ access_token: string; token_type: string; user_id: string }>(
    '/v1/auth/dev-login',
    {
      method: 'POST',
      body: JSON.stringify({ email }),
    }
  );
}

export function fetchProfileApi(token: string) {
  return apiFetch<ApiUserProfile>('/v1/profile', { token });
}

export function patchProfileApi(
  token: string,
  patch: Partial<{
    display_name: string | null;
    avatar_url: string | null;
    bio: string | null;
    location: string | null;
    preferred_language: string;
    preferred_voice: string;
    auto_speak_replies: boolean;
  }>
) {
  return apiFetch<ApiUserProfile>('/v1/profile', {
    method: 'PATCH',
    token,
    body: JSON.stringify(patch),
  });
}

export function fetchBootstrap(token: string) {
  return apiFetch<ApiBootstrap>('/v1/bootstrap', { token });
}

export async function postIntakeTurn(
  token: string,
  params: {
    text?: string;
    audioUri?: string;
    fileName?: string;
    mimeType?: string;
    activeBookId?: string;
    noteId?: string;
    languageCode?: string;
    speakReply?: boolean;
    history?: { role: 'user' | 'assistant'; text: string }[];
    turnsSinceLastFollowup?: number;
  }
): Promise<ApiIntakeTurn> {
  const parameters: Record<string, string> = {};
  if (params.text && params.text.trim()) {
    parameters.text = params.text.trim();
  }
  if (params.activeBookId) {
    parameters.active_book_id = params.activeBookId;
  }
  if (params.noteId) {
    parameters.note_id = params.noteId;
  }
  if (params.languageCode) {
    parameters.language_code = params.languageCode;
  }
  if (params.speakReply !== undefined) {
    parameters.speak_reply = params.speakReply ? 'true' : 'false';
  }
  if (params.history && params.history.length > 0) {
    parameters.history = JSON.stringify(params.history.slice(-6));
  }
  if (params.turnsSinceLastFollowup !== undefined) {
    parameters.turns_since_last_followup = String(params.turnsSinceLastFollowup);
  }

  // Text-only turn: use URLSearchParams (works cleanly on RN 0.88 + Web + FastAPI Form)
  if (!params.audioUri) {
    const encoded = new URLSearchParams();
    for (const [k, v] of Object.entries(parameters)) {
      encoded.append(k, v);
    }
    return apiFetch<ApiIntakeTurn>('/v1/intake/turn', {
      method: 'POST',
      token,
      body: encoded,
      idempotencyKey: params.noteId,
    });
  }

  // Audio upload on native: Expo SDK 58 File.upload (RN 0.88 rejects legacy { uri, name, type } FormDataPart)
  if (Platform.OS !== 'web') {
    let reported = false;
    try {
      const file = new File(params.audioUri);
      const uploadRes = await file.upload(`${API_BASE_URL}/v1/intake/turn`, {
        httpMethod: 'POST',
        uploadType: UploadType.MULTIPART,
        fieldName: 'audio',
        mimeType: params.mimeType ?? 'audio/m4a',
        headers: {
          Authorization: `Bearer ${token}`,
          ...(params.noteId ? { 'Idempotency-Key': params.noteId } : {}),
        },
        parameters,
      });

      if (uploadRes.status < 200 || uploadRes.status >= 300) {
        const err = new Error(uploadRes.body || `HTTP ${uploadRes.status}`);
        reported = true;
        reportClientError('postIntakeTurn:nativeUpload', err, {
          status: uploadRes.status,
          mimeType: params.mimeType ?? 'audio/m4a',
        });
        throw err;
      }
      return JSON.parse(uploadRes.body) as ApiIntakeTurn;
    } catch (err) {
      if (!reported) {
        reportClientError('postIntakeTurn:nativeUpload', err, {
          audioUri: params.audioUri,
        });
      }
      throw err;
    }
  }

  // Audio upload on web: convert blob URL to a real Blob and match its real MIME extension
  try {
    const blobRes = await fetch(params.audioUri);
    const blob = await blobRes.blob();
    const mime = (blob.type || params.mimeType || 'audio/webm').split(';')[0].trim().toLowerCase();
    const ext = mime.includes('webm')
      ? 'webm'
      : mime.includes('ogg')
      ? 'ogg'
      : mime.includes('wav')
      ? 'wav'
      : mime.includes('mpeg') || mime.includes('mp3')
      ? 'mp3'
      : 'm4a';
    const fileName = `recording.${ext}`;
    const form = new FormData();
    for (const [k, v] of Object.entries(parameters)) {
      form.append(k, v);
    }
    form.append('audio', blob, fileName);

    return await apiFetch<ApiIntakeTurn>('/v1/intake/turn', {
      method: 'POST',
      token,
      body: form,
      idempotencyKey: params.noteId,
    });
  } catch (err) {
    reportClientError('postIntakeTurn:webUpload', err);
    throw err;
  }
}

export function patchBookApi(
  token: string,
  bookId: string,
  patch: Partial<{
    title: string;
    author: string;
    status: BookStatus;
    current_chapter: number;
    rating: number | null;
    posted: boolean;
  }>
) {
  return apiFetch<ApiBook>(`/v1/books/${bookId}`, {
    method: 'PATCH',
    token,
    body: JSON.stringify(patch),
  });
}

export function fetchBookNotesApi(token: string, bookId: string) {
  return apiFetch<ApiBookMemory[]>(`/v1/books/${bookId}/notes`, { token });
}

export function patchNoteApi(
  token: string,
  noteId: string,
  patch: Partial<{
    cleaned_note: string;
    include_in_review: boolean;
    pinned: boolean;
    drop_followup_qa: boolean;
    tags: string[];
    ai_followup_a: string;
  }>
) {
  return apiFetch<ApiBookMemory>(`/v1/notes/${noteId}`, {
    method: 'PATCH',
    token,
    body: JSON.stringify(patch),
  });
}

export function generateRecapApi(token: string, bookId: string) {
  return apiFetch<ApiRecap>(`/v1/books/${bookId}/recap`, {
    method: 'POST',
    token,
  });
}

export function generateDraftApi(
  token: string,
  bookId: string,
  platform: DraftPlatform
) {
  return apiFetch<ApiDraftVersion>(`/v1/books/${bookId}/drafts`, {
    method: 'POST',
    token,
    body: JSON.stringify({ platform }),
  });
}

export function reviseDraftApi(
  token: string,
  bookId: string,
  payload: {
    comment: string;
    target_paragraph_id?: string | null;
    platform?: DraftPlatform;
  }
) {
  return apiFetch<ApiDraftVersion>(`/v1/books/${bookId}/drafts/revise`, {
    method: 'POST',
    token,
    body: JSON.stringify(payload),
  });
}

export function deleteUserMemoryApi(token: string, traitId: string) {
  return apiFetch<void>(`/v1/memory/user/${traitId}`, {
    method: 'DELETE',
    token,
  });
}
