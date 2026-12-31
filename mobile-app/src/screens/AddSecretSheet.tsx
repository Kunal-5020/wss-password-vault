import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  BackHandler,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, {
  cancelAnimation,
  Extrapolation,
  FadeInDown,
  interpolate,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import {
  KeyboardAvoidingView,
  useKeyboardState,
} from 'react-native-keyboard-controller';
import { scheduleOnRN } from 'react-native-worklets';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import {
  generateMobileStrongPassword,
  type CustomFieldKind,
  type CustomVaultField,
  type MobileVaultItem,
  type MobileVaultItemType,
  type VaultSection,
} from '../lib/mobile-vault-crypto';
import { parseDotEnvLines } from '../lib/env-bundle';
import { parseOtpAuthUri } from '../lib/totp';
import { WSS_RADIUS, useThemedStyles, useWssTheme, type WssColorPalette } from '../theme/wss-theme';
import { EASE_OUT, PressableScale, projectVelocity, rubberbandClamp } from '../components/Motion';
import { QrScannerModal } from '../components/QrScannerModal';
import { getPrimarySecret, ITEM_META } from '../components/SecretCard';
import {
  IconButton,
  PasswordStrengthBar,
  PrimaryGradientButton,
  SecondaryButton,
  triggerHaptic,
  VaultTextField,
} from '../components/VaultUI';
import { getSectionPathLabel } from './VaultHomeScreen';

const FIELD_TEMPLATES: Array<{
  label: string;
  kind: CustomFieldKind;
  icon: keyof typeof Ionicons.glyphMap;
}> = [
  { label: 'Account No.', kind: 'ACCOUNT', icon: 'business-outline' },
  { label: 'NetBanking Pass', kind: 'SECRET', icon: 'key-outline' },
  { label: 'Card Number', kind: 'CARD', icon: 'card-outline' },
  { label: 'PIN', kind: 'PIN', icon: 'keypad-outline' },
  { label: '2FA Key', kind: 'TOTP', icon: 'timer-outline' },
  { label: 'SESSION_SECRET', kind: 'SECRET', icon: 'code-slash-outline' },
  { label: 'Custom Field', kind: 'TEXT', icon: 'add-circle-outline' },
];

function deriveSmartTitle(
  type: MobileVaultItemType,
  explicitTitle: string,
  username: string,
  secretValue: string,
  extraNote: string,
  websiteUrl = '',
): string {
  const clean = explicitTitle.trim();
  if (clean) return clean;

  if (type === 'LOGIN') {
    const rawUrl = websiteUrl.trim();
    if (rawUrl) {
      const host = rawUrl.replace(/^https?:\/\//i, '').replace(/^www\./i, '').split('/')[0];
      if (host) return host;
    }
    const u = username.trim();
    if (u.includes('@')) {
      const domain = u.split('@')[1]?.split('.')[0];
      if (domain) return domain.charAt(0).toUpperCase() + domain.slice(1);
    }
    if (u) return u;
    return 'Login';
  }
  if (type === 'AUTHENTICATOR') {
    return username.trim() || '2FA Authenticator';
  }
  if (type === 'CARD') {
    const digits = secretValue.replace(/\s+/g, '');
    return digits.length >= 4 ? `Card •••• ${digits.slice(-4)}` : 'Payment Card';
  }
  if (type === 'WALLET') {
    return username.trim() ? `Wallet ${username.trim().slice(0, 8)}...` : 'Crypto Wallet';
  }
  const firstLine = extraNote.trim().split('\n')[0]?.slice(0, 28);
  return firstLine || 'Private Note';
}

interface AddSecretSheetProps {
  visible: boolean;
  editingItem?: MobileVaultItem | null;
  presetType?: MobileVaultItemType;
  presetSectionId?: string;
  presetTitle?: string;
  presetSecret?: string;
  developerSecretsEnabled?: boolean;
  sections: VaultSection[];
  onClose: () => void;
  onOpenGeneratorPopup?: (onApply: (secret: string, suggestedTitle?: string) => void) => void;
  onSave: (
    draft: Omit<MobileVaultItem, 'id' | 'updatedAt'>,
    editingId?: string,
  ) => Promise<void>;
}

/**
 * Progressive entry sheet powered by `react-native-keyboard-controller`
 * (`KeyboardAvoidingView` + `KeyboardAwareScrollView`) for identical frame-synced
 * keyboard avoidance across Android 10–15 (adjustResize + edge-to-edge) and iOS.
 */
export function AddSecretSheet({
  visible,
  editingItem = null,
  presetType = 'LOGIN',
  presetSectionId,
  presetTitle,
  presetSecret,
  developerSecretsEnabled = true,
  sections,
  onClose,
  onOpenGeneratorPopup,
  onSave,
}: AddSecretSheetProps) {
  const { isDark, colors } = useWssTheme();
  const styles = useThemedStyles(createStyles);
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  const keyboardVisible = useKeyboardState((s) => s.isVisible);
  const { height: windowHeight } = useWindowDimensions();
  const defaultSheetHeight = Math.max(420, Math.round(windowHeight * 0.85));

  const [rendered, setRendered] = useState(visible);
  const [newType, setNewType] = useState<MobileVaultItemType>('LOGIN');
  const [title, setTitle] = useState('');
  const [accountTag, setAccountTag] = useState('');
  const [sectionId, setSectionId] = useState<string | undefined>(undefined);
  const [showSectionPicker, setShowSectionPicker] = useState(false);
  const [showMoreOptions, setShowMoreOptions] = useState(false);
  const [showQrScanner, setShowQrScanner] = useState(false);

  const [username, setUsername] = useState('');
  const [websiteUrl, setWebsiteUrl] = useState('');
  const [secretValue, setSecretValue] = useState('');
  const [cvv, setCvv] = useState('');
  const [totpSecret, setTotpSecret] = useState('');
  const [extraNote, setExtraNote] = useState('');
  const [customFields, setCustomFields] = useState<CustomVaultField[]>([]);
  const [showEnvImporter, setShowEnvImporter] = useState(false);
  const [envPasteDraft, setEnvPasteDraft] = useState('');
  const [saving, setSaving] = useState(false);

  const translateY = useSharedValue(defaultSheetHeight);
  const contextY = useSharedValue(0);
  const measuredSheetHeight = useSharedValue(defaultSheetHeight);

  useEffect(() => {
    if (visible) {
      cancelAnimation(translateY);
      setRendered(true);
      setShowSectionPicker(false);
      setShowQrScanner(false);
      if (reduced) {
        translateY.set(0);
      } else {
        translateY.set(defaultSheetHeight);
        translateY.set(
          withSpring(0, { duration: 420, dampingRatio: 0.94, reduceMotion: ReduceMotion.System }),
        );
      }

      if (editingItem) {
        setNewType(editingItem.type);
        setTitle(editingItem.title);
        setAccountTag(editingItem.accountTag ?? '');
        setSectionId(editingItem.sectionId);
        setUsername(
          editingItem.type === 'CARD'
            ? editingItem.expiry ?? ''
            : editingItem.type === 'WALLET'
              ? editingItem.walletAddress ?? ''
              : editingItem.username ?? '',
        );
        setSecretValue(
          editingItem.type === 'NOTE'
            ? ''
            : editingItem.type === 'AUTHENTICATOR'
              ? editingItem.totpSecret ?? ''
              : editingItem.type === 'CARD'
                ? editingItem.cardNumber ?? ''
                : editingItem.type === 'WALLET'
                  ? editingItem.seedPhrase ?? ''
                  : editingItem.password ?? '',
        );
        setCvv(editingItem.cvv ?? '');
        setTotpSecret(editingItem.totpSecret ?? '');
        setWebsiteUrl(editingItem.websiteUrl ?? '');
        setExtraNote(editingItem.notes ?? '');
        setCustomFields(editingItem.customFields ? [...editingItem.customFields] : []);
        setShowEnvImporter(false);
        setEnvPasteDraft('');
        setShowMoreOptions(
          Boolean(
            editingItem.notes ||
              editingItem.sectionId ||
              editingItem.accountTag ||
              editingItem.totpSecret ||
              editingItem.walletAddress ||
              (editingItem.customFields && editingItem.customFields.length > 0),
          ),
        );
      } else {
        setNewType(presetType);
        setTitle(presetTitle ?? '');
        setAccountTag('');
        setSectionId(presetSectionId);
        setUsername('');
        setSecretValue(presetSecret ?? '');
        setCvv('');
        setTotpSecret('');
        setWebsiteUrl('');
        setExtraNote('');
        setCustomFields([]);
        setShowEnvImporter(false);
        setEnvPasteDraft('');
        setShowMoreOptions(false);
      }
      return;
    }

    if (!rendered) return;
    if (reduced) {
      setRendered(false);
      return;
    }
    translateY.set(
      withTiming(defaultSheetHeight, { duration: 220, easing: EASE_OUT }, (finished) => {
        if (finished) scheduleOnRN(setRendered, false);
      }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingItem, presetSectionId, presetSecret, presetTitle, presetType, reduced, visible]);

  function dismissSmooth() {
    if (saving || showQrScanner) return;
    if (reduced) {
      onClose();
      return;
    }
    translateY.set(
      withTiming(measuredSheetHeight.get(), { duration: 220, easing: EASE_OUT }, (finished) => {
        if (finished) scheduleOnRN(onClose);
      }),
    );
  }

  useEffect(() => {
    if (!visible) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (showQrScanner) return false;
      dismissSmooth();
      return true;
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible, saving, showQrScanner]);

  const panGesture = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetY([-10, 10])
        .onStart(() => {
          cancelAnimation(translateY);
          contextY.set(translateY.get());
        })
        .onUpdate((e) => {
          const next = contextY.get() + e.translationY;
          const h = Math.max(320, measuredSheetHeight.get());
          translateY.set(next >= 0 ? next : rubberbandClamp(next, h));
        })
        .onEnd((e) => {
          const h = Math.max(320, measuredSheetHeight.get());
          const projected = translateY.get() + projectVelocity(e.velocityY);
          if (projected > h * 0.34) {
            translateY.set(
              withSpring(
                h,
                {
                  duration: 360,
                  dampingRatio: 1,
                  velocity: e.velocityY,
                  overshootClamping: true,
                },
                (finished) => {
                  if (finished) scheduleOnRN(onClose);
                },
              ),
            );
          } else {
            translateY.set(
              withSpring(0, { duration: 380, dampingRatio: 0.86, velocity: e.velocityY }),
            );
            scheduleOnRN(Haptics.impactAsync, Haptics.ImpactFeedbackStyle.Light);
          }
        }),
    [contextY, measuredSheetHeight, onClose, translateY],
  );

  const sheetAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.get() }],
  }));

  const backdropAnimatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(
      translateY.get(),
      [0, Math.max(320, measuredSheetHeight.get())],
      [1, 0],
      Extrapolation.CLAMP,
    ),
  }));

  function handleQrScanned(rawData: string) {
    const parsed = parseOtpAuthUri(rawData);
    if (parsed.secret) {
      setSecretValue(parsed.secret);
    } else {
      setSecretValue(rawData.trim());
    }
    if (parsed.issuer && !title.trim()) {
      setTitle(
        parsed.accountName ? `${parsed.issuer} (${parsed.accountName})` : parsed.issuer,
      );
    } else if (parsed.accountName && !title.trim()) {
      setTitle(parsed.accountName);
    }
    if (parsed.accountName && !username.trim()) {
      setUsername(parsed.accountName);
    }
  }

  function addExtraField(label: string, kind: CustomFieldKind) {
    triggerHaptic('light');
    setCustomFields((prev) => [
      ...prev,
      {
        id: `cf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        label,
        value: '',
        kind,
      },
    ]);
  }

  function updateExtraField(id: string, patch: Partial<CustomVaultField>) {
    setCustomFields((prev) => prev.map((f) => (f.id === id ? { ...f, ...patch } : f)));
  }

  function removeExtraField(id: string) {
    triggerHaptic('light');
    setCustomFields((prev) => prev.filter((f) => f.id !== id));
  }

  function applyProjectEnvStarter() {
    triggerHaptic('light');
    setShowMoreOptions(true);
    if (!title.trim()) setTitle('Project .env');
    setCustomFields((prev) => {
      const existing = new Set(prev.map((f) => f.label.toUpperCase()));
      const additions: CustomVaultField[] = [];
      const defaults: Array<{ label: string; kind: CustomFieldKind }> = [
        { label: 'SESSION_SECRET', kind: 'SECRET' },
        { label: 'API_KEY', kind: 'SECRET' },
        { label: 'DATABASE_URL', kind: 'URL' },
      ];
      defaults.forEach((d, idx) => {
        if (!existing.has(d.label)) {
          additions.push({
            id: `cf-env-${Date.now()}-${idx}`,
            label: d.label,
            value: d.kind === 'SECRET' ? generateMobileStrongPassword(32) : '',
            kind: d.kind,
          });
        }
      });
      return [...prev, ...additions];
    });
  }

  function importDotEnvDraft() {
    const parsed = parseDotEnvLines(envPasteDraft);
    if (parsed.length === 0) return;
    triggerHaptic('success');
    const mapped: CustomVaultField[] = parsed.map((entry, idx) => ({
      id: `cf-imp-${Date.now()}-${idx}`,
      label: entry.key,
      value: entry.value,
      kind: /url|uri|host|endpoint/i.test(entry.key) ? 'URL' : 'SECRET',
    }));
    setCustomFields((prev) => [...prev, ...mapped]);
    setEnvPasteDraft('');
    setShowEnvImporter(false);
  }

  const canSave =
    newType === 'NOTE'
      ? Boolean(title.trim() || extraNote.trim() || customFields.some((f) => f.value.trim()))
      : Boolean(
          title.trim() ||
            username.trim() ||
            websiteUrl.trim() ||
            secretValue.trim() ||
            customFields.some((f) => f.value.trim()),
        );

  async function handleSubmit() {
    if (!canSave || saving) return;
    setSaving(true);
    try {
      const cleanedFields = customFields
        .map((f) => ({ ...f, label: f.label.trim() || 'Field', value: f.value }))
        .filter((f) => f.value.trim().length > 0);

      const resolvedTitle = deriveSmartTitle(
        newType,
        title,
        username,
        secretValue,
        extraNote,
        websiteUrl,
      );

      const prevHistory = editingItem?.history ?? [];
      const prevSecret = editingItem ? getPrimarySecret(editingItem) : undefined;
      const nextVersion = editingItem ? editingItem.version + 1 : 1;
      const nextHistory =
        secretValue && secretValue !== prevSecret
          ? [
              ...prevHistory,
              {
                version: nextVersion,
                updatedAt: new Date().toISOString(),
                secret: secretValue,
              },
            ]
          : prevHistory;

      await onSave(
        {
          version: nextVersion,
          type: newType,
          title: resolvedTitle,
          category:
            newType === 'CARD'
              ? 'Finance'
              : newType === 'WALLET'
                ? 'Crypto'
                : newType === 'AUTHENTICATOR'
                  ? '2FA'
                  : 'Work',
          accountTag: accountTag.trim() || undefined,
          sectionId,
          issuer: newType === 'AUTHENTICATOR' ? resolvedTitle : undefined,
          ...(newType === 'LOGIN'
            ? {
                username: username.trim() || undefined,
                password: secretValue || undefined,
                totpSecret: totpSecret.trim() || undefined,
                websiteUrl: websiteUrl.trim() || undefined,
              }
            : {}),
          ...(newType === 'AUTHENTICATOR'
            ? {
                username: username.trim() || undefined,
                totpSecret: parseOtpAuthUri(secretValue).secret || undefined,
              }
            : {}),
          ...(newType === 'CARD'
            ? {
                cardNumber: secretValue || undefined,
                expiry: username.trim() || undefined,
                cvv: cvv.trim() || undefined,
              }
            : {}),
          ...(newType === 'WALLET'
            ? { walletAddress: username.trim() || undefined, seedPhrase: secretValue || undefined }
            : {}),
          notes: extraNote.trim() || undefined,
          customFields: cleanedFields.length > 0 ? cleanedFields : undefined,
          history: nextHistory,
        },
        editingItem?.id,
      );
      triggerHaptic('success');
      onClose();
    } catch (err) {
      Alert.alert('Save Failed', err instanceof Error ? err.message : 'Unable to save entry.');
    } finally {
      setSaving(false);
    }
  }

  if (!rendered) return null;

  const currentSectionLabel = getSectionPathLabel(sectionId, sections) ?? 'Root (No Section)';

  return (
    <View style={styles.overlayRoot}>
      <Animated.View style={[styles.backdropDim, backdropAnimatedStyle]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={dismissSmooth} />
      </Animated.View>

      <KeyboardAvoidingView
        behavior="padding"
        style={[styles.modalBackdropWrap, { paddingTop: insets.top + 8 }]}
        pointerEvents="box-none"
      >
        <Animated.View
          onLayout={(e) => {
            const h = Math.round(e.nativeEvent.layout.height);
            if (h > 0) measuredSheetHeight.set(h);
          }}
          style={[
            styles.sheet,
            {
              maxHeight: keyboardVisible ? '98%' : '88%',
              backgroundColor: isDark ? '#110E1D' : '#FFFFFF',
              paddingBottom: keyboardVisible ? 12 : Math.max(20, insets.bottom + 12),
            },
            sheetAnimatedStyle,
          ]}
        >
          <GestureDetector gesture={panGesture}>
            <View style={styles.dragZone}>
              <View style={styles.sheetHandle} />
            </View>
          </GestureDetector>
          <View style={styles.sheetHeader}>
            <Text style={styles.sheetTitle}>
              {editingItem ? 'Edit Entry' : 'Quick Add'}
            </Text>
            <IconButton
              icon="close"
              size={20}
              color={colors.textMuted}
              accessibilityLabel="Close secret editor"
              onPress={dismissSmooth}
            />
          </View>

          <ScrollView
            contentContainerStyle={{ gap: 12, paddingBottom: 8 }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {/* Type Switcher */}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterRow}
            >
              {(['LOGIN', 'AUTHENTICATOR', 'CARD', 'WALLET', 'NOTE'] as MobileVaultItemType[]).map(
                (t) => {
                  const active = newType === t;
                  return (
                    <PressableScale
                      key={t}
                      hitSlop={6}
                      accessibilityLabel={`Select ${ITEM_META[t].label}`}
                      onPress={() => {
                        triggerHaptic('selection');
                        setNewType(t);
                      }}
                      style={[styles.filterPill, active && styles.filterPillActive]}
                    >
                      <Text style={[styles.filterText, active && styles.filterTextActive]}>
                        {ITEM_META[t].label}
                      </Text>
                    </PressableScale>
                  );
                },
              )}
            </ScrollView>

            {/* 1. LOGIN */}
            {newType === 'LOGIN' && (
              <>
                <VaultTextField
                  label="Login ID / Email / Username"
                  icon="person-outline"
                  placeholder="name@example.com"
                  value={username}
                  onChangeText={setUsername}
                />
                <View style={{ gap: 6 }}>
                  <VaultTextField
                    label="Password"
                    icon="key-outline"
                    placeholder="Enter or tap Generate"
                    value={secretValue}
                    onChangeText={setSecretValue}
                    secureTextEntry
                    trailingAction={{
                      label: 'Generate',
                      icon: 'sparkles-outline',
                      onPress: () => setSecretValue(generateMobileStrongPassword(20)),
                    }}
                  />
                  <PasswordStrengthBar password={secretValue} />
                  {developerSecretsEnabled && onOpenGeneratorPopup && (
                    <PressableScale
                      hitSlop={6}
                      style={{ alignSelf: 'flex-start', paddingVertical: 2 }}
                      onPress={() => {
                        triggerHaptic('light');
                        onOpenGeneratorPopup((generated, suggestedTitle) => {
                          setSecretValue(generated);
                          if (!title.trim() && suggestedTitle) {
                            setTitle(suggestedTitle);
                          }
                        });
                      }}
                    >
                      <Text style={{ color: colors.primaryBright, fontSize: 12, fontWeight: '700' }}>
                        Open Dev &amp; Custom Secret Pop-Up (Session, API, Hex, DB)...
                      </Text>
                    </PressableScale>
                  )}
                </View>
                <VaultTextField
                  label="Title (Optional)"
                  icon="bookmark-outline"
                  placeholder="Auto-filled if left blank (e.g. Gmail, LinkedIn)"
                  value={title}
                  onChangeText={setTitle}
                  autoCapitalize="words"
                />
                <VaultTextField
                  label="Website / App Link (Optional)"
                  icon="globe-outline"
                  placeholder="https://example.com or portal link"
                  value={websiteUrl}
                  onChangeText={setWebsiteUrl}
                  keyboardType="url"
                />
              </>
            )}

            {/* 2. AUTHENTICATOR */}
            {newType === 'AUTHENTICATOR' && (
              <>
                <SecondaryButton
                  icon="qr-code-outline"
                  label="Scan 2FA QR Code with Camera"
                  style={styles.qrBtn}
                  onPress={() => setShowQrScanner(true)}
                />
                <VaultTextField
                  label="2FA Setup Key / Code"
                  icon="timer-outline"
                  placeholder="Paste setup key or otpauth:// link"
                  value={secretValue}
                  onChangeText={setSecretValue}
                />
                <VaultTextField
                  label="App / Account Name"
                  icon="bookmark-outline"
                  placeholder="e.g. Google, GitHub, Binance"
                  value={title}
                  onChangeText={setTitle}
                  autoCapitalize="words"
                />
              </>
            )}

            {/* 3. CARD (with 3-digit CVV) */}
            {newType === 'CARD' && (
              <>
                <VaultTextField
                  label="Card Number"
                  icon="card-outline"
                  placeholder="4532 •••• •••• ••••"
                  value={secretValue}
                  onChangeText={setSecretValue}
                  keyboardType="number-pad"
                />
                <View style={styles.cardSplitRow}>
                  <View style={{ flex: 1 }}>
                    <VaultTextField
                      label="Expiry (MM/YY)"
                      icon="calendar-outline"
                      placeholder="08/29"
                      value={username}
                      onChangeText={setUsername}
                      maxLength={7}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <VaultTextField
                      label="CVV"
                      icon="shield-outline"
                      placeholder="3-digit code"
                      value={cvv}
                      onChangeText={setCvv}
                      keyboardType="number-pad"
                      secureTextEntry
                      maxLength={4}
                    />
                  </View>
                </View>
                <VaultTextField
                  label="Card Name (Optional)"
                  icon="bookmark-outline"
                  placeholder="e.g. SBI Debit, HDFC Credit"
                  value={title}
                  onChangeText={setTitle}
                  autoCapitalize="words"
                />
              </>
            )}

            {/* 4. WALLET */}
            {newType === 'WALLET' && (
              <>
                <VaultTextField
                  label="Seed Phrase / Private Key"
                  icon="wallet-outline"
                  placeholder="12 or 24 recovery words"
                  value={secretValue}
                  onChangeText={setSecretValue}
                  multiline
                />
                <VaultTextField
                  label="Wallet Name (Optional)"
                  icon="bookmark-outline"
                  placeholder="e.g. MetaMask, Trust Wallet"
                  value={title}
                  onChangeText={setTitle}
                  autoCapitalize="words"
                />
              </>
            )}

            {/* 5. NOTE */}
            {newType === 'NOTE' && (
              <>
                <VaultTextField
                  label="Title (Optional)"
                  icon="bookmark-outline"
                  placeholder="e.g. Bank Recovery Codes"
                  value={title}
                  onChangeText={setTitle}
                  autoCapitalize="words"
                />
                <VaultTextField
                  label="Notes"
                  icon="document-text-outline"
                  placeholder="Write any private details or recovery codes..."
                  value={extraNote}
                  onChangeText={setExtraNote}
                  multiline
                  autoCapitalize="sentences"
                />
              </>
            )}

            {/* Collapsible More Options (Notes, Section, Label, Linked Fields) */}
            <PressableScale
              style={styles.moreToggle}
              accessibilityLabel="Toggle more options"
              onPress={() => {
                triggerHaptic('selection');
                setShowMoreOptions((m) => !m);
              }}
            >
              <Ionicons
                name={showMoreOptions ? 'chevron-up' : 'options-outline'}
                size={16}
                color={colors.primaryBright}
              />
              <Text style={styles.moreToggleText}>
                {showMoreOptions
                  ? 'Hide More Options'
                  : newType === 'AUTHENTICATOR'
                    ? 'More Options (Section)'
                    : 'More Options (Notes, Section, Label, Linked Fields)'}
              </Text>
            </PressableScale>

            {showMoreOptions && (
              <Animated.View
                entering={FadeInDown.duration(200).easing(EASE_OUT)}
                style={styles.moreBox}
              >
                {newType !== 'NOTE' && newType !== 'AUTHENTICATOR' && (
                  <VaultTextField
                    label="Notes (Optional)"
                    icon="document-text-outline"
                    placeholder="Any extra details or reminders..."
                    value={extraNote}
                    onChangeText={setExtraNote}
                    multiline
                    autoCapitalize="sentences"
                  />
                )}

                {sections.length > 0 && (
                  <View style={{ gap: 6 }}>
                    <Text style={styles.fieldLabel}>Section / Folder</Text>
                    <PressableScale
                      style={styles.sectionSelectBtn}
                      onPress={() => {
                        triggerHaptic('selection');
                        setShowSectionPicker((s) => !s);
                      }}
                    >
                      <Ionicons name="folder-open-outline" size={17} color="#38BDF8" />
                      <Text style={styles.sectionSelectText} numberOfLines={1}>
                        {currentSectionLabel}
                      </Text>
                      <Ionicons
                        name={showSectionPicker ? 'chevron-up' : 'chevron-down'}
                        size={16}
                        color={colors.textDim}
                      />
                    </PressableScale>

                    {showSectionPicker && (
                      <View style={styles.sectionPickerBox}>
                        <PressableScale
                          style={[styles.sectionOption, !sectionId && styles.sectionOptionActive]}
                          onPress={() => {
                            triggerHaptic('selection');
                            setSectionId(undefined);
                            setShowSectionPicker(false);
                          }}
                        >
                          <Text
                            style={[
                              styles.sectionOptionText,
                              !sectionId && styles.sectionOptionTextActive,
                            ]}
                          >
                            Root (No Section)
                          </Text>
                        </PressableScale>
                        {sections.map((s) => {
                          const pathLabel = getSectionPathLabel(s.id, sections) ?? s.name;
                          const active = sectionId === s.id;
                          return (
                            <PressableScale
                              key={s.id}
                              style={[styles.sectionOption, active && styles.sectionOptionActive]}
                              onPress={() => {
                                triggerHaptic('selection');
                                setSectionId(s.id);
                                setShowSectionPicker(false);
                              }}
                            >
                              <Text
                                style={[
                                  styles.sectionOptionText,
                                  active && styles.sectionOptionTextActive,
                                ]}
                              >
                                {pathLabel}
                              </Text>
                            </PressableScale>
                          );
                        })}
                      </View>
                    )}
                  </View>
                )}

                {newType !== 'AUTHENTICATOR' && (
                  <VaultTextField
                    label="Account Label (Optional)"
                    icon="pricetag-outline"
                    placeholder="e.g. Personal, Work, Savings"
                    value={accountTag}
                    onChangeText={setAccountTag}
                    autoCapitalize="words"
                  />
                )}

                {newType === 'WALLET' && (
                  <VaultTextField
                    label="Wallet Address (Optional)"
                    icon="link-outline"
                    placeholder="0x..."
                    value={username}
                    onChangeText={setUsername}
                  />
                )}

                {newType === 'LOGIN' && (
                  <VaultTextField
                    label="Attach 2FA Key (Optional)"
                    icon="timer-outline"
                    placeholder="Base32 key or otpauth:// link"
                    value={totpSecret}
                    onChangeText={setTotpSecret}
                  />
                )}

                {newType !== 'AUTHENTICATOR' && (
                  <View style={styles.extraSection}>
                    <Text style={styles.extraHeader}>EXTRA LINKED FIELDS (OPTIONAL)</Text>

                    {customFields.map((field) => (
                      <View key={field.id} style={styles.extraFieldCard}>
                        <View style={styles.extraFieldTop}>
                          <View style={{ flex: 1 }}>
                            <VaultTextField
                              placeholder="Field label (e.g. Account No., PIN)"
                              value={field.label}
                              onChangeText={(txt) => updateExtraField(field.id, { label: txt })}
                              autoCapitalize="words"
                            />
                          </View>
                          <IconButton
                            icon="trash-outline"
                            size={16}
                            color={colors.danger}
                            variant="elevated"
                            accessibilityLabel={`Remove ${field.label}`}
                            onPress={() => removeExtraField(field.id)}
                          />
                        </View>
                        <VaultTextField
                          placeholder={`Enter ${field.label || 'value'}`}
                          value={field.value}
                          onChangeText={(txt) => updateExtraField(field.id, { value: txt })}
                          secureTextEntry={field.kind === 'SECRET' || field.kind === 'PIN'}
                          trailingAction={
                            field.kind === 'SECRET' || field.kind === 'PIN' || field.kind === 'TEXT'
                              ? {
                                  label: 'Generate',
                                  icon: 'sparkles-outline',
                                  onPress: () =>
                                    updateExtraField(field.id, {
                                      value: generateMobileStrongPassword(24),
                                    }),
                                }
                              : undefined
                          }
                        />
                        {developerSecretsEnabled &&
                          onOpenGeneratorPopup &&
                          (field.kind === 'SECRET' || field.kind === 'TEXT') && (
                            <PressableScale
                              hitSlop={6}
                              style={{ alignSelf: 'flex-start' }}
                              onPress={() => {
                                triggerHaptic('light');
                                onOpenGeneratorPopup((generated, suggestedTitle) => {
                                  updateExtraField(field.id, {
                                    value: generated,
                                    label: field.label.trim() ? field.label : (suggestedTitle ?? 'SECRET'),
                                  });
                                });
                              }}
                            >
                              <Text style={{ color: colors.primaryBright, fontSize: 11.5, fontWeight: '700' }}>
                                Use Dev / Session Preset Pop-Up...
                              </Text>
                            </PressableScale>
                          )}
                      </View>
                    ))}

                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                      <PressableScale
                        style={styles.templateChip}
                        onPress={applyProjectEnvStarter}
                      >
                        <Ionicons name="terminal-outline" size={14} color="#38BDF8" />
                        <Text style={styles.templateChipText}>+ Project .env Bundle</Text>
                      </PressableScale>
                      <PressableScale
                        style={styles.templateChip}
                        onPress={() => {
                          triggerHaptic('selection');
                          setShowEnvImporter((v) => !v);
                        }}
                      >
                        <Ionicons name="clipboard-outline" size={14} color={colors.primaryBright} />
                        <Text style={styles.templateChipText}>
                          {showEnvImporter ? 'Hide .env Importer' : 'Paste .env Block'}
                        </Text>
                      </PressableScale>
                    </View>

                    {showEnvImporter && (
                      <View style={styles.extraFieldCard}>
                        <VaultTextField
                          label="Paste .env lines (KEY=VALUE)"
                          placeholder={'SESSION_SECRET=...\nAPI_KEY=...'}
                          value={envPasteDraft}
                          onChangeText={setEnvPasteDraft}
                          multiline
                        />
                        <SecondaryButton
                          compact
                          icon="download-outline"
                          label="Parse Lines into Linked Fields"
                          onPress={importDotEnvDraft}
                        />
                      </View>
                    )}

                    <ScrollView
                      horizontal
                      showsHorizontalScrollIndicator={false}
                      contentContainerStyle={styles.templateRow}
                    >
                      {FIELD_TEMPLATES.map((tpl) => (
                        <PressableScale
                          key={tpl.label}
                          style={styles.templateChip}
                          onPress={() => addExtraField(tpl.label, tpl.kind)}
                        >
                          <Ionicons name={tpl.icon} size={14} color={colors.primaryBright} />
                          <Text style={styles.templateChipText}>+ {tpl.label}</Text>
                        </PressableScale>
                      ))}
                    </ScrollView>
                  </View>
                )}
              </Animated.View>
            )}

            <PrimaryGradientButton
              label={editingItem ? 'Save Changes' : 'Save Encrypted'}
              loadingLabel="Encrypting..."
              icon="shield-checkmark-outline"
              loading={saving}
              onPress={handleSubmit}
              disabled={!canSave}
            />
          </ScrollView>
        </Animated.View>
      </KeyboardAvoidingView>

      <QrScannerModal
        visible={showQrScanner}
        onClose={() => setShowQrScanner(false)}
        onScanned={handleQrScanned}
      />
    </View>
  );
}

const createStyles = (c: WssColorPalette) => ({
  overlayRoot: {
    position: 'absolute' as const,
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 130,
  },
  modalBackdropWrap: {
    flex: 1,
    justifyContent: 'flex-end' as const,
  },
  backdropDim: {
    position: 'absolute' as const,
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: c.modalBackdrop,
  },
  sheet: {
    maxHeight: '90%' as const,
    backgroundColor: c.bgElevated,
    borderTopLeftRadius: WSS_RADIUS.xl,
    borderTopRightRadius: WSS_RADIUS.xl,
    borderTopWidth: 1,
    borderColor: c.surfaceBorder,
    paddingHorizontal: 18,
    gap: 12,
  },
  dragZone: {
    paddingTop: 12,
    gap: 10,
  },
  sheetHandle: {
    alignSelf: 'center' as const,
    width: 42,
    height: 4,
    borderRadius: 99,
    backgroundColor: c.surfaceBorder,
  },
  sheetHeader: {
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
    alignItems: 'center' as const,
  },
  sheetTitle: {
    color: c.text,
    fontSize: 19,
    fontWeight: '800' as const,
    letterSpacing: -0.3,
  },
  filterRow: {
    flexDirection: 'row' as const,
    gap: 8,
    paddingBottom: 4,
  },
  filterPill: {
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.pill,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  filterPillActive: {
    backgroundColor: c.primary,
    borderColor: c.primaryBright,
  },
  filterText: {
    color: c.textMuted,
    fontSize: 12.5,
    fontWeight: '600' as const,
  },
  filterTextActive: {
    color: c.onPrimary,
    fontWeight: '700' as const,
  },
  cardSplitRow: {
    flexDirection: 'row' as const,
    gap: 10,
  },
  qrBtn: {
    borderColor: 'rgba(34, 211, 238, 0.45)',
    backgroundColor: 'rgba(34, 211, 238, 0.10)',
  },
  moreToggle: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 7,
    paddingVertical: 10,
    borderRadius: WSS_RADIUS.md,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
  },
  moreToggleText: {
    color: c.primaryBright,
    fontSize: 13,
    fontWeight: '700' as const,
  },
  moreBox: {
    gap: 12,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.lg,
    padding: 12,
  },
  fieldLabel: {
    color: c.textSoft,
    fontSize: 12,
    fontWeight: '600' as const,
    letterSpacing: 0.3,
    marginLeft: 2,
  },
  sectionSelectBtn: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 10,
    backgroundColor: c.bgElevated,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.md,
    paddingHorizontal: 14,
    minHeight: 46,
  },
  sectionSelectText: {
    flex: 1,
    color: c.text,
    fontSize: 14,
    fontWeight: '600' as const,
  },
  sectionPickerBox: {
    backgroundColor: c.bgElevated,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.md,
    padding: 6,
    gap: 4,
  },
  sectionOption: {
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: WSS_RADIUS.sm,
  },
  sectionOptionActive: {
    backgroundColor: c.primaryMuted,
  },
  sectionOptionText: {
    color: c.textSoft,
    fontSize: 13,
    fontWeight: '600' as const,
  },
  sectionOptionTextActive: {
    color: c.primaryBright,
    fontWeight: '700' as const,
  },
  extraSection: {
    gap: 10,
    paddingTop: 4,
  },
  extraHeader: {
    color: c.textDim,
    fontSize: 10.5,
    fontWeight: '800' as const,
    letterSpacing: 0.8,
  },
  extraFieldCard: {
    gap: 8,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: c.surfaceBorder,
  },
  extraFieldTop: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 8,
  },
  templateRow: {
    flexDirection: 'row' as const,
    gap: 8,
  },
  templateChip: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 5,
    backgroundColor: c.bgElevated,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.pill,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  templateChipText: {
    color: c.textSoft,
    fontSize: 12,
    fontWeight: '700' as const,
  },
});
