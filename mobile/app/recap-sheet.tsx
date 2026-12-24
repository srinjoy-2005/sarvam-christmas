import { useRouter } from 'expo-router';
import { Pause, Play, ShieldCheck } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SourceChip } from '../components/Badges';
import { BookCover } from '../components/BookCover';
import { MOCK_RECAP_SEGMENTS } from '../lib/mock-data';
import { useMarginStore } from '../lib/store';

const TOTAL_SECONDS = 42;
const SPEEDS = [1, 1.25, 1.5];

function formatTime(sec: number) {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export default function RecapSheetScreen() {
  const router = useRouter();
  const { activeBook } = useMarginStore();
  const [playing, setPlaying] = useState(true);
  const [positionSec, setPositionSec] = useState(18);
  const [speedIdx, setSpeedIdx] = useState(1); // 1.25x default matching Stitch

  const speed = SPEEDS[speedIdx];

  useEffect(() => {
    if (!playing) return;
    const id = setInterval(() => {
      setPositionSec((prev) => {
        const next = prev + 0.5 * speed;
        return next >= TOTAL_SECONDS ? 0 : next;
      });
    }, 500);
    return () => clearInterval(id);
  }, [playing, speed]);

  const progressPct = Math.min(100, (positionSec / TOTAL_SECONDS) * 100);

  return (
    <SafeAreaView className="flex-1 bg-ink/30 justify-end" edges={['top']}>
      {/* Tappable backdrop + dimmed home context preview */}
      <Pressable
        onPress={() => router.back()}
        className="px-gutter-lg pt-gutter-md pb-gutter-md"
      >
        <View className="bg-inverse rounded-lg p-gutter-lg items-center gap-gutter-xs border border-line/20">
          <Text className="font-mono-bold text-[11px] tracking-[0.8px] text-on-inverse">
            — ACTIVE VOICE —
          </Text>
          <Text className="font-headline text-headline-md text-on-inverse">
            {activeBook.shortTitle ?? activeBook.title}
          </Text>
          <Text className="font-title-italic text-body-sm text-on-inverse/90">
            Ch. {activeBook.currentChapter} · House and Statues
          </Text>
          <View className="w-full h-1 bg-on-inverse/20 rounded-full mt-gutter-sm overflow-hidden">
            <View
              className="h-1 bg-on-inverse rounded-full"
              style={{ width: `${Math.max(progressPct, 40)}%` }}
            />
          </View>
          <Text className="font-title-italic text-body-sm text-on-inverse/90 pt-gutter-xs">
            42s audio recap ready
          </Text>
        </View>
      </Pressable>

      {/* 70%-Height White Bottom Sheet */}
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
        {/* Drag Handle */}
        <Pressable
          onPress={() => router.back()}
          accessibilityLabel="Close recap sheet"
          className="items-center pb-gutter-md"
        >
          <View className="w-10 h-1 rounded-full bg-line" />
        </Pressable>

        {/* Header with cover + grounding badge */}
        <View className="flex-row items-center gap-gutter-md pb-gutter-lg">
          <BookCover book={activeBook} width={56} height={80} />
          <View className="flex-1 gap-gutter-sm">
            <Text className="font-headline text-headline-md text-ink">
              Your Recap · Up to Ch. {activeBook.currentChapter}
            </Text>
            <View className="flex-row items-center gap-1.5 px-gutter-md py-1 rounded-full bg-success-soft self-start">
              <ShieldCheck size={14} color="#1B5E37" strokeWidth={2.2} />
              <Text className="font-label text-label-sm text-on-success-soft">
                From 9 of your notes
              </Text>
            </View>
          </View>
        </View>

        {/* Synchronized Serif Transcript */}
        <ScrollView
          className="flex-1"
          contentContainerClassName="gap-gutter-lg pb-gutter-lg"
          showsVerticalScrollIndicator={false}
        >
          {MOCK_RECAP_SEGMENTS.map((seg) => {
            const isActive =
              positionSec >= seg.startSec && positionSec < seg.endSec;
            return (
              <Pressable
                key={seg.id}
                onPress={() => setPositionSec(seg.startSec)}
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

        {/* Bottom Audio Player Controls */}
        <View className="pt-gutter-md border-t border-line gap-gutter-md">
          <View className="flex-row items-center gap-gutter-md">
            <View className="flex-1 h-1.5 bg-surface-2 rounded-full overflow-hidden">
              <View
                className="h-full bg-terracotta rounded-full"
                style={{ width: `${progressPct}%` }}
              />
            </View>
            <Text className="font-mono-bold text-[11px] text-ink-2">
              {formatTime(positionSec)} / {formatTime(TOTAL_SECONDS)}
            </Text>
          </View>

          <View className="flex-row items-center justify-between">
            <Pressable
              onPress={() => setPositionSec((s) => Math.max(0, s - 10))}
              className="px-gutter-md py-2 rounded-md bg-surface-2 border border-line active:bg-line/40"
            >
              <Text className="font-mono text-mono-md text-ink">-10s</Text>
            </Pressable>

            <Pressable
              onPress={() => setPlaying((p) => !p)}
              accessibilityLabel={playing ? 'Pause recap' : 'Play recap'}
              className="w-12 h-12 rounded-full bg-terracotta items-center justify-center active:opacity-90"
            >
              {playing ? (
                <Pause size={22} color="#FFFFFF" fill="#FFFFFF" />
              ) : (
                <Play size={22} color="#FFFFFF" fill="#FFFFFF" />
              )}
            </Pressable>

            <Pressable
              onPress={() => setSpeedIdx((i) => (i + 1) % SPEEDS.length)}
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
