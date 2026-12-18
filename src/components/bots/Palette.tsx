/**
 * The left column of the bot editor, app-first: pick an app (WhatsApp, Google Sheets, Meta Ads,
 * AI…) from a grid, then one of its triggers or actions. Search looks across every app at once.
 */
import { ChevronLeft, Lock, Search } from 'lucide-react-native';
import { useMemo, useState, type ComponentType } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Blocks, Clock, FileSpreadsheet, Megaphone, MessageCircle, Radio, Sparkles, Tag, Webhook, Workflow } from 'lucide-react-native';

import { Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { ACTION_GROUPS, TRIGGER_GROUPS, type ActionDef, type TriggerDef } from './catalog';
import { useConnections, type AppKey } from './ConnectDrawer';

type Item = TriggerDef | ActionDef;
type Tile = { id: string; name: string; sub: string; color: string; Icon: ComponentType<{ size?: number; color?: string }>; items: Item[]; conn?: AppKey };
const idOf = (i: Item) => ('kind' in i ? i.kind : i.key);

/** Which app an item belongs to (others stay in their own group). */
const APP_OF: Record<string, string> = { sheet_row: 'google', sheets: 'google', ctwa: 'meta', meta_event: 'meta', ai_reply: 'ai', ai_router: 'ai', ai_agent: 'ai', webhook: 'webhook' };
const APPS: Record<string, Omit<Tile, 'items' | 'id'>> = {
  google: { name: 'Google Sheets', sub: 'Rows in and out', color: '#16A34A', Icon: FileSpreadsheet, conn: 'google' },
  meta: { name: 'Meta Ads', sub: 'Click-to-WhatsApp ads', color: '#2563EB', Icon: Megaphone, conn: 'meta' },
  ai: { name: 'AI', sub: 'Answers and understanding', color: '#7C3AED', Icon: Sparkles, conn: 'ai' },
  webhook: { name: 'Webhook / API', sub: 'Connect any other app', color: '#0891B2', Icon: Webhook },
};
const GROUP_LOOK: Record<string, Omit<Tile, 'items' | 'id'>> = {
  Messages: { name: 'WhatsApp messages', sub: 'Texts, media, buttons, lists', color: '#059669', Icon: MessageCircle },
  Ask: { name: 'Ask the customer', sub: 'Collect answers', color: '#7C3AED', Icon: Blocks },
  'Ads & broadcasts': { name: 'Broadcasts', sub: 'Template buttons and delivery', color: '#0050C8', Icon: Radio },
  'Logic & flow': { name: 'Logic & flow', sub: 'Conditions, waits, splits', color: '#0D9488', Icon: Workflow },
  'Contact & chat': { name: 'Contact & chat', sub: 'Tags, fields, assignment', color: '#D97706', Icon: Tag },
  Contact: { name: 'Contact & chat', sub: 'Tags, fields, assignment', color: '#D97706', Icon: Tag },
  'Schedule & calls': { name: 'Schedule & calls', sub: 'Dates, SLA, calls', color: '#0D9488', Icon: Clock },
  'AI & team': { name: 'Team', sub: 'Alerts to your team', color: '#475569', Icon: Blocks },
  'Apps & data': { name: 'Other apps', sub: 'Orders and payments', color: '#DB2777', Icon: Blocks },
  'Data & apps': { name: 'Other apps', sub: 'Orders and payments', color: '#DB2777', Icon: Blocks },
};

function tilesOf(groups: { title: string; items: Item[] }[]): Tile[] {
  const out = new Map<string, Tile>();
  for (const g of groups) for (const it of g.items) {
    const app = APP_OF[idOf(it)];
    const look = app ? APPS[app] : GROUP_LOOK[g.title] ?? { name: g.title, sub: '', color: '#475569', Icon: Blocks };
    const id = app ?? g.title;
    const t = out.get(id) ?? { id, ...look, items: [] };
    t.items.push(it);
    out.set(id, t);
  }
  return [...out.values()];
}

export function Palette({ tab, onTab, triggerCount, onTrigger, onAction, hint }: { tab: 'triggers' | 'actions'; onTab: (t: 'triggers' | 'actions') => void; triggerCount: number; onTrigger: (d: TriggerDef) => void; onAction: (d: ActionDef) => void; hint: string }) {
  const { colors } = useTheme();
  const { state } = useConnections();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const tiles = useMemo(() => tilesOf((tab === 'triggers' ? TRIGGER_GROUPS : ACTION_GROUPS) as { title: string; items: Item[] }[]), [tab]);
  const tile = tiles.find((t) => t.id === open);
  const needle = q.trim().toLowerCase();
  const hits = needle ? tiles.flatMap((t) => t.items.filter((i) => `${i.label} ${i.hint} ${t.name}`.toLowerCase().includes(needle)).map((i) => ({ i, t }))) : [];
  const pick = (i: Item) => ('kind' in i ? onTrigger(i) : onAction(i));
  const row = (i: Item, t: Tile) => (
    <Pressable key={idOf(i)} onPress={() => pick(i)} style={[styles.pal, { borderColor: colors.border, backgroundColor: colors.surface, opacity: i.soon ? 0.55 : 1 }]}>
      <View style={[styles.palIcon, { backgroundColor: i.color + '1A' }]}><i.Icon size={15} color={i.color} /></View>
      <View style={{ flex: 1 }}>
        <Text variant="caption" weight="700" numberOfLines={1}>{i.label}</Text>
        <Text variant="micro" tone="muted" numberOfLines={needle ? 1 : 2}>{needle ? `${t.name} · ${i.hint}` : i.hint}</Text>
      </View>
      {i.soon ? <Lock size={13} color={colors.textFaint} /> : null}
    </Pressable>
  );
  return (
    <View style={{ flex: 1, gap: 8 }}>
      <View style={[styles.ptabs, { backgroundColor: colors.surfaceAlt }]}>
        {(['triggers', 'actions'] as const).map((k) => (
          <Pressable key={k} onPress={() => { onTab(k); setOpen(null); setQ(''); }} style={[styles.ptab, tab === k && { backgroundColor: colors.surface }]}>
            <Text variant="caption" weight="700" tone={tab === k ? 'primary' : 'muted'}>{k === 'triggers' ? `Triggers${triggerCount ? ` · ${triggerCount}` : ''}` : 'Actions'}</Text>
          </Pressable>
        ))}
      </View>
      <View style={[styles.search, { borderColor: colors.border, backgroundColor: colors.surfaceAlt }]}>
        <Search size={14} color={colors.textMuted} />
        <TextInput value={q} onChangeText={setQ} placeholder={`Search ${tab === 'triggers' ? 'triggers' : 'actions'} or apps`} placeholderTextColor={colors.textFaint} style={{ flex: 1, color: colors.text, paddingVertical: 7, fontSize: 13 }} />
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 6, paddingBottom: 20 }}>
        {needle ? (
          hits.length ? hits.map(({ i, t }) => row(i, t)) : <Text variant="caption" tone="muted">Nothing matches “{q}”.</Text>
        ) : tile ? (
          <>
            <Pressable onPress={() => setOpen(null)} style={{ flexDirection: 'row', alignItems: 'center', gap: 2, paddingVertical: 2 }}>
              <ChevronLeft size={15} color={colors.primary} /><Text variant="caption" tone="primary" weight="700">All apps</Text>
            </Pressable>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 }}>
              <View style={[styles.palIcon, { backgroundColor: tile.color + '1A' }]}><tile.Icon size={16} color={tile.color} /></View>
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong">{tile.name}</Text>
                {tile.conn ? <Text variant="micro" style={{ color: state[tile.conn].connected ? '#059669' : colors.textMuted }}>{state[tile.conn].connected ? `Connected · ${state[tile.conn].detail}` : 'Not connected yet. You will be asked to connect when you add one.'}</Text> : null}
              </View>
            </View>
            {tile.items.map((i) => row(i, tile))}
          </>
        ) : (
          <>
            <View style={styles.grid}>
              {tiles.map((t) => (
                <Pressable key={t.id} onPress={() => setOpen(t.id)} style={[styles.tile, { borderColor: colors.border, backgroundColor: colors.surface }]}>
                  <View style={[styles.tileIcon, { backgroundColor: t.color + '1A' }]}><t.Icon size={20} color={t.color} /></View>
                  <Text variant="caption" weight="700" numberOfLines={1} style={{ textAlign: 'center' }}>{t.name}</Text>
                  <Text variant="micro" tone="muted" numberOfLines={2} style={{ textAlign: 'center' }}>{t.sub}</Text>
                  <View style={styles.meta}>
                    <Text variant="micro" tone="faint">{t.items.length}</Text>
                    {t.conn ? <View style={[styles.dot, { backgroundColor: state[t.conn].connected ? '#059669' : colors.textFaint }]} /> : null}
                  </View>
                </Pressable>
              ))}
            </View>
            <Text variant="micro" tone="faint" style={{ marginTop: 6, lineHeight: 15 }}>{hint}</Text>
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  ptabs: { flexDirection: 'row', borderRadius: 10, padding: 3, gap: 3 },
  ptab: { flex: 1, alignItems: 'center', paddingVertical: 7, borderRadius: 8 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 9, paddingHorizontal: 8 },
  pal: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 11, padding: 8 },
  palIcon: { width: 30, height: 30, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { width: '48%', flexGrow: 1, alignItems: 'center', gap: 3, borderWidth: 1, borderRadius: 13, padding: 10 },
  tileIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginBottom: 2 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 },
  dot: { width: 7, height: 7, borderRadius: 4 },
});
