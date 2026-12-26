import React, { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import type { MobileVaultItem } from '../lib/mobile-vault-crypto';
import { fetchBreachRangeFromApi } from '../lib/mobile-vault-storage';
import { analyzeVaultHealth, checkPasswordBreaches } from '../lib/vault-health';
import { WSS_RADIUS, useThemedStyles, useWssTheme, type WssColorPalette } from '../theme/wss-theme';
import { PrimaryGradientButton, triggerHaptic } from '../components/VaultUI';

interface SecurityScreenProps {
  items: MobileVaultItem[];
  onInspectItem: (item: MobileVaultItem) => void;
}

export function SecurityScreen({ items, onInspectItem }: SecurityScreenProps) {
  const { colors } = useWssTheme();
  const styles = useThemedStyles(createStyles);
  const report = useMemo(() => analyzeVaultHealth(items), [items]);
  const [scanning, setScanning] = useState(false);
  const [breachHits, setBreachHits] = useState<Record<string, number> | null>(null);

  const breachedItems = useMemo(() => {
    if (!breachHits) return [];
    return items.filter((it) => Boolean(breachHits[it.id]));
  }, [breachHits, items]);

  const effectiveScore = useMemo(() => {
    if (!breachHits || report.totalChecked === 0) return report.score;
    const penalty = breachedItems.length * Math.ceil(100 / report.totalChecked);
    return Math.max(0, report.score - penalty);
  }, [breachHits, breachedItems.length, report.score, report.totalChecked]);

  const scoreColor =
    effectiveScore >= 85
      ? colors.success
      : effectiveScore >= 60
        ? colors.warning
        : colors.danger;

  async function handleBreachScan() {
    if (scanning) return;
    setScanning(true);
    try {
      const hits = await checkPasswordBreaches(items, fetchBreachRangeFromApi);
      setBreachHits(hits);
      triggerHaptic('success');
    } catch (err) {
      Alert.alert(
        'Breach Scan Unavailable',
        err instanceof Error ? err.message : 'Unable to reach public breach range lookup.',
      );
    } finally {
      setScanning(false);
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
      <Text style={styles.heading}>Security Health</Text>
      <Text style={styles.subheading}>
        Strength & common-password audit runs offline. Breach scan uses k-anonymity (5-char SHA-1
        prefix only).
      </Text>

      <View style={styles.scoreCard}>
        <View style={[styles.scoreRing, { borderColor: scoreColor }]}>
          <Text style={[styles.scoreNumber, { color: scoreColor }]}>{effectiveScore}</Text>
          <Text style={styles.scoreMax}>/ 100</Text>
        </View>

        <View style={{ flex: 1, gap: 8 }}>
          <View style={styles.statRow}>
            <View style={[styles.statDot, { backgroundColor: colors.success }]} />
            <Text style={styles.statLabel}>Strong & Unique</Text>
            <Text style={styles.statCount}>{report.strongCount}</Text>
          </View>
          <View style={styles.statRow}>
            <View style={[styles.statDot, { backgroundColor: colors.warning }]} />
            <Text style={styles.statLabel}>Weak / Common</Text>
            <Text style={styles.statCount}>{report.weakItems.length}</Text>
          </View>
          <View style={styles.statRow}>
            <View style={[styles.statDot, { backgroundColor: colors.danger }]} />
            <Text style={styles.statLabel}>Reused Secrets</Text>
            <Text style={styles.statCount}>{report.reusedItems.length}</Text>
          </View>
          {breachHits && (
            <View style={styles.statRow}>
              <View style={[styles.statDot, { backgroundColor: '#F43F5E' }]} />
              <Text style={styles.statLabel}>Publicly Leaked</Text>
              <Text style={styles.statCount}>{breachedItems.length}</Text>
            </View>
          )}
        </View>
      </View>

      {report.totalChecked > 0 && (
        <View style={styles.breachCard}>
          <PrimaryGradientButton
            label={
              breachHits ? 'Re-Scan Public Breaches (k-Anonymity)' : 'Check for Publicly Leaked Passwords'
            }
            icon="globe-outline"
            loading={scanning}
            onPress={handleBreachScan}
          />
          <Text style={styles.breachPrivacy}>
            Zero-Knowledge Guarantee: Only the first 5 characters of a local SHA-1 hash are queried.
            Neither your plaintext password nor full hash ever leaves this device.
          </Text>
        </View>
      )}

      {report.totalChecked === 0 && (
        <View style={styles.cleanCard}>
          <Ionicons name="shield-checkmark" size={32} color={colors.primaryBright} />
          <Text style={styles.cleanTitle}>No Secrets Audited Yet</Text>
          <Text style={styles.cleanSub}>
            Add logins or wallets in the Vault tab to analyze password strength and reuse.
          </Text>
        </View>
      )}

      {breachedItems.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>PUBLICLY LEAKED ({breachedItems.length})</Text>
          {breachedItems.map((item) => (
            <Pressable
              key={`breach-${item.id}`}
              style={styles.issueRow}
              onPress={() => {
                triggerHaptic('light');
                onInspectItem(item);
              }}
            >
              <View style={[styles.issueBadge, { backgroundColor: 'rgba(244, 63, 94, 0.18)' }]}>
                <Ionicons name="alert-circle-outline" size={18} color="#FB7185" />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.issueTitle}>{item.title}</Text>
                <Text style={styles.issueDesc}>
                  Found {breachHits?.[item.id]?.toLocaleString()} times in public breaches — rotate now
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textDim} />
            </Pressable>
          ))}
        </View>
      )}

      {report.totalChecked > 0 &&
        report.weakItems.length === 0 &&
        report.reusedItems.length === 0 &&
        breachedItems.length === 0 && (
          <View style={styles.cleanCard}>
            <Ionicons name="checkmark-circle" size={34} color={colors.success} />
            <Text style={styles.cleanTitle}>All Credentials Strong & Unique</Text>
            <Text style={styles.cleanSub}>
              {breachHits
                ? 'Passed offline dictionary, reuse, and k-anonymity public breach checks.'
                : 'Passed offline strength and reuse checks. Run breach scan above to check public leaks.'}
            </Text>
          </View>
        )}

      {report.weakItems.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>WEAK OR COMMON PASSWORDS ({report.weakItems.length})</Text>
          {report.weakItems.map((item) => {
            const isCommon = report.commonItems.some((c) => c.id === item.id);
            return (
              <Pressable
                key={`weak-${item.id}`}
                style={styles.issueRow}
                onPress={() => {
                  triggerHaptic('light');
                  onInspectItem(item);
                }}
              >
                <View style={[styles.issueBadge, { backgroundColor: 'rgba(245, 158, 11, 0.16)' }]}>
                  <Ionicons name="warning-outline" size={18} color={colors.warning} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.issueTitle}>{item.title}</Text>
                  <Text style={styles.issueDesc}>
                    {isCommon
                      ? 'Matched offline common-password list — replace immediately'
                      : 'Under 12 chars or missing mixed character classes'}
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={18} color={colors.textDim} />
              </Pressable>
            );
          })}
        </View>
      )}

      {report.reusedItems.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>REUSED SECRETS ({report.reusedItems.length})</Text>
          {report.reusedItems.map((item) => (
            <Pressable
              key={`reused-${item.id}`}
              style={styles.issueRow}
              onPress={() => {
                triggerHaptic('light');
                onInspectItem(item);
              }}
            >
              <View style={[styles.issueBadge, { backgroundColor: colors.dangerMuted }]}>
                <Ionicons name="copy-outline" size={18} color={colors.danger} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.issueTitle}>{item.title}</Text>
                <Text style={styles.issueDesc}>Same secret used on multiple accounts</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textDim} />
            </Pressable>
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
  scoreCard: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 18,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.xl,
    padding: 18,
  },
  scoreRing: {
    width: 88,
    height: 88,
    borderRadius: 99,
    borderWidth: 5,
    backgroundColor: c.bgElevated,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  scoreNumber: {
    fontSize: 26,
    fontWeight: '800' as const,
  },
  scoreMax: {
    color: c.textDim,
    fontSize: 11,
    fontWeight: '700' as const,
  },
  statRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 8,
  },
  statDot: {
    width: 8,
    height: 8,
    borderRadius: 99,
  },
  statLabel: {
    flex: 1,
    color: c.textSoft,
    fontSize: 13,
    fontWeight: '600' as const,
  },
  statCount: {
    color: c.text,
    fontSize: 14,
    fontWeight: '800' as const,
  },
  breachCard: {
    backgroundColor: c.bgElevated,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.xl,
    padding: 14,
    gap: 10,
  },
  breachPrivacy: {
    color: c.textMuted,
    fontSize: 11.5,
    lineHeight: 16,
    textAlign: 'center' as const,
  },
  cleanCard: {
    backgroundColor: c.bgElevated,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.xl,
    padding: 24,
    alignItems: 'center' as const,
    gap: 8,
  },
  cleanTitle: {
    color: c.text,
    fontSize: 16,
    fontWeight: '700' as const,
    textAlign: 'center' as const,
  },
  cleanSub: {
    color: c.textMuted,
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center' as const,
  },
  section: {
    gap: 8,
  },
  sectionTitle: {
    color: c.textDim,
    fontSize: 11,
    fontWeight: '800' as const,
    letterSpacing: 0.9,
    marginLeft: 2,
  },
  issueRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 12,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.lg,
    padding: 12,
  },
  issueBadge: {
    width: 38,
    height: 38,
    borderRadius: WSS_RADIUS.sm,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  issueTitle: {
    color: c.text,
    fontSize: 14.5,
    fontWeight: '700' as const,
  },
  issueDesc: {
    color: c.textMuted,
    fontSize: 12,
  },
});
