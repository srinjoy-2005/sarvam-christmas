import { ArrowRight, Eye, EyeOff, Mic } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  LayoutChangeEvent,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  EASE_OUT_EDITORIAL,
  EditorialPress,
  FloatingAmbientOrb,
} from './Motion';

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

const MOBILE_SAMPLES = [
  {
    lang: 'ENGLISH',
    book: 'Piranesi · Ch. 4',
    quote: '“The house feels like an archive of forgotten seasons.”',
  },
  {
    lang: 'HINGLISH',
    book: 'Order of the Phoenix · Ch. 1',
    quote: '“Dudley ka shift genuine empathy hai ya bas darr?”',
  },
  {
    lang: 'বাংলা',
    book: 'Pather Panchali · Ch. 3',
    quote: '“অপু আর দুর্গার কাশবনের দৃশ্যটা মনে থেকে যায়।”',
  },
];

const WAVE_BARS = [
  { h: 8, d: 0 },
  { h: 15, d: 130 },
  { h: 11, d: 240 },
  { h: 18, d: 70 },
  { h: 13, d: 310 },
  { h: 9, d: 190 },
  { h: 7, d: 380 },
];

function NativeWaveBar({ h, d, idx }: { h: number; d: number; idx: number }) {
  const reduced = useReducedMotion();
  const sy = useSharedValue(0.4);
  useEffect(() => {
    if (reduced) return;
    const dur = 480 + (idx % 3) * 90;
    sy.set(
      withDelay(
        d,
        withRepeat(
          withSequence(
            withTiming(1, { duration: dur, easing: Easing.inOut(Easing.ease) }),
            withTiming(0.28, { duration: dur, easing: Easing.inOut(Easing.ease) })
          ),
          -1,
          true
        )
      )
    );
  }, [d, idx, reduced, sy]);

  const style = useAnimatedStyle(() => ({
    transform: [{ scaleY: sy.get() }],
    opacity: 0.6 + sy.get() * 0.4,
  }));

  return (
    <Animated.View
      style={[
        style,
        {
          width: 2.5,
          height: h,
          borderRadius: 999,
          backgroundColor: '#B84E1E',
        },
      ]}
    />
  );
}

/**
 * Pure Native Mobile Auth Screen (iOS / Android):
 * - Floating ambient warm orbs + animated gold divider rule
 * - Live auto-cycling multilingual Thought Preview card with 7-bar Reanimated waveform
 * - Spacious, de-cramped auth form (no bottom helper/underline text)
 * - Static input border colors on native to avoid the TextInput focus-loop bug.
 */
export function AuthScreen({
  authMode,
  onChangeMode,
  displayName,
  onChangeDisplayName,
  email,
  onChangeEmail,
  password,
  onChangePassword,
  showPassword,
  onTogglePassword,
  signingIn,
  canSubmit,
  error,
  onSubmit,
  onTryGuest,
}: AuthScreenProps) {
  const reduced = useReducedMotion();
  const [trackWidth, setTrackWidth] = useState(0);
  const [sampleIdx, setSampleIdx] = useState(0);

  const breath = useSharedValue(1);
  const ruleScale = useSharedValue(reduced ? 1 : 0);
  const headerOpacity = useSharedValue(reduced ? 1 : 0);
  const headerY = useSharedValue(reduced ? 0 : 14);
  const thumbX = useSharedValue(0);
  const shakeX = useSharedValue(0);
  const nameOpacity = useSharedValue(authMode === 'register' ? 1 : 0);
  const nameShift = useSharedValue(authMode === 'register' ? 0 : -8);
  const copyOpacity = useSharedValue(1);
  const cardOpacity = useSharedValue(reduced ? 1 : 0);
  const cardY = useSharedValue(reduced ? 0 : 20);
  const sampleOpacity = useSharedValue(1);
  const sampleX = useSharedValue(0);

  useEffect(() => {
    const id = setInterval(() => {
      setSampleIdx((prev) => (prev + 1) % MOBILE_SAMPLES.length);
    }, 4200);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (reduced) return;
    sampleOpacity.set(0);
    sampleX.set(14);
    sampleOpacity.set(
      withTiming(1, { duration: 320, easing: EASE_OUT_EDITORIAL })
    );
    sampleX.set(withTiming(0, { duration: 340, easing: EASE_OUT_EDITORIAL }));
  }, [reduced, sampleIdx, sampleOpacity, sampleX]);

  useEffect(() => {
    if (reduced) return;
    breath.set(
      withRepeat(
        withSequence(
          withTiming(1.06, { duration: 1550, easing: Easing.inOut(Easing.ease) }),
          withTiming(1, { duration: 1550, easing: Easing.inOut(Easing.ease) })
        ),
        -1,
        true
      )
    );
    headerOpacity.set(
      withTiming(1, { duration: 380, easing: EASE_OUT_EDITORIAL })
    );
    headerY.set(withTiming(0, { duration: 400, easing: EASE_OUT_EDITORIAL }));
    ruleScale.set(
      withDelay(140, withTiming(1, { duration: 560, easing: EASE_OUT_EDITORIAL }))
    );
    cardOpacity.set(
      withDelay(120, withTiming(1, { duration: 420, easing: EASE_OUT_EDITORIAL }))
    );
    cardY.set(
      withDelay(120, withTiming(0, { duration: 420, easing: EASE_OUT_EDITORIAL }))
    );
  }, [breath, cardOpacity, cardY, headerOpacity, headerY, reduced, ruleScale]);

  useEffect(() => {
    const target =
      authMode === 'register' && trackWidth > 0 ? (trackWidth - 10) / 2 : 0;
    thumbX.set(
      reduced
        ? target
        : withSpring(target, {
            damping: 20,
            stiffness: 220,
            mass: 0.8,
            reduceMotion: ReduceMotion.System,
          })
    );
    nameOpacity.set(
      withTiming(authMode === 'register' ? 1 : 0, {
        duration: 240,
        easing: EASE_OUT_EDITORIAL,
      })
    );
    nameShift.set(
      withTiming(authMode === 'register' ? 0 : -8, {
        duration: 240,
        easing: EASE_OUT_EDITORIAL,
      })
    );
    copyOpacity.set(0.3);
    copyOpacity.set(withTiming(1, { duration: 240, easing: EASE_OUT_EDITORIAL }));
  }, [authMode, copyOpacity, nameOpacity, nameShift, reduced, thumbX, trackWidth]);

  useEffect(() => {
    if (!error || reduced) return;
    shakeX.set(
      withSequence(
        withTiming(-7, { duration: 55 }),
        withTiming(6, { duration: 55 }),
        withTiming(-4, { duration: 55 }),
        withTiming(3, { duration: 55 }),
        withTiming(0, { duration: 55 })
      )
    );
  }, [error, reduced, shakeX]);

  const emblemStyle = useAnimatedStyle(() => ({
    transform: [{ scale: breath.get() }],
  }));
  const headerStyle = useAnimatedStyle(() => ({
    opacity: headerOpacity.get(),
    transform: [{ translateY: headerY.get() }],
  }));
  const ruleStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: ruleScale.get() }],
  }));
  const sampleStyle = useAnimatedStyle(() => ({
    opacity: sampleOpacity.get(),
    transform: [{ translateX: sampleX.get() }],
  }));
  const cardStyle = useAnimatedStyle(() => ({
    opacity: cardOpacity.get(),
    transform: [{ translateY: cardY.get() }, { translateX: shakeX.get() }],
  }));
  const thumbStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: thumbX.get() }],
  }));
  const nameStyle = useAnimatedStyle(() => ({
    opacity: nameOpacity.get(),
    transform: [{ translateY: nameShift.get() }],
  }));
  const copyStyle = useAnimatedStyle(() => ({
    opacity: copyOpacity.get(),
  }));

  const handleTrackLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    setTrackWidth(w);
    if (authMode === 'register') {
      thumbX.set((w - 10) / 2);
    }
  };

  const sample = MOBILE_SAMPLES[sampleIdx];

  return (
    <SafeAreaView
      className="flex-1 bg-background"
      edges={['top', 'bottom']}
      style={{ position: 'relative', overflow: 'hidden' }}
    >
      {/* Ambient Drifting Warm Orbs */}
      <FloatingAmbientOrb color="#DEAD55" size={240} top={-70} right={-70} opacity={0.18} duration={5200} />
      <FloatingAmbientOrb color="#B84E1E" size={210} bottom={-60} left={-80} opacity={0.12} duration={6100} />

      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          className="flex-1"
          contentContainerClassName="flex-grow justify-center px-5 py-8"
          contentContainerStyle={{ rowGap: 24 }}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
          showsVerticalScrollIndicator={false}
        >
          {/* Mobile Brand Header (Concept C) */}
          <Animated.View style={[headerStyle, { rowGap: 14 }]}>
            <View className="flex-row items-center gap-3">
              <Animated.View style={emblemStyle}>
                <Image
                  source={require('../assets/logo-mark.png')}
                  style={{ width: 46, height: 46, borderRadius: 23 }}
                  accessibilityLabel="Theia logo"
                />
              </Animated.View>
              <View className="flex-1 min-w-0">
                <Text className="font-headline text-headline-md text-ink">
                  Theia
                </Text>
                <Text className="font-mono text-[10px] tracking-[1.1px] text-muted uppercase">
                  Reading Companion
                </Text>
              </View>
              <View className="flex-row items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-surface border border-line">
                <Mic size={11} color="#B84E1E" />
                <Text className="font-mono-bold text-[9px] text-terracotta uppercase">
                  22+ Lang
                </Text>
              </View>
            </View>

            <Animated.View
              style={[
                ruleStyle,
                {
                  width: 56,
                  height: 2.5,
                  backgroundColor: '#DEAD55',
                  borderRadius: 999,
                  transformOrigin: 'left center',
                },
              ]}
            />

            <Text className="font-headline text-display-lg-mobile text-ink leading-[35px]">
              Remember every chapter in your own voice.
            </Text>

            {/* Live Cycling Multilingual Thought Preview Card */}
            <Pressable
              onPress={() =>
                setSampleIdx((prev) => (prev + 1) % MOBILE_SAMPLES.length)
              }
              className="bg-surface border border-line rounded-2xl px-4 py-3.5"
              style={{
                rowGap: 8,
                shadowColor: '#004340',
                shadowOpacity: 0.06,
                shadowRadius: 12,
                shadowOffset: { width: 0, height: 4 },
                elevation: 2,
              }}
            >
              <View className="flex-row items-center justify-between">
                <Text className="font-mono-bold text-[9px] tracking-[0.8px] text-terracotta uppercase">
                  Live Voice · {sample.lang}
                </Text>
                <View className="flex-row items-center gap-[3px]" style={{ height: 18 }}>
                  {WAVE_BARS.map((b, i) => (
                    <NativeWaveBar key={i} h={b.h} d={b.d} idx={i} />
                  ))}
                </View>
              </View>
              <Animated.View style={[sampleStyle, { rowGap: 3 }]}>
                <Text
                  className="font-headline-italic text-[15px] leading-[21px] text-ink"
                  numberOfLines={2}
                >
                  {sample.quote}
                </Text>
                <Text className="font-mono text-[9px] text-muted">
                  {sample.book}
                </Text>
              </Animated.View>
              <View className="flex-row items-center gap-1.5 pt-0.5">
                {MOBILE_SAMPLES.map((s, i) => (
                  <View
                    key={s.lang}
                    style={{
                      height: 4,
                      width: i === sampleIdx ? 20 : 6,
                      borderRadius: 999,
                      backgroundColor: i === sampleIdx ? '#B84E1E' : '#DFD9D0',
                    }}
                  />
                ))}
              </View>
            </Pressable>
          </Animated.View>

          {/* Spacious Native Auth Card */}
          <Animated.View
            style={[
              cardStyle,
              {
                padding: 26,
                rowGap: 22,
                borderRadius: 20,
                shadowColor: '#004340',
                shadowOpacity: 0.09,
                shadowRadius: 22,
                shadowOffset: { width: 0, height: 10 },
                elevation: 3,
              },
            ]}
            className="bg-surface border border-line w-full overflow-hidden"
          >
            {/* Subtle top gold hairline accent */}
            <View
              pointerEvents="none"
              style={{
                position: 'absolute',
                top: 0,
                left: 0,
                right: 0,
                height: 2.5,
                backgroundColor: '#DEAD55',
                opacity: 0.85,
              }}
            />

            <Animated.View style={[copyStyle, { rowGap: 6 }]}>
              <View className="flex-row items-center gap-2">
                <Text className="font-headline text-headline-md text-ink">
                  {authMode === 'login' ? 'Welcome back' : 'Create your desk'}
                </Text>
                {authMode === 'register' && (
                  <View className="px-2 py-0.5 rounded-full bg-primary-soft border border-primary/20">
                    <Text className="font-mono-bold text-[9px] text-primary uppercase">
                      New
                    </Text>
                  </View>
                )}
              </View>
              <Text className="font-body text-body-sm text-ink-2 leading-[20px]">
                {authMode === 'login'
                  ? 'Sign in to jump straight back to your Reading Desk.'
                  : 'Create your account to personalize your language and shelf.'}
              </Text>
            </Animated.View>

            {/* Roomy Sliding Segmented Control */}
            <View
              onLayout={handleTrackLayout}
              className="flex-row bg-surface-2 border border-line"
              style={{ position: 'relative', borderRadius: 12, padding: 5 }}
            >
              {trackWidth > 0 && (
                <Animated.View
                  pointerEvents="none"
                  style={[
                    thumbStyle,
                    {
                      position: 'absolute',
                      top: 5,
                      left: 5,
                      bottom: 5,
                      width: (trackWidth - 10) / 2,
                      borderRadius: 8,
                      backgroundColor: '#FFFCF6',
                      borderWidth: 1,
                      borderColor: 'rgba(0, 85, 82, 0.16)',
                      shadowColor: '#005552',
                      shadowOpacity: 0.08,
                      shadowRadius: 6,
                      shadowOffset: { width: 0, height: 2 },
                    },
                  ]}
                />
              )}
              <Pressable
                onPress={() => onChangeMode('login')}
                accessibilityRole="tab"
                accessibilityState={{ selected: authMode === 'login' }}
                className="flex-1 py-3 rounded-lg items-center justify-center"
                style={{ zIndex: 1 }}
              >
                <Text
                  className={`font-label text-label-md ${
                    authMode === 'login' ? 'text-primary' : 'text-ink-2'
                  }`}
                >
                  Sign In
                </Text>
              </Pressable>
              <Pressable
                onPress={() => onChangeMode('register')}
                accessibilityRole="tab"
                accessibilityState={{ selected: authMode === 'register' }}
                className="flex-1 py-3 rounded-lg items-center justify-center"
                style={{ zIndex: 1 }}
              >
                <Text
                  className={`font-label text-label-md ${
                    authMode === 'register' ? 'text-primary' : 'text-ink-2'
                  }`}
                >
                  Create Account
                </Text>
              </Pressable>
            </View>

            {/* Form Fields with Generous Label-to-Input Clearance */}
            <View style={{ rowGap: 18 }}>
              {authMode === 'register' && (
                <Animated.View style={[nameStyle, { rowGap: 10 }]}>
                  <Text
                    className="font-mono-bold text-[11px] tracking-[1.1px] text-muted uppercase"
                    style={{ marginLeft: 2 }}
                  >
                    Name
                  </Text>
                  <View
                    className="border"
                    style={{
                      borderColor: '#DFD9D0',
                      backgroundColor: '#FAF4EB',
                      borderRadius: 12,
                      paddingHorizontal: 16,
                      minHeight: 52,
                      justifyContent: 'center',
                    }}
                  >
                    <TextInput
                      value={displayName}
                      onChangeText={onChangeDisplayName}
                      placeholder="Your name"
                      placeholderTextColor="#757069"
                      autoCapitalize="words"
                      underlineColorAndroid="transparent"
                      className="font-body text-body-md text-ink py-3.5"
                    />
                  </View>
                </Animated.View>
              )}

              <View style={{ rowGap: 10 }}>
                <Text
                  className="font-mono-bold text-[11px] tracking-[1.1px] text-muted uppercase"
                  style={{ marginLeft: 2 }}
                >
                  Email
                </Text>
                <View
                  className="border"
                  style={{
                    borderColor: '#DFD9D0',
                    backgroundColor: '#FAF4EB',
                    borderRadius: 12,
                    paddingHorizontal: 16,
                    minHeight: 52,
                    justifyContent: 'center',
                  }}
                >
                  <TextInput
                    value={email}
                    onChangeText={onChangeEmail}
                    placeholder="you@example.com"
                    placeholderTextColor="#757069"
                    autoCapitalize="none"
                    keyboardType="email-address"
                    underlineColorAndroid="transparent"
                    className="font-body text-body-md text-ink py-3.5"
                  />
                </View>
              </View>

              <View style={{ rowGap: 10 }}>
                <Text
                  className="font-mono-bold text-[11px] tracking-[1.1px] text-muted uppercase"
                  style={{ marginLeft: 2 }}
                >
                  Password
                </Text>
                <View
                  className="flex-row items-center border"
                  style={{
                    borderColor: '#DFD9D0',
                    backgroundColor: '#FAF4EB',
                    borderRadius: 12,
                    paddingHorizontal: 16,
                    minHeight: 52,
                  }}
                >
                  <TextInput
                    value={password}
                    onChangeText={onChangePassword}
                    placeholder={
                      authMode === 'register'
                        ? 'At least 6 characters'
                        : 'Enter password'
                    }
                    placeholderTextColor="#757069"
                    secureTextEntry={!showPassword}
                    onSubmitEditing={onSubmit}
                    underlineColorAndroid="transparent"
                    className="flex-1 font-body text-body-md text-ink py-3.5"
                  />
                  <Pressable onPress={onTogglePassword} hitSlop={8} className="pl-2 py-2">
                    {showPassword ? (
                      <EyeOff size={18} color="#67635C" />
                    ) : (
                      <Eye size={18} color="#67635C" />
                    )}
                  </Pressable>
                </View>
              </View>
            </View>

            {error && (
              <View className="bg-terracotta-soft border border-terracotta/30 rounded-xl px-4 py-3">
                <Text className="font-body text-body-sm text-on-terracotta-soft">
                  {error}
                </Text>
              </View>
            )}

            <EditorialPress
              onPress={onSubmit}
              disabled={!canSubmit}
              style={{ minHeight: 54, borderRadius: 12 }}
              className={`flex-row items-center justify-center gap-2 ${
                canSubmit ? 'bg-primary' : 'bg-line'
              }`}
            >
              {signingIn ? (
                <ActivityIndicator color="#FFFCF6" />
              ) : (
                <>
                  <Text
                    className={`font-label text-label-lg ${
                      canSubmit ? 'text-on-primary' : 'text-muted'
                    }`}
                  >
                    {authMode === 'register' ? 'Continue to Setup' : 'Sign In'}
                  </Text>
                  <ArrowRight
                    size={17}
                    color={canSubmit ? '#FFFCF6' : '#67635C'}
                    strokeWidth={2.2}
                  />
                </>
              )}
            </EditorialPress>

            {onTryGuest && (
              <View style={{ rowGap: 10 }}>
                <View className="flex-row items-center gap-3">
                  <View className="flex-1 h-[1px] bg-line" />
                  <Text className="font-mono text-[10px] uppercase tracking-[0.8px] text-muted">
                    or explore first
                  </Text>
                  <View className="flex-1 h-[1px] bg-line" />
                </View>
                <EditorialPress
                  onPress={onTryGuest}
                  accessibilityLabel="Try it out as a guest"
                  style={{ minHeight: 50, borderRadius: 12 }}
                  className="flex-row items-center justify-center gap-2 bg-terracotta-soft border border-terracotta/35 px-4"
                >
                  <Text className="font-label text-label-md text-on-terracotta-soft">
                    Try it out
                  </Text>
                  <ArrowRight size={15} color="#7A2F0D" strokeWidth={2.2} />
                </EditorialPress>
              </View>
            )}
          </Animated.View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
