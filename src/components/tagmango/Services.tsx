import { useQuery } from '@tanstack/react-query';
import { View } from 'react-native';

import { Card, Chip, EmptyState, Loading, Text } from '@/components/ui';
import { tmKeys, tmServices, type TmFilter } from '@/services/tagmango';
import { money, useTmChannel } from './ui';

export function Services({ open }: { open: (f: TmFilter) => void }) {
  const channelId = useTmChannel();
  const q = useQuery({ queryKey: tmKeys.services(channelId), queryFn: () => tmServices(channelId!), enabled: !!channelId, refetchInterval: 30000 });
  if (q.isLoading) return <Loading />;
  const rows = q.data?.rows ?? [];
  if (!rows.length) return <EmptyState title="No services yet" body="Services appear as soon as TagMango reports a purchase or a signup for them. To load the ones already sold, use Settings → Bring in existing customers." />;
  return (
    <View style={{ gap: 10 }}>
      <Text variant="caption" tone="muted">Counted from the purchases TagMango has reported. Tap a service to see its people.</Text>
      {rows.map((s) => (
        <Card key={s.name} onPress={() => open({ service: s.name, kind: 'all' })} style={{ gap: 8 }}>
          <Text weight="700">{s.name}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            <Chip label={`${s.active} active`} tone="success" small />
            {s.pending ? <Chip label={`${s.pending} started, not paid`} tone="warning" small /> : null}
            {s.failed ? <Chip label={`${s.failed} payment failed`} tone="danger" small /> : null}
            {s.expired ? <Chip label={`${s.expired} expired`} small /> : null}
            {s.refunded ? <Chip label={`${s.refunded} refunded`} small /> : null}
            {s.revenue ? <Chip label={money(s.revenue, s.currency)} tone="primary" small /> : null}
          </View>
        </Card>
      ))}
    </View>
  );
}
