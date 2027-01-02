import React, { useEffect } from 'react';
import { Text, View } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

const SPINES = [
  { height: 46, color: '#163A3A', delay: 0 },
  { height: 54, color: '#B84E1E', delay: 240 },
  { height: 42, color: '#7D4E6E', delay: 480 },
  { height: 52, color: '#005552', delay: 720 },
  { height: 44, color: '#4A2B24', delay: 960 },
  { height: 50, color: '#1E3F4B', delay: 1200 },
];

const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);

function AnimatedSpine({
  height,
  color,
  delay,
  reduced,
}: {
  height: number;
  color: string;
  delay: number;
  reduced: boolean;
}) {
  const y = useSharedValue(0);
  const rot = useSharedValue(0);

  useEffect(() => {
    if (reduced) {
      y.set(0);
      rot.set(0);
      return;
    }
    y.set(
      withDelay(
        delay,
        withRepeat(
          withSequence(
            withTiming(-11, {
              duration: 340,
              easing: EASE_OUT,
              reduceMotion: ReduceMotion.System,
            }),
            withTiming(0, {
              duration: 340,
              easing: EASE_OUT,
              reduceMotion: ReduceMotion.System,
            }),
            withTiming(0, { duration: 1120 })
          ),
          -1,
          false
        )
      )
    );
    rot.set(
      withDelay(
        delay,
        withRepeat(
          withSequence(
            withTiming(-3.5, {
              duration: 340,
              easing: EASE_OUT,
              reduceMotion: ReduceMotion.System,
            }),
            withTiming(0, {
              duration: 340,
              easing: EASE_OUT,
              reduceMotion: ReduceMotion.System,
            }),
            withTiming(0, { duration: 1120 })
          ),
          -1,
          false
        )
      )
    );
  }, [delay, reduced, rot, y]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: y.get() }, { rotate: `${rot.get()}deg` }],
  }));

  return (
    <Animated.View
      style={[
        animStyle,
        {
          width: 16,
          height,
          borderTopLeftRadius: 3,
          borderTopRightRadius: 3,
          backgroundColor: color,
          alignItems: 'center',
          paddingTop: 7,
        },
      ]}
    >
      <View
        style={{
          width: 10,
          height: 2,
          borderRadius: 1,
          backgroundColor: 'rgba(255, 252, 246, 0.55)',
        }}
      />
    </Animated.View>
  );
}

/**
 * Native Reanimated 4 Library Shelf Search Animation (60/120fps UI thread).
 * Shown while personalized book recommendations are loading.
 */
export function LibrarySearchLoader({
  label = 'Searching the library shelf for your next reads…',
}: {
  label?: string;
}) {
  const reduced = useReducedMotion();
  const beamX = useSharedValue(0);

  useEffect(() => {
    if (reduced) return;
    beamX.set(
      withRepeat(
        withSequence(
          withTiming(146, {
            duration: 950,
            easing: Easing.inOut(Easing.ease),
            reduceMotion: ReduceMotion.System,
          }),
          withTiming(0, {
            duration: 950,
            easing: Easing.inOut(Easing.ease),
            reduceMotion: ReduceMotion.System,
          })
        ),
        -1,
        false
      )
    );
  }, [beamX, reduced]);

  const beamStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: beamX.get() }],
  }));

  return (
    <View className="bg-surface border border-line rounded-2xl py-7 px-5 items-center gap-3.5 overflow-hidden">
      <View style={{ width: 184, alignItems: 'center' }}>
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'flex-end',
            justifyContent: 'center',
            gap: 7,
            height: 62,
            position: 'relative',
          }}
        >
          {SPINES.map((s, idx) => (
            <AnimatedSpine
              key={idx}
              height={s.height}
              color={s.color}
              delay={s.delay}
              reduced={reduced}
            />
          ))}
          {!reduced && (
            <Animated.View
              pointerEvents="none"
              style={[
                beamStyle,
                {
                  position: 'absolute',
                  top: 0,
                  bottom: 0,
                  left: 0,
                  width: 30,
                  backgroundColor: 'rgba(222, 173, 85, 0.24)',
                  borderRadius: 6,
                },
              ]}
            />
          )}
        </View>
        <View
          style={{
            width: '100%',
            height: 7,
            borderRadius: 3,
            backgroundColor: '#D6CBB8',
            borderTopWidth: 1,
            borderTopColor: '#BDB099',
          }}
        />
      </View>

      <Text className="font-headline-italic text-[14px] text-ink-2 text-center">
        {label}
      </Text>
    </View>
  );
}
