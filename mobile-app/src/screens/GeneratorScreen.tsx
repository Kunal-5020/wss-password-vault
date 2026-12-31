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
import {
  DEV_SECRET_PRESETS,
  generateCustomPassword,
  generateDevSecret,
  generatePassphrase,
  type DevSecretFormat,
  type DevSecretPresetId,
} from '../lib/vault-health';
import { WSS_RADIUS, useThemedStyles, useWssTheme, type WssColorPalette } from '../theme/wss-theme';
import { EASE_OUT, PressableScale } from '../components/Motion';
import {
  IconButton,
  PrimaryGradientButton,
  SecondaryButton,
  SegmentedControl,
  triggerHaptic,
  VaultSwitchRow,
} from '../components/VaultUI';

interface GeneratorScreenProps {
  onCopy: (label: string, val?: string) => void;
  developerSecretsEnabled?: boolean;
  onOpenGeneratorPopup?: (initialCategory?: 'DEV' | 'STANDARD') => void;
  onSaveToVault?: (title: string, secret: string) => void;
}

export function GeneratorScreen({
  onCopy,
  developerSecretsEnabled = true,
  onOpenGeneratorPopup,
  onSaveToVault,
}: GeneratorScreenProps) {
  const { colors } = useWssTheme();
  const styles = useThemedStyles(createStyles);
  const reduced = useReducedMotion();
  const [kind, setKind] = useState<'PASSWORD' | 'PASSPHRASE' | 'DEV'>('PASSWORD');
  const [length, setLength] = useState(20);
  const [wordCount, setWordCount] = useState(5);
  const [uppercase, setUppercase] = useState(true);
  const [numbers, setNumbers] = useState(true);
  const [symbols, setSymbols] = useState(true);
  const [devPresetId, setDevPresetId] = useState<DevSecretPresetId>('SESSION_SECRET');
  const [devFormat, setDevFormat] = useState<DevSecretFormat>('BASE64URL');
  const [devBytes, setDevBytes] = useState(32);
  const [devPrefix, setDevPrefix] = useState('');
  const [seed, setSeed] = useState(0);
  const [copiedPulse, setCopiedPulse] = useState(false);
  const [savePromptValue, setSavePromptValue] = useState<string | null>(null);
  const [recentHistory, setRecentHistory] = useState<Array<{ label: string; value: string }>>([]);

  const previewScale = useSharedValue(1);
  const activeMode = !developerSecretsEnabled && kind === 'DEV' ? 'PASSWORD' : kind;

  const activeDevPreset = useMemo(
    () => DEV_SECRET_PRESETS.find((p) => p.id === devPresetId) ?? DEV_SECRET_PRESETS[0]!,
    [devPresetId],
  );

  const generated = useMemo(() => {
    void seed;
    if (activeMode === 'DEV') {
      return generateDevSecret({
        format: devFormat,
        bytes: devBytes,
        prefix: devPrefix,
      });
    }
    if (activeMode === 'PASSPHRASE') {
      return generatePassphrase(wordCount);
    }
    return generateCustomPassword({ length, uppercase, numbers, symbols });
  }, [activeMode, devBytes, devFormat, devPrefix, length, numbers, seed, symbols, uppercase, wordCount]);

  function selectDevPreset(id: DevSecretPresetId) {
    const preset = DEV_SECRET_PRESETS.find((p) => p.id === id);
    if (!preset) return;
    triggerHaptic('selection');
    setDevPresetId(preset.id);
    setDevFormat(preset.defaultFormat);
    setDevBytes(preset.defaultBytes);
    setDevPrefix(preset.defaultPrefix ?? '');
    setSeed((s) => s + 1);
    pulsePreview();
  }

  function pulsePreview() {
    if (reduced) return;
    previewScale.set(
      withSequence(
        withTiming(0.98, { duration: 80, easing: EASE_OUT }),
        withTiming(1, { duration: 180, easing: EASE_OUT }),
      ),
    );
  }

  function pushHistory(label: string, val: string) {
    setRecentHistory((prev) => {
      if (prev[0]?.value === val) return prev;
      return [{ label, value: val }, ...prev.filter((x) => x.value !== val)].slice(0, 4);
    });
  }

  function regenerate() {
    triggerHaptic('light');
    pushHistory(activeMode === 'DEV' ? activeDevPreset.shortLabel : activeMode, generated);
    setSeed((s) => s + 1);
    pulsePreview();
  }

  function handleCopyValue(label: string, val: string) {
    pushHistory(label, val);
    onCopy(label, val);
    setCopiedPulse(true);
    setSavePromptValue(val);
    setTimeout(() => setCopiedPulse(false), 1600);
  }

  const previewAnimStyle = useAnimatedStyle(() => ({
    transform: [{ scale: previewScale.get() }],
  }));

  return (
    <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.heading}>Generator</Text>
          <Text style={styles.subheading}>
            Passwords, passphrases &amp; app/web dev secrets offline.
          </Text>
        </View>
        {onOpenGeneratorPopup && (
          <PressableScale
            hitSlop={6}
            accessibilityLabel="Open secret generator pop-up studio"
            style={styles.popupBtn}
            onPress={() => {
              triggerHaptic('light');
              onOpenGeneratorPopup(activeMode === 'DEV' ? 'DEV' : 'STANDARD');
            }}
          >
            <Ionicons name="options-outline" size={16} color={colors.primaryBright} />
            <Text style={styles.popupBtnText}>Pop-Up</Text>
          </PressableScale>
        )}
      </View>

      <SegmentedControl<'PASSWORD' | 'PASSPHRASE' | 'DEV'>
        value={activeMode}
        onChange={(next) => {
          setKind(next);
          pulsePreview();
        }}
        options={
          developerSecretsEnabled
            ? [
                { value: 'PASSWORD', label: 'Password', icon: 'key-outline' },
                { value: 'PASSPHRASE', label: 'Passphrase', icon: 'text-outline' },
                { value: 'DEV', label: 'Dev / App', icon: 'code-slash-outline' },
              ]
            : [
                { value: 'PASSWORD', label: 'Password', icon: 'key-outline' },
                { value: 'PASSPHRASE', label: 'Passphrase', icon: 'text-outline' },
              ]
        }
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
              {activeMode === 'DEV'
                ? devFormat === 'UUID'
                  ? 'RFC 4122 • UUID v4'
                  : `${devBytes * 8}-bit • ${generated.length} chars`
                : activeMode === 'PASSWORD'
                  ? `${length} chars • CSPRNG`
                  : `${wordCount} words • High Entropy`}
            </Text>
          </View>
          <View style={styles.previewActions}>
            <IconButton
              icon="refresh"
              size={18}
              color={colors.textSoft}
              variant="elevated"
              accessibilityLabel="Regenerate secret"
              onPress={regenerate}
            />
            <PressableScale
              accessibilityLabel="Copy generated secret"
              hitSlop={8}
              style={[styles.copyBtn, copiedPulse && { backgroundColor: colors.success }]}
              onPress={() =>
                handleCopyValue(
                  activeMode === 'DEV' ? activeDevPreset.shortLabel : 'Generated Password',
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

      {activeMode === 'DEV' ? (
        <View style={styles.card}>
          <View style={styles.lenRow}>
            <Text style={styles.cardLabel}>{activeDevPreset.label}</Text>
            <Text style={styles.lenValue}>{activeDevPreset.envName}</Text>
          </View>
          <Text style={styles.subheading}>{activeDevPreset.description}</Text>

          <View style={styles.presetRow}>
            {DEV_SECRET_PRESETS.map((preset) => {
              const active = preset.id === devPresetId;
              return (
                <PressableScale
                  key={preset.id}
                  hitSlop={4}
                  style={[styles.presetPill, active && styles.presetPillActive]}
                  onPress={() => selectDevPreset(preset.id)}
                >
                  <Text style={[styles.presetText, active && styles.presetTextActive]}>
                    {preset.shortLabel}
                  </Text>
                </PressableScale>
              );
            })}
          </View>

          {devFormat !== 'UUID' && (
            <View style={styles.presetRow}>
              {[16, 24, 32, 48, 64].map((b) => {
                const active = devBytes === b;
                return (
                  <PressableScale
                    key={b}
                    hitSlop={4}
                    style={[styles.presetPill, active && styles.presetPillActive]}
                    onPress={() => {
                      triggerHaptic('selection');
                      setDevBytes(b);
                      pulsePreview();
                    }}
                  >
                    <Text style={[styles.presetText, active && styles.presetTextActive]}>
                      {b} {devFormat === 'HEX' || devFormat === 'BASE64URL' ? 'bytes' : 'chars'}
                    </Text>
                  </PressableScale>
                );
              })}
            </View>
          )}

          {onOpenGeneratorPopup && (
            <SecondaryButton
              icon="options-outline"
              label="Customize Format, Prefix & .env in Pop-Up"
              onPress={() => onOpenGeneratorPopup('DEV')}
            />
          )}
        </View>
      ) : (
        <View style={styles.card}>
          <View style={styles.lenRow}>
            <Text style={styles.cardLabel}>{activeMode === 'PASSWORD' ? 'Length' : 'Words'}</Text>
            <Text style={styles.lenValue}>{activeMode === 'PASSWORD' ? length : wordCount}</Text>
          </View>

          <View style={styles.presetRow}>
            {activeMode === 'PASSWORD'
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

          {activeMode === 'PASSWORD' && (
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
      )}

      <PrimaryGradientButton
        label={activeMode === 'DEV' ? `Copy ${activeDevPreset.shortLabel}` : 'Generate & Copy'}
        icon="sparkles-outline"
        onPress={() => {
          const next =
            activeMode === 'DEV'
              ? generateDevSecret({ format: devFormat, bytes: devBytes, prefix: devPrefix })
              : activeMode === 'PASSPHRASE'
                ? generatePassphrase(wordCount)
                : generateCustomPassword({ length, uppercase, numbers, symbols });
          setSeed((s) => s + 1);
          pulsePreview();
          handleCopyValue(
            activeMode === 'DEV' ? activeDevPreset.shortLabel : 'Password',
            next,
          );
        }}
      />

      {savePromptValue && onSaveToVault && (
        <View style={styles.savePromptBanner}>
          <Ionicons name="shield-checkmark-outline" size={18} color={colors.success} />
          <View style={{ flex: 1 }}>
            <Text style={styles.savePromptTitle}>Save this generated password?</Text>
            <Text style={styles.savePromptSub} numberOfLines={1}>
              Store it encrypted with your site or app link
            </Text>
          </View>
          <SecondaryButton
            compact
            label="Save"
            onPress={() => {
              const val = savePromptValue;
              setSavePromptValue(null);
              onSaveToVault(
                activeMode === 'DEV'
                  ? `${activeDevPreset.shortLabel} (${activeDevPreset.envName})`
                  : 'Generated Password',
                val,
              );
            }}
          />
          <IconButton
            icon="close"
            size={15}
            color={colors.textDim}
            accessibilityLabel="Dismiss save prompt"
            onPress={() => setSavePromptValue(null)}
          />
        </View>
      )}

      {(activeMode === 'DEV' || onSaveToVault) && (
        <View style={styles.footerActions}>
          {activeMode === 'DEV' && (
            <SecondaryButton
              containerStyle={{ flex: 1 }}
              icon="document-text-outline"
              label="Copy .env Line"
              onPress={() =>
                handleCopyValue(
                  `${activeDevPreset.envName} (.env)`,
                  `${activeDevPreset.envName}=${generated}`,
                )
              }
            />
          )}
          {onSaveToVault && (
            <SecondaryButton
              containerStyle={{ flex: 1 }}
              icon="shield-checkmark-outline"
              label="Save to Vault"
              onPress={() =>
                onSaveToVault(
                  activeMode === 'DEV'
                    ? `${activeDevPreset.shortLabel} (${activeDevPreset.envName})`
                    : 'Generated Password',
                  generated,
                )
              }
            />
          )}
        </View>
      )}

      {recentHistory.length > 0 && (
        <View style={styles.card}>
          <View style={styles.lenRow}>
            <Text style={styles.cardLabel}>Session History (RAM-Only)</Text>
            <PressableScale hitSlop={6} onPress={() => setRecentHistory([])}>
              <Text style={{ color: colors.textDim, fontSize: 12, fontWeight: '600' }}>Clear</Text>
            </PressableScale>
          </View>
          {recentHistory.map((entry, idx) => (
            <PressableScale
              key={`${idx}-${entry.value.slice(0, 8)}`}
              style={styles.historyRow}
              onPress={() => onCopy(entry.label, entry.value)}
            >
              <View style={{ flex: 1 }}>
                <Text style={styles.historyLabel}>{entry.label}</Text>
                <Text style={styles.historyPreview} numberOfLines={1}>
                  {entry.value}
                </Text>
              </View>
              <Ionicons name="copy-outline" size={16} color={colors.primaryBright} />
            </PressableScale>
          ))}
        </View>
      )}
    </ScrollView>
  );
}

const createStyles = (c: WssColorPalette) => ({
  scroll: {
    padding: 18,
    gap: 14,
    paddingBottom: 32,
  },
  headerRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 10,
  },
  popupBtn: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 5,
    backgroundColor: c.primaryMuted,
    borderWidth: 1,
    borderColor: c.surfaceBorderActive,
    borderRadius: WSS_RADIUS.pill,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  popupBtnText: {
    color: c.primaryBright,
    fontSize: 12.5,
    fontWeight: '700' as const,
  },
  footerActions: {
    flexDirection: 'row' as const,
    gap: 8,
  },
  savePromptBanner: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 10,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: 'rgba(34, 197, 94, 0.45)',
    borderRadius: WSS_RADIUS.lg,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  savePromptTitle: {
    color: c.text,
    fontSize: 13,
    fontWeight: '700' as const,
  },
  savePromptSub: {
    color: c.textMuted,
    fontSize: 11.5,
  },
  historyRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 10,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  historyLabel: {
    color: c.textDim,
    fontSize: 11,
    fontWeight: '700' as const,
  },
  historyPreview: {
    color: c.textSoft,
    fontSize: 12.5,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
    marginTop: 1,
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
