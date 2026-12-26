import React, { useEffect, useState } from 'react';
import {
  Dimensions,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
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
import type { AppLockMode } from '../lib/mobile-vault-storage';
import type { VaultBackgroundTheme } from '../lib/vault-settings';
import { WSS_RADIUS, useThemedStyles, useWssTheme, type WssColorPalette } from '../theme/wss-theme';
import { AnimatedBackdrop } from '../components/AnimatedBackdrop';
import { AnimatedWssLogo } from '../components/AnimatedWssLogo';
import { EASE_OUT, PressableScale } from '../components/Motion';
import {
  PasswordStrengthBar,
  PrimaryGradientButton,
  triggerHaptic,
  VaultSwitchRow,
  VaultTextField,
} from '../components/VaultUI';

type AuthStep = 0 | 1; // 0 = Intro, 1 = Name + Optional Lock

const PAGE_WIDTH = Math.max(280, Dimensions.get('window').width - 40);

interface AuthScreenProps {
  backgroundTheme?: VaultBackgroundTheme;
  displayName: string;
  onDisplayNameChange: (text: string) => void;
  lockMode: AppLockMode;
  onLockModeChange: (next: AppLockMode) => void;
  appPassword: string;
  onAppPasswordChange: (text: string) => void;
  biometricsAvailable: boolean;
  enableBiometricsWithPassword: boolean;
  onToggleBiometricsWithPassword: (next: boolean) => void;
  loading: boolean;
  error: string | null;
  onClearError: () => void;
  onCompleteSetup: () => void;
}

export function AuthScreen({
  backgroundTheme = 'AURORA',
  displayName,
  onDisplayNameChange,
  lockMode,
  onLockModeChange,
  appPassword,
  onAppPasswordChange,
  biometricsAvailable,
  enableBiometricsWithPassword,
  onToggleBiometricsWithPassword,
  loading,
  error,
  onClearError,
  onCompleteSetup,
}: AuthScreenProps) {
  const { colors } = useWssTheme();
  const styles = useThemedStyles(createStyles);
  const reduced = useReducedMotion();
  const [step, setStep] = useState<AuthStep>(0);
  const [localError, setLocalError] = useState<string | null>(null);

  const stepProgress = useSharedValue(0);
  const shakeX = useSharedValue(0);
  const mountOpacity = useSharedValue(reduced ? 1 : 0);

  const activeError = error ?? localError;

  useEffect(() => {
    if (reduced) return;
    mountOpacity.set(withTiming(1, { duration: 480, easing: EASE_OUT }));
  }, [mountOpacity, reduced]);

  function goToStep(next: AuthStep) {
    if (next === step) return;
    setLocalError(null);
    onClearError();
    triggerHaptic('selection');
    setStep(next);

    if (reduced) {
      stepProgress.set(next);
      return;
    }

    stepProgress.set(
      withSpring(next, {
        duration: 580,
        dampingRatio: 1,
        reduceMotion: ReduceMotion.System,
      }),
    );
  }

  function handleEnterVault() {
    if (!displayName.trim()) {
      setLocalError('Please enter your name to personalize ZeroKeep.');
      return;
    }
    if (lockMode === 'PASSWORD' && appPassword.trim().length < 4) {
      setLocalError('App lock password must be at least 4 characters.');
      return;
    }
    setLocalError(null);
    onCompleteSetup();
  }

  useEffect(() => {
    if (!activeError || reduced) return;
    shakeX.set(
      withSequence(
        withTiming(9, { duration: 55, easing: EASE_OUT }),
        withTiming(-9, { duration: 55, easing: EASE_OUT }),
        withTiming(5, { duration: 50, easing: EASE_OUT }),
        withTiming(0, { duration: 50, easing: EASE_OUT }),
      ),
    );
  }, [activeError, reduced, shakeX]);

  const rootFadeStyle = useAnimatedStyle(() => ({
    opacity: mountOpacity.get(),
  }));

  const logoStyle = useAnimatedStyle(() => {
    const collapse = interpolate(stepProgress.get(), [0, 1], [0, 1], Extrapolation.CLAMP);
    return {
      transform: [
        { translateY: 8 - collapse * 16 },
        { scale: 1 - collapse * 0.40 },
      ],
    };
  });

  const pagerTrackStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: -stepProgress.get() * PAGE_WIDTH + shakeX.get() },
    ],
  }));

  const page0Style = useAnimatedStyle(() => ({
    opacity: interpolate(stepProgress.get(), [-0.5, 0, 0.75], [0, 1, 0], Extrapolation.CLAMP),
    transform: [
      { scale: interpolate(stepProgress.get(), [0, 1], [1, 0.96], Extrapolation.CLAMP) },
    ],
  }));

  const page1Style = useAnimatedStyle(() => ({
    opacity: interpolate(stepProgress.get(), [0.25, 1, 1.75], [0, 1, 0], Extrapolation.CLAMP),
    transform: [
      { scale: interpolate(stepProgress.get(), [0, 1], [0.96, 1], Extrapolation.CLAMP) },
    ],
  }));

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <AnimatedBackdrop variant={backgroundTheme} scrimOpacity={0.34} />

      <Animated.View style={[{ flex: 1 }, rootFadeStyle]}>
        <KeyboardAvoidingView
          style={{ flex: 1 }}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            contentContainerStyle={styles.scroll}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.topNav}>
              {step > 0 ? (
                <PressableScale
                  style={styles.backBtn}
                  onPress={() => goToStep(0)}
                  hitSlop={12}
                >
                  <Ionicons name="chevron-back" size={18} color={colors.textSoft} />
                  <Text style={styles.backText}>Back</Text>
                </PressableScale>
              ) : (
                <View style={styles.brandPill}>
                  <Text style={styles.brandPillText}>100% OFFLINE • PHONE ONLY</Text>
                </View>
              )}

              <View style={styles.dotsRow}>
                {[0, 1].map((idx) => (
                  <View
                    key={idx}
                    style={[
                      styles.dot,
                      step === idx && styles.dotActive,
                      step > idx && styles.dotDone,
                    ]}
                  />
                ))}
              </View>
            </View>

            <Animated.View
              style={[styles.logoAnchor, step > 0 && styles.logoAnchorCompact, logoStyle]}
            >
              <AnimatedWssLogo size={132} showOrbit />
            </Animated.View>

            <View style={styles.pagerViewport}>
              <Animated.View style={[styles.pagerTrack, pagerTrackStyle]}>
                {/* STEP 0: INTRODUCTION */}
                <Animated.View
                  style={[styles.page, page0Style]}
                  pointerEvents={step === 0 ? 'auto' : 'none'}
                >
                  <View style={styles.introWrap}>
                    <View style={styles.wordmarkWrap}>
                      <Text style={styles.introTitle}>
                        zero<Text style={styles.introTitleKeep}>keep</Text>
                      </Text>
                      <Text style={styles.introTagline}>SECURE VAULT</Text>
                    </View>
                    <Text style={styles.introSubtitle}>
                      Your personal password, card, 2FA &amp; crypto wallet vault — stored privately
                      only on your phone with zero servers.
                    </Text>

                    <View style={styles.featureList}>
                      <View style={styles.featureRow}>
                        <View style={styles.featureIcon}>
                          <Ionicons
                            name="cloud-offline-outline"
                            size={18}
                            color={colors.primaryBright}
                          />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.featureTitle}>Zero Servers, Zero Accounts</Text>
                          <Text style={styles.featureDesc}>
                            No sign-ups, no cloud tracking, and zero internet requests.
                          </Text>
                        </View>
                      </View>

                      <View style={styles.featureRow}>
                        <View style={styles.featureIcon}>
                          <Ionicons
                            name="lock-closed-outline"
                            size={18}
                            color={colors.primaryBright}
                          />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.featureTitle}>Hardware-Encrypted Storage</Text>
                          <Text style={styles.featureDesc}>
                            Everything stays AES-256-GCM encrypted in your phone&apos;s secure
                            storage.
                          </Text>
                        </View>
                      </View>

                      <View style={styles.featureRow}>
                        <View style={styles.featureIcon}>
                          <Ionicons
                            name="swap-horizontal-outline"
                            size={18}
                            color={colors.primaryBright}
                          />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.featureTitle}>Easy Phone-to-Phone Backup</Text>
                          <Text style={styles.featureDesc}>
                            Export &amp; import a password-protected backup anytime you switch
                            devices.
                          </Text>
                        </View>
                      </View>
                    </View>

                    <PrimaryGradientButton
                      label="Get Started"
                      icon="arrow-forward"
                      onPress={() => goToStep(1)}
                    />
                  </View>
                </Animated.View>

                {/* STEP 1: NAME & OPTIONAL LOCK */}
                <Animated.View
                  style={[styles.page, page1Style]}
                  pointerEvents={step === 1 ? 'auto' : 'none'}
                >
                  <View style={styles.stepPanel}>
                    <View style={{ gap: 4 }}>
                      <Text style={styles.stepHeading}>Personalize ZeroKeep</Text>
                      <Text style={styles.stepSubheading}>
                        Enter your name and choose if you want an app lock. No account required.
                      </Text>
                    </View>

                    {activeError && (
                      <View style={styles.errorBanner}>
                        <Ionicons name="alert-circle" size={18} color={colors.danger} />
                        <Text style={styles.errorText}>{activeError}</Text>
                      </View>
                    )}

                    <VaultTextField
                      label="Your Name"
                      icon="person-outline"
                      placeholder="e.g. Kunal"
                      value={displayName}
                      onChangeText={(txt) => {
                        if (localError) setLocalError(null);
                        onDisplayNameChange(txt);
                      }}
                      autoCapitalize="words"
                    />

                    <View style={{ gap: 8 }}>
                      <Text style={styles.lockSectionLabel}>App Lock (Optional)</Text>

                      <Pressable
                        onPress={() => {
                          triggerHaptic('selection');
                          setLocalError(null);
                          onLockModeChange('PASSWORD');
                        }}
                        style={[
                          styles.choiceCard,
                          lockMode === 'PASSWORD' && styles.choiceCardActive,
                        ]}
                      >
                        <Ionicons
                          name="keypad-outline"
                          size={19}
                          color={colors.primaryBright}
                        />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.choiceTitle}>App Password / PIN</Text>
                          <Text style={styles.choiceSub}>
                            Lock opening ZeroKeep with your own password or PIN
                          </Text>
                        </View>
                        <Ionicons
                          name={lockMode === 'PASSWORD' ? 'checkmark-circle' : 'ellipse-outline'}
                          size={21}
                          color={
                            lockMode === 'PASSWORD' ? colors.primaryBright : colors.textDim
                          }
                        />
                      </Pressable>

                      {lockMode === 'PASSWORD' && (
                        <View style={styles.passwordBox}>
                          <VaultTextField
                            label="Lock Password or PIN"
                            icon="lock-closed-outline"
                            placeholder="Minimum 4 characters"
                            value={appPassword}
                            onChangeText={(txt) => {
                              if (localError) setLocalError(null);
                              onAppPasswordChange(txt);
                            }}
                            secureTextEntry
                          />
                          {appPassword.length > 0 && <PasswordStrengthBar password={appPassword} />}
                          {biometricsAvailable && (
                            <VaultSwitchRow
                              icon="finger-print-outline"
                              title="Also allow Fingerprint / Face ID"
                              value={enableBiometricsWithPassword}
                              onValueChange={onToggleBiometricsWithPassword}
                            />
                          )}
                        </View>
                      )}

                      {biometricsAvailable && (
                        <Pressable
                          onPress={() => {
                            triggerHaptic('selection');
                            setLocalError(null);
                            onLockModeChange('DEVICE');
                          }}
                          style={[
                            styles.choiceCard,
                            lockMode === 'DEVICE' && styles.choiceCardActive,
                          ]}
                        >
                          <Ionicons
                            name="finger-print-outline"
                            size={19}
                            color={colors.primaryBright}
                          />
                          <View style={{ flex: 1 }}>
                            <Text style={styles.choiceTitle}>Phone Screen Lock / Fingerprint</Text>
                            <Text style={styles.choiceSub}>
                              Unlock with your phone&apos;s fingerprint, Face ID, or PIN
                            </Text>
                          </View>
                          <Ionicons
                            name={lockMode === 'DEVICE' ? 'checkmark-circle' : 'ellipse-outline'}
                            size={21}
                            color={
                              lockMode === 'DEVICE' ? colors.primaryBright : colors.textDim
                            }
                          />
                        </Pressable>
                      )}

                      <Pressable
                        onPress={() => {
                          triggerHaptic('selection');
                          setLocalError(null);
                          onLockModeChange('NONE');
                        }}
                        style={[
                          styles.choiceCard,
                          lockMode === 'NONE' && styles.choiceCardActive,
                        ]}
                      >
                        <Ionicons
                          name="lock-open-outline"
                          size={19}
                          color={colors.primaryBright}
                        />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.choiceTitle}>No Lock (Open Directly)</Text>
                          <Text style={styles.choiceSub}>
                            Skip lock and open straight into your vault anytime
                          </Text>
                        </View>
                        <Ionicons
                          name={lockMode === 'NONE' ? 'checkmark-circle' : 'ellipse-outline'}
                          size={21}
                          color={lockMode === 'NONE' ? colors.primaryBright : colors.textDim}
                        />
                      </Pressable>
                    </View>

                    <PrimaryGradientButton
                      label={
                        lockMode === 'NONE'
                          ? 'Open Directly'
                          : 'Set Lock & Open ZeroKeep'
                      }
                      icon="shield-checkmark-outline"
                      loading={loading}
                      onPress={handleEnterVault}
                    />
                  </View>
                </Animated.View>
              </Animated.View>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </Animated.View>
    </SafeAreaView>
  );
}

const createStyles = (c: WssColorPalette) => ({
  container: {
    flex: 1,
    backgroundColor: c.bg,
  },
  scroll: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 28,
  },
  topNav: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    minHeight: 36,
  },
  backBtn: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 4,
    paddingVertical: 6,
    paddingRight: 10,
  },
  backText: {
    color: c.textSoft,
    fontSize: 14,
    fontWeight: '600' as const,
  },
  brandPill: {
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: WSS_RADIUS.pill,
  },
  brandPillText: {
    color: c.primaryBright,
    fontSize: 10,
    fontWeight: '800' as const,
    letterSpacing: 1.0,
  },
  dotsRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 99,
    backgroundColor: c.surfaceBorder,
  },
  dotDone: {
    backgroundColor: c.primaryDeep,
  },
  dotActive: {
    width: 22,
    backgroundColor: c.primaryBright,
  },
  logoAnchor: {
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    marginTop: 8,
    marginBottom: 10,
  },
  logoAnchorCompact: {
    marginTop: 0,
    marginBottom: -14,
  },
  pagerViewport: {
    width: PAGE_WIDTH,
    overflow: 'hidden' as const,
  },
  pagerTrack: {
    flexDirection: 'row' as const,
    width: PAGE_WIDTH * 2,
    alignItems: 'flex-start' as const,
  },
  page: {
    width: PAGE_WIDTH,
  },
  introWrap: {
    gap: 14,
    paddingTop: 4,
  },
  wordmarkWrap: {
    alignItems: 'center' as const,
    gap: 3,
  },
  introTitle: {
    color: c.text,
    fontSize: 32,
    fontWeight: '800' as const,
    textAlign: 'center' as const,
    letterSpacing: -0.8,
    lineHeight: 36,
  },
  introTitleKeep: {
    color: c.textSoft,
    fontWeight: '400' as const,
  },
  introTagline: {
    color: '#22D3EE',
    fontSize: 11.5,
    fontWeight: '700' as const,
    letterSpacing: 3.0,
    textAlign: 'center' as const,
  },
  introSubtitle: {
    color: c.textMuted,
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center' as const,
    paddingHorizontal: 4,
  },
  featureList: {
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.xl,
    padding: 16,
    gap: 14,
  },
  featureRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 12,
  },
  featureIcon: {
    width: 38,
    height: 38,
    borderRadius: WSS_RADIUS.sm,
    backgroundColor: c.primaryMuted,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  featureTitle: {
    color: c.text,
    fontSize: 14,
    fontWeight: '700' as const,
  },
  featureDesc: {
    color: c.textMuted,
    fontSize: 12,
    marginTop: 2,
    lineHeight: 17,
  },
  stepPanel: {
    backgroundColor: c.bgElevated,
    borderRadius: WSS_RADIUS.xl,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    padding: 18,
    gap: 14,
  },
  stepHeading: {
    color: c.text,
    fontSize: 21,
    fontWeight: '800' as const,
    letterSpacing: -0.4,
  },
  stepSubheading: {
    color: c.textMuted,
    fontSize: 13,
    lineHeight: 18,
  },
  lockSectionLabel: {
    color: c.textSoft,
    fontSize: 12.5,
    fontWeight: '700' as const,
    marginBottom: 2,
  },
  choiceCard: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 10,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.lg,
    padding: 12,
  },
  choiceCardActive: {
    borderColor: c.primaryBright,
    backgroundColor: c.surfaceHover,
  },
  choiceTitle: {
    color: c.text,
    fontSize: 14.5,
    fontWeight: '700' as const,
  },
  choiceSub: {
    color: c.textMuted,
    fontSize: 11.5,
    marginTop: 1,
    lineHeight: 16,
  },
  passwordBox: {
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.md,
    padding: 12,
    gap: 10,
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
});
