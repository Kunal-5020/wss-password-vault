import React, { useMemo, useState } from 'react';
import { Platform, ScrollView, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { generateCustomPassword, generatePassphrase } from '../lib/vault-health';
import { WSS_RADIUS, useThemedStyles, useWssTheme, type WssColorPalette } from '../theme/wss-theme';
import { EASE_OUT, PressableScale } from '../components/Motion';
import {
  IconButton,
  PrimaryGradientButton,
  SegmentedControl,
  triggerHaptic,
  VaultSwitchRow,
} from '../components/VaultUI';

interface GeneratorScreenProps {
  onCopy: (label: string, val?: string) => void;
}

export function GeneratorScreen({ onCopy }: GeneratorScreenProps) {
  const { colors } = useWssTheme();
  const styles = useThemedStyles(createStyles);
  const reduced = useReducedMotion();
  const [kind, setKind] = useState<'PASSWORD' | 'PASSPHRASE'>('PASSWORD');
  const [length, setLength] = useState(20);
  const [wordCount, setWordCount] = useState(5);
  const [uppercase, setUppercase] = useState(true);
  const [numbers, setNumbers] = useState(true);
  const [symbols, setSymbols] = useState(true);
  const [seed, setSeed] = useState(0);
  const [copiedPulse, setCopiedPulse] = useState(false);

  const previewScale = useSharedValue(1);

  const generated = useMemo(() => {
    void seed;
    if (kind === 'PASSPHRASE') {
      return generatePassphrase(wordCount);
    }
    return generateCustomPassword({ length, uppercase, numbers, symbols });
  }, [kind, length, numbers, seed, symbols, uppercase, wordCount]);

  function pulsePreview() {
    if (reduced) return;
    previewScale.set(
      withSequence(
        withTiming(0.98, { duration: 80, easing: EASE_OUT }),
        withTiming(1, { duration: 180, easing: EASE_OUT }),
      ),
    );
  }

  function regenerate() {
    triggerHaptic('light');
    setSeed((s) => s + 1);
    pulsePreview();
  }

  function handleCopyValue(label: string, val: string) {
    onCopy(label, val);
    setCopiedPulse(true);
    setTimeout(() => setCopiedPulse(false), 1600);
  }

  const previewAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: previewScale.get() }],
  }));

  return (
    <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
      <Text style={styles.heading}>Generator</Text>
      <Text style={styles.subheading}>
        Create cryptographically random passwords or memorable passphrases offline.
      </Text>

      <SegmentedControl<'PASSWORD' | 'PASSPHRASE'>
        value={kind}
        onChange={(next) => {
          setKind(next);
          pulsePreview();
        }}
        options={[
          { value: 'PASSWORD', label: 'Password', icon: 'key-outline' },
          { value: 'PASSPHRASE', label: 'Passphrase', icon: 'text-outline' },
        ]}
      />

      <Animated.View style={[styles.previewCard, previewAnimStyle]}>
        <Text style={styles.generatedText} selectable>
          {generated.split('').map((ch, idx) => {
            const isDigit = /\d/.test(ch);
            const isSym = /[^A-Za-z0-9]/.test(ch);
            const color = isDigit
              ? '#0EA5E9'
              : isSym
                ? colors.primaryBright
                : colors.text;
            return (
              <Text key={`${idx}-${ch}`} style={{ color }}>
                {ch}
              </Text>
            );
          })}
        </Text>

        <View style={styles.previewFooter}>
          <View style={styles.strengthPill}>
            <Ionicons name="shield-checkmark" size={13} color={colors.success} />
            <Text style={styles.strengthText}>
              {kind === 'PASSWORD' ? `${length} chars • CSPRNG` : `${wordCount} words • High Entropy`}
            </Text>
          </View>
          <View style={styles.previewActions}>
            <IconButton
              icon="refresh"
              size={18}
              color={colors.textSoft}
              variant="elevated"
              accessibilityLabel="Regenerate password"
              onPress={regenerate}
            />
            <PressableScale
              accessibilityLabel="Copy generated secret"
              hitSlop={8}
              style={[styles.copyBtn, copiedPulse && { backgroundColor: colors.success }]}
              onPress={() =>
                handleCopyValue(
                  kind === 'PASSWORD' ? 'Generated Password' : 'Passphrase',
                  generated,
                )
              }
            >
              <Ionicons
                name={copiedPulse ? 'checkmark' : 'copy-outline'}
                size={15}
                color={colors.onPrimary}
              />
              <Text style={styles.copyBtnText}>{copiedPulse ? 'Copied' : 'Copy'}</Text>
            </PressableScale>
          </View>
        </View>
      </Animated.View>

      <View style={styles.card}>
        <View style={styles.lenRow}>
          <Text style={styles.cardLabel}>{kind === 'PASSWORD' ? 'Length' : 'Words'}</Text>
          <Text style={styles.lenValue}>{kind === 'PASSWORD' ? length : wordCount}</Text>
        </View>

        <View style={styles.presetRow}>
          {kind === 'PASSWORD'
            ? [12, 16, 20, 24, 32].map((n) => (
                <PressableScale
                  key={n}
                  hitSlop={6}
                  accessibilityLabel={`${n} characters`}
                  style={[styles.presetPill, length === n && styles.presetPillActive]}
                  onPress={() => {
                    triggerHaptic('selection');
                    setLength(n);
                    pulsePreview();
                  }}
                >
                  <Text style={[styles.presetText, length === n && styles.presetTextActive]}>
                    {n}
                  </Text>
                </PressableScale>
              ))
            : [3, 4, 5, 6, 7].map((n) => (
                <PressableScale
                  key={n}
                  hitSlop={6}
                  accessibilityLabel={`${n} words`}
                  style={[styles.presetPill, wordCount === n && styles.presetPillActive]}
                  onPress={() => {
                    triggerHaptic('selection');
                    setWordCount(n);
                    pulsePreview();
                  }}
                >
                  <Text style={[styles.presetText, wordCount === n && styles.presetTextActive]}>
                    {n} words
                  </Text>
                </PressableScale>
              ))}
        </View>

        {kind === 'PASSWORD' && (
          <View style={styles.togglesWrap}>
            <VaultSwitchRow
              icon="text-outline"
              title="Uppercase (A–Z)"
              value={uppercase}
              onValueChange={(v) => {
                setUppercase(v);
                pulsePreview();
              }}
            />
            <VaultSwitchRow
              icon="calculator-outline"
              title="Numbers (0–9)"
              value={numbers}
              onValueChange={(v) => {
                setNumbers(v);
                pulsePreview();
              }}
            />
            <VaultSwitchRow
              icon="at-outline"
              title="Symbols (!@#$)"
              value={symbols}
              onValueChange={(v) => {
                setSymbols(v);
                pulsePreview();
              }}
            />
          </View>
        )}
      </View>

      <PrimaryGradientButton
        label="Generate & Copy"
        icon="sparkles-outline"
        onPress={() => {
          const next =
            kind === 'PASSPHRASE'
              ? generatePassphrase(wordCount)
              : generateCustomPassword({ length, uppercase, numbers, symbols });
          setSeed((s) => s + 1);
          pulsePreview();
          handleCopyValue('Password', next);
        }}
      />
    </ScrollView>
  );
}

const createStyles = (c: WssColorPalette) => ({
  scroll: {
    padding: 18,
    gap: 14,
    paddingBottom: 32,
  },
  heading: {
    color: c.text,
    fontSize: 24,
    fontWeight: '800' as const,
  },
  subheading: {
    color: c.textMuted,
    fontSize: 13,
    lineHeight: 19,
  },
  previewCard: {
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.xl,
    padding: 18,
    gap: 16,
  },
  generatedText: {
    fontSize: 20,
    fontWeight: '700' as const,
    lineHeight: 28,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  previewFooter: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: 8,
  },
  strengthPill: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 5,
    backgroundColor: c.successMuted,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: WSS_RADIUS.pill,
  },
  strengthText: {
    color: c.successText,
    fontSize: 11.5,
    fontWeight: '700' as const,
  },
  previewActions: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 8,
  },
  copyBtn: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 5,
    backgroundColor: c.primary,
    borderRadius: WSS_RADIUS.sm,
    paddingHorizontal: 13,
    height: 38,
  },
  copyBtnText: {
    color: c.onPrimary,
    fontSize: 13,
    fontWeight: '700' as const,
  },
  card: {
    backgroundColor: c.bgElevated,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.xl,
    padding: 16,
    gap: 12,
  },
  lenRow: {
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
    alignItems: 'center' as const,
  },
  cardLabel: {
    color: c.textSoft,
    fontSize: 14,
    fontWeight: '700' as const,
  },
  lenValue: {
    color: c.primaryBright,
    fontSize: 18,
    fontWeight: '800' as const,
  },
  presetRow: {
    flexDirection: 'row' as const,
    gap: 8,
    flexWrap: 'wrap' as const,
  },
  presetPill: {
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.sm,
    paddingHorizontal: 13,
    paddingVertical: 9,
  },
  presetPillActive: {
    backgroundColor: c.primary,
    borderColor: c.primaryBright,
  },
  presetText: {
    color: c.textMuted,
    fontSize: 12.5,
    fontWeight: '600' as const,
  },
  presetTextActive: {
    color: c.onPrimary,
    fontWeight: '700' as const,
  },
  togglesWrap: {
    gap: 4,
    borderTopWidth: 1,
    borderTopColor: c.surfaceBorder,
    paddingTop: 8,
  },
});
