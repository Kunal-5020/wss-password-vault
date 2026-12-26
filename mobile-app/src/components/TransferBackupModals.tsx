import React, { useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  Share,
  Text,
  View,
} from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { WSS_RADIUS, useThemedStyles, useWssTheme, type WssColorPalette } from '../theme/wss-theme';
import { PrimaryGradientButton, triggerHaptic, VaultTextField } from './VaultUI';

interface TransferBackupModalsProps {
  mode: 'export' | 'import' | null;
  itemCount: number;
  onClose: () => void;
  onGenerateExport: (passphrase: string) => Promise<string>;
  onImportBackup: (rawJson: string, passphrase: string) => Promise<{ added: number; total: number }>;
}

export function TransferBackupModals({
  mode,
  itemCount,
  onClose,
  onGenerateExport,
  onImportBackup,
}: TransferBackupModalsProps) {
  const { colors } = useWssTheme();
  const styles = useThemedStyles(createStyles);
  const [passphrase, setPassphrase] = useState('');
  const [exportedText, setExportedText] = useState<string | null>(null);
  const [importJson, setImportJson] = useState('');
  const [busy, setBusy] = useState(false);

  function handleClose() {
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
      Alert.alert('Missing Backup', 'Paste your ZeroKeep backup data first.');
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
      handleClose();
    } catch (err) {
      Alert.alert('Import Failed', err instanceof Error ? err.message : 'Unable to decrypt backup.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal visible={mode !== null} transparent animationType="fade" onRequestClose={handleClose}>
      <View style={styles.modalBg}>
        <ScrollView contentContainerStyle={styles.scrollWrap} keyboardShouldPersistTaps="handled">
          <View style={styles.modalCard}>
            <View style={styles.headerRow}>
              <Text style={styles.modalTitle}>
                {mode === 'export' ? 'Export for New Phone' : 'Import Backup'}
              </Text>
              <Pressable onPress={handleClose} hitSlop={12}>
                <Ionicons name="close" size={22} color={colors.textMuted} />
              </Pressable>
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
                    />
                    <PrimaryGradientButton
                      label="Create Encrypted Backup"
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
                    <Pressable style={styles.secondaryBtn} onPress={handleCopyBackup}>
                      <Ionicons name="copy-outline" size={17} color={colors.primaryBright} />
                      <Text style={styles.secondaryText}>Copy Backup Text</Text>
                    </Pressable>
                  </View>
                )}
              </>
            ) : (
              <>
                <Text style={styles.helperText}>
                  Paste the ZeroKeep backup JSON from your previous phone and enter its transfer
                  passphrase.
                </Text>

                <Pressable style={styles.secondaryBtn} onPress={handlePasteFromClipboard}>
                  <Ionicons name="clipboard-outline" size={17} color={colors.primaryBright} />
                  <Text style={styles.secondaryText}>Paste Backup from Clipboard</Text>
                </Pressable>

                <VaultTextField
                  label="Backup Data (JSON)"
                  icon="code-slash-outline"
                  placeholder='{"app":"ZeroKeep","format":"zerokeep-backup-v1",...}'
                  value={importJson}
                  onChangeText={setImportJson}
                  multiline
                />

                <VaultTextField
                  label="Transfer Passphrase"
                  icon="key-outline"
                  placeholder="Passphrase used during export"
                  value={passphrase}
                  onChangeText={setPassphrase}
                  secureTextEntry
                />

                <PrimaryGradientButton
                  label="Decrypt & Import Secrets"
                  icon="cloud-download-outline"
                  loading={busy}
                  onPress={handleImportSubmit}
                />
              </>
            )}

            <Pressable style={styles.cancelBtn} onPress={handleClose}>
              <Text style={styles.cancelText}>Close</Text>
            </Pressable>
          </View>
        </ScrollView>
      </View>
    </Modal>
  );
}

const createStyles = (c: WssColorPalette) => ({
  modalBg: {
    flex: 1,
    backgroundColor: c.modalBackdrop,
  },
  scrollWrap: {
    flexGrow: 1,
    justifyContent: 'center' as const,
    padding: 20,
  },
  modalCard: {
    backgroundColor: c.bgElevated,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.xl,
    padding: 20,
    gap: 12,
  },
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
  secondaryBtn: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 8,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.md,
    paddingVertical: 12,
  },
  secondaryText: {
    color: c.primaryBright,
    fontSize: 13.5,
    fontWeight: '700' as const,
  },
  cancelBtn: {
    alignItems: 'center' as const,
    paddingVertical: 6,
  },
  cancelText: {
    color: c.textMuted,
    fontSize: 13.5,
    fontWeight: '600' as const,
  },
});
