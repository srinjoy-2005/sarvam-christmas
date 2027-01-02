import { useRouter } from 'expo-router';
import {
  Check,
  CheckCircle2,
  HelpCircle,
  Lock,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react-native';
import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { AppShell } from '../components/AppShell';
import { MonoBadge } from '../components/Badges';
import { BookCover } from '../components/BookCover';
import { BookOpenOverlay } from '../components/BookOpenOverlay';
import { ConfirmDeleteModal } from '../components/ConfirmDeleteModal';
import { LibraryLoadingScreen } from '../components/LibraryLoadingScreen';
import { LibrarySearchLoader } from '../components/LibrarySearchLoader';
import { EditorialPress, StaggeredEntrance } from '../components/Motion';
import { PostCompletionRecModal } from '../components/PostCompletionRecModal';
import { RecommendedBookDetailModal } from '../components/RecommendedBookDetailModal';
import {
  RecommendedBook,
  recommendedToBookStub,
} from '../lib/recommendations';
import { useResponsive } from '../lib/responsive';
import { useTheiaStore } from '../lib/store';
import { Book } from '../lib/types';

type ShelfTab = 'shelf' | 'memory';

function sortByRecency(list: Book[]): Book[] {
  return [...list].sort((a, b) => {
    const ta = a.updatedAt ? new Date(a.updatedAt).getTime() : 0;
    const tb = b.updatedAt ? new Date(b.updatedAt).getTime() : 0;
    return tb - ta;
  });
}

export default function ShelfScreen() {
  const router = useRouter();
  const { width } = useResponsive();
  const colWidth = Math.max(92, Math.floor((Math.min(width, 600) - 32 - 24) / 3));
  const {
    authReady,
    isLoading,
    isGuest,
    signOut,
    books,
    traits,
    removeTrait,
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

  const [tab, setTab] = useState<ShelfTab>('shelf');
  const [openingBookId, setOpeningBookId] = useState<string | null>(null);
  const [guestTourOpen, setGuestTourOpen] = useState(false);
  const [guestTourSeen, setGuestTourSeen] = useState(false);
  const [guestAuthPrompt, setGuestAuthPrompt] = useState<string | null>(null);

  const [finishingId, setFinishingId] = useState<string | null>(null);
  const [bookPendingDelete, setBookPendingDelete] = useState<Book | null>(null);
  const [deletingBook, setDeletingBook] = useState(false);
  const [completedModalBook, setCompletedModalBook] = useState<Book | null>(null);

  const [addingRecId, setAddingRecId] = useState<string | null>(null);
  const [addedRecIds, setAddedRecIds] = useState<Record<string, boolean>>({});
  const [liveNextReads, setLiveNextReads] = useState<RecommendedBook[] | null>(null);
  const [loadingNextReads, setLoadingNextReads] = useState(true);
  const [selectedRecBook, setSelectedRecBook] = useState<RecommendedBook | null>(null);

  // Add Book modal (signed-in users only)
  const [newBookOpen, setNewBookOpen] = useState(false);
  const [newBookTitle, setNewBookTitle] = useState('');
  const [newBookAuthor, setNewBookAuthor] = useState('');
  const [newBookChapter, setNewBookChapter] = useState('1');
  const [creatingBook, setCreatingBook] = useState(false);
  const [createBookError, setCreateBookError] = useState<string | null>(null);

  useEffect(() => {
    if (isGuest && !guestTourSeen) {
      setGuestTourSeen(true);
      setGuestTourOpen(true);
    }
  }, [isGuest, guestTourSeen]);

  const currentlyReading = useMemo(
    () => sortByRecency(books.filter((b) => b.status === 'reading')),
    [books]
  );
  const finishedBooks = useMemo(
    () => sortByRecency(books.filter((b) => b.status === 'finished')),
    [books]
  );
  const latestFinished = finishedBooks[0] ?? null;

  useEffect(() => {
    let cancelled = false;
    setLoadingNextReads(true);
    setLiveNextReads(null);
    void fetchNextRecommendations({
      completedBook: latestFinished ?? null,
      genres: preferredGenres,
      limit: 4,
    })
      .then((res) => {
        if (!cancelled) setLiveNextReads(res.items);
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
  }, [latestFinished, preferredGenres, fetchNextRecommendations]);

  const nextReads = loadingNextReads ? [] : (liveNextReads ?? []);

  const handleOpenBook = (book: Book) => {
    touchBookRecency(book.id);
    setOpeningBookId(book.id);
  };

  const handleRequestLogin = async () => {
    setGuestAuthPrompt(null);
    await signOut();
    router.replace('/');
  };

  const handleConfirmDeleteBook = async () => {
    if (!bookPendingDelete || deletingBook) return;
    setDeletingBook(true);
    try {
      await deleteBook(bookPendingDelete.id);
      setBookPendingDelete(null);
    } catch {
      // Error surfaced via store.error
    } finally {
      setDeletingBook(false);
    }
  };

  const handleMarkFinished = async (book: Book) => {
    if (finishingId) return;
    setFinishingId(book.id);
    try {
      await updateBook(book.id, { status: 'finished' });
      setCompletedModalBook({ ...book, status: 'finished' });
    } finally {
      setFinishingId(null);
    }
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
    } catch (err) {
      setCreateBookError(err instanceof Error ? err.message : 'Could not add book');
    } finally {
      setCreatingBook(false);
    }
  };

  if (!authReady || (isLoading && books.length === 0 && !isGuest)) {
    return <LibraryLoadingScreen label="Arranging your books on the shelf…" />;
  }

  return (
    <AppShell activeTab="shelf">
      <ScrollView
        className="flex-1"
        contentContainerClassName="px-gutter-lg py-gutter-md gap-gutter-lg pb-gutter-xl"
        showsVerticalScrollIndicator={false}
      >
        {/* Guest Mode Banner */}
        {isGuest && (
          <View
            className="rounded-xl p-3.5 border gap-2.5"
            style={{
              backgroundColor: '#FBF1D6',
              borderColor: 'rgba(222, 173, 85, 0.65)',
            }}
          >
            <View className="flex-row items-center justify-between gap-2">
              <View className="px-2.5 py-0.5 rounded-full" style={{ backgroundColor: '#DEAD55' }}>
                <Text className="font-mono-bold text-[9.5px] text-ink uppercase">
                  Guest Mode
                </Text>
              </View>
              <View className="flex-row items-center gap-2">
                <Pressable
                  onPress={() => setGuestTourOpen(true)}
                  className="flex-row items-center gap-1 px-2.5 py-1 rounded-full bg-surface border border-line"
                >
                  <HelpCircle size={12} color="#172726" />
                  <Text className="font-label text-[11px] text-ink">How It Works</Text>
                </Pressable>
                <Pressable
                  onPress={() => void handleRequestLogin()}
                  className="px-3 py-1 rounded-full bg-primary"
                >
                  <Text className="font-label text-[11px] text-on-primary">Sign In</Text>
                </Pressable>
              </View>
            </View>
            <Text className="font-body text-[12px] text-ink">
              Pre-loaded classics with sample thoughts · Try Classic Mic &amp; Post drafts!
            </Text>
          </View>
        )}

        {/* Top Header Row */}
        <View className="flex-row items-center justify-between gap-3">
          <View className="gap-0.5 flex-1 min-w-0">
            <Text className="font-headline text-headline-md text-ink" numberOfLines={1}>
              One Shelf for Every Book.
            </Text>
            <Text className="font-body text-body-sm text-ink-2">
              Tap any book to open it and turn straight to your chapter.
            </Text>
          </View>

          {!isGuest && (
            <EditorialPress
              onPress={() => {
                setCreateBookError(null);
                setNewBookOpen(true);
              }}
              accessibilityLabel="Add a new book"
              className="flex-row items-center gap-1.5 px-3.5 py-2 rounded-full bg-primary shrink-0"
            >
              <Plus size={14} color="#FFFCF6" strokeWidth={2.5} />
              <Text className="font-label text-[12px] text-on-primary">Add Book</Text>
            </EditorialPress>
          )}
        </View>

        {/* Minimal Underline Tab Strip */}
        <View className="flex-row items-center gap-6 border-b border-line pb-2.5">
          {(
            [
              { key: 'shelf', label: `My Shelf (${books.length})` },
              { key: 'memory', label: `Memory (${traits.length})` },
            ] as const
          ).map((t) => {
            const active = tab === t.key;
            return (
              <Pressable key={t.key} onPress={() => setTab(t.key)}>
                <Text
                  className={`font-mono text-[11px] uppercase tracking-[0.8px] ${
                    active ? 'text-ink underline' : 'text-muted'
                  }`}
                >
                  {t.label}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {tab === 'shelf' ? (
          <StaggeredEntrance key="shelf-tab" offsetY={10} className="gap-gutter-lg">
            {/* Currently Reading */}
            <View className="gap-gutter-md">
              <Text className="font-headline text-headline-sm text-ink">
                Currently Reading ({currentlyReading.length})
              </Text>

              {currentlyReading.length > 0 ? (
                <View className="gap-gutter-md">
                  {currentlyReading.map((book) => {
                    const isFinishing = finishingId === book.id;
                    return (
                      <EditorialPress
                        key={book.id}
                        onPress={() => handleOpenBook(book)}
                        className="bg-surface border border-line rounded-2xl p-gutter-md gap-gutter-md"
                      >
                        <View className="flex-row items-center gap-gutter-md">
                          <BookCover book={book} width={52} height={74} />
                          <View className="flex-1 min-w-0 gap-1">
                            <View className="flex-row items-center gap-gutter-sm flex-wrap">
                              <Text
                                className="font-headline text-title-md text-ink"
                                style={{ flexShrink: 1 }}
                                numberOfLines={2}
                              >
                                {book.title}
                              </Text>
                              <MonoBadge label={`CH. ${book.currentChapter}`} />
                            </View>
                            <Text className="font-body text-body-sm text-ink-2" numberOfLines={1}>
                              {book.author || 'Author pending'} · {book.thoughtCount} thoughts
                            </Text>
                          </View>
                        </View>

                        <View className="flex-row items-center gap-2 pt-2 border-t border-line">
                          <Pressable
                            onPress={() => handleOpenBook(book)}
                            className="flex-1 min-w-0 py-2 rounded-xl bg-primary-soft items-center active:opacity-80"
                          >
                            <Text className="font-label text-label-sm text-on-primary-soft">
                              Open Book
                            </Text>
                          </Pressable>

                          <Pressable
                            onPress={() => void handleMarkFinished(book)}
                            disabled={isFinishing}
                            className="flex-row items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-background border border-secondary/70 shrink-0"
                          >
                            {isFinishing ? (
                              <ActivityIndicator size="small" color="#172726" />
                            ) : (
                              <>
                                <CheckCircle2 size={13} color="#172726" strokeWidth={2} />
                                <Text className="font-label text-label-sm text-ink">
                                  Finish
                                </Text>
                              </>
                            )}
                          </Pressable>

                          <Pressable
                            onPress={() => {
                              if (isGuest) {
                                setGuestAuthPrompt('Sign in to remove books from your shelf.');
                              } else {
                                setBookPendingDelete(book);
                              }
                            }}
                            accessibilityLabel={`Delete ${book.title}`}
                            hitSlop={6}
                            className="w-9 h-9 rounded-xl bg-background border border-line items-center justify-center shrink-0"
                          >
                            {isGuest ? (
                              <Lock size={13} color="#8D867C" strokeWidth={2} />
                            ) : (
                              <Trash2 size={14} color="#8D867C" strokeWidth={2} />
                            )}
                          </Pressable>
                        </View>
                      </EditorialPress>
                    );
                  })}
                </View>
              ) : (
                <View className="bg-surface border border-line rounded-xl p-gutter-lg items-center gap-3">
                  <Text className="font-body text-body-sm text-ink-2 text-center">
                    No books currently in progress.
                  </Text>
                  {!isGuest && (
                    <Pressable
                      onPress={() => {
                        setCreateBookError(null);
                        setNewBookOpen(true);
                      }}
                      className="px-4 py-2 rounded-full bg-primary"
                    >
                      <Text className="font-label text-label-sm text-on-primary">
                        + Add Your First Book
                      </Text>
                    </Pressable>
                  )}
                </View>
              )}
            </View>

            {/* Finished & Reviewed */}
            {finishedBooks.length > 0 && (
              <View className="gap-gutter-md">
                <Text className="font-headline text-headline-sm text-ink">
                  Finished ({finishedBooks.length})
                </Text>

                <View className="flex-row flex-wrap gap-gutter-md">
                  {finishedBooks.map((book) => (
                    <View
                      key={book.id}
                      style={{ width: colWidth }}
                      className="gap-gutter-xs"
                    >
                      <EditorialPress
                        onPress={() => handleOpenBook(book)}
                        className="gap-gutter-xs"
                      >
                        <BookCover
                          book={book}
                          width={colWidth}
                          height={Math.round(colWidth * 1.35)}
                          showPostedDot
                        />
                        <Text className="font-title text-body-sm text-ink" numberOfLines={2}>
                          {book.shortTitle ?? book.title}
                        </Text>
                        <Text className="font-label text-[11px] text-ink-2" numberOfLines={1}>
                          {book.author}
                        </Text>
                      </EditorialPress>
                      <View className="flex-row items-center justify-between gap-1">
                        {book.rating != null ? (
                          <Text className="font-mono-bold text-[10.5px] text-ink flex-1 min-w-0" numberOfLines={1}>
                            ★ {book.rating.toFixed(1)}
                          </Text>
                        ) : (
                          <Text className="font-mono text-[10px] text-muted flex-1 min-w-0">
                            Unrated
                          </Text>
                        )}
                        <Pressable
                          onPress={() => {
                            if (isGuest) {
                              setGuestAuthPrompt('Sign in to remove books from your shelf.');
                            } else {
                              setBookPendingDelete(book);
                            }
                          }}
                          accessibilityLabel={`Delete ${book.title}`}
                          hitSlop={6}
                          className="p-1 rounded-full shrink-0"
                        >
                          {isGuest ? (
                            <Lock size={11} color="#8D867C" strokeWidth={2} />
                          ) : (
                            <Trash2 size={12} color="#8D867C" strokeWidth={2} />
                          )}
                        </Pressable>
                      </View>
                    </View>
                  ))}
                </View>
              </View>
            )}

            {/* Next Reads / Recommendations (with Native Library Shelf Search Loader!) */}
            {(loadingNextReads || nextReads.length > 0) && (
              <View className="gap-gutter-md pt-3 border-t border-line">
                <View className="flex-row items-center gap-1.5">
                  <Sparkles size={14} color="#B84E1E" />
                  <Text className="font-headline text-headline-sm text-ink">
                    {latestFinished
                      ? `Next Reads · Because you finished ${latestFinished.shortTitle ?? latestFinished.title}`
                      : 'Recommended for You'}
                  </Text>
                </View>

                {loadingNextReads ? (
                  <LibrarySearchLoader />
                ) : (
                  <View className="gap-gutter-md">
                    {nextReads.map((rec) => {
                      const isAdded = Boolean(addedRecIds[rec.id]);
                      const isAdding = addingRecId === rec.id;
                      return (
                        <EditorialPress
                          key={rec.id}
                          onPress={() => setSelectedRecBook(rec)}
                          className="bg-surface border border-line rounded-xl p-3.5 flex-row gap-3 items-start"
                        >
                          <BookCover
                            book={recommendedToBookStub(rec)}
                            width={48}
                            height={68}
                          />
                          <View className="flex-1 min-w-0 gap-1">
                            <Text className="font-headline text-title-md text-ink" numberOfLines={1}>
                              {rec.title}
                            </Text>
                            <Text className="font-body text-[12px] text-ink-2" numberOfLines={1}>
                              {rec.author}
                            </Text>
                            <Text className="font-body text-[11px] leading-[16px] text-muted" numberOfLines={2}>
                              {rec.reason}
                            </Text>
                            <View className="pt-1 flex-row items-center justify-between gap-2">
                              <Pressable
                                onPress={(e) => {
                                  e.stopPropagation();
                                  void handleStartRecommendedBook(rec);
                                }}
                                disabled={isAdded || isAdding}
                                className={`flex-row items-center gap-1 px-2.5 py-1 rounded-md border ${
                                  isAdded
                                    ? 'bg-success-soft border-success/30'
                                    : 'bg-background border-line'
                                }`}
                              >
                                {isAdding ? (
                                  <ActivityIndicator size="small" color="#005552" />
                                ) : isAdded ? (
                                  <>
                                    <Check size={11} color="#1B5E37" strokeWidth={2.6} />
                                    <Text className="font-label text-[11px] text-on-success-soft">
                                      Added
                                    </Text>
                                  </>
                                ) : (
                                  <>
                                    <Plus size={11} color="#005552" strokeWidth={2.4} />
                                    <Text className="font-label text-[11px] text-primary">
                                      Start Reading
                                    </Text>
                                  </>
                                )}
                              </Pressable>
                              <Text className="font-mono text-[10px] text-primary">
                                Details →
                              </Text>
                            </View>
                          </View>
                        </EditorialPress>
                      );
                    })}
                  </View>
                )}
              </View>
            )}
          </StaggeredEntrance>
        ) : (
          <StaggeredEntrance key="memory-tab" offsetY={10}>
            <View className="bg-surface border border-line rounded-2xl p-gutter-lg gap-gutter-md">
              <View className="gap-gutter-xs">
                <Text className="font-headline text-headline-sm text-ink">
                  Your Cross-Book Taste Profile
                </Text>
                <Text className="font-body text-body-sm text-ink-2">
                  Used only for tone—never adds facts to reviews.
                </Text>
              </View>

              <View className="flex-row flex-wrap gap-gutter-sm">
                {traits.map((t, idx) => {
                  const primaryChip = idx === 0;
                  return (
                    <View
                      key={t.id}
                      style={{ maxWidth: '100%' }}
                      className={`flex-row items-center gap-gutter-xs px-gutter-md py-1.5 rounded-full ${
                        primaryChip ? 'bg-inverse' : 'bg-surface-2 border border-line'
                      }`}
                    >
                      <Text
                        style={{ flexShrink: 1 }}
                        className={`font-label text-label-md ${
                          primaryChip ? 'text-on-inverse' : 'text-ink'
                        }`}
                      >
                        {t.trait}
                      </Text>
                      <Pressable
                        onPress={() => void removeTrait(t.id)}
                        accessibilityLabel={`Remove ${t.trait}`}
                        hitSlop={6}
                        className="shrink-0"
                      >
                        <X
                          size={13}
                          color={primaryChip ? '#FFFDF9' : '#67635C'}
                          strokeWidth={2.2}
                        />
                      </Pressable>
                    </View>
                  );
                })}
                {traits.length === 0 && (
                  <Text className="font-body text-body-sm text-muted">
                    No cross-book taste traits learned yet.
                  </Text>
                )}
              </View>
            </View>
          </StaggeredEntrance>
        )}
      </ScrollView>

      {/* Native Reanimated 4 3D Book-Opening & Page-Turning Modal */}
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

      {/* Add Book Modal (Signed-in users only) */}
      <Modal
        visible={newBookOpen && !isGuest}
        transparent
        animationType="slide"
        onRequestClose={() => setNewBookOpen(false)}
      >
        <View className="flex-1 justify-end" style={{ backgroundColor: 'rgba(23, 39, 38, 0.54)' }}>
          <Pressable className="flex-1" onPress={() => setNewBookOpen(false)} />
          <View className="bg-surface border-t border-line rounded-t-2xl p-6 gap-4">
            <View className="flex-row items-center justify-between">
              <Text className="font-headline text-headline-sm text-ink">Add a New Book</Text>
              <Pressable
                onPress={() => setNewBookOpen(false)}
                className="w-8 h-8 rounded-full bg-background border border-line items-center justify-center"
              >
                <X size={16} color="#172726" />
              </Pressable>
            </View>

            <View className="gap-1.5">
              <Text className="font-mono-bold text-[10px] text-muted uppercase">Book Title</Text>
              <TextInput
                value={newBookTitle}
                onChangeText={setNewBookTitle}
                placeholder="e.g. Piranesi"
                placeholderTextColor="#757069"
                className="bg-background border border-line rounded-xl px-3.5 py-2.5 font-body text-body-md text-ink"
              />
            </View>

            <View className="flex-row gap-3">
              <View className="flex-1 gap-1.5">
                <Text className="font-mono-bold text-[10px] text-muted uppercase">Author</Text>
                <TextInput
                  value={newBookAuthor}
                  onChangeText={setNewBookAuthor}
                  placeholder="Optional"
                  placeholderTextColor="#757069"
                  className="bg-background border border-line rounded-xl px-3.5 py-2.5 font-body text-body-md text-ink"
                />
              </View>
              <View style={{ width: 92 }} className="gap-1.5">
                <Text className="font-mono-bold text-[10px] text-muted uppercase">Chapter</Text>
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
              className={`py-3.5 rounded-xl items-center ${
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

      {/* Guest How It Works Modal */}
      <Modal
        visible={guestTourOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setGuestTourOpen(false)}
      >
        <View
          className="flex-1 items-center justify-center px-5"
          style={{ backgroundColor: 'rgba(23, 39, 38, 0.54)' }}
        >
          <View className="w-full max-w-[460px] bg-surface border border-line rounded-2xl p-6 gap-3.5">
            <View className="self-start px-2.5 py-1 rounded-full" style={{ backgroundColor: '#DEAD55' }}>
              <Text className="font-mono-bold text-[10px] text-ink uppercase">
                Guest Mode · How It Works
              </Text>
            </View>
            <Text className="font-headline text-headline-sm text-ink">
              Explore Theia with classic books
            </Text>
            <Text className="font-body text-body-sm text-ink-2 leading-[20px]">
              Tap any classic to watch it open and flip to your chapter (or the final page on Finished classics). Log thoughts with the Classic Mic or try Post / Draft reviews!
            </Text>
            <Pressable
              onPress={() => setGuestTourOpen(false)}
              className="py-3 rounded-xl bg-primary items-center mt-1"
            >
              <Text className="font-label text-label-md text-on-primary">
                Start Exploring →
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Guest Login Required Modal */}
      <Modal
        visible={Boolean(guestAuthPrompt)}
        transparent
        animationType="fade"
        onRequestClose={() => setGuestAuthPrompt(null)}
      >
        <View
          className="flex-1 items-center justify-center px-5"
          style={{ backgroundColor: 'rgba(23, 39, 38, 0.54)' }}
        >
          <View className="w-full max-w-[400px] bg-surface border border-line rounded-2xl p-6 gap-4">
            <View className="flex-row items-center gap-2">
              <Lock size={16} color="#B84E1E" />
              <Text className="font-headline text-headline-sm text-ink">
                Sign in required
              </Text>
            </View>
            <Text className="font-body text-body-md text-ink-2">
              {guestAuthPrompt}
            </Text>
            <View className="flex-row justify-end gap-2">
              <Pressable
                onPress={() => setGuestAuthPrompt(null)}
                className="px-4 py-2 rounded-lg bg-surface-2 border border-line"
              >
                <Text className="font-label text-label-sm text-ink">Keep Exploring</Text>
              </Pressable>
              <Pressable
                onPress={() => void handleRequestLogin()}
                className="px-4 py-2 rounded-lg bg-primary"
              >
                <Text className="font-label text-label-sm text-on-primary">Sign In</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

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
        confirmLabel="Delete Book"
        busy={deletingBook}
        onCancel={() => setBookPendingDelete(null)}
        onConfirm={() => void handleConfirmDeleteBook()}
      />
    </AppShell>
  );
}
