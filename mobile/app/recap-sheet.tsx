import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useRouter } from 'expo-router';
import { Pause, Play, ShieldCheck } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BackButton } from '../components/BackButton';
import { SourceChip } from '../components/Badges';
import { BookCover } from '../components/BookCover';
import { useMarginStore } from '../lib/store';

const SPEEDS = [1, 1.25, 1.5];

function formatTime(sec: number) {
  const safe = Number.isFinite(sec) && sec > 0 ? sec : 0;
  const m = Math.floor(safe / 60);
  const s = Math.floor(safe % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export default function RecapSheetScreen() {
  const router = useRouter();
  const { activeBook, recaps, generateRecap } = useMarginStore();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [speedIdx, setSpeedIdx] = useState(0);

  const recap = activeBook ? recaps[activeBook.id] ?? null : null;
  const player = useAudioPlayer(recap?.audioUri ?? null);
  const status = useAudioPlayerStatus(player);
  const speed = SPEEDS[speedIdx];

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

  const totalSec =
    status.duration > 0 ? status.duration : recap?.durationSeconds ?? 1;
  const positionSec = status.currentTime ?? 0;
  const progressPct = Math.min(100, (positionSec / totalSec) * 100);

  const togglePlay = () => {
    if (!recap?.audioUri) return;
    if (status.playing) {
      player.pause();
    } else {
      player.setPlaybackRate(speed);
      player.play();
    }
  };

  const cycleSpeed = () => {
    const nextIdx = (speedIdx + 1) % SPEEDS.length;
    setSpeedIdx(nextIdx);
    if (recap?.audioUri) {
      player.setPlaybackRate(SPEEDS[nextIdx]);
    }
  };

  const seekBy = (delta: number) => {
    if (!recap?.audioUri) return;
    void player.seekTo(Math.max(0, Math.min(totalSec, positionSec + delta)));
  };

  const closeSheet = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/');
    }
  };

  if (!activeBook) {
    return (
      <SafeAreaView className="flex-1 bg-ink/30 justify-end">
        <View className="bg-surface rounded-t-xl p-gutter-xl gap-gutter-md">
          <View className="flex-row items-center justify-between gap-gutter-sm">
            <Text className="font-headline text-headline-md text-ink">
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
    <SafeAreaView className="flex-1 bg-ink/30 justify-end" edges={['top']}>
      {/* Tappable backdrop + dimmed home context preview */}
      <Pressable
        onPress={closeSheet}
        className="px-gutter-lg pt-gutter-md pb-gutter-md"
      >
        <View className="bg-inverse rounded-lg p-gutter-lg items-center gap-gutter-xs border border-line/20">
          <Text className="font-mono-bold text-[11px] tracking-[0.8px] text-on-inverse">
            — AUDIO RECAP —
          </Text>
          <Text className="font-headline text-headline-md text-on-inverse">
            {activeBook.shortTitle ?? activeBook.title}
          </Text>
          <Text className="font-title-italic text-body-sm text-on-inverse/90">
            Up to Ch. {activeBook.currentChapter}
          </Text>
        </View>
      </Pressable>

      {/* Bottom Sheet */}
      <View
        className="flex-1 bg-surface border-t border-x border-line rounded-t-xl px-gutter-xl pt-gutter-md pb-gutter-xl justify-between"
        style={{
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
          <View className="flex-row items-center gap-gutter-md flex-1">
            <BookCover book={activeBook} width={56} height={80} />
            <View className="flex-1 gap-gutter-sm">
              <Text className="font-headline text-headline-md text-ink">
                Your Recap · Up to Ch. {activeBook.currentChapter}
              </Text>
              {recap && (
                <View className="flex-row items-center gap-1.5 px-gutter-md py-1 rounded-full bg-success-soft self-start">
                  <ShieldCheck size={14} color="#1B5E37" strokeWidth={2.2} />
                  <Text className="font-label text-label-sm text-on-success-soft">
                    From {recap.noteCount} of your notes
                  </Text>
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
                Capture a thought or two up to Chapter {activeBook.currentChapter}, and I’ll synthesize a spoiler-free spoken recap strictly from your own notes.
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

          {loading && (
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

          {recap?.segments.map((seg) => {
            const isActive =
              positionSec >= seg.startSec && positionSec < seg.endSec;
            return (
              <Pressable
                key={seg.id}
                onPress={() => {
                  if (recap.audioUri) {
                    void player.seekTo(seg.startSec);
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
              disabled={!recap?.audioUri}
              accessibilityLabel={status.playing ? 'Pause recap' : 'Play recap'}
              className={`w-12 h-12 rounded-full items-center justify-center ${
                recap?.audioUri ? 'bg-terracotta' : 'bg-line'
              }`}
            >
              {status.playing ? (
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
