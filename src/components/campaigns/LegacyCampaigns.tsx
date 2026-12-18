/**
 * "From old panel": campaigns created in the old WA Starbuz panel for the
 * default WhatsApp channel, newest first, read-only. Each card shows when it
 * went (or goes) out and to how many; tapping one opens its delivery report:
 * sent, delivered, read, replied, failed, and the counts of each button reply.
 */
import { ListSkeleton } from '@/components/ListSkeleton';
import { useInfiniteQuery, useQueries, useQuery } from '@tanstack/react-query';
import { CalendarClock, CheckCheck, ChevronDown, ChevronUp, History, IndianRupee, MessageCircleReply, MousePointerClick, Send, Users, XCircle } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { Button, Card, EmptyState, Row, StatusPill, Text } from '@/components/ui';
import { formatMoney } from '@/lib/money';
import { costWindows, legacyCampaigns, legacyCharges, legacyReport, type LegacyCampaign, type LegacyCharges } from '@/services/legacy';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';
import { CampaignReplies } from '@/components/campaigns/CampaignReplies';

/** One campaign's cost: its share of the charges in its sending window. */
export type CampaignCost = { amount: number; currency: string; conversations: number; categories: LegacyCharges['categories']; sharedWith: number; loading: boolean; error?: string };

/**
 * Off: the old panel's charge records cannot be tied to one campaign reliably
 * (checked 4 Dec 2026: the same figures come back for different windows within
 * an hour, and counts often don't match the campaign's sent numbers). Turn on
 * only once the old panel offers per-campaign billing.
 */
const SHOW_OLD_PANEL_COST = false;

const fmt = (ms: number) => new Date(ms).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });

export function LegacyCampaigns({ search }: { search: string }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { channelId, channelName } = useWhatsAppConfig();
  const q = useInfiniteQuery({
    queryKey: ['legacy-campaigns', channelId],
    queryFn: ({ pageParam }) => legacyCampaigns(channelId!, pageParam),
    initialPageParam: 1,
    getNextPageParam: (last) => (last.more ? last.page + 1 : undefined),
    enabled: !!channelId,
    staleTime: 60_000,
  });
  const term = search.trim().toLowerCase();
  const rows = useMemo(() => {
    const all = q.data?.pages.flatMap((p) => p.rows) ?? [];
    return term ? all.filter((c) => c.name.toLowerCase().includes(term)) : all;
  }, [q.data, term]);

  // Cost per completed campaign, from the charges in its sending window.
  const allRows = useMemo(() => q.data?.pages.flatMap((p) => p.rows) ?? [], [q.data]);
  const windows = useMemo(() => (SHOW_OLD_PANEL_COST ? costWindows(allRows) : []), [allRows]);
  const charges = useQueries({
    queries: windows.map((w) => ({
      queryKey: ['legacy-charges', channelId, w.start, w.end],
      queryFn: () => legacyCharges(channelId!, w.start, w.end),
      enabled: !!channelId,
      staleTime: 10 * 60_000,
    })),
  });
  const costs = useMemo(() => {
    const out: Record<string, CampaignCost> = {};
    windows.forEach((w, i) => {
      const r = charges[i];
      const total = Object.values(w.weights).reduce((a, b) => a + b, 0) || 1;
      for (const id of w.ids) {
        const f = w.weights[id] / total;
        out[id] = {
          amount: (r?.data?.total ?? 0) * f,
          currency: r?.data?.currency ?? 'INR',
          conversations: Math.round((r?.data?.conversations ?? 0) * f),
          categories: (r?.data?.categories ?? []).map((c) => ({ ...c, amount: c.amount * f, conversations: Math.round(c.conversations * f) })),
          sharedWith: w.ids.length - 1,
          loading: !!r?.isLoading,
          error: r?.error ? (r.error as Error).message : undefined,
        };
      }
    });
    return out;
  }, [windows, charges]);
  const shownCost = rows.reduce((n, c) => n + (costs[c.id]?.amount ?? 0), 0);
  const costReady = rows.some((c) => costs[c.id] && !costs[c.id].loading);

  if (!channelId) return <EmptyState title={t('legacy.noChannel')} />;
  return (
    <View style={{ gap: 10 }}>
      <Row gap={8} style={[styles.note, { backgroundColor: colors.primarySoft }]}>
        <History size={16} color={colors.primaryText} />
        <Text variant="caption" style={{ flex: 1 }}>
          {t('legacy.note', { channel: channelName || '' })}
        </Text>
      </Row>
      {costReady ? (
        <Card style={{ gap: 4 }}>
          <Row gap={8} style={{ alignItems: 'center' }}>
            <IndianRupee size={16} color={colors.primaryText} />
            <Text variant="caption" tone="muted" style={{ flex: 1 }}>
              {t('legacy.spentShown', { count: rows.filter((c) => costs[c.id]).length })}
            </Text>
            <Text variant="h2">{formatMoney(shownCost, 'INR')}</Text>
          </Row>
        </Card>
      ) : null}
      {q.isLoading ? <ListSkeleton /> : null}
      {q.error ? <EmptyState title={t('common.errorTitle')} body={(q.error as Error).message} action={t('common.retry')} onAction={() => void q.refetch()} /> : null}
      {!q.isLoading && !q.error && !rows.length ? <EmptyState title={term ? t('camp.noMatch') : t('legacy.empty')} /> : null}
      {rows.map((c, i) => (
        <LegacyCard key={c.id} channelId={channelId} c={c} cost={costs[c.id]} nextAt={i > 0 ? sentAt(rows[i - 1]) : null} />
      ))}
      {q.hasNextPage ? <Button variant="secondary" title={t('camp.loadMore')} loading={q.isFetchingNextPage} onPress={() => void q.fetchNextPage()} /> : null}
    </View>
  );
}

/** When a campaign went out (ms). */
const sentAt = (c: LegacyCampaign) => c.processedAt ?? c.scheduledAt ?? c.completedAt ?? c.createdAt ?? null;

export function LegacyCard({ channelId, c, cost, nextAt, startOpen }: { channelId: string; c: LegacyCampaign; cost?: CampaignCost; nextAt?: number | null; startOpen?: boolean }) {
  const { t } = useTranslation();
  const { colors, radius } = useTheme();
  const [open, setOpen] = useState(!!startOpen);
  const done = c.status === 'completed';
  const report = useQuery({ queryKey: ['legacy-report', c.id], queryFn: () => legacyReport(channelId, c.id), enabled: done || open, staleTime: 5 * 60_000 });
  const tone =
    c.status === 'completed' ? colors.success : c.status === 'scheduled' || c.status === 'pending' ? colors.warning : c.status === 'failed' ? colors.danger : colors.primary;
  const when =
    c.status === 'completed' && c.completedAt
      ? t('camp.whenDone', { when: fmt(c.completedAt) })
      : c.scheduledAt
        ? t('camp.whenScheduled', { when: fmt(c.scheduledAt) })
        : c.createdAt
          ? t('camp.whenCreated', { when: fmt(c.createdAt) })
          : '';
  // One campaign can hold several messages; the card adds them up.
  const sum = (report.data?.messages ?? []).reduce(
    (a, m) => ({ sent: a.sent + m.sent, delivered: a.delivered + m.delivered, read: a.read + m.read, replied: a.replied + m.replied, failed: a.failed + m.failed }),
    { sent: 0, delivered: 0, read: 0, replied: 0, failed: 0 },
  );
  const buttons = (report.data?.messages ?? []).flatMap((m) => m.buttons);
  const base = sum.sent + sum.failed || c.receivers || 0;
  const pct = (n: number) => (base ? Math.round((n / base) * 100) : 0);

  return (
    <Pressable onPress={() => setOpen((o) => !o)} hitSlop={8}>
      <Card style={{ gap: 10 }}>
        <Row gap={10} style={{ alignItems: 'center' }}>
          <View style={[styles.icon, { backgroundColor: `${tone}1F`, borderRadius: radius.md }]}>
            {c.status === 'completed' ? <CheckCheck size={18} color={tone} /> : <CalendarClock size={18} color={tone} />}
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="bodyStrong" numberOfLines={1}>
              {c.name}
            </Text>
            <Text variant="caption" tone="muted" numberOfLines={1}>
              {when}
            </Text>
          </View>
          <StatusPill label={t(`legacy.status.${c.status}`, { defaultValue: c.status })} color={tone} />
          {open ? <ChevronUp size={18} color={colors.textMuted} /> : <ChevronDown size={18} color={colors.textMuted} />}
        </Row>
        <Row gap={14} style={{ flexWrap: 'wrap' }}>
          <Row gap={4}>
            <Users size={13} color={colors.textMuted} />
            <Text variant="caption" tone="muted">
              {t('camp.recipients', { count: c.receivers })}
            </Text>
          </Row>
          {c.type && !['campaign', 'general', 'broadcast', 'bulk'].includes(String(c.type).toLowerCase()) ? (
            <Text variant="caption" tone="faint">
              {t(`legacy.type.${c.type}`, { defaultValue: c.type })}
            </Text>
          ) : null}
          {cost ? (
            <Row gap={4} style={{ marginStart: 'auto' }}>
              <IndianRupee size={13} color={colors.text} />
              {cost.loading ? (
                <ActivityIndicator size="small" color={colors.primary} />
              ) : (
                <Text variant="caption" style={{ fontWeight: '800' }}>
                  {cost.error ? t('legacy.costUnavailable') : t('legacy.cost', { amount: formatMoney(cost.amount, cost.currency) })}
                </Text>
              )}
            </Row>
          ) : null}
        </Row>

        {report.data && base ? (
          <View style={{ gap: 6 }}>
            <View style={[styles.bar, { backgroundColor: colors.surfaceAlt }]}>
              <View style={{ width: `${pct(sum.read)}%`, backgroundColor: colors.success }} />
              <View style={{ width: `${Math.max(0, pct(sum.delivered) - pct(sum.read))}%`, backgroundColor: colors.accent }} />
              <View style={{ width: `${pct(sum.failed)}%`, backgroundColor: colors.danger, marginStart: 'auto' }} />
            </View>
            <Row gap={14} style={{ flexWrap: 'wrap', rowGap: 4 }}>
              <Stat icon={<Send size={13} color={colors.primaryText} />} label={t('legacy.sent')} n={sum.sent} />
              <Stat icon={<CheckCheck size={13} color={colors.accent} />} label={t('camp.stat.delivered')} n={sum.delivered} p={pct(sum.delivered)} />
              <Stat icon={<CheckCheck size={13} color={colors.success} />} label={t('camp.stat.read')} n={sum.read} p={pct(sum.read)} />
              <Stat icon={<MessageCircleReply size={13} color={colors.warning} />} label={t('camp.stat.replied')} n={sum.replied} p={pct(sum.replied)} />
              {sum.failed ? <Stat icon={<XCircle size={13} color={colors.danger} />} label={t('legacy.failed')} n={sum.failed} p={pct(sum.failed)} /> : null}
            </Row>
          </View>
        ) : null}
        {open && report.isLoading ? <ActivityIndicator color={colors.primary} /> : null}
        {open && report.error ? (
          <Text variant="caption" tone="danger">
            {(report.error as Error).message}
          </Text>
        ) : null}
        {open && buttons.length ? (
          <View style={{ gap: 6, paddingTop: 4 }}>
            <Text variant="micro" tone="faint">
              {t('legacy.buttons')}
            </Text>
            {buttons.map((b, i) => (
              <Row key={`${b.reply}-${i}`} gap={8} style={{ alignItems: 'center' }}>
                <MousePointerClick size={14} color={colors.textMuted} />
                <Text variant="caption" style={{ flex: 1 }} numberOfLines={1}>
                  {b.reply}
                </Text>
                <Text variant="caption" style={{ fontWeight: '700' }}>
                  {b.count}
                </Text>
              </Row>
            ))}
          </View>
        ) : null}
        {open && done && sentAt(c) ? <CampaignReplies channelId={channelId} from={sentAt(c)!} until={nextAt} /> : null}
        {open && cost && !cost.loading && !cost.error ? (
          <View style={{ gap: 6, paddingTop: 4 }}>
            <Text variant="micro" tone="faint">
              {t('legacy.costTitle')}
            </Text>
            {cost.categories.length ? (
              cost.categories.map((k) => (
                <Row key={k.category} gap={8}>
                  <Text variant="caption" style={{ flex: 1 }}>
                    {t(`legacy.cat.${k.category}`, { defaultValue: k.category })} · {t('legacy.convs', { count: k.conversations })}
                  </Text>
                  <Text variant="caption" style={{ fontWeight: '700' }}>
                    {formatMoney(k.amount, cost.currency)}
                  </Text>
                </Row>
              ))
            ) : (
              <Text variant="caption" tone="muted">
                {t('legacy.noCharges')}
              </Text>
            )}
            {sum.sent ? (
              <Text variant="caption" tone="muted">
                {t('legacy.perMessage', { amount: formatMoney(cost.amount / Math.max(1, sum.sent), cost.currency) })}
              </Text>
            ) : null}
            <Text variant="micro" tone="faint" style={{ letterSpacing: 0 }}>
              {cost.sharedWith ? t('legacy.costShared', { count: cost.sharedWith }) : t('legacy.costHow')}
            </Text>
          </View>
        ) : null}
        {open && report.data && !base ? (
          <Text variant="caption" tone="muted">
            {t('legacy.noReport')}
          </Text>
        ) : null}
      </Card>
    </Pressable>
  );
}

function Stat({ icon, label, n, p }: { icon: React.ReactNode; label: string; n: number; p?: number }) {
  return (
    <Row gap={4}>
      {icon}
      <Text variant="caption" tone="muted">
        {label}{' '}
      </Text>
      <Text variant="caption" style={{ fontWeight: '700' }}>
        {n.toLocaleString()}
        {p != null ? ` · ${p}%` : ''}
      </Text>
    </Row>
  );
}

const styles = StyleSheet.create({
  note: { paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, alignItems: 'center' },
  icon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  bar: { height: 6, borderRadius: 3, overflow: 'hidden', flexDirection: 'row' },
});
