import React from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useResponsive } from '../lib/responsive';
import {
  AnimatedAuthCard,
  AuthEditorialShowcase,
  AuthMobileHeader,
} from './AuthShowcase.web';

export interface AuthScreenProps {
  authMode: 'login' | 'register';
  onChangeMode: (mode: 'login' | 'register') => void;
  displayName: string;
  onChangeDisplayName: (v: string) => void;
  email: string;
  onChangeEmail: (v: string) => void;
  password: string;
  onChangePassword: (v: string) => void;
  showPassword: boolean;
  onTogglePassword: () => void;
  signingIn: boolean;
  canSubmit: boolean;
  error: string | null;
  onSubmit: () => void;
  onTryGuest?: () => void;
}

/**
 * Dedicated Web Auth Screen (automatically resolved by Metro for Web builds only):
 * - Desktop (>= 900px): Split showcase with parallax orbs/glyphs, rising ink motes,
 *   kinetic word-by-word headline, 3D tilt + spotlight cycling card, and 13-language marquee.
 * - Narrow Web (< 900px): Animated compact header + card.
 * Native iOS / Android use `AuthScreen.tsx` and never bundle this web showcase code.
 */
export function AuthScreen(props: AuthScreenProps) {
  const { isDesktopWeb } = useResponsive();

  if (isDesktopWeb) {
    return (
      <View className="flex-1 flex-row bg-background">
        <AuthEditorialShowcase />
        <ScrollView
          className="bg-background"
          style={{ flex: 1 }}
          contentContainerClassName="flex-grow items-center justify-center px-10 py-12"
          keyboardShouldPersistTaps="handled"
        >
          <AnimatedAuthCard {...props} />
        </ScrollView>
      </View>
    );
  }

  return (
    <SafeAreaView className="flex-1 bg-background" edges={['top', 'bottom']}>
      <ScrollView
        className="flex-1"
        contentContainerClassName="flex-grow justify-center px-gutter-lg py-gutter-xl gap-gutter-lg"
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <AuthMobileHeader />
        <AnimatedAuthCard {...props} />
      </ScrollView>
    </SafeAreaView>
  );
}
