/**
 * The Bot Studio canvas: steps arrange themselves in columns from the first
 * step, and every output (button, answer, rule…) has a dot on the card's right
 * edge. An empty dot shows "+": tapping it adds the next step already connected.
 * Lines are drawn from each dot to the step it points at.
 */
import { CircleDot, Copy, Flag, GitBranch, GitFork, Hourglass, Image as ImageIcon, Link2, List, MessageSquare, MoreHorizontal, Plus, CornerDownRight, HelpCircle, Trash2, Zap } from 'lucide-react-native';
import { useCallback, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, TextInput, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Path, Circle } from 'react-native-svg';

import { Text } from '@/components/ui';
import { STEP_META, choiceList, fmtMinutes, layout, outputsOf, reachable, uid, type Out } from '@/lib/botFlow';
import type { BotStats, Choice, Flow, MessageItem, Step, StepType } from '@/services/bots';
import { useTheme } from '@/theme/ThemeProvider';

export const CARD_W = 300;
const GAP_X = 120;
const GAP_Y = 36;
const PAD = 40;

export const STEP_ICON: Record<StepType, typeof MessageSquare> = {
  message: MessageSquare,
  question: HelpCircle,
  condition: GitBranch,
  action: Zap,
  delay: Hourglass,
  split: GitFork,
  goto: CornerDownRight,
};

type Props = {
  flow: Flow;
  selected: string | null;
  zoom: number;
  stats?: BotStats | null;
  onSelect: (id: string | null) => void;
  onChange: (step: Step) => void;
  onAddFrom: (stepId: string, out: Out) => void;
  onOutMenu: (stepId: string, out: Out) => void;
  onStepMenu: (stepId: string) => void;
  onStatPress?: (stepId: string) => void;
};

export function Canvas({ flow, selected, zoom, stats, onSelect, onChange, onAddFrom, onOutMenu, onStepMenu, onStatPress }: Props) {
  const { colors } = useTheme();
  const { columns } = useMemo(() => layout(flow), [flow]);
  const reach = useMemo(() => reachable(flow), [flow]);
  // Measured card heights and the y of each output dot inside its card.
  const [heights, setHeights] = useState<Record<string, number>>({});
  const [dots, setDots] = useState<Record<string, number>>({});
  const setHeight = useCallback((id: string, h: number) => setHeights((m) => (m[id] === h ? m : { ...m, [id]: h })), []);
  const setDot = useCallback((k: string, y: number) => setDots((m) => (m[k] === y ? m : { ...m, [k]: y })), []);

  const pos: Record<string, { x: number; y: number }> = {};
  let maxH = 0;
  columns.forEach((ids, c) => {
    let y = PAD;
    for (const id of ids) {
      pos[id] = { x: PAD + c * (CARD_W + GAP_X), y };
      y += (heights[id] ?? 180) + GAP_Y;
    }
    maxH = Math.max(maxH, y);
  });
  const width = PAD * 2 + Math.max(1, columns.length) * (CARD_W + GAP_X);
  const height = Math.max(maxH + PAD, 600);

  // Lines: from each connected dot to the target card's left side (header height).
  const lines: { d: string; color: string; key: string }[] = [];
  for (const s of Object.values(flow.steps)) {
    const p = pos[s.id];
    if (!p) continue;
    for (const o of outputsOf(s)) {
      if (!o.next || !pos[o.next]) continue;
      const dy = dots[`${s.id}|${o.key}`];
      if (dy === undefined) continue;
      const x1 = p.x + CARD_W, y1 = p.y + dy;
      const t = pos[o.next];
      const x2 = t.x, y2 = t.y + 22;
      const back = x2 <= x1;
      const dx = back ? 140 : Math.max(50, (x2 - x1) / 2);
      const d = back
        ? `M${x1},${y1} C${x1 + dx},${y1} ${x1 + dx},${Math.max(y1, y2) + 120} ${(x1 + x2) / 2},${Math.max(y1, y2) + 120} S${x2 - dx},${y2} ${x2},${y2}`
        : `M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`;
      lines.push({ d, key: `${s.id}|${o.key}`, color: o.tone === 'warn' ? colors.warning : o.tone === 'muted' ? colors.textFaint : STEP_META[s.type].color });
    }
  }

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ minHeight: '100%' }}>
      <ScrollView horizontal contentContainerStyle={{ minWidth: '100%' }}>
        <Pressable onPress={() => onSelect(null)} style={{ width: width * zoom, height: height * zoom }}>
          <View style={{ width, height, transform: [{ scale: zoom }], transformOrigin: 'top left' } as never}>
            <DotGrid width={width} height={height} color={colors.border} />
            <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
              {lines.map((l) => (
                <Path key={l.key} d={l.d} stroke={l.color} strokeWidth={2} fill="none" opacity={0.85} />
              ))}
              {lines.map((l) => {
                const m = /([\d.]+),([\d.]+)$/.exec(l.d);
                return m ? <Circle key={`${l.key}e`} cx={Number(m[1])} cy={Number(m[2])} r={4} fill={l.color} /> : null;
              })}
            </Svg>
            {Object.values(flow.steps).map((s) =>
              pos[s.id] ? (
                <View
                  key={s.id}
                  style={{ position: 'absolute', left: pos[s.id].x, top: pos[s.id].y, width: CARD_W }}
                  onLayout={(e: LayoutChangeEvent) => {
                    setHeight(s.id, Math.round(e.nativeEvent.layout.height));
                  }}
                >
                  <StepCard
                    step={s}
                    isStart={flow.start === s.id}
                    loose={!reach.has(s.id)}
                    selected={selected === s.id}
                    flow={flow}
                    stat={stats?.steps[s.id]}
                    onSelect={() => onSelect(s.id)}
                    onChange={onChange}
                    onMenu={() => onStepMenu(s.id)}
                    onStat={onStatPress ? () => onStatPress(s.id) : undefined}
                    onDot={(o) => (o.next ? onOutMenu(s.id, o) : onAddFrom(s.id, o))}
                    onDotY={(key, y) => setDot(`${s.id}|${key}`, y)}
                  />
                </View>
              ) : null,
            )}
          </View>
        </Pressable>
      </ScrollView>
    </ScrollView>
  );
}

function DotGrid({ width, height, color }: { width: number; height: number; color: string }) {
  if (Platform.OS === 'web')
    return <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundImage: `radial-gradient(${color} 1.2px, transparent 1.2px)`, backgroundSize: '22px 22px', width, height } as never]} />;
  return null;
}

// ---------- the card ----------
function StepCard({
  step,
  flow,
  isStart,
  loose,
  selected,
  stat,
  onSelect,
  onChange,
  onMenu,
  onStat,
  onDot,
  onDotY,
}: {
  step: Step;
  flow: Flow;
  isStart: boolean;
  loose: boolean;
  selected: boolean;
  stat?: { reached: number; out: Record<string, number> };
  onSelect: () => void;
  onChange: (s: Step) => void;
  onMenu: () => void;
  onStat?: () => void;
  onDot: (o: Out) => void;
  onDotY: (key: string, y: number) => void;
}) {
  const { colors, scheme } = useTheme();
  const meta = STEP_META[step.type];
  const Icon = STEP_ICON[step.type];
  const outs = outputsOf(step);
  const bodyY = useRef(0);
  const outsY = useRef(0);
  const rowY = useRef<Record<string, number>>({});
  const emit = () => {
    for (const [k, y] of Object.entries(rowY.current)) onDotY(k, Math.round(bodyY.current + outsY.current + y));
  };
  const bubble = scheme === 'dark' ? '#005C4B' : '#E9FBE3';

  const setItem = (i: number, it: MessageItem) => step.type === 'message' && onChange({ ...step, items: step.items.map((x, k) => (k === i ? it : x)) });
  const setChoiceTitle = (c: Choice, title: string) => {
    if (step.type === 'question') onChange({ ...step, choices: (step.choices ?? []).map((x) => (x.id === c.id ? { ...x, title } : x)) });
    if (step.type === 'message')
      onChange({
        ...step,
        items: step.items.map((it) =>
          it.kind === 'list' ? { ...it, rows: it.rows.map((r) => (r.id === c.id ? { ...r, title } : r)) } : it.kind === 'text' ? { ...it, buttons: (it.buttons ?? []).map((b) => (b.id === c.id ? { ...b, title } : b)) } : it,
        ),
      });
  };
  const inlineChoices = new Set(choiceList(step).map((c) => c.id));

  return (
    <Pressable
      onPress={onSelect}
      style={[
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: selected ? meta.color : colors.border,
          borderWidth: selected ? 2 : 1,
          opacity: loose ? 0.75 : 1,
          ...(Platform.OS === 'web' ? ({ boxShadow: selected ? `0 10px 30px ${meta.color}33` : '0 4px 16px rgba(15,23,42,0.07)' } as object) : {}),
        },
      ]}
    >
      {isStart ? (
        <View style={[styles.startTag, { backgroundColor: colors.success }]}>
          <Flag size={11} color="#fff" />
          <Text variant="micro" style={{ color: '#fff', fontWeight: '700' }}>Starts here</Text>
        </View>
      ) : null}
      <View style={[styles.head, { borderBottomColor: colors.border }]}>
        <View style={[styles.icon, { backgroundColor: meta.color + '1A' }]}>
          <Icon size={15} color={meta.color} />
        </View>
        <TextInput
          value={step.name ?? ''}
          placeholder={meta.label}
          placeholderTextColor={colors.textFaint}
          onChangeText={(name) => onChange({ ...step, name })}
          onFocus={onSelect}
          style={[styles.name, { color: colors.text }]}
        />
        {stat ? (
          <Pressable onPress={onStat} style={[styles.badge, { backgroundColor: meta.color }]}>
            <Text variant="micro" style={{ color: '#fff', fontWeight: '700' }}>{stat.reached}</Text>
          </Pressable>
        ) : null}
        <Pressable onPress={onMenu} hitSlop={8} style={styles.more}>
          <MoreHorizontal size={18} color={colors.textMuted} />
        </Pressable>
      </View>

      <View style={{ padding: 12, gap: 8 }} onLayout={(e) => { bodyY.current = e.nativeEvent.layout.y; emit(); }}>
        {step.type === 'message'
          ? step.items.map((it, i) => (
              <View key={it.id} style={{ gap: 6 }}>
                {it.kind === 'media' ? (
                  <View style={[styles.media, { backgroundColor: colors.surfaceAlt }]}>
                    <ImageIcon size={16} color={colors.textMuted} />
                    <Text variant="caption" tone="muted" numberOfLines={1} style={{ flex: 1 }}>
                      {it.media} · {it.url ? it.url.split('/').pop() : 'add a link →'}
                    </Text>
                  </View>
                ) : null}
                {it.kind === 'text' || it.kind === 'list' || it.kind === 'cta' || (it.kind === 'media' && it.media !== 'audio') ? (
                  <View style={[styles.bubble, { backgroundColor: bubble }]}>
                    <TextInput
                      multiline
                      value={it.kind === 'media' ? it.caption ?? '' : it.text}
                      placeholder={it.kind === 'media' ? 'Caption (optional)' : 'Type your message…'}
                      placeholderTextColor={colors.textFaint}
                      onFocus={onSelect}
                      onChangeText={(v) => setItem(i, it.kind === 'media' ? { ...it, caption: v } : { ...it, text: v })}
                      style={[styles.bubbleText, { color: colors.text }]}
                    />
                  </View>
                ) : null}
                {it.kind === 'cta' ? (
                  <View style={[styles.cta, { borderColor: colors.border }]}>
                    <Link2 size={13} color={colors.primary} />
                    <Text variant="caption" tone="primary" numberOfLines={1}>{it.title || 'Link button'}</Text>
                  </View>
                ) : null}
                {it.kind === 'list' ? (
                  <View style={[styles.cta, { borderColor: colors.border }]}>
                    <List size={13} color={colors.primary} />
                    <Text variant="caption" tone="primary" numberOfLines={1}>{it.button || 'Choose'} · {it.rows.length} options</Text>
                  </View>
                ) : null}
              </View>
            ))
          : null}
        {step.type === 'question' ? (
          <>
            <View style={[styles.bubble, { backgroundColor: bubble }]}>
              <TextInput
                multiline
                value={step.text}
                placeholder="Type your question…"
                placeholderTextColor={colors.textFaint}
                onFocus={onSelect}
                onChangeText={(text) => onChange({ ...step, text })}
                style={[styles.bubbleText, { color: colors.text }]}
              />
            </View>
            <Text variant="micro" tone="muted">
              Waits for {step.kind === 'choice' ? 'a choice' : `a ${step.kind}`}
              {step.saveTo ? ` · saves to {{${step.saveTo}}}` : ''}
            </Text>
          </>
        ) : null}
        {step.type === 'condition' ? <Text variant="caption" tone="muted">Checks rules in order; the first that matches wins.</Text> : null}
        {step.type === 'action'
          ? step.items.map((a) => (
              <View key={a.id} style={[styles.media, { backgroundColor: colors.surfaceAlt }]}>
                <Zap size={13} color={meta.color} />
                <Text variant="caption" numberOfLines={2} style={{ flex: 1 }}>
                  {a.kind === 'set_field' ? `Set ${a.key || 'field'} = “${a.value}”` : a.kind === 'clear_field' ? `Clear ${a.key || 'field'}` : a.kind === 'human' ? `Hand over to a human (bot quiet ${a.hours ?? 12}h)` : `Call webhook ${a.url ? new URL(a.url, 'https://x').host : ''}`}
                </Text>
              </View>
            ))
          : null}
        {step.type === 'delay' ? <Text variant="bodyStrong">Wait {fmtMinutes(step.minutes)}</Text> : null}
        {step.type === 'goto' ? <Text variant="caption" tone="muted">Jumps to {step.target ? `“${flow.steps[step.target]?.name ?? 'step'}”` : '… (choose below)'}</Text> : null}

        <View style={{ gap: 6, marginTop: 2 }} onLayout={(e) => { outsY.current = e.nativeEvent.layout.y; emit(); }}>
          {outs.map((o) => {
            const editable = o.key.startsWith('c:') && inlineChoices.has(o.key.slice(2));
            const n = stat?.out[o.key.split(':')[1] ?? o.key] ?? stat?.out[o.key];
            const tint = o.tone === 'warn' ? colors.warning : o.tone === 'muted' ? colors.textFaint : meta.color;
            return (
              <View
                key={o.key}
                onLayout={(e) => { rowY.current[o.key] = e.nativeEvent.layout.y + e.nativeEvent.layout.height / 2; emit(); }}
                style={[styles.out, { borderColor: o.key.startsWith('c:') ? colors.primary + '55' : colors.border, backgroundColor: o.key.startsWith('c:') ? colors.primarySoft : 'transparent' }]}
              >
                {editable ? (
                  <TextInput
                    value={o.label === 'Button' || o.label === 'Choice' ? '' : o.label}
                    placeholder="Button title"
                    placeholderTextColor={colors.textFaint}
                    onFocus={onSelect}
                    onChangeText={(v) => setChoiceTitle({ id: o.key.slice(2), title: v }, v)}
                    style={[styles.outInput, { color: colors.primary }]}
                  />
                ) : (
                  <Text variant="caption" numberOfLines={1} style={{ flex: 1, color: o.tone === 'muted' ? colors.textMuted : o.tone === 'warn' ? colors.warning : colors.text }}>
                    {o.label}
                  </Text>
                )}
                {n !== undefined ? <Text variant="micro" tone="muted" style={{ marginRight: 4 }}>{n}</Text> : null}
                <Pressable onPress={() => onDot(o)} hitSlop={10} style={[styles.dot, { borderColor: tint, backgroundColor: o.next ? tint : colors.surface }]}>
                  {o.next ? <CircleDot size={10} color="#fff" /> : <Plus size={12} color={tint} />}
                </Pressable>
              </View>
            );
          })}
        </View>
      </View>
    </Pressable>
  );
}

export const newChoice = (title = ''): Choice => ({ id: uid('c'), title, next: null });
export { Copy, Trash2 };

const styles = StyleSheet.create({
  card: { borderRadius: 16, overflow: 'visible' },
  startTag: { position: 'absolute', top: -11, left: 14, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, zIndex: 2 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, height: 45 },
  icon: { width: 26, height: 26, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  name: { flex: 1, fontSize: 14, fontWeight: '600', paddingVertical: 2, outlineStyle: 'none' } as never,
  badge: { minWidth: 22, height: 20, borderRadius: 10, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  more: { padding: 2 },
  bubble: { borderRadius: 12, borderTopLeftRadius: 4, paddingHorizontal: 10, paddingVertical: 8 },
  bubbleText: { fontSize: 14, lineHeight: 19, minHeight: 38, outlineStyle: 'none' } as never,
  media: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 10, padding: 8 },
  cta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1, borderRadius: 10, paddingVertical: 7 },
  out: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 10, paddingLeft: 10, paddingRight: 0, minHeight: 34, marginRight: -13 },
  outInput: { flex: 1, fontSize: 13, fontWeight: '600', paddingVertical: 6, outlineStyle: 'none' } as never,
  dot: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, alignItems: 'center', justifyContent: 'center', marginRight: -12 },
});
