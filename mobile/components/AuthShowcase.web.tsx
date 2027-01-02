import { ArrowRight, Eye, EyeOff, Mic, Sparkles } from 'lucide-react-native';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  LayoutChangeEvent,
  Platform,
  Pressable,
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
import { MonoBadge } from './Badges';
import { EASE_OUT_EDITORIAL, EditorialPress } from './Motion';

const isWeb = Platform.OS === 'web';

interface SampleThought {
  index: string;
  chapter: string;
  tag: string;
  langBadge: string;
  quote: string;
  book: string;
  meta: string;
}

const SAMPLE_THOUGHTS: SampleThought[] = [
  {
    index: '04',
    chapter: 'CH. 4',
    tag: 'THEORY',
    langBadge: 'ENGLISH',
    quote:
      '“The house feels less like a prison and more like an archive of forgotten seasons.”',
    book: 'Piranesi',
    meta: 'Grounded in your voice · 0 external plot details',
  },
  {
    index: '01',
    chapter: 'CH. 1',
    tag: 'CHARACTER',
    langBadge: 'HINGLISH',
    quote:
      '“Dudley ka sudden shift genuine empathy hai ya bas Dementor attack ka darr?”',
    book: 'Order of the Phoenix',
    meta: 'Code-mixed Saaras v4 · Anti-spoiler locked',
  },
  {
    index: '03',
    chapter: 'CH. 3',
    tag: 'MEMORY',
    langBadge: 'বাংলা',
    quote:
      '“অপু আর দুর্গার কাশবনের দৃশ্যটা পড়লে মনে হয় শৈশব যেন এখনও হাতের নাগালে।”',
    book: 'Pather Panchali',
    meta: 'Native Bengali script · Preserved verbatim',
  },
];

const WAVE_BARS = [
  { h: 10, delay: 0 },
  { h: 18, delay: 140 },
  { h: 14, delay: 280 },
  { h: 22, delay: 90 },
  { h: 16, delay: 360 },
  { h: 12, delay: 210 },
  { h: 8, delay: 420 },
];

function WaveBar({
  height,
  delay,
  duration,
  color,
  scale,
}: {
  height: number;
  delay: number;
  duration: number;
  color: string;
  scale: number;
}) {
  const reduced = useReducedMotion();
  const sy = useSharedValue(0.35);

  useEffect(() => {
    if (reduced) return;
    sy.set(
      withDelay(
        delay,
        withRepeat(
          withSequence(
            withTiming(1, {
              duration: duration / 2,
              easing: Easing.inOut(Easing.ease),
            }),
            withTiming(0.28, {
              duration: duration / 2,
              easing: Easing.inOut(Easing.ease),
            })
          ),
          -1,
          true
        )
      )
    );
  }, [delay, duration, reduced, sy]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scaleY: sy.get() }],
    opacity: 0.65 + sy.get() * 0.35,
  }));

  return (
    <Animated.View
      style={[
        animStyle,
        {
          width: 2.5 * scale,
          height: height * scale,
          borderRadius: 999,
          backgroundColor: color,
        },
      ]}
    />
  );
}

function MiniWaveform({
  color = '#B84E1E',
  scale = 1,
}: {
  color?: string;
  scale?: number;
}) {
  return (
    <View className="flex-row items-center gap-[3px]" style={{ height: 22 * scale }}>
      {WAVE_BARS.map((bar, i) => (
        <WaveBar
          key={i}
          height={bar.h}
          delay={bar.delay}
          duration={950 + (i % 3) * 190}
          color={color}
          scale={scale}
        />
      ))}
    </View>
  );
}

function PulsingMonogram({
  darkSurface = false,
  size = 44,
}: {
  darkSurface?: boolean;
  size?: number;
}) {
  const reduced = useReducedMotion();
  const breath = useSharedValue(1);

  useEffect(() => {
    if (reduced || isWeb) return;
    breath.set(
      withRepeat(
        withSequence(
          withTiming(1.06, { duration: 1500, easing: Easing.inOut(Easing.ease) }),
          withTiming(1, { duration: 1500, easing: Easing.inOut(Easing.ease) })
        ),
        -1,
        true
      )
    );
  }, [breath, reduced]);

  const emblemStyle = useAnimatedStyle(() => ({
    transform: [{ scale: breath.get() }],
  }));

  const borderColor = darkSurface ? 'rgba(255,253,248,0.45)' : '#172726';
  const ringColor = darkSurface ? 'rgba(212,161,72,0.55)' : 'rgba(194,75,39,0.42)';

  return (
    <View
      className="items-center justify-center"
      style={{ width: size, height: size, position: 'relative' }}
    >
      {isWeb && (
        <View
          pointerEvents="none"
          className="web-ring-pulse"
          style={{
            position: 'absolute',
            width: size,
            height: size,
            borderRadius: 999,
            borderWidth: 1.5,
            borderColor: ringColor,
          }}
        />
      )}
      <Animated.View
        style={[
          emblemStyle,
          {
            width: size,
            height: size,
            borderRadius: 999,
            borderWidth: 1.25,
            borderColor,
            backgroundColor: '#182827',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
          },
        ]}
      >
        <Image
          source={require('../assets/logo-mark.png')}
          style={{ width: size, height: size, borderRadius: size / 2 }}
          accessibilityLabel="Theia logo"
        />
      </Animated.View>
    </View>
  );
}

const MARQUEE_LANGUAGES = [
  'English',
  'বাংলা',
  'हिन्दी',
  'தமிழ்',
  'తెలుగు',
  'ಕನ್ನಡ',
  'മലയാളം',
  'मराठी',
  'ગુજરાતી',
  'ਪੰਜਾਬੀ',
  'অসমীয়া',
  'ଓଡ଼ିଆ',
  'اردو',
];

const INK_MOTES = [
  { left: '12%', bottom: '18%', delay: '0s', dur: '8.5s', color: '#DEAD55', size: 5 },
  { left: '28%', bottom: '10%', delay: '1.8s', dur: '10s', color: '#B84E1E', size: 6 },
  { left: '54%', bottom: '14%', delay: '3.2s', dur: '9.2s', color: '#FAF4EB', size: 4 },
  { left: '72%', bottom: '22%', delay: '0.9s', dur: '11s', color: '#DEAD55', size: 5 },
  { left: '84%', bottom: '8%', delay: '4.1s', dur: '9.6s', color: '#B84E1E', size: 4 },
  { left: '42%', bottom: '26%', delay: '2.5s', dur: '10.8s', color: '#FAF4EB', size: 5 },
];

const HEADLINE_WORDS = ['Remember', 'every', 'chapter', 'in', 'your', 'own', 'voice.'];

/**
 * Desktop Web left-side editorial showcase panel with ambient drifting orbs,
 * floating multilingual literary script glyphs (mouse parallax), rising ink motes,
 * kinetic word-by-word headline reveal, 3D tilt spotlight Thought Card with
 * animated slide progress, and infinite pause-on-hover language marquee.
 */
export function AuthEditorialShowcase() {
  const [activeSlide, setActiveSlide] = useState(0);
  const reduced = useReducedMotion();
  const cardOpacity = useSharedValue(1);
  const cardShiftY = useSharedValue(0);

  useEffect(() => {
    const id = setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % SAMPLE_THOUGHTS.length);
    }, 4500);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (reduced) return;
    cardOpacity.set(0);
    cardShiftY.set(8);
    cardOpacity.set(
      withTiming(1, {
        duration: 380,
        easing: EASE_OUT_EDITORIAL,
        reduceMotion: ReduceMotion.System,
      })
    );
    cardShiftY.set(
      withTiming(0, {
        duration: 420,
        easing: EASE_OUT_EDITORIAL,
        reduceMotion: ReduceMotion.System,
      })
    );
  }, [activeSlide, cardOpacity, cardShiftY, reduced]);

  const cardAnimStyle = useAnimatedStyle(() => ({
    opacity: cardOpacity.get(),
    transform: [{ translateY: cardShiftY.get() }],
  }));

  const current = SAMPLE_THOUGHTS[activeSlide];

  return (
    <View
      className="bg-inverse px-14 py-12 justify-between overflow-hidden"
      style={{ flex: 1.15, position: 'relative' }}
    >
      {/* Ambient Drifting Glow Orbs (Sanzo Wada #156 Ochre + Terracotta) + Mouse Parallax */}
      <View
        pointerEvents="none"
        className={isWeb ? 'web-parallax-slow' : undefined}
        style={{ position: 'absolute', top: -110, right: -90, width: 440, height: 440 }}
      >
        <View
          className={isWeb ? 'web-orb-a' : undefined}
          style={{
            width: 440,
            height: 440,
            borderRadius: 999,
            backgroundColor: 'rgba(212, 161, 72, 0.30)',
            ...(isWeb ? ({ filter: 'blur(72px)' } as object) : {}),
          }}
        />
      </View>
      <View
        pointerEvents="none"
        className={isWeb ? 'web-parallax-fast' : undefined}
        style={{ position: 'absolute', bottom: -140, left: -100, width: 480, height: 480 }}
      >
        <View
          className={isWeb ? 'web-orb-b' : undefined}
          style={{
            width: 480,
            height: 480,
            borderRadius: 999,
            backgroundColor: 'rgba(194, 75, 39, 0.26)',
            ...(isWeb ? ({ filter: 'blur(84px)' } as object) : {}),
          }}
        />
      </View>

      {/* Rising Literary Ink Motes */}
      {isWeb && (
        <View pointerEvents="none" style={{ position: 'absolute', inset: 0 }}>
          {INK_MOTES.map((m, idx) => (
            <View
              key={idx}
              className="web-mote"
              style={
                {
                  left: m.left,
                  bottom: m.bottom,
                  width: m.size,
                  height: m.size,
                  backgroundColor: m.color,
                  animationDelay: m.delay,
                  animationDuration: m.dur,
                } as object
              }
            />
          ))}
        </View>
      )}

      {/* Floating Multilingual Script Watermarks (with depth mouse parallax) */}
      {isWeb && (
        <View pointerEvents="none" className="web-parallax-fast" style={{ position: 'absolute', inset: 0 }}>
          <Text
            className="font-headline web-glyph-float-a"
            style={{
              position: 'absolute',
              top: '13%',
              right: '11%',
              fontSize: 96,
              color: '#FAF4EB',
              opacity: 0.14,
            }}
          >
            অ
          </Text>
          <Text
            className="font-headline web-glyph-float-b"
            style={{
              position: 'absolute',
              top: '44%',
              right: '6%',
              fontSize: 82,
              color: '#DEAD55',
              opacity: 0.16,
            }}
          >
            अ
          </Text>
          <Text
            className="font-headline web-glyph-float-c"
            style={{
              position: 'absolute',
              bottom: '18%',
              right: '16%',
              fontSize: 74,
              color: '#FAF4EB',
              opacity: 0.12,
            }}
          >
            த
          </Text>
          <Text
            className="font-title-italic web-glyph-float-a"
            style={{
              position: 'absolute',
              bottom: '28%',
              left: '5%',
              fontSize: 88,
              color: '#B84E1E',
              opacity: 0.16,
            }}
          >
            Aa
          </Text>
          <Text
            className="font-headline web-glyph-float-b"
            style={{
              position: 'absolute',
              top: '26%',
              left: '74%',
              fontSize: 64,
              color: '#FAF4EB',
              opacity: 0.12,
            }}
          >
            ಕ
          </Text>
        </View>
      )}

      {/* Brand Lockup */}
      <View
        className={`flex-row items-center gap-3.5 ${isWeb ? 'web-stagger-1' : ''}`}
        style={{ zIndex: 2 }}
      >
        <PulsingMonogram darkSurface size={46} />
        <View>
          <Text className="font-headline text-headline-md text-on-inverse leading-[24px]">
            Theia
          </Text>
          <Text className="font-mono text-[10px] tracking-[1.1px] text-primary-soft uppercase">
            Voice-First Reading Companion
          </Text>
        </View>
      </View>

      {/* Main Editorial Hero & Live Cycling Thought Card */}
      <View className="gap-7" style={{ maxWidth: 540, zIndex: 2 }}>
        <View
          className={isWeb ? 'web-line-draw' : undefined}
          style={{
            width: 64,
            height: 2.5,
            backgroundColor: '#DEAD55',
            borderRadius: 999,
          }}
        />
        <View className="flex-row flex-wrap" style={{ columnGap: 10, rowGap: 2 }}>
          {HEADLINE_WORDS.map((word, idx) => (
            <Text
              key={word}
              className={`font-headline text-[44px] leading-[50px] text-on-inverse ${
                isWeb ? 'web-word-reveal' : ''
              }`}
              style={
                isWeb
                  ? ({ animationDelay: `${110 + idx * 65}ms` } as object)
                  : undefined
              }
            >
              {word}
            </Text>
          ))}
        </View>
        <Text
          className={`font-body text-[16px] leading-[26px] text-primary-soft ${
            isWeb ? 'web-stagger-3' : ''
          }`}
        >
          Speak freely in English, Bengali, Hindi, or any Indian language. Theia keeps your notes chapter-locked, spoiler-free, and grounded strictly in what you actually thought.
        </Text>

        {/* Live Cycling Ivory Thought Card (3D Mouse Tilt + Spotlight Sheen + Slide Progress) */}
        <View className={isWeb ? 'web-stagger-4 web-card-float' : undefined}>
          <View
            className={`bg-surface rounded-xl p-5 gap-3 border border-line ${
              isWeb ? 'web-tilt-card web-spotlight' : ''
            }`}
            style={{
              shadowColor: '#070C0C',
              shadowOpacity: 0.24,
              shadowRadius: 28,
              shadowOffset: { width: 0, height: 14 },
            }}
          >
            {/* 4.5s Slide Progress Bar */}
            {isWeb && (
              <View
                pointerEvents="none"
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  right: 0,
                  height: 3,
                  backgroundColor: 'rgba(24,56,52,0.08)',
                  zIndex: 3,
                }}
              >
                <View
                  key={`prog-${activeSlide}`}
                  className="web-progress-fill"
                  style={{
                    height: 3,
                    width: '100%',
                    backgroundColor: '#B84E1E',
                  }}
                />
              </View>
            )}
            <View className="flex-row items-center justify-between gap-2">
              <View className="flex-row items-center gap-2">
                <View
                  className={isWeb ? 'web-dot-ping' : undefined}
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 999,
                    backgroundColor: '#B84E1E',
                  }}
                />
                <Text className="font-mono-bold text-[10px] tracking-[0.7px] text-terracotta uppercase">
                  Live Voice · Saaras v4
                </Text>
              </View>
              <MiniWaveform color="#B84E1E" scale={0.9} />
            </View>

            <Animated.View style={cardAnimStyle} className="gap-2.5">
              <View className="flex-row items-center justify-between">
                <View className="flex-row items-center gap-2">
                  <Text className="font-title-italic text-label-lg text-primary">
                    {current.index}
                  </Text>
                  <MonoBadge label={current.chapter} />
                  <MonoBadge label={current.tag} tone="surface" />
                </View>
                <View className="flex-row items-center gap-1 px-2 py-0.5 rounded-full bg-terracotta-soft">
                  <Mic size={10} color="#B84E1E" />
                  <Text className="font-mono-bold text-[9px] text-on-terracotta-soft uppercase">
                    {current.langBadge}
                  </Text>
                </View>
              </View>

              <Text
                className="font-headline-italic text-title-md text-ink leading-[25px]"
                style={{ minHeight: 50 }}
              >
                {current.quote}
              </Text>

              <Text className="font-mono text-[10px] text-muted">
                {current.book} · {current.meta}
              </Text>
            </Animated.View>

            {/* Interactive slide switcher pills */}
            <View className="flex-row items-center gap-2 pt-1">
              {SAMPLE_THOUGHTS.map((s, idx) => {
                const active = idx === activeSlide;
                return (
                  <Pressable
                    key={s.langBadge}
                    onPress={() => setActiveSlide(idx)}
                    accessibilityLabel={`Show ${s.langBadge} example`}
                    className={isWeb ? 'web-btn' : undefined}
                    style={{
                      height: 5,
                      width: active ? 28 : 10,
                      borderRadius: 999,
                      backgroundColor: active ? '#B84E1E' : '#DFD9D0',
                    }}
                  />
                );
              })}
            </View>
          </View>
        </View>
      </View>

      {/* Footer Infinite Multilingual Marquee + Feature Chips */}
      <View
        className={`gap-3 ${isWeb ? 'web-stagger-5' : ''}`}
        style={{ zIndex: 2 }}
      >
        {isWeb && (
          <View className="web-marquee">
            <View className="web-marquee-track">
              {[...MARQUEE_LANGUAGES, ...MARQUEE_LANGUAGES].map((lang, idx) => (
                <Text
                  key={`${lang}-${idx}`}
                  className="font-headline text-[14px]"
                  style={{ color: idx % 3 === 0 ? '#DEAD55' : 'rgba(246,239,226,0.58)' }}
                >
                  {lang}
                </Text>
              ))}
            </View>
          </View>
        )}
        <View className="flex-row flex-wrap items-center gap-3">
          {['22+ Indian Languages', 'Anti-Spoiler Lock', 'Grounded Reviews'].map(
            (feat) => (
              <View
                key={feat}
                className={`px-3 py-1.5 rounded-full border border-on-inverse/20 ${
                  isWeb ? 'web-filter-pill' : ''
                }`}
                style={{ backgroundColor: 'rgba(255,253,248,0.06)' }}
              >
                <Text className="font-mono text-[10px] tracking-[0.4px] text-primary-soft">
                  {feat}
                </Text>
              </View>
            )
          )}
        </View>
      </View>
    </View>
  );
}

/**
 * Animated Mobile Auth top header with ambient paper warmth, pulsing monogram,
 * animated Ochre rule, and compact multilingual voice pill strip.
 */
export function AuthMobileHeader() {
  return (
    <View className="gap-gutter-md" style={{ position: 'relative' }}>
      <View
        pointerEvents="none"
        className={isWeb ? 'web-orb-a' : undefined}
        style={{
          position: 'absolute',
          top: -60,
          right: -50,
          width: 190,
          height: 190,
          borderRadius: 999,
          backgroundColor: 'rgba(212, 161, 72, 0.16)',
          ...(isWeb ? ({ filter: 'blur(44px)' } as object) : {}),
        }}
      />
      <View
        className={`flex-row items-center gap-gutter-sm ${
          isWeb ? 'web-stagger-1' : ''
        }`}
      >
        <PulsingMonogram size={44} />
        <View className="flex-1 min-w-0">
          <Text className="font-headline text-headline-md text-ink">Theia</Text>
          <Text className="font-mono text-[10px] tracking-[1px] text-muted uppercase">
            Reading Companion
          </Text>
        </View>
        <View className="flex-row items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-surface border border-line">
          <MiniWaveform color="#B84E1E" scale={0.72} />
          <Text className="font-mono-bold text-[9px] text-terracotta uppercase">
            22+
          </Text>
        </View>
      </View>

      <View
        className={isWeb ? 'web-line-draw' : undefined}
        style={{
          width: 48,
          height: 2.5,
          backgroundColor: '#DEAD55',
          borderRadius: 999,
        }}
      />
      <Text
        className={`font-headline text-display-lg-mobile text-ink leading-[34px] ${
          isWeb ? 'web-stagger-2' : ''
        }`}
      >
        Remember every chapter in your own voice.
      </Text>
      <Text
        className={`font-body text-body-md text-ink-2 ${
          isWeb ? 'web-stagger-3' : ''
        }`}
      >
        Capture thoughts in English, Bengali, Hindi, or any Indian language—with spoiler-free recaps and grounded reviews.
      </Text>
    </View>
  );
}

interface AnimatedAuthCardProps {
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
 * Premium Auth Card with:
 * - Spring-animated sliding segmented control (Sign In <-> Create Account)
 * - Animated Name field reveal on Create Account
 * - Tactile focus halos on inputs
 * - Shimmering primary CTA with press spring & arrow nudge
 * - Horizontal shake feedback on error
 */
export function AnimatedAuthCard({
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
}: AnimatedAuthCardProps) {
  const reduced = useReducedMotion();
  const [focusedField, setFocusedField] = useState<
    'name' | 'email' | 'password' | null
  >(null);
  const [trackWidth, setTrackWidth] = useState(0);

  // Sliding segmented thumb
  const thumbX = useSharedValue(0);
  // Error shake
  const shakeX = useSharedValue(0);
  // Name field reveal
  const nameOpacity = useSharedValue(authMode === 'register' ? 1 : 0);
  const nameShift = useSharedValue(authMode === 'register' ? 0 : -8);
  // Heading crossfade
  const copyOpacity = useSharedValue(1);
  // Card entrance on native
  const cardEnterOpacity = useSharedValue(reduced || isWeb ? 1 : 0);
  const cardEnterY = useSharedValue(reduced || isWeb ? 0 : 18);

  useEffect(() => {
    if (reduced || isWeb) return;
    cardEnterOpacity.set(
      withDelay(100, withTiming(1, { duration: 420, easing: EASE_OUT_EDITORIAL }))
    );
    cardEnterY.set(
      withDelay(100, withTiming(0, { duration: 420, easing: EASE_OUT_EDITORIAL }))
    );
  }, [cardEnterOpacity, cardEnterY, reduced]);

  useEffect(() => {
    const target = authMode === 'register' && trackWidth > 0 ? (trackWidth - 8) / 2 : 0;
    if (reduced) {
      thumbX.set(target);
    } else {
      thumbX.set(
        withSpring(target, {
          damping: 20,
          stiffness: 220,
          mass: 0.8,
          reduceMotion: ReduceMotion.System,
        })
      );
    }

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
    copyOpacity.set(0.25);
    copyOpacity.set(
      withTiming(1, { duration: 260, easing: EASE_OUT_EDITORIAL })
    );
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

  const cardAnimStyle = useAnimatedStyle(() => ({
    opacity: cardEnterOpacity.get(),
    transform: [{ translateY: cardEnterY.get() }, { translateX: shakeX.get() }],
  }));

  const thumbStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: thumbX.get() }],
  }));

  const nameAnimStyle = useAnimatedStyle(() => ({
    opacity: nameOpacity.get(),
    transform: [{ translateY: nameShift.get() }],
  }));

  const copyAnimStyle = useAnimatedStyle(() => ({
    opacity: copyOpacity.get(),
  }));

  const handleTrackLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    setTrackWidth(w);
    if (authMode === 'register') {
      thumbX.set((w - 8) / 2);
    }
  };

  const inputHalo = (field: 'name' | 'email' | 'password') =>
    isWeb
      ? {
          borderColor: focusedField === field ? '#005552' : '#DFD9D0',
          backgroundColor: focusedField === field ? '#FFFDF9' : '#FAF4EB',
        }
      : {
          borderColor: '#DFD9D0',
          backgroundColor: '#FAF4EB',
        };

  const handleFieldFocus = (field: 'name' | 'email' | 'password') => {
    if (isWeb) setFocusedField(field);
  };

  const handleFieldBlur = (field: 'name' | 'email' | 'password') => {
    if (isWeb) setFocusedField((prev) => (prev === field ? null : prev));
  };

  return (
    <View
      className={isWeb ? 'web-fade-scale w-full' : 'w-full'}
      style={{ maxWidth: 520, position: 'relative' }}
    >
      {/* Subtle ambient paper glow behind the card on desktop */}
      {isWeb && (
        <View
          pointerEvents="none"
          className="web-orb-b"
          style={{
            position: 'absolute',
            inset: -34,
            borderRadius: 40,
            backgroundColor: 'rgba(222, 173, 85, 0.16)',
            ...({ filter: 'blur(42px)' } as object),
          }}
        />
      )}

      <Animated.View
        style={[
          cardAnimStyle,
          {
            padding: 38,
            rowGap: 24,
            borderRadius: 20,
            shadowColor: '#004340',
            shadowOpacity: 0.09,
            shadowRadius: 28,
            shadowOffset: { width: 0, height: 12 },
            elevation: 3,
          },
        ]}
        className={`bg-surface w-full overflow-hidden ${
          isWeb ? 'web-spotlight web-auth-card-glow' : 'border border-line'
        } ${error && isWeb ? 'web-shake' : ''}`}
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
            opacity: 0.9,
          }}
        />

        {/* Dynamic Header Copy */}
        <Animated.View style={[copyAnimStyle, { rowGap: 6 }]}>
          <View className="flex-row items-center gap-2.5">
            <Text className="font-headline text-[28px] leading-[34px] text-ink">
              {authMode === 'login' ? 'Welcome back' : 'Create your desk'}
            </Text>
            {authMode === 'register' && (
              <View className="px-2.5 py-0.5 rounded-full bg-primary-soft border border-primary/20">
                <Text className="font-mono-bold text-[9px] text-primary uppercase">
                  New
                </Text>
              </View>
            )}
          </View>
          <Text className="font-body text-body-md text-ink-2 leading-[22px]">
            {authMode === 'login'
              ? 'Sign in to jump straight back to your Reading Desk.'
              : 'Create your account to personalize your language and shelf.'}
          </Text>
        </Animated.View>

        {/* Roomy Spring-Animated Sliding Segmented Control */}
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
                  backgroundColor: '#FFFDF9',
                  borderWidth: 1,
                  borderColor: 'rgba(0, 85, 82, 0.16)',
                  shadowColor: '#005552',
                  shadowOpacity: 0.09,
                  shadowRadius: 8,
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
        <View style={{ rowGap: 20 }}>
          {/* Animated Name Field (Create Account only) */}
          {authMode === 'register' && (
            <Animated.View style={[nameAnimStyle, { rowGap: 10 }]}>
              <Text
                className="font-mono-bold text-[11px] tracking-[1.1px] text-muted uppercase"
                style={{ marginLeft: 2 }}
              >
                Name
              </Text>
              <View
                collapsable={false}
                className={`border ${isWeb ? 'web-input-shell' : ''}`}
                style={{
                  ...inputHalo('name'),
                  borderRadius: 12,
                  paddingHorizontal: 16,
                  minHeight: 52,
                  justifyContent: 'center',
                }}
              >
                <TextInput
                  value={displayName}
                  onChangeText={onChangeDisplayName}
                  onFocus={() => handleFieldFocus('name')}
                  onBlur={() => handleFieldBlur('name')}
                  placeholder="Your name"
                  placeholderTextColor="#757069"
                  autoCapitalize="words"
                  underlineColorAndroid="transparent"
                  className="font-body text-body-md text-ink py-3.5"
                  style={isWeb ? ({ outlineStyle: 'none' } as object) : undefined}
                />
              </View>
            </Animated.View>
          )}

          {/* Email Field */}
          <View style={{ rowGap: 10 }}>
            <Text
              className="font-mono-bold text-[11px] tracking-[1.1px] text-muted uppercase"
              style={{ marginLeft: 2 }}
            >
              Email
            </Text>
            <View
              collapsable={false}
              className={`border ${isWeb ? 'web-input-shell' : ''}`}
              style={{
                ...inputHalo('email'),
                borderRadius: 12,
                paddingHorizontal: 16,
                minHeight: 52,
                justifyContent: 'center',
              }}
            >
              <TextInput
                value={email}
                onChangeText={onChangeEmail}
                onFocus={() => handleFieldFocus('email')}
                onBlur={() => handleFieldBlur('email')}
                placeholder="you@example.com"
                placeholderTextColor="#757069"
                autoCapitalize="none"
                keyboardType="email-address"
                underlineColorAndroid="transparent"
                className="font-body text-body-md text-ink py-3.5"
                style={isWeb ? ({ outlineStyle: 'none' } as object) : undefined}
              />
            </View>
          </View>

          {/* Password Field */}
          <View style={{ rowGap: 10 }}>
            <Text
              className="font-mono-bold text-[11px] tracking-[1.1px] text-muted uppercase"
              style={{ marginLeft: 2 }}
            >
              Password
            </Text>
            <View
              collapsable={false}
              className={`flex-row items-center border ${
                isWeb ? 'web-input-shell' : ''
              }`}
              style={{
                ...inputHalo('password'),
                borderRadius: 12,
                paddingHorizontal: 16,
                minHeight: 52,
              }}
            >
              <TextInput
                value={password}
                onChangeText={onChangePassword}
                onFocus={() => handleFieldFocus('password')}
                onBlur={() => handleFieldBlur('password')}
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
                style={isWeb ? ({ outlineStyle: 'none' } as object) : undefined}
              />
              <Pressable
                onPress={onTogglePassword}
                hitSlop={8}
                className={`pl-2 py-2 ${isWeb ? 'web-btn' : ''}`}
              >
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

        {/* Shimmering Primary CTA (bottom helper text removed) */}
        <EditorialPress
          onPress={onSubmit}
          disabled={!canSubmit}
          style={{ minHeight: 54, borderRadius: 12 }}
          className={`flex-row items-center justify-center gap-2 ${
            canSubmit
              ? isWeb
                ? 'bg-primary web-cta-shimmer web-magnetic'
                : 'bg-primary'
              : 'bg-line'
          }`}
        >
          {signingIn ? (
            <ActivityIndicator color="#FFFDF9" />
          ) : (
            <>
              <Text
                className={`font-label text-label-lg ${
                  canSubmit ? 'text-on-primary' : 'text-muted'
                }`}
              >
                {authMode === 'register' ? 'Continue to Setup' : 'Sign In'}
              </Text>
              <View className={isWeb ? 'web-cta-arrow' : undefined}>
                <ArrowRight
                  size={17}
                  color={canSubmit ? '#FFFDF9' : '#757069'}
                  strokeWidth={2.2}
                />
              </View>
            </>
          )}
        </EditorialPress>

        {onTryGuest && (
          <View style={{ rowGap: 12 }}>
            <View className="flex-row items-center gap-3">
              <View className="flex-1 h-[1px] bg-line" />
              <Text className="font-mono text-[10px] uppercase tracking-[0.8px] text-muted">
                or explore without signing up
              </Text>
              <View className="flex-1 h-[1px] bg-line" />
            </View>
            <EditorialPress
              onPress={onTryGuest}
              accessibilityLabel="Try it out as a guest"
              style={{ minHeight: 50, borderRadius: 12 }}
              className={`flex-row items-center justify-center gap-2 bg-terracotta-soft border border-terracotta/35 px-4 ${
                isWeb ? 'web-magnetic' : ''
              }`}
            >
              <Text className="font-label text-label-lg text-on-terracotta-soft">
                Try it out
              </Text>
              <ArrowRight size={16} color="#7A2F0D" strokeWidth={2.2} />
            </EditorialPress>
            <Text className="font-body text-[12px] text-ink-2 text-center">
              Opens a guest shelf with classic books, sample thoughts &amp; review drafts.
            </Text>
          </View>
        )}
      </Animated.View>
    </View>
  );
}
