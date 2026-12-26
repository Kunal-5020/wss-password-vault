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
  bg: '#08060E',
  bgElevated: 'rgba(17, 14, 28, 0.86)',
  surface: 'rgba(24, 19, 42, 0.78)',
  surfaceHover: 'rgba(36, 28, 60, 0.92)',
  surfaceBorder: 'rgba(182, 103, 255, 0.22)',
  surfaceBorderActive: '#B667FF',

  primary: '#8A2BE2',
  primaryBright: '#B667FF',
  primaryDeep: '#5818AD',
  primaryDark: 'rgba(45, 12, 94, 0.92)',
  primaryMuted: 'rgba(138, 43, 226, 0.18)',

  text: '#FFFFFF',
  onPrimary: '#FFFFFF',
  textSoft: '#F4ECFF',
  textMuted: '#B8AED4',
  textDim: '#8A80AA',

  success: '#22C55E',
  successText: '#86EFAC',
  successMuted: 'rgba(34, 197, 94, 0.16)',
  warning: '#F59E0B',
  danger: '#EF4444',
  dangerText: '#FCA5A5',
  dangerMuted: 'rgba(239, 68, 68, 0.16)',
  modalBackdrop: 'rgba(5, 3, 10, 0.86)',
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
