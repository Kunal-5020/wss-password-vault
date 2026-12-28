import React, { useEffect, useState } from 'react';
import { Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { WSS_RADIUS, useThemedStyles, useWssTheme, type WssColorPalette } from '../theme/wss-theme';
import { EASE_IN_OUT, PressableScale } from '../components/Motion';
import { triggerHaptic } from '../components/VaultUI';

export type MainTabKey = 'VAULT' | 'AUTHENTICATOR' | 'GENERATOR' | 'SECURITY' | 'SETTINGS';

const TABS: Array<{
  key: MainTabKey;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  activeIcon: keyof typeof Ionicons.glyphMap;
}> = [
  { key: 'VAULT', label: 'Vault', icon: 'shield-outline', activeIcon: 'shield-checkmark' },
  { key: 'AUTHENTICATOR', label: '2FA', icon: 'timer-outline', activeIcon: 'timer' },
  { key: 'GENERATOR', label: 'Generate', icon: 'sparkles-outline', activeIcon: 'sparkles' },
  { key: 'SECURITY', label: 'Health', icon: 'pulse-outline', activeIcon: 'pulse' },
  { key: 'SETTINGS', label: 'Settings', icon: 'settings-outline', activeIcon: 'settings' },
];

interface BottomTabBarProps {
  active: MainTabKey;
  securityBadge?: number;
  onSelect: (tab: MainTabKey) => void;
}

export function BottomTabBar({ active, securityBadge = 0, onSelect }: BottomTabBarProps) {
  const { colors } = useWssTheme();
  const styles = useThemedStyles(createStyles);
  const reduced = useReducedMotion();
  const [layouts, setLayouts] = useState<Record<string, { x: number; width: number }>>({});
  const indicatorX = useSharedValue(0);
  const indicatorW = useSharedValue(0);

  useEffect(() => {
    const activeLayout = layouts[active];
    if (!activeLayout) return;
    if (reduced || indicatorW.get() === 0) {
      indicatorX.set(activeLayout.x);
      indicatorW.set(activeLayout.width);
      return;
    }
    indicatorX.set(withTiming(activeLayout.x, { duration: 220, easing: EASE_IN_OUT }));
    indicatorW.set(withTiming(activeLayout.width, { duration: 220, easing: EASE_IN_OUT }));
  }, [active, indicatorW, indicatorX, layouts, reduced]);

  const indicatorStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: indicatorX.get() }],
    width: indicatorW.get(),
    opacity: indicatorW.get() > 0 ? 1 : 0,
  }));

  return (
    <View style={styles.bar}>
      <Animated.View style={[styles.activePill, indicatorStyle]} pointerEvents="none" />
      {TABS.map((tab) => {
        const isActive = tab.key === active;
        return (
          <View
            key={tab.key}
            style={{ flex: 1 }}
            onLayout={(e) => {
              const { x, width } = e.nativeEvent.layout;
              setLayouts((prev) => {
                const existing = prev[tab.key];
                if (existing && existing.x === x && existing.width === width) return prev;
                return { ...prev, [tab.key]: { x, width } };
              });
            }}
          >
            <PressableScale
              hitSlop={4}
              accessibilityLabel={`${tab.label} tab`}
              style={styles.tab}
              onPress={() => {
                if (isActive) return;
                triggerHaptic('selection');
                onSelect(tab.key);
              }}
            >
              <View>
                <Ionicons
                  name={isActive ? tab.activeIcon : tab.icon}
                  size={20}
                  color={isActive ? colors.primaryBright : colors.textDim}
                />
                {tab.key === 'SECURITY' && securityBadge > 0 && (
                  <View style={styles.badge}>
                    <Text style={styles.badgeText}>
                      {securityBadge > 9 ? '9+' : securityBadge}
                    </Text>
                  </View>
                )}
              </View>
              <Text
                style={[styles.label, isActive && styles.labelActive]}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.85}
              >
                {tab.label}
              </Text>
            </PressableScale>
          </View>
        );
      })}
    </View>
  );
}

const createStyles = (c: WssColorPalette) => ({
  bar: {
    position: 'relative' as const,
    flexDirection: 'row' as const,
    backgroundColor: c.bgElevated,
    borderTopWidth: 1,
    borderTopColor: c.surfaceBorder,
    paddingHorizontal: 8,
    paddingTop: 8,
    paddingBottom: 10,
    gap: 4,
  },
  activePill: {
    position: 'absolute' as const,
    top: 8,
    bottom: 10,
    left: 0,
    backgroundColor: c.primaryMuted,
    borderRadius: WSS_RADIUS.md,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
  },
  tab: {
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 3,
    paddingVertical: 7,
    borderRadius: WSS_RADIUS.md,
  },
  label: {
    color: c.textDim,
    fontSize: 10.5,
    fontWeight: '600' as const,
  },
  labelActive: {
    color: c.primaryBright,
    fontWeight: '700' as const,
  },
  badge: {
    position: 'absolute' as const,
    top: -4,
    right: -8,
    minWidth: 16,
    height: 16,
    borderRadius: 99,
    backgroundColor: c.warning,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    paddingHorizontal: 3,
  },
  badgeText: {
    color: '#050505',
    fontSize: 9,
    fontWeight: '800' as const,
  },
});
