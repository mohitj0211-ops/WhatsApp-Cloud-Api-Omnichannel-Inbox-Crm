import { useQuery } from '@tanstack/react-query';
import { View } from 'react-native';

import { Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { CalendarClock, CircleCheck, Download, Plug, Send, ShoppingBag, UserPlus, Users, Video, Wallet } from 'lucide-react-native';
import { TM, TmLoading as Loading, TmStat } from './tm';
import { tmEvents, tmKeys, tmTrend } from '@/services/tagmango';
import { TM_EVENT_LABEL, type TmStatus } from '@/services/tagmango';
import { ago, money, Section, useTmChannel } from './ui';

export function Overview({ status, go }: { status: TmStatus; go: (tab: string) => void }) {
  const channelId = useTmChannel();
  const ev = useQuery({ queryKey: tmKeys.events(channelId), queryFn: () => tmEvents(channelId!), enabled: !!channelId, refetchInterval: 15000 });
  const c = status.counts;
  const { colors } = useTheme();
  const tr = useQuery({ queryKey: tmKeys.trend(channelId), queryFn: () => tmTrend(channelId!), enabled: !!channelId, refetchInterval: 60000 });
  const cur = Object.entries(status.revenue).sort((a, b) => (a[0] === 'INR' ? -1 : b[0] === 'INR' ? 1 : b[1] - a[1]));
  const revenue = cur.length ? money(cur[0][1], cur[0][0]) : '—';
  const revenueSub = cur.length > 1 ? `also ${cur.slice(1).map(([k, n]) => money(n, k)).join(' · ')}` : undefined;
  const days = tr.data?.days ?? [];
  const peak = Math.max(1, ...days.map((d) => d.customers + d.leads));
  const sum = (k: 'customers' | 'leads') => days.reduce((n, d) => n + d[k], 0);
  const feed = (e: { type: string; name?: string; info?: string }) => {
    if (e.type === 'backfill') return { icon: Download, color: TM.blue, title: 'Existing customers loaded', sub: e.info };
    if (e.type === 'connected') return { icon: Plug, color: TM.green, title: 'TagMango connected', sub: e.info?.replace('hooks', 'live updates') };
    const t = TM_EVENT_LABEL[e.type] ?? e.type;
    const icon = e.type.startsWith('webinar') ? Video : e.type.startsWith('order') ? ShoppingBag : e.type.startsWith('user') || e.type.startsWith('lead') ? UserPlus : CircleCheck;
    return { icon, color: e.type.startsWith('webinar') ? TM.violet : e.type.startsWith('order') ? TM.green : TM.orange, title: e.name ? `${e.name} · ${t.toLowerCase()}` : t, sub: e.info };
  };
  const tiles: { v: string; l: string; tab?: string; color: string; ic: typeof Users; sub?: string }[] = [
    { v: String(c.people), l: 'People', ic: Users, tab: 'people', color: TM.orange }, { v: String(c.customers), l: 'Customers', ic: ShoppingBag, tab: 'people', color: TM.green }, { v: String(c.leads), l: 'Leads', ic: UserPlus, tab: 'people', color: TM.amber },
    { v: revenue, sub: revenueSub, l: 'Revenue seen live', ic: Wallet, color: TM.blue }, { v: String(c.upcoming), l: 'Upcoming Zoom sessions', ic: CalendarClock, tab: 'webinars', color: TM.violet }, { v: String(c.sentToday), l: 'Messages sent today', ic: Send, tab: 'automations', color: TM.red },
  ];
  return (
    <View style={{ gap: 16 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {tiles.map((t) => <TmStat key={t.l} label={t.l} value={t.v} sub={t.sub} color={t.color} icon={<t.ic size={18} color={t.color} />} onPress={t.tab ? () => go(t.tab!) : undefined} />)}
      </View>
      {c.failed || c.queued ? <Text variant="caption" tone={c.failed ? 'danger' : 'muted'}>{c.queued} message(s) waiting{c.failed ? ` · ${c.failed} failed (see Automations)` : ''}</Text> : null}
      <Section title="New people, last 30 days" right={<Text variant="caption" tone="muted">{sum('customers').toLocaleString()} customers · {sum('leads').toLocaleString()} leads</Text>}>
        <View style={{ padding: 16, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, gap: 8 }}>
          {tr.isLoading ? <Loading rows={2} /> : (
            <>
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 3, height: 110 }}>
                {days.map((d) => {
                  const h = ((d.customers + d.leads) / peak) * 100;
                  return (
                    <View key={d.d} accessibilityLabel={`${d.d}: ${d.customers} customers, ${d.leads} leads`} style={{ flex: 1, height: `${Math.max(h, 2)}%`, borderRadius: 3, overflow: 'hidden', backgroundColor: colors.surfaceAlt, justifyContent: 'flex-end' }}>
                      <View style={{ height: `${d.customers + d.leads ? (d.leads / (d.customers + d.leads)) * 100 : 0}%`, backgroundColor: TM.amber }} />
                      <View style={{ height: `${d.customers + d.leads ? (d.customers / (d.customers + d.leads)) * 100 : 0}%`, backgroundColor: TM.green }} />
                    </View>
                  );
                })}
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                <Text variant="micro" tone="faint">{days[0]?.d}</Text>
                <View style={{ flexDirection: 'row', gap: 12 }}>
                  <Text variant="micro" style={{ color: TM.green }}>● Customers</Text>
                  <Text variant="micro" style={{ color: TM.amber }}>● Leads</Text>
                </View>
                <Text variant="micro" tone="faint">{days[days.length - 1]?.d}</Text>
              </View>
            </>
          )}
        </View>
      </Section>
      <Section title="Live from TagMango" right={<Text variant="caption" tone="muted">last event {ago(status.lastEvent)} · {status.events24h} in 24 h</Text>}>
        {ev.isLoading ? <Loading rows={4} /> : (ev.data?.rows ?? []).length === 0 ? (
          <Text tone="muted">Nothing has arrived yet. New signups, purchases and Zoom registrations show here the moment TagMango reports them. To bring in existing customers, open Settings.</Text>
        ) : (
          <View style={{ borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, overflow: 'hidden' }}>
            {(ev.data?.rows ?? []).slice(0, 25).map((e, i) => {
              const f = feed(e);
              return (
                <View key={i} style={{ flexDirection: 'row', gap: 12, padding: 12, alignItems: 'center', borderTopWidth: i ? 1 : 0, borderColor: colors.border }}>
                  <View style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: f.color + '1F', alignItems: 'center', justifyContent: 'center' }}><f.icon size={16} color={f.color} /></View>
                  <View style={{ flex: 1 }}>
                    <Text weight="600" numberOfLines={1}>{f.title}</Text>
                    {f.sub ? <Text variant="caption" tone="muted" numberOfLines={1}>{f.sub}</Text> : null}
                  </View>
                  <Text variant="caption" tone="faint">{ago(e.t)}</Text>
                </View>
              );
            })}
          </View>
        )}
      </Section>
    </View>
  );
}
