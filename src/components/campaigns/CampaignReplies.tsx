/**
 * "Who replied" for a campaign: each person who wrote back after it went out (until
 * the next campaign, at most 48 hours), with what they said. Tapping a reply opens
 * that chat.
 */
import { ListSkeleton } from '@/components/ListSkeleton';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { MessageCircleReply, MousePointerClick } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { Row, Text } from '@/components/ui';
import { formatPhone } from '@/lib/phone';
import { findLeadByPhone } from '@/services/crm/leads';
import { repliesBetween, type CampaignReply } from '@/services/legacy';
import { useTheme } from '@/theme/ThemeProvider';

const WINDOW = 48 * 3600_000;

export function CampaignReplies({ channelId, from, until }: { channelId: string; from: number; until?: number | null }) {
  const { t } = useTranslation();
  const { colors, radius } = useTheme();
  const to = Math.min(until && until > from ? until : from + WINDOW, from + WINDOW);
  const q = useQuery({
    queryKey: ['campaign-replies', channelId, from, to],
    queryFn: async () => {
      const r = await repliesBetween(channelId, from, to);
      // Each person once: their replies in order, newest last.
      const byNum = new Map<string, CampaignReply[]>();
      for (const x of r.replies) byNum.set(x.n, [...(byNum.get(x.n) ?? []), x]);
      const people = [...byNum.entries()].slice(0, 100);
      // Names from contacts, a few at a time.
      const names = new Map<string, { name: string; id: string } | null>();
      for (let i = 0; i < people.length; i += 6) {
        await Promise.all(
          people.slice(i, i + 6).map(async ([n]) => {
            const l = await findLeadByPhone(n).catch(() => null);
            names.set(n, l ? { name: l.name, id: l.id } : null);
          }),
        );
      }
      return { since: r.since, total: byNum.size, people: people.map(([n, list]) => ({ n, list, who: names.get(n) ?? null })) };
    },
    staleTime: 60_000,
  });

  const since = q.data?.since;
  const beforeTracking = since ? from < since : true;
  return (
    <View style={{ gap: 6, paddingTop: 4 }}>
      <Text variant="micro" tone="faint">
        {t('replies.title')}
        {q.data?.total ? ` · ${q.data.total}` : ''}
      </Text>
      {q.isLoading ? <ListSkeleton rows={3} /> : null}
      {q.error ? (
        <Text variant="caption" tone="danger">
          {(q.error as Error).message}
        </Text>
      ) : null}
      {q.data && !q.data.people.length ? (
        <Text variant="caption" tone="muted">
          {!since
            ? t('replies.startedNow')
            : beforeTracking
              ? t('replies.before', { when: new Date(since).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) })
              : t('replies.none')}
        </Text>
      ) : null}
      {q.data?.people.map((p) => {
        const last = p.list[p.list.length - 1];
        return (
          <Pressable
            key={p.n}
            onPress={() => (p.who ? router.push({ pathname: '/(app)/chat/[id]', params: { id: p.who.id } }) : undefined)}
            disabled={!p.who}
            style={({ pressed }) => [styles.row, { borderRadius: radius.sm, backgroundColor: pressed ? colors.surfaceAlt : colors.surfaceAlt + '80' }]}
          >
            <Row gap={8} style={{ justifyContent: 'space-between' }}>
              <Text variant="caption" style={{ fontWeight: '700', flex: 1 }} numberOfLines={1}>
                {p.who?.name || formatPhone(p.n)}
                {p.who ? <Text variant="caption" tone="faint">{`  ${formatPhone(p.n)}`}</Text> : null}
              </Text>
              <Text variant="micro" tone="faint" style={{ letterSpacing: 0 }}>
                {new Date(last.t).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
              </Text>
            </Row>
            {p.list.slice(-3).map((m, i) => (
              <Row key={i} gap={6} style={{ alignItems: 'flex-start' }}>
                {m.k === 'button' || m.k === 'list' ? (
                  <MousePointerClick size={13} color={colors.primaryText} style={{ marginTop: 2 }} />
                ) : (
                  <MessageCircleReply size={13} color={colors.textMuted} style={{ marginTop: 2 }} />
                )}
                <Text variant="caption" style={{ flex: 1 }} numberOfLines={3}>
                  {m.x}
                </Text>
              </Row>
            ))}
          </Pressable>
        );
      })}
      {q.data && q.data.total > q.data.people.length ? (
        <Text variant="caption" tone="muted">
          {t('replies.more', { count: q.data.total - q.data.people.length })}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { padding: 8, gap: 4 },
});
