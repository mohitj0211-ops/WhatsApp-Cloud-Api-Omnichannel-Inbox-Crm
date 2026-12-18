import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ListSkeleton } from '@/components/ListSkeleton';
import { CalendarX, Clock, FileUp, UserPlus, Users } from 'lucide-react-native';
import { View } from 'react-native';

import { Text } from '@/components/ui';
import { confirmAction } from '@/lib/dialog';
import { toast } from '@/lib/toast';
import { tmKeys, tmRemoveSegment, tmSaveSegment, tmSegments, type TmFilter } from '@/services/tagmango';
import { TM, TmButton as Button, TmLoading as Loading, TmRow } from './tm';
import { describeFilter, Section, useTmChannel } from './ui';

const daysAgo = (n: number) => new Date(new Date().getTime() - n * 86400000).toISOString().slice(0, 10);
const PRESETS: { name: string; hint: string; icon: typeof Users; filter: () => TmFilter }[] = [
  { name: 'Expiring in 30 days', hint: 'Active people whose service ends soon: time to renew', icon: Clock, filter: () => ({ kind: 'customer', status: 'active', validity: ['expiring30'] }) },
  { name: 'Already expired', hint: 'Win these people back', icon: CalendarX, filter: () => ({ kind: 'customer', validity: ['expired'] }) },
  { name: 'Leads who never bought', hint: 'Signed up but have no service', icon: UserPlus, filter: () => ({ noService: true }) },
  { name: 'New in the last 30 days', hint: 'Everyone who joined recently', icon: Users, filter: () => ({ from: daysAgo(30) }) },
  { name: 'Imported by CSV', hint: 'People you brought in from a file', icon: FileUp, filter: () => ({ source: 'imported' }) },
];

export function Segments({ open, message }: { open: (f: TmFilter) => void; message: (f: TmFilter) => void }) {
  const channelId = useTmChannel();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: tmKeys.segments(channelId), queryFn: () => tmSegments(channelId!), enabled: !!channelId, refetchInterval: 30000 });
  if (q.isLoading) return <ListSkeleton />;
  const rows = q.data?.rows ?? [];
  const reload = () => void qc.invalidateQueries({ queryKey: tmKeys.segments(channelId) });
  const saveSuggested = async (name: string, filter: TmFilter) => {
    await tmSaveSegment(channelId!, { name, filter }).catch((e: Error) => toast(e.message));
    toast('Segment saved'); reload();
  };
  const saved = new Set(rows.map((r) => r.name));
  return (
    <View style={{ gap: 20 }}>
      <Section title="Your segments">
        {rows.length === 0 ? <Text tone="muted">Nothing saved yet. Save one of the suggestions below, or set filters in People and tap Save as segment. Saved segments stay up to date as people come in.</Text> : rows.map((s) => (
          <View key={s.id} style={{ gap: 8, padding: 14, borderRadius: 16, borderWidth: 1, borderColor: 'rgba(128,128,128,0.25)' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text weight="700" style={{ flex: 1 }}>{s.name}</Text>
              <Text weight="700" style={{ color: TM.orangeDark }}>{s.count.toLocaleString()}</Text>
            </View>
            <Text variant="caption" tone="muted">{describeFilter(s.filter)}</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button size="sm" variant="outline" title="View" onPress={() => open(s.filter)} />
              <Button size="sm" title="Message" onPress={() => message(s.filter)} />
              <Button size="sm" variant="ghost" title="Delete" onPress={async () => {
                if (!(await confirmAction({ title: `Delete “${s.name}”?`, message: 'The people stay; only this saved filter is removed.', confirmText: 'Delete', cancelText: 'Cancel', destructive: true }))) return;
                await tmRemoveSegment(channelId!, s.id); reload();
              }} />
            </View>
          </View>
        ))}
      </Section>
      <Section title="Suggested segments">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {PRESETS.map((p) => (
            <TmRow key={p.name} onPress={() => open(p.filter())} style={{ flexGrow: 1, flexBasis: 280, padding: 14, gap: 10, borderRadius: 16, borderWidth: 1, borderColor: 'rgba(128,128,128,0.25)' }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <View style={{ width: 38, height: 38, borderRadius: 12, backgroundColor: TM.orangeSoft, alignItems: 'center', justifyContent: 'center' }}><p.icon size={18} color={TM.orangeDark} /></View>
                <View style={{ flex: 1 }}>
                  <Text weight="700">{p.name}</Text>
                  <Text variant="caption" tone="muted">{p.hint}</Text>
                </View>
              </View>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                <Button size="sm" variant="outline" title="View people" onPress={() => open(p.filter())} />
                <Button size="sm" variant="secondary" title={saved.has(p.name) ? 'Saved' : 'Save segment'} disabled={saved.has(p.name)} onPress={() => saveSuggested(p.name, p.filter())} />
              </View>
            </TmRow>
          ))}
        </View>
      </Section>
    </View>
  );
}
