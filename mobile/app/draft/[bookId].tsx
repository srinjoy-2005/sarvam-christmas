import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowUp, CheckCircle2, Mic } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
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
import { ProfileButton } from '../../components/ProfileButton';
import { useMarginStore } from '../../lib/store';
import { DraftPlatform } from '../../lib/types';

const PLATFORMS: { key: DraftPlatform; label: string }[] = [
  { key: 'letterboxd', label: 'Letterboxd Diary' },
  { key: 'x_thread', label: 'X Thread' },
  { key: 'linkedin', label: 'LinkedIn' },
];

export default function DraftReviewStudioScreen() {
  const router = useRouter();
  const { bookId } = useLocalSearchParams<{ bookId: string }>();
  const {
    books,
    activeBook,
    getDraftsForBook,
    generateDraft,
    addCommentRevision,
  } = useMarginStore();

  const book = books.find((b) => b.id === bookId) ?? activeBook;
  const bookDrafts = useMemo(
    () => (book ? getDraftsForBook(book.id) : []),
    [book, getDraftsForBook]
  );

  const [selectedVersion, setSelectedVersion] = useState<number | null>(null);
  const [platform, setPlatform] = useState<DraftPlatform>('letterboxd');
  const [targetParagraphId, setTargetParagraphId] = useState<string | null>(null);
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const activeDraft =
    bookDrafts.find((d) => d.version === selectedVersion) ??
    bookDrafts[bookDrafts.length - 1] ??
    null;

  const handleGenerateDraft = async () => {
    if (!book) return;
    setBusy(true);
    setLocalError(null);
    try {
      const created = await generateDraft(book.id, platform);
      setSelectedVersion(created.version);
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Failed to generate draft');
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitComment = async () => {
    const trimmed = comment.trim();
    if (!trimmed || !book || !activeDraft) return;
    setBusy(true);
    setLocalError(null);
    try {
      const revised = await addCommentRevision(
        book.id,
        platform,
        trimmed,
        targetParagraphId
      );
      setSelectedVersion(revised.version);
      setComment('');
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Revision failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* Top Bar & Sub-bar */}
        <View className="px-gutter-lg pt-gutter-md pb-gutter-md gap-gutter-md border-b border-line bg-surface">
          <View className="flex-row items-center justify-between gap-gutter-sm">
            <View className="flex-row items-center gap-gutter-sm flex-1">
              <BackButton
                fallback={book ? `/stage/${book.id}` : '/'}
                surface="surface-2"
                size={36}
                label="Back to Staging Area"
              />
              <Text className="font-headline text-headline-sm text-ink flex-1" numberOfLines={1}>
                {book?.shortTitle ?? book?.title ?? 'Book'} · Draft
              </Text>
            </View>

            <View className="flex-row items-center gap-gutter-xs">
              <Pressable
                onPress={handleGenerateDraft}
                disabled={busy || !book}
                className={`px-gutter-sm py-2 rounded-md ${
                  busy || !book ? 'bg-line' : 'bg-terracotta'
                }`}
              >
                <Text className="font-label text-label-sm text-on-terracotta">
                  {activeDraft ? 'New' : 'v1'}
                </Text>
              </Pressable>
              <HomeButton size={34} surface="surface-2" />
              <ProfileButton size={34} />
            </View>
          </View>

          {/* Version & Format Pills */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerClassName="gap-gutter-sm items-center"
          >
            {bookDrafts.length > 0 && (
              <View className="flex-row items-center gap-1 bg-surface-2 p-1 rounded-full border border-line">
                {bookDrafts.map((d) => {
                  const isActive = activeDraft?.version === d.version;
                  return (
                    <Pressable
                      key={d.id}
                      onPress={() => setSelectedVersion(d.version)}
                      className={`px-2.5 py-1 rounded-full ${
                        isActive ? 'bg-surface border border-line' : ''
                      }`}
                    >
                      <Text
                        className={`font-mono-bold text-[11px] ${
                          isActive ? 'text-ink' : 'text-ink-2'
                        }`}
                      >
                        {isActive ? `v${d.version} Active` : `v${d.version}`}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            )}

            <View className="flex-row items-center gap-gutter-xs">
              {PLATFORMS.map((p) => {
                const active = platform === p.key;
                return (
                  <Pressable
                    key={p.key}
                    onPress={() => setPlatform(p.key)}
                    className={`px-gutter-md py-1.5 rounded-full ${
                      active ? 'bg-primary' : 'bg-surface-2'
                    }`}
                  >
                    <Text
                      className={`font-label text-label-sm ${
                        active ? 'text-on-primary' : 'text-ink-2'
                      }`}
                    >
                      {p.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>

          {/* Grounding Banner */}
          {activeDraft && (
            <View className="px-gutter-md py-2 rounded-DEFAULT bg-success-soft flex-row items-center gap-gutter-xs">
              <CheckCircle2 size={15} color="#1B5E37" strokeWidth={2.2} />
              <Text className="font-label text-[11px] text-on-success-soft flex-1">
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
        >
          {localError && (
            <View className="bg-terracotta-soft border border-terracotta/30 rounded-md p-gutter-md">
              <Text className="font-body text-body-sm text-on-terracotta-soft">
                {localError}
              </Text>
            </View>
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
            <View className="bg-surface border border-line rounded-lg p-gutter-xl gap-gutter-lg">
              {activeDraft.paragraphs.map((para) => {
                const isTargeted = para.id === targetParagraphId;
                const showAccent = Boolean(para.appliedComment) || isTargeted;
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
                      {para.text}{' '}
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
            </View>
          ) : (
            <View className="bg-surface border border-line rounded-lg p-gutter-xl items-center gap-gutter-md">
              <Text className="font-headline text-headline-sm text-ink text-center">
                No draft generated yet
              </Text>
              <Text className="font-body text-body-sm text-ink-2 text-center">
                Tap “Generate v1” to synthesize your included notes with zero external plot spoilers.
              </Text>
              <Pressable
                onPress={handleGenerateDraft}
                disabled={busy || !book}
                className="px-gutter-xl py-gutter-md rounded-md bg-terracotta"
              >
                <Text className="font-label text-label-lg text-on-terracotta">
                  Generate v1 Draft →
                </Text>
              </Pressable>
            </View>
          )}
        </ScrollView>

        {/* Sticky Bottom Comment Bar */}
        <View className="bg-surface border-t border-line px-gutter-lg py-gutter-md flex-row items-center gap-gutter-sm">
          <View className="flex-1 flex-row items-center gap-gutter-sm bg-surface-2 border border-line rounded-full px-gutter-md py-2">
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
              className="flex-1 font-body text-body-sm text-ink p-0"
            />
            <Pressable onPress={() => router.push('/capture')} hitSlop={8}>
              <Mic size={18} color="#B84E1E" strokeWidth={2} />
            </Pressable>
          </View>

          <Pressable
            onPress={handleSubmitComment}
            disabled={busy || !activeDraft || !comment.trim()}
            accessibilityLabel="Send comment"
            className={`w-10 h-10 rounded-full items-center justify-center ${
              busy || !activeDraft || !comment.trim() ? 'bg-line' : 'bg-primary'
            }`}
          >
            <ArrowUp size={18} color="#FFFCF6" strokeWidth={2.2} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
