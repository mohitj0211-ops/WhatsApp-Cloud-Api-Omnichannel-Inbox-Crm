/** Zoom sessions made in TagMango, with who registered, so they can be messaged and automated. */
import { ListSkeleton } from '@/components/ListSkeleton';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';

import { SearchField, Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { TM, TmButton as Button, TmChip as Chip, TmPill, TmRow, TmSeg, TmLoading as Loading, TmEmpty as EmptyState, TmDrawer as Sheet } from './tm';
import { tmKeys, tmWebinar, tmWebinars, type TmFilter } from '@/services/tagmango';
import { dateOf, useTmChannel } from './ui';


export function Webinars({ message, automate }: { message: (f: TmFilter) => void; automate: (webinar: string) => void }) {
  const channelId = useTmChannel();
  const q = useQuery({ queryKey: tmKeys.webinars(channelId), queryFn: () => tmWebinars(channelId!), enabled: !!channelId, refetchInterval: 30000 });
  const { colors } = useTheme();
  const [open, setOpen] = useState<string | null>(null);
  const [when, setWhen] = useState<'upcoming' | 'past'>('upcoming');
  const [find, setFind] = useState('');
  const [now] = useState(() => new Date().getTime());
  const d = useQuery({ queryKey: tmKeys.webinar(channelId, open ?? ''), queryFn: () => tmWebinar(channelId!, open!), enabled: !!channelId && !!open });
  if (q.isLoading) return <ListSkeleton />;
  const rows = q.data?.rows ?? [];
  if (!rows.length) return <EmptyState title="No Zoom sessions yet" body="When someone registers for a TagMango Zoom session, or TagMango sends its reminder, the session and its registrants appear here." />;
  const isPast = (w: (typeof rows)[number]) => w.status === 'completed' || (!!Date.parse(w.from) && Date.parse(w.from) < now);
  const list = rows
    .filter((w) => (when === 'past') === isPast(w))
    .filter((w) => !find || (w.title || '').toLowerCase().includes(find.toLowerCase()))
    .sort((a, b) => (when === 'past' ? Date.parse(b.from) - Date.parse(a.from) : Date.parse(a.from) - Date.parse(b.from)));
  const upcomingN = rows.filter((w) => !isPast(w)).length;
  return (
    <View style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <TmSeg value={when} options={[{ value: 'upcoming', label: `Upcoming · ${upcomingN}` }, { value: 'past', label: `Past · ${rows.length - upcomingN}` }]} onChange={setWhen} />
        <View style={{ flex: 1, minWidth: 220 }}><SearchField value={find} onChangeText={setFind} placeholder="Search sessions" /></View>
      </View>
      {list.length === 0 ? <Text tone="muted" style={{ paddingVertical: 24, textAlign: 'center' }}>No {when} sessions{find ? ` matching “${find}”` : ''}.</Text> : list.map((w) => {
        const t = Date.parse(w.from);
        const pct = w.registrants ? Math.min(100, Math.round((w.attended / w.registrants) * 100)) : 0;
        return (
          <TmRow key={w.id} onPress={() => setOpen(w.id)} style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }}>
            <View style={{ width: 56, borderRadius: 14, backgroundColor: TM.orangeSoft, alignItems: 'center', paddingVertical: 8 }}>
              <Text variant="micro" weight="700" style={{ color: TM.orangeDark }}>{t ? new Date(t).toLocaleDateString(undefined, { month: 'short' }).toUpperCase() : '—'}</Text>
              <Text variant="h3" weight="700" style={{ color: TM.orangeDark }}>{t ? new Date(t).getDate() : '–'}</Text>
            </View>
            <View style={{ flex: 1, gap: 6 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text weight="700" style={{ flex: 1 }} numberOfLines={2}>{w.title || 'Zoom session'}</Text>
                <TmPill label={w.status} kind={w.status === 'scheduled' ? 'active' : w.status === 'cancelled' ? 'failed' : w.status === 'rescheduled' ? 'pending' : 'expired'} />
              </View>
              <Text variant="caption" tone="muted">{dateOf(w.from) || 'Time not reported yet'}{w.zoom ? ' · Zoom assigned' : ''}</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: colors.surfaceAlt, overflow: 'hidden' }}><View style={{ width: `${pct}%`, height: 6, backgroundColor: TM.green }} /></View>
                <Text variant="micro" tone="muted">{w.registrants.toLocaleString()} registered{when === 'past' ? ` · ${w.attended} attended` : ''}</Text>
              </View>
            </View>
          </TmRow>
        );
      })}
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
