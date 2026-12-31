import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  BackHandler,
  Platform,
  ScrollView,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, {
  cancelAnimation,
  Extrapolation,
  interpolate,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { openExternalUrl } from '../lib/app-info';
import type { MobileVaultItem, VaultSection } from '../lib/mobile-vault-crypto';
import { formatFieldsAsDotEnv } from '../lib/env-bundle';
import { generateTotpCode } from '../lib/totp';
import { WSS_RADIUS, useThemedStyles, useWssTheme, type WssColorPalette } from '../theme/wss-theme';
import { EASE_OUT, projectVelocity, rubberbandClamp } from '../components/Motion';
import { getPrimarySecret, ITEM_META } from '../components/SecretCard';
import {
  IconButton,
  PrimaryGradientButton,
  SecondaryButton,
  triggerHaptic,
} from '../components/VaultUI';
import { getSectionPathLabel } from './VaultHomeScreen';

interface SecretDetailScreenProps {
  item: MobileVaultItem | null;
  sections?: VaultSection[];
  onClose: () => void;
  onCopy: (label: string, val?: string) => void;
  onPin: (item: MobileVaultItem) => void;
  onEdit: (item: MobileVaultItem) => void;
  onDelete: (id: string) => Promise<void>;
}

/**
 * Root-overlay Apple-style horizontal push/swipe-back detail screen.
 */
export function SecretDetailScreen({
  item,
  sections = [],
  onClose,
  onCopy,
  onPin,
  onEdit,
  onDelete,
}: SecretDetailScreenProps) {
  const { colors } = useWssTheme();
  const styles = useThemedStyles(createStyles);
  const reduced = useReducedMotion();
  const { width: screenWidth } = useWindowDimensions();

  const [revealed, setRevealed] = useState(false);
  const [cvvRevealed, setCvvRevealed] = useState(false);
  const [revealedFields, setRevealedFields] = useState<Record<string, boolean>>({});
  const [deleting, setDeleting] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const confirmOpenRef = useRef(false);

  const translateX = useSharedValue(screenWidth);
  const contextX = useSharedValue(0);

  const rawTotpSecret =
    item?.totpSecret?.trim() ||
    item?.customFields?.find((f) => f.kind === 'TOTP' && f.value.trim())?.value ||
    '';

  useEffect(() => {
    setRevealed(false);
    setCvvRevealed(false);
    setRevealedFields({});
    setDeleting(false);
    confirmOpenRef.current = false;
    if (!item) return;

    cancelAnimation(translateX);
    if (reduced) {
      translateX.set(0);
    } else {
      translateX.set(screenWidth);
      translateX.set(
        withSpring(0, { duration: 420, dampingRatio: 1, reduceMotion: ReduceMotion.System }),
      );
    }

    if (!rawTotpSecret) return;
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [item, rawTotpSecret, reduced, screenWidth, translateX]);

  // Auto-hide revealed secrets after 20s if screen is left unattended
  useEffect(() => {
    const anyRevealed = revealed || cvvRevealed || Object.values(revealedFields).some(Boolean);
    if (!anyRevealed) return;
    const timer = setTimeout(() => {
      setRevealed(false);
      setCvvRevealed(false);
      setRevealedFields({});
    }, 20_000);
    return () => clearTimeout(timer);
  }, [cvvRevealed, revealed, revealedFields]);

  function dismissSmooth() {
    if (reduced) {
      onClose();
      return;
    }
    translateX.set(
      withTiming(screenWidth, { duration: 220, easing: EASE_OUT }, (finished) => {
        if (finished) scheduleOnRN(onClose);
      }),
    );
  }

  useEffect(() => {
    if (!item) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      dismissSmooth();
      return true;
    });
    return () => sub.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item]);

  const swipeBackGesture = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX([24, 9999])
        .failOffsetY([-12, 12])
        .onStart(() => {
          cancelAnimation(translateX);
          contextX.set(translateX.get());
        })
        .onUpdate((e) => {
          const next = contextX.get() + e.translationX;
          translateX.set(next >= 0 ? next : rubberbandClamp(next, screenWidth) * 0.25);
        })
        .onEnd((e) => {
          const projected = translateX.get() + projectVelocity(e.velocityX);
          if (projected > screenWidth * 0.34) {
            translateX.set(
              withSpring(
                screenWidth,
                {
                  duration: 340,
                  dampingRatio: 1,
                  velocity: e.velocityX,
                  overshootClamping: true,
                },
                (finished) => {
                  if (finished) scheduleOnRN(onClose);
                },
              ),
            );
          } else {
            translateX.set(
              withSpring(0, { duration: 380, dampingRatio: 0.88, velocity: e.velocityX }),
            );
            scheduleOnRN(Haptics.impactAsync, Haptics.ImpactFeedbackStyle.Light);
          }
        }),
    [contextX, onClose, screenWidth, translateX],
  );

  const panelStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.get() }],
  }));

  const scrimStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateX.get(), [0, screenWidth], [0.72, 0], Extrapolation.CLAMP),
  }));

  if (!item) return null;
  const meta = ITEM_META[item.type];
  const primary = getPrimarySecret(item);
  const identityValue =
    item.type === 'CARD'
      ? item.expiry
      : item.type === 'WALLET'
        ? item.walletAddress
        : item.username;
  const totp = rawTotpSecret ? generateTotpCode(rawTotpSecret, nowMs) : null;
  const sectionPath = getSectionPathLabel(item.sectionId, sections);

  async function executeDelete(targetId: string) {
    setDeleting(true);
    try {
      await onDelete(targetId);
      dismissSmooth();
    } catch (err) {
      Alert.alert(
        'Delete Failed',
        err instanceof Error ? err.message : 'Unable to delete this entry right now.',
      );
      setDeleting(false);
    }
  }

  function confirmDelete() {
    if (!item || deleting || confirmOpenRef.current) return;
    confirmOpenRef.current = true;
    const targetId = item.id;
    Alert.alert(
      'Delete Secret',
      `Permanently delete "${item.title}"?`,
      [
        {
          text: 'Cancel',
          style: 'cancel',
          onPress: () => {
            confirmOpenRef.current = false;
          },
        },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: () => {
            confirmOpenRef.current = false;
            void executeDelete(targetId);
          },
        },
      ],
      {
        cancelable: true,
        onDismiss: () => {
          confirmOpenRef.current = false;
        },
      },
    );
  }

  return (
    <View style={styles.overlayRoot}>
      <Animated.View style={[styles.scrim, scrimStyle]} pointerEvents="none" />
      <Animated.View style={[styles.panel, panelStyle]}>
        <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
          <View style={styles.topBar}>
            <IconButton
              icon="chevron-back"
              size={20}
              color={colors.textSoft}
              accessibilityLabel="Back to vault"
              onPress={dismissSmooth}
            />
            <Text style={styles.topTitle}>Entry Details</Text>
            <IconButton
              icon="create-outline"
              size={20}
              color={colors.primaryBright}
              accessibilityLabel="Edit secret"
              onPress={() => onEdit(item)}
            />
          </View>

          <ScrollView
            contentContainerStyle={styles.scroll}
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
              <View style={styles.heroBox}>
                <View style={[styles.heroIcon, { borderColor: `${meta.tint}55` }]}>
                  <Ionicons name={meta.icon} size={30} color={meta.tint} />
                </View>
                <Text style={styles.heroTitle}>{item.title}</Text>
                <View style={styles.badgesRow}>
                  <View style={styles.typePill}>
                    <Text style={[styles.typePillText, { color: meta.tint }]}>
                      {meta.label.toUpperCase()} • v{item.version}
                    </Text>
                  </View>
                  {item.accountTag ? (
                    <View style={styles.tagPill}>
                      <Text style={styles.tagPillText}>{item.accountTag}</Text>
                    </View>
                  ) : null}
                </View>
                {sectionPath ? (
                  <Text style={styles.sectionPath}>{sectionPath}</Text>
                ) : null}
              </View>

              {identityValue && (
                <View style={styles.fieldCard}>
                  <Text style={styles.fieldLabel}>
                    {item.type === 'CARD'
                      ? 'EXPIRY'
                      : item.type === 'WALLET'
                        ? 'WALLET ADDRESS'
                        : 'USERNAME / EMAIL / ID'}
                  </Text>
                  <View style={styles.fieldRow}>
                    <Text style={styles.fieldVal} selectable>
                      {identityValue}
                    </Text>
                    <IconButton
                      icon="copy-outline"
                      size={16}
                      color={colors.primaryBright}
                      variant="elevated"
                      accessibilityLabel="Copy identity value"
                      onPress={() => onCopy(meta.label, identityValue)}
                      style={styles.smallIconBtn}
                    />
                  </View>
                </View>
              )}

              {item.websiteUrl && (
                <View style={styles.fieldCard}>
                  <Text style={styles.fieldLabel}>WEBSITE / APP LINK</Text>
                  <View style={styles.fieldRow}>
                    <Text style={[styles.fieldVal, { color: '#38BDF8' }]} selectable numberOfLines={2}>
                      {item.websiteUrl}
                    </Text>
                    <IconButton
                      icon="copy-outline"
                      size={16}
                      color={colors.primaryBright}
                      variant="elevated"
                      accessibilityLabel="Copy website link"
                      onPress={() => onCopy('Link', item.websiteUrl)}
                      style={styles.smallIconBtn}
                    />
                    <IconButton
                      icon="open-outline"
                      size={16}
                      color={colors.textSoft}
                      variant="elevated"
                      accessibilityLabel="Open website link"
                      onPress={() => {
                        const raw = item.websiteUrl!.trim();
                        const href = /^https?:\/\//i.test(raw) || raw.includes('://') ? raw : `https://${raw}`;
                        openExternalUrl(href, item.title);
                      }}
                      style={styles.smallIconBtn}
                    />
                  </View>
                </View>
              )}

              {primary && item.type !== 'NOTE' && item.type !== 'AUTHENTICATOR' && (
                <View style={styles.fieldCard}>
                  <Text style={styles.fieldLabel}>
                    {item.type === 'CARD'
                      ? 'CARD NUMBER'
                      : item.type === 'WALLET'
                        ? 'SEED PHRASE / KEY'
                        : 'PASSWORD'}
                  </Text>
                  <View style={styles.fieldRow}>
                    <Text style={[styles.fieldVal, styles.mono]} selectable={revealed}>
                      {revealed ? primary : '••••••••••••••••••••'}
                    </Text>
                    <IconButton
                      icon={revealed ? 'eye-off-outline' : 'eye-outline'}
                      size={16}
                      color={colors.textSoft}
                      variant="elevated"
                      accessibilityLabel={revealed ? 'Hide secret' : 'Reveal secret'}
                      onPress={() => setRevealed((r) => !r)}
                      style={styles.smallIconBtn}
                    />
                    <IconButton
                      icon="copy-outline"
                      size={16}
                      color={colors.primaryBright}
                      variant="elevated"
                      accessibilityLabel="Copy secret"
                      onPress={() => onCopy(item.title, primary)}
                      style={styles.smallIconBtn}
                    />
                  </View>
                </View>
              )}

              {item.type === 'CARD' && item.cvv && (
                <View style={styles.fieldCard}>
                  <Text style={styles.fieldLabel}>CVV</Text>
                  <View style={styles.fieldRow}>
                    <Text style={[styles.fieldVal, styles.mono]} selectable={cvvRevealed}>
                      {cvvRevealed ? item.cvv : '•••'}
                    </Text>
                    <IconButton
                      icon={cvvRevealed ? 'eye-off-outline' : 'eye-outline'}
                      size={16}
                      color={colors.textSoft}
                      variant="elevated"
                      accessibilityLabel={cvvRevealed ? 'Hide CVV' : 'Reveal CVV'}
                      onPress={() => setCvvRevealed((r) => !r)}
                      style={styles.smallIconBtn}
                    />
                    <IconButton
                      icon="copy-outline"
                      size={16}
                      color={colors.primaryBright}
                      variant="elevated"
                      accessibilityLabel="Copy CVV"
                      onPress={() => onCopy('CVV', item.cvv)}
                      style={styles.smallIconBtn}
                    />
                  </View>
                </View>
              )}

              {totp && (
                <View style={styles.totpCard}>
                  <View style={styles.totpHeader}>
                    <Text style={styles.fieldLabel}>2FA AUTHENTICATOR CODE</Text>
                    <Text style={styles.totpTimer}>{totp.secondsRemaining}s</Text>
                  </View>
                  <View style={styles.fieldRow}>
                    <Text style={styles.totpCode}>
                      {totp.code.slice(0, 3)} {totp.code.slice(3)}
                    </Text>
                    <IconButton
                      icon="copy-outline"
                      size={16}
                      color={colors.primaryBright}
                      variant="elevated"
                      accessibilityLabel="Copy 2FA code"
                      onPress={() => onCopy('2FA Code', totp.code)}
                      style={styles.smallIconBtn}
                    />
                  </View>
                  <View style={styles.totpBarTrack}>
                    <View
                      style={[
                        styles.totpBarFill,
                        { width: `${Math.round((totp.secondsRemaining / totp.period) * 100)}%` },
                      ]}
                    />
                  </View>
                </View>
              )}

              {item.customFields && item.customFields.length > 0 && (
                <View style={styles.fieldCard}>
                  <View style={styles.linkedHeaderRow}>
                    <Text style={styles.fieldLabel}>
                      LINKED DETAILS ({item.customFields.length})
                    </Text>
                    <SecondaryButton
                      compact
                      icon="document-text-outline"
                      label="Copy .env"
                      onPress={() => {
                        const envBlock = formatFieldsAsDotEnv(item.customFields ?? []);
                        if (envBlock) onCopy(`${item.title} .env`, envBlock);
                      }}
                    />
                  </View>
                  {item.customFields.map((field) => {
                    const isSensitive =
                      field.kind === 'SECRET' || field.kind === 'PIN' || field.kind === 'CARD';
                    const isShown = !isSensitive || Boolean(revealedFields[field.id]);
                    return (
                      <View key={field.id} style={styles.customFieldRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.customFieldLabel}>{field.label}</Text>
                          <Text
                            style={[styles.customFieldVal, isSensitive && styles.mono]}
                            selectable={isShown}
                          >
                            {isShown ? field.value : '••••••••••••'}
                          </Text>
                        </View>
                        {isSensitive && (
                          <IconButton
                            icon={isShown ? 'eye-off-outline' : 'eye-outline'}
                            size={15}
                            color={colors.textSoft}
                            variant="elevated"
                            accessibilityLabel={`Toggle ${field.label}`}
                            onPress={() =>
                              setRevealedFields((prev) => ({
                                ...prev,
                                [field.id]: !prev[field.id],
                              }))
                            }
                            style={styles.smallIconBtn}
                          />
                        )}
                        <IconButton
                          icon="copy-outline"
                          size={15}
                          color={colors.primaryBright}
                          variant="elevated"
                          accessibilityLabel={`Copy ${field.label}`}
                          onPress={() => onCopy(field.label, field.value)}
                          style={styles.smallIconBtn}
                        />
                      </View>
                    );
                  })}
                </View>
              )}

              <View style={styles.quickRow}>
                {primary ? (
                  <PrimaryGradientButton
                    containerStyle={{ flex: 1 }}
                    label={totp && item.type === 'AUTHENTICATOR' ? 'Copy 2FA Code' : '1-Tap Copy'}
                    icon="copy-outline"
                    onPress={() =>
                      onCopy(
                        totp && item.type === 'AUTHENTICATOR' ? '2FA Code' : item.title,
                        totp && item.type === 'AUTHENTICATOR' ? totp.code : primary,
                      )
                    }
                  />
                ) : null}
                <SecondaryButton
                  containerStyle={{ flex: 1 }}
                  label="Pin to Top"
                  icon="pin-outline"
                  onPress={() => {
                    triggerHaptic('success');
                    onPin(item);
                    dismissSmooth();
                  }}
                />
              </View>

              {item.notes && (
                <View style={styles.fieldCard}>
                  <Text style={styles.fieldLabel}>ENCRYPTED NOTES</Text>
                  <Text style={styles.noteText} selectable>
                    {item.notes}
                  </Text>
                </View>
              )}

              {item.history && item.history.length > 0 && (
                <View style={styles.fieldCard}>
                  <Text style={styles.fieldLabel}>SECRET HISTORY TIMELINE</Text>
                  {item.history
                    .slice()
                    .reverse()
                    .map((entry, idx) => (
                      <View key={`${entry.version}-${idx}`} style={styles.historyRow}>
                        <View style={styles.historyDot} />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.historyVersion}>Version {entry.version}</Text>
                          <Text style={styles.historyDate}>
                            {new Date(entry.updatedAt).toLocaleString()}
                          </Text>
                        </View>
                        <IconButton
                          icon="copy-outline"
                          size={15}
                          color={colors.textMuted}
                          variant="elevated"
                          accessibilityLabel={`Copy version ${entry.version}`}
                          onPress={() => onCopy(`v${entry.version} Secret`, entry.secret)}
                          style={styles.smallIconBtn}
                        />
                      </View>
                    ))}
                </View>
              )}

              <SecondaryButton
                icon="create-outline"
                label="Edit Entry Details"
                onPress={() => onEdit(item)}
                style={{ marginTop: 4 }}
              />

              <SecondaryButton
                variant="danger"
                icon="trash-outline"
                label="Delete Entry"
                loading={deleting}
                disabled={deleting}
                onPress={confirmDelete}
              />
            </ScrollView>
          </SafeAreaView>
          <GestureDetector gesture={swipeBackGesture}>
            <View style={styles.edgeSwipeZone} />
          </GestureDetector>
        </Animated.View>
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
    zIndex: 120,
  },
  scrim: {
    position: 'absolute' as const,
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: '#000000',
  },
  panel: {
    flex: 1,
    backgroundColor: c.bg,
  },
  edgeSwipeZone: {
    position: 'absolute' as const,
    left: 0,
    top: 72,
    bottom: 0,
    width: 24,
    zIndex: 30,
  },
  container: {
    flex: 1,
    backgroundColor: c.bg,
  },
  topBar: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    paddingHorizontal: 18,
    paddingVertical: 10,
  },
  topTitle: {
    color: c.text,
    fontSize: 16,
    fontWeight: '700' as const,
  },
  scroll: {
    padding: 18,
    gap: 14,
    paddingBottom: 36,
  },
  heroBox: {
    alignItems: 'center' as const,
    gap: 8,
    paddingVertical: 8,
  },
  heroIcon: {
    width: 68,
    height: 68,
    borderRadius: WSS_RADIUS.lg,
    backgroundColor: c.surface,
    borderWidth: 1,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  heroTitle: {
    color: c.text,
    fontSize: 22,
    fontWeight: '800' as const,
    letterSpacing: -0.4,
    textAlign: 'center' as const,
  },
  badgesRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 8,
    flexWrap: 'wrap' as const,
    justifyContent: 'center' as const,
  },
  typePill: {
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.pill,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  typePillText: {
    fontSize: 11,
    fontWeight: '700' as const,
    letterSpacing: 0.7,
  },
  tagPill: {
    backgroundColor: c.primaryMuted,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  tagPillText: {
    color: c.primaryBright,
    fontSize: 11,
    fontWeight: '700' as const,
  },
  sectionPath: {
    color: '#38BDF8',
    fontSize: 12,
    fontWeight: '600' as const,
  },
  fieldCard: {
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.lg,
    padding: 14,
    gap: 10,
  },
  fieldLabel: {
    color: c.textDim,
    fontSize: 11,
    fontWeight: '700' as const,
    letterSpacing: 0.8,
  },
  fieldRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 8,
  },
  fieldVal: {
    flex: 1,
    color: c.text,
    fontSize: 15,
    fontWeight: '600' as const,
  },
  mono: {
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  smallIconBtn: {
    width: 36,
    height: 36,
  },
  linkedHeaderRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: 8,
  },
  customFieldRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 8,
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: c.surfaceBorder,
  },
  customFieldLabel: {
    color: c.textMuted,
    fontSize: 11.5,
    fontWeight: '600' as const,
  },
  customFieldVal: {
    color: c.text,
    fontSize: 14.5,
    fontWeight: '700' as const,
    marginTop: 2,
  },
  totpCard: {
    backgroundColor: c.primaryDark,
    borderWidth: 1,
    borderColor: c.primaryBright,
    borderRadius: WSS_RADIUS.lg,
    padding: 14,
    gap: 8,
  },
  totpHeader: {
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
    alignItems: 'center' as const,
  },
  totpTimer: {
    color: c.primaryBright,
    fontSize: 12,
    fontWeight: '800' as const,
  },
  totpCode: {
    flex: 1,
    color: c.text,
    fontSize: 24,
    fontWeight: '800' as const,
    letterSpacing: 2,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  totpBarTrack: {
    height: 4,
    borderRadius: 99,
    backgroundColor: c.surfaceBorder,
    overflow: 'hidden' as const,
  },
  totpBarFill: {
    height: '100%' as const,
    backgroundColor: c.primaryBright,
  },
  quickRow: {
    flexDirection: 'row' as const,
    gap: 10,
    alignItems: 'stretch' as const,
  },
  noteText: {
    color: c.textSoft,
    fontSize: 14,
    lineHeight: 20,
  },
  historyRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 10,
    paddingVertical: 4,
  },
  historyDot: {
    width: 8,
    height: 8,
    borderRadius: 99,
    backgroundColor: c.primaryBright,
  },
  historyVersion: {
    color: c.textSoft,
    fontSize: 13,
    fontWeight: '700' as const,
  },
  historyDate: {
    color: c.textMuted,
    fontSize: 11.5,
  },
});
