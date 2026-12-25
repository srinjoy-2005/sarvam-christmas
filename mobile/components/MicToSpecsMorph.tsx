import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  interpolate,
  interpolateColor,
  useAnimatedProps,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);
const AnimatedPath = Animated.createAnimatedComponent(Path);
const AnimatedRect = Animated.createAnimatedComponent(Rect);
const AnimatedLine = Animated.createAnimatedComponent(Line);

interface MicToSpecsOverlayProps {
  visible: boolean;
  onComplete: () => void;
}

/**
 * Full-screen Hearth editorial morph overlay:
 * Terracotta Mic -> expands into a calm teal hero emblem as the mic geometry
 * splits into two round reading-glasses lenses, curved bridge, temple arms,
 * and a brief muted-gold glint before entering `/capture`.
 */
export function MicToSpecsOverlay({ visible, onComplete }: MicToSpecsOverlayProps) {
  const backdrop = useSharedValue(0);
  const heroScale = useSharedValue(0.62);
  const heroY = useSharedValue(180);
  const morph = useSharedValue(0); // 0 = mic, 1 = reading specs
  const ring = useSharedValue(0);
  const glint = useSharedValue(0);
  const caption = useSharedValue(0);

  useEffect(() => {
    if (!visible) {
      backdrop.value = 0;
      heroScale.value = 0.62;
      heroY.value = 180;
      morph.value = 0;
      ring.value = 0;
      glint.value = 0;
      caption.value = 0;
      return;
    }

    // 1. Warm paper veil rises & mic circle lifts cleanly to center
    backdrop.value = withTiming(1, {
      duration: 240,
      easing: Easing.out(Easing.cubic),
    });

    heroY.value = withSpring(0, {
      damping: 18,
      stiffness: 170,
      mass: 0.9,
    });

    heroScale.value = withSequence(
      withTiming(0.86, { duration: 90, easing: Easing.out(Easing.quad) }),
      withSpring(1.06, { damping: 12, stiffness: 210 }),
      withTiming(1, { duration: 160, easing: Easing.out(Easing.quad) })
    );

    // 2. Soft concentric halo ripple
    ring.value = withDelay(
      60,
      withTiming(1, { duration: 540, easing: Easing.out(Easing.cubic) })
    );

    // 3. Core geometric morph: mic -> reading specs
    morph.value = withDelay(
      110,
      withTiming(1, {
        duration: 420,
        easing: Easing.bezier(0.22, 1, 0.36, 1),
      })
    );

    // 4. Subtle gold lens glint right as specs lock into shape
    glint.value = withDelay(
      400,
      withTiming(1, { duration: 300, easing: Easing.out(Easing.cubic) })
    );

    // 5. Editorial italic whisper caption
    caption.value = withDelay(
      340,
      withTiming(1, { duration: 220, easing: Easing.out(Easing.cubic) })
    );

    // 6. Hand off to `/capture` once the specs settle
    const timer = setTimeout(() => {
      onComplete();
    }, 820);

    return () => clearTimeout(timer);
  }, [visible, backdrop, heroScale, heroY, morph, ring, glint, caption, onComplete]);

  // ── Container & Badge Styles ────────────────────────────────────────────────
  const backdropStyle = useAnimatedStyle(() => ({
    opacity: backdrop.value,
  }));

  const heroWrapStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: heroY.value }, { scale: heroScale.value }],
  }));

  const badgeColorStyle = useAnimatedStyle(() => ({
    backgroundColor: interpolateColor(
      morph.value,
      [0, 0.55, 1],
      ['#B84E1E', '#5D5239', '#005552']
    ),
  }));

  const ringStyle = useAnimatedStyle(() => ({
    opacity: interpolate(ring.value, [0, 0.2, 1], [0, 0.32, 0]),
    transform: [{ scale: interpolate(ring.value, [0, 1], [0.85, 2.2]) }],
    borderColor: interpolateColor(
      morph.value,
      [0, 1],
      ['#B84E1E', '#005552']
    ),
  }));

  const secondRingStyle = useAnimatedStyle(() => ({
    opacity: interpolate(ring.value, [0, 0.35, 1], [0, 0.18, 0]),
    transform: [{ scale: interpolate(ring.value, [0, 1], [0.75, 1.65]) }],
    borderColor: '#DEAD55',
  }));

  const captionStyle = useAnimatedStyle(() => ({
    opacity: caption.value,
    transform: [{ translateY: interpolate(caption.value, [0, 1], [10, 0]) }],
  }));

  // ── Mic Geometry (fades & compresses cleanly into lens origin) ──────────────
  const micCapsuleProps = useAnimatedProps(() => {
    const t = interpolate(morph.value, [0, 0.38], [0, 1], 'clamp');
    return {
      opacity: 1 - t,
      x: interpolate(t, [0, 1], [34, 37]),
      y: interpolate(t, [0, 1], [8, 19]),
      width: interpolate(t, [0, 1], [12, 6]),
      height: interpolate(t, [0, 1], [19, 10]),
      rx: interpolate(t, [0, 1], [6, 3]),
    };
  });

  const micCradleProps = useAnimatedProps(() => {
    const t = interpolate(morph.value, [0, 0.44], [0, 1], 'clamp');
    return {
      opacity: interpolate(t, [0, 0.65, 1], [1, 0.45, 0]),
      strokeDashoffset: interpolate(t, [0, 1], [0, 36]),
    };
  });

  const micStemProps = useAnimatedProps(() => {
    const t = interpolate(morph.value, [0, 0.3], [0, 1], 'clamp');
    return {
      opacity: 1 - t,
      y1: interpolate(t, [0, 1], [29, 25]),
      y2: interpolate(t, [0, 1], [37, 25]),
    };
  });

  const micFootProps = useAnimatedProps(() => {
    const t = interpolate(morph.value, [0, 0.25], [0, 1], 'clamp');
    return {
      opacity: 1 - t,
      x1: interpolate(t, [0, 1], [33, 40]),
      x2: interpolate(t, [0, 1], [47, 40]),
    };
  });

  // ── Reading Specs Geometry (splits outward from mic center) ─────────────────
  const leftLensProps = useAnimatedProps(() => {
    const t = interpolate(morph.value, [0.14, 0.88], [0, 1], 'clamp');
    return {
      opacity: interpolate(t, [0, 0.2, 1], [0, 1, 1]),
      cx: interpolate(t, [0, 1], [40, 24.5]),
      cy: interpolate(t, [0, 1], [18, 25]),
      r: interpolate(t, [0, 1], [4.5, 11.5]),
      fillOpacity: interpolate(t, [0.5, 1], [0, 0.14], 'clamp'),
    };
  });

  const rightLensProps = useAnimatedProps(() => {
    const t = interpolate(morph.value, [0.14, 0.88], [0, 1], 'clamp');
    return {
      opacity: interpolate(t, [0, 0.2, 1], [0, 1, 1]),
      cx: interpolate(t, [0, 1], [40, 55.5]),
      cy: interpolate(t, [0, 1], [18, 25]),
      r: interpolate(t, [0, 1], [4.5, 11.5]),
      fillOpacity: interpolate(t, [0.5, 1], [0, 0.14], 'clamp'),
    };
  });

  // Tiny center pupil dots on frames as glasses lock in (hinge rivets)
  const hingeProps = useAnimatedProps(() => {
    const t = interpolate(morph.value, [0.68, 1], [0, 1], 'clamp');
    return {
      opacity: t,
    };
  });

  // Nose bridge draws in right between both lenses
  const bridgeProps = useAnimatedProps(() => {
    const t = interpolate(morph.value, [0.42, 0.82], [0, 1], 'clamp');
    return {
      opacity: interpolate(t, [0, 0.15, 1], [0, 1, 1]),
      strokeDashoffset: interpolate(t, [0, 1], [14, 0]),
    };
  });

  // Left & right temple arms unfold outward
  const leftArmProps = useAnimatedProps(() => {
    const t = interpolate(morph.value, [0.56, 0.96], [0, 1], 'clamp');
    return {
      opacity: interpolate(t, [0, 0.15, 1], [0, 1, 1]),
      strokeDashoffset: interpolate(t, [0, 1], [12, 0]),
    };
  });

  const rightArmProps = useAnimatedProps(() => {
    const t = interpolate(morph.value, [0.56, 0.96], [0, 1], 'clamp');
    return {
      opacity: interpolate(t, [0, 0.15, 1], [0, 1, 1]),
      strokeDashoffset: interpolate(t, [0, 1], [12, 0]),
    };
  });

  // Subtle gold reflection glint gliding across each lens
  const leftGlintProps = useAnimatedProps(() => ({
    opacity: interpolate(glint.value, [0, 0.35, 1], [0, 0.95, 0]),
    x1: interpolate(glint.value, [0, 1], [18, 28]),
    x2: interpolate(glint.value, [0, 1], [22, 32]),
  }));

  const rightGlintProps = useAnimatedProps(() => ({
    opacity: interpolate(glint.value, [0, 0.35, 1], [0, 0.95, 0]),
    x1: interpolate(glint.value, [0, 1], [49, 59]),
    x2: interpolate(glint.value, [0, 1], [53, 63]),
  }));

  if (!visible) return null;

  return (
    <Animated.View
      pointerEvents="auto"
      style={[StyleSheet.absoluteFill, styles.container, backdropStyle]}
    >
      <Animated.View style={[styles.heroWrap, heroWrapStyle]}>
        {/* Expanding halo rings */}
        <Animated.View style={[styles.haloRing, ringStyle]} />
        <Animated.View style={[styles.haloRingInner, secondRingStyle]} />

        {/* Morphing hero circle */}
        <Animated.View style={[styles.heroCircle, badgeColorStyle]}>
          <Svg width={78} height={48} viewBox="0 0 80 48" fill="none">
            {/* Mic Capsule */}
            <AnimatedRect
              animatedProps={micCapsuleProps}
              fill="#FFFCF6"
              stroke="#FFFCF6"
              strokeWidth={1.5}
            />

            {/* Mic U-Cradle */}
            <AnimatedPath
              animatedProps={micCradleProps}
              d="M28 18 A12 11 0 0 0 52 18"
              stroke="#FFFCF6"
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeDasharray="36"
            />

            {/* Mic Stem & Base */}
            <AnimatedLine
              animatedProps={micStemProps}
              x1={40}
              x2={40}
              stroke="#FFFCF6"
              strokeWidth={2.5}
              strokeLinecap="round"
            />
            <AnimatedLine
              animatedProps={micFootProps}
              y1={37}
              y2={37}
              stroke="#FFFCF6"
              strokeWidth={2.5}
              strokeLinecap="round"
            />

            {/* Reading Specs — Left & Right Round Lenses */}
            <AnimatedCircle
              animatedProps={leftLensProps}
              stroke="#FFFCF6"
              strokeWidth={2.5}
              fill="#FFFCF6"
            />
            <AnimatedCircle
              animatedProps={rightLensProps}
              stroke="#FFFCF6"
              strokeWidth={2.5}
              fill="#FFFCF6"
            />

            {/* Curved Nose Bridge */}
            <AnimatedPath
              animatedProps={bridgeProps}
              d="M36 23.5 Q40 19 44 23.5"
              stroke="#FFFCF6"
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeDasharray="14"
            />

            {/* Temple Arms */}
            <AnimatedPath
              animatedProps={leftArmProps}
              d="M13 22.5 L6 19.5"
              stroke="#FFFCF6"
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeDasharray="12"
            />
            <AnimatedPath
              animatedProps={rightArmProps}
              d="M67 22.5 L74 19.5"
              stroke="#FFFCF6"
              strokeWidth={2.5}
              strokeLinecap="round"
              strokeDasharray="12"
            />

            {/* Hinge Rivets */}
            <AnimatedCircle
              animatedProps={hingeProps}
              cx={13.5}
              cy={22.5}
              r={1.3}
              fill="#DEAD55"
            />
            <AnimatedCircle
              animatedProps={hingeProps}
              cx={66.5}
              cy={22.5}
              r={1.3}
              fill="#DEAD55"
            />

            {/* Warm Gold Lens Glints */}
            <AnimatedLine
              animatedProps={leftGlintProps}
              y1={20}
              y2={28}
              stroke="#DEAD55"
              strokeWidth={1.8}
              strokeLinecap="round"
            />
            <AnimatedLine
              animatedProps={rightGlintProps}
              y1={20}
              y2={28}
              stroke="#DEAD55"
              strokeWidth={1.8}
              strokeLinecap="round"
            />
          </Svg>
        </Animated.View>
      </Animated.View>

      {/* Editorial whisper caption */}
      <Animated.View style={[styles.captionWrap, captionStyle]}>
        <Text className="font-headline-italic text-headline-sm text-ink">
          Putting on your reading glasses…
        </Text>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: 'rgba(250, 244, 235, 0.96)',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 50,
  },
  heroWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroCircle: {
    width: 120,
    height: 120,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#172726',
    shadowOpacity: 0.16,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 8 },
    elevation: 8,
  },
  haloRing: {
    position: 'absolute',
    width: 120,
    height: 120,
    borderRadius: 999,
    borderWidth: 2,
  },
  haloRingInner: {
    position: 'absolute',
    width: 120,
    height: 120,
    borderRadius: 999,
    borderWidth: 1.5,
  },
  captionWrap: {
    position: 'absolute',
    bottom: '34%',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
});
