import { useRouter } from 'expo-router';
import { Check, Minus, Plus, Search } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BackButton, HomeButton } from '../components/BackButton';
import { MonoBadge } from '../components/Badges';
import { BookCover } from '../components/BookCover';
import { useMarginStore } from '../lib/store';

export default function SelectBookScreen() {
  const router = useRouter();
  const {
    books,
    activeBook,
    setActiveBookId,
    updateBook,
    submitIntakeTurn,
  } = useMarginStore();
  const [query, setQuery] = useState('');
  const [newBookText, setNewBookText] = useState('');
  const [adding, setAdding] = useState(false);
  const [updatingChapterId, setUpdatingChapterId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const filteredBooks = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return books;
    return books.filter(
      (b) =>
        b.title.toLowerCase().includes(q) ||
        b.author.toLowerCase().includes(q) ||
        b.subjects.some((s) => s.toLowerCase().includes(q))
    );
  }, [books, query]);

  const adjustChapter = async (bookId: string, nextChapter: number) => {
    const clamped = Math.max(1, nextChapter);
    setUpdatingChapterId(bookId);
    setActionError(null);
    try {
      await updateBook(bookId, { current_chapter: clamped });
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not update chapter');
    } finally {
      setUpdatingChapterId(null);
    }
  };

  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  };

  const handleStartBook = async () => {
    const trimmed = newBookText.trim();
    if (!trimmed) return;
    setAdding(true);
    setActionError(null);
    try {
      await submitIntakeTurn({ text: trimmed, speakReply: false });
      setNewBookText('');
      goBack();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Could not start book');
    } finally {
      setAdding(false);
    }
  };

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'bottom']}>
      <View className="flex-1 px-gutter-lg pt-gutter-md gap-gutter-lg">
        {/* Header */}
        <View className="flex-row items-center justify-between gap-gutter-sm">
          <View className="flex-row items-center gap-gutter-md flex-1">
            <BackButton size={38} label="Back to Home" />
            <Text className="font-headline text-headline-sm text-ink" numberOfLines={1}>
              Select Book &amp; Chapter
            </Text>
          </View>
          <HomeButton size={36} />
        </View>

        {/* Quick Chapter Control for Active Book */}
        {activeBook && (
          <View className="bg-surface border border-line rounded-lg p-gutter-md flex-row items-center justify-between gap-gutter-md">
            <View className="flex-1 gap-0.5">
              <Text className="font-mono-bold text-[10px] text-muted">
                CURRENT CHAPTER
              </Text>
              <Text className="font-title text-title-md text-ink" numberOfLines={1}>
                {activeBook.shortTitle ?? activeBook.title}
              </Text>
            </View>

            <View className="flex-row items-center gap-gutter-sm bg-surface-2 border border-line rounded-full p-1">
              <Pressable
                onPress={() =>
                  void adjustChapter(activeBook.id, activeBook.currentChapter - 1)
                }
                disabled={
                  updatingChapterId === activeBook.id ||
                  activeBook.currentChapter <= 1
                }
                accessibilityLabel="Previous chapter"
                className="w-8 h-8 rounded-full bg-surface border border-line items-center justify-center"
              >
                <Minus size={15} color="#172726" />
              </Pressable>

              <Text className="font-mono-bold text-mono-md text-ink min-w-[44px] text-center">
                {updatingChapterId === activeBook.id
                  ? '…'
                  : `Ch. ${activeBook.currentChapter}`}
              </Text>

              <Pressable
                onPress={() =>
                  void adjustChapter(activeBook.id, activeBook.currentChapter + 1)
                }
                disabled={updatingChapterId === activeBook.id}
                accessibilityLabel="Next chapter"
                className="w-8 h-8 rounded-full bg-surface border border-line items-center justify-center"
              >
                <Plus size={15} color="#172726" />
              </Pressable>
            </View>
          </View>
        )}

        {/* Quick Conversational Add */}
        <View className="bg-surface border border-line rounded-lg p-gutter-md gap-gutter-sm">
          <Text className="font-mono-bold text-[10px] text-muted">
            START OR SWITCH BY TEXT
          </Text>
          <View className="flex-row items-center gap-gutter-sm">
            <TextInput
              value={newBookText}
              onChangeText={setNewBookText}
              onSubmitEditing={handleStartBook}
              placeholder="e.g. Starting Dune chapter 1"
              placeholderTextColor="#757069"
              className="flex-1 font-body text-body-md text-ink bg-background border border-line rounded-DEFAULT px-gutter-md py-gutter-sm"
            />
            <Pressable
              onPress={handleStartBook}
              disabled={adding || !newBookText.trim()}
              className={`w-10 h-10 rounded-full items-center justify-center ${
                adding || !newBookText.trim() ? 'bg-line' : 'bg-primary'
              }`}
            >
              {adding ? (
                <ActivityIndicator color="#FFFCF6" size="small" />
              ) : (
                <Plus size={18} color="#FFFCF6" strokeWidth={2.2} />
              )}
            </Pressable>
          </View>
          {actionError && (
            <Text className="font-body text-body-sm text-danger">{actionError}</Text>
          )}
        </View>

        {/* Search Bar */}
        <View className="flex-row items-center gap-gutter-sm pb-gutter-sm border-b border-line">
          <Search size={18} color="#67635C" strokeWidth={1.8} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Filter your books"
            placeholderTextColor="#67635C"
            className="flex-1 font-body text-body-md text-ink p-0"
          />
        </View>

        {/* Book List */}
        <ScrollView
          className="flex-1"
          showsVerticalScrollIndicator={false}
          contentContainerClassName="pb-gutter-xl"
        >
          {filteredBooks.map((book, idx) => {
            const isSelected = book.id === activeBook?.id;
            return (
              <Pressable
                key={book.id}
                onPress={() => {
                  setActiveBookId(book.id);
                  goBack();
                }}
                className={`py-gutter-lg flex-row items-center justify-between gap-gutter-md active:bg-surface-2/60 ${
                  idx > 0 ? 'border-t border-line' : ''
                }`}
              >
                <View className="flex-row items-center gap-gutter-md flex-1">
                  <BookCover book={book} width={48} height={64} />
                  <View className="flex-1 gap-gutter-xs">
                    <View className="flex-row items-center gap-gutter-sm flex-wrap">
                      <Text className="font-title text-title-md text-ink">
                        {book.title}
                      </Text>
                      <MonoBadge
                        label={
                          book.status === 'finished'
                            ? 'FINISHED'
                            : `CH. ${book.currentChapter}`
                        }
                        tone={isSelected ? 'success' : 'neutral'}
                      />
                    </View>
                    <Text className="font-body text-body-sm text-ink-2">
                      {book.author} · {book.thoughtCount} thoughts logged
                    </Text>
                  </View>
                </View>

                {isSelected && (
                  <Check size={20} color="#005552" strokeWidth={2.2} />
                )}
              </Pressable>
            );
          })}

          {filteredBooks.length === 0 && (
            <View className="py-gutter-xl items-center">
              <Text className="font-body text-body-md text-ink-2">
                No books in your shelf yet. Use the box above to start one.
              </Text>
            </View>
          )}
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}
