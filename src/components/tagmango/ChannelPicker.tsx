/** Which WhatsApp number sends this product's messages, and whether its templates are ready on that number. */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Pressable, View } from 'react-native';

import { Card, Text } from '@/components/ui';
import { useWaChannels } from '@/hooks/queries';
import { confirmAction, showAlert } from '@/lib/dialog';
import { toast } from '@/lib/toast';
import { tmKeys, tmPack, tmPackSetup } from '@/services/tagmango';
import { useState } from 'react';
import { TM, TmButton as Button } from './tm';
import { useSetTmChannel, useTmChannel } from './ui';

export function ChannelPicker({ showTemplates = true }: { showTemplates?: boolean }) {
  const channelId = useTmChannel();
  const setChannel = useSetTmChannel();
  const channels = useWaChannels();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const list = channels.data ?? [];
  const pack = useQuery({ queryKey: tmKeys.pack(channelId), queryFn: () => tmPack(channelId!, true), enabled: !!channelId && showTemplates, refetchInterval: 20000 });
  const rows = pack.data?.rows ?? [];
  const approved = rows.filter((r) => r.status === 'APPROVED').length;
  const waiting = rows.filter((r) => r.status === 'PENDING' || r.status === 'IN_APPEAL').length;
  const todo = rows.filter((r) => r.status === 'MISSING' || r.status === 'NOT_SUBMITTED').length;
  const bad = rows.filter((r) => r.status === 'REJECTED' || r.status === 'DISABLED').length;
  const current = list.find((c) => c.id === channelId);

  const send = async () => {
    const yes = await confirmAction({
      title: 'Send messages for approval?',
      message: `We will submit ${todo || 16} ready-made messages to WhatsApp on ${current?.name ?? 'this number'}${current?.number ? ` (+${current.number.replace(/^\+/, '')})` : ''}. They appear in that number's Templates list. Nothing is sent to your customers.`,
      confirmText: 'Send for approval', cancelText: 'Cancel',
    });
    if (!yes) return;
    setBusy(true);
    try { await tmPackSetup(channelId!); toast('Sent to WhatsApp for approval'); await qc.invalidateQueries({ queryKey: ['tm', channelId] }); }
    catch (e) { void showAlert('Not sent', e instanceof Error ? e.message : 'Try again'); }
    setBusy(false);
  };

  return (
    <Card style={{ gap: 12 }}>
      <View style={{ gap: 2 }}>
        <Text weight="700">WhatsApp number for TagMango</Text>
        <Text variant="caption" tone="muted">Every TagMango message is sent from this number, its templates are approved on it, and replies arrive in its inbox. Each number keeps its own TagMango connection.</Text>
      </View>
      {channels.isLoading ? <Text tone="muted">Loading your numbers…</Text> : list.length === 0 ? <Text tone="muted">No WhatsApp number is connected to this account yet.</Text> : (
        <View style={{ gap: 8 }}>
          {list.map((c) => {
            const on = c.id === channelId;
            return (
              <Pressable key={c.id} onPress={() => setChannel(c.id)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 14, borderWidth: on ? 2 : 1, borderColor: on ? TM.orange : 'rgba(128,128,128,0.3)' }}>
                <View style={{ width: 20, height: 20, borderRadius: 10, borderWidth: 2, borderColor: on ? TM.orange : '#98A2B3', alignItems: 'center', justifyContent: 'center' }}>
                  {on ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: TM.orange }} /> : null}
                </View>
                <View style={{ flex: 1 }}>
                  <Text weight="700" numberOfLines={1}>{c.name}</Text>
                  <Text variant="caption" tone="muted">{c.number ? `+${c.number.replace(/^\+/, '')}` : 'WhatsApp'}{c.active ? '' : ' · inactive'}</Text>
                </View>
                {on ? <Text variant="caption" weight="700" style={{ color: TM.orangeDark }}>Selected</Text> : null}
              </Pressable>
            );
          })}
        </View>
      )}
      {showTemplates && channelId ? (
        <View style={{ gap: 8, borderTopWidth: 1, borderColor: 'rgba(128,128,128,0.2)', paddingTop: 12 }}>
          <Text weight="600">Messages on this number</Text>
          {pack.isLoading ? <Text variant="caption" tone="muted">Checking with WhatsApp…</Text> : pack.error ? <Text variant="caption" tone="muted">Could not check this number’s templates right now.</Text> : (
            <>
              <Text variant="caption" tone="muted">
                {rows.length ? `${approved} of ${rows.length} approved` : 'Not set up yet'}{waiting ? ` · ${waiting} waiting for WhatsApp` : ''}{bad ? ` · ${bad} need attention` : ''}{todo && rows.length ? ` · ${todo} not sent yet` : ''}
              </Text>
              {todo ? (
                <View style={{ alignSelf: 'flex-start' }}>
                  <Button size="sm" title={busy ? 'Sending…' : 'Send messages for approval on this number'} loading={busy} onPress={() => void send()} />
                </View>
              ) : null}
            </>
          )}
        </View>
      ) : null}
    </Card>
  );
}
