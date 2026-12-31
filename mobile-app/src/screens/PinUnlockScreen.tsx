import React, { useEffect, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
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
import { PrimaryGradientButton, SecondaryButton, VaultTextField } from '../components/VaultUI';

interface PinUnlockScreenProps {
  profile: LocalVaultProfile;
  backgroundTheme?: VaultBackgroundTheme;
  biometricLabel?: string;
  deviceSecurityAvailable?: boolean;
  loading: boolean;
  error: string | null;
  onUnlockWithPassword: (password: string) => Promise<void>;
  onUnlockWithDevice: () => Promise<void>;
}

/**
 * Offline unlock gate that clearly states which lock method is being requested
 * (Phone Fingerprint/Screen Lock vs Custom ZeroKeep App Password/PIN) before prompting.
 */
export function PinUnlockScreen({
  profile,
  backgroundTheme = 'AURORA',
  biometricLabel = 'Fingerprint / Screen Lock',
  deviceSecurityAvailable = true,
  loading,
  error,
  onUnlockWithPassword,
  onUnlockWithDevice,
}: PinUnlockScreenProps) {
  const { colors } = useWssTheme();
  const styles = useThemedStyles(createStyles);
  const reduced = useReducedMotion();
  const [password, setPassword] = useState('');
  const autoPromptedRef = useRef(false);
  const shakeX = useSharedValue(0);
  const enterOpacity = useSharedValue(reduced ? 1 : 0);
  const enterY = useSharedValue(reduced ? 0 : 14);

  const isDeviceMode = profile.lockMode === 'DEVICE';
  const hasBioFallback = profile.lockMode === 'PASSWORD' && profile.biometricsEnabled && deviceSecurityAvailable;

  useEffect(() => {
    if (reduced) return;
    enterOpacity.set(withTiming(1, { duration: 320, easing: EASE_OUT }));
    enterY.set(
      withSpring(0, { duration: 420, dampingRatio: 1, reduceMotion: ReduceMotion.System }),
    );
  }, [enterOpacity, enterY, reduced]);

  // Wait briefly so the user sees the clear lock banner before the OS biometric prompt slides over,
  // and fire at most once per mount (supports both Phone Screen Lock and App Password + Biometrics).
  useEffect(() => {
    if ((!isDeviceMode && !hasBioFallback) || autoPromptedRef.current) return;
    autoPromptedRef.current = true;
    const timer = setTimeout(() => {
      onUnlockWithDevice().catch(() => undefined);
    }, 340);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasBioFallback, isDeviceMode]);

  useEffect(() => {
    if (!error || reduced) return;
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

  const lockBadgeText = isDeviceMode
    ? `ASKING FOR: PHONE ${biometricLabel.toUpperCase()}`
    : hasBioFallback
      ? `ASKING FOR: APP PASSWORD OR ${biometricLabel.toUpperCase()}`
      : 'ASKING FOR: CUSTOM APP PASSWORD / PIN';

  const lockInstruction = isDeviceMode
    ? `Verify with your phone's ${biometricLabel} or device screen PIN to unlock ZeroKeep.`
    : hasBioFallback
      ? `Enter the custom ZeroKeep password/PIN you created, or tap ${biometricLabel} below.`
      : 'Enter the custom ZeroKeep password or PIN you created (not your phone screen PIN).';

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <AnimatedBackdrop variant={backgroundTheme} scrimOpacity={0.34} />

      <KeyboardAwareScrollView
        bottomOffset={24}
        style={{ flex: 1 }}
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
          <Animated.View style={[styles.inner, bodyAnimStyle]}>
            <View style={styles.headerBlock}>
              <AnimatedWssLogo size={102} showOrbit />
              <View style={styles.userPill}>
                <View style={[styles.modeDot, { backgroundColor: colors.success }]} />
                <Text style={styles.userPillText}>ZeroKeep • Offline Vault</Text>
              </View>
              <Text style={styles.welcomeTitle}>
                {profile.displayName && profile.displayName !== 'My Vault'
                  ? `Welcome back, ${profile.displayName}`
                  : 'ZeroKeep Locked'}
              </Text>
            </View>

            <View style={styles.card}>
              <View style={styles.lockTypeBanner}>
                <Ionicons
                  name={isDeviceMode ? 'finger-print-outline' : 'keypad-outline'}
                  size={16}
                  color={colors.primaryBright}
                />
                <Text style={styles.lockTypeText}>{lockBadgeText}</Text>
              </View>

              <Text style={styles.lockInstruction}>{lockInstruction}</Text>

              {error && (
                <View style={styles.errorBanner}>
                  <Ionicons name="alert-circle" size={18} color={colors.danger} />
                  <Text style={styles.errorText}>{error}</Text>
                </View>
              )}

              {profile.lockMode === 'PASSWORD' ? (
                <>
                  <VaultTextField
                    label="ZeroKeep App Password / PIN"
                    icon="lock-closed-outline"
                    placeholder="Enter your custom ZeroKeep password"
                    value={password}
                    onChangeText={setPassword}
                    secureTextEntry
                    returnKeyType="done"
                    onSubmitEditing={() => {
                      if (!loading && password.trim()) {
                        onUnlockWithPassword(password).catch(() => undefined);
                      }
                    }}
                  />
                  <PrimaryGradientButton
                    label="Unlock ZeroKeep"
                    loadingLabel="Verifying Password..."
                    icon="lock-open-outline"
                    loading={loading}
                    disabled={!password.trim()}
                    onPress={() => onUnlockWithPassword(password).catch(() => undefined)}
                  />
                  {hasBioFallback && (
                    <SecondaryButton
                      icon="finger-print"
                      label={`Unlock with ${biometricLabel}`}
                      disabled={loading}
                      onPress={() => onUnlockWithDevice().catch(() => undefined)}
                    />
                  )}
                </>
              ) : (
                <PrimaryGradientButton
                  label={`Unlock with ${biometricLabel}`}
                  loadingLabel={`Waiting for ${biometricLabel}...`}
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
      </KeyboardAwareScrollView>
    </SafeAreaView>
  );
}

const createStyles = (c: WssColorPalette) => ({
  container: {
    flex: 1,
    backgroundColor: c.bg,
  },
  scrollContent: {
    flexGrow: 1,
  },
  inner: {
    flex: 1,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    paddingHorizontal: 22,
    paddingVertical: 24,
    gap: 18,
  },
  headerBlock: {
    alignItems: 'center' as const,
    gap: 8,
    marginTop: 10,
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
  card: {
    width: '100%' as const,
    backgroundColor: c.bgElevated,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.xl,
    padding: 18,
    gap: 14,
  },
  lockTypeBanner: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 8,
    backgroundColor: c.primaryMuted,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.sm,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  lockTypeText: {
    flex: 1,
    color: c.primaryBright,
    fontSize: 11,
    fontWeight: '800' as const,
    letterSpacing: 0.6,
  },
  lockInstruction: {
    color: c.textMuted,
    fontSize: 13,
    lineHeight: 19,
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
