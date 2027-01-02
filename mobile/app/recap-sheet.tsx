import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useRouter } from 'expo-router';
import { Pause, Play, ShieldCheck, Volume2 } from 'lucide-react-native';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BackButton } from '../components/BackButton';
import { SourceChip } from '../components/Badges';
import { BookCover } from '../components/BookCover';
import { useTheiaStore } from '../lib/store';

const SPEEDS = [1, 1.25, 1.5];

function formatTime(sec: number) {
  const safe = Number.isFinite(sec) && sec > 0 ? sec : 0;
  const m = Math.floor(safe / 60);
  const s = Math.floor(safe % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export default function RecapSheetScreen() {
  const router = useRouter();
  const { activeBook, recaps, generateRecap } = useTheiaStore();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [speedIdx, setSpeedIdx] = useState(0);

  // Web Speech API fallback when audioUri is null (e.g. Guest Mode / local playback)
  const [speechPlaying, setSpeechPlaying] = useState(false);
  const [speechSegmentIdx, setSpeechSegmentIdx] = useState<number>(0);
  const [speechElapsed, setSpeechElapsed] = useState<number>(0);
  const speechActiveRef = useRef(false);

  const recap = activeBook ? recaps[activeBook.id] ?? null : null;
  const player = useAudioPlayer(recap?.audioUri ?? null);
  const status = useAudioPlayerStatus(player);
  const speed = SPEEDS[speedIdx];

  const hasWebSpeech =
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    typeof window.speechSynthesis !== 'undefined';
  const usingSpeechFallback = Boolean(recap && !recap.audioUri && hasWebSpeech);
  const canPlay = Boolean(recap?.audioUri || usingSpeechFallback);

  const stopSpeech = useCallback(() => {
    speechActiveRef.current = false;
    setSpeechPlaying(false);
    if (Platform.OS === 'web' && typeof window !== 'undefined' && window.speechSynthesis) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignore speech synthesis errors
      }
    }
  }, []);

  useEffect(() => {
    return () => {
      stopSpeech();
    };
  }, [stopSpeech]);

  useEffect(() => {
    if (!speechPlaying || !recap) return;
    const timer = setInterval(() => {
      setSpeechElapsed((prev) => Math.min(recap.durationSeconds, prev + 0.5 * speed));
    }, 500);
    return () => clearInterval(timer);
  }, [speechPlaying, recap, speed]);

  const speakFromIndex = useCallback(
    (startIdx: number, rate: number) => {
      if (!recap || !hasWebSpeech) return;
      const synth = window.speechSynthesis;
      synth.cancel();
      if (startIdx >= recap.segments.length) {
        speechActiveRef.current = false;
        setSpeechPlaying(false);
        setSpeechElapsed(recap.durationSeconds);
        return;
      }
      speechActiveRef.current = true;
      setSpeechPlaying(true);
      setSpeechSegmentIdx(startIdx);
      setSpeechElapsed(recap.segments[startIdx]?.startSec ?? 0);

      const seg = recap.segments[startIdx];
      const utter = new SpeechSynthesisUtterance(seg.text);
      utter.rate = rate;
      utter.lang = 'en-IN';
      utter.onend = () => {
        if (!speechActiveRef.current) return;
        speakFromIndex(startIdx + 1, rate);
      };
      utter.onerror = () => {
        speechActiveRef.current = false;
        setSpeechPlaying(false);
      };
      synth.speak(utter);
    },
    [recap, hasWebSpeech]
  );

  useEffect(() => {
    if (!activeBook || recap || activeBook.thoughtCount === 0) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    generateRecap(activeBook.id)
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to generate recap');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [activeBook, recap, generateRecap]);

  const isPlaying = usingSpeechFallback ? speechPlaying : status.playing;
  const totalSec =
    !usingSpeechFallback && status.duration > 0
      ? status.duration
      : recap?.durationSeconds ?? 1;
  const positionSec = usingSpeechFallback ? speechElapsed : status.currentTime ?? 0;
  const progressPct = Math.min(100, (positionSec / Math.max(1, totalSec)) * 100);

  const togglePlay = () => {
    if (recap?.audioUri) {
      if (status.playing) {
        player.pause();
      } else {
        player.setPlaybackRate(speed);
        player.play();
      }
      return;
    }
    if (usingSpeechFallback && recap) {
      if (speechPlaying) {
        stopSpeech();
      } else {
        const startIdx =
          speechSegmentIdx >= recap.segments.length ? 0 : speechSegmentIdx;
        speakFromIndex(startIdx, speed);
      }
    }
  };

  const cycleSpeed = () => {
    const nextIdx = (speedIdx + 1) % SPEEDS.length;
    setSpeedIdx(nextIdx);
    const nextRate = SPEEDS[nextIdx];
    if (recap?.audioUri) {
      player.setPlaybackRate(nextRate);
    } else if (usingSpeechFallback && speechPlaying) {
      speakFromIndex(speechSegmentIdx, nextRate);
    }
  };

  const seekBy = (delta: number) => {
    if (recap?.audioUri) {
      void player.seekTo(Math.max(0, Math.min(totalSec, positionSec + delta)));
      return;
    }
    if (usingSpeechFallback && recap) {
      const nextIdx = Math.max(
        0,
        Math.min(recap.segments.length - 1, speechSegmentIdx + (delta < 0 ? -1 : 1))
      );
      if (speechPlaying) {
        speakFromIndex(nextIdx, speed);
      } else {
        setSpeechSegmentIdx(nextIdx);
        setSpeechElapsed(recap.segments[nextIdx]?.startSec ?? 0);
      }
    }
  };

  const closeSheet = () => {
    stopSpeech();
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace(Platform.OS === 'web' ? '/shelf' : '/');
    }
  };

  if (!activeBook) {
    return (
      <SafeAreaView className="flex-1 bg-ink/30 justify-end items-center">
        <View
          className="bg-surface rounded-t-xl p-gutter-xl gap-gutter-md w-full"
          style={Platform.OS === 'web' ? { maxWidth: 720 } : undefined}
        >
          <View className="flex-row items-center justify-between gap-gutter-sm">
            <Text className="font-headline text-headline-md text-ink flex-1 min-w-0">
              Select a book first
            </Text>
            <BackButton variant="close" surface="surface-2" size={34} />
          </View>
          <Pressable
            onPress={closeSheet}
            className="bg-primary py-gutter-md rounded-md items-center"
          >
            <Text className="font-label text-label-md text-on-primary">Close</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-ink/30 justify-end items-center" edges={['top']}>
      {/* Tappable backdrop + dimmed context preview */}
      <Pressable
        onPress={closeSheet}
        className="px-gutter-lg pt-gutter-md pb-gutter-md w-full"
        style={Platform.OS === 'web' ? { maxWidth: 720 } : undefined}
      >
        <View className="bg-inverse rounded-xl p-gutter-lg items-center gap-gutter-xs border border-line/20">
          <Text className="font-mono-bold text-[11px] tracking-[0.8px] text-on-inverse">
            — AUDIO RECAP —
          </Text>
          <Text className="font-headline text-headline-md text-on-inverse text-center">
            {activeBook.shortTitle ?? activeBook.title}
          </Text>
          <Text className="font-title-italic text-body-sm text-on-inverse/90">
            Up to Ch. {activeBook.currentChapter}
          </Text>
        </View>
      </Pressable>

      {/* Bottom Sheet */}
      <View
        className="flex-1 bg-surface border-t border-x border-line rounded-t-2xl px-gutter-xl pt-gutter-md pb-gutter-xl justify-between w-full"
        style={{
          maxWidth: Platform.OS === 'web' ? 720 : undefined,
          shadowColor: '#172726',
          shadowOpacity: 0.12,
          shadowRadius: 16,
          shadowOffset: { width: 0, height: -4 },
          elevation: 8,
        }}
      >
        <Pressable
          onPress={closeSheet}
          accessibilityLabel="Close recap sheet"
          className="items-center pb-gutter-md"
        >
          <View className="w-10 h-1 rounded-full bg-line" />
        </Pressable>

        <View className="flex-row items-start justify-between gap-gutter-md pb-gutter-lg">
          <View className="flex-row items-center gap-gutter-md flex-1 min-w-0">
            <BookCover book={activeBook} width={56} height={80} />
            <View className="flex-1 min-w-0 gap-gutter-sm">
              <Text className="font-headline text-headline-md text-ink">
                Your Recap · Up to Ch. {activeBook.currentChapter}
              </Text>
              {recap && (
                <View className="flex-row flex-wrap items-center gap-2">
                  <View className="flex-row items-center gap-1.5 px-gutter-md py-1 rounded-full bg-success-soft self-start max-w-full">
                    <ShieldCheck size={14} color="#1B5E37" strokeWidth={2.2} />
                    <Text
                      className="font-label text-label-sm text-on-success-soft"
                      style={{ flexShrink: 1 }}
                    >
                      From {recap.noteCount} of your notes
                    </Text>
                  </View>
                  {usingSpeechFallback && (
                    <View className="flex-row items-center gap-1 px-2.5 py-1 rounded-full bg-primary-soft">
                      <Volume2 size={12} color="#004340" />
                      <Text className="font-mono-bold text-[10px] text-on-primary-soft">
                        LOCAL VOICE PREVIEW
                      </Text>
                    </View>
                  )}
                </View>
              )}
            </View>
          </View>
          <BackButton variant="close" surface="surface-2" size={34} label="Close recap" />
        </View>

        <ScrollView
          className="flex-1"
          contentContainerClassName="gap-gutter-lg pb-gutter-lg"
          showsVerticalScrollIndicator={false}
        >
          {activeBook.thoughtCount === 0 && !loading && !recap && (
            <View className="bg-surface-2 border border-line rounded-lg p-gutter-lg gap-gutter-sm items-center">
              <Text className="font-title text-title-md text-ink text-center">
                No thoughts yet for a recap
              </Text>
              <Text className="font-body text-body-sm text-ink-2 text-center">
                Log a thought for Chapter {activeBook.currentChapter} to play an audio recap.
              </Text>
              <Pressable
                onPress={() => {
                  router.replace('/capture');
                }}
                className="px-gutter-lg py-2 rounded-md bg-terracotta mt-1"
              >
                <Text className="font-label text-label-md text-on-terracotta">
                  Log your first thought
                </Text>
              </Pressable>
            </View>
          )}

          {loading && !recap && (
            <View className="py-gutter-xl items-center gap-gutter-sm">
              <ActivityIndicator color="#B84E1E" size="large" />
              <Text className="font-body text-body-md text-ink-2">
                Generating your spoken recap with Bulbul…
              </Text>
            </View>
          )}

          {error && (
            <View className="bg-terracotta-soft border border-terracotta/30 rounded-md p-gutter-md gap-gutter-sm">
              <Text className="font-body text-body-sm text-on-terracotta-soft">
                {error}
              </Text>
              <Pressable
                onPress={() => {
                  setError(null);
                  setLoading(true);
                  generateRecap(activeBook.id)
                    .catch((err) =>
                      setError(err instanceof Error ? err.message : 'Retry failed')
                    )
                    .finally(() => setLoading(false));
                }}
                className="self-start px-gutter-md py-1.5 rounded-DEFAULT bg-surface border border-line"
              >
                <Text className="font-label text-label-sm text-ink">Retry</Text>
              </Pressable>
            </View>
          )}

          {recap?.segments.map((seg, idx) => {
            const isActive = usingSpeechFallback
              ? speechPlaying && speechSegmentIdx === idx
              : positionSec >= seg.startSec && positionSec < seg.endSec;
            return (
              <Pressable
                key={seg.id}
                onPress={() => {
                  if (recap.audioUri) {
                    void player.seekTo(seg.startSec);
                  } else if (usingSpeechFallback) {
                    speakFromIndex(idx, speed);
                  }
                }}
                className={
                  isActive
                    ? 'bg-primary-soft rounded-md p-gutter-md'
                    : 'px-1'
                }
              >
                <Text
                  className={`font-headline-regular text-body-lg ${
                    isActive ? 'text-ink' : 'text-ink-2'
                  }`}
                >
                  <SourceChip
                    label={seg.label}
                    tone={isActive ? 'primary' : 'neutral'}
                  />{' '}
                  {seg.text}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View className="pt-gutter-md border-t border-line gap-gutter-md">
          <View className="flex-row items-center gap-gutter-md">
            <View className="flex-1 h-1.5 bg-surface-2 rounded-full overflow-hidden">
              <View
                className="h-full bg-terracotta rounded-full"
                style={{ width: `${progressPct}%` }}
              />
            </View>
            <Text className="font-mono-bold text-[11px] text-ink-2">
              {formatTime(positionSec)} / {formatTime(recap?.durationSeconds ?? 0)}
            </Text>
          </View>

          <View className="flex-row items-center justify-between">
            <Pressable
              onPress={() => seekBy(-10)}
              className="px-gutter-md py-2 rounded-md bg-surface-2 border border-line active:bg-line/40"
            >
              <Text className="font-mono text-mono-md text-ink">-10s</Text>
            </Pressable>

            <Pressable
              onPress={togglePlay}
              disabled={!canPlay}
              accessibilityLabel={isPlaying ? 'Pause recap' : 'Play recap'}
              className={`w-12 h-12 rounded-full items-center justify-center ${
                canPlay ? 'bg-terracotta' : 'bg-line'
              }`}
            >
              {isPlaying ? (
                <Pause size={22} color="#FFFFFF" fill="#FFFFFF" />
              ) : (
                <Play size={22} color="#FFFFFF" fill="#FFFFFF" />
              )}
            </Pressable>

            <Pressable
              onPress={cycleSpeed}
              className="px-gutter-md py-2 rounded-md bg-inverse active:opacity-90"
            >
              <Text className="font-mono text-mono-md text-on-inverse">
                {speed}x
              </Text>
            </Pressable>
          </View>
        </View>
      </View>
    </SafeAreaView>
  );
}
