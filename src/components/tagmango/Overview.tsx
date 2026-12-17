import { useQuery } from '@tanstack/react-query';
import { View } from 'react-native';

import { Card, Loading, Text } from '@/components/ui';
import { CalendarClock, Send, ShoppingBag, UserPlus, Users, Wallet } from 'lucide-react-native';
import { TM, TmStat } from './tm';
import { tmEvents, tmKeys } from '@/services/tagmango';
import { TM_EVENT_LABEL, type TmStatus } from '@/services/tagmango';
import { ago, money, Section, useTmChannel } from './ui';

export function Overview({ status, go }: { status: TmStatus; go: (tab: string) => void }) {
  const channelId = useTmChannel();
  const ev = useQuery({ queryKey: tmKeys.events(channelId), queryFn: () => tmEvents(channelId!), enabled: !!channelId, refetchInterval: 15000 });
  const c = status.counts;
  const revenue = Object.entries(status.revenue).map(([cur, n]) => money(n, cur)).join(' + ') || '—';
  const tiles: { v: string; l: string; tab?: string; color: string; ic: typeof Users }[] = [
    { v: String(c.people), l: 'People', ic: Users, tab: 'people', color: TM.orange }, { v: String(c.customers), l: 'Customers', ic: ShoppingBag, tab: 'people', color: TM.green }, { v: String(c.leads), l: 'Leads', ic: UserPlus, tab: 'people', color: TM.amber },
    { v: revenue, l: 'Revenue seen live', ic: Wallet, color: TM.blue }, { v: String(c.upcoming), l: 'Upcoming Zoom sessions', ic: CalendarClock, tab: 'webinars', color: TM.violet }, { v: String(c.sentToday), l: 'Messages sent today', ic: Send, tab: 'automations', color: TM.red },
  ];
  return (
    <View style={{ gap: 16 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {tiles.map((t) => <TmStat key={t.l} label={t.l} value={t.v} color={t.color} icon={<t.ic size={18} color={t.color} />} onPress={t.tab ? () => go(t.tab!) : undefined} />)}
      </View>
      {c.failed || c.queued ? <Text variant="caption" tone={c.failed ? 'danger' : 'muted'}>{c.queued} message(s) waiting{c.failed ? ` · ${c.failed} failed (see Automations)` : ''}</Text> : null}
      <Section title="Live from TagMango" right={<Text variant="caption" tone="muted">last event {ago(status.lastEvent)} · {status.events24h} in 24 h</Text>}>
        {ev.isLoading ? <Loading /> : (ev.data?.rows ?? []).length === 0 ? (
          <Card><Text tone="muted">Nothing has arrived yet. New signups, purchases and Zoom registrations show here the moment TagMango reports them. To bring in existing customers, open Settings.</Text></Card>
        ) : (
          <Card padded={false}>
            {(ev.data?.rows ?? []).slice(0, 25).map((e, i) => (
              <View key={i} style={{ flexDirection: 'row', gap: 10, padding: 12, alignItems: 'center' }}>
                <View style={{ flex: 1 }}>
                  <Text weight="600" numberOfLines={1}>{TM_EVENT_LABEL[e.type] ?? e.type}</Text>
                  <Text variant="caption" tone="muted" numberOfLines={1}>{[e.name, e.info].filter(Boolean).join(' · ')}</Text>
                </View>
                <Text variant="caption" tone="faint">{ago(e.t)}</Text>
              </View>
            ))}
          </Card>
        )}
      </Section>
    </View>
  );
}
