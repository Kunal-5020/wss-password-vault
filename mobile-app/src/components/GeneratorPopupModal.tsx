import React, { useMemo, useState } from 'react';
import { Platform, ScrollView, Text, View } from 'react-native';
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
import { PressableScale } from './Motion';
import { VaultModal } from './VaultModal';
import {
  IconButton,
  PrimaryGradientButton,
  SecondaryButton,
  SegmentedControl,
  triggerHaptic,
  VaultSwitchRow,
  VaultTextField,
} from './VaultUI';

type PopupCategory = 'DEV' | 'STANDARD';
type StandardMode = 'PASSWORD' | 'PASSPHRASE';

const BYTE_OPTIONS = [16, 24, 32, 48, 64] as const;
const FORMAT_OPTIONS: Array<{ value: DevSecretFormat; label: string }> = [
  { value: 'BASE64URL', label: 'Base64URL' },
  { value: 'HEX', label: 'Hex' },
  { value: 'ALPHANUMERIC', label: 'Alnum' },
  { value: 'URL_SAFE', label: 'URL-Safe' },
  { value: 'UUID', label: 'UUID v4' },
];

interface GeneratorPopupModalProps {
  visible: boolean;
  initialCategory?: PopupCategory;
  onClose: () => void;
  onCopy: (label: string, val?: string) => void;
  onUseSecret?: (secret: string, suggestedTitle?: string) => void;
  onSaveToVault?: (title: string, secret: string) => void;
}

/**
 * Dedicated pop-up dialog for generating App / Website Dev Secrets
 * (Session Secrets, JWT/AES Keys, API Tokens, DB Passwords, UUIDs) as well as Passwords & Passphrases.
 */
export function GeneratorPopupModal({
  visible,
  initialCategory = 'DEV',
  onClose,
  onCopy,
  onUseSecret,
  onSaveToVault,
}: GeneratorPopupModalProps) {
  const { colors } = useWssTheme();
  const styles = useThemedStyles(createStyles);

  const [category, setCategory] = useState<PopupCategory>(initialCategory);
  const [presetId, setPresetId] = useState<DevSecretPresetId>('SESSION_SECRET');
  const [devFormat, setDevFormat] = useState<DevSecretFormat>('BASE64URL');
  const [devBytes, setDevBytes] = useState<number>(32);
  const [devPrefix, setDevPrefix] = useState('');
  const [envName, setEnvName] = useState('SESSION_SECRET');

  const [stdMode, setStdMode] = useState<StandardMode>('PASSWORD');
  const [pwLen, setPwLen] = useState(20);
  const [wordCount, setWordCount] = useState(5);
  const [uppercase, setUppercase] = useState(true);
  const [numbers, setNumbers] = useState(true);
  const [symbols, setSymbols] = useState(true);
  const [seed, setSeed] = useState(0);

  const activePreset = useMemo(
    () => DEV_SECRET_PRESETS.find((p) => p.id === presetId) ?? DEV_SECRET_PRESETS[0]!,
    [presetId],
  );

  const value = useMemo(() => {
    void seed;
    if (category === 'DEV') {
      return generateDevSecret({
        format: devFormat,
        bytes: devBytes,
        prefix: devPrefix.trim(),
      });
    }
    if (stdMode === 'PASSPHRASE') {
      return generatePassphrase(wordCount);
    }
    return generateCustomPassword({ length: pwLen, uppercase, numbers, symbols });
  }, [category, devBytes, devFormat, devPrefix, numbers, pwLen, seed, stdMode, symbols, uppercase, wordCount]);

  function selectPreset(id: DevSecretPresetId) {
    const p = DEV_SECRET_PRESETS.find((x) => x.id === id);
    if (!p) return;
    triggerHaptic('selection');
    setPresetId(p.id);
    setDevFormat(p.defaultFormat);
    setDevBytes(p.defaultBytes);
    setDevPrefix(p.defaultPrefix ?? '');
    setEnvName(p.envName);
    setSeed((s) => s + 1);
  }

  const cleanEnvKey = (envName.trim() || activePreset.envName).replace(/[^A-Za-z0-9_]/g, '_');

  return (
    <VaultModal visible={visible} onClose={onClose} maxWidth={440}>
      <View style={styles.headerRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Secret Generator Studio</Text>
          <Text style={styles.subtitle}>
            App, website, API &amp; normal secrets • 100% offline CSPRNG
          </Text>
        </View>
        <IconButton
          icon="close"
          size={18}
          color={colors.textSoft}
          variant="elevated"
          accessibilityLabel="Close secret generator popup"
          onPress={onClose}
        />
      </View>

      <SegmentedControl<PopupCategory>
        value={category}
        onChange={(next) => {
          setCategory(next);
          setSeed((s) => s + 1);
        }}
        options={[
          { value: 'DEV', label: 'Dev & App Secrets', icon: 'code-slash-outline' },
          { value: 'STANDARD', label: 'Password / Phrase', icon: 'key-outline' },
        ]}
      />

      {/* Live Output Preview */}
      <View style={styles.previewBox}>
        <Text style={styles.previewText} selectable>
          {value}
        </Text>
        <View style={styles.previewMetaRow}>
          <Text style={styles.metaBadge}>
            {category === 'DEV'
              ? devFormat === 'UUID'
                ? 'RFC 4122 • 128-bit'
                : `${devBytes * 8}-bit • ${value.length} chars`
              : stdMode === 'PASSPHRASE'
                ? `${wordCount} words`
                : `${pwLen} chars`}
          </Text>
          <IconButton
            icon="refresh"
            size={16}
            color={colors.textSoft}
            variant="elevated"
            accessibilityLabel="Regenerate secret"
            onPress={() => {
              triggerHaptic('light');
              setSeed((s) => s + 1);
            }}
          />
        </View>
      </View>

      {category === 'DEV' ? (
        <View style={styles.sectionBlock}>
          <Text style={styles.label}>USE CASE PRESET</Text>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipRow}
          >
            {DEV_SECRET_PRESETS.map((preset) => {
              const active = preset.id === presetId;
              return (
                <PressableScale
                  key={preset.id}
                  hitSlop={4}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => selectPreset(preset.id)}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {preset.shortLabel}
                  </Text>
                </PressableScale>
              );
            })}
          </ScrollView>
          <Text style={styles.presetDesc}>{activePreset.description}</Text>

          <Text style={styles.label}>CHARACTER FORMAT</Text>
          <View style={styles.wrapRow}>
            {FORMAT_OPTIONS.map((fmt) => {
              const active = devFormat === fmt.value;
              return (
                <PressableScale
                  key={fmt.value}
                  hitSlop={4}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => {
                    triggerHaptic('selection');
                    setDevFormat(fmt.value);
                    setSeed((s) => s + 1);
                  }}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {fmt.label}
                  </Text>
                </PressableScale>
              );
            })}
          </View>

          {devFormat !== 'UUID' && (
            <>
              <Text style={styles.label}>
                {devFormat === 'HEX'
                  ? `BYTE LENGTH (${devBytes}B = ${devBytes * 2} HEX CHARS)`
                  : devFormat === 'BASE64URL'
                    ? `ENTROPY (${devBytes} BYTES)`
                    : `CHARACTER LENGTH (${devBytes} CHARS)`}
              </Text>
              <View style={styles.wrapRow}>
                {BYTE_OPTIONS.map((b) => {
                  const active = devBytes === b;
                  return (
                    <PressableScale
                      key={b}
                      hitSlop={4}
                      style={[styles.chip, active && styles.chipActive]}
                      onPress={() => {
                        triggerHaptic('selection');
                        setDevBytes(b);
                        setSeed((s) => s + 1);
                      }}
                    >
                      <Text style={[styles.chipText, active && styles.chipTextActive]}>
                        {b} {devFormat === 'HEX' || devFormat === 'BASE64URL' ? 'B' : 'chars'}
                      </Text>
                    </PressableScale>
                  );
                })}
              </View>
            </>
          )}

          <View style={styles.inlineInputs}>
            <View style={{ flex: 1 }}>
              <VaultTextField
                label="Prefix (Optional)"
                placeholder="e.g. sk_live_"
                value={devPrefix}
                onChangeText={setDevPrefix}
              />
            </View>
            <View style={{ flex: 1 }}>
              <VaultTextField
                label=".env Key Name"
                placeholder="SESSION_SECRET"
                value={envName}
                onChangeText={setEnvName}
                autoCapitalize="characters"
              />
            </View>
          </View>
        </View>
      ) : (
        <View style={styles.sectionBlock}>
          <SegmentedControl<StandardMode>
            value={stdMode}
            onChange={(next) => {
              setStdMode(next);
              setSeed((s) => s + 1);
            }}
            options={[
              { value: 'PASSWORD', label: 'Password', icon: 'key-outline' },
              { value: 'PASSPHRASE', label: 'Passphrase', icon: 'text-outline' },
            ]}
          />

          <View style={styles.wrapRow}>
            {stdMode === 'PASSWORD'
              ? [12, 16, 20, 24, 32].map((n) => (
                  <PressableScale
                    key={n}
                    hitSlop={4}
                    style={[styles.chip, pwLen === n && styles.chipActive]}
                    onPress={() => {
                      triggerHaptic('selection');
                      setPwLen(n);
                      setSeed((s) => s + 1);
                    }}
                  >
                    <Text style={[styles.chipText, pwLen === n && styles.chipTextActive]}>
                      {n} chars
                    </Text>
                  </PressableScale>
                ))
              : [3, 4, 5, 6, 7].map((n) => (
                  <PressableScale
                    key={n}
                    hitSlop={4}
                    style={[styles.chip, wordCount === n && styles.chipActive]}
                    onPress={() => {
                      triggerHaptic('selection');
                      setWordCount(n);
                      setSeed((s) => s + 1);
                    }}
                  >
                    <Text style={[styles.chipText, wordCount === n && styles.chipTextActive]}>
                      {n} words
                    </Text>
                  </PressableScale>
                ))}
          </View>

          {stdMode === 'PASSWORD' && (
            <View style={{ gap: 2 }}>
              <VaultSwitchRow
                icon="text-outline"
                title="Uppercase (A–Z)"
                value={uppercase}
                onValueChange={(v) => {
                  setUppercase(v);
                  setSeed((s) => s + 1);
                }}
              />
              <VaultSwitchRow
                icon="calculator-outline"
                title="Numbers (0–9)"
                value={numbers}
                onValueChange={(v) => {
                  setNumbers(v);
                  setSeed((s) => s + 1);
                }}
              />
              <VaultSwitchRow
                icon="at-outline"
                title="Symbols (!@#$)"
                value={symbols}
                onValueChange={(v) => {
                  setSymbols(v);
                  setSeed((s) => s + 1);
                }}
              />
            </View>
          )}
        </View>
      )}

      {/* Actions */}
      <View style={styles.actionsCol}>
        {onUseSecret ? (
          <PrimaryGradientButton
            label="Use This Secret"
            icon="checkmark-circle-outline"
            onPress={() => {
              triggerHaptic('success');
              onUseSecret(value, category === 'DEV' ? activePreset.shortLabel : undefined);
              onClose();
            }}
          />
        ) : (
          <PrimaryGradientButton
            label="Copy Secret"
            icon="copy-outline"
            onPress={() =>
              onCopy(category === 'DEV' ? activePreset.shortLabel : 'Generated Secret', value)
            }
          />
        )}

        <View style={styles.secondaryRow}>
          {category === 'DEV' && (
            <SecondaryButton
              compact
              containerStyle={{ flex: 1 }}
              icon="document-text-outline"
              label="Copy .env Line"
              onPress={() => onCopy(`${cleanEnvKey} (.env)`, `${cleanEnvKey}=${value}`)}
            />
          )}
          {onSaveToVault && (
            <SecondaryButton
              compact
              containerStyle={{ flex: 1 }}
              icon="shield-checkmark-outline"
              label="Save to Vault"
              onPress={() => {
                const suggestedTitle =
                  category === 'DEV'
                    ? `${activePreset.shortLabel} (${cleanEnvKey})`
                    : 'Generated Password';
                onClose();
                onSaveToVault(suggestedTitle, value);
              }}
            />
          )}
        </View>
      </View>
    </VaultModal>
  );
}

const createStyles = (c: WssColorPalette) => ({
  headerRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 10,
  },
  title: {
    color: c.text,
    fontSize: 18,
    fontWeight: '800' as const,
    letterSpacing: -0.3,
  },
  subtitle: {
    color: c.textMuted,
    fontSize: 12,
    marginTop: 2,
  },
  previewBox: {
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorderActive,
    borderRadius: WSS_RADIUS.lg,
    padding: 13,
    gap: 10,
  },
  previewText: {
    color: c.text,
    fontSize: 14.5,
    fontWeight: '700' as const,
    lineHeight: 21,
    fontFamily: Platform.OS === 'ios' ? 'Menlo' : 'monospace',
  },
  previewMetaRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
  },
  metaBadge: {
    color: c.primaryBright,
    fontSize: 11.5,
    fontWeight: '700' as const,
  },
  sectionBlock: {
    gap: 10,
  },
  label: {
    color: c.textDim,
    fontSize: 10.5,
    fontWeight: '800' as const,
    letterSpacing: 0.8,
  },
  chipRow: {
    gap: 7,
    paddingRight: 8,
  },
  wrapRow: {
    flexDirection: 'row' as const,
    flexWrap: 'wrap' as const,
    gap: 7,
  },
  chip: {
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.sm,
    paddingHorizontal: 11,
    paddingVertical: 7,
  },
  chipActive: {
    backgroundColor: c.primary,
    borderColor: c.primaryBright,
  },
  chipText: {
    color: c.textMuted,
    fontSize: 12,
    fontWeight: '600' as const,
  },
  chipTextActive: {
    color: c.onPrimary,
    fontWeight: '700' as const,
  },
  presetDesc: {
    color: c.textMuted,
    fontSize: 11.5,
    lineHeight: 16,
  },
  inlineInputs: {
    flexDirection: 'row' as const,
    gap: 8,
  },
  actionsCol: {
    gap: 8,
    marginTop: 2,
  },
  secondaryRow: {
    flexDirection: 'row' as const,
    gap: 8,
  },
});
