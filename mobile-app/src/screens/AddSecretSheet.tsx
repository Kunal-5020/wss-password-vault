import React, { useEffect, useMemo, useState } from 'react';
import {
  Dimensions,
  KeyboardAvoidingView,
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
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import {
  generateMobileStrongPassword,
  type MobileVaultItem,
  type MobileVaultItemType,
} from '../lib/mobile-vault-crypto';
import { WSS_RADIUS, useThemedStyles, useWssTheme, type WssColorPalette } from '../theme/wss-theme';
import { projectVelocity, rubberbandClamp } from '../components/Motion';
import { getPrimarySecret, ITEM_META } from '../components/SecretCard';
import {
  PasswordStrengthBar,
  PrimaryGradientButton,
  triggerHaptic,
  VaultTextField,
} from '../components/VaultUI';

const SHEET_HEIGHT = Math.round(Dimensions.get('window').height * 0.85);

interface AddSecretSheetProps {
  visible: boolean;
  editingItem?: MobileVaultItem | null;
  onClose: () => void;
  onSave: (
    draft: Omit<MobileVaultItem, 'id' | 'updatedAt'>,
    editingId?: string,
  ) => Promise<void>;
}

/**
 * Apple-style interruptible drag-to-dismiss bottom sheet with velocity projection
 * and rubber-band top resistance running strictly on the Reanimated UI thread.
 */
export function AddSecretSheet({
  visible,
  editingItem = null,
  onClose,
  onSave,
}: AddSecretSheetProps) {
  const { colors } = useWssTheme();
  const styles = useThemedStyles(createStyles);
  const reduced = useReducedMotion();
  const [newType, setNewType] = useState<MobileVaultItemType>('LOGIN');
  const [title, setTitle] = useState('');
  const [username, setUsername] = useState('');
  const [secretValue, setSecretValue] = useState('');
  const [totpSecret, setTotpSecret] = useState('');
  const [extraNote, setExtraNote] = useState('');
  const [saving, setSaving] = useState(false);

  const translateY = useSharedValue(SHEET_HEIGHT);
  const contextY = useSharedValue(0);

  useEffect(() => {
    if (!visible) return;
    if (reduced) {
      translateY.set(0);
    } else {
      translateY.set(SHEET_HEIGHT);
      translateY.set(
        withSpring(0, { duration: 480, dampingRatio: 0.92, reduceMotion: ReduceMotion.System }),
      );
    }

    if (editingItem) {
      setNewType(editingItem.type);
      setTitle(editingItem.title);
      setUsername(
        editingItem.type === 'CARD'
          ? editingItem.expiry ?? ''
          : editingItem.type === 'WALLET'
            ? editingItem.walletAddress ?? ''
            : editingItem.username ?? '',
      );
      setSecretValue(
        editingItem.type === 'NOTE' ? '' : getPrimarySecret(editingItem) ?? '',
      );
      setTotpSecret(editingItem.totpSecret ?? '');
      setExtraNote(editingItem.notes ?? '');
    } else {
      setNewType('LOGIN');
      setTitle('');
      setUsername('');
      setSecretValue('');
      setTotpSecret('');
      setExtraNote('');
    }
  }, [editingItem, reduced, translateY, visible]);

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
          translateY.set(next >= 0 ? next : rubberbandClamp(next, SHEET_HEIGHT));
        })
        .onEnd((e) => {
          const projected = translateY.get() + projectVelocity(e.velocityY);
          if (projected > SHEET_HEIGHT * 0.36) {
            translateY.set(
              withSpring(
                SHEET_HEIGHT,
                {
                  duration: 420,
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
              withSpring(0, { duration: 420, dampingRatio: 0.85, velocity: e.velocityY }),
            );
            scheduleOnRN(Haptics.impactAsync, Haptics.ImpactFeedbackStyle.Light);
          }
        }),
    [contextY, onClose, translateY],
  );

  const sheetAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.get() }],
  }));

  const backdropAnimatedStyle = useAnimatedStyle(() => ({
    opacity: interpolate(translateY.get(), [0, SHEET_HEIGHT], [1, 0], Extrapolation.CLAMP),
  }));

  async function handleSubmit() {
    if (!title.trim() || saving) return;
    setSaving(true);
    try {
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
          title: title.trim(),
          category: newType === 'CARD' ? 'Finance' : newType === 'WALLET' ? 'Crypto' : 'Work',
          ...(newType === 'LOGIN'
            ? {
                username,
                password: secretValue,
                totpSecret: totpSecret.trim() || undefined,
              }
            : {}),
          ...(newType === 'CARD' ? { cardNumber: secretValue, expiry: username } : {}),
          ...(newType === 'WALLET' ? { walletAddress: username, seedPhrase: secretValue } : {}),
          notes: extraNote || undefined,
          history: nextHistory,
        },
        editingItem?.id,
      );
      triggerHaptic('success');
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal visible={visible} animationType="none" transparent onRequestClose={onClose}>
      <GestureHandlerRootView style={{ flex: 1 }}>
        <KeyboardAvoidingView
          style={styles.modalBackdropWrap}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <Animated.View style={[styles.backdropDim, backdropAnimatedStyle]}>
            <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
          </Animated.View>

          <Animated.View style={[styles.sheet, sheetAnimatedStyle]}>
            <GestureDetector gesture={panGesture}>
              <View style={styles.dragZone}>
                <View style={styles.sheetHandle} />
                <View style={styles.sheetHeader}>
                  <Text style={styles.sheetTitle}>
                    {editingItem ? 'Edit Encrypted Secret' : 'New Encrypted Secret'}
                  </Text>
                  <Pressable onPress={onClose} hitSlop={12}>
                    <Ionicons name="close" size={22} color={colors.textMuted} />
                  </Pressable>
                </View>
              </View>
            </GestureDetector>

            <ScrollView
              contentContainerStyle={{ gap: 12, paddingBottom: 8 }}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <View style={styles.filterRow}>
                {(['LOGIN', 'CARD', 'WALLET', 'NOTE'] as MobileVaultItemType[]).map((t) => {
                  const active = newType === t;
                  return (
                    <Pressable
                      key={t}
                      onPress={() => {
                        triggerHaptic('selection');
                        setNewType(t);
                      }}
                      hitSlop={6}
                      style={[styles.filterPill, active && styles.filterPillActive]}
                    >
                      <Text style={[styles.filterText, active && styles.filterTextActive]}>
                        {ITEM_META[t].label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <VaultTextField
                label="Title"
                icon="bookmark-outline"
                placeholder="e.g. LinkedIn, Bitget, HDFC Card"
                value={title}
                onChangeText={setTitle}
                autoCapitalize="words"
              />

              {newType !== 'NOTE' && (
                <VaultTextField
                  label={
                    newType === 'CARD'
                      ? 'Expiry (MM/YY)'
                      : newType === 'WALLET'
                        ? 'Wallet Address'
                        : 'Username / Email'
                  }
                  icon="person-outline"
                  placeholder={
                    newType === 'CARD'
                      ? '08/29'
                      : newType === 'WALLET'
                        ? '0x...'
                        : 'name@company.com'
                  }
                  value={username}
                  onChangeText={setUsername}
                />
              )}

              {newType !== 'NOTE' && (
                <View style={{ gap: 6 }}>
                  <VaultTextField
                    label={
                      newType === 'CARD'
                        ? 'Card Number'
                        : newType === 'WALLET'
                          ? 'Seed Phrase / Private Key'
                          : 'Password'
                    }
                    icon="key-outline"
                    placeholder={
                      newType === 'CARD'
                        ? '4532 •••• •••• ••••'
                        : newType === 'WALLET'
                          ? '12 or 24 recovery words'
                          : 'Enter or generate password'
                    }
                    value={secretValue}
                    onChangeText={setSecretValue}
                    secureTextEntry={newType === 'LOGIN'}
                    trailingAction={
                      newType === 'LOGIN'
                        ? {
                            label: 'Generate',
                            icon: 'sparkles-outline',
                            onPress: () => setSecretValue(generateMobileStrongPassword(20)),
                          }
                        : undefined
                    }
                  />
                  {newType === 'LOGIN' && <PasswordStrengthBar password={secretValue} />}
                </View>
              )}

              {newType === 'LOGIN' && (
                <VaultTextField
                  label="2FA / Authenticator Key (Optional)"
                  icon="timer-outline"
                  placeholder="Base32 secret or otpauth:// URL"
                  value={totpSecret}
                  onChangeText={setTotpSecret}
                />
              )}

              <VaultTextField
                label="Secret Notes"
                icon="document-text-outline"
                placeholder="Optional recovery codes, PIN, or notes"
                value={extraNote}
                onChangeText={setExtraNote}
                multiline
                autoCapitalize="sentences"
              />

              <PrimaryGradientButton
                label={editingItem ? 'Save Updated Secret' : 'Encrypt & Save'}
                icon="shield-checkmark-outline"
                loading={saving}
                onPress={handleSubmit}
                disabled={!title.trim()}
              />
            </ScrollView>
          </Animated.View>
        </KeyboardAvoidingView>
      </GestureHandlerRootView>
    </Modal>
  );
}

const createStyles = (c: WssColorPalette) => ({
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
    backgroundColor: c.bgElevated,
    borderTopLeftRadius: WSS_RADIUS.xl,
    borderTopRightRadius: WSS_RADIUS.xl,
    borderTopWidth: 1,
    borderColor: c.surfaceBorder,
    paddingHorizontal: 18,
    paddingBottom: 28,
    gap: 12,
    maxHeight: '90%' as const,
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
    paddingVertical: 7,
  },
  filterPillActive: {
    backgroundColor: c.primary,
    borderColor: c.primaryBright,
  },
  filterText: {
    color: c.textMuted,
    fontSize: 12,
    fontWeight: '600' as const,
  },
  filterTextActive: {
    color: c.onPrimary,
    fontWeight: '700' as const,
  },
});
