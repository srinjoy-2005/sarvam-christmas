import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  AudioWaveform,
  Check,
  CheckCircle2,
  Headphones,
  Lock,
  Mic,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { BookCover } from '../components/BookCover';
import { BookOpenOverlay } from '../components/BookOpenOverlay.web';
import { ConfirmDeleteModal } from '../components/ConfirmDeleteModal';
import { GuestWalkthrough } from '../components/GuestWalkthrough';
import { LibraryLoadingScreen } from '../components/LibraryLoadingScreen';
import { useLogoAnimation } from '../components/LogoAnimationModal';
import { PostCompletionRecModal } from '../components/PostCompletionRecModal';
import { RecommendedBookDetailModal } from '../components/RecommendedBookDetailModal';
import {
  RecommendedBook,
  recommendedToBookStub,
} from '../lib/recommendations';
import { useTheiaStore } from '../lib/store';
import { Book } from '../lib/types';

type RoomView = 'shelf' | 'wall' | 'memory';

const SPINE_HEIGHTS = [122, 114, 132, 118, 136, 116, 128, 120];
const EQ_BARS = [14, 22, 12, 26, 18, 24, 13, 21, 16, 25, 11, 19, 15, 22, 13];

function getSpineHeight(book: Book, index: number): number {
  let hash = 0;
  for (let i = 0; i < book.id.length; i++) {
    hash = (hash * 31 + book.id.charCodeAt(i)) | 0;
  }
  return SPINE_HEIGHTS[Math.abs(hash + index) % SPINE_HEIGHTS.length];
}

function getSpineWidth(book: Book): number {
  const score = Math.min(14, (book.thoughtCount ?? 0) * 1.1 + (book.currentChapter ?? 1) * 0.45);
  return Math.round(24 + (score / 14) * 10);
}

function formatLastRead(iso?: string | null): string {
  if (!iso) return 'Not yet';
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return 'Not yet';
  const diffSec = Math.max(0, (Date.now() - ts) / 1000);
  const hours = diffSec / 3600;
  const days = Math.floor(diffSec / 86400);
  if (hours < 1) return 'Just now';
  if (hours < 24) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days < 14) return `${days} days ago`;
  if (days < 60) return `${Math.max(2, Math.floor(days / 7))} weeks ago`;
  return `${Math.max(2, Math.floor(days / 30))} months ago`;
}

/**
 * Web-only Theia Study Room — Photorealistic Reading Room & Pull-Out Bookshelf.
 * - `Shelf` (default): ONLY active (`reading`) books flush on the oak shelf + Last Read cover & Audio Recap Player.
 * - `Wall`: ONLY finished (`finished`) books in a clean gallery grid (click opens 3D Final Page / Draft view).
 * - `Memory`: removable cross-book taste trait pills.
 * Double-tap opening: 1st tap on spine projects cover on wall; 2nd tap (or tap cover) opens 5-stage page-turn overlay.
 */
export default function ShelfWebScreen() {
  const router = useRouter();
  const { view } = useLocalSearchParams<{ view?: string }>();
  const { triggerLogoSplash } = useLogoAnimation();
  const {
    authReady,
    isLoading,
    isGuest,
    signOut,
    books,
    traits,
    removeTrait,
    activeBook,
    setActiveBookId,
    touchBookRecency,
    addRereadThought,
    updateBook,
    deleteBook,
    submitIntakeTurn,
    fetchNextRecommendations,
    getNotesForBook,
    preferredGenres,
  } = useTheiaStore();

  const [roomView, setRoomView] = useState<RoomView>(() =>
    view === 'wall' || view === 'memory' ? view : 'shelf'
  );
  const [selectedId, setSelectedId] = useState<string | null>(activeBook?.id ?? null);
  const [openingBookId, setOpeningBookId] = useState<string | null>(null);

  useEffect(() => {
    if (view === 'shelf' || view === 'wall' || view === 'memory') {
      setRoomView(view);
    }
  }, [view]);

  const [finishingId, setFinishingId] = useState<string | null>(null);
  const [bookPendingDelete, setBookPendingDelete] = useState<Book | null>(null);
  const [deletingBook, setDeletingBook] = useState(false);
  const [completedModalBook, setCompletedModalBook] = useState<Book | null>(null);
  const [guestAuthPrompt, setGuestAuthPrompt] = useState<string | null>(null);

  const [addingRecId, setAddingRecId] = useState<string | null>(null);
  const [addedRecIds, setAddedRecIds] = useState<Record<string, boolean>>({});
  const [liveNextReads, setLiveNextReads] = useState<RecommendedBook[]>([]);
  const [loadingNextReads, setLoadingNextReads] = useState(false);
  const [selectedRecBook, setSelectedRecBook] = useState<RecommendedBook | null>(null);

  // Add Book modal (signed-in users only)
  const [newBookOpen, setNewBookOpen] = useState(false);
  const [newBookTitle, setNewBookTitle] = useState('');
  const [newBookAuthor, setNewBookAuthor] = useState('');
  const [newBookChapter, setNewBookChapter] = useState('1');
  const [creatingBook, setCreatingBook] = useState(false);
  const [createBookError, setCreateBookError] = useState<string | null>(null);

  const sortByRecency = useCallback(
    (list: Book[]) =>
      [...list].sort((a, b) => {
        const ta = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
        const tb = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
        return tb - ta;
      }),
    []
  );

  const readingBooks = useMemo(
    () => sortByRecency(books.filter((b) => b.status === 'reading')),
    [books, sortByRecency]
  );
  const finishedBooks = useMemo(
    () => sortByRecency(books.filter((b) => b.status === 'finished')),
    [books, sortByRecency]
  );
  const latestFinished = finishedBooks[0] ?? null;

  // Strict separation: Shelf holds ONLY active (reading) books; Wall holds ONLY finished books.
  useEffect(() => {
    if (readingBooks.length === 0) {
      setSelectedId(null);
      return;
    }
    if (selectedId && readingBooks.some((b) => b.id === selectedId)) return;
    const preferred =
      (activeBook && readingBooks.find((b) => b.id === activeBook.id)) ??
      readingBooks[0];
    if (preferred) setSelectedId(preferred.id);
  }, [activeBook, selectedId, readingBooks]);

  const activeShelfBook = useMemo(
    () => readingBooks.find((b) => b.id === selectedId) ?? readingBooks[0] ?? null,
    [selectedId, readingBooks]
  );

  // Rule 3: Anti-spoiler filter — only display notes <= currentChapter
  const latestNote = useMemo(() => {
    if (!activeShelfBook) return null;
    const notes = getNotesForBook(activeShelfBook.id).filter(
      (n) => n.chapter <= activeShelfBook.currentChapter
    );
    return notes[0] ?? null;
  }, [activeShelfBook, getNotesForBook]);

  // Fetch Next Reads cleanly so the recommendations strip always has curated picks
  useEffect(() => {
    let cancelled = false;
    setLoadingNextReads(true);
    void fetchNextRecommendations({
      completedBook: latestFinished ?? null,
      genres: preferredGenres,
      limit: 3,
    })
      .then((res) => {
        if (!cancelled) setLiveNextReads(res.items.slice(0, 3));
      })
      .catch(() => {
        if (!cancelled) setLiveNextReads([]);
      })
      .finally(() => {
        if (!cancelled) setLoadingNextReads(false);
      });
    return () => {
      cancelled = true;
    };
  }, [fetchNextRecommendations, latestFinished, preferredGenres]);

  /** 1st tap: select & display cover + recap player on wall. 2nd tap: open 5-stage page-turning animation. */
  const handleSpinePress = useCallback(
    (book: Book) => {
      if (selectedId === book.id && roomView === 'shelf') {
        setActiveBookId(book.id);
        touchBookRecency(book.id);
        setOpeningBookId(book.id);
      } else {
        setSelectedId(book.id);
        setRoomView('shelf');
        setActiveBookId(book.id);
        touchBookRecency(book.id);
      }
    },
    [roomView, selectedId, setActiveBookId, touchBookRecency]
  );

  const openBookPages = useCallback(
    (book: Book) => {
      setActiveBookId(book.id);
      touchBookRecency(book.id);
      setOpeningBookId(book.id);
    },
    [setActiveBookId, touchBookRecency]
  );

  const handleMarkFinished = useCallback(
    async (book: Book) => {
      if (finishingId) return;
      setFinishingId(book.id);
      try {
        await updateBook(book.id, { status: 'finished' });
        setCompletedModalBook({ ...book, status: 'finished' });
      } finally {
        setFinishingId(null);
      }
    },
    [finishingId, updateBook]
  );

  const handleConfirmDeleteBook = async () => {
    if (!bookPendingDelete || deletingBook) return;
    setDeletingBook(true);
    try {
      await deleteBook(bookPendingDelete.id);
      if (selectedId === bookPendingDelete.id) setSelectedId(null);
      setBookPendingDelete(null);
    } finally {
      setDeletingBook(false);
    }
  };

  const handleRequestLogin = async () => {
    setGuestAuthPrompt(null);
    await signOut();
    router.replace('/');
  };

  const handleStartRecommendedBook = async (rec: RecommendedBook) => {
    if (isGuest) {
      setSelectedRecBook(null);
      setGuestAuthPrompt('Sign in to add new books to your shelf.');
      return;
    }
    if (addingRecId || addedRecIds[rec.id]) return;
    setAddingRecId(rec.id);
    try {
      await submitIntakeTurn({
        text: `Start a new book: "${rec.title}" by ${rec.author}, starting at chapter 1.`,
        languageCode: 'en-IN',
        speakReply: false,
      });
      setAddedRecIds((prev) => ({ ...prev, [rec.id]: true }));
      setSelectedRecBook(null);
    } finally {
      setAddingRecId(null);
    }
  };

  const handleOpenAddBook = () => {
    if (isGuest) {
      setGuestAuthPrompt('Sign in to add new books to your shelf.');
      return;
    }
    setCreateBookError(null);
    setNewBookOpen(true);
  };

  const handleCreateBook = async () => {
    const title = newBookTitle.trim();
    if (!title || creatingBook || isGuest) return;
    const ch = Math.max(1, parseInt(newBookChapter, 10) || 1);
    const authorPart = newBookAuthor.trim() ? ` by ${newBookAuthor.trim()}` : '';
    setCreatingBook(true);
    setCreateBookError(null);
    try {
      await submitIntakeTurn({
        text: `Start a new book: "${title}"${authorPart}, starting at chapter ${ch}.`,
        languageCode: 'en-IN',
        speakReply: false,
      });
      setNewBookTitle('');
      setNewBookAuthor('');
      setNewBookChapter('1');
      setNewBookOpen(false);
      setRoomView('shelf');
      setSelectedId(null);
    } catch (err) {
      setCreateBookError(
        err instanceof Error ? err.message : 'Could not add book. Try again.'
      );
    } finally {
      setCreatingBook(false);
    }
  };

  const showGalleryBackdrop = roomView === 'wall' || roomView === 'memory';

  if (!authReady || (isLoading && books.length === 0 && !isGuest)) {
    return <LibraryLoadingScreen label="Arranging your books on the shelf…" />;
  }

  return (
    <View className="study-root">
      <View className="study-photo-frame">
        {/* REAL PHOTOREALISTIC STUDY ROOM PHOTO (hidden cleanly on mobile web) */}
        <View
          className="study-room-bg-wrap"
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
          }}
        >
          <Image
            source={require('../assets/study-room-bg.jpg')}
            resizeMode="cover"
            style={{
              width: '100%',
              height: '100%',
            }}
            accessibilityLabel="Sunlit minimalist reading study room"
          />
        </View>

        {/* Soft warm cream overlay ONLY in Wall / Memory views so Shelf vs Wall are unmistakably distinct */}
        <View
          className={`study-wall-backdrop ${showGalleryBackdrop ? 'is-active' : ''}`}
        >
          {roomView === 'wall' && (
            <ScrollView
              className="flex-1"
              contentContainerStyle={{
                paddingTop: 94,
                paddingBottom: 60,
                paddingHorizontal: 36,
                maxWidth: 1180,
                width: '100%',
                alignSelf: 'center',
                gap: 24,
              }}
              showsVerticalScrollIndicator={false}
            >
              <View className="flex-row items-center justify-between border-b border-line pb-3">
                <Text
                  className="text-ink"
                  style={{ fontFamily: 'Fraunces_500Medium', fontSize: 26 }}
                >
                  Gallery Wall
                </Text>
                <Text
                  className="font-mono-bold text-[11px] uppercase tracking-[0.9px]"
                  style={{ color: '#2F3E3C' }}
                >
                  Finished ({finishedBooks.length})
                </Text>
              </View>

              {finishedBooks.length === 0 ? (
                <View className="py-20 items-center justify-center">
                  <Text
                    className="text-ink-2 text-center"
                    style={{ fontFamily: 'Fraunces_400Regular_Italic', fontSize: 18 }}
                  >
                    No finished books yet.
                  </Text>
                </View>
              ) : (
                <View className="flex-row flex-wrap gap-7">
                  {finishedBooks.map((book) => (
                    <Pressable
                      key={book.id}
                      onPress={() => openBookPages(book)}
                      accessibilityLabel={`${book.title} by ${book.author}`}
                      className="study-focusable gap-2.5"
                      style={{ width: 158 }}
                    >
                      <View
                        style={{
                          shadowColor: '#172726',
                          shadowOpacity: 0.22,
                          shadowRadius: 20,
                          shadowOffset: { width: 8, height: 14 },
                        }}
                      >
                        <BookCover book={book} width={158} height={224} showPostedDot />
                      </View>
                      <View className="gap-0.5">
                        <Text
                          className="text-ink"
                          numberOfLines={1}
                          style={{ fontFamily: 'Fraunces_500Medium', fontSize: 15 }}
                        >
                          {book.title}
                        </Text>
                        <Text
                          numberOfLines={1}
                          style={{
                            fontFamily: 'DMSans_500Medium',
                            fontSize: 12,
                            color: '#2F3E3C',
                          }}
                        >
                          {book.author || '—'} · Ch. {book.currentChapter}
                        </Text>
                      </View>
                    </Pressable>
                  ))}
                </View>
              )}
            </ScrollView>
          )}

          {roomView === 'memory' && (
            <View className="flex-1 items-center justify-center px-8">
              <View className="max-w-[700px] w-full items-center gap-6">
                <Text
                  className="text-ink"
                  style={{ fontFamily: 'Fraunces_500Medium', fontSize: 28 }}
                >
                  Reading Memory
                </Text>
                <View className="flex-row flex-wrap items-center justify-center gap-2.5">
                  {traits.map((t, idx) => {
                    const primary = idx === 0;
                    return (
                      <View
                        key={t.id}
                        className="flex-row items-center gap-2 px-4 py-2 rounded-full border"
                        style={{
                          backgroundColor: primary ? '#172726' : '#FFFDF9',
                          borderColor: primary ? '#172726' : '#DFD9D0',
                        }}
                      >
                        <Text
                          className="font-label text-[12px]"
                          style={{ color: primary ? '#FAF4EB' : '#172726' }}
                        >
                          {t.trait}
                        </Text>
                        <Pressable
                          onPress={() => void removeTrait(t.id)}
                          accessibilityLabel={`Remove ${t.trait}`}
                          hitSlop={6}
                        >
                          <X
                            size={12}
                            color={primary ? '#FAF4EB' : '#67635C'}
                            strokeWidth={2.2}
                          />
                        </Pressable>
                      </View>
                    );
                  })}
                  {traits.length === 0 && (
                    <Text className="font-body text-[14px] text-muted">—</Text>
                  )}
                </View>
              </View>
            </View>
          )}
        </View>

        {/* Minimal Transparent Top Masthead — Unified 5-Section Nav on Top Right + Add Book */}
        <View className="study-masthead">
          <Pressable
            onPress={() => triggerLogoSplash(true)}
            accessibilityLabel="Theia"
            className="study-focusable flex-row items-center gap-2.5"
          >
            <Image
              source={require('../assets/logo-mark.png')}
              style={{ width: 32, height: 32, borderRadius: 16 }}
              accessibilityLabel="Theia logo"
            />
            <Text
              className="text-ink"
              style={{
                fontFamily: 'DMSans_500Medium',
                fontSize: 18,
                letterSpacing: -0.3,
              }}
            >
              Theia
            </Text>
          </Pressable>

          <View className="study-masthead-right">
            <View
              nativeID="tour-view-switcher"
              className="tour-view-switcher study-nav-group flex-row items-center border border-line rounded-md overflow-hidden"
              style={{ backgroundColor: 'rgba(255, 253, 249, 0.86)' }}
            >
              {(
                [
                  {
                    key: 'shelf',
                    label: 'Shelf',
                    active: roomView === 'shelf',
                    onPress: () => setRoomView('shelf'),
                  },
                  {
                    key: 'wall',
                    label: 'Wall',
                    active: roomView === 'wall',
                    onPress: () => setRoomView('wall'),
                  },
                  {
                    key: 'memory',
                    label: 'Memory',
                    active: roomView === 'memory',
                    onPress: () => setRoomView('memory'),
                  },
                  {
                    key: 'ranks',
                    label: 'Ranks',
                    active: false,
                    onPress: () => router.push('/tracker'),
                  },
                  {
                    key: 'profile',
                    label: 'Profile',
                    active: false,
                    onPress: () => router.push('/profile'),
                  },
                ] as const
              ).map((item) => (
                <Pressable
                  key={item.key}
                  onPress={item.onPress}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: item.active }}
                  className="study-focusable study-nav-pill px-3 py-1.5"
                  style={{
                    backgroundColor: item.active ? '#172726' : 'transparent',
                  }}
                >
                  <Text
                    style={{
                      fontFamily: item.active ? 'DMSans_700Bold' : 'DMSans_500Medium',
                      fontSize: 12,
                      color: item.active ? '#FAF4EB' : '#2F3E3C',
                    }}
                  >
                    {item.label}
                  </Text>
                </Pressable>
              ))}
            </View>

            <Pressable
              nativeID="tour-add-book"
              onPress={handleOpenAddBook}
              accessibilityLabel="Add book"
              className="tour-add-book study-focusable flex-row items-center gap-1.5 rounded-md px-3 py-1.5"
              style={{ backgroundColor: '#005552' }}
            >
              <Plus size={13} color="#FAF4EB" strokeWidth={2.3} />
              <Text className="font-label text-[12px]" style={{ color: '#FAF4EB' }}>
                Add Book
              </Text>
            </Pressable>
          </View>
        </View>

        {/* SHELF VIEW: Upper Cream Wall Projection + Flush Spines on Real Oak Shelf + Next Reads */}
        {roomView === 'shelf' && (
          <>
            {!activeShelfBook && (
              <View className="study-gallery-stage items-center justify-center">
                <View className="study-frosted-sheet rounded-2xl px-8 py-7 items-center gap-3.5 max-w-[420px]">
                  <Text
                    className="text-ink text-center"
                    style={{ fontFamily: 'Fraunces_500Medium', fontSize: 22 }}
                  >
                    No active books on your shelf
                  </Text>
                  <Pressable
                    onPress={handleOpenAddBook}
                    accessibilityLabel="Add book"
                    className="study-focusable flex-row items-center gap-1.5 rounded-md px-4 py-2.5"
                    style={{ backgroundColor: '#005552' }}
                  >
                    <Plus size={14} color="#FAF4EB" strokeWidth={2.3} />
                    <Text className="font-label text-[13px]" style={{ color: '#FAF4EB' }}>
                      Add Book
                    </Text>
                  </Pressable>
                </View>
              </View>
            )}
            {activeShelfBook && (
              <View key={activeShelfBook.id} className="study-gallery-stage">
                {/* Left Museum Placard */}
                <View className="study-placard-col gap-2.5">
                  {activeShelfBook.author ? (
                    <Text
                      className="font-mono-bold text-[12px] uppercase tracking-[1px]"
                      style={{ color: '#172726' }}
                    >
                      {activeShelfBook.author}
                    </Text>
                  ) : null}

                  <Text
                    className="text-ink"
                    numberOfLines={2}
                    style={{
                      fontFamily: 'Fraunces_500Medium',
                      fontSize: 34,
                      lineHeight: 38,
                      letterSpacing: -0.6,
                    }}
                  >
                    {activeShelfBook.title}
                  </Text>

                  <Text
                    className="font-mono-bold text-[11px] uppercase tracking-[0.7px]"
                    style={{ color: '#2F3E3C' }}
                  >
                    Reading · Ch. {activeShelfBook.currentChapter} · Last read{' '}
                    {formatLastRead(activeShelfBook.updatedAt)}
                  </Text>

                  {latestNote ? (
                    <Text
                      numberOfLines={3}
                      className="text-ink pt-1"
                      style={{
                        fontFamily: 'Fraunces_400Regular_Italic',
                        fontSize: 15.5,
                        lineHeight: 22,
                      }}
                    >
                      “{latestNote.cleanedNote}”
                    </Text>
                  ) : (
                    <Text className="font-body text-[13px] text-muted pt-1">—</Text>
                  )}

                  {/* Minimal Lucide-Icon Actions (zero emojis, crisp 1-word labels) */}
                  <View
                    nativeID="tour-book-actions"
                    className="tour-book-actions flex-row flex-wrap items-center gap-2 pt-2"
                  >
                    <Pressable
                      onPress={() => {
                        setActiveBookId(activeShelfBook.id);
                        router.push('/live');
                      }}
                      accessibilityLabel="Live voice"
                      className="study-focusable px-3.5 py-2 rounded-md flex-row items-center gap-1.5"
                      style={{ backgroundColor: '#172726' }}
                    >
                      {isGuest ? (
                        <Lock size={12} color="#FAF4EB" strokeWidth={2.2} />
                      ) : (
                        <AudioWaveform size={13} color="#FAF4EB" strokeWidth={2.2} />
                      )}
                      <Text className="font-label text-[12px]" style={{ color: '#FAF4EB' }}>
                        Live
                      </Text>
                    </Pressable>

                    <Pressable
                      onPress={() => {
                        setActiveBookId(activeShelfBook.id);
                        router.push('/capture');
                      }}
                      accessibilityLabel="Talk"
                      className="study-focusable px-3.5 py-2 rounded-md border flex-row items-center gap-1.5"
                      style={{
                        borderColor: '#172726',
                        backgroundColor: 'rgba(255,253,249,0.6)',
                      }}
                    >
                      <Mic size={13} color="#172726" strokeWidth={2.2} />
                      <Text className="font-label text-[12px] text-ink">Talk</Text>
                    </Pressable>

                    <Pressable
                      onPress={() => {
                        setActiveBookId(activeShelfBook.id);
                        router.push(
                          activeShelfBook.status === 'finished'
                            ? `/draft/${activeShelfBook.id}`
                            : `/stage/${activeShelfBook.id}`
                        );
                      }}
                      accessibilityLabel={
                        activeShelfBook.status === 'finished' ? 'Draft' : 'Review'
                      }
                      className="study-focusable px-3.5 py-2 rounded-md border border-line bg-surface flex-row items-center gap-1.5"
                    >
                      <Sparkles size={13} color="#005552" strokeWidth={2.1} />
                      <Text className="font-label text-[12px]" style={{ color: '#005552' }}>
                        {activeShelfBook.status === 'finished' ? 'Draft' : 'Review'}
                      </Text>
                    </Pressable>
                  </View>

                  <View className="flex-row items-center gap-5 pt-1">
                    {activeShelfBook.status !== 'finished' && (
                      <Pressable
                        onPress={() => void handleMarkFinished(activeShelfBook)}
                        disabled={finishingId === activeShelfBook.id}
                        className="study-focusable flex-row items-center gap-1.5"
                      >
                        {finishingId === activeShelfBook.id ? (
                          <ActivityIndicator size="small" color="#172726" />
                        ) : (
                          <>
                            <CheckCircle2 size={14} color="#172726" strokeWidth={2.2} />
                            <Text
                              style={{
                                fontFamily: 'DMSans_500Medium',
                                fontSize: 12.5,
                                color: '#172726',
                                textDecorationLine: 'underline',
                              }}
                            >
                              Finish
                            </Text>
                          </>
                        )}
                      </Pressable>
                    )}

                    <Pressable
                      onPress={() => {
                        if (isGuest) setGuestAuthPrompt('Sign in to remove books.');
                        else setBookPendingDelete(activeShelfBook);
                      }}
                      accessibilityLabel={`Delete ${activeShelfBook.title}`}
                      className="study-focusable flex-row items-center gap-1"
                    >
                      <Trash2 size={14} color="#3A4644" strokeWidth={2.1} />
                      <Text
                        style={{
                          fontFamily: 'DMSans_500Medium',
                          fontSize: 12.5,
                          color: '#2F3E3C',
                        }}
                      >
                        Delete
                      </Text>
                    </Pressable>
                  </View>
                </View>

                {/* Center Museum-Lit Projected Hardcover (2nd tap opens 5-stage page-turning overlay) */}
                <View nativeID="tour-projected-cover" className="study-cover-col">
                  <Pressable
                    onPress={() => openBookPages(activeShelfBook)}
                    accessibilityLabel={`Open ${activeShelfBook.title}`}
                    className="study-focusable"
                  >
                    <View className="study-projected-book">
                      <View className="study-projected-pages" />
                      <View
                        className="study-projected-cover"
                        style={{
                          backgroundColor: activeShelfBook.coverPalette.bg,
                          padding: activeShelfBook.coverUrl ? 0 : 20,
                          paddingLeft: activeShelfBook.coverUrl ? 0 : 24,
                          justifyContent: 'space-between',
                        }}
                      >
                        {activeShelfBook.coverUrl ? (
                          <Image
                            source={{ uri: activeShelfBook.coverUrl }}
                            style={{ width: '100%', height: '100%' }}
                            resizeMode="cover"
                          />
                        ) : (
                          <>
                            <View className="flex-row items-center justify-between">
                              <View
                                style={{
                                  width: 30,
                                  height: 2,
                                  backgroundColor: activeShelfBook.coverPalette.accent,
                                  opacity: 0.9,
                                }}
                              />
                              <Text
                                className="font-mono text-[10px]"
                                style={{
                                  color: activeShelfBook.coverPalette.text,
                                  opacity: 0.8,
                                }}
                              >
                                CH. {activeShelfBook.currentChapter}
                              </Text>
                            </View>
                            <View className="gap-1.5">
                              <Text
                                numberOfLines={4}
                                style={{
                                  color: activeShelfBook.coverPalette.text,
                                  fontFamily: 'Fraunces_500Medium',
                                  fontSize: 24,
                                  lineHeight: 28,
                                }}
                              >
                                {activeShelfBook.title}
                              </Text>
                              <Text
                                numberOfLines={1}
                                style={{
                                  color: activeShelfBook.coverPalette.text,
                                  fontFamily: 'DMSans_400Regular',
                                  fontSize: 12.5,
                                  opacity: 0.78,
                                }}
                              >
                                {activeShelfBook.author || ''}
                              </Text>
                            </View>
                            <Text
                              className="font-mono text-[10px]"
                              style={{
                                color: activeShelfBook.coverPalette.text,
                                opacity: 0.65,
                              }}
                            >
                              {activeShelfBook.thoughtCount}
                            </Text>
                          </>
                        )}
                        <View className="study-projected-sheen" />
                      </View>
                    </View>
                  </Pressable>
                </View>

                {/* Right Bigger, Richly Decorated Frosted Audio Recap Player */}
                <View nativeID="tour-audio-recap" className="study-recap-col">
                  <Pressable
                    onPress={() => {
                      setActiveBookId(activeShelfBook.id);
                      router.push('/recap-sheet');
                    }}
                    accessibilityLabel={`Play recap for ${activeShelfBook.title}`}
                    className="study-recap-card study-focusable gap-3.5"
                  >
                    <View className="flex-row items-center gap-3">
                      <View
                        style={{
                          shadowColor: '#172726',
                          shadowOpacity: 0.16,
                          shadowRadius: 10,
                          shadowOffset: { width: 3, height: 6 },
                        }}
                      >
                        <BookCover book={activeShelfBook} width={52} height={72} compact />
                      </View>
                      <View className="flex-1 min-w-0 gap-1">
                        <View className="self-start flex-row items-center gap-1 px-2 py-0.5 rounded-full bg-primary-soft">
                          <Headphones size={10} color="#004340" strokeWidth={2.2} />
                          <Text className="font-mono-bold text-[9px] text-on-primary-soft uppercase">
                            Audio Recap
                          </Text>
                        </View>
                        <Text
                          className="text-ink"
                          numberOfLines={1}
                          style={{ fontFamily: 'Fraunces_500Medium', fontSize: 16 }}
                        >
                          {activeShelfBook.shortTitle ?? activeShelfBook.title}
                        </Text>
                        <Text className="font-mono text-[10px] text-muted">
                          Ch. {activeShelfBook.currentChapter} · {activeShelfBook.thoughtCount} notes
                        </Text>
                      </View>
                    </View>

                    {/* Decorative Equalizer Waveform */}
                    <View className="flex-row items-end justify-between h-7 px-1">
                      {EQ_BARS.map((h, i) => (
                        <View
                          key={i}
                          className="study-eq-bar"
                          style={{
                            height: h,
                            opacity: i < 9 ? 0.9 : 0.34,
                            animationDelay: `${(i * 0.11).toFixed(2)}s`,
                          } as object}
                        />
                      ))}
                    </View>

                    {/* Timeline & Play Row */}
                    <View className="gap-2">
                      <View className="h-1 w-full rounded-full bg-line overflow-hidden">
                        <View
                          className="h-full rounded-full bg-primary"
                          style={{ width: '42%' }}
                        />
                      </View>
                      <View className="flex-row items-center justify-between pt-0.5">
                        <View className="flex-row items-center gap-1">
                          <RotateCcw size={12} color="#67635C" strokeWidth={2} />
                          <Text className="font-mono text-[10px] text-muted">0:22 / 0:54</Text>
                        </View>
                        <View
                          className="w-9 h-9 rounded-full items-center justify-center"
                          style={{
                            backgroundColor: '#172726',
                            shadowColor: '#172726',
                            shadowOpacity: 0.22,
                            shadowRadius: 8,
                            shadowOffset: { width: 0, height: 3 },
                          }}
                        >
                          <Play size={14} color="#FAF4EB" fill="#FAF4EB" />
                        </View>
                      </View>
                    </View>
                  </Pressable>
                </View>
              </View>
            )}

            {/* Standing Active Hardcover Spines Aligned 100% FLUSH on the Real Oak Shelf Photo */}
            <View nativeID="tour-shelf-spines" className="study-shelf-books">
              <View className="study-spines-row">
                {readingBooks.map((book, idx) => {
                  const isActive = activeShelfBook?.id === book.id;
                  const h = getSpineHeight(book, idx);
                  const w = getSpineWidth(book);
                  const { bg, accent, text } = book.coverPalette;
                  return (
                    <Pressable
                      key={book.id}
                      onPress={() => handleSpinePress(book)}
                      accessibilityLabel={`${book.title} by ${book.author}`}
                      className={`study-spine-slot study-focusable ${
                        isActive ? 'is-pulled' : ''
                      }`}
                      style={{
                        width: w,
                        height: h,
                        backgroundColor: bg,
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        paddingVertical: 8,
                      }}
                    >
                      <View
                        style={{
                          width: 4,
                          height: 4,
                          borderRadius: 999,
                          backgroundColor: accent,
                          opacity: 0.9,
                        }}
                      />

                      <Text className="shelf3d-spine-title" style={{ color: text }}>
                        {book.shortTitle ?? book.title}
                      </Text>

                      <Text
                        className="font-mono text-[8px]"
                        style={{ color: text, opacity: 0.8 }}
                      >
                        {book.currentChapter}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Dedicated Space for Book Recommendations along the Lower-Right Floor Zone */}
            {(loadingNextReads || liveNextReads.length > 0) && (
              <View className="study-nextreads-strip">
                <View className="flex-row items-center gap-1.5 shrink-0 pr-1">
                  <Sparkles size={13} color="#B84E1E" strokeWidth={2.2} />
                  <Text className="font-mono-bold text-[10px] uppercase tracking-[0.8px] text-ink">
                    Next Reads
                  </Text>
                </View>

                {loadingNextReads ? (
                  <View className="study-frosted-sheet rounded-lg px-4 py-2.5 flex-row items-center gap-2">
                    <ActivityIndicator size="small" color="#005552" />
                    <Text className="font-body text-[12px] text-ink-2">
                      Finding picks…
                    </Text>
                  </View>
                ) : (
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 10, paddingRight: 4 }}
                  >
                    {liveNextReads.map((rec) => {
                      const isAdded = Boolean(addedRecIds[rec.id]);
                      const isAdding = addingRecId === rec.id;
                      return (
                        <Pressable
                          key={rec.id}
                          onPress={() => setSelectedRecBook(rec)}
                          className="study-frosted-sheet rounded-lg px-3 py-2 flex-row items-center gap-2.5"
                          style={{ width: 224 }}
                        >
                          <BookCover book={recommendedToBookStub(rec)} width={32} height={46} compact />
                          <View className="flex-1 min-w-0 gap-0.5">
                            <Text
                              className="text-ink"
                              numberOfLines={1}
                              style={{ fontFamily: 'Fraunces_500Medium', fontSize: 13 }}
                            >
                              {rec.title}
                            </Text>
                            <Text className="font-body text-[10.5px] text-ink-2" numberOfLines={1}>
                              {rec.author}
                            </Text>
                            <Pressable
                              onPress={(e) => {
                                e.stopPropagation();
                                void handleStartRecommendedBook(rec);
                              }}
                              disabled={isAdded || isAdding}
                              className="self-start flex-row items-center gap-1 pt-0.5"
                            >
                              {isAdding ? (
                                <ActivityIndicator size="small" color="#005552" />
                              ) : isAdded ? (
                                <>
                                  <Check size={10} color="#1B5E37" />
                                  <Text className="font-label text-[10px] text-on-success-soft">
                                    Added
                                  </Text>
                                </>
                              ) : (
                                <>
                                  <Plus size={10} color="#005552" />
                                  <Text className="font-label text-[10px] text-primary">
                                    Add
                                  </Text>
                                </>
                              )}
                            </Pressable>
                          </View>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                )}
              </View>
            )}
          </>
        )}
      </View>

      {/* 2nd-Tap 5-Stage 3D Page-Turning Overlay (clicking side screen smoothly returns book to shelf!) */}
      <BookOpenOverlay
        book={openingBookId ? books.find((b) => b.id === openingBookId) ?? null : null}
        notes={openingBookId ? getNotesForBook(openingBookId) : []}
        isGuest={isGuest}
        onClose={() => setOpeningBookId(null)}
        onAddThought={async (chapter, text, isReread) => {
          if (!openingBookId) return;
          if (isReread) {
            await addRereadThought(openingBookId, chapter, text);
          } else {
            await submitIntakeTurn({
              text,
              activeBookId: openingBookId,
              speakReply: false,
            });
          }
        }}
        onOpenTalk={(b) => {
          setActiveBookId(b.id);
          router.push('/capture');
        }}
        onOpenLive={(b) => {
          setActiveBookId(b.id);
          router.push('/live');
        }}
        onOpenRecap={(b) => {
          setActiveBookId(b.id);
          router.push('/recap-sheet');
        }}
        onOpenPost={(b) => {
          setActiveBookId(b.id);
          router.push(b.status === 'finished' ? `/draft/${b.id}` : `/stage/${b.id}`);
        }}
        onRequestLogin={() => void handleRequestLogin()}
      />

      <PostCompletionRecModal
        visible={Boolean(completedModalBook)}
        completedBook={completedModalBook}
        onClose={() => setCompletedModalBook(null)}
        onStartRecommendedBook={handleStartRecommendedBook}
        onDraftReview={(book) => {
          setActiveBookId(book.id);
          router.push(`/stage/${book.id}`);
        }}
      />

      <RecommendedBookDetailModal
        book={selectedRecBook}
        visible={Boolean(selectedRecBook)}
        isAdding={selectedRecBook ? addingRecId === selectedRecBook.id : false}
        isAdded={selectedRecBook ? Boolean(addedRecIds[selectedRecBook.id]) : false}
        onClose={() => setSelectedRecBook(null)}
        onStartReading={handleStartRecommendedBook}
      />

      <ConfirmDeleteModal
        visible={Boolean(bookPendingDelete)}
        title={bookPendingDelete ? `Delete “${bookPendingDelete.title}”?` : 'Delete book?'}
        subtitle="Removes this book, its saved notes, and any drafts."
        confirmLabel="Delete"
        busy={deletingBook}
        onCancel={() => setBookPendingDelete(null)}
        onConfirm={() => void handleConfirmDeleteBook()}
      />

      {/* Add Book Modal (Signed-in users only) */}
      <Modal
        visible={newBookOpen && !isGuest}
        transparent
        animationType="fade"
        onRequestClose={() => setNewBookOpen(false)}
      >
        <View
          className="flex-1 items-center justify-center px-5"
          style={{ backgroundColor: 'rgba(23, 39, 38, 0.45)' }}
        >
          <Pressable
            className="absolute inset-0"
            onPress={() => setNewBookOpen(false)}
            accessibilityLabel="Close modal"
          />
          <View className="w-full max-w-[440px] bg-surface border border-line rounded-2xl p-6 gap-4">
            <View className="flex-row items-center justify-between">
              <Text
                className="text-ink"
                style={{ fontFamily: 'Fraunces_500Medium', fontSize: 22 }}
              >
                Add a New Book
              </Text>
              <Pressable
                onPress={() => setNewBookOpen(false)}
                accessibilityLabel="Close"
                className="study-focusable w-8 h-8 rounded-full bg-background border border-line items-center justify-center"
              >
                <X size={16} color="#172726" />
              </Pressable>
            </View>

            <View className="gap-1.5">
              <Text className="font-mono-bold text-[10px] text-muted uppercase">
                Book Title
              </Text>
              <TextInput
                value={newBookTitle}
                onChangeText={setNewBookTitle}
                placeholder="e.g. Piranesi"
                placeholderTextColor="#757069"
                autoFocus
                className="bg-background border border-line rounded-xl px-3.5 py-2.5 font-body text-body-md text-ink"
              />
            </View>

            <View className="flex-row gap-3">
              <View className="flex-1 gap-1.5">
                <Text className="font-mono-bold text-[10px] text-muted uppercase">
                  Author
                </Text>
                <TextInput
                  value={newBookAuthor}
                  onChangeText={setNewBookAuthor}
                  placeholder="Optional"
                  placeholderTextColor="#757069"
                  className="bg-background border border-line rounded-xl px-3.5 py-2.5 font-body text-body-md text-ink"
                />
              </View>
              <View style={{ width: 96 }} className="gap-1.5">
                <Text className="font-mono-bold text-[10px] text-muted uppercase">
                  Chapter
                </Text>
                <TextInput
                  value={newBookChapter}
                  onChangeText={setNewBookChapter}
                  keyboardType="number-pad"
                  placeholder="1"
                  placeholderTextColor="#757069"
                  className="bg-background border border-line rounded-xl px-3.5 py-2.5 font-body text-body-md text-ink"
                />
              </View>
            </View>

            {createBookError && (
              <View className="bg-terracotta-soft rounded-xl px-3.5 py-2.5">
                <Text className="font-body text-body-sm text-on-terracotta-soft">
                  {createBookError}
                </Text>
              </View>
            )}

            <Pressable
              onPress={() => void handleCreateBook()}
              disabled={creatingBook || !newBookTitle.trim()}
              className={`study-focusable py-3.5 rounded-xl items-center ${
                newBookTitle.trim() ? 'bg-primary' : 'bg-line'
              }`}
            >
              {creatingBook ? (
                <ActivityIndicator color="#FFFCF6" />
              ) : (
                <Text
                  className={`font-label text-label-md ${
                    newBookTitle.trim() ? 'text-on-primary' : 'text-muted'
                  }`}
                >
                  Add to Shelf
                </Text>
              )}
            </Pressable>
          </View>
        </View>
      </Modal>

      <Modal
        visible={Boolean(guestAuthPrompt)}
        transparent
        animationType="fade"
        onRequestClose={() => setGuestAuthPrompt(null)}
      >
        <View
          className="flex-1 items-center justify-center px-5"
          style={{ backgroundColor: 'rgba(23, 39, 38, 0.45)' }}
        >
          <View className="w-full max-w-[400px] bg-surface border border-line rounded-xl p-6 gap-4">
            <View className="flex-row items-center gap-2">
              <Lock size={15} color="#B84E1E" />
              <Text className="font-headline text-headline-sm text-ink">
                Sign in required
              </Text>
            </View>
            <Text className="font-body text-body-sm text-ink-2">
              {guestAuthPrompt}
            </Text>
            <View className="flex-row justify-end gap-2 pt-1">
              <Pressable
                onPress={() => setGuestAuthPrompt(null)}
                className="px-4 py-2 rounded-md bg-surface-2 border border-line"
              >
                <Text className="font-label text-label-sm text-ink">Cancel</Text>
              </Pressable>
              <Pressable
                onPress={() => void handleRequestLogin()}
                className="px-4 py-2 rounded-md bg-primary"
              >
                <Text className="font-label text-label-sm text-on-primary">Sign In</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
      <GuestWalkthrough
        isGuest={isGuest}
        ready={authReady && roomView === 'shelf' && Boolean(activeShelfBook)}
        onPrepareShelf={() => setRoomView('shelf')}
      />
    </View>
  );
}
