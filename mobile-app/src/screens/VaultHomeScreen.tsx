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
import { SetMpinModal } from './SetMpinModal';

interface VaultHomeScreenProps {
  session: MobileVaultSession;
  items: MobileVaultItem[];
  pinned: MobileVaultItem | null;
  onDismissPin: () => void;
  showMpinModal: boolean;
  biometricAvailable: boolean;
  initialBiometrics: boolean;
  onCompleteMpinSetup: (mpin: string, enableBiometrics: boolean) => Promise<void>;
  onDismissMpinSetup: () => Promise<void>;
  onCopy: (label: string, val?: string) => void;
  onSelectItem: (item: MobileVaultItem) => void;
  onOpenAdd: () => void;
}

export function VaultHomeScreen({
  session,
  items,
  pinned,
  onDismissPin,
  showMpinModal,
  biometricAvailable,
  initialBiometrics,
  onCompleteMpinSetup,
  onDismissMpinSetup,
  onCopy,
  onSelectItem,
  onOpenAdd,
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
          <Text style={styles.title}>ZeroKeep</Text>
        </View>

        <View style={styles.modeChip}>
          <View
            style={[
              styles.modeDot,
              {
                backgroundColor:
                  session.mode === 'LOCAL_ONLY' ? colors.primaryBright : colors.success,
              },
            ]}
          />
          <Text style={styles.modeChipText}>
            {session.mode === 'LOCAL_ONLY' ? 'Phone Only' : 'Synced • E2EE'}
          </Text>
        </View>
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
            const count =
              t === 'ALL' ? items.length : items.filter((item) => item.type === t).length;
            return (
              <Pressable
                key={t}
                onPress={() => {
                  triggerHaptic('selection');
                  setFilterType(t);
                }}
                hitSlop={6}
                style={[styles.filterPill, active && styles.filterPillActive]}
              >
                <Text style={[styles.filterText, active && styles.filterTextActive]}>
                  {t === 'ALL' ? 'All' : ITEM_META[t].label} ({count})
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
                ? 'Save logins, cards, crypto seed phrases, or private notes encrypted on-device.'
                : 'Try clearing your search or switching category filters.'}
            </Text>
            {items.length === 0 && (
              <PrimaryGradientButton
                label="Add Your First Secret"
                icon="add-circle-outline"
                onPress={onOpenAdd}
                style={{ width: '100%', marginTop: 6 }}
              />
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

      <PressableScale
        style={styles.fabOuter}
        onPress={() => {
          triggerHaptic('light');
          onOpenAdd();
        }}
      >
        <LinearGradient
          colors={[colors.primaryBright, colors.primary]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.fabInner}
        >
          <Ionicons name="add" size={28} color={colors.onPrimary} />
        </LinearGradient>
      </PressableScale>

      <SetMpinModal
        visible={showMpinModal}
        biometricAvailable={biometricAvailable}
        initialBiometrics={initialBiometrics}
        onComplete={onCompleteMpinSetup}
        onDismiss={onDismissMpinSetup}
      />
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
  },
  title: {
    color: c.text,
    fontSize: 23,
    fontWeight: '800' as const,
    letterSpacing: -0.4,
  },
  modeChip: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.pill,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  modeDot: {
    width: 7,
    height: 7,
    borderRadius: 99,
  },
  modeChipText: {
    color: c.textSoft,
    fontSize: 11.5,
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
    paddingHorizontal: 18,
    paddingTop: 6,
    paddingBottom: 92,
    gap: 10,
  },
  emptyCard: {
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.xl,
    padding: 24,
    alignItems: 'center' as const,
    gap: 10,
    marginTop: 12,
  },
  emptyTitle: {
    color: c.text,
    fontSize: 17,
    fontWeight: '700' as const,
  },
  emptyBody: {
    color: c.textMuted,
    fontSize: 13,
    textAlign: 'center' as const,
    lineHeight: 19,
  },
  fabOuter: {
    position: 'absolute' as const,
    right: 20,
    bottom: 20,
    borderRadius: 99,
    overflow: 'hidden' as const,
    shadowColor: c.primary,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.45,
    shadowRadius: 12,
    elevation: 8,
  },
  fabInner: {
    width: 56,
    height: 56,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
});
