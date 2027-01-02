import { useRouter } from 'expo-router';
import {
  AudioWaveform,
  ChevronDown,
  Lock,
  Mic,
  MicOff,
  PhoneOff,
  RotateCcw,
  Sparkles,
} from 'lucide-react-native';
import React, { ComponentRef, useCallback, useEffect, useRef, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import Animated, {
  Easing,
  interpolate,
  SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BackButton, HomeButton } from '../components/BackButton';
import { MonoBadge } from '../components/Badges';
import { ProfileButton } from '../components/ProfileButton';
import { useTheiaStore } from '../lib/store';
import { isLiveVoiceSupported } from '../lib/voiceAudio';
import {
  LiveConnectionState,
  LiveDbStatus,
  LiveTranscriptItem,
  LiveVoiceSession,
} from '../lib/voiceSession';

function LiveVoiceOrb({
  state,
  level,
}: {
  state: LiveConnectionState;
  level: SharedValue<number>;
}) {
  const breathe = useSharedValue(0);
  const spin = useSharedValue(0);

  useEffect(() => {
    breathe.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 1900, easing: Easing.inOut(Easing.sin) }),
        withTiming(0, { duration: 1900, easing: Easing.inOut(Easing.sin) })
      ),
      -1,
      true
    );
    spin.value = withRepeat(
      withTiming(360, { duration: 14000, easing: Easing.linear }),
      -1,
      false
    );
  }, [breathe, spin]);

  const outerRingStyle = useAnimatedStyle(() => {
    const activeBoost = state === 'speaking' ? 0.16 : state === 'listening' ? 0.1 : 0.04;
    const scale = 1 + breathe.value * 0.08 + level.value * (0.28 + activeBoost);
    const opacity = state === 'error' || state === 'ended' ? 0.18 : 0.24 + level.value * 0.3;
    return {
      transform: [{ scale }],
      opacity,
    };
  });

  const lobeStyle = useAnimatedStyle(() => {
    const scale = 0.96 + breathe.value * 0.07 + level.value * 0.18;
    return {
      transform: [
        { rotate: `${spin.value}deg` },
        { scaleX: scale },
        { scaleY: 1 + (1 - breathe.value) * 0.06 + level.value * 0.12 },
      ],
    };
  });

  const coreStyle = useAnimatedStyle(() => {
    const scale = interpolate(breathe.value, [0, 1], [0.97, 1.04]) + level.value * 0.12;
    return {
      transform: [{ scale }],
    };
  });

  const isSpeaking = state === 'speaking';
  const isListening = state === 'listening';
  const isConnecting = state === 'connecting';

  const coreColor = isSpeaking
    ? '#B84E1E' // terracotta — Theia speaking
    : isListening
    ? '#005552' // deep forest teal — listening to reader
    : isConnecting
    ? '#DEAD55' // warm gold — connecting
    : '#67635C'; // calm stone — idle/ended

  const ringColor = isSpeaking ? '#F9ECE6' : isListening ? '#D7F0ED' : '#F2ECE1';
  const lobeColor = isSpeaking ? '#DEAD55' : isListening ? '#2A7A76' : '#9C698B';

  return (
    <View className="items-center justify-center h-56 w-56">
      {/* Reactive outer ambient halo */}
      <Animated.View
        style={[
          outerRingStyle,
          {
            position: 'absolute',
            width: 210,
            height: 210,
            borderRadius: 105,
            backgroundColor: ringColor,
            borderWidth: 1,
            borderColor: '#DFD9D0',
          },
        ]}
      />

      {/* Slowly rotating organic lobe */}
      <Animated.View
        style={[
          lobeStyle,
          {
            position: 'absolute',
            width: 152,
            height: 140,
            borderTopLeftRadius: 84,
            borderTopRightRadius: 68,
            borderBottomRightRadius: 88,
            borderBottomLeftRadius: 62,
            backgroundColor: lobeColor,
            opacity: isSpeaking || isListening ? 0.28 : 0.14,
          },
        ]}
      />

      {/* Tactile editorial center orb */}
      <Animated.View
        style={[
          coreStyle,
          {
            width: 118,
            height: 118,
            borderRadius: 59,
            backgroundColor: coreColor,
            borderWidth: 3,
            borderColor: '#FFFDF9',
            alignItems: 'center',
            justifyContent: 'center',
            shadowColor: '#172726',
            shadowOpacity: 0.18,
            shadowRadius: 18,
            shadowOffset: { width: 0, height: 8 },
            elevation: 6,
          },
        ]}
      >
        <AudioWaveform size={38} color="#FFFDF9" strokeWidth={2} />
      </Animated.View>
    </View>
  );
}

const STATE_COPY: Record<LiveConnectionState, { title: string; subtitle: string; badge: string }> = {
  idle: {
    title: 'Ready when you are',
    subtitle: 'Speak naturally, pause when ready, or jump in anytime.',
    badge: 'Ready',
  },
  connecting: {
    title: 'Connecting to Theia…',
    subtitle: 'Loading your book and chapter context.',
    badge: 'Connecting',
  },
  listening: {
    title: 'Listening…',
    subtitle: 'Share a thought — pause when you’re done.',
    badge: 'Listening',
  },
  speaking: {
    title: 'Theia is speaking',
    subtitle: 'Speak anytime to interrupt.',
    badge: 'Speaking',
  },
  error: {
    title: 'Couldn’t stay connected',
    subtitle: 'Tap Start Live Chat to retry, or switch to Classic Mic.',
    badge: 'Connection issue',
  },
  ended: {
    title: 'Session ended',
    subtitle: 'Your updates and thoughts are synced to your shelf.',
    badge: 'Ended',
  },
};

export default function LiveVoiceScreen() {
  const router = useRouter();
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const sessionRef = useRef<LiveVoiceSession | null>(null);
  const audioLevel = useSharedValue(0);

  const { token, isGuest, signOut, activeBook, refreshBootstrap } = useTheiaStore();

  const supported = isLiveVoiceSupported();
  const [connState, setConnState] = useState<LiveConnectionState>('idle');
  const [muted, setMuted] = useState(false);
  const [transcripts, setTranscripts] = useState<LiveTranscriptItem[]>([]);
  const [dbStatuses, setDbStatuses] = useState<LiveDbStatus[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const scrollToEnd = () => {
    setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 90);
  };

  const stopSession = useCallback(async () => {
    const active = sessionRef.current;
    sessionRef.current = null;
    if (active) {
      await active.stop('user_ended');
    }
    audioLevel.value = withTiming(0, { duration: 150 });
  }, [audioLevel]);

  const startSession = useCallback(async () => {
    if (!supported || isGuest) return;
    if (!token) {
      setErrorMsg('Please sign in first to start a live voice conversation.');
      setConnState('error');
      return;
    }

    await stopSession();
    setErrorMsg(null);
    setTranscripts([]);
    setDbStatuses([]);
    setMuted(false);

    const session = new LiveVoiceSession(token, activeBook?.id ?? null, {
      onStateChange: (next) => setConnState(next),
      onTranscript: (item) => {
        setTranscripts((prev) => {
          if (item.partial && prev.length > 0 && prev[prev.length - 1].role === item.role && prev[prev.length - 1].partial) {
            return [...prev.slice(0, -1), item];
          }
          return [...prev, item];
        });
        scrollToEnd();
      },
      onDbStatus: (status) => {
        setDbStatuses((prev) => {
          // Collapse "saving" → "saved" for the same action nicely while keeping recent receipts
          const next = [...prev.filter((s) => !(s.state === 'saving' && status.state === 'saved')), status];
          return next.slice(-3);
        });
      },
      onLevel: (rms) => {
        audioLevel.value = withSpring(rms, { damping: 14, stiffness: 180 });
      },
      onError: (msg) => setErrorMsg(msg),
      onEnded: () => {
        sessionRef.current = null;
        audioLevel.value = withTiming(0, { duration: 160 });
        void refreshBootstrap().catch(() => {});
      },
      onContextUpdated: () => {
        void refreshBootstrap().catch(() => {});
      },
    });
    sessionRef.current = session;
    await session.start();
  }, [supported, token, activeBook?.id, stopSession, refreshBootstrap, audioLevel]);

  useEffect(() => {
    if (supported && !isGuest) {
      void startSession();
    }
    return () => {
      void stopSession();
    };
    // Run once on mount; manual restart uses startSession directly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (isGuest) {
    return (
      <SafeAreaView className="flex-1 bg-background" edges={['top', 'bottom']}>
        <View
          className="flex-1 px-gutter-lg pt-gutter-sm pb-gutter-xl justify-between w-full self-center"
          style={Platform.OS === 'web' ? { maxWidth: 640 } : undefined}
        >
          <View className="flex-row items-center justify-between">
            <BackButton size={38} label="Back" />
            <HomeButton size={36} />
          </View>

          <View className="bg-surface border border-line rounded-2xl p-7 items-center gap-4">
            <View className="w-16 h-16 rounded-full bg-terracotta-soft border border-terracotta/30 items-center justify-center">
              <Lock size={26} color="#B84E1E" strokeWidth={2} />
            </View>
            <View className="px-3 py-1 rounded-full" style={{ backgroundColor: '#FBF1D6' }}>
              <Text className="font-mono-bold text-[10px] text-ink uppercase">
                Guest Mode
              </Text>
            </View>
            <Text className="font-headline text-headline-md text-ink text-center">
              Sign in to use Live Voice
            </Text>
            <Text className="font-body text-body-md text-ink-2 text-center leading-[22px]">
              Real-time Live Voice conversations require a free Theia account. In Guest Mode, you can still log thoughts with the Classic Mic and draft reviews on finished classics.
            </Text>

            <View className="w-full gap-2.5 pt-2">
              <Pressable
                onPress={async () => {
                  await signOut();
                  router.replace('/');
                }}
                className="w-full py-3.5 rounded-xl bg-primary items-center justify-center active:opacity-90"
              >
                <Text className="font-label text-label-lg text-on-primary">
                  Sign In / Create Account
                </Text>
              </Pressable>

              <Pressable
                onPress={() => router.replace('/capture')}
                className="w-full py-3 rounded-xl bg-terracotta-soft border border-terracotta/35 flex-row items-center justify-center gap-2 active:opacity-90"
              >
                <Mic size={16} color="#7A2F0D" strokeWidth={2.2} />
                <Text className="font-label text-label-md text-on-terracotta-soft">
                  Use Classic Mic Instead
                </Text>
              </Pressable>
            </View>
          </View>

          <View />
        </View>
      </SafeAreaView>
    );
  }

  const toggleMute = () => {
    const next = !muted;
    setMuted(next);
    sessionRef.current?.setMuted(next);
  };

  const copy = STATE_COPY[connState];
  const latestStatus = dbStatuses[dbStatuses.length - 1];

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'bottom']}>
      <View
        className="flex-1 justify-between px-gutter-lg pt-gutter-sm pb-gutter-md gap-gutter-sm w-full self-center"
        style={Platform.OS === 'web' ? { maxWidth: 680 } : undefined}
      >
        {/* Top Bar */}
        <View className="flex-row items-center justify-between gap-gutter-xs">
          <BackButton size={38} label="Back to Home" />

          <Pressable
            onPress={() => router.push('/select-book')}
            accessibilityLabel="Change book or chapter"
            className="flex-1 min-w-0 flex-row items-center justify-center gap-gutter-xs px-gutter-sm py-1.5 rounded-full bg-surface border border-line mx-1"
          >
            <Text
              className="font-label text-label-md text-ink"
              style={{ flexShrink: 1 }}
              numberOfLines={1}
            >
              {activeBook
                ? `${activeBook.shortTitle ?? activeBook.title} · Ch. ${activeBook.currentChapter}`
                : 'Live Session'}
            </Text>
            <ChevronDown size={14} color="#67635C" strokeWidth={2} />
          </Pressable>

          <View className="flex-row items-center gap-gutter-xs shrink-0">
            <HomeButton size={36} />
            <ProfileButton size={36} />
          </View>
        </View>

        {/* Clean Status Indicator + DB Receipt Chip */}
        <View className="flex-row items-center justify-between flex-wrap gap-2 pt-1">
          <View className="flex-row items-center gap-2 px-gutter-md py-1 rounded-full bg-surface border border-line">
            <View
              className={`w-2 h-2 rounded-full ${
                connState === 'listening'
                  ? 'bg-primary'
                  : connState === 'speaking'
                  ? 'bg-terracotta'
                  : connState === 'connecting'
                  ? 'bg-secondary'
                  : 'bg-muted'
              }`}
            />
            <Text className="font-label text-label-sm text-ink">
              {muted ? 'Muted' : copy.badge}
            </Text>
          </View>

          {latestStatus ? (
            <MonoBadge
              label={latestStatus.label.toUpperCase()}
              tone={
                latestStatus.state === 'saved'
                  ? 'success'
                  : latestStatus.state === 'error'
                  ? 'terracotta'
                  : 'neutral'
              }
            />
          ) : null}
        </View>

        {/* Center Orb + Editorial Prompt */}
        <View className="items-center justify-center py-gutter-sm gap-gutter-sm">
          <LiveVoiceOrb state={supported ? connState : 'idle'} level={audioLevel} />
          <View className="items-center gap-1 px-gutter-md">
            <Text className="font-headline text-headline-md text-ink text-center">
              {supported ? copy.title : 'Live Voice needs the Dev Build'}
            </Text>
            <Text className="font-body text-body-sm text-ink-2 text-center">
              {supported
                ? copy.subtitle
                : 'Live voice requires microphone access in a supported browser or the Android Dev Build APK.'}
            </Text>
          </View>
          {supported && errorMsg ? (
            <Pressable
              onPress={() => setErrorMsg(null)}
              className="w-full bg-terracotta-soft border border-terracotta/30 rounded-md px-gutter-md py-gutter-sm"
            >
              <Text className="font-body text-body-sm text-on-terracotta-soft text-center">
                {errorMsg}
              </Text>
            </Pressable>
          ) : null}
        </View>

        {/* Expo Go / Web Fallback Card vs Live Two-Way Transcript Stream */}
        {!supported ? (
          <View className="flex-1 justify-center">
            <View className="bg-surface border border-line rounded-lg p-gutter-lg gap-gutter-md">
              <View className="flex-row items-center gap-gutter-xs">
                <Sparkles size={16} color="#005552" />
                <Text className="font-title text-title-md text-ink">
                  Classic Push-to-Talk is ready
                </Text>
              </View>
              <Text className="font-body text-body-md text-ink-2">
                Your turn-based mic works right here in Expo Go with all 22 languages, chapter tracking, and instant receipts.
              </Text>
              <Pressable
                onPress={() => router.replace('/capture')}
                className="py-3 rounded-md bg-terracotta items-center active:opacity-90"
              >
                <Text className="font-label text-label-lg text-on-terracotta">
                  Open Classic Push-to-Talk →
                </Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <ScrollView
            ref={scrollRef}
            className="flex-1 bg-surface border border-line rounded-lg"
            contentContainerClassName="p-gutter-md gap-gutter-sm"
            showsVerticalScrollIndicator={false}
          >
            {transcripts.length === 0 ? (
              <View className="py-gutter-lg items-center px-gutter-md">
                <Text className="font-headline text-headline-md text-ink-2 text-center">
                  Use headphones for best experience
                </Text>
              </View>
            ) : (
              transcripts.map((item) => (
                <View
                  key={item.id}
                  className={
                    item.role === 'user'
                      ? 'self-end max-w-[86%] bg-primary-soft border border-primary/20 rounded-lg rounded-br-sm px-gutter-md py-gutter-sm gap-0.5'
                      : 'self-start max-w-[92%] bg-surface-2 border border-line rounded-lg rounded-bl-sm px-gutter-md py-gutter-sm gap-0.5'
                  }
                >
                  <Text
                    className={
                      item.role === 'user'
                        ? 'font-mono-bold text-[10px] text-on-primary-soft'
                        : 'font-mono-bold text-[10px] text-muted'
                    }
                  >
                    {item.role === 'user' ? 'YOU' : 'THEIA'}
                  </Text>
                  <Text
                    className={
                      item.role === 'user'
                        ? 'font-body text-body-md text-ink'
                        : 'font-headline-regular text-body-lg text-ink'
                    }
                  >
                    {item.text}
                  </Text>
                </View>
              ))
            )}
          </ScrollView>
        )}

        {/* Bottom Thumb-Zone Controls */}
        <View className="flex-row flex-wrap items-center justify-center gap-gutter-md pt-gutter-xs border-t border-line">
          {supported && (connState === 'listening' || connState === 'speaking' || connState === 'connecting') ? (
            <>
              <Pressable
                onPress={toggleMute}
                accessibilityLabel={muted ? 'Unmute microphone' : 'Mute microphone'}
                className={`w-14 h-14 rounded-full items-center justify-center border ${
                  muted
                    ? 'bg-secondary/30 border-warning'
                    : 'bg-surface border-line'
                }`}
              >
                {muted ? (
                  <MicOff size={22} color="#172726" />
                ) : (
                  <Mic size={22} color="#172726" />
                )}
              </Pressable>

              <Pressable
                onPress={() => void stopSession()}
                accessibilityLabel="End live call"
                className="flex-row items-center gap-2 px-gutter-xl py-4 rounded-full bg-danger active:opacity-90"
                style={{
                  shadowColor: '#172726',
                  shadowOpacity: 0.16,
                  shadowRadius: 10,
                  shadowOffset: { width: 0, height: 4 },
                  elevation: 4,
                }}
              >
                <PhoneOff size={20} color="#FFFFFF" />
                <Text className="font-label text-label-lg text-on-danger">
                  End
                </Text>
              </Pressable>
            </>
          ) : supported ? (
            <Pressable
              onPress={() => void startSession()}
              className="flex-row items-center gap-2 px-gutter-xl py-3.5 rounded-full bg-primary active:opacity-90"
            >
              <RotateCcw size={18} color="#FFFDF9" />
              <Text className="font-label text-label-lg text-on-primary">
                Start Live Chat
              </Text>
            </Pressable>
          ) : null}

          <Pressable
            onPress={() => {
              void stopSession();
              router.replace('/capture');
            }}
            className="px-gutter-md py-3 rounded-full bg-surface border border-line active:bg-surface-2"
          >
            <Text className="font-label text-label-sm text-ink">
              Classic Mic
            </Text>
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}
