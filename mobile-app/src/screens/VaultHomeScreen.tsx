import React, { useMemo, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import type { MobileVaultItem, MobileVaultItemType } from '../lib/mobile-vault-crypto';
import type { MobileVaultSession } from '../lib/mobile-vault-storage';
import { WSS_RADIUS, useThemedStyles, useWssTheme, type WssColorPalette } from '../theme/wss-theme';
import { AnimatedWssLogo } from '../components/AnimatedWssLogo';
import { PressableScale } from '../components/Motion';
import { QuickCopyDock } from '../components/QuickCopyDock';
import { getPrimarySecret, ITEM_META, SecretCard } from '../components/SecretCard';
import { PrimaryGradientButton, triggerHaptic, VaultTextField } from '../components/VaultUI';

interface VaultHomeScreenProps {
  session: MobileVaultSession;
  items: MobileVaultItem[];
  pinned: MobileVaultItem | null;
  onDismissPin: () => void;
  onCopy: (label: string, val?: string) => void;
  onSelectItem: (item: MobileVaultItem) => void;
  onOpenAdd: () => void;
  onOpenImport: () => void;
  onLockNow: () => void;
  onOpenLockSettings: () => void;
}

export function VaultHomeScreen({
  session,
  items,
  pinned,
  onDismissPin,
  onCopy,
  onSelectItem,
  onOpenAdd,
  onOpenImport,
  onLockNow,
  onOpenLockSettings,
}: VaultHomeScreenProps) {
  const { colors } = useWssTheme();
  const styles = useThemedStyles(createStyles);
  const reduced = useReducedMotion();
  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState<MobileVaultItemType | 'ALL'>('ALL');
  const scrollY = useSharedValue(0);

  const onScroll = useAnimatedScrollHandler((e) => {
    scrollY.set(e.contentOffset.y);
  });

  const headerDepthStyle = useAnimatedStyle(() => {
    if (reduced) return {};
    return {
      opacity: interpolate(scrollY.get(), [0, 72], [1, 0.86], Extrapolation.CLAMP),
      transform: [
        { translateY: interpolate(scrollY.get(), [0, 72], [0, -4], Extrapolation.CLAMP) },
        { scale: interpolate(scrollY.get(), [0, 72], [1, 0.985], Extrapolation.CLAMP) },
      ],
    };
  });

  const visible = useMemo(() => {
    return items.filter((it) => {
      if (filterType !== 'ALL' && it.type !== filterType) return false;
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        it.title.toLowerCase().includes(q) ||
        (it.username && it.username.toLowerCase().includes(q))
      );
    });
  }, [items, filterType, search]);

  return (
    <View style={styles.container}>
      <Animated.View style={[styles.header, headerDepthStyle]}>
        <View style={styles.brandGroup}>
          <AnimatedWssLogo size={40} unlocked showOrbit={false} />
          <View>
            <Text style={styles.title}>
              zero<Text style={styles.titleKeep}>keep</Text>
            </Text>
            <Text style={styles.greetingSub} numberOfLines={1}>
              {session.displayName} • Offline
            </Text>
          </View>
        </View>

        {session.lockMode !== 'NONE' ? (
          <PressableScale
            style={styles.lockBtn}
            onPress={() => {
              triggerHaptic('light');
              onLockNow();
            }}
          >
            <Ionicons name="lock-closed-outline" size={14} color={colors.primaryBright} />
            <Text style={styles.lockBtnText}>Lock</Text>
          </PressableScale>
        ) : (
          <PressableScale
            style={styles.modeChip}
            onPress={() => {
              triggerHaptic('light');
              onOpenLockSettings();
            }}
          >
            <Ionicons name="shield-outline" size={13} color={colors.textSoft} />
            <Text style={styles.modeChipText}>Add Lock</Text>
          </PressableScale>
        )}
      </Animated.View>

      {pinned && (
        <QuickCopyDock item={pinned} onCopy={onCopy} onDismiss={onDismissPin} />
      )}

      <View style={styles.searchWrap}>
        <VaultTextField
          icon="search-outline"
          placeholder="Search logins, cards, wallets..."
          value={search}
          onChangeText={setSearch}
          trailingAction={
            search ? { label: 'Clear', onPress: () => setSearch('') } : undefined
          }
        />

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {(['ALL', 'LOGIN', 'CARD', 'WALLET', 'NOTE'] as const).map((t) => {
            const active = filterType === t;
            return (
              <Pressable
                key={t}
                style={[styles.filterPill, active && styles.filterPillActive]}
                onPress={() => {
                  triggerHaptic('selection');
                  setFilterType(t);
                }}
              >
                <Text style={[styles.filterText, active && styles.filterTextActive]}>
                  {t === 'ALL' ? `All (${items.length})` : ITEM_META[t].label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <Animated.ScrollView
        onScroll={onScroll}
        scrollEventThrottle={16}
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
      >
        {visible.length === 0 ? (
          <View style={styles.emptyCard}>
            <AnimatedWssLogo size={76} showOrbit />
            <Text style={styles.emptyTitle}>
              {items.length === 0 ? 'Your vault is empty' : 'No matching secrets'}
            </Text>
            <Text style={styles.emptyBody}>
              {items.length === 0
                ? 'Save logins, cards, crypto seed phrases, or private notes encrypted strictly on this phone.'
                : 'Try clearing your search or switching category filters.'}
            </Text>
            {items.length === 0 && (
              <View style={{ width: '100%', gap: 10, marginTop: 6 }}>
                <PrimaryGradientButton
                  label="Add Your First Secret"
                  icon="add-circle-outline"
                  onPress={onOpenAdd}
                />
                <Pressable
                  style={styles.importSecondaryBtn}
                  onPress={() => {
                    triggerHaptic('light');
                    onOpenImport();
                  }}
                >
                  <Ionicons name="cloud-download-outline" size={16} color={colors.primaryBright} />
                  <Text style={styles.importSecondaryText}>Import Backup From Another Phone</Text>
                </Pressable>
              </View>
            )}
          </View>
        ) : (
          visible.map((item, idx) => (
            <SecretCard
              key={item.id}
              item={item}
              index={idx}
              onPress={() => onSelectItem(item)}
              onCopy={() => onCopy(item.title, getPrimarySecret(item))}
            />
          ))
        )}
      </Animated.ScrollView>

      <PressableScale onPress={onOpenAdd} style={styles.fabWrap}>
        <LinearGradient
          colors={[colors.primaryBright, colors.primary]}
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
  header: {
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
    alignItems: 'center' as const,
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 12,
  },
  brandGroup: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 10,
    flex: 1,
  },
  title: {
    color: c.text,
    fontSize: 23,
    fontWeight: '800' as const,
    letterSpacing: -0.5,
  },
  titleKeep: {
    color: c.textSoft,
    fontWeight: '400' as const,
  },
  greetingSub: {
    color: c.textMuted,
    fontSize: 11.5,
    fontWeight: '600' as const,
    maxWidth: 180,
  },
  lockBtn: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
    backgroundColor: c.primaryMuted,
    borderWidth: 1,
    borderColor: c.primaryBright,
    borderRadius: WSS_RADIUS.pill,
    paddingHorizontal: 13,
    paddingVertical: 7,
  },
  lockBtnText: {
    color: c.primaryBright,
    fontSize: 12.5,
    fontWeight: '800' as const,
  },
  modeChip: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.pill,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  modeChipText: {
    color: c.textSoft,
    fontSize: 12,
    fontWeight: '700' as const,
  },
  searchWrap: {
    paddingHorizontal: 18,
    gap: 10,
    marginBottom: 6,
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
  listContent: {
    padding: 18,
    paddingTop: 8,
    gap: 10,
    paddingBottom: 96,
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
  importSecondaryBtn: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 8,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.md,
    paddingVertical: 12,
  },
  importSecondaryText: {
    color: c.primaryBright,
    fontSize: 13.5,
    fontWeight: '700' as const,
  },
  fabWrap: {
    position: 'absolute' as const,
    right: 20,
    bottom: 16,
  },
  fab: {
    width: 58,
    height: 58,
    borderRadius: 99,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
    shadowColor: c.primaryBright,
    shadowOpacity: 0.45,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 10,
  },
});
