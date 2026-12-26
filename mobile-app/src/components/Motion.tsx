import React from 'react';
import { Pressable, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

export const EASE_OUT = Easing.bezier(0.23, 1, 0.32, 1);
export const EASE_IN_OUT = Easing.bezier(0.77, 0, 0.175, 1);
export const EASE_SHEET = Easing.bezier(0.32, 0.72, 0, 1);

/** Silky, deliberate Apple-style screen/modal spring (~520ms, zero overshoot). */
export const SPRING_CRITICALLY_DAMPED = {
  duration: 540,
  dampingRatio: 1,
  reduceMotion: ReduceMotion.System,
} as const;

/** Momentum spring when a user flicks/releases a sheet or detail panel. */
export const SPRING_MOMENTUM = {
  duration: 420,
  dampingRatio: 0.85,
  reduceMotion: ReduceMotion.System,
} as const;

/** Apple's exponential-decay momentum projection (WWDC Designing Fluid Interfaces). */
export function projectVelocity(velocity: number, decelerationRate = 0.998): number {
  'worklet';
  return ((velocity / 1000) * decelerationRate) / (1 - decelerationRate);
}

/** Progressive resistance past a hard drag boundary. */
export function rubberbandClamp(
  overshoot: number,
  dimension: number,
  constant = 0.55,
): number {
  'worklet';
  return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
}

interface PressableScaleProps {
  children: React.ReactNode;
  onPress?: () => void;
  disabled?: boolean;
  style?: ViewStyle | ViewStyle[];
  hitSlop?: number;
}

/**
 * Instant pointer-down response (120ms, scale 0.97) on the UI thread.
 */
export function PressableScale({
  children,
  onPress,
  disabled = false,
  style,
  hitSlop = 10,
}: PressableScaleProps) {
  const reduced = useReducedMotion();
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.get() }],
  }));

  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      hitSlop={hitSlop}
      pressRetentionOffset={16}
      onPressIn={() => {
        if (disabled || reduced) return;
        scale.set(withTiming(0.97, { duration: 120, easing: EASE_OUT }));
      }}
      onPressOut={() => {
        if (reduced) return;
        scale.set(withTiming(1, { duration: 160, easing: EASE_OUT }));
      }}
    >
      <Animated.View style={[style, animatedStyle]}>{children}</Animated.View>
    </Pressable>
  );
}
