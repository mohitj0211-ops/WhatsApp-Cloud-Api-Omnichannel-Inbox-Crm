/**
 * A broadcast shown as a chat in the inbox: the message that went out (as a sent bubble), its
 * numbers right under it (sent, delivered, read, replied, failed, link clicks), and any follow-up
 * broadcasts sent to the same people from this thread, in order. Sending another template is
 * there at the bottom, only when you choose it.
 */
import { useQueries, useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { ArrowLeft, BarChart3, CalendarClock, ChevronDown, ChevronUp, Filter, Megaphone, Pencil, Send, Users, X } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { iconButton } from '@/lib/a11y';
import { broadcastKeys } from '@/components/campaigns/Broadcast';
import { Button, Row, Text } from '@/components/ui';
import { useDescribeConditions } from '@/components/leads/SegmentBuilder';
import { matchesBroadcast } from '@/components/inbox/broadcastSearch';
import { ThreadComposer } from '@/components/inbox/ThreadComposer';
import { TemplatePreview } from '@/components/whatsapp/TemplatePreview';
import { useSegments, useTemplates } from '@/hooks/queries';
import { useDesktop } from '@/hooks/useDesktop';
import { broadcastListState, copyIdOf, getBroadcast, listBroadcasts, type Broadcast } from '@/services/broadcasts';
import { parseTemplateForSend } from '@/services/crm/whatsapp';
import { clicksFor } from '@/services/links';
import { threadSetup, type ThreadSnap } from '@/services/threadSend';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';

const day = (ms: number) => new Date(ms).toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
const time = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const toMs = (x: number) => (x > 1e12 ? x : x * 1000);

/** The broadcasts of one thread, oldest first: the first one and the follow-ups sent from it. */
export const threadOf = (all: Broadcast[], rootId: string) =>
  all.filter((b) => b.id === rootId || b.thread === rootId).sort((a, b) => a.createdAt - b.createdAt);

export function BroadcastThread({ id, onClose }: { id: string; onClose?: () => void }) {
  const { t } = useTranslation();
  const { colors, scheme } = useTheme();
  const desktop = useDesktop();
  const { channelId } = useWhatsAppConfig();
  const list = useQuery({ queryKey: broadcastKeys.list(channelId), queryFn: () => listBroadcasts(channelId!), enabled: !!channelId, staleTime: 30_000 });
  const items = threadOf(list.data ?? [], id);
  const details = useQueries({
    queries: items.map((b) => ({
      queryKey: broadcastKeys.one(channelId, b.id),
      queryFn: () => getBroadcast(channelId!, b.id),
      enabled: !!channelId,
      staleTime: 30_000,
      refetchInterval: 60_000,
    })),
  });
  const clicks = useQueries({
    queries: items.map((b) => ({
      queryKey: ['campaign-clicks-count', channelId, b.id],
      queryFn: () =>
        clicksFor(channelId!, { campaign: b.id }).then((r) => ({
          people: new Set(r.clicks.map((c) => c.n)).size,
          tracked: !!r.tracked || r.clicks.length > 0,
        })),
      enabled: !!channelId,
      staleTime: 60_000,
    })),
  });
  const templates = useTemplates(channelId);
  const root = items[0];
  const last = items[items.length - 1];
  // Who this thread goes to: the saved setup of its latest broadcast.
  const setup = useQuery({
    queryKey: ['thread-setup', channelId, last?.id],
    queryFn: () => threadSetup(channelId!, last!.id),
    enabled: !!channelId && !!last,
    staleTime: 60_000,
  });
  const [composer, setComposer] = useState<null | 'now' | 'later'>(null);
  const [audOpen, setAudOpen] = useState(false);
  const wall = colors.background;

  if (list.isLoading || !channelId) return <ActivityIndicator color={colors.primary} style={{ padding: 32 }} />;
  if (!root)
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <Text tone="muted">{t('bthread.notFound')}</Text>
      </View>
    );

  // Editing who it goes to opens the full setup (same people, change the conditions); the next message joins this thread.
  const editAudience = () => router.push({ pathname: '/(app)/campaigns/new', params: { draft: copyIdOf(last.id), copy: '1', thread: root.id } });

  return (
    <View style={{ flex: 1, backgroundColor: wall }}>
      <Row gap={10} style={[styles.head, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        {!desktop ? (
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/(app)/(tabs)/inbox'))}
            hitSlop={10}
            {...iconButton(t('common.back'))}
          >
            <ArrowLeft size={22} color={colors.text} />
          </Pressable>
        ) : null}
        <View style={[styles.avatar, { backgroundColor: colors.primarySoft }]}>
          <Megaphone size={19} color={colors.primary} />
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text variant="bodyStrong" numberOfLines={1}>
            {root.name}
          </Text>
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {[t('bthread.people', { count: root.receivers }), root.audience].filter(Boolean).join(' · ')}
          </Text>
        </View>
        {desktop && onClose ? (
          <Pressable onPress={onClose} hitSlop={8} accessibilityLabel={t('common.close')}>
            <X size={20} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </Row>
      <AudiencePanel
        snap={setup.data ?? null}
        loading={setup.isLoading}
        fallback={last.audience}
        open={audOpen}
        onToggle={() => setAudOpen((o) => !o)}
        onEdit={editAudience}
      />

      <ScrollView contentContainerStyle={{ padding: 14, paddingBottom: 24, gap: 6 }}>
        {items.map((b, i) => {
          const d = details[i]?.data;
          const s = d?.state;
          const st = broadcastListState(b);
          const when = s?.startedAt ? toMs(s.startedAt) : (b.scheduledAt ?? b.triggeredAt ?? b.createdAt);
          const tpl = templates.data?.find((x) => x.name === b.template && x.language === b.language) ?? templates.data?.find((x) => x.name === b.template);
          const parsed = tpl ? parseTemplateForSend(tpl) : null;
          const vals = d?.campaign.values ?? b.values;
          const total = b.receivers || 1;
          const prevDay = i ? day(items[i - 1].scheduledAt ?? items[i - 1].createdAt) : '';
          const c = clicks[i]?.data;
          return (
            <View key={b.id} style={{ gap: 6 }}>
              {day(when) !== prevDay ? (
                <View style={[styles.chip, { backgroundColor: colors.surface }]}>
                  <Text variant="caption" style={{ color: colors.textMuted, fontWeight: '600' }}>
                    {day(when)}
                  </Text>
                </View>
              ) : null}
              {/* The message that went out, as a sent bubble. */}
              <View style={{ alignSelf: 'flex-end', maxWidth: desktop ? '70%' : '88%', gap: 3 }}>
                <Row gap={5} style={{ alignSelf: 'flex-end', paddingHorizontal: 4 }}>
                  <Megaphone size={12} color={colors.primary} />
                  <Text variant="micro" style={{ color: colors.primaryText, fontWeight: '700', letterSpacing: 0 }} numberOfLines={1}>
                    {b.name}
                  </Text>
                </Row>
                {parsed ? (
                  <View style={[styles.bubble, { backgroundColor: colors.primarySoft }]}>
                    <TemplatePreview
                      template={parsed}
                      bare
                      values={(n) => vals?.[`body:${n}`] || undefined}
                      headerValues={(n) => vals?.[`header:${n}`] || undefined}
                      mediaUri={b.header ?? undefined}
                      meta={
                        <Text variant="micro" style={{ color: colors.textMuted, letterSpacing: 0 }}>
                          {time(when)}
                        </Text>
                      }
                    />
                  </View>
                ) : (
                  <View style={[styles.plain, { backgroundColor: colors.primarySoft }]}>
                    <Text variant="caption">{t('bthread.templateNamed', { name: b.template })}</Text>
                  </View>
                )}
              </View>
              {/* Its numbers, right under the message, as bars. */}
              <View style={[styles.stats, { backgroundColor: colors.surface, borderColor: colors.border, maxWidth: desktop ? 460 : undefined }]}>
                {st === 'ready' || st === 'scheduled' || st === 'cancelled' ? (
                  <Row gap={6}>
                    <CalendarClock size={14} color={colors.textMuted} />
                    <Text variant="caption" tone="muted" style={{ flex: 1 }}>
                      {st === 'scheduled' && b.scheduledAt
                        ? t('bthread.scheduledFor', { when: `${day(b.scheduledAt)}, ${time(b.scheduledAt)}`, count: b.receivers })
                        : st === 'ready'
                          ? t('bthread.notSent', { count: b.receivers })
                          : t('bthread.cancelled')}
                    </Text>
                  </Row>
                ) : s ? (
                  <View style={{ gap: 7 }}>
                    <Row gap={6}>
                      <BarChart3 size={14} color={colors.primary} />
                      <Text variant="caption" style={{ fontWeight: '700', flex: 1 }}>
                        {t('bthread.analytics', { count: b.receivers })}
                      </Text>
                    </Row>
                    <Bar label={t('bthread.sent')} n={s.sent} total={total} color={colors.primary} />
                    <Bar label={t('bthread.delivered')} n={s.delivered} total={total} color={colors.success} />
                    <Bar label={t('bthread.read')} n={s.read} total={total} color={colors.primary} />
                    <Bar label={t('bthread.replied')} n={s.replied} total={total} color={colors.accent} />
                    {c?.tracked ? <Bar label={t('bthread.clicks')} n={c.people} total={total} color={colors.warning} /> : null}
                    <Bar label={t('bthread.failed')} n={s.failed} total={total} color={colors.danger} />
                  </View>
                ) : (
                  <ActivityIndicator color={colors.primary} />
                )}
                <Pressable
                  onPress={() => router.push({ pathname: '/(app)/campaigns/[id]', params: { id: b.id } })}
                  hitSlop={6}
                  style={{ alignSelf: 'flex-start' }}
                >
                  <Text variant="caption" style={{ color: colors.primaryText, fontWeight: '700' }}>
                    {t('bthread.fullReport')} →
                  </Text>
                </Pressable>
              </View>
            </View>
          );
        })}
      </ScrollView>

      {/* Only when you choose to: another template to the same people (now or scheduled), which joins this thread. */}
      <Row gap={8} style={[styles.foot, { backgroundColor: colors.surface, borderTopColor: colors.border }]}>
        <Text variant="caption" tone="muted" style={{ flex: 1 }} numberOfLines={2}>
          {t('bthread.footHint', { count: last.receivers || root.receivers })}
        </Text>
        <Button title={t('bthread.schedule')} variant="secondary" icon={<CalendarClock size={15} color={colors.text} />} onPress={() => setComposer('later')} />
        <Button title={t('bthread.sendTemplate')} icon={<Send size={15} color={colors.onPrimary} />} onPress={() => setComposer('now')} />
      </Row>
      {composer ? (
        <ThreadComposer
          rootId={root.id}
          lastId={last.id}
          rootName={root.name}
          snap={setup.data ?? null}
          audienceLabel={last.audience}
          receivers={last.receivers || root.receivers}
          initialWhen={composer}
          onEditAudience={editAudience}
          onClose={() => setComposer(null)}
        />
      ) : null}
    </View>
  );
}

function Bar({ label, n, total, color }: { label: string; n: number; total: number; color: string }) {
  const { colors } = useTheme();
  const p = total ? Math.min(100, Math.round((n / total) * 100)) : 0;
  return (
    <Row gap={8}>
      <Text variant="micro" tone="muted" style={{ width: 70, letterSpacing: 0 }} numberOfLines={1}>
        {label}
      </Text>
      <View style={[styles.track, { backgroundColor: colors.surfaceAlt }]}>
        <View style={{ width: `${Math.max(p, n ? 2 : 0)}%`, height: '100%', backgroundColor: color, borderRadius: 5 }} />
      </View>
      <Text variant="micro" style={{ width: 82, textAlign: 'right', letterSpacing: 0, fontWeight: '700', color: colors.text }}>
        {n.toLocaleString()}{' '}
        <Text variant="micro" tone="faint" style={{ letterSpacing: 0 }}>
          {p}%
        </Text>
      </Text>
    </Row>
  );
}

/** Who the thread goes to (the segment or conditions it was set to), with Edit. */
function AudiencePanel({
  snap,
  loading,
  fallback,
  open,
  onToggle,
  onEdit,
}: {
  snap: ThreadSnap | null;
  loading: boolean;
  fallback: string;
  open: boolean;
  onToggle: () => void;
  onEdit: () => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const describe = useDescribeConditions();
  const segments = useSegments();
  const f = snap?.filter;
  const kindLabel = !snap
    ? null
    : snap.kind === 'leads'
      ? f?.segment
        ? t('bthread.aud.segment', { name: segments.data?.find((x) => x.id === f.segment)?.name ?? '…' })
        : f?.conditions?.length
          ? t('bthread.aud.conditions')
          : t('camp.allLeads')
      : t(`bthread.aud.${snap.kind}`, { count: snap.kind === 'selected' ? (snap.selectedIds?.length ?? 0) : 0, name: snap.sheet?.fileName ?? '' });
  const conditions = snap?.kind === 'leads' && f?.conditions?.length ? describe(f.conditions) : null;
  return (
    <View style={[styles.aud, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
      <Row gap={8}>
        <Users size={15} color={colors.primary} />
        <Pressable onPress={onToggle} style={{ flex: 1, minWidth: 0 }} accessibilityRole="button">
          <Row gap={6}>
            <Text variant="caption" style={{ fontWeight: '700' }}>
              {t('bthread.audience')}
            </Text>
            <Text variant="caption" tone="muted" numberOfLines={1} style={{ flex: 1 }}>
              {loading ? '…' : (kindLabel ?? fallback)}
            </Text>
            {conditions ? open ? <ChevronUp size={15} color={colors.textMuted} /> : <ChevronDown size={15} color={colors.textMuted} /> : null}
          </Row>
        </Pressable>
        <Pressable onPress={onEdit} hitSlop={6} accessibilityRole="button">
          <Row gap={4}>
            <Pencil size={13} color={colors.primary} />
            <Text variant="caption" style={{ color: colors.primaryText, fontWeight: '700' }}>
              {t('bthread.editAudience')}
            </Text>
          </Row>
        </Pressable>
      </Row>
      {conditions && open ? (
        <Row gap={6} style={{ paddingTop: 6, alignItems: 'flex-start' }}>
          <Filter size={13} color={colors.textMuted} style={{ marginTop: 2 }} />
          <Text variant="caption" tone="muted" style={{ flex: 1 }}>
            {conditions}
          </Text>
        </Row>
      ) : null}
      {!snap && !loading ? (
        <Text variant="micro" tone="faint" style={{ paddingTop: 4, letterSpacing: 0 }}>
          {t('bthread.aud.unknown', { label: fallback })}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  head: { alignItems: 'center', paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  chip: { alignSelf: 'center', paddingHorizontal: 12, paddingVertical: 5, borderRadius: 8, marginVertical: 6 },
  plain: { padding: 10, borderRadius: 10 },
  bubble: { borderRadius: 8, borderTopRightRadius: 2, padding: 3, overflow: 'hidden' },
  stats: { alignSelf: 'flex-end', width: '100%', borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, padding: 10, gap: 8, marginTop: 2, marginBottom: 10 },
  track: { flex: 1, height: 10, borderRadius: 5, overflow: 'hidden' },
  aud: { paddingHorizontal: 14, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  foot: { alignItems: 'center', paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 11, borderBottomWidth: StyleSheet.hairlineWidth },
});

/** The inbox's Broadcasts view: one row per broadcast thread, latest activity first. */
export function BroadcastList({ selected, onOpen, query }: { selected?: string | null; onOpen: (id: string) => void; query?: string }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { channelId } = useWhatsAppConfig();
  const list = useQuery({ queryKey: broadcastKeys.list(channelId), queryFn: () => listBroadcasts(channelId!), enabled: !!channelId, staleTime: 30_000 });
  const all = list.data ?? [];
  const ids = new Set(all.map((b) => b.id));
  // A follow-up shows inside its thread; a thread whose first broadcast is gone shows on its own.
  const every = all
    .filter((b) => !b.thread || !ids.has(b.thread))
    .map((b) => {
      const items = threadOf(all, b.id);
      const last = items[items.length - 1] ?? b;
      return { b, last, n: items.length, at: Math.max(...items.map((x) => x.scheduledAt ?? x.triggeredAt ?? x.createdAt)) };
    })
    .sort((x, y) => y.at - x.at);
  // The inbox's search box: a broadcast shows when every typed word is in its name, its message
  // template's name, who it went to, or the same of a follow-up in its thread.
  const words = (query ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  const roots = words.length ? every.filter(({ b }) => matchesBroadcast(threadOf(all, b.id), words)) : every;
  if (list.isLoading) return <ActivityIndicator color={colors.primary} style={{ padding: 24 }} />;
  if (!roots.length)
    return (
      <Text tone="muted" center style={{ padding: 24 }}>
        {every.length ? t('bthread.noMatch', { defaultValue: 'No broadcasts match "{{query}}". Try another name.', query: (query ?? '').trim() }) : t('bthread.none')}
      </Text>
    );
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 120 }}>
      {roots.map(({ b, last, n, at }) => {
        const st = broadcastListState(last);
        const on = selected === b.id;
        return (
          <Pressable
            key={b.id}
            onPress={() => onOpen(b.id)}
            style={(s) => [
              styles.row,
              {
                borderBottomColor: colors.border,
                backgroundColor: on ? colors.primarySoft : (s as { hovered?: boolean }).hovered ? colors.surfaceAlt : 'transparent',
              },
            ]}
          >
            <View style={[styles.avatar, { backgroundColor: colors.primarySoft }]}>
              <Megaphone size={18} color={colors.primary} />
            </View>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <Row gap={6}>
                <Text variant="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>
                  {b.name}
                </Text>
                <Text variant="micro" tone="faint" style={{ letterSpacing: 0 }}>
                  {day(at)}
                </Text>
              </Row>
              <Text variant="caption" tone="muted" numberOfLines={1}>
                {[
                  last.template,
                  t('bthread.people', { count: b.receivers }),
                  n > 1 ? t('bthread.messages', { count: n }) : '',
                  st !== 'completed' && st !== 'sending' ? t(`camp.state.${st}`, { defaultValue: st }) : '',
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            </View>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}
