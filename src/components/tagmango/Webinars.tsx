/** Zoom sessions made in TagMango, with who registered, so they can be messaged and automated. */
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, Chip, EmptyState, Loading, Sheet, Text } from '@/components/ui';
import { tmKeys, tmWebinar, tmWebinars, type TmFilter } from '@/services/tagmango';
import { dateOf, useTmChannel } from './ui';

const TONE: Record<string, 'success' | 'warning' | 'danger' | 'neutral'> = { scheduled: 'success', rescheduled: 'warning', cancelled: 'danger', completed: 'neutral' };

export function Webinars({ message, automate }: { message: (f: TmFilter) => void; automate: (webinar: string) => void }) {
  const channelId = useTmChannel();
  const q = useQuery({ queryKey: tmKeys.webinars(channelId), queryFn: () => tmWebinars(channelId!), enabled: !!channelId, refetchInterval: 30000 });
  const [open, setOpen] = useState<string | null>(null);
  const d = useQuery({ queryKey: tmKeys.webinar(channelId, open ?? ''), queryFn: () => tmWebinar(channelId!, open!), enabled: !!channelId && !!open });
  if (q.isLoading) return <Loading />;
  const rows = q.data?.rows ?? [];
  if (!rows.length) return <EmptyState title="No Zoom sessions yet" body="When someone registers for a TagMango Zoom session, or TagMango sends its reminder, the session and its registrants appear here." />;
  return (
    <View style={{ gap: 10 }}>
      {rows.map((w) => (
        <Card key={w.id} onPress={() => setOpen(w.id)} style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Text weight="700" style={{ flex: 1 }} numberOfLines={2}>{w.title || 'Zoom session'}</Text>
            <Chip label={w.status} tone={TONE[w.status] ?? 'neutral'} small />
          </View>
          <Text variant="caption" tone="muted">{dateOf(w.from) || 'Time not reported yet'}{w.zoom ? ' · Zoom assigned' : ''}</Text>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            <Chip label={`${w.registrants} registered`} tone="primary" small />
            <Chip label={`${w.attended} attended`} tone="success" small />
          </View>
        </Card>
      ))}
      <Sheet open={!!open} onClose={() => setOpen(null)} title={d.data?.title || 'Zoom session'} subtitle={d.data ? dateOf(d.data.from) : ''}
        footer={d.data ? (
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button style={{ flex: 1 }} variant="secondary" title="Automate" onPress={() => { setOpen(null); automate(d.data!.id); }} />
            <Button style={{ flex: 1 }} title="Message them" onPress={() => { setOpen(null); message({ webinar: d.data!.id }); }} />
          </View>
        ) : undefined}>
        {d.isLoading ? <Loading /> : (
          <View style={{ gap: 8 }}>
            {d.data?.link ? <Text variant="caption" tone="primary" selectable>{d.data.link}</Text> : null}
            {(d.data?.regs ?? []).length === 0 ? <Text tone="muted">No registrants reported yet.</Text> : (d.data?.regs ?? []).map((r) => (
              <View key={r.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={{ flex: 1 }}>
                  <Text weight="600" numberOfLines={1}>{r.name || r.phone}</Text>
                  <Text variant="caption" tone="muted" numberOfLines={1}>{r.phone ? `+${r.phone}` : r.email}</Text>
                </View>
                {r.attended ? <Chip label="attended" tone="success" small /> : null}
              </View>
            ))}
          </View>
        )}
      </Sheet>
    </View>
  );
}
