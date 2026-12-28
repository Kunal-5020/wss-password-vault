import React, { createContext, useContext, useMemo } from 'react';
import {
  StyleSheet,
  useColorScheme,
  type ImageStyle,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

type NamedStyles<T> = { [P in keyof T]: ViewStyle | TextStyle | ImageStyle };

export type VaultColorScheme = 'DARK' | 'LIGHT' | 'SYSTEM';

export interface WssColorPalette {
  bg: string;
  bgElevated: string;
  surface: string;
  surfaceHover: string;
  surfaceBorder: string;
  surfaceBorderActive: string;

  primary: string;
  primaryBright: string;
  primaryDeep: string;
  primaryDark: string;
  primaryMuted: string;

  text: string;
  onPrimary: string;
  textSoft: string;
  textMuted: string;
  textDim: string;

  success: string;
  successText: string;
  successMuted: string;
  warning: string;
  danger: string;
  dangerText: string;
  dangerMuted: string;
  modalBackdrop: string;
}

/**
 * Design tokens aligned with Web Social Studio (websocialstudio.com)
 * Electric Violet (#8A2BE2), Bright Lavender (#B667FF), Deep Plum (#2D0C5E),
 * paired with Dark Obsidian and Crisp Light Porcelain palettes.
 */
export const WSS_DARK_COLORS: WssColorPalette = {
  bg: '#07060D',
  bgElevated: 'rgba(15, 12, 26, 0.90)',
  surface: 'rgba(22, 18, 38, 0.80)',
  surfaceHover: 'rgba(34, 27, 58, 0.94)',
  surfaceBorder: 'rgba(167, 139, 250, 0.20)',
  surfaceBorderActive: '#A78BFA',

  primary: '#7C3AED',
  primaryBright: '#A78BFA',
  primaryDeep: '#4C1D95',
  primaryDark: 'rgba(36, 18, 72, 0.94)',
  primaryMuted: 'rgba(124, 58, 237, 0.16)',

  text: '#F9FAFB',
  onPrimary: '#FFFFFF',
  textSoft: '#EDE9FE',
  textMuted: '#B2A8CE',
  textDim: '#7F759E',

  success: '#22C55E',
  successText: '#86EFAC',
  successMuted: 'rgba(34, 197, 94, 0.14)',
  warning: '#F59E0B',
  danger: '#EF4444',
  dangerText: '#FCA5A5',
  dangerMuted: 'rgba(239, 68, 68, 0.14)',
  modalBackdrop: 'rgba(4, 3, 9, 0.88)',
};

export const WSS_LIGHT_COLORS: WssColorPalette = {
  bg: '#F3EFFC',
  bgElevated: 'rgba(255, 255, 255, 0.88)',
  surface: 'rgba(255, 255, 255, 0.82)',
  surfaceHover: '#EFE9FE',
  surfaceBorder: 'rgba(109, 40, 217, 0.18)',
  surfaceBorderActive: '#7C3AED',

  primary: '#7C3AED',
  primaryBright: '#6D28D9',
  primaryDeep: '#5B21B6',
  primaryDark: 'rgba(237, 233, 254, 0.96)',
  primaryMuted: 'rgba(124, 58, 237, 0.12)',

  text: '#130E24',
  onPrimary: '#FFFFFF',
  textSoft: '#291E4D',
  textMuted: '#5B517D',
  textDim: '#7C729E',

  success: '#16A34A',
  successText: '#15803D',
  successMuted: 'rgba(22, 163, 74, 0.14)',
  warning: '#D97706',
  danger: '#DC2626',
  dangerText: '#B91C1C',
  dangerMuted: 'rgba(220, 38, 38, 0.12)',
  modalBackdrop: 'rgba(15, 10, 30, 0.56)',
};

// Backwards-compatible default palette export
export const WSS_COLORS = WSS_DARK_COLORS;

export const WSS_RADIUS = {
  sm: 10,
  md: 14,
  lg: 18,
  xl: 24,
  pill: 999,
} as const;

interface WssThemeContextValue {
  scheme: VaultColorScheme;
  isDark: boolean;
  colors: WssColorPalette;
}

const ThemeContext = createContext<WssThemeContextValue>({
  scheme: 'DARK',
  isDark: true,
  colors: WSS_DARK_COLORS,
});

export function WssThemeProvider({
  scheme,
  children,
}: {
  scheme: VaultColorScheme;
  children: React.ReactNode;
}) {
  const systemScheme = useColorScheme();
  const isDark = scheme === 'SYSTEM' ? systemScheme !== 'light' : scheme === 'DARK';
  const value = useMemo<WssThemeContextValue>(
    () => ({
      scheme,
      isDark,
      colors: isDark ? WSS_DARK_COLORS : WSS_LIGHT_COLORS,
    }),
    [isDark, scheme],
  );
  return React.createElement(ThemeContext.Provider, { value }, children);
}

export function useWssTheme(): WssThemeContextValue {
  return useContext(ThemeContext);
}

export function useThemedStyles<T extends NamedStyles<T>>(
  factory: (colors: WssColorPalette, isDark: boolean) => T,
): T {
  const { colors, isDark } = useWssTheme();
  return useMemo(() => StyleSheet.create(factory(colors, isDark)), [colors, factory, isDark]);
}
