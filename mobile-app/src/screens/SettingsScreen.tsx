import React, { useState } from 'react';
import {
  Alert,
  Linking,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { MobileStorageMode, MobileVaultSession } from '../lib/mobile-vault-storage';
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
  settings: VaultSettings;
  mpinEnabled: boolean;
  onUpdateSettings: (patch: Partial<VaultSettings>) => Promise<void>;
  onUpdateProfileName: (name: string) => Promise<void>;
  onOpenMpinSetup: () => void;
  onRotateMasterPassword: (newPassword: string) => Promise<void>;
  onToggleBiometrics: (enabled: boolean) => Promise<void>;
  onSwitchMode: (target: MobileStorageMode) => Promise<void>;
  onSyncNow: () => Promise<void>;
  onExportEncrypted: () => Promise<void>;
  onLockVault: () => void;
  onSignOut: () => Promise<void>;
  onDeleteAccount: () => Promise<void>;
  onSubmitSuggestion: (message: string) => Promise<void>;
}

const TIMEOUT_OPTIONS: Array<{ label: string; value: AutoLockTimeout }> = [
  { label: 'Immediate', value: 0 },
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
  settings,
  mpinEnabled,
  onUpdateSettings,
  onUpdateProfileName,
  onOpenMpinSetup,
  onRotateMasterPassword,
  onToggleBiometrics,
  onSwitchMode,
  onSyncNow,
  onExportEncrypted,
  onLockVault,
  onSignOut,
  onDeleteAccount,
  onSubmitSuggestion,
}: SettingsScreenProps) {
  const { colors } = useWssTheme();
  const styles = useThemedStyles(createStyles);
  const [syncing, setSyncing] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [draftName, setDraftName] = useState(session.displayName ?? '');

  const [showRotateModal, setShowRotateModal] = useState(false);
  const [newMasterPw, setNewMasterPw] = useState('');
  const [confirmMasterPw, setConfirmMasterPw] = useState('');
  const [rotating, setRotating] = useState(false);

  const [showSuggestionModal, setShowSuggestionModal] = useState(false);
  const [suggestionText, setSuggestionText] = useState('');
  const [sendingSuggestion, setSendingSuggestion] = useState(false);

  const initials = (session.displayName || session.email).slice(0, 2).toUpperCase();

  async function handleSyncPress() {
    if (syncing) return;
    setSyncing(true);
    try {
      await onSyncNow();
    } finally {
      setSyncing(false);
    }
  }

  async function handleSaveName() {
    if (!draftName.trim()) return;
    await onUpdateProfileName(draftName.trim());
    triggerHaptic('success');
    setShowProfileModal(false);
  }

  async function handleRotateSubmit() {
    if (newMasterPw.length < 8) {
      Alert.alert('Password Too Short', 'New Master Password must be at least 8 characters.');
      return;
    }
    if (newMasterPw !== confirmMasterPw) {
      Alert.alert('Mismatch', 'Master passwords do not match.');
      return;
    }
    setRotating(true);
    try {
      await onRotateMasterPassword(newMasterPw);
      setNewMasterPw('');
      setConfirmMasterPw('');
      setShowRotateModal(false);
      triggerHaptic('success');
      Alert.alert('Vault Re-Encrypted', 'All secrets have been re-encrypted with your new Master Password.');
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Unable to rotate Master Password.');
    } finally {
      setRotating(false);
    }
  }

  async function handleSuggestionSubmit() {
    if (suggestionText.trim().length < 3) {
      Alert.alert('Too Short', 'Please write at least a few words for your suggestion.');
      return;
    }
    setSendingSuggestion(true);
    try {
      await onSubmitSuggestion(suggestionText.trim());
      setSuggestionText('');
      setShowSuggestionModal(false);
      triggerHaptic('success');
      Alert.alert('Thank You!', 'Your suggestion has been saved to our database.');
    } catch (err) {
      Alert.alert(
        'Could Not Send',
        err instanceof Error ? err.message : 'Unable to reach server right now.',
      );
    } finally {
      setSendingSuggestion(false);
    }
  }

  function confirmDestructive() {
    const isCloud = session.mode === 'CLOUD_SYNC';
    Alert.alert(
      isCloud ? 'Delete Cloud Account?' : 'Clear Local Vault?',
      isCloud
        ? 'This permanently deletes your encrypted cloud account and removes all local vault data from this phone.'
        : 'This permanently erases all encrypted vault items stored on this device.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: isCloud ? 'Delete Account' : 'Clear Vault',
          style: 'destructive',
          onPress: onDeleteAccount,
        },
      ],
    );
  }

  return (
    <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
      <Text style={styles.heading}>Settings</Text>

      {/* Profile Header Card */}
      <Pressable
        style={styles.profileCard}
        onPress={() => {
          setDraftName(session.displayName ?? '');
          setShowProfileModal(true);
        }}
      >
        <View style={styles.avatar}>
          <Text style={styles.avatarText}>{initials}</Text>
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={styles.profileName} numberOfLines={1}>
            {session.displayName || 'Vault Owner'}
          </Text>
          <Text style={styles.profileEmail} numberOfLines={1}>
            {session.email}
          </Text>
          <View style={styles.zkRow}>
            <Ionicons name="shield-checkmark" size={13} color={colors.success} />
            <Text style={styles.zkText}>Zero-Knowledge Active</Text>
          </View>
        </View>
        <Ionicons name="create-outline" size={18} color={colors.primaryBright} />
      </Pressable>

      {/* Storage Mode Switcher */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>STORAGE MODE</Text>
        <SegmentedControl<MobileStorageMode>
          value={session.mode}
          onChange={(next) => {
            if (next === session.mode) return;
            onSwitchMode(next);
          }}
          options={[
            { value: 'LOCAL_ONLY', label: 'Phone Only', icon: 'phone-portrait-outline' },
            { value: 'CLOUD_SYNC', label: 'Encrypted Cloud', icon: 'cloud-outline' },
          ]}
        />
        <Text style={styles.helperText}>
          {session.mode === 'LOCAL_ONLY'
            ? 'All secrets remain strictly on this phone. Switch to Cloud anytime to sync.'
            : 'Ciphertext blobs sync across devices. You can switch back to Phone Only anytime.'}
        </Text>
      </View>

      {/* Appearance: Color Mode + Moving Animated Backgrounds */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>APPEARANCE & MOTION</Text>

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
        <Text style={styles.helperText}>
          Background glow is balanced behind frosted cards so every secret stays readable.
        </Text>
      </View>

      {/* Security Controls */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>SECURITY & PRIVACY</Text>

        <VaultSwitchRow
          icon="finger-print-outline"
          title="Fingerprint / Biometric Unlock"
          subtitle="Unlock using Fingerprint or Face ID on the mPIN screen"
          value={settings.biometricsEnabled}
          onValueChange={onToggleBiometrics}
        />

        <View style={styles.divider} />

        <Pressable style={styles.actionRow} onPress={onOpenMpinSetup}>
          <Ionicons name="keypad-outline" size={18} color={colors.primaryBright} />
          <Text style={styles.actionText}>
            {mpinEnabled ? 'Change 4-Digit Quick mPIN' : 'Set 4-Digit Quick mPIN'}
          </Text>
          <Ionicons name="chevron-forward" size={17} color={colors.textDim} />
        </Pressable>

        <View style={styles.divider} />

        <Pressable style={styles.actionRow} onPress={() => setShowRotateModal(true)}>
          <Ionicons name="key-outline" size={18} color={colors.primaryBright} />
          <Text style={styles.actionText}>Change Master Password</Text>
          <Ionicons name="chevron-forward" size={17} color={colors.textDim} />
        </Pressable>

        <View style={styles.divider} />

        <View style={{ gap: 8 }}>
          <Text style={styles.subLabel}>Auto-Lock on Background</Text>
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

        <View style={styles.divider} />

        <VaultSwitchRow
          icon="clipboard-outline"
          title="Clipboard Auto-Clear (30s)"
          subtitle="Wipe copied passwords automatically after 30 seconds"
          value={settings.clipboardClearEnabled}
          onValueChange={(next) => onUpdateSettings({ clipboardClearEnabled: next })}
        />

        <View style={styles.divider} />

        <VaultSwitchRow
          icon="analytics-outline"
          title="Anonymous Usage Diagnostics"
          subtitle="Never logs passwords, titles, or email (Play Store opt-out)"
          value={settings.analyticsEnabled}
          onValueChange={(next) => onUpdateSettings({ analyticsEnabled: next })}
        />
      </View>

      {/* Sync & Encrypted Backup */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>SYNC & BACKUP</Text>
        {session.mode === 'CLOUD_SYNC' && (
          <View style={{ gap: 8 }}>
            <PrimaryGradientButton
              label="Sync Now"
              icon="sync-outline"
              loading={syncing}
              onPress={handleSyncPress}
            />
            <Text style={styles.syncMeta}>
              Last synced:{' '}
              {settings.lastSyncedAt
                ? new Date(settings.lastSyncedAt).toLocaleString()
                : 'Ready to sync'}
            </Text>
          </View>
        )}

        <Pressable
          style={styles.actionRow}
          onPress={() => {
            triggerHaptic('light');
            onExportEncrypted();
          }}
        >
          <Ionicons name="download-outline" size={18} color={colors.primaryBright} />
          <Text style={styles.actionText}>Copy Encrypted Backup JSON</Text>
          <Ionicons name="chevron-forward" size={17} color={colors.textDim} />
        </Pressable>

        <Pressable
          style={styles.actionRow}
          onPress={() => {
            triggerHaptic('light');
            setShowSuggestionModal(true);
          }}
        >
          <Ionicons name="chatbubble-ellipses-outline" size={18} color={colors.primaryBright} />
          <Text style={styles.actionText}>Send Suggestion / Feature Idea</Text>
          <Ionicons name="chevron-forward" size={17} color={colors.textDim} />
        </Pressable>

        <Pressable
          style={styles.actionRow}
          onPress={() =>
            Linking.openURL('https://websocialstudio.com/privacy').catch(() =>
              Alert.alert(
                'Privacy & Data Safety',
                'WSS Vault derives encryption keys locally on your device. Only ciphertext blobs leave your phone when Encrypted Cloud Sync is enabled.',
              ),
            )
          }
        >
          <Ionicons name="document-text-outline" size={18} color={colors.textSoft} />
          <Text style={styles.actionText}>Privacy Policy & Data Safety</Text>
          <Ionicons name="open-outline" size={16} color={colors.textDim} />
        </Pressable>
      </View>

      {/* Session & Danger Zone */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>SESSION & DANGER ZONE</Text>

        <Pressable
          style={styles.actionRow}
          onPress={() => {
            triggerHaptic('light');
            onLockVault();
          }}
        >
          <Ionicons name="lock-closed-outline" size={18} color={colors.textSoft} />
          <Text style={styles.actionText}>
            {mpinEnabled ? 'Lock Vault (Keep mPIN Active)' : 'Lock Vault Now'}
          </Text>
          <Ionicons name="chevron-forward" size={17} color={colors.textDim} />
        </Pressable>

        <Pressable
          style={styles.actionRow}
          onPress={() =>
            Alert.alert(
              'Sign Out?',
              'Removes your quick mPIN & fingerprint shortcut from this screen. Your encrypted vault data stays safe.',
              [
                { text: 'Cancel', style: 'cancel' },
                { text: 'Sign Out', style: 'destructive', onPress: () => onSignOut() },
              ],
            )
          }
        >
          <Ionicons name="log-out-outline" size={18} color={colors.warning} />
          <Text style={[styles.actionText, { color: colors.warning }]}>
            Sign Out & Forget Quick mPIN
          </Text>
          <Ionicons name="chevron-forward" size={17} color={colors.warning} />
        </Pressable>

        <Pressable style={styles.actionRow} onPress={confirmDestructive}>
          <Ionicons name="trash-outline" size={18} color={colors.danger} />
          <Text style={[styles.actionText, { color: colors.danger }]}>
            {session.mode === 'CLOUD_SYNC' ? 'Delete Cloud Account & Data' : 'Clear Local Vault'}
          </Text>
          <Ionicons name="chevron-forward" size={17} color={colors.danger} />
        </Pressable>
      </View>

      {/* Edit Display Name Modal */}
      <Modal
        visible={showProfileModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowProfileModal(false)}
      >
        <View style={styles.modalBg}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Edit Profile Name</Text>
            <VaultTextField
              label="Display Name"
              icon="person-outline"
              placeholder="Your Name"
              value={draftName}
              onChangeText={setDraftName}
              autoCapitalize="words"
            />
            <PrimaryGradientButton label="Save Profile" onPress={handleSaveName} />
            <Pressable style={styles.cancelBtn} onPress={() => setShowProfileModal(false)}>
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Rotate Master Password Modal */}
      <Modal
        visible={showRotateModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowRotateModal(false)}
      >
        <View style={styles.modalBg}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Change Master Password</Text>
            <Text style={styles.helperText}>
              Re-encrypts all vault items on-device with a newly derived 256-bit key.
            </Text>
            <VaultTextField
              label="New Master Password"
              icon="lock-closed-outline"
              placeholder="Minimum 8 characters"
              value={newMasterPw}
              onChangeText={setNewMasterPw}
              secureTextEntry
            />
            <PasswordStrengthBar password={newMasterPw} />
            <VaultTextField
              label="Confirm Master Password"
              icon="lock-closed-outline"
              placeholder="Re-enter password"
              value={confirmMasterPw}
              onChangeText={setConfirmMasterPw}
              secureTextEntry
            />
            <PrimaryGradientButton
              label="Re-Encrypt Vault"
              loading={rotating}
              onPress={handleRotateSubmit}
            />
            <Pressable style={styles.cancelBtn} onPress={() => setShowRotateModal(false)}>
              <Text style={styles.cancelText}>Cancel</Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      {/* Suggestion Modal */}
      <Modal
        visible={showSuggestionModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowSuggestionModal(false)}
      >
        <View style={styles.modalBg}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Send Suggestion</Text>
            <Text style={styles.helperText}>
              Tell us what features, security tools, or UI improvements you want next.
            </Text>
            <VaultTextField
              label="Your Suggestion"
              icon="chatbubble-outline"
              placeholder="e.g. Add autofill templates or hardware key support..."
              value={suggestionText}
              onChangeText={setSuggestionText}
              multiline
              autoCapitalize="sentences"
            />
            <PrimaryGradientButton
              label="Submit Suggestion"
              icon="send-outline"
              loading={sendingSuggestion}
              onPress={handleSuggestionSubmit}
            />
            <Pressable style={styles.cancelBtn} onPress={() => setShowSuggestionModal(false)}>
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
    fontSize: 15.5,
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
  syncMeta: {
    color: c.textMuted,
    fontSize: 12,
    textAlign: 'center' as const,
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
