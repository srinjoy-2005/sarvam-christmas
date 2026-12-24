import React, { createContext, useContext, useMemo, useState } from 'react';
import {
  MOCK_BOOKS,
  MOCK_DRAFTS,
  MOCK_NOTES,
  MOCK_USER_TRAITS,
} from './mock-data';
import {
  Book,
  BookMemoryNote,
  DraftPlatform,
  DraftVersion,
  UserMemoryTrait,
} from './types';

interface MarginStoreValue {
  books: Book[];
  activeBook: Book;
  setActiveBookId: (bookId: string) => void;
  notes: BookMemoryNote[];
  getNotesForBook: (bookId: string) => BookMemoryNote[];
  toggleNoteInclude: (noteId: string) => void;
  toggleNotePin: (noteId: string) => void;
  dropNoteQa: (noteId: string) => void;
  updateNoteText: (noteId: string, cleanedNote: string) => void;
  drafts: DraftVersion[];
  addCommentRevision: (
    bookId: string,
    platform: DraftPlatform,
    comment: string,
    targetParagraphId?: string
  ) => void;
  traits: UserMemoryTrait[];
  removeTrait: (traitId: string) => void;
}

const MarginStoreContext = createContext<MarginStoreValue | null>(null);

export function MarginStoreProvider({ children }: { children: React.ReactNode }) {
  const [books] = useState<Book[]>(MOCK_BOOKS);
  const [activeBookId, setActiveBookId] = useState<string>('book-piranesi');
  const [notes, setNotes] = useState<BookMemoryNote[]>(MOCK_NOTES);
  const [drafts, setDrafts] = useState<DraftVersion[]>(MOCK_DRAFTS);
  const [traits, setTraits] = useState<UserMemoryTrait[]>(MOCK_USER_TRAITS);

  const activeBook = useMemo(
    () => books.find((b) => b.id === activeBookId) ?? books[0],
    [books, activeBookId]
  );

  const value = useMemo<MarginStoreValue>(
    () => ({
      books,
      activeBook,
      setActiveBookId,
      notes,
      getNotesForBook: (bookId: string) => {
        const filtered = notes.filter((n) => n.bookId === bookId);
        return filtered.length > 0 ? filtered : notes;
      },
      toggleNoteInclude: (noteId: string) =>
        setNotes((prev) =>
          prev.map((n) =>
            n.id === noteId ? { ...n, includeInReview: !n.includeInReview } : n
          )
        ),
      toggleNotePin: (noteId: string) =>
        setNotes((prev) =>
          prev.map((n) => (n.id === noteId ? { ...n, pinned: !n.pinned } : n))
        ),
      dropNoteQa: (noteId: string) =>
        setNotes((prev) =>
          prev.map((n) => (n.id === noteId ? { ...n, dropFollowupQa: true } : n))
        ),
      updateNoteText: (noteId: string, cleanedNote: string) =>
        setNotes((prev) =>
          prev.map((n) => (n.id === noteId ? { ...n, cleanedNote } : n))
        ),
      drafts,
      addCommentRevision: (bookId, platform, comment, targetParagraphId) =>
        setDrafts((prev) => {
          const bookDrafts = prev.filter((d) => d.bookId === bookId);
          const latest = bookDrafts[bookDrafts.length - 1] ?? prev[prev.length - 1];
          const nextVersion = (latest?.version ?? 0) + 1;
          const targetId = targetParagraphId ?? latest.paragraphs[1]?.id ?? latest.paragraphs[0]?.id;
          const nextDraft: DraftVersion = {
            ...latest,
            id: `draft-v${nextVersion}-${Date.now()}`,
            bookId,
            version: nextVersion,
            platform,
            paragraphs: latest.paragraphs.map((p) =>
              p.id === targetId
                ? {
                    ...p,
                    appliedComment: {
                      text: comment,
                      appliedInVersion: nextVersion,
                    },
                  }
                : p
            ),
          };
          return [...prev, nextDraft];
        }),
      traits,
      removeTrait: (traitId: string) =>
        setTraits((prev) => prev.filter((t) => t.id !== traitId)),
    }),
    [books, activeBook, notes, drafts, traits]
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
