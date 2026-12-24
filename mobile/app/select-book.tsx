import { useRouter } from 'expo-router';
import { ArrowLeft, Check, Search } from 'lucide-react-native';
import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MonoBadge } from '../components/Badges';
import { BookCover } from '../components/BookCover';
import { useMarginStore } from '../lib/store';

export default function SelectBookScreen() {
  const router = useRouter();
  const { books, activeBook, setActiveBookId } = useMarginStore();
  const [query, setQuery] = useState('');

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

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'bottom']}>
      <View className="flex-1 px-gutter-lg pt-gutter-md gap-gutter-lg">
        {/* Header */}
        <View className="flex-row items-center gap-gutter-md">
          <Pressable
            onPress={() => router.back()}
            accessibilityLabel="Back to Home"
            className="w-10 h-10 rounded-full bg-surface border border-line items-center justify-center active:bg-surface-2"
          >
            <ArrowLeft size={18} color="#172726" strokeWidth={1.9} />
          </Pressable>
          <Text className="font-headline text-headline-sm text-ink">
            Select Book &amp; Chapter
          </Text>
        </View>

        {/* Search Bar */}
        <View className="flex-row items-center gap-gutter-sm pb-gutter-sm border-b border-line">
          <Search size={18} color="#67635C" strokeWidth={1.8} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search books, authors, or characters"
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
            const isSelected = book.id === activeBook.id;
            return (
              <Pressable
                key={book.id}
                onPress={() => {
                  setActiveBookId(book.id);
                  router.back();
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
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}
