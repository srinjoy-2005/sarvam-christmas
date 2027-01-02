import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import { BookQuote, getNextBookQuote } from '../lib/quotes';
import { LibrarySearchLoader } from './LibrarySearchLoader';

const FALLBACK_QUOTES: BookQuote[] = [
  {
    quote:
      'A room without books is like a body without a soul.',
    book: 'Cicero',
    author: 'Letters',
  },
  {
    quote:
      'A reader lives a thousand lives before he dies. The man who never reads lives only one.',
    book: 'A Dance with Dragons',
    author: 'George R. R. Martin',
  },
  {
    quote:
      'We read to know we are not alone.',
    book: 'Shadowlands',
    author: 'C. S. Lewis',
  },
];

interface LibraryLoadingScreenProps {
  label?: string;
}

/**
 * Full-viewport Hearth Editorial loading state shown while initial session/backend
 * data is fetched so the shelf never flashes an inaccurate "0 books" empty state.
 * Combines the animated LibrarySearchLoader with rotating literary quotes.
 */
export function LibraryLoadingScreen({
  label = 'Opening your study…',
}: LibraryLoadingScreenProps) {
  const [quote, setQuote] = useState<BookQuote>(
    () => FALLBACK_QUOTES[Math.floor(Math.random() * FALLBACK_QUOTES.length)]
  );

  useEffect(() => {
    const controller = new AbortController();
    let mounted = true;

    const loadQuote = async () => {
      const next = await getNextBookQuote(controller.signal);
      if (mounted && next) {
        setQuote(next);
      }
    };

    void loadQuote();
    const timer = setInterval(() => {
      void loadQuote();
    }, 4800);

    return () => {
      mounted = false;
      controller.abort();
      clearInterval(timer);
    };
  }, []);

  const attribution = [quote.book, quote.author].filter(Boolean).join(' · ');

  return (
    <View
      className="flex-1 items-center justify-center px-6"
      style={{ backgroundColor: '#FAF4EB' }}
    >
      <View className="w-full max-w-[440px] items-center gap-6">
        <LibrarySearchLoader label={label} />

        <View className="items-center gap-2 px-4">
          <Text
            className="text-ink text-center"
            style={{
              fontFamily: 'Fraunces_400Regular_Italic',
              fontSize: 16,
              lineHeight: 24,
            }}
          >
            “{quote.quote}”
          </Text>
          {attribution ? (
            <Text
              className="text-center uppercase tracking-[0.8px]"
              style={{
                fontFamily: 'JetBrainsMono_500Medium',
                fontSize: 10.5,
                color: '#67635C',
              }}
            >
              {attribution}
            </Text>
          ) : null}
        </View>
      </View>
    </View>
  );
}
