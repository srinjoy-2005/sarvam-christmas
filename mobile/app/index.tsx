import { useFocusEffect, useRouter } from 'expo-router';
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
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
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
import { MicToSpecsOverlay } from '../components/MicToSpecsMorph';
import { ProfileButton } from '../components/ProfileButton';
import { API_BASE_URL } from '../lib/api';
import { useMarginStore } from '../lib/store';

export default function AgentHomeScreen() {
  const router = useRouter();
  const {
    authReady,
    isAuthenticated,
    isLoading,
    error,
    clearError,
    signIn,
    refreshBootstrap,
    activeBook,
    getNotesForBook,
  } = useMarginStore();

  const [email, setEmail] = useState('');
  const [signingIn, setSigningIn] = useState(false);
  const [isMorphing, setIsMorphing] = useState(false);

  // Reset overlay cleanly whenever returning to Home from Capture
  useFocusEffect(
    useCallback(() => {
      setIsMorphing(false);
    }, [])
  );

  const handleMicPress = () => {
    if (isMorphing) return;
    setIsMorphing(true);
  };

  const handleMorphComplete = useCallback(() => {
    router.push('/capture');
  }, [router]);

  const bookNotes = activeBook ? getNotesForBook(activeBook.id) : [];
  const recentNotes = bookNotes.slice(0, 2);

  const pulseScale = useSharedValue(1);
  const bounceY = useSharedValue(0);
  useEffect(() => {
    pulseScale.value = withRepeat(
      withSequence(
        withTiming(1.06, { duration: 900, easing: Easing.inOut(Easing.ease) }),
        withTiming(1, { duration: 900, easing: Easing.inOut(Easing.ease) })
      ),
      -1,
      true
    );
    bounceY.value = withRepeat(
      withSequence(
        withTiming(-8, { duration: 520, easing: Easing.out(Easing.quad) }),
        withTiming(0, { duration: 520, easing: Easing.in(Easing.bounce) }),
        withTiming(0, { duration: 1400 })
      ),
      -1,
      false
    );
  }, [pulseScale, bounceY]);

  const pulseStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: bounceY.value }, { scale: pulseScale.value }],
  }));

  const handleSignIn = async () => {
    const trimmed = email.trim();
    if (!trimmed) return;
    setSigningIn(true);
    try {
      await signIn(trimmed);
    } catch {
      // Error surfaced via store.error
    } finally {
      setSigningIn(false);
    }
  };

  if (!authReady) {
    return (
      <SafeAreaView className="flex-1 bg-background items-center justify-center">
        <ActivityIndicator color="#005552" size="large" />
      </SafeAreaView>
    );
  }

  if (!isAuthenticated) {
    return (
      <SafeAreaView className="flex-1 bg-background" edges={['top', 'bottom']}>
        <View className="flex-1 justify-center px-gutter-lg gap-gutter-lg">
          <View className="flex-row items-center gap-gutter-sm">
            <View className="w-10 h-10 rounded-full border border-ink bg-surface items-center justify-center">
              <Text className="font-title-italic text-title-md text-ink">M</Text>
            </View>
            <Text className="font-headline text-headline-md text-ink">Margin</Text>
          </View>

          <Text className="font-headline text-display-lg-mobile text-ink">
            Your voice-first reading companion.
          </Text>

          <View className="bg-surface border border-line rounded-lg p-gutter-lg gap-gutter-md">
            <Text className="font-label text-label-md text-ink-2">
              SIGN IN (DEV LOGIN)
            </Text>
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="you@example.com"
              placeholderTextColor="#757069"
              autoCapitalize="none"
              keyboardType="email-address"
              onSubmitEditing={handleSignIn}
              className="font-body text-body-md text-ink bg-background border border-line rounded-DEFAULT px-gutter-md py-gutter-sm"
            />

            {error && (
              <Text className="font-body text-body-sm text-danger">{error}</Text>
            )}

            <Pressable
              onPress={handleSignIn}
              disabled={signingIn || !email.trim()}
              className={`py-gutter-md rounded-md items-center ${
                signingIn || !email.trim() ? 'bg-line' : 'bg-primary'
              }`}
            >
              {signingIn ? (
                <ActivityIndicator color="#FFFCF6" />
              ) : (
                <Text className="font-label text-label-lg text-on-primary">
                  Continue →
                </Text>
              )}
            </Pressable>

            <Text className="font-mono text-[11px] text-muted">
              Backend: {API_BASE_URL}
            </Text>
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'bottom']}>
      <View className="flex-1 px-gutter-lg pt-gutter-sm pb-gutter-md justify-between">
        <ScrollView
          className="flex-1"
          contentContainerClassName="gap-gutter-lg pb-gutter-lg"
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isLoading}
              onRefresh={() => void refreshBootstrap()}
              tintColor="#005552"
            />
          }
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

              <View className="flex-row items-center gap-gutter-sm">
                <Pressable
                  onPress={() => router.push('/shelf')}
                  accessibilityLabel="Open Shelf"
                  className="w-9 h-9 rounded-full bg-surface border border-line items-center justify-center active:bg-surface-2"
                >
                  <BookMarked size={17} color="#172726" strokeWidth={1.8} />
                </Pressable>
                <ProfileButton size={36} />
              </View>
            </View>

            {/* Active Book Pill & Quick Actions */}
            <View className="flex-row items-center justify-between pt-gutter-sm border-t border-line">
              <Pressable
                onPress={() => router.push('/select-book')}
                accessibilityLabel="Change active book or chapter"
                className="flex-row items-center gap-gutter-xs px-gutter-md py-1.5 rounded-full bg-surface border border-line active:bg-surface-2"
              >
                <Text className="font-label text-label-md text-ink">
                  {activeBook
                    ? `${activeBook.shortTitle ?? activeBook.title} · Ch. ${activeBook.currentChapter}`
                    : 'Start a book'}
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

            {error && (
              <Pressable
                onPress={clearError}
                className="bg-terracotta-soft border border-terracotta/30 rounded-md px-gutter-md py-gutter-sm"
              >
                <Text className="font-body text-body-sm text-on-terracotta-soft">
                  {error} (tap to dismiss)
                </Text>
              </Pressable>
            )}

            {/* Stacked Status & Audio Recap Card */}
            <View className="bg-surface-2 border border-line rounded-lg overflow-hidden">
              <View className="px-gutter-lg py-gutter-md flex-row items-center justify-between gap-gutter-sm">
                <View className="flex-row items-center gap-gutter-md flex-1">
                  <Calendar size={18} color="#005552" strokeWidth={1.9} />
                  <View className="flex-1">
                    <Text className="font-label text-label-lg text-ink">
                      {activeBook
                        ? `${activeBook.thoughtCount} thoughts saved`
                        : 'Connected to backend'}
                    </Text>
                    <Text className="font-body text-body-sm text-ink-2">
                      Pull down anytime to sync
                    </Text>
                  </View>
                </View>

                <Pressable
                  onPress={() => router.push('/shelf')}
                  className="px-gutter-md py-1.5 rounded-full bg-surface border border-line active:bg-primary-soft"
                >
                  <Text className="font-label text-label-md text-primary">Shelf</Text>
                </Pressable>
              </View>

              {activeBook && (
                <Pressable
                  onPress={() => router.push('/recap-sheet')}
                  className="px-gutter-lg py-gutter-md border-t border-line flex-row items-center justify-between active:bg-surface"
                >
                  <View className="flex-row items-center gap-gutter-md">
                    <Headphones size={18} color="#B84E1E" strokeWidth={1.9} />
                    <Text className="font-body text-body-md text-ink">
                      Catch me up · Audio recap (Ch. 1–{activeBook.currentChapter})
                    </Text>
                  </View>
                  <PlayCircle size={22} color="#B84E1E" strokeWidth={1.8} />
                </Pressable>
              )}
            </View>
          </View>

          {/* Editorial Serif Prompt */}
          <View className="pt-gutter-sm">
            <Text className="font-headline text-display-lg-mobile text-ink">
              {activeBook
                ? `Back to Chapter ${activeBook.currentChapter} of ${activeBook.shortTitle ?? activeBook.title}, or starting something else?`
                : 'What are you reading today? Tap the mic or type to start.'}
            </Text>
          </View>

          {/* Last 2 Saved Thought Cards (real DB rows) */}
          {recentNotes.length > 0 ? (
            <View className="gap-gutter-md">
              {recentNotes.map((note, idx) => (
                <Pressable
                  key={note.id}
                  onPress={() =>
                    activeBook && router.push(`/stage/${activeBook.id}`)
                  }
                  className="bg-surface border border-line rounded-lg p-gutter-lg gap-gutter-sm active:bg-surface-2"
                >
                  <Text className="font-title-italic text-title-md text-primary">
                    {`0${idx + 1}`}
                  </Text>

                  <View className="flex-row items-center gap-gutter-sm flex-wrap">
                    <MonoBadge label={`CH. ${note.chapter}`} />
                    {note.tags[0] && (
                      <MonoBadge label={note.tags[0]} tone="surface" />
                    )}
                  </View>

                  <Text className="font-body text-body-md text-ink">
                    {note.cleanedNote}
                  </Text>

                  <Text className="font-mono-bold text-[11px] tracking-[0.5px] text-muted">
                    {note.timestampLabel}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : (
            <View className="bg-surface border border-line rounded-lg p-gutter-lg gap-gutter-xs">
              <Text className="font-title text-title-md text-ink">
                No thoughts logged yet
              </Text>
              <Text className="font-body text-body-sm text-ink-2">
                Try saying “Starting Piranesi chapter 1” or tap the keyboard to type your first note.
              </Text>
            </View>
          )}
        </ScrollView>

        {/* Bottom Thumb Zone */}
        <View className="pt-gutter-md border-t border-line flex-row items-center justify-between gap-gutter-sm">
          <Pressable
            onPress={() => router.push({ pathname: '/capture', params: { mode: 'text' } })}
            accessibilityLabel="Type a thought"
            className="w-11 h-11 rounded-full bg-surface border border-line items-center justify-center active:bg-surface-2"
          >
            <Keyboard size={18} color="#172726" strokeWidth={1.8} />
          </Pressable>

          <Animated.View style={pulseStyle}>
            <Pressable
              onPress={handleMicPress}
              disabled={isMorphing}
              accessibilityLabel="Start voice turn"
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
            onPress={() =>
              activeBook
                ? router.push(`/stage/${activeBook.id}`)
                : router.push('/select-book')
            }
            className="flex-row items-center gap-gutter-xs px-gutter-md py-2.5 rounded-full bg-surface border border-line active:bg-surface-2"
          >
            <List size={16} color="#67635C" strokeWidth={1.9} />
            <Text className="font-label text-label-md text-ink">
              Stage Review ({activeBook?.thoughtCount ?? 0})
            </Text>
          </Pressable>
        </View>
      </View>

      <MicToSpecsOverlay
        visible={isMorphing}
        onComplete={handleMorphComplete}
      />
    </SafeAreaView>
  );
}
