import { useRouter } from 'expo-router';
import {
  AudioWaveform,
  BookMarked,
  Mic,
  Trophy,
  User,
} from 'lucide-react-native';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LiveToSongbirdOverlay } from './LiveToSongbirdMorph';

export interface AppShellProps {
  activeTab: 'home' | 'shelf' | 'tracker' | 'profile';
  onMicPress?: () => void;
  onNewBookPress?: () => void;
  children: React.ReactNode;
}

/**
 * Native Mobile Shell (iOS / Android):
 * Full-bleed view + elevated 5-tab bottom bar with Talk mic & Live Mockingjay signal morph.
 * Desktop web sidebar & pointer FX live cleanly in `AppShell.web.tsx`.
 */
export function AppShell({
  activeTab,
  onMicPress,
  children,
}: AppShellProps) {
  const router = useRouter();
  const reduced = useReducedMotion();
  const launchingLiveRef = useRef(false);
  const [liveMorphVisible, setLiveMorphVisible] = useState(false);

  const talkScale = useSharedValue(1);
  const liveScale = useSharedValue(1);
  const idleRingScale = useSharedValue(1);
  const idleRingOpacity = useSharedValue(0);
  const tapGoldScale = useSharedValue(1);
  const tapGoldOpacity = useSharedValue(0);
  const tapTealScale = useSharedValue(1);
  const tapTealOpacity = useSharedValue(0);

  const handleMic = () => {
    if (onMicPress) {
      onMicPress();
    } else {
      router.push('/capture');
    }
  };

  useEffect(() => {
    if (reduced) {
      idleRingScale.value = 1;
      idleRingOpacity.value = 0;
      return;
    }
    const easeOut = Easing.bezier(0.23, 1, 0.32, 1);
    idleRingScale.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 0 }),
        withTiming(1.56, {
          duration: 1500,
          easing: easeOut,
          reduceMotion: ReduceMotion.System,
        }),
        withTiming(1.56, { duration: 1700 })
      ),
      -1,
      false
    );
    idleRingOpacity.value = withRepeat(
      withSequence(
        withTiming(0.7, { duration: 120 }),
        withTiming(0, {
          duration: 1380,
          easing: easeOut,
          reduceMotion: ReduceMotion.System,
        }),
        withTiming(0, { duration: 1700 })
      ),
      -1,
      false
    );
  }, [reduced, idleRingScale, idleRingOpacity]);

  const handleLivePress = () => {
    if (launchingLiveRef.current) return;
    launchingLiveRef.current = true;
    if (reduced) {
      launchingLiveRef.current = false;
      router.push('/live');
      return;
    }
    const easeOut = Easing.bezier(0.23, 1, 0.32, 1);
    liveScale.value = withSequence(
      withTiming(0.94, { duration: 75, easing: easeOut }),
      withSpring(1.03, { dampingRatio: 0.72, duration: 220 }),
      withSpring(1, { dampingRatio: 0.85, duration: 200 })
    );
    tapGoldScale.value = 1;
    tapGoldOpacity.value = 0.88;
    tapGoldScale.value = withTiming(1.86, { duration: 420, easing: easeOut });
    tapGoldOpacity.value = withTiming(0, { duration: 420, easing: easeOut });

    tapTealScale.value = 1;
    tapTealOpacity.value = 0;
    tapTealScale.value = withDelay(
      70,
      withTiming(1.66, { duration: 420, easing: easeOut })
    );
    tapTealOpacity.value = withDelay(
      70,
      withSequence(
        withTiming(0.68, { duration: 30 }),
        withTiming(0, { duration: 390, easing: easeOut })
      )
    );

    setLiveMorphVisible(true);
  };

  const handleLiveMorphComplete = useCallback(() => {
    setLiveMorphVisible(false);
    launchingLiveRef.current = false;
    router.push('/live');
  }, [router]);

  const talkPressStyle = useAnimatedStyle(() => ({
    transform: [{ scale: talkScale.value }],
  }));
  const livePressStyle = useAnimatedStyle(() => ({
    transform: [{ scale: liveScale.value }],
  }));
  const idleRingStyle = useAnimatedStyle(() => ({
    transform: [{ scale: idleRingScale.value }],
    opacity: idleRingOpacity.value,
  }));
  const tapGoldStyle = useAnimatedStyle(() => ({
    transform: [{ scale: tapGoldScale.value }],
    opacity: tapGoldOpacity.value,
  }));
  const tapTealStyle = useAnimatedStyle(() => ({
    transform: [{ scale: tapTealScale.value }],
    opacity: tapTealOpacity.value,
  }));

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'bottom']}>
      <View className="flex-1 justify-between">
        <View className="flex-1 min-w-0">{children}</View>

        {/* Elevated 5-Tab Bottom Navigation Bar */}
        <View
          className="bg-surface border-t border-line px-gutter-md pt-2 pb-gutter-sm flex-row items-end justify-between"
          style={{
            shadowColor: '#172726',
            shadowOpacity: 0.05,
            shadowRadius: 10,
            shadowOffset: { width: 0, height: -2 },
            elevation: 6,
          }}
        >
          <Pressable
            onPress={() => router.replace('/shelf')}
            className="flex-1 min-w-0 items-center gap-1 py-1"
          >
            <BookMarked
              size={20}
              color={activeTab === 'shelf' || activeTab === 'home' ? '#005552' : '#67635C'}
              strokeWidth={activeTab === 'shelf' || activeTab === 'home' ? 2.2 : 1.8}
            />
            <Text
              numberOfLines={1}
              className={`font-label text-[10px] ${
                activeTab === 'shelf' || activeTab === 'home' ? 'text-primary' : 'text-ink-2'
              }`}
            >
              Shelf
            </Text>
          </Pressable>

          <View className="flex-row items-end gap-2 -mt-7 px-1 shrink-0">
            <Animated.View style={talkPressStyle} className="items-center gap-0.5">
              <Pressable
                onPress={handleMic}
                onPressIn={() => {
                  if (!reduced) {
                    talkScale.value = withTiming(0.94, { duration: 90 });
                  }
                }}
                onPressOut={() => {
                  if (!reduced) {
                    talkScale.value = withSpring(1, {
                      dampingRatio: 0.85,
                      duration: 200,
                    });
                  }
                }}
                accessibilityLabel="Start classic push-to-talk turn"
                className="w-14 h-14 rounded-full bg-terracotta border-4 border-background items-center justify-center active:opacity-90"
                style={{
                  shadowColor: '#172726',
                  shadowOpacity: 0.18,
                  shadowRadius: 10,
                  shadowOffset: { width: 0, height: 4 },
                  elevation: 5,
                }}
              >
                <Mic size={22} color="#FFFFFF" strokeWidth={2.2} />
              </Pressable>
              <Text className="font-label text-[9px] text-terracotta">Talk</Text>
            </Animated.View>

            <View className="items-center gap-0.5">
              <View
                style={{
                  width: 56,
                  height: 56,
                  alignItems: 'center',
                  justifyContent: 'center',
                  position: 'relative',
                }}
              >
                <Animated.View
                  pointerEvents="none"
                  style={[
                    idleRingStyle,
                    {
                      position: 'absolute',
                      width: 56,
                      height: 56,
                      borderRadius: 28,
                      borderWidth: 1.5,
                      borderColor: '#DEAD55',
                    },
                  ]}
                />
                <Animated.View
                  pointerEvents="none"
                  style={[
                    tapGoldStyle,
                    {
                      position: 'absolute',
                      width: 56,
                      height: 56,
                      borderRadius: 28,
                      borderWidth: 2,
                      borderColor: '#DEAD55',
                    },
                  ]}
                />
                <Animated.View
                  pointerEvents="none"
                  style={[
                    tapTealStyle,
                    {
                      position: 'absolute',
                      width: 56,
                      height: 56,
                      borderRadius: 28,
                      borderWidth: 2,
                      borderColor: '#005552',
                    },
                  ]}
                />
                <Animated.View style={livePressStyle}>
                  <Pressable
                    onPress={handleLivePress}
                    accessibilityLabel="Start live voice chat"
                    className="w-14 h-14 rounded-full bg-primary border-4 border-background items-center justify-center active:opacity-90"
                    style={{
                      shadowColor: '#172726',
                      shadowOpacity: 0.18,
                      shadowRadius: 10,
                      shadowOffset: { width: 0, height: 4 },
                      elevation: 5,
                    }}
                  >
                    <AudioWaveform size={22} color="#FFFCF6" strokeWidth={2.2} />
                  </Pressable>
                </Animated.View>
              </View>
              <Text className="font-label text-[9px] text-primary">Live</Text>
            </View>
          </View>

          <Pressable
            onPress={() => router.push('/tracker')}
            className="flex-1 min-w-0 items-center gap-1 py-1"
          >
            <Trophy
              size={20}
              color={activeTab === 'tracker' ? '#005552' : '#67635C'}
              strokeWidth={activeTab === 'tracker' ? 2.2 : 1.8}
            />
            <Text
              numberOfLines={1}
              className={`font-label text-[10px] ${
                activeTab === 'tracker' ? 'text-primary' : 'text-ink-2'
              }`}
            >
              Ranks
            </Text>
          </Pressable>

          <Pressable
            onPress={() => router.push('/profile')}
            className="flex-1 min-w-0 items-center gap-1 py-1"
          >
            <User
              size={20}
              color={activeTab === 'profile' ? '#005552' : '#67635C'}
              strokeWidth={activeTab === 'profile' ? 2.2 : 1.8}
            />
            <Text
              numberOfLines={1}
              className={`font-label text-[10px] ${
                activeTab === 'profile' ? 'text-primary' : 'text-ink-2'
              }`}
            >
              Profile
            </Text>
          </Pressable>
        </View>
      </View>

      <Modal
        visible={liveMorphVisible}
        transparent
        animationType="none"
        statusBarTranslucent
        onRequestClose={() => {
          setLiveMorphVisible(false);
          launchingLiveRef.current = false;
        }}
      >
        <LiveToSongbirdOverlay
          visible={liveMorphVisible}
          onComplete={handleLiveMorphComplete}
        />
      </Modal>
    </SafeAreaView>
  );
}
