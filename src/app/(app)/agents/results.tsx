/** Results: how your AI agents and bots are doing (conversations, leads, bookings, hand-overs, goals), per agent and per bot. */
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Screen, Skeleton, Text } from '@/components/ui';
import { getResults, type ResultRow } from '@/services/agents';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';

const fmt = (n: number | null | undefined) => (n == null ? '–' : n.toLocaleString('en-IN'));
const pct = (n: number | null | undefined) => (n == null ? '–' : `${n}%`);
const day = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString([], { day: 'numeric', month: 'short' });

export default function ResultsScreen() {
  const { colors } = useTheme();
  const { channelId, channelName } = useWhatsAppConfig();
  const [days, setDays] = useState(30);
  const [show, setShow] = useState<'conversations' | 'leads' | 'handovers' | 'goals'>('conversations');
  const q = useQuery({ queryKey: ['results', channelId, days], queryFn: () => getResults(channelId!, days), enabled: !!channelId });
  const r = q.data;
  const peak = Math.max(1, ...(r?.daily ?? []).map((d) => d[show]));
  const hasBookings = r?.total.bookings != null;

  const table = (title: string, rows: ResultRow[], kind: 'agent' | 'bot') => (
    <ScrollView horizontal>
      <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface, minWidth: 760 }]}>
        <Text variant="h3">{title}</Text>
        <View style={[styles.tr, { borderBottomColor: colors.border }]}>
          {[kind === 'agent' ? 'AI agent' : 'Bot', 'Chats', 'Leads', ...(kind === 'agent' && hasBookings ? ['Bookings'] : []), 'To your team', 'Handled alone', ...(kind === 'agent' ? ['AI replies'] : []), 'Reached a goal'].map((h, i) => (
            <Text key={h} variant="caption" weight="700" tone="muted" style={i ? styles.num : styles.name}>{h}</Text>
          ))}
        </View>
        {rows.map((x) => (
          <Pressable key={x.id} onPress={() => router.push(kind === 'agent' ? { pathname: '/(app)/agents/[id]', params: { id: x.id } } : x.id === '_deleted' ? '/(app)/bots/runs' : `/(app)/bots/${x.id}`)} style={[styles.tr, { borderBottomColor: colors.border }]}>
            <View style={styles.name}>
              <Text variant="body" numberOfLines={1}>{x.name}</Text>
              {x.topQuestions.length ? <Text variant="micro" tone="muted" numberOfLines={1}>Asked most: “{x.topQuestions[0].question}”{x.topQuestions[0].count > 1 ? ` (${x.topQuestions[0].count})` : ''}</Text> : null}
              {kind === 'agent' && x.unanswered ? <Text variant="micro" tone="warning">{x.unanswered} question{x.unanswered === 1 ? '' : 's'} it couldn’t answer</Text> : null}
            </View>
            <Text style={styles.num}>{fmt(x.conversations)}</Text>
            <Text style={styles.num}>{fmt(x.leads)}</Text>
            {kind === 'agent' && hasBookings ? <Text style={styles.num}>{fmt(x.bookings)}</Text> : null}
            <Text style={styles.num}>{fmt(x.handovers)}</Text>
            <Text style={styles.num}>{pct(x.handledAlonePct)}</Text>
            {kind === 'agent' ? <Text style={styles.num}>{fmt(x.aiReplies)}</Text> : null}
            <Text style={styles.num}>{x.goals ? `${fmt(x.goals)} (${pct(x.conversionPct)})` : '–'}</Text>
          </Pressable>
        ))}
        {!rows.length ? <Text tone="muted" style={{ padding: 10 }}>{kind === 'agent' ? 'No AI agents yet.' : 'No bot conversations in this period.'}</Text> : null}
      </View>
    </ScrollView>
  );

  const tops = [...(r?.agents ?? []), ...(r?.bots ?? [])].flatMap((x) => x.topQuestions).sort((a, b) => b.count - a.count).slice(0, 5);

  return (
    <Screen title="Results" subtitle={channelName ? `How your AI agents and bots are doing on ${channelName}` : 'How your AI agents and bots are doing'} back scroll maxWidth={1000} onRefresh={() => q.refetch()}>
      <View style={{ gap: 14 }}>
        <View style={styles.wrap}>
          {[7, 30, 90].map((d) => (
            <Pressable key={d} onPress={() => setDays(d)} style={[styles.chip, { borderColor: days === d ? colors.primary : colors.border, backgroundColor: days === d ? colors.primarySoft : colors.surface }]}>
              <Text variant="caption" weight="700" style={{ color: days === d ? colors.primaryText : colors.textMuted }}>{`Last ${d} days`}</Text>
            </Pressable>
          ))}
        </View>
        {!channelId ? <Text tone="muted">Connect your WhatsApp number first.</Text> : null}
        {q.isLoading ? <Skeleton h={120} /> : null}
        {q.isError ? <Text tone="danger">{(q.error as Error).message}</Text> : null}
        {r ? (
          <>
            <View style={styles.wrap}>
              {([
                ['Conversations (AI agents and bots)', fmt(r.total.conversations)],
                ['Leads collected', fmt(r.total.leads)],
                ...(hasBookings ? [['Bookings', fmt(r.total.bookings)] as const] : []),
                ['Handed to your team', fmt(r.total.handovers)],
                ['Handled without help', pct(r.total.handledAlonePct)],
                ['Reached a goal', fmt(r.total.goals)],
                ['AI replies used', fmt(r.total.aiReplies)],
              ] as const).map(([l, v]) => (
                <View key={l} style={[styles.tile, { borderColor: colors.border, backgroundColor: colors.surface }]}>
                  <Text variant="h2" style={{ fontVariant: ['tabular-nums'] }}>{v}</Text>
                  <Text variant="caption" tone="muted">{l}</Text>
                </View>
              ))}
            </View>
            <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}>
              <View style={styles.wrap}>
                {([['conversations', 'Conversations'], ['leads', 'Leads'], ['handovers', 'To your team'], ['goals', 'Reached a goal']] as const).map(([k, l]) => (
                  <Pressable key={k} onPress={() => setShow(k)} style={[styles.chip, { borderColor: show === k ? colors.primary : colors.border, backgroundColor: show === k ? colors.primarySoft : colors.surface }]}>
                    <Text variant="caption" weight="700" style={{ color: show === k ? colors.primaryText : colors.textMuted }}>{l}</Text>
                  </Pressable>
                ))}
              </View>
              <Text variant="caption" weight="700" tone="muted">Per day</Text>
              <View style={styles.bars}>
                {r.daily.map((d) => (
                  <View key={d.day} style={{ flex: 1, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'flex-end' }} {...({ title: `${day(d.day)}: ${d[show]}` } as object)}>
                    <View style={{ width: '70%', minHeight: 2, height: `${(d[show] / peak) * 100}%`, borderRadius: 3, backgroundColor: d[show] ? colors.primary : colors.border }} />
                  </View>
                ))}
              </View>
              <Text variant="micro" tone="muted">{`${day(r.from)} to ${day(r.to)}`}</Text>
            </View>
            {table('AI agents', r.agents, 'agent')}
            {table('Bots', r.bots, 'bot')}
            {tops.length ? (
              <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}>
                <Text variant="h3">What customers ask most</Text>
                {tops.map((t, i) => (
                  <Text key={i} variant="caption">{`“${t.question}”`}<Text variant="caption" tone="muted">{` · ${t.count} time${t.count === 1 ? '' : 's'}`}</Text></Text>
                ))}
              </View>
            ) : null}
            <Text variant="micro" tone="muted">
              Leads: customers who gave their details. Handled alone: chats that didn’t need your team. Reached a goal: customers tagged with a goal tag like “Hot lead” or “Paid” (for bots, a step marked as a goal). AI replies used count toward your monthly AI replies.
            </Text>
          </>
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  tile: { borderWidth: 1, borderRadius: 14, padding: 14, flexGrow: 1, flexBasis: 150, gap: 2 },
  card: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 8 },
  bars: { flexDirection: 'row', height: 120, gap: 2, alignItems: 'flex-end' },
  tr: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  name: { flex: 1, minWidth: 200 },
  num: { width: 90, textAlign: 'right', fontVariant: ['tabular-nums'] },
});
