/**
 * Builder helpers: the keyboard-shortcut sheet, "Find a step" and copy/paste of
 * steps (also between bots, through this browser's storage).
 */
import { Search, X } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Text } from '@/components/ui';
import { STEP_META, outputsOf, uid } from '@/lib/botFlow';
import type { Flow, Step } from '@/services/bots';
import { useTheme } from '@/theme/ThemeProvider';
import { STEP_ICON } from './Canvas';

const isMac = Platform.OS === 'web' && typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
export const MOD = isMac ? '⌘' : 'Ctrl';

export const SHORTCUTS: [string, string][] = [
  [`${MOD} Z`, 'Undo'],
  [`${MOD} Shift Z`, 'Redo'],
  [`${MOD} C`, 'Copy the selected step'],
  [`${MOD} V`, 'Paste the copied step (also into another bot)'],
  [`${MOD} D`, 'Duplicate the selected step'],
  ['Delete', 'Delete the selected step'],
  [`${MOD} K  or  /`, 'Find a step'],
  ['+  /  −', 'Zoom in / out'],
  ['0', 'Zoom back to 100%'],
  ['F', 'Fit the whole bot on screen'],
  ['Esc', 'Unselect, close pop-ups'],
  [`${MOD} Enter`, 'Publish'],
  ['?', 'Show these shortcuts'],
];

// ---------- copy / paste ----------
const CLIP_KEY = 'wa-bot-clipboard';
let memClip: Step | null = null;
export function copyStep(st: Step) {
  memClip = JSON.parse(JSON.stringify(st)) as Step;
  try { window.localStorage.setItem(CLIP_KEY, JSON.stringify(st)); } catch {}
}
export function readClip(): Step | null {
  try { const raw = window.localStorage.getItem(CLIP_KEY); if (raw) return JSON.parse(raw) as Step; } catch {}
  return memClip;
}
/** A copy with fresh ids everywhere and its connections cleared (they pointed at steps of the place it was copied from). */
export function freshCopy(src: Step, flow: Flow): Step {
  const copy = JSON.parse(JSON.stringify(src).replace(/"id":"([a-z])[a-z0-9]+"/g, (_m, p: string) => `"id":"${uid(p)}"`)) as Step & Record<string, unknown>;
  copy.id = uid('s');
  const clear = (v: unknown): unknown => {
    if (Array.isArray(v)) return v.map(clear);
    if (v && typeof v === 'object') {
      const o = v as Record<string, unknown>;
      for (const k of ['next', 'otherwise', 'failed', 'noMatch', 'noInput', 'target', 'timeoutNext', 'body', 'after']) if (k in o && typeof o[k] === 'string' && !flow.steps[o[k] as string]) o[k] = null;
      for (const k of Object.keys(o)) if (typeof o[k] === 'object') o[k] = clear(o[k]);
      return o;
    }
    return v;
  };
  clear(copy);
  const base = src.name ?? STEP_META[src.type].label;
  copy.name = flow.steps[src.id] ? `${base} (copy)` : base;
  return copy as Step;
}

// ---------- text of a step, for finding it ----------
export function stepText(s: Step): string {
  const parts: string[] = [s.name ?? '', STEP_META[s.type].label, s.note ?? ''];
  if (s.type === 'message') for (const it of s.items) parts.push(JSON.stringify(it));
  if (s.type === 'question') parts.push(s.text, ...(s.choices ?? []).map((c) => c.title));
  if (s.type === 'action') parts.push(JSON.stringify(s.items));
  if (s.type === 'condition') parts.push(JSON.stringify(s.groups));
  return parts.join(' ').toLowerCase();
}

/** Brings a card into view on the canvas (web). */
export function revealCard(id: string) {
  if (Platform.OS !== 'web') return;
  setTimeout(() => {
    const el = document.getElementById(`bot-card-${id}`);
    el?.scrollIntoView?.({ behavior: 'smooth', block: 'center', inline: 'center' });
  }, 60);
}

export function ShortcutSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { colors } = useTheme();
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={[styles.overlay, { backgroundColor: colors.overlay }]} onPress={onClose}>
        <Pressable onPress={() => {}} style={[styles.box, { backgroundColor: colors.background, borderColor: colors.border }]}>
          <View style={styles.head}>
            <Text variant="h3" style={{ flex: 1 }}>Keyboard shortcuts</Text>
            <Pressable onPress={onClose} hitSlop={8} accessibilityLabel="Close"><X size={20} color={colors.textMuted} /></Pressable>
          </View>
          <View style={{ gap: 2 }}>
            {SHORTCUTS.map(([k, what]) => (
              <View key={k} style={[styles.row, { borderBottomColor: colors.border }]}>
                <Text variant="body" style={{ flex: 1 }}>{what}</Text>
                <View style={[styles.kbd, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
                  <Text variant="caption" weight="700">{k}</Text>
                </View>
              </View>
            ))}
          </View>
          <Text variant="micro" tone="muted">Shortcuts work when you are not typing in a box.</Text>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

export function FindStep({ open, flow, numbers, onPick, onClose }: { open: boolean; flow: Flow; numbers?: Record<string, number>; onPick: (id: string) => void; onClose: () => void }) {
  const { colors } = useTheme();
  const [q, setQ] = useState('');
  useEffect(() => { if (open) setQ(''); }, [open]);
  const hits = useMemo(() => {
    const w = q.trim().toLowerCase();
    const all = Object.values(flow.steps);
    // A bare number jumps to that step; otherwise match name / what it says.
    const byNum = /^\d+$/.test(w) ? all.filter((s) => String(numbers?.[s.id] ?? '') === w) : [];
    const rest = all.filter((s) => (!w || stepText(s).includes(w)) && !byNum.includes(s));
    return [...byNum, ...rest].slice(0, 40);
  }, [q, flow, numbers]);
  const pick = (id: string) => { onPick(id); onClose(); };
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={[styles.overlay, { backgroundColor: colors.overlay }]} onPress={onClose}>
        <Pressable onPress={() => {}} style={[styles.box, { backgroundColor: colors.background, borderColor: colors.border }]}>
          <View style={[styles.search, { borderColor: colors.border, backgroundColor: colors.surface }]}>
            <Search size={16} color={colors.textMuted} />
            <TextInput
              autoFocus
              value={q}
              onChangeText={setQ}
              onSubmitEditing={() => hits[0] && pick(hits[0].id)}
              placeholder="Find a step by its name or what it says"
              placeholderTextColor={colors.textFaint}
              accessibilityLabel="Find a step"
              style={{ flex: 1, color: colors.text, paddingVertical: 10, fontSize: 15 }}
            />
          </View>
          <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ gap: 6 }}>
            {hits.length ? hits.map((s) => {
              const Icon = STEP_ICON[s.type];
              return (
                <Pressable key={s.id} onPress={() => pick(s.id)} style={[styles.hit, { borderColor: colors.border, backgroundColor: colors.surface }]}>
                  {numbers?.[s.id] ? <Text variant="micro" weight="700" tone="muted" style={{ fontVariant: ['tabular-nums'], minWidth: 20 }}>{numbers[s.id]}</Text> : null}
                  <Icon size={15} color={STEP_META[s.type].color} />
                  <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>{s.name || STEP_META[s.type].label}</Text>
                  <Text variant="micro" tone="muted">{STEP_META[s.type].label}</Text>
                </Pressable>
              );
            }) : <Text tone="muted">No step matches “{q}”.</Text>}
          </ScrollView>
          <Text variant="micro" tone="muted">Press Enter to jump to the first match.</Text>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16 },
  box: { width: '100%', maxWidth: 520, borderRadius: 18, borderWidth: 1, padding: 18, gap: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  kbd: { borderWidth: 1, borderRadius: 7, paddingHorizontal: 8, paddingVertical: 3 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12 },
  hit: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 10, padding: 10 },
});

// ---------- first-visit tips ----------
const TIPS_KEY = 'wa-bot-tips-seen';
export function tipsSeen(): boolean {
  try { return window.localStorage.getItem(TIPS_KEY) === '1'; } catch { return true; }
}
export function BuilderTips({ onClose }: { onClose: () => void }) {
  const { colors } = useTheme();
  const close = () => { try { window.localStorage.setItem(TIPS_KEY, '1'); } catch {} onClose(); };
  const tips: [string, string][] = [
    ['1', 'Pick when the bot starts from the “Starts when” column (a keyword, an ad, a payment…).'],
    ['2', 'Add what it says and asks from the Steps column. Tap a “+” dot on a card to add the next step there.'],
    ['3', 'Try it in Phone preview on the right. Nothing is sent to anyone.'],
    ['4', 'Tap Publish, then Settings → Test to try it on your own WhatsApp before going Live.'],
  ];
  return (
    <View style={[tipStyles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text variant="bodyStrong" style={{ flex: 1 }}>How the builder works</Text>
        <Pressable onPress={close} hitSlop={8} accessibilityLabel="Close tips"><X size={16} color={colors.textMuted} /></Pressable>
      </View>
      {tips.map(([n, t]) => (
        <View key={n} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
          <View style={[tipStyles.num, { backgroundColor: colors.primarySoft }]}><Text variant="micro" weight="700" style={{ color: colors.primaryText }}>{n}</Text></View>
          <Text variant="caption" style={{ flex: 1 }}>{t}</Text>
        </View>
      ))}
      <Text variant="micro" tone="muted">{Platform.OS === 'web' ? 'Press ? for keyboard shortcuts.' : ''}</Text>
      <Pressable onPress={close} style={[tipStyles.btn, { backgroundColor: colors.primary }]}><Text variant="caption" weight="700" style={{ color: colors.onPrimary }}>Got it</Text></Pressable>
    </View>
  );
}
const tipStyles = StyleSheet.create({
  card: { position: 'absolute', right: 14, bottom: 14, width: 300, borderWidth: 1, borderRadius: 14, padding: 14, gap: 8, ...(Platform.OS === 'web' ? ({ boxShadow: '0 8px 28px rgba(0,0,0,0.12)' } as object) : { elevation: 4 }) },
  num: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  btn: { alignSelf: 'flex-end', borderRadius: 9, paddingHorizontal: 14, paddingVertical: 7 },
});

/** Copies a step and every step after it; links inside the copy point at the copies, links leaving it stay. */
export function duplicateBranch(flow: Flow, sid: string): { flow: Flow; first: string; count: number } {
  const ids: string[] = [];
  const seen = new Set<string>();
  const walk = (id: string | null | undefined) => {
    if (!id || seen.has(id) || !flow.steps[id] || ids.length >= 60) return;
    seen.add(id);
    ids.push(id);
    for (const o of outputsOf(flow.steps[id])) walk(o.next);
  };
  walk(sid);
  const map = new Map(ids.map((id) => [id, uid('s')]));
  const steps = { ...flow.steps };
  for (const id of ids) {
    const src = flow.steps[id];
    let json = JSON.stringify(src).replace(/"id":"([a-z])[a-z0-9]+"/g, (_m, p: string) => `"id":"${uid(p)}"`);
    // Point links inside the branch at the copies.
    json = json.replace(/"(next|otherwise|failed|noMatch|noInput|target|timeoutNext|body|after)":"([a-z0-9_]+)"/g, (m, k: string, v: string) => (map.has(v) ? `"${k}":"${map.get(v)}"` : m));
    const copy = JSON.parse(json) as Step;
    copy.id = map.get(id)!;
    copy.name = `${src.name ?? STEP_META[src.type].label} (copy)`;
    steps[copy.id] = copy;
  }
  return { flow: { ...flow, steps }, first: map.get(sid)!, count: ids.length };
}
