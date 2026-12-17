/** Message the people in a TagMango filter from your own WhatsApp number, with an approved template. */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { ScrollView, View } from 'react-native';

import { Card, Input, Text } from '@/components/ui';
import { TM, TmButton as Button, TmChip } from './tm';
import { useSegments, useTags } from '@/hooks/queries';
import { allLeadsFor } from '@/services/crm/campaigns';
import { tagLabel } from '@/components/leads/ContactChips';
import { confirmAction, showAlert } from '@/lib/dialog';
import { toast } from '@/lib/toast';
import { tmBroadcast, tmBroadcastPreview, tmBroadcasts, tmKeys, tmPeople, type TmExtra, type TmFilter, type TmTemplateRef } from '@/services/tagmango';
import { TemplateBlock } from './Template';
import { describeFilter, FilterEditor, Section, useTmChannel } from './ui';

export function Send({ filter: tmFilter, setFilter, done }: { filter: TmFilter; setFilter: (f: TmFilter) => void; done: () => void }) {
  const channelId = useTmChannel();
  const [onlyWa, setOnlyWa] = useState(false);
  const filter: TmFilter = onlyWa ? { kind: 'all', q: '__nobody__' } : tmFilter;
  const past = useQuery({ queryKey: tmKeys.broadcasts(channelId), queryFn: () => tmBroadcasts(channelId ?? ''), enabled: !!channelId, refetchInterval: 15000 });
  const qc = useQueryClient();
  const [tpl, setTpl] = useState<TmTemplateRef | null>(null);
  const [name, setName] = useState('');
  type Prev = { recipients: number; optedOut: number; sample: string[]; preview: string[] };
  const [checked, setChecked] = useState<{ key: string; data: Prev } | null>(null);
  const [busy, setBusy] = useState(false);
  // People from WA Starbuz segments or tags, added on top of the TagMango group.
  const segs = useSegments();
  const tags = useTags();
  const [waSegs, setWaSegs] = useState<string[]>([]);
  const [waTags, setWaTags] = useState<string[]>([]);
  const toggle = (arr: string[], set: (v: string[]) => void, id: string) => set(arr.includes(id) ? arr.filter((x) => x !== id) : [...arr, id]);
  const extraQ = useQuery({
    queryKey: ['tm-extra', waSegs, waTags],
    enabled: waSegs.length + waTags.length > 0,
    queryFn: async (): Promise<TmExtra[]> => {
      const seen = new Set<string>(); const out: TmExtra[] = [];
      const add = (ls: { phone: string; name: string }[]) => { for (const l of ls) if (l.phone && !seen.has(l.phone.slice(-10))) { seen.add(l.phone.slice(-10)); out.push({ n: l.phone, name: l.name }); } };
      for (const id of waSegs) add(await allLeadsFor({ segment: id }));
      if (waTags.length) add(await allLeadsFor({ tags: waTags }));
      return out;
    },
  });
  const extra = extraQ.data ?? [];
  const count = useQuery({ queryKey: tmKeys.people(channelId, { ...filter, count: 1 }), queryFn: () => tmPeople(channelId!, { ...filter, limit: 1 }), enabled: !!channelId, placeholderData: (p) => p });
  const fkey = `${JSON.stringify(filter)}|${JSON.stringify(tpl)}|${extra.length}|${waSegs}|${waTags}`;
  const prev = checked?.key === fkey ? checked.data : null;

  const check = async () => {
    if (!channelId || !tpl) return;
    setBusy(true);
    const data = await tmBroadcastPreview(channelId, filter, tpl, extra).catch((e: Error) => { void showAlert('Could not check', e.message); return null; });
    setChecked(data ? { key: fkey, data } : null);
    setBusy(false);
  };
  const send = async () => {
    if (!channelId || !tpl || !prev) return;
    const marketing = tpl.category === 'MARKETING';
    const ok = await confirmAction({
      title: `Send to ${prev.recipients} people?`,
      message: `“${tpl.name}” goes out from your connected WhatsApp number to: ${describeFilter(filter)}.${prev.optedOut ? ` ${prev.optedOut} who opted out are skipped.` : ''}${marketing ? ' Marketing messages are charged per person from your wallet.' : ''} This cannot be undone once it starts.`,
      confirmText: 'Send now', cancelText: 'Cancel',
    });
    if (!ok) return;
    setBusy(true);
    try {
      const r = await tmBroadcast(channelId, filter, tpl, name.trim() || tpl.name, extra);
      toast(`${r.queued} messages queued`);
      void qc.invalidateQueries({ queryKey: tmKeys.jobs(channelId) });
      done();
    } catch (e) { void showAlert('Not sent', e instanceof Error ? e.message : 'Try again'); }
    setBusy(false);
  };

  return (
    <View style={{ gap: 16 }}>
      <Section title="1 · Who">
        <TmChip label={onlyWa ? 'Not sending to the TagMango group (tap to include)' : 'Leave out the TagMango group, WA Starbuz contacts only'} selected={onlyWa} onPress={() => setOnlyWa(!onlyWa)} />
        {onlyWa ? null : <FilterEditor value={tmFilter} onChange={setFilter} />}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 14, backgroundColor: TM.orangeSoft }}>
          <Text weight="700" style={{ color: TM.orangeDark }}>{(count.data?.total ?? 0).toLocaleString()} TagMango {count.data?.total === 1 ? 'person' : 'people'}</Text>
          <Text variant="caption" style={{ color: TM.orangeDark, flex: 1 }} numberOfLines={2}>{onlyWa ? 'none' : describeFilter(tmFilter)}</Text>
        </View>
      </Section>
      <Section title="Also include WA Starbuz contacts (optional)">
        <Text variant="caption" tone="muted">Add people from your WA Starbuz segments or tags. Anyone already in the TagMango group is counted once, and people who opted out are skipped.</Text>
        {(segs.data ?? []).length ? <Text variant="caption" weight="700">Segments</Text> : null}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {(segs.data ?? []).map((g) => <TmChip key={g.id} small label={g.name} selected={waSegs.includes(g.id)} onPress={() => toggle(waSegs, setWaSegs, g.id)} />)}
        </ScrollView>
        {(tags.data ?? []).length ? <Text variant="caption" weight="700">Tags</Text> : null}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
          {(tags.data ?? []).map((g) => <TmChip key={g.id} small label={tagLabel(g)} selected={waTags.includes(g.id)} onPress={() => toggle(waTags, setWaTags, g.id)} />)}
        </ScrollView>
        {waSegs.length + waTags.length ? <Text variant="caption" style={{ color: TM.orangeDark }}>{extraQ.isLoading ? 'Finding contacts…' : `${extra.length.toLocaleString()} WA Starbuz contacts with a phone number added`}</Text> : null}
      </Section>
      <Section title="2 · What">
        <TemplateBlock channelId={channelId} value={tpl} onChange={setTpl} />
        <Input label="Name for your records (optional)" value={name} onChangeText={setName} placeholder="e.g. Brain Mastery webinar promo" />
      </Section>
      <Section title="3 · Check and send">
        <Button title="Check who will get it" onPress={check} loading={busy} disabled={!tpl || !((count.data?.total ?? 0) + extra.length) || extraQ.isLoading} />
        {!tpl ? <Text variant="caption" tone="muted">Choose a template in step 2 first.</Text> : null}
        {prev ? (
          <Card style={{ gap: 6 }}>
            <Text weight="700">{prev.recipients} people will get it{prev.optedOut ? ` · ${prev.optedOut} opted out, skipped` : ''}</Text>
            {prev.sample.length ? <Text variant="caption" tone="muted">e.g. {prev.sample.join(', ')}</Text> : null}
            {prev.preview.length ? <Text variant="caption" tone="muted">First blanks would read: {prev.preview.join(' | ')}</Text> : null}
            <Button title={`Send to ${prev.recipients}`} onPress={send} loading={busy} disabled={!prev.recipients} />
          </Card>
        ) : null}
      </Section>
      <Section title="Sent so far">
        {(past.data?.rows ?? []).length === 0 ? <Text variant="caption" tone="muted">Messages you send to many people will be listed here with how many were delivered, read and replied to.</Text> : null}
        {(past.data?.rows ?? []).map((b) => (
          <Card key={b.id} style={{ gap: 4 }}>
            <Text weight="700">{b.name}</Text>
            <Text variant="caption" tone="muted">{new Date(b.at).toLocaleString()} · {b.total} people{b.queued ? ` · ${b.queued} still waiting` : ''}</Text>
            <Text variant="caption">Sent {b.sent} · Delivered {b.delivered} · Read {b.read} · Replied {b.replied}{b.failed ? ` · Not delivered ${b.failed}` : ''}</Text>
          </Card>
        ))}
        <Text variant="caption" tone="muted">These go out from your own WhatsApp number through WhatsApp directly, so they are listed here and not in the WA Starbuz inbox or Campaigns page. A person’s reply does appear in the inbox.</Text>
      </Section>
    </View>
  );
}
