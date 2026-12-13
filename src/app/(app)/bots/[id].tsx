/**
 * Bot Studio: palette on the left, the self-arranging canvas in the middle and
 * a panel on the right with the step editor, a live phone preview and the bot's
 * settings. Edits autosave as a draft; customers only ever get the published
 * version, and only while the bot is switched on (Test or Live).
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { AlertTriangle, BarChart3, History, ChevronLeft, CornerDownRight, Flag, Link2Off, LocateFixed, Minus, Plus, Redo2, Rocket, Search, Undo2 } from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Canvas, STEP_ICON } from '@/components/bots/Canvas';
import { BotSettings } from '@/components/bots/BotSettings';
import { PhonePreview } from '@/components/bots/PhonePreview';
import { StepEditor } from '@/components/bots/StepEditor';
import { StepPicker } from '@/components/bots/StepPicker';
import { Text } from '@/components/ui';
import { useDesktop } from '@/hooks/useDesktop';
import { STEP_META, STEP_ORDER, checkFlow, newStep, outputsOf, setOut, uid, type Issue, type Out } from '@/lib/botFlow';
import { confirmAction, showAlert } from '@/lib/dialog';
import { toast } from '@/lib/toast';
import { botKeys, botStats, enableBot, getBot, publishBot, revertBot, saveBot, type Bot, type Flow, type Step, type StepType, type Triggers } from '@/services/bots';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';

type Tab = 'edit' | 'preview' | 'settings';
type Menu = { kind: 'add' | 'out' | 'step'; stepId: string; out?: Out } | null;

export default function BotStudio() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { channelId } = useWhatsAppConfig();
  const { colors } = useTheme();
  const desktop = useDesktop();
  const insets = useSafeAreaInsets();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: botKeys.one(channelId, id), queryFn: () => getBot(channelId!, id), enabled: !!channelId && !!id, staleTime: Infinity });
  const list = qc.getQueryData<{ number: string }>(botKeys.list(channelId));

  const [bot, setBot] = useState<Bot | null>(null);
  const [flow, setFlow] = useState<Flow>({ start: null, steps: {} });
  const [triggers, setTriggers] = useState<Triggers>({ keywords: [], fallback: false, fallbackEvery: 60, anyMessage: false });
  const [testNumbers, setTestNumbers] = useState<string[]>([]);
  const [name, setName] = useState('');
  const [selected, setSelected] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('preview');
  const [zoom, setZoom] = useState(1);
  const [numbers, setNumbers] = useState(false);
  const [menu, setMenu] = useState<Menu>(null);
  const [issues, setIssues] = useState<Issue[] | null>(null);
  const [save, setSave] = useState<'saved' | 'saving' | 'error'>('saved');
  const [busy, setBusy] = useState(false);
  const [paletteQ, setPaletteQ] = useState('');
  const [previewKey, setPreviewKey] = useState(0);
  const past = useRef<Flow[]>([]);
  const future = useRef<Flow[]>([]);
  const [hist, setHist] = useState({ p: 0, f: 0 });
  const syncHist = () => setHist({ p: past.current.length, f: future.current.length });
  const lastEdit = useRef<{ key: string; at: number }>({ key: '', at: 0 });
  const loaded = useRef(false);

  useEffect(() => {
    if (!q.data || loaded.current) return;
    loaded.current = true;
    setBot(q.data);
    setFlow(q.data.draft);
    setTriggers(q.data.triggers);
    setTestNumbers(q.data.testNumbers);
    setName(q.data.name);
  }, [q.data]);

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
          const s = await saveBot(channelId!, id, body);
          setBot((b) => (b ? { ...b, ...s } : b));
          setSave(Object.keys(pending.current).length ? 'saving' : 'saved');
          void qc.invalidateQueries({ queryKey: botKeys.list(channelId) });
        } catch (e) {
          pending.current = { ...body, ...pending.current };
          setSave('error');
          toast((e as Error).message);
        }
      }, 700);
    },
    [channelId, id, qc],
  );
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  /** Every flow change: undo history (typing in one place counts as one change) + autosave. */
  const update = useCallback(
    (next: Flow, key = '') => {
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
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); if (e.shiftKey) redo(); else undo(); }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
    };
    window.addEventListener('keydown', h);
    return () => window.removeEventListener('keydown', h);
  });

  // ---------- flow edits ----------
  const putStep = (s: Step, key?: string) => update({ ...flow, steps: { ...flow.steps, [s.id]: s } }, key ?? `step:${s.id}`);
  const addStep = (type: StepType, from?: { stepId: string; out: Out }, insert = false) => {
    const s = newStep(type, flow);
    let steps = { ...flow.steps };
    if (from) {
      const src = steps[from.stepId];
      if (insert && from.out.next) {
        const main = outputsOf(s)[0];
        const withNext = main ? setOut(s, main.key, from.out.next) : s;
        steps[s.id] = withNext;
      } else steps[s.id] = s;
      steps[from.stepId] = setOut(src, from.out.key, s.id);
    } else steps[s.id] = s;
    update({ start: flow.start ?? s.id, steps });
    setSelected(s.id);
    setTab('edit');
  };
  const connect = (from: { stepId: string; out: Out }, to: string | null) => update({ ...flow, steps: { ...flow.steps, [from.stepId]: setOut(flow.steps[from.stepId], from.out.key, to) } });
  const deleteStep = async (sid: string) => {
    const ok = await confirmAction({ title: `Delete “${flow.steps[sid]?.name ?? 'step'}”?`, message: 'Lines pointing to it are removed. You can undo this.', confirmText: 'Delete', cancelText: 'Cancel', destructive: true });
    if (!ok) return;
    const steps: Record<string, Step> = {};
    for (const s of Object.values(flow.steps)) {
      if (s.id === sid) continue;
      let c = s;
      for (const o of outputsOf(s)) if (o.next === sid) c = setOut(c, o.key, null);
      steps[s.id] = c;
    }
    update({ start: flow.start === sid ? Object.keys(steps)[0] ?? null : flow.start, steps });
    setSelected(null);
  };
  const duplicateStep = (sid: string) => {
    const src = flow.steps[sid];
    const copy = JSON.parse(JSON.stringify(src).replace(/"id":"([a-z])[a-z0-9]+"/g, (_m, p: string) => `"id":"${uid(p)}"`)) as Step;
    copy.id = uid('s');
    copy.name = `${src.name ?? STEP_META[src.type].label} (copy)`;
    update({ ...flow, steps: { ...flow.steps, [copy.id]: copy } });
    setSelected(copy.id);
  };

  // ---------- publish & status ----------
  const doPublish = async () => {
    setBusy(true);
    try {
      if (timer.current) { clearTimeout(timer.current); timer.current = null; }
      await saveBot(channelId!, id, { draft: flow, triggers, testNumbers, name });
      pending.current = {};
      setSave('saved');
      const b = await publishBot(channelId!, id);
      setBot(b);
      setIssues(null);
      void qc.invalidateQueries({ queryKey: botKeys.list(channelId) });
      toast(b.enabled ? `Published: version ${b.version} is now running (${b.mode === 'live' ? 'Live' : 'Test'})` : `Published version ${b.version}. Switch it to Test to try it.`);
      if (!b.enabled) setTab('settings');
    } catch (e) {
      showAlert('Could not publish', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const publish = () => {
    const found = checkFlow(flow, triggers);
    if (found.length) setIssues(found);
    else void doPublish();
  };
  const setStatus = async (s: 'off' | 'test' | 'live') => {
    if (!bot) return;
    if (s !== 'off' && !bot.publishedAt) return showAlert('Publish first', 'Publish the bot, then switch it on.');
    if (s === 'test' && !testNumbers.length) return showAlert('Add a test number', 'Add at least one test number first.');
    if (s === 'live') {
      const ok = await confirmAction({ title: 'Go live for everyone?', message: 'The published version will answer every customer who sends one of its keywords on this WhatsApp number.', confirmText: 'Go live', cancelText: 'Cancel' });
      if (!ok) return;
    }
    try {
      const b = await enableBot(channelId!, id, s !== 'off', s === 'off' ? undefined : s);
      setBot((x) => (x ? { ...x, ...b } : x));
      void qc.invalidateQueries({ queryKey: botKeys.list(channelId) });
      toast(s === 'off' ? 'Bot switched off' : s === 'test' ? 'Test mode: answering test numbers only' : 'The bot is live');
    } catch (e) {
      showAlert('Could not change it', (e as Error).message);
    }
  };
  const revert = async (v: number) => {
    const ok = await confirmAction({ title: `Restore version ${v}?`, message: 'Your current draft is replaced (you can undo). Publish again to make it live.', confirmText: 'Restore', cancelText: 'Cancel' });
    if (!ok) return;
    try {
      const b = await revertBot(channelId!, id, v);
      setBot(b);
      update(b.draft);
      toast(`Version ${v} restored to the draft`);
    } catch (e) {
      showAlert('Could not restore', (e as Error).message);
    }
  };

  const sel = selected ? flow.steps[selected] : null;
  const stepName = (sid?: string) => (sid ? flow.steps[sid]?.name ?? 'step' : '');
  const statusLabel = !bot?.enabled ? 'Off' : bot.mode === 'live' ? 'Live' : 'Test';
  const statusColor = !bot?.enabled ? colors.textFaint : bot.mode === 'live' ? colors.success : colors.warning;
  const outMenuStep = menu?.stepId ? flow.steps[menu.stepId] : null;
  const errorsCount = useMemo(() => (issues ?? []).filter((i) => i.level === 'error').length, [issues]);

  if (!channelId) return <Center text="Choose a WhatsApp channel first." />;
  if (q.isLoading || !bot) return q.error ? <Center text={(q.error as Error).message} /> : <Center loading />;

  const palette = STEP_ORDER.filter((t) => STEP_META[t].label.toLowerCase().includes(paletteQ.toLowerCase()));
  const addFromPalette = (t: StepType) => {
    const s = sel ? outputsOf(sel).find((o) => !o.next) : null;
    addStep(t, sel && s ? { stepId: sel.id, out: s } : undefined);
  };

  const panel = (
    <View style={{ flex: 1 }}>
      <View style={[styles.tabs, { borderBottomColor: colors.border }]}>
        {(['edit', 'preview', 'settings'] as Tab[]).map((t) => (
          <Pressable key={t} onPress={() => setTab(t)} style={[styles.tab, tab === t && { borderBottomColor: colors.primary }]}>
            <Text variant="caption" weight="700" tone={tab === t ? 'primary' : 'muted'}>{t === 'edit' ? 'Edit step' : t === 'preview' ? 'Phone preview' : 'Settings'}</Text>
          </Pressable>
        ))}
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 14, gap: 12, paddingBottom: 40 }}>
        {tab === 'edit' ? (
          sel ? (
            <StepEditor
              key={sel.id}
              step={sel}
              flow={flow}
              onChange={(s) => putStep(s, `panel:${s.id}`)}
              onDelete={() => void deleteStep(sel.id)}
              onDuplicate={() => duplicateStep(sel.id)}
              onMakeStart={() => update({ ...flow, start: sel.id })}
              onClose={() => setSelected(null)}
            />
          ) : (
            <Text tone="muted">Tap a step on the canvas to edit it, or pick a step type on the left to add one.</Text>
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
            triggers={triggers}
            testNumbers={testNumbers}
            channelNumber={list?.number ?? ''}
            logs={stats.data?.logs ?? []}
            stepName={stepName}
            onTriggers={(t) => { setTriggers(t); queue({ triggers: t }); }}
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

  return (
    <View style={{ flex: 1, backgroundColor: colors.background, paddingTop: desktop ? 0 : insets.top }}>
      {/* top bar */}
      <View style={[styles.top, { borderBottomColor: colors.border, backgroundColor: colors.surface }]}>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/(app)/bots'))} hitSlop={8} style={styles.iconBtn}>
          <ChevronLeft size={20} color={colors.text} />
        </Pressable>
        <TextInput value={name} onChangeText={(v) => { setName(v); queue({ name: v }); }} style={[styles.title, { color: colors.text }]} />
        <View style={[styles.status, { backgroundColor: statusColor + '22' }]}>
          <View style={[styles.dot, { backgroundColor: statusColor }]} />
          <Text variant="micro" weight="700" style={{ color: statusColor }}>{statusLabel}</Text>
        </View>
        <Text variant="micro" tone={save === 'error' ? 'danger' : 'faint'} style={{ marginLeft: 4 }}>
          {save === 'saving' ? 'Saving…' : save === 'error' ? 'Not saved' : 'Draft saved'}
        </Text>
        <View style={{ flex: 1 }} />
        <TopBtn onPress={undo} disabled={!hist.p}><Undo2 size={17} color={colors.text} /></TopBtn>
        <TopBtn onPress={redo} disabled={!hist.f}><Redo2 size={17} color={colors.text} /></TopBtn>
        <TopBtn onPress={() => setNumbers((n) => !n)} on={numbers}><BarChart3 size={17} color={numbers ? colors.primary : colors.text} /></TopBtn>
        <TopBtn onPress={() => router.push(`/(app)/bots/runs?bot=${id}`)}><History size={17} color={colors.text} /></TopBtn>
        <Pressable onPress={publish} disabled={busy} style={[styles.publish, { backgroundColor: colors.primary, opacity: busy ? 0.6 : 1 }]}>
          <Rocket size={15} color="#fff" />
          <Text variant="caption" weight="700" style={{ color: '#fff' }}>{busy ? 'Publishing…' : 'Publish'}</Text>
          {bot.publishedAt && bot.hasChanges ? <View style={styles.changes} /> : null}
        </Pressable>
      </View>

      <View style={{ flex: 1, flexDirection: desktop ? 'row' : 'column' }}>
        {/* palette */}
        {desktop ? (
          <View style={[styles.palette, { borderRightColor: colors.border, backgroundColor: colors.surface }]}>
            <View style={[styles.search, { borderColor: colors.border, backgroundColor: colors.surfaceAlt }]}>
              <Search size={14} color={colors.textMuted} />
              <TextInput value={paletteQ} onChangeText={setPaletteQ} placeholder="Search steps" placeholderTextColor={colors.textFaint} style={{ flex: 1, color: colors.text, paddingVertical: 7, fontSize: 13 }} />
            </View>
            <Text variant="micro" weight="700" tone="muted" style={{ marginTop: 4 }}>ADD A STEP</Text>
            {palette.map((t) => {
              const Icon = STEP_ICON[t];
              const m = STEP_META[t];
              return (
                <Pressable key={t} onPress={() => addFromPalette(t)} style={[styles.pal, { borderColor: colors.border, backgroundColor: colors.surface }]}>
                  <View style={[styles.palIcon, { backgroundColor: m.color + '1A' }]}><Icon size={15} color={m.color} /></View>
                  <View style={{ flex: 1 }}>
                    <Text variant="caption" weight="700">{m.label}</Text>
                    <Text variant="micro" tone="muted" numberOfLines={2}>{m.hint}</Text>
                  </View>
                </Pressable>
              );
            })}
            <Text variant="micro" tone="faint" style={{ marginTop: 6, lineHeight: 15 }}>
              Tip: a step you add here is connected to the selected step. Or tap any “+” dot on a card.
            </Text>
          </View>
        ) : null}

        {/* canvas */}
        <View style={{ flex: desktop ? 1 : undefined, height: desktop ? undefined : 460, backgroundColor: colors.background }}>
          {Object.keys(flow.steps).length ? (
            <Canvas
              flow={flow}
              selected={selected}
              zoom={zoom}
              stats={numbers ? stats.data?.stats : null}
              onSelect={(sid) => { setSelected(sid); if (sid) setTab('edit'); }}
              onChange={(s) => putStep(s)}
              onAddFrom={(stepId, out) => setMenu({ kind: 'add', stepId, out })}
              onOutMenu={(stepId, out) => setMenu({ kind: 'out', stepId, out })}
              onStepMenu={(stepId) => setMenu({ kind: 'step', stepId })}
              onStatPress={(stepId) => router.push(`/(app)/bots/runs?bot=${id}&step=${stepId}`)}
            />
          ) : (
            <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 10 }}>
              <Text tone="muted">This bot has no steps yet.</Text>
              <Pressable onPress={() => addStep('message')} style={[styles.publish, { backgroundColor: colors.primary }]}>
                <Plus size={15} color="#fff" />
                <Text variant="caption" weight="700" style={{ color: '#fff' }}>Add the first message</Text>
              </Pressable>
            </View>
          )}
          <View style={[styles.zoom, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Pressable onPress={() => setZoom((z) => Math.max(0.4, +(z - 0.1).toFixed(2)))} style={styles.zBtn}><Minus size={15} color={colors.text} /></Pressable>
            <Text variant="micro" weight="700" style={{ width: 40, textAlign: 'center' }}>{Math.round(zoom * 100)}%</Text>
            <Pressable onPress={() => setZoom((z) => Math.min(1.5, +(z + 0.1).toFixed(2)))} style={styles.zBtn}><Plus size={15} color={colors.text} /></Pressable>
            <Pressable onPress={() => setZoom(1)} style={styles.zBtn}><LocateFixed size={15} color={colors.text} /></Pressable>
          </View>
          {numbers && stats.data ? (
            <View style={[styles.statsBar, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text variant="micro" weight="700">Started {stats.data.stats.started}</Text>
              <Text variant="micro" weight="700">Finished {stats.data.stats.finished}</Text>
              <Text variant="micro" weight="700">In progress {stats.data.active}</Text>
            </View>
          ) : null}
        </View>

        {/* right panel */}
        <View style={desktop ? [styles.right, { borderLeftColor: colors.border, backgroundColor: colors.background }] : { minHeight: 600 }}>{panel}</View>
      </View>

      {/* menus */}
      <StepPicker
        open={menu?.kind === 'add'}
        title="Add the next step"
        sub={menu?.out ? `After “${outMenuStep?.name ?? ''}” → ${menu.out.label}` : undefined}
        flow={flow}
        exclude={menu?.stepId}
        onNew={(t) => menu?.out && addStep(t, { stepId: menu.stepId, out: menu.out })}
        onExisting={(to) => menu?.out && connect({ stepId: menu.stepId, out: menu.out }, to)}
        onClose={() => setMenu(null)}
      />
      <StepPicker
        open={menu?.kind === 'out'}
        title={menu?.out ? `${menu.out.label} → “${stepName(menu.out.next ?? undefined)}”` : ''}
        flow={flow}
        exclude={menu?.stepId}
        actions={[
          { label: 'Show that step', icon: <LocateFixed size={16} color={colors.primary} />, onPress: () => { if (menu?.out?.next) { setSelected(menu.out.next); setTab('edit'); } } },
          { label: 'Disconnect', icon: <Link2Off size={16} color={colors.danger} />, danger: true, onPress: () => menu?.out && connect({ stepId: menu.stepId, out: menu.out }, null) },
        ]}
        onNew={(t) => menu?.out && addStep(t, { stepId: menu.stepId, out: menu.out }, true)}
        onExisting={(to) => menu?.out && connect({ stepId: menu.stepId, out: menu.out }, to)}
        onClose={() => setMenu(null)}
        sub="Insert a new step in between, or point it at another step"
      />
      <StepPicker
        open={menu?.kind === 'step'}
        title={outMenuStep?.name ?? 'Step'}
        flow={flow}
        actions={[
          { label: 'Edit', icon: <CornerDownRight size={16} color={colors.primary} />, onPress: () => { if (menu) { setSelected(menu.stepId); setTab('edit'); } } },
          ...(menu && flow.start !== menu.stepId ? [{ label: 'Make this the first step', icon: <Flag size={16} color={colors.success} />, onPress: () => menu && update({ ...flow, start: menu.stepId }) }] : []),
          { label: 'Duplicate', icon: <Plus size={16} color={colors.text} />, onPress: () => menu && duplicateStep(menu.stepId) },
          { label: 'Delete', danger: true, icon: <AlertTriangle size={16} color={colors.danger} />, onPress: () => menu && void deleteStep(menu.stepId) },
        ]}
        onClose={() => setMenu(null)}
      />
      <StepPicker
        open={!!issues}
        title={errorsCount ? `Fix ${errorsCount} thing${errorsCount === 1 ? '' : 's'} before publishing` : 'Check before publishing'}
        sub={errorsCount ? undefined : 'These are warnings; you can still publish.'}
        flow={{ start: null, steps: {} }}
        actions={[
          ...(issues ?? []).map((i) => ({
            label: `${i.level === 'error' ? '⛔' : '⚠️'} ${i.text}`,
            onPress: () => { if (i.step) { setSelected(i.step); setTab('edit'); } else if (/keyword/.test(i.text)) setTab('settings'); },
          })),
          ...(errorsCount ? [] : [{ label: '🚀 Publish anyway', onPress: () => void doPublish() }]),
        ]}
        onClose={() => setIssues(null)}
      />
    </View>
  );
}

function TopBtn({ onPress, disabled, on, children }: { onPress: () => void; disabled?: boolean; on?: boolean; children: React.ReactNode }) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} disabled={disabled} style={[styles.iconBtn, { opacity: disabled ? 0.35 : 1, backgroundColor: on ? colors.primarySoft : 'transparent' }]}>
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
  top: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, height: 56, borderBottomWidth: StyleSheet.hairlineWidth },
  iconBtn: { width: 34, height: 34, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 17, fontWeight: '700', minWidth: 120, flexShrink: 1, width: 360, paddingVertical: 4, outlineStyle: 'none' } as never,
  status: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  publish: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 10, paddingHorizontal: 14, height: 36 },
  changes: { position: 'absolute', top: -3, right: -3, width: 10, height: 10, borderRadius: 5, backgroundColor: '#F59E0B', borderWidth: 2, borderColor: '#fff' },
  palette: { width: 230, borderRightWidth: StyleSheet.hairlineWidth, padding: 12, gap: 8 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 9, paddingHorizontal: 8 },
  pal: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 11, padding: 8 },
  palIcon: { width: 30, height: 30, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  right: { width: 390, borderLeftWidth: StyleSheet.hairlineWidth },
  tabs: { flexDirection: 'row', borderBottomWidth: StyleSheet.hairlineWidth, paddingHorizontal: 8 },
  tab: { flex: 1, alignItems: 'center', paddingVertical: 12, borderBottomWidth: 2, borderBottomColor: 'transparent' },
  zoom: { position: 'absolute', left: 14, bottom: 14, flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderRadius: 10, padding: 3 },
  zBtn: { width: 30, height: 30, alignItems: 'center', justifyContent: 'center' },
  statsBar: { position: 'absolute', top: 12, left: 14, flexDirection: 'row', gap: 14, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 7 },
});
