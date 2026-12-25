import { Href, useRouter } from 'expo-router';
import { ArrowLeft, Home, X } from 'lucide-react-native';
import React from 'react';
import { Pressable } from 'react-native';

interface BackButtonProps {
  fallback?: Href;
  variant?: 'back' | 'close';
  surface?: 'surface' | 'surface-2';
  size?: number;
  label?: string;
}

/**
 * Shared Hearth-styled circular navigation back/close button.
 * Safely falls back to `fallback` (default `/`) when stack history is empty
 * (for example, on web reload or deep links).
 */
export function BackButton({
  fallback = '/',
  variant = 'back',
  surface = 'surface',
  size = 38,
  label,
}: BackButtonProps) {
  const router = useRouter();
  const handlePress = () => {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace(fallback);
    }
  };

  const bgClass =
    surface === 'surface-2'
      ? 'bg-surface-2 active:bg-line/50'
      : 'bg-surface border border-line active:bg-surface-2';

  return (
    <Pressable
      onPress={handlePress}
      accessibilityLabel={label ?? (variant === 'close' ? 'Close' : 'Go back')}
      style={{ width: size, height: size }}
      className={`rounded-full items-center justify-center shrink-0 ${bgClass}`}
    >
      {variant === 'close' ? (
        <X size={18} color="#172726" strokeWidth={2} />
      ) : (
        <ArrowLeft size={18} color="#172726" strokeWidth={1.9} />
      )}
    </Pressable>
  );
}

/**
 * Shared Hearth-styled circular Home button that returns cleanly to `/`.
 */
export function HomeButton({
  size = 36,
  surface = 'surface',
}: {
  size?: number;
  surface?: 'surface' | 'surface-2';
}) {
  const router = useRouter();
  const bgClass =
    surface === 'surface-2'
      ? 'bg-surface-2 active:bg-line/50'
      : 'bg-surface border border-line active:bg-surface-2';

  return (
    <Pressable
      onPress={() => router.replace('/')}
      accessibilityLabel="Go to Home"
      style={{ width: size, height: size }}
      className={`rounded-full items-center justify-center shrink-0 ${bgClass}`}
    >
      <Home size={16} color="#172726" strokeWidth={1.9} />
    </Pressable>
  );
}
