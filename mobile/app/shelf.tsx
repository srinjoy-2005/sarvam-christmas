import { useRouter } from 'expo-router';
import { LogOut, X } from 'lucide-react-native';
import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BackButton, HomeButton } from '../components/BackButton';
import { MonoBadge } from '../components/Badges';
import { BookCover } from '../components/BookCover';
import { ProfileButton } from '../components/ProfileButton';
import { useMarginStore } from '../lib/store';

type ShelfTab = 'shelf' | 'memory';

export default function ShelfScreen() {
  const router = useRouter();
  const { books, traits, removeTrait, setActiveBookId, userEmail, signOut } =
    useMarginStore();
  const [tab, setTab] = useState<ShelfTab>('shelf');

  const currentlyReading = books.filter((b) => b.status === 'reading');
  const finishedBooks = books.filter((b) => b.status === 'finished');

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'bottom']}>
      <ScrollView
        className="flex-1"
        contentContainerClassName="px-gutter-lg py-gutter-md gap-gutter-lg"
        showsVerticalScrollIndicator={false}
      >
        {/* Top Header Row */}
        <View className="flex-row items-center justify-between gap-gutter-sm">
          <View className="flex-row items-center gap-gutter-md flex-1">
            <BackButton />
            <Text className="font-headline text-headline-sm text-ink" numberOfLines={1}>
              Shelf &amp; Memory
            </Text>
          </View>
          <View className="flex-row items-center gap-gutter-sm">
            <HomeButton size={36} />
            <ProfileButton size={36} />
          </View>
        </View>

        {/* Segmented Control */}
        <View className="flex-row rounded-DEFAULT border border-line overflow-hidden bg-surface">
          <Pressable
            onPress={() => setTab('shelf')}
            className={`flex-1 py-gutter-md items-center ${
              tab === 'shelf' ? 'bg-inverse' : 'bg-surface'
            }`}
          >
            <Text
              className={`font-label text-label-md ${
                tab === 'shelf' ? 'text-on-inverse' : 'text-ink-2'
              }`}
            >
              My Shelf {books.length}
            </Text>
          </Pressable>

          <Pressable
            onPress={() => setTab('memory')}
            className={`flex-1 py-gutter-md items-center ${
              tab === 'memory' ? 'bg-inverse' : 'bg-surface'
            }`}
          >
            <Text
              className={`font-label text-label-md ${
                tab === 'memory' ? 'text-on-inverse' : 'text-ink-2'
              }`}
            >
              Reading Memory {traits.length}
            </Text>
          </Pressable>
        </View>

        {tab === 'shelf' ? (
          <>
            {/* Currently Reading */}
            <View className="bg-surface border border-line rounded-lg p-gutter-lg gap-gutter-md">
              <Text className="font-headline text-headline-md text-ink">
                Currently Reading
              </Text>

              {currentlyReading.length > 0 ? (
                <View>
                  {currentlyReading.map((book, idx) => (
                    <View
                      key={book.id}
                      className={`py-gutter-md flex-row items-center justify-between gap-gutter-md ${
                        idx === 0 ? 'pt-0' : 'border-t border-line'
                      } ${idx === currentlyReading.length - 1 ? 'pb-0' : ''}`}
                    >
                      <View className="flex-row items-center gap-gutter-md flex-1">
                        <BookCover book={book} width={44} height={56} />
                        <View className="flex-1 gap-gutter-xs">
                          <View className="flex-row items-center gap-gutter-sm flex-wrap">
                            <Text className="font-title text-title-md text-ink">
                              {book.title}
                            </Text>
                            <MonoBadge label={`CH. ${book.currentChapter}`} />
                          </View>
                          <Text className="font-body text-body-sm text-ink-2">
                            {book.thoughtCount} thoughts logged
                          </Text>
                        </View>
                      </View>

                      <Pressable
                        onPress={() => {
                          setActiveBookId(book.id);
                          router.replace('/');
                        }}
                        className="px-gutter-md py-1.5 rounded-md bg-surface-2 border border-line active:bg-primary"
                      >
                        <Text className="font-label text-label-md text-ink">
                          Resume
                        </Text>
                      </Pressable>
                    </View>
                  ))}
                </View>
              ) : (
                <Text className="font-body text-body-sm text-ink-2">
                  No books currently in progress. Start one from Home.
                </Text>
              )}
            </View>

            {/* Finished & Reviewed (3-column Letterboxd grid) */}
            {finishedBooks.length > 0 && (
              <View className="gap-gutter-md">
                <Text className="font-headline text-headline-sm text-ink">
                  Finished &amp; Reviewed
                </Text>

                <View className="flex-row flex-wrap gap-gutter-md">
                  {finishedBooks.map((book) => (
                    <Pressable
                      key={book.id}
                      onPress={() => {
                        setActiveBookId(book.id);
                        router.push(`/draft/${book.id}`);
                      }}
                      style={{ width: 106 }}
                      className="gap-gutter-xs"
                    >
                      <BookCover
                        book={book}
                        width={106}
                        height={142}
                        showPostedDot
                      />
                      <Text
                        className="font-title text-body-sm text-ink"
                        numberOfLines={2}
                      >
                        {book.shortTitle ?? book.title}
                      </Text>
                      <Text
                        className="font-label text-[11px] text-ink-2"
                        numberOfLines={1}
                      >
                        {book.author}
                      </Text>
                      {book.rating != null && (
                        <Text className="font-mono-bold text-[11px] text-ink">
                          {book.rating >= 4.8 ? '★★★★★' : '★★★★☆'} ·{' '}
                          {book.rating.toFixed(1)}
                        </Text>
                      )}
                    </Pressable>
                  ))}
                </View>
              </View>
            )}
          </>
        ) : null}

        {/* Cross-Book Taste Profile */}
        <View className="bg-surface border border-line rounded-lg p-gutter-lg gap-gutter-md">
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
                  className={`flex-row items-center gap-gutter-xs px-gutter-md py-1.5 rounded-full ${
                    primaryChip
                      ? 'bg-inverse'
                      : 'bg-surface-2 border border-line'
                  }`}
                >
                  <Text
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
                  >
                    <X
                      size={13}
                      color={primaryChip ? '#FFFCF6' : '#67635C'}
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

        {/* Account Footer */}
        <View className="bg-surface border border-line rounded-lg p-gutter-md flex-row items-center justify-between gap-gutter-sm">
          <Text className="font-mono text-[11px] text-ink-2 flex-1" numberOfLines={1}>
            {userEmail ?? 'Signed in'}
          </Text>
          <Pressable
            onPress={async () => {
              await signOut();
              router.replace('/');
            }}
            className="flex-row items-center gap-1 px-gutter-md py-1.5 rounded-DEFAULT bg-surface-2 border border-line"
          >
            <LogOut size={13} color="#67635C" strokeWidth={2} />
            <Text className="font-label text-label-sm text-ink-2">Sign out</Text>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}
