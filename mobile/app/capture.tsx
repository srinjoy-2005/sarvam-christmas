import { useRouter } from 'expo-router';
import {
  ArrowLeft,
  AudioLines,
  Check,
  ChevronDown,
  Mic,
  Square,
} from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { MonoBadge } from '../components/Badges';
import { BookCover } from '../components/BookCover';
import { Waveform } from '../components/Waveform';
import { useMarginStore } from '../lib/store';

export default function CaptureScreen() {
  const router = useRouter();
  const { activeBook } = useMarginStore();
  const [isRecording, setIsRecording] = useState(true);
  const [elapsedSec, setElapsedSec] = useState(19);
  const [showFollowup, setShowFollowup] = useState(true);

  useEffect(() => {
    if (!isRecording) return;
    const timer = setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => clearInterval(timer);
  }, [isRecording]);

  const mins = Math.floor(elapsedSec / 60);
  const secs = String(elapsedSec % 60).padStart(2, '0');

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'bottom']}>
      <View className="flex-1 justify-between px-gutter-lg py-gutter-md gap-gutter-lg">
        {/* Top Bar */}
        <View className="flex-row items-center justify-between gap-gutter-xs">
          <Pressable
            onPress={() => router.back()}
            accessibilityLabel="Back to Home"
            className="w-10 h-10 rounded-full bg-surface border border-line items-center justify-center active:bg-surface-2"
          >
            <ArrowLeft size={18} color="#172726" strokeWidth={1.9} />
          </Pressable>

          <Pressable
            onPress={() => router.push('/select-book')}
            className="flex-row items-center gap-gutter-xs px-gutter-md py-1.5 rounded-full bg-surface border border-line"
          >
            <Text className="font-label text-label-md text-ink">
              {activeBook.shortTitle ?? activeBook.title} · Ch. {activeBook.currentChapter}
            </Text>
            <ChevronDown size={14} color="#67635C" strokeWidth={2} />
          </Pressable>

          <View className="flex-row items-center gap-1 px-2.5 py-1.5 rounded-full bg-success-soft">
            <Check size={13} color="#1B5E37" strokeWidth={2.3} />
            <Text className="font-label text-[11px] text-on-success-soft">
              Saved to Ch. {activeBook.currentChapter}
            </Text>
          </View>
        </View>

        {/* Transcript & Follow-Up Gate */}
        <ScrollView
          className="flex-1"
          contentContainerClassName="gap-gutter-md py-gutter-sm"
          showsVerticalScrollIndicator={false}
        >
          {/* Live Cleaned Transcript Card */}
          <View className="bg-surface border border-line rounded-lg p-gutter-lg gap-gutter-md">
            <View className="flex-row items-center justify-between">
              <MonoBadge label="EN / HINGLISH" />
              <Text className="font-mono-bold text-[11px] text-muted">
                Voice note #{activeBook.thoughtCount}
              </Text>
            </View>

            <Text className="font-headline-regular text-body-lg text-ink">
              “The way the narrator treats the flooded halls like a living person feels weirdly comforting, not creepy—I think the Other is hiding something about the journals.”
            </Text>

            <View className="flex-row items-center gap-gutter-xs">
              <AudioLines size={16} color="#B84E1E" strokeWidth={1.9} />
              <Text className="font-body text-body-sm text-ink-2">
                Live transcript cleaned
              </Text>
            </View>
          </View>

          {/* Optional Minimal Follow-Up Gate (sarvam-prism) */}
          {showFollowup && (
            <View className="bg-surface-2 border border-line rounded-lg p-gutter-lg gap-gutter-md">
              <View className="flex-row items-center justify-between">
                <Text className="font-title text-title-md text-ink">
                  Optional quick thought
                </Text>
                <MonoBadge label="PROMPT" tone="surface" />
              </View>

              <Text className="font-body text-body-md text-ink">
                What made you suspect the Other about the journals?
              </Text>

              <View className="flex-row items-center gap-gutter-sm pt-gutter-xs flex-wrap">
                <Pressable
                  onPress={() => setIsRecording(true)}
                  className="flex-row items-center gap-gutter-xs px-gutter-lg py-2.5 rounded-md bg-terracotta active:opacity-90"
                >
                  <Mic size={16} color="#FFFFFF" strokeWidth={2} />
                  <Text className="font-label text-label-md text-on-terracotta">
                    Answer
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => {
                    setShowFollowup(false);
                    router.back();
                  }}
                  className="px-gutter-lg py-2.5 rounded-md bg-surface border border-line active:bg-surface-2"
                >
                  <Text className="font-label text-label-md text-ink">
                    Skip · Back to book
                  </Text>
                </Pressable>
              </View>
            </View>
          )}
        </ScrollView>

        {/* Bottom Compact Terracotta Audio Waveform Bar */}
        <View className="bg-surface border border-line rounded-lg p-gutter-md flex-row items-center justify-between gap-gutter-sm">
          <View className="flex-row items-center gap-gutter-sm flex-1">
            <BookCover book={activeBook} width={42} height={42} compact />
            <View className="flex-1">
              <Text className="font-label text-label-lg text-ink" numberOfLines={1}>
                Voice Note Recording
              </Text>
              <Text className="font-body text-body-sm text-ink-2">
                {isRecording ? `Active capture · ${mins}:${secs}` : `Paused · ${mins}:${secs}`}
              </Text>
            </View>
          </View>

          <Waveform active={isRecording} />

          <Pressable
            onPress={() => {
              setIsRecording(false);
              router.back();
            }}
            className="flex-row items-center gap-gutter-xs px-gutter-md py-2 rounded-full bg-terracotta active:opacity-90"
          >
            <Square size={12} color="#FFFFFF" fill="#FFFFFF" />
            <Text className="font-label text-label-md text-on-terracotta">Done</Text>
          </Pressable>
        </View>
      </View>
    </SafeAreaView>
  );
}
