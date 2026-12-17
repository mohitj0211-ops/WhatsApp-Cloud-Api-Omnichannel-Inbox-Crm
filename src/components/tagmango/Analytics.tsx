/** Analytics: sign-ups, sales, WhatsApp sent, countries, services and Zoom attendance for a date range. */
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Card, Text } from '@/components/ui';
import { tmAnalytics, tmKeys, type TmAnalytics } from '@/services/tagmango';
import { TM, TmDate, TmLoading as Loading, TmSeg, TmStat } from './tm';
import { money, Section, useTmChannel } from './ui';

const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const todayIso = () => iso(new Date().getTime());
const ago = (n: number) => iso(new Date().getTime() - n * 86400000);

type Metric = 'signups' | 'sales' | 'sent';
const METRICS: { value: Metric; label: string; color: string }[] = [
  { value: 'signups', label: 'Sign-ups', color: TM.blue },
  { value: 'sales', label: 'Sales', color: TM.green },
  { value: 'sent', label: 'WhatsApp sent', color: TM.orange },
];

function Bars({ data, metric }: { data: TmAnalytics['days']; metric: Metric }) {
  const [hi, setHi] = useState<number | null>(null);
  const color = METRICS.find((m) => m.value === metric)!.color;
  const max = Math.max(1, ...data.map((d) => d[metric]));
  const h = hi === null ? null : data[hi];
  return (
    <View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: 150 }}>
        {data.map((d, i) => (
          <Pressable key={d.d} onHoverIn={() => setHi(i)} onHoverOut={() => setHi(null)} onPress={() => setHi(hi === i ? null : i)} style={{ flex: 1, height: '100%', justifyContent: 'flex-end' }}>
            <View style={{ height: Math.max(2, (d[metric] / max) * 140), backgroundColor: color, borderRadius: 3, opacity: hi === null || hi === i ? 1 : 0.35 }} />
          </Pressable>
        ))}
      </View>
      <Text variant="caption" tone="muted" style={{ marginTop: 6 }}>
        {h ? `${h.d}: ${h.signups} sign-ups · ${h.sales} sales · ${h.sent} WhatsApp sent` : `${data[0]?.d ?? ''} to ${data[data.length - 1]?.d ?? ''}. Hover or tap a bar for the numbers.`}
      </Text>
    </View>
  );
}

function Rank({ rows }: { rows: { label: string; value: number; right?: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  if (!rows.length) return <Text tone="muted">Nothing in this range yet.</Text>;
  return (
    <View style={{ gap: 10 }}>
      {rows.map((r) => (
        <View key={r.label} style={{ gap: 4 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
            <Text numberOfLines={1} style={{ flex: 1 }}>{r.label}</Text>
            <Text weight="700">{r.right ?? r.value}</Text>
          </View>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: 'rgba(128,128,128,0.18)' }}>
            <View style={{ height: 6, borderRadius: 3, width: `${Math.max(3, (r.value / max) * 100)}%`, backgroundColor: TM.orange }} />
          </View>
        </View>
      ))}
    </View>
  );
}

const moneyOf = (r: Record<string, number>) => { const e = Object.entries(r); return e.length ? e.map(([c, n]) => money(n, c)).join(' + ') : money(0); };
const countryName = (code: string) => { try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) || code; } catch { return code; } };

export function Analytics() {
  const channelId = useTmChannel();
  const [from, setFrom] = useState(() => ago(29));
  const [to, setTo] = useState(() => todayIso());
  const [metric, setMetric] = useState<Metric>('signups');
  const q = useQuery({ queryKey: [...tmKeys.status(channelId), 'analytics', from, to], queryFn: () => tmAnalytics(channelId!, from, to), enabled: !!channelId });
  const d = q.data;
  const preset = (n: number) => { setFrom(ago(n - 1)); setTo(todayIso()); };
  return (
    <View style={{ gap: 16 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
        <TmSeg value="" options={[{ value: '7', label: '7 days' }, { value: '30', label: '30 days' }, { value: '90', label: '90 days' }]} onChange={(v) => preset(Number(v))} />
        <TmDate label="From" value={from} onChange={setFrom} max={to} />
        <Text tone="muted">to</Text>
        <TmDate label="To" value={to} onChange={setTo} min={from} />
      </View>
      {q.isLoading || !d ? <Loading /> : (
        <>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            <TmStat label="New people" value={String(d.signups)} />
            <TmStat label="Sales" value={String(d.sales)} />
            <TmStat label="Revenue" value={moneyOf(d.revenue)} />
            <TmStat label="WhatsApp sent" value={String(d.messages.sent)} sub={d.messages.failed ? `${d.messages.failed} failed` : undefined} />
            <TmStat label="Delivered" value={String(d.messages.delivered ?? 0)} sub={d.messages.sent ? `${Math.round(((d.messages.delivered ?? 0) / d.messages.sent) * 100)}% of sent` : undefined} />
            <TmStat label="Read" value={String(d.messages.read ?? 0)} sub={d.messages.sent ? `${Math.round(((d.messages.read ?? 0) / d.messages.sent) * 100)}% of sent` : undefined} />
            <TmStat label="Replied" value={String(d.messages.replied ?? 0)} />
            <TmStat label="Zoom attendance" value={`${d.workshops.rate}%`} sub={`${d.workshops.attended} of ${d.workshops.registrations} registered`} />
          </View>
          <Section title="Day by day" right={<TmSeg value={metric} options={METRICS.map((m) => ({ value: m.value, label: m.label }))} onChange={(v) => setMetric(v as Metric)} />}>
            <Bars data={d.days} metric={metric} />
          </Section>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 16 }}>
            <Card style={{ flexGrow: 1, flexBasis: 320, gap: 12 }}>
              <Text weight="700">Where new people come from</Text>
              <Rank rows={d.countries.map((c) => ({ label: countryName(c.code), value: c.n }))} />
            </Card>
            <Card style={{ flexGrow: 1, flexBasis: 320, gap: 12 }}>
              <Text weight="700">Best selling services</Text>
              <Rank rows={d.services.map((s) => ({ label: s.name, value: s.revenue || s.sales, right: `${s.sales} sold · ${money(s.revenue, s.currency || 'INR')}` }))} />
            </Card>
            <Card style={{ flexGrow: 1, flexBasis: 320, gap: 12 }}>
              <Text weight="700">WhatsApp by automation</Text>
              <Rank rows={d.automations.map((a) => ({ label: a.name, value: a.sent, right: `${a.sent} sent${a.failed ? ` · ${a.failed} failed` : ''}` }))} />
            </Card>
          </View>
        </>
      )}
    </View>
  );
}
