/** Bot numbers: how many people each bot talked to, messages sent, finished runs and goals reached. */
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Screen, Skeleton, Text } from '@/components/ui';
import { useDesktop } from '@/hooks/useDesktop';
import { getBotUsage } from '@/services/bots';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';

const fmt = (n: number) => n.toLocaleString('en-IN');

export default function BotUsageScreen() {
  const { colors } = useTheme();
  const desktop = useDesktop();
  const { channelId, channelName } = useWhatsAppConfig();
  const [days, setDays] = useState(30);
  const q = useQuery({ queryKey: ['bots', 'usage', channelId, days], queryFn: () => getBotUsage(channelId!, days), enabled: !!channelId });
  const u = q.data;
  const bots = [...(u?.bots ?? [])].sort((a, b) => b.runs - a.runs);
  const daily = (() => {
    const m = new Map<string, number>();
    for (const b of u?.bots ?? []) for (const d of b.daily) m.set(d.day, (m.get(d.day) ?? 0) + d.runs);
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  })();
  const peak = Math.max(1, ...daily.map(([, v]) => v));

  return (
    <Screen title="Bot numbers" subtitle={channelName ? `How your bots are doing on ${channelName}` : 'How your bots are doing'} hero back={false} scroll maxWidth={1000} onRefresh={() => q.refetch()}
      actions={[{ label: 'All bots', icon: <ChevronLeft size={18} color={desktop ? colors.text : colors.onHero} />, onPress: () => router.push('/(app)/bots') }]}>
      <View style={{ gap: 14, padding: 16 }}>
        <View style={styles.wrap}>
          {[7, 30, 90].map((d) => (
            <Pressable key={d} onPress={() => setDays(d)} style={[styles.chip, { borderColor: days === d ? colors.primary : colors.border, backgroundColor: days === d ? colors.primarySoft : colors.surface }]}>
              <Text variant="caption" weight="700" style={{ color: days === d ? colors.primaryText : colors.textMuted }}>{`Last ${d} days`}</Text>
            </Pressable>
          ))}
        </View>
        {q.isLoading ? <Skeleton h={120} /> : null}
        {u ? (
          <>
            <View style={styles.wrap}>
              {([['Conversations started', u.total.runs], ['Messages the bots sent', u.total.sent], ['Conversations finished', u.total.finished], ['Goals reached', u.total.goals]] as const).map(([l, v]) => (
                <View key={l} style={[styles.tile, { borderColor: colors.border, backgroundColor: colors.surface }]}>
                  <Text variant="h2" style={{ fontVariant: ['tabular-nums'] }}>{fmt(v)}</Text>
                  <Text variant="caption" tone="muted">{`${l} · last ${days} days`}</Text>
                </View>
              ))}
            </View>
            <Text variant="micro" tone="muted">{`These numbers cover the last ${days} days. The bot cards on the Bots page count every conversation since the bot was made (or since its numbers were reset), so they can be higher.`}</Text>
            {daily.length ? (
              <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}>
                <Text variant="caption" weight="700" tone="muted">Conversations per day</Text>
                <View style={styles.bars}>
                  {daily.map(([day, v]) => (
                    <View key={day} style={{ flex: 1, alignSelf: 'stretch', alignItems: 'center', justifyContent: 'flex-end' }} {...({ title: `${day}: ${v}` } as object)}>
                      <View style={{ width: '70%', minHeight: 2, height: `${(v / peak) * 100}%`, borderRadius: 3, backgroundColor: colors.primary }} />
                    </View>
                  ))}
                </View>
                <Text variant="micro" tone="muted">{(() => { const f = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString([], { day: 'numeric', month: 'short' }); const a0 = daily[0][0], b0 = daily[daily.length - 1][0]; return a0 === b0 ? `On ${f(a0)}` : `${f(a0)} to ${f(b0)}`; })()}</Text>
              </View>
            ) : null}
            <ScrollView horizontal>
              <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface, minWidth: 640 }]}>
                <View style={[styles.tr, { borderBottomColor: colors.border }]}>
                  {['Bot', 'People', 'Sent', 'Finished', 'Goals', 'Goal rate'].map((h, i) => <Text key={h} variant="caption" weight="700" tone="muted" style={i ? styles.num : styles.name}>{h}</Text>)}
                </View>
                {bots.map((b) => (
                  <Pressable key={b.id} onPress={() => router.push(b.id === '_deleted' ? '/(app)/bots/runs' : `/(app)/bots/${b.id}`)} style={[styles.tr, { borderBottomColor: colors.border }]}>
                    <Text variant="body" numberOfLines={1} style={styles.name}>{b.name}</Text>
                    {[b.runs, b.sent, b.finished, b.goals].map((v, i) => <Text key={i} style={styles.num}>{fmt(v)}</Text>)}
                    <Text style={styles.num}>{b.goals ? `${b.conversion}%` : '–'}</Text>
                  </Pressable>
                ))}
                {!bots.length ? <Text tone="muted" style={{ padding: 10 }}>No bot conversations in this period.</Text> : null}
              </View>
            </ScrollView>
            <Text variant="micro" tone="muted">{`Goals count when someone reaches a step marked as a goal (open a step and choose “Count reaching this step as a goal”). ${u.emailsToday ? `${u.emailsToday} bot emails sent today.` : ''}`}</Text>
          </>
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  tile: { borderWidth: 1, borderRadius: 14, padding: 14, flexGrow: 1, flexBasis: 180, gap: 2 },
  card: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 8 },
  bars: { flexDirection: 'row', height: 120, gap: 2, alignItems: 'flex-end' },
  tr: { flexDirection: 'row', alignItems: 'center', paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  name: { flex: 1, minWidth: 200 },
  num: { width: 86, textAlign: 'right', fontVariant: ['tabular-nums'] },
});

/** Any error on this screen shows "Something went wrong / Try again" here, and the rest of the app keeps working. */
export { ScreenErrorBoundary as ErrorBoundary } from '@/components/ScreenErrorBoundary';
