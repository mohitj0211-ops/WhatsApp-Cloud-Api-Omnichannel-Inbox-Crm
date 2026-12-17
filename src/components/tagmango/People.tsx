/** The TagMango CRM list: customers and leads, filtered, tagged and noted. Separate from the WhatsApp contacts. */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Avatar, EmptyState, Input, Loading, Sheet, Text } from '@/components/ui';
import { TmButton as Button, TmChip as Chip, TmPill, TmTable, TmTableHead } from './tm';
import { confirmAction } from '@/lib/dialog';
import { toast } from '@/lib/toast';
import { tmBulkTag, tmKeys, tmNote, tmPeople, tmPerson, tmSaveSegment, tmTagPerson, type TmFilter, type TmPerson } from '@/services/tagmango';
import { useDesktop } from '@/hooks/useDesktop';
import { dateOf, describeFilter, FilterEditor, useTmChannel } from './ui';

const SIZE = 40;

export function People({ filter, setFilter, message }: { filter: TmFilter; setFilter: (f: TmFilter) => void; message: (f: TmFilter) => void }) {
  const channelId = useTmChannel();
  const qc = useQueryClient();
  const desktop = useDesktop();
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(null);
  const [segName, setSegName] = useState<string | null>(null);
  const [tagAll, setTagAll] = useState<string | null>(null);
  const key = { ...filter, page };
  const q = useQuery({ queryKey: tmKeys.people(channelId, key), queryFn: () => tmPeople(channelId!, { ...filter, page, limit: SIZE }), enabled: !!channelId, placeholderData: (p) => p });
  const refresh = () => void qc.invalidateQueries({ queryKey: ['tm', channelId] });
  const change = (f: TmFilter) => { setPage(1); setFilter(f); };
  const total = q.data?.total ?? 0;

  const saveSeg = async () => {
    if (!segName?.trim() || !channelId) return;
    await tmSaveSegment(channelId, { name: segName.trim(), filter }).catch((e: Error) => toast(e.message));
    setSegName(null); toast('Segment saved'); refresh();
  };
  const doTagAll = async () => {
    const tag = tagAll?.trim();
    if (!tag || !channelId) return;
    const ok = await confirmAction({ title: `Tag ${total} people?`, message: `Everyone matching “${describeFilter(filter)}” gets the tag ${tag}.`, confirmText: 'Add tag', cancelText: 'Cancel' });
    if (!ok) return;
    const r = await tmBulkTag(channelId, filter, { add: [tag] }).catch((e: Error) => { toast(e.message); return null; });
    setTagAll(null); if (r) toast(`Tagged ${r.changed} people`); refresh();
  };

  return (
    <View style={{ gap: 12 }}>
      <FilterEditor value={filter} onChange={change} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <Text weight="700" style={{ flex: 1 }}>{total} {total === 1 ? 'person' : 'people'}</Text>
        <Button size="sm" variant="secondary" title="Save segment" onPress={() => setSegName('')} disabled={!total} />
        <Button size="sm" variant="secondary" title="Tag all" onPress={() => setTagAll('')} disabled={!total} />
        <Button size="sm" title="Message them" onPress={() => message(filter)} disabled={!total} />
      </View>
      {q.isLoading ? <Loading /> : total === 0 ? (
        <EmptyState title="Nobody here yet" body="People appear when TagMango reports a signup, a lead or a purchase. Change the filters, or bring in existing customers from Settings." />
      ) : (
        <TmTable>
          {desktop ? <TmTableHead cols={[{ label: 'Customer', flex: 2.2 }, { label: 'Contact', flex: 2.4 }, { label: 'Service', flex: 2.6 }, { label: 'Status', flex: 1.2 }, { label: 'Tags', flex: 1.6 }]} /> : null}
          {(q.data?.rows ?? []).map((p, i) => <Row key={p.id} p={p} first={i === 0} wide={desktop} onPress={() => setOpen(p.id)} />)}
        </TmTable>
      )}
      {total > SIZE ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Button size="sm" variant="secondary" title="Previous" disabled={page <= 1} onPress={() => setPage(page - 1)} />
          <Text variant="caption" tone="muted">Page {page} of {Math.ceil(total / SIZE)}</Text>
          <Button size="sm" variant="secondary" title="Next" disabled={page * SIZE >= total} onPress={() => setPage(page + 1)} />
        </View>
      ) : null}

      <Detail id={open} onClose={() => setOpen(null)} onChanged={refresh} />
      <Sheet open={segName !== null} onClose={() => setSegName(null)} title="Save as segment" subtitle={describeFilter(filter)} footer={<Button title="Save" onPress={saveSeg} disabled={!segName?.trim()} />}>
        <Input label="Segment name" value={segName ?? ''} onChangeText={setSegName} placeholder="e.g. Webinar buyers this month" autoFocus />
      </Sheet>
      <Sheet open={tagAll !== null} onClose={() => setTagAll(null)} title={`Tag ${total} people`} subtitle={describeFilter(filter)} footer={<Button title="Add tag" onPress={doTagAll} disabled={!tagAll?.trim()} />}>
        <Input label="Tag" value={tagAll ?? ''} onChangeText={setTagAll} placeholder="e.g. VIP" autoFocus />
      </Sheet>
    </View>
  );
}

function Row({ p, first, wide, onPress }: { p: TmPerson; first: boolean; wide: boolean; onPress: () => void }) {
  const live = p.services.find((s) => s.status === 'active') ?? p.services[0];
  const pill = live ? <TmPill label={live.status} kind={live.status} /> : <TmPill label={p.kind === 'customer' ? 'Customer' : 'Lead'} kind={p.kind === 'customer' ? 'active' : 'pending'} />;
  const border = { borderTopWidth: first ? 0 : 1, borderColor: 'rgba(128,128,128,0.15)' } as const;
  if (wide) {
    return (
      <Pressable onPress={onPress} style={[{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 12 }, border]}>
        <View style={{ flex: 2.2, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Avatar name={p.name || p.phone} size={34} />
          <View style={{ flex: 1 }}>
            <Text weight="600" numberOfLines={1}>{p.name || 'No name'}</Text>
            <Text variant="micro" tone="faint">{p.country || ''}{p.kind === 'lead' ? ' · Lead' : ''}</Text>
          </View>
        </View>
        <View style={{ flex: 2.4 }}>
          <Text variant="caption" numberOfLines={1}>{p.phone ? `+${p.phone}` : '—'}</Text>
          <Text variant="caption" tone="muted" numberOfLines={1}>{p.email}</Text>
        </View>
        <View style={{ flex: 2.6 }}>
          <Text variant="caption" weight="600" numberOfLines={2}>{live ? live.name : '—'}</Text>
          {p.services.length > 1 ? <Text variant="micro" tone="faint">+{p.services.length - 1} more</Text> : null}
        </View>
        <View style={{ flex: 1.2 }}>{pill}</View>
        <View style={{ flex: 1.6, flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
          {p.tags.slice(0, 3).map((t) => <Chip key={t} label={t} tone="accent" small />)}
        </View>
      </Pressable>
    );
  }
  return (
    <Pressable onPress={onPress} style={[{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 }, border]}>
      <Avatar name={p.name || p.phone} size={38} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text weight="700" numberOfLines={1}>{p.name || (p.phone ? `+${p.phone}` : p.email)}</Text>
        <Text variant="caption" tone="muted" numberOfLines={1}>{[p.phone ? `+${p.phone}` : '', p.email].filter(Boolean).join(' · ')}</Text>
        {live ? <Text variant="caption" tone="faint" numberOfLines={1}>{live.name}{p.services.length > 1 ? ` +${p.services.length - 1}` : ''}</Text> : null}
      </View>
      {pill}
    </Pressable>
  );
}

function Detail({ id, onClose, onChanged }: { id: string | null; onClose: () => void; onChanged: () => void }) {
  const channelId = useTmChannel();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: tmKeys.person(channelId, id ?? ''), queryFn: () => tmPerson(channelId!, id!), enabled: !!channelId && !!id });
  const [tag, setTag] = useState('');
  const [note, setNote] = useState('');
  const d = q.data;
  const reload = () => { void qc.invalidateQueries({ queryKey: tmKeys.person(channelId, id ?? '') }); onChanged(); };
  const addTag = async () => { if (!tag.trim() || !id) return; await tmTagPerson(channelId!, id, { add: [tag.trim()] }).catch((e: Error) => toast(e.message)); setTag(''); reload(); };
  const addNote = async () => { if (!note.trim() || !id) return; await tmNote(channelId!, id, { text: note.trim() }).catch((e: Error) => toast(e.message)); setNote(''); reload(); };
  return (
    <Sheet open={!!id} onClose={onClose} title={d?.name || 'Customer'} subtitle={d ? [d.phone ? `+${d.phone}` : '', d.email].filter(Boolean).join(' · ') : ''}>
      {!d ? <Loading /> : (
        <View style={{ gap: 16 }}>
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
            <Chip label={d.kind === 'customer' ? 'Customer' : 'Lead'} tone={d.kind === 'customer' ? 'success' : 'warning'} small />
            {d.country ? <Chip label={d.country} small /> : null}
            <Chip label={`since ${dateOf(d.createdAt)}`} small />
          </View>
          {d.services.length ? (
            <View style={{ gap: 6 }}>
              <Text variant="caption" weight="700" tone="muted">SERVICES</Text>
              {d.services.map((s) => (
                <View key={s.name} style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                  <Text style={{ flex: 1 }} numberOfLines={2}>{s.name}</Text>
                  <TmPill label={s.status} kind={s.status} />
                </View>
              ))}
            </View>
          ) : null}
          {d.webinars.length ? (
            <View style={{ gap: 6 }}>
              <Text variant="caption" weight="700" tone="muted">ZOOM SESSIONS</Text>
              {d.webinars.map((w) => <Text key={w.id}>{w.title}{w.attended ? ' · attended' : ''}{w.from ? ` · ${dateOf(w.from)}` : ''}</Text>)}
            </View>
          ) : null}
          <View style={{ gap: 6 }}>
            <Text variant="caption" weight="700" tone="muted">TAGS</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {d.tags.map((t) => <Chip key={t} label={`${t}  ✕`} tone="accent" small onPress={() => void tmTagPerson(channelId!, d.id, { remove: [t] }).then(reload)} />)}
            </View>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
              <View style={{ flex: 1 }}><Input value={tag} onChangeText={setTag} placeholder="Add a tag" onSubmitEditing={addTag} /></View>
              <Button size="sm" title="Add" onPress={addTag} disabled={!tag.trim()} />
            </View>
          </View>
          <View style={{ gap: 6 }}>
            <Text variant="caption" weight="700" tone="muted">NOTES</Text>
            {d.noteList.map((n) => (
              <Pressable key={n.id} onLongPress={() => void tmNote(channelId!, d.id, { remove: n.id }).then(reload)}>
                <Text>{n.text}</Text>
                <Text variant="micro" tone="faint">{dateOf(n.at)} · hold to delete</Text>
              </Pressable>
            ))}
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-end' }}>
              <View style={{ flex: 1 }}><Input value={note} onChangeText={setNote} placeholder="Write a note" multiline /></View>
              <Button size="sm" title="Save" onPress={addNote} disabled={!note.trim()} />
            </View>
          </View>
          {d.messages.length ? (
            <View style={{ gap: 6 }}>
              <Text variant="caption" weight="700" tone="muted">MESSAGES SENT FROM HERE</Text>
              {d.messages.map((m) => <Text key={m.id} variant="caption">{m.rule} · {m.status}{m.err ? ` (${m.err})` : ''} · {dateOf(m.at)}</Text>)}
            </View>
          ) : null}
          {d.history.length ? (
            <View style={{ gap: 6 }}>
              <Text variant="caption" weight="700" tone="muted">ACTIVITY</Text>
              {d.history.slice(0, 10).map((h, i) => <Text key={i} variant="caption" tone="muted">{h.type}{h.info ? ` · ${h.info}` : ''} · {dateOf(h.t)}</Text>)}
            </View>
          ) : null}
        </View>
      )}
    </Sheet>
  );
}
