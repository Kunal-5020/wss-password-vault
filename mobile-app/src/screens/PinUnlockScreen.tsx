import React, { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, Text, View } from 'react-native';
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
import type { LocalVaultProfile } from '../lib/mobile-vault-storage';
import type { VaultBackgroundTheme } from '../lib/vault-settings';
import { WSS_RADIUS, useThemedStyles, useWssTheme, type WssColorPalette } from '../theme/wss-theme';
import { AnimatedBackdrop } from '../components/AnimatedBackdrop';
import { AnimatedWssLogo } from '../components/AnimatedWssLogo';
import { EASE_OUT } from '../components/Motion';
import { PrimaryGradientButton, triggerHaptic, VaultTextField } from '../components/VaultUI';

interface PinUnlockScreenProps {
  profile: LocalVaultProfile;
  backgroundTheme?: VaultBackgroundTheme;
  loading: boolean;
  error: string | null;
  onUnlockWithPassword: (password: string) => Promise<void>;
  onUnlockWithDevice: () => Promise<void>;
}

/**
 * Clean offline unlock gate supporting custom App Password/PIN or Device Screen Lock.
 */
export function PinUnlockScreen({
  profile,
  backgroundTheme = 'AURORA',
  loading,
  error,
  onUnlockWithPassword,
  onUnlockWithDevice,
}: PinUnlockScreenProps) {
  const { colors } = useWssTheme();
  const styles = useThemedStyles(createStyles);
  const reduced = useReducedMotion();
  const [password, setPassword] = useState('');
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
    if (profile.lockMode === 'DEVICE') {
      onUnlockWithDevice().catch(() => undefined);
    }
    // Prompt once automatically on Device Lock screen mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.lockMode]);

  useEffect(() => {
    if (!error) return;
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

  const bodyAnimStyle = useAnimatedStyle(() => ({
    opacity: enterOpacity.get(),
    transform: [{ translateY: enterY.get() }, { translateX: shakeX.get() }],
  }));

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <AnimatedBackdrop variant={backgroundTheme} scrimOpacity={0.34} />

      <KeyboardAvoidingView
        style={{ flex: 1 }}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <Animated.View style={[styles.inner, bodyAnimStyle]}>
          <View style={styles.headerBlock}>
            <AnimatedWssLogo size={102} showOrbit />
            <View style={styles.userPill}>
              <View style={[styles.modeDot, { backgroundColor: colors.success }]} />
              <Text style={styles.userPillText}>ZeroKeep • Offline Vault</Text>
            </View>
            <Text style={styles.welcomeTitle}>Welcome back, {profile.displayName}</Text>
            <Text style={styles.welcomeSub}>
              {profile.lockMode === 'DEVICE'
                ? 'Unlock using your phone fingerprint or screen lock'
                : 'Enter your App Lock password or PIN to continue'}
            </Text>
          </View>

          <View style={styles.card}>
            {error && (
              <View style={styles.errorBanner}>
                <Ionicons name="alert-circle" size={18} color={colors.danger} />
                <Text style={styles.errorText}>{error}</Text>
              </View>
            )}

            {profile.lockMode === 'PASSWORD' ? (
              <>
                <VaultTextField
                  label="App Lock Password / PIN"
                  icon="lock-closed-outline"
                  placeholder="Enter your lock password"
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                />
                <PrimaryGradientButton
                  label="Unlock ZeroKeep"
                  icon="lock-open-outline"
                  loading={loading}
                  onPress={() => onUnlockWithPassword(password).catch(() => undefined)}
                />
                {profile.biometricsEnabled && (
                  <Pressable
                    style={styles.bioBtn}
                    onPress={() => {
                      triggerHaptic('light');
                      onUnlockWithDevice().catch(() => undefined);
                    }}
                  >
                    <Ionicons name="finger-print" size={20} color={colors.primaryBright} />
                    <Text style={styles.bioBtnText}>Use Fingerprint / Screen Lock</Text>
                  </Pressable>
                )}
              </>
            ) : (
              <PrimaryGradientButton
                label="Unlock with Fingerprint / Screen Lock"
                icon="finger-print"
                loading={loading}
                onPress={() => onUnlockWithDevice().catch(() => undefined)}
              />
            )}
          </View>

          <View style={styles.footerPill}>
            <Ionicons name="shield-checkmark-outline" size={14} color={colors.textMuted} />
            <Text style={styles.footerText}>All secrets stay encrypted inside this phone</Text>
          </View>
        </Animated.View>
      </KeyboardAvoidingView>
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
    paddingHorizontal: 22,
    paddingVertical: 24,
  },
  headerBlock: {
    alignItems: 'center' as const,
    gap: 8,
    marginTop: 12,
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
    textAlign: 'center' as const,
  },
  welcomeSub: {
    color: c.textMuted,
    fontSize: 13.5,
    textAlign: 'center' as const,
  },
  card: {
    width: '100%' as const,
    backgroundColor: c.bgElevated,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.xl,
    padding: 18,
    gap: 14,
  },
  errorBanner: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 8,
    backgroundColor: c.dangerMuted,
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.35)',
    borderRadius: WSS_RADIUS.sm,
    padding: 12,
  },
  errorText: {
    flex: 1,
    color: c.dangerText,
    fontSize: 13,
    fontWeight: '600' as const,
  },
  bioBtn: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 8,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.md,
    paddingVertical: 12,
  },
  bioBtnText: {
    color: c.textSoft,
    fontSize: 14,
    fontWeight: '700' as const,
  },
  footerPill: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
  },
  footerText: {
    color: c.textMuted,
    fontSize: 12,
  },
});
