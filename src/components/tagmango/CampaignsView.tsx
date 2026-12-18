/** "TagMango" side of the Campaigns page: every broadcast sent from the TagMango dashboard, with delivery results. */
import { ListSkeleton } from '@/components/ListSkeleton';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { ScrollView, View } from 'react-native';

import { Card, Text } from '@/components/ui';
import { TmButton as Button, TmEmpty as EmptyState, TmLoading as Loading, TM } from './tm';
import { tmBroadcasts, tmKeys } from '@/services/tagmango';
import { useTmChannel } from './ui';

export function TagMangoCampaigns() {
  const channelId = useTmChannel();
  const q = useQuery({ queryKey: tmKeys.broadcasts(channelId), queryFn: () => tmBroadcasts(channelId ?? ''), enabled: !!channelId, refetchInterval: 15000 });
  const rows = q.data?.rows ?? [];
  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12, paddingBottom: 120 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
        <Text weight="700" style={{ fontSize: 18 }}>TagMango broadcasts</Text>
        <Button title="New TagMango broadcast" onPress={() => router.push('/tagmango?tab=send')} />
      </View>
      <Text variant="caption" tone="muted">Messages sent in bulk from the TagMango dashboard. See every single message in TagMango › Message log.</Text>
      {q.isLoading ? <ListSkeleton /> : rows.length === 0 ? (
        <EmptyState title="No TagMango broadcasts yet" body="Send one to a TagMango group, or to WA Starbuz segments, from the Send tab." action="Start one" onAction={() => router.push('/tagmango?tab=send')} />
      ) : rows.map((b) => (
        <Card key={b.id} style={{ gap: 6 }}>
          <Text weight="700">{b.name}</Text>
          <Text variant="caption" tone="muted">{new Date(b.at).toLocaleString()} · {b.total} people{b.queued ? ` · ${b.queued} still waiting` : ''}</Text>
          <View style={{ height: 6, borderRadius: 3, backgroundColor: TM.orangeSoft, overflow: 'hidden' }}>
            <View style={{ width: `${b.total ? Math.round((b.sent / b.total) * 100) : 0}%`, height: 6, backgroundColor: TM.orange }} />
          </View>
          <Text variant="caption">Sent {b.sent} · Delivered {b.delivered} · Read {b.read} · Replied {b.replied}{b.failed ? ` · Not delivered ${b.failed}` : ''}</Text>
        </Card>
      ))}
    </ScrollView>
  );
}
