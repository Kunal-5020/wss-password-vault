import React, { useEffect } from 'react';
import {
  BackHandler,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import Animated, {
  FadeIn,
  FadeOut,
  ReduceMotion,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WSS_RADIUS, useThemedStyles, type WssColorPalette } from '../theme/wss-theme';
import { EASE_OUT } from './Motion';

interface VaultModalProps {
  visible: boolean;
  onClose: () => void;
  children: React.ReactNode;
  maxWidth?: number;
}

/**
 * Root-overlay Reanimated dialog using KeyboardAvoidingView + ScrollView
 * (single keyboard handler — never nested with KeyboardAwareScrollView).
 */
export function VaultModal({
  visible,
  onClose,
  children,
  maxWidth = 420,
}: VaultModalProps) {
  const styles = useThemedStyles(createStyles);
  const reduced = useReducedMotion();
  const insets = useSafeAreaInsets();
  const cardScale = useSharedValue(reduced ? 1 : 0.94);

  useEffect(() => {
    if (!visible) return;
    if (reduced) {
      cardScale.set(1);
    } else {
      cardScale.set(0.94);
      cardScale.set(
        withSpring(1, { duration: 360, dampingRatio: 0.9, reduceMotion: ReduceMotion.System }),
      );
    }
  }, [cardScale, reduced, visible]);

  useEffect(() => {
    if (!visible) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      onClose();
      return true;
    });
    return () => sub.remove();
  }, [onClose, visible]);

  const cardAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: cardScale.get() }],
  }));

  if (!visible) return null;

  return (
    <Animated.View
      entering={FadeIn.duration(200).easing(EASE_OUT)}
      exiting={FadeOut.duration(160).easing(EASE_OUT)}
      style={styles.overlay}
    >
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
      <KeyboardAvoidingView
        behavior="padding"
        style={{ flex: 1, paddingTop: insets.top + 8, paddingBottom: insets.bottom + 8 }}
        pointerEvents="box-none"
      >
        <ScrollView
          contentContainerStyle={styles.scrollWrap}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.cardCenter}>
            <Animated.View style={[styles.card, { maxWidth }, cardAnimStyle]}>
              {children}
            </Animated.View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Animated.View>
  );
}

const createStyles = (c: WssColorPalette) => ({
  overlay: {
    position: 'absolute' as const,
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: c.modalBackdrop,
    zIndex: 140,
  },
  scrollWrap: {
    flexGrow: 1,
    justifyContent: 'center' as const,
    padding: 20,
  },
  cardCenter: {
    alignItems: 'center' as const,
    width: '100%' as const,
  },
  card: {
    width: '100%' as const,
    backgroundColor: c.bgElevated,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.xl,
    padding: 20,
    gap: 12,
  },
});
