import {
  Check,
  Plus,
  Sparkles,
  X,
} from 'lucide-react-native';
import React from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import {
  RecommendedBook,
  recommendedToBookStub,
} from '../lib/recommendations';
import { useResponsive } from '../lib/responsive';
import { BookCover } from './BookCover';

interface RecommendedBookDetailModalProps {
  book: RecommendedBook | null;
  visible: boolean;
  isAdding?: boolean;
  isAdded?: boolean;
  onClose: () => void;
  onStartReading: (book: RecommendedBook) => Promise<void> | void;
}

/**
 * Editorial detail sheet/modal for viewing the full spoiler-free brief and
 * personalized reason behind any recommended book.
 */
export function RecommendedBookDetailModal({
  book,
  visible,
  isAdding = false,
  isAdded = false,
  onClose,
  onStartReading,
}: RecommendedBookDetailModalProps) {
  const { isDesktopWeb } = useResponsive();

  if (!book) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType={isDesktopWeb ? 'fade' : 'slide'}
      onRequestClose={onClose}
    >
      <View
        className={`flex-1 bg-ink/50 ${
          isDesktopWeb ? 'items-center justify-center p-6' : 'justify-end'
        }`}
      >
        <Pressable
          className="absolute inset-0"
          onPress={onClose}
          accessibilityLabel="Close book details"
        />

        <View
          className={`bg-background border border-line overflow-hidden w-full ${
            isDesktopWeb ? 'rounded-xl' : 'rounded-t-2xl border-t'
          }`}
          style={{
            maxWidth: isDesktopWeb ? 560 : undefined,
            maxHeight: '88%',
            shadowColor: '#172726',
            shadowOpacity: 0.18,
            shadowRadius: 24,
            shadowOffset: { width: 0, height: 10 },
            elevation: 8,
          }}
        >
          {/* Header */}
          <View className="flex-row items-start justify-between gap-4 px-gutter-lg pt-gutter-lg pb-gutter-md bg-surface border-b border-line">
            <View className="flex-row gap-4 flex-1 min-w-0">
              <BookCover
                book={recommendedToBookStub(book)}
                width={76}
                height={110}
              />
              <View className="flex-1 min-w-0 gap-1.5 justify-center">
                <View className="self-start px-2.5 py-0.5 rounded-full bg-primary-soft border border-primary/20">
                  <Text className="font-mono-bold text-[10px] text-on-primary-soft uppercase">
                    {book.matchTag}
                  </Text>
                </View>
                <Text
                  className="font-headline text-headline-md text-ink leading-[26px]"
                  style={{ flexShrink: 1 }}
                >
                  {book.title}
                </Text>
                <Text
                  className="font-body text-body-md text-ink-2"
                  style={{ flexShrink: 1 }}
                >
                  {book.author}
                </Text>
                {book.genres.length > 0 && (
                  <View className="flex-row flex-wrap gap-1.5 pt-0.5">
                    {book.genres.slice(0, 4).map((g) => (
                      <View
                        key={g}
                        className="px-2 py-0.5 rounded-full bg-surface-2 border border-line"
                      >
                        <Text className="font-mono text-[9px] text-muted uppercase">
                          {g.replace(/-/g, ' ')}
                        </Text>
                      </View>
                    ))}
                  </View>
                )}
              </View>
            </View>

            <Pressable
              onPress={onClose}
              accessibilityLabel="Close modal"
              className="w-8 h-8 rounded-full bg-background border border-line items-center justify-center shrink-0"
            >
              <X size={16} color="#172726" />
            </Pressable>
          </View>

          <ScrollView
            style={{ flexShrink: 1 }}
            contentContainerClassName="p-gutter-lg gap-gutter-md"
            showsVerticalScrollIndicator={false}
          >
            {/* Why It's Recommended */}
            <View className="bg-primary-soft/60 border border-primary/25 rounded-lg p-4 gap-1.5">
              <View className="flex-row items-center gap-1.5">
                <Sparkles size={14} color="#005552" />
                <Text className="font-mono-bold text-[10px] tracking-[0.8px] text-on-primary-soft uppercase">
                  Why it&apos;s recommended for you
                </Text>
              </View>
              <Text className="font-body text-body-md text-ink leading-[22px]">
                {book.reason}
              </Text>
            </View>

            {/* About This Book */}
            <View className="bg-surface border border-line rounded-lg p-4 gap-1.5">
              <Text className="font-mono-bold text-[10px] tracking-[0.8px] text-muted uppercase">
                About
              </Text>
              <Text className="font-body text-body-md text-ink-2 leading-[22px]">
                {book.brief?.trim()
                  ? book.brief.trim()
                  : `${book.title} by ${book.author}.`}
              </Text>
            </View>
          </ScrollView>

          {/* Action Footer */}
          <View className="px-gutter-lg py-gutter-md bg-surface border-t border-line flex-row items-center gap-2.5">
            <Pressable
              onPress={() => void onStartReading(book)}
              disabled={isAdded || isAdding}
              className={`flex-1 flex-row items-center justify-center gap-2 py-3 rounded-md border ${
                isAdded
                  ? 'bg-success-soft border-success/40'
                  : 'bg-primary border-primary active:opacity-90'
              }`}
            >
              {isAdding ? (
                <ActivityIndicator size="small" color="#FFFDF9" />
              ) : isAdded ? (
                <>
                  <Check size={16} color="#1B5E37" strokeWidth={2.5} />
                  <Text className="font-label text-label-lg text-on-success-soft">
                    Added to Desk
                  </Text>
                </>
              ) : (
                <>
                  <Plus size={16} color="#FFFDF9" strokeWidth={2.4} />
                  <Text className="font-label text-label-lg text-on-primary">
                    Start Reading
                  </Text>
                </>
              )}
            </Pressable>

            <Pressable
              onPress={onClose}
              className="px-5 py-3 rounded-md bg-surface-2 border border-line items-center justify-center"
            >
              <Text className="font-label text-label-md text-ink">Close</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}
