import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, StatusBar, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOut, FadeOutDown } from 'react-native-reanimated';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as LocalAuthentication from 'expo-local-authentication';
import { exportTransferBackup, importTransferBackup } from './src/lib/backup-transfer';
import type { MobileVaultItem } from './src/lib/mobile-vault-crypto';
import {
  clearAllVaultData,
  deleteMobileItem,
  importMobileItems,
  loadLocalProfile,
  loadMobileItems,
  saveMobileItem,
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
import { triggerHaptic } from './src/components/VaultUI';
import { BottomTabBar, type MainTabKey } from './src/navigation/BottomTabBar';
import { AddSecretSheet } from './src/screens/AddSecretSheet';
import { AuthScreen } from './src/screens/AuthScreen';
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
  const [profile, setProfile] = useState<LocalVaultProfile | null>(null);
  const [session, setSession] = useState<MobileVaultSession | null>(null);

  // Onboarding state (no account, just name + optional lock)
  const [displayName, setDisplayName] = useState('');
  const [lockMode, setLockMode] = useState<AppLockMode>('NONE');
  const [appPassword, setAppPassword] = useState('');
  const [enableBioWithPw, setEnableBioWithPw] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<MainTabKey>('VAULT');
  const [items, setItems] = useState<MobileVaultItem[]>([]);
  const [pinned, setPinned] = useState<MobileVaultItem | null>(null);
  const [selectedItem, setSelectedItem] = useState<MobileVaultItem | null>(null);
  const [editingItem, setEditingItem] = useState<MobileVaultItem | null>(null);
  const [showAddSheet, setShowAddSheet] = useState(false);
  const [transferModal, setTransferModal] = useState<'export' | 'import' | null>(null);

  const [biometricsAvailable, setBiometricsAvailable] = useState(false);
  const [copiedMsg, setCopiedMsg] = useState<string | null>(null);
  const [privacyShield, setPrivacyShield] = useState(false);
  const backgroundAtRef = useRef<number | null>(null);

  const refresh = useCallback(async (active: MobileVaultSession) => {
    const loaded = await loadMobileItems(active);
    setItems(loaded);
    setSelectedItem((curr) => (curr ? loaded.find((x) => x.id === curr.id) ?? null : null));
  }, []);

  useEffect(() => {
    Promise.all([
      loadVaultSettings(),
      loadLocalProfile(),
      LocalAuthentication.hasHardwareAsync()
        .then(async (has) => (has ? LocalAuthentication.isEnrolledAsync() : false))
        .catch(() => false),
    ])
      .then(async ([loadedSettings, loadedProfile, bioOk]) => {
        setSettings(loadedSettings);
        setProfile(loadedProfile);
        setBiometricsAvailable(bioOk);

        // Open directly if user chose No Lock
        if (loadedProfile && loadedProfile.lockMode === 'NONE') {
          const direct = await unlockDirectSession();
          setSession(direct);
          await refresh(direct);
        }
      })
      .finally(() => setBooting(false));
  }, [refresh, setSettings]);

  const lockVault = useCallback(async () => {
    const refreshed = await loadLocalProfile();
    setProfile(refreshed);
    setSession(null);
    setItems([]);
    setPinned(null);
    setSelectedItem(null);
    setEditingItem(null);
    setShowAddSheet(false);
    setTransferModal(null);
    setError(null);
    setActiveTab('VAULT');
  }, []);

  // Privacy Shield + Always Lock / Auto-Lock when leaving app
  useEffect(() => {
    if (!session || !profile || profile.lockMode === 'NONE') {
      setPrivacyShield(false);
      return;
    }
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'background' || nextState === 'inactive') {
        setPrivacyShield(true);
        backgroundAtRef.current = Date.now();
      } else if (nextState === 'active') {
        setPrivacyShield(false);
        const start = backgroundAtRef.current;
        backgroundAtRef.current = null;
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

  async function handleCompleteOnboarding() {
    setError(null);
    setLoading(true);
    try {
      if (lockMode === 'DEVICE') {
        const auth = await LocalAuthentication.authenticateAsync({
          promptMessage: 'Confirm Screen Lock / Fingerprint for ZeroKeep',
          cancelLabel: 'Cancel',
        });
        if (!auth.success) {
          setError('Screen lock confirmation cancelled. You can choose No Lock or App Password.');
          return;
        }
      }

      const nextSession = await setupLocalVault({
        displayName,
        lockMode,
        appPassword: lockMode === 'PASSWORD' ? appPassword : undefined,
        biometricsEnabled: lockMode === 'PASSWORD' ? enableBioWithPw && biometricsAvailable : lockMode === 'DEVICE',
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
    }
  }

  async function handleUnlockWithPassword(pw: string) {
    setError(null);
    setLoading(true);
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
    }
  }

  async function handleUnlockWithDevice() {
    setError(null);
    setLoading(true);
    try {
      const auth = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Unlock ZeroKeep',
        cancelLabel: 'Cancel',
      });
      if (!auth.success) {
        if (profile?.lockMode === 'DEVICE') {
          setError('Unlock cancelled. Tap below to verify with your fingerprint or screen lock.');
        }
        return;
      }
      const unlocked = await unlockWithDeviceSecurity();
      setProfile(await loadLocalProfile());
      setSession(unlocked);
      triggerHaptic('success');
      await refresh(unlocked);
    } catch (err) {
      Alert.alert('Unlock Unavailable', err instanceof Error ? err.message : 'Unable to unlock.');
    } finally {
      setLoading(false);
    }
  }

  async function copySecret(label: string, val?: string) {
    if (!val) return;
    await Clipboard.setStringAsync(val);
    triggerHaptic('success');
    if (settings.clipboardClearEnabled) {
      setCopiedMsg(`${label} copied • auto-clears in 30s`);
      setTimeout(() => {
        Clipboard.setStringAsync('').catch(() => undefined);
        setCopiedMsg(null);
      }, 30_000);
    } else {
      setCopiedMsg(`${label} copied to clipboard`);
      setTimeout(() => setCopiedMsg(null), 4000);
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
      <View style={styles.bootScreen}>
        <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
        <AnimatedWssLogo size={108} showOrbit />
      </View>
    );
  }

  if (!profile) {
    return (
      <>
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
          enableBiometricsWithPassword={enableBioWithPw}
          onToggleBiometricsWithPassword={setEnableBioWithPw}
          loading={loading}
          error={error}
          onClearError={() => setError(null)}
          onCompleteSetup={handleCompleteOnboarding}
        />
      </>
    );
  }

  if (!session) {
    return (
      <>
        <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
        <PinUnlockScreen
          profile={profile}
          backgroundTheme={settings.backgroundTheme}
          loading={loading}
          error={error}
          onUnlockWithPassword={handleUnlockWithPassword}
          onUnlockWithDevice={handleUnlockWithDevice}
        />
      </>
    );
  }

  return (
    <Animated.View
      entering={FadeIn.duration(480).easing(EASE_OUT)}
      exiting={FadeOut.duration(360).easing(EASE_OUT)}
      style={{ flex: 1 }}
    >
      <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
      <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
        <AnimatedBackdrop
          variant={settings.backgroundTheme}
          scrimOpacity={activeTab === 'VAULT' || activeTab === 'SETTINGS' ? 0.24 : 0.20}
        />

        {copiedMsg && (
          <Animated.View
            entering={FadeInDown.duration(300).easing(EASE_OUT)}
            exiting={FadeOutDown.duration(220).easing(EASE_OUT)}
            style={styles.toastBanner}
          >
            <Ionicons name="checkmark-circle" size={16} color={colors.success} />
            <Text style={styles.toastText}>{copiedMsg}</Text>
          </Animated.View>
        )}

        <View style={styles.tabBody}>
          {activeTab === 'VAULT' && (
            <VaultHomeScreen
              session={session}
              items={items}
              pinned={pinned}
              onDismissPin={() => setPinned(null)}
              onCopy={copySecret}
              onSelectItem={setSelectedItem}
              onOpenAdd={() => {
                setEditingItem(null);
                setShowAddSheet(true);
              }}
              onOpenImport={() => setTransferModal('import')}
              onLockNow={() => lockVault().catch(() => undefined)}
              onOpenLockSettings={() => setActiveTab('SETTINGS')}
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
              onUpdateSettings={updateSettings}
              onUpdateProfileName={async (name) => {
                const updatedProfile = await updateLocalDisplayName(name);
                setProfile(updatedProfile);
                setSession((prev) => (prev ? { ...prev, displayName: updatedProfile.displayName } : prev));
              }}
              onUpdateLock={async (params) => {
                const updated = await updateAppLockSettings(params);
                setProfile(updated);
                setSession((prev) =>
                  prev
                    ? { ...prev, lockMode: updated.lockMode, alwaysLock: updated.alwaysLock }
                    : prev,
                );
                triggerHaptic('success');
              }}
              onOpenExport={() => setTransferModal('export')}
              onOpenImport={() => setTransferModal('import')}
              onLockVault={() => lockVault().catch(() => undefined)}
              onResetAllData={async () => {
                await clearAllVaultData();
                setDisplayName('');
                setAppPassword('');
                setLockMode('NONE');
                setProfile(null);
                setSession(null);
                setItems([]);
                setPinned(null);
                setSelectedItem(null);
                setActiveTab('VAULT');
              }}
            />
          )}
        </View>

        <BottomTabBar
          active={activeTab}
          securityBadge={securityIssueCount}
          onSelect={setActiveTab}
        />

        <SecretDetailScreen
          item={selectedItem}
          onClose={() => setSelectedItem(null)}
          onCopy={copySecret}
          onPin={setPinned}
          onEdit={(item) => {
            setSelectedItem(null);
            setEditingItem(item);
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
          onClose={() => {
            setShowAddSheet(false);
            setEditingItem(null);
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
          onGenerateExport={(pass) => exportTransferBackup(items, pass)}
          onImportBackup={async (rawJson, pass) => {
            const restored = await importTransferBackup(rawJson, pass);
            const result = await importMobileItems(session, restored);
            await refresh(session);
            return result;
          }}
        />

        {privacyShield && (
          <View style={styles.privacyShield}>
            <AnimatedWssLogo size={110} showOrbit={false} />
            <Text style={styles.privacyShieldTitle}>ZeroKeep Protected</Text>
          </View>
        )}
      </SafeAreaView>
    </Animated.View>
  );
}

export default function App() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <VaultRoot />
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

const createStyles = (c: WssColorPalette) => ({
  bootScreen: {
    flex: 1,
    backgroundColor: c.bg,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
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
    zIndex: 50,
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
    zIndex: 100,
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
