/**
 * The Bot Studio canvas: steps arrange themselves in columns from the first
 * step, and every output (button, answer, rule…) has a dot on the card's right
 * edge. An empty dot shows "+": tapping it adds the next step already connected.
 * Lines are drawn from each dot to the step it points at.
 */
import { CalendarDays, ClipboardList, GripHorizontal, StickyNote, CircleDot, Copy, Flag, GitBranch, GitFork, Hourglass, Image as ImageIcon, Link2, List, MessageSquare, MoreHorizontal, Plus, CornerDownRight, Repeat, HelpCircle, Trash2, Zap } from 'lucide-react-native';
import { ActionIcon } from './ActionIcon';
import { focusAction } from './actionFocus';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, TextInput, View, type LayoutChangeEvent } from 'react-native';
import Svg, { Path, Circle } from 'react-native-svg';

import { Text } from '@/components/ui';
import { hoverTitle } from '@/lib/hoverTitle';
import { STEP_META, choiceList, fmtMinutes, layout, listBoxText, outputsOf, reachable, uid, type Out } from '@/lib/botFlow';
import { actionStepTitle, actionSummary, isAutoActionName, plainField, stepDisplayName, triggerTargets } from '@/lib/botFlow';
import type { BotStats, Choice, Flow, MessageItem, Step, StepType, Trigger } from '@/services/bots';
import { TRIGGER_DEF } from './catalog';
import { useTheme } from '@/theme/ThemeProvider';

const ORDER_ST: Record<string, string> = { created: 'new', paid: 'paid', fulfilled: 'shipped', cancelled: 'cancelled', updated: 'changed', abandoned: 'cart left' };
export const CARD_W = 300;
/** When a line drag just ended (so the dot's tap doesn't also open a menu). */
let lastWire = 0;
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
  foreach: Repeat,
  booking: CalendarDays,
};

type Props = {
  flow: Flow;
  selected: string | null;
  zoom: number;
  stats?: BotStats | null;
  /** Step id → its "#N" number, shown on each card so a step is easy to find and refer to. */
  numbers?: Record<string, number>;
  onSelect: (id: string | null) => void;
  onChange: (step: Step) => void;
  /** `at`: where a dragged line was dropped on empty canvas (the new step goes there). */
  onAddFrom: (stepId: string, out: Out, at?: { x: number; y: number }) => void;
  /** Remove one connection (the line's trash button). */
  onDisconnect?: (fromId: string, out: Out) => void;
  /** Changes to this number ask the canvas for the zoom that shows every card; it answers through onFit. */
  fitSignal?: number;
  onFit?: (zoom: number) => void;
  onOutMenu: (stepId: string, out: Out) => void;
  onStepMenu: (stepId: string) => void;
  onDuplicate?: (stepId: string) => void;
  onDelete?: (stepId: string) => void;
  onStatPress?: (stepId: string) => void;
  onTriggerChange: (t: Trigger) => void;
  /** A line was dragged from an output dot and dropped on a card. */
  onConnect?: (fromId: string, out: Out, toId: string) => void;
  /** A card was dragged to a new spot (canvas units). */
  onMoveCard?: (id: string, p: { x: number; y: number }) => void;
};

export function Canvas({ flow, selected, zoom, stats, numbers, onSelect, onChange, onAddFrom, onOutMenu, onStepMenu, onDuplicate, onDelete, onStatPress, onTriggerChange, onMoveCard, onConnect, onDisconnect, fitSignal, onFit }: Props) {
  const [vp, setVp] = useState({ w: 0, h: 0 });
  const [drag, setDrag] = useState<{ id: string; dx: number; dy: number } | null>(null);
  // A line being dragged from an output dot: start and pointer, in canvas units.
  const [wire, setWire] = useState<{ x1: number; y1: number; x2: number; y2: number; color: string } | null>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [hoverLine, setHoverLine] = useState<string | null>(null);
  const board = useRef<unknown>(null);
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
  // Cards the user placed by hand keep their spot; the rest are arranged automatically.
  for (const [id, p] of Object.entries(flow.pos ?? {})) if (pos[id]) pos[id] = { x: p.x, y: p.y };
  if (drag && pos[drag.id]) pos[drag.id] = { x: Math.max(0, pos[drag.id].x + drag.dx / zoom), y: Math.max(0, pos[drag.id].y + drag.dy / zoom) };
  let maxX = 0;
  for (const [id, p] of Object.entries(pos)) { maxX = Math.max(maxX, p.x + CARD_W); maxH = Math.max(maxH, p.y + (heights[id] ?? 180)); }
  const width = Math.max(PAD * 2 + Math.max(1, columns.length) * (CARD_W + GAP_X), maxX + GAP_X + PAD);
  const height = Math.max(maxH + PAD + 200, 600);
  /** Pointer down on an output dot: dragging it draws a line; dropping on a card connects it. A plain tap still opens the menu. */
  const wireFrom = (cardId: string, out: Out, color: string) => (e: { nativeEvent: { pageX: number; pageY: number } }) => {
    if (!onConnect || Platform.OS !== 'web' || typeof window === 'undefined') return;
    const el = board.current as unknown as HTMLElement | null;
    const p = pos[cardId];
    const dy = dots[`${cardId}|${out.key}`];
    if (!el || !p || dy === undefined) return;
    const toCanvas = (ev: { clientX: number; clientY: number }) => { const r = el.getBoundingClientRect(); return { x: (ev.clientX - r.left) / zoom, y: (ev.clientY - r.top) / zoom }; };
    const x0 = e.nativeEvent.pageX, y0 = e.nativeEvent.pageY;
    const start = { x1: p.x + CARD_W, y1: p.y + dy };
    let moved = false;
    const hit = (c: { x: number; y: number }) => {
      for (const [id, q] of Object.entries(pos)) {
        if (id === cardId || !flow.steps[id]) continue;
        if (c.x >= q.x && c.x <= q.x + CARD_W && c.y >= q.y - 14 && c.y <= q.y + (heights[id] ?? 180)) return id;
      }
      return null;
    };
    const move = (ev: PointerEvent) => {
      if (!moved && Math.abs(ev.pageX - x0) + Math.abs(ev.pageY - y0) < 6) return;
      moved = true;
      ev.preventDefault();
      const c = toCanvas(ev);
      setWire({ ...start, x2: c.x, y2: c.y, color });
      setHover(hit(c));
    };
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      setWire(null);
      setHover(null);
      if (!moved) return;
      lastWire = Date.now();
      const c = toCanvas(ev);
      const target = hit(c);
      if (target) onConnect(cardId, out, target);
      // Dropped on empty canvas: pick the next step, placed where the line ended (like uChat).
      else if (Math.abs(c.x - start.x1) + Math.abs(c.y - start.y1) > 40) onAddFrom(cardId, out, { x: Math.max(0, Math.round(c.x)), y: Math.max(0, Math.round(c.y - 22)) });
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  const grip = (id: string) =>
    onMoveCard ? (
      <DragGrip
        onDrag={(dx, dy) => setDrag({ id, dx, dy })}
        onDrop={(dx, dy) => {
          setDrag(null);
          const p = pos[id];
          // `pos` here is from the render when the drag started, so it has no drag offset yet.
          if (p && Math.abs(dx) + Math.abs(dy) > 3) onMoveCard(id, { x: Math.round(Math.max(0, p.x + dx / zoom)), y: Math.round(Math.max(0, p.y + dy / zoom)) });
        }}
      />
    ) : null;

  // Lines: from each connected dot to the target card's left side (header height).
  const lines: { d: string; color: string; key: string; from: string; out: Out; mid: { x: number; y: number } }[] = [];
  /** Point halfway along a cubic curve. */
  const midOf = (x1: number, y1: number, c1x: number, c1y: number, c2x: number, c2y: number, x2: number, y2: number) => ({ x: (x1 + 3 * c1x + 3 * c2x + x2) / 8, y: (y1 + 3 * c1y + 3 * c2y + y2) / 8 });
  for (const t of flow.triggers ?? []) {
    const p = pos[t.id];
    if (!p) continue;
    for (const o of triggerTargets(t)) {
      const dy = dots[`${t.id}|${o.key}`];
      if (!o.next || !pos[o.next] || dy === undefined) continue;
      const x1 = p.x + CARD_W, y1 = p.y + dy, x2 = pos[o.next].x, y2 = pos[o.next].y + 22;
      const dx = Math.max(50, (x2 - x1) / 2);
      lines.push({ key: `${t.id}|${o.key}`, from: t.id, out: { key: o.key, label: o.key === 'next' ? 'Then' : 'Also', next: o.next }, mid: midOf(x1, y1, x1 + dx, y1, x2 - dx, y2, x2, y2), color: colors.primary, d: `M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}` });
    }
  }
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
      // A real loop (target in an earlier column, above or level) goes around underneath; anything else is a plain S-curve.
      const back = x2 <= x1 - CARD_W && y2 <= y1 + 40;
      const dx = back ? 140 : Math.max(60, Math.abs(x2 - x1) / 2);
      const d = back
        ? `M${x1},${y1} C${x1 + dx},${y1} ${x1 + dx},${Math.max(y1, y2) + 120} ${(x1 + x2) / 2},${Math.max(y1, y2) + 120} S${x2 - dx},${y2} ${x2},${y2}`
        : `M${x1},${y1} C${x1 + dx},${y1} ${x2 - dx},${y2} ${x2},${y2}`;
      const mid = back ? { x: (x1 + x2) / 2, y: Math.max(y1, y2) + 120 } : midOf(x1, y1, x1 + dx, y1, x2 - dx, y2, x2, y2);
      lines.push({ d, key: `${s.id}|${o.key}`, from: s.id, out: o, mid, color: o.tone === 'warn' ? colors.warning : o.tone === 'muted' ? colors.textFaint : STEP_META[s.type].color });
    }
  }

  // "Fit to screen": the zoom at which every card fits the visible area.
  const fitRef = useRef(fitSignal);
  useEffect(() => {
    if (fitSignal === undefined || fitSignal === fitRef.current) return;
    fitRef.current = fitSignal;
    if (!vp.w || !vp.h || !onFit) return;
    const cw = maxX + PAD, ch = maxH + PAD;
    onFit(Math.max(0.2, Math.min(1.2, +Math.min(vp.w / cw, vp.h / ch).toFixed(2))));
  });
  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ minHeight: '100%' }} onLayout={(e: LayoutChangeEvent) => { const { width: w, height: h } = e.nativeEvent.layout; setVp((v) => (v.w === w && v.h === h ? v : { w, h })); }}>
      <ScrollView horizontal contentContainerStyle={{ minWidth: '100%' }}>
        <Pressable onPress={() => onSelect(null)} style={{ width: width * zoom, height: height * zoom }}>
          <View ref={board as never} style={{ width, height, transform: [{ scale: zoom }], transformOrigin: 'top left' } as never}>
            <DotGrid width={width} height={height} color={colors.border} />
            <Svg width={width} height={height} style={StyleSheet.absoluteFill} pointerEvents="none">
              {lines.map((l) => (
                <Path key={l.key} d={l.d} stroke={l.color} strokeWidth={hoverLine === l.key ? 4 : 2} strokeDasharray={hoverLine === l.key ? '8 5' : undefined} fill="none" opacity={hoverLine === l.key ? 1 : 0.85} />
              ))}
              {wire ? (
                <Path d={`M${wire.x1},${wire.y1} C${wire.x1 + 60},${wire.y1} ${wire.x2 - 60},${wire.y2} ${wire.x2},${wire.y2}`} stroke={wire.color} strokeWidth={2.5} strokeDasharray="6 4" fill="none" />
              ) : null}
              {lines.map((l) => {
                const m = /([\d.]+),([\d.]+)$/.exec(l.d);
                return m ? <Circle key={`${l.key}e`} cx={Number(m[1])} cy={Number(m[2])} r={4} fill={l.color} /> : null;
              })}
            </Svg>
            {Platform.OS === 'web'
              ? lines.map((l) => (
                  <LineTools
                    key={`tools-${l.key}`}
                    at={l.mid}
                    color={l.color}
                    active={hoverLine === l.key}
                    onHover={(on) => setHoverLine((h) => (on ? l.key : h === l.key ? null : h))}
                    onInsert={() => onOutMenu(l.from, l.out)}
                    onDelete={onDisconnect ? () => { setHoverLine(null); onDisconnect(l.from, l.out); } : undefined}
                  />
                ))
              : null}
            {(flow.triggers ?? []).map((t) =>
              pos[t.id] ? (
                <View key={t.id} nativeID={`bot-card-${t.id}`} style={{ position: 'absolute', left: pos[t.id].x, top: pos[t.id].y, width: CARD_W }} onLayout={(e: LayoutChangeEvent) => setHeight(t.id, Math.round(e.nativeEvent.layout.height))}>
                  {grip(t.id)}
                  <TriggerCard
                    trigger={t}
                    selected={selected === t.id}
                    count={stats?.steps[t.id]?.reached}
                    onSelect={() => onSelect(t.id)}
                    onChange={onTriggerChange}
                    onMenu={() => onStepMenu(t.id)}
                    onDot={(key, next) => { if (Date.now() - lastWire < 500) return; const o = { key, label: key === 'next' ? 'Then' : 'Also', next }; if (next) onOutMenu(t.id, o); else onAddFrom(t.id, o); }}
                    onDotDown={(key, next) => wireFrom(t.id, { key, label: 'Then', next }, colors.primary)}
                    onDotY={(key, y) => setDot(`${t.id}|${key}`, y)}
                  />
                </View>
              ) : null,
            )}
            {Object.values(flow.steps).map((s) =>
              pos[s.id] ? (
                <View
                  key={s.id}
                  nativeID={`bot-card-${s.id}`}
                  style={{ position: 'absolute', left: pos[s.id].x, top: pos[s.id].y, width: CARD_W }}
                  onLayout={(e: LayoutChangeEvent) => {
                    setHeight(s.id, Math.round(e.nativeEvent.layout.height));
                  }}
                >
                  {grip(s.id)}
                  <StepCard
                    step={s}
                    num={numbers?.[s.id]}
                    isStart={!flow.triggers?.length && flow.start === s.id}
                    loose={!reach.has(s.id)}
                    selected={selected === s.id}
                    flow={flow}
                    stat={stats?.steps[s.id]}
                    onSelect={() => onSelect(s.id)}
                    onChange={onChange}
                    onMenu={() => onStepMenu(s.id)}
                    onDuplicate={onDuplicate ? () => onDuplicate(s.id) : undefined}
                    onDelete={onDelete ? () => onDelete(s.id) : undefined}
                    onStat={onStatPress ? () => onStatPress(s.id) : undefined}
                    onDot={(o) => { if (Date.now() - lastWire < 500) return; if (o.next) onOutMenu(s.id, o); else onAddFrom(s.id, o); }}
                    onDotDown={(o) => wireFrom(s.id, o, STEP_META[s.type].color)}
                    dropTarget={hover === s.id}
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

/** Middle of a line (like uChat): hover shows it bold, with "insert a step" and "disconnect". */
function LineTools({ at, color, active, onHover, onInsert, onDelete }: { at: { x: number; y: number }; color: string; active: boolean; onHover: (on: boolean) => void; onInsert: () => void; onDelete?: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onHoverIn={() => onHover(true)}
      onHoverOut={() => onHover(false)}
      onPress={onInsert}
      style={{ position: 'absolute', left: at.x - (active ? 34 : 9), top: at.y - (active ? 15 : 9), zIndex: 4, flexDirection: 'row', gap: 6, padding: active ? 4 : 0 }}
    >
      {active ? (
        <>
          {onDelete ? (
            <Pressable onPress={onDelete} style={[styles.lineBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Trash2 size={14} color={colors.danger} />
            </Pressable>
          ) : null}
          <Pressable onPress={onInsert} style={[styles.lineBtn, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Plus size={14} color={colors.primaryText} />
          </Pressable>
        </>
      ) : (
        <View style={{ width: 18, height: 18, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color, opacity: 0.55 }} />
        </View>
      )}
    </Pressable>
  );
}

/** The ⠿ handle above a card: drag it to move the card anywhere (web). */
function DragGrip({ onDrag, onDrop }: { onDrag: (dx: number, dy: number) => void; onDrop: (dx: number, dy: number) => void }) {
  const { colors } = useTheme();
  const start = (e: { nativeEvent: { pageX: number; pageY: number } }) => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const x0 = e.nativeEvent.pageX, y0 = e.nativeEvent.pageY;
    const move = (ev: PointerEvent) => { ev.preventDefault(); onDrag(ev.pageX - x0, ev.pageY - y0); };
    const up = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      onDrop(ev.pageX - x0, ev.pageY - y0);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };
  if (Platform.OS !== 'web') return null;
  return (
    <Pressable onPressIn={start} style={[styles.grip, { backgroundColor: colors.surface, borderColor: colors.border }, { cursor: 'grab', userSelect: 'none' } as object]}>
      <GripHorizontal size={14} color={colors.textMuted} />
    </Pressable>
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
  num,
  flow,
  isStart,
  loose,
  selected,
  stat,
  onSelect,
  onChange,
  onMenu,
  onDuplicate,
  onDelete,
  onStat,
  onDot,
  onDotDown,
  dropTarget,
  onDotY,
}: {
  step: Step;
  num?: number;
  flow: Flow;
  isStart: boolean;
  loose: boolean;
  selected: boolean;
  stat?: { reached: number; out: Record<string, number> };
  onSelect: () => void;
  onChange: (s: Step) => void;
  onMenu: () => void;
  onDuplicate?: () => void;
  onDelete?: () => void;
  onStat?: () => void;
  onDot: (o: Out) => void;
  onDotDown?: (o: Out) => (e: { nativeEvent: { pageX: number; pageY: number } }) => void;
  dropTarget?: boolean;
  onDotY: (key: string, y: number) => void;
}) {
  const { colors } = useTheme();
  const meta = STEP_META[step.type];
  const Icon = STEP_ICON[step.type];
  const outs = outputsOf(step);
  const bodyY = useRef(0);
  // The inline message box grows to fit its text, so the whole message is always shown (not clipped to a line or two).
  const [msgH, setMsgH] = useState<Record<string, number>>({});
  const outsY = useRef(0);
  const rowY = useRef<Record<string, number>>({});
  const emit = () => {
    for (const [k, y] of Object.entries(rowY.current)) onDotY(k, Math.round(bodyY.current + outsY.current + y));
  };
  const bubble = colors.primarySoft;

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
          borderColor: dropTarget ? colors.primary : selected ? meta.color : colors.border,
          borderWidth: dropTarget ? 3 : selected ? 2 : 1,
          opacity: loose ? 0.75 : 1,
          ...(Platform.OS === 'web' ? ({ boxShadow: selected ? `0 8px 24px ${meta.color}2E` : 'none' } as object) : {}),
        },
      ]}
    >
      {isStart ? (
        <View style={[styles.startTag, { backgroundColor: colors.primary }]}>
          <Flag size={11} color={colors.onPrimary} />
          <Text variant="micro" style={{ color: colors.onPrimary, fontWeight: '700' }}>Starts here</Text>
        </View>
      ) : null}
      <View style={[styles.head, { borderBottomColor: colors.border }]}>
        {num ? (
          <View style={[styles.num, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
            <Text variant="micro" weight="700" tone="muted" style={{ fontVariant: ['tabular-nums'] }}>{num}</Text>
          </View>
        ) : null}
        {step.type === 'action' && step.items[0] ? (
          <ActionIcon action={step.items[0] as never} size={22} />
        ) : (
          <View style={[styles.icon, { backgroundColor: meta.color + '1A' }]}>
            <Icon size={15} color={meta.color} />
          </View>
        )}
        <TextInput
          value={step.type === 'action' && isAutoActionName(step.name) && step.items.length ? stepDisplayName(step) : step.name ?? ''}
          placeholder={meta.label}
          placeholderTextColor={colors.textFaint}
          onChangeText={(name) => onChange({ ...step, name })}
          onFocus={onSelect}
          style={[styles.name, { color: colors.text }]}
        />
        {stat ? (
          <Pressable onPress={onStat} style={[styles.badge, { backgroundColor: meta.color }]}>
            <Text variant="micro" style={{ color: colors.onPrimary, fontWeight: '700' }}>{stat.reached}</Text>
          </Pressable>
        ) : null}
        {selected && onDuplicate ? <Pressable onPress={onDuplicate} hitSlop={6} style={styles.more} accessibilityRole="button" accessibilityLabel="Duplicate this step" {...tip('Duplicate this step')}><Copy size={15} color={colors.textMuted} /></Pressable> : null}
        {selected && onDelete ? <Pressable onPress={onDelete} hitSlop={6} style={styles.more} accessibilityRole="button" accessibilityLabel="Delete this step" {...tip('Delete this step')}><Trash2 size={15} color={colors.danger} /></Pressable> : null}
        <Pressable onPress={onMenu} hitSlop={8} style={styles.more} accessibilityRole="button" accessibilityLabel="More options" {...tip('More options')}>
          <MoreHorizontal size={18} color={colors.textMuted} />
        </Pressable>
      </View>
      {step.note ? (
        <View style={{ flexDirection: 'row', gap: 6, paddingHorizontal: 12, paddingVertical: 6, backgroundColor: colors.warningSoft }}>
          <StickyNote size={12} color={colors.warning} style={{ marginTop: 2 }} />
          <Text variant="micro" numberOfLines={3} style={{ flex: 1, color: colors.text }}>{step.note}</Text>
        </View>
      ) : null}

      <View style={{ padding: 12, gap: 8 }} onLayout={(e) => { bodyY.current = e.nativeEvent.layout.y; emit(); }}>
        {step.type === 'message'
          ? step.items.map((it, i) => (
              <View key={it.id} style={{ gap: 6 }}>
                {it.kind === 'media' ? (
                  <View style={[styles.media, { backgroundColor: colors.surfaceAlt }]}>
                    <ImageIcon size={16} color={colors.textMuted} />
                    <Text variant="caption" tone="muted" numberOfLines={1} style={{ flex: 1 }}>
                      {({ image: 'Picture', video: 'Video', document: 'File', audio: 'Voice or audio' } as Record<string, string>)[it.media] ?? it.media}{it.url ? `: ${it.url.split('/').pop()}` : ': not added yet'}
                    </Text>
                  </View>
                ) : null}
                {it.kind === 'text' || it.kind === 'list' || it.kind === 'cta' || (it.kind === 'media' && it.media !== 'audio') ? (
                  <View style={[styles.bubble, { backgroundColor: bubble }]}>
                    <TextInput
                      multiline
                      scrollEnabled={false}
                      value={it.kind === 'media' ? it.caption ?? '' : it.text}
                      placeholder={it.kind === 'media' ? 'Caption (optional)' : 'Type your message…'}
                      placeholderTextColor={colors.textFaint}
                      onFocus={onSelect}
                      onContentSizeChange={(e) => { const h = Math.ceil(e.nativeEvent.contentSize.height); setMsgH((m) => (m[it.id] === h ? m : { ...m, [it.id]: h })); }}
                      onChangeText={(v) => setItem(i, it.kind === 'media' ? { ...it, caption: v } : { ...it, text: v })}
                      style={[styles.bubbleText, { color: colors.text, height: Math.max(38, msgH[it.id] ?? 0) }]}
                    />
                  </View>
                ) : null}
                {it.kind === 'template' ? (
                  <View style={[styles.bubble, { backgroundColor: bubble }]}>
                    <Text variant="micro" tone="primary" weight="700">{it.name ? `Template: ${it.name}` : 'Template: not chosen yet'}</Text>
                    {it.preview ? <Text variant="caption" numberOfLines={4}>{it.preview}</Text> : null}
                  </View>
                ) : null}
                {it.kind === 'form' ? (
                  <View style={[styles.bubble, { backgroundColor: bubble }]}>
                    <Text variant="micro" tone="primary" weight="700">{it.formName ? `Form: ${it.formName}` : 'Form: not chosen yet'}</Text>
                    {it.text ? <Text variant="caption" numberOfLines={2}>{it.text}</Text> : null}
                    <View style={[styles.cta, { borderColor: colors.border, marginTop: 4 }]}>
                      <ClipboardList size={13} color={colors.primaryText} />
                      <Text variant="caption" tone="primary" numberOfLines={1}>{it.cta || 'Open form'}</Text>
                    </View>
                  </View>
                ) : null}
                {it.kind === 'product' || it.kind === 'products' || it.kind === 'catalog' || it.kind === 'location' || it.kind === 'contact' || it.kind === 'carousel' || it.kind === 'address_request' || it.kind === 'location_request' ? (
                  <View style={[styles.bubble, { backgroundColor: bubble }]}>
                    <Text variant="micro" tone="primary" weight="700">{it.kind === 'address_request' ? 'Address form' : it.kind === 'location_request' ? 'Send location button' : it.kind === 'product' ? 'Product' : it.kind === 'products' ? 'Products' : it.kind === 'catalog' ? 'Catalogue' : it.kind === 'location' ? 'Location' : it.kind === 'carousel' ? 'Carousel' : 'Contact card'}</Text>
                    <Text variant="caption" numberOfLines={2}>{it.kind === 'location' ? it.name || `${it.lat}, ${it.lng}` : it.kind === 'contact' ? `${it.name} · ${it.phone}` : it.kind === 'carousel' ? (it.name ? `${it.name} · ${it.cards.length} cards` : 'Choose a carousel template in the panel') : it.text || 'Choose the products in the panel'}</Text>
                  </View>
                ) : null}
                {it.kind === 'cta' ? (
                  <View style={[styles.cta, { borderColor: colors.border }]}>
                    <Link2 size={13} color={colors.primaryText} />
                    <Text variant="caption" tone="primary" numberOfLines={1}>{it.title || 'Link button'}</Text>
                  </View>
                ) : null}
                {it.kind === 'list' ? (
                  <View style={[styles.cta, { borderColor: colors.border }]}>
                    <List size={13} color={colors.primaryText} />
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
              {step.kind === 'collect' ? `Collects ${(step.fields ?? []).map((f) => f.label || f.key).filter(Boolean).join(', ') || 'details'}` : `Waits for ${({ choice: 'a choice', text: 'a typed answer', number: 'a number', email: 'an email', phone: 'a phone number', date: 'a date', location: 'their location', media: 'a photo or file', address: 'an address', regex: 'a matching answer' } as Record<string, string>)[step.kind ?? 'text'] ?? 'an answer'}`}
              {step.saveTo ? ` · saves as “${plainField(step.saveTo)}”` : ''}
            </Text>
          </>
        ) : null}
        {step.type === 'condition' ? <Text variant="caption" tone="muted">Checks rules in order; the first that matches wins.</Text> : null}
        {step.type === 'action'
          ? step.items.map((a) => (
              <Pressable key={a.id} onPress={() => { focusAction(a.id); onSelect(); }} accessibilityRole="button" accessibilityLabel={`Open: ${actionSummary(a)}`} style={[styles.media, { backgroundColor: colors.surfaceAlt }]}>
                <ActionIcon action={a as never} size={16} />
                <Text variant="caption" numberOfLines={2} style={{ flex: 1 }}>
                  {actionSummary(a)}
                </Text>
              </Pressable>
            ))
          : null}
        {step.type === 'delay' ? <Text variant="bodyStrong">{step.untilOpen ? 'Wait until we are open' : step.until ? (step.until.field ? `Wait until the date in ${step.until.field || 'a field'}` : `Wait until ${step.until.date || 'a date'}`) : `Wait ${fmtMinutes(step.minutes)}`}</Text> : null}
        {step.type === 'foreach' ? <Text variant="caption">{step.list ? `Repeats for each item in “${plainField(step.list)}” (up to ${step.max ?? 20})` : 'Choose the list in the panel'}</Text> : null}
        {step.type === 'booking' ? <Text variant="caption">{`${step.text || 'Pick a day'} · free days, then times${step.service ? ` · ${step.service}` : ''}`}</Text> : null}
        {step.type === 'goto' ? <Text variant="caption" tone="muted">{step.target ? (flow.steps[step.target] ? `Jumps to “${stepDisplayName(flow.steps[step.target])}”` : 'The step it jumped to was removed. Choose another in the panel') : 'Choose where to jump in the panel'}</Text> : null}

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
                    style={[styles.outInput, { color: colors.primaryText }]}
                  />
                ) : (
                  <Text variant="caption" numberOfLines={1} style={{ flex: 1, color: o.tone === 'muted' ? colors.textMuted : o.tone === 'warn' ? colors.warning : colors.text }}>
                    {o.label}
                  </Text>
                )}
                {n !== undefined ? <Text variant="micro" tone="muted" style={{ marginRight: 4 }}>{n}</Text> : null}
                <Pressable onPress={() => onDot(o)} onPressIn={onDotDown?.(o)} hitSlop={10} style={[styles.dot, { borderColor: tint, backgroundColor: o.next ? tint : colors.surface }]}>
                  {o.next ? <CircleDot size={10} color={colors.onPrimary} /> : <Plus size={12} color={tint} />}
                </Pressable>
              </View>
            );
          })}
        </View>
      </View>
    </Pressable>
  );
}

// ---------- a trigger card ("Starts when …") ----------
function TriggerCard({ trigger: t, selected, count, onSelect, onChange, onMenu, onDot, onDotDown, onDotY }: { trigger: Trigger; selected: boolean; count?: number; onSelect: () => void; onChange: (t: Trigger) => void; onMenu: () => void; onDot: (key: string, next: string | null) => void; onDotDown?: (key: string, next: string | null) => (e: { nativeEvent: { pageX: number; pageY: number } }) => void; onDotY: (key: string, y: number) => void }) {
  const { colors } = useTheme();
  const G = colors.primary;
  const def = TRIGGER_DEF[t.kind];
  const Icon = def?.Icon ?? Flag;
  // The box shows what is saved on the trigger, so the side panel and this card never disagree.
  const [typed, setRaw] = useState((t.kind === 'template_button' ? t.buttons : t.words)?.join(', ') ?? '');
  const whole = t.kind === 'keyword' && t.match === 'regex';
  const raw = listBoxText(typed, t.kind === 'template_button' ? t.buttons : t.words, whole);
  const bodyY = useRef(0);
  const rowY = useRef<Record<string, number>>({});
  const emit = () => { for (const [k, y] of Object.entries(rowY.current)) onDotY(k, Math.round(bodyY.current + y)); };
  const targets = triggerTargets(t);
  const summary =
    t.kind === 'no_match' ? (t.every ? `At most once every ${fmtMinutes(t.every)} per contact` : 'Every time')
    : t.kind === 'ctwa' ? (() => { const ids = [...(t.campaignIds ?? []), ...(t.adsetIds ?? []), ...(t.adIds ?? [])]; return ids.length ? ids.map((x) => t.adLabels?.[x] ?? x).join(', ') : 'Any ad'; })()
    : t.kind === 'tag_added' || t.kind === 'tag_removed' ? `${t.kind === 'tag_added' ? 'Tag added' : 'Tag removed'}: ${t.tag || 'any tag'}`
    : t.kind === 'field_changed' ? `${t.field || 'Any field'}${t.value ? ` becomes ${t.value}` : ' changes'}`
    : t.kind === 'media_received' ? ((t.mediaTypes ?? []).length ? `When they send: ${(t.mediaTypes ?? []).map((m) => ({ image: 'photo', video: 'video', document: 'file', audio: 'voice note', location: 'location' } as Record<string, string>)[m]).join(', ')}` : 'Any photo, file, voice note or location')
    : t.kind === 'order' ? ((t.statuses ?? []).length ? `Orders: ${(t.statuses ?? []).map((x) => ORDER_ST[x] ?? x).join(', ')}` : 'Any order update')
    : t.kind === 'missed_call' ? 'When your missed-call number reports a call'
    : t.kind === 'sla' ? `No reply for ${fmtMinutes(t.minutes ?? 30)}`
    : t.kind === 'agent_assigned' ? 'When a chat is assigned'
    : t.kind === 'chat_closed' ? 'When a chat is marked done'
    : t.kind === 'webhook' ? 'Link in the side panel'
    : t.kind === 'sheet_row' ? (t.spreadsheetId ? `${t.sheetTitle || 'Google Sheet'}${t.sheet ? ` · ${t.sheet}` : ''}${t.phoneCol ? ` · phone: ${t.phoneCol}` : ' · choose the phone column'}` : 'Choose the sheet in the panel')
    : t.kind === 'template_delivered' ? `When a message is ${t.status ?? 'delivered'}`
    : t.kind === 'schedule' ? `${({ daily: 'Every day', weekly: `Every ${(t.weekdays ?? ['mon']).join(', ')}`, monthly: `Day ${t.dom ?? 1} of every month`, once: `On ${t.date || 'a date'}` } as Record<string, string>)[t.repeat ?? 'daily']} · ${t.time || '10:00'} · ${(t.audience ?? 'numbers') === 'numbers' ? `${(t.numbers ?? []).length} number(s)` : t.audience === 'field' ? `field ${t.field || '…'}` : 'recent chats'}`
    : t.kind === 'date_based' ? (t.field ? `${t.when === 'on' || !t.days ? 'On' : `${t.days} day${t.days === 1 ? '' : 's'} ${t.when ?? 'before'}`} {{${t.field}}} · ${t.time || '09:00'}` : 'Choose the date field in the panel')
    : def?.hint ?? '';
  return (
    <Pressable onPress={onSelect} style={[styles.card, { backgroundColor: colors.surface, borderColor: selected ? G : G + '55', borderWidth: selected ? 2 : 1.5, ...(Platform.OS === 'web' ? ({ boxShadow: selected ? `0 8px 24px ${G}2E` : 'none' } as object) : {}) }]}>
      <View style={[styles.startTag, { backgroundColor: G }]}>
        <Flag size={11} color={colors.onPrimary} />
        <Text variant="micro" style={{ color: colors.onPrimary, fontWeight: '700' }}>Starts when</Text>
      </View>
      <View style={[styles.head, { borderBottomColor: colors.border }]}>
        <View style={[styles.icon, { backgroundColor: G + '1A' }]}><Icon size={15} color={G} /></View>
        <Text variant="caption" weight="700" style={{ flex: 1 }} numberOfLines={1}>{t.title ?? def?.label ?? t.kind}</Text>
        {count !== undefined ? (
          <View style={[styles.badge, { backgroundColor: G }]}><Text variant="micro" style={{ color: colors.onPrimary, fontWeight: '700' }}>{count}</Text></View>
        ) : null}
        <Pressable onPress={onMenu} hitSlop={8} style={styles.more} accessibilityRole="button" accessibilityLabel="More options" {...tip('More options')}><MoreHorizontal size={18} color={colors.textMuted} /></Pressable>
      </View>
      <View style={{ padding: 12, gap: 8 }} onLayout={(e) => { bodyY.current = e.nativeEvent.layout.y; emit(); }}>
        {t.kind === 'keyword' ? (
          <>
            <View style={{ flexDirection: 'row', gap: 4 }}>
              {t.match && !['is', 'contains', 'starts'].includes(t.match) ? (
                <View style={[styles.mini, { backgroundColor: G }]}>
                  <Text variant="micro" weight="700" style={{ color: colors.onPrimary }}>{({ ends: 'Ends with', not_contains: 'Has none of', regex: 'My own rule' } as Record<string, string>)[t.match]}</Text>
                </View>
              ) : null}
              {(['is', 'contains', 'starts'] as const).map((m) => (
                <Pressable key={m} onPress={() => onChange({ ...t, match: m })} style={[styles.mini, { backgroundColor: (t.match ?? 'is') === m ? G : colors.surfaceAlt }]}>
                  <Text variant="micro" weight="700" style={{ color: (t.match ?? 'is') === m ? colors.onPrimary : colors.textMuted }}>{m === 'is' ? 'Exactly' : m === 'contains' ? 'Contains' : 'Starts with'}</Text>
                </Pressable>
              ))}
            </View>
            <TextInput
              value={raw}
              onFocus={onSelect}
              placeholder="hi, hello, menu"
              placeholderTextColor={colors.textFaint}
              onChangeText={(v) => { setRaw(v); onChange({ ...t, words: whole ? (v.trim() ? [v.trim()] : []) : v.split(',').map((w) => w.trim()).filter(Boolean) }); }}
              style={[styles.kwBox, { borderColor: colors.border, color: colors.text, backgroundColor: colors.surfaceAlt }]}
            />
          </>
        ) : t.kind === 'template_button' ? (
          <TextInput
            value={raw}
            onFocus={onSelect}
            placeholder="Any button, or titles: Yes I'm in, Interested"
            placeholderTextColor={colors.textFaint}
            onChangeText={(v) => { setRaw(v); onChange({ ...t, buttons: v.split(',').map((w) => w.trim()).filter(Boolean) }); }}
            style={[styles.kwBox, { borderColor: colors.border, color: colors.text, backgroundColor: colors.surfaceAlt }]}
          />
        ) : (
          <Text variant="micro" tone="muted">{summary}</Text>
        )}
        {targets.map((o, i) => (
          <View key={o.key} onLayout={(e) => { rowY.current[o.key] = e.nativeEvent.layout.y + e.nativeEvent.layout.height / 2; emit(); }} style={[styles.out, { borderColor: G + '55' }]}>
            <Text variant="caption" style={{ flex: 1 }}>{i === 0 ? (targets.length > 1 ? '1. First' : 'Then') : `${i + 1}. Then also`}</Text>
            <Pressable onPress={() => onDot(o.key, o.next)} onPressIn={onDotDown?.(o.key, o.next)} hitSlop={10} style={[styles.dot, { borderColor: G, backgroundColor: o.next ? G : colors.surface }]}>
              {o.next ? <CircleDot size={10} color={colors.onPrimary} /> : <Plus size={12} color={G} />}
            </Pressable>
          </View>
        ))}
        {t.next ? (
          <Pressable onPress={() => onDot('more:new', null)} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' }}>
            <Plus size={12} color={G} />
            <Text variant="micro" weight="700" style={{ color: G }}>Connect another step</Text>
          </Pressable>
        ) : null}
      </View>
    </Pressable>
  );
}

export const newChoice = (title = ''): Choice => ({ id: uid('c'), title, next: null });
export { Copy, Trash2 };

/** A hover hint on the web for icon-only buttons. */
const tip = hoverTitle;

const styles = StyleSheet.create({
  lineBtn: { width: 26, height: 26, borderRadius: 8, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  grip: { position: 'absolute', top: -13, right: 44, zIndex: 5, borderWidth: 1, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 2 },
  card: { borderRadius: 16, overflow: 'visible' },
  startTag: { position: 'absolute', top: -11, left: 14, flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999, zIndex: 2 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, height: 45 },
  icon: { width: 26, height: 26, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  num: { minWidth: 22, height: 20, borderRadius: 6, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center' },
  name: { flex: 1, fontSize: 14, fontWeight: '600', paddingVertical: 2, outlineStyle: 'none' } as never,
  badge: { minWidth: 22, height: 20, borderRadius: 10, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  more: { padding: 2 },
  bubble: { borderRadius: 12, borderTopLeftRadius: 4, paddingHorizontal: 10, paddingVertical: 8 },
  bubbleText: { fontSize: 14, lineHeight: 19, minHeight: 38, outlineStyle: 'none' } as never,
  media: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 10, padding: 8 },
  cta: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderWidth: 1, borderRadius: 10, paddingVertical: 7 },
  out: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 10, paddingLeft: 10, paddingRight: 0, minHeight: 34, marginRight: -13 },
  outInput: { flex: 1, fontSize: 13, fontWeight: '600', paddingVertical: 6, outlineStyle: 'none' } as never,
  mini: { borderRadius: 7, paddingHorizontal: 7, paddingVertical: 3 },
  kwBox: { borderWidth: 1, borderRadius: 9, paddingHorizontal: 9, paddingVertical: 7, fontSize: 13, outlineStyle: 'none' } as never,
  dot: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, alignItems: 'center', justifyContent: 'center', marginRight: -12 },
});
