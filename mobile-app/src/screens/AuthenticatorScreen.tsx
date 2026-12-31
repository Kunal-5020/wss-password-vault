import React, { useEffect, useMemo, useState } from 'react';
import { FlatList, Platform, Text, View } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import type { MobileVaultItem } from '../lib/mobile-vault-crypto';
import { generateTotpCode } from '../lib/totp';
import { WSS_RADIUS, useThemedStyles, useWssTheme, type WssColorPalette } from '../theme/wss-theme';
import { PressableScale } from '../components/Motion';
import {
  IconButton,
  PrimaryGradientButton,
  triggerHaptic,
  VaultTextField,
} from '../components/VaultUI';

interface AuthenticatorScreenProps {
  items: MobileVaultItem[];
  onCopy: (label: string, val?: string) => void;
  onSelectItem: (item: MobileVaultItem) => void;
  onAddAuthenticator: () => void;
  onScanQr?: () => void;
}

/**
 * Google-Authenticator-style live 2FA view displaying all AUTHENTICATOR entries
 * and LOGIN items with a TOTP secret, ticking every second offline.
 */
export function AuthenticatorScreen({
  items,
  onCopy,
  onSelectItem,
  onAddAuthenticator,
  onScanQr,
}: AuthenticatorScreenProps) {
  const { colors } = useWssTheme();
  const styles = useThemedStyles(createStyles);
  const [search, setSearch] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  const totpItems = useMemo(() => {
    return items.filter((it) => {
      const hasSecret = Boolean(
        it.totpSecret?.trim() ||
          it.customFields?.some((f) => f.kind === 'TOTP' && f.value.trim()),
      );
      if (!hasSecret) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        it.title.toLowerCase().includes(q) ||
        (it.issuer && it.issuer.toLowerCase().includes(q)) ||
        (it.username && it.username.toLowerCase().includes(q)) ||
        (it.accountTag && it.accountTag.toLowerCase().includes(q))
      );
    });
  }, [items, search]);

  useEffect(() => {
    if (totpItems.length === 0) return;
    setNowMs(Date.now());
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [totpItems.length]);

  return (
    <View style={styles.container}>
      <View style={styles.topArea}>
        <View style={styles.headingRow}>
          <View style={{ flex: 1 }}>
            <Text style={styles.heading}>Authenticator</Text>
            <Text style={styles.subheading}>
              Offline 6-digit 2FA verification codes • Refreshes every 30s
            </Text>
          </View>
          {onScanQr && (
            <IconButton
              icon="qr-code-outline"
              size={18}
              color="#22D3EE"
              variant="primaryMuted"
              accessibilityLabel="Scan 2FA QR code"
              onPress={onScanQr}
            />
          )}
          <View style={styles.countPill}>
            <Ionicons name="timer-outline" size={13} color="#22D3EE" />
            <Text style={styles.countText}>{totpItems.length}</Text>
          </View>
        </View>

        <VaultTextField
          icon="search-outline"
          placeholder="Search 2FA accounts (e.g. Google, LinkedIn)..."
          value={search}
          onChangeText={setSearch}
          trailingAction={search ? { label: 'Clear', onPress: () => setSearch('') } : undefined}
        />
      </View>

      <FlatList
        data={totpItems}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        renderItem={({ item }) => {
          const rawSecret =
            item.totpSecret?.trim() ||
            item.customFields?.find((f) => f.kind === 'TOTP' && f.value.trim())?.value ||
            '';
          const totp = generateTotpCode(rawSecret, nowMs);
          if (!totp) return null;

          const expiringSoon = totp.secondsRemaining <= 5;
          const pct = Math.max(4, Math.round((totp.secondsRemaining / totp.period) * 100));
          const displayIssuer = item.issuer || item.title;
          const displaySub = [item.accountTag, item.username].filter(Boolean).join(' • ');

          return (
            <View style={styles.tokenCard}>
              <PressableScale
                containerStyle={{ flex: 1 }}
                accessibilityLabel={`Copy 2FA code for ${displayIssuer}`}
                onPress={() => {
                  triggerHaptic('success');
                  onCopy(`${displayIssuer} 2FA`, totp.code);
                }}
              >
                <View style={styles.tokenHeader}>
                  <View style={styles.issuerRow}>
                    <Text style={styles.issuerName} numberOfLines={1}>
                      {displayIssuer}
                    </Text>
                    {item.accountTag ? (
                      <View style={styles.tagPill}>
                        <Text style={styles.tagText}>{item.accountTag}</Text>
                      </View>
                    ) : null}
                  </View>
                  {displaySub ? (
                    <Text style={styles.accountSub} numberOfLines={1}>
                      {displaySub}
                    </Text>
                  ) : null}
                </View>

                <View style={styles.codeRow}>
                  <Text style={[styles.otpCode, expiringSoon && { color: colors.warning }]}>
                    {totp.code.slice(0, 3)} {totp.code.slice(3)}
                  </Text>
                  <View
                    style={[
                      styles.timerBadge,
                      expiringSoon && {
                        backgroundColor: 'rgba(245, 158, 11, 0.16)',
                        borderColor: colors.warning,
                      },
                    ]}
                  >
                    <Text
                      style={[
                        styles.timerText,
                        expiringSoon && { color: colors.warning },
                      ]}
                    >
                      {totp.secondsRemaining}s
                    </Text>
                  </View>
                </View>

                <View style={styles.progressTrack}>
                  <View
                    style={[
                      styles.progressFill,
                      {
                        width: `${pct}%`,
                        backgroundColor: expiringSoon ? colors.warning : '#22D3EE',
                      },
                    ]}
                  />
                </View>
              </PressableScale>

              <IconButton
                icon="ellipsis-vertical"
                size={17}
                color={colors.textMuted}
                variant="elevated"
                accessibilityLabel={`Inspect ${displayIssuer} details`}
                onPress={() => onSelectItem(item)}
                style={styles.detailBtn}
              />
            </View>
          );
        }}
        ListEmptyComponent={
          <View style={styles.emptyCard}>
            <View style={styles.emptyIcon}>
              <Ionicons name="timer-outline" size={32} color="#22D3EE" />
            </View>
            <Text style={styles.emptyTitle}>
              {search ? 'No matching 2FA codes' : 'No Authenticator Keys Yet'}
            </Text>
            <Text style={styles.emptyBody}>
              Add any TOTP setup key or otpauth:// secret to generate 6-digit verification codes
              offline — just like Google Authenticator.
            </Text>
            {!search && (
              <View style={{ width: '100%', marginTop: 6 }}>
                <PrimaryGradientButton
                  label="Add 2FA Key"
                  icon="add-circle-outline"
                  onPress={onAddAuthenticator}
                />
              </View>
            )}
          </View>
        }
      />

      <PressableScale
        containerStyle={styles.fabWrap}
        accessibilityLabel="Add 2FA Authenticator key"
        hitSlop={12}
        onPress={() => {
          triggerHaptic('light');
          onAddAuthenticator();
        }}
      >
        <LinearGradient
          colors={['#22D3EE', colors.primary]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.fab}
        >
          <Ionicons name="add" size={28} color={colors.onPrimary} />
        </LinearGradient>
      </PressableScale>
    </View>
  );
}

const createStyles = (c: WssColorPalette) => ({
  container: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  topArea: {
    paddingHorizontal: 18,
    paddingTop: 14,
    paddingBottom: 6,
    gap: 10,
  },
  headingRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: 12,
  },
  heading: {
    color: c.text,
    fontSize: 24,
    fontWeight: '800' as const,
    letterSpacing: -0.5,
  },
  subheading: {
    color: c.textMuted,
    fontSize: 12.5,
    marginTop: 2,
  },
  countPill: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 5,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.pill,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  countText: {
    color: c.textSoft,
    fontSize: 13,
    fontWeight: '800' as const,
  },
  listContent: {
    padding: 18,
    paddingTop: 8,
    gap: 12,
    paddingBottom: 96,
  },
  tokenCard: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 10,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.xl,
    padding: 15,
  },
  tokenHeader: {
    gap: 3,
    marginBottom: 8,
  },
  issuerRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 8,
    flexWrap: 'wrap' as const,
  },
  issuerName: {
    color: c.text,
    fontSize: 16,
    fontWeight: '800' as const,
  },
  tagPill: {
    backgroundColor: c.primaryMuted,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.pill,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  tagText: {
    color: c.primaryBright,
    fontSize: 10.5,
    fontWeight: '700' as const,
  },
  accountSub: {
    color: c.textMuted,
    fontSize: 12.5,
  },
  codeRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    marginBottom: 10,
  },
  otpCode: {
    color: '#22D3EE',
    fontSize: 28,
    fontWeight: '800' as const,
    letterSpacing: 2.2,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  timerBadge: {
    backgroundColor: 'rgba(34, 211, 238, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(34, 211, 238, 0.35)',
    borderRadius: WSS_RADIUS.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  timerText: {
    color: '#22D3EE',
    fontSize: 12,
    fontWeight: '800' as const,
  },
  progressTrack: {
    height: 4,
    borderRadius: 99,
    backgroundColor: c.surfaceBorder,
    overflow: 'hidden' as const,
  },
  progressFill: {
    height: '100%' as const,
    borderRadius: 99,
  },
  detailBtn: {
    width: 36,
    height: 36,
  },
  emptyCard: {
    backgroundColor: c.bgElevated,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.xl,
    padding: 26,
    alignItems: 'center' as const,
    gap: 10,
    marginTop: 18,
  },
  emptyIcon: {
    width: 64,
    height: 64,
    borderRadius: 99,
    backgroundColor: 'rgba(34, 211, 238, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(34, 211, 238, 0.3)',
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  emptyTitle: {
    color: c.text,
    fontSize: 18,
    fontWeight: '700' as const,
  },
  emptyBody: {
    color: c.textMuted,
    fontSize: 13,
    textAlign: 'center' as const,
    lineHeight: 19,
  },
  fabWrap: {
    position: 'absolute' as const,
    right: 20,
    bottom: 16,
    zIndex: 20,
  },
  fab: {
    width: 58,
    height: 58,
    borderRadius: 99,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
    shadowColor: '#22D3EE',
    shadowOpacity: 0.45,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 10,
  },
});
