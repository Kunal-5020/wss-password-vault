import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, Linking, StatusBar, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOut, FadeOutDown } from 'react-native-reanimated';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardAvoidingView, KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider, SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as LocalAuthentication from 'expo-local-authentication';
import { exportTransferBackup, importTransferBackupBundle } from './src/lib/backup-transfer';
import { parseExternalPasswordExport } from './src/lib/external-import';
import {
  clearAndroidAutofillStore,
  consumePendingAutofillSaves,
  syncVaultToAndroidAutofill,
} from './src/lib/autofill-bridge';
import { applyAndroidFlagSecure } from './src/lib/privacy-screen';
import { clearQuickCopyNotification } from './src/lib/quick-notify';
import type {
  MobileVaultItem,
  MobileVaultItemType,
  VaultSection,
} from './src/lib/mobile-vault-crypto';
import {
  clearAllVaultData,
  clearUnlockedMemoryCache,
  deleteMobileItem,
  deleteVaultSection,
  importMobileItems,
  importVaultSections,
  loadLocalProfile,
  loadMobileItems,
  loadVaultSections,
  moveItemsToSection,
  renameVaultSection,
  saveMobileItem,
  saveVaultSection,
  setupLocalVault,
  unlockDirectSession,
  unlockWithAppPassword,
  unlockWithDeviceSecurity,
  updateAppLockSettings,
  updateLocalDisplayName,
  updateMobileItem,
  type AppLockMode,
  type LocalVaultProfile,
  type MobileVaultSession,
} from './src/lib/mobile-vault-storage';
import { analyzeVaultHealth } from './src/lib/vault-health';
import {
  DEFAULT_VAULT_SETTINGS,
  loadVaultSettings,
  resetVaultSettings,
  saveVaultSettings,
  type VaultSettings,
} from './src/lib/vault-settings';
import { AnimatedBackdrop } from './src/components/AnimatedBackdrop';
import { AnimatedWssLogo } from './src/components/AnimatedWssLogo';
import { GeneratorPopupModal } from './src/components/GeneratorPopupModal';
import { EASE_OUT } from './src/components/Motion';
import { QrScannerModal } from './src/components/QrScannerModal';
import { parseOtpAuthUri } from './src/lib/totp';
import { TransferBackupModals } from './src/components/TransferBackupModals';
import { VaultLoadingOverlay, VaultLoadingScreen } from './src/components/VaultLoadingScreen';
import { triggerHaptic } from './src/components/VaultUI';
import { BottomTabBar, type MainTabKey } from './src/navigation/BottomTabBar';
import { AddSecretSheet } from './src/screens/AddSecretSheet';
import { AuthScreen } from './src/screens/AuthScreen';
import { AuthenticatorScreen } from './src/screens/AuthenticatorScreen';
import { GeneratorScreen } from './src/screens/GeneratorScreen';
import { PinUnlockScreen } from './src/screens/PinUnlockScreen';
import { SecretDetailScreen } from './src/screens/SecretDetailScreen';
import { SecurityScreen } from './src/screens/SecurityScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { VaultHomeScreen } from './src/screens/VaultHomeScreen';
import {
  WSS_RADIUS,
  WssThemeProvider,
  useThemedStyles,
  useWssTheme,
  type WssColorPalette,
} from './src/theme/wss-theme';

function resolveBiometricLabel(
  types: LocalAuthentication.AuthenticationType[],
  enrolledLevel: LocalAuthentication.SecurityLevel,
): string {
  const hasFace = types.includes(LocalAuthentication.AuthenticationType.FACIAL_RECOGNITION);
  const hasFinger = types.includes(LocalAuthentication.AuthenticationType.FINGERPRINT);
  if (hasFinger && hasFace) return 'Fingerprint / Face ID';
  if (hasFace) return 'Face ID';
  if (hasFinger) return 'Fingerprint';
  if (enrolledLevel !== LocalAuthentication.SecurityLevel.NONE) return 'Screen Lock';
  return 'Screen Lock';
}

function VaultRoot() {
  const [settings, setSettings] = useState<VaultSettings>(DEFAULT_VAULT_SETTINGS);
  useEffect(() => {
    loadVaultSettings().then(setSettings).catch(() => undefined);
  }, []);

  return (
    <WssThemeProvider scheme={settings.colorScheme}>
      <VaultShell settings={settings} setSettings={setSettings} />
    </WssThemeProvider>
  );
}

function VaultShell({
  settings,
  setSettings,
}: {
  settings: VaultSettings;
  setSettings: React.Dispatch<React.SetStateAction<VaultSettings>>;
}) {
  const { isDark, colors } = useWssTheme();
  const styles = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const [booting, setBooting] = useState(true);
  const [busyMessage, setBusyMessage] = useState<string | null>(null);
  const [profile, setProfile] = useState<LocalVaultProfile | null>(null);
  const [session, setSession] = useState<MobileVaultSession | null>(null);

  // Onboarding state (name optional — defaults cleanly and editable anytime in Settings)
  const [displayName, setDisplayName] = useState('');
  const [lockMode, setLockMode] = useState<AppLockMode>('NONE');
  const [appPassword, setAppPassword] = useState('');
  const [enableBioWithPw, setEnableBioWithPw] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<MainTabKey>('VAULT');
  const [items, setItems] = useState<MobileVaultItem[]>([]);
  const [sections, setSections] = useState<VaultSection[]>([]);
  const [pinned, setPinned] = useState<MobileVaultItem | null>(null);
  const [selectedItem, setSelectedItem] = useState<MobileVaultItem | null>(null);
  const [editingItem, setEditingItem] = useState<MobileVaultItem | null>(null);
  const [sheetPreset, setSheetPreset] = useState<{
    type?: MobileVaultItemType;
    sectionId?: string;
    title?: string;
    secret?: string;
  }>({});
  const [showAddSheet, setShowAddSheet] = useState(false);
  const [showAuthQrScanner, setShowAuthQrScanner] = useState(false);
  const [transferModal, setTransferModal] = useState<'export' | 'import' | null>(null);
  const [scopedExport, setScopedExport] = useState<{
    title: string;
    items: MobileVaultItem[];
    sections: VaultSection[];
  } | null>(null);
  const [genPopupState, setGenPopupState] = useState<{
    visible: boolean;
    initialCategory: 'DEV' | 'STANDARD';
    onApply?: (secret: string, suggestedTitle?: string) => void;
  }>({ visible: false, initialCategory: 'DEV' });

  const [biometricsAvailable, setBiometricsAvailable] = useState(false);
  const [biometricLabel, setBiometricLabel] = useState('Screen Lock');
  const [copiedMsg, setCopiedMsg] = useState<string | null>(null);
  const [privacyShield, setPrivacyShield] = useState(false);
  const [searchFocusToken, setSearchFocusToken] = useState(0);

  const backgroundAtRef = useRef<number | null>(null);
  const wentToBackgroundRef = useRef(false);
  const biometricAuthInProgressRef = useRef(false);
  const clipboardTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastCopyAtRef = useRef<number | null>(null);
  const pendingShortcutRef = useRef<'search' | '2fa' | 'generator' | null>(null);
  const openImportAfterSetupRef = useRef(false);

  const applyShortcutRoute = useCallback((action: 'search' | '2fa' | 'generator') => {
    if (action === '2fa') {
      setActiveTab('AUTHENTICATOR');
    } else if (action === 'generator') {
      setActiveTab('GENERATOR');
      setGenPopupState({ visible: true, initialCategory: 'DEV' });
    } else {
      setActiveTab('VAULT');
      setSearchFocusToken((n) => n + 1);
    }
  }, []);

  const handleShortcutUrl = useCallback(
    (url: string | null) => {
      if (!url) return;
      const lower = url.toLowerCase();
      let action: 'search' | '2fa' | 'generator' | null = null;
      if (lower.includes('shortcut/2fa')) action = '2fa';
      else if (lower.includes('shortcut/generator')) action = 'generator';
      else if (lower.includes('shortcut/search')) action = 'search';
      if (!action) return;

      if (session) {
        applyShortcutRoute(action);
      } else {
        pendingShortcutRef.current = action;
      }
    },
    [applyShortcutRoute, session],
  );

  useEffect(() => {
    Linking.getInitialURL()
      .then((u) => handleShortcutUrl(u ?? null))
      .catch(() => undefined);
    const sub = Linking.addEventListener('url', ({ url }) => handleShortcutUrl(url));
    return () => sub.remove();
  }, [handleShortcutUrl]);

  useEffect(() => {
    if (!session || !pendingShortcutRef.current) return;
    const action = pendingShortcutRef.current;
    pendingShortcutRef.current = null;
    applyShortcutRoute(action);
  }, [applyShortcutRoute, session]);

  const refresh = useCallback(async (active: MobileVaultSession) => {
    const pending = await consumePendingAutofillSaves();
    if (pending.length > 0) {
      await importMobileItems(active, pending);
    }
    const [loadedItems, loadedSections] = await Promise.all([
      loadMobileItems(active),
      loadVaultSections(active),
    ]);
    setItems(loadedItems);
    setSections(loadedSections);
    setSelectedItem((curr) => (curr ? loadedItems.find((x) => x.id === curr.id) ?? null : null));
  }, []);

  useEffect(() => {
    Promise.all([
      loadVaultSettings(),
      loadLocalProfile(),
      LocalAuthentication.hasHardwareAsync().catch(() => false),
      LocalAuthentication.isEnrolledAsync().catch(() => false),
      LocalAuthentication.supportedAuthenticationTypesAsync().catch(() => []),
      LocalAuthentication.getEnrolledLevelAsync().catch(
        () => LocalAuthentication.SecurityLevel.NONE,
      ),
    ])
      .then(async ([loadedSettings, loadedProfile, hasHw, isEnrolled, authTypes, secLevel]) => {
        let effectiveSettings = loadedSettings;
        let effectiveProfile = loadedProfile;

        // Upgrade legacy v0.1.0 immediate-lock default once so copy-paste app switching stays unlocked cleanly
        if (!loadedSettings.lockPolicyV2Migrated) {
          effectiveSettings = {
            ...loadedSettings,
            autoLockSeconds:
              loadedSettings.autoLockSeconds === 0 ? 120 : loadedSettings.autoLockSeconds,
            lockPolicyV2Migrated: true,
          };
          await saveVaultSettings(effectiveSettings);
          if (loadedProfile && loadedProfile.alwaysLock) {
            effectiveProfile = await updateAppLockSettings({
              lockMode: loadedProfile.lockMode,
              alwaysLock: false,
            }).catch(() => loadedProfile);
          }
        }

        setSettings(effectiveSettings);
        setProfile(effectiveProfile);

        const canUseDeviceAuth =
          (hasHw && isEnrolled) || secLevel !== LocalAuthentication.SecurityLevel.NONE;
        setBiometricsAvailable(canUseDeviceAuth);
        setBiometricLabel(resolveBiometricLabel(authTypes, secLevel));

        // Open directly if user chose No Lock
        if (effectiveProfile && effectiveProfile.lockMode === 'NONE') {
          const direct = await unlockDirectSession();
          setSession(direct);
          await refresh(direct);
        }
      })
      .finally(() => setBooting(false));
  }, [refresh, setSettings]);

  useEffect(() => {
    return () => {
      if (clipboardTimerRef.current) clearTimeout(clipboardTimerRef.current);
    };
  }, []);

  const lockVault = useCallback(async () => {
    clearQuickCopyNotification();
    clearUnlockedMemoryCache();
    const refreshed = await loadLocalProfile();
    setProfile(refreshed);
    setSession(null);
    setItems([]);
    setSections([]);
    setPinned(null);
    setSelectedItem(null);
    setEditingItem(null);
    setShowAddSheet(false);
    setTransferModal(null);
    setScopedExport(null);
    setError(null);
    setActiveTab('VAULT');
  }, []);

  // Privacy Shield + Always Lock / Auto-Lock ONLY when truly backgrounding the app
  // (never when OS biometric prompt or system Share sheet fires transient inactive/active)
  useEffect(() => {
    applyAndroidFlagSecure(settings.flagSecureEnabled ?? true);
  }, [settings.flagSecureEnabled]);

  useEffect(() => {
    if (!session || !profile) return;
    syncVaultToAndroidAutofill(items, {
      enabled: Boolean(settings.autofillEnabled),
      requireAuth: profile.lockMode !== 'NONE',
    }).catch(() => undefined);
  }, [items, profile, session, settings.autofillEnabled]);

  useEffect(() => {
    if (!session || !profile || profile.lockMode === 'NONE') {
      setPrivacyShield(false);
      wentToBackgroundRef.current = false;
      return;
    }
    const sub = AppState.addEventListener('change', (nextState) => {
      if (biometricAuthInProgressRef.current) {
        return;
      }
      if (nextState === 'background') {
        wentToBackgroundRef.current = true;
        setPrivacyShield(true);
        backgroundAtRef.current = Date.now();
      } else if (nextState === 'inactive') {
        setPrivacyShield(true);
      } else if (nextState === 'active') {
        setPrivacyShield(false);
        const actuallyLeftApp = wentToBackgroundRef.current;
        const start = backgroundAtRef.current;
        wentToBackgroundRef.current = false;
        backgroundAtRef.current = null;
        if (!actuallyLeftApp) return;

        if (settings.autoLockSeconds === -1) {
          consumePendingAutofillSaves()
            .then(async (pending) => {
              if (pending.length > 0) {
                await importMobileItems(session, pending);
                setItems(await loadMobileItems(session));
              }
            })
            .catch(() => undefined);
          return;
        }
        if (profile.alwaysLock || settings.autoLockSeconds === 0) {
          lockVault().catch(() => undefined);
          return;
        }
        if (start !== null) {
          const elapsedSec = (Date.now() - start) / 1000;
          const copiedRecently =
            lastCopyAtRef.current !== null && Date.now() - lastCopyAtRef.current < 120_000;
          const threshold = copiedRecently
            ? Math.max(settings.autoLockSeconds, 120)
            : settings.autoLockSeconds;
          if (elapsedSec >= threshold) {
            lockVault().catch(() => undefined);
            return;
          }
        }
        consumePendingAutofillSaves()
          .then(async (pending) => {
            if (pending.length > 0) {
              await importMobileItems(session, pending);
              setItems(await loadMobileItems(session));
            }
          })
          .catch(() => undefined);
      }
    });
    return () => sub.remove();
  }, [lockVault, profile, session, settings.autoLockSeconds]);

  async function updateSettings(patch: Partial<VaultSettings>) {
    const next = { ...settings, ...patch };
    setSettings(next);
    await saveVaultSettings(next);
  }

  async function runBiometricPrompt(promptMessage: string) {
    biometricAuthInProgressRef.current = true;
    try {
      return await LocalAuthentication.authenticateAsync({
        promptMessage,
        cancelLabel: 'Cancel',
      });
    } finally {
      // Keep suppressed briefly so post-prompt AppState 'active' never triggers a false re-lock
      setTimeout(() => {
        biometricAuthInProgressRef.current = false;
        wentToBackgroundRef.current = false;
        backgroundAtRef.current = null;
      }, 900);
    }
  }

  async function handleCompleteOnboarding() {
    setError(null);
    setLoading(true);
    try {
      if (lockMode === 'DEVICE') {
        const auth = await runBiometricPrompt(`Confirm ${biometricLabel} for ZeroKeep`);
        if (!auth.success) {
          setError(`${biometricLabel} confirmation cancelled. Choose a lock option below.`);
          return;
        }
      }

      setBusyMessage(
        lockMode === 'PASSWORD'
          ? 'Securing your App Lock Password...'
          : 'Initializing encrypted vault...',
      );
      const nextSession = await setupLocalVault({
        displayName,
        lockMode,
        appPassword: lockMode === 'PASSWORD' ? appPassword : undefined,
        biometricsEnabled:
          lockMode === 'PASSWORD'
            ? enableBioWithPw && biometricsAvailable
            : lockMode === 'DEVICE',
      });
      setProfile(await loadLocalProfile());
      setSession(nextSession);
      setAppPassword('');
      triggerHaptic('success');
      await refresh(nextSession);
      if (openImportAfterSetupRef.current) {
        openImportAfterSetupRef.current = false;
        setTransferModal('import');
      }
    } catch (err) {
      openImportAfterSetupRef.current = false;
      setError(err instanceof Error ? err.message : 'Could not initialize ZeroKeep.');
    } finally {
      setLoading(false);
      setBusyMessage(null);
    }
  }

  async function handleUnlockWithPassword(pw: string) {
    setError(null);
    setLoading(true);
    setBusyMessage('Verifying App Lock Password...');
    try {
      const unlocked = await unlockWithAppPassword(pw);
      setProfile(await loadLocalProfile());
      setSession(unlocked);
      triggerHaptic('success');
      await refresh(unlocked);
    } catch (err) {
      setProfile(await loadLocalProfile());
      setError(err instanceof Error ? err.message : 'Incorrect password');
    } finally {
      setLoading(false);
      setBusyMessage(null);
    }
  }

  async function handleUnlockWithDevice() {
    setError(null);
    setLoading(true);
    try {
      const auth = await runBiometricPrompt(`Unlock ZeroKeep with ${biometricLabel}`);
      if (!auth.success) {
        if (profile?.lockMode === 'DEVICE') {
          setError(`${biometricLabel} cancelled. Tap below to try again.`);
        }
        return;
      }
      setBusyMessage('Decrypting local vault...');
      const unlocked = await unlockWithDeviceSecurity();
      setProfile(await loadLocalProfile());
      setSession(unlocked);
      triggerHaptic('success');
      await refresh(unlocked);
    } catch (err) {
      Alert.alert('Unlock Unavailable', err instanceof Error ? err.message : 'Unable to unlock.');
    } finally {
      setLoading(false);
      setBusyMessage(null);
    }
  }

  async function verifySensitiveAction(reason: string): Promise<boolean> {
    if (!profile || profile.lockMode === 'NONE') return true;
    if (biometricsAvailable && (profile.lockMode === 'DEVICE' || profile.biometricsEnabled)) {
      const res = await runBiometricPrompt(reason);
      return res.success;
    }
    return true;
  }

  async function copySecret(label: string, val?: string) {
    if (!val) return;
    if (clipboardTimerRef.current) {
      clearTimeout(clipboardTimerRef.current);
      clipboardTimerRef.current = null;
    }

    try {
      await Clipboard.setStringAsync(val);
    } catch {
      Alert.alert('Copy Failed', `Unable to copy ${label} to your clipboard.`);
      return;
    }

    lastCopyAtRef.current = Date.now();
    triggerHaptic('success');
    if (settings.clipboardClearEnabled) {
      setCopiedMsg(`${label} copied • auto-clears in 30s`);
      clipboardTimerRef.current = setTimeout(() => {
        Clipboard.setStringAsync('').catch(() => undefined);
        setCopiedMsg(null);
        clipboardTimerRef.current = null;
      }, 30_000);
    } else {
      setCopiedMsg(`${label} copied to clipboard`);
      clipboardTimerRef.current = setTimeout(() => {
        setCopiedMsg(null);
        clipboardTimerRef.current = null;
      }, 4000);
    }
  }

  const securityIssueCount = useMemo(() => {
    const report = analyzeVaultHealth(items);
    const uniqueIds = new Set([
      ...report.weakItems.map((i) => i.id),
      ...report.reusedItems.map((i) => i.id),
    ]);
    return uniqueIds.size;
  }, [items]);

  if (booting) {
    return (
      <View style={{ flex: 1 }}>
        <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
        <VaultLoadingScreen
          message="Preparing your encrypted vault..."
          backgroundTheme={settings.backgroundTheme}
        />
      </View>
    );
  }

  if (!profile) {
    return (
      <View style={{ flex: 1 }}>
        <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
        <AuthScreen
          backgroundTheme={settings.backgroundTheme}
          displayName={displayName}
          onDisplayNameChange={setDisplayName}
          lockMode={lockMode}
          onLockModeChange={setLockMode}
          appPassword={appPassword}
          onAppPasswordChange={setAppPassword}
          biometricsAvailable={biometricsAvailable}
          biometricLabel={biometricLabel}
          enableBiometricsWithPassword={enableBioWithPw}
          onToggleBiometricsWithPassword={setEnableBioWithPw}
          loading={loading}
          error={error}
          onClearError={() => setError(null)}
          onCompleteSetup={handleCompleteOnboarding}
          onRestoreBackup={() => {
            openImportAfterSetupRef.current = true;
            handleCompleteOnboarding();
          }}
        />
        <VaultLoadingOverlay visible={Boolean(busyMessage)} message={busyMessage ?? ''} />
      </View>
    );
  }

  if (!session) {
    return (
      <View style={{ flex: 1 }}>
        <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
        <PinUnlockScreen
          profile={profile}
          backgroundTheme={settings.backgroundTheme}
          biometricLabel={biometricLabel}
          deviceSecurityAvailable={biometricsAvailable}
          loading={loading}
          error={error}
          onUnlockWithPassword={handleUnlockWithPassword}
          onUnlockWithDevice={handleUnlockWithDevice}
        />
        <VaultLoadingOverlay visible={Boolean(busyMessage)} message={busyMessage ?? ''} />
      </View>
    );
  }

  return (
    <Animated.View
      entering={FadeIn.duration(260).easing(EASE_OUT)}
      exiting={FadeOut.duration(180).easing(EASE_OUT)}
      style={styles.container}
    >
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        <AnimatedBackdrop
          variant={settings.backgroundTheme}
          scrimOpacity={activeTab === 'VAULT' || activeTab === 'SETTINGS' ? 0.24 : 0.20}
        />

        <KeyboardAvoidingView
          behavior="padding"
          enabled={!showAddSheet && transferModal === null && !selectedItem}
          style={styles.tabBody}
        >
          <View style={styles.tabBody}>
            {activeTab === 'VAULT' && (
            <VaultHomeScreen
              session={session}
              items={items}
              sections={sections}
              pinned={pinned}
              onDismissPin={() => setPinned(null)}
              onCopy={copySecret}
              onSelectItem={setSelectedItem}
              onOpenAdd={(opts) => {
                setEditingItem(null);
                setSheetPreset({
                  type: opts?.presetType ?? 'LOGIN',
                  sectionId: opts?.sectionId,
                });
                setShowAddSheet(true);
              }}
              onOpenImport={() => setTransferModal('import')}
              onCreateSection={async (params) => {
                const created = await saveVaultSection(session, params);
                await refresh(session);
                return created;
              }}
              onRenameSection={async (id, name) => {
                await renameVaultSection(session, id, name);
                await refresh(session);
              }}
              onDeleteSection={async (id) => {
                await deleteVaultSection(session, id);
                await refresh(session);
              }}
              onMoveItemsToSection={async (itemIds, targetSectionId) => {
                await moveItemsToSection(session, itemIds, targetSectionId);
                await refresh(session);
              }}
              onLockNow={() => lockVault().catch(() => undefined)}
              onExportSection={(sec, scopedItems, scopedSections) => {
                setScopedExport({
                  title: sec.name,
                  items: scopedItems,
                  sections: scopedSections,
                });
                setTransferModal('export');
              }}
              searchFocusToken={searchFocusToken}
            />
          )}

          {activeTab === 'AUTHENTICATOR' && (
            <AuthenticatorScreen
              items={items}
              onCopy={copySecret}
              onSelectItem={setSelectedItem}
              onAddAuthenticator={() => {
                setEditingItem(null);
                setSheetPreset({ type: 'AUTHENTICATOR', sectionId: undefined });
                setShowAddSheet(true);
              }}
              onScanQr={() => setShowAuthQrScanner(true)}
            />
          )}

          {activeTab === 'GENERATOR' && (
            <GeneratorScreen
              onCopy={copySecret}
              developerSecretsEnabled={settings.developerSecretsEnabled}
              onOpenGeneratorPopup={(initialCategory = 'DEV') =>
                setGenPopupState({ visible: true, initialCategory })
              }
              onSaveToVault={(title, secret) => {
                setEditingItem(null);
                setSheetPreset({ type: 'LOGIN', title, secret });
                setShowAddSheet(true);
              }}
            />
          )}

          {activeTab === 'SECURITY' && (
            <SecurityScreen
              items={items}
              onInspectItem={setSelectedItem}
              onFixItem={(item) => {
                setSelectedItem(null);
                setEditingItem(item);
                setSheetPreset({});
                setShowAddSheet(true);
              }}
            />
          )}

          {activeTab === 'SETTINGS' && (
            <SettingsScreen
              session={session}
              profile={profile}
              settings={settings}
              biometricsAvailable={biometricsAvailable}
              biometricLabel={biometricLabel}
              onUpdateSettings={updateSettings}
              onUpdateProfileName={async (name) => {
                const updatedProfile = await updateLocalDisplayName(name);
                setProfile(updatedProfile);
                setSession((prev) =>
                  prev ? { ...prev, displayName: updatedProfile.displayName } : prev,
                );
              }}
              onUpdateLock={async (params) => {
                setBusyMessage('Updating app lock settings...');
                try {
                  const updated = await updateAppLockSettings(params);
                  setProfile(updated);
                  setSession((prev) =>
                    prev
                      ? { ...prev, lockMode: updated.lockMode, alwaysLock: updated.alwaysLock }
                      : prev,
                  );
                  triggerHaptic('success');
                } finally {
                  setBusyMessage(null);
                }
              }}
              onOpenGeneratorPopup={(initialCategory = 'DEV') =>
                setGenPopupState({ visible: true, initialCategory })
              }
              onVerifySensitiveAction={verifySensitiveAction}
              onOpenExport={() => setTransferModal('export')}
              onOpenImport={() => setTransferModal('import')}
              onLockVault={() => lockVault().catch(() => undefined)}
              onResetAllData={async () => {
                setBusyMessage('Wiping encrypted vault...');
                try {
                  clearQuickCopyNotification();
                  await clearAndroidAutofillStore();
                  await clearAllVaultData();
                  const freshSettings = await resetVaultSettings();
                  setSettings(freshSettings);
                  setDisplayName('');
                  setAppPassword('');
                  setLockMode('NONE');
                  setProfile(null);
                  setSession(null);
                  setItems([]);
                  setSections([]);
                  setPinned(null);
                  setSelectedItem(null);
                  setScopedExport(null);
                  setTransferModal(null);
                  setActiveTab('VAULT');
                } finally {
                  setBusyMessage(null);
                }
              }}
            />
          )}
          </View>

          <BottomTabBar
            active={activeTab}
            securityBadge={securityIssueCount}
            onSelect={setActiveTab}
          />
        </KeyboardAvoidingView>
      </SafeAreaView>

      <SecretDetailScreen
          item={selectedItem}
          sections={sections}
          onClose={() => setSelectedItem(null)}
          onCopy={copySecret}
          onPin={setPinned}
          onEdit={(item) => {
            setSelectedItem(null);
            setEditingItem(item);
            setSheetPreset({});
            setShowAddSheet(true);
          }}
          onDelete={async (id) => {
            await deleteMobileItem(id);
            setItems((prev) => prev.filter((it) => it.id !== id));
            if (pinned?.id === id) setPinned(null);
          }}
        />

        <AddSecretSheet
          visible={showAddSheet}
          editingItem={editingItem}
          presetType={sheetPreset.type}
          presetSectionId={sheetPreset.sectionId}
          presetTitle={sheetPreset.title}
          presetSecret={sheetPreset.secret}
          developerSecretsEnabled={settings.developerSecretsEnabled}
          sections={sections}
          onClose={() => {
            setShowAddSheet(false);
            setEditingItem(null);
            setSheetPreset({});
          }}
          onOpenGeneratorPopup={(onApply) =>
            setGenPopupState({ visible: true, initialCategory: 'DEV', onApply })
          }
          onSave={async (draft, editingId) => {
            if (editingId) {
              await updateMobileItem(session, editingId, draft);
            } else {
              await saveMobileItem(session, draft);
            }
            await refresh(session);
          }}
        />

        <GeneratorPopupModal
          visible={genPopupState.visible}
          initialCategory={genPopupState.initialCategory}
          onClose={() => setGenPopupState((prev) => ({ ...prev, visible: false, onApply: undefined }))}
          onCopy={copySecret}
          onUseSecret={genPopupState.onApply}
          onSaveToVault={
            genPopupState.onApply
              ? undefined
              : (title, secret) => {
                  setEditingItem(null);
                  setSheetPreset({ type: 'LOGIN', title, secret });
                  setShowAddSheet(true);
                }
          }
        />

        <TransferBackupModals
          mode={transferModal}
          itemCount={scopedExport ? scopedExport.items.length : items.length}
          exportTitle={scopedExport?.title}
          onClose={() => {
            setTransferModal(null);
            setScopedExport(null);
          }}
          onGenerateExport={(pass) =>
            exportTransferBackup(
              scopedExport ? scopedExport.items : items,
              pass,
              scopedExport ? scopedExport.sections : sections,
            )
          }
          onImportBackup={async (rawJson, pass) => {
            const restored = await importTransferBackupBundle(rawJson, pass);
            await importVaultSections(session, restored.sections);
            const result = await importMobileItems(session, restored.items);
            await refresh(session);
            return result;
          }}
          onImportExternal={async (rawText, sectionName) => {
            const parsed = parseExternalPasswordExport(rawText);
            let targetSectionId: string | undefined;
            if (sectionName) {
              const existing = sections.find(
                (s) => !s.parentId && s.name.toLowerCase() === sectionName.toLowerCase(),
              );
              if (existing) {
                targetSectionId = existing.id;
              } else {
                const created = await saveVaultSection(session, { name: sectionName });
                targetSectionId = created.id;
              }
            }
            const taggedItems = targetSectionId
              ? parsed.items.map((it) => ({ ...it, sectionId: targetSectionId }))
              : parsed.items;
            const res = await importMobileItems(session, taggedItems);
            await refresh(session);
            return { ...res, formatLabel: parsed.formatLabel };
          }}
        />

        <QrScannerModal
          visible={showAuthQrScanner}
          onClose={() => setShowAuthQrScanner(false)}
          onScanned={(raw) => {
            const parsed = parseOtpAuthUri(raw);
            setEditingItem(null);
            setSheetPreset({
              type: 'AUTHENTICATOR',
              title: parsed.issuer
                ? parsed.accountName
                  ? `${parsed.issuer} (${parsed.accountName})`
                  : parsed.issuer
                : parsed.accountName || '2FA Authenticator',
              secret: parsed.secret || raw.trim(),
            });
            setShowAddSheet(true);
          }}
        />

        <VaultLoadingOverlay visible={Boolean(busyMessage)} message={busyMessage ?? ''} />

      {copiedMsg && (
        <Animated.View
          pointerEvents="none"
          entering={FadeInDown.duration(220).easing(EASE_OUT)}
          exiting={FadeOutDown.duration(160).easing(EASE_OUT)}
          style={[styles.toastBanner, { top: Math.max(insets.top + 10, 46) }]}
        >
          <Ionicons name="checkmark-circle" size={16} color={colors.success} />
          <Text style={styles.toastText}>{copiedMsg}</Text>
        </Animated.View>
      )}

      {privacyShield && (
        <View style={styles.privacyShield}>
          <AnimatedWssLogo size={110} showOrbit={false} />
          <Text style={styles.privacyShieldTitle}>ZeroKeep Protected</Text>
        </View>
      )}
    </Animated.View>
  );
}

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <KeyboardProvider statusBarTranslucent navigationBarTranslucent preserveEdgeToEdge>
          <VaultRoot />
        </KeyboardProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const createStyles = (c: WssColorPalette) => ({
  container: {
    flex: 1,
    backgroundColor: c.bg,
  },
  tabBody: {
    flex: 1,
  },
  toastBanner: {
    position: 'absolute' as const,
    top: 46,
    alignSelf: 'center' as const,
    zIndex: 240,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 7,
    backgroundColor: c.bgElevated,
    borderWidth: 1,
    borderColor: 'rgba(34, 197, 94, 0.45)',
    borderRadius: WSS_RADIUS.pill,
    paddingHorizontal: 14,
    paddingVertical: 8,
    elevation: 24,
  },
  toastText: {
    color: c.textSoft,
    fontSize: 12.5,
    fontWeight: '700' as const,
  },
  privacyShield: {
    position: 'absolute' as const,
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: c.bg,
    zIndex: 250,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 14,
  },
  privacyShieldTitle: {
    color: c.textSoft,
    fontSize: 18,
    fontWeight: '700' as const,
  },
});
