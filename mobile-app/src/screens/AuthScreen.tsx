import React, { type ComponentRef, useEffect, useRef, useState } from 'react';
import {
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import Animated, {
  FadeInDown,
  FadeOutDown,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { openExternalUrl, ZEROKEEP_APP_INFO } from '../lib/app-info';
import type { AppLockMode } from '../lib/mobile-vault-storage';
import type { VaultBackgroundTheme } from '../lib/vault-settings';
import { WSS_RADIUS, useThemedStyles, useWssTheme, type WssColorPalette } from '../theme/wss-theme';
import { AnimatedBackdrop } from '../components/AnimatedBackdrop';
import { AnimatedWssLogo } from '../components/AnimatedWssLogo';
import { EASE_OUT, PressableScale } from '../components/Motion';
import {
  PasswordStrengthBar,
  PrimaryGradientButton,
  SecondaryButton,
  triggerHaptic,
  VaultSwitchRow,
  VaultTextField,
} from '../components/VaultUI';

type OnboardingPage = 0 | 1 | 2 | 3;
const TOTAL_PAGES = 4;

interface AuthScreenProps {
  backgroundTheme?: VaultBackgroundTheme;
  displayName: string;
  onDisplayNameChange: (text: string) => void;
  lockMode: AppLockMode;
  onLockModeChange: (next: AppLockMode) => void;
  appPassword: string;
  onAppPasswordChange: (text: string) => void;
  biometricsAvailable: boolean;
  biometricLabel?: string;
  enableBiometricsWithPassword: boolean;
  onToggleBiometricsWithPassword: (next: boolean) => void;
  loading: boolean;
  error: string | null;
  onClearError: () => void;
  onCompleteSetup: () => void;
  onRestoreBackup?: () => void;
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
  biometricLabel = 'Fingerprint / Screen Lock',
  enableBiometricsWithPassword,
  onToggleBiometricsWithPassword,
  loading,
  error,
  onClearError,
  onCompleteSetup,
  onRestoreBackup,
}: AuthScreenProps) {
  const { colors } = useWssTheme();
  const styles = useThemedStyles(createStyles);
  const reduced = useReducedMotion();
  const { width: screenWidth } = useWindowDimensions();
  const pagerRef = useRef<ComponentRef<typeof ScrollView>>(null);

  const [step, setStep] = useState<OnboardingPage>(0);
  const [localError, setLocalError] = useState<string | null>(null);

  const shakeX = useSharedValue(0);
  const activeError = error ?? localError;

  function goToPage(next: OnboardingPage) {
    if (next === step) return;
    setLocalError(null);
    onClearError();
    triggerHaptic('selection');
    setStep(next);
    pagerRef.current?.scrollTo({
      x: next * screenWidth,
      animated: !reduced,
    });
  }

  function handleMomentumScrollEnd(e: NativeSyntheticEvent<NativeScrollEvent>) {
    const idx = Math.round(e.nativeEvent.contentOffset.x / Math.max(1, screenWidth));
    const clamped = Math.max(0, Math.min(TOTAL_PAGES - 1, idx)) as OnboardingPage;
    if (clamped !== step) {
      setStep(clamped);
    }
  }

  function handleEnterVault() {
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

  const shakeStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: shakeX.get() }],
  }));

  return (
    <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
      <AnimatedBackdrop variant={backgroundTheme} scrimOpacity={0.34} />

      <View style={{ flex: 1 }}>
        {/* Top bar */}
        <View style={styles.topNav}>
          {step > 0 ? (
            <PressableScale
              style={styles.navPillBtn}
              accessibilityLabel="Previous screen"
              onPress={() => goToPage((step - 1) as OnboardingPage)}
              hitSlop={12}
            >
              <Ionicons name="chevron-back" size={17} color={colors.textSoft} />
              <Text style={styles.navPillText}>Back</Text>
            </PressableScale>
          ) : (
            <View style={styles.brandPill}>
              <Text style={styles.brandPillText}>100% OFFLINE • OPEN SOURCE</Text>
            </View>
          )}

          <View style={styles.dotsRow}>
            {([0, 1, 2, 3] as const).map((idx) => (
              <PressableScale
                key={idx}
                hitSlop={8}
                accessibilityLabel={`Go to page ${idx + 1}`}
                onPress={() => goToPage(idx)}
              >
                <View
                  style={[
                    styles.dot,
                    step === idx && styles.dotActive,
                    step > idx && styles.dotDone,
                  ]}
                />
              </PressableScale>
            ))}
          </View>

          {step < 3 ? (
            <PressableScale
              style={styles.navPillBtn}
              accessibilityLabel="Skip to vault setup"
              onPress={() => goToPage(3)}
              hitSlop={12}
            >
              <Text style={styles.navPillText}>Skip</Text>
            </PressableScale>
          ) : (
            <View style={{ width: 58 }} />
          )}
        </View>

        {/* Horizontal Scrollable Onboarding Pager */}
        <ScrollView
          ref={pagerRef}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={handleMomentumScrollEnd}
          scrollEventThrottle={16}
          keyboardShouldPersistTaps="handled"
          style={{ flex: 1 }}
        >
          {/* PAGE 0: CLEAN HERO START (Logo + ZeroKeep Secure Wallet) */}
          <ScrollView
            style={{ width: screenWidth }}
            contentContainerStyle={styles.heroPage}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.heroCenter}>
              <AnimatedWssLogo size={156} showOrbit />

              <View style={styles.wordmarkWrap}>
                <Text style={styles.heroTitle}>
                  zero<Text style={styles.heroTitleKeep}>keep</Text>
                </Text>
                <Text style={styles.heroTagline}>{ZEROKEEP_APP_INFO.tagline}</Text>
              </View>

              <Text style={styles.heroSubtitle}>
                Private passwords, payment cards &amp; crypto wallets — stored only on your phone.
              </Text>
            </View>

            <View style={styles.heroBottom}>
              <View style={styles.swipeHintRow}>
                <Ionicons name="swap-horizontal-outline" size={15} color={colors.textDim} />
                <Text style={styles.swipeHintText}>Scroll sideways to see what it checks</Text>
              </View>
              <PrimaryGradientButton
                label="Continue"
                icon="arrow-forward"
                onPress={() => goToPage(1)}
              />
            </View>
          </ScrollView>

          {/* PAGE 1: WHAT ZEROKEEP CHECKS & PROTECTS */}
          <ScrollView
            style={{ width: screenWidth }}
            contentContainerStyle={styles.detailPage}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.pageHeader}>
              <View style={styles.stepTag}>
                <Text style={styles.stepTagText}>SECURITY &amp; CHECKS</Text>
              </View>
              <Text style={styles.pageTitle}>What ZeroKeep Protects &amp; Checks</Text>
              <Text style={styles.pageSubtitle}>
                Every check runs locally in your phone&apos;s memory with zero network calls.
              </Text>
            </View>

            <View style={styles.featureList}>
              <View style={styles.featureRow}>
                <View style={styles.featureIcon}>
                  <Ionicons name="key-outline" size={19} color={colors.primaryBright} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.featureTitle}>Logins &amp; Offline 2FA (TOTP)</Text>
                  <Text style={styles.featureDesc}>
                    AES-256-GCM encrypted passwords plus built-in 6-digit authenticator codes.
                  </Text>
                </View>
              </View>

              <View style={styles.featureRow}>
                <View style={styles.featureIcon}>
                  <Ionicons name="wallet-outline" size={19} color={colors.primaryBright} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.featureTitle}>Crypto Wallets, Cards &amp; Notes</Text>
                  <Text style={styles.featureDesc}>
                    Keep seed phrases, card details, and private recovery notes safely inside
                    hardware Keystore / Keychain.
                  </Text>
                </View>
              </View>

              <View style={styles.featureRow}>
                <View style={styles.featureIcon}>
                  <Ionicons name="pulse-outline" size={19} color={colors.primaryBright} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.featureTitle}>Offline Password Health Audit</Text>
                  <Text style={styles.featureDesc}>
                    Automatically checks for weak length, reused secrets, and common leaked
                    passwords offline.
                  </Text>
                </View>
              </View>

              <View style={styles.featureRow}>
                <View style={styles.featureIcon}>
                  <Ionicons name="swap-horizontal-outline" size={19} color={colors.primaryBright} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.featureTitle}>Encrypted Phone-to-Phone Backup</Text>
                  <Text style={styles.featureDesc}>
                    Export &amp; import a passphrase-locked backup anytime you switch phones.
                  </Text>
                </View>
              </View>
            </View>

            <PrimaryGradientButton
              label="Next: Open-Source Proof"
              icon="arrow-forward"
              onPress={() => goToPage(2)}
            />
          </ScrollView>

          {/* PAGE 2: OPEN SOURCE PROOF & CREATOR */}
          <ScrollView
            style={{ width: screenWidth }}
            contentContainerStyle={styles.detailPage}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.pageHeader}>
              <View style={styles.stepTag}>
                <Text style={styles.stepTagText}>PUBLIC PROOF &amp; TRANSPARENCY</Text>
              </View>
              <Text style={styles.pageTitle}>Verify Zero Data Leaves Your Phone</Text>
              <Text style={styles.pageSubtitle}>
                ZeroKeep is a public, open-source app created by {ZEROKEEP_APP_INFO.creatorName}.
                Any user or developer can inspect the code to verify there is no server and zero
                data collection.
              </Text>
            </View>

            <PressableScale
              accessibilityLabel="Open ZeroKeep public GitHub repository"
              style={styles.proofCard}
              onPress={() => {
                triggerHaptic('light');
                openExternalUrl(ZEROKEEP_APP_INFO.githubUrl, ZEROKEEP_APP_INFO.githubLabel);
              }}
            >
              <View style={styles.proofHeader}>
                <View style={styles.proofIconBox}>
                  <Ionicons name="logo-github" size={22} color={colors.text} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.proofTitle}>{ZEROKEEP_APP_INFO.githubLabel}</Text>
                  <Text style={styles.proofUrl} numberOfLines={1}>
                    github.com/Kunal-5020/wss-password-vault
                  </Text>
                </View>
                <Ionicons name="open-outline" size={18} color={colors.primaryBright} />
              </View>
              <Text style={styles.proofDesc}>
                Public open-source repository — developers can audit every line to confirm your
                passwords never touch any server.
              </Text>
            </PressableScale>

            <PressableScale
              accessibilityLabel="Open Kunal Bhadana portfolio"
              style={styles.proofCard}
              onPress={() => {
                triggerHaptic('light');
                openExternalUrl(ZEROKEEP_APP_INFO.portfolioUrl, ZEROKEEP_APP_INFO.portfolioLabel);
              }}
            >
              <View style={styles.proofHeader}>
                <View style={styles.proofIconBox}>
                  <Ionicons name="globe-outline" size={21} color={colors.primaryBright} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.proofTitle}>
                    Created by {ZEROKEEP_APP_INFO.creatorName}
                  </Text>
                  <Text style={styles.proofUrl}>{ZEROKEEP_APP_INFO.portfolioLabel}</Text>
                </View>
                <Ionicons name="open-outline" size={18} color={colors.primaryBright} />
              </View>
              <Text style={styles.proofDesc}>
                Visit {ZEROKEEP_APP_INFO.portfolioLabel} to explore the creator&apos;s portfolio and
                projects.
              </Text>
            </PressableScale>

            <PrimaryGradientButton
              label="Continue to Setup"
              icon="arrow-forward"
              onPress={() => goToPage(3)}
            />
          </ScrollView>

          {/* PAGE 3: PERSONALIZE & STARTUP LOCK */}
          <KeyboardAwareScrollView
            bottomOffset={24}
            style={{ width: screenWidth }}
            contentContainerStyle={styles.detailPage}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.setupLogoRow}>
              <AnimatedWssLogo size={64} showOrbit={false} />
              <View style={{ flex: 1 }}>
                <Text style={styles.pageTitle}>Choose Startup Lock</Text>
                <Text style={styles.pageSubtitle}>
                  Pick how ZeroKeep unlocks when opened. You can set your name or change this
                  anytime in Settings.
                </Text>
              </View>
            </View>

            <Animated.View style={shakeStyle}>
              <View style={styles.stepPanel}>
                {activeError && (
                  <Animated.View
                    entering={FadeInDown.duration(200).easing(EASE_OUT)}
                    exiting={FadeOutDown.duration(150)}
                    style={styles.errorBanner}
                  >
                    <Ionicons name="alert-circle" size={18} color={colors.danger} />
                    <Text style={styles.errorText}>{activeError}</Text>
                  </Animated.View>
                )}

                <View style={{ gap: 8 }}>
                  <Text style={styles.lockSectionLabel}>
                    How should ZeroKeep unlock at startup?
                  </Text>

                  <PressableScale
                    accessibilityLabel="Custom App Password or PIN"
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
                    <Ionicons name="keypad-outline" size={19} color={colors.primaryBright} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.choiceTitle}>Custom App Password / PIN</Text>
                      <Text style={styles.choiceSub}>
                        Asks for the custom ZeroKeep password or PIN you set below (separate from
                        phone lock)
                      </Text>
                    </View>
                    <Ionicons
                      name={lockMode === 'PASSWORD' ? 'checkmark-circle' : 'ellipse-outline'}
                      size={21}
                      color={lockMode === 'PASSWORD' ? colors.primaryBright : colors.textDim}
                    />
                  </PressableScale>

                  {lockMode === 'PASSWORD' && (
                    <Animated.View
                      entering={FadeInDown.duration(220).easing(EASE_OUT)}
                      style={styles.passwordBox}
                    >
                      <VaultTextField
                        label="Create App Password or PIN"
                        icon="lock-closed-outline"
                        placeholder="Minimum 4 characters"
                        value={appPassword}
                        onChangeText={(txt) => {
                          if (localError) setLocalError(null);
                          onAppPasswordChange(txt);
                        }}
                        secureTextEntry
                        returnKeyType="done"
                        onSubmitEditing={handleEnterVault}
                      />
                      {appPassword.length > 0 && <PasswordStrengthBar password={appPassword} />}
                      {biometricsAvailable && (
                        <VaultSwitchRow
                          icon="finger-print-outline"
                          title={`Also allow ${biometricLabel}`}
                          subtitle="Unlock quickly with biometrics or enter your app password"
                          value={enableBiometricsWithPassword}
                          onValueChange={onToggleBiometricsWithPassword}
                        />
                      )}
                    </Animated.View>
                  )}

                  {biometricsAvailable && (
                    <PressableScale
                      accessibilityLabel={`Phone ${biometricLabel}`}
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
                        <Text style={styles.choiceTitle}>Phone {biometricLabel}</Text>
                        <Text style={styles.choiceSub}>
                          Asks for your phone&apos;s {biometricLabel} or device PIN every time you
                          open ZeroKeep
                        </Text>
                      </View>
                      <Ionicons
                        name={lockMode === 'DEVICE' ? 'checkmark-circle' : 'ellipse-outline'}
                        size={21}
                        color={lockMode === 'DEVICE' ? colors.primaryBright : colors.textDim}
                      />
                    </PressableScale>
                  )}

                  <PressableScale
                    accessibilityLabel="No Lock"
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
                    <Ionicons name="lock-open-outline" size={19} color={colors.primaryBright} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.choiceTitle}>No Lock (Open Directly)</Text>
                      <Text style={styles.choiceSub}>
                        Skips the lock screen and opens straight into your vault
                      </Text>
                    </View>
                    <Ionicons
                      name={lockMode === 'NONE' ? 'checkmark-circle' : 'ellipse-outline'}
                      size={21}
                      color={lockMode === 'NONE' ? colors.primaryBright : colors.textDim}
                    />
                  </PressableScale>
                </View>

                <PrimaryGradientButton
                  label={
                    lockMode === 'NONE'
                      ? 'Open Directly'
                      : lockMode === 'DEVICE'
                        ? `Enable ${biometricLabel} & Open`
                        : 'Set App Password & Open'
                  }
                  loadingLabel="Creating Encrypted Vault..."
                  icon="shield-checkmark-outline"
                  loading={loading}
                  onPress={handleEnterVault}
                />

                {onRestoreBackup && (
                  <SecondaryButton
                    icon="cloud-download-outline"
                    label="Already have a backup? Restore here"
                    disabled={loading}
                    onPress={() => {
                      if (lockMode === 'PASSWORD' && appPassword.trim().length < 4) {
                        setLocalError(
                          'Set a 4+ char App Password above (or pick No Lock / Phone Lock) before restoring.',
                        );
                        return;
                      }
                      setLocalError(null);
                      onRestoreBackup();
                    }}
                  />
                )}

                <SecondaryButton
                  compact
                  variant="ghost"
                  icon="logo-github"
                  label="Inspect Open-Source Code on GitHub"
                  onPress={() =>
                    openExternalUrl(ZEROKEEP_APP_INFO.githubUrl, ZEROKEEP_APP_INFO.githubLabel)
                  }
                />
              </View>
            </Animated.View>
          </KeyboardAwareScrollView>
        </ScrollView>
      </View>
    </SafeAreaView>
  );
}

const createStyles = (c: WssColorPalette) => ({
  container: {
    flex: 1,
    backgroundColor: c.bg,
  },
  topNav: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 6,
    minHeight: 44,
  },
  navPillBtn: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 3,
    paddingVertical: 7,
    paddingHorizontal: 12,
    borderRadius: WSS_RADIUS.pill,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
  },
  navPillText: {
    color: c.textSoft,
    fontSize: 13,
    fontWeight: '700' as const,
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
    fontSize: 9.5,
    fontWeight: '800' as const,
    letterSpacing: 0.9,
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
  heroPage: {
    flexGrow: 1,
    paddingHorizontal: 24,
    paddingTop: 20,
    paddingBottom: 28,
    justifyContent: 'space-between' as const,
  },
  heroCenter: {
    flex: 1,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 18,
    paddingVertical: 20,
  },
  wordmarkWrap: {
    alignItems: 'center' as const,
    gap: 4,
  },
  heroTitle: {
    color: c.text,
    fontSize: 36,
    fontWeight: '800' as const,
    letterSpacing: -0.9,
    lineHeight: 40,
  },
  heroTitleKeep: {
    color: c.textSoft,
    fontWeight: '400' as const,
  },
  heroTagline: {
    color: '#38BDF8',
    fontSize: 11.5,
    fontWeight: '700' as const,
    letterSpacing: 3.2,
    textAlign: 'center' as const,
  },
  heroSubtitle: {
    color: c.textMuted,
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center' as const,
    maxWidth: 320,
  },
  heroBottom: {
    gap: 14,
  },
  swipeHintRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 6,
  },
  swipeHintText: {
    color: c.textDim,
    fontSize: 12.5,
    fontWeight: '600' as const,
  },
  detailPage: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 28,
    gap: 16,
    justifyContent: 'center' as const,
  },
  pageHeader: {
    gap: 6,
  },
  stepTag: {
    alignSelf: 'flex-start' as const,
    backgroundColor: c.primaryMuted,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  stepTagText: {
    color: c.primaryBright,
    fontSize: 10,
    fontWeight: '800' as const,
    letterSpacing: 0.9,
  },
  pageTitle: {
    color: c.text,
    fontSize: 23,
    fontWeight: '800' as const,
    letterSpacing: -0.5,
  },
  pageSubtitle: {
    color: c.textMuted,
    fontSize: 13.5,
    lineHeight: 20,
  },
  featureList: {
    backgroundColor: c.bgElevated,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.xl,
    padding: 16,
    gap: 15,
  },
  featureRow: {
    flexDirection: 'row' as const,
    alignItems: 'flex-start' as const,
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
    fontSize: 14.5,
    fontWeight: '700' as const,
  },
  featureDesc: {
    color: c.textMuted,
    fontSize: 12.5,
    marginTop: 2,
    lineHeight: 18,
  },
  proofCard: {
    backgroundColor: c.bgElevated,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.xl,
    padding: 16,
    gap: 10,
  },
  proofHeader: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 12,
  },
  proofIconBox: {
    width: 42,
    height: 42,
    borderRadius: WSS_RADIUS.md,
    backgroundColor: c.primaryMuted,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  proofTitle: {
    color: c.text,
    fontSize: 15.5,
    fontWeight: '800' as const,
  },
  proofUrl: {
    color: '#38BDF8',
    fontSize: 12.5,
    fontWeight: '600' as const,
    marginTop: 1,
  },
  proofDesc: {
    color: c.textMuted,
    fontSize: 12.5,
    lineHeight: 18,
  },
  setupLogoRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 12,
  },
  stepPanel: {
    backgroundColor: c.bgElevated,
    borderRadius: WSS_RADIUS.xl,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    padding: 18,
    gap: 14,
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
    padding: 13,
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
    marginTop: 2,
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
