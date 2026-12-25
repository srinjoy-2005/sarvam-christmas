import { useRouter } from 'expo-router';
import { User } from 'lucide-react-native';
import React from 'react';
import { Image, Pressable, Text } from 'react-native';
import { useMarginStore } from '../lib/store';

/**
 * Common clickable Profile icon used in headers across the app.
 */
export function ProfileButton({ size = 36 }: { size?: number }) {
  const router = useRouter();
  const { profile, userEmail } = useMarginStore();

  const sourceLabel = profile?.displayName?.trim() || userEmail || '';
  const initials = sourceLabel
    .split(/[\s.@]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <Pressable
      onPress={() => router.push('/profile')}
      accessibilityLabel="Open Profile & Voice Preferences"
      style={{ width: size, height: size }}
      className="rounded-full bg-surface border border-line items-center justify-center overflow-hidden active:bg-surface-2"
    >
      {profile?.avatarUrl ? (
        <Image
          source={{ uri: profile.avatarUrl }}
          style={{ width: size, height: size }}
          resizeMode="cover"
        />
      ) : initials ? (
        <Text className="font-title text-[13px] text-primary">{initials}</Text>
      ) : (
        <User size={16} color="#172726" strokeWidth={1.9} />
      )}
    </Pressable>
  );
}
