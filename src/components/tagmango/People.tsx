/** The TagMango CRM list: customers and leads, filtered, ticked, tagged and noted. Separate from the WhatsApp contacts. */
import { ListSkeleton } from '@/components/ListSkeleton';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Platform, Pressable, View } from 'react-native';

import { Avatar, Input, Text } from '@/components/ui';
import { TM, TmButton as Button, TmCheck, TmChip as Chip, TmPill, TmRow, TmTable, TmTableHead, TmLoading as Loading, TmEmpty as EmptyState, TmDrawer as Sheet, useTmAccent } from './tm';
import { confirmAction } from '@/lib/dialog';
import { toast } from '@/lib/toast';
import { tmBulkTag, tmKeys, tmNote, tmPeople, tmPerson, tmSaveSegment, tmTagPerson, type TmFilter, type TmPerson } from '@/services/tagmango';
import { useDesktop } from '@/hooks/useDesktop';
import { dateOf, describeFilter, FilterEditor, useTmChannel } from './ui';

const SIZE = 40;

export function People({ filter, setFilter, message }: { filter: TmFilter; setFilter: (f: TmFilter) => void; message: (f: TmFilter) => void }) {
  const A = useTmAccent();
  const channelId = useTmChannel();
  const qc = useQueryClient();
  const desktop = useDesktop();
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(null);
  const [segName, setSegName] = useState<string | null>(null);
  const [tagAll, setTagAll] = useState<string | null>(null);
  const [sel, setSel] = useState<string[]>([]);
  const [everyone, setEveryone] = useState(false); // every match, not just the ticked ones
  const [sort, setSort] = useState<{ key: string; dir: 'asc' | 'desc' }>({ key: 'joined', dir: 'desc' });
  const key = { ...filter, page, sort };
  const q = useQuery({ queryKey: tmKeys.people(channelId, key), queryFn: () => tmPeople(channelId!, { ...filter, page, limit: SIZE, sort: sort.key, dir: sort.dir }), enabled: !!channelId, placeholderData: (p) => p });
  const refresh = () => void qc.invalidateQueries({ queryKey: ['tm', channelId] });
  const onSort = (k: string) => { setPage(1); setSort((x) => (x.key === k ? { key: k, dir: x.dir === 'asc' ? 'desc' : 'asc' } : { key: k, dir: k === 'name' ? 'asc' : 'desc' })); };
  const clear = () => { setSel([]); setEveryone(false); };
  const change = (f: TmFilter) => { setPage(1); clear(); setFilter(f); };
  const total = q.data?.total ?? 0;
  const rows = q.data?.rows ?? [];
  const ids = rows.map((r) => r.id);
  const pageAll = ids.length > 0 && ids.every((i) => sel.includes(i));
  const pageSome = ids.some((i) => sel.includes(i));
  const count = everyone ? total : sel.length;
  // What an action runs on: every match, or exactly the ticked people.
  const target: TmFilter = everyone ? filter : { kind: 'all', ids: sel };
  const aim = everyone ? describeFilter(filter) : describeFilter(target);
  const flip = (id: string) => { setEveryone(false); setSel((s) => (s.includes(id) ? s.filter((x) => x !== id) : [...s, id])); };
  const flipPage = () => { setEveryone(false); setSel((s) => (pageAll ? s.filter((x) => !ids.includes(x)) : [...new Set([...s, ...ids])])); };
  const scope = count > 0 ? target : filter;
  const scopeN = count > 0 ? count : total;

  const saveSeg = async () => {
    if (!segName?.trim() || !channelId) return;
    if (!everyone && sel.length) { toast('A saved segment keeps a filter, so it is saved from the current filters.'); }
    await tmSaveSegment(channelId, { name: segName.trim(), filter }).catch((e: Error) => toast(e.message));
    setSegName(null); toast('Segment saved'); refresh();
  };
  const doTagAll = async () => {
    const tag = tagAll?.trim();
    if (!tag || !channelId) return;
    const ok = await confirmAction({ title: `Tag ${scopeN} people?`, message: `${aim || describeFilter(scope)} get the tag ${tag}.`, confirmText: 'Add tag', cancelText: 'Cancel' });
    if (!ok) return;
    const r = await tmBulkTag(channelId, scope, { add: [tag] }).catch((e: Error) => { toast(e.message); return null; });
    setTagAll(null); if (r) toast(`Tagged ${r.changed} people`); refresh();
  };

  return (
    <View style={{ gap: 14 }}>
      <FilterEditor value={filter} onChange={change} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
        <Text weight="700" style={{ flex: 1, fontSize: 16 }}>{total.toLocaleString()} {total === 1 ? 'person' : 'people'}</Text>
        {count === 0 ? (
          <>
            <Button size="sm" variant="outline" title="Save as segment" onPress={() => setSegName('')} disabled={!total} />
            <Button size="sm" variant="secondary" title="Tag all" onPress={() => setTagAll('')} disabled={!total} />
            <Button size="sm" title="Message all" onPress={() => message(filter)} disabled={!total} />
          </>
        ) : null}
      </View>

      {count > 0 ? (
        <View pointerEvents="box-none" style={Platform.OS === 'web' ? ({ position: 'fixed', left: 0, right: 0, bottom: 20, zIndex: 60, alignItems: 'center', paddingHorizontal: 12 } as object) : { alignItems: 'center' }}>
          <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap', paddingVertical: 10, paddingHorizontal: 14, borderRadius: 18, backgroundColor: '#17171A', maxWidth: '100%' }, Platform.OS === 'web' ? ({ boxShadow: '0 12px 40px rgba(0,0,0,0.28)' } as object) : null]}>
            <View style={{ backgroundColor: A.orange, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4 }}><Text weight="700" style={{ color: A.onOrange }}>{count.toLocaleString()} selected</Text></View>
            {!everyone && total > count && pageAll ? <Pressable onPress={() => setEveryone(true)}><Text variant="caption" weight="700" style={{ color: '#FFB067' }}>Select all {total.toLocaleString()} matching</Text></Pressable> : null}
            <Button size="sm" title="Message" onPress={() => message(target)} />
            <Button size="sm" variant="light" title="Add tag" onPress={() => setTagAll('')} style={{ backgroundColor: '#fff' }} />
            <Button size="sm" variant="ghost" title="Save segment" onPress={() => setSegName('')} />
            <Pressable onPress={clear} hitSlop={8}><Text variant="caption" weight="600" style={{ color: '#fff' }}>Clear</Text></Pressable>
          </View>
        </View>
      ) : null}

      {q.isLoading ? <ListSkeleton /> : total === 0 ? (
        <EmptyState title="Nobody here yet" body="People appear when TagMango reports a signup, a lead or a purchase. Change the filters, or bring in existing customers from Settings." />
      ) : (
        <TmTable>
          {desktop ? <TmTableHead lead={<View style={{ width: 38 }}><TmCheck on={pageAll || everyone} partial={pageSome} onPress={flipPage} /></View>} sort={sort} onSort={onSort} cols={[{ label: 'Customer', flex: 2.3, key: 'name' }, { label: 'Contact', flex: 2.3 }, { label: 'Service', flex: 2.6 }, { label: 'Joined', flex: 1.2, key: 'joined' }, { label: 'Expires', flex: 1.2, key: 'expires' }, { label: 'Status', flex: 1.1, key: 'status' }]} /> : null}
          {rows.map((p, i) => <Row key={p.id} p={p} first={i === 0} wide={desktop} on={everyone || sel.includes(p.id)} onTick={() => flip(p.id)} onPress={() => setOpen(p.id)} />)}
        </TmTable>
      )}
      {total > SIZE ? (
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Button size="sm" variant="outline" title="Previous" disabled={page <= 1} onPress={() => setPage(page - 1)} />
          <Text variant="caption" tone="muted">Page {page} of {Math.ceil(total / SIZE)}</Text>
          <Button size="sm" variant="outline" title="Next" disabled={page * SIZE >= total} onPress={() => setPage(page + 1)} />
        </View>
      ) : null}

      <Detail id={open} onClose={() => setOpen(null)} onChanged={refresh} />
      <Sheet open={segName !== null} onClose={() => setSegName(null)} title="Save as segment" subtitle={describeFilter(filter)} footer={<Button title="Save" onPress={saveSeg} disabled={!segName?.trim()} />}>
        <Input label="Segment name" value={segName ?? ''} onChangeText={setSegName} placeholder="e.g. Webinar buyers this month" autoFocus />
      </Sheet>
      <Sheet open={tagAll !== null} onClose={() => setTagAll(null)} title={`Tag ${scopeN.toLocaleString()} people`} subtitle={describeFilter(scope)} footer={<Button title="Add tag" onPress={doTagAll} disabled={!tagAll?.trim()} />}>
        <Input label="Tag" value={tagAll ?? ''} onChangeText={setTagAll} placeholder="e.g. VIP" autoFocus />
      </Sheet>
    </View>
  );
}

function Expiry({ s }: { s?: TmPerson['services'][number] }) {
  if (s?.lifetime) return <Text variant="caption" tone="muted">Lifetime</Text>;
  if (!s?.expiresAt) return <Text variant="caption" tone="faint">—</Text>;
  const left = s.expiresAt - new Date().getTime();
  return <Text variant="caption" style={{ color: left < 0 ? TM.red : left < 30 * 86400000 ? TM.amber : undefined }}>{new Date(s.expiresAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</Text>;
}

function Row({ p, first, wide, on, onTick, onPress }: { p: TmPerson; first: boolean; wide: boolean; on: boolean; onTick: () => void; onPress: () => void }) {
  const A = useTmAccent();
  const live = p.services.find((s) => s.status === 'active') ?? p.services[0];
  const pill = live ? <TmPill label={live.status} kind={live.status} /> : <TmPill label={p.kind === 'customer' ? 'Customer' : 'Lead'} kind={p.kind === 'customer' ? 'active' : 'pending'} />;
  const base = { borderTopWidth: first ? 0 : 1, borderColor: 'rgba(128,128,128,0.15)', backgroundColor: on ? A.orangeSoft + '88' : 'transparent' } as const;
  if (wide) {
    return (
      <TmRow onPress={onPress} style={[{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 12 }, base]}>
        <View style={{ width: 38 }}><TmCheck on={on} onPress={onTick} /></View>
        <View style={{ flex: 2.3, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Avatar name={p.name || p.phone} size={36} />
          <View style={{ flex: 1, gap: 2 }}>
            <Text weight="600" numberOfLines={1}>{p.name || 'No name'}</Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flexWrap: 'wrap' }}>
              <Text variant="micro" tone="faint">{p.country || ''}{p.kind === 'lead' ? ' · Lead' : ''}</Text>
              {p.tags.slice(0, 2).map((t) => <Chip key={t} label={t} tone="accent" small />)}
            </View>
          </View>
        </View>
        <View style={{ flex: 2.3 }}>
          <Text variant="caption" numberOfLines={1}>{p.phone ? `+${p.phone}` : '—'}</Text>
          <Text variant="caption" tone="muted" numberOfLines={1}>{p.email}</Text>
        </View>
        <View style={{ flex: 2.6 }}>
          <Text variant="caption" weight="600" numberOfLines={2}>{live ? live.name : '—'}</Text>
          {p.services.length > 1 ? <Text variant="micro" tone="faint" numberOfLines={1}>also {p.services.slice(1, 3).map((x) => x.name).join(', ')}{p.services.length > 3 ? ` +${p.services.length - 3}` : ''}</Text> : null}
        </View>
        <View style={{ flex: 1.2 }}><Text variant="caption" tone="muted">{p.createdAt ? new Date(p.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}</Text></View>
        <View style={{ flex: 1.2 }}><Expiry s={live} /></View>
        <View style={{ flex: 1.1 }}>{pill}</View>
      </TmRow>
    );
  }
  return (
    <Pressable onPress={onPress} style={[{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 }, base]}>
      <TmCheck on={on} onPress={onTick} />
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
              <Text variant="caption" weight="700" tone="muted">Services</Text>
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
              <Text variant="caption" weight="700" tone="muted">Zoom sessions</Text>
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
            <Text variant="caption" weight="700" tone="muted">Notes</Text>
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
              <Text variant="caption" weight="700" tone="muted">Messages sent from here</Text>
              {d.messages.map((m) => <Text key={m.id} variant="caption">{m.rule} · {m.status}{m.err ? ` (${m.err})` : ''} · {dateOf(m.at)}</Text>)}
            </View>
          ) : null}
          {d.history.length ? (
            <View style={{ gap: 6 }}>
              <Text variant="caption" weight="700" tone="muted">Activity</Text>
              {d.history.slice(0, 10).map((h, i) => <Text key={i} variant="caption" tone="muted">{h.type}{h.info ? ` · ${h.info}` : ''} · {dateOf(h.t)}</Text>)}
            </View>
          ) : null}
        </View>
      )}
    </Sheet>
  );
}
