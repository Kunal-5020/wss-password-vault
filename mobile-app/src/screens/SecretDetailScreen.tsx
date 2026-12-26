import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Dimensions,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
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
} from 'react-native-reanimated';
import { Gesture, GestureDetector, GestureHandlerRootView } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import type { MobileVaultItem } from '../lib/mobile-vault-crypto';
import { generateTotpCode } from '../lib/totp';
import { WSS_RADIUS, useThemedStyles, useWssTheme, type WssColorPalette } from '../theme/wss-theme';
import { PressableScale, projectVelocity, rubberbandClamp } from '../components/Motion';
import { getPrimarySecret, ITEM_META } from '../components/SecretCard';
import { triggerHaptic } from '../components/VaultUI';

const SCREEN_WIDTH = Dimensions.get('window').width;

interface SecretDetailScreenProps {
  item: MobileVaultItem | null;
  onClose: () => void;
  onCopy: (label: string, val?: string) => void;
  onPin: (item: MobileVaultItem) => void;
  onEdit: (item: MobileVaultItem) => void;
  onDelete: (id: string) => Promise<void>;
}

/**
 * Silky Apple-style horizontal push/swipe-back detail screen (~500ms spring).
 */
export function SecretDetailScreen({
  item,
  onClose,
  onCopy,
  onPin,
  onEdit,
  onDelete,
}: SecretDetailScreenProps) {
  const { colors } = useWssTheme();
  const styles = useThemedStyles(createStyles);
  const reduced = useReducedMotion();
  const [revealed, setRevealed] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const translateX = useSharedValue(SCREEN_WIDTH);
  const contextX = useSharedValue(0);

  useEffect(() => {
    setRevealed(false);
    if (!item) return;

    if (reduced) {
      translateX.set(0);
    } else {
      translateX.set(SCREEN_WIDTH);
      translateX.set(
        withSpring(0, { duration: 500, dampingRatio: 1, reduceMotion: ReduceMotion.System }),
      );
    }

    if (!item.totpSecret) return;
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [item, reduced, translateX]);

  function dismissSmooth() {
    if (reduced) {
      onClose();
      return;
    }
    translateX.set(
      withSpring(
        SCREEN_WIDTH,
        { duration: 420, dampingRatio: 1, overshootClamping: true },
        (finished) => {
          if (finished) scheduleOnRN(onClose);
        },
      ),
    );
  }

  const swipeBackGesture = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetX([14, 9999])
        .onStart(() => {
          cancelAnimation(translateX);
          contextX.set(translateX.get());
        })
        .onUpdate((e) => {
          const next = contextX.get() + e.translationX;
          translateX.set(next >= 0 ? next : rubberbandClamp(next, SCREEN_WIDTH) * 0.25);
        })
        .onEnd((e) => {
          const projected = translateX.get() + projectVelocity(e.velocityX);
          if (projected > SCREEN_WIDTH * 0.35) {
            translateX.set(
              withSpring(
                SCREEN_WIDTH,
                {
                  duration: 380,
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
              withSpring(0, { duration: 420, dampingRatio: 0.88, velocity: e.velocityX }),
            );
            scheduleOnRN(Haptics.impactAsync, Haptics.ImpactFeedbackStyle.Light);
          }
        }),
    [contextX, onClose, translateX],
  );

  const panelStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: translateX.get() }],
  }));

  const scrimStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateX.get(), [0, SCREEN_WIDTH], [0.75, 0], Extrapolation.CLAMP),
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
  const totp = item.totpSecret ? generateTotpCode(item.totpSecret, nowMs) : null;

  function confirmDelete() {
    if (!item) return;
    Alert.alert('Delete Secret', `Permanently delete "${item.title}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await onDelete(item.id);
          dismissSmooth();
        },
      },
    ]);
  }

  return (
    <Modal visible={Boolean(item)} animationType="none" transparent onRequestClose={dismissSmooth}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <Animated.View style={[styles.scrim, scrimStyle]} />
        <GestureDetector gesture={swipeBackGesture}>
          <Animated.View style={[styles.panel, panelStyle]}>
            <SafeAreaView style={styles.container} edges={['top', 'bottom']}>
              <View style={styles.topBar}>
                <PressableScale style={styles.navIconBtn} onPress={dismissSmooth}>
                  <Ionicons name="chevron-back" size={20} color={colors.textSoft} />
                </PressableScale>
                <Text style={styles.topTitle}>Secret Details</Text>
                <PressableScale
                  style={styles.navIconBtn}
                  onPress={() => {
                    triggerHaptic('light');
                    onEdit(item);
                  }}
                >
                  <Ionicons name="create-outline" size={20} color={colors.primaryBright} />
                </PressableScale>
              </View>

              <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
                <View style={styles.heroBox}>
                  <View style={[styles.heroIcon, { borderColor: `${meta.tint}55` }]}>
                    <Ionicons name={meta.icon} size={30} color={meta.tint} />
                  </View>
                  <Text style={styles.heroTitle}>{item.title}</Text>
                  <View style={styles.typePill}>
                    <Text style={[styles.typePillText, { color: meta.tint }]}>
                      {meta.label.toUpperCase()} • v{item.version}
                    </Text>
                  </View>
                </View>

                {identityValue && (
                  <View style={styles.fieldCard}>
                    <Text style={styles.fieldLabel}>
                      {item.type === 'CARD'
                        ? 'EXPIRY'
                        : item.type === 'WALLET'
                          ? 'WALLET ADDRESS'
                          : 'USERNAME / EMAIL'}
                    </Text>
                    <View style={styles.fieldRow}>
                      <Text style={styles.fieldVal} selectable>
                        {identityValue}
                      </Text>
                      <Pressable
                        style={styles.copyIconBtn}
                        onPress={() => onCopy(meta.label, identityValue)}
                      >
                        <Ionicons name="copy-outline" size={16} color={colors.primaryBright} />
                      </Pressable>
                    </View>
                  </View>
                )}

                {primary && item.type !== 'NOTE' && (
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
                      <Pressable
                        style={styles.copyIconBtn}
                        onPress={() => {
                          triggerHaptic('selection');
                          setRevealed((r) => !r);
                        }}
                      >
                        <Ionicons
                          name={revealed ? 'eye-off-outline' : 'eye-outline'}
                          size={16}
                          color={colors.textSoft}
                        />
                      </Pressable>
                      <Pressable
                        style={styles.copyIconBtn}
                        onPress={() => onCopy(item.title, primary)}
                      >
                        <Ionicons name="copy-outline" size={16} color={colors.primaryBright} />
                      </Pressable>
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
                      <Pressable
                        style={styles.copyIconBtn}
                        onPress={() => onCopy('2FA Code', totp.code)}
                      >
                        <Ionicons name="copy-outline" size={16} color={colors.primaryBright} />
                      </Pressable>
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

                <View style={styles.quickRow}>
                  <PressableScale
                    style={styles.primaryBtn}
                    onPress={() => onCopy(item.title, primary)}
                  >
                    <Ionicons name="copy-outline" size={16} color={colors.onPrimary} />
                    <Text style={styles.primaryBtnText}>1-Tap Copy</Text>
                  </PressableScale>
                  <PressableScale
                    style={styles.secondaryBtn}
                    onPress={() => {
                      triggerHaptic('success');
                      onPin(item);
                      dismissSmooth();
                    }}
                  >
                    <Ionicons name="pin-outline" size={16} color={colors.primaryBright} />
                    <Text style={styles.secondaryBtnText}>Pin to Top</Text>
                  </PressableScale>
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
                          <Pressable
                            onPress={() => onCopy(`v${entry.version} Secret`, entry.secret)}
                            hitSlop={8}
                          >
                            <Ionicons name="copy-outline" size={15} color={colors.textMuted} />
                          </Pressable>
                        </View>
                      ))}
                  </View>
                )}

                <PressableScale style={styles.deleteBtn} onPress={confirmDelete}>
                  <Ionicons name="trash-outline" size={16} color={colors.danger} />
                  <Text style={styles.deleteBtnText}>Delete Secret</Text>
                </PressableScale>
              </ScrollView>
            </SafeAreaView>
          </Animated.View>
        </GestureDetector>
      </GestureHandlerRootView>
    </Modal>
  );
}

const createStyles = (c: WssColorPalette) => ({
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
  navIconBtn: {
    width: 38,
    height: 38,
    borderRadius: WSS_RADIUS.sm,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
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
    paddingVertical: 10,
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
  fieldCard: {
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.lg,
    padding: 14,
    gap: 8,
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
  copyIconBtn: {
    width: 34,
    height: 34,
    borderRadius: WSS_RADIUS.sm,
    backgroundColor: c.bgElevated,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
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
  },
  primaryBtn: {
    flex: 1,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 7,
    backgroundColor: c.primary,
    borderRadius: WSS_RADIUS.md,
    paddingVertical: 13,
  },
  primaryBtnText: {
    color: c.onPrimary,
    fontSize: 14,
    fontWeight: '700' as const,
  },
  secondaryBtn: {
    flex: 1,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 7,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.md,
    paddingVertical: 13,
  },
  secondaryBtnText: {
    color: c.textSoft,
    fontSize: 14,
    fontWeight: '700' as const,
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
  deleteBtn: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 8,
    backgroundColor: c.dangerMuted,
    borderWidth: 1,
    borderColor: 'rgba(239, 68, 68, 0.3)',
    borderRadius: WSS_RADIUS.md,
    paddingVertical: 13,
    marginTop: 4,
  },
  deleteBtnText: {
    color: c.danger,
    fontSize: 14,
    fontWeight: '700' as const,
  },
});
