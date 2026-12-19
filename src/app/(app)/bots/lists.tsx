/**
 * Lists: small tables that bots hand out from (coupon codes, appointment slots), look up in
 * (branches by PIN code) or add rows to. Kept here, no spreadsheet needed.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { ChevronLeft, ClipboardPaste, Plus, RotateCcw, Trash2, X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Button, Screen, Skeleton, Text } from '@/components/ui';
import { useDesktop } from '@/hooks/useDesktop';
import { confirmAction } from '@/lib/dialog';
import { toast } from '@/lib/toast';
import { getList, listKeys, listLists, listSlug, removeList, saveList, type BotListRow } from '@/services/bots';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';

const STARTERS: { name: string; cols: string[]; blurb: string; rows: BotListRow[] }[] = [
  { name: 'coupons', cols: ['code', 'discount'], blurb: 'One code per customer', rows: [{ code: 'WELCOME10', discount: '10%' }, { code: 'WELCOME11', discount: '10%' }] },
  { name: 'slots', cols: ['date', 'time'], blurb: 'Appointment or demo slots', rows: [{ date: '2026-12-22', time: '11:00' }, { date: '2026-12-22', time: '15:00' }] },
  { name: 'branches', cols: ['pin_code', 'branch', 'phone'], blurb: 'Find the nearest branch', rows: [{ pin_code: '431001', branch: 'Aurangabad', phone: '' }] },
];

export default function ListsScreen() {
  const { colors } = useTheme();
  const desktop = useDesktop();
  const { channelId, channelName } = useWhatsAppConfig();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: listKeys.all(channelId), queryFn: () => listLists(channelId!), enabled: !!channelId });
  const [open, setOpen] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [newCols, setNewCols] = useState<string[]>(['']);
  const heroIcon = desktop ? colors.text : colors.onHero;
  const refresh = () => void qc.invalidateQueries({ queryKey: ['botlists', channelId] });

  const create = async (name: string, cols: string[], rows: BotListRow[] = []) => {
    const slug = listSlug(name);
    if (!slug) return toast('Give the list a name');
    if (!cols.length) return toast('Add at least one column, e.g. code');
    if (q.data?.some((l) => l.name === slug)) { setOpen(slug); return; }
    try { await saveList(channelId!, slug, cols, rows); refresh(); setOpen(slug); setNewName(''); setNewCols(['']); }
    catch (e) { toast(e instanceof Error ? e.message : 'Could not create the list'); }
  };

  return (
    <Screen title="Lists for bots" subtitle={channelName ? `Coupons, slots and other small lists on ${channelName}` : 'Coupons, slots and other small lists'} hero back={false} scroll maxWidth={1000} onRefresh={() => q.refetch()}
      actions={[{ label: 'All bots', icon: <ChevronLeft size={18} color={heroIcon} />, onPress: () => router.push('/(app)/bots') }]}>
      <View style={{ gap: 14, padding: 16 }}>
        <Text tone="muted">A list is a small table your bots use: hand out the next coupon code, book the next free slot, or find a branch by PIN code. Bots mark each row they hand out, so nobody gets the same one twice.</Text>
        {q.isLoading ? <Skeleton h={80} /> : null}
        {(q.data ?? []).map((l) => (
          <View key={l.name} style={[styles.card, { borderColor: open === l.name ? colors.primary : colors.border, backgroundColor: colors.surface }]}>
            <Pressable onPress={() => setOpen(open === l.name ? null : l.name)} style={styles.head}>
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong">{l.name.replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase())}</Text>
                <Text variant="caption" tone="muted">{`${l.cols.join(' · ')} — ${l.count} row${l.count === 1 ? '' : 's'}, ${l.unused} not given out yet`}</Text>
              </View>
              <Text variant="caption" tone="primary">{open === l.name ? 'Close' : 'Open'}</Text>
            </Pressable>
            {open === l.name && channelId ? <ListEditor channelId={channelId} name={l.name} onSaved={refresh} onRemoved={() => { setOpen(null); refresh(); }} /> : null}
          </View>
        ))}
        {!q.isLoading && !(q.data ?? []).length ? (
          <View style={{ gap: 8 }}>
            <Text variant="bodyStrong">Start with one of these</Text>
            <View style={styles.wrap}>
              {STARTERS.map((s) => (
                <Pressable key={s.name} onPress={() => void create(s.name, s.cols, s.rows)} style={[styles.starter, { borderColor: colors.border, backgroundColor: colors.surface }]}>
                  <Text variant="bodyStrong">{s.name}</Text>
                  <Text variant="caption" tone="muted">{s.blurb}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}
        <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface, padding: 12, gap: 8 }]}>
          <Text variant="bodyStrong">New list</Text>
          <TextInput value={newName} onChangeText={setNewName} placeholder="List name, e.g. Diwali coupons" accessibilityLabel="List name" placeholderTextColor={colors.textMuted} style={[styles.input, { borderColor: colors.border, color: colors.text }]} />
          <Text variant="caption" tone="muted">Columns (what each row holds)</Text>
          {newCols.map((c, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
              <TextInput value={c} onChangeText={(v) => setNewCols(newCols.map((x, k) => (k === i ? v : x)))} placeholder={i === 0 ? 'e.g. Code' : i === 1 ? 'e.g. Discount' : 'Column name'} accessibilityLabel={`Column ${i + 1}`} placeholderTextColor={colors.textMuted} style={[styles.input, { flex: 1, borderColor: colors.border, color: colors.text }]} />
              {newCols.length > 1 ? <Pressable onPress={() => setNewCols(newCols.filter((_, k) => k !== i))} accessibilityRole="button" accessibilityLabel={`Remove column ${i + 1}`} hitSlop={8}><X size={16} color={colors.textMuted} /></Pressable> : null}
            </View>
          ))}
          <View style={styles.wrap}>
            <Button size="sm" variant="secondary" title="Add a column" icon={<Plus size={14} color={colors.text} />} onPress={() => setNewCols([...newCols, ''])} />
            <Button size="sm" title="Create list" onPress={() => void create(newName, newCols.map((c) => c.trim()).filter(Boolean))} />
          </View>
        </View>
      </View>
    </Screen>
  );
}

function ListEditor({ channelId, name, onSaved, onRemoved }: { channelId: string; name: string; onSaved: () => void; onRemoved: () => void }) {
  const { colors } = useTheme();
  const q = useQuery({ queryKey: listKeys.one(channelId, name), queryFn: () => getList(channelId, name) });
  const [cols, setCols] = useState<string[]>([]);
  const [rows, setRows] = useState<BotListRow[]>([]);
  const [dirty, setDirty] = useState(false);
  const [paste, setPaste] = useState<string | null>(null);
  const [newCol, setNewCol] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (q.data && !dirty) { setCols(q.data.cols); setRows(q.data.rows); } }, [q.data, dirty]);
  const edit = (f: () => void) => { f(); setDirty(true); };

  const save = async () => {
    setBusy(true);
    try { await saveList(channelId, name, cols, rows); setDirty(false); onSaved(); void q.refetch(); toast('List saved'); }
    catch (e) { toast(e instanceof Error ? e.message : 'Could not save'); }
    setBusy(false);
  };
  const addPasted = () => {
    const lines = (paste ?? '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    const split = (l: string) => (l.includes('\t') ? l.split('\t') : l.split(',')).map((x) => x.trim());
    let body = lines;
    // A first line that repeats the column names is a header: skip it.
    if (lines.length && split(lines[0]).map((x) => x.toLowerCase()).join('|') === cols.map((c) => c.toLowerCase()).join('|')) body = lines.slice(1);
    const add = body.map((l) => { const v = split(l); return Object.fromEntries(cols.map((c, i) => [c, v[i] ?? ''])) as BotListRow; });
    edit(() => setRows([...rows, ...add]));
    setPaste(null);
    toast(`${add.length} row${add.length === 1 ? '' : 's'} added. Save to keep them.`);
  };
  const remove = async () => {
    if (!(await confirmAction({ title: `Delete the list “${name}”?`, message: 'Bots that use it will fail at that step until you pick another list.', confirmText: 'Delete', cancelText: 'Keep it', destructive: true }))) return;
    try { await removeList(channelId, name); onRemoved(); } catch (e) { toast(e instanceof Error ? e.message : 'Could not delete'); }
  };

  if (q.isLoading) return <Skeleton h={60} />;
  const used = rows.filter((r) => r._usedBy).length;
  return (
    <View style={{ gap: 10, padding: 12, paddingTop: 0 }}>
      <ScrollView horizontal>
        <View>
          <View style={[styles.tr, { borderBottomColor: colors.border }]}>
            {cols.map((c) => (
              <View key={c} style={[styles.td, { flexDirection: 'row', alignItems: 'center', gap: 4 }]}>
                <Text variant="caption" weight="700" style={{ flex: 1 }}>{c}</Text>
                {cols.length > 1 ? <Pressable onPress={() => edit(() => setCols(cols.filter((x) => x !== c)))} accessibilityRole="button" accessibilityLabel={`Remove the column ${c}`} hitSlop={8}><X size={12} color={colors.textMuted} /></Pressable> : null}
              </View>
            ))}
            <View style={[styles.td, { width: 150 }]}><Text variant="caption" weight="700">Given to</Text></View>
            <View style={{ width: 32 }} />
          </View>
          {rows.slice(0, 300).map((r, i) => (
            <View key={i} style={[styles.tr, { borderBottomColor: colors.border }]}>
              {cols.map((c) => (
                <TextInput key={c} value={r[c] ?? ''} onChangeText={(v) => edit(() => setRows(rows.map((x, k) => (k === i ? { ...x, [c]: v } : x))))} style={[styles.td, styles.cell, { color: colors.text, borderColor: colors.border }]} />
              ))}
              <View style={[styles.td, { width: 150, flexDirection: 'row', alignItems: 'center', gap: 4 }]}>
                <Text variant="micro" tone={r._usedBy ? 'default' : 'muted'} style={{ flex: 1 }}>{r._usedBy ? `+${r._usedBy}` : 'Not yet'}</Text>
                {r._usedBy ? <Pressable accessibilityRole="button" accessibilityLabel="Make this row free again" hitSlop={8} onPress={() => edit(() => setRows(rows.map((x, k) => (k === i ? (({ _usedBy: _u, _usedAt: _a, ...rest }) => rest as BotListRow)(x) : x))))}><RotateCcw size={13} color={colors.textMuted} /></Pressable> : null}
              </View>
              <Pressable style={{ width: 32, alignItems: 'center' }} accessibilityRole="button" accessibilityLabel="Delete this row" hitSlop={6} onPress={() => edit(() => setRows(rows.filter((_, k) => k !== i)))}><Trash2 size={14} color={colors.danger} /></Pressable>
            </View>
          ))}
        </View>
      </ScrollView>
      {rows.length > 300 ? <Text variant="caption" tone="muted">{`Showing the first 300 of ${rows.length} rows.`}</Text> : null}
      <Text variant="caption" tone="muted">{`${rows.length} rows · ${used} given out · up to 2,000 rows`}</Text>
      <View style={styles.wrap}>
        <Button size="sm" variant="secondary" title="Add a row" icon={<Plus size={14} color={colors.text} />} onPress={() => edit(() => setRows([...rows, Object.fromEntries(cols.map((c) => [c, ''])) as BotListRow]))} />
        <Button size="sm" variant="secondary" title="Paste many rows" icon={<ClipboardPaste size={14} color={colors.text} />} onPress={() => setPaste('')} />
        <TextInput value={newCol} onChangeText={setNewCol} placeholder="New column name" accessibilityLabel="New column name" placeholderTextColor={colors.textMuted} onSubmitEditing={() => { const c = newCol.trim(); if (c && !cols.includes(c)) edit(() => setCols([...cols, c])); setNewCol(''); }} style={[styles.input, { borderColor: colors.border, color: colors.text, width: 160, height: 36 }]} />
        <Button size="sm" variant="secondary" title="Add column" icon={<Plus size={14} color={colors.text} />} disabled={!newCol.trim()} onPress={() => { const c = newCol.trim(); if (c && !cols.includes(c)) edit(() => setCols([...cols, c])); setNewCol(''); }} />
      </View>
      {paste !== null ? (
        <View style={{ gap: 6 }}>
          <TextInput value={paste} onChangeText={setPaste} multiline placeholder={`Paste from Excel or Google Sheets, one row per line, in this column order: ${cols.join(', ')}`} placeholderTextColor={colors.textMuted} style={[styles.input, { borderColor: colors.border, color: colors.text, minHeight: 110, textAlignVertical: 'top' }]} />
          <View style={styles.wrap}>
            <Button size="sm" title="Add these rows" onPress={addPasted} />
            <Button size="sm" variant="ghost" title="Cancel" onPress={() => setPaste(null)} />
          </View>
        </View>
      ) : null}
      <View style={[styles.wrap, { justifyContent: 'space-between' }]}>
        <Button size="sm" title={busy ? 'Saving…' : dirty ? 'Save changes' : 'Saved'} disabled={!dirty || busy} onPress={() => void save()} />
        <Button size="sm" variant="ghost" title="Delete list" onPress={() => void remove()} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 14, overflow: 'hidden' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  starter: { borderWidth: 1, borderRadius: 12, padding: 12, minWidth: 180, gap: 2 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8 },
  tr: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, alignItems: 'center' },
  td: { width: 160, paddingHorizontal: 6, paddingVertical: 6 },
  cell: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 6, marginHorizontal: 3, marginVertical: 3, width: 154 },
});

/** Any error on this screen shows "Something went wrong / Try again" here, and the rest of the app keeps working. */
export { ScreenErrorBoundary as ErrorBoundary } from '@/components/ScreenErrorBoundary';
