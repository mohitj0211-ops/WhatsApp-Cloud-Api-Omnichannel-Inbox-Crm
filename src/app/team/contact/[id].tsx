import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar, Button, Card, Input, Text } from '@/components/ui';
import { memberCan, teamContactFields, teamUpdateContactFields, TeamError } from '@/services/team/client';
import { useTeamStore } from '@/stores/team';
import { toast } from '@/lib/toast';
import { useTheme } from '@/theme/ThemeProvider';

/** One contact: profile + custom fields, editable if the member's role allows it. */
export default function TeamContactDetail() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const me = useTeamStore((s) => s.me);
  const active = useTeamStore((s) => s.activeChannelId);
  const { id, name, number } = useLocalSearchParams<{ id: string; name?: string; number?: string }>();
  const channelId = active || me?.channels[0]?.channelId || null;
  const canEdit = memberCan(me, 'contacts.update');

  const q = useQuery({ queryKey: ['team-contact-fields', channelId, id], queryFn: () => teamContactFields(channelId as string, id), enabled: !!channelId && !!id });
  const [edits, setEdits] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const fields = q.data?.fields ?? [];
  const err = q.error instanceof TeamError ? q.error.message : q.error ? 'Could not load this contact.' : null;
  const dirty = Object.keys(edits).length > 0;

  const save = async () => {
    if (!channelId || !dirty) return;
    setBusy(true);
    try {
      await teamUpdateContactFields(channelId, id, Object.entries(edits).map(([fid, value]) => ({ id: fid, value })));
      toast('Contact updated');
      setEdits({});
      void q.refetch();
    } catch (e) {
      toast(e instanceof TeamError ? e.message : 'Could not save');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <ScrollView contentContainerStyle={{ paddingTop: insets.top + 8, paddingBottom: 40 }}>
        <Pressable onPress={() => router.back()} style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 8 }}>
          <ChevronLeft size={22} color={colors.text} />
          <Text>Back</Text>
        </Pressable>
        <View style={{ alignItems: 'center', gap: 8, paddingVertical: 12 }}>
          <Avatar name={name || number || 'Contact'} size={64} />
          <Text variant="h3">{name || number || 'Contact'}</Text>
          {number ? <Text tone="muted" variant="caption">{number}</Text> : null}
        </View>
        <View style={{ padding: 16, gap: 12 }}>
          {q.isLoading ? <Text tone="muted">Loading…</Text> : null}
          {err ? <Text tone="danger" variant="caption">{err}</Text> : null}
          {!q.isLoading && !err && fields.length === 0 ? <Text tone="muted">No custom fields for this contact.</Text> : null}
          {fields.map((f) => {
            const val = edits[f.id] ?? f.value ?? '';
            return canEdit ? (
              <Input key={f.id} label={f.name} value={val} onChangeText={(t) => setEdits((p) => ({ ...p, [f.id]: t }))} />
            ) : (
              <Card key={f.id}>
                <Text variant="caption" tone="muted">{f.name}</Text>
                <Text>{f.value || '—'}</Text>
              </Card>
            );
          })}
          {canEdit && fields.length > 0 ? <Button title="Save changes" variant="primary" loading={busy} disabled={!dirty} onPress={() => void save()} /> : null}
        </View>
      </ScrollView>
    </View>
  );
}
