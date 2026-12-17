import { useQuery } from '@tanstack/react-query';
import { Pressable, View } from 'react-native';

import { EmptyState, Loading, Text } from '@/components/ui';
import { TmButton as Button, TmChip as Chip, TmPill, TmTable, TmTableHead } from './tm';
import { tmKeys, tmServices, type TmFilter } from '@/services/tagmango';
import { useDesktop } from '@/hooks/useDesktop';
import { money, useTmChannel } from './ui';

export function Services({ open, message }: { open: (f: TmFilter) => void; message?: (f: TmFilter) => void }) {
  const channelId = useTmChannel();
  const desktop = useDesktop();
  const q = useQuery({ queryKey: tmKeys.services(channelId), queryFn: () => tmServices(channelId!), enabled: !!channelId, refetchInterval: 30000 });
  if (q.isLoading) return <Loading />;
  const rows = q.data?.rows ?? [];
  if (!rows.length) return <EmptyState title="No services yet" body="Services appear as soon as TagMango reports a purchase or a signup for them. To load the ones already sold, use Settings → Bring in existing customers." />;
  return (
    <View style={{ gap: 10 }}>
      <Text variant="caption" tone="muted">Counted from the purchases TagMango has reported. Tap a service to see its people.</Text>
      <TmTable>
        {desktop ? <TmTableHead cols={[{ label: 'Service', flex: 4 }, { label: 'Active', flex: 1 }, { label: 'Not paid', flex: 1 }, { label: 'Failed', flex: 1 }, { label: 'Expired', flex: 1 }, { label: 'Revenue', flex: 1.4, align: 'right' }, { label: '', flex: 1.6 }]} /> : null}
        {rows.map((s, i) => (
          <Pressable key={s.name} onPress={() => open({ services: [s.name], kind: 'all' })} style={{ paddingHorizontal: 14, paddingVertical: 14, borderTopWidth: i === 0 ? 0 : 1, borderColor: 'rgba(128,128,128,0.15)' }}>
            {desktop ? (
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Text weight="700" style={{ flex: 4 }} numberOfLines={2}>{s.name}</Text>
                <View style={{ flex: 1 }}><TmPill label={String(s.active)} kind="active" /></View>
                <Text style={{ flex: 1 }}>{s.pending || '—'}</Text>
                <Text style={{ flex: 1 }}>{s.failed || '—'}</Text>
                <Text style={{ flex: 1 }}>{s.expired || '—'}</Text>
                <Text weight="700" style={{ flex: 1.4, textAlign: 'right' }}>{s.revenue ? money(s.revenue, s.currency) : '—'}</Text>
                <View style={{ flex: 1.6, flexDirection: 'row', gap: 6, justifyContent: 'flex-end' }}>
                  <Button size="sm" variant="outline" title="People" onPress={() => open({ services: [s.name], kind: 'all' })} />
                  {message ? <Button size="sm" title="Message" onPress={() => message({ services: [s.name], kind: 'all', status: 'active' })} /> : null}
                </View>
              </View>
            ) : (
              <View style={{ gap: 8 }}>
                <Text weight="700">{s.name}</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  <TmPill label={`${s.active} active`} kind="active" />
                  {s.pending ? <Chip label={`${s.pending} not paid`} tone="warning" small /> : null}
                  {s.failed ? <Chip label={`${s.failed} failed`} tone="danger" small /> : null}
                  {s.expired ? <Chip label={`${s.expired} expired`} small /> : null}
                  {s.revenue ? <Chip label={money(s.revenue, s.currency)} tone="primary" small /> : null}
                </View>
              </View>
            )}
          </Pressable>
        ))}
      </TmTable>
    </View>
  );
}
