import React from 'react';
import { Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { MobileVaultItem, MobileVaultItemType } from '../lib/mobile-vault-crypto';
import { generateTotpCode } from '../lib/totp';
import { WSS_RADIUS, useThemedStyles, useWssTheme, type WssColorPalette } from '../theme/wss-theme';
import { PressableScale } from './Motion';
import { IconButton, triggerHaptic } from './VaultUI';

export const ITEM_META: Record<
  MobileVaultItemType,
  { label: string; icon: keyof typeof Ionicons.glyphMap; tint: string }
> = {
  LOGIN: { label: 'Login', icon: 'key-outline', tint: '#8B5CF6' },
  AUTHENTICATOR: { label: '2FA Auth', icon: 'timer-outline', tint: '#22D3EE' },
  CARD: { label: 'Card', icon: 'card-outline', tint: '#0EA5E9' },
  WALLET: { label: 'Wallet', icon: 'wallet-outline', tint: '#10B981' },
  NOTE: { label: 'Note', icon: 'document-text-outline', tint: '#F59E0B' },
};

export function getPrimarySecret(item: MobileVaultItem): string | undefined {
  return (
    item.password ||
    item.totpSecret ||
    item.cardNumber ||
    item.seedPhrase ||
    item.customFields?.find((f) => f.kind === 'SECRET' || f.kind === 'PIN' || f.kind === 'CARD')
      ?.value ||
    item.customFields?.[0]?.value ||
    item.notes
  );
}

/**
 * Returns the live 6-digit OTP code for AUTHENTICATOR entries when copying from the vault list.
 */
export function getCopyablePrimarySecret(item: MobileVaultItem): string | undefined {
  if (item.type === 'AUTHENTICATOR' && item.totpSecret) {
    return generateTotpCode(item.totpSecret)?.code ?? item.totpSecret;
  }
  return getPrimarySecret(item);
}

function getSubtitle(item: MobileVaultItem): string {
  const tagPrefix = item.accountTag ? `${item.accountTag} • ` : '';
  if (item.type === 'LOGIN') {
    const base =
      item.username ||
      (item.customFields?.length ? `${item.customFields.length} linked fields` : 'No username');
    return `${tagPrefix}${base}`;
  }
  if (item.type === 'AUTHENTICATOR') {
    return `${tagPrefix}${item.username || item.issuer || '6-digit TOTP Authenticator'}`;
  }
  if (item.type === 'CARD') {
    const tail = item.cardNumber ? `•••• ${item.cardNumber.slice(-4)}` : 'Card';
    return `${tagPrefix}${item.expiry ? `${tail}  •  Exp ${item.expiry}` : tail}`;
  }
  if (item.type === 'WALLET') {
    if (!item.walletAddress) return `${tagPrefix}Crypto Wallet`;
    const addr =
      item.walletAddress.length > 16
        ? `${item.walletAddress.slice(0, 8)}...${item.walletAddress.slice(-6)}`
        : item.walletAddress;
    return `${tagPrefix}${addr}`;
  }
  const notePreview = item.notes
    ? `${item.notes.slice(0, 40)}${item.notes.length > 40 ? '…' : ''}`
    : 'Encrypted Note';
  return `${tagPrefix}${notePreview}`;
}

interface SecretCardProps {
  item: MobileVaultItem;
  sectionBadge?: string;
  selectionMode?: boolean;
  selected?: boolean;
  onPress: () => void;
  onLongPress?: () => void;
  onCopy: () => void;
}

/**
 * Virtualized-list-safe card (no row-level entering animation that flickers on scroll)
 * with decoupled body tap and sibling copy button.
 */
export function SecretCard({
  item,
  sectionBadge,
  selectionMode = false,
  selected = false,
  onPress,
  onLongPress,
  onCopy,
}: SecretCardProps) {
  const { colors } = useWssTheme();
  const styles = useThemedStyles(createStyles);
  const meta = ITEM_META[item.type];
  const secret = getCopyablePrimarySecret(item);
  const extraCount = item.customFields?.length ?? 0;

  return (
    <View style={[styles.card, selected && styles.cardSelected]}>
      <PressableScale
        containerStyle={{ flex: 1 }}
        hitSlop={0}
        style={styles.cardBodyTap}
        accessibilityLabel={selectionMode ? `Select ${item.title}` : `Open ${item.title}`}
        onPress={() => {
          triggerHaptic('light');
          onPress();
        }}
        onLongPress={
          onLongPress
            ? () => {
                triggerHaptic('selection');
                onLongPress();
              }
            : undefined
        }
      >
        {selectionMode ? (
          <View style={[styles.checkbox, selected && styles.checkboxSelected]}>
            {selected && <Ionicons name="checkmark" size={16} color={colors.onPrimary} />}
          </View>
        ) : (
          <View style={[styles.typeBadge, { borderColor: `${meta.tint}55` }]}>
            <Ionicons name={meta.icon} size={18} color={meta.tint} />
          </View>
        )}

        <View style={{ flex: 1, gap: 2 }}>
          <View style={styles.titleRow}>
            <Text style={styles.title} numberOfLines={1}>
              {item.title}
            </Text>
            {extraCount > 0 && (
              <View style={styles.fieldsBadge}>
                <Text style={styles.fieldsBadgeText}>+{extraCount}</Text>
              </View>
            )}
          </View>
          <Text style={styles.sub} numberOfLines={1}>
            {getSubtitle(item)}
          </Text>
          {sectionBadge ? (
            <Text style={styles.sectionPathText} numberOfLines={1}>
              {sectionBadge}
            </Text>
          ) : null}
        </View>
      </PressableScale>

      {!selectionMode && secret && (
        <IconButton
          icon="copy-outline"
          size={16}
          color={colors.primaryBright}
          variant="primaryMuted"
          accessibilityLabel={`Copy ${item.title} secret`}
          onPress={onCopy}
          style={styles.copyBtn}
        />
      )}

      {!selectionMode && <Ionicons name="chevron-forward" size={16} color={colors.textDim} />}
    </View>
  );
}

const createStyles = (c: WssColorPalette) => ({
  card: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 10,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.lg,
    paddingVertical: 11,
    paddingHorizontal: 13,
  },
  cardSelected: {
    borderColor: c.primaryBright,
    backgroundColor: c.surfaceHover,
  },
  cardBodyTap: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 12,
  },
  checkbox: {
    width: 26,
    height: 26,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: c.textDim,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    marginHorizontal: 8,
  },
  checkboxSelected: {
    backgroundColor: c.primary,
    borderColor: c.primaryBright,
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
  titleRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
  },
  title: {
    color: c.text,
    fontSize: 15,
    fontWeight: '700' as const,
    flexShrink: 1,
  },
  fieldsBadge: {
    backgroundColor: c.primaryMuted,
    borderRadius: WSS_RADIUS.pill,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  fieldsBadgeText: {
    color: c.primaryBright,
    fontSize: 10,
    fontWeight: '800' as const,
  },
  sub: {
    color: c.textMuted,
    fontSize: 12.5,
  },
  sectionPathText: {
    color: '#38BDF8',
    fontSize: 11,
    fontWeight: '600' as const,
  },
  copyBtn: {
    width: 36,
    height: 36,
    borderRadius: WSS_RADIUS.sm,
  },
});
