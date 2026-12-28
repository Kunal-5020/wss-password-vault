import React, { useEffect, useState } from 'react';
import { Alert, BackHandler, ScrollView, Text, View } from 'react-native';
import Animated, { FadeInLeft, FadeInRight, useReducedMotion } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { openExternalUrl, ZEROKEEP_APP_INFO } from '../lib/app-info';
import type {
  AppLockMode,
  LocalVaultProfile,
  MobileVaultSession,
} from '../lib/mobile-vault-storage';
import type { AutoLockTimeout, VaultBackgroundTheme, VaultSettings } from '../lib/vault-settings';
import {
  WSS_RADIUS,
  useThemedStyles,
  useWssTheme,
  type VaultColorScheme,
  type WssColorPalette,
} from '../theme/wss-theme';
import { EASE_OUT, PressableScale } from '../components/Motion';
import { VaultModal } from '../components/VaultModal';
import {
  IconButton,
  PasswordStrengthBar,
  PrimaryGradientButton,
  SecondaryButton,
  SegmentedControl,
  triggerHaptic,
  VaultSwitchRow,
  VaultTextField,
} from '../components/VaultUI';

type SettingsSectionPage = 'MAIN' | 'LOCK' | 'BACKUP' | 'APPEARANCE' | 'ABOUT';

interface SettingsScreenProps {
  session: MobileVaultSession;
  profile: LocalVaultProfile;
  settings: VaultSettings;
  biometricsAvailable: boolean;
  biometricLabel?: string;
  onUpdateSettings: (patch: Partial<VaultSettings>) => Promise<void>;
  onUpdateProfileName: (name: string) => Promise<void>;
  onUpdateLock: (params: {
    lockMode: AppLockMode;
    appPassword?: string;
    biometricsEnabled?: boolean;
    alwaysLock?: boolean;
  }) => Promise<void>;
  onOpenExport: () => void;
  onOpenImport: () => void;
  onLockVault: () => void;
  onResetAllData: () => Promise<void>;
}

const TIMEOUT_OPTIONS: Array<{ label: string; value: AutoLockTimeout }> = [
  { label: 'Always', value: 0 },
  { label: '1 min', value: 60 },
  { label: '5 min', value: 300 },
  { label: 'Never', value: -1 },
];

const BACKDROP_OPTIONS: Array<{
  label: string;
  value: VaultBackgroundTheme;
  hint: string;
  swatch: string;
  icon: keyof typeof Ionicons.glyphMap;
}> = [
  {
    label: 'Aurora Flow',
    value: 'AURORA',
    hint: 'Smooth violet & cyan studio waves',
    swatch: '#A78BFA',
    icon: 'color-wand-outline',
  },
  {
    label: 'Constellation',
    value: 'CONSTELLATION',
    hint: 'Orbiting starfield & geometric links',
    swatch: '#38BDF8',
    icon: 'sparkles-outline',
  },
  {
    label: 'Prism Glow',
    value: 'PRISM',
    hint: 'Kinetic warm amber & violet beams',
    swatch: '#F59E0B',
    icon: 'prism-outline',
  },
  {
    label: 'Minimal Grid',
    value: 'OBSIDIAN',
    hint: 'Calm studio grid for pure focus',
    swatch: '#6366F1',
    icon: 'grid-outline',
  },
];

export function SettingsScreen({
  session,
  profile,
  settings,
  biometricsAvailable,
  biometricLabel = 'Screen Lock',
  onUpdateSettings,
  onUpdateProfileName,
  onUpdateLock,
  onOpenExport,
  onOpenImport,
  onLockVault,
  onResetAllData,
}: SettingsScreenProps) {
  const { colors } = useWssTheme();
  const styles = useThemedStyles(createStyles);
  const reduced = useReducedMotion();

  const [subPage, setSubPage] = useState<SettingsSectionPage>('MAIN');
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [draftName, setDraftName] = useState(session.displayName);

  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [newLockPw, setNewLockPw] = useState('');
  const [confirmLockPw, setConfirmLockPw] = useState('');
  const [savingLock, setSavingLock] = useState(false);

  const initials = (session.displayName || 'ZK').slice(0, 2).toUpperCase();

  useEffect(() => {
    if (subPage === 'MAIN') return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setSubPage('MAIN');
      return true;
    });
    return () => sub.remove();
  }, [subPage]);

  async function handleSaveName() {
    const clean = draftName.trim();
    if (!clean) return;
    await onUpdateProfileName(clean);
    triggerHaptic('success');
    setShowProfileModal(false);
  }

  async function handleSaveLockPassword() {
    if (newLockPw.trim().length < 4) {
      Alert.alert('Password Too Short', 'App lock password must be at least 4 characters.');
      return;
    }
    if (newLockPw.trim() !== confirmLockPw.trim()) {
      Alert.alert('Mismatch', 'Lock passwords do not match.');
      return;
    }
    setSavingLock(true);
    try {
      await onUpdateLock({
        lockMode: 'PASSWORD',
        appPassword: newLockPw.trim(),
        alwaysLock: true,
      });
      setNewLockPw('');
      setConfirmLockPw('');
      setShowPasswordModal(false);
      triggerHaptic('success');
      Alert.alert(
        'App Lock Updated',
        'ZeroKeep will ask for your custom App Lock Password / PIN when opening.',
      );
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Unable to update lock.');
    } finally {
      setSavingLock(false);
    }
  }

  function handleLockModePick(target: AppLockMode) {
    if (target === profile.lockMode) return;
    if (target === 'PASSWORD') {
      setShowPasswordModal(true);
      return;
    }
    onUpdateLock({
      lockMode: target,
      alwaysLock: target !== 'NONE',
      biometricsEnabled: target === 'DEVICE',
    }).catch((err) =>
      Alert.alert('Error', err instanceof Error ? err.message : 'Unable to switch lock mode.'),
    );
  }

  function confirmResetAll() {
    Alert.alert(
      'Delete All Passwords & Reset?',
      'This permanently deletes all saved passwords, 2FA keys, sections, cards, wallets, notes, and your lock from this phone. Export a backup first if you want to keep your data.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Delete Everything',
          style: 'destructive',
          onPress: () => onResetAllData(),
        },
      ],
    );
  }

  const activeLockLabel =
    profile.lockMode === 'PASSWORD'
      ? profile.biometricsEnabled && biometricsAvailable
        ? `App Password + ${biometricLabel}`
        : 'Custom App Password / PIN'
      : profile.lockMode === 'DEVICE'
        ? `Phone ${biometricLabel}`
        : 'No Lock (Direct Open)';

  const subEntering = reduced ? undefined : FadeInRight.duration(220).easing(EASE_OUT);
  const mainEntering = reduced ? undefined : FadeInLeft.duration(200).easing(EASE_OUT);

  function renderSubHeader(title: string) {
    return (
      <View style={styles.subHeader}>
        <IconButton
          icon="chevron-back"
          size={20}
          color={colors.textSoft}
          accessibilityLabel="Back to Settings"
          onPress={() => setSubPage('MAIN')}
        />
        <Text style={styles.subHeaderTitle}>{title}</Text>
        <View style={{ width: 38 }} />
      </View>
    );
  }

  return (
    <>
      {subPage === 'MAIN' && (
        <Animated.ScrollView
          key="settings-main"
          entering={mainEntering}
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
        >
          <Text style={styles.heading}>Settings</Text>

          {/* Profile Card (Tap avatar or card to set/edit Name) */}
          <PressableScale
            style={styles.profileCard}
            accessibilityLabel="Edit display name"
            onPress={() => {
              triggerHaptic('light');
              setDraftName(session.displayName === 'My Vault' ? '' : session.displayName);
              setShowProfileModal(true);
            }}
          >
            <View style={styles.avatar}>
              <Text style={styles.avatarText}>{initials}</Text>
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text style={styles.profileName}>
                {session.displayName === 'My Vault' ? 'Tap to set your name' : session.displayName}
              </Text>
              <Text style={styles.profileEmail}>Phone-Only Vault • 100% Offline</Text>
            </View>
            <Ionicons name="pencil-outline" size={18} color={colors.textDim} />
          </PressableScale>

          {/* Nested Settings Categories */}
          <View style={styles.menuCard}>
            <PressableScale
              style={styles.menuRow}
              accessibilityLabel="App Lock and Security"
              onPress={() => {
                triggerHaptic('selection');
                setSubPage('LOCK');
              }}
            >
              <View style={[styles.menuIconBox, { backgroundColor: cBg(colors.primaryMuted) }]}>
                <Ionicons name="lock-closed-outline" size={19} color={colors.primaryBright} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.menuTitle}>App Lock &amp; Security</Text>
                <Text style={styles.menuSub}>{activeLockLabel}</Text>
              </View>
              <Ionicons name="chevron-forward" size={17} color={colors.textDim} />
            </PressableScale>

            <View style={styles.divider} />

            <PressableScale
              style={styles.menuRow}
              accessibilityLabel="Backup and Phone Transfer"
              onPress={() => {
                triggerHaptic('selection');
                setSubPage('BACKUP');
              }}
            >
              <View style={[styles.menuIconBox, { backgroundColor: 'rgba(56, 189, 248, 0.14)' }]}>
                <Ionicons name="swap-horizontal-outline" size={19} color="#38BDF8" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.menuTitle}>Backup &amp; Phone Transfer</Text>
                <Text style={styles.menuSub}>Export, import, or reset vault</Text>
              </View>
              <Ionicons name="chevron-forward" size={17} color={colors.textDim} />
            </PressableScale>

            <View style={styles.divider} />

            <PressableScale
              style={styles.menuRow}
              accessibilityLabel="Appearance and Motion"
              onPress={() => {
                triggerHaptic('selection');
                setSubPage('APPEARANCE');
              }}
            >
              <View style={[styles.menuIconBox, { backgroundColor: 'rgba(167, 139, 250, 0.16)' }]}>
                <Ionicons name="color-palette-outline" size={19} color={colors.primaryBright} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.menuTitle}>Appearance &amp; Motion</Text>
                <Text style={styles.menuSub}>
                  {settings.colorScheme} theme • {settings.backgroundTheme}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={17} color={colors.textDim} />
            </PressableScale>

            <View style={styles.divider} />

            <PressableScale
              style={styles.menuRow}
              accessibilityLabel="Open Source Proof and About"
              onPress={() => {
                triggerHaptic('selection');
                setSubPage('ABOUT');
              }}
            >
              <View style={[styles.menuIconBox, { backgroundColor: colors.successMuted }]}>
                <Ionicons name="logo-github" size={19} color={colors.successText} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.menuTitle}>Open-Source Proof &amp; About</Text>
                <Text style={styles.menuSub}>
                  {ZEROKEEP_APP_INFO.githubLabel} • {ZEROKEEP_APP_INFO.creatorName}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={17} color={colors.textDim} />
            </PressableScale>
          </View>
        </Animated.ScrollView>
      )}

      {/* SUB-SCREEN 1: APP LOCK & SECURITY */}
      {subPage === 'LOCK' && (
        <Animated.ScrollView
          key="settings-lock"
          entering={subEntering}
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
        >
          {renderSubHeader('App Lock & Security')}

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>STARTUP LOCK METHOD</Text>
            <Text style={styles.helperText}>
              Choose what ZeroKeep asks when opened. Full-width selection prevents accidental taps.
            </Text>

            <PressableScale
              accessibilityLabel="Use Custom App Password or PIN"
              style={[
                styles.choiceCard,
                profile.lockMode === 'PASSWORD' && styles.choiceCardActive,
              ]}
              onPress={() => {
                triggerHaptic('selection');
                handleLockModePick('PASSWORD');
              }}
            >
              <Ionicons name="keypad-outline" size={19} color={colors.primaryBright} />
              <View style={{ flex: 1 }}>
                <Text style={styles.choiceTitle}>Custom App Password / PIN</Text>
                <Text style={styles.choiceSub}>
                  Asks for your custom ZeroKeep password (separate from phone PIN)
                </Text>
              </View>
              <Ionicons
                name={profile.lockMode === 'PASSWORD' ? 'checkmark-circle' : 'ellipse-outline'}
                size={21}
                color={profile.lockMode === 'PASSWORD' ? colors.primaryBright : colors.textDim}
              />
            </PressableScale>

            {biometricsAvailable && (
              <PressableScale
                accessibilityLabel={`Use Phone ${biometricLabel}`}
                style={[
                  styles.choiceCard,
                  profile.lockMode === 'DEVICE' && styles.choiceCardActive,
                ]}
                onPress={() => {
                  triggerHaptic('selection');
                  handleLockModePick('DEVICE');
                }}
              >
                <Ionicons name="finger-print-outline" size={19} color={colors.primaryBright} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.choiceTitle}>Phone {biometricLabel}</Text>
                  <Text style={styles.choiceSub}>
                    Asks for your phone&apos;s {biometricLabel} or screen PIN
                  </Text>
                </View>
                <Ionicons
                  name={profile.lockMode === 'DEVICE' ? 'checkmark-circle' : 'ellipse-outline'}
                  size={21}
                  color={profile.lockMode === 'DEVICE' ? colors.primaryBright : colors.textDim}
                />
              </PressableScale>
            )}

            <PressableScale
              accessibilityLabel="Use No Lock"
              style={[
                styles.choiceCard,
                profile.lockMode === 'NONE' && styles.choiceCardActive,
              ]}
              onPress={() => {
                triggerHaptic('selection');
                handleLockModePick('NONE');
              }}
            >
              <Ionicons name="lock-open-outline" size={19} color={colors.primaryBright} />
              <View style={{ flex: 1 }}>
                <Text style={styles.choiceTitle}>No Lock (Open Directly)</Text>
                <Text style={styles.choiceSub}>Opens straight into your vault</Text>
              </View>
              <Ionicons
                name={profile.lockMode === 'NONE' ? 'checkmark-circle' : 'ellipse-outline'}
                size={21}
                color={profile.lockMode === 'NONE' ? colors.primaryBright : colors.textDim}
              />
            </PressableScale>

            {profile.lockMode === 'PASSWORD' && (
              <SecondaryButton
                icon="key-outline"
                label="Change App Lock Password / PIN"
                onPress={() => setShowPasswordModal(true)}
              />
            )}
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>BEHAVIOR &amp; CLIPBOARD</Text>

            {profile.lockMode === 'PASSWORD' && biometricsAvailable && (
              <>
                <VaultSwitchRow
                  icon="finger-print-outline"
                  title={`Also allow ${biometricLabel}`}
                  subtitle="Unlock faster with phone biometrics"
                  value={profile.biometricsEnabled}
                  onValueChange={(next) =>
                    onUpdateLock({ lockMode: 'PASSWORD', biometricsEnabled: next }).catch(
                      () => undefined,
                    )
                  }
                />
                <View style={styles.divider} />
              </>
            )}

            {profile.lockMode !== 'NONE' && (
              <>
                <VaultSwitchRow
                  icon="shield-checkmark-outline"
                  title="Always Lock When Leaving App"
                  subtitle="Require unlock immediately whenever you switch away"
                  value={profile.alwaysLock}
                  onValueChange={(next) =>
                    onUpdateLock({ lockMode: profile.lockMode, alwaysLock: next }).catch(
                      () => undefined,
                    )
                  }
                />

                {!profile.alwaysLock && (
                  <View style={{ gap: 8 }}>
                    <Text style={styles.subLabel}>Auto-Lock Timeout</Text>
                    <View style={styles.timeoutRow}>
                      {TIMEOUT_OPTIONS.map((opt) => {
                        const active = settings.autoLockSeconds === opt.value;
                        return (
                          <PressableScale
                            key={opt.label}
                            containerStyle={{ flex: 1 }}
                            style={[styles.timeoutPill, active && styles.timeoutPillActive]}
                            onPress={() => {
                              triggerHaptic('selection');
                              onUpdateSettings({ autoLockSeconds: opt.value });
                            }}
                          >
                            <Text style={[styles.timeoutText, active && styles.timeoutTextActive]}>
                              {opt.label}
                            </Text>
                          </PressableScale>
                        );
                      })}
                    </View>
                  </View>
                )}

                <View style={styles.divider} />
              </>
            )}

            <VaultSwitchRow
              icon="clipboard-outline"
              title="Clipboard Auto-Clear (30s)"
              subtitle="Wipe copied secrets automatically after 30 seconds"
              value={settings.clipboardClearEnabled}
              onValueChange={(next) => onUpdateSettings({ clipboardClearEnabled: next })}
            />

            {profile.lockMode !== 'NONE' && (
              <SecondaryButton
                icon="lock-closed-outline"
                label="Lock ZeroKeep Now"
                onPress={onLockVault}
              />
            )}
          </View>
        </Animated.ScrollView>
      )}

      {/* SUB-SCREEN 2: BACKUP & TRANSFER */}
      {subPage === 'BACKUP' && (
        <Animated.ScrollView
          key="settings-backup"
          entering={subEntering}
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
        >
          {renderSubHeader('Backup & Phone Transfer')}

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>MOVE TO ANOTHER PHONE</Text>
            <Text style={styles.helperText}>
              No server holds your data. Export a password-protected backup (including all
              sections and multi-field entries) whenever moving phones.
            </Text>
            <PrimaryGradientButton
              label="Export Encrypted Backup"
              icon="share-outline"
              onPress={onOpenExport}
            />
            <SecondaryButton
              icon="cloud-download-outline"
              label="Import Backup from Another Phone"
              onPress={onOpenImport}
            />
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>RESET VAULT</Text>
            <Text style={styles.helperText}>
              Permanently wipes all entries, sections, 2FA keys, and lock settings from this phone.
            </Text>
            <SecondaryButton
              variant="danger"
              icon="trash-outline"
              label="Delete All Passwords & Reset App"
              onPress={confirmResetAll}
            />
          </View>
        </Animated.ScrollView>
      )}

      {/* SUB-SCREEN 3: APPEARANCE & MOTION */}
      {subPage === 'APPEARANCE' && (
        <Animated.ScrollView
          key="settings-appearance"
          entering={subEntering}
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
        >
          {renderSubHeader('Appearance & Motion')}

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>COLOR THEME</Text>
            <SegmentedControl<VaultColorScheme>
              value={settings.colorScheme}
              onChange={(next) => onUpdateSettings({ colorScheme: next })}
              options={[
                { value: 'DARK', label: 'Dark', icon: 'moon-outline' },
                { value: 'LIGHT', label: 'Light', icon: 'sunny-outline' },
                { value: 'SYSTEM', label: 'Auto', icon: 'contrast-outline' },
              ]}
            />
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>ANIMATED BACKGROUND</Text>
            <View style={styles.backdropList}>
              {BACKDROP_OPTIONS.map((opt) => {
                const active = settings.backgroundTheme === opt.value;
                return (
                  <PressableScale
                    key={opt.value}
                    accessibilityLabel={`Select ${opt.label} background`}
                    style={[styles.backdropRow, active && styles.backdropRowActive]}
                    onPress={() => {
                      triggerHaptic('selection');
                      onUpdateSettings({ backgroundTheme: opt.value });
                    }}
                  >
                    <View
                      style={[
                        styles.backdropBadge,
                        {
                          backgroundColor: active ? opt.swatch : `${opt.swatch}28`,
                          borderColor: `${opt.swatch}88`,
                        },
                      ]}
                    >
                      <Ionicons
                        name={opt.icon}
                        size={17}
                        color={active ? colors.onPrimary : opt.swatch}
                      />
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={[styles.backdropTitle, active && styles.backdropTitleActive]}>
                        {opt.label}
                      </Text>
                      <Text style={[styles.backdropSub, active && styles.backdropSubActive]}>
                        {opt.hint}
                      </Text>
                    </View>
                    <Ionicons
                      name={active ? 'checkmark-circle' : 'ellipse-outline'}
                      size={20}
                      color={active ? colors.onPrimary : colors.textDim}
                    />
                  </PressableScale>
                );
              })}
            </View>
          </View>
        </Animated.ScrollView>
      )}

      {/* SUB-SCREEN 4: OPEN-SOURCE PROOF & ABOUT */}
      {subPage === 'ABOUT' && (
        <Animated.ScrollView
          key="settings-about"
          entering={subEntering}
          contentContainerStyle={styles.scroll}
          showsVerticalScrollIndicator={false}
        >
          {renderSubHeader('Open-Source Proof & About')}

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>PUBLIC SOURCE CODE</Text>
            <Text style={styles.helperText}>
              ZeroKeep is a public open-source app created by {ZEROKEEP_APP_INFO.creatorName}.
              Anyone and any developer can inspect the repository as proof that zero data leaves
              your device to any server.
            </Text>

            <PressableScale
              style={styles.actionRow}
              accessibilityLabel="Open ZeroKeep GitHub repository"
              onPress={() => {
                triggerHaptic('light');
                openExternalUrl(ZEROKEEP_APP_INFO.githubUrl, ZEROKEEP_APP_INFO.githubLabel);
              }}
            >
              <Ionicons name="logo-github" size={20} color={colors.primaryBright} />
              <View style={{ flex: 1 }}>
                <Text style={styles.actionText}>{ZEROKEEP_APP_INFO.githubLabel}</Text>
                <Text style={styles.linkSubtext} numberOfLines={1}>
                  github.com/Kunal-5020/wss-password-vault
                </Text>
              </View>
              <Ionicons name="open-outline" size={17} color={colors.textDim} />
            </PressableScale>

            <View style={styles.divider} />

            <PressableScale
              style={styles.actionRow}
              accessibilityLabel="Open Kunal Bhadana portfolio"
              onPress={() => {
                triggerHaptic('light');
                openExternalUrl(ZEROKEEP_APP_INFO.portfolioUrl, ZEROKEEP_APP_INFO.portfolioLabel);
              }}
            >
              <Ionicons name="globe-outline" size={20} color={colors.primaryBright} />
              <View style={{ flex: 1 }}>
                <Text style={styles.actionText}>
                  Created by {ZEROKEEP_APP_INFO.creatorName}
                </Text>
                <Text style={styles.linkSubtext}>{ZEROKEEP_APP_INFO.portfolioLabel}</Text>
              </View>
              <Ionicons name="open-outline" size={17} color={colors.textDim} />
            </PressableScale>
          </View>

          <View style={styles.card}>
            <Text style={styles.sectionTitle}>OFFLINE SECURITY GUARANTEE</Text>
            <Text style={styles.helperText}>
              ZeroKeep runs 100% offline with zero servers, zero accounts, zero analytics, and zero
              background network requests. All secrets and sections stay AES-256-GCM encrypted
              inside Android Keystore / iOS Keychain on your phone.
            </Text>
          </View>
        </Animated.ScrollView>
      )}

      {/* Edit Name Dialog */}
      <VaultModal visible={showProfileModal} onClose={() => setShowProfileModal(false)}>
        <Text style={styles.modalTitle}>Your Vault Name</Text>
        <VaultTextField
          label="Display Name"
          icon="person-outline"
          placeholder="e.g. Kunal"
          value={draftName}
          onChangeText={setDraftName}
          autoCapitalize="words"
          returnKeyType="done"
          onSubmitEditing={handleSaveName}
        />
        <PrimaryGradientButton label="Save Name" onPress={handleSaveName} />
        <SecondaryButton
          variant="ghost"
          label="Cancel"
          onPress={() => setShowProfileModal(false)}
        />
      </VaultModal>

      {/* Set/Change App Lock Password Dialog */}
      <VaultModal
        visible={showPasswordModal}
        onClose={() => {
          if (!savingLock) setShowPasswordModal(false);
        }}
      >
        <Text style={styles.modalTitle}>Set App Lock Password / PIN</Text>
        <Text style={styles.helperText}>
          Required whenever you open ZeroKeep. Pick at least 4 characters or digits.
        </Text>
        <VaultTextField
          label="New Lock Password or PIN"
          icon="lock-closed-outline"
          placeholder="Minimum 4 characters"
          value={newLockPw}
          onChangeText={setNewLockPw}
          secureTextEntry
          returnKeyType="next"
        />
        {newLockPw.length > 0 && <PasswordStrengthBar password={newLockPw} />}
        <VaultTextField
          label="Confirm Password / PIN"
          icon="lock-closed-outline"
          placeholder="Re-enter password"
          value={confirmLockPw}
          onChangeText={setConfirmLockPw}
          secureTextEntry
          returnKeyType="done"
          onSubmitEditing={handleSaveLockPassword}
        />
        <PrimaryGradientButton
          label="Enable App Lock"
          loadingLabel="Saving App Lock..."
          icon="shield-checkmark-outline"
          loading={savingLock}
          onPress={handleSaveLockPassword}
        />
        <SecondaryButton
          variant="ghost"
          label="Cancel"
          disabled={savingLock}
          onPress={() => setShowPasswordModal(false)}
        />
      </VaultModal>
    </>
  );
}

function cBg(color: string): string {
  return color;
}

const createStyles = (c: WssColorPalette) => ({
  scroll: {
    padding: 18,
    gap: 14,
    paddingBottom: 32,
  },
  heading: {
    color: c.text,
    fontSize: 24,
    fontWeight: '800' as const,
  },
  subHeader: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    marginBottom: 4,
  },
  subHeaderTitle: {
    color: c.text,
    fontSize: 17,
    fontWeight: '800' as const,
    letterSpacing: -0.3,
  },
  profileCard: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 14,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.xl,
    padding: 16,
  },
  avatar: {
    width: 48,
    height: 48,
    borderRadius: 99,
    backgroundColor: c.primary,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  avatarText: {
    color: c.onPrimary,
    fontSize: 16,
    fontWeight: '800' as const,
  },
  profileName: {
    color: c.text,
    fontSize: 16,
    fontWeight: '700' as const,
  },
  profileEmail: {
    color: c.textMuted,
    fontSize: 12.5,
  },
  menuCard: {
    backgroundColor: c.bgElevated,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.xl,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  menuRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 13,
    paddingVertical: 13,
  },
  menuIconBox: {
    width: 38,
    height: 38,
    borderRadius: WSS_RADIUS.md,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  menuTitle: {
    color: c.text,
    fontSize: 15,
    fontWeight: '700' as const,
  },
  menuSub: {
    color: c.textMuted,
    fontSize: 12,
    marginTop: 2,
  },
  card: {
    backgroundColor: c.bgElevated,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.xl,
    padding: 16,
    gap: 12,
  },
  sectionTitle: {
    color: c.textDim,
    fontSize: 11,
    fontWeight: '800' as const,
    letterSpacing: 0.9,
  },
  helperText: {
    color: c.textMuted,
    fontSize: 12.5,
    lineHeight: 18,
  },
  divider: {
    height: 1,
    backgroundColor: c.surfaceBorder,
  },
  choiceCard: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 11,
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
  subLabel: {
    color: c.textSoft,
    fontSize: 13.5,
    fontWeight: '600' as const,
  },
  timeoutRow: {
    flexDirection: 'row' as const,
    gap: 8,
  },
  timeoutPill: {
    alignItems: 'center' as const,
    paddingVertical: 9,
    borderRadius: WSS_RADIUS.sm,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
  },
  timeoutPillActive: {
    backgroundColor: c.primary,
    borderColor: c.primaryBright,
  },
  timeoutText: {
    color: c.textMuted,
    fontSize: 12,
    fontWeight: '600' as const,
  },
  timeoutTextActive: {
    color: c.onPrimary,
    fontWeight: '700' as const,
  },
  backdropList: {
    gap: 8,
  },
  backdropRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    borderRadius: WSS_RADIUS.md,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
  },
  backdropRowActive: {
    backgroundColor: c.primary,
    borderColor: c.primaryBright,
  },
  backdropBadge: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  backdropTitle: {
    color: c.text,
    fontSize: 14,
    fontWeight: '700' as const,
  },
  backdropTitleActive: {
    color: c.onPrimary,
  },
  backdropSub: {
    color: c.textMuted,
    fontSize: 11.5,
    marginTop: 1,
  },
  backdropSubActive: {
    color: '#EDE9FE',
  },
  actionRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 12,
    paddingVertical: 8,
  },
  actionText: {
    color: c.textSoft,
    fontSize: 14.5,
    fontWeight: '700' as const,
  },
  linkSubtext: {
    color: '#38BDF8',
    fontSize: 12,
    fontWeight: '600' as const,
    marginTop: 1,
  },
  modalTitle: {
    color: c.text,
    fontSize: 18,
    fontWeight: '800' as const,
  },
});
