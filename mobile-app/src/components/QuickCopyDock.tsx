import React from 'react';
import { Text, View } from 'react-native';
import Animated, { FadeInDown, FadeOutUp } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import type { MobileVaultItem } from '../lib/mobile-vault-crypto';
import { WSS_RADIUS, useThemedStyles, useWssTheme, type WssColorPalette } from '../theme/wss-theme';
import { EASE_OUT } from './Motion';
import { getPrimarySecret } from './SecretCard';
import { IconButton, SecondaryButton } from './VaultUI';

interface QuickCopyDockProps {
  item: MobileVaultItem;
  onCopy: (label: string, val?: string) => void;
  onDismiss: () => void;
}

export function QuickCopyDock({ item, onCopy, onDismiss }: QuickCopyDockProps) {
  const { colors } = useWssTheme();
  const styles = useThemedStyles(createStyles);
  const primary = getPrimarySecret(item);

  return (
    <Animated.View
      entering={FadeInDown.duration(260).easing(EASE_OUT)}
      exiting={FadeOutUp.duration(180).easing(EASE_OUT)}
      style={styles.card}
    >
      <View style={styles.top}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
          <Ionicons name="pin" size={14} color={colors.primaryBright} />
          <Text style={styles.label} numberOfLines={1}>
            QUICK COPY • {item.title.toUpperCase()}
          </Text>
        </View>
        <IconButton
          icon="close"
          size={16}
          color={colors.textMuted}
          variant="elevated"
          accessibilityLabel="Unpin quick copy"
          onPress={onDismiss}
          style={styles.closeBtn}
        />
      </View>

      <View style={styles.row}>
        {item.username && (
          <SecondaryButton
            compact
            icon="person-outline"
            label="Copy User"
            onPress={() => onCopy('Username', item.username)}
          />
        )}
        {primary && (
          <SecondaryButton
            compact
            icon="copy-outline"
            label="Copy Secret"
            style={styles.copySecretBtn}
            onPress={() => onCopy('Secret', primary)}
          />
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
    gap: 8,
  },
  label: {
    color: c.textSoft,
    fontSize: 11,
    fontWeight: '800' as const,
    letterSpacing: 0.7,
    flex: 1,
  },
  closeBtn: {
    width: 30,
    height: 30,
    borderRadius: WSS_RADIUS.sm,
  },
  row: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 8,
    flexWrap: 'wrap' as const,
  },
  copySecretBtn: {
    backgroundColor: c.primaryMuted,
    borderColor: c.primaryBright,
  },
});
