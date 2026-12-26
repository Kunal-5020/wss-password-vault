import React, { useEffect, useRef } from 'react';
import { Animated, Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { MobileVaultItem } from '../lib/mobile-vault-crypto';
import { WSS_RADIUS, useThemedStyles, useWssTheme, type WssColorPalette } from '../theme/wss-theme';
import { getPrimarySecret } from './SecretCard';

interface QuickCopyDockProps {
  item: MobileVaultItem;
  onCopy: (label: string, val?: string) => void;
  onDismiss: () => void;
}

export function QuickCopyDock({ item, onCopy, onDismiss }: QuickCopyDockProps) {
  const { colors } = useWssTheme();
  const styles = useThemedStyles(createStyles);
  const slide = useRef(new Animated.Value(-10)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 220, useNativeDriver: true }),
      Animated.spring(slide, { toValue: 0, friction: 7, useNativeDriver: true }),
    ]).start();
  }, [item.id, opacity, slide]);

  const primary = getPrimarySecret(item);

  return (
    <Animated.View style={[styles.card, { opacity, transform: [{ translateY: slide }] }]}>
      <View style={styles.top}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Ionicons name="pin" size={14} color={colors.primaryBright} />
          <Text style={styles.label}>QUICK COPY • {item.title.toUpperCase()}</Text>
        </View>
        <Pressable onPress={onDismiss} hitSlop={8}>
          <Ionicons name="close" size={18} color={colors.textMuted} />
        </Pressable>
      </View>

      <View style={styles.row}>
        {item.username && (
          <Pressable
            style={styles.secondaryBtn}
            onPress={() => onCopy('Username', item.username)}
          >
            <Ionicons name="person-outline" size={14} color={colors.textSoft} />
            <Text style={styles.secondaryBtnText}>Copy User</Text>
          </Pressable>
        )}
        {primary && (
          <Pressable style={styles.primaryMiniBtn} onPress={() => onCopy('Secret', primary)}>
            <Ionicons name="copy-outline" size={14} color={colors.onPrimary} />
            <Text style={styles.primaryMiniBtnText}>Copy Secret</Text>
          </Pressable>
        )}
      </View>
    </Animated.View>
  );
}

const createStyles = (c: WssColorPalette) => ({
  card: {
    marginHorizontal: 18,
    marginBottom: 10,
    backgroundColor: c.primaryDark,
    borderWidth: 1,
    borderColor: c.primaryBright,
    borderRadius: WSS_RADIUS.md,
    padding: 12,
    gap: 10,
  },
  top: {
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
    alignItems: 'center' as const,
  },
  label: {
    color: c.textSoft,
    fontSize: 11,
    fontWeight: '800' as const,
    letterSpacing: 0.7,
  },
  row: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 8,
    flexWrap: 'wrap' as const,
  },
  primaryMiniBtn: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 5,
    backgroundColor: c.primary,
    borderRadius: WSS_RADIUS.sm,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  primaryMiniBtnText: {
    color: c.onPrimary,
    fontSize: 12.5,
    fontWeight: '700' as const,
  },
  secondaryBtn: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 5,
    backgroundColor: c.bgElevated,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.sm,
    paddingHorizontal: 11,
    paddingVertical: 8,
  },
  secondaryBtnText: {
    color: c.textSoft,
    fontSize: 12.5,
    fontWeight: '600' as const,
  },
});
