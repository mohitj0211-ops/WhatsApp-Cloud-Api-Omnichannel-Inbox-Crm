/** "TagMango" tab inside the WA Starbuz Contacts page: only TagMango people and segments. Separate from the WhatsApp CRM. */
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { TmChip as Chip, TmPlain } from './tm';
import { Text } from '@/components/ui';
import { People } from './People';
import { tmKeys, tmSegments, type TmFilter } from '@/services/tagmango';
import { useTmChannel } from './ui';

export function TagMangoContacts() {
  const channelId = useTmChannel();
  const [filter, setFilter] = useState<TmFilter>({ kind: 'all' });
  const [seg, setSeg] = useState('');
  const segs = useQuery({ queryKey: tmKeys.segments(channelId), queryFn: () => tmSegments(channelId ?? ''), enabled: !!channelId });
  const pick = (id: string, f: TmFilter) => { setSeg(id); setFilter({ kind: 'all', ...f }); };
  const rows = segs.data?.rows ?? [];
  return (
    <TmPlain>
    <View style={{ gap: 12, padding: 16 }}>
      <Text variant="caption" tone="muted">
        People from your TagMango account. Changes here stay in TagMango and do not change your WhatsApp contacts.
      </Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        <Chip small label="Everyone" selected={seg === ''} onPress={() => pick('', {})} />
        <Chip small label="Customers" selected={seg === 'c'} onPress={() => pick('c', { kind: 'customer' })} />
        <Chip small label="Leads" selected={seg === 'l'} onPress={() => pick('l', { kind: 'lead' })} />
        {rows.map((s) => (
          <Chip key={s.id} small label={`${s.name} (${s.count.toLocaleString('en-IN')})`} selected={seg === s.id} onPress={() => pick(s.id, s.filter)} />
        ))}
      </ScrollView>
      <People filter={filter} setFilter={setFilter} message={() => router.push('/tagmango')} />
    </View>
    </TmPlain>
  );
}
