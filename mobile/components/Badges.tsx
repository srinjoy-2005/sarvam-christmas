import React from 'react';
import { Text, View } from 'react-native';

interface MonoBadgeProps {
  label: string;
  tone?: 'neutral' | 'success' | 'terracotta' | 'primary' | 'surface';
  strikethrough?: boolean;
}

const TONE_CLASSES: Record<NonNullable<MonoBadgeProps['tone']>, { wrap: string; text: string }> = {
  neutral: {
    wrap: 'bg-surface-2 border border-line',
    text: 'text-ink-2',
  },
  surface: {
    wrap: 'bg-surface border border-line',
    text: 'text-ink-2',
  },
  success: {
    wrap: 'bg-success-soft',
    text: 'text-on-success-soft',
  },
  terracotta: {
    wrap: 'bg-terracotta-soft',
    text: 'text-on-terracotta-soft',
  },
  primary: {
    wrap: 'bg-primary',
    text: 'text-on-primary',
  },
};

export function MonoBadge({ label, tone = 'neutral', strikethrough = false }: MonoBadgeProps) {
  const styles = TONE_CLASSES[tone];
  return (
    <View className={`px-2 py-1 rounded-full self-start ${styles.wrap}`}>
      <Text
        className={`font-mono-bold text-[11px] leading-[13px] tracking-[0.5px] ${styles.text} ${
          strikethrough ? 'line-through' : ''
        }`}
      >
        {label}
      </Text>
    </View>
  );
}

export function SourceChip({
  label,
  tone = 'neutral',
}: {
  label: string;
  tone?: 'neutral' | 'terracotta' | 'primary';
}) {
  const styles =
    tone === 'terracotta'
      ? 'bg-terracotta-soft text-on-terracotta-soft'
      : tone === 'primary'
      ? 'bg-primary text-on-primary'
      : 'bg-surface-2 border border-line text-ink-2';

  return (
    <Text
      className={`font-mono-bold text-[11px] leading-[14px] px-1.5 py-0.5 rounded-sm overflow-hidden ${styles}`}
    >
      {label}
    </Text>
  );
}
