import { useLocalSearchParams, useRouter } from 'expo-router';
import { ArrowLeft, ArrowUp, CheckCircle2, Mic } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SourceChip } from '../../components/Badges';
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
  const { books, activeBook, drafts, addCommentRevision } = useMarginStore();

  const book = books.find((b) => b.id === bookId) ?? activeBook;
  const bookDrafts = useMemo(() => {
    const filtered = drafts.filter((d) => d.bookId === book.id);
    return filtered.length > 0 ? filtered : drafts;
  }, [drafts, book.id]);

  const [selectedVersion, setSelectedVersion] = useState<number>(
    bookDrafts[bookDrafts.length - 1]?.version ?? 2
  );
  const [platform, setPlatform] = useState<DraftPlatform>('letterboxd');
  const [targetParagraphId, setTargetParagraphId] = useState<string>('p2');
  const [comment, setComment] = useState('');

  const activeDraft =
    bookDrafts.find((d) => d.version === selectedVersion) ??
    bookDrafts[bookDrafts.length - 1];

  const handleSubmitComment = () => {
    const trimmed = comment.trim();
    if (!trimmed) return;
    const nextVersion = (bookDrafts[bookDrafts.length - 1]?.version ?? 0) + 1;
    addCommentRevision(book.id, platform, trimmed, targetParagraphId);
    setSelectedVersion(nextVersion);
    setComment('');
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
              <Pressable
                onPress={() => router.back()}
                accessibilityLabel="Back to Staging Area"
                className="w-9 h-9 rounded-full bg-surface-2 items-center justify-center active:bg-line/50"
              >
                <ArrowLeft size={18} color="#172726" strokeWidth={1.9} />
              </Pressable>
              <Text className="font-headline text-headline-sm text-ink" numberOfLines={1}>
                {book.shortTitle ?? book.title} · Draft
              </Text>
            </View>

            <Pressable
              onPress={() => router.push('/shelf')}
              className="px-gutter-md py-2 rounded-md bg-terracotta active:opacity-90"
            >
              <Text className="font-label text-label-md text-on-terracotta">
                Post / Share
              </Text>
            </Pressable>
          </View>

          {/* Version & Format Pills */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerClassName="gap-gutter-sm items-center"
          >
            <View className="flex-row items-center gap-1 bg-surface-2 p-1 rounded-full border border-line">
              {bookDrafts.map((d) => {
                const isActive = d.version === activeDraft.version;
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

          {/* Sage Grounding Banner */}
          <View className="px-gutter-md py-2 rounded-DEFAULT bg-success-soft flex-row items-center gap-gutter-xs">
            <CheckCircle2 size={15} color="#1B5E37" strokeWidth={2.2} />
            <Text className="font-label text-[11px] text-on-success-soft flex-1">
              Grounded in {activeDraft.groundedNoteCount} of your notes ·{' '}
              {activeDraft.externalDetailsAdded} external plot details added
            </Text>
          </View>
        </View>

        {/* Main Editorial Review Canvas */}
        <ScrollView
          className="flex-1"
          contentContainerClassName="p-gutter-lg"
          showsVerticalScrollIndicator={false}
        >
          <View className="bg-surface border border-line rounded-lg p-gutter-xl gap-gutter-lg">
            {activeDraft.paragraphs.map((para) => {
              const isTargeted = para.id === targetParagraphId;
              const showAccent = Boolean(para.appliedComment) || isTargeted;
              return (
                <Pressable
                  key={para.id}
                  onPress={() => setTargetParagraphId(para.id)}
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
        </ScrollView>

        {/* Sticky Bottom Comment Bar */}
        <View className="bg-surface border-t border-line px-gutter-lg py-gutter-md flex-row items-center gap-gutter-sm">
          <View className="flex-1 flex-row items-center gap-gutter-sm bg-surface-2 border border-line rounded-full px-gutter-md py-2">
            <TextInput
              value={comment}
              onChangeText={setComment}
              onSubmitEditing={handleSubmitComment}
              returnKeyType="send"
              placeholder="Comment on a paragraph or tap mic..."
              placeholderTextColor="#67635C"
              className="flex-1 font-body text-body-sm text-ink p-0"
            />
            <Pressable onPress={() => router.push('/capture')} hitSlop={8}>
              <Mic size={18} color="#B84E1E" strokeWidth={2} />
            </Pressable>
          </View>

          <Pressable
            onPress={handleSubmitComment}
            accessibilityLabel="Send comment"
            className="w-10 h-10 rounded-full bg-primary items-center justify-center active:bg-inverse"
          >
            <ArrowUp size={18} color="#FFFCF6" strokeWidth={2.2} />
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
