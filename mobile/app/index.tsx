import { useRouter } from 'expo-router';
import {
  Bookmark,
  BookMarked,
  Calendar,
  ChevronDown,
  Headphones,
  Keyboard,
  List,
  Mic,
  PlayCircle,
  Search,
} from 'lucide-react-native';
import React, { useEffect } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MonoBadge } from '../components/Badges';
import { useMarginStore } from '../lib/store';

export default function AgentHomeScreen() {
  const router = useRouter();
  const { activeBook, getNotesForBook } = useMarginStore();
  const bookNotes = getNotesForBook(activeBook.id);
  const recentNotes = bookNotes.slice(0, 2);

  // Subtle ambient mic pulse animation
  const pulseScale = useSharedValue(1);
  useEffect(() => {
    pulseScale.value = withRepeat(
      withSequence(
        withTiming(1.06, { duration: 1600, easing: Easing.inOut(Easing.ease) }),
        withTiming(1, { duration: 1600, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      true
    );
  }, [pulseScale]);

  const pulseStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulseScale.value }],
  }));

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'bottom']}>
      <View className="flex-1 px-gutter-lg pt-gutter-sm pb-gutter-md justify-between">
        <ScrollView
          className="flex-1"
          contentContainerClassName="gap-gutter-lg pb-gutter-lg"
          showsVerticalScrollIndicator={false}
        >
          {/* Top App Bar */}
          <View className="gap-gutter-md">
            <View className="flex-row items-center justify-between">
              <View className="flex-row items-center gap-gutter-sm">
                <View className="w-9 h-9 rounded-full border border-ink bg-surface items-center justify-center">
                  <Text className="font-title-italic text-title-md text-ink">M</Text>
                </View>
                <Text className="font-headline text-headline-sm text-ink">Margin</Text>
              </View>

              <Pressable
                onPress={() => router.push('/shelf')}
                accessibilityLabel="Open Shelf"
                className="w-10 h-10 rounded-full bg-surface border border-line items-center justify-center active:bg-surface-2"
              >
                <BookMarked size={18} color="#172726" strokeWidth={1.8} />
              </Pressable>
            </View>

            {/* Active Book Pill & Quick Actions */}
            <View className="flex-row items-center justify-between pt-gutter-sm border-t border-line">
              <Pressable
                onPress={() => router.push('/select-book')}
                accessibilityLabel="Change active book or chapter"
                className="flex-row items-center gap-gutter-xs px-gutter-md py-1.5 rounded-full bg-surface border border-line active:bg-surface-2"
              >
                <Text className="font-label text-label-md text-ink">
                  {activeBook.shortTitle ?? activeBook.title} · Ch. {activeBook.currentChapter}
                </Text>
                <ChevronDown size={15} color="#67635C" strokeWidth={2} />
              </Pressable>

              <View className="flex-row items-center gap-gutter-sm">
                <Pressable
                  onPress={() => router.push('/select-book')}
                  accessibilityLabel="Search books"
                  className="w-9 h-9 rounded-full bg-surface border border-line items-center justify-center active:bg-surface-2"
                >
                  <Search size={16} color="#172726" strokeWidth={1.8} />
                </Pressable>
                <Pressable
                  onPress={() => router.push('/shelf')}
                  accessibilityLabel="My Shelf"
                  className="w-9 h-9 rounded-full bg-surface border border-line items-center justify-center active:bg-surface-2"
                >
                  <Bookmark size={16} color="#172726" strokeWidth={1.8} />
                </Pressable>
              </View>
            </View>

            {/* Stacked Goal & Audio Recap Card */}
            <View className="bg-surface-2 border border-line rounded-lg overflow-hidden">
              <View className="px-gutter-lg py-gutter-md flex-row items-center justify-between gap-gutter-sm">
                <View className="flex-row items-center gap-gutter-md flex-1">
                  <Calendar size={18} color="#005552" strokeWidth={1.9} />
                  <View className="flex-1">
                    <Text className="font-label text-label-lg text-ink">
                      Wednesday, October 24
                    </Text>
                    <Text className="font-body text-body-sm text-ink-2">
                      Goal: 15 mins / day · 4 days streak
                    </Text>
                  </View>
                </View>

                <Pressable
                  onPress={() => router.push('/shelf')}
                  className="px-gutter-md py-1.5 rounded-full bg-surface border border-line active:bg-primary-soft"
                >
                  <Text className="font-label text-label-md text-primary">Set Goal</Text>
                </Pressable>
              </View>

              <Pressable
                onPress={() => router.push('/recap-sheet')}
                className="px-gutter-lg py-gutter-md border-t border-line flex-row items-center justify-between active:bg-surface"
              >
                <View className="flex-row items-center gap-gutter-md">
                  <Headphones size={18} color="#B84E1E" strokeWidth={1.9} />
                  <Text className="font-body text-body-md text-ink">
                    Catch me up · 42s audio recap
                  </Text>
                </View>
                <PlayCircle size={22} color="#B84E1E" strokeWidth={1.8} />
              </Pressable>
            </View>
          </View>

          {/* Editorial Serif Prompt */}
          <View className="pt-gutter-sm">
            <Text className="font-headline text-display-lg-mobile text-ink">
              Back to Chapter {activeBook.currentChapter} of {activeBook.shortTitle ?? activeBook.title}, or starting something else?
            </Text>
          </View>

          {/* Last 2 Saved Thought Cards */}
          <View className="gap-gutter-md">
            {recentNotes.map((note, idx) => (
              <Pressable
                key={note.id}
                onPress={() => router.push(`/stage/${activeBook.id}`)}
                className="bg-surface border border-line rounded-lg p-gutter-lg gap-gutter-sm active:bg-surface-2"
              >
                <Text className="font-title-italic text-title-md text-primary">
                  {note.indexLabel ?? `0${idx + 1}`}
                </Text>

                <View className="flex-row items-center gap-gutter-sm flex-wrap">
                  <MonoBadge label={`CH. ${note.chapter}`} />
                  {note.title && (
                    <Text className="font-title text-title-md text-ink">{note.title}</Text>
                  )}
                </View>

                <Text className="font-body text-body-md text-ink">
                  {idx === 0 ? 'You felt: ' : 'You thought: '}
                  {note.cleanedNote}
                </Text>

                <Text className="font-mono-bold text-[11px] tracking-[0.5px] text-muted">
                  {note.timestampLabel}
                </Text>
              </Pressable>
            ))}
          </View>
        </ScrollView>

        {/* Bottom Thumb Zone */}
        <View className="pt-gutter-md border-t border-line flex-row items-center justify-between gap-gutter-sm">
          <Pressable
            onPress={() => router.push('/capture')}
            accessibilityLabel="Type a thought"
            className="w-11 h-11 rounded-full bg-surface border border-line items-center justify-center active:bg-surface-2"
          >
            <Keyboard size={18} color="#172726" strokeWidth={1.8} />
          </Pressable>

          <Animated.View style={pulseStyle}>
            <Pressable
              onPress={() => router.push('/capture')}
              accessibilityLabel="Hold to talk"
              className="w-16 h-16 rounded-full bg-terracotta items-center justify-center active:opacity-90"
              style={{
                shadowColor: '#172726',
                shadowOpacity: 0.14,
                shadowRadius: 8,
                shadowOffset: { width: 0, height: 3 },
                elevation: 3,
              }}
            >
              <Mic size={26} color="#FFFFFF" strokeWidth={2} />
            </Pressable>
          </Animated.View>

          <Pressable
            onPress={() => router.push(`/stage/${activeBook.id}`)}
            className="flex-row items-center gap-gutter-xs px-gutter-md py-2.5 rounded-full bg-surface border border-line active:bg-surface-2"
          >
            <List size={16} color="#67635C" strokeWidth={1.9} />
            <Text className="font-label text-label-md text-ink">
              Stage Review ({activeBook.thoughtCount})
            </Text>
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}
