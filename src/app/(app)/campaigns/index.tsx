/**
 * Campaigns: one table of everything, like the old panel's campaign list.
 * Drafts, broadcasts sent from here, and campaigns sent earlier from the old
 * panel sit together, newest first, each with quick actions (continue, send,
 * report, duplicate, download, remove), its type, status, receivers and the
 * created / scheduled / processed / completed times. Tabs filter by status;
 * the search box filters by name or template.
 */
import { ListSkeleton } from '@/components/ListSkeleton';
import type { Campaign } from '@ab-ecosystem/cpaas';
import { useInfiniteQuery, useQueries, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { CalendarClock, CheckCheck, FileText, Megaphone, Plus, Send } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Platform, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { broadcastKeys } from '@/components/campaigns/Broadcast';
import { CampaignTable, oldRow, type TableRow } from '@/components/campaigns/CampaignTable';
import { ALL_CHANNELS, ChannelSwitcher, useSetDefaultChannel } from '@/components/channels/ChannelSwitcher';
import { campaignKeys } from '@/components/campaigns/shared';
import { TAB_BAR_SPACE } from '@/components/navigation/FloatingTabBar';
import { RequireCan } from '@/components/RequireCan';
import { TagMangoCampaigns } from '@/components/tagmango/CampaignsView';
import { SourceSwitch } from '@/components/tagmango/SourceSwitch';
import { useTagmangoNumbers } from '@/hooks/useTagmangoNumbers';
import { Button, EmptyState, Hero, HeroButton, Row, SearchField, Text, UnderlineTabs } from '@/components/ui';
import { useWaChannels } from '@/hooks/queries';
import { useDesktop } from '@/hooks/useDesktop';
import { usePullRefresh } from '@/hooks/usePullRefresh';
import { confirmAction, showAlert } from '@/lib/dialog';
import { P } from '@/lib/permissions';
import {
  broadcastListState,
  broadcastsEnabled,
  cancelBroadcast,
  deleteBroadcast,
  deleteOldCampaign,
  copyIdOf,
  getBroadcast,
  listBroadcasts,
  listDrafts,
  removeDraft,
  triggerBroadcast,
  type Broadcast,
  type CampaignDraft,
} from '@/services/broadcasts';
import { campaignState, listCampaigns, type CampaignState } from '@/services/crm/campaigns';
import { legacyCampaigns, legacyEnabled, legacyReport } from '@/services/legacy';
import { useCan } from '@/stores/auth';
import type { WaChannel } from '@/services/crm/whatsapp';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';

type Tab = 'all' | 'draft' | 'ready' | 'scheduled' | 'sending' | 'completed' | 'cancelled';
const TABS: Tab[] = ['all', 'draft', 'ready', 'scheduled', 'sending', 'completed', 'cancelled'];

const templateOf = (c: Campaign) => (c.messages?.[0]?.message as { template?: { name?: string } } | undefined)?.template?.name ?? '';
const iso = (s?: string | null) => (s ? Date.parse(s) || null : null);

/** Saves a small CSV on the web (the report numbers of one campaign). */
const downloadCsv = (name: string, rows: (string | number)[][]) => {
  if (Platform.OS !== 'web') return showAlert('Download is available on the web dashboard.');
  const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
  const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `${name.replace(/[^\w.-]+/g, '_').slice(0, 80) || 'campaign'}_report.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
};

function CampaignsScreen() {
  const { t } = useTranslation();
  const { colors, radius, shadow } = useTheme();
  const qc = useQueryClient();
  const canCreate = useCan(P.campaigns.create);
  const desktop = useDesktop();
  const [tab, setTab] = useState<Tab>('all');
  const [search, setSearch] = useState('');
  const { channelId, channelName } = useWhatsAppConfig();
  const setDefault = useSetDefaultChannel();
  // One number (the default channel) or every number at once.
  const [scope, setScope] = useState<'one' | 'all'>('one');
  const waChannels = useWaChannels();
  const multi = (waChannels.data?.length ?? 0) > 1;
  const allMode = scope === 'all' && multi;
  const current: WaChannel | null = channelId
    ? (waChannels.data?.find((c) => c.id === channelId) ?? { id: channelId, name: channelName, number: '', active: true, color: '' })
    : null;
  const targets: WaChannel[] = allMode ? (waChannels.data ?? []) : current ? [current] : [];

  // Campaigns in the new CRM (if any), drafts, broadcasts, and the old panel's history.
  const crm = useInfiniteQuery({
    queryKey: campaignKeys.list('all'),
    queryFn: ({ pageParam }) => listCampaigns({ cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const showOld = legacyEnabled() && targets.length > 0;
  // One number: the old panel's history page by page. All numbers: each number's latest page.
  const old = useInfiniteQuery({
    queryKey: ['legacy-campaigns', channelId],
    queryFn: ({ pageParam }) => legacyCampaigns(channelId!, pageParam),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.more ? last.page + 1 : undefined),
    enabled: showOld && !allMode && !!channelId,
    staleTime: 60_000,
    retry: 2,
  });
  const oldAll = useQueries({
    queries: (allMode && showOld ? targets : []).map((ch) => ({
      queryKey: ['legacy-campaigns-first', ch.id],
      queryFn: () => legacyCampaigns(ch.id, 1),
      staleTime: 60_000,
      retry: 2,
    })),
  });
  const bcOn = broadcastsEnabled();
  const bcs = useQueries({
    queries: (bcOn ? targets : []).map((ch) => ({ queryKey: broadcastKeys.list(ch.id), queryFn: () => listBroadcasts(ch.id), staleTime: 30_000, retry: 2 })),
  });
  const draftQs = useQueries({
    queries: (bcOn ? targets : []).map((ch) => ({ queryKey: ['broadcasts', ch.id, 'drafts'], queryFn: () => listDrafts(ch.id), staleTime: 30_000 })),
  });
  const pull = usePullRefresh(() =>
    Promise.all([crm.refetch(), allMode ? Promise.all(oldAll.map((x) => x.refetch())) : old.refetch(), ...bcs.map((x) => x.refetch()), ...draftQs.map((x) => x.refetch())]),
  );
  /** Opens something of another number: that number becomes the default first, so its page shows it. */
  const via = (ch: WaChannel, run: () => void) => () => {
    if (ch.id !== channelId) setDefault(ch);
    run();
  };

  const removeDraftRow = (ch: string, d: CampaignDraft) => async () => {
    const ok = await confirmAction({ title: t('draft.removeQ'), message: t('draft.removeBody', { name: d.name || d.template }), confirmText: t('draft.remove'), cancelText: t('common.back'), destructive: true });
    if (!ok) return;
    try {
      await removeDraft(ch, d.id);
      void qc.invalidateQueries({ queryKey: ['broadcasts', ch, 'drafts'] });
    } catch (e) {
      showAlert(t('camp.actionFailed'), (e as Error).message);
    }
  };
  const discardRow = (ch: string, b: Broadcast) => async () => {
    const ok = await confirmAction({ title: t('bc.discardQ'), message: t('bc.discardBody'), confirmText: t('bc.discard'), cancelText: t('common.back'), destructive: true });
    if (!ok) return;
    try {
      await cancelBroadcast(ch, b.id);
      void qc.invalidateQueries({ queryKey: ['broadcasts'] });
    } catch (e) {
      showAlert(t('camp.actionFailed'), (e as Error).message);
    }
  };
  // The row's Send button, as the old panel's trigger: one question, then it goes.
  const sendRow = (ch: string, b: Broadcast) => async () => {
    const at = b.scheduledAt && b.scheduledAt > Date.now() + 60_000 ? new Date(b.scheduledAt) : null;
    const when = at ? at.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '';
    const ok = await confirmAction({
      title: at ? t('bc.sendLaterQ') : t('bc.sendNowQ'),
      message: `${b.name}\n${at ? t('bc.sendLaterBody', { count: b.receivers, when }) : t('bc.sendNowBody', { count: b.receivers })}`,
      confirmText: at ? t('bc.schedule') : t('bc.sendNow'),
      cancelText: t('common.back'),
    });
    if (!ok) return;
    try {
      await triggerBroadcast(ch, b.id, at);
      void qc.invalidateQueries({ queryKey: ['broadcasts'] });
      showAlert(at ? t('bc.scheduledDone', { when }) : t('bc.sentDone'), t('bc.sentDoneBody', { count: b.receivers }), 'success');
    } catch (e) {
      showAlert(t('camp.actionFailed'), (e as Error).message);
    }
  };
  // Delete, for any campaign that isn't going out right now.
  const deleteRow = (name: string, run: () => Promise<unknown>, note?: string) => async () => {
    const ok = await confirmAction({ title: t('ctable.delQ'), message: `${name}\n${note ?? t('ctable.delBody')}`, confirmText: t('ctable.a.delete'), cancelText: t('common.back'), destructive: true });
    if (!ok) return;
    try {
      await run();
      void qc.invalidateQueries({ queryKey: ['broadcasts'] });
      void qc.invalidateQueries({ queryKey: ['legacy-campaigns'] });
      void qc.invalidateQueries({ queryKey: ['legacy-campaigns-first'] });
    } catch (e) {
      showAlert(t('camp.actionFailed'), (e as Error).message);
    }
  };
  const header = [t('ctable.csv.campaign'), t('camp.stat.sent'), t('camp.stat.delivered'), t('camp.stat.read'), t('camp.stat.replied'), t('camp.stat.failed')];
  const downloadBroadcast = (ch: string, b: Broadcast) => async () => {
    try {
      const { state: s } = await getBroadcast(ch, b.id);
      downloadCsv(b.name, [header, [b.name, s.sent, s.delivered, s.read, s.replied, s.failed], [], [t('bc.buttonTaps')], ...s.buttons.map((x) => [x.reply, x.count])]);
    } catch (e) {
      showAlert(t('camp.actionFailed'), (e as Error).message);
    }
  };
  const downloadOld = (ch: string, id: string, name: string) => async () => {
    try {
      const r = await legacyReport(ch, id);
      const sum = r.messages.reduce((a, m) => ({ sent: a.sent + m.sent, delivered: a.delivered + m.delivered, read: a.read + m.read, replied: a.replied + m.replied, failed: a.failed + m.failed }), { sent: 0, delivered: 0, read: 0, replied: 0, failed: 0 });
      downloadCsv(name, [header, [name, sum.sent, sum.delivered, sum.read, sum.replied, sum.failed], [], [t('bc.buttonTaps')], ...r.messages.flatMap((m) => m.buttons).map((x) => [x.reply, x.count])]);
    } catch (e) {
      showAlert(t('camp.actionFailed'), (e as Error).message);
    }
  };

  // What the list is built from, as plain values (the query arrays are new on every render).
  const dataStamp = [...draftQs, ...bcs, ...oldAll].map((x) => x.dataUpdatedAt).join();
  const targetIds = targets.map((c) => c.id).join();
  const all: TableRow[] = useMemo(() => {
    const out: TableRow[] = [];
    // In "All channels" every row says which number it is on.
    const tag = (ch: WaChannel) => (allMode ? { name: ch.name, color: ch.color } : undefined);
    targets.forEach((ch, i) => {
      for (const d of draftQs[i]?.data ?? [])
        out.push({
          key: `dr:${ch.id}:${d.id}`, kind: 'draft', name: d.name || d.template || t('draft.untitled'), template: [d.template, d.audience].filter(Boolean).join(' · '),
          type: 'draft', status: 'draft', receivers: null, messages: 1, createdAt: d.createdAt, scheduledAt: null, processedAt: null, completedAt: null, channel: tag(ch),
          open: via(ch, () => router.push({ pathname: '/(app)/campaigns/new', params: { draft: d.id } })),
          remove: removeDraftRow(ch.id, d),
        });
      for (const b of bcs[i]?.data ?? []) {
        const st = broadcastListState(b);
        out.push({
          key: `bc:${ch.id}:${b.id}`, kind: 'broadcast', name: b.name, template: [b.template, b.audience].filter(Boolean).join(' · '),
          type: b.scheduledAt ? 'schedule' : 'immediate', status: st, receivers: b.receivers, messages: 1,
          createdAt: b.createdAt, scheduledAt: b.scheduledAt, processedAt: b.live?.startedAt ?? (st === 'sending' || st === 'completed' ? (b.triggeredAt ?? null) : null),
          completedAt: b.live?.completedAt ?? null, channel: tag(ch),
          open: via(ch, () => router.push({ pathname: '/(app)/campaigns/[id]', params: { id: b.id } })),
          duplicate: via(ch, () => router.push({ pathname: '/(app)/campaigns/new', params: { draft: copyIdOf(b.id), copy: '1' } })),
          send: st === 'ready' ? sendRow(ch.id, b) : undefined,
          edit: st === 'ready' ? via(ch, () => router.push({ pathname: '/(app)/campaigns/new', params: { draft: copyIdOf(b.id), edit: b.id } })) : undefined,
          download: st === 'sending' || st === 'completed' ? downloadBroadcast(ch.id, b) : undefined,
          remove: st === 'ready' ? discardRow(ch.id, b) : undefined,
          del: st !== 'ready' && st !== 'sending' ? deleteRow(b.name, () => deleteBroadcast(ch.id, b.id), st === 'scheduled' ? t('ctable.delScheduled') : undefined) : undefined,
        });
      }
      const oldRows = allMode ? (oldAll[i]?.data?.rows ?? []) : (old.data?.pages.flatMap((p) => p.rows) ?? []);
      for (const c of oldRows) {
        const r = oldRow(c);
        out.push({
          ...r,
          key: `old:${ch.id}:${c.id}`,
          channel: tag(ch),
          open: via(ch, () => router.push({ pathname: '/(app)/campaigns/old/[cid]', params: { cid: c.id } })),
          download: r.status === 'completed' ? downloadOld(ch.id, c.id, c.name) : undefined,
          del: r.status !== 'sending' ? deleteRow(c.name, () => deleteOldCampaign(ch.id, c.id), t('ctable.delOld')) : undefined,
        });
      }
    });
    for (const c of crm.data?.pages.flatMap((p) => p.data) ?? []) {
      const st = campaignState(c);
      out.push({
        key: `crm:${c.id}`, kind: 'crm', name: c.name, template: templateOf(c), type: st === 'draft' ? 'draft' : c.scheduledAt ? 'schedule' : 'immediate', status: st,
        receivers: null, messages: c.messages?.length || 1, createdAt: iso(c.createdAt), scheduledAt: iso(c.scheduledAt), processedAt: iso(c.processedAt), completedAt: iso(c.completedAt),
        open: () => router.push({ pathname: '/(app)/campaigns/[id]', params: { id: c.id } }),
      });
    }
    return out.sort((x, y) => (y.createdAt ?? 0) - (x.createdAt ?? 0));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- row actions only read the channels
  }, [dataStamp, crm.data, old.data, channelId, allMode, targetIds, t]);

  const counts = useMemo(() => {
    const n: Record<CampaignState, number> = { draft: 0, ready: 0, scheduled: 0, sending: 0, completed: 0, failed: 0, cancelled: 0 };
    for (const r of all) n[r.status] += 1;
    return n;
  }, [all]);
  const term = search.trim().toLowerCase();
  const rows = all.filter((r) => (tab === 'all' || r.status === tab) && (!term || r.name.toLowerCase().includes(term) || (r.template ?? '').toLowerCase().includes(term)));
  const loading = bcs.some((x) => x.isLoading) || draftQs.some((x) => x.isLoading) || (showOld && (allMode ? oldAll.some((x) => x.isLoading) : old.isLoading));
  const oldFailed = showOld && (allMode ? oldAll.some((x) => x.isError && !x.data) : old.isError && !old.data);
  const oldMoreAll = allMode && oldAll.some((x) => x.data?.more);
  const more = (!allMode && old.hasNextPage) || crm.hasNextPage;

  const tiles: { k: CampaignState; icon: React.ReactNode; tint: string }[] = [
    { k: 'ready', icon: <Send size={18} color={colors.warning} />, tint: colors.warning },
    { k: 'scheduled', icon: <CalendarClock size={18} color={colors.warning} />, tint: colors.warning },
    { k: 'sending', icon: <Send size={18} color={colors.primary} />, tint: colors.primary },
    { k: 'completed', icon: <CheckCheck size={18} color={colors.success} />, tint: colors.success },
    { k: 'draft', icon: <FileText size={18} color={colors.textMuted} />, tint: colors.textMuted },
  ];

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={{ paddingBottom: TAB_BAR_SPACE + 24 }}
      refreshControl={<RefreshControl refreshing={pull.refreshing} onRefresh={() => void pull.onRefresh()} />}
      showsVerticalScrollIndicator={false}
    >
      <Hero
        title={t('camp.title')}
        subtitle={t('camp.sub')}
        right={
          canCreate ? (
            <HeroButton label={t('camp.new')} primary phoneLabel onPress={() => router.push('/(app)/campaigns/new')}>
              <Plus size={16} color={colors.primaryText} />
            </HeroButton>
          ) : undefined
        }
        overlap={<SearchField value={search} onChangeText={setSearch} placeholder={t('camp.search')} elevated />}
      />
      <View style={[styles.body, desktop && styles.bodyWide]}>
        <ChannelSwitcher allOption value={allMode ? ALL_CHANNELS : channelId ?? undefined} onAll={() => setScope('all')} onPickChannel={() => setScope('one')} />
        {/* The tabs carry the counts. */}
        <UnderlineTabs
          value={tab}
          options={TABS.map((x) => ({ value: x, label: x === 'all' ? t('camp.filter.all') : `${t(`camp.state.${x}`)}${counts[x as CampaignState] ? ` ${counts[x as CampaignState]}` : ''}` }))}
          onChange={setTab}
        />

        {oldFailed ? (
          <Row gap={10} style={[styles.warn, { backgroundColor: colors.warningSoft, borderRadius: radius.md }]}>
            <Text variant="caption" style={{ flex: 1 }}>
              {t('ctable.oldFailed')}
            </Text>
            <Button size="sm" variant="secondary" title={t('common.retry')} onPress={() => void (allMode ? Promise.all(oldAll.map((x) => x.refetch())) : old.refetch())} />
          </Row>
        ) : null}

        {loading && !rows.length ? <ListSkeleton /> : null}
        {!loading && !rows.length ? (
          <EmptyState
            icon={<Megaphone size={26} color="#fff" />}
            title={term || tab !== 'all' ? t('camp.noMatch') : t('camp.empty')}
            body={term || tab !== 'all' ? undefined : t('camp.emptyBody')}
            action={canCreate && !term && tab === 'all' ? t('camp.new') : undefined}
            onAction={canCreate && !term && tab === 'all' ? () => router.push('/(app)/campaigns/new') : undefined}
          />
        ) : null}
        {rows.length && channelId ? <CampaignTable rows={rows} channelId={channelId} /> : null}
        {loading && rows.length ? (
          <Row gap={8} style={{ justifyContent: 'center' }}>
            <ActivityIndicator size="small" color={colors.primary} />
            <Text variant="caption" tone="muted">
              {t('ctable.loadingMore')}
            </Text>
          </Row>
        ) : null}

        {more ? (
          <Button
            variant="secondary"
            title={t('camp.loadMore')}
            loading={old.isFetchingNextPage || crm.isFetchingNextPage}
            onPress={() => {
              if (!allMode && old.hasNextPage) void old.fetchNextPage();
              if (crm.hasNextPage) void crm.fetchNextPage();
            }}
          />
        ) : null}
        {oldMoreAll ? (
          <Text variant="caption" tone="muted" center>
            Showing each number’s latest campaigns. Pick one number above to see all of its older ones.
          </Text>
        ) : null}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: 16, gap: 14, marginTop: 16 },
  bodyWide: { paddingHorizontal: 24, maxWidth: 1400, width: '100%', alignSelf: 'center' },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  summaryLine: { paddingVertical: 12, paddingHorizontal: 6 },
  tile: { flexBasis: '18%', flexGrow: 1, minWidth: 140 },
  warn: { padding: 12, alignItems: 'center' },
});

/** Members whose role can't open this page get a short explanation instead. */
export default function CampaignsScreenGate() {
  const tm = useTagmangoNumbers();
  const [src, setSrc] = useState<'wa' | 'tm'>('wa');
  return (
    <RequireCan any={[P.campaigns.list]}>
      <View style={{ flex: 1 }}>
        {tm.connected ? (
          <View style={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: 4 }}>
            <SourceSwitch value={src} onChange={(v) => setSrc(v === 'tm' ? 'tm' : 'wa')} waLabel="WA Starbuz campaigns" tmLabel="TagMango broadcasts" />
          </View>
        ) : null}
        {src === 'tm' && tm.connected ? <TagMangoCampaigns /> : <View style={{ flex: 1 }}><CampaignsScreen /></View>}
      </View>
    </RequireCan>
  );
}
