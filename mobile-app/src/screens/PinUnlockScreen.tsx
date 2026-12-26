import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import type { RememberedVaultProfile } from '../lib/mobile-vault-storage';
import type { VaultBackgroundTheme } from '../lib/vault-settings';
import { WSS_RADIUS, useThemedStyles, useWssTheme, type WssColorPalette } from '../theme/wss-theme';
import { AnimatedBackdrop } from '../components/AnimatedBackdrop';
import { AnimatedWssLogo } from '../components/AnimatedWssLogo';
import { EASE_OUT, PressableScale } from '../components/Motion';
import { triggerHaptic } from '../components/VaultUI';

interface PinUnlockScreenProps {
  profile: RememberedVaultProfile;
  backgroundTheme?: VaultBackgroundTheme;
  loading: boolean;
  error: string | null;
  onSubmitPin: (mpin: string) => Promise<void>;
  onBiometricUnlock: () => Promise<void>;
  onUseMasterPassword: () => void;
}

const KEYPAD_ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['BIO', '0', 'DEL'],
] as const;

function PinDot({ filled }: { filled: boolean }) {
  const styles = useThemedStyles(createStyles);
  const reduced = useReducedMotion();
  const scale = useSharedValue(filled ? 1 : 0.85);

  useEffect(() => {
    if (reduced) {
      scale.set(1);
      return;
    }
    if (filled) {
      scale.set(
        withSequence(
          withTiming(1.25, { duration: 110, easing: EASE_OUT }),
          withSpring(1, { duration: 300, dampingRatio: 0.8, reduceMotion: ReduceMotion.System }),
        ),
      );
    } else {
      scale.set(withTiming(0.9, { duration: 160, easing: EASE_OUT }));
    }
  }, [filled, reduced, scale]);

  const animStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.get() }],
  }));

  return <Animated.View style={[styles.dot, filled && styles.dotFilled, animStyle]} />;
}

/**
 * Banking-style mPIN + Fingerprint Unlock Screen shown automatically when returning
 * users open the app or unlock without having signed out.
 */
export function PinUnlockScreen({
  profile,
  backgroundTheme = 'AURORA',
  loading,
  error,
  onSubmitPin,
  onBiometricUnlock,
  onUseMasterPassword,
}: PinUnlockScreenProps) {
  const { colors } = useWssTheme();
  const styles = useThemedStyles(createStyles);
  const reduced = useReducedMotion();
  const [pin, setPin] = useState('');
  const shakeX = useSharedValue(0);
  const enterOpacity = useSharedValue(reduced ? 1 : 0);
  const enterY = useSharedValue(reduced ? 0 : 18);

  useEffect(() => {
    if (reduced) return;
    enterOpacity.set(withTiming(1, { duration: 480, easing: EASE_OUT }));
    enterY.set(
      withSpring(0, { duration: 540, dampingRatio: 1, reduceMotion: ReduceMotion.System }),
    );
  }, [enterOpacity, enterY, reduced]);

  useEffect(() => {
    if (!error) return;
    setPin('');
    if (reduced) return;
    shakeX.set(
      withSequence(
        withTiming(10, { duration: 55, easing: EASE_OUT }),
        withTiming(-10, { duration: 55, easing: EASE_OUT }),
        withTiming(6, { duration: 50, easing: EASE_OUT }),
        withTiming(0, { duration: 50, easing: EASE_OUT }),
      ),
    );
  }, [error, reduced, shakeX]);

  function handleKeyPress(key: string) {
    if (loading) return;
    if (key === 'BIO') {
      if (profile.biometricsEnabled) {
        triggerHaptic('light');
        onBiometricUnlock();
      }
      return;
    }
    if (key === 'DEL') {
      if (pin.length > 0) {
        triggerHaptic('selection');
        setPin((prev) => prev.slice(0, -1));
      }
      return;
    }
    if (pin.length >= 4) return;
    triggerHaptic('selection');
    const next = pin + key;
    setPin(next);
    if (next.length === 4) {
      onSubmitPin(next).catch(() => undefined);
    }
  }

  const bodyAnimStyle = useAnimatedStyle(() => ({
    opacity: enterOpacity.get(),
    transform: [{ translateY: enterY.get() }],
  }));

  const dotsShakeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shakeX.get() }],
  }));

  const labelName = profile.displayName || profile.email.split('@')[0];

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <AnimatedBackdrop variant={backgroundTheme} scrimOpacity={0.34} />

      <Animated.View style={[styles.inner, bodyAnimStyle]}>
        <View style={styles.headerBlock}>
          <AnimatedWssLogo size={92} showOrbit />
          <View style={styles.userPill}>
            <View
              style={[
                styles.modeDot,
                {
                  backgroundColor:
                    profile.mode === 'LOCAL_ONLY' ? colors.primaryBright : colors.success,
                },
              ]}
            />
            <Text style={styles.userPillText} numberOfLines={1}>
              {profile.email}
            </Text>
          </View>
          <Text style={styles.welcomeTitle}>Welcome back, {labelName}</Text>
          <Text style={styles.welcomeSub}>
            Enter your 4-digit mPIN{profile.biometricsEnabled ? ' or use Fingerprint' : ''}
          </Text>
        </View>

        <Animated.View style={[styles.dotsRow, dotsShakeStyle]}>
          {[0, 1, 2, 3].map((i) => (
            <PinDot key={i} filled={i < pin.length} />
          ))}
        </Animated.View>

        <View style={styles.feedbackSlot}>
          {loading ? (
            <ActivityIndicator color={colors.primaryBright} size="small" />
          ) : error ? (
            <Text style={styles.errorText}>{error}</Text>
          ) : null}
        </View>

        <View style={styles.keypad}>
          {KEYPAD_ROWS.map((row, rIdx) => (
            <View key={rIdx} style={styles.keypadRow}>
              {row.map((key) => {
                if (key === 'BIO' && !profile.biometricsEnabled) {
                  return <View key={key} style={styles.keySpacer} />;
                }
                return (
                  <PressableScale
                    key={key}
                    style={styles.keyBtn}
                    onPress={() => handleKeyPress(key)}
                  >
                    {key === 'BIO' ? (
                      <Ionicons name="finger-print" size={26} color={colors.primaryBright} />
                    ) : key === 'DEL' ? (
                      <Ionicons name="backspace-outline" size={24} color={colors.textSoft} />
                    ) : (
                      <Text style={styles.keyText}>{key}</Text>
                    )}
                  </PressableScale>
                );
              })}
            </View>
          ))}
        </View>

        <Pressable onPress={onUseMasterPassword} hitSlop={12} style={styles.switchAccountBtn}>
          <Text style={styles.switchAccountText}>Use Master Password / Switch Account</Text>
        </Pressable>
      </Animated.View>
    </SafeAreaView>
  );
}

const createStyles = (c: WssColorPalette) => ({
  container: {
    flex: 1,
    backgroundColor: c.bg,
  },
  inner: {
    flex: 1,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    paddingHorizontal: 24,
    paddingVertical: 18,
  },
  headerBlock: {
    alignItems: 'center' as const,
    gap: 8,
    marginTop: 6,
  },
  userPill: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 7,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.pill,
    paddingHorizontal: 12,
    paddingVertical: 5,
    maxWidth: 280,
  },
  modeDot: {
    width: 7,
    height: 7,
    borderRadius: 99,
  },
  userPillText: {
    color: c.textSoft,
    fontSize: 12,
    fontWeight: '600' as const,
  },
  welcomeTitle: {
    color: c.text,
    fontSize: 24,
    fontWeight: '800' as const,
    letterSpacing: -0.5,
    marginTop: 2,
  },
  welcomeSub: {
    color: c.textMuted,
    fontSize: 13.5,
  },
  dotsRow: {
    flexDirection: 'row' as const,
    gap: 20,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  dot: {
    width: 16,
    height: 16,
    borderRadius: 99,
    borderWidth: 1.5,
    borderColor: c.primaryBright,
    backgroundColor: 'transparent',
  },
  dotFilled: {
    backgroundColor: c.primaryBright,
    borderColor: c.textSoft,
  },
  feedbackSlot: {
    minHeight: 22,
    justifyContent: 'center' as const,
    alignItems: 'center' as const,
  },
  errorText: {
    color: c.dangerText,
    fontSize: 13,
    fontWeight: '600' as const,
    textAlign: 'center' as const,
  },
  keypad: {
    width: '100%' as const,
    maxWidth: 290,
    gap: 14,
  },
  keypadRow: {
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
    alignItems: 'center' as const,
  },
  keyBtn: {
    width: 74,
    height: 74,
    borderRadius: 99,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  keySpacer: {
    width: 74,
    height: 74,
  },
  keyText: {
    color: c.text,
    fontSize: 26,
    fontWeight: '600' as const,
  },
  switchAccountBtn: {
    paddingVertical: 8,
  },
  switchAccountText: {
    color: c.primaryBright,
    fontSize: 13.5,
    fontWeight: '700' as const,
  },
});
