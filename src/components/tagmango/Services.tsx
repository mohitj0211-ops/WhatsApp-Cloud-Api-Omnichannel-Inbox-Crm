/** Services (TagMango "mangoes") with how many people hold each one. */
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';

import { SearchField, Text } from '@/components/ui';
import { useDesktop } from '@/hooks/useDesktop';
import { tmKeys, tmServices, type TmFilter } from '@/services/tagmango';
import { TmButton as Button, TmChip as Chip, TmEmpty as EmptyState, TmLoading as Loading, TmPill, TmRow, TmTable, TmTableHead } from './tm';
import { money, useTmChannel } from './ui';

type Sort = 'active' | 'revenue' | 'name';

export function Services({ open, message }: { open: (f: TmFilter) => void; message?: (f: TmFilter) => void }) {
  const channelId = useTmChannel();
  const desktop = useDesktop();
  const [find, setFind] = useState('');
  const [sort, setSort] = useState<Sort>('active');
  const q = useQuery({ queryKey: tmKeys.services(channelId), queryFn: () => tmServices(channelId!), enabled: !!channelId, refetchInterval: 30000 });
  if (q.isLoading) return <Loading />;
  const all = q.data?.rows ?? [];
  if (!all.length) return <EmptyState title="No services yet" body="Services appear as soon as TagMango reports a purchase or a signup for them. To load the ones already sold, use Settings → Bring in existing customers." />;
  const rows = all
    .filter((s) => !find || s.name.toLowerCase().includes(find.toLowerCase()))
    .sort((a, b) => (sort === 'name' ? a.name.localeCompare(b.name) : sort === 'revenue' ? b.revenue - a.revenue : b.active - a.active));
  const issues = (s: (typeof all)[number]) => s.pending + s.failed + s.refunded;
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <View style={{ flex: 1, minWidth: 220 }}><SearchField value={find} onChangeText={setFind} placeholder="Search services" /></View>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {([['active', 'Most people'], ['revenue', 'Most revenue'], ['name', 'A–Z']] as const).map(([v, l]) => <Chip key={v} label={l} selected={sort === v} onPress={() => setSort(v)} />)}
        </View>
      </View>
      <TmTable>
        {desktop ? (
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ flex: 1 }}><TmTableHead cols={[{ label: 'Service', flex: 4 }, { label: 'Active', flex: 1 }, { label: 'Expired', flex: 1 }, { label: 'Issues', flex: 1 }, { label: 'Revenue', flex: 1.5, align: 'right' }, { label: '', flex: 0.01 }]} /></View>
            <View style={{ width: 212 }} />
          </View>
        ) : null}
        {rows.length === 0 ? <Text tone="muted" style={{ padding: 16 }}>No service matches “{find}”.</Text> : rows.map((s, i) => {
          const border = { borderTopWidth: i === 0 ? 0 : 1, borderColor: 'rgba(128,128,128,0.15)' } as const;
          const actions = (
            <View style={{ width: 200, flexDirection: 'row', gap: 6, justifyContent: 'flex-end' }}>
              <Button size="sm" variant="outline" title="People" onPress={() => open({ services: [s.name], kind: 'all' })} />
              {message ? <Button size="sm" title="Message" onPress={() => message({ services: [s.name], kind: 'all', status: 'active' })} /> : null}
            </View>
          );
          return desktop ? (
            <TmRow key={s.name} onPress={() => open({ services: [s.name], kind: 'all' })} style={[{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 14, gap: 12 }, border]}>
              <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center' }}>
                <Text weight="700" style={{ flex: 4, paddingRight: 8 }} numberOfLines={2}>{s.name}</Text>
                <View style={{ flex: 1 }}><TmPill label={String(s.active)} kind="active" /></View>
                <Text style={{ flex: 1 }} tone={s.expired ? 'default' : 'faint'}>{s.expired || '—'}</Text>
                <Text style={{ flex: 1 }} tone={issues(s) ? 'default' : 'faint'}>{issues(s) || '—'}</Text>
                <Text weight="700" style={{ flex: 1.5, textAlign: 'right' }} numberOfLines={1}>{s.revenue ? money(s.revenue, s.currency) : '—'}</Text>
              </View>
              {actions}
            </TmRow>
          ) : (
            <TmRow key={s.name} onPress={() => open({ services: [s.name], kind: 'all' })} style={[{ padding: 14, gap: 8 }, border]}>
              <Text weight="700">{s.name}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                <TmPill label={`${s.active} active`} kind="active" />
                {s.expired ? <Chip label={`${s.expired} expired`} small /> : null}
                {issues(s) ? <Chip label={`${issues(s)} issues`} tone="warning" small /> : null}
                {s.revenue ? <Chip label={money(s.revenue, s.currency)} tone="primary" small /> : null}
              </View>
              <View style={{ flexDirection: 'row', gap: 6 }}>{actions}</View>
            </TmRow>
          );
        })}
      </TmTable>
    </View>
  );
}
