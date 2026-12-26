import React, { useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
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
import {
  PasswordStrengthBar,
  PrimaryGradientButton,
  SegmentedControl,
  triggerHaptic,
  VaultSwitchRow,
  VaultTextField,
} from '../components/VaultUI';

interface SettingsScreenProps {
  session: MobileVaultSession;
  profile: LocalVaultProfile;
  settings: VaultSettings;
  biometricsAvailable: boolean;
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
    hint: 'Smooth violet & emerald silk waves',
    swatch: '#A855F7',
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
    hint: 'Kinetic warm amber & neon beams',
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
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [draftName, setDraftName] = useState(session.displayName);

  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [newLockPw, setNewLockPw] = useState('');
  const [confirmLockPw, setConfirmLockPw] = useState('');
  const [savingLock, setSavingLock] = useState(false);

  const initials = (session.displayName || 'Z').slice(0, 2).toUpperCase();

  async function handleSaveName() {
    if (!draftName.trim()) return;
    await onUpdateProfileName(draftName.trim());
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
      Alert.alert('App Lock Updated', 'ZeroKeep will ask for your password when opening.');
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
      'This permanently deletes all saved passwords, cards, wallets, notes, and your lock from this phone. Export a backup first if you want to keep your data.',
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

  return (
    <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
      <Text style={styles.heading}>Settings</Text>

      {/* Profile Summary Card */}
      <Pressable
        style={styles.profileCard}
        onPress={() => {
          setDraftName(session.displayName);
          setShowProfileModal(true);
        }}
      >
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{initials}</Text>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.profileName}>{session.displayName}</Text>
          <Text style={styles.profileEmail}>Phone-Only Vault • No Account</Text>
          <View style={styles.zkRow}>
            <Ionicons name="cloud-offline" size={13} color={colors.success} />
            <Text style={styles.zkText}>100% Offline • Encrypted on Device</Text>
          </View>
        </View>
        <Ionicons name="pencil-outline" size={18} color={colors.textDim} />
      </Pressable>

      {/* App Lock Controls */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>APP LOCK &amp; ACCESS</Text>
        <Text style={styles.helperText}>
          Lock ZeroKeep with a password/screen lock, or choose No Lock to open directly.
        </Text>

        <SegmentedControl<AppLockMode>
          value={profile.lockMode}
          onChange={handleLockModePick}
          options={
            biometricsAvailable
              ? [
                  { value: 'PASSWORD', label: 'Password', icon: 'keypad-outline' },
                  { value: 'DEVICE', label: 'Screen Lock', icon: 'finger-print-outline' },
                  { value: 'NONE', label: 'No Lock', icon: 'lock-open-outline' },
                ]
              : [
                  { value: 'PASSWORD', label: 'Password', icon: 'keypad-outline' },
                  { value: 'NONE', label: 'No Lock', icon: 'lock-open-outline' },
                ]
          }
        />

        {profile.lockMode === 'PASSWORD' && (
          <Pressable style={styles.actionRow} onPress={() => setShowPasswordModal(true)}>
            <Ionicons name="key-outline" size={18} color={colors.primaryBright} />
            <Text style={styles.actionText}>Change App Lock Password / PIN</Text>
            <Ionicons name="chevron-forward" size={17} color={colors.textDim} />
          </Pressable>
        )}

        {profile.lockMode === 'PASSWORD' && biometricsAvailable && (
          <>
            <View style={styles.divider} />
            <VaultSwitchRow
              icon="finger-print-outline"
              title="Unlock with Fingerprint / Face ID"
              subtitle="Use phone biometrics alongside your password"
              value={profile.biometricsEnabled}
              onValueChange={(next) =>
                onUpdateLock({ lockMode: 'PASSWORD', biometricsEnabled: next }).catch(() => undefined)
              }
            />
          </>
        )}

        {profile.lockMode !== 'NONE' && (
          <>
            <View style={styles.divider} />
            <VaultSwitchRow
              icon="shield-checkmark-outline"
              title="Always Lock When Leaving App"
              subtitle="Require unlock immediately whenever reopened"
              value={profile.alwaysLock}
              onValueChange={(next) =>
                onUpdateLock({ lockMode: profile.lockMode, alwaysLock: next }).catch(() => undefined)
              }
            />

            {!profile.alwaysLock && (
              <View style={{ gap: 8 }}>
                <Text style={styles.subLabel}>Auto-Lock Timeout</Text>
                <View style={styles.timeoutRow}>
                  {TIMEOUT_OPTIONS.map((opt) => {
                    const active = settings.autoLockSeconds === opt.value;
                    return (
                      <Pressable
                        key={opt.label}
                        style={[styles.timeoutPill, active && styles.timeoutPillActive]}
                        onPress={() => {
                          triggerHaptic('light');
                          onUpdateSettings({ autoLockSeconds: opt.value });
                        }}
                      >
                        <Text style={[styles.timeoutText, active && styles.timeoutTextActive]}>
                          {opt.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            )}

            <View style={styles.divider} />
            <Pressable
              style={styles.actionRow}
              onPress={() => {
                triggerHaptic('light');
                onLockVault();
              }}
            >
              <Ionicons name="lock-closed-outline" size={18} color={colors.primaryBright} />
              <Text style={styles.actionText}>Lock ZeroKeep Now</Text>
              <Ionicons name="chevron-forward" size={17} color={colors.textDim} />
            </Pressable>
          </>
        )}
      </View>

      {/* Export & Import for Device Switching */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>MOVE TO ANOTHER PHONE (EXPORT / IMPORT)</Text>
        <Text style={styles.helperText}>
          No server holds your data. Export a password-protected backup when moving phones.
        </Text>

        <Pressable
          style={styles.actionRow}
          onPress={() => {
            triggerHaptic('light');
            onOpenExport();
          }}
        >
          <Ionicons name="share-outline" size={18} color={colors.primaryBright} />
          <Text style={styles.actionText}>Export Encrypted Backup</Text>
          <Ionicons name="chevron-forward" size={17} color={colors.textDim} />
        </Pressable>

        <View style={styles.divider} />

        <Pressable
          style={styles.actionRow}
          onPress={() => {
            triggerHaptic('light');
            onOpenImport();
          }}
        >
          <Ionicons name="cloud-download-outline" size={18} color={colors.primaryBright} />
          <Text style={styles.actionText}>Import Backup from Another Phone</Text>
          <Ionicons name="chevron-forward" size={17} color={colors.textDim} />
        </Pressable>
      </View>

      {/* Appearance & Motion */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>APPEARANCE &amp; MOTION</Text>

        <View style={{ gap: 8 }}>
          <Text style={styles.subLabel}>Color Theme</Text>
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

        <View style={styles.divider} />

        <View style={{ gap: 8 }}>
          <Text style={styles.subLabel}>Animated Background</Text>
          <View style={styles.backdropList}>
            {BACKDROP_OPTIONS.map((opt) => {
              const active = settings.backgroundTheme === opt.value;
              return (
                <Pressable
                  key={opt.value}
                  style={[styles.backdropRow, active && styles.backdropRowActive]}
                  onPress={() => {
                    triggerHaptic('light');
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
                </Pressable>
              );
            })}
          </View>
        </View>
      </View>

      {/* Clipboard & Privacy */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>PRIVACY &amp; CLIPBOARD</Text>

        <VaultSwitchRow
          icon="clipboard-outline"
          title="Clipboard Auto-Clear (30s)"
          subtitle="Wipe copied passwords automatically after 30 seconds"
          value={settings.clipboardClearEnabled}
          onValueChange={(next) => onUpdateSettings({ clipboardClearEnabled: next })}
        />

        <View style={styles.divider} />

        <Pressable
          style={styles.actionRow}
          onPress={() =>
            Alert.alert(
              'ZeroKeep Privacy & Data Safety',
              'ZeroKeep runs 100% offline with zero servers, zero accounts, zero analytics, and zero background network requests. Every secret stays encrypted inside Android Keystore / iOS Keychain on your phone.',
            )
          }
        >
          <Ionicons name="document-text-outline" size={18} color={colors.textSoft} />
          <Text style={styles.actionText}>Privacy Policy &amp; Offline Guarantee</Text>
          <Ionicons name="chevron-forward" size={16} color={colors.textDim} />
        </Pressable>
      </View>

      {/* Clear Everything / Reset */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>RESET VAULT</Text>
        <Pressable style={styles.actionRow} onPress={confirmResetAll}>
          <Ionicons name="trash-outline" size={18} color={colors.danger} />
          <Text style={[styles.actionText, { color: colors.danger }]}>
            Delete All Passwords &amp; Reset App
          </Text>
          <Ionicons name="chevron-forward" size={17} color={colors.danger} />
        </Pressable>
      </View>

      {/* Edit Name Modal */}
      <Modal
        visible={showProfileModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowProfileModal(false)}
      >
        <View style={styles.modalBg}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Edit Your Name</Text>
            <VaultTextField
              label="Display Name"
              icon="person-outline"
              placeholder="Your Name"
              value={draftName}
              onChangeText={setDraftName}
              autoCapitalize="words"
            />
            <PrimaryGradientButton label="Save Name" onPress={handleSaveName} />
            <Pressable style={styles.cancelBtn} onPress={() => setShowProfileModal(false)}>
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Set/Change App Lock Password Modal */}
      <Modal
        visible={showPasswordModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowPasswordModal(false)}
      >
        <View style={styles.modalBg}>
          <View style={styles.modalCard}>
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
            />
            {newLockPw.length > 0 && <PasswordStrengthBar password={newLockPw} />}
            <VaultTextField
              label="Confirm Password / PIN"
              icon="lock-closed-outline"
              placeholder="Re-enter password"
              value={confirmLockPw}
              onChangeText={setConfirmLockPw}
              secureTextEntry
            />
            <PrimaryGradientButton
              label="Enable App Lock"
              icon="shield-checkmark-outline"
              loading={savingLock}
              onPress={handleSaveLockPassword}
            />
            <Pressable style={styles.cancelBtn} onPress={() => setShowPasswordModal(false)}>
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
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
  zkRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 5,
    marginTop: 2,
  },
  zkText: {
    color: c.successText,
    fontSize: 11.5,
    fontWeight: '600' as const,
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
    fontSize: 12,
    lineHeight: 17,
  },
  divider: {
    height: 1,
    backgroundColor: c.surfaceBorder,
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
    flex: 1,
    alignItems: 'center' as const,
    paddingVertical: 8,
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
    gap: 10,
    paddingVertical: 6,
  },
  actionText: {
    flex: 1,
    color: c.textSoft,
    fontSize: 14,
    fontWeight: '600' as const,
  },
  modalBg: {
    flex: 1,
    backgroundColor: c.modalBackdrop,
    justifyContent: 'center' as const,
    padding: 20,
  },
  modalCard: {
    backgroundColor: c.bgElevated,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.xl,
    padding: 20,
    gap: 12,
  },
  modalTitle: {
    color: c.text,
    fontSize: 18,
    fontWeight: '800' as const,
  },
  cancelBtn: {
    alignItems: 'center' as const,
    paddingVertical: 8,
  },
  cancelText: {
    color: c.textMuted,
    fontSize: 13.5,
    fontWeight: '600' as const,
  },
});
