/**
 * The app-first picker used everywhere a step is chosen (left column and the “+” pop-up): pick an app
 * (WhatsApp, Google Sheets, Meta Ads, AI…) from a grid, then one of its triggers or actions.
 * Search looks across every app at once. On the web, pressing “/” jumps to the search box.
 */
import { ChevronLeft, Lock, Search } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState, type ComponentType, type ElementRef } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { Blocks, Clock, FileSpreadsheet, Megaphone, MessageCircle, Radio, Sparkles, Tag, Webhook, Workflow } from 'lucide-react-native';

import { Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { ACTION_GROUPS, TRIGGER_GROUPS, type ActionDef, type TriggerDef } from './catalog';
import { useConnections, type AppKey } from './ConnectDrawer';
import { BrandLogo } from './BrandLogo';

type Item = TriggerDef | ActionDef;
type Tile = { id: string; name: string; sub: string; color: string; brand?: string; Icon: ComponentType<{ size?: number; color?: string }>; items: Item[]; conn?: AppKey };
const idOf = (i: Item) => ('kind' in i ? i.kind : i.key);

/** Which app an item belongs to (others stay in their own group). */
const APP_OF: Record<string, string> = { sheet_row: 'google', sheets: 'google', ctwa: 'meta', meta_event: 'meta', ai_reply: 'ai', ai_intent: 'ai', ai_language: 'ai', ai_extract: 'ai', ai_router: 'ai', ai_agent: 'ai', webhook: 'webhook', razorpay_received: 'razorpay', razorpay_failed: 'razorpay', razorpay_authorized: 'razorpay', razorpay_link_expired: 'razorpay', razorpay_link_partial: 'razorpay', razorpay_dispute: 'razorpay', rzp_link: 'razorpay', rzp_order: 'razorpay', rzp_refund: 'razorpay', rzp_payment: 'razorpay', pabbly: 'pabbly', pabbly_send: 'pabbly', ask_collect: 'ai' };
const APPS: Record<string, Omit<Tile, 'items' | 'id'>> = {
  google: { name: 'Google Sheets', sub: 'Rows in and out', color: '#16A34A', brand: 'sheets', Icon: FileSpreadsheet, conn: 'google' },
  meta: { name: 'Meta Ads', sub: 'Click-to-WhatsApp ads', color: '#2563EB', brand: 'meta', Icon: Megaphone, conn: 'meta' },
  razorpay: { name: 'Razorpay', sub: 'Payments', color: '#0C2451', brand: 'razorpay', Icon: Blocks },
  pabbly: { name: 'Pabbly Connect', sub: 'Automation workflows', color: '#2563EB', brand: 'pabbly', Icon: Webhook },
  ai: { name: 'AI', sub: 'Answers and understanding', color: '#7C3AED', Icon: Sparkles, conn: 'ai' },
  webhook: { name: 'Other apps', sub: 'Send or receive data with any app', color: '#0891B2', Icon: Webhook },
};
const GROUP_LOOK: Record<string, Omit<Tile, 'items' | 'id'>> = {
  Messages: { name: 'WhatsApp messages', sub: 'Texts, media, buttons, lists', color: '#059669', brand: 'whatsapp', Icon: MessageCircle },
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

export function tilesOf(groups: { title: string; items: Item[] }[]): Tile[] {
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

export function AppPicker({ kind, onPick, hint, hotkey, autoFocus }: { kind: 'triggers' | 'actions'; onPick: (i: Item) => void; hint?: string; hotkey?: boolean; autoFocus?: boolean }) {
  const { colors } = useTheme();
  const { state } = useConnections();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const input = useRef<ElementRef<typeof TextInput>>(null);
  const tiles = useMemo(() => tilesOf((kind === 'triggers' ? TRIGGER_GROUPS : ACTION_GROUPS) as { title: string; items: Item[] }[]), [kind]);
  const tile = tiles.find((t) => t.id === open);
  const needle = q.trim().toLowerCase();
  const hits = needle ? tiles.flatMap((t) => t.items.filter((i) => `${i.label} ${i.hint} ${t.name}`.toLowerCase().includes(needle)).map((i) => ({ i, t }))) : [];
  useEffect(() => {
    if (Platform.OS !== 'web' || !hotkey || typeof document === 'undefined') return;
    const on = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (e.key !== '/' || e.metaKey || e.ctrlKey || el?.tagName === 'INPUT' || el?.tagName === 'TEXTAREA' || el?.isContentEditable) return;
      e.preventDefault();
      input.current?.focus();
    };
    document.addEventListener('keydown', on);
    return () => document.removeEventListener('keydown', on);
  }, [hotkey]);
  const row = (i: Item, t: Tile) => (
    <Pressable key={idOf(i)} onPress={() => onPick(i)} style={[styles.pal, { borderColor: colors.border, backgroundColor: colors.surface, opacity: i.soon ? 0.55 : 1 }]}>
      {t.brand && t.id !== 'Messages' ? <BrandLogo brand={t.brand} size={30} /> : <View style={[styles.palIcon, { backgroundColor: i.color + '1A' }]}><i.Icon size={15} color={i.color} /></View>}
      <View style={{ flex: 1 }}>
        <Text variant="caption" weight="700" numberOfLines={1}>{i.label}</Text>
        <Text variant="micro" tone="muted" numberOfLines={needle ? 1 : 2}>{needle ? `${t.name} · ${i.hint}` : i.hint}</Text>
      </View>
      {i.soon ? <Lock size={13} color={colors.textFaint} /> : null}
    </Pressable>
  );
  return (
    <View style={{ flex: 1, gap: 8 }}>
      <View style={[styles.search, { borderColor: colors.border, backgroundColor: colors.surfaceAlt }]}>
        <Search size={14} color={colors.textMuted} />
        <TextInput ref={input} autoFocus={autoFocus} value={q} onChangeText={setQ} placeholder={`Search ${kind === 'triggers' ? 'triggers' : 'steps'} or apps${hotkey ? '  ( / )' : ''}`} placeholderTextColor={colors.textFaint} style={{ flex: 1, color: colors.text, paddingVertical: 7, fontSize: 13 }} />
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ gap: 6, paddingBottom: 20 }}>
        {needle ? (
          hits.length ? hits.map(({ i, t }) => row(i, t)) : <Text variant="caption" tone="muted">Nothing matches “{q}”.</Text>
        ) : tile ? (
          <>
            <Pressable onPress={() => setOpen(null)} style={{ flexDirection: 'row', alignItems: 'center', gap: 2, paddingVertical: 2 }}>
              <ChevronLeft size={15} color={colors.primaryText} /><Text variant="caption" tone="primary" weight="700">All apps</Text>
            </Pressable>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 }}>
              {tile.brand ? <BrandLogo brand={tile.brand} size={30} /> : <View style={[styles.palIcon, { backgroundColor: tile.color + '1A' }]}><tile.Icon size={16} color={tile.color} /></View>}
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong">{tile.name}</Text>
                {tile.conn ? <Text variant="micro" style={{ color: state[tile.conn].connected ? colors.success : colors.textMuted }}>{state[tile.conn].connected ? `Connected · ${state[tile.conn].detail}` : 'Not connected yet. You will be asked to connect when you add one.'}</Text> : null}
              </View>
            </View>
            {tile.items.map((i) => row(i, tile))}
          </>
        ) : (
          <>
            <View style={styles.grid}>
              {tiles.map((t) => (
                <Pressable key={t.id} onPress={() => setOpen(t.id)} style={[styles.tile, { borderColor: colors.border, backgroundColor: colors.surface }]}>
                  {t.brand ? <View style={{ marginBottom: 2 }}><BrandLogo brand={t.brand} size={40} /></View> : <View style={[styles.tileIcon, { backgroundColor: t.color + '1A' }]}><t.Icon size={20} color={t.color} /></View>}
                  <Text variant="caption" weight="700" numberOfLines={1} style={{ textAlign: 'center' }}>{t.name}</Text>
                  <Text variant="micro" tone="muted" numberOfLines={2} style={{ textAlign: 'center' }}>{t.sub}</Text>
                  <View style={styles.meta}>
                    <Text variant="micro" tone="faint">{t.items.length} {kind === 'triggers' ? (t.items.length === 1 ? 'trigger' : 'triggers') : t.items.length === 1 ? 'step' : 'steps'}</Text>
                    {t.conn ? <View style={[styles.dot, { backgroundColor: state[t.conn].connected ? colors.success : colors.textFaint }]} /> : null}
                  </View>
                </Pressable>
              ))}
            </View>
            {hint ? <Text variant="micro" tone="faint" style={{ marginTop: 6, lineHeight: 15 }}>{hint}</Text> : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  search: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 9, paddingHorizontal: 8 },
  pal: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 11, padding: 8 },
  palIcon: { width: 30, height: 30, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { width: '48%', flexGrow: 1, alignItems: 'center', gap: 3, borderWidth: 1, borderRadius: 13, padding: 10 },
  tileIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center', marginBottom: 2 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: 2 },
  dot: { width: 7, height: 7, borderRadius: 4 },
});
