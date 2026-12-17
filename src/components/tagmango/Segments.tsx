import { useQuery, useQueryClient } from '@tanstack/react-query';
import { View } from 'react-native';

import { Card, EmptyState, Loading, Text } from '@/components/ui';
import { TmButton as Button } from './tm';
import { confirmAction } from '@/lib/dialog';
import { tmKeys, tmRemoveSegment, tmSegments, type TmFilter } from '@/services/tagmango';
import { describeFilter, useTmChannel } from './ui';

export function Segments({ open, message }: { open: (f: TmFilter) => void; message: (f: TmFilter) => void }) {
  const channelId = useTmChannel();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: tmKeys.segments(channelId), queryFn: () => tmSegments(channelId!), enabled: !!channelId, refetchInterval: 30000 });
  if (q.isLoading) return <Loading />;
  const rows = q.data?.rows ?? [];
  if (!rows.length) return <EmptyState title="No segments yet" body="Open People, choose the filters you want (a service, a Zoom session, a tag…) and tap Save segment. Saved segments stay up to date as people come in." />;
  return (
    <View style={{ gap: 10 }}>
      {rows.map((s) => (
        <Card key={s.id} style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text weight="700" style={{ flex: 1 }}>{s.name}</Text>
            <Text weight="700" tone="primary">{s.count}</Text>
          </View>
          <Text variant="caption" tone="muted">{describeFilter(s.filter)}</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button size="sm" variant="secondary" title="View" onPress={() => open(s.filter)} />
            <Button size="sm" title="Message" onPress={() => message(s.filter)} />
            <Button size="sm" variant="ghost" title="Delete" onPress={async () => {
              if (!(await confirmAction({ title: `Delete “${s.name}”?`, message: 'The people stay; only this saved filter is removed.', confirmText: 'Delete', cancelText: 'Cancel', destructive: true }))) return;
              await tmRemoveSegment(channelId!, s.id); void qc.invalidateQueries({ queryKey: tmKeys.segments(channelId) });
            }} />
          </View>
        </Card>
      ))}
    </View>
  );
}
