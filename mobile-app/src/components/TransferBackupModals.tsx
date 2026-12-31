import React, { useState } from 'react';
import { Alert, Share, Text, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { parseExternalPasswordExport } from '../lib/external-import';
import { WSS_RADIUS, useThemedStyles, useWssTheme, type WssColorPalette } from '../theme/wss-theme';
import { VaultModal } from './VaultModal';
import {
  IconButton,
  PrimaryGradientButton,
  SecondaryButton,
  SegmentedControl,
  triggerHaptic,
  VaultTextField,
} from './VaultUI';

interface TransferBackupModalsProps {
  mode: 'export' | 'import' | null;
  itemCount: number;
  exportTitle?: string;
  onClose: () => void;
  onGenerateExport: (passphrase: string) => Promise<string>;
  onImportBackup: (rawJson: string, passphrase: string) => Promise<{ added: number; total: number }>;
  onImportExternal?: (
    rawText: string,
    sectionName?: string,
  ) => Promise<{ added: number; total: number; formatLabel: string }>;
}

export function TransferBackupModals({
  mode,
  itemCount,
  exportTitle,
  onClose,
  onGenerateExport,
  onImportBackup,
  onImportExternal,
}: TransferBackupModalsProps) {
  const { colors } = useWssTheme();
  const styles = useThemedStyles(createStyles);
  const [importKind, setImportKind] = useState<'ZEROKEEP' | 'EXTERNAL'>('ZEROKEEP');
  const [passphrase, setPassphrase] = useState('');
  const [exportedText, setExportedText] = useState<string | null>(null);
  const [importJson, setImportJson] = useState('');
  const [externalSectionName, setExternalSectionName] = useState('Imported Passwords');
  const [busy, setBusy] = useState(false);

  function handleClose() {
    if (busy) return;
    setImportKind('ZEROKEEP');
    setPassphrase('');
    setExportedText(null);
    setImportJson('');
    setBusy(false);
    onClose();
  }

  async function handleExportCreate() {
    if (passphrase.trim().length < 4) {
      Alert.alert('Passphrase Too Short', 'Enter at least 4 characters to lock your backup file.');
      return;
    }
    setBusy(true);
    try {
      const json = await onGenerateExport(passphrase.trim());
      setExportedText(json);
      triggerHaptic('success');
    } catch (err) {
      Alert.alert('Export Failed', err instanceof Error ? err.message : 'Unable to create backup.');
    } finally {
      setBusy(false);
    }
  }

  async function handleShareBackup() {
    if (!exportedText) return;
    await Share.share({
      title: 'ZeroKeep Encrypted Backup',
      message: exportedText,
    }).catch(() => undefined);
  }

  async function handleCopyBackup() {
    if (!exportedText) return;
    await Clipboard.setStringAsync(exportedText);
    triggerHaptic('success');
    Alert.alert('Backup Copied', 'Encrypted ZeroKeep backup copied to your clipboard.');
  }

  async function handlePasteFromClipboard() {
    const txt = await Clipboard.getStringAsync();
    if (!txt.trim()) {
      Alert.alert('Clipboard Empty', 'Copy your ZeroKeep backup text first, then tap Paste.');
      return;
    }
    setImportJson(txt);
    triggerHaptic('light');
  }

  async function handleImportSubmit() {
    if (!importJson.trim()) {
      Alert.alert(
        'Missing Data',
        importKind === 'EXTERNAL'
          ? 'Paste your Chrome/Edge/1Password CSV or Bitwarden JSON text first.'
          : 'Paste your ZeroKeep backup data first.',
      );
      return;
    }

    if (importKind === 'EXTERNAL') {
      if (!onImportExternal) return;
      setBusy(true);
      try {
        // Validate locally before persisting
        parseExternalPasswordExport(importJson);
        const res = await onImportExternal(
          importJson,
          externalSectionName.trim() || undefined,
        );
        triggerHaptic('success');
        Alert.alert(
          `${res.formatLabel} Imported`,
          res.added > 0
            ? `Added ${res.added} new item${res.added === 1 ? '' : 's'} encrypted on-device (${res.total} total in vault).`
            : 'All items from this export are already in your vault.',
        );
        setImportJson('');
        setImportKind('ZEROKEEP');
        onClose();
      } catch (err) {
        Alert.alert(
          'Import Failed',
          err instanceof Error ? err.message : 'Could not parse CSV or JSON export.',
        );
      } finally {
        setBusy(false);
      }
      return;
    }

    if (passphrase.trim().length < 4) {
      Alert.alert('Passphrase Required', 'Enter the transfer passphrase used during export.');
      return;
    }
    setBusy(true);
    try {
      const res = await onImportBackup(importJson, passphrase.trim());
      triggerHaptic('success');
      Alert.alert(
        'Backup Imported',
        res.added > 0
          ? `Added ${res.added} secret${res.added === 1 ? '' : 's'} cleanly (${res.total} total in vault).`
          : 'All secrets from this backup are already in your vault.',
      );
      setPassphrase('');
      setImportJson('');
      setExportedText(null);
      onClose();
    } catch (err) {
      Alert.alert('Import Failed', err instanceof Error ? err.message : 'Unable to decrypt backup.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <VaultModal visible={mode !== null} onClose={handleClose}>
      <View style={styles.headerRow}>
        <Text style={styles.modalTitle}>
          {mode === 'export'
            ? exportTitle
              ? `Export: ${exportTitle}`
              : 'Export for New Phone'
            : 'Import Passwords'}
        </Text>
        <IconButton
          icon="close"
          size={20}
          color={colors.textMuted}
          accessibilityLabel="Close backup dialog"
          onPress={handleClose}
        />
      </View>

      {mode === 'export' ? (
        <>
          <Text style={styles.helperText}>
            Create a password-encrypted backup of all {itemCount} item
            {itemCount === 1 ? '' : 's'} so you can move them easily to another phone.
          </Text>

          {!exportedText ? (
            <>
              <VaultTextField
                label="Transfer Passphrase"
                icon="key-outline"
                placeholder="Set a temporary password (min 4 chars)"
                value={passphrase}
                onChangeText={setPassphrase}
                secureTextEntry
                returnKeyType="done"
                onSubmitEditing={handleExportCreate}
              />
              <PrimaryGradientButton
                label="Create Encrypted Backup"
                loadingLabel="Encrypting Backup..."
                icon="shield-checkmark-outline"
                loading={busy}
                onPress={handleExportCreate}
              />
            </>
          ) : (
            <View style={{ gap: 10 }}>
              <View style={styles.readyBanner}>
                <Ionicons name="checkmark-circle" size={18} color={colors.success} />
                <Text style={styles.readyText}>
                  Encrypted backup ready ({itemCount} item{itemCount === 1 ? '' : 's'}).
                </Text>
              </View>
              <PrimaryGradientButton
                label="Share / Save Backup"
                icon="share-outline"
                onPress={handleShareBackup}
              />
              <SecondaryButton
                icon="copy-outline"
                label="Copy Backup Text"
                onPress={handleCopyBackup}
              />
            </View>
          )}
        </>
      ) : (
        <>
          {onImportExternal && (
            <SegmentedControl<'ZEROKEEP' | 'EXTERNAL'>
              value={importKind}
              onChange={(next) => {
                setImportKind(next);
                setImportJson('');
              }}
              options={[
                { value: 'ZEROKEEP', label: 'ZeroKeep File', icon: 'shield-checkmark-outline' },
                { value: 'EXTERNAL', label: 'Chrome / Bitwarden', icon: 'globe-outline' },
              ]}
            />
          )}

          <Text style={styles.helperText}>
            {importKind === 'EXTERNAL'
              ? 'Paste Chrome/Edge/1Password CSV or Bitwarden JSON offline. Nothing leaves your phone.'
              : 'Paste the ZeroKeep backup JSON from your previous phone and enter its transfer passphrase.'}
          </Text>

          <SecondaryButton
            icon="clipboard-outline"
            label={
              importKind === 'EXTERNAL'
                ? 'Paste CSV / JSON from Clipboard'
                : 'Paste Backup from Clipboard'
            }
            onPress={handlePasteFromClipboard}
          />

          <VaultTextField
            label={importKind === 'EXTERNAL' ? 'CSV or Bitwarden JSON' : 'Backup Data (JSON)'}
            icon="code-slash-outline"
            placeholder={
              importKind === 'EXTERNAL'
                ? 'name,url,username,password\nGitHub,https://github.com,...'
                : '{"app":"ZeroKeep","format":"zerokeep-backup-v1",...}'
            }
            value={importJson}
            onChangeText={setImportJson}
            multiline
          />

          {importKind === 'EXTERNAL' ? (
            <VaultTextField
              label="Target Section Name (Optional)"
              icon="folder-open-outline"
              placeholder="e.g. Imported Passwords (leave blank for Root)"
              value={externalSectionName}
              onChangeText={setExternalSectionName}
              autoCapitalize="words"
            />
          ) : (
            <VaultTextField
              label="Transfer Passphrase"
              icon="key-outline"
              placeholder="Passphrase used during export"
              value={passphrase}
              onChangeText={setPassphrase}
              secureTextEntry
              returnKeyType="done"
              onSubmitEditing={handleImportSubmit}
            />
          )}

          <PrimaryGradientButton
            label={
              importKind === 'EXTERNAL'
                ? 'Encrypt & Import Offline'
                : 'Decrypt & Import Secrets'
            }
            loadingLabel={importKind === 'EXTERNAL' ? 'Importing & Encrypting...' : 'Decrypting & Importing...'}
            icon="cloud-download-outline"
            loading={busy}
            onPress={handleImportSubmit}
          />
        </>
      )}

      <SecondaryButton variant="ghost" label="Close" onPress={handleClose} disabled={busy} />
    </VaultModal>
  );
}

const createStyles = (c: WssColorPalette) => ({
  headerRow: {
    flexDirection: 'row' as const,
    justifyContent: 'space-between' as const,
    alignItems: 'center' as const,
  },
  modalTitle: {
    color: c.text,
    fontSize: 18,
    fontWeight: '800' as const,
  },
  helperText: {
    color: c.textMuted,
    fontSize: 12.5,
    lineHeight: 18,
  },
  readyBanner: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 8,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.md,
    padding: 12,
  },
  readyText: {
    color: c.textSoft,
    fontSize: 13,
    fontWeight: '600' as const,
  },
});
