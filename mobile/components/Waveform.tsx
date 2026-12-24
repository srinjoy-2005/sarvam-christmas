import React, { useEffect } from 'react';
import { View } from 'react-native';
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

const BAR_TARGETS = [
  { base: 10, peak: 22, delay: 0 },
  { base: 18, peak: 30, delay: 90 },
  { base: 14, peak: 24, delay: 180 },
  { base: 20, peak: 32, delay: 60 },
  { base: 10, peak: 20, delay: 240 },
];

function WaveBar({
  base,
  peak,
  delay,
  active,
}: {
  base: number;
  peak: number;
  delay: number;
  active: boolean;
}) {
  const height = useSharedValue(base);

  useEffect(() => {
    if (active) {
      height.value = withDelay(
        delay,
        withRepeat(
          withSequence(
            withTiming(peak, { duration: 360, easing: Easing.inOut(Easing.ease) }),
            withTiming(base, { duration: 360, easing: Easing.inOut(Easing.ease) })
          ),
          -1,
          true
        )
      );
    } else {
      height.value = withTiming(base, { duration: 160 });
    }
  }, [active, base, peak, delay, height]);

  const animStyle = useAnimatedStyle(() => ({
    height: height.value,
  }));

  return (
    <Animated.View
      style={animStyle}
      className="w-1 rounded-full bg-terracotta"
    />
  );
}

export function Waveform({ active = true }: { active?: boolean }) {
  return (
    <View className="flex-row items-center gap-1 h-8">
      {BAR_TARGETS.map((bar, i) => (
        <WaveBar
          key={i}
          base={bar.base}
          peak={bar.peak}
          delay={bar.delay}
          active={active}
        />
      ))}
    </View>
  );
}
