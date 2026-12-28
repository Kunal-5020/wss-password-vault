import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import type { VaultBackgroundTheme } from '../lib/vault-settings';
import { WSS_RADIUS, useThemedStyles, useWssTheme, type WssColorPalette } from '../theme/wss-theme';
import { AnimatedBackdrop } from './AnimatedBackdrop';
import { AnimatedWssLogo } from './AnimatedWssLogo';
import { EASE_OUT } from './Motion';

function ProgressShimmerTrack() {
  const { colors } = useWssTheme();
  const styles = useThemedStyles(createStyles);
  const reduced = useReducedMotion();
  const progress = useSharedValue(0);

  useEffect(() => {
    if (reduced) {
      progress.set(0.5);
      return;
    }
    progress.set(0);
    progress.set(
      withRepeat(
        withSequence(
          withTiming(1, { duration: 1000, easing: Easing.inOut(Easing.ease) }),
          withTiming(0, { duration: 1000, easing: Easing.inOut(Easing.ease) }),
        ),
        -1,
        false,
      ),
    );
  }, [progress, reduced]);

  const barStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: -54 + progress.get() * 108 }],
    backgroundColor: colors.primaryBright,
  }));

  return (
    <View style={styles.track}>
      <Animated.View style={[styles.bar, barStyle]} />
    </View>
  );
}

export function VaultLoadingScreen({
  message = 'Preparing your encrypted vault...',
  subtitle = 'ZeroKeep Secure Wallet • 100% Offline',
  backgroundTheme = 'AURORA',
}: {
  message?: string;
  subtitle?: string;
  backgroundTheme?: VaultBackgroundTheme;
}) {
  const styles = useThemedStyles(createStyles);

  return (
    <Animated.View
      entering={FadeIn.duration(240).easing(EASE_OUT)}
      exiting={FadeOut.duration(220).easing(EASE_OUT)}
      style={styles.fullScreen}
    >
      <AnimatedBackdrop variant={backgroundTheme} scrimOpacity={0.34} />
      <View style={styles.centerContent}>
        <AnimatedWssLogo size={114} showOrbit />
        <View style={styles.wordmarkBlock}>
          <Text style={styles.wordmark}>
            zero<Text style={styles.wordmarkKeep}>keep</Text>
          </Text>
          <Text style={styles.statusText}>{message}</Text>
        </View>
        <ProgressShimmerTrack />
        <Text style={styles.subtitleText}>{subtitle}</Text>
      </View>
    </Animated.View>
  );
}

export function VaultLoadingOverlay({
  visible,
  message = 'Encrypting on device...',
}: {
  visible: boolean;
  message?: string;
}) {
  const styles = useThemedStyles(createStyles);
  if (!visible) return null;

  return (
    <Animated.View
      entering={FadeIn.duration(180).easing(EASE_OUT)}
      exiting={FadeOut.duration(160).easing(EASE_OUT)}
      style={styles.overlayBackdrop}
      pointerEvents="auto"
    >
      <View style={styles.overlayCard}>
        <AnimatedWssLogo size={74} showOrbit />
        <Text style={styles.overlayMessage}>{message}</Text>
        <ProgressShimmerTrack />
      </View>
    </Animated.View>
  );
}

const createStyles = (c: WssColorPalette) => ({
  fullScreen: {
    flex: 1,
    backgroundColor: c.bg,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  centerContent: {
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 16,
    paddingHorizontal: 28,
  },
  wordmarkBlock: {
    alignItems: 'center' as const,
    gap: 6,
  },
  wordmark: {
    color: c.text,
    fontSize: 30,
    fontWeight: '800' as const,
    letterSpacing: -0.7,
  },
  wordmarkKeep: {
    color: c.textSoft,
    fontWeight: '400' as const,
  },
  statusText: {
    color: c.textSoft,
    fontSize: 14,
    fontWeight: '600' as const,
    textAlign: 'center' as const,
  },
  subtitleText: {
    color: c.textDim,
    fontSize: 11.5,
    fontWeight: '700' as const,
    letterSpacing: 0.9,
    textTransform: 'uppercase' as const,
  },
  track: {
    width: 160,
    height: 4,
    borderRadius: 99,
    backgroundColor: c.surfaceBorder,
    overflow: 'hidden' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  bar: {
    width: 72,
    height: 4,
    borderRadius: 99,
  },
  overlayBackdrop: {
    position: 'absolute' as const,
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: c.modalBackdrop,
    zIndex: 200,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    padding: 24,
  },
  overlayCard: {
    width: '100%' as const,
    maxWidth: 300,
    backgroundColor: c.bgElevated,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.xl,
    padding: 24,
    alignItems: 'center' as const,
    gap: 14,
  },
  overlayMessage: {
    color: c.text,
    fontSize: 15,
    fontWeight: '700' as const,
    textAlign: 'center' as const,
  },
});
