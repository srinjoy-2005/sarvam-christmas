import { Lock, Mic, RefreshCw, Sparkles, X } from 'lucide-react-native';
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
import Animated, {
  Easing,
  ReduceMotion,
  interpolate,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming,
} from 'react-native-reanimated';
import { Book, BookMemoryNote } from '../lib/types';
import { BookCover } from './BookCover';

export interface BookOpenOverlayProps {
  book: Book | null;
  notes: BookMemoryNote[];
  isGuest: boolean;
  onClose: () => void;
  onAddThought: (chapter: number, text: string, isReread: boolean) => Promise<void>;
  onOpenTalk: (book: Book) => void;
  onOpenLive: (book: Book) => void;
  onOpenRecap: (book: Book) => void;
  onOpenPost: (book: Book) => void;
  onRequestLogin: () => void;
}

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
const EASE_PAGE = Easing.bezier(0.32, 0.08, 0.24, 1);

function TurningLeaf({
  index,
  chapterLabel,
  bookTitle,
  isDone,
  delayMs,
  replayKey,
  reduced,
}: {
  index: number;
  chapterLabel: string;
  bookTitle: string;
  isDone: boolean;
  delayMs: number;
  replayKey: number;
  reduced: boolean;
}) {
  const progress = useSharedValue(0);

  useEffect(() => {
    progress.set(0);
    if (reduced) {
      progress.set(1);
      return;
    }
    progress.set(
      withDelay(
        delayMs,
        withTiming(1, {
          duration: 520,
          easing: EASE_PAGE,
          reduceMotion: ReduceMotion.System,
        })
      )
    );
  }, [delayMs, progress, reduced, replayKey]);

  const leafStyle = useAnimatedStyle(() => {
    const rotY = interpolate(progress.get(), [0, 1], [0, -166]);
    const liftY = interpolate(progress.get(), [0, 0.45, 1], [0, -6, 0]);
    const opacity = interpolate(progress.get(), [0, 0.85, 1], [1, 0.94, 0]);
    return {
      opacity,
      transform: [
        { perspective: 1100 },
        { translateY: liftY },
        { rotateY: `${rotY}deg` },
      ],
    };
  });

  const shadowStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.get(), [0, 0.45, 1], [0, 0.32, 0]),
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[
        leafStyle,
        {
          position: 'absolute',
          top: 8,
          bottom: 8,
          left: 4,
          right: 6,
          backgroundColor: '#FFFDF9',
          borderRadius: 6,
          borderWidth: 1,
          borderColor: '#DFD7C8',
          padding: 18,
          justifyContent: 'space-between',
          transformOrigin: 'left center',
          zIndex: 30 - index,
        },
      ]}
    >
      <View className="flex-row justify-between">
        <Text className="font-mono text-[9px] text-muted uppercase" numberOfLines={1}>
          {bookTitle}
        </Text>
        <Text className="font-mono text-[9px] text-muted">{chapterLabel}</Text>
      </View>
      <View className="items-center gap-2">
        <Text className="font-headline text-[22px] text-ink text-center">
          {chapterLabel}
        </Text>
        <View style={{ width: 32, height: 1.5, backgroundColor: '#DEAD55' }} />
        <View className="w-full gap-2 opacity-25 mt-2">
          <View className="h-1.5 rounded-full bg-muted w-11/12" />
          <View className="h-1.5 rounded-full bg-muted w-full" />
          <View className="h-1.5 rounded-full bg-muted w-9/12" />
        </View>
      </View>
      <Text className="font-mono text-[8.5px] text-muted">
        {isDone ? 'TURNING TO END →' : 'TURNING PAGE →'}
      </Text>
      <Animated.View
        style={[
          shadowStyle,
          {
            position: 'absolute',
            inset: 0,
            backgroundColor: '#172726',
            borderRadius: 6,
          },
        ]}
      />
    </Animated.View>
  );
}

/**
 * Native iOS / Android Reanimated 4 3D Book-Opening & Page-Turning Modal:
 * Runs 100% on the UI thread via SharedValues, supports Reduced Motion,
 * stops cleanly at Chapter N (active) or Final Page + Reread (finished).
 */
export function BookOpenOverlay({
  book,
  notes,
  isGuest,
  onClose,
  onAddThought,
  onOpenTalk,
  onOpenLive,
  onOpenRecap,
  onOpenPost,
  onRequestLogin,
}: BookOpenOverlayProps) {
  const reduced = useReducedMotion();
  const [showReader, setShowReader] = useState(false);
  const [statusText, setStatusText] = useState('');
  const [replayKey, setReplayKey] = useState(0);

  const [rereadMode, setRereadMode] = useState(false);
  const [selectedChapter, setSelectedChapter] = useState(1);
  const [newThought, setNewThought] = useState('');
  const [savingThought, setSavingThought] = useState(false);

  const bookScale = useSharedValue(0.86);
  const bookTranslateY = useSharedValue(44);
  const bookOpacity = useSharedValue(0);
  const coverRot = useSharedValue(0);
  const readerOpacity = useSharedValue(0);
  const readerScale = useSharedValue(0.94);

  const isDone = book?.status === 'finished';
  const leafCount = isDone ? 6 : 5;

  const leafLabels = useMemo(() => {
    if (!book) return [];
    const maxCh = Math.max(1, book.currentChapter);
    return Array.from({ length: leafCount }, (_, idx) => {
      if (idx === 0) return book.shortTitle ?? book.title;
      if (isDone && idx === leafCount - 1) return 'Epilogue';
      const target = isDone ? maxCh : Math.max(1, maxCh - 1);
      const ch = Math.max(1, Math.min(target, Math.round(1 + (idx / (leafCount - 1)) * Math.max(0, target - 1))));
      return `Chapter ${ch}`;
    });
  }, [book, isDone, leafCount]);

  useEffect(() => {
    if (!book) return;
    setSelectedChapter(Math.max(1, book.currentChapter));
    setRereadMode(false);
    setNewThought('');
  }, [book]);

  useEffect(() => {
    if (!book) return;

    setShowReader(false);
    readerOpacity.set(0);
    readerScale.set(0.94);

    if (reduced) {
      bookOpacity.set(1);
      bookScale.set(1);
      bookTranslateY.set(0);
      coverRot.set(-165);
      setStatusText('');
      setShowReader(true);
      readerOpacity.set(withTiming(1, { duration: 180 }));
      readerScale.set(1);
      return;
    }

    bookOpacity.set(0);
    bookScale.set(0.86);
    bookTranslateY.set(44);
    coverRot.set(0);
    setStatusText(`Pulling “${book.shortTitle ?? book.title}” off the shelf…`);

    // Stage 1: Pull off shelf
    bookOpacity.set(withTiming(1, { duration: 240, easing: EASE_OUT }));
    bookScale.set(withTiming(1, { duration: 400, easing: EASE_OUT }));
    bookTranslateY.set(withTiming(0, { duration: 400, easing: EASE_OUT }));

    // Stage 2: Hardcover swings open
    coverRot.set(
      withDelay(380, withTiming(-166, { duration: 520, easing: EASE_PAGE }))
    );

    const timers: ReturnType<typeof setTimeout>[] = [];
    timers.push(setTimeout(() => setStatusText('Opening hardcover…'), 380));
    timers.push(
      setTimeout(
        () =>
          setStatusText(
            isDone
              ? 'Turning pages to the Final Page…'
              : `Turning pages to Chapter ${book.currentChapter}…`
          ),
        760
      )
    );

    const staggerMs = 150;
    const afterLeaves = 780 + (leafCount - 1) * staggerMs + 520 + 260;

    // Stage 4: Subtle zoom toward screen
    timers.push(
      setTimeout(() => {
        setStatusText(
          isDone
            ? 'Final Page opening…'
            : `Chapter ${book.currentChapter} opening…`
        );
        bookScale.set(withTiming(1.08, { duration: 320, easing: EASE_OUT }));
      }, afterLeaves)
    );

    // Stage 5: Reveal Thoughts Intro / Reread modal
    timers.push(
      setTimeout(() => {
        setStatusText('');
        setShowReader(true);
        readerOpacity.set(withTiming(1, { duration: 260, easing: EASE_OUT }));
        readerScale.set(withTiming(1, { duration: 280, easing: EASE_OUT }));
      }, afterLeaves + 340)
    );

    return () => {
      timers.forEach(clearTimeout);
    };
  }, [
    book,
    bookOpacity,
    bookScale,
    bookTranslateY,
    coverRot,
    isDone,
    leafCount,
    readerOpacity,
    readerScale,
    reduced,
    replayKey,
  ]);

  const bookAnimStyle = useAnimatedStyle(() => ({
    opacity: bookOpacity.get(),
    transform: [
      { translateY: bookTranslateY.get() },
      { scale: bookScale.get() },
    ],
  }));

  const coverAnimStyle = useAnimatedStyle(() => ({
    opacity: interpolate(coverRot.get(), [0, -135, -166], [1, 0.85, 0]),
    transform: [
      { perspective: 1200 },
      { rotateY: `${coverRot.get()}deg` },
    ],
  }));

  const readerAnimStyle = useAnimatedStyle(() => ({
    opacity: readerOpacity.get(),
    transform: [{ scale: readerScale.get() }],
  }));

  if (!book) return null;

  const maxChapter = Math.max(1, book.currentChapter);

  const handleSaveThought = async () => {
    const trimmed = newThought.trim();
    if (!trimmed || savingThought) return;
    setSavingThought(true);
    try {
      await onAddThought(isDone ? selectedChapter : book.currentChapter, trimmed, isDone);
      setNewThought('');
    } finally {
      setSavingThought(false);
    }
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View
        className="flex-1 items-center justify-center px-4"
        style={{ backgroundColor: 'rgba(23, 39, 38, 0.62)' }}
      >
        {/* Status Pill */}
        {Boolean(statusText) && !showReader && (
          <View
            className="absolute top-14 px-4 py-2 rounded-full flex-row items-center gap-2"
            style={{ backgroundColor: 'rgba(23, 39, 38, 0.92)' }}
          >
            <View className="w-2 h-2 rounded-full bg-secondary" />
            <Text className="font-mono text-[11px] text-on-inverse">
              {statusText}
            </Text>
          </View>
        )}

        {/* Stages 1-4: 3D Physical Book Turning Stage */}
        {!showReader && (
          <Animated.View
            style={[
              bookAnimStyle,
              {
                width: 244,
                height: 344,
                position: 'relative',
              },
            ]}
          >
            {/* Back hardcover board */}
            <View
              style={{
                position: 'absolute',
                inset: 0,
                borderRadius: 10,
                backgroundColor: book.coverPalette.bg,
                shadowColor: '#000',
                shadowOpacity: 0.35,
                shadowRadius: 24,
                shadowOffset: { width: 0, height: 14 },
                elevation: 10,
              }}
            />

            {/* Target Right Page (Chapter N or Final Page) */}
            <View
              style={{
                position: 'absolute',
                top: 8,
                bottom: 8,
                left: 4,
                right: 6,
                backgroundColor: '#FFFDF9',
                borderRadius: 6,
                borderWidth: 1,
                borderColor: '#DFD7C8',
                padding: 18,
                justifyContent: 'space-between',
              }}
            >
              <View className="flex-row justify-between">
                <Text className="font-mono text-[9px] text-muted uppercase" numberOfLines={1}>
                  {book.shortTitle ?? book.title}
                </Text>
                <Text className="font-mono text-[9px] text-muted">
                  {isDone ? 'FINAL PAGE' : `CH. ${book.currentChapter}`}
                </Text>
              </View>

              <View className="items-center gap-2">
                <Text
                  className={`font-mono-bold text-[9px] tracking-[1.4px] uppercase ${
                    isDone ? 'text-terracotta' : 'text-primary'
                  }`}
                >
                  {isDone ? '— FINIS —' : 'STOPPED AT YOUR PLACE'}
                </Text>
                <Text className="font-headline text-[28px] text-ink text-center">
                  {isDone ? 'Completed' : `Chapter ${book.currentChapter}`}
                </Text>
                <View style={{ width: 36, height: 1.5, backgroundColor: '#DEAD55' }} />
                {isDone && book.rating ? (
                  <View
                    className="w-20 h-20 rounded-full items-center justify-center border-2 mt-1"
                    style={{ borderColor: '#DEAD55', backgroundColor: '#FDF7E7' }}
                  >
                    <Text className="font-headline text-[19px] text-ink">
                      ★ {book.rating.toFixed(1)}
                    </Text>
                    <Text className="font-mono text-[8px] text-ink-2">OUT OF 5</Text>
                  </View>
                ) : (
                  <Text className="font-headline-italic text-[13px] text-ink-2 text-center">
                    Opening…
                  </Text>
                )}
              </View>

              <View className="flex-row justify-between">
                <Text className="font-mono text-[8.5px] text-muted">
                  {isDone ? 'FINAL' : `CH. ${book.currentChapter}`}
                </Text>
                <Text className="font-mono text-[8.5px] text-muted">
                  {notes.length} NOTES
                </Text>
              </View>
            </View>

            {/* Staggered UI-thread Turning Paper Leaves */}
            {leafLabels.map((label, idx) => (
              <TurningLeaf
                key={`${book.id}-${replayKey}-${idx}`}
                index={idx}
                chapterLabel={label}
                bookTitle={book.shortTitle ?? book.title}
                isDone={isDone}
                delayMs={780 + idx * 150}
                replayKey={replayKey}
                reduced={reduced}
              />
            ))}

            {/* Swinging Front Hardcover (Real Book Cover) */}
            <Animated.View
              pointerEvents="none"
              style={[
                coverAnimStyle,
                {
                  position: 'absolute',
                  inset: 0,
                  borderRadius: 10,
                  overflow: 'hidden',
                  transformOrigin: 'left center',
                  zIndex: 50,
                },
              ]}
            >
              <BookCover book={book} width={244} height={344} />
            </Animated.View>
          </Animated.View>
        )}

        {/* Stage 5: Thoughts Intro & Reread Sheet */}
        {showReader && (
          <Animated.View
            style={[
              readerAnimStyle,
              {
                width: '100%',
                maxWidth: 540,
                maxHeight: '86%',
              },
            ]}
            className="bg-surface border border-line rounded-2xl overflow-hidden"
          >
            {/* Header */}
            <View className="p-4 border-b border-line bg-background flex-row items-start justify-between gap-3">
              <View className="flex-row gap-3 flex-1 min-w-0">
                <BookCover book={book} width={48} height={68} />
                <View className="flex-1 min-w-0 gap-1">
                  <View className="flex-row flex-wrap gap-1.5">
                    <View
                      className={`px-2 py-0.5 rounded-full ${
                        isDone ? 'bg-success-soft' : 'bg-primary-soft'
                      }`}
                    >
                      <Text
                        className={`font-mono-bold text-[9px] uppercase ${
                          isDone ? 'text-on-success-soft' : 'text-on-primary-soft'
                        }`}
                      >
                        {isDone ? '✓ Completed · Final Page' : `Chapter ${book.currentChapter}`}
                      </Text>
                    </View>
                    {isDone && book.rating ? (
                      <View
                        className="px-2 py-0.5 rounded-full"
                        style={{ backgroundColor: '#FBF1D6' }}
                      >
                        <Text className="font-mono-bold text-[9px] text-ink">
                          ★ {book.rating.toFixed(1)} / 5
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <Text className="font-headline text-title-lg text-ink" numberOfLines={2}>
                    {book.title}
                  </Text>
                  <Text className="font-body text-[12px] text-ink-2" numberOfLines={1}>
                    {book.author}
                  </Text>
                </View>
              </View>

              <View className="flex-row items-center gap-1.5 shrink-0">
                <Pressable
                  onPress={() => setReplayKey((k) => k + 1)}
                  accessibilityLabel="Replay book opening animation"
                  className="w-8 h-8 rounded-full bg-surface border border-line items-center justify-center"
                >
                  <RefreshCw size={14} color="#172726" />
                </Pressable>
                <Pressable
                  onPress={onClose}
                  accessibilityLabel="Close book"
                  className="w-8 h-8 rounded-full bg-surface border border-line items-center justify-center"
                >
                  <X size={15} color="#172726" />
                </Pressable>
              </View>
            </View>

            <ScrollView
              contentContainerClassName="p-4 gap-4"
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              {/* Action Buttons */}
              <View className="flex-row flex-wrap gap-2">
                <Pressable
                  onPress={() => {
                    onClose();
                    onOpenTalk(book);
                  }}
                  className="flex-row items-center gap-1.5 px-3.5 py-2 rounded-xl bg-terracotta active:opacity-85"
                >
                  <Mic size={14} color="#FFFFFF" />
                  <Text className="font-label text-[12px] text-on-terracotta">
                    Talk
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    onClose();
                    onOpenPost(book);
                  }}
                  className="flex-row items-center gap-1.5 px-3.5 py-2 rounded-xl bg-primary active:opacity-85"
                >
                  <Sparkles size={13} color="#FFFCF6" />
                  <Text className="font-label text-[12px] text-on-primary">
                    {isDone ? 'Post / Draft' : 'Stage Notes'}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    onClose();
                    onOpenRecap(book);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-background border border-line active:bg-surface-2"
                >
                  <Text className="font-label text-[12px] text-ink">Recap</Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    onClose();
                    onOpenLive(book);
                  }}
                  className={`flex-row items-center gap-1 px-3.5 py-2 rounded-xl border ${
                    isGuest
                      ? 'bg-surface-2 border-line'
                      : 'bg-primary-soft border-primary/25'
                  }`}
                >
                  {isGuest && <Lock size={11} color="#67635C" />}
                  <Text
                    className={`font-label text-[12px] ${
                      isGuest ? 'text-ink-2' : 'text-on-primary-soft'
                    }`}
                  >
                    {isGuest ? 'Live (Sign in)' : 'Live Call'}
                  </Text>
                </Pressable>
              </View>

              {/* Reread Toggle for Finished Books */}
              {isDone && (
                <View
                  className="rounded-xl p-3.5 flex-row items-center justify-between gap-3 border"
                  style={{
                    backgroundColor: '#F6F0F4',
                    borderColor: 'rgba(156, 105, 139, 0.35)',
                  }}
                >
                  <View className="flex-1 min-w-0">
                    <Text className="font-label text-label-sm text-ink">
                      Reread Mode
                    </Text>
                    <Text className="font-body text-[11.5px] text-ink-2">
                      Add new 2nd-pass notes while keeping original thoughts.
                    </Text>
                  </View>
                  <Pressable
                    onPress={() => setRereadMode((v) => !v)}
                    className={`px-3 py-2 rounded-lg ${
                      rereadMode ? 'bg-terracotta' : 'bg-primary'
                    }`}
                  >
                    <Text className="font-label text-[11.5px] text-on-primary">
                      {rereadMode ? 'Active ✓' : 'Start Reread'}
                    </Text>
                  </Pressable>
                </View>
              )}

              {/* Quick Thought / Reread Composer */}
              {(!isDone || rereadMode) && (
                <View className="bg-background border border-line rounded-xl p-3 gap-2.5">
                  <View className="flex-row items-center justify-between">
                    <Text className="font-mono-bold text-[9.5px] text-muted uppercase">
                      {isDone ? `Reread Note · Ch. ${selectedChapter}` : `Quick Thought · Ch. ${book.currentChapter}`}
                    </Text>
                    {isDone && (
                      <View className="flex-row items-center gap-1.5">
                        <Pressable
                          onPress={() => setSelectedChapter((c) => Math.max(1, c - 1))}
                          className="w-6 h-6 rounded-full bg-surface border border-line items-center justify-center"
                        >
                          <Text className="font-mono-bold text-[12px] text-ink">-</Text>
                        </Pressable>
                        <Text className="font-mono-bold text-[11px] text-ink">
                          Ch. {selectedChapter}
                        </Text>
                        <Pressable
                          onPress={() => setSelectedChapter((c) => Math.min(maxChapter, c + 1))}
                          className="w-6 h-6 rounded-full bg-surface border border-line items-center justify-center"
                        >
                          <Text className="font-mono-bold text-[12px] text-ink">+</Text>
                        </Pressable>
                      </View>
                    )}
                  </View>
                  <View className="flex-row gap-2 items-center">
                    <TextInput
                      value={newThought}
                      onChangeText={setNewThought}
                      placeholder={
                        isDone ? 'Notice something new on reread?' : 'Drop a quick thought…'
                      }
                      placeholderTextColor="#757069"
                      className="flex-1 bg-surface border border-line rounded-lg px-3 py-2 font-body text-body-sm text-ink"
                    />
                    <Pressable
                      disabled={savingThought || !newThought.trim()}
                      onPress={() => void handleSaveThought()}
                      className={`px-3.5 py-2 rounded-lg ${
                        newThought.trim() ? 'bg-primary' : 'bg-line'
                      }`}
                    >
                      {savingThought ? (
                        <ActivityIndicator size="small" color="#FFFCF6" />
                      ) : (
                        <Text
                          className={`font-label text-[12px] ${
                            newThought.trim() ? 'text-on-primary' : 'text-muted'
                          }`}
                        >
                          Save
                        </Text>
                      )}
                    </Pressable>
                  </View>
                </View>
              )}

              {/* Preserved Notes */}
              <View className="gap-2">
                <Text className="font-mono-bold text-[9.5px] text-muted uppercase">
                  Thoughts ({notes.length})
                </Text>
                {notes.map((n) => (
                  <View
                    key={n.id}
                    className="bg-background border border-line rounded-xl p-3 gap-1"
                  >
                    <View className="flex-row items-center justify-between">
                      <Text className="font-mono-bold text-[9.5px] text-primary uppercase">
                        Ch. {n.chapter} · {n.tags[0] ?? 'THOUGHT'}
                      </Text>
                      <Text className="font-mono text-[9.5px] text-muted">
                        {n.timestampLabel}
                      </Text>
                    </View>
                    <Text className="font-headline text-[14.5px] leading-[21px] text-ink">
                      “{n.cleanedNote}”
                    </Text>
                  </View>
                ))}
              </View>

              {isGuest && (
                <Pressable
                  onPress={() => {
                    onClose();
                    onRequestLogin();
                  }}
                  className="py-2.5 rounded-xl bg-primary-soft items-center"
                >
                  <Text className="font-label text-[12px] text-on-primary-soft">
                    Guest Mode · Sign In / Create Account →
                  </Text>
                </Pressable>
              )}
            </ScrollView>
          </Animated.View>
        )}
      </View>
    </Modal>
  );
}
