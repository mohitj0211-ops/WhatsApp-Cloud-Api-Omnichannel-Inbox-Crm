/** What the agent knows: notes, questions and answers, web pages, files and price lists. */
import { useMutation, useQuery } from '@tanstack/react-query';
import * as DocumentPicker from 'expo-document-picker';
import { BookOpen, FileText, Globe, ListChecks, RefreshCw, Search, Table, Trash2, Upload } from 'lucide-react-native';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Button, Card, Row, SegmentedControl, Text } from '@/components/ui';
import { confirmAction, showAlert } from '@/lib/dialog';
import { toast } from '@/lib/toast';
import { addKnowledge, editKnowledge, fileToBase64, getKnowledge, refreshKnowledge, removeKnowledge, searchKnowledge, type AddKnowledge, type KnowledgeItem } from '@/services/agents';
import { useTheme } from '@/theme/ThemeProvider';

import { Field, Pills } from './parts';

type Kind = 'text' | 'faq' | 'url' | 'file' | 'csv';
const KIND_LABEL: Record<Kind, string> = { text: 'Note', faq: 'Questions & answers', url: 'Web page', file: 'File', csv: 'Price list' };

const readWhen = (t: number) => {
  const days = Math.floor((Date.now() - t) / 864e5);
  return days <= 0 ? 'Read today' : days === 1 ? 'Read yesterday' : `Read ${days} days ago`;
};
export function KnowledgePanel({ channelId, agentId, items, onChanged }: { channelId: string; agentId: string; items: KnowledgeItem[]; onChanged: () => void }) {
  const { colors } = useTheme();
  const [kind, setKind] = useState<Kind>('text');
  const [title, setTitle] = useState('');
  const [text, setText] = useState('');
  const [url, setUrl] = useState('');
  const [wholeSite, setWholeSite] = useState(true);
  const [faqs, setFaqs] = useState<{ q: string; a: string }[]>([{ q: '', a: '' }]);
  const [open, setOpen] = useState<string | null>(null);
  const [rereading, setRereading] = useState<string | null>(null);
  const reread = async (it: KnowledgeItem) => {
    setRereading(it.id);
    try { const r = await refreshKnowledge(channelId, agentId, it.id); onChanged(); toast(r.changed ? 'Read again: the website changed, so the agent now uses the new text. Run the exam again to check its answers.' : 'Read again: nothing changed on the website.'); }
    catch (e) { showAlert('Could not read it again', (e as Error).message); onChanged(); }
    finally { setRereading(null); }
  };
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<{ title: string; text: string }[] | null>(null);

  const add = useMutation({
    mutationFn: (body: AddKnowledge) => addKnowledge(channelId, agentId, body),
    onSuccess: (r) => {
      toast(`Learned “${r.title}”`);
      setTitle(''); setText(''); setUrl(''); setFaqs([{ q: '', a: '' }]);
      onChanged();
    },
    onError: (e: Error) => showAlert('Could not add that', e.message),
  });

  const pickFile = async () => {
    const res = await DocumentPicker.getDocumentAsync({
      type: ['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'text/plain', 'text/csv', 'text/comma-separated-values', 'application/vnd.ms-excel'],
      copyToCacheDirectory: true,
    });
    const a = res.canceled ? null : res.assets[0];
    if (!a) return;
    if ((a.size ?? 0) > 10_000_000) return showAlert('That file is too big', 'Files up to 10 MB can be added. Split a very long document into smaller parts.');
    try {
      const fileBase64 = await fileToBase64(a.uri, (a as { file?: Blob }).file ?? null);
      add.mutate({ kind: 'file', fileName: a.name, fileBase64, title: title.trim() || undefined });
    } catch (e) {
      showAlert('Could not read that file', (e as Error).message);
    }
  };

  const submit = () => {
    if (kind === 'text') return add.mutate({ kind: 'text', title: title.trim() || 'Note', text });
    if (kind === 'csv') return add.mutate({ kind: 'csv', title: title.trim() || 'Price list', text });
    if (kind === 'url') return add.mutate({ kind: 'url', url: url.trim(), title: title.trim() || undefined, pages: wholeSite ? 10 : 1 });
    if (kind === 'faq') return add.mutate({ kind: 'faq', title: title.trim() || undefined, faqs: faqs.filter((f) => f.q.trim() && f.a.trim()) });
  };
  const ready = kind === 'text' || kind === 'csv' ? text.trim().length > 0 : kind === 'url' ? /^(https?:\/\/)?[^\s/]+\.[^\s]+/i.test(url.trim()) : kind === 'faq' ? faqs.some((f) => f.q.trim() && f.a.trim()) : true;

  const remove = async (it: KnowledgeItem) => {
    const ok = await confirmAction({ title: `Forget “${it.title}”?`, message: 'The agent stops using this. You can add it again any time.', confirmText: 'Forget', cancelText: 'Cancel', destructive: true });
    if (!ok) return;
    await removeKnowledge(channelId, agentId, it.id).then(onChanged).catch((e: Error) => showAlert('Failed', e.message));
  };

  const find = async () => {
    if (!q.trim()) return;
    const r = await searchKnowledge(channelId, agentId, q.trim()).catch((e: Error) => { showAlert('Failed', e.message); return null; });
    setHits(r ? r.hits.map((h) => ({ title: h.title, text: h.text })) : null);
  };

  const icon = (k: string) => {
    const p = { size: 18, color: colors.primary };
    return k === 'url' ? <Globe {...p} /> : k === 'faq' ? <ListChecks {...p} /> : k === 'csv' ? <Table {...p} /> : k === 'file' ? <FileText {...p} /> : <BookOpen {...p} />;
  };

  return (
    <View style={{ gap: 16 }}>
      <Card>
        <Text variant="h3">Teach your agent</Text>
        <Text variant="caption" tone="muted" style={{ marginBottom: 12 }}>
          Add what customers ask about: prices, timings, courses, policies. The agent only uses what is here and in its setup, and never makes up prices.
        </Text>
        <SegmentedControl<Kind>
          value={kind}
          onChange={setKind}
          options={[{ value: 'text', label: 'Note' }, { value: 'faq', label: 'Q&A' }, { value: 'url', label: 'Website' }, { value: 'file', label: 'File' }, { value: 'csv', label: 'Prices' }]}
        />
        <View style={{ gap: 12, marginTop: 12 }}>
          {kind !== 'faq' ? <Field label="Name (optional)" value={title} onChange={setTitle} placeholder={kind === 'csv' ? 'Price list' : 'For example: Course fees'} /> : null}
          {kind === 'text' ? <Field label="What should it know?" value={text} onChange={setText} lines={8} placeholder="Paste or type anything: fees, batch timings, address, refund policy…" /> : null}
          {kind === 'csv' ? (
            <Field label="Products and prices" hint="Copy the rows from Excel or Google Sheets and paste them here, with the heading row first. Prices like 2,999 are fine." value={text} onChange={setText} lines={8} placeholder={'Product, Price, Details\nBaby massage course, 2999, 6 weeks online'} />
          ) : null}
          {kind === 'url' ? <Field label="Website address" hint="The agent reads it now and again every week, so price or timing changes reach it." value={url} onChange={setUrl} keyboard="url" placeholder="www.yourwebsite.com" /> : null}
          {kind === 'url' ? (
            <Pills options={[{ value: 'site', label: 'Read up to 10 pages of my site' }, { value: 'page', label: 'Only this page' }]} value={[wholeSite ? 'site' : 'page']} onChange={([v]) => setWholeSite(v === 'site')} />
          ) : null}
          {kind === 'url' && add.isPending && wholeSite ? <Text variant="caption" tone="muted">Reading your pages… this can take up to a minute.</Text> : null}
          {kind === 'file' ? <Text variant="caption" tone="muted">PDF, Word (.docx), CSV or text files, up to 10 MB. The text is read out of the file; pictures inside are skipped.</Text> : null}
          {kind === 'faq'
            ? faqs.map((f, i) => (
                <Card key={i} elevated={false} style={{ backgroundColor: colors.surfaceAlt, gap: 8 }}>
                  <Field label={`Question ${i + 1}`} value={f.q} onChange={(v) => setFaqs(faqs.map((x, j) => (j === i ? { ...x, q: v } : x)))} placeholder="What are the batch timings?" />
                  <Field label="Answer" value={f.a} onChange={(v) => setFaqs(faqs.map((x, j) => (j === i ? { ...x, a: v } : x)))} lines={3} placeholder="Morning 10–11 am and evening 6–7 pm, Monday to Friday." />
                  {faqs.length > 1 ? <Button size="sm" variant="ghost" title="Remove this one" onPress={() => setFaqs(faqs.filter((_, j) => j !== i))} /> : null}
                </Card>
              ))
            : null}
          {kind === 'faq' && faqs.length < 50 ? <Button size="sm" variant="outline" title="Add another question" onPress={() => setFaqs([...faqs, { q: '', a: '' }])} /> : null}
          {kind === 'file' ? (
            <Button title="Choose a file" icon={<Upload size={18} color={colors.onPrimary} />} loading={add.isPending} onPress={pickFile} />
          ) : (
            <Button title={kind === 'url' ? (wholeSite ? 'Read my site' : 'Read this page') : 'Add to knowledge'} loading={add.isPending} disabled={!ready} onPress={submit} />
          )}
        </View>
      </Card>

      <Card>
        <Text variant="h3">What it knows ({items.length})</Text>
        {!items.length ? <Text tone="muted" style={{ marginTop: 6 }}>Nothing yet. Add a note or your website above.</Text> : null}
        {items.map((it) => (
          <Pressable key={it.id} onPress={() => setOpen(it.id)} style={[st.row, { borderColor: colors.border }]}>
            {icon(it.kind)}
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong" numberOfLines={1}>{it.title}</Text>
              <Text variant="micro" tone="muted" numberOfLines={1}>
                {KIND_LABEL[it.kind] ?? 'Note'} · {it.chars.toLocaleString()} characters{it.source ? ` · ${it.source}` : ''}
              </Text>
              {it.kind === 'url' ? <Text variant="micro" tone={it.readError ? 'danger' : 'muted'} numberOfLines={2}>{readWhen(it.readAt ?? it.at)}{it.readError ? ` · Last try: ${it.readError}` : ' · read again by itself every week'}</Text> : null}
            </View>
            {it.kind === 'url' ? (
              <Pressable hitSlop={8} disabled={rereading === it.id} onPress={() => void reread(it)} accessibilityRole="button" accessibilityLabel={`Read ${it.title} again`} style={{ opacity: rereading === it.id ? 0.4 : 1, marginRight: 10 }}>
                <RefreshCw size={18} color={colors.primaryText} />
              </Pressable>
            ) : null}
            <Pressable hitSlop={8} onPress={() => void remove(it)} accessibilityLabel={`Forget ${it.title}`}>
              <Trash2 size={18} color={colors.danger} />
            </Pressable>
          </Pressable>
        ))}
      </Card>

      {items.length ? (
        <Card>
          <Text variant="h3">Check what it finds</Text>
          <Text variant="caption" tone="muted" style={{ marginBottom: 8 }}>Type a customer question to see which parts of its knowledge it would read before answering.</Text>
          <Row>
            <View style={{ flex: 1 }}>
              <Field label="" value={q} onChange={setQ} placeholder="How much is the course?" />
            </View>
            <Button size="sm" variant="secondary" icon={<Search size={16} color={colors.primaryText} />} title="Find" onPress={() => void find()} style={{ marginTop: 14 }} />
          </Row>
          {hits ? (
            hits.length ? hits.map((h, i) => (
              <View key={i} style={[st.hit, { backgroundColor: colors.surfaceAlt }]}>
                <Text variant="caption" tone="primary">{h.title}</Text>
                <Text variant="caption" numberOfLines={5}>{h.text}</Text>
              </View>
            )) : <Text tone="muted" style={{ marginTop: 8 }}>Nothing matches. Add this to its knowledge so it can answer.</Text>
          ) : null}
        </Card>
      ) : null}

      {open ? <DocViewer channelId={channelId} agentId={agentId} docId={open} onClose={() => setOpen(null)} onSaved={onChanged} /> : null}
    </View>
  );
}

function DocViewer({ channelId, agentId, docId, onClose, onSaved }: { channelId: string; agentId: string; docId: string; onClose: () => void; onSaved: () => void }) {
  const { colors } = useTheme();
  const q = useQuery({ queryKey: ['agents', channelId, agentId, 'doc', docId], queryFn: () => getKnowledge(channelId, agentId, docId) });
  const [edit, setEdit] = useState<{ title: string; text: string } | null>(null);
  const save = useMutation({
    mutationFn: () => editKnowledge(channelId, agentId, docId, edit!),
    onSuccess: () => { toast('Saved'); onSaved(); void q.refetch(); setEdit(null); },
    onError: (e: Error) => showAlert('Could not save', e.message),
  });
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={st.scrim} onPress={onClose}>
        <Pressable style={[st.sheet, { backgroundColor: colors.surface }]} onPress={(e) => e.stopPropagation()}>
          {!q.data ? (
            <Text tone="muted">{q.isError ? (q.error as Error).message : 'Loading…'}</Text>
          ) : edit ? (
            <ScrollView contentContainerStyle={{ gap: 12 }}>
              <Field label="Name" value={edit.title} onChange={(v) => setEdit({ ...edit, title: v })} />
              <Field label="What it knows" value={edit.text} onChange={(v) => setEdit({ ...edit, text: v })} lines={14} />
              <Row style={{ justifyContent: 'flex-end' }}>
                <Button variant="ghost" title="Cancel" onPress={() => setEdit(null)} />
                <Button title="Save" loading={save.isPending} onPress={() => save.mutate()} />
              </Row>
            </ScrollView>
          ) : (
            <>
              <Text variant="h3">{q.data.title}</Text>
              {q.data.source ? <Text variant="micro" tone="muted">{q.data.source}</Text> : null}
              <ScrollView style={{ maxHeight: 420, marginVertical: 12 }}>
                <Text variant="caption">{q.data.text}</Text>
              </ScrollView>
              <Row style={{ justifyContent: 'flex-end' }}>
                <Button variant="ghost" title="Close" onPress={onClose} />
                <Button variant="secondary" title="Edit" onPress={() => setEdit({ title: q.data!.title, text: q.data!.text })} />
              </Row>
            </>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  hit: { borderRadius: 10, padding: 10, marginTop: 8, gap: 2 },
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 16 },
  sheet: { borderRadius: 16, padding: 16, maxWidth: 640, width: '100%', alignSelf: 'center', maxHeight: '90%' },
});
