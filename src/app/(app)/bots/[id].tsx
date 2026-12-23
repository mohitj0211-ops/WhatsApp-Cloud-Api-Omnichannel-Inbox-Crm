/**
 * Bot Studio: palette on the left, the self-arranging canvas in the middle and
 * a panel on the right with the step editor, a live phone preview and the bot's
 * settings. Edits autosave as a draft; customers only ever get the published
 * version, and only while the bot is switched on (Test or Live).
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useFields } from '@/hooks/queries';
import { router, useLocalSearchParams } from 'expo-router';
import { AlertTriangle, BarChart3, GitBranch, History, Keyboard, Maximize2, PanelRightClose, PanelRightOpen, Lock, ChevronLeft, CornerDownRight, Flag, Link2Off, LocateFixed, Minus, Plus, Redo2, Rocket, Search, Undo2, Wand2 } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Canvas } from '@/components/bots/Canvas';
import { hoverTitle } from '@/lib/hoverTitle';
import { BuilderTips, FindStep, MOD, ShortcutSheet, copyStep, duplicateBranch, freshCopy, readClip, revealCard, tipsSeen } from '@/components/bots/BuilderHelp';
import { BotSettings } from '@/components/bots/BotSettings';
import { AppsButton, FlowConnections } from '@/components/bots/ConnectDrawer';
import { Palette } from '@/components/bots/Palette';
import { PhonePreview } from '@/components/bots/PhonePreview';
import { StepEditor } from '@/components/bots/StepEditor';
import { GenNotesBanner, takeGenNotes } from '@/components/bots/PromptBot';
import { SelfTestButton, SelfTestPanel, selfTestLine, useSelfTest } from '@/components/bots/SelfTest';
import { AskAiButton, BuildChatPanel, takeOpenChat } from '@/components/bots/BuildChat';
import { testNumberOf } from '@/lib/buildChat';
import { StepPicker } from '@/components/bots/StepPicker';
import { Button, Text } from '@/components/ui';
import { useDesktop } from '@/hooks/useDesktop';
import { STEP_META, actionStepTitle, actionSummary, checkFlow, isAutoActionName, entryPoints, outputsOf, setOut, setTriggerOut, stepNumbers, uid, withTriggers, type Issue, type Out } from '@/lib/botFlow';
import { ACTION_GROUPS, TRIGGER_DEF, TRIGGER_GROUPS, newTrigger, type ActionDef, type TriggerDef } from '@/components/bots/catalog';
import { TriggerEditor } from '@/components/bots/TriggerEditor';
import { confirmAction, showAlert } from '@/lib/dialog';
import { toast } from '@/lib/toast';
import { GenError, botKeys, botStats, enableBot, getBot, lockBot, publishBot, revertBot, saveBot, type Bot, type Flow, type Step, type Trigger, type Triggers } from '@/services/bots';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';

type Tab = 'edit' | 'preview' | 'settings';
type Menu = { kind: 'add' | 'out' | 'step'; stepId: string; out?: Out } | null;

export default function BotStudio() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { channelId } = useWhatsAppConfig();
  const { colors } = useTheme();
  const desktop = useDesktop();
  // The top bar shows more words as the window gets wider, so that everything fits on one line and Publish is never cut off:
  // laptops (about 1280) get short labels and tight icons; wider windows add the version, then the status words, then full labels.
  const winW = useWindowDimensions().width;
  const showVersion = winW >= 1500;
  const roomy = winW >= 1640;
  const compact = desktop && winW < 1900;
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const crmFields = useFields();
  const crmFieldSlugs = crmFields.data ? crmFields.data.flatMap((f) => [f.slug, f.name].filter(Boolean) as string[]) : undefined;
  const q = useQuery({ queryKey: botKeys.one(channelId, id), queryFn: () => getBot(channelId!, id), enabled: !!channelId && !!id, staleTime: 0, refetchOnWindowFocus: false });
  const list = qc.getQueryData<{ number: string }>(botKeys.list(channelId));

  const [bot, setBot] = useState<Bot | null>(null);
  const [flow, setFlow] = useState<Flow>({ start: null, steps: {} });
  const triggers: Triggers = { keywords: [], fallback: false, fallbackEvery: 60, anyMessage: false };
  const [testNumbers, setTestNumbers] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [pw, setPw] = useState<'normal' | 'wide' | 'hidden'>('normal');
  const [leftHidden, setLeftHidden] = useState(false);
  const [tab, setTab] = useState<Tab>('preview');
  const [zoom, setZoom] = useState(1);
  const [fitSignal, setFitSignal] = useState(0);
  // Where a dragged line was dropped on empty canvas: the step added next is placed there.
  const [dropAt, setDropAt] = useState<{ x: number; y: number } | null>(null);
  const [numbers, setNumbers] = useState(false);
  const [menu, setMenu] = useState<Menu>(null);
  const [issues, setIssues] = useState<Issue[] | null>(null);
  // 'idle' until the first real edit: opening a bot never saves anything.
  const [save, setSave] = useState<'idle' | 'saved' | 'saving' | 'error' | 'conflict'>('idle');
  /** The draft version this editor is based on; the server refuses saves from an older copy. */
  const baseRef = useRef<number | undefined>(undefined);
  const flowRef = useRef<Flow | null>(null);
  flowRef.current = flow;
  const [busy, setBusy] = useState(false);
  const [paletteQ, setPaletteQ] = useState('');
  const [pTab, setPTab] = useState<'triggers' | 'actions'>('actions');
  const [previewKey, setPreviewKey] = useState(0);
  const [helpOpen, setHelpOpen] = useState(false);
  const [findOpen, setFindOpen] = useState(false);
  const selfTest = useSelfTest(channelId, id);
  const [testOpen, setTestOpen] = useState<null | 'test' | 'publish'>(null);
  const [chatOpen, setChatOpen] = useState(() => takeOpenChat(id));
  const [genNotes, setGenNotes] = useState(() => takeGenNotes(id));
  const [tips, setTips] = useState(() => Platform.OS === 'web' && !tipsSeen());
  const past = useRef<Flow[]>([]);
  const future = useRef<Flow[]>([]);
  const [hist, setHist] = useState({ p: 0, f: 0 });
  const syncHist = () => setHist({ p: past.current.length, f: future.current.length });
  const lastEdit = useRef<{ key: string; at: number }>({ key: '', at: 0 });
  const loaded = useRef(false);

  useEffect(() => {
    // Only the copy fetched now (not an older one kept in memory): no stale header, and edits start from the newest draft.
    if (!q.data || loaded.current || !q.isFetchedAfterMount) return;
    loaded.current = true;
    baseRef.current = q.data.draftAt;
    setBot(q.data);
    setFlow(withTriggers(q.data.draft, q.data.triggers));
    setTestNumbers(q.data.testNumbers);
    setName(q.data.name);
  }, [q.data, q.isFetchedAfterMount]);

  const stats = useQuery({ queryKey: botKeys.stats(channelId, id), queryFn: () => botStats(channelId!, id), enabled: !!channelId && !!bot && (numbers || tab === 'settings'), refetchInterval: 15000 });

  // ---------- autosave ----------
  const pending = useRef<Record<string, unknown>>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queue = useCallback(
    (patch: Record<string, unknown>) => {
      pending.current = { ...pending.current, ...patch };
      setSave('saving');
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(async () => {
        const body = pending.current;
        pending.current = {};
        try {
          const s = await saveBot(channelId!, id, { ...body, ...(body.draft !== undefined && baseRef.current ? { base: baseRef.current } : {}) });
          if (s.draftAt) baseRef.current = s.draftAt;
          setBot((b) => (b ? { ...b, ...s } : b));
          setSave(Object.keys(pending.current).length ? 'saving' : 'saved');
          void qc.invalidateQueries({ queryKey: botKeys.list(channelId) });
        } catch (e) {
          pending.current = { ...body, ...pending.current };
          if ((e as { code?: string }).code === 'edit_conflict') { setSave('conflict'); return; }
          setSave('error');
          toast((e as Error).message);
        }
      }, 700);
    },
    [channelId, id, qc],
  );
  // Leaving the builder never drops edits: anything still waiting to be saved is sent as the screen closes.
  const channelRef = useRef(channelId);
  channelRef.current = channelId;
  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
    const left = pending.current;
    if (channelRef.current && Object.keys(left).length) { pending.current = {}; void saveBot(channelRef.current, id, left).catch(() => {}); }
  }, [id]);
  // On the web, closing or reloading the tab while saving or publishing asks first.
  const working = busy || save === 'saving';
  useEffect(() => {
    if (typeof window === 'undefined' || !window.addEventListener) return;
    const h = (ev: BeforeUnloadEvent) => { if (working) { ev.preventDefault(); ev.returnValue = ''; } };
    window.addEventListener('beforeunload', h);
    return () => window.removeEventListener('beforeunload', h);
  }, [working]);
  const leave = () => {
    if (busy) { toast('Publishing… please wait a moment, then go back.'); return; }
    router.canGoBack() ? router.back() : router.replace('/(app)/bots');
  };

  const lockedRef = useRef(false);
  lockedRef.current = !!bot?.locked;
  /** Every flow change: undo history (typing in one place counts as one change) + autosave. */
  const update = useCallback(
    (raw: Flow, key = '') => {
      if (lockedRef.current) { toast('This bot is locked. Tap Unlock at the top to edit it.'); return; }
      // The first step the triggers lead to (older parts of the app still read `start`).
      const next = { ...raw, start: entryPoints(raw)[0] ?? (raw.start && raw.steps[raw.start] ? raw.start : null) };
      // Nothing really changed (a card re-measured itself, a field was re-set to the same value): don't save.
      if (flowRef.current && JSON.stringify(flowRef.current) === JSON.stringify(next)) return;
      setFlow((cur) => {
        const now = Date.now();
        const coalesce = key && lastEdit.current.key === key && now - lastEdit.current.at < 1200;
        if (!coalesce) { past.current.push(cur); if (past.current.length > 80) past.current.shift(); }
        lastEdit.current = { key, at: now };
        future.current = [];
        return next;
      });
      setTimeout(syncHist, 0);
      queue({ draft: next });
    },
    [queue],
  );
  const undo = () => { const p = past.current.pop(); if (!p) return; future.current.push(flow); setFlow(p); queue({ draft: p }); lastEdit.current = { key: '', at: 0 }; syncHist(); };
  const redo = () => { const n = future.current.pop(); if (!n) return; past.current.push(flow); setFlow(n); queue({ draft: n }); lastEdit.current = { key: '', at: 0 }; syncHist(); };
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const h = (e: KeyboardEvent) => {
      const el = document.activeElement as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return;
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if (mod && k === 'y') { e.preventDefault(); redo(); return; }
      if (mod && k === 's') { e.preventDefault(); toast('Your draft saves by itself. Tap Publish to make it live.'); return; }
      if (mod && k === 'enter') { e.preventDefault(); publish(); return; }
      if ((mod && k === 'k') || (!mod && k === '/')) { e.preventDefault(); setFindOpen(true); return; }
      if (!mod && (e.key === '?' || (e.shiftKey && k === '/'))) { e.preventDefault(); setHelpOpen(true); return; }
      if (e.key === 'Escape') { setSelected(null); setMenu(null); return; }
      if (!mod && (k === '+' || k === '=')) { setZoom((z) => Math.min(1.5, +(z + 0.1).toFixed(2))); return; }
      if (!mod && (k === '-' || k === '_')) { setZoom((z) => Math.max(0.2, +(z - 0.1).toFixed(2))); return; }
      if (!mod && k === '0') { setZoom(1); return; }
      if (!mod && k === 'f') { setFitSignal((n) => n + 1); return; }
      if (mod && k === 'v') {
        const clip = readClip();
        if (!clip) return;
        e.preventDefault();
        pasteStep(clip);
        return;
      }
      if (!selected) return;
      if (mod && k === 'c' && flow.steps[selected]) { e.preventDefault(); copyStep(flow.steps[selected]); toast(`Copied “${flow.steps[selected].name ?? 'step'}”. Paste it here or in another bot with ${MOD} V.`); return; }
      if (mod && k === 'd') { e.preventDefault(); duplicateStep(selected); return; }
      if (!mod && (e.key === 'Delete' || e.key === 'Backspace')) { e.preventDefault(); void deleteStep(selected); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  });

  // ---------- flow edits ----------
  const isTrigger = (sid: string) => !!flow.triggers?.some((t) => t.id === sid);
  const putStep = (st: Step, key?: string) => {
    // An action step keeps a name that says what it does, until the person types their own.
    if (st.type === 'action' && isAutoActionName(st.name) && st.items.length) {
      const items = st.items;
      const prev = flow.steps[st.id];
      const before = prev?.type === 'action' ? prev.items : null;
      const changed = !before || before.length !== items.length || before.some((x, i) => x.kind !== items[i]?.kind || actionSummary(x) !== actionSummary(items[i]));
      if (changed) st = { ...st, name: actionStepTitle(items) };
    }
    update({ ...flow, steps: { ...flow.steps, [st.id]: st } }, key ?? `step:${st.id}`);
  };
  const putTrigger = (t: Trigger, key?: string) => update({ ...flow, triggers: (flow.triggers ?? []).map((x) => (x.id === t.id ? t : x)) }, key ?? `trigger:${t.id}`);
  /** Points one output (of a step or a trigger card) at a step. */
  const linkOut = (f: Flow, from: { stepId: string; out: Out }, to: string | null): Flow =>
    f.triggers?.some((t) => t.id === from.stepId)
      ? { ...f, triggers: f.triggers.map((t) => (t.id === from.stepId ? setTriggerOut(t, from.out.key, to) : t)) }
      : { ...f, steps: { ...f.steps, [from.stepId]: setOut(f.steps[from.stepId], from.out.key, to) } };
  /** Adds a step (from the Actions column or a "+"), connected to `from`; `insert` keeps what came after. */
  const addAction = (def: ActionDef, from?: { stepId: string; out: Out }, insert = false) => {
    if (def.soon || !def.make) return showAlert(def.label, 'This step is not available yet.');
    let st = def.make(flow);
    if (insert && from?.out.next) { const main = outputsOf(st)[0]; if (main) st = setOut(st, main.key, from.out.next); }
    let f: Flow = { ...flow, steps: { ...flow.steps, [st.id]: st }, ...(dropAt && from ? { pos: { ...(flow.pos ?? {}), [st.id]: dropAt } } : {}) };
    setDropAt(null);
    if (from) f = linkOut(f, from, st.id);
    else if (!entryPoints(flow).length && !Object.keys(flow.steps).length) {
      // The very first step: connect the first trigger card to it.
      const t0 = f.triggers?.find((t) => !t.next);
      if (t0) f = { ...f, triggers: f.triggers!.map((t) => (t.id === t0.id ? { ...t, next: st.id } : t)) };
    }
    update(f);
    setSelected(st.id);
    setTab('edit');
  };
  const addTrigger = (def: TriggerDef) => {
    if (def.soon) return showAlert(def.label, 'This trigger is not available yet.');
    const t = newTrigger(def.kind);
    // A new trigger leads to the same first step as the others, so it works right away.
    t.next = entryPoints(flow)[0] ?? (flow.start && flow.steps[flow.start] ? flow.start : null);
    update({ ...flow, triggers: [...(flow.triggers ?? []), t] });
    setSelected(t.id);
    setTab('edit');
  };
  const makeFirst = (sid: string) => update({ ...flow, start: sid, triggers: (flow.triggers ?? []).map((t) => ({ ...t, next: sid, more: (t.more ?? []).filter((m) => m !== sid) })) });
  const connect = (from: { stepId: string; out: Out }, to: string | null) => update(linkOut(flow, from, to));
  const deleteStep = async (sid: string) => {
    if (isTrigger(sid)) {
      const ok = await confirmAction({ title: 'Remove this trigger?', message: 'The bot no longer starts this way. You can undo this.', confirmText: 'Remove', cancelText: 'Cancel', destructive: true });
      if (!ok) return;
      update({ ...flow, triggers: (flow.triggers ?? []).filter((t) => t.id !== sid) });
      setSelected(null);
      return;
    }
    const ok = await confirmAction({ title: `Delete “${flow.steps[sid]?.name ?? 'step'}”?`, message: 'Lines pointing to it are removed. You can undo this.', confirmText: 'Delete', cancelText: 'Cancel', destructive: true });
    if (!ok) return;
    const steps: Record<string, Step> = {};
    for (const st of Object.values(flow.steps)) {
      if (st.id === sid) continue;
      let c = st;
      for (const o of outputsOf(st)) if (o.next === sid) c = setOut(c, o.key, null);
      steps[st.id] = c;
    }
    update({ ...flow, triggers: (flow.triggers ?? []).map((t) => ({ ...t, next: t.next === sid ? (t.more ?? []).find((m) => m !== sid) ?? null : t.next, more: (t.more ?? []).filter((m) => m !== sid && m !== ((t.next === sid ? (t.more ?? []).find((x) => x !== sid) : null) ?? '')) })), start: flow.start === sid ? Object.keys(steps)[0] ?? null : flow.start, steps });
    setSelected(null);
  };
  /** Pastes a copied step as a new, unconnected card next to the selected one. */
  const pasteStep = (clip: Step) => {
    const st = freshCopy(clip, flow);
    const near = selected && flow.pos?.[selected];
    update({ ...flow, steps: { ...flow.steps, [st.id]: st }, ...(near ? { pos: { ...(flow.pos ?? {}), [st.id]: { x: near.x + 40, y: near.y + 40 } } } : {}) });
    setSelected(st.id);
    setTab('edit');
    revealCard(st.id);
    toast('Pasted. Connect it with a “+” dot, or drag a line to it.');
  };
  const duplicateStep = (sid: string) => {
    if (isTrigger(sid)) {
      const src = flow.triggers!.find((t) => t.id === sid)!;
      const copy = { ...newTrigger(src.kind), ...src, id: uid('t'), ...(src.kind === 'webhook' ? { secret: newTrigger('webhook').secret } : {}) };
      update({ ...flow, triggers: [...flow.triggers!, copy] });
      setSelected(copy.id);
      return;
    }
    const src = flow.steps[sid];
    const copy = JSON.parse(JSON.stringify(src).replace(/"id":"([a-z])[a-z0-9]+"/g, (_m, p: string) => `"id":"${uid(p)}"`)) as Step;
    copy.id = uid('s');
    copy.name = `${src.name ?? STEP_META[src.type].label} (copy)`;
    update({ ...flow, steps: { ...flow.steps, [copy.id]: copy } });
    setSelected(copy.id);
  };

  // ---------- publish & status ----------
  /** Saves and publishes the draft. Says true when it worked. `quiet`: the caller switches the bot on next and reports that itself. */
  const doPublish = async (quiet = false): Promise<boolean> => {
    setBusy(true);
    try {
      if (timer.current) { clearTimeout(timer.current); timer.current = null; }
      const sv = await saveBot(channelId!, id, { draft: flow, testNumbers, name, ...(baseRef.current ? { base: baseRef.current } : {}) });
      if (sv.draftAt) baseRef.current = sv.draftAt;
      pending.current = {};
      setSave('saved');
      const b = await publishBot(channelId!, id);
      setBot(b);
      setIssues(null);
      void qc.invalidateQueries({ queryKey: botKeys.list(channelId) });
      if (!quiet) {
        toast(b.enabled ? `Published: version ${b.version} is now running (${b.mode === 'live' ? 'Live' : 'Test'})` : `Published version ${b.version}. Switch it to Test to try it.`);
        if (!b.enabled) setTab('settings');
      }
      return true;
    } catch (e) {
      showAlert('Could not publish', (e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  };
  const publish = () => {
    if (bot?.locked) { toast('This bot is locked. Tap Unlock at the top to publish changes.'); return; }
    const found = checkFlow(flow, triggers, crmFieldSlugs);
    if (found.length) setIssues(found); // the list says what to fix; no second message on top of it
    // Tested this exact draft and every customer got an answer: publish straight away. Otherwise recommend the test (never required).
    else if (selfTest.current(flow) && selfTest.result && !selfTest.result.stuck) void doPublish();
    else setTestOpen('publish');
  };
  const openSelfTest = () => {
    setTestOpen('test');
    if (!selfTest.running && !selfTest.current(flow)) void selfTest.run(flow).then((r) => { if (r) toast(selfTestLine(r)); });
  };
  const setStatus = async (s: 'off' | 'test' | 'live') => {
    if (!bot) return;
    if (s === 'test' && !testNumbers.length) return showAlert('Add your number first', 'In Test mode the bot answers only the test numbers. Type your own WhatsApp number under “Test numbers” and tap Add, then choose Test again.');
    // A bot that was never published has to be published before it can answer anyone.
    const first = s !== 'off' && !bot.published && !bot.publishedAt;
    if (first) {
      const found = checkFlow(flow, triggers, crmFieldSlugs);
      // Only real problems stop it; notes ("doesn't save the answer") can be checked later.
      if (found.some((i) => i.level === 'error')) { setIssues(found); toast('Fix these first, then switch it on.'); return; }
    }
    // Ask before anything changes: Cancel leaves the bot exactly as it was (not published, not switched on).
    if (s === 'live') {
      const ok = await confirmAction(first
        ? { title: 'Publish and go live for everyone?', message: 'This bot has not been published yet. It will be published now and will answer every customer who starts it on this WhatsApp number (not only your test numbers).', confirmText: 'Publish and go live', cancelText: 'Cancel' }
        : { title: 'Go live for everyone?', message: 'The published version will answer every customer who starts it on this WhatsApp number (not only your test numbers).', confirmText: 'Go live', cancelText: 'Cancel' });
      if (!ok) return;
    } else if (s === 'test' && first) {
      const ok = await confirmAction({ title: 'Publish and start Test mode?', message: 'This bot has not been published yet. It will be published now and will answer only your test numbers. Customers get nothing from it.', confirmText: 'Publish and test', cancelText: 'Cancel' });
      if (!ok) return;
    }
    // Publishing failed (its own message is already on screen): stop, don't try to switch on.
    if (first && !(await doPublish(true))) return;
    try {
      const b = await enableBot(channelId!, id, s !== 'off', s === 'off' ? undefined : s);
      setBot((x) => (x ? { ...x, ...b } : x));
      void qc.invalidateQueries({ queryKey: botKeys.list(channelId) });
      toast(s === 'off' ? 'Bot switched off' : s === 'test' ? 'Test mode: answering test numbers only' : 'The bot is live');
    } catch (e) {
      showAlert('Could not change it', first ? `The bot was published, but it is still switched off. ${(e as Error).message}` : (e as Error).message);
    }
  };
  const revert = async (v: number) => {
    const ok = await confirmAction({ title: `Restore version ${v}?`, message: 'Your current draft is replaced (you can undo). Publish again to make it live.', confirmText: 'Restore', cancelText: 'Cancel' });
    if (!ok) return;
    try {
      const b = await revertBot(channelId!, id, v);
      baseRef.current = b.draftAt;
      setBot(b);
      update(b.draft);
      toast(`Version ${v} restored to the draft`);
    } catch (e) {
      showAlert('Could not restore', (e as Error).message);
    }
  };

  // ---------- "Build with AI" chat helpers ----------
  /** Sends any edit still waiting, so the AI changes the latest draft. */
  const flushSave = async () => {
    if (!timer.current && !Object.keys(pending.current).length) return;
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    const body = pending.current;
    pending.current = {};
    try {
      const sv = await saveBot(channelId!, id, { ...body, ...(body.draft !== undefined && baseRef.current ? { base: baseRef.current } : {}) });
      if (sv.draftAt) baseRef.current = sv.draftAt;
      setSave('saved');
    } catch (e) {
      pending.current = { ...body, ...pending.current };
      if ((e as { code?: string }).code === 'edit_conflict') setSave('conflict');
      throw new GenError('save', 'Your latest edits are not saved yet. Reload the bot, then ask again.');
    }
  };
  /** Publish the draft and switch on Test mode (only the test numbers get answers). */
  const publishTest = async (number?: string): Promise<string> => {
    if (!bot) throw new GenError('failed', 'The bot is still loading. Try again in a moment.');
    if (bot.locked) throw new GenError('locked', 'This bot is locked. Tap Unlock at the top first.');
    let nums = testNumbers;
    if (number) {
      const n = testNumberOf(number);
      if (!n) throw new GenError('bad_number', 'That number doesn’t look right. Type your 10-digit mobile number, or the full number with country code.');
      nums = [...new Set([...nums, n])].slice(0, 10);
    }
    if (!nums.length) throw new GenError('need_number', 'Add your number first.');
    if (bot.enabled && bot.mode === 'live') {
      const ok = await confirmAction({ title: 'Stop answering customers?', message: 'This bot is Live. Switching it to Test mode means only your test numbers get answers, and customers get no reply from this bot until you switch it back to Live. To keep it Live, use Publish changes instead.', confirmText: 'Switch to Test', cancelText: 'Keep it Live', destructive: true });
      if (!ok) throw new GenError('cancelled', 'Kept it Live. Nothing changed. Use Publish changes to put your edits live.');
    }
    const found = checkFlow(flow, triggers, crmFieldSlugs).filter((i) => i.level === 'error');
    if (found.length) { setIssues(found); throw new GenError('issues', `Fix these first: ${found.slice(0, 3).map((i) => i.text).join(' · ')}${found.length > 3 ? ` (and ${found.length - 3} more)` : ''}. Tell me and I can fix them.`); }
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    const left = pending.current;
    pending.current = {};
    try {
      const sv = await saveBot(channelId!, id, { ...left, draft: flow, testNumbers: nums, ...(baseRef.current ? { base: baseRef.current } : {}) });
      if (sv.draftAt) baseRef.current = sv.draftAt;
      setTestNumbers(nums);
      setSave('saved');
      const pb = await publishBot(channelId!, id);
      const b = await enableBot(channelId!, id, true, 'test');
      setBot({ ...pb, ...b });
      setIssues(null);
      void qc.invalidateQueries({ queryKey: botKeys.list(channelId) });
    } catch (e) {
      throw new GenError('failed', `Could not publish: ${(e as Error).message}`);
    }
    const word = flow.triggers?.find((t) => t.kind === 'keyword' && t.words?.length)?.words?.[0];
    return `Test mode is on. Only ${nums.map((n) => `+${n}`).join(', ')} will get answers. ${word ? `Send “${word}” to your business number on WhatsApp to try it.` : 'Message your business number on WhatsApp to try it.'} When you're happy, tap Go live.`;
  };

  /** Opens a step's editor (from the “connect your apps” buttons). */
  const openStep = (sid: string) => { setSelected(sid); setTab('edit'); setPw((p) => (p === 'hidden' ? 'normal' : p)); };
  const sel = selected ? flow.steps[selected] : null;
  const selTrigger = selected ? flow.triggers?.find((t) => t.id === selected) ?? null : null;
  const stepName = (sid?: string) => (sid ? flow.steps[sid]?.name ?? (TRIGGER_DEF[flow.triggers?.find((t) => t.id === sid)?.kind ?? '']?.label ? `Trigger: ${TRIGGER_DEF[flow.triggers!.find((t) => t.id === sid)!.kind].label}` : 'step') : '');
  const statusLabel = !bot?.enabled ? 'Off' : bot.mode === 'live' ? 'Live' : 'Test';
  const statusColor = !bot?.enabled ? colors.textFaint : bot.mode === 'live' ? colors.success : colors.warning;
  const outMenuStep = menu?.stepId ? flow.steps[menu.stepId] ?? (isTrigger(menu.stepId) ? ({ name: `Trigger: ${TRIGGER_DEF[flow.triggers!.find((t) => t.id === menu.stepId)!.kind]?.label}` } as Step) : null) : null;
  const errorsCount = useMemo(() => (issues ?? []).filter((i) => i.level === 'error').length, [issues]);
  // Live check while editing, so problems show before Publish is tapped.
  const liveIssues = useMemo(() => checkFlow(flow, triggers, crmFieldSlugs), [flow, crmFields.data]); // eslint-disable-line react-hooks/exhaustive-deps
  // Every step's "#N", so cards, the search and the fix-list all point to the same number.
  const stepNos = useMemo(() => stepNumbers(flow), [flow]);
  const liveErrors = liveIssues.filter((i) => i.level === 'error').length;

  if (!channelId) return <Center text="Choose a WhatsApp channel first." />;
  if (q.isLoading || !bot) return q.error ? <Center text={(q.error as Error).message} /> : <Center loading />;

  const pq = paletteQ.toLowerCase();
  const tGroups = TRIGGER_GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => `${i.label} ${i.hint}`.toLowerCase().includes(pq)) })).filter((g) => g.items.length);
  const aGroups = ACTION_GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => `${i.label} ${i.hint}`.toLowerCase().includes(pq)) })).filter((g) => g.items.length);
  const addFromPalette = (def: ActionDef) => {
    if (selTrigger && !selTrigger.next) return addAction(def, { stepId: selTrigger.id, out: { key: 'next', label: 'Then', next: null } });
    const free = sel ? outputsOf(sel).filter((x) => !x.next) : [];
    const o = free.find((x) => x.tone !== 'warn' && x.tone !== 'muted') ?? null;
    if (sel && o) return addAction(def, { stepId: sel.id, out: o });
    // Nothing (usable) selected: carry on from the newest step that still has an open "Then",
    // so a new step is never left floating on its own.
    const mainFree = (st: Step) => outputsOf(st).find((x) => !x.next && x.tone !== 'warn' && x.tone !== 'muted');
    const t0 = (flow.triggers ?? []).find((t) => !t.next);
    const last = [...Object.values(flow.steps)].reverse().find((st) => mainFree(st));
    if (!Object.keys(flow.steps).length && t0) return addAction(def, { stepId: t0.id, out: { key: 'next', label: 'Then', next: null } });
    if (last) {
      toast(`Added after “${last.name}”`);
      return addAction(def, { stepId: last.id, out: mainFree(last)! });
    }
    addAction(def);
  };

  const panel = (
    <View style={{ flex: 1 }}>
      <View style={[styles.tabs, { borderBottomColor: colors.border }]}>
        {(['edit', 'preview', 'settings'] as Tab[]).map((t) => (
          <Pressable key={t} onPress={() => setTab(t)} accessibilityRole="tab" accessibilityState={{ selected: tab === t }} style={[styles.tab, tab === t && { borderBottomColor: colors.primary }]}>
            <Text variant="caption" weight="700" tone={tab === t ? 'primary' : 'muted'}>{t === 'edit' ? 'Edit step' : t === 'preview' ? 'Phone preview' : 'Settings'}</Text>
          </Pressable>
        ))}
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 14, gap: 12, paddingBottom: 40 }}>
        {tab === 'edit' ? (
          selTrigger ? (
            <TriggerEditor
              key={selTrigger.id}
              trigger={selTrigger}
              flow={flow}
              channelId={channelId}
              botId={id}
              published={!!bot.published?.triggers?.some((t) => t.id === selTrigger.id)}
              onChange={(t) => putTrigger(t, `panel:${t.id}`)}
              onDelete={() => void deleteStep(selTrigger.id)}
              onClose={() => setSelected(null)}
            />
          ) : sel ? (
            <StepEditor
              key={sel.id}
              step={sel}
              flow={flow}
              botId={id}
              onChange={(s) => putStep(s, `panel:${s.id}`)}
              onDelete={() => void deleteStep(sel.id)}
              onDuplicate={() => duplicateStep(sel.id)}
              onMakeStart={() => { makeFirst(sel.id); toast('Done. The bot now starts with this step.'); }}
              onMakeError={(on) => update({ ...flow, errorStep: on ? sel.id : null })}
              onClose={() => setSelected(null)}
            />
          ) : (
            <Text tone="muted">Tap a trigger or step on the canvas to edit it, or pick one from the “Starts when” or “Steps” column on the left.</Text>
          )
        ) : null}
        {tab === 'preview' ? (
          <View style={{ gap: 10 }}>
            <PhonePreview key={previewKey} flow={flow} botName={name} onStep={(sid) => sid && setSelected(sid)} />
            <Pressable onPress={() => setPreviewKey((k) => k + 1)} style={{ alignSelf: 'center' }}>
              <Text variant="caption" tone="primary" weight="600">Restart with the latest changes</Text>
            </Pressable>
            <Text variant="micro" tone="muted" center>The preview plays your draft. To try it on a real phone, use Settings → Test.</Text>
          </View>
        ) : null}
        {tab === 'settings' ? (
          <BotSettings
            bot={bot}
            testWord={flow.triggers?.find((t) => t.kind === 'keyword' && t.words?.length)?.words?.[0] ?? ''}
            testNumbers={testNumbers}
            channelNumber={list?.number ?? ''}
            logs={stats.data?.logs ?? []}
            stepName={stepName}
            onTestNumbers={(n) => { setTestNumbers(n); queue({ testNumbers: n }); }}
            onStatus={(s) => void setStatus(s)}
            onRevert={(v) => void revert(v)}
            onRetry={(n) => { setBot((b) => (b ? { ...b, retry: n } : b)); queue({ retry: n }); }}
            onHistory={() => router.push(`/(app)/bots/runs?bot=${id}`)}
          />
        ) : null}
      </ScrollView>
    </View>
  );

  const reloadFromServer = async () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null; }
    pending.current = {};
    loaded.current = false;
    past.current = []; future.current = []; syncHist();
    setSave('idle');
    await q.refetch();
  };
  const keepMine = async () => {
    try {
      const sv = await saveBot(channelId!, id, { ...pending.current, draft: flow, force: true });
      pending.current = {};
      if (sv.draftAt) baseRef.current = sv.draftAt;
      setSave('saved');
    } catch (e) { setSave('error'); toast((e as Error).message); }
  };

  const statusHint = !bot.enabled ? 'answering nobody' : bot.mode === 'live' ? 'answering customers' : 'only your test numbers';
  const publishBtn = (
    <Pressable onPress={publish} disabled={busy} accessibilityRole="button" accessibilityLabel={bot.publishedAt && bot.hasChanges ? 'Publish changes' : 'Publish'} {...hoverTitle(bot.publishedAt && bot.hasChanges ? 'Publish your changes' : 'Publish this bot')} style={[styles.publish, { backgroundColor: colors.primary, opacity: busy ? 0.6 : 1 }, !desktop && { height: 40, paddingHorizontal: 12 }]}>
      <Rocket size={15} color={colors.onPrimary} />
      <Text variant="caption" weight="700" style={{ color: colors.onPrimary }}>{busy ? 'Publishing…' : bot.publishedAt && bot.hasChanges ? (desktop && !compact ? 'Publish changes' : 'Publish') : 'Publish'}</Text>
      {bot.publishedAt && bot.hasChanges ? <View style={[styles.changes, { backgroundColor: colors.warning, borderColor: colors.surface }]} /> : null}
    </Pressable>
  );
  const tools = (
    <>
        {!desktop && save !== 'idle' ? (
          <Text variant="micro" tone={save === 'error' ? 'danger' : 'faint'}>
            {save === 'saving' ? 'Saving…' : save === 'error' ? 'Not saved' : save === 'saved' ? 'Saved' : 'Not saved'}
          </Text>
        ) : null}
        {liveIssues.length ? (
          <Pressable onPress={() => setIssues(liveIssues)} accessibilityRole="button" accessibilityLabel={`${liveIssues.length} ${liveIssues.length === 1 ? 'thing' : 'things'} to check before publishing`} {...hoverTitle('See what to fix before publishing')} style={[styles.status, { backgroundColor: (liveErrors ? colors.danger : colors.warning) + '1F' }]}>
            <AlertTriangle size={13} color={liveErrors ? colors.danger : colors.warning} />
            <Text variant="micro" weight="700" style={{ color: liveErrors ? colors.danger : colors.warning }}>{liveErrors ? `${liveErrors} to fix` : `${liveIssues.length} to check`}</Text>
          </Pressable>
        ) : Object.keys(flow.steps).length ? (
          <View style={[styles.status, { backgroundColor: colors.success + '1F' }]} {...hoverTitle('No problems found')}>
            <Text variant="micro" weight="700" style={{ color: colors.success }}>✓ Ready</Text>
          </View>
        ) : null}
        <AskAiButton short={compact} onPress={() => { if (bot.locked) { toast('This bot is locked. Tap Unlock at the top to edit it.'); return; } setChatOpen(true); }} />
        <AppsButton />
        {compact ? null : <View style={[styles.sep, { backgroundColor: colors.border }]} />}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: compact ? 0 : 8 }}>
        <TopBtn tight={compact} label="Undo" onPress={undo} disabled={!hist.p}><Undo2 size={17} color={colors.text} /></TopBtn>
        <TopBtn tight={compact} label="Redo" onPress={redo} disabled={!hist.f}><Redo2 size={17} color={colors.text} /></TopBtn>
        {desktop ? <TopBtn tight={compact} label={pw === 'wide' ? 'Narrow side panel' : 'Wider side panel'} onPress={() => setPw((p) => (p === 'normal' ? 'wide' : 'normal'))} on={pw === 'wide'}><Maximize2 size={16} color={pw === 'wide' ? colors.primary : colors.text} /></TopBtn> : null}
        {desktop ? <TopBtn tight={compact} label={pw === 'hidden' ? 'Show side panel' : 'Hide side panel'} onPress={() => setPw((p) => (p === 'hidden' ? 'normal' : 'hidden'))} on={pw === 'hidden'}>{pw === 'hidden' ? <PanelRightOpen size={17} color={colors.primaryText} /> : <PanelRightClose size={17} color={colors.text} />}</TopBtn> : null}
        <TopBtn tight={compact} label={numbers ? 'Hide numbers on the steps' : 'Show how many people reached each step'} onPress={() => setNumbers((n) => !n)} on={numbers}><BarChart3 size={17} color={numbers ? colors.primary : colors.text} /></TopBtn>
        <TopBtn tight={compact} label={`Find a step (${MOD} K)`} onPress={() => setFindOpen(true)}><Search size={17} color={colors.text} /></TopBtn>
        <TopBtn tight={compact} label="Run history" onPress={() => router.push(`/(app)/bots/runs?bot=${id}`)}><History size={17} color={colors.text} /></TopBtn>
        {desktop ? <TopBtn tight={compact} label="Keyboard shortcuts (?)" onPress={() => setHelpOpen(true)}><Keyboard size={17} color={colors.text} /></TopBtn> : null}
        </View>
        {Object.keys(flow.steps).length ? <SelfTestButton test={selfTest} flow={flow} onPress={openSelfTest} /> : null}
    </>
  );
  return (
    <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: desktop ? 0 : insets.top }}>
      {save === 'conflict' ? (
        <View style={[styles.conflict, { backgroundColor: colors.warning + '1F', borderBottomColor: colors.warning + '55' }]}>
          <AlertTriangle size={15} color={colors.warning} />
          <Text variant="caption" weight="600" style={{ flex: 1 }}>Someone else edited this bot after you opened it, so your last change was not saved. Reload to see their version, or keep yours (their changes are then replaced).</Text>
          <Button size="sm" variant="secondary" title="Reload" onPress={() => void reloadFromServer()} />
          <Button size="sm" variant="ghost" title="Keep mine" onPress={() => void keepMine()} />
        </View>
      ) : null}
      {/* top bar */}
      <View style={[styles.top, { borderBottomColor: colors.border, backgroundColor: colors.surface }, !desktop && { height: 52, paddingHorizontal: 6 }]}>
        <Pressable onPress={leave} hitSlop={8} accessibilityRole="button" accessibilityLabel="Back to bots" style={[styles.iconBtn, !desktop && { width: 44, height: 44 }]}>
          <ChevronLeft size={20} color={colors.text} />
        </Pressable>
        {/* The name gives way first when the bar is tight, but never below a readable width; a long name ends in "…" and shows in full on hover. */}
        <View {...hoverTitle(name)} style={[styles.titleBox, !desktop && { width: undefined, flex: 1, minWidth: 60 }]}>
          <TextInput value={name} editable={!bot.locked} accessibilityLabel="Bot name" onChangeText={(v) => { setName(v); queue({ name: v }); }} style={[styles.title, { color: colors.text }, !desktop && { fontSize: 16 }]} />
        </View>
        <Pressable
          onPress={async () => {
            // One tap switches the bot off, or back on the way it was (Live asks first).
            if (bot.enabled) {
              const ok = await confirmAction({ title: 'Switch this bot off?', message: bot.mode === 'live' ? 'Customers get no reply from this bot until you switch it on again.' : 'Your test numbers get no reply from this bot until you switch it on again.', confirmText: 'Switch off', cancelText: 'Cancel' });
              if (ok) void setStatus('off');
            } else void setStatus(bot.mode === 'test' && testNumbers.length ? 'test' : 'live');
          }}
          accessibilityRole="button"
          accessibilityLabel={`${statusLabel}: ${statusHint}. Tap to switch ${bot.enabled ? 'off' : 'on'}`}
          {...hoverTitle(`${statusHint}. Tap to switch it ${bot.enabled ? 'off' : 'on'} (Test mode is in Settings)`)}
          style={[styles.status, styles.statusBtn, { backgroundColor: statusColor + '22' }]}
        >
          <View style={[styles.dot, { backgroundColor: statusColor }]} />
          <Text variant="micro" weight="700" style={{ color: statusColor }}>{statusLabel}</Text>
          {roomy ? <Text variant="micro" style={{ color: statusColor }}>{statusHint}</Text> : null}
        </Pressable>
        {showVersion ? (
          <View style={[styles.status, { backgroundColor: bot.published && bot.hasChanges ? colors.warningSoft : colors.surfaceAlt }]}>
            <Text variant="micro" weight="700" tone={bot.published && bot.hasChanges ? 'warning' : 'muted'}>{!bot.published ? 'Draft: not published yet' : bot.hasChanges ? 'Changes not live yet' : `Version ${bot.version} is live`}</Text>
          </View>
        ) : null}
        {desktop ? (
          // A fixed width, so the bar doesn't shift when "Saving…" becomes "Draft saved".
          <View style={styles.saveBox}>
            <Text variant="micro" numberOfLines={1} tone={save === 'error' ? 'danger' : 'faint'}>
              {save === 'saving' ? 'Saving…' : save === 'error' ? 'Not saved' : save === 'saved' ? 'Draft saved' : save === 'conflict' ? 'Not saved' : ''}
            </Text>
          </View>
        ) : null}
        {desktop ? <View style={{ flex: 1 }} /> : null}
        {desktop ? (
          // If the window is too narrow even so, the tools slide sideways; Publish stays whole at the right edge.
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.toolsDesk} contentContainerStyle={[styles.toolsDeskRow, compact && { gap: 6 }]}>
            {tools}
          </ScrollView>
        ) : null}
        {publishBtn}
      </View>
      {!desktop ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={[styles.toolsPhone, { borderBottomColor: colors.border, backgroundColor: colors.surface }]} contentContainerStyle={styles.toolsRow}>
          {tools}
        </ScrollView>
      ) : null}

      {bot.locked ? (
        <View style={[styles.lockBar, { backgroundColor: colors.warning + '1F', borderBottomColor: colors.border }]}>
          <Lock size={15} color={colors.warning} />
          <Text variant="caption" weight="600" style={{ flex: 1 }}>This bot is locked, so nobody can change or publish it by mistake. You can still switch it Off, Test or Live in Settings.</Text>
          <Pressable onPress={async () => { try { await lockBot(channelId, id, false); setBot((b) => (b ? { ...b, locked: false } : b)); void qc.invalidateQueries({ queryKey: botKeys.list(channelId) }); toast('Unlocked'); } catch (e) { showAlert('Could not unlock', (e as Error).message); } }} style={[styles.unlock, { borderColor: colors.border, backgroundColor: colors.surface }]}>
            <Text variant="caption" weight="700">Unlock</Text>
          </Pressable>
        </View>
      ) : null}
      {genNotes ? <View style={{ padding: 8, paddingBottom: 0 }}><GenNotesBanner notes={genNotes} onClose={() => setGenNotes(null)} flow={flow} onOpenStep={openStep} /></View> : null}
      <SelfTestPanel open={!!testOpen} onClose={() => setTestOpen(null)} test={selfTest} flow={flow} onOpenStep={openStep} onPublish={testOpen === 'publish' ? () => { setTestOpen(null); void doPublish(); } : undefined} />
      {channelId ? (
        <BuildChatPanel
          open={chatOpen}
          onClose={() => setChatOpen(false)}
          channelId={channelId}
          botId={id}
          flow={flow}
          onApply={(d) => update(d)}
          beforeAi={flushSave}
          onOpenStep={(sid) => { setChatOpen(false); openStep(sid); }}
          onTry={() => { setChatOpen(false); setPreviewKey((k) => k + 1); setTab('preview'); setPw((p) => (p === 'hidden' ? 'normal' : p)); }}
          onPublishTest={publishTest}
          onGoLive={() => { setChatOpen(false); void setStatus('live'); }}
          onSelfTest={() => { setChatOpen(false); openSelfTest(); }}
          status={!bot?.enabled ? 'Off' : bot.mode === 'live' ? 'Live' : 'Test'}
          statusNote={liveErrors ? 'Needs attention' : (bot?.publishedAt || bot?.published) && bot?.hasChanges ? 'Changes not live yet' : undefined}
          isLive={!!bot?.enabled && bot.mode === 'live'}
          onPublish={() => { setChatOpen(false); publish(); }}
        />
      ) : null}
      <View style={{ flex: 1, flexDirection: desktop ? 'row' : 'column' }}>
        {/* palette */}
        {desktop && !leftHidden ? (
          <View style={[styles.palette, { borderRightColor: colors.border, backgroundColor: colors.surface }]}>
            <Palette
              tab={pTab}
              onTab={setPTab}
              triggerCount={flow.triggers?.length ?? 0}
              onTrigger={addTrigger}
              onAction={addFromPalette}
              hint={pTab === 'triggers'
                ? 'These start the bot. Add as many as you like; each can lead to its own first step. 🔒 = coming soon.'
                : 'A step you add here follows the selected card, or the last step if nothing is selected. To put it somewhere else, tap a “+” dot on the canvas. 🔒 = coming soon.'}
            />
          </View>
        ) : null}

        {/* canvas */}
        <View style={{ flex: desktop ? 1 : undefined, height: desktop ? undefined : 460, backgroundColor: colors.background }}>
          <FlowConnections flow={flow} />
          {Object.keys(flow.steps).length || flow.triggers?.length ? (
            <Canvas
              flow={flow}
              selected={selected}
              zoom={zoom}
              numbers={stepNos}
              stats={numbers ? stats.data?.stats : null}
              onSelect={(sid) => { setSelected(sid); if (sid) { setTab('edit'); setPw((p) => (p === 'hidden' ? 'normal' : p)); } }}
              onChange={(s) => putStep(s)}
              onAddFrom={(stepId, out, at) => { setDropAt(at ?? null); setMenu({ kind: 'add', stepId, out }); }}
              onDisconnect={(fromId, out) => connect({ stepId: fromId, out }, null)}
              onOutMenu={(stepId, out) => setMenu({ kind: 'out', stepId, out })}
              onStepMenu={(stepId) => setMenu({ kind: 'step', stepId })}
              onDuplicate={(sid) => duplicateStep(sid)}
              onDelete={(sid) => void deleteStep(sid)}
              onStatPress={(stepId) => router.push(`/(app)/bots/runs?bot=${id}&step=${stepId}`)}
              onTriggerChange={(t) => putTrigger(t)}
              onConnect={(fromId, out, toId) => { connect({ stepId: fromId, out }, toId); toast(`Connected to “${flow.steps[toId]?.name || 'step'}”`); }}
              onMoveCard={(cid, p) => update({ ...flow, pos: { ...(flow.pos ?? {}), [cid]: p } }, `move:${cid}`)}
              fitSignal={fitSignal}
              onFit={(z) => { setZoom(z); toast(`Showing the whole bot (${Math.round(z * 100)}%)`); }}
            />
          ) : (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 }}>
              <Text variant="h3">Start your bot</Text>
              <Text tone="muted" center style={{ maxWidth: 340 }}>Choose when it starts from the “Starts when” list, then add what it says. Or begin with a first message.</Text>
              <Pressable onPress={() => addAction(ACTION_GROUPS[0].items[0])} style={[styles.publish, { backgroundColor: colors.primary }]}>
                <Plus size={15} color={colors.onPrimary} />
                <Text variant="caption" weight="700" style={{ color: colors.onPrimary }}>Add the first message</Text>
              </Pressable>
            </View>
          )}
          <View style={[styles.zoom, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Pressable onPress={() => setZoom((z) => Math.max(0.2, +(z - 0.1).toFixed(2)))} style={styles.zBtn}><Minus size={15} color={colors.text} /></Pressable>
            <Text variant="micro" weight="700" style={{ width: 40, textAlign: 'center' }}>{Math.round(zoom * 100)}%</Text>
            <Pressable onPress={() => setZoom((z) => Math.min(1.5, +(z + 0.1).toFixed(2)))} style={styles.zBtn}><Plus size={15} color={colors.text} /></Pressable>
            <Pressable onPress={() => setZoom(1)} accessibilityLabel="Zoom to 100%" {...hoverTitle('Zoom to 100% (0)')} style={styles.zBtn}><LocateFixed size={15} color={colors.text} /></Pressable>
            <Pressable onPress={() => setFitSignal((n) => n + 1)} accessibilityLabel="Fit the whole bot on screen" {...hoverTitle('Fit the whole bot on screen (F)')} style={styles.zBtn}><Maximize2 size={14} color={colors.text} /></Pressable>
            <Pressable onPress={() => { if (flow.pos && Object.keys(flow.pos).length) { update({ ...flow, pos: {} }); toast('Flow arranged'); } else toast('Already arranged'); }} style={[styles.zBtn, { flexDirection: 'row', gap: 4, paddingHorizontal: 8 }]}>
              <Wand2 size={15} color={colors.primaryText} />
              <Text variant="micro" weight="700" tone="primary">Arrange</Text>
            </Pressable>
          </View>
          {tips && desktop ? <BuilderTips onClose={() => setTips(false)} /> : null}
          {numbers && stats.data ? (
            <View style={[styles.statsBar, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text variant="micro" weight="700">Started {stats.data.stats.started}</Text>
              <Text variant="micro" weight="700">Finished {stats.data.stats.finished}</Text>
              <Text variant="micro" weight="700">In progress {stats.data.active}</Text>
            </View>
          ) : null}
        </View>

        {/* right panel */}
        {desktop ? (
          <Pressable onPress={() => setLeftHidden((v) => !v)} accessibilityRole="button" accessibilityLabel={leftHidden ? 'Show the steps list' : 'Hide the steps list'} {...hoverTitle(leftHidden ? 'Show the steps list' : 'Hide the steps list')} style={[styles.fold, { left: leftHidden ? 0 : 250, borderColor: colors.border, backgroundColor: colors.surface, borderTopRightRadius: 8, borderBottomRightRadius: 8, borderLeftWidth: 0 }]}>
            <ChevronLeft size={14} color={colors.textMuted} style={leftHidden ? { transform: [{ rotate: '180deg' }] } : undefined} />
          </Pressable>
        ) : null}
        {desktop ? (
          <Pressable onPress={() => setPw((p) => (p === 'hidden' ? 'normal' : 'hidden'))} accessibilityRole="button" accessibilityLabel={pw === 'hidden' ? 'Show the side panel' : 'Hide the side panel'} {...hoverTitle(pw === 'hidden' ? 'Show the side panel' : 'Hide the side panel')} style={[styles.fold, { right: pw === 'hidden' ? 0 : pw === 'wide' ? 560 : 390, borderColor: colors.border, backgroundColor: colors.surface, borderTopLeftRadius: 8, borderBottomLeftRadius: 8, borderRightWidth: 0 }]}>
            <ChevronLeft size={14} color={colors.textMuted} style={pw === 'hidden' ? undefined : { transform: [{ rotate: '180deg' }] }} />
          </Pressable>
        ) : null}
        {!desktop || pw !== 'hidden' ? <View style={desktop ? [styles.right, { width: pw === 'wide' ? 560 : 390, borderLeftColor: colors.border, backgroundColor: colors.background }] : { minHeight: 600 }}>{panel}</View> : null}
      </View>

      {/* menus */}
      <StepPicker
        open={menu?.kind === 'add'}
        title="Add the next step"
        sub={menu?.out ? `After “${outMenuStep?.name ?? ''}” → ${menu.out.label}` : undefined}
        flow={flow}
        exclude={menu?.stepId}
        onNew={(def) => menu?.out && addAction(def, { stepId: menu.stepId, out: menu.out })}
        onExisting={(to) => menu?.out && connect({ stepId: menu.stepId, out: menu.out }, to)}
        onClose={() => setMenu(null)}
      />
      <StepPicker
        open={menu?.kind === 'out'}
        title={menu?.out ? `${menu.out.label} → “${stepName(menu.out.next ?? undefined)}”` : ''}
        flow={flow}
        exclude={menu?.stepId}
        actions={[
          { label: 'Only continue if…', icon: <GitBranch size={16} color={colors.primaryText} />, onPress: () => { const c = ACTION_GROUPS.flatMap((g) => g.items).find((i) => i.key === 'filter'); if (c && menu?.out) addAction(c, { stepId: menu.stepId, out: menu.out }, true); } },
          { label: 'Insert a condition here', icon: <GitBranch size={16} color={colors.primaryText} />, onPress: () => { const c = ACTION_GROUPS.flatMap((g) => g.items).find((i) => i.key === 'condition'); if (c && menu?.out) addAction(c, { stepId: menu.stepId, out: menu.out }, true); } },
          { label: 'Show that step', icon: <LocateFixed size={16} color={colors.primaryText} />, onPress: () => { if (menu?.out?.next) { setSelected(menu.out.next); setTab('edit'); } } },
          { label: 'Disconnect', icon: <Link2Off size={16} color={colors.danger} />, danger: true, onPress: () => menu?.out && connect({ stepId: menu.stepId, out: menu.out }, null) },
        ]}
        onNew={(def) => menu?.out && addAction(def, { stepId: menu.stepId, out: menu.out }, true)}
        onExisting={(to) => menu?.out && connect({ stepId: menu.stepId, out: menu.out }, to)}
        onClose={() => setMenu(null)}
        sub="Insert a new step in between, or point it at another step"
      />
      <StepPicker
        open={menu?.kind === 'step'}
        title={outMenuStep?.name ?? 'Step'}
        flow={flow}
        actions={[
          { label: 'Edit', icon: <CornerDownRight size={16} color={colors.primaryText} />, onPress: () => { if (menu) { setSelected(menu.stepId); setTab('edit'); } } },
          ...(menu && !isTrigger(menu.stepId) && flow.start !== menu.stepId ? [{ label: 'Make this the first step', icon: <Flag size={16} color={colors.success} />, onPress: () => menu && makeFirst(menu.stepId) }] : []),
          { label: 'Duplicate', icon: <Plus size={16} color={colors.text} />, onPress: () => menu && duplicateStep(menu.stepId) },
          ...(menu && !isTrigger(menu.stepId) && flow.steps[menu.stepId] && outputsOf(flow.steps[menu.stepId]).some((o) => o.next) ? [{ label: 'Duplicate this step and everything after it', icon: <GitBranch size={16} color={colors.text} />, onPress: () => {
            if (!menu) return;
            const r = duplicateBranch(flow, menu.stepId);
            update(r.flow);
            setSelected(r.first);
            setTab('edit');
            revealCard(r.first);
            toast(`Copied ${r.count} step${r.count === 1 ? '' : 's'}. Connect the copy with a “+” dot.`);
          } }] : []),
          ...(menu && !isTrigger(menu.stepId) && flow.steps[menu.stepId] ? [{ label: `Copy (${MOD} C)`, icon: <Plus size={16} color={colors.text} />, onPress: () => { if (menu) { copyStep(flow.steps[menu.stepId]); toast(`Copied. Paste it here or in another bot with ${MOD} V.`); } } }] : []),
          { label: 'Delete', danger: true, icon: <AlertTriangle size={16} color={colors.danger} />, onPress: () => menu && void deleteStep(menu.stepId) },
        ]}
        onClose={() => setMenu(null)}
      />
      <ShortcutSheet open={helpOpen} onClose={() => setHelpOpen(false)} />
      <FindStep open={findOpen} flow={flow} numbers={stepNos} onClose={() => setFindOpen(false)} onPick={(sid) => { setSelected(sid); setTab('edit'); setPw((p) => (p === 'hidden' ? 'normal' : p)); revealCard(sid); }} />
      <StepPicker
        open={!!issues}
        title={errorsCount ? `Fix ${errorsCount} thing${errorsCount === 1 ? '' : 's'} before publishing` : 'Check before publishing'}
        sub={errorsCount ? undefined : 'These are warnings; you can still publish.'}
        flow={{ start: null, steps: {} }}
        actions={[
          ...(issues ?? []).flatMap((i) => [
            {
              label: `${i.level === 'error' ? '⛔' : '⚠️'} ${i.step && stepNos[i.step] ? `Step ${stepNos[i.step]} — ` : ''}${i.text}`,
              onPress: () => { if (i.step) { setSelected(i.step); setTab('edit'); revealCard(i.step); } else if (/keyword/.test(i.text)) setTab('settings'); },
            },
            ...(i.fix && i.step && flow.steps[i.step]?.type === 'question' ? [{
              label: `✅ Fix it: ${i.fix.label}`,
              onPress: () => {
                const st = flow.steps[i.step!] as Extract<Step, { type: 'question' }>;
                const fixed = { ...st, kind: i.fix!.questionKind as typeof st.kind };
                update({ ...flow, steps: { ...flow.steps, [st.id]: fixed } });
                setIssues((cur) => (cur ?? []).filter((x) => x !== i));
                toast('Fixed. Check the “try again” message on that question too.');
              },
            }] : []),
          ]),
          ...(errorsCount ? [] : [{ label: '🚀 Publish anyway', onPress: () => void doPublish() }]),
        ]}
        onClose={() => setIssues(null)}
      />
    </View>
  );
}

function TopBtn({ onPress, disabled, on, label, tight, children }: { onPress: () => void; disabled?: boolean; on?: boolean; label: string; tight?: boolean; children: React.ReactNode }) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" accessibilityLabel={label} {...hoverTitle(label)} style={[styles.iconBtn, tight && { width: 30 }, { opacity: disabled ? 0.35 : 1, backgroundColor: on ? colors.primarySoft : 'transparent' }]}>
      {children}
    </Pressable>
  );
}
function Center({ text, loading }: { text?: string; loading?: boolean }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
      {loading ? <ActivityIndicator /> : <Text tone="muted">{text}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  conflict: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 8, borderBottomWidth: 1, flexWrap: 'wrap' },
  top: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, height: 56, borderBottomWidth: StyleSheet.hairlineWidth },
  iconBtn: { width: 34, height: 34, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  titleBox: { width: 360, minWidth: 170, flexShrink: 1000 },
  title: { fontSize: 17, fontWeight: '700', width: '100%', minWidth: 0, paddingVertical: 4, outlineStyle: 'none', textOverflow: 'ellipsis' } as never,
  saveBox: { width: 68, flexShrink: 0, marginLeft: 4 },
  toolsDesk: { flexGrow: 0, flexShrink: 1 },
  toolsDeskRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  statusBtn: { minHeight: 28, paddingHorizontal: 10 },
  fold: { position: 'absolute', top: '45%', width: 18, height: 48, borderWidth: 1, alignItems: 'center', justifyContent: 'center', zIndex: 30 },
  sep: { width: 1, height: 22, marginHorizontal: 2 },
  toolsPhone: { flexGrow: 0, borderBottomWidth: StyleSheet.hairlineWidth },
  toolsRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, height: 50 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  publish: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 10, paddingHorizontal: 14, height: 36 },
  changes: { position: 'absolute', top: -3, right: -3, width: 10, height: 10, borderRadius: 5, borderWidth: 2 },
  ptabs: { flexDirection: 'row', borderRadius: 10, padding: 3, gap: 3 },
  ptab: { flex: 1, alignItems: 'center', paddingVertical: 7, borderRadius: 8 },
  palette: { width: 250, borderRightWidth: StyleSheet.hairlineWidth, padding: 12, gap: 8 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 9, paddingHorizontal: 8 },
  pal: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 11, padding: 8 },
  palIcon: { width: 30, height: 30, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  right: { width: 390, borderLeftWidth: StyleSheet.hairlineWidth },
  tabs: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, paddingHorizontal: 8 },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 46, paddingVertical: 12, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  zoom: { position: 'absolute', left: 14, bottom: 14, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 10, padding: 3 },
  zBtn: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center' },
  lockBar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  unlock: { borderWidth: 1, borderRadius: 9, paddingHorizontal: 12, paddingVertical: 6 },
  statsBar: { position: 'absolute', top: 12, left: 14, flexDirection: 'row', gap: 14, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 7 },
});

/** Any error on this screen shows "Something went wrong / Try again" here, and the rest of the app keeps working. */
export { ScreenErrorBoundary as ErrorBoundary } from '@/components/ScreenErrorBoundary';
