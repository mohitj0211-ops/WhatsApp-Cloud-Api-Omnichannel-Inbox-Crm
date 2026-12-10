/**
 * Campaigns: one table of everything, like the old panel's campaign list.
 * Drafts, broadcasts sent from here, and campaigns sent earlier from the old
 * panel sit together, newest first, each with quick actions (continue, send,
 * report, duplicate, download, remove), its type, status, receivers and the
 * created / scheduled / processed / completed times. Tabs filter by status;
 * the search box filters by name or template.
 */
import type { Campaign } from '@ab-ecosystem/cpaas';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { CalendarClock, CheckCheck, FileText, Megaphone, Plus, Send } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Platform, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';

import { broadcastKeys } from '@/components/campaigns/Broadcast';
import { CampaignTable, oldRow, type TableRow } from '@/components/campaigns/CampaignTable';
import { campaignKeys } from '@/components/campaigns/shared';
import { TAB_BAR_SPACE } from '@/components/navigation/FloatingTabBar';
import { RequireCan } from '@/components/RequireCan';
import { Button, EmptyState, Hero, HeroButton, Row, SearchField, Text, UnderlineTabs } from '@/components/ui';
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
  const { channelId } = useWhatsAppConfig();

  // Campaigns in the new CRM (if any), drafts, broadcasts, and the old panel's history.
  const crm = useInfiniteQuery({
    queryKey: campaignKeys.list('all'),
    queryFn: ({ pageParam }) => listCampaigns({ cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const showOld = legacyEnabled() && !!channelId;
  const old = useInfiniteQuery({
    queryKey: ['legacy-campaigns', channelId],
    queryFn: ({ pageParam }) => legacyCampaigns(channelId!, pageParam),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.more ? last.page + 1 : undefined),
    enabled: showOld,
    staleTime: 60_000,
    retry: 2,
  });
  const bcOn = broadcastsEnabled() && !!channelId;
  const bc = useQuery({ queryKey: broadcastKeys.list(channelId), queryFn: () => listBroadcasts(channelId!), enabled: bcOn, staleTime: 30_000, retry: 2 });
  const drafts = useQuery({ queryKey: ['broadcasts', channelId, 'drafts'], queryFn: () => listDrafts(channelId!), enabled: bcOn, staleTime: 30_000 });
  const pull = usePullRefresh(() => Promise.all([crm.refetch(), old.refetch(), bc.refetch(), drafts.refetch()]));

  const removeDraftRow = (d: CampaignDraft) => async () => {
    const ok = await confirmAction({ title: t('draft.removeQ'), message: t('draft.removeBody', { name: d.name || d.template }), confirmText: t('draft.remove'), cancelText: t('common.back'), destructive: true });
    if (!ok) return;
    try {
      await removeDraft(channelId!, d.id);
      void qc.invalidateQueries({ queryKey: ['broadcasts', channelId, 'drafts'] });
    } catch (e) {
      showAlert(t('camp.actionFailed'), (e as Error).message);
    }
  };
  const discardRow = (b: Broadcast) => async () => {
    const ok = await confirmAction({ title: t('bc.discardQ'), message: t('bc.discardBody'), confirmText: t('bc.discard'), cancelText: t('common.back'), destructive: true });
    if (!ok) return;
    try {
      await cancelBroadcast(channelId!, b.id);
      void qc.invalidateQueries({ queryKey: ['broadcasts'] });
    } catch (e) {
      showAlert(t('camp.actionFailed'), (e as Error).message);
    }
  };
  // The row's Send button, as the old panel's trigger: one question, then it goes.
  const sendRow = (b: Broadcast) => async () => {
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
      await triggerBroadcast(channelId!, b.id, at);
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
    } catch (e) {
      showAlert(t('camp.actionFailed'), (e as Error).message);
    }
  };
  const header = [t('ctable.csv.campaign'), t('camp.stat.sent'), t('camp.stat.delivered'), t('camp.stat.read'), t('camp.stat.replied'), t('camp.stat.failed')];
  const downloadBroadcast = (b: Broadcast) => async () => {
    try {
      const { state: s } = await getBroadcast(channelId!, b.id);
      downloadCsv(b.name, [header, [b.name, s.sent, s.delivered, s.read, s.replied, s.failed], [], [t('bc.buttonTaps')], ...s.buttons.map((x) => [x.reply, x.count])]);
    } catch (e) {
      showAlert(t('camp.actionFailed'), (e as Error).message);
    }
  };
  const downloadOld = (id: string, name: string) => async () => {
    try {
      const r = await legacyReport(channelId!, id);
      const sum = r.messages.reduce((a, m) => ({ sent: a.sent + m.sent, delivered: a.delivered + m.delivered, read: a.read + m.read, replied: a.replied + m.replied, failed: a.failed + m.failed }), { sent: 0, delivered: 0, read: 0, replied: 0, failed: 0 });
      downloadCsv(name, [header, [name, sum.sent, sum.delivered, sum.read, sum.replied, sum.failed], [], [t('bc.buttonTaps')], ...r.messages.flatMap((m) => m.buttons).map((x) => [x.reply, x.count])]);
    } catch (e) {
      showAlert(t('camp.actionFailed'), (e as Error).message);
    }
  };

  const all: TableRow[] = useMemo(() => {
    const out: TableRow[] = [];
    for (const d of drafts.data ?? [])
      out.push({
        key: `dr:${d.id}`, kind: 'draft', name: d.name || d.template || t('draft.untitled'), template: [d.template, d.audience].filter(Boolean).join(' · '),
        type: 'draft', status: 'draft', receivers: null, messages: 1, createdAt: d.createdAt, scheduledAt: null, processedAt: null, completedAt: null,
        open: () => router.push({ pathname: '/(app)/campaigns/new', params: { draft: d.id } }),
        remove: removeDraftRow(d),
      });
    for (const b of bc.data ?? []) {
      const st = broadcastListState(b);
      out.push({
        key: `bc:${b.id}`, kind: 'broadcast', name: b.name, template: [b.template, b.audience].filter(Boolean).join(' · '),
        type: b.scheduledAt ? 'schedule' : 'immediate', status: st, receivers: b.receivers, messages: 1,
        createdAt: b.createdAt, scheduledAt: b.scheduledAt, processedAt: b.live?.startedAt ?? (st === 'sending' || st === 'completed' ? (b.triggeredAt ?? null) : null),
        completedAt: b.live?.completedAt ?? null,
        open: () => router.push({ pathname: '/(app)/campaigns/[id]', params: { id: b.id } }),
        duplicate: () => router.push({ pathname: '/(app)/campaigns/new', params: { draft: copyIdOf(b.id), copy: '1' } }),
        send: st === 'ready' ? sendRow(b) : undefined,
        edit: st === 'ready' ? () => router.push({ pathname: '/(app)/campaigns/new', params: { draft: copyIdOf(b.id), edit: b.id } }) : undefined,
        download: st === 'sending' || st === 'completed' ? downloadBroadcast(b) : undefined,
        remove: st === 'ready' ? discardRow(b) : undefined,
        del: st !== 'ready' && st !== 'sending' ? deleteRow(b.name, () => deleteBroadcast(channelId!, b.id), st === 'scheduled' ? t('ctable.delScheduled') : undefined) : undefined,
      });
    }
    for (const c of crm.data?.pages.flatMap((p) => p.data) ?? []) {
      const st = campaignState(c);
      out.push({
        key: `crm:${c.id}`, kind: 'crm', name: c.name, template: templateOf(c), type: st === 'draft' ? 'draft' : c.scheduledAt ? 'schedule' : 'immediate', status: st,
        receivers: null, messages: c.messages?.length || 1, createdAt: iso(c.createdAt), scheduledAt: iso(c.scheduledAt), processedAt: iso(c.processedAt), completedAt: iso(c.completedAt),
        open: () => router.push({ pathname: '/(app)/campaigns/[id]', params: { id: c.id } }),
      });
    }
    for (const c of old.data?.pages.flatMap((p) => p.rows) ?? []) {
      const r = oldRow(c);
      out.push({
        ...r,
        download: r.status === 'completed' ? downloadOld(c.id, c.name) : undefined,
        del: r.status !== 'sending' ? deleteRow(c.name, () => deleteOldCampaign(channelId!, c.id), t('ctable.delOld')) : undefined,
      });
    }
    return out.sort((x, y) => (y.createdAt ?? 0) - (x.createdAt ?? 0));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- row actions only read the channel
  }, [drafts.data, bc.data, crm.data, old.data, channelId, t]);

  const counts = useMemo(() => {
    const n: Record<CampaignState, number> = { draft: 0, ready: 0, scheduled: 0, sending: 0, completed: 0, failed: 0, cancelled: 0 };
    for (const r of all) n[r.status] += 1;
    return n;
  }, [all]);
  const term = search.trim().toLowerCase();
  const rows = all.filter((r) => (tab === 'all' || r.status === tab) && (!term || r.name.toLowerCase().includes(term) || (r.template ?? '').toLowerCase().includes(term)));
  const loading = (bcOn && (bc.isLoading || drafts.isLoading)) || (showOld && old.isLoading);
  const oldFailed = showOld && old.isError && !old.data;
  const more = old.hasNextPage || crm.hasNextPage;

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
              <Plus size={16} color={colors.primary} />
            </HeroButton>
          ) : undefined
        }
        overlap={<SearchField value={search} onChangeText={setSearch} placeholder={t('camp.search')} elevated />}
      />
      <View style={[styles.body, desktop && styles.bodyWide]}>
        {/* Desktop: the tabs below carry the counts. Phones: one line of counts. */}
        {desktop ? null : (
          <Row gap={6} style={[styles.summaryLine, { backgroundColor: colors.surface, borderRadius: radius.lg }, shadow.card]}>
            {tiles.map((x) => (
              <View key={x.k} style={{ flex: 1, alignItems: 'center' }}>
                <Text style={{ fontSize: 18, fontWeight: '900', color: counts[x.k] ? x.tint : colors.textFaint }}>{counts[x.k]}</Text>
                <Text variant="micro" tone="muted" numberOfLines={1}>
                  {t(`camp.state.${x.k}`)}
                </Text>
              </View>
            ))}
          </Row>
        )}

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
            <Button size="sm" variant="secondary" title={t('common.retry')} onPress={() => void old.refetch()} />
          </Row>
        ) : null}

        {loading && !rows.length ? <ActivityIndicator color={colors.primary} style={{ padding: 24 }} /> : null}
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
              if (old.hasNextPage) void old.fetchNextPage();
              if (crm.hasNextPage) void crm.fetchNextPage();
            }}
          />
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
  return (
    <RequireCan any={[P.campaigns.list]}>
      <CampaignsScreen />
    </RequireCan>
  );
}
