import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowUp,
  Check,
  CheckCircle2,
  Copy,
  Globe,
  Share2,
  Sparkles,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BackButton, HomeButton } from '../../components/BackButton';
import { SourceChip } from '../../components/Badges';
import {
  AnimatedStarRating,
  EditorialPress,
  StaggeredEntrance,
} from '../../components/Motion';
import { useTheiaStore } from '../../lib/store';
import {
  DraftPlatform,
  ReviewMode,
  SuggestedRating,
} from '../../lib/types';

const PLATFORMS: { key: DraftPlatform; label: string }[] = [
  { key: 'letterboxd', label: 'Universal Post' },
  { key: 'x_thread', label: 'X Thread' },
  { key: 'linkedin', label: 'LinkedIn' },
];

const QUICK_REVISIONS = [
  'Make it shorter',
  'Sound more casual',
  'Stronger opening hook',
  'Punchier ending',
];

const INDIC_LANGS: { code: string; short: string; label: string }[] = [
  { code: 'orig', short: 'ORIG', label: 'Original' },
  { code: 'hi-IN', short: 'HI', label: 'Hindi' },
  { code: 'bn-IN', short: 'BN', label: 'Bengali' },
  { code: 'ta-IN', short: 'TA', label: 'Tamil' },
  { code: 'te-IN', short: 'TE', label: 'Telugu' },
  { code: 'kn-IN', short: 'KN', label: 'Kannada' },
  { code: 'ml-IN', short: 'ML', label: 'Malayalam' },
  { code: 'mr-IN', short: 'MR', label: 'Marathi' },
  { code: 'gu-IN', short: 'GU', label: 'Gujarati' },
  { code: 'pa-IN', short: 'PA', label: 'Punjabi' },
  { code: 'od-IN', short: 'OD', label: 'Odia' },
];

export default function DraftReviewStudioScreen() {
  const router = useRouter();
  const { bookId } = useLocalSearchParams<{ bookId: string }>();
  const {
    books,
    activeBook,
    getDraftsForBook,
    getNotesForBook,
    generateDraft,
    addCommentRevision,
    updateBook,
    suggestBookRating,
    logReviewShare,
    translateText,
    transliterateText,
  } = useTheiaStore();

  const book = books.find((b) => b.id === bookId) ?? activeBook;
  const bookDrafts = useMemo(
    () => (book ? getDraftsForBook(book.id) : []),
    [book, getDraftsForBook]
  );
  const includedNoteCount = useMemo(
    () =>
      book
        ? getNotesForBook(book.id).filter((n) => n.includeInReview).length
        : 0,
    [book, getNotesForBook]
  );
  const autoTriggeredBookRef = useRef<string | null>(null);

  const [selectedVersion, setSelectedVersion] = useState<number | null>(null);
  const [platform, setPlatform] = useState<DraftPlatform>('letterboxd');
  const [reviewMode, setReviewMode] = useState<ReviewMode>('deep_editorial');
  const [targetParagraphId, setTargetParagraphId] = useState<string | null>(null);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  // 5-Star Rating + AI "Generate for You"
  const [ratingBusy, setRatingBusy] = useState(false);
  const [suggestedRating, setSuggestedRating] = useState<SuggestedRating | null>(null);
  const [ratingSavedToast, setRatingSavedToast] = useState<string | null>(null);

  // Sarvam Translate & Transliterate state
  const [targetLang, setTargetLang] = useState<string>('orig');
  const [translating, setTranslating] = useState(false);
  const [translatedParas, setTranslatedParas] = useState<Record<string, string>>({});
  const [scriptMode, setScriptMode] = useState<'native' | 'roman'>('native');

  // Share & Points toast
  const [shareToast, setShareToast] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);

  const activeDraft =
    bookDrafts.find((d) => d.version === selectedVersion) ??
    bookDrafts[bookDrafts.length - 1] ??
    null;

  const handleGenerateDraft = useCallback(async (modeOverride?: ReviewMode) => {
    if (!book) return;
    const modeToUse = modeOverride ?? reviewMode;
    setBusy(true);
    setLocalError(null);
    setTargetLang('orig');
    setTranslatedParas({});
    setScriptMode('native');
    try {
      const created = await generateDraft(book.id, platform, modeToUse);
      setSelectedVersion(created.version);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Failed to generate draft');
    } finally {
      setBusy(false);
    }
  }, [book, generateDraft, platform, reviewMode]);

  const handleSelectReviewMode = useCallback(
    (nextMode: ReviewMode) => {
      setReviewMode(nextMode);
      setTargetLang('orig');
      setTranslatedParas({});
      setScriptMode('native');
      const existingMatches = bookDrafts.filter(
        (d) => (d.reviewMode ?? 'deep_editorial') === nextMode
      );
      if (existingMatches.length > 0) {
        setSelectedVersion(existingMatches[existingMatches.length - 1].version);
        return;
      }
      if (!busy && book && includedNoteCount > 0) {
        void handleGenerateDraft(nextMode);
      }
    },
    [bookDrafts, busy, book, includedNoteCount, handleGenerateDraft]
  );

  // Auto-generate v1 immediately when entering Draft Studio with notes and no draft yet
  useEffect(() => {
    if (!book || bookDrafts.length > 0 || includedNoteCount === 0 || busy) return;
    if (autoTriggeredBookRef.current === book.id) return;
    autoTriggeredBookRef.current = book.id;
    void handleGenerateDraft();
  }, [book, bookDrafts.length, includedNoteCount, busy, handleGenerateDraft]);

  const handleSubmitComment = async () => {
    const trimmed = comment.trim();
    if (!trimmed || !book || !activeDraft) return;
    setBusy(true);
    setLocalError(null);
    setTargetLang('orig');
    setTranslatedParas({});
    try {
      const revised = await addCommentRevision(
        book.id,
        platform,
        trimmed,
        targetParagraphId,
        reviewMode
      );
      setSelectedVersion(revised.version);
      setComment('');
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Revision failed');
    } finally {
      setBusy(false);
    }
  };

  const handleRateChange = async (val: number) => {
    if (!book) return;
    try {
      await updateBook(book.id, { rating: val });
      setRatingSavedToast(`Saved ${val}/5 ★`);
      setTimeout(() => setRatingSavedToast(null), 2200);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Could not save rating');
    }
  };

  const handleSuggestRating = async () => {
    if (!book || ratingBusy) return;
    setRatingBusy(true);
    setLocalError(null);
    try {
      const res = await suggestBookRating(book.id);
      setSuggestedRating(res);
    } catch (err) {
      setLocalError(
        err instanceof Error ? err.message : 'Need at least one staged note to suggest a rating'
      );
    } finally {
      setRatingBusy(false);
    }
  };

  const handleSelectLanguage = async (code: string) => {
    setTargetLang(code);
    setScriptMode('native');
    setLocalError(null);
    if (code === 'orig' || !activeDraft) {
      setTranslatedParas({});
      return;
    }
    setTranslating(true);
    try {
      const out: Record<string, string> = {};
      for (const p of activeDraft.paragraphs) {
        out[p.id] = await translateText({
          text: p.text,
          targetLanguageCode: code,
        });
      }
      setTranslatedParas(out);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Translation failed');
      setTargetLang('orig');
    } finally {
      setTranslating(false);
    }
  };

  const handleToggleScript = async () => {
    if (!activeDraft || targetLang === 'orig' || translating) return;
    setTranslating(true);
    setLocalError(null);
    try {
      if (scriptMode === 'native') {
        const out: Record<string, string> = {};
        for (const p of activeDraft.paragraphs) {
          const srcTxt = translatedParas[p.id] ?? p.text;
          out[p.id] = await transliterateText({
            text: srcTxt,
            sourceLanguageCode: targetLang,
            targetLanguageCode: 'en-IN',
          });
        }
        setTranslatedParas(out);
        setScriptMode('roman');
      } else {
        await handleSelectLanguage(targetLang);
      }
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Transliteration failed');
    } finally {
      setTranslating(false);
    }
  };

  const [copiedPost, setCopiedPost] = useState(false);

  const handleCopyPost = async () => {
    if (!activeDraft || !book) return;
    const bodyText = activeDraft.paragraphs
      .map((p) => translatedParas[p.id] ?? p.text)
      .join('\n\n');
    const header = `${book.title}${book.rating ? ` — ${book.rating}/5 ★` : ''}`;
    const fullPost = `${header}\n\n${bodyText}`;
    if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(fullPost).catch(() => {});
    }
    setCopiedPost(true);
    setShareToast('Post copied — ready for Letterboxd, X, LinkedIn, or WhatsApp.');
    setTimeout(() => setCopiedPost(false), 2200);
  };

  const handleShare = async (sharePlatform: DraftPlatform) => {
    if (!book || !activeDraft || sharing) return;
    setSharing(true);
    setShareToast(null);
    try {
      const fullBody = activeDraft.paragraphs
        .map((p) => translatedParas[p.id] ?? p.text)
        .filter(Boolean)
        .join('\n\n');
      const stars = book.rating ? ` (${book.rating}/5 ★)` : '';
      const postText = `${book.title}${stars}\n\n${fullBody || `Just reviewed ${book.title} on Theia!`}\n\nvia Theia @SarvamAI`;
      if (sharePlatform === 'x_thread') {
        const url = `https://twitter.com/intent/tweet?text=${encodeURIComponent(postText)}`;
        void Linking.openURL(url).catch(() => {});
      }
      await logReviewShare(sharePlatform, book.id);
      setShareToast('Opened full post to share!');
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Could not log share');
    } finally {
      setSharing(false);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        className="flex-1"
        behavior={
          Platform.OS === 'ios'
            ? 'padding'
            : Platform.OS === 'android'
            ? 'height'
            : undefined
        }
      >
        {/* Top Bar & Sub-bar */}
        <View className="px-gutter-lg pt-gutter-md pb-gutter-md gap-gutter-sm border-b border-line bg-surface">
          <View className="flex-row items-center justify-between gap-gutter-sm">
            <View className="flex-row items-center gap-gutter-sm flex-1 min-w-0">
              <BackButton
                fallback={book ? `/stage/${book.id}` : '/'}
                surface="surface-2"
                size={36}
                label="Back to Staging Area"
              />
              <Text
                className="font-headline text-headline-sm text-ink flex-1 min-w-0"
                numberOfLines={1}
              >
                {book?.shortTitle ?? book?.title ?? 'Book'} · Draft
              </Text>
            </View>

            <View className="flex-row items-center gap-gutter-xs shrink-0">
              <EditorialPress
                onPress={() => void handleGenerateDraft()}
                disabled={busy || !book || includedNoteCount === 0}
                className={`px-3 py-1.5 rounded-md ${
                  busy || !book || includedNoteCount === 0 ? 'bg-line' : 'bg-terracotta'
                }`}
              >
                <Text
                  className="font-label text-label-sm text-on-terracotta"
                  numberOfLines={1}
                >
                  {activeDraft ? 'Regenerate' : 'Generate v1'}
                </Text>
              </EditorialPress>
              <HomeButton size={34} surface="surface-2" />
            </View>
          </View>

          {/* Two Review Modes Segmented Control (Short Take vs Deep Editorial) */}
          <View className="flex-row bg-surface-2 p-1 rounded-lg border border-line gap-1">
            {(
              [
                { key: 'short_take', label: 'Short Take (Quick)' },
                { key: 'deep_editorial', label: 'Deep Editorial' },
              ] as const
            ).map((m) => {
              const active = reviewMode === m.key;
              return (
                <Pressable
                  key={m.key}
                  onPress={() => handleSelectReviewMode(m.key)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: active }}
                  style={{ flex: 1 }}
                  className={`py-2 px-3 rounded-md items-center justify-center border ${
                    active
                      ? 'bg-primary border-primary'
                      : 'bg-transparent border-transparent'
                  }`}
                >
                  <Text
                    numberOfLines={1}
                    className={`font-label text-label-sm ${
                      active ? 'text-on-primary' : 'text-ink-2'
                    }`}
                  >
                    {m.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* Version Pills */}
          {bookDrafts.length > 0 && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerClassName="gap-gutter-sm items-center"
            >
              <View className="flex-row items-center gap-1 bg-surface-2 p-1 rounded-full border border-line">
                {bookDrafts.map((d) => {
                  const isActive = activeDraft?.version === d.version;
                  const modeTag =
                    (d.reviewMode ?? 'deep_editorial') === 'short_take'
                      ? 'Short'
                      : 'Editorial';
                  return (
                    <Pressable
                      key={d.id}
                      onPress={() => {
                        setSelectedVersion(d.version);
                        setReviewMode(d.reviewMode ?? 'deep_editorial');
                        setTargetLang('orig');
                        setTranslatedParas({});
                      }}
                      className={`px-2.5 py-1 rounded-full ${
                        isActive ? 'bg-surface border border-line' : ''
                      }`}
                    >
                      <Text
                        className={`font-mono-bold text-[11px] ${
                          isActive ? 'text-ink' : 'text-ink-2'
                        }`}
                      >
                        {`v${d.version} · ${modeTag}`}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>
          )}

          {/* Grounding Banner */}
          {activeDraft && (
            <View className="px-gutter-md py-2 rounded-DEFAULT bg-success-soft flex-row items-center gap-gutter-xs">
              <CheckCircle2 size={15} color="#1B5E37" strokeWidth={2.2} />
              <Text className="font-label text-[11px] text-on-success-soft flex-1 min-w-0">
                {activeDraft.reviewMode === 'short_take' ? 'Short Take' : 'Deep Editorial'} ·{' '}
                Grounded in {activeDraft.groundedNoteCount} of your notes ·{' '}
                {activeDraft.criticPassed
                  ? '0 external plot details added'
                  : `${activeDraft.externalDetailsAdded} critic flag(s)`}
              </Text>
            </View>
          )}
        </View>

        {/* Main Editorial Review Canvas */}
        <ScrollView
          className="flex-1"
          contentContainerClassName="p-gutter-lg gap-gutter-md"
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          {/* 5-Star Rating + AI "Generate for You" Card */}
          {book && (
            <StaggeredEntrance delay={0}>
              <View className="bg-surface border border-line rounded-xl p-gutter-md gap-gutter-sm">
                <View className="flex-row items-center justify-between gap-2 flex-wrap">
                  <View className="gap-1">
                    <Text className="font-mono-bold text-[10px] tracking-[0.8px] text-muted uppercase">
                      Your Rating (out of 5 ★)
                    </Text>
                    <View className="flex-row items-center gap-2.5">
                      <AnimatedStarRating
                        value={book.rating}
                        onChange={(v) => void handleRateChange(v)}
                        size={22}
                      />
                      <Text className="font-mono-bold text-[12px] text-ink">
                        {book.rating ? `${book.rating}/5` : 'Unrated'}
                      </Text>
                    </View>
                  </View>

                  <EditorialPress
                    onPress={() => void handleSuggestRating()}
                    disabled={ratingBusy}
                    className="flex-row items-center gap-1.5 px-3 py-2 rounded-full bg-terracotta-soft border border-terracotta/30"
                  >
                    {ratingBusy ? (
                      <ActivityIndicator size="small" color="#B84E1E" />
                    ) : (
                      <>
                        <Sparkles size={13} color="#B84E1E" />
                        <Text className="font-label text-label-sm text-on-terracotta-soft">
                          Generate for You ★
                        </Text>
                      </>
                    )}
                  </EditorialPress>
                </View>

                {ratingSavedToast && (
                  <View className="flex-row items-center gap-1">
                    <Check size={12} color="#1B5E37" strokeWidth={2.5} />
                    <Text className="font-mono text-[10px] text-on-success-soft">
                      {ratingSavedToast}
                    </Text>
                  </View>
                )}

                {suggestedRating && (
                  <View className="bg-background border border-secondary/50 rounded-lg p-3 gap-1.5">
                    <View className="flex-row items-center justify-between gap-2">
                      <Text className="font-label text-label-md text-ink flex-1 min-w-0">
                        Suggested from your {suggestedRating.groundedNoteCount} notes:{' '}
                        <Text className="text-warning">
                          {suggestedRating.suggestedRating}/5 ★
                        </Text>
                      </Text>
                      <EditorialPress
                        onPress={() => void handleRateChange(suggestedRating.suggestedRating)}
                        className="px-2.5 py-1 rounded-full bg-primary shrink-0"
                      >
                        <Text className="font-label text-[11px] text-on-primary">
                          Apply Rating
                        </Text>
                      </EditorialPress>
                    </View>
                    <Text className="font-body text-body-sm text-ink-2">
                      {suggestedRating.rationale}
                    </Text>
                  </View>
                )}
              </View>
            </StaggeredEntrance>
          )}

          {localError && (
            <View className="bg-terracotta-soft border border-terracotta/30 rounded-md p-gutter-md">
              <Text className="font-body text-body-sm text-on-terracotta-soft">
                {localError}
              </Text>
            </View>
          )}

          {/* Sarvam Indian Language Translate & Transliterate Strip */}
          {activeDraft && (
            <StaggeredEntrance delay={50}>
              <View className="bg-surface border border-line rounded-xl p-3 gap-2">
                <View className="flex-row items-center justify-between gap-2">
                  <View className="flex-row items-center gap-1.5 flex-1 min-w-0">
                    <Globe size={14} color="#005552" />
                    <Text
                      className="font-mono-bold text-[10px] tracking-[0.8px] text-ink uppercase"
                      style={{ flexShrink: 1 }}
                      numberOfLines={1}
                    >
                      Sarvam Translate (11 Languages)
                    </Text>
                  </View>
                  {targetLang !== 'orig' && (
                    <EditorialPress
                      onPress={() => void handleToggleScript()}
                      disabled={translating}
                      className="px-2.5 py-1 rounded-full bg-primary-soft shrink-0"
                    >
                      <Text className="font-mono-bold text-[10px] text-on-primary-soft">
                        {scriptMode === 'native' ? 'Romanize →' : '← Native'}
                      </Text>
                    </EditorialPress>
                  )}
                </View>

                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  keyboardShouldPersistTaps="handled"
                  contentContainerClassName="gap-1.5"
                >
                  {INDIC_LANGS.map((l) => {
                    const active = targetLang === l.code;
                    return (
                      <Pressable
                        key={l.code}
                        onPress={() => void handleSelectLanguage(l.code)}
                        disabled={translating}
                        className={`px-2.5 py-1 rounded-full border ${
                          active
                            ? 'bg-primary border-primary'
                            : 'bg-background border-line'
                        }`}
                      >
                        <Text
                          className={`font-mono-bold text-[10px] ${
                            active ? 'text-on-primary' : 'text-ink-2'
                          }`}
                        >
                          {l.short}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>

                {translating && (
                  <View className="flex-row items-center gap-2">
                    <ActivityIndicator size="small" color="#005552" />
                    <Text className="font-body text-[11px] text-ink-2">
                      Translating via Sarvam AI…
                    </Text>
                  </View>
                )}
              </View>
            </StaggeredEntrance>
          )}

          {busy && (
            <View className="bg-surface border border-line rounded-lg p-gutter-lg flex-row items-center gap-gutter-md">
              <ActivityIndicator color="#B84E1E" />
              <Text className="font-body text-body-md text-ink">
                Running Outliner → Writer → Grounding Critic…
              </Text>
            </View>
          )}

          {activeDraft ? (
            <StaggeredEntrance delay={80}>
              <View className="bg-surface border border-line rounded-lg p-gutter-xl gap-gutter-lg">
                {activeDraft.parentComment && !activeDraft.targetParagraphId && (
                  <View className="bg-surface-2 border border-line rounded-DEFAULT px-gutter-md py-2.5">
                    <Text className="font-body text-body-sm text-ink">
                      You commented: “{activeDraft.parentComment}” →{' '}
                      <Text className="font-label text-primary">
                        Applied in v{activeDraft.version}
                      </Text>
                    </Text>
                  </View>
                )}

                  <StaggeredEntrance
                    key={`draft-${activeDraft.version}-${targetLang}-${scriptMode}`}
                    offsetY={10}
                    className="gap-gutter-md"
                  >
                    {activeDraft.paragraphs.map((para) => {
                      const isTargeted = para.id === targetParagraphId;
                      const showAccent = Boolean(para.appliedComment) || isTargeted;
                      const displayText =
                        targetLang !== 'orig' && translatedParas[para.id]
                          ? translatedParas[para.id]
                          : para.text;
                      return (
                        <Pressable
                          key={para.id}
                          onPress={() =>
                            setTargetParagraphId((prev) =>
                              prev === para.id ? null : para.id
                            )
                          }
                          className={
                            showAccent
                              ? 'border-l-2 border-terracotta pl-gutter-md gap-gutter-md'
                              : ''
                          }
                        >
                          <Text className="font-headline-regular text-body-lg text-ink">
                            {displayText}{' '}
                            <SourceChip
                              label={para.sourceLabel}
                              tone={para.isPinnedSource ? 'terracotta' : 'neutral'}
                            />
                          </Text>

                          {para.appliedComment && (
                            <View className="bg-surface-2 border border-line rounded-DEFAULT p-gutter-md">
                              <Text className="font-body text-body-sm text-ink">
                                You commented: “{para.appliedComment.text}” →{' '}
                                <Text className="font-label text-primary">
                                  Applied in v{para.appliedComment.appliedInVersion}
                                </Text>
                              </Text>
                            </View>
                          )}
                        </Pressable>
                      );
                    })}
                  </StaggeredEntrance>

                {/* Share & Score Bar */}
                <View className="pt-gutter-md border-t border-line gap-2">
                  <View className="flex-row items-center gap-1.5">
                    <Share2 size={13} color="#67635C" />
                    <Text className="font-mono-bold text-[10px] tracking-[0.8px] text-muted uppercase">
                      Share Your Review
                    </Text>
                  </View>
                  <View className="flex-row flex-wrap gap-2">
                    <EditorialPress
                      onPress={() => void handleCopyPost()}
                      className={`flex-row items-center gap-1.5 px-3.5 py-2 rounded-full border ${
                        copiedPost
                          ? 'bg-success-soft border-success/40'
                          : 'bg-primary border-primary'
                      }`}
                    >
                      {copiedPost ? (
                        <Check size={13} color="#1B5E37" strokeWidth={2.5} />
                      ) : (
                        <Copy size={13} color="#FFFDF9" strokeWidth={2.2} />
                      )}
                      <Text
                        className={`font-label text-label-sm ${
                          copiedPost ? 'text-on-success-soft' : 'text-on-primary'
                        }`}
                      >
                        {copiedPost ? 'Copied!' : 'Copy Universal Post'}
                      </Text>
                    </EditorialPress>
                    <EditorialPress
                      onPress={() => void handleShare('x_thread')}
                      disabled={sharing}
                      className="px-3.5 py-2 rounded-full bg-inverse"
                    >
                      <Text className="font-label text-label-sm text-on-inverse">
                        Share to X
                      </Text>
                    </EditorialPress>
                  </View>
                  {shareToast && (
                    <Text className="font-mono text-[11px] text-on-success-soft">
                      {shareToast}
                    </Text>
                  )}
                </View>
              </View>
            </StaggeredEntrance>
          ) : busy ? (
            <View className="bg-surface border border-line rounded-xl p-gutter-xl items-center gap-gutter-md">
              <ActivityIndicator size="large" color="#005552" />
              <Text className="font-headline text-headline-sm text-ink text-center">
                Drafting v1 from your {includedNoteCount}{' '}
                {includedNoteCount === 1 ? 'note' : 'notes'}...
              </Text>
              <Text className="font-body text-body-sm text-ink-2 text-center">
                Drafting from your notes…
              </Text>
            </View>
          ) : (
            <View className="bg-surface border border-line rounded-xl p-gutter-xl items-center gap-gutter-md">
              <Text className="font-headline text-headline-sm text-ink text-center">
                {includedNoteCount > 0
                  ? 'Ready to draft your post'
                  : 'No draft generated yet'}
              </Text>
              <Text className="font-body text-body-sm text-ink-2 text-center">
                {includedNoteCount > 0
                  ? `Generate a v1 draft from your ${includedNoteCount} staged ${includedNoteCount === 1 ? 'note' : 'notes'}.`
                  : 'Add at least one thought in Stage Review first, then return here to generate your grounded v1 post.'}
              </Text>
              <Pressable
                onPress={() => void handleGenerateDraft()}
                disabled={busy || !book || includedNoteCount === 0}
                className={`px-gutter-xl py-gutter-md rounded-md ${
                  busy || !book || includedNoteCount === 0
                    ? 'bg-line'
                    : 'bg-terracotta active:opacity-90'
                }`}
              >
                <Text className="font-label text-label-lg text-on-terracotta">
                  Generate v1 Draft →
                </Text>
              </Pressable>
            </View>
          )}
        </ScrollView>

        {/* Quick Conversational Revision Chips + Sticky Bottom Comment Bar */}
        <View className="bg-surface border-t border-line px-gutter-lg pt-2.5 pb-gutter-md gap-2">
          {activeDraft && (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={{ gap: 6 }}
            >
              {QUICK_REVISIONS.map((chip) => (
                <Pressable
                  key={chip}
                  onPress={() => setComment(chip)}
                  className="px-3 py-1.5 rounded-full bg-background border border-line active:bg-primary-soft"
                >
                  <Text className="font-label text-[11px] text-ink-2">
                    {chip}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          )}
          <View className="flex-row items-center gap-gutter-sm">
          <View className="flex-1 min-w-0 flex-row items-center gap-gutter-sm bg-surface-2 border border-line rounded-full px-gutter-md py-2">
            <TextInput
              value={comment}
              onChangeText={setComment}
              onSubmitEditing={handleSubmitComment}
              returnKeyType="send"
              placeholder={
                targetParagraphId
                  ? `Comment on ${targetParagraphId}…`
                  : 'Comment on draft to create vN+1…'
              }
              placeholderTextColor="#67635C"
              className="flex-1 min-w-0 font-body text-body-sm text-ink p-0"
            />
          </View>

          <EditorialPress
            onPress={handleSubmitComment}
            disabled={busy || !comment.trim() || !activeDraft}
            className={`w-10 h-10 rounded-full items-center justify-center shrink-0 ${
              comment.trim() && activeDraft ? 'bg-primary' : 'bg-line'
            }`}
          >
            <ArrowUp size={18} color="#FFFDF9" strokeWidth={2.4} />
          </EditorialPress>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
