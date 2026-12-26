import React, { useEffect, useState } from 'react';
import {
  Dimensions,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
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
import type { MobileStorageMode } from '../lib/mobile-vault-storage';
import type { VaultBackgroundTheme } from '../lib/vault-settings';
import { WSS_RADIUS, useThemedStyles, useWssTheme, type WssColorPalette } from '../theme/wss-theme';
import { AnimatedBackdrop } from '../components/AnimatedBackdrop';
import { AnimatedWssLogo } from '../components/AnimatedWssLogo';
import { EASE_OUT, PressableScale } from '../components/Motion';
import {
  PasswordStrengthBar,
  PrimaryGradientButton,
  SegmentedControl,
  triggerHaptic,
  VaultTextField,
} from '../components/VaultUI';

type AuthStep = 0 | 1 | 2; // 0 = Intro, 1 = Create Account / Sign In, 2 = Storage Mode

const PAGE_WIDTH = Math.max(280, Dimensions.get('window').width - 40);

interface AuthScreenProps {
  mode: MobileStorageMode;
  onModeChange: (next: MobileStorageMode) => void;
  backgroundTheme?: VaultBackgroundTheme;
  authAction: 'login' | 'register';
  onAuthActionChange: (next: 'login' | 'register') => void;
  displayName: string;
  onDisplayNameChange: (text: string) => void;
  email: string;
  onEmailChange: (text: string) => void;
  password: string;
  onPasswordChange: (text: string) => void;
  canUseBiometricUnlock: boolean;
  onBiometricUnlock: () => void;
  loading: boolean;
  error: string | null;
  onClearError: () => void;
  onUnlock: () => void;
}

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function AuthScreen({
  mode,
  onModeChange,
  backgroundTheme = 'AURORA',
  authAction,
  onAuthActionChange,
  displayName,
  onDisplayNameChange,
  email,
  onEmailChange,
  password,
  onPasswordChange,
  canUseBiometricUnlock,
  onBiometricUnlock,
  loading,
  error,
  onClearError,
  onUnlock,
}: AuthScreenProps) {
  const { colors } = useWssTheme();
  const styles = useThemedStyles(createStyles);
  const reduced = useReducedMotion();
  const [step, setStep] = useState<AuthStep>(0);
  const [localError, setLocalError] = useState<string | null>(null);

  // Single continuous UI-thread progress (0 -> 1 -> 2): 100% interruptible mid-flight.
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

    // Lush, smooth ~580ms critically damped spring — completely interruptible mid-transition
    stepProgress.set(
      withSpring(next, {
        duration: 580,
        dampingRatio: 1,
        reduceMotion: ReduceMotion.System,
      }),
    );
  }

  function handleCredentialsContinue() {
    const trimmed = email.trim();
    if (!EMAIL_REGEX.test(trimmed)) {
      setLocalError('Please enter a valid email address (e.g. name@domain.com).');
      return;
    }
    if (password.length < 8) {
      setLocalError('Master password must be at least 8 characters.');
      return;
    }
    setLocalError(null);
    goToStep(2);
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
        { translateY: 10 - collapse * 18 },
        { scale: 1 - collapse * 0.42 },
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
      {
        scale: interpolate(
          stepProgress.get(),
          [0, 1, 2],
          [0.96, 1, 0.96],
          Extrapolation.CLAMP,
        ),
      },
    ],
  }));

  const page2Style = useAnimatedStyle(() => ({
    opacity: interpolate(stepProgress.get(), [1.25, 2, 2.5], [0, 1, 0], Extrapolation.CLAMP),
    transform: [
      { scale: interpolate(stepProgress.get(), [1, 2], [0.96, 1], Extrapolation.CLAMP) },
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
                  onPress={() => goToStep((step - 1) as AuthStep)}
                  hitSlop={12}
                >
                  <Ionicons name="chevron-back" size={18} color={colors.textSoft} />
                  <Text style={styles.backText}>Back</Text>
                </PressableScale>
              ) : (
                <View style={styles.brandPill}>
                  <Text style={styles.brandPillText}>WEB SOCIAL STUDIO</Text>
                </View>
              )}

              <View style={styles.dotsRow}>
                {[0, 1, 2].map((idx) => (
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
              <AnimatedWssLogo size={136} showOrbit />
            </Animated.View>

            {/* Continuous 3-page UI-thread horizontal track */}
            <View style={styles.pagerViewport}>
              <Animated.View style={[styles.pagerTrack, pagerTrackStyle]}>
                {/* STEP 0: INTRO */}
                <Animated.View
                  style={[styles.page, page0Style]}
                  pointerEvents={step === 0 ? 'auto' : 'none'}
                >
                  <View style={styles.introWrap}>
                    <Text style={styles.introTitle}>WSS Zero-Knowledge Vault</Text>
                    <Text style={styles.introSubtitle}>
                      Your passwords, 2FA codes, cards & crypto wallets — encrypted strictly on your
                      device before anything is saved.
                    </Text>

                    <View style={styles.featureList}>
                      <View style={styles.featureRow}>
                        <View style={styles.featureIcon}>
                          <Ionicons
                            name="shield-checkmark-outline"
                            size={18}
                            color={colors.primaryBright}
                          />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.featureTitle}>Zero-Knowledge Encryption</Text>
                          <Text style={styles.featureDesc}>
                            Master keys never leave your phone or touch our servers.
                          </Text>
                        </View>
                      </View>

                      <View style={styles.featureRow}>
                        <View style={styles.featureIcon}>
                          <Ionicons
                            name="camera-outline"
                            size={18}
                            color={colors.primaryBright}
                          />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.featureTitle}>Breach Watch, 2FA & Photo Scan</Text>
                          <Text style={styles.featureDesc}>
                            Check leaked passwords privately via k-anonymity & scan logins from
                            photos.
                          </Text>
                        </View>
                      </View>

                      <View style={styles.featureRow}>
                        <View style={styles.featureIcon}>
                          <Ionicons
                            name="swap-horizontal"
                            size={18}
                            color={colors.primaryBright}
                          />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.featureTitle}>Offline or Encrypted Cloud</Text>
                          <Text style={styles.featureDesc}>
                            Choose Phone Only or Cloud Sync after creating your vault ID.
                          </Text>
                        </View>
                      </View>
                    </View>

                    {canUseBiometricUnlock && (
                      <PressableScale style={styles.bioQuickBtn} onPress={onBiometricUnlock}>
                        <Ionicons name="finger-print" size={20} color={colors.primaryBright} />
                        <Text style={styles.bioQuickText}>Quick Unlock with Fingerprint</Text>
                      </PressableScale>
                    )}

                    <PrimaryGradientButton
                      label="Next"
                      icon="arrow-forward"
                      onPress={() => goToStep(1)}
                    />
                  </View>
                </Animated.View>

                {/* STEP 1: CREATE ACCOUNT OR SIGN IN */}
                <Animated.View
                  style={[styles.page, page1Style]}
                  pointerEvents={step === 1 ? 'auto' : 'none'}
                >
                  <View style={styles.stepPanel}>
                    <View style={{ gap: 4 }}>
                      <Text style={styles.stepHeading}>
                        {authAction === 'register' ? 'Create Your Master ID' : 'Welcome Back'}
                      </Text>
                      <Text style={styles.stepSubheading}>
                        {authAction === 'register'
                          ? 'Set your profile and master password to initialize your vault.'
                          : 'Unlock using Fingerprint or your Email and Master Password.'}
                      </Text>
                    </View>

                    <SegmentedControl<'login' | 'register'>
                      value={authAction}
                      onChange={(next) => {
                        setLocalError(null);
                        onClearError();
                        onAuthActionChange(next);
                      }}
                      options={[
                        { value: 'login', label: 'Sign In', icon: 'log-in-outline' },
                        { value: 'register', label: 'Create Account', icon: 'person-add-outline' },
                      ]}
                    />

                    {activeError && (
                      <View style={styles.errorBanner}>
                        <Ionicons name="alert-circle" size={18} color={colors.danger} />
                        <Text style={styles.errorText}>{activeError}</Text>
                      </View>
                    )}

                    {canUseBiometricUnlock && authAction === 'login' && (
                      <PressableScale style={styles.bioQuickBtn} onPress={onBiometricUnlock}>
                        <Ionicons name="finger-print" size={20} color={colors.primaryBright} />
                        <Text style={styles.bioQuickText}>Unlock with Fingerprint</Text>
                      </PressableScale>
                    )}

                    {authAction === 'register' && (
                      <VaultTextField
                        label="Full Name (Profile)"
                        icon="person-outline"
                        placeholder="Alex Rivera"
                        value={displayName}
                        onChangeText={onDisplayNameChange}
                        autoCapitalize="words"
                      />
                    )}

                    <VaultTextField
                      label="Email Address"
                      icon="mail-outline"
                      placeholder="you@websocialstudio.com"
                      value={email}
                      onChangeText={(txt) => {
                        if (localError) setLocalError(null);
                        onEmailChange(txt);
                      }}
                      keyboardType="email-address"
                    />

                    <View style={{ gap: 6 }}>
                      <VaultTextField
                        label="Master Password"
                        icon="lock-closed-outline"
                        placeholder="Minimum 8 characters (12+ recommended)"
                        value={password}
                        onChangeText={(txt) => {
                          if (localError) setLocalError(null);
                          onPasswordChange(txt);
                        }}
                        secureTextEntry
                      />
                      {authAction === 'register' && <PasswordStrengthBar password={password} />}
                    </View>

                    <PrimaryGradientButton
                      label="Continue"
                      icon="arrow-forward"
                      onPress={handleCredentialsContinue}
                    />

                    <View style={styles.privacyRow}>
                      <Ionicons name="lock-closed" size={14} color={colors.primaryBright} />
                      <Text style={styles.privacyText}>
                        Your master password never leaves this device. Next, choose where to keep
                        your vault.
                      </Text>
                    </View>
                  </View>
                </Animated.View>

                {/* STEP 2: STORAGE CHOICE */}
                <Animated.View
                  style={[styles.page, page2Style]}
                  pointerEvents={step === 2 ? 'auto' : 'none'}
                >
                  <View style={styles.stepPanel}>
                    <View style={{ gap: 4 }}>
                      <Text style={styles.stepHeading}>Where Should We Keep Your Vault?</Text>
                      <Text style={styles.stepSubheading}>
                        Account:{' '}
                        <Text style={{ color: colors.primaryBright }}>{email.trim()}</Text>.
                        Switch anytime in Settings.
                      </Text>
                    </View>

                    {activeError && (
                      <View style={styles.errorBanner}>
                        <Ionicons name="alert-circle" size={18} color={colors.danger} />
                        <Text style={styles.errorText}>{activeError}</Text>
                      </View>
                    )}

                    <PressableScale
                      onPress={() => {
                        triggerHaptic('selection');
                        onModeChange('LOCAL_ONLY');
                      }}
                      style={
                        mode === 'LOCAL_ONLY'
                          ? [styles.choiceCard, styles.choiceCardActive]
                          : styles.choiceCard
                      }
                    >
                      <View style={styles.choiceTop}>
                        <View style={styles.choiceTitleRow}>
                          <View style={styles.choiceIconBox}>
                            <Ionicons
                              name="phone-portrait-outline"
                              size={20}
                              color={colors.primaryBright}
                            />
                          </View>
                          <View>
                            <Text style={styles.choiceTitle}>Phone Only</Text>
                            <Text style={styles.choiceTag}>100% Offline Isolation</Text>
                          </View>
                        </View>
                        <Ionicons
                          name={mode === 'LOCAL_ONLY' ? 'checkmark-circle' : 'ellipse-outline'}
                          size={22}
                          color={
                            mode === 'LOCAL_ONLY' ? colors.primaryBright : colors.textDim
                          }
                        />
                      </View>
                      <View style={styles.benefitList}>
                        <Text style={styles.benefitItem}>• 100% stored on this phone only</Text>
                        <Text style={styles.benefitItem}>
                          • Verified locally by encrypted canary check
                        </Text>
                        <Text style={styles.benefitItem}>
                          • Switch to Cloud Sync anytime in Settings
                        </Text>
                      </View>
                    </PressableScale>

                    <PressableScale
                      onPress={() => {
                        triggerHaptic('selection');
                        onModeChange('CLOUD_SYNC');
                      }}
                      style={
                        mode === 'CLOUD_SYNC'
                          ? [styles.choiceCard, styles.choiceCardActive]
                          : styles.choiceCard
                      }
                    >
                      <View style={styles.choiceTop}>
                        <View style={styles.choiceTitleRow}>
                          <View style={styles.choiceIconBox}>
                            <Ionicons
                              name="cloud-outline"
                              size={20}
                              color={colors.primaryBright}
                            />
                          </View>
                          <View>
                            <Text style={styles.choiceTitle}>Encrypted Cloud</Text>
                            <Text style={styles.choiceTag}>Multi-Device Zero-Knowledge Sync</Text>
                          </View>
                        </View>
                        <Ionicons
                          name={mode === 'CLOUD_SYNC' ? 'checkmark-circle' : 'ellipse-outline'}
                          size={22}
                          color={
                            mode === 'CLOUD_SYNC' ? colors.primaryBright : colors.textDim
                          }
                        />
                      </View>
                      <View style={styles.benefitList}>
                        <Text style={styles.benefitItem}>
                          • Sync across multiple phones seamlessly
                        </Text>
                        <Text style={styles.benefitItem}>
                          • Profile & encrypted backup saved securely
                        </Text>
                        <Text style={styles.benefitItem}>
                          • Server stores unreadable ciphertext only
                        </Text>
                      </View>
                    </PressableScale>

                    <PrimaryGradientButton
                      label={mode === 'LOCAL_ONLY' ? 'Enter Phone Vault' : 'Enter Encrypted Vault'}
                      icon={mode === 'LOCAL_ONLY' ? 'phone-portrait-outline' : 'cloud-done-outline'}
                      loading={loading}
                      onPress={onUnlock}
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
    letterSpacing: 1.1,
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
    marginTop: 10,
    marginBottom: 12,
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
    width: PAGE_WIDTH * 3,
    alignItems: 'flex-start' as const,
  },
  page: {
    width: PAGE_WIDTH,
  },
  introWrap: {
    gap: 14,
    paddingTop: 4,
  },
  introTitle: {
    color: c.text,
    fontSize: 27,
    fontWeight: '800' as const,
    textAlign: 'center' as const,
    letterSpacing: -0.6,
    lineHeight: 32,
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
  bioQuickBtn: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 8,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.md,
    paddingVertical: 13,
  },
  bioQuickText: {
    color: c.textSoft,
    fontSize: 14,
    fontWeight: '700' as const,
  },
  stepPanel: {
    backgroundColor: c.bgElevated,
    borderRadius: WSS_RADIUS.xl,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    padding: 18,
    gap: 13,
  },
  stepHeading: {
    color: c.text,
    fontSize: 20,
    fontWeight: '800' as const,
    letterSpacing: -0.4,
  },
  stepSubheading: {
    color: c.textMuted,
    fontSize: 13,
    lineHeight: 18,
  },
  choiceCard: {
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.lg,
    padding: 14,
    gap: 10,
  },
  choiceCardActive: {
    borderColor: c.primaryBright,
    backgroundColor: c.surfaceHover,
  },
  choiceTop: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
  },
  choiceTitleRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 10,
  },
  choiceIconBox: {
    width: 38,
    height: 38,
    borderRadius: WSS_RADIUS.sm,
    backgroundColor: c.primaryMuted,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  choiceTitle: {
    color: c.text,
    fontSize: 16,
    fontWeight: '700' as const,
  },
  choiceTag: {
    color: c.primaryBright,
    fontSize: 11.5,
    fontWeight: '600' as const,
  },
  benefitList: {
    gap: 4,
    paddingLeft: 4,
  },
  benefitItem: {
    color: c.textMuted,
    fontSize: 12.5,
    lineHeight: 18,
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
  privacyRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 8,
    paddingTop: 2,
  },
  privacyText: {
    flex: 1,
    color: c.textMuted,
    fontSize: 11.5,
    lineHeight: 16,
  },
});
