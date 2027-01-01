/**
 * Contacts. Hero with count and an overlapping search; a sideways row of
 * quick filters (saved segments, then tags); clean rows with a WhatsApp button; long-press to
 * multi-select for bulk edit, delete or a campaign.
 */
import { FlashList } from '@shopify/flash-list';
import { useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { ChevronLeft, ChevronRight, Download, EllipsisVertical, Layers, ListFilter, Megaphone, PencilLine, ShieldCheck, Tag, Trash2, Upload, UserPlus, Users, X } from 'lucide-react-native';
import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { iconButton } from '@/lib/a11y';
import { BulkEditSheet } from '@/components/leads/BulkEditSheet';
import { tagLabel } from '@/components/leads/ContactChips';
import { FilterSheet } from '@/components/leads/FilterSheet';
import { ImportSheet, useExportContacts } from '@/components/leads/ImportExport';
import { LeadCard } from '@/components/leads/LeadCard';
import { LeadTableHeader, LeadTableRow } from '@/components/leads/LeadTable';
import { useDescribeConditions } from '@/components/leads/SegmentBuilder';
import { useDesktop } from '@/hooks/useDesktop';
import { TAB_BAR_SPACE } from '@/components/navigation/FloatingTabBar';
import { Button, Chip, EmptyState, Hero, HeroButton, Loading, Row, SearchField, SegmentedControl, Sheet, Skeleton, StatTile, Text } from '@/components/ui';
import { ChipRow } from '@/components/ui/ChipRow';
import { isOptedOutValue, OPT_OUT_FIELD } from '@/services/optout';
import { useLeadsPage, useSegments, useTags } from '@/hooks/queries';
import { stashIds } from '@/lib/handoff';
import { allLeadsFor } from '@/services/crm/campaigns';
import { countActiveFilters, type LeadFilter } from '@/lib/filters';
import { P } from '@/lib/permissions';
import { trashLead, type Lead } from '@/services/crm/leads';
import { describeCrmError } from '@/services/crm/client';
import { toast } from '@/lib/toast';
import { confirmAction, showAlert } from '@/lib/dialog';
import { useTheme } from '@/theme/ThemeProvider';
import { useCan, useCanAny } from '@/stores/auth';
import { RequireCan } from '@/components/RequireCan';
import { PhoneContactsView } from '@/components/leads/PhoneContactsView';
import { SourceSwitch, type Source } from '@/components/tagmango/SourceSwitch';
import { TagMangoContacts } from '@/components/tagmango/ContactsView';
import { useTagmangoNumbers } from '@/hooks/useTagmangoNumbers';

const hex = (c?: string) => !!c && /^#[0-9a-f]{6}$/i.test(c);
const PAGE_SIZES = [50, 100, 200, 500] as const;
/** Over this many ids, a campaign gets them by hand-off instead of in the URL. */
const URL_IDS = 200;

function LeadsScreen() {
  const { t } = useTranslation();
  const { colors, radius, shadow } = useTheme();
  // Opened from Segments or Tags: start filtered to that segment or tag.
  const from = useLocalSearchParams<{ segment?: string; tag?: string; q?: string }>();
  const [filter, setFilter] = useState<LeadFilter>(() => (from.segment ? { segment: from.segment } : from.tag ? { tags: [from.tag] } : {}));
  const [search, setSearch] = useState(() => from.q ?? '');
  // Coming back from another segment or tag: switch to it.
  const fromKey = `${from.segment ?? ''}|${from.tag ?? ''}|${from.q ?? ''}`;
  const [seenFrom, setSeenFrom] = useState(fromKey);
  if (fromKey !== seenFrom) {
    setSeenFrom(fromKey);
    if (from.segment) setFilter({ segment: from.segment });
    else if (from.tag) setFilter({ tags: [from.tag] });
    // From Search's "See all in Contacts": the same words in the search box.
    if (from.q) setSearch(from.q);
  }
  const [showFilter, setShowFilter] = useState(false);
  const [saveSegOpen, setSaveSegOpen] = useState(false);
  const [importing, setImporting] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const exporter = useExportContacts();
  const describe = useDescribeConditions();
  // What the role allows here (owners: everything).
  const can = {
    create: useCan(P.contacts.create),
    update: useCan(P.contacts.update),
    delete: useCan(P.contacts.delete),
    trash: useCanAny([P.contacts.update, P.contacts.delete]),
    campaign: useCan(P.campaigns.create),
  };
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const tags = useTags();
  const segments = useSegments();

  const desktop = useDesktop();
  const effective = useMemo<LeadFilter>(() => {
    return { ...filter, search: search.trim() || undefined };
  }, [filter, search]);

  // Numbered pages: only one page is on screen, so "select all" can mean the page or every match.
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(50);
  const leads = useLeadsPage(effective, page, pageSize);
  // "All matching": every contact the filter matches, on any page, minus the ones unticked.
  const [allMatching, setAllMatching] = useState(false);
  const [excluded, setExcluded] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState<string | null>(null);
  const listRef = useRef<React.ComponentRef<typeof FlashList<Lead>>>(null);
  const clearSelection = () => {
    setSelected(new Set());
    setAllMatching(false);
    setExcluded(new Set());
  };
  // A selection belongs to the list it was made in: a new search or filter starts it afresh (and goes
  // back to page 1), so a bulk action never touches contacts that no longer match.
  const [selectedFor, setSelectedFor] = useState(effective);
  if (selectedFor !== effective) {
    setSelectedFor(effective);
    setPage(1);
    if (selected.size || allMatching) clearSelection();
  }
  const items = useMemo(() => leads.data?.leads ?? [], [leads.data]);
  const total = leads.data?.total ?? 0;
  const pages = Math.max(1, leads.data?.pages ?? 1);
  const activeCount = countActiveFilters(filter);
  const [nowTs] = useState(() => Date.now());
  // Overview stats. Contacts is the exact total; the rest are computed from the loaded page
  // (exact for small accounts, a recent-page view for very large ones).
  const stats = useMemo(() => {
    // createdAt may arrive as a Date or an ISO string (cache deserialization) — normalise safely.
    const ms = (d: unknown) => { const t = d instanceof Date ? d.getTime() : new Date(d as string | number).getTime(); return Number.isFinite(t) ? t : 0; };
    let recent = 0, tagged = 0, optedIn = 0;
    for (const l of items) {
      const c = ms(l.createdAt);
      if (c && nowTs - c < 7 * 86400000) recent++;
      if (l.tags?.length) tagged++;
      if (!isOptedOutValue(l.fields?.[OPT_OUT_FIELD])) optedIn++;
    }
    return { recent, tagged, optedIn };
  }, [items, nowTs]);
  const isSelected = (id: string) => (allMatching ? !excluded.has(id) : selected.has(id));
  const selectedCount = allMatching ? Math.max(0, total - excluded.size) : selected.size;
  const selecting = selectedCount > 0;
  const pageAll = items.length > 0 && items.every((l) => isSelected(l.id));
  const narrowed = activeCount > 0 || !!search;

  const goTo = (p: number) => {
    setPage(Math.min(Math.max(1, p), pages));
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  };

  const selectPage = () => {
    if (allMatching) return setExcluded((ex) => new Set([...ex].filter((id) => !items.some((l) => l.id === id))));
    setSelected((s) => new Set([...s, ...items.map((l) => l.id)]));
  };
  const unselectPage = () => {
    if (allMatching) return setExcluded((ex) => new Set([...ex, ...items.map((l) => l.id)]));
    setSelected((s) => new Set([...s].filter((id) => !items.some((l) => l.id === id))));
  };
  const selectAllMatching = () => {
    setSelected(new Set());
    setExcluded(new Set());
    setAllMatching(true);
  };

  /** The selected contacts: the ticked ones, or every match (fetched page by page) minus the unticked. */
  const resolveSelection = async (): Promise<{ ids: string[]; leads?: Lead[] } | null> => {
    if (!allMatching) return { ids: [...selected], leads: items.filter((l) => selected.has(l.id)) };
    setBusy(t('select.loading', { count: 0, formatted: '0' }));
    try {
      const all = await allLeadsFor(effective, (n) => setBusy(t('select.loading', { count: n, formatted: n.toLocaleString() })));
      const kept = all.filter((l) => !excluded.has(l.id));
      return { ids: kept.map((l) => l.id), leads: kept };
    } catch (e) {
      showAlert(t('select.loadFailed'), describeCrmError(e));
      return null;
    } finally {
      setBusy(null);
    }
  };

  const qc = useQueryClient();
  const [bulkEdit, setBulkEdit] = useState<{ ids: string[]; leads?: Lead[] } | null>(null);
  // Moves the selected leads to the trash (restorable from Leads → Trash).
  const deleteSelected = async () => {
    const ok = await confirmAction({
      title: t('trash.deleteManyQ', { count: selectedCount }),
      message: t('trash.deleteLeadBody'),
      confirmText: t('common.delete'),
      cancelText: t('common.cancel'),
      destructive: true,
    });
    if (!ok) return;
    const sel = await resolveSelection();
    if (!sel) return;
    let failed = 0;
    for (let i = 0; i < sel.ids.length; i += 10) {
      setBusy(t('select.deleting', { done: i, count: sel.ids.length }));
      const results = await Promise.allSettled(sel.ids.slice(i, i + 10).map((id) => trashLead(id)));
      failed += results.filter((r) => r.status === 'rejected').length;
    }
    setBusy(null);
    clearSelection();
    sel.ids.forEach((id) => qc.removeQueries({ queryKey: ['lead', id] }));
    void qc.invalidateQueries({ queryKey: ['leads'] });
    void qc.invalidateQueries({ queryKey: ['board'] });
    if (failed) showAlert(t('trash.someFailed', { count: failed }));
  };

  const editSelected = async () => {
    const sel = await resolveSelection();
    if (sel?.ids.length) setBulkEdit(sel);
  };

  const campaignSelected = async () => {
    // Every match with none unticked: the campaign takes the filter itself.
    if (allMatching && !excluded.size) return router.push({ pathname: '/(app)/campaigns/new', params: { filter: JSON.stringify(effective) } });
    const sel = await resolveSelection();
    if (!sel?.ids.length) return;
    router.push({ pathname: '/(app)/campaigns/new', params: { leadIds: sel.ids.length > URL_IDS ? stashIds(sel.ids) : sel.ids.join(',') } });
  };

  const toggle = (id: string) => {
    if (allMatching) {
      setExcluded((ex) => {
        const next = new Set(ex);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
      return;
    }
    const next = new Set(selected);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelected(next);
  };

  // Quick filters: one saved segment at a time, any number of tags (the filter sheet has the rest).
  const pickSegment = (id: string) => setFilter((f) => ({ ...f, segment: f.segment === id ? undefined : id }));
  const toggleTag = (id: string) =>
    setFilter((f) => {
      const next = f.tags?.includes(id) ? f.tags.filter((x) => x !== id) : [...(f.tags ?? []), id];
      return { ...f, tags: next.length ? next : undefined };
    });
  const quickCount = (segments.data?.length ?? 0) + (tags.data?.length ?? 0);

  const header = (
    <View>
      <Hero
        title={t('leads.title')}
        subtitle={leads.isLoading ? t('common.loading') : narrowed ? t('leads.matching', { count: total }) : t('leads.total', { count: total })}
        right={
          <Row gap={8}>
            {/* A campaign to the list on screen (its filters and type); desktop has it beside the type bar. */}
            {can.campaign && !desktop && items.length ? (
              <HeroButton
                label={t('camp.short')}
                onPress={() => router.push({ pathname: '/(app)/campaigns/new', params: { filter: JSON.stringify(effective) } })}
              >
                <Megaphone size={18} color={colors.onHero} />
              </HeroButton>
            ) : null}
            {can.create ? (
              <HeroButton label={t('leads.addLead')} primary onPress={() => router.push('/(app)/lead/new')}>
                <UserPlus size={16} color={colors.primaryText} />
              </HeroButton>
            ) : null}
            {desktop && can.create ? (
              <HeroButton label={t('io.import')} onPress={() => setImporting(true)}>
                <Upload size={16} color={colors.onHero} />
              </HeroButton>
            ) : null}
            {desktop ? (
              <HeroButton label={exporter.busy != null ? t('io.exporting', { count: exporter.busy }) : t('io.export')} onPress={() => void exporter.run(effective)}>
                <Download size={16} color={colors.onHero} />
              </HeroButton>
            ) : null}
            {desktop && can.trash ? (
              <HeroButton label={t('trash.title')} onPress={() => router.push('/(app)/trash')}>
                <Trash2 size={16} color={colors.onHero} />
              </HeroButton>
            ) : null}
            {!desktop ? (
              <HeroButton label={t('leads.moreActions')} onPress={() => setMoreOpen(true)}>
                <EllipsisVertical size={18} color={colors.onHero} />
              </HeroButton>
            ) : null}
          </Row>
        }
        overlap={
          <Row gap={10}>
            <View style={{ flex: 1 }}>
              <SearchField value={search} onChangeText={setSearch} placeholder={t('leads.searchPlaceholder')} elevated />
            </View>
            <Pressable
              onPress={() => setShowFilter(true)}
              style={[
                styles.filterBtn,
                shadow.card,
                {
                  backgroundColor: activeCount ? colors.primary : colors.surface,
                  borderRadius: radius.md,
                },
              ]}
            >
              <ListFilter size={20} color={activeCount ? colors.onPrimary : colors.text} />
              {activeCount ? (
                <View style={[styles.badge, { backgroundColor: colors.danger }]}>
                  <Text variant="micro" style={{ color: colors.onStatus }}>
                    {activeCount}
                  </Text>
                </View>
              ) : null}
            </Pressable>
          </Row>
        }
      />
      {desktop ? (
        <Row gap={10} style={{ marginTop: 14, marginHorizontal: 16 }}>
          {[
            { k: 'total', Icon: Users, tint: colors.primary, value: total, label: 'Contacts' },
            { k: 'recent', Icon: UserPlus, tint: colors.accent, value: stats.recent, label: 'New this week' },
            { k: 'tagged', Icon: Tag, tint: colors.warning, value: stats.tagged, label: 'Tagged' },
            { k: 'optedin', Icon: ShieldCheck, tint: colors.success, value: stats.optedIn, label: 'Opted-in' },
          ].map((s) => (
            <StatTile
              key={s.k}
              icon={<s.Icon size={16} color={s.tint} />}
              tint={s.tint}
              value={String(s.value)}
              label={s.label}
              style={{ flexGrow: 1, flexBasis: 150, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: 16 }}
            />
          ))}
        </Row>
      ) : null}
      {quickCount || activeCount || (desktop && can.campaign && items.length) ? (
        <Row gap={8} style={{ marginTop: 12, paddingEnd: desktop ? 16 : 0, alignItems: 'center' }}>
          <View style={{ flex: 1, minWidth: 0, marginStart: 16 }}>
            {quickCount && !desktop ? (
              <ChipRow>
                {segments.data?.length ? (
                  <Text variant="caption" weight="600" tone="faint" style={{ alignSelf: 'center', letterSpacing: 0 }}>
                    {t('leads.segmentsLabel')}
                  </Text>
                ) : null}
                <Chip
                  small
                  label={t('leads.allContacts')}
                  selected={!filter.segment && !filter.tags?.length}
                  onPress={() => setFilter((f) => ({ ...f, segment: undefined, tags: undefined }))}
                />
                {segments.data?.map((sg) => (
                  <Chip
                    key={sg.id}
                    small
                    label={sg.name}
                    tone="accent"
                    icon={<Layers size={12} color={filter.segment === sg.id ? colors.primary : colors.accent} />}
                    selected={filter.segment === sg.id}
                    onPress={() => pickSegment(sg.id)}
                  />
                ))}
                {tags.data?.map((tg) => (
                  <Chip
                    key={tg.id}
                    small
                    label={tagLabel(tg)}
                    color={hex(tg.color) ? tg.color : undefined}
                    selected={!!filter.tags?.includes(tg.id)}
                    onPress={() => toggleTag(tg.id)}
                  />
                ))}
              </ChipRow>
            ) : null}
          </View>
          {activeCount ? (
            <Button
              title={t('segments.saveAs')}
              size="sm"
              variant="ghost"
              icon={<Layers size={14} color={colors.primary} />}
              onPress={() => setSaveSegOpen(true)}
            />
          ) : null}
          {/* Desktop: a campaign to the list on screen sits beside the filters. */}
          {desktop && can.campaign && items.length ? (
            <Button
              title={t('camp.short')}
              size="sm"
              variant="secondary"
              icon={<Megaphone size={14} color={colors.primary} />}
              onPress={() => router.push({ pathname: '/(app)/campaigns/new', params: { filter: JSON.stringify(effective) } })}
            />
          ) : null}
        </Row>
      ) : null}
      {filter.conditions?.length ? (
        <Row gap={8} style={{ marginHorizontal: 16, marginTop: 10, alignItems: 'center' }}>
          <ListFilter size={14} color={colors.primary} />
          <Text variant="caption" tone="muted" numberOfLines={2} style={{ flex: 1 }}>
            {describe(filter.conditions)}
          </Text>
        </Row>
      ) : null}
      <View style={{ height: 10 }} />
      {selecting && items.length ? (
        <View style={[styles.banner, { backgroundColor: colors.primarySoft, borderRadius: radius.md }]}>
          <Text variant="caption" style={{ flexShrink: 1 }}>
            {allMatching
              ? t('select.allMatching', { count: selectedCount, formatted: selectedCount.toLocaleString() })
              : pageAll
                ? t('select.pageSelected', { count: items.length })
                : t('select.someSelected', { count: selectedCount })}
          </Text>
          {!pageAll ? <Button size="sm" variant="ghost" title={t('select.selectPage', { count: items.length })} onPress={selectPage} /> : null}
          {!allMatching && total > selected.size ? (
            <Button
              size="sm"
              variant="secondary"
              title={t('select.selectAllMatching', { count: total, formatted: total.toLocaleString() })}
              onPress={selectAllMatching}
            />
          ) : null}
          {allMatching ? <Button size="sm" variant="ghost" title={t('select.clear')} onPress={clearSelection} /> : null}
        </View>
      ) : null}
      {desktop && items.length ? <LeadTableHeader allSelected={pageAll} onSelectAll={() => (pageAll ? unselectPage() : selectPage())} /> : null}
    </View>
  );

  const pager =
    items.length || page > 1 ? (
      <View style={[styles.pager, { borderColor: colors.border }, !desktop && { flexDirection: 'column', alignItems: 'stretch' }]}>
        <Text variant="caption" tone="muted">
          {t('select.showing', {
            from: ((page - 1) * pageSize + 1).toLocaleString(),
            to: Math.min(page * pageSize, total).toLocaleString(),
            total: total.toLocaleString(),
          })}
        </Text>
        <Row gap={8} style={{ alignItems: 'center' }}>
          <Text variant="caption" tone="muted">
            {t('select.perPage')}
          </Text>
          <View style={{ width: 220 }}>
            <SegmentedControl
              value={String(pageSize)}
              onChange={(v) => {
                setPageSize(Number(v));
                setPage(1);
              }}
              options={PAGE_SIZES.map((n) => ({ value: String(n), label: String(n) }))}
            />
          </View>
        </Row>
        <Row gap={8} style={{ alignItems: 'center', justifyContent: desktop ? undefined : 'space-between' }}>
          <Button size="sm" variant="secondary" title={t('select.prev')} icon={<ChevronLeft size={15} color={colors.text} />} disabled={page <= 1} onPress={() => goTo(page - 1)} />
          {leads.isFetching ? <ActivityIndicator size="small" color={colors.primary} /> : null}
          <Text variant="caption" style={{ fontWeight: '600' }}>
            {t('select.pageOf', { page: page.toLocaleString(), pages: pages.toLocaleString() })}
          </Text>
          <Button size="sm" variant="secondary" title={t('select.next')} icon={<ChevronRight size={15} color={colors.text} />} disabled={page >= pages} onPress={() => goTo(page + 1)} />
        </Row>
      </View>
    ) : null;

  // Desktop: saved segments and tags as a column on the left (one click to switch).
  const segCol = desktop ? (
    <View style={[styles.segCol, { borderEndColor: colors.border, backgroundColor: colors.surface }]}>
      <ScrollView contentContainerStyle={{ padding: 8, gap: 1 }}>
        <Text variant="caption" weight="600" tone="faint" style={styles.segHead}>
          {t('leads.segmentsLabel')}
        </Text>
        {[{ id: '', name: t('leads.allContacts') }, ...(segments.data ?? [])].map((sg) => {
          const on = sg.id ? filter.segment === sg.id : !filter.segment && !filter.tags?.length;
          return (
            <Pressable
              key={sg.id || 'all'}
              onPress={() => (sg.id ? pickSegment(sg.id) : setFilter((f) => ({ ...f, segment: undefined, tags: undefined })))}
              style={(st) => [styles.segRow, { backgroundColor: on ? colors.primarySoft : (st as { hovered?: boolean }).hovered ? colors.surfaceAlt : 'transparent' }]}
            >
              {sg.id ? <Layers size={15} color={on ? colors.primary : colors.accent} /> : <Users size={15} color={on ? colors.primary : colors.textMuted} />}
              <Text variant="caption" numberOfLines={1} style={{ flex: 1, fontWeight: on ? '700' : '500', color: on ? colors.primaryText : colors.text }}>
                {sg.name}
              </Text>
            </Pressable>
          );
        })}
        {tags.data?.length ? (
          <Text variant="caption" weight="600" tone="faint" style={[styles.segHead, { marginTop: 12 }]}>
            {t('nav.tags')}
          </Text>
        ) : null}
        {tags.data?.map((tg) => {
          const on = !!filter.tags?.includes(tg.id);
          return (
            <Pressable
              key={tg.id}
              onPress={() => toggleTag(tg.id)}
              style={(st) => [styles.segRow, { backgroundColor: on ? colors.primarySoft : (st as { hovered?: boolean }).hovered ? colors.surfaceAlt : 'transparent' }]}
            >
              <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: hex(tg.color) ? tg.color : colors.textFaint, marginHorizontal: 3 }} />
              <Text variant="caption" numberOfLines={1} style={{ flex: 1, fontWeight: on ? '700' : '500', color: on ? colors.primaryText : colors.text }}>
                {tagLabel(tg)}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  ) : null;

  return (
    <View style={{ flex: 1, backgroundColor: colors.background, flexDirection: desktop ? 'row' : 'column' }}>
      {segCol}
      <View style={{ flex: 1 }}>
      <FlashList<Lead>
        ref={listRef}
        data={items}
        keyExtractor={(l) => l.id}
        renderItem={({ item }) =>
          desktop ? (
            <LeadTableRow lead={item} selecting={selecting} selected={isSelected(item.id)} onSelect={() => toggle(item.id)} />
          ) : (
            <View style={[styles.rowWrap, { backgroundColor: colors.surface }]}>
              <LeadCard lead={item} selecting={selecting} selected={isSelected(item.id)} onSelect={() => toggle(item.id)} />
            </View>
          )
        }
        ListHeaderComponent={header}
        ListFooterComponent={
          <View>
            {pager}
            <View style={{ height: TAB_BAR_SPACE + 80 }} />
          </View>
        }
        ListEmptyComponent={
          leads.isLoading ? (
            <ContactRowsSkeleton desktop={desktop} />
          ) : leads.isError ? (
            <EmptyState
              title={t('leads.loadFailed')}
              body={describeCrmError(leads.error)}
              action={t('common.retry')}
              onAction={() => void leads.refetch()}
            />
          ) : (
            <EmptyState
              icon={<Users size={30} color={colors.primaryText} />}
              title={narrowed ? (search.trim() && !activeCount ? t('searchPage.noMatches', { q: search.trim() }) : t('leads.noMatchTitle')) : t('leads.emptyTitle')}
              body={narrowed ? (search.trim() && !activeCount ? t('leads.noMatchSearchBody') : t('leads.noMatchBody')) : t('leads.emptyBody')}
              action={narrowed ? t('leads.clearFilters') : can.create ? t('leads.addLead') : undefined}
              onAction={() => {
                if (narrowed) {
                  setFilter({});
                  setSearch('');
                } else router.push('/(app)/lead/new');
              }}
            />
          )
        }
        refreshing={leads.isRefetching && !leads.isPlaceholderData}
        onRefresh={() => void leads.refetch()}
        showsVerticalScrollIndicator={false}
      />
      </View>

      {selecting ? (
        <View
          style={[
            styles.bulkBar,
            shadow.floating,
            { backgroundColor: colors.surface, bottom: TAB_BAR_SPACE + 12 },
            desktop && { start: undefined, width: 640, alignSelf: 'center' },
          ]}
        >
          <Pressable onPress={clearSelection} hitSlop={10} disabled={!!busy}>
            <X size={20} color={colors.textMuted} />
          </Pressable>
          <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>
            {busy ?? t('leads.selected', { count: selectedCount })}
          </Text>
          {busy ? <ActivityIndicator size="small" color={colors.primary} /> : null}
          {/* Change type / status / fields / tags, or assign, on all selected. */}
          {can.update ? (
            <Button
              title={t('bulk.edit')}
              size="sm"
              variant="secondary"
              disabled={!!busy}
              onPress={() => void editSelected()}
              icon={<PencilLine size={14} color={colors.primary} />}
            />
          ) : null}
          {can.delete ? (
            <Pressable
              disabled={!!busy}
              onPress={() => void deleteSelected()}
              hitSlop={8}
              style={{ padding: 6 }}
              {...iconButton(t('common.delete'))}
            >
              <Trash2 size={18} color={colors.danger} />
            </Pressable>
          ) : null}
          {can.campaign ? (
            <Button
              title={t('camp.short')}
              size="sm"
              variant="secondary"
              icon={<Megaphone size={14} color={colors.primary} />}
              disabled={!!busy}
              onPress={() => void campaignSelected()}
            />
          ) : null}
        </View>
      ) : null}

      <FilterSheet
        open={saveSegOpen}
        mode="segment"
        value={filter}
        onClose={() => setSaveSegOpen(false)}
        onApply={() => {
          setSaveSegOpen(false);
          toast(t('segments.saved'));
        }}
      />
      <FilterSheet
        open={showFilter}
        value={filter}
        onClose={() => setShowFilter(false)}
        onApply={(f) => {
          setFilter(f);
          setShowFilter(false);
        }}
      />
      {bulkEdit ? (
        <BulkEditSheet
          ids={bulkEdit.ids}
          leads={bulkEdit.leads}
          onClose={(changed) => {
            setBulkEdit(null);
            if (changed) clearSelection();
          }}
        />
      ) : null}
      {importing ? <ImportSheet onClose={() => setImporting(false)} /> : null}
      {moreOpen ? (
        <Sheet open onClose={() => setMoreOpen(false)} title={t('leads.title')}>
          <View style={{ gap: 2 }}>
            {(
              [
              can.create ? { k: 'import', icon: <Upload size={18} color={colors.text} />, label: t('io.import'), on: () => setImporting(true) } : null,
              { k: 'export', icon: <Download size={18} color={colors.text} />, label: t('io.export'), on: () => void exporter.run(effective) },
              can.trash ? { k: 'trash', icon: <Trash2 size={18} color={colors.text} />, label: t('trash.title'), on: () => router.push('/(app)/trash') } : null,
              ] as ({ k: string; icon: React.ReactNode; label: string; on: () => void } | null)[]
            )
              .filter((x): x is { k: string; icon: React.ReactNode; label: string; on: () => void } => !!x)
              .map((x) => (
                <Pressable
                  key={x.k}
                  onPress={() => {
                    setMoreOpen(false);
                    x.on();
                  }}
                  style={({ pressed }) => [styles.menuRow, { borderRadius: radius.md, backgroundColor: pressed ? colors.surfaceAlt : 'transparent' }]}
                >
                  {x.icon}
                  <Text variant="bodyStrong">{x.label}</Text>
                </Pressable>
              ))}
          </View>
        </Sheet>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  segCol: { width: 210, borderEndWidth: StyleSheet.hairlineWidth },
  segHead: { paddingHorizontal: 8, paddingTop: 8, paddingBottom: 4, letterSpacing: 0.4 },
  segRow: { flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 8, paddingVertical: 8, borderRadius: 8 },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 8 },
  filterBtn: {
    width: 50,
    height: 50,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: -4,
    end: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  rowWrap: {
    marginHorizontal: 16,
    marginBottom: 8,
    borderRadius: 18,
    overflow: 'hidden',
  },
  banner: { marginHorizontal: 16, marginBottom: 10, paddingHorizontal: 12, paddingVertical: 8, flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  pager: {
    marginHorizontal: 16,
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    gap: 12,
  },
  bulkBar: {
    position: 'absolute',
    start: 16,
    end: 16,
    borderRadius: 22,
    padding: 10,
    paddingStart: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
});

/** Members whose role can't open this page get a short explanation instead. */
export default function LeadsScreenGate() {
  const tm = useTagmangoNumbers();
  const [src, setSrc] = useState<Source>('wa');
  const native = Platform.OS !== 'web';
  const show = tm.connected || native;
  const view: Source = src === 'tm' && !tm.connected ? 'wa' : src;
  // The strip behind the source tabs follows the theme (it was left white in the dark theme).
  const { colors } = useTheme();
  return (
    <RequireCan any={[P.contacts.list]}>
      <View style={{ flex: 1, backgroundColor: colors.background }}>
        {show ? (
          <View style={{ paddingHorizontal: 12, paddingTop: 8, alignItems: 'flex-start' }}>
            <SourceSwitch value={view} onChange={setSrc} waLabel="WA Starbuz contacts" showTm={tm.connected} tmLabel={`TagMango contacts (${tm.count})`} phoneLabel={native ? 'Phone contacts' : undefined} />
          </View>
        ) : null}
        {view === 'tm' ? (
          <ScrollView style={{ flex: 1 }}><TagMangoContacts /></ScrollView>
        ) : view === 'phone' ? (
          <PhoneContactsView />
        ) : (
          <View style={{ flex: 1 }}><LeadsScreen /></View>
        )}
      </View>
    </RequireCan>
  );
}

/** Placeholder rows the shape of real contact rows (table on desktop, cards on a phone) while contacts load. */
function ContactRowsSkeleton({ desktop }: { desktop?: boolean }) {
  return (
    <View accessibilityLabel="Loading contacts" style={{ paddingTop: 4 }}>
      {[0, 1, 2, 3, 4, 5, 6, 7].map((i) => (
        <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: desktop ? 12 : 14 }}>
          <Skeleton w={desktop ? 32 : 42} h={desktop ? 32 : 42} r={desktop ? 16 : 21} />
          <View style={{ flex: desktop ? 2 : 1, gap: 6 }}>
            <Skeleton w={`${40 + ((i * 19) % 35)}%` as `${number}%`} h={13} />
            <Skeleton w={110} h={11} />
          </View>
          {desktop ? (
            <>
              <View style={{ flex: 2 }}>
                <Skeleton w={70} h={20} r={999} />
              </View>
              <View style={{ flex: 1 }}>
                <Skeleton w={60} h={11} />
              </View>
            </>
          ) : (
            <Skeleton w={38} h={38} r={19} />
          )}
        </View>
      ))}
    </View>
  );
}
