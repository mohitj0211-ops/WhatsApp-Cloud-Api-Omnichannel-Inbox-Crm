/**
 * A broadcast shown as a chat in the inbox: the message that went out (as a sent bubble), its
 * numbers right under it (sent, delivered, read, replied, failed, link clicks), and any follow-up
 * broadcasts sent to the same people from this thread, in order. Sending another template is
 * there at the bottom, only when you choose it.
 */
import { useQueries, useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { ArrowLeft, BarChart3, Megaphone, MousePointerClick, Send, X } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { broadcastKeys } from '@/components/campaigns/Broadcast';
import { Button, Row, Text } from '@/components/ui';
import { TemplatePreview } from '@/components/whatsapp/TemplatePreview';
import { useTemplates } from '@/hooks/queries';
import { useDesktop } from '@/hooks/useDesktop';
import { broadcastListState, copyIdOf, getBroadcast, listBroadcasts, type Broadcast } from '@/services/broadcasts';
import { parseTemplateForSend } from '@/services/crm/whatsapp';
import { clicksFor } from '@/services/links';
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
  const wall = scheme === 'dark' ? '#0B141A' : '#EFE7DE';

  if (list.isLoading || !channelId) return <ActivityIndicator color={colors.primary} style={{ padding: 32 }} />;
  if (!root)
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <Text tone="muted">{t('bthread.notFound')}</Text>
      </View>
    );

  const sendAnother = () => router.push({ pathname: '/(app)/campaigns/new', params: { draft: copyIdOf(root.id), copy: '1', thread: root.id } });

  return (
    <View style={{ flex: 1, backgroundColor: wall }}>
      <Row gap={10} style={[styles.head, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        {!desktop ? (
          <Pressable
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/(app)/(tabs)/inbox'))}
            hitSlop={10}
            accessibilityLabel={t('common.back')}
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
          const pct = (n: number) => `${Math.round((n / total) * 100)}%`;
          const prevDay = i ? day(items[i - 1].scheduledAt ?? items[i - 1].createdAt) : '';
          const c = clicks[i]?.data;
          return (
            <View key={b.id} style={{ gap: 6 }}>
              {day(when) !== prevDay ? (
                <View style={[styles.chip, { backgroundColor: scheme === 'dark' ? '#182229' : '#FFFFFF' }]}>
                  <Text variant="caption" style={{ color: scheme === 'dark' ? '#8696A0' : '#54656F', fontWeight: '600' }}>
                    {day(when)}
                  </Text>
                </View>
              ) : null}
              {/* The message that went out, as a sent bubble. */}
              <View style={{ alignSelf: 'flex-end', maxWidth: desktop ? '70%' : '88%', gap: 3 }}>
                <Row gap={5} style={{ alignSelf: 'flex-end', paddingHorizontal: 4 }}>
                  <Megaphone size={12} color={colors.primary} />
                  <Text variant="micro" style={{ color: colors.primary, fontWeight: '700', letterSpacing: 0 }} numberOfLines={1}>
                    {b.name}
                  </Text>
                </Row>
                {parsed ? (
                  <View style={[styles.bubble, { backgroundColor: scheme === 'dark' ? '#005C4B' : '#D9FDD3' }]}>
                    <TemplatePreview
                      template={parsed}
                      bare
                      values={(n) => vals?.[`body:${n}`] || undefined}
                      headerValues={(n) => vals?.[`header:${n}`] || undefined}
                      mediaUri={b.header ?? undefined}
                      meta={
                        <Text variant="micro" style={{ color: scheme === 'dark' ? '#8696A0' : '#667781', letterSpacing: 0 }}>
                          {time(when)}
                        </Text>
                      }
                    />
                  </View>
                ) : (
                  <View style={[styles.plain, { backgroundColor: scheme === 'dark' ? '#005C4B' : '#D9FDD3' }]}>
                    <Text variant="caption">{t('bthread.templateNamed', { name: b.template })}</Text>
                  </View>
                )}
              </View>
              {/* Its numbers, right under it. */}
              <View style={[styles.stats, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                {st === 'ready' || st === 'scheduled' || st === 'cancelled' ? (
                  <Text variant="caption" tone="muted">
                    {st === 'scheduled' && b.scheduledAt
                      ? t('bthread.scheduledFor', { when: `${day(b.scheduledAt)}, ${time(b.scheduledAt)}`, count: b.receivers })
                      : st === 'ready'
                        ? t('bthread.notSent', { count: b.receivers })
                        : t('bthread.cancelled')}
                  </Text>
                ) : s ? (
                  <Row gap={6} style={{ flexWrap: 'wrap' }}>
                    <Stat label={t('bthread.sent')} n={s.sent} sub={pct(s.sent)} color={colors.primary} />
                    <Stat label={t('bthread.delivered')} n={s.delivered} sub={pct(s.delivered)} color="#0E9F6E" />
                    <Stat label={t('bthread.read')} n={s.read} sub={pct(s.read)} color="#027EB5" />
                    <Stat label={t('bthread.replied')} n={s.replied} sub={pct(s.replied)} color="#7C3AED" />
                    <Stat label={t('bthread.failed')} n={s.failed} sub={pct(s.failed)} color={colors.danger} />
                    {c?.tracked ? (
                      <Stat
                        label={t('bthread.clicks')}
                        n={c.people}
                        sub={pct(c.people)}
                        color="#D97706"
                        icon={<MousePointerClick size={11} color="#D97706" />}
                      />
                    ) : null}
                  </Row>
                ) : (
                  <ActivityIndicator color={colors.primary} />
                )}
                <Pressable onPress={() => router.push({ pathname: '/(app)/campaigns/[id]', params: { id: b.id } })} hitSlop={6}>
                  <Row gap={5}>
                    <BarChart3 size={13} color={colors.primary} />
                    <Text variant="caption" style={{ color: colors.primary, fontWeight: '700' }}>
                      {t('bthread.fullReport')}
                    </Text>
                  </Row>
                </Pressable>
              </View>
            </View>
          );
        })}
      </ScrollView>

      {/* Only when you choose to: another template to the same people, which joins this thread. */}
      <Row gap={10} style={[styles.foot, { backgroundColor: colors.surface, borderTopColor: colors.border }]}>
        <Text variant="caption" tone="muted" style={{ flex: 1 }} numberOfLines={2}>
          {t('bthread.footHint', { count: root.receivers })}
        </Text>
        <Button title={t('bthread.sendAnother')} icon={<Send size={15} color="#fff" />} onPress={sendAnother} />
      </Row>
    </View>
  );
}

function Stat({ label, n, sub, color, icon }: { label: string; n: number; sub: string; color: string; icon?: React.ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.stat, { backgroundColor: colors.surfaceAlt }]}>
      <Row gap={4}>
        {icon}
        <Text style={{ fontSize: 15, fontWeight: '800', color }}>{n.toLocaleString()}</Text>
        <Text variant="micro" tone="faint" style={{ letterSpacing: 0 }}>
          {sub}
        </Text>
      </Row>
      <Text variant="micro" tone="muted" style={{ letterSpacing: 0 }}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  head: { alignItems: 'center', paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  chip: { alignSelf: 'center', paddingHorizontal: 12, paddingVertical: 5, borderRadius: 8, marginVertical: 6 },
  plain: { padding: 10, borderRadius: 10 },
  bubble: { borderRadius: 8, borderTopRightRadius: 2, padding: 3, overflow: 'hidden' },
  stats: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: 560,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 12,
    padding: 10,
    gap: 8,
    marginTop: 2,
    marginBottom: 8,
  },
  stat: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, minWidth: 78 },
  foot: { alignItems: 'center', paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 11, borderBottomWidth: StyleSheet.hairlineWidth },
});

/** The inbox's Broadcasts view: one row per broadcast thread, latest activity first. */
export function BroadcastList({ selected, onOpen }: { selected?: string | null; onOpen: (id: string) => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { channelId } = useWhatsAppConfig();
  const list = useQuery({ queryKey: broadcastKeys.list(channelId), queryFn: () => listBroadcasts(channelId!), enabled: !!channelId, staleTime: 30_000 });
  const all = list.data ?? [];
  const ids = new Set(all.map((b) => b.id));
  // A follow-up shows inside its thread; a thread whose first broadcast is gone shows on its own.
  const roots = all
    .filter((b) => !b.thread || !ids.has(b.thread))
    .map((b) => {
      const items = threadOf(all, b.id);
      const last = items[items.length - 1] ?? b;
      return { b, last, n: items.length, at: Math.max(...items.map((x) => x.scheduledAt ?? x.triggeredAt ?? x.createdAt)) };
    })
    .sort((x, y) => y.at - x.at);
  if (list.isLoading) return <ActivityIndicator color={colors.primary} style={{ padding: 24 }} />;
  if (!roots.length)
    return (
      <Text tone="muted" center style={{ padding: 24 }}>
        {t('bthread.none')}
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
