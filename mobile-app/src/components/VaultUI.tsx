import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
  type KeyboardTypeOptions,
  type ViewStyle,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { WSS_RADIUS, useThemedStyles, useWssTheme, type WssColorPalette } from '../theme/wss-theme';
import { EASE_IN_OUT, PressableScale } from './Motion';

export function triggerHaptic(type: 'light' | 'selection' | 'success' = 'light') {
  if (type === 'success') {
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
  } else if (type === 'selection') {
    Haptics.selectionAsync().catch(() => undefined);
  } else {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
  }
}

interface GradientButtonProps {
  label: string;
  onPress: () => void;
  icon?: keyof typeof Ionicons.glyphMap;
  loading?: boolean;
  disabled?: boolean;
  style?: ViewStyle;
}

export function PrimaryGradientButton({
  label,
  onPress,
  icon,
  loading = false,
  disabled = false,
  style,
}: GradientButtonProps) {
  const { colors } = useWssTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <PressableScale
      disabled={disabled || loading}
      onPress={() => {
        if (disabled || loading) return;
        triggerHaptic('light');
        onPress();
      }}
      style={[
        styles.gradientBtnOuter,
        disabled ? { opacity: 0.55 } : undefined,
        style,
      ].filter(Boolean) as ViewStyle[]}
    >
      <LinearGradient
        colors={[colors.primaryBright, colors.primary, colors.primaryDeep]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.gradientBtnInner}
      >
        {loading ? (
          <ActivityIndicator color={colors.onPrimary} size="small" />
        ) : (
          <>
            {icon && <Ionicons name={icon} size={18} color={colors.onPrimary} />}
            <Text style={styles.gradientBtnText}>{label}</Text>
          </>
        )}
      </LinearGradient>
    </PressableScale>
  );
}

interface SegmentOption<T extends string> {
  value: T;
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
}

interface SegmentedControlProps<T extends string> {
  options: SegmentOption<T>[];
  value: T;
  onChange: (next: T) => void;
}

/**
 * Apple-style segmented control with UI-thread sliding indicator pill measured via onLayout.
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
}: SegmentedControlProps<T>) {
  const { colors } = useWssTheme();
  const styles = useThemedStyles(createStyles);
  const reduced = useReducedMotion();
  const [layouts, setLayouts] = useState<Record<string, { x: number; width: number }>>({});
  const indicatorX = useSharedValue(0);
  const indicatorW = useSharedValue(0);

  useEffect(() => {
    const activeLayout = layouts[value];
    if (!activeLayout) return;
    if (reduced || indicatorW.get() === 0) {
      indicatorX.set(activeLayout.x);
      indicatorW.set(activeLayout.width);
      return;
    }
    indicatorX.set(withTiming(activeLayout.x, { duration: 240, easing: EASE_IN_OUT }));
    indicatorW.set(withTiming(activeLayout.width, { duration: 240, easing: EASE_IN_OUT }));
  }, [indicatorW, indicatorX, layouts, reduced, value]);

  const indicatorStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: indicatorX.get() }],
    width: indicatorW.get(),
    opacity: indicatorW.get() > 0 ? 1 : 0,
  }));

  return (
    <View style={styles.segmentTrack}>
      <Animated.View style={[styles.segmentSlidingPill, indicatorStyle]} pointerEvents="none" />
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <Pressable
            key={opt.value}
            onLayout={(e) => {
              const { x, width } = e.nativeEvent.layout;
              setLayouts((prev) => {
                const existing = prev[opt.value];
                if (existing && existing.x === x && existing.width === width) return prev;
                return { ...prev, [opt.value]: { x, width } };
              });
            }}
            onPress={() => {
              if (opt.value === value) return;
              triggerHaptic('selection');
              onChange(opt.value);
            }}
            style={styles.segmentItem}
          >
            {opt.icon && (
              <Ionicons
                name={opt.icon}
                size={15}
                color={active ? colors.onPrimary : colors.textMuted}
              />
            )}
            <Text style={[styles.segmentText, active && styles.segmentTextActive]}>
              {opt.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

interface VaultTextFieldProps {
  label?: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder: string;
  icon?: keyof typeof Ionicons.glyphMap;
  secureTextEntry?: boolean;
  keyboardType?: KeyboardTypeOptions;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  multiline?: boolean;
  trailingAction?: {
    label: string;
    icon?: keyof typeof Ionicons.glyphMap;
    onPress: () => void;
  };
}

export function VaultTextField({
  label,
  value,
  onChangeText,
  placeholder,
  icon,
  secureTextEntry = false,
  keyboardType,
  autoCapitalize = 'none',
  multiline = false,
  trailingAction,
}: VaultTextFieldProps) {
  const { colors } = useWssTheme();
  const styles = useThemedStyles(createStyles);
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);

  return (
    <View style={styles.fieldGroup}>
      {label && <Text style={styles.fieldLabel}>{label}</Text>}
      <View
        style={[
          styles.fieldBox,
          focused && styles.fieldBoxFocused,
          multiline && { alignItems: 'flex-start', paddingVertical: 12 },
        ]}
      >
        {icon && (
          <Ionicons
            name={icon}
            size={18}
            color={focused ? colors.primaryBright : colors.textDim}
            style={multiline ? { marginTop: 2 } : undefined}
          />
        )}
        <TextInput
          style={[styles.fieldInput, multiline && { minHeight: 72, textAlignVertical: 'top' }]}
          value={value}
          onChangeText={onChangeText}
          placeholder={placeholder}
          placeholderTextColor={colors.textDim}
          secureTextEntry={secureTextEntry && !revealed}
          keyboardType={keyboardType}
          autoCapitalize={autoCapitalize}
          autoCorrect={false}
          multiline={multiline}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
        />
        {secureTextEntry && (
          <Pressable onPress={() => setRevealed((r) => !r)} hitSlop={10}>
            <Ionicons
              name={revealed ? 'eye-off-outline' : 'eye-outline'}
              size={19}
              color={colors.textMuted}
            />
          </Pressable>
        )}
        {trailingAction && (
          <Pressable
            onPress={() => {
              triggerHaptic('light');
              trailingAction.onPress();
            }}
            hitSlop={8}
            style={styles.trailingBtn}
          >
            {trailingAction.icon && (
              <Ionicons name={trailingAction.icon} size={14} color={colors.primaryBright} />
            )}
            <Text style={styles.trailingBtnText}>{trailingAction.label}</Text>
          </Pressable>
        )}
      </View>
    </View>
  );
}

export function PasswordStrengthBar({ password }: { password: string }) {
  const { colors } = useWssTheme();
  const styles = useThemedStyles(createStyles);
  if (!password) return null;
  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 14) score += 1;
  if (/[A-Z]/.test(password) && /[a-z]/.test(password)) score += 1;
  if (/[0-9]/.test(password) && /[^A-Za-z0-9]/.test(password)) score += 1;

  const labels = ['Weak', 'Fair', 'Strong', 'Zero-Knowledge Grade'];
  const barColors = [colors.danger, colors.warning, colors.primaryBright, colors.success];
  const idx = Math.max(0, Math.min(3, score - 1));

  return (
    <View style={styles.strengthWrap}>
      <View style={styles.strengthTrack}>
        {[0, 1, 2, 3].map((step) => (
          <View
            key={step}
            style={[
              styles.strengthSegment,
              { backgroundColor: step <= idx ? barColors[idx] : colors.surfaceBorder },
            ]}
          />
        ))}
      </View>
      <Text style={[styles.strengthText, { color: barColors[idx] }]}>{labels[idx]}</Text>
    </View>
  );
}

export function VaultSwitchRow({
  icon,
  title,
  subtitle,
  value,
  onValueChange,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  subtitle?: string;
  value: boolean;
  onValueChange: (next: boolean) => void;
}) {
  const { colors } = useWssTheme();
  const styles = useThemedStyles(createStyles);
  return (
    <View style={styles.switchRow}>
      <View style={styles.switchIcon}>
        <Ionicons name={icon} size={18} color={colors.primaryBright} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.switchTitle}>{title}</Text>
        {subtitle && <Text style={styles.switchSub}>{subtitle}</Text>}
      </View>
      <Switch
        value={value}
        onValueChange={(next) => {
          triggerHaptic('selection');
          onValueChange(next);
        }}
        trackColor={{ false: colors.surfaceBorder, true: colors.primary }}
        thumbColor={colors.onPrimary}
      />
    </View>
  );
}

const createStyles = (c: WssColorPalette) => ({
  gradientBtnOuter: {
    borderRadius: WSS_RADIUS.md,
    overflow: 'hidden' as const,
    shadowColor: c.primary,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 6,
  },
  gradientBtnInner: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 8,
    paddingVertical: 15,
    paddingHorizontal: 18,
  },
  gradientBtnText: {
    color: c.onPrimary,
    fontSize: 15,
    fontWeight: '700' as const,
    letterSpacing: 0.2,
  },
  segmentTrack: {
    position: 'relative' as const,
    flexDirection: 'row' as const,
    backgroundColor: c.surface,
    borderRadius: WSS_RADIUS.md,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    padding: 4,
    gap: 4,
  },
  segmentSlidingPill: {
    position: 'absolute' as const,
    top: 4,
    bottom: 4,
    left: 0,
    backgroundColor: c.primary,
    borderRadius: WSS_RADIUS.sm,
    borderTopWidth: 1,
    borderTopColor: 'rgba(244, 236, 255, 0.22)',
  },
  segmentItem: {
    flex: 1,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 6,
    paddingVertical: 10,
    borderRadius: WSS_RADIUS.sm,
  },
  segmentText: {
    color: c.textMuted,
    fontSize: 13,
    fontWeight: '600' as const,
  },
  segmentTextActive: {
    color: c.onPrimary,
    fontWeight: '700' as const,
  },
  fieldGroup: {
    gap: 6,
  },
  fieldLabel: {
    color: c.textSoft,
    fontSize: 12,
    fontWeight: '600' as const,
    letterSpacing: 0.3,
    marginLeft: 2,
  },
  fieldBox: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 10,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.md,
    paddingHorizontal: 14,
    minHeight: 50,
  },
  fieldBoxFocused: {
    borderColor: c.surfaceBorderActive,
    backgroundColor: c.surfaceHover,
  },
  fieldInput: {
    flex: 1,
    color: c.text,
    fontSize: 16,
    paddingVertical: 12,
  },
  trailingBtn: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 4,
    backgroundColor: c.primaryMuted,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  trailingBtnText: {
    color: c.primaryBright,
    fontSize: 12,
    fontWeight: '700' as const,
  },
  strengthWrap: {
    gap: 5,
    marginTop: 2,
  },
  strengthTrack: {
    flexDirection: 'row' as const,
    gap: 6,
  },
  strengthSegment: {
    flex: 1,
    height: 4,
    borderRadius: 99,
  },
  strengthText: {
    fontSize: 11,
    fontWeight: '600' as const,
  },
  switchRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 12,
    paddingVertical: 6,
  },
  switchIcon: {
    width: 34,
    height: 34,
    borderRadius: WSS_RADIUS.sm,
    backgroundColor: c.primaryMuted,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  switchTitle: {
    color: c.text,
    fontSize: 14,
    fontWeight: '600' as const,
  },
  switchSub: {
    color: c.textMuted,
    fontSize: 11.5,
    marginTop: 1,
  },
});
