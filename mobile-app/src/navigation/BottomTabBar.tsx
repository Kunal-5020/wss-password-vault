import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { WSS_RADIUS, useThemedStyles, useWssTheme, type WssColorPalette } from '../theme/wss-theme';
import { triggerHaptic } from '../components/VaultUI';

export type MainTabKey = 'VAULT' | 'GENERATOR' | 'SECURITY' | 'SETTINGS';

const TABS: Array<{
  key: MainTabKey;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  activeIcon: keyof typeof Ionicons.glyphMap;
}> = [
  { key: 'VAULT', label: 'Vault', icon: 'shield-outline', activeIcon: 'shield-checkmark' },
  { key: 'GENERATOR', label: 'Generator', icon: 'sparkles-outline', activeIcon: 'sparkles' },
  { key: 'SECURITY', label: 'Security', icon: 'pulse-outline', activeIcon: 'pulse' },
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
  return (
    <View style={styles.bar}>
      {TABS.map((tab) => {
        const isActive = tab.key === active;
        return (
          <Pressable
            key={tab.key}
            style={[styles.tab, isActive && styles.tabActive]}
            onPress={() => {
              if (isActive) return;
              triggerHaptic('light');
              onSelect(tab.key);
            }}
          >
            <View>
              <Ionicons
                name={isActive ? tab.activeIcon : tab.icon}
                size={21}
                color={isActive ? colors.primaryBright : colors.textDim}
              />
              {tab.key === 'SECURITY' && securityBadge > 0 && (
                <View style={styles.badge}>
                  <Text style={styles.badgeText}>{securityBadge > 9 ? '9+' : securityBadge}</Text>
                </View>
              )}
            </View>
            <Text style={[styles.label, isActive && styles.labelActive]}>{tab.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const createStyles = (c: WssColorPalette) => ({
  bar: {
    flexDirection: 'row' as const,
    backgroundColor: c.bgElevated,
    borderTopWidth: 1,
    borderTopColor: c.surfaceBorder,
    paddingHorizontal: 10,
    paddingTop: 8,
    paddingBottom: 10,
    gap: 6,
  },
  tab: {
    flex: 1,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 3,
    paddingVertical: 6,
    borderRadius: WSS_RADIUS.md,
  },
  tabActive: {
    backgroundColor: c.primaryMuted,
  },
  label: {
    color: c.textDim,
    fontSize: 11,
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
