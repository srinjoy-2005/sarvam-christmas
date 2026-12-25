import React from 'react';
import { Image, Text, View } from 'react-native';
import { Book } from '../lib/types';

interface BookCoverProps {
  book: Book;
  width?: number;
  height?: number;
  showPostedDot?: boolean;
  compact?: boolean;
}

/**
 * Displays the real Open Library / Google Books cover when available,
 * falling back to a Hearth-styled typographic editorial jacket.
 */
export function BookCover({
  book,
  width = 48,
  height = 64,
  showPostedDot = false,
  compact = false,
}: BookCoverProps) {
  const { bg, accent, text, band } = book.coverPalette;
  const initials = (book.shortTitle ?? book.title)
    .split(' ')
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');
  const radius = width > 72 ? 12 : 8;

  return (
    <View
      style={{
        width,
        height,
        backgroundColor: bg,
        borderColor: '#DFD9D0',
        borderWidth: 1,
        borderRadius: radius,
        overflow: 'hidden',
        justifyContent: 'space-between',
        padding: book.coverUrl ? 0 : width > 72 ? 10 : 5,
      }}
    >
      {book.coverUrl ? (
        <Image
          source={{ uri: book.coverUrl }}
          style={{ width: '100%', height: '100%' }}
          resizeMode="cover"
        />
      ) : (
        <>
          <View
            style={{
              height: width > 72 ? 5 : 3,
              width: '65%',
              borderRadius: 999,
              backgroundColor: band ?? accent,
            }}
          />

          {!compact && width >= 80 ? (
            <View style={{ gap: 2 }}>
              <Text
                numberOfLines={3}
                style={{
                  color: text,
                  fontFamily: 'Fraunces_500Medium',
                  fontSize: 12,
                  lineHeight: 15,
                }}
              >
                {book.shortTitle ?? book.title}
              </Text>
              <View
                style={{
                  width: 18,
                  height: 1.5,
                  backgroundColor: accent,
                  marginTop: 3,
                  opacity: 0.75,
                }}
              />
            </View>
          ) : (
            <Text
              style={{
                color: text,
                fontFamily: 'Fraunces_500Medium',
                fontSize: width < 46 ? 12 : 14,
                letterSpacing: -0.3,
              }}
            >
              {initials}
            </Text>
          )}

          <View
            style={{
              height: width > 72 ? 4 : 2,
              width: '35%',
              borderRadius: 999,
              backgroundColor: accent,
              opacity: 0.5,
            }}
          />
        </>
      )}

      {showPostedDot && book.posted && (
        <View
          className="bg-success border border-surface rounded-full"
          style={{
            position: 'absolute',
            top: 6,
            right: 6,
            width: 10,
            height: 10,
          }}
        />
      )}
    </View>
  );
}
