import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, StatusBar, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOut, FadeOutDown } from 'react-native-reanimated';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardAvoidingView, KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as LocalAuthentication from 'expo-local-authentication';
import { exportTransferBackup, importTransferBackupBundle } from './src/lib/backup-transfer';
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
  saveVaultSettings,
  type VaultSettings,
} from './src/lib/vault-settings';
import { AnimatedBackdrop } from './src/components/AnimatedBackdrop';
import { AnimatedWssLogo } from './src/components/AnimatedWssLogo';
import { EASE_OUT } from './src/components/Motion';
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
  }>({});
  const [showAddSheet, setShowAddSheet] = useState(false);
  const [transferModal, setTransferModal] = useState<'export' | 'import' | null>(null);

  const [biometricsAvailable, setBiometricsAvailable] = useState(false);
  const [biometricLabel, setBiometricLabel] = useState('Screen Lock');
  const [copiedMsg, setCopiedMsg] = useState<string | null>(null);
  const [privacyShield, setPrivacyShield] = useState(false);

  const backgroundAtRef = useRef<number | null>(null);
  const wentToBackgroundRef = useRef(false);
  const biometricAuthInProgressRef = useRef(false);
  const clipboardTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refresh = useCallback(async (active: MobileVaultSession) => {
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
        setSettings(loadedSettings);
        setProfile(loadedProfile);

        const canUseDeviceAuth =
          (hasHw && isEnrolled) || secLevel !== LocalAuthentication.SecurityLevel.NONE;
        setBiometricsAvailable(canUseDeviceAuth);
        setBiometricLabel(resolveBiometricLabel(authTypes, secLevel));

        // Open directly if user chose No Lock
        if (loadedProfile && loadedProfile.lockMode === 'NONE') {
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
    setError(null);
    setActiveTab('VAULT');
  }, []);

  // Privacy Shield + Always Lock / Auto-Lock ONLY when truly backgrounding the app
  // (never when OS biometric prompt or system Share sheet fires transient inactive/active)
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

        if (profile.alwaysLock) {
          lockVault().catch(() => undefined);
          return;
        }
        if (settings.autoLockSeconds !== -1 && start !== null) {
          const elapsedSec = (Date.now() - start) / 1000;
          if (elapsedSec >= settings.autoLockSeconds) {
            lockVault().catch(() => undefined);
          }
        }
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
    } catch (err) {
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

  async function copySecret(label: string, val?: string) {
    if (!val) return;
    if (clipboardTimerRef.current) {
      clearTimeout(clipboardTimerRef.current);
      clipboardTimerRef.current = null;
    }

    await Clipboard.setStringAsync(val);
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

        {copiedMsg && (
          <Animated.View
            entering={FadeInDown.duration(220).easing(EASE_OUT)}
            exiting={FadeOutDown.duration(160).easing(EASE_OUT)}
            style={styles.toastBanner}
          >
            <Ionicons name="checkmark-circle" size={16} color={colors.success} />
            <Text style={styles.toastText}>{copiedMsg}</Text>
          </Animated.View>
        )}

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
            />
          )}

          {activeTab === 'GENERATOR' && <GeneratorScreen onCopy={copySecret} />}

          {activeTab === 'SECURITY' && (
            <SecurityScreen items={items} onInspectItem={setSelectedItem} />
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
              onOpenExport={() => setTransferModal('export')}
              onOpenImport={() => setTransferModal('import')}
              onLockVault={() => lockVault().catch(() => undefined)}
              onResetAllData={async () => {
                setBusyMessage('Wiping encrypted vault...');
                try {
                  await clearAllVaultData();
                  setDisplayName('');
                  setAppPassword('');
                  setLockMode('NONE');
                  setProfile(null);
                  setSession(null);
                  setItems([]);
                  setSections([]);
                  setPinned(null);
                  setSelectedItem(null);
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
            if (pinned?.id === id) setPinned(null);
            await refresh(session);
          }}
        />

        <AddSecretSheet
          visible={showAddSheet}
          editingItem={editingItem}
          presetType={sheetPreset.type}
          presetSectionId={sheetPreset.sectionId}
          sections={sections}
          onClose={() => {
            setShowAddSheet(false);
            setEditingItem(null);
            setSheetPreset({});
          }}
          onSave={async (draft, editingId) => {
            if (editingId) {
              await updateMobileItem(session, editingId, draft);
            } else {
              await saveMobileItem(session, draft);
            }
            await refresh(session);
          }}
        />

        <TransferBackupModals
          mode={transferModal}
          itemCount={items.length}
          onClose={() => setTransferModal(null)}
          onGenerateExport={(pass) => exportTransferBackup(items, pass, sections)}
          onImportBackup={async (rawJson, pass) => {
            const restored = await importTransferBackupBundle(rawJson, pass);
            await importVaultSections(session, restored.sections);
            const result = await importMobileItems(session, restored.items);
            await refresh(session);
            return result;
          }}
        />

        <VaultLoadingOverlay visible={Boolean(busyMessage)} message={busyMessage ?? ''} />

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
    zIndex: 180,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 7,
    backgroundColor: c.bgElevated,
    borderWidth: 1,
    borderColor: 'rgba(34, 197, 94, 0.45)',
    borderRadius: WSS_RADIUS.pill,
    paddingHorizontal: 14,
    paddingVertical: 8,
    elevation: 8,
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
