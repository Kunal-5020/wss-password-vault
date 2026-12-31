import React, { useMemo } from 'react';
import { ScrollView, Text, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import type { MobileVaultItem } from '../lib/mobile-vault-crypto';
import { analyzeVaultHealth, findAgedPasswords } from '../lib/vault-health';
import { WSS_RADIUS, useThemedStyles, useWssTheme, type WssColorPalette } from '../theme/wss-theme';
import { EASE_OUT, PressableScale } from '../components/Motion';
import { SecondaryButton, triggerHaptic } from '../components/VaultUI';

interface SecurityScreenProps {
  items: MobileVaultItem[];
  onInspectItem: (item: MobileVaultItem) => void;
  onFixItem?: (item: MobileVaultItem) => void;
}

export function SecurityScreen({ items, onInspectItem, onFixItem }: SecurityScreenProps) {
  const { colors } = useWssTheme();
  const styles = useThemedStyles(createStyles);
  const report = useMemo(() => analyzeVaultHealth(items), [items]);
  const agedEntries = useMemo(() => findAgedPasswords(items, 180), [items]);
  const commonIds = useMemo(
    () => new Set(report.commonItems.map((it) => it.id)),
    [report.commonItems],
  );
  const weakOnlyItems = useMemo(
    () => report.weakItems.filter((it) => !commonIds.has(it.id)),
    [commonIds, report.weakItems],
  );
  const coverage = useMemo(() => {
    const counts = { LOGIN: 0, AUTHENTICATOR: 0, CARD: 0, WALLET: 0, NOTE: 0 };
    for (const it of items) counts[it.type] += 1;
    return counts;
  }, [items]);

  const scoreColor =
    report.score >= 85
      ? colors.success
      : report.score >= 60
        ? colors.warning
        : colors.danger;

  return (
    <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
      <Text style={styles.heading}>Security Health</Text>
      <Text style={styles.subheading}>
        100% offline strength, reuse, and common-password audit running locally on your device.
      </Text>

      <Animated.View
        entering={FadeInDown.duration(240).easing(EASE_OUT)}
        style={styles.scoreCard}
      >
        <View style={[styles.scoreRing, { borderColor: scoreColor }]}>
          <Text style={[styles.scoreNumber, { color: scoreColor }]}>{report.score}</Text>
          <Text style={styles.scoreMax}>/ 100</Text>
        </View>

        <View style={{ flex: 1, gap: 8 }}>
          <View style={styles.statRow}>
            <View style={[styles.statDot, { backgroundColor: colors.success }]} />
            <Text style={styles.statLabel}>Strong &amp; Unique</Text>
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
        </View>
      </Animated.View>

      <View style={styles.offlineBanner}>
        <Ionicons name="cloud-offline-outline" size={18} color={colors.successText} />
        <Text style={styles.offlineText}>
          Zero Internet Requests: All checks happen strictly inside your phone&apos;s memory.
        </Text>
      </View>

      {items.length > 0 && (
        <View style={styles.coverageRow}>
          {[
            { label: 'Logins', val: coverage.LOGIN },
            { label: '2FA', val: coverage.AUTHENTICATOR },
            { label: 'Cards', val: coverage.CARD },
            { label: 'Wallets', val: coverage.WALLET },
            { label: 'Notes', val: coverage.NOTE },
          ].map((c) => (
            <View key={c.label} style={styles.coveragePill}>
              <Text style={styles.coverageVal}>{c.val}</Text>
              <Text style={styles.coverageLbl}>{c.label}</Text>
            </View>
          ))}
        </View>
      )}

      {report.totalChecked === 0 && (
        <Animated.View
          entering={FadeInDown.delay(60).duration(240).easing(EASE_OUT)}
          style={styles.cleanCard}
        >
          <Ionicons name="shield-checkmark" size={32} color={colors.primaryBright} />
          <Text style={styles.cleanTitle}>No Secrets Audited Yet</Text>
          <Text style={styles.cleanSub}>
            Add logins or wallets in the Vault tab to analyze password strength and reuse.
          </Text>
        </Animated.View>
      )}

      {report.commonItems.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>
            COMMON / COMPROMISED PASSWORDS ({report.commonItems.length})
          </Text>
          {report.commonItems.map((item) => (
            <View key={`common-${item.id}`} style={styles.issueRow}>
              <PressableScale
                containerStyle={{ flex: 1 }}
                style={styles.issueTapArea}
                accessibilityLabel={`Inspect ${item.title}`}
                onPress={() => {
                  triggerHaptic('light');
                  onInspectItem(item);
                }}
              >
                <View style={[styles.issueBadge, { backgroundColor: colors.dangerMuted }]}>
                  <Ionicons name="warning-outline" size={18} color={colors.dangerText} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.issueTitle}>{item.title}</Text>
                  <Text style={styles.issueHint}>
                    Found in offline dictionary — replace with a generated password
                  </Text>
                </View>
              </PressableScale>
              {onFixItem ? (
                <SecondaryButton compact label="Fix" onPress={() => onFixItem(item)} />
              ) : (
                <Ionicons name="chevron-forward" size={16} color={colors.textDim} />
              )}
            </View>
          ))}
        </View>
      )}

      {weakOnlyItems.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>WEAK PASSWORDS ({weakOnlyItems.length})</Text>
          {weakOnlyItems.map((item) => (
            <View key={`weak-${item.id}`} style={styles.issueRow}>
              <PressableScale
                containerStyle={{ flex: 1 }}
                style={styles.issueTapArea}
                accessibilityLabel={`Inspect ${item.title}`}
                onPress={() => {
                  triggerHaptic('light');
                  onInspectItem(item);
                }}
              >
                <View style={[styles.issueBadge, { backgroundColor: 'rgba(245, 158, 11, 0.16)' }]}>
                  <Ionicons name="shield-outline" size={18} color={colors.warning} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.issueTitle}>{item.title}</Text>
                  <Text style={styles.issueHint}>Short or low-character complexity</Text>
                </View>
              </PressableScale>
              {onFixItem ? (
                <SecondaryButton compact label="Fix" onPress={() => onFixItem(item)} />
              ) : (
                <Ionicons name="chevron-forward" size={16} color={colors.textDim} />
              )}
            </View>
          ))}
        </View>
      )}

      {report.reusedItems.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>REUSED PASSWORDS ({report.reusedItems.length})</Text>
          {report.reusedItems.map((item) => (
            <PressableScale
              key={`reused-${item.id}`}
              style={styles.issueRow}
              accessibilityLabel={`Inspect ${item.title}`}
              onPress={() => {
                triggerHaptic('light');
                onInspectItem(item);
              }}
            >
              <View style={[styles.issueBadge, { backgroundColor: colors.primaryMuted }]}>
                <Ionicons name="copy-outline" size={18} color={colors.primaryBright} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.issueTitle}>{item.title}</Text>
                <Text style={styles.issueHint}>Shared across multiple accounts</Text>
              </View>
              <Ionicons name="chevron-forward" size={16} color={colors.textDim} />
            </PressableScale>
          ))}
        </View>
      )}

      {agedEntries.length > 0 && (
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>
            ROTATION REMINDERS • 180+ DAYS ({agedEntries.length})
          </Text>
          {agedEntries.map(({ item, ageDays }) => (
            <View key={`aged-${item.id}`} style={styles.issueRow}>
              <PressableScale
                containerStyle={{ flex: 1 }}
                style={styles.issueTapArea}
                accessibilityLabel={`Rotate ${item.title}`}
                onPress={() => {
                  triggerHaptic('light');
                  onInspectItem(item);
                }}
              >
                <View style={[styles.issueBadge, { backgroundColor: 'rgba(56, 189, 248, 0.14)' }]}>
                  <Ionicons name="time-outline" size={18} color="#38BDF8" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.issueTitle}>{item.title}</Text>
                  <Text style={styles.issueHint}>
                    Last updated {ageDays} days ago — consider rotating
                  </Text>
                </View>
              </PressableScale>
              {onFixItem ? (
                <SecondaryButton compact label="Rotate" onPress={() => onFixItem(item)} />
              ) : (
                <Ionicons name="chevron-forward" size={16} color={colors.textDim} />
              )}
            </View>
          ))}
        </View>
      )}

      {report.totalChecked > 0 &&
        report.weakItems.length === 0 &&
        report.reusedItems.length === 0 && (
          <Animated.View
            entering={FadeInDown.delay(60).duration(240).easing(EASE_OUT)}
            style={styles.cleanCard}
          >
            <Ionicons name="checkmark-circle" size={34} color={colors.success} />
            <Text style={styles.cleanTitle}>All Secrets Look Strong!</Text>
            <Text style={styles.cleanSub}>
              No weak, common, or reused passwords detected across your offline vault.
            </Text>
          </Animated.View>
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
    backgroundColor: c.bgElevated,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.xl,
    padding: 18,
  },
  scoreRing: {
    width: 88,
    height: 88,
    borderRadius: 99,
    borderWidth: 4,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: c.surface,
  },
  scoreNumber: {
    fontSize: 26,
    fontWeight: '800' as const,
  },
  scoreMax: {
    color: c.textDim,
    fontSize: 11,
    fontWeight: '600' as const,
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
  offlineBanner: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 10,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.lg,
    padding: 13,
  },
  offlineText: {
    flex: 1,
    color: c.textMuted,
    fontSize: 12,
    lineHeight: 17,
  },
  coverageRow: {
    flexDirection: 'row' as const,
    gap: 8,
  },
  coveragePill: {
    flex: 1,
    alignItems: 'center' as const,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.md,
    paddingVertical: 8,
  },
  coverageVal: {
    color: c.text,
    fontSize: 15,
    fontWeight: '800' as const,
  },
  coverageLbl: {
    color: c.textMuted,
    fontSize: 10.5,
    fontWeight: '600' as const,
    marginTop: 1,
  },
  cleanCard: {
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.xl,
    padding: 24,
    alignItems: 'center' as const,
    gap: 8,
  },
  cleanTitle: {
    color: c.text,
    fontSize: 17,
    fontWeight: '700' as const,
  },
  cleanSub: {
    color: c.textMuted,
    fontSize: 13,
    textAlign: 'center' as const,
    lineHeight: 19,
  },
  section: {
    gap: 8,
  },
  sectionTitle: {
    color: c.textDim,
    fontSize: 11,
    fontWeight: '800' as const,
    letterSpacing: 0.9,
  },
  issueRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 10,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.lg,
    padding: 13,
  },
  issueTapArea: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 12,
  },
  issueBadge: {
    width: 36,
    height: 36,
    borderRadius: WSS_RADIUS.sm,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  issueTitle: {
    color: c.text,
    fontSize: 14.5,
    fontWeight: '700' as const,
  },
  issueHint: {
    color: c.textMuted,
    fontSize: 12,
    marginTop: 2,
  },
});
