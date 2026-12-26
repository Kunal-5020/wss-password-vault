import React, { useEffect } from 'react';
import { Dimensions, StyleSheet, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Circle, Defs, Line, Pattern, Rect } from 'react-native-svg';
import type { VaultBackgroundTheme } from '../lib/vault-settings';
import { useWssTheme } from '../theme/wss-theme';

const { width: SCREEN_W, height: SCREEN_H } = Dimensions.get('window');

interface AnimatedBackdropProps {
  /** Selectable moving backdrop theme from Settings -> Appearance. */
  variant?: VaultBackgroundTheme;
  /** Calibrated backdrop dim behind lists; foreground cards also stay frosted for sharp readability. */
  scrimOpacity?: number;
}

const CONSTELLATION_NODES_DARK = [
  { x: 42, y: 88, r: 3.4, c: '#C4B5FD' },
  { x: 164, y: 60, r: 2.5, c: '#38BDF8' },
  { x: 280, y: 118, r: 3.8, c: '#F472B6' },
  { x: 336, y: 215, r: 2.6, c: '#A78BFA' },
  { x: 78, y: 246, r: 3.0, c: '#60A5FA' },
  { x: 202, y: 294, r: 4.0, c: '#C084FC' },
  { x: 310, y: 372, r: 2.5, c: '#34D399' },
  { x: 52, y: 416, r: 3.2, c: '#F472B6' },
  { x: 164, y: 478, r: 3.6, c: '#818CF8' },
  { x: 286, y: 526, r: 2.8, c: '#38BDF8' },
  { x: 96, y: 606, r: 3.5, c: '#C084FC' },
  { x: 226, y: 666, r: 2.7, c: '#F472B6' },
  { x: 326, y: 722, r: 3.4, c: '#60A5FA' },
];

const CONSTELLATION_NODES_LIGHT = [
  { x: 42, y: 88, r: 3.4, c: '#7C3AED' },
  { x: 164, y: 60, r: 2.5, c: '#0284C7' },
  { x: 280, y: 118, r: 3.8, c: '#DB2777' },
  { x: 336, y: 215, r: 2.6, c: '#6D28D9' },
  { x: 78, y: 246, r: 3.0, c: '#2563EB' },
  { x: 202, y: 294, r: 4.0, c: '#7C3AED' },
  { x: 310, y: 372, r: 2.5, c: '#059669' },
  { x: 52, y: 416, r: 3.2, c: '#DB2777' },
  { x: 164, y: 478, r: 3.6, c: '#4F46E5' },
  { x: 286, y: 526, r: 2.8, c: '#0284C7' },
  { x: 96, y: 606, r: 3.5, c: '#7C3AED' },
  { x: 226, y: 666, r: 2.7, c: '#DB2777' },
  { x: 326, y: 722, r: 3.4, c: '#2563EB' },
];

const CONSTELLATION_LINKS: Array<[number, number]> = [
  [0, 1],
  [1, 2],
  [2, 3],
  [0, 4],
  [4, 5],
  [1, 5],
  [5, 6],
  [4, 7],
  [7, 8],
  [8, 5],
  [8, 9],
  [6, 9],
  [7, 10],
  [10, 11],
  [9, 11],
  [11, 12],
];

/**
 * Adaptive Light & Dark GPU-composited animated backdrops running on the Reanimated 4 UI thread.
 * Uses pure transforms & opacity while frosted foreground cards guarantee character crispness.
 */
export function AnimatedBackdrop({
  variant = 'AURORA',
  scrimOpacity = 0.24,
}: AnimatedBackdropProps) {
  const { isDark, colors } = useWssTheme();
  const reduced = useReducedMotion();
  const phaseA = useSharedValue(0);
  const phaseB = useSharedValue(0);

  useEffect(() => {
    if (reduced) {
      phaseA.set(0.45);
      phaseB.set(0.25);
      return;
    }

    const cycleMs =
      variant === 'PRISM'
        ? 4600
        : variant === 'CONSTELLATION'
          ? 6400
          : variant === 'OBSIDIAN'
            ? 8800
            : 5400;

    phaseA.set(0);
    phaseA.set(
      withRepeat(
        withSequence(
          withTiming(1, { duration: cycleMs, easing: Easing.inOut(Easing.sin) }),
          withTiming(0, { duration: cycleMs, easing: Easing.inOut(Easing.sin) }),
        ),
        -1,
        false,
      ),
    );

    phaseB.set(0);
    phaseB.set(
      withRepeat(
        withTiming(1, { duration: Math.round(cycleMs * 1.6), easing: Easing.linear }),
        -1,
        false,
      ),
    );
  }, [phaseA, phaseB, reduced, variant]);

  const auroraRibbonAStyle = useAnimatedStyle(() => {
    const a = phaseA.get();
    return {
      opacity: (isDark ? 0.65 : 0.5) + a * 0.25,
      transform: [
        { translateX: -70 + a * 140 },
        { translateY: -45 + a * 90 },
        { rotate: `${-18 + a * 20}deg` },
        { scale: 1.0 + a * 0.16 },
      ],
    };
  });

  const auroraRibbonBStyle = useAnimatedStyle(() => {
    const a = phaseA.get();
    return {
      opacity: (isDark ? 0.56 : 0.44) + (1 - a) * 0.26,
      transform: [
        { translateX: 75 - a * 150 },
        { translateY: 50 - a * 100 },
        { rotate: `${24 - a * 20}deg` },
        { scale: 1.14 - a * 0.14 },
      ],
    };
  });

  const constellationLayerAStyle = useAnimatedStyle(() => {
    const a = phaseA.get();
    return {
      opacity: (isDark ? 0.78 : 0.65) + a * 0.22,
      transform: [
        { translateX: -22 + a * 44 },
        { translateY: -28 + a * 56 },
        { scale: 1.03 + a * 0.06 },
      ],
    };
  });

  const constellationLayerBStyle = useAnimatedStyle(() => {
    const a = phaseA.get();
    return {
      opacity: (isDark ? 0.55 : 0.45) + (1 - a) * 0.22,
      transform: [
        { translateX: 18 - a * 36 },
        { translateY: 20 - a * 40 },
        { rotate: `${-3 + a * 6}deg` },
      ],
    };
  });

  const constellationOrbitStyle = useAnimatedStyle(() => {
    const b = phaseB.get();
    return {
      transform: [{ rotate: `${b * 360}deg` }],
    };
  });

  const prismSweepAStyle = useAnimatedStyle(() => {
    const a = phaseA.get();
    return {
      opacity: (isDark ? 0.58 : 0.42) + a * 0.28,
      transform: [
        { translateX: -105 + a * 210 },
        { translateY: -55 + a * 110 },
        { rotate: `${-34 + a * 32}deg` },
        { scale: 1.05 + a * 0.12 },
      ],
    };
  });

  const prismSweepBStyle = useAnimatedStyle(() => {
    const a = phaseA.get();
    return {
      opacity: (isDark ? 0.5 : 0.36) + (1 - a) * 0.3,
      transform: [
        { translateX: 95 - a * 190 },
        { translateY: 60 - a * 120 },
        { rotate: `${40 - a * 28}deg` },
        { scale: 1.12 - a * 0.12 },
      ],
    };
  });

  const obsidianShimmerStyle = useAnimatedStyle(() => {
    const a = phaseA.get();
    return {
      opacity: (isDark ? 0.35 : 0.28) + a * 0.2,
      transform: [{ translateY: -18 + a * 36 }, { scale: 1.02 + a * 0.05 }],
    };
  });

  const nodes = isDark ? CONSTELLATION_NODES_DARK : CONSTELLATION_NODES_LIGHT;
  const lineColor = isDark ? 'rgba(196, 181, 253, 0.38)' : 'rgba(109, 40, 217, 0.28)';

  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.bg }]} pointerEvents="none">
      <LinearGradient
        colors={
          isDark
            ? ['#090612', '#120A24', '#08060E']
            : ['#F5F0FF', '#EBE4FC', '#F8F6FE']
        }
        style={StyleSheet.absoluteFill}
      />

      {variant === 'AURORA' && (
        <>
          <Animated.View style={[styles.auroraRibbonTop, auroraRibbonAStyle]}>
            <LinearGradient
              colors={
                isDark
                  ? ['rgba(147, 51, 234, 0.85)', 'rgba(236, 72, 153, 0.62)', 'transparent']
                  : ['rgba(167, 139, 250, 0.72)', 'rgba(244, 114, 182, 0.45)', 'transparent']
              }
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.fill}
            />
          </Animated.View>
          <Animated.View style={[styles.auroraRibbonBottom, auroraRibbonBStyle]}>
            <LinearGradient
              colors={
                isDark
                  ? ['transparent', 'rgba(16, 185, 129, 0.50)', 'rgba(99, 102, 241, 0.78)']
                  : ['transparent', 'rgba(52, 211, 153, 0.42)', 'rgba(129, 140, 248, 0.58)']
              }
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.fill}
            />
          </Animated.View>
        </>
      )}

      {variant === 'CONSTELLATION' && (
        <>
          <Animated.View style={[styles.orbitHalo, constellationOrbitStyle]}>
            <LinearGradient
              colors={
                isDark
                  ? ['rgba(56, 189, 248, 0.38)', 'transparent', 'rgba(167, 139, 250, 0.42)']
                  : ['rgba(56, 189, 248, 0.30)', 'transparent', 'rgba(139, 92, 246, 0.32)']
              }
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={[styles.fill, { borderRadius: 999 }]}
            />
          </Animated.View>

          <Animated.View style={[StyleSheet.absoluteFill, constellationLayerAStyle]}>
            <Svg
              width={SCREEN_W}
              height={SCREEN_H}
              viewBox="0 0 380 780"
              preserveAspectRatio="xMidYMid slice"
            >
              {CONSTELLATION_LINKS.map(([i, j], idx) => {
                const a = nodes[i]!;
                const b = nodes[j]!;
                return (
                  <Line
                    key={`l-${idx}`}
                    x1={a.x}
                    y1={a.y}
                    x2={b.x}
                    y2={b.y}
                    stroke={lineColor}
                    strokeWidth={1.25}
                  />
                );
              })}
              {nodes.map((n, idx) => (
                <React.Fragment key={`n-${idx}`}>
                  <Circle cx={n.x} cy={n.y} r={n.r * 2.5} fill={n.c} opacity={0.18} />
                  <Circle cx={n.x} cy={n.y} r={n.r} fill={n.c} opacity={0.95} />
                </React.Fragment>
              ))}
            </Svg>
          </Animated.View>

          <Animated.View style={[StyleSheet.absoluteFill, constellationLayerBStyle]}>
            <Svg
              width={SCREEN_W}
              height={SCREEN_H}
              viewBox="0 0 380 780"
              preserveAspectRatio="xMidYMid slice"
            >
              {nodes.slice(0, 7).map((n, idx) => (
                <Circle
                  key={`b-${idx}`}
                  cx={(n.x + 170) % 360}
                  cy={(n.y + 130) % 760}
                  r={n.r * 0.75}
                  fill={n.c}
                  opacity={0.75}
                />
              ))}
            </Svg>
          </Animated.View>
        </>
      )}

      {variant === 'PRISM' && (
        <>
          <Animated.View style={[styles.prismBeamTop, prismSweepAStyle]}>
            <LinearGradient
              colors={
                isDark
                  ? ['rgba(245, 158, 11, 0.70)', 'rgba(236, 72, 153, 0.56)', 'transparent']
                  : ['rgba(251, 191, 36, 0.56)', 'rgba(244, 114, 182, 0.45)', 'transparent']
              }
              start={{ x: 0, y: 0.2 }}
              end={{ x: 1, y: 0.8 }}
              style={styles.fill}
            />
          </Animated.View>
          <Animated.View style={[styles.prismBeamBottom, prismSweepBStyle]}>
            <LinearGradient
              colors={
                isDark
                  ? ['transparent', 'rgba(139, 92, 246, 0.70)', 'rgba(6, 182, 212, 0.52)']
                  : ['transparent', 'rgba(167, 139, 250, 0.54)', 'rgba(34, 211, 238, 0.42)']
              }
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.fill}
            />
          </Animated.View>
        </>
      )}

      {variant === 'OBSIDIAN' && (
        <Animated.View style={[StyleSheet.absoluteFill, obsidianShimmerStyle]}>
          <Svg width={SCREEN_W} height={SCREEN_H}>
            <Defs>
              <Pattern id="grid" width="36" height="36" patternUnits="userSpaceOnUse">
                <Rect
                  width="36"
                  height="36"
                  fill="none"
                  stroke={isDark ? 'rgba(182, 103, 255, 0.14)' : 'rgba(109, 40, 217, 0.10)'}
                  strokeWidth="1"
                />
              </Pattern>
            </Defs>
            <Rect width="100%" height="100%" fill="url(#grid)" />
          </Svg>
        </Animated.View>
      )}

      {/* Soft adaptive scrim prevents background glare behind headers while keeping motion visible */}
      <View
        style={[
          StyleSheet.absoluteFill,
          {
            backgroundColor: isDark
              ? `rgba(8, 6, 14, ${Math.min(0.42, Math.max(0.14, scrimOpacity))})`
              : `rgba(244, 240, 252, ${Math.min(0.36, Math.max(0.1, scrimOpacity * 0.75))})`,
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
  auroraRibbonTop: {
    position: 'absolute',
    top: -110,
    left: -90,
    width: Math.max(SCREEN_W * 1.35, 440),
    height: 390,
    borderRadius: 195,
    overflow: 'hidden',
  },
  auroraRibbonBottom: {
    position: 'absolute',
    bottom: -130,
    right: -100,
    width: Math.max(SCREEN_W * 1.35, 440),
    height: 410,
    borderRadius: 205,
    overflow: 'hidden',
  },
  orbitHalo: {
    position: 'absolute',
    top: SCREEN_H * 0.16,
    left: SCREEN_W * 0.08,
    width: SCREEN_W * 0.84,
    height: SCREEN_W * 0.84,
    borderRadius: 999,
    overflow: 'hidden',
  },
  prismBeamTop: {
    position: 'absolute',
    top: -70,
    left: -120,
    width: Math.max(SCREEN_W * 1.45, 500),
    height: 320,
    borderRadius: 160,
    overflow: 'hidden',
  },
  prismBeamBottom: {
    position: 'absolute',
    bottom: -80,
    right: -120,
    width: Math.max(SCREEN_W * 1.45, 500),
    height: 340,
    borderRadius: 170,
    overflow: 'hidden',
  },
});
