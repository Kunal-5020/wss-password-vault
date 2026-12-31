import React, { useEffect, useMemo, useState } from 'react';
import { Alert, BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, {
  FadeIn,
  FadeInDown,
  FadeOut,
  FadeOutDown,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { useKeyboardState } from 'react-native-keyboard-controller';
import type {
  MobileVaultItem,
  MobileVaultItemType,
  VaultSection,
} from '../lib/mobile-vault-crypto';
import { formatSectionItemsAsDotEnv } from '../lib/env-bundle';
import type { MobileVaultSession } from '../lib/mobile-vault-storage';
import { WSS_RADIUS, useThemedStyles, useWssTheme, type WssColorPalette } from '../theme/wss-theme';
import { AnimatedWssLogo } from '../components/AnimatedWssLogo';
import { EASE_OUT, PressableScale } from '../components/Motion';
import { QuickCopyDock } from '../components/QuickCopyDock';
import { getCopyablePrimarySecret, ITEM_META, SecretCard } from '../components/SecretCard';
import { VaultModal } from '../components/VaultModal';
import {
  IconButton,
  PrimaryGradientButton,
  SecondaryButton,
  triggerHaptic,
  VaultTextField,
} from '../components/VaultUI';

interface VaultHomeScreenProps {
  session: MobileVaultSession;
  items: MobileVaultItem[];
  sections: VaultSection[];
  pinned: MobileVaultItem | null;
  onDismissPin: () => void;
  onCopy: (label: string, val?: string) => void;
  onSelectItem: (item: MobileVaultItem) => void;
  onOpenAdd: (opts?: { presetType?: MobileVaultItemType; sectionId?: string }) => void;
  onOpenImport: () => void;
  onCreateSection: (params: { name: string; parentId?: string }) => Promise<VaultSection>;
  onRenameSection: (id: string, name: string) => Promise<void>;
  onDeleteSection: (id: string) => Promise<void>;
  onMoveItemsToSection: (itemIds: string[], targetSectionId?: string) => Promise<void>;
  onLockNow: () => void;
  onExportSection?: (
    sec: VaultSection,
    scopedItems: MobileVaultItem[],
    scopedSections: VaultSection[],
  ) => void;
  searchFocusToken?: number;
}

export function getSectionPathLabel(
  sectionId: string | undefined,
  sections: VaultSection[],
): string | undefined {
  if (!sectionId) return undefined;
  const map = new Map(sections.map((s) => [s.id, s]));
  const parts: string[] = [];
  let curr = map.get(sectionId);
  let guard = 0;
  while (curr && guard < 6) {
    parts.unshift(curr.name);
    curr = curr.parentId ? map.get(curr.parentId) : undefined;
    guard += 1;
  }
  return parts.length > 0 ? parts.join(' › ') : undefined;
}

export function VaultHomeScreen({
  session,
  items,
  sections,
  pinned,
  onDismissPin,
  onCopy,
  onSelectItem,
  onOpenAdd,
  onOpenImport,
  onCreateSection,
  onRenameSection,
  onDeleteSection,
  onMoveItemsToSection,
  onLockNow,
  onExportSection,
  searchFocusToken = 0,
}: VaultHomeScreenProps) {
  const { colors } = useWssTheme();
  const styles = useThemedStyles(createStyles);
  const keyboardVisible = useKeyboardState((s) => s.isVisible);
  const reduced = useReducedMotion();

  const [search, setSearch] = useState('');
  const [filterType, setFilterType] = useState<MobileVaultItemType | 'ALL'>('ALL');
  const [sortMode, setSortMode] = useState<'RECENT' | 'AZ'>('RECENT');
  const [currentSectionId, setCurrentSectionId] = useState<string | undefined>(undefined);

  // Multi-Select / Connect & Move to Section state
  const [selectionMode, setSelectionMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [showMoveModal, setShowMoveModal] = useState(false);
  const [quickNewSectionName, setQuickNewSectionName] = useState('');
  const [movingItems, setMovingItems] = useState(false);

  // Rotating '+' FAB Speed-Dial state
  const [fabOpen, setFabOpen] = useState(false);
  const fabProgress = useSharedValue(0);

  // Section create / rename modal state
  const [sectionModal, setSectionModal] = useState<{
    mode: 'create' | 'rename';
    targetId?: string;
    initialName: string;
  } | null>(null);
  const [sectionNameDraft, setSectionNameDraft] = useState('');
  const [savingSection, setSavingSection] = useState(false);
  const [sectionActionTarget, setSectionActionTarget] = useState<VaultSection | null>(null);

  // Reset currentSectionId if its section was deleted
  useEffect(() => {
    if (currentSectionId && !sections.some((s) => s.id === currentSectionId)) {
      setCurrentSectionId(undefined);
    }
  }, [currentSectionId, sections]);

  // Clear selection if items are removed
  useEffect(() => {
    if (selectionMode && selectedIds.size === 0 && items.length === 0) {
      setSelectionMode(false);
    }
  }, [items.length, selectedIds.size, selectionMode]);

  useEffect(() => {
    if (reduced) {
      fabProgress.set(fabOpen ? 1 : 0);
      return;
    }
    fabProgress.set(
      withSpring(fabOpen ? 1 : 0, {
        duration: 320,
        dampingRatio: 0.78,
      }),
    );
  }, [fabOpen, fabProgress, reduced]);

  const fabIconStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${fabProgress.get() * 45}deg` }],
  }));

  const speedDialRow1Style = useAnimatedStyle(() => ({
    opacity: fabProgress.get(),
    transform: [
      { translateY: (1 - fabProgress.get()) * 20 },
      { scale: 0.88 + fabProgress.get() * 0.12 },
    ],
  }));

  const speedDialRow2Style = useAnimatedStyle(() => ({
    opacity: fabProgress.get(),
    transform: [
      { translateY: (1 - fabProgress.get()) * 14 },
      { scale: 0.88 + fabProgress.get() * 0.12 },
    ],
  }));

  const speedDialRow3Style = useAnimatedStyle(() => ({
    opacity: fabProgress.get(),
    transform: [
      { translateY: (1 - fabProgress.get()) * 8 },
      { scale: 0.88 + fabProgress.get() * 0.12 },
    ],
  }));

  // Breadcrumb trail for currentSectionId
  const breadcrumbs = useMemo(() => {
    const map = new Map(sections.map((s) => [s.id, s]));
    const trail: VaultSection[] = [];
    let curr = currentSectionId ? map.get(currentSectionId) : undefined;
    let guard = 0;
    while (curr && guard < 8) {
      trail.unshift(curr);
      curr = curr.parentId ? map.get(curr.parentId) : undefined;
      guard += 1;
    }
    return trail;
  }, [currentSectionId, sections]);

  const currentSection = breadcrumbs[breadcrumbs.length - 1];

  // Android hardware Back support: close selection mode -> close FAB -> step up section tree
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (showMoveModal || sectionModal) return false;
      if (selectionMode) {
        setSelectionMode(false);
        setSelectedIds(new Set());
        return true;
      }
      if (fabOpen) {
        setFabOpen(false);
        return true;
      }
      if (currentSectionId) {
        setCurrentSectionId(currentSection?.parentId);
        return true;
      }
      return false;
    });
    return () => sub.remove();
  }, [currentSection?.parentId, currentSectionId, fabOpen, sectionModal, selectionMode, showMoveModal]);

  // Subsections directly inside currentSectionId
  const childSections = useMemo(() => {
    if (search.trim()) {
      const q = search.toLowerCase();
      return sections.filter((s) => s.name.toLowerCase().includes(q));
    }
    return sections.filter((s) => (s.parentId ?? undefined) === currentSectionId);
  }, [currentSectionId, search, sections]);

  // Count nested items inside a section (including subsections)
  const sectionCounts = useMemo(() => {
    const childMap = new Map<string, string[]>();
    for (const s of sections) {
      if (s.parentId) {
        const list = childMap.get(s.parentId) ?? [];
        list.push(s.id);
        childMap.set(s.parentId, list);
      }
    }
    function collectIds(rootId: string): Set<string> {
      const out = new Set<string>([rootId]);
      const queue = [rootId];
      while (queue.length > 0) {
        const id = queue.shift()!;
        for (const cid of childMap.get(id) ?? []) {
          if (!out.has(cid)) {
            out.add(cid);
            queue.push(cid);
          }
        }
      }
      return out;
    }
    const counts = new Map<string, { items: number; subs: number }>();
    for (const s of sections) {
      const ids = collectIds(s.id);
      const itemCount = items.filter((it) => it.sectionId && ids.has(it.sectionId)).length;
      const subCount = (childMap.get(s.id) ?? []).length;
      counts.set(s.id, { items: itemCount, subs: subCount });
    }
    return counts;
  }, [items, sections]);

  const typeCounts = useMemo(() => {
    const counts: Record<MobileVaultItemType, number> = {
      LOGIN: 0,
      AUTHENTICATOR: 0,
      CARD: 0,
      WALLET: 0,
      NOTE: 0,
    };
    for (const it of items) counts[it.type] += 1;
    return counts;
  }, [items]);

  // Items visible in current view
  const visibleItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = items.filter((it) => {
      if (filterType !== 'ALL' && it.type !== filterType) return false;
      if (q) {
        const matchCustom = it.customFields?.some(
          (f) => f.label.toLowerCase().includes(q) || f.value.toLowerCase().includes(q),
        );
        return (
          it.title.toLowerCase().includes(q) ||
          (it.username && it.username.toLowerCase().includes(q)) ||
          (it.websiteUrl && it.websiteUrl.toLowerCase().includes(q)) ||
          (it.accountTag && it.accountTag.toLowerCase().includes(q)) ||
          (it.issuer && it.issuer.toLowerCase().includes(q)) ||
          Boolean(matchCustom)
        );
      }
      if (!currentSectionId && filterType !== 'ALL') {
        return true;
      }
      return (it.sectionId ?? undefined) === currentSectionId;
    });
    if (sortMode === 'AZ') {
      return [...list].sort((a, b) => a.title.localeCompare(b.title));
    }
    return list;
  }, [currentSectionId, filterType, items, search, sortMode]);

  function toggleSelectItem(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function enterSelectionWith(id: string) {
    setFabOpen(false);
    setSelectionMode(true);
    setSelectedIds(new Set([id]));
  }

  function exitSelection() {
    setSelectionMode(false);
    setSelectedIds(new Set());
    setShowMoveModal(false);
    setQuickNewSectionName('');
  }

  async function handleMoveSelectedTo(targetSectionId?: string) {
    if (selectedIds.size === 0 || movingItems) return;
    setMovingItems(true);
    try {
      await onMoveItemsToSection(Array.from(selectedIds), targetSectionId);
      triggerHaptic('success');
      exitSelection();
    } finally {
      setMovingItems(false);
    }
  }

  async function handleCreateAndMove() {
    if (!quickNewSectionName.trim() || selectedIds.size === 0 || movingItems) return;
    setMovingItems(true);
    try {
      const created = await onCreateSection({
        name: quickNewSectionName.trim(),
        parentId: currentSectionId,
      });
      await onMoveItemsToSection(Array.from(selectedIds), created.id);
      triggerHaptic('success');
      exitSelection();
    } finally {
      setMovingItems(false);
    }
  }

  async function handleSaveSectionModal() {
    if (!sectionModal || !sectionNameDraft.trim() || savingSection) return;
    setSavingSection(true);
    try {
      if (sectionModal.mode === 'create') {
        await onCreateSection({
          name: sectionNameDraft.trim(),
          parentId: currentSectionId,
        });
      } else if (sectionModal.targetId) {
        await onRenameSection(sectionModal.targetId, sectionNameDraft.trim());
      }
      triggerHaptic('success');
      setSectionModal(null);
      setSectionNameDraft('');
    } finally {
      setSavingSection(false);
    }
  }

  function collectDescendantIds(rootId: string): Set<string> {
    const out = new Set<string>([rootId]);
    const queue = [rootId];
    while (queue.length > 0) {
      const id = queue.shift()!;
      for (const s of sections) {
        if (s.parentId === id && !out.has(s.id)) {
          out.add(s.id);
          queue.push(s.id);
        }
      }
    }
    return out;
  }

  function promptSectionActions(sec: VaultSection) {
    triggerHaptic('selection');
    setSectionActionTarget(sec);
  }

  function handleCopySectionEnv(sec: VaultSection) {
    const ids = collectDescendantIds(sec.id);
    const scopedItems = items.filter((it) => it.sectionId && ids.has(it.sectionId));
    const envBlock = formatSectionItemsAsDotEnv(scopedItems);
    setSectionActionTarget(null);
    if (!envBlock) {
      Alert.alert('Nothing to Export', `No secrets or linked keys found inside "${sec.name}".`);
      return;
    }
    onCopy(`${sec.name} .env`, envBlock);
  }

  function handleTriggerSectionBackup(sec: VaultSection) {
    const ids = collectDescendantIds(sec.id);
    const scopedItems = items.filter((it) => it.sectionId && ids.has(it.sectionId));
    const scopedSections = sections.filter((s) => ids.has(s.id));
    setSectionActionTarget(null);
    if (scopedItems.length === 0) {
      Alert.alert('Section Empty', `Add entries inside "${sec.name}" before exporting.`);
      return;
    }
    onExportSection?.(sec, scopedItems, scopedSections);
  }

  return (
    <View style={styles.container}>
      {/* Compact Search Row (No bulky top header) */}
      <View style={styles.searchArea}>
        <View style={styles.searchRow}>
          <View style={{ flex: 1 }}>
            <VaultTextField
              focusToken={searchFocusToken}
              icon="search-outline"
              placeholder={
                currentSection
                  ? `Search inside ${currentSection.name}...`
                  : 'Search logins, 2FA, cards, sections...'
              }
              value={search}
              onChangeText={setSearch}
              trailingAction={
                search ? { label: 'Clear', onPress: () => setSearch('') } : undefined
              }
            />
          </View>
          {items.length > 0 && (
            <IconButton
              icon={selectionMode ? 'close' : 'checkbox-outline'}
              size={18}
              color={selectionMode ? colors.onPrimary : colors.textSoft}
              variant={selectionMode ? 'primaryMuted' : 'surface'}
              accessibilityLabel={selectionMode ? 'Cancel selection' : 'Select and organize items'}
              onPress={() => {
                if (selectionMode) {
                  exitSelection();
                } else {
                  setFabOpen(false);
                  setSelectionMode(true);
                  setSelectedIds(new Set());
                }
              }}
              style={[
                styles.inlineActionBtn,
                selectionMode && { backgroundColor: colors.primary },
              ]}
            />
          )}
          {session.lockMode !== 'NONE' && (
            <IconButton
              icon="lock-closed-outline"
              size={18}
              color={colors.primaryBright}
              variant="primaryMuted"
              accessibilityLabel="Lock ZeroKeep now"
              onPress={onLockNow}
              style={styles.inlineActionBtn}
            />
          )}
        </View>

        {/* Selection Mode Banner */}
        {selectionMode && (
          <Animated.View
            entering={FadeInDown.duration(180).easing(EASE_OUT)}
            style={styles.selectionHintBar}
          >
            <Text style={styles.selectionHintText}>
              {selectedIds.size === 0
                ? 'Tap items to connect or move into a Section'
                : `${selectedIds.size} selected`}
            </Text>
            <PressableScale
              hitSlop={8}
              onPress={() => {
                triggerHaptic('selection');
                if (selectedIds.size === visibleItems.length) {
                  setSelectedIds(new Set());
                } else {
                  setSelectedIds(new Set(visibleItems.map((it) => it.id)));
                }
              }}
            >
              <Text style={styles.selectAllText}>
                {selectedIds.size === visibleItems.length && visibleItems.length > 0
                  ? 'Clear All'
                  : 'Select All'}
              </Text>
            </PressableScale>
          </Animated.View>
        )}

        {/* Branching Breadcrumbs when inside a Section / Subsection */}
        {breadcrumbs.length > 0 && !search.trim() && (
          <Animated.View
            entering={FadeInDown.duration(180).easing(EASE_OUT)}
            style={styles.breadcrumbBar}
          >
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.breadcrumbScroll}
            >
              <PressableScale
                style={styles.crumbChip}
                accessibilityLabel="Back to Vault root"
                onPress={() => {
                  triggerHaptic('selection');
                  setCurrentSectionId(undefined);
                }}
              >
                <Ionicons name="home-outline" size={13} color={colors.primaryBright} />
                <Text style={styles.crumbText}>Vault</Text>
              </PressableScale>

              {breadcrumbs.map((crumb, idx) => {
                const isLast = idx === breadcrumbs.length - 1;
                return (
                  <View key={crumb.id} style={styles.crumbItemWrap}>
                    <Ionicons name="chevron-forward" size={13} color={colors.textDim} />
                    <PressableScale
                      style={[styles.crumbChip, isLast && styles.crumbChipActive]}
                      onPress={() => {
                        if (isLast) return;
                        triggerHaptic('selection');
                        setCurrentSectionId(crumb.id);
                      }}
                    >
                      <Text style={[styles.crumbText, isLast && styles.crumbTextActive]}>
                        {crumb.name}
                      </Text>
                    </PressableScale>
                  </View>
                );
              })}
            </ScrollView>

            {currentSection && (
              <IconButton
                icon="share-outline"
                size={16}
                color={colors.primaryBright}
                variant="primaryMuted"
                accessibilityLabel={`Export or manage ${currentSection.name}`}
                onPress={() => promptSectionActions(currentSection)}
                style={styles.addSubBtn}
              />
            )}

            <IconButton
              icon="folder-open-outline"
              size={16}
              color={colors.primaryBright}
              variant="primaryMuted"
              accessibilityLabel="Create subsection here"
              onPress={() => {
                setSectionNameDraft('');
                setSectionModal({ mode: 'create', initialName: '' });
              }}
              style={styles.addSubBtn}
            />
          </Animated.View>
        )}

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterRow}
        >
          {(['ALL', 'LOGIN', 'AUTHENTICATOR', 'CARD', 'WALLET', 'NOTE'] as const)
            .filter((t) => t === 'ALL' || filterType === t || typeCounts[t] > 0)
            .map((t) => {
              const active = filterType === t;
              return (
                <PressableScale
                  key={t}
                  hitSlop={6}
                  accessibilityLabel={t === 'ALL' ? 'Show all items' : `Filter by ${ITEM_META[t].label}`}
                  style={[styles.filterPill, active && styles.filterPillActive]}
                  onPress={() => {
                    triggerHaptic('selection');
                    setFilterType(t);
                  }}
                >
                  <Text style={[styles.filterText, active && styles.filterTextActive]}>
                    {t === 'ALL'
                      ? currentSection
                        ? `All Here (${visibleItems.length})`
                        : `All (${items.length})`
                      : `${ITEM_META[t].label} (${typeCounts[t]})`}
                  </Text>
                </PressableScale>
              );
            })}
          {items.length > 1 && (
            <PressableScale
              hitSlop={6}
              accessibilityLabel={`Sort order: ${sortMode === 'AZ' ? 'A to Z' : 'Recent'}`}
              style={[styles.filterPill, sortMode === 'AZ' && styles.filterPillActive]}
              onPress={() => {
                triggerHaptic('selection');
                setSortMode((m) => (m === 'RECENT' ? 'AZ' : 'RECENT'));
              }}
            >
              <Text style={[styles.filterText, sortMode === 'AZ' && styles.filterTextActive]}>
                {sortMode === 'AZ' ? 'Sort: A–Z' : 'Sort: Recent'}
              </Text>
            </PressableScale>
          )}
        </ScrollView>
      </View>

      {pinned && !selectionMode && (
        <QuickCopyDock item={pinned} onCopy={onCopy} onDismiss={onDismissPin} />
      )}

      <Animated.FlatList
        data={visibleItems}
        keyExtractor={(item) => item.id}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[styles.listContent, selectionMode && { paddingBottom: 120 }]}
        showsVerticalScrollIndicator={false}
        ListHeaderComponent={
          childSections.length > 0 && filterType === 'ALL' && !selectionMode ? (
            <View style={styles.sectionsBlock}>
              <View style={styles.sectionsHeaderRow}>
                <Text style={styles.sectionsTitle}>
                  {currentSection ? `SUBSECTIONS IN ${currentSection.name.toUpperCase()}` : 'SECTIONS'}
                </Text>
                <PressableScale
                  hitSlop={8}
                  accessibilityLabel="New section"
                  onPress={() => {
                    triggerHaptic('light');
                    setSectionNameDraft('');
                    setSectionModal({ mode: 'create', initialName: '' });
                  }}
                >
                  <Text style={styles.newSectionLink}>+ New</Text>
                </PressableScale>
              </View>

              <View style={styles.sectionsList}>
                {childSections.map((sec) => {
                  const counts = sectionCounts.get(sec.id) ?? { items: 0, subs: 0 };
                  return (
                    <View key={sec.id} style={styles.sectionCard}>
                      <PressableScale
                        containerStyle={{ flex: 1 }}
                        style={styles.sectionCardTap}
                        accessibilityLabel={`Open section ${sec.name}`}
                        onPress={() => {
                          triggerHaptic('selection');
                          setSearch('');
                          setCurrentSectionId(sec.id);
                        }}
                      >
                        <View style={styles.folderIconBox}>
                          <Ionicons name="folder-open-outline" size={18} color="#38BDF8" />
                        </View>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.sectionName} numberOfLines={1}>
                            {sec.name}
                          </Text>
                          <Text style={styles.sectionMeta}>
                            {counts.items} item{counts.items === 1 ? '' : 's'}
                            {counts.subs > 0
                              ? ` • ${counts.subs} subsection${counts.subs === 1 ? '' : 's'}`
                              : ''}
                          </Text>
                        </View>
                      </PressableScale>

                      <IconButton
                        icon="ellipsis-horizontal"
                        size={16}
                        color={colors.textDim}
                        variant="elevated"
                        accessibilityLabel={`Manage section ${sec.name}`}
                        onPress={() => promptSectionActions(sec)}
                        style={styles.secMoreBtn}
                      />
                      <Ionicons name="chevron-forward" size={16} color={colors.textDim} />
                    </View>
                  );
                })}
              </View>
            </View>
          ) : undefined
        }
        renderItem={({ item }) => (
          <SecretCard
            item={item}
            selectionMode={selectionMode}
            selected={selectedIds.has(item.id)}
            sectionBadge={
              search.trim() || (!currentSectionId && filterType !== 'ALL')
                ? getSectionPathLabel(item.sectionId, sections)
                : undefined
            }
            onPress={() => {
              if (selectionMode) {
                toggleSelectItem(item.id);
              } else {
                onSelectItem(item);
              }
            }}
            onLongPress={() => {
              if (!selectionMode) enterSelectionWith(item.id);
            }}
            onCopy={() =>
              onCopy(
                item.type === 'AUTHENTICATOR' ? `${item.title} 2FA` : item.title,
                getCopyablePrimarySecret(item),
              )
            }
          />
        )}
        ListEmptyComponent={
          childSections.length === 0 ? (
            <Animated.View
              entering={FadeInDown.duration(220).easing(EASE_OUT)}
              style={styles.emptyCard}
            >
              <AnimatedWssLogo size={76} showOrbit />
              <Text style={styles.emptyTitle}>
                {currentSection
                  ? `${currentSection.name} is empty`
                  : items.length === 0
                    ? 'Your vault is empty'
                    : 'No matching secrets'}
              </Text>
              <Text style={styles.emptyBody}>
                {currentSection
                  ? 'Add entries here or long-press existing items in Vault to move them into this section.'
                  : items.length === 0
                    ? 'Tap + to quickly save a login, scan a 2FA QR code, or create a section.'
                    : 'Try clearing your search or switching category filters.'}
              </Text>
              {(items.length === 0 || Boolean(currentSection)) && !search.trim() && (
                <View style={{ width: '100%', gap: 10, marginTop: 6 }}>
                  <PrimaryGradientButton
                    label={currentSection ? `Add Entry in ${currentSection.name}` : 'Add Your First Secret'}
                    icon="add-circle-outline"
                    onPress={() => onOpenAdd({ sectionId: currentSectionId })}
                  />
                  {items.length === 0 && !currentSection && (
                    <SecondaryButton
                      icon="cloud-download-outline"
                      label="Import Backup From Another Phone"
                      onPress={onOpenImport}
                    />
                  )}
                </View>
              )}
            </Animated.View>
          ) : undefined
        }
      />

      {/* Selection Action Bar (Connect / Move to Section) */}
      {selectionMode && (
        <Animated.View
          entering={FadeInDown.duration(200).easing(EASE_OUT)}
          exiting={FadeOutDown.duration(160)}
          style={styles.selectionBar}
        >
          <SecondaryButton
            variant="ghost"
            label="Cancel"
            onPress={exitSelection}
          />
          <PrimaryGradientButton
            containerStyle={{ flex: 1 }}
            label={
              selectedIds.size > 0
                ? `Move ${selectedIds.size} to Section`
                : 'Select Items Above'
            }
            icon="folder-open-outline"
            disabled={selectedIds.size === 0}
            onPress={() => setShowMoveModal(true)}
          />
        </Animated.View>
      )}

      {/* Backdrop & Rotating '+' Speed-Dial Menu */}
      {fabOpen && !selectionMode && !keyboardVisible && (
        <Animated.View
          entering={FadeIn.duration(160).easing(EASE_OUT)}
          exiting={FadeOut.duration(140)}
          style={styles.fabBackdrop}
        >
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setFabOpen(false)} />
        </Animated.View>
      )}

      {!selectionMode && !keyboardVisible && (
        <View style={styles.fabAnchor} pointerEvents="box-none">
          {fabOpen && (
            <View style={styles.speedDialList} pointerEvents="box-none">
              <Animated.View style={speedDialRow1Style}>
                <PressableScale
                  style={styles.dialPill}
                  accessibilityLabel="Create new section or subsection"
                  onPress={() => {
                    triggerHaptic('light');
                    setFabOpen(false);
                    setSectionNameDraft('');
                    setSectionModal({ mode: 'create', initialName: '' });
                  }}
                >
                  <Ionicons name="folder-open-outline" size={17} color="#38BDF8" />
                  <Text style={styles.dialText}>
                    {currentSection ? 'New Subsection' : 'New Section'}
                  </Text>
                </PressableScale>
              </Animated.View>

              <Animated.View style={speedDialRow2Style}>
                <PressableScale
                  style={styles.dialPill}
                  accessibilityLabel="Add 2FA Authenticator code"
                  onPress={() => {
                    triggerHaptic('light');
                    setFabOpen(false);
                    onOpenAdd({ presetType: 'AUTHENTICATOR', sectionId: currentSectionId });
                  }}
                >
                  <Ionicons name="timer-outline" size={17} color="#22D3EE" />
                  <Text style={styles.dialText}>New 2FA / Scan QR</Text>
                </PressableScale>
              </Animated.View>

              <Animated.View style={speedDialRow3Style}>
                <PressableScale
                  style={styles.dialPill}
                  accessibilityLabel="Add new login, card, wallet, or note"
                  onPress={() => {
                    triggerHaptic('light');
                    setFabOpen(false);
                    onOpenAdd({ sectionId: currentSectionId });
                  }}
                >
                  <Ionicons name="key-outline" size={17} color={colors.primaryBright} />
                  <Text style={styles.dialText}>Quick Add Secret</Text>
                </PressableScale>
              </Animated.View>
            </View>
          )}

          <PressableScale
            accessibilityLabel={fabOpen ? 'Close create menu' : 'Open create menu'}
            hitSlop={12}
            onPress={() => {
              triggerHaptic('selection');
              setFabOpen((o) => !o);
            }}
          >
            <LinearGradient
              colors={[colors.primaryBright, colors.primary]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.fab}
            >
              <Animated.View style={fabIconStyle}>
                <Ionicons name="add" size={28} color={colors.onPrimary} />
              </Animated.View>
            </LinearGradient>
          </PressableScale>
        </View>
      )}

      {/* Move / Connect Selected Items to Section Modal */}
      <VaultModal
        visible={showMoveModal}
        onClose={() => {
          if (!movingItems) setShowMoveModal(false);
        }}
      >
        <Text style={styles.modalTitle}>
          Connect {selectedIds.size} Item{selectedIds.size === 1 ? '' : 's'} to Section
        </Text>
        <Text style={styles.modalSub}>
          Group related logins, cards, 2FA keys, and notes together inside a new or existing
          section.
        </Text>

        <View style={styles.quickCreateBox}>
          <VaultTextField
            label="Create New Section & Move Here"
            icon="folder-open-outline"
            placeholder={currentSection ? `e.g. Subsection in ${currentSection.name}` : 'e.g. SBI Account, Banking'}
            value={quickNewSectionName}
            onChangeText={setQuickNewSectionName}
            autoCapitalize="words"
            returnKeyType="done"
            onSubmitEditing={handleCreateAndMove}
          />
          <PrimaryGradientButton
            label="Create & Move Selected"
            loadingLabel="Moving..."
            icon="checkmark-circle-outline"
            loading={movingItems}
            disabled={!quickNewSectionName.trim()}
            onPress={handleCreateAndMove}
          />
        </View>

        <Text style={styles.existingLabel}>OR PICK AN EXISTING SECTION</Text>
        <View style={styles.existingList}>
          <PressableScale
            style={styles.existingRow}
            disabled={movingItems}
            onPress={() => handleMoveSelectedTo(undefined)}
          >
            <Ionicons name="home-outline" size={17} color={colors.textSoft} />
            <Text style={styles.existingText}>Root (No Section)</Text>
          </PressableScale>

          {sections.map((sec) => {
            const pathLabel = getSectionPathLabel(sec.id, sections) ?? sec.name;
            return (
              <PressableScale
                key={sec.id}
                style={styles.existingRow}
                disabled={movingItems}
                onPress={() => handleMoveSelectedTo(sec.id)}
              >
                <Ionicons name="folder-open-outline" size={17} color="#38BDF8" />
                <Text style={styles.existingText} numberOfLines={1}>
                  {pathLabel}
                </Text>
              </PressableScale>
            );
          })}
        </View>

        <SecondaryButton
          variant="ghost"
          label="Cancel"
          disabled={movingItems}
          onPress={() => setShowMoveModal(false)}
        />
      </VaultModal>

      {/* Create / Rename Section Modal */}
      <VaultModal
        visible={sectionModal !== null}
        onClose={() => {
          if (!savingSection) setSectionModal(null);
        }}
      >
        <Text style={styles.modalTitle}>
          {sectionModal?.mode === 'rename'
            ? 'Rename Section'
            : currentSection
              ? `New Subsection in ${currentSection.name}`
              : 'New Vault Section'}
        </Text>
        <Text style={styles.modalSub}>
          Organize interconnected accounts like Banking Details › SBI Account, or LinkedIn / Google
          accounts.
        </Text>
        <VaultTextField
          label="Section Name"
          icon="folder-open-outline"
          placeholder={currentSection ? 'e.g. SBI Account, Personal' : 'e.g. Banking Details, Social'}
          value={sectionNameDraft}
          onChangeText={setSectionNameDraft}
          autoCapitalize="words"
          returnKeyType="done"
          onSubmitEditing={handleSaveSectionModal}
        />
        <PrimaryGradientButton
          label={sectionModal?.mode === 'rename' ? 'Save Name' : 'Create Section'}
          loadingLabel="Saving..."
          icon="checkmark-circle-outline"
          loading={savingSection}
          disabled={!sectionNameDraft.trim()}
          onPress={handleSaveSectionModal}
        />
        <SecondaryButton
          variant="ghost"
          label="Cancel"
          disabled={savingSection}
          onPress={() => setSectionModal(null)}
        />
      </VaultModal>

      {/* Section Actions Modal (.env Export, Encrypted Section Export, Rename, Delete) */}
      <VaultModal
        visible={sectionActionTarget !== null}
        onClose={() => setSectionActionTarget(null)}
      >
        <Text style={styles.modalTitle}>{sectionActionTarget?.name ?? 'Section'}</Text>
        <Text style={styles.modalSub}>
          Manage this section or export its secrets offline.
        </Text>
        {sectionActionTarget && (
          <View style={{ gap: 10 }}>
            <SecondaryButton
              icon="document-text-outline"
              label="Copy Section as .env"
              onPress={() => handleCopySectionEnv(sectionActionTarget)}
            />
            {onExportSection && (
              <SecondaryButton
                icon="share-outline"
                label="Export Encrypted Section Backup"
                onPress={() => handleTriggerSectionBackup(sectionActionTarget)}
              />
            )}
            <SecondaryButton
              icon="create-outline"
              label="Rename Section"
              onPress={() => {
                const target = sectionActionTarget;
                setSectionActionTarget(null);
                setSectionNameDraft(target.name);
                setSectionModal({ mode: 'rename', targetId: target.id, initialName: target.name });
              }}
            />
            <SecondaryButton
              variant="danger"
              icon="trash-outline"
              label="Delete Section"
              onPress={() => {
                const target = sectionActionTarget;
                setSectionActionTarget(null);
                Alert.alert(
                  `Delete "${target.name}"?`,
                  'Entries and subsections inside will stay safe and move up one level.',
                  [
                    { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Delete Section',
                      style: 'destructive',
                      onPress: () => {
                        onDeleteSection(target.id).catch(() => undefined);
                      },
                    },
                  ],
                );
              }}
            />
          </View>
        )}
        <SecondaryButton
          variant="ghost"
          label="Close"
          onPress={() => setSectionActionTarget(null)}
        />
      </VaultModal>
    </View>
  );
}

const createStyles = (c: WssColorPalette) => ({
  container: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  searchArea: {
    paddingHorizontal: 18,
    paddingTop: 12,
    gap: 10,
    marginBottom: 4,
  },
  searchRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 8,
  },
  inlineActionBtn: {
    width: 48,
    height: 48,
    borderRadius: WSS_RADIUS.md,
  },
  selectionHintBar: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    backgroundColor: c.primaryMuted,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  selectionHintText: {
    color: c.textSoft,
    fontSize: 12.5,
    fontWeight: '700' as const,
  },
  selectAllText: {
    color: c.primaryBright,
    fontSize: 12.5,
    fontWeight: '800' as const,
  },
  breadcrumbBar: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 8,
  },
  breadcrumbScroll: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
  },
  crumbItemWrap: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 6,
  },
  crumbChip: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 5,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.pill,
    paddingHorizontal: 11,
    paddingVertical: 6,
  },
  crumbChipActive: {
    backgroundColor: c.primaryMuted,
    borderColor: c.primaryBright,
  },
  crumbText: {
    color: c.textSoft,
    fontSize: 12,
    fontWeight: '600' as const,
  },
  crumbTextActive: {
    color: c.primaryBright,
    fontWeight: '700' as const,
  },
  addSubBtn: {
    width: 34,
    height: 34,
    borderRadius: WSS_RADIUS.pill,
  },
  filterRow: {
    flexDirection: 'row' as const,
    gap: 8,
    paddingBottom: 4,
  },
  filterPill: {
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.pill,
    paddingHorizontal: 13,
    paddingVertical: 7,
  },
  filterPillActive: {
    backgroundColor: c.primary,
    borderColor: c.primaryBright,
  },
  filterText: {
    color: c.textMuted,
    fontSize: 12,
    fontWeight: '600' as const,
  },
  filterTextActive: {
    color: c.onPrimary,
    fontWeight: '700' as const,
  },
  listContent: {
    padding: 18,
    paddingTop: 8,
    gap: 10,
    paddingBottom: 100,
  },
  sectionsBlock: {
    gap: 8,
    marginBottom: 6,
  },
  sectionsHeaderRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
  },
  sectionsTitle: {
    color: c.textDim,
    fontSize: 11,
    fontWeight: '800' as const,
    letterSpacing: 0.9,
  },
  newSectionLink: {
    color: c.primaryBright,
    fontSize: 12.5,
    fontWeight: '700' as const,
  },
  sectionsList: {
    gap: 8,
  },
  sectionCard: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 10,
    backgroundColor: c.bgElevated,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.lg,
    paddingVertical: 11,
    paddingHorizontal: 13,
  },
  sectionCardTap: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 12,
  },
  folderIconBox: {
    width: 40,
    height: 40,
    borderRadius: WSS_RADIUS.sm,
    backgroundColor: 'rgba(56, 189, 248, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(56, 189, 248, 0.28)',
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  sectionName: {
    color: c.text,
    fontSize: 15,
    fontWeight: '700' as const,
  },
  sectionMeta: {
    color: c.textMuted,
    fontSize: 12,
    marginTop: 2,
  },
  secMoreBtn: {
    width: 34,
    height: 34,
  },
  emptyCard: {
    backgroundColor: c.bgElevated,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.xl,
    padding: 24,
    alignItems: 'center' as const,
    gap: 10,
    marginTop: 12,
  },
  emptyTitle: {
    color: c.text,
    fontSize: 18,
    fontWeight: '700' as const,
    textAlign: 'center' as const,
  },
  emptyBody: {
    color: c.textMuted,
    fontSize: 13,
    textAlign: 'center' as const,
    lineHeight: 19,
  },
  selectionBar: {
    position: 'absolute' as const,
    left: 16,
    right: 16,
    bottom: 14,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 10,
    backgroundColor: c.bgElevated,
    borderWidth: 1,
    borderColor: c.primaryBright,
    borderRadius: WSS_RADIUS.xl,
    padding: 10,
    elevation: 12,
    shadowColor: '#000',
    shadowOpacity: 0.4,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    zIndex: 35,
  },
  fabBackdrop: {
    position: 'absolute' as const,
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(4, 3, 9, 0.65)',
    zIndex: 25,
  },
  fabAnchor: {
    position: 'absolute' as const,
    right: 20,
    bottom: 16,
    alignItems: 'flex-end' as const,
    gap: 10,
    zIndex: 30,
  },
  speedDialList: {
    alignItems: 'flex-end' as const,
    gap: 10,
    marginBottom: 4,
  },
  dialPill: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 9,
    backgroundColor: c.bgElevated,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.pill,
    paddingHorizontal: 15,
    paddingVertical: 11,
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    elevation: 8,
  },
  dialText: {
    color: c.text,
    fontSize: 13.5,
    fontWeight: '700' as const,
  },
  fab: {
    width: 58,
    height: 58,
    borderRadius: 99,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.28)',
    shadowColor: c.primaryBright,
    shadowOpacity: 0.45,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 10,
  },
  modalTitle: {
    color: c.text,
    fontSize: 18,
    fontWeight: '800' as const,
  },
  modalSub: {
    color: c.textMuted,
    fontSize: 12.5,
    lineHeight: 18,
  },
  quickCreateBox: {
    gap: 10,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.lg,
    padding: 12,
  },
  existingLabel: {
    color: c.textDim,
    fontSize: 10.5,
    fontWeight: '800' as const,
    letterSpacing: 0.8,
  },
  existingList: {
    gap: 6,
  },
  existingRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 10,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.surfaceBorder,
    borderRadius: WSS_RADIUS.md,
    paddingHorizontal: 13,
    paddingVertical: 11,
  },
  existingText: {
    flex: 1,
    color: c.textSoft,
    fontSize: 14,
    fontWeight: '600' as const,
  },
});
