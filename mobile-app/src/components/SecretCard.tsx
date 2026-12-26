import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { MobileVaultItem, MobileVaultItemType } from '../lib/mobile-vault-crypto';
import { WSS_RADIUS, useThemedStyles, useWssTheme, type WssColorPalette } from '../theme/wss-theme';
import { PressableScale } from './Motion';
import { triggerHaptic } from './VaultUI';

export const ITEM_META: Record<
  MobileVaultItemType,
  { label: string; icon: keyof typeof Ionicons.glyphMap; tint: string }
> = {
  LOGIN: { label: 'Login', icon: 'key-outline', tint: '#8B5CF6' },
  CARD: { label: 'Card', icon: 'card-outline', tint: '#0EA5E9' },
  WALLET: { label: 'Wallet', icon: 'wallet-outline', tint: '#10B981' },
  NOTE: { label: 'Note', icon: 'document-text-outline', tint: '#F59E0B' },
};

export function getPrimarySecret(item: MobileVaultItem): string | undefined {
  return item.password || item.cardNumber || item.seedPhrase || item.notes;
}

function getSubtitle(item: MobileVaultItem): string {
  if (item.type === 'LOGIN') return item.username || 'No username';
  if (item.type === 'CARD') {
    const tail = item.cardNumber ? `•••• ${item.cardNumber.slice(-4)}` : 'Card';
    return item.expiry ? `${tail}  •  Exp ${item.expiry}` : tail;
  }
  if (item.type === 'WALLET') {
    if (!item.walletAddress) return 'Crypto Wallet';
    return item.walletAddress.length > 16
      ? `${item.walletAddress.slice(0, 8)}...${item.walletAddress.slice(-6)}`
      : item.walletAddress;
  }
  return item.notes
    ? `${item.notes.slice(0, 42)}${item.notes.length > 42 ? '…' : ''}`
    : 'Encrypted Note';
}

interface SecretCardProps {
  item: MobileVaultItem;
  index?: number;
  onPress: () => void;
  onCopy: () => void;
}

export function SecretCard({ item, onPress, onCopy }: SecretCardProps) {
  const { colors } = useWssTheme();
  const styles = useThemedStyles(createStyles);
  const meta = ITEM_META[item.type];
  const secret = getPrimarySecret(item);

  return (
    <PressableScale
      style={styles.card}
      onPress={() => {
        triggerHaptic('light');
        onPress();
      }}
    >
      <View style={[styles.typeBadge, { borderColor: `${meta.tint}55` }]}>
        <Ionicons name={meta.icon} size={18} color={meta.tint} />
      </View>

      <View style={{ flex: 1 }}>
        <Text style={styles.title} numberOfLines={1}>
          {item.title}
        </Text>
        <Text style={styles.sub} numberOfLines={1}>
          {getSubtitle(item)}
        </Text>
      </View>

      {secret && (
        <Pressable
          style={styles.copyBtn}
          onPress={(e) => {
            e.stopPropagation?.();
            onCopy();
          }}
          hitSlop={10}
        >
          <Ionicons name="copy-outline" size={16} color={colors.primaryBright} />
        </Pressable>
      )}

      <Ionicons name="chevron-forward" size={16} color={colors.textDim} />
    </PressableScale>
  );
}

const createStyles = (c: WssColorPalette) => ({
  card: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 12,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.lg,
    padding: 13,
  },
  typeBadge: {
    width: 42,
    height: 42,
    borderRadius: WSS_RADIUS.sm,
    backgroundColor: c.bgElevated,
    borderWidth: 1,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  title: {
    color: c.text,
    fontSize: 15,
    fontWeight: '700' as const,
  },
  sub: {
    color: c.textMuted,
    fontSize: 12.5,
    marginTop: 2,
  },
  copyBtn: {
    width: 34,
    height: 34,
    borderRadius: WSS_RADIUS.sm,
    backgroundColor: c.primaryMuted,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
});
