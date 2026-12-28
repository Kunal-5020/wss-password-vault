import React from 'react';
import { Pressable, StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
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

/** Silky, deliberate Apple-style screen/modal spring (~500ms, zero overshoot). */
export const SPRING_CRITICALLY_DAMPED = {
  duration: 500,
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

const OUTER_LAYOUT_KEYS = new Set<keyof ViewStyle>([
  'position',
  'top',
  'right',
  'bottom',
  'left',
  'zIndex',
  'flex',
  'flexGrow',
  'flexShrink',
  'flexBasis',
  'alignSelf',
  'margin',
  'marginTop',
  'marginRight',
  'marginBottom',
  'marginLeft',
  'marginHorizontal',
  'marginVertical',
  'width',
]);

function splitLayoutStyle(raw: StyleProp<ViewStyle>): {
  outer: ViewStyle;
  inner: ViewStyle;
} {
  const flat = StyleSheet.flatten(raw);
  if (!flat) return { outer: {}, inner: {} };
  const outer: Record<string, unknown> = {};
  const inner: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(flat)) {
    if (v === undefined) continue;
    if (OUTER_LAYOUT_KEYS.has(k as keyof ViewStyle)) {
      outer[k] = v;
    } else {
      inner[k] = v;
    }
  }
  return { outer: outer as ViewStyle, inner: inner as ViewStyle };
}

interface PressableScaleProps {
  children: React.ReactNode;
  onPress?: () => void;
  onLongPress?: () => void;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  containerStyle?: StyleProp<ViewStyle>;
  hitSlop?: number;
  accessibilityLabel?: string;
}

/**
 * Layout-safe UI-thread pressable (115ms, scale 0.97).
 * Positioning/flex styles always stay on the outer Pressable so hit targets never desync.
 */
export function PressableScale({
  children,
  onPress,
  onLongPress,
  disabled = false,
  style,
  containerStyle,
  hitSlop = 10,
  accessibilityLabel,
}: PressableScaleProps) {
  const reduced = useReducedMotion();
  const scale = useSharedValue(1);
  const { outer, inner } = splitLayoutStyle(style);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.get() }],
  }));

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={280}
      hitSlop={hitSlop}
      pressRetentionOffset={20}
      style={[outer, containerStyle]}
      onPressIn={() => {
        if (disabled || reduced) return;
        scale.set(withTiming(0.97, { duration: 115, easing: EASE_OUT }));
      }}
      onPressOut={() => {
        if (reduced) return;
        scale.set(withTiming(1, { duration: 150, easing: EASE_OUT }));
      }}
    >
      <Animated.View style={[inner, animatedStyle]}>{children}</Animated.View>
    </Pressable>
  );
}
