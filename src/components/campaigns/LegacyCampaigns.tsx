/**
 * "From old panel": campaigns created in the old WA Starbuz panel for the
 * default WhatsApp channel, newest first, read-only. Each card shows when it
 * went (or goes) out and to how many; tapping one opens its delivery report:
 * sent, delivered, read, replied, failed, and the counts of each button reply.
 */
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { CalendarClock, CheckCheck, ChevronDown, ChevronUp, History, MessageCircleReply, MousePointerClick, Send, Users, XCircle } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { Button, Card, EmptyState, Row, StatusPill, Text } from '@/components/ui';
import { legacyCampaigns, legacyReport, type LegacyCampaign } from '@/services/legacy';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';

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

  if (!channelId) return <EmptyState title={t('legacy.noChannel')} />;
  return (
    <View style={{ gap: 10 }}>
      <Row gap={8} style={[styles.note, { backgroundColor: colors.primarySoft }]}>
        <History size={16} color={colors.primary} />
        <Text variant="caption" style={{ flex: 1 }}>
          {t('legacy.note', { channel: channelName || '' })}
        </Text>
      </Row>
      {q.isLoading ? <ActivityIndicator color={colors.primary} style={{ padding: 24 }} /> : null}
      {q.error ? <EmptyState title={t('common.errorTitle')} body={(q.error as Error).message} action={t('common.retry')} onAction={() => void q.refetch()} /> : null}
      {!q.isLoading && !q.error && !rows.length ? <EmptyState title={term ? t('camp.noMatch') : t('legacy.empty')} /> : null}
      {rows.map((c) => (
        <LegacyCard key={c.id} channelId={channelId} c={c} />
      ))}
      {q.hasNextPage ? <Button variant="secondary" title={t('camp.loadMore')} loading={q.isFetchingNextPage} onPress={() => void q.fetchNextPage()} /> : null}
    </View>
  );
}

function LegacyCard({ channelId, c }: { channelId: string; c: LegacyCampaign }) {
  const { t } = useTranslation();
  const { colors, radius } = useTheme();
  const [open, setOpen] = useState(false);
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
    <Pressable onPress={() => setOpen((o) => !o)}>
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
          <Text variant="caption" tone="faint">
            {t(`legacy.type.${c.type}`, { defaultValue: c.type })}
          </Text>
        </Row>

        {report.data && base ? (
          <View style={{ gap: 6 }}>
            <View style={[styles.bar, { backgroundColor: colors.surfaceAlt }]}>
              <View style={{ width: `${pct(sum.read)}%`, backgroundColor: colors.success }} />
              <View style={{ width: `${Math.max(0, pct(sum.delivered) - pct(sum.read))}%`, backgroundColor: colors.accent }} />
              <View style={{ width: `${pct(sum.failed)}%`, backgroundColor: colors.danger, marginStart: 'auto' }} />
            </View>
            <Row gap={14} style={{ flexWrap: 'wrap', rowGap: 4 }}>
              <Stat icon={<Send size={13} color={colors.primary} />} label={t('legacy.sent')} n={sum.sent} />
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
              {t('legacy.buttons').toUpperCase()}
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
