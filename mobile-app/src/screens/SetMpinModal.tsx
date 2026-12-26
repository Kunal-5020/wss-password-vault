import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { WSS_RADIUS, useThemedStyles, useWssTheme, type WssColorPalette } from '../theme/wss-theme';
import { EASE_OUT, PressableScale } from '../components/Motion';
import { triggerHaptic, VaultSwitchRow } from '../components/VaultUI';

interface SetMpinModalProps {
  visible: boolean;
  biometricAvailable: boolean;
  initialBiometrics: boolean;
  onComplete: (mpin: string, enableBiometrics: boolean) => Promise<void>;
  onDismiss: () => Promise<void>;
}

const DIGITS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['', '0', 'DEL'],
] as const;

export function SetMpinModal({
  visible,
  biometricAvailable,
  initialBiometrics,
  onComplete,
  onDismiss,
}: SetMpinModalProps) {
  const { colors } = useWssTheme();
  const styles = useThemedStyles(createStyles);
  const reduced = useReducedMotion();
  const [firstPin, setFirstPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [step, setStep] = useState<'ENTER' | 'CONFIRM'>('ENTER');
  const [useBio, setUseBio] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const cardOpacity = useSharedValue(0);
  const cardScale = useSharedValue(0.94);

  useEffect(() => {
    if (!visible) return;
    setFirstPin('');
    setConfirmPin('');
    setStep('ENTER');
    setUseBio(false);
    setError(null);

    if (reduced) {
      cardOpacity.set(1);
      cardScale.set(1);
    } else {
      cardOpacity.set(0);
      cardScale.set(0.94);
      cardOpacity.set(withTiming(1, { duration: 420, easing: EASE_OUT }));
      cardScale.set(
        withSpring(1, { duration: 500, dampingRatio: 1, reduceMotion: ReduceMotion.System }),
      );
    }
  }, [cardOpacity, cardScale, initialBiometrics, reduced, visible]);

  const cardAnimStyle = useAnimatedStyle(() => ({
    opacity: cardOpacity.get(),
    transform: [{ scale: cardScale.get() }],
  }));

  const activePin = step === 'ENTER' ? firstPin : confirmPin;

  function pressKey(k: string) {
    if (!k) return;
    setError(null);
    if (k === 'DEL') {
      triggerHaptic('selection');
      if (step === 'ENTER') setFirstPin((p) => p.slice(0, -1));
      else setConfirmPin((p) => p.slice(0, -1));
      return;
    }

    if (activePin.length >= 4) return;
    triggerHaptic('selection');
    const next = activePin + k;
    if (step === 'ENTER') {
      setFirstPin(next);
      if (next.length === 4) {
        setStep('CONFIRM');
      }
    } else {
      setConfirmPin(next);
      if (next.length === 4) {
        if (next !== firstPin) {
          setError('PINs did not match. Try again.');
          setFirstPin('');
          setConfirmPin('');
          setStep('ENTER');
          return;
        }
        onComplete(next, useBio).catch(() => undefined);
      }
    }
  }

  return (
    <Modal visible={visible} transparent animationType="none" onRequestClose={onDismiss}>
      <View style={styles.backdrop}>
        <Animated.View style={[styles.card, cardAnimStyle]}>
          <View style={styles.iconRing}>
            <Ionicons name="keypad-outline" size={26} color={colors.primaryBright} />
          </View>
          <Text style={styles.title}>
            {step === 'ENTER' ? 'Create 4-Digit Quick mPIN' : 'Confirm Your mPIN'}
          </Text>
          <Text style={styles.subtitle}>
            {step === 'ENTER'
              ? 'Next time you open the app, unlock quickly like a banking app without re-typing your long password.'
              : 'Re-enter the 4 digits to lock in quick unlock.'}
          </Text>

          <View style={styles.dotsRow}>
            {[0, 1, 2, 3].map((i) => (
              <View
                key={i}
                style={[styles.dot, i < activePin.length && styles.dotFilled]}
              />
            ))}
          </View>

          {error && <Text style={styles.error}>{error}</Text>}

          {biometricAvailable && (
            <View style={styles.bioWrap}>
              <VaultSwitchRow
                icon="finger-print-outline"
                title="Also enable Fingerprint"
                value={useBio}
                onValueChange={setUseBio}
              />
            </View>
          )}

          <View style={styles.pad}>
            {DIGITS.map((row, ri) => (
              <View key={ri} style={styles.padRow}>
                {row.map((k, ci) =>
                  k === '' ? (
                    <View key={`empty-${ci}`} style={styles.padSpacer} />
                  ) : (
                    <PressableScale
                      key={k}
                      style={styles.padBtn}
                      onPress={() => pressKey(k)}
                    >
                      {k === 'DEL' ? (
                        <Ionicons name="backspace-outline" size={20} color={colors.textSoft} />
                      ) : (
                        <Text style={styles.padText}>{k}</Text>
                      )}
                    </PressableScale>
                  ),
                )}
              </View>
            ))}
          </View>

          <Pressable style={styles.laterBtn} onPress={onDismiss} hitSlop={10}>
            <Text style={styles.laterText}>Skip for Now</Text>
          </Pressable>
        </Animated.View>
      </View>
    </Modal>
  );
}

const createStyles = (c: WssColorPalette) => ({
  backdrop: {
    flex: 1,
    backgroundColor: c.modalBackdrop,
    justifyContent: 'center' as const,
    alignItems: 'center' as const,
    padding: 20,
  },
  card: {
    width: '100%' as const,
    maxWidth: 360,
    backgroundColor: c.bgElevated,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.xl,
    padding: 22,
    alignItems: 'center' as const,
    gap: 12,
  },
  iconRing: {
    width: 56,
    height: 56,
    borderRadius: 99,
    backgroundColor: c.primaryMuted,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  title: {
    color: c.text,
    fontSize: 19,
    fontWeight: '800' as const,
    letterSpacing: -0.3,
    textAlign: 'center' as const,
  },
  subtitle: {
    color: c.textMuted,
    fontSize: 12.5,
    lineHeight: 18,
    textAlign: 'center' as const,
  },
  dotsRow: {
    flexDirection: 'row' as const,
    gap: 16,
    marginVertical: 4,
  },
  dot: {
    width: 14,
    height: 14,
    borderRadius: 99,
    borderWidth: 1.5,
    borderColor: c.primaryBright,
  },
  dotFilled: {
    backgroundColor: c.primaryBright,
  },
  error: {
    color: c.dangerText,
    fontSize: 12.5,
    fontWeight: '600' as const,
  },
  bioWrap: {
    width: '100%' as const,
    backgroundColor: c.surface,
    borderRadius: WSS_RADIUS.md,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    paddingHorizontal: 12,
    paddingVertical: 4,
  },
  pad: {
    width: '100%' as const,
    maxWidth: 240,
    gap: 10,
  },
  padRow: {
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
  },
  padSpacer: {
    width: 62,
    height: 50,
  },
  padBtn: {
    width: 62,
    height: 50,
    borderRadius: WSS_RADIUS.md,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  padText: {
    color: c.text,
    fontSize: 20,
    fontWeight: '700' as const,
  },
  laterBtn: {
    paddingVertical: 6,
  },
  laterText: {
    color: c.textMuted,
    fontSize: 13,
    fontWeight: '600' as const,
  },
});
