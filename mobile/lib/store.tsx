import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from 'react';
import {
  deleteUserMemoryApi,
  fetchBookNotesApi,
  fetchBootstrap,
  generateDraftApi,
  generateRecapApi,
  loginApi,
  mapBook,
  mapDraft,
  mapIntakeTurn,
  mapNote,
  mapProfile,
  mapTrait,
  patchBookApi,
  patchNoteApi,
  patchProfileApi,
  postIntakeTurn,
  registerApi,
  reviseDraftApi,
} from './api';
import {
  getCachedRecapPath,
  saveRecapAudioBase64,
} from './audio';
import {
  clearSessionToken,
  getSessionEmail,
  getSessionToken,
  setSessionEmail,
  setSessionToken,
} from './auth';
import {
  Book,
  BookMemoryNote,
  BookStatus,
  DraftPlatform,
  DraftVersion,
  IntakeTurnResult,
  RecapData,
  UserMemoryTrait,
  UserProfile,
} from './types';

function makeUuidV4(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

interface MarginStoreValue {
  authReady: boolean;
  isAuthenticated: boolean;
  userEmail: string | null;
  profile: UserProfile | null;
  updateProfile: (
    patch: Partial<{
      display_name: string | null;
      avatar_url: string | null;
      bio: string | null;
      location: string | null;
      preferred_language: string;
      preferred_voice: string;
      auto_speak_replies: boolean;
    }>
  ) => Promise<UserProfile>;
  token: string | null;
  isLoading: boolean;
  error: string | null;
  clearError: () => void;
  signIn: (email: string, password: string) => Promise<void>;
  register: (payload: {
    email: string;
    password: string;
    displayName?: string;
    preferredLanguage: string;
    preferredVoice?: string;
  }) => Promise<void>;
  signOut: () => Promise<void>;
  refreshBootstrap: () => Promise<void>;
  books: Book[];
  activeBook: Book | null;
  setActiveBookId: (bookId: string) => void;
  updateBook: (
    bookId: string,
    patch: Partial<{
      title: string;
      author: string;
      status: BookStatus;
      current_chapter: number;
      rating: number | null;
      posted: boolean;
    }>
  ) => Promise<void>;
  notes: BookMemoryNote[];
  getNotesForBook: (bookId: string) => BookMemoryNote[];
  refreshBookNotes: (bookId: string) => Promise<void>;
  toggleNoteInclude: (noteId: string) => Promise<void>;
  toggleNotePin: (noteId: string) => Promise<void>;
  dropNoteQa: (noteId: string) => Promise<void>;
  updateNoteText: (noteId: string, cleanedNote: string) => Promise<void>;
  answerNoteFollowup: (noteId: string, answer: string) => Promise<void>;
  drafts: DraftVersion[];
  getDraftsForBook: (bookId: string) => DraftVersion[];
  generateDraft: (bookId: string, platform: DraftPlatform) => Promise<DraftVersion>;
  addCommentRevision: (
    bookId: string,
    platform: DraftPlatform,
    comment: string,
    targetParagraphId?: string | null
  ) => Promise<DraftVersion>;
  recaps: Record<string, RecapData>;
  generateRecap: (bookId: string) => Promise<RecapData>;
  traits: UserMemoryTrait[];
  removeTrait: (traitId: string) => Promise<void>;
  lastIntake: IntakeTurnResult | null;
  submitIntakeTurn: (params: {
    text?: string;
    audioUri?: string;
    fileName?: string;
    mimeType?: string;
    activeBookId?: string;
    languageCode?: string;
    speakReply?: boolean;
    history?: { role: 'user' | 'assistant'; text: string }[];
    turnsSinceLastFollowup?: number;
  }) => Promise<IntakeTurnResult>;
}

const MarginStoreContext = createContext<MarginStoreValue | null>(null);

export function MarginStoreProvider({ children }: { children: React.ReactNode }) {
  const [authReady, setAuthReady] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [books, setBooks] = useState<Book[]>([]);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [activeBookId, setActiveBookId] = useState<string | null>(null);
  const [notes, setNotes] = useState<BookMemoryNote[]>([]);
  const [drafts, setDrafts] = useState<DraftVersion[]>([]);
  const [traits, setTraits] = useState<UserMemoryTrait[]>([]);
  const [recaps, setRecaps] = useState<Record<string, RecapData>>({});
  const [lastIntake, setLastIntake] = useState<IntakeTurnResult | null>(null);

  const applyCountsToBooks = useCallback(
    (rawBooks: Book[], allNotes: BookMemoryNote[]) => {
      const counts = new Map<string, number>();
      for (const n of allNotes) {
        counts.set(n.bookId, (counts.get(n.bookId) ?? 0) + 1);
      }
      return rawBooks.map((b) => ({
        ...b,
        thoughtCount: counts.get(b.id) ?? 0,
      }));
    },
    []
  );

  const hydrateWithToken = useCallback(
    async (authToken: string) => {
      setIsLoading(true);
      setError(null);
      try {
        const data = await fetchBootstrap(authToken);
        const mappedNotes = data.book_memory.map(mapNote);
        const notesById = new Map(mappedNotes.map((n) => [n.id, n]));
        const mappedBooks = applyCountsToBooks(
          data.books.map((b) => mapBook(b)),
          mappedNotes
        );
        const mappedTraits = data.user_memory.map(mapTrait);
        const mappedDrafts = data.draft_versions
          .map((d) => mapDraft(d, notesById))
          .sort((a, b) => a.version - b.version);

        setBooks(mappedBooks);
        setNotes(mappedNotes);
        setTraits(mappedTraits);
        setDrafts(mappedDrafts);
        if (data.user) {
          setProfile(mapProfile(data.user));
        }
        setActiveBookId((prev) =>
          prev && mappedBooks.some((b) => b.id === prev)
            ? prev
            : mappedBooks[0]?.id ?? null
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Failed to reach backend';
        setError(msg);
        throw err;
      } finally {
        setIsLoading(false);
      }
    },
    [applyCountsToBooks]
  );

  // Cold start: check saved session token & hydrate from live backend
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [savedToken, savedEmail] = await Promise.all([
          getSessionToken(),
          getSessionEmail(),
        ]);
        if (savedToken && active) {
          setToken(savedToken);
          setUserEmail(savedEmail);
          await hydrateWithToken(savedToken).catch(() => {
            // Keep error banner visible; user can retry or sign out
          });
        }
      } finally {
        if (active) setAuthReady(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [hydrateWithToken]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      const normalized = email.trim().toLowerCase();
      if (!normalized || !password) throw new Error('Enter your email and password');
      setIsLoading(true);
      setError(null);
      try {
        const res = await loginApi({ email: normalized, password });
        await Promise.all([
          setSessionToken(res.access_token),
          setSessionEmail(normalized),
        ]);
        setToken(res.access_token);
        setUserEmail(normalized);
        setProfile(mapProfile(res.user));
        await hydrateWithToken(res.access_token);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Sign-in failed';
        setError(msg);
        throw err;
      } finally {
        setIsLoading(false);
      }
    },
    [hydrateWithToken]
  );

  const register = useCallback(
    async (payload: {
      email: string;
      password: string;
      displayName?: string;
      preferredLanguage: string;
      preferredVoice?: string;
    }) => {
      const normalized = payload.email.trim().toLowerCase();
      if (!normalized || !payload.password) {
        throw new Error('Email and password are required');
      }
      setIsLoading(true);
      setError(null);
      try {
        const res = await registerApi({
          email: normalized,
          password: payload.password,
          display_name: payload.displayName?.trim() || undefined,
          preferred_language: payload.preferredLanguage,
          preferred_voice: payload.preferredVoice,
        });
        await Promise.all([
          setSessionToken(res.access_token),
          setSessionEmail(normalized),
        ]);
        setToken(res.access_token);
        setUserEmail(normalized);
        setProfile(mapProfile(res.user));
        await hydrateWithToken(res.access_token);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Registration failed';
        setError(msg);
        throw err;
      } finally {
        setIsLoading(false);
      }
    },
    [hydrateWithToken]
  );

  const signOut = useCallback(async () => {
    await clearSessionToken();
    setToken(null);
    setUserEmail(null);
    setProfile(null);
    setBooks([]);
    setNotes([]);
    setDrafts([]);
    setTraits([]);
    setRecaps({});
    setActiveBookId(null);
    setLastIntake(null);
    setError(null);
  }, []);

  const refreshBootstrap = useCallback(async () => {
    if (!token) return;
    await hydrateWithToken(token);
  }, [token, hydrateWithToken]);

  const refreshBookNotes = useCallback(
    async (bookId: string) => {
      if (!token) return;
      const rows = await fetchBookNotesApi(token, bookId);
      const mapped = rows.map(mapNote);
      setNotes((prev) => {
        const others = prev.filter((n) => n.bookId !== bookId);
        const next = [...others, ...mapped];
        setBooks((prevBooks) => applyCountsToBooks(prevBooks, next));
        return next;
      });
    },
    [token, applyCountsToBooks]
  );

  const requireToken = useCallback(() => {
    if (!token) throw new Error('Please sign in first');
    return token;
  }, [token]);

  const mutateNote = useCallback(
    async (
      noteId: string,
      optimistic: (n: BookMemoryNote) => BookMemoryNote,
      patch: Parameters<typeof patchNoteApi>[2]
    ) => {
      const authToken = requireToken();
      let snapshot: BookMemoryNote[] = [];
      setNotes((prev) => {
        snapshot = prev;
        return prev.map((n) => (n.id === noteId ? optimistic(n) : n));
      });
      try {
        const updated = mapNote(await patchNoteApi(authToken, noteId, patch));
        setNotes((prev) => prev.map((n) => (n.id === noteId ? updated : n)));
      } catch (err) {
        setNotes(snapshot);
        setError(err instanceof Error ? err.message : 'Failed to update note');
        throw err;
      }
    },
    [requireToken]
  );

  const submitIntakeTurn = useCallback(
    async (params: {
      text?: string;
      audioUri?: string;
      fileName?: string;
      mimeType?: string;
      activeBookId?: string;
      languageCode?: string;
      speakReply?: boolean;
      history?: { role: 'user' | 'assistant'; text: string }[];
      turnsSinceLastFollowup?: number;
    }) => {
      const authToken = requireToken();
      setError(null);
      const noteId = makeUuidV4();
      const raw = await postIntakeTurn(authToken, {
        ...params,
        noteId,
        languageCode: params.languageCode ?? profile?.preferredLanguage ?? 'en-IN',
        speakReply: params.speakReply ?? profile?.autoSpeakReplies ?? true,
      });
      const result = mapIntakeTurn(raw);
      setLastIntake(result);

      if (result.activeBook) {
        setActiveBookId(result.activeBook.id);
      }
      // Refresh state from Postgres so counts/book metadata/new note are synced
      await hydrateWithToken(authToken);
      return result;
    },
    [requireToken, hydrateWithToken, profile]
  );

  const updateProfile = useCallback(
    async (patch: Parameters<typeof patchProfileApi>[1]) => {
      const authToken = requireToken();
      const updated = mapProfile(await patchProfileApi(authToken, patch));
      setProfile(updated);
      return updated;
    },
    [requireToken]
  );

  const updateBook = useCallback(
    async (
      bookId: string,
      patch: Parameters<typeof patchBookApi>[2]
    ) => {
      const authToken = requireToken();
      const updated = await patchBookApi(authToken, bookId, patch);
      setBooks((prev) => {
        const count = prev.find((b) => b.id === bookId)?.thoughtCount ?? 0;
        return prev.map((b) => (b.id === bookId ? mapBook(updated, count) : b));
      });
    },
    [requireToken]
  );

  const generateDraft = useCallback(
    async (bookId: string, platform: DraftPlatform) => {
      const authToken = requireToken();
      const raw = await generateDraftApi(authToken, bookId, platform);
      const notesById = new Map(notes.map((n) => [n.id, n]));
      const mapped = mapDraft(raw, notesById);
      setDrafts((prev) =>
        [...prev.filter((d) => d.id !== mapped.id), mapped].sort(
          (a, b) => a.version - b.version
        )
      );
      return mapped;
    },
    [requireToken, notes]
  );

  const addCommentRevision = useCallback(
    async (
      bookId: string,
      platform: DraftPlatform,
      comment: string,
      targetParagraphId?: string | null
    ) => {
      const authToken = requireToken();
      const raw = await reviseDraftApi(authToken, bookId, {
        comment,
        target_paragraph_id: targetParagraphId ?? null,
        platform,
      });
      const notesById = new Map(notes.map((n) => [n.id, n]));
      const mapped = mapDraft(raw, notesById);
      setDrafts((prev) =>
        [...prev.filter((d) => d.id !== mapped.id), mapped].sort(
          (a, b) => a.version - b.version
        )
      );
      return mapped;
    },
    [requireToken, notes]
  );

  const generateRecap = useCallback(
    async (bookId: string) => {
      const authToken = requireToken();
      const raw = await generateRecapApi(authToken, bookId);
      let audioUri = getCachedRecapPath(bookId, raw.up_to_chapter);
      if (raw.audio_base64) {
        audioUri = await saveRecapAudioBase64(
          bookId,
          raw.up_to_chapter,
          raw.audio_base64
        );
      }
      const mapped: RecapData = {
        bookId: raw.book_id,
        upToChapter: raw.up_to_chapter,
        noteCount: raw.note_count,
        durationSeconds: raw.duration_seconds,
        audioUri,
        segments: raw.segments.map((s, idx) => ({
          id: `seg-${raw.up_to_chapter}-${idx}`,
          chapter: s.chapter,
          label: `[Ch. ${s.chapter}]`,
          text: s.text,
          startSec: s.start_sec ?? idx * 12,
          endSec: s.end_sec ?? (idx + 1) * 12,
          sourceNoteIds: s.source_note_ids,
        })),
      };
      setRecaps((prev) => ({ ...prev, [bookId]: mapped }));
      return mapped;
    },
    [requireToken]
  );

  const removeTrait = useCallback(
    async (traitId: string) => {
      const authToken = requireToken();
      const snapshot = traits;
      setTraits((prev) => prev.filter((t) => t.id !== traitId));
      try {
        await deleteUserMemoryApi(authToken, traitId);
      } catch (err) {
        setTraits(snapshot);
        setError(err instanceof Error ? err.message : 'Failed to delete trait');
        throw err;
      }
    },
    [requireToken, traits]
  );

  const activeBook = useMemo(
    () => books.find((b) => b.id === activeBookId) ?? books[0] ?? null,
    [books, activeBookId]
  );

  const value = useMemo<MarginStoreValue>(
    () => ({
      authReady,
      isAuthenticated: Boolean(token),
      userEmail,
      profile,
      updateProfile,
      token,
      isLoading,
      error,
      clearError: () => setError(null),
      signIn,
      register,
      signOut,
      refreshBootstrap,
      books,
      activeBook,
      setActiveBookId,
      updateBook,
      notes,
      getNotesForBook: (bookId: string) =>
        notes
          .filter((n) => n.bookId === bookId)
          .sort((a, b) => b.chapter - a.chapter),
      refreshBookNotes,
      toggleNoteInclude: (noteId: string) => {
        const target = notes.find((n) => n.id === noteId);
        if (!target) return Promise.resolve();
        const nextVal = !target.includeInReview;
        return mutateNote(
          noteId,
          (n) => ({ ...n, includeInReview: nextVal }),
          { include_in_review: nextVal }
        );
      },
      toggleNotePin: (noteId: string) => {
        const target = notes.find((n) => n.id === noteId);
        if (!target) return Promise.resolve();
        const nextVal = !target.pinned;
        return mutateNote(noteId, (n) => ({ ...n, pinned: nextVal }), {
          pinned: nextVal,
        });
      },
      dropNoteQa: (noteId: string) =>
        mutateNote(noteId, (n) => ({ ...n, dropFollowupQa: true }), {
          drop_followup_qa: true,
        }),
      updateNoteText: (noteId: string, cleanedNote: string) =>
        mutateNote(noteId, (n) => ({ ...n, cleanedNote }), {
          cleaned_note: cleanedNote,
        }),
      answerNoteFollowup: (noteId: string, answer: string) =>
        mutateNote(noteId, (n) => ({ ...n, aiFollowupA: answer }), {
          ai_followup_a: answer,
        }),
      drafts,
      getDraftsForBook: (bookId: string) =>
        drafts
          .filter((d) => d.bookId === bookId)
          .sort((a, b) => a.version - b.version),
      generateDraft,
      addCommentRevision,
      recaps,
      generateRecap,
      traits,
      removeTrait,
      lastIntake,
      submitIntakeTurn,
    }),
    [
      authReady,
      token,
      userEmail,
      profile,
      updateProfile,
      isLoading,
      error,
      signIn,
      register,
      signOut,
      refreshBootstrap,
      books,
      activeBook,
      updateBook,
      notes,
      refreshBookNotes,
      mutateNote,
      drafts,
      generateDraft,
      addCommentRevision,
      recaps,
      generateRecap,
      traits,
      removeTrait,
      lastIntake,
      submitIntakeTurn,
    ]
  );

  return (
    <MarginStoreContext.Provider value={value}>
      {children}
    </MarginStoreContext.Provider>
  );
}

export function useMarginStore(): MarginStoreValue {
  const ctx = useContext(MarginStoreContext);
  if (!ctx) {
    throw new Error('useMarginStore must be used inside MarginStoreProvider');
  }
  return ctx;
}
