/** Every WhatsApp message TagMango automations and the Send tab handled: when, to whom, which automation, the exact words, and where it got to. */
import { ListSkeleton } from '@/components/ListSkeleton';
import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { Card, Input, Text } from '@/components/ui';
import { TM, TmButton as Button, TmChip as Chip, TmDate, TmDrawer as Sheet, TmEmpty as EmptyState, TmLoading as Loading, TmPill } from './tm';
import { tmKeys, tmMessages, type TmLogRow, type TmLogState } from '@/services/tagmango';
import { ago, Section, useTmChannel } from './ui';

const STATES: { value: string; label: string }[] = [
  { value: '', label: 'All' }, { value: 'sent', label: 'Sent' }, { value: 'delivered', label: 'Delivered' }, { value: 'read', label: 'Read' },
  { value: 'replied', label: 'Replied' }, { value: 'failed', label: 'Not delivered' }, { value: 'queued', label: 'Waiting' }, { value: 'skipped', label: 'Skipped' },
];
const kindOf = (s: TmLogState) => (s === 'failed' ? 'failed' : s === 'queued' || s === 'skipped' ? 'pending' : s === 'sent' ? 'info' : 'active');
const labelOf = (s: TmLogState) => STATES.find((x) => x.value === s)?.label ?? s;
const when = (t: number) => (t ? new Date(t).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—');
const maskErr = (e: string) => (e === 'opted_out' ? 'The person opted out of messages.' : e === 'cancelled' ? 'Cancelled before sending.' : e);

export function MessageLog() {
  const channelId = useTmChannel();
  const [f, setF] = useState<{ page: number; status: string; rule: string; q: string; from: string; to: string }>({ page: 1, status: '', rule: '', q: '', from: '', to: '' });
  const [open, setOpen] = useState<TmLogRow | null>(null);
  const q = useQuery({ queryKey: tmKeys.messages(channelId, f), queryFn: () => tmMessages(channelId!, { ...f, from: f.from || undefined, to: f.to || undefined }), enabled: !!channelId, refetchInterval: 10000 });
  const d = q.data;
  const pages = Math.max(1, Math.ceil((d?.total ?? 0) / 30));
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, page: 1, ...p }));
  return (
    <View style={{ gap: 14 }}>
      <Section title="Message log">
        <Text variant="caption" tone="muted">Every message sent by an automation or from the Send tab, newest first. Updates by itself.</Text>
        <Input label="Search" value={f.q} onChangeText={(v) => set({ q: v })} placeholder="Type a name, a phone number or an automation" keyboardType="default" />
        <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <TmDate label="From date" value={f.from} onChange={(v) => set({ from: v })} />
          <TmDate label="To date" value={f.to} onChange={(v) => set({ to: v })} />
          {f.from || f.to || f.rule || f.status || f.q ? <Button title="Clear filters" variant="secondary" size="sm" onPress={() => setF({ page: 1, status: '', rule: '', q: '', from: '', to: '' })} /> : null}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {STATES.map((s) => (
            <Chip key={s.value || 'all'} small label={s.value && d?.counts?.[s.value as TmLogState] ? `${s.label} · ${d.counts[s.value as TmLogState]}` : s.label} selected={f.status === s.value} onPress={() => set({ status: s.value })} />
          ))}
        </ScrollView>
        {d?.rules?.length ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            <Chip small label="Any automation" selected={!f.rule} onPress={() => set({ rule: '' })} />
            {d.rules.map((r) => <Chip key={r} small label={r} selected={f.rule === r} onPress={() => set({ rule: f.rule === r ? '' : r })} />)}
          </ScrollView>
        ) : null}
      </Section>
      {q.isLoading || !d ? <ListSkeleton /> : d.rows.length === 0 ? (
        <EmptyState title="No messages yet" body="Messages appear here the moment an automation sends one, or when you send from the Send tab." />
      ) : (
        <View style={{ gap: 8 }}>
          {d.rows.map((r) => (
            <Pressable key={r.id} onPress={() => setOpen(r)}>
              <Card style={{ gap: 4 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <Text weight="700" numberOfLines={1} style={{ flex: 1 }}>{r.name || r.n}</Text>
                  <TmPill label={labelOf(r.state)} kind={kindOf(r.state)} />
                </View>
                <Text variant="caption" tone="muted" numberOfLines={1}>{r.rule || 'Message'} · +{r.n} · {when(r.at)} ({ago(r.at)})</Text>
                {r.text ? <Text variant="caption" numberOfLines={2}>{r.text}</Text> : null}
                {r.err ? <Text variant="caption" style={{ color: TM.red }}>{maskErr(r.err)}</Text> : null}
              </Card>
            </Pressable>
          ))}
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Button title="Newer" variant="secondary" size="sm" disabled={f.page <= 1} onPress={() => setF((x) => ({ ...x, page: x.page - 1 }))} />
            <Text variant="caption" tone="muted">Page {f.page} of {pages} · {d.total} messages</Text>
            <Button title="Older" variant="secondary" size="sm" disabled={f.page >= pages} onPress={() => setF((x) => ({ ...x, page: x.page + 1 }))} />
          </View>
        </View>
      )}
      <Sheet open={!!open} onClose={() => setOpen(null)} title={open?.name || open?.n} subtitle={open ? `${open.rule || 'Message'} · +${open.n}` : undefined}>
        {open ? (
          <View style={{ gap: 12 }}>
            <TmPill label={labelOf(open.state)} kind={kindOf(open.state)} />
            <Card style={{ gap: 4 }}>
              <Text variant="caption" tone="muted">What was sent</Text>
              <Text>{open.text || 'The words are not stored for this message.'}</Text>
            </Card>
            <Card style={{ gap: 4 }}>
              <Text variant="caption" tone="muted">Timeline</Text>
              <Text variant="caption">Due: {when(open.due)}</Text>
              <Text variant="caption">Sent: {open.state === 'queued' ? 'not yet' : when(open.at)}</Text>
              <Text variant="caption">Delivered: {when(open.deliveredAt)}</Text>
              <Text variant="caption">Read: {when(open.readAt)}</Text>
              <Text variant="caption">Replied: {when(open.repliedAt)}</Text>
              {open.tries ? <Text variant="caption">Attempts: {open.tries}</Text> : null}
              {open.err ? <Text variant="caption" style={{ color: TM.red }}>{maskErr(open.err)}</Text> : null}
            </Card>
            <Card style={{ gap: 4 }}>
              <Text variant="caption" tone="muted">Message template</Text>
              <Text variant="caption">{open.template || '—'}</Text>
              <Text variant="caption" tone="muted" style={{ marginTop: 6 }}>Values used</Text>
              {Object.entries(open.vars).filter(([, v]) => v).map(([k, v]) => <Text key={k} variant="caption">{k.replace(/_/g, ' ')}: {String(v)}</Text>)}
            </Card>
          </View>
        ) : null}
      </Sheet>
    </View>
  );
}
