import React, { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  Switch,
  Text,
  TextInput,
  View,
  type KeyboardTypeOptions,
  type StyleProp,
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
  loadingLabel?: string;
  onPress: () => void;
  icon?: keyof typeof Ionicons.glyphMap;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  containerStyle?: StyleProp<ViewStyle>;
}

export function PrimaryGradientButton({
  label,
  loadingLabel,
  onPress,
  icon,
  loading = false,
  disabled = false,
  style,
  containerStyle,
}: GradientButtonProps) {
  const { colors } = useWssTheme();
  const styles = useThemedStyles(createStyles);
  const isBlocked = disabled || loading;

  return (
    <PressableScale
      disabled={isBlocked}
      hitSlop={6}
      accessibilityLabel={label}
      onPress={() => {
        if (isBlocked) return;
        triggerHaptic('light');
        onPress();
      }}
      containerStyle={containerStyle}
      style={[
        styles.gradientBtnOuter,
        isBlocked && !loading ? { opacity: 0.55 } : undefined,
        style,
      ]}
    >
      <LinearGradient
        colors={[colors.primaryBright, colors.primary, colors.primaryDeep]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.gradientBtnInner}
      >
        {loading ? (
          <>
            <ActivityIndicator color={colors.onPrimary} size="small" />
            {loadingLabel ? <Text style={styles.gradientBtnText}>{loadingLabel}</Text> : null}
          </>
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

interface SecondaryButtonProps {
  label: string;
  onPress: () => void;
  icon?: keyof typeof Ionicons.glyphMap;
  variant?: 'default' | 'danger' | 'ghost';
  loading?: boolean;
  disabled?: boolean;
  compact?: boolean;
  style?: StyleProp<ViewStyle>;
  containerStyle?: StyleProp<ViewStyle>;
}

export function SecondaryButton({
  label,
  onPress,
  icon,
  variant = 'default',
  loading = false,
  disabled = false,
  compact = false,
  style,
  containerStyle,
}: SecondaryButtonProps) {
  const { colors } = useWssTheme();
  const styles = useThemedStyles(createStyles);
  const isBlocked = disabled || loading;

  const iconColor =
    variant === 'danger'
      ? colors.danger
      : variant === 'ghost'
        ? colors.textMuted
        : colors.primaryBright;

  return (
    <PressableScale
      disabled={isBlocked}
      hitSlop={8}
      accessibilityLabel={label}
      onPress={() => {
        if (isBlocked) return;
        triggerHaptic('light');
        onPress();
      }}
      containerStyle={containerStyle}
      style={[
        styles.secondaryBtnBase,
        compact && styles.secondaryBtnCompact,
        variant === 'danger' && styles.secondaryBtnDanger,
        variant === 'ghost' && styles.secondaryBtnGhost,
        isBlocked && !loading ? { opacity: 0.55 } : undefined,
        style,
      ]}
    >
      {loading ? (
        <ActivityIndicator color={iconColor} size="small" />
      ) : (
        <>
          {icon && <Ionicons name={icon} size={compact ? 15 : 17} color={iconColor} />}
          <Text
            style={[
              styles.secondaryBtnText,
              compact && { fontSize: 12.5 },
              variant === 'danger' && { color: colors.danger },
              variant === 'ghost' && { color: colors.textMuted, fontWeight: '600' },
            ]}
          >
            {label}
          </Text>
        </>
      )}
    </PressableScale>
  );
}

interface IconButtonProps {
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  color?: string;
  size?: number;
  variant?: 'surface' | 'elevated' | 'primaryMuted';
  disabled?: boolean;
  accessibilityLabel: string;
  style?: StyleProp<ViewStyle>;
}

export function IconButton({
  icon,
  onPress,
  color,
  size = 18,
  variant = 'surface',
  disabled = false,
  accessibilityLabel,
  style,
}: IconButtonProps) {
  const { colors } = useWssTheme();
  const styles = useThemedStyles(createStyles);

  return (
    <PressableScale
      disabled={disabled}
      hitSlop={10}
      accessibilityLabel={accessibilityLabel}
      onPress={() => {
        if (disabled) return;
        triggerHaptic('light');
        onPress();
      }}
      style={[
        styles.iconBtnBase,
        variant === 'elevated' && styles.iconBtnElevated,
        variant === 'primaryMuted' && styles.iconBtnPrimaryMuted,
        disabled ? { opacity: 0.5 } : undefined,
        style,
      ]}
    >
      <Ionicons name={icon} size={size} color={color ?? colors.textSoft} />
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
    indicatorX.set(withTiming(activeLayout.x, { duration: 220, easing: EASE_IN_OUT }));
    indicatorW.set(withTiming(activeLayout.width, { duration: 220, easing: EASE_IN_OUT }));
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
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            hitSlop={4}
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
            <Text style={[styles.segmentText, active && styles.segmentTextActive]} numberOfLines={1}>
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
  focusToken?: number;
  icon?: keyof typeof Ionicons.glyphMap;
  secureTextEntry?: boolean;
  keyboardType?: KeyboardTypeOptions;
  autoCapitalize?: 'none' | 'sentences' | 'words' | 'characters';
  multiline?: boolean;
  maxLength?: number;
  returnKeyType?: 'done' | 'next' | 'go' | 'search';
  onSubmitEditing?: () => void;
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
  focusToken = 0,
  icon,
  secureTextEntry = false,
  keyboardType,
  autoCapitalize = 'none',
  multiline = false,
  maxLength,
  returnKeyType,
  onSubmitEditing,
  trailingAction,
}: VaultTextFieldProps) {
  const { colors } = useWssTheme();
  const styles = useThemedStyles(createStyles);
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const innerInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  useEffect(() => {
    if (focusToken <= 0) return;
    const t = setTimeout(() => {
      innerInputRef.current?.focus();
    }, 180);
    return () => clearTimeout(t);
  }, [focusToken]);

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
          ref={innerInputRef}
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
          maxLength={maxLength}
          returnKeyType={returnKeyType}
          onSubmitEditing={onSubmitEditing}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
        />
        {secureTextEntry && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={revealed ? 'Hide secret' : 'Show secret'}
            onPress={() => {
              triggerHaptic('selection');
              setRevealed((r) => !r);
            }}
            hitSlop={12}
            style={styles.fieldEyeBtn}
          >
            <Ionicons
              name={revealed ? 'eye-off-outline' : 'eye-outline'}
              size={19}
              color={colors.textMuted}
            />
          </Pressable>
        )}
        {trailingAction && (
          <PressableScale
            hitSlop={8}
            accessibilityLabel={trailingAction.label}
            onPress={() => {
              triggerHaptic('light');
              trailingAction.onPress();
            }}
            style={styles.trailingBtn}
          >
            {trailingAction.icon && (
              <Ionicons name={trailingAction.icon} size={14} color={colors.primaryBright} />
            )}
            <Text style={styles.trailingBtnText}>{trailingAction.label}</Text>
          </PressableScale>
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
    <Pressable
      style={styles.switchRow}
      onPress={() => {
        triggerHaptic('selection');
        onValueChange(!value);
      }}
    >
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
    </Pressable>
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
    minHeight: 50,
    paddingVertical: 14,
    paddingHorizontal: 18,
  },
  gradientBtnText: {
    color: c.onPrimary,
    fontSize: 15,
    fontWeight: '700' as const,
    letterSpacing: 0.2,
  },
  secondaryBtnBase: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 8,
    minHeight: 46,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: WSS_RADIUS.md,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
  },
  secondaryBtnCompact: {
    minHeight: 38,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: WSS_RADIUS.sm,
  },
  secondaryBtnDanger: {
    backgroundColor: c.dangerMuted,
    borderColor: 'rgba(239, 68, 68, 0.35)',
  },
  secondaryBtnGhost: {
    backgroundColor: 'transparent',
    borderColor: 'transparent',
    minHeight: 40,
  },
  secondaryBtnText: {
    color: c.textSoft,
    fontSize: 14,
    fontWeight: '700' as const,
  },
  iconBtnBase: {
    width: 38,
    height: 38,
    borderRadius: WSS_RADIUS.sm,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  iconBtnElevated: {
    backgroundColor: c.bgElevated,
  },
  iconBtnPrimaryMuted: {
    backgroundColor: c.primaryMuted,
    borderColor: 'transparent',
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
    gap: 5,
    minHeight: 40,
    paddingVertical: 8,
    paddingHorizontal: 6,
    borderRadius: WSS_RADIUS.sm,
  },
  segmentText: {
    color: c.textMuted,
    fontSize: 12.5,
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
  fieldEyeBtn: {
    minWidth: 32,
    minHeight: 32,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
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
    paddingVertical: 7,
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
