import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Alert, AppState, StatusBar, StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeInDown, FadeOut, FadeOutDown } from 'react-native-reanimated';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Clipboard from 'expo-clipboard';
import * as LocalAuthentication from 'expo-local-authentication';
import {
  deriveMobileMasterKeys,
  type MobileVaultItem,
} from './src/lib/mobile-vault-crypto';
import {
  clearBiometricSession,
  clearLocalVault,
  clearMpinAndRememberedSession,
  cloudAuth,
  deleteCloudAccount,
  deleteMobileItem,
  exportEncryptedBackup,
  loadMobileItems,
  loadRememberedProfile,
  rotateLocalMasterPassword,
  saveBiometricSession,
  saveMobileItem,
  saveMpinSession,
  saveRememberedProfile,
  sendAnonymousTelemetry,
  submitSuggestion,
  syncCloudVault,
  unlockWithBiometricSession,
  unlockWithMpin,
  updateCloudProfile,
  updateMobileItem,
  updateRememberedProfileFlags,
  verifyOrInitLocalCanary,
  type MobileStorageMode,
  type MobileVaultSession,
  type RememberedVaultProfile,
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
  const [rememberedProfile, setRememberedProfile] = useState<RememberedVaultProfile | null>(null);
  const [forceFullAuth, setForceFullAuth] = useState(false);

  const [session, setSession] = useState<MobileVaultSession | null>(null);
  const [sessionAuthHash, setSessionAuthHash] = useState<string | null>(null);
  const [mode, setMode] = useState<MobileStorageMode>('LOCAL_ONLY');
  const [authAction, setAuthAction] = useState<'login' | 'register'>('register');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<MainTabKey>('VAULT');
  const [items, setItems] = useState<MobileVaultItem[]>([]);
  const [pinned, setPinned] = useState<MobileVaultItem | null>(null);
  const [selectedItem, setSelectedItem] = useState<MobileVaultItem | null>(null);
  const [editingItem, setEditingItem] = useState<MobileVaultItem | null>(null);
  const [showAddSheet, setShowAddSheet] = useState(false);

  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [showMpinModal, setShowMpinModal] = useState(false);
  const [copiedMsg, setCopiedMsg] = useState<string | null>(null);
  const [privacyShield, setPrivacyShield] = useState(false);
  const backgroundAtRef = useRef<number | null>(null);

  useEffect(() => {
    Promise.all([
      loadVaultSettings(),
      loadRememberedProfile(),
      LocalAuthentication.hasHardwareAsync()
        .then(async (has) => (has ? LocalAuthentication.isEnrolledAsync() : false))
        .catch(() => false),
    ])
      .then(([loadedSettings, remembered, bioOk]) => {
        setSettings(loadedSettings);
        setRememberedProfile(remembered);
        setBiometricAvailable(bioOk);
      })
      .finally(() => setBooting(false));
  }, [setSettings]);

  const lockVault = useCallback(async () => {
    const refreshedRemembered = await loadRememberedProfile();
    setRememberedProfile(refreshedRemembered);
    setForceFullAuth(false);
    setSession(null);
    setSessionAuthHash(null);
    setItems([]);
    setPinned(null);
    setSelectedItem(null);
    setEditingItem(null);
    setShowAddSheet(false);
    setShowMpinModal(false);
    setActiveTab('VAULT');
  }, []);

  // Privacy Shield + Auto-Lock on background per User Settings
  useEffect(() => {
    if (!session) {
      setPrivacyShield(false);
      return;
    }
    const sub = AppState.addEventListener('change', (nextState) => {
      if (nextState === 'background' || nextState === 'inactive') {
        setPrivacyShield(true);
        backgroundAtRef.current = Date.now();
      } else if (nextState === 'active') {
        setPrivacyShield(false);
        if (settings.autoLockSeconds !== -1 && backgroundAtRef.current !== null) {
          const elapsedSec = (Date.now() - backgroundAtRef.current) / 1000;
          backgroundAtRef.current = null;
          if (elapsedSec >= settings.autoLockSeconds) {
            lockVault().catch(() => undefined);
          }
        } else {
          backgroundAtRef.current = null;
        }
      }
    });
    return () => sub.remove();
  }, [lockVault, session, settings.autoLockSeconds]);

  const refresh = useCallback(
    async (
      active: MobileVaultSession,
      analyticsEnabled = settings.analyticsEnabled,
      skipRemoteSync = false,
    ) => {
      const loaded = await loadMobileItems(active, analyticsEnabled, skipRemoteSync);
      setItems(loaded);
      setSelectedItem((curr) => (curr ? loaded.find((x) => x.id === curr.id) ?? null : null));
    },
    [settings.analyticsEnabled],
  );

  async function updateSettings(patch: Partial<VaultSettings>) {
    const next = { ...settings, ...patch };
    setSettings(next);
    await saveVaultSettings(next);
  }

  async function enterUnlockedSession(
    nextSession: MobileVaultSession,
    authHash: string | null,
    currentSettings: VaultSettings,
    promptMpinAfter: boolean,
  ) {
    triggerHaptic('success');
    setSessionAuthHash(authHash);
    setSession(nextSession);
    setActiveTab('VAULT');
    setError(null);

    // Load local encrypted cache at 0ms network latency so UI unlocks immediately
    await refresh(nextSession, currentSettings.analyticsEnabled, true);

    if (promptMpinAfter) {
      setTimeout(() => setShowMpinModal(true), 520);
    }

    // Fire telemetry & cloud delta sync asynchronously in background
    sendAnonymousTelemetry(nextSession.mode, 'APP_OPEN', currentSettings.analyticsEnabled).catch(
      () => undefined,
    );
    if (nextSession.mode === 'CLOUD_SYNC') {
      syncCloudVault(nextSession, currentSettings.analyticsEnabled)
        .then(async () => {
          await refresh(nextSession, currentSettings.analyticsEnabled, true);
          await saveVaultSettings({
            ...currentSettings,
            lastSyncedAt: new Date().toISOString(),
          });
          setSettings((prev) => ({ ...prev, lastSyncedAt: new Date().toISOString() }));
        })
        .catch(() => undefined);
    }
  }

  async function handleUnlockWithMpin(mpin: string) {
    setError(null);
    setLoading(true);
    try {
      await new Promise((resolve) => setTimeout(resolve, 20));
      const unlocked = await unlockWithMpin(mpin);
      const currentSettings = await loadVaultSettings();
      setSettings(currentSettings);
      setMode(unlocked.session.mode);
      await enterUnlockedSession(unlocked.session, unlocked.authHash ?? null, currentSettings, false);
    } catch (err) {
      const refreshed = await loadRememberedProfile();
      setRememberedProfile(refreshed);
      if (!refreshed) setForceFullAuth(true);
      setError(err instanceof Error ? err.message : 'Incorrect mPIN');
    } finally {
      setLoading(false);
    }
  }

  async function handleBiometricQuickUnlock() {
    setError(null);
    setLoading(true);
    try {
      const bio = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Unlock WSS Zero-Knowledge Vault',
        cancelLabel: 'Use mPIN',
      });
      if (!bio.success) {
        Alert.alert(
          'Fingerprint Cancelled',
          'Fingerprint did not complete. Enter your 4-digit mPIN or Master Password instead.',
        );
        return;
      }
      const unlocked = await unlockWithBiometricSession();
      const currentSettings = await loadVaultSettings();
      setSettings(currentSettings);
      setMode(unlocked.session.mode);
      await enterUnlockedSession(unlocked.session, unlocked.authHash ?? null, currentSettings, false);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Fingerprint unlock unavailable';
      Alert.alert('Fingerprint Unavailable', msg);
    } finally {
      setLoading(false);
    }
  }

  async function handleUnlock() {
    const profileEmail = email.trim();
    if (!profileEmail || !password) {
      setError('Enter your Email Address and Master Password.');
      return;
    }

    setError(null);
    setLoading(true);
    try {
      const currentSettings = await loadVaultSettings();
      setSettings(currentSettings);

      await new Promise((resolve) => setTimeout(resolve, 20));

      const { encryptionKey, authHash } = await deriveMobileMasterKeys(
        profileEmail,
        password,
        10_000,
        mode === 'LOCAL_ONLY',
      );
      await verifyOrInitLocalCanary(profileEmail, encryptionKey);

      let nextSession: MobileVaultSession = {
        email: profileEmail,
        displayName: displayName.trim() || undefined,
        mode,
        encryptionKey,
      };
      if (mode === 'CLOUD_SYNC') {
        let res: { vaultToken: string; displayName?: string };
        try {
          res = await cloudAuth(
            authAction,
            profileEmail,
            authHash,
            displayName.trim() || undefined,
            mode,
          );
        } catch (cloudErr) {
          const msg = cloudErr instanceof Error ? cloudErr.message : '';
          if (authAction === 'register' && msg.toLowerCase().includes('already exists')) {
            res = await cloudAuth('login', profileEmail, authHash, undefined, mode);
          } else {
            throw cloudErr;
          }
        }
        nextSession = {
          ...nextSession,
          displayName: res.displayName ?? nextSession.displayName,
          vaultToken: res.vaultToken,
        };
      }

      const existingRemembered = await loadRememberedProfile();
      const sameAccount =
        existingRemembered &&
        existingRemembered.email.toLowerCase() === profileEmail.toLowerCase();
      const shouldOfferMpin = !sameAccount || !existingRemembered?.mpinEnabled;

      await saveRememberedProfile({
        email: nextSession.email,
        displayName: nextSession.displayName,
        mode: nextSession.mode,
        mpinEnabled: sameAccount ? Boolean(existingRemembered?.mpinEnabled) : false,
        biometricsEnabled: currentSettings.biometricsEnabled,
        failedAttempts: 0,
      });
      setRememberedProfile(await loadRememberedProfile());

      if (currentSettings.biometricsEnabled) {
        await saveBiometricSession(nextSession, authHash || undefined).catch(() => undefined);
      }

      await enterUnlockedSession(
        nextSession,
        authHash || null,
        currentSettings,
        shouldOfferMpin,
      );
    } catch (err) {
      console.error('[WSS Vault] Unlock failed:', err);
      setError(err instanceof Error ? err.message : 'Unable to unlock vault');
    } finally {
      setLoading(false);
    }
  }

  async function handleCompleteMpinSetup(mpin: string, enableBio: boolean) {
    if (!session) return;
    let bioConfirmed = false;
    if (enableBio) {
      try {
        const bio = await LocalAuthentication.authenticateAsync({
          promptMessage: 'Confirm Fingerprint / Screen Lock',
          cancelLabel: 'Skip Fingerprint',
        });
        bioConfirmed = bio.success;
        if (bioConfirmed) {
          await saveBiometricSession(session, sessionAuthHash ?? undefined);
        } else {
          Alert.alert(
            'Fingerprint Skipped',
            'Fingerprint could not be verified, so only your 4-digit Quick mPIN was enabled.',
          );
        }
      } catch {
        await clearBiometricSession();
        Alert.alert(
          'Fingerprint Unavailable',
          'Could not enable fingerprint on this phone right now. Your 4-digit Quick mPIN is active.',
        );
      }
    } else {
      await clearBiometricSession();
    }

    await saveMpinSession(mpin, session, sessionAuthHash ?? undefined, bioConfirmed);
    await updateSettings({
      biometricsPrompted: true,
      biometricsEnabled: bioConfirmed,
    });
    setRememberedProfile(await loadRememberedProfile());
    setShowMpinModal(false);
    triggerHaptic('success');
  }

  async function handleDismissMpinSetup() {
    await updateSettings({ biometricsPrompted: true });
    setShowMpinModal(false);
  }

  async function handleToggleBiometricsFromSettings(enabled: boolean) {
    if (!enabled) {
      await clearBiometricSession();
      await updateSettings({ biometricsEnabled: false, biometricsPrompted: true });
      await updateRememberedProfileFlags({ biometricsEnabled: false });
      setRememberedProfile(await loadRememberedProfile());
      return;
    }
    if (!biometricAvailable) {
      Alert.alert(
        'Biometrics Unavailable',
        'Set up a fingerprint, Face ID, or device screen lock in your phone settings first.',
      );
      return;
    }
    try {
      const res = await LocalAuthentication.authenticateAsync({
        promptMessage: 'Confirm Fingerprint / Screen Lock',
        cancelLabel: 'Cancel',
      });
      if (res.success && session) {
        await saveBiometricSession(session, sessionAuthHash ?? undefined);
        await updateSettings({ biometricsEnabled: true, biometricsPrompted: true });
        await updateRememberedProfileFlags({ biometricsEnabled: true });
        setRememberedProfile(await loadRememberedProfile());
        triggerHaptic('success');
      } else {
        Alert.alert(
          'Fingerprint Cancelled',
          'Fingerprint verification did not complete. You can keep using your 4-digit mPIN or try again anytime.',
        );
      }
    } catch {
      Alert.alert(
        'Fingerprint Unavailable',
        'Could not complete biometric setup on this phone. Please use your 4-digit Quick mPIN.',
      );
    }
  }

  async function handleSwitchMode(target: MobileStorageMode) {
    if (!session || session.mode === target) return;
    if (target === 'LOCAL_ONLY') {
      const nextSession: MobileVaultSession = { ...session, mode: 'LOCAL_ONLY' };
      setMode('LOCAL_ONLY');
      setSession(nextSession);
      await updateRememberedProfileFlags({ mode: 'LOCAL_ONLY' });
      if (session.vaultToken) {
        await updateCloudProfile(session.vaultToken, { preferredMode: 'LOCAL_ONLY' }).catch(
          () => undefined,
        );
      }
      await refresh(nextSession);
      return;
    }

    if (!sessionAuthHash) {
      Alert.alert(
        'Master Password Required',
        'Please lock and sign in once with your Master Password to authenticate Encrypted Cloud sync.',
      );
      return;
    }
    try {
      let token = session.vaultToken;
      let serverName = session.displayName;
      if (!token) {
        try {
          const loginRes = await cloudAuth('login', session.email, sessionAuthHash);
          token = loginRes.vaultToken;
          serverName = loginRes.displayName ?? serverName;
        } catch {
          const regRes = await cloudAuth(
            'register',
            session.email,
            sessionAuthHash,
            session.displayName,
            'CLOUD_SYNC',
          );
          token = regRes.vaultToken;
        }
      }
      const nextSession: MobileVaultSession = {
        ...session,
        displayName: serverName,
        mode: 'CLOUD_SYNC',
        vaultToken: token,
      };
      setMode('CLOUD_SYNC');
      setSession(nextSession);
      await updateRememberedProfileFlags({ mode: 'CLOUD_SYNC' });
      await syncCloudVault(nextSession, settings.analyticsEnabled);
      await updateSettings({ lastSyncedAt: new Date().toISOString() });
      await refresh(nextSession);
      if (settings.biometricsEnabled) {
        await saveBiometricSession(nextSession, sessionAuthHash).catch(() => undefined);
      }
      triggerHaptic('success');
    } catch (err) {
      Alert.alert(
        'Cloud Sync Unavailable',
        err instanceof Error ? err.message : 'Could not connect to Encrypted Cloud.',
      );
    }
  }

  async function handleSignOut() {
    await clearMpinAndRememberedSession();
    await updateSettings({ biometricsEnabled: false });
    setRememberedProfile(null);
    setForceFullAuth(true);
    setEmail('');
    setPassword('');
    await lockVault();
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

  if (!session) {
    if (rememberedProfile?.mpinEnabled && !forceFullAuth) {
      return (
        <>
          <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
          <PinUnlockScreen
            profile={rememberedProfile}
            backgroundTheme={settings.backgroundTheme}
            loading={loading}
            error={error}
            onSubmitPin={handleUnlockWithMpin}
            onBiometricUnlock={handleBiometricQuickUnlock}
            onUseMasterPassword={() => {
              setError(null);
              setEmail(rememberedProfile.email);
              setAuthAction('login');
              setMode(rememberedProfile.mode);
              setForceFullAuth(true);
            }}
          />
        </>
      );
    }

    return (
      <>
        <StatusBar barStyle={isDark ? 'light-content' : 'dark-content'} />
        <AuthScreen
          mode={mode}
          onModeChange={setMode}
          backgroundTheme={settings.backgroundTheme}
          authAction={authAction}
          onAuthActionChange={setAuthAction}
          displayName={displayName}
          onDisplayNameChange={setDisplayName}
          email={email}
          onEmailChange={setEmail}
          password={password}
          onPasswordChange={setPassword}
          canUseBiometricUnlock={settings.biometricsEnabled}
          onBiometricUnlock={handleBiometricQuickUnlock}
          loading={loading}
          error={error}
          onClearError={() => setError(null)}
          onUnlock={handleUnlock}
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
              showMpinModal={showMpinModal}
              biometricAvailable={biometricAvailable}
              initialBiometrics={settings.biometricsEnabled}
              onCompleteMpinSetup={handleCompleteMpinSetup}
              onDismissMpinSetup={handleDismissMpinSetup}
              onCopy={copySecret}
              onSelectItem={setSelectedItem}
              onOpenAdd={() => {
                setEditingItem(null);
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
              settings={settings}
              mpinEnabled={Boolean(rememberedProfile?.mpinEnabled)}
              onUpdateSettings={updateSettings}
              onUpdateProfileName={async (name) => {
                const updated = { ...session, displayName: name };
                setSession(updated);
                await updateRememberedProfileFlags({ displayName: name });
                if (session.vaultToken) {
                  await updateCloudProfile(session.vaultToken, { displayName: name }).catch(
                    () => undefined,
                  );
                }
              }}
              onOpenMpinSetup={() => {
                setActiveTab('VAULT');
                setTimeout(() => setShowMpinModal(true), 200);
              }}
              onRotateMasterPassword={async (newPw) => {
                const nextSession = await rotateLocalMasterPassword(session, newPw);
                setSession(nextSession);
                if (settings.biometricsEnabled) {
                  await saveBiometricSession(nextSession, sessionAuthHash ?? undefined).catch(
                    () => undefined,
                  );
                }
                await refresh(nextSession);
              }}
              onToggleBiometrics={handleToggleBiometricsFromSettings}
              onSwitchMode={handleSwitchMode}
              onSyncNow={async () => {
                await syncCloudVault(session, settings.analyticsEnabled);
                await updateSettings({ lastSyncedAt: new Date().toISOString() });
                await refresh(session);
                triggerHaptic('success');
              }}
              onExportEncrypted={async () => {
                const json = await exportEncryptedBackup(session);
                await copySecret('Encrypted Backup JSON', json);
              }}
              onLockVault={() => {
                lockVault().catch(() => undefined);
              }}
              onSignOut={handleSignOut}
              onSubmitSuggestion={(msg) => submitSuggestion(session.mode, msg, session.email)}
              onDeleteAccount={async () => {
                if (session.mode === 'CLOUD_SYNC') {
                  await deleteCloudAccount(session);
                } else {
                  await clearLocalVault(session.email);
                }
                await clearMpinAndRememberedSession();
                setRememberedProfile(null);
                await lockVault();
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
            await deleteMobileItem(session, id);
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
              await updateMobileItem(session, editingId, draft, settings.analyticsEnabled);
            } else {
              await saveMobileItem(session, draft, settings.analyticsEnabled);
            }
            await refresh(session);
          }}
        />

        {privacyShield && (
          <View style={styles.privacyShield}>
            <AnimatedWssLogo size={110} showOrbit={false} />
            <Text style={styles.privacyShieldTitle}>WSS Vault Protected</Text>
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
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 8,
    marginHorizontal: 18,
    marginTop: 6,
    marginBottom: 4,
    backgroundColor: c.successMuted,
    borderWidth: 1,
    borderColor: 'rgba(34, 197, 94, 0.35)',
    borderRadius: WSS_RADIUS.sm,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  toastText: {
    color: c.successText,
    fontSize: 12.5,
    fontWeight: '600' as const,
  },
  privacyShield: {
    position: 'absolute' as const,
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: c.bg,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 16,
    zIndex: 99,
  },
  privacyShieldTitle: {
    color: c.textSoft,
    fontSize: 16,
    fontWeight: '700' as const,
    letterSpacing: 0.5,
  },
});
