/**
 * "Build with AI": the owner makes and changes a bot just by chatting, in any language.
 * New bot: up to 3 short questions (once), then the plan is shown as numbered steps in plain words.
 * The owner changes it by typing, asks for a different version, or edits the steps by hand; the bot
 * is built only after they approve the plan, and opens with this chat beside it.
 * In a bot: every message changes the bot (with Undo), plus Explain, Try it, Publish in Test mode,
 * Test my bot and WhatsApp templates written and sent for approval from the chat.
 * Nothing goes live from here: Test mode answers only the owner's test numbers.
 */
import { hoverTitle } from '@/lib/hoverTitle';
import { ArrowDown, ArrowUp, MessageCircle, Plus, Send, Sparkles, Undo2, X } from 'lucide-react-native';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Text } from '@/components/ui';
import { useTemplates } from '@/hooks/queries';
import { useDesktop } from '@/hooks/useDesktop';
import { fillExamples, friendlyLabel, intentOf, mergeAnswer, planIntentOf, stepsInOrder, templateAbout, testNumberOf, tidySteps } from '@/lib/buildChat';
import { createBot, GenError, generateBot, saveBot, type Flow, type GenChanges, type GenConnect, type GenResult } from '@/services/bots';
import { getBooking, saveBookingSettings } from '@/services/booking';
import { approvePlan, draftTemplate, ensureCrmSetup, explainFlow, outlineBot, planBot, submitTemplate, type ChatTurn, type TemplateDraftAi, type TemplateNeed } from '@/services/botChat';
import { useTheme } from '@/theme/ThemeProvider';
import { CannotList, ConnectButtons, NoAi, useGenContext, Working } from './PromptBot';

type Setup = { fields: string[]; tags: string[]; failed: string[] };
type Want = { h24: boolean; h2: boolean };
type Built = { summary: string; does: string[]; todo: string[]; connect: GenConnect[]; cannot: string[]; needs: TemplateNeed[]; setup?: Setup; reminders?: Want; remindersOn?: 'busy' | 'done' | 'failed' };
type TplState = { draft: TemplateDraftAi; need?: TemplateNeed; status: 'draft' | 'sending' | 'pending' | 'approved' | 'rejected' | 'failed'; error?: string };
export type ChatMsg =
  | { id: string; from: 'me'; text: string }
  | { id: string; from: 'ai'; kind: 'text'; text: string; tone?: 'danger'; noAi?: boolean; cannot?: string[]; goLive?: boolean }
  | { id: string; from: 'ai'; kind: 'questions'; understood: string; questions: { q: string; options: string[] }[] }
  /** The plan in words, before anything is built. 'open' waits for the owner; 'old' was replaced by a newer plan. */
  | { id: string; from: 'ai'; kind: 'plan'; title: string; steps: string[]; assumed: string[]; cannot: string[]; version: number; state: 'open' | 'old' | 'building' | 'approved'; edited?: boolean }
  | ({ id: string; from: 'ai'; kind: 'built'; name: string } & Built)
  | ({ id: string; from: 'ai'; kind: 'changed'; changes?: GenChanges; prev: Flow; undone?: boolean } & Built)
  | { id: string; from: 'ai'; kind: 'explain'; bullets: string[]; needs: TemplateNeed[] }
  | ({ id: string; from: 'ai'; kind: 'template' } & TplState)
  | { id: string; from: 'ai'; kind: 'need_number' };

const mid = () => Math.random().toString(36).slice(2, 10);
/** Each bot's chat, kept while the app is open, so closing and reopening the panel keeps it. */
const chats = new Map<string, ChatMsg[]>();
export const setBotChat = (botId: string, msgs: ChatMsg[]) => chats.set(botId, msgs);
export const getBotChat = (botId: string) => chats.get(botId) ?? null;
/** Set when a bot was just built from the New bot chat: its page opens the chat right away. */
const openOnArrival = new Set<string>();
export const takeOpenChat = (botId: string) => { const y = openOnArrival.has(botId); if (y) setTimeout(() => openOnArrival.delete(botId), 3000); return y; };

const builtFrom = (r: GenResult): Built => {
  const x = r as GenResult & { does?: string[]; templateNeeds?: TemplateNeed[]; bookingReminders?: Want };
  const btn = new Set((r.connect ?? []).map((c) => c.text));
  return {
    summary: r.summary || '',
    does: (x.does ?? []).slice(0, 6),
    todo: (r.todo ?? [...(r.notes ?? [])]).filter((t) => !btn.has(t)).slice(0, 8),
    connect: r.connect ?? [],
    cannot: r.cannot ?? [],
    needs: x.templateNeeds ?? [],
    ...(x.bookingReminders ? { reminders: x.bookingReminders } : {}),
  };
};
const errText = (e: unknown) => (e instanceof GenError ? e : new GenError('failed', (e as Error)?.message || 'Something went wrong. Try again.'));

type Props = {
  channelId: string;
  /** Set inside an existing bot: every message changes it. */
  botId?: string;
  flow?: Flow;
  /** New bot only: name typed in the New bot box, and the owner's number as the first test number. */
  name?: string;
  testNumbers?: string[];
  onCreated?: (id: string) => void;
  /** In a bot: apply a changed draft (one undoable edit in the builder). */
  onApply?: (draft: Flow) => void;
  /** In a bot: save any edit still waiting, so the AI changes the latest version. */
  beforeAi?: () => Promise<void>;
  onOpenStep?: (stepId: string) => void;
  onTry?: () => void;
  /** Publishes the draft and switches on Test mode; returns a plain sentence. Throws GenError('need_number') when there's no test number. */
  onPublishTest?: (number?: string) => Promise<string>;
  onGoLive?: () => void;
  /** "Test my bot" (made-up customer chats). Hidden until provided. */
  onSelfTest?: () => void;
  /** Off · Test · Live, shown at the top of the panel (same words as the builder). */
  status?: 'Off' | 'Test' | 'Live';
  /** Extra note next to it: "Changes not live yet" or "Needs attention". */
  statusNote?: string;
  /** The bot answers every customer now. Test mode would stop that, so the chat offers "Publish changes" instead. */
  isLive?: boolean;
  /** Publishes the draft and keeps the bot as it is (Live stays Live), using the builder's own checks. */
  onPublish?: () => void;
};

export function BuildChat(p: Props) {
  const { colors } = useTheme();
  const ctx = useGenContext();
  const tpl = useTemplates(p.botId ? p.channelId : null);
  const editing = !!p.botId;
  /** A new bot's chat is kept too, so closing the box by mistake doesn't lose the plan. */
  const chatKey = p.botId ?? `new:${p.channelId}`;
  const [msgs, setMsgsRaw] = useState<ChatMsg[]>(() => (getBotChat(chatKey) ?? []).map((m) => (m.from === 'ai' && m.kind === 'plan' && m.state === 'building' ? { ...m, state: 'open' as const } : m)));
  const [text, setText] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [num, setNum] = useState('');
  /** The plan steps while the owner edits them by hand (null: not editing). */
  const [editSteps, setEditSteps] = useState<string[] | null>(null);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const msgsRef = useRef(msgs);
  const setMsgs = (fn: (m: ChatMsg[]) => ChatMsg[]) => {
    const next = fn(msgsRef.current);
    msgsRef.current = next;
    setBotChat(chatKey, next);
    setMsgsRaw(next);
  };
  const add = (...m: ChatMsg[]) => setMsgs((x) => [...x, ...m]);
  const patch = (id: string, f: (m: ChatMsg) => ChatMsg) => setMsgs((x) => x.map((m) => (m.id === id ? f(m) : m)));
  useEffect(() => { setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 60); }, [msgs.length, busy]);
  const fail = (e: unknown) => { const g = errText(e); add({ id: mid(), from: 'ai', kind: 'text', text: g.message, tone: 'danger', noAi: g.code === 'no_ai', cannot: g.cannot }); };

  // ---------- new bot: questions once, then the plan in words, then build on approval ----------
  type PlanMsg = Extract<ChatMsg, { kind: 'plan' }>;
  const openPlan = () => msgsRef.current.find((m): m is PlanMsg => m.from === 'ai' && m.kind === 'plan' && m.state === 'open');
  /** What the owner said before the first plan (their description and answers). Later messages change the plan. */
  const turns = (list: ChatMsg[]): ChatTurn[] => {
    const i = list.findIndex((m) => m.from === 'ai' && m.kind === 'plan');
    return (i < 0 ? list : list.slice(0, i)).flatMap((m): ChatTurn[] =>
      m.from === 'me' ? [{ r: 'user', t: m.text }] : m.kind === 'questions' ? [{ r: 'assistant', t: m.questions.map((q) => q.q).join('\n') }] : []);
  };
  /** Shows the plan (first one, a changed one, or a fresh version). Nothing is built here. */
  const showPlan = async (o: { change?: string; fresh?: boolean } = {}) => {
    const cur = openPlan();
    setBusy(cur ? (o.fresh ? 'Planning it a different way…' : 'Changing the plan…') : 'Writing the plan…');
    try {
      const r = await outlineBot(p.channelId, turns(msgsRef.current), cur ? { plan: cur.steps, ...o } : {});
      setEditSteps(null);
      setMsgs((x) => [
        ...x.map((m) => (m.from === 'ai' && m.kind === 'plan' && m.state === 'open' ? { ...m, state: 'old' as const } : m)),
        { id: mid(), from: 'ai', kind: 'plan', title: r.title, steps: r.steps, assumed: r.assumed ?? [], cannot: r.cannot ?? [], version: (cur?.version ?? 0) + 1, state: 'open' },
      ]);
    } catch (e) { fail(e); }
    finally { setBusy(null); }
  };
  /** The owner approved the plan: only now is the bot built, from exactly these steps. */
  const buildFromPlan = async (plan: PlanMsg) => {
    patch(plan.id, (x) => ({ ...x, state: 'building' }) as ChatMsg);
    setEditSteps(null);
    setBusy('Building your bot from the plan…');
    try {
      const { brief } = await approvePlan(p.channelId, turns(msgsRef.current), plan.steps);
      const r = await generateBot(p.channelId, brief, ctx);
      const name = p.name?.trim() || plan.title || r.bot.name || 'New bot';
      const b = await createBot(p.channelId, { name, draft: { start: null, steps: {} }, triggers: { keywords: [], fallback: false, fallbackEvery: 0, anyMessage: false }, testNumbers: p.testNumbers ?? [] });
      await saveBot(p.channelId, b.id, { draft: r.bot.draft });
      setBusy('Adding contact fields and tags…');
      const setup = await ensureCrmSetup(r.bot.draft).catch(() => undefined);
      const done: ChatMsg = { id: mid(), from: 'ai', kind: 'built', name, ...builtFrom(r), setup };
      setBotChat(b.id, [...msgsRef.current.map((m) => (m.id === plan.id ? ({ ...m, state: 'approved' } as ChatMsg) : m)), done]);
      openOnArrival.add(b.id);
      chats.delete(chatKey);
      p.onCreated?.(b.id);
    } catch (e) {
      // The plan stays, so the owner can approve again or change it.
      patch(plan.id, (x) => ({ ...x, state: 'open' }) as ChatMsg);
      fail(e);
    }
    finally { setBusy(null); }
  };
  const saveEdit = (plan: PlanMsg) => {
    const steps = tidySteps(editSteps ?? []);
    if (steps.length < 2) { add({ id: mid(), from: 'ai', kind: 'text', text: 'The plan needs at least two steps. Add a step, or cancel the editing.', tone: 'danger' }); return; }
    const same = steps.length === plan.steps.length && steps.every((t, i) => t === plan.steps[i]);
    setEditSteps(null);
    if (!same) patch(plan.id, (x) => ({ ...x, steps, edited: true }) as ChatMsg);
  };
  const sendNew = async (said: string) => {
    const plan = openPlan();
    const list = [...msgsRef.current, { id: mid(), from: 'me', text: said } as ChatMsg];
    setMsgs(() => list);
    // A plan is waiting: the message approves it, asks for a different version, or changes it.
    if (plan) {
      const intent = planIntentOf(said);
      if (intent === 'approve') return void buildFromPlan(plan);
      return void showPlan(intent === 'fresh' ? { fresh: true, change: said } : { change: said });
    }
    setBusy('Reading what you need…');
    let plan0;
    try { plan0 = await planBot(p.channelId, turns(list)); }
    catch (e) { setBusy(null); fail(e); return; }
    if (!plan0.ready && plan0.questions.length) {
      setBusy(null);
      add({ id: mid(), from: 'ai', kind: 'questions', understood: plan0.understood, questions: plan0.questions });
      return;
    }
    await showPlan();
  };

  // ---------- in a bot: every message is a change ----------
  const change = async (said: string, opts: { quiet?: boolean } = {}) => {
    if (!p.botId || !p.flow) return;
    if (!opts.quiet) add({ id: mid(), from: 'me', text: said });
    setBusy('Making the change…');
    try {
      await p.beforeAi?.();
      const prev = p.flow;
      const r = await generateBot(p.channelId, said, ctx, p.botId);
      const pos = Object.fromEntries(Object.entries(prev.pos ?? {}).filter(([k]) => r.bot.draft.steps[k]));
      p.onApply?.({ ...r.bot.draft, pos: { ...pos, ...(r.bot.draft.pos ?? {}) } });
      const setup = await ensureCrmSetup(r.bot.draft).catch(() => undefined);
      add({ id: mid(), from: 'ai', kind: 'changed', changes: r.changes, prev, ...builtFrom(r), setup });
    } catch (e) { fail(e); }
    finally { setBusy(null); }
  };
  const undoChange = (m: Extract<ChatMsg, { kind: 'changed' }>) => {
    p.onApply?.(m.prev);
    // Going back to before this change also takes back the changes made after it.
    setMsgs((x) => { const i = x.findIndex((y) => y.id === m.id); return x.map((y, j) => (j >= i && y.from === 'ai' && y.kind === 'changed' ? { ...y, undone: true } : y)); });
  };

  /** One tap: switch on the booking reminders the owner asked for (keeps the rest of the booking settings). */
  const turnOnReminders = async (id: string, want: Want) => {
    patch(id, (x) => ({ ...x, remindersOn: 'busy' }) as ChatMsg);
    try {
      const cur = (await getBooking(p.channelId)).settings.reminders;
      await saveBookingSettings(p.channelId, { reminders: { ...cur, h24: cur.h24 || want.h24, h2: cur.h2 || want.h2 } });
      patch(id, (x) => ({ ...x, remindersOn: 'done', todo: (x as Built).todo.filter((t) => !/Turn on booking reminders/.test(t)) }) as ChatMsg);
    } catch {
      patch(id, (x) => ({ ...x, remindersOn: 'failed' }) as ChatMsg);
    }
  };
  // ---------- explain, templates, publish ----------
  const explain = async () => {
    if (!p.flow) return;
    setBusy('Reading your bot…');
    try { const r = await explainFlow(p.channelId, p.flow); add({ id: mid(), from: 'ai', kind: 'explain', bullets: r.bullets, needs: r.templateNeeds }); }
    catch (e) { fail(e); }
    finally { setBusy(null); }
  };
  const writeTemplate = async (about: string, need?: TemplateNeed) => {
    if (about.trim().length < 4) { add({ id: mid(), from: 'ai', kind: 'text', text: 'Tell me what the template is for, for example: “Write a template: reminder one day before the appointment with the date and time”.' }); return; }
    setBusy('Writing the template…');
    try { const d = await draftTemplate(p.channelId, about); add({ id: mid(), from: 'ai', kind: 'template', draft: d, need, status: 'draft' }); }
    catch (e) { fail(e); }
    finally { setBusy(null); }
  };
  const sendTemplate = async (m: Extract<ChatMsg, { kind: 'template' }>) => {
    patch(m.id, (x) => ({ ...x, status: 'sending' }) as ChatMsg);
    try {
      const t = await submitTemplate(p.channelId, m.draft);
      const st = (t as { status?: string; name?: string })?.status;
      const name = (t as { name?: string })?.name || m.draft.name;
      patch(m.id, (x) => ({ ...x, status: st === 'approved' ? 'approved' : st === 'rejected' ? 'rejected' : 'pending', draft: { ...m.draft, name } }) as ChatMsg);
      void tpl.refetch();
    } catch (e) {
      patch(m.id, (x) => ({ ...x, status: 'failed', error: errText(e).message }) as ChatMsg);
    }
  };
  const checkTemplate = async (m: Extract<ChatMsg, { kind: 'template' }>) => {
    const r = await tpl.refetch();
    const hit = (r.data ?? []).find((t) => t.name === m.draft.name && t.language.startsWith(m.draft.language.slice(0, 2)));
    if (hit && (hit.status === 'approved' || hit.status === 'rejected' || hit.status === 'pending')) patch(m.id, (x) => ({ ...x, status: hit.status }) as ChatMsg);
  };
  const applyTemplate = (m: Extract<ChatMsg, { kind: 'template' }>) =>
    void change(m.need?.text
      ? `Use the approved WhatsApp template "${m.draft.name}" for the message that says “${m.need.text.slice(0, 120)}” (send the template instead of the plain text).`
      : `Use the approved WhatsApp template "${m.draft.name}" where the bot messages people who haven't written in the last 24 hours.`);
  const publishTest = async (n?: string) => {
    if (!p.onPublishTest) return;
    setBusy('Publishing in Test mode…');
    try { const said = await p.onPublishTest(n); add({ id: mid(), from: 'ai', kind: 'text', text: said, goLive: !!p.onGoLive }); }
    catch (e) {
      const g = errText(e);
      if (g.code === 'need_number') add({ id: mid(), from: 'ai', kind: 'need_number' });
      else add({ id: mid(), from: 'ai', kind: 'text', text: g.message, ...(g.code === 'cancelled' ? {} : { tone: 'danger' as const }) });
    } finally { setBusy(null); }
  };

  const send = (raw?: string) => {
    const said = (raw ?? text).trim();
    if (!said || busy) return;
    setText('');
    if (!editing) return void sendNew(said);
    const intent = intentOf(said);
    if (intent === 'explain') { add({ id: mid(), from: 'me', text: said }); return void explain(); }
    if (intent === 'template') { add({ id: mid(), from: 'me', text: said }); return void writeTemplate(templateAbout(said)); }
    if (intent === 'try' && p.onTry) { add({ id: mid(), from: 'me', text: said }); return p.onTry(); }
    if (intent === 'publish_test' && p.onPublishTest) { add({ id: mid(), from: 'me', text: said }); return void publishTest(); }
    if (intent === 'selftest' && p.onSelfTest) { add({ id: mid(), from: 'me', text: said }); return p.onSelfTest(); }
    void change(said);
  };

  const pill = (label: string, onPress: () => void, primary = false) => (
    <Pressable key={label} onPress={onPress} disabled={!!busy} accessibilityRole="button" style={[styles.chip, { borderColor: primary ? colors.primary : colors.border, backgroundColor: primary ? colors.primarySoft : colors.surface, opacity: busy ? 0.5 : 1 }]}>
      <Text variant="caption" weight="600" tone={primary ? 'primary' : undefined}>{label}</Text>
    </Pressable>
  );
  const actions = editing ? (
    <View style={[styles.wrap, { opacity: busy ? 0.6 : 1 }]}>
      {p.onTry ? pill('▶ Try it', p.onTry, true) : null}
      {p.isLive && p.onPublish ? pill('Publish changes', p.onPublish, true) : null}
      {p.onPublishTest ? pill(p.isLive ? 'Try it on my number first' : 'Publish in Test mode', () => void publishTest(), !p.isLive) : null}
      {p.onSelfTest ? pill('Test my bot', p.onSelfTest) : null}
      {pill('Explain my bot', () => void explain())}
    </View>
  ) : null;
  const needsBlock = (needs: TemplateNeed[]) => (needs.length && editing ? (
    <View style={{ gap: 6 }}>
      <Text variant="caption" weight="700">Needs a WhatsApp template:</Text>
      {needs.slice(0, 3).map((n) => (
        <View key={n.step} style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}>
          <Text variant="caption">{`“${n.text || 'A message'}”`}</Text>
          <Text variant="micro" tone="muted">{`${n.why}, so WhatsApp only allows an approved template here.`}</Text>
          {pill('Write the template for this', () => void writeTemplate(`${n.why}. The message: ${n.text}`, n), true)}
        </View>
      ))}
    </View>
  ) : null);
  const builtBody = (m: Built, id: string) => (
    <>
      {m.does.length ? (
        <View style={{ gap: 2 }}>
          <Text variant="caption" weight="700">What it does:</Text>
          {m.does.map((d, i) => <Text key={i} variant="caption">{`• ${d}`}</Text>)}
        </View>
      ) : null}
      {m.setup && (m.setup.fields.length || m.setup.tags.length) ? (
        <Text variant="caption" tone="muted">{`I added to your contacts: ${[m.setup.fields.length ? `fields ${m.setup.fields.join(', ')}` : '', m.setup.tags.length ? `tags ${m.setup.tags.join(', ')}` : ''].filter(Boolean).join('; ')}.`}</Text>
      ) : null}
      {m.setup?.failed.length ? <Text variant="caption" tone="danger">{`I couldn't add ${m.setup.failed.join(', ')}. They will be added the first time the bot saves them.`}</Text> : null}
      {m.todo.length || m.connect.length ? (
        <View style={{ gap: 2 }}>
          <Text variant="caption" weight="700">What you still need to do:</Text>
          {m.todo.filter((d) => !(m.reminders && editing && /Turn on booking reminders/.test(d))).map((d, i) => <Text key={i} variant="caption">{`• ${d}`}</Text>)}
        </View>
      ) : <Text variant="caption" tone="success">Nothing to fill in. Try it, then publish in Test mode.</Text>}
      {m.connect.length && p.onOpenStep ? <ConnectButtons items={m.connect} flow={p.flow} onOpen={p.onOpenStep} /> : null}
      {m.reminders && editing ? (
        <View style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}>
          <Text variant="caption" weight="700">Reminders before the visit</Text>
          {m.remindersOn === 'done' ? (
            <>
              <Text variant="caption" tone="success" weight="700">{`✓ Reminders on: ${[m.reminders.h24 ? '1 day before' : '', m.reminders.h2 ? '2 hours before' : ''].filter(Boolean).join(' and ')}`}</Text>
              <Text variant="micro" tone="muted">Customers who haven’t written in the last 24 hours need an approved template. Pick one in Bookings → Reminders.</Text>
            </>
          ) : (
            <>
              {m.remindersOn === 'failed' ? <Text variant="caption" tone="danger">Could not turn them on. Try again, or use Bookings → Reminders.</Text> : null}
              {pill(m.remindersOn === 'busy' ? 'Turning on…' : `Turn on reminders: ${[m.reminders.h24 ? '1 day' : '', m.reminders.h2 ? '2 hours' : ''].filter(Boolean).join(' and ')} before`, () => { if (m.remindersOn !== 'busy') void turnOnReminders(id, m.reminders!); }, true)}
            </>
          )}
        </View>
      ) : null}
      {needsBlock(m.needs)}
      {m.cannot.length ? <CannotList items={m.cannot} /> : null}
      {editing && p.onPublishTest ? (
        <View style={[styles.card, { borderColor: colors.warning + '66', backgroundColor: colors.warning + '12' }]}>
          {p.isLive ? (
            <>
              <Text variant="caption" weight="700">Not live yet.</Text>
              <Text variant="micro" tone="muted">Customers still get the last published version. Try it in the preview, then publish the changes.</Text>
              <View style={styles.wrap}>
                {p.onTry ? pill('▶ Try it', p.onTry) : null}
                {p.onPublish ? pill('Publish changes', p.onPublish, true) : null}
              </View>
            </>
          ) : (
            <>
              <Text variant="caption" weight="700">Not tested yet.</Text>
              <Text variant="micro" tone="muted">Try it in the preview, or switch on Test mode so only your number gets answers.</Text>
              <View style={styles.wrap}>
                {p.onTry ? pill('▶ Try it', p.onTry) : null}
                {pill('Test on my number', () => void publishTest(), true)}
              </View>
            </>
          )}
        </View>
      ) : null}
    </>
  );

  const bubble = (m: ChatMsg) => {
    if (m.from === 'me') return (
      <View key={m.id} style={[styles.me, { backgroundColor: colors.primary }]}><Text variant="body" style={{ color: colors.onPrimary }}>{m.text}</Text></View>
    );
    const inner = (() => {
      switch (m.kind) {
        case 'text':
          return <>
            {m.noAi ? <NoAi /> : <Text variant="body" tone={m.tone}>{m.text}</Text>}
            {m.cannot?.length ? <CannotList items={m.cannot} /> : null}
            {m.goLive && p.onGoLive ? <View style={styles.wrap}>{p.onSelfTest ? pill('Test my bot', p.onSelfTest) : null}{pill('Go live', p.onGoLive, true)}</View> : null}
          </>;
        case 'questions':
          return <>
            {m.understood ? <Text variant="body">{m.understood}</Text> : null}
            <Text variant="caption" weight="700">{m.questions.length === 1 ? 'One quick question:' : `${m.questions.length} quick questions:`}</Text>
            {m.questions.map((q, i) => (
              <View key={i} style={{ gap: 4 }}>
                <Text variant="body">{`${i + 1}. ${q.q}`}</Text>
                {q.options.length ? <View style={styles.wrap}>{q.options.map((o) => pill(o, () => setText((t) => mergeAnswer(t, q.q, o))))}</View> : null}
              </View>
            ))}
            <Text variant="micro" tone="muted">Tap answers or type your own, then send. Or:</Text>
            <View style={styles.wrap}>{pill('Skip the questions', () => send('Skip the questions'), true)}</View>
          </>;
        case 'plan': {
          const editingThis = m.state === 'open' && editSteps !== null;
          if (m.state === 'old') return <>
            <Text variant="caption" weight="700" tone="muted">{`Plan, version ${m.version} (replaced by the newer one below)`}</Text>
            {m.steps.map((t, i) => <Text key={i} variant="micro" tone="muted">{`${i + 1}. ${t}`}</Text>)}
          </>;
          return <>
            <Text variant="bodyStrong">{m.state === 'approved' ? `The plan you approved${m.title ? `: ${m.title}` : ''}` : m.version > 1 || m.edited ? `Here’s the updated plan${m.title ? `: ${m.title}` : ''}` : `Here’s the plan${m.title ? `: ${m.title}` : ''}`}</Text>
            {m.state === 'open' ? <Text variant="micro" tone="muted">Nothing is built yet. Read the steps; I build the bot only after you approve.</Text> : null}
            {editingThis ? (
              <View style={{ gap: 6 }}>
                {editSteps!.map((t, i) => (
                  <View key={i} style={[styles.row, { alignItems: 'flex-start', gap: 4 }]}>
                    <Text variant="caption" weight="700" style={{ width: 22, paddingTop: 9 }}>{`${i + 1}.`}</Text>
                    <TextInput value={t} onChangeText={(v) => setEditSteps((x) => (x ?? []).map((y, j) => (j === i ? v : y)))} multiline placeholder="What happens in this step?" placeholderTextColor={colors.textFaint} accessibilityLabel={`Step ${i + 1}`} style={[styles.stepInput, { borderColor: colors.border, color: colors.text, backgroundColor: colors.surface }]} />
                    <View style={{ gap: 2 }}>
                      <Pressable disabled={i === 0} onPress={() => setEditSteps((x) => { const a = [...(x ?? [])]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; return a; })} hitSlop={4} accessibilityRole="button" accessibilityLabel={`Move step ${i + 1} up`} {...hoverTitle('Move up')} style={{ opacity: i === 0 ? 0.3 : 1, padding: 3 }}><ArrowUp size={14} color={colors.textMuted} /></Pressable>
                      <Pressable disabled={i === editSteps!.length - 1} onPress={() => setEditSteps((x) => { const a = [...(x ?? [])]; [a[i + 1], a[i]] = [a[i], a[i + 1]]; return a; })} hitSlop={4} accessibilityRole="button" accessibilityLabel={`Move step ${i + 1} down`} {...hoverTitle('Move down')} style={{ opacity: i === editSteps!.length - 1 ? 0.3 : 1, padding: 3 }}><ArrowDown size={14} color={colors.textMuted} /></Pressable>
                    </View>
                    <Pressable onPress={() => setEditSteps((x) => (x ?? []).filter((_y, j) => j !== i))} hitSlop={4} accessibilityRole="button" accessibilityLabel={`Remove step ${i + 1}`} {...hoverTitle('Remove this step')} style={{ padding: 3, paddingTop: 9 }}><X size={15} color={colors.danger} /></Pressable>
                  </View>
                ))}
                {editSteps!.length < 20 ? (
                  <Pressable onPress={() => setEditSteps((x) => [...(x ?? []), ''])} accessibilityRole="button" style={[styles.row, { gap: 4, alignSelf: 'flex-start' }]}>
                    <Plus size={14} color={colors.primary} /><Text variant="caption" weight="700" tone="primary">Add a step</Text>
                  </Pressable>
                ) : null}
                <View style={styles.wrap}>
                  {pill('Save my changes', () => saveEdit(m), true)}
                  {pill('Cancel', () => setEditSteps(null))}
                </View>
              </View>
            ) : (
              <View style={{ gap: 4 }}>
                {m.steps.map((t, i) => (
                  <View key={i} style={[styles.row, { alignItems: 'flex-start', gap: 6 }]}>
                    <Text variant="body" weight="700" tone="primary" style={{ width: 22 }}>{`${i + 1}.`}</Text>
                    <Text variant="body" style={{ flex: 1 }}>{t}</Text>
                  </View>
                ))}
              </View>
            )}
            {m.assumed.length && !editingThis && m.state !== 'approved' ? (
              <View style={{ gap: 2 }}>
                <Text variant="caption" weight="700">I assumed these. Tell me if any is wrong:</Text>
                {m.assumed.map((d, i) => <Text key={i} variant="caption">{`• ${d}`}</Text>)}
              </View>
            ) : null}
            {m.cannot.length && !editingThis ? <CannotList items={m.cannot} /> : null}
            {m.state === 'open' && !editingThis ? (
              <>
                <View style={styles.wrap}>
                  {pill('Approve and build the bot', () => void buildFromPlan(m), true)}
                  {pill('Try a different version', () => void showPlan({ fresh: true }))}
                  {pill('Edit the steps myself', () => setEditSteps([...m.steps]))}
                </View>
                <Text variant="micro" tone="muted">Or type what to change, for example: “After the name, also ask their city”.</Text>
              </>
            ) : null}
          </>;
        }
        case 'built':
          return <>
            <Text variant="bodyStrong">{`Your bot “${m.name}” is ready.`}</Text>
            {m.summary ? <Text variant="caption">{m.summary}</Text> : null}
            {builtBody(m, m.id)}
            <Text variant="micro" tone="muted">It stays off until you publish it. Tell me anything to change, in your own words.</Text>
          </>;
        case 'changed': {
          const ch = m.changes;
          return <>
            <Text variant="bodyStrong">{m.undone ? 'Undone' : 'Done.'}</Text>
            {m.summary ? <Text variant="caption">{m.summary}</Text> : null}
            {ch && !m.undone ? (
              <View style={{ gap: 2 }}>
                <Text variant="caption" weight="700">What changed:</Text>
                <View style={styles.wrap}>
                  {[
                    ...ch.added.map((x) => ({ t: `Added “${friendlyLabel(x.label) || 'a step'}”`, c: colors.success })),
                    ...ch.changed.map((x) => ({ t: `Changed “${friendlyLabel(x.label) || 'a step'}”`, c: colors.primary })),
                    ...ch.removed.map((x) => ({ t: `Removed “${friendlyLabel(x.label) || 'a step'}”`, c: colors.danger })),
                    ...(m.setup?.fields ?? []).map((f) => ({ t: `Added contact field “${f}”`, c: colors.success })),
                    ...(m.setup?.tags ?? []).map((f) => ({ t: `Added tag “${f}”`, c: colors.success })),
                  ].slice(0, 12).map((x, i) => (
                    <View key={i} style={[styles.done, { borderColor: x.c + '55', backgroundColor: x.c + '14' }]}><Text variant="micro" weight="700" style={{ color: x.c }}>{x.t}</Text></View>
                  ))}
                </View>
                {!ch.added.length && !ch.changed.length && !ch.removed.length ? <Text variant="caption" tone="muted">Only how it starts changed.</Text> : null}
              </View>
            ) : null}
            {!m.undone ? builtBody({ ...m, does: [] }, m.id) : null}
            {!m.undone ? (
              <Pressable onPress={() => undoChange(m)} accessibilityRole="button" style={[styles.chip, styles.row, { borderColor: colors.border, backgroundColor: colors.surface, alignSelf: 'flex-start' }]}>
                <Undo2 size={13} color={colors.text} /><Text variant="caption" weight="600">Undo this change</Text>
              </Pressable>
            ) : null}
          </>;
        }
        case 'explain':
          return <>
            <Text variant="bodyStrong">Here’s what your bot does:</Text>
            {m.bullets.map((b, i) => <Text key={i} variant="caption">{`• ${b}`}</Text>)}
            {p.flow ? <StepList flow={p.flow} onAsk={(label) => setText(`Change the step “${label}”: `)} /> : null}
            {needsBlock(m.needs)}
          </>;
        case 'template': {
          const d = m.draft;
          return <>
            <Text variant="bodyStrong">Here’s a template for WhatsApp to approve:</Text>
            <View style={[styles.wa, { backgroundColor: '#E7FFDB' }]}>
              <Text variant="body" style={{ color: '#111' }}>{fillExamples(d.body, d.examples)}</Text>
              {d.footer ? <Text variant="micro" style={{ color: '#667' }}>{d.footer}</Text> : null}
              {d.buttons.map((b) => <View key={b} style={styles.waBtn}><Text variant="caption" weight="600" style={{ color: '#0A7CFF' }}>{b}</Text></View>)}
            </View>
            <Text variant="micro" tone="muted">{`${d.category === 'UTILITY' ? 'Type: update or reminder' : 'Type: marketing (offers, follow-ups)'} · Language: ${d.language} · Name: ${d.name}${Object.keys(d.examples).length ? ' · The highlighted parts change for each customer (example shown).' : ''}`}</Text>
            {m.status === 'draft' || m.status === 'failed' ? (
              <>
                {m.status === 'failed' ? <Text variant="caption" tone="danger">{m.error || 'It could not be sent. Try again.'}</Text> : null}
                <View style={styles.wrap}>
                  {pill('Send to WhatsApp for approval', () => void sendTemplate(m), true)}
                  {pill('Write it differently', () => void writeTemplate(`${m.need ? `${m.need.why}. The message: ${m.need.text}` : d.body}. Write a different version.`, m.need))}
                </View>
                <Text variant="micro" tone="muted">WhatsApp usually reviews it within minutes, sometimes up to a day.</Text>
              </>
            ) : m.status === 'sending' ? <Working label="Sending to WhatsApp…" />
              : m.status === 'pending' ? (
                <>
                  <Text variant="caption" tone="warning" weight="700">Waiting for WhatsApp’s approval</Text>
                  <View style={styles.wrap}>{pill('Check again', () => void checkTemplate(m))}</View>
                </>
              ) : m.status === 'approved' ? (
                <>
                  <Text variant="caption" tone="success" weight="700">✓ Approved by WhatsApp</Text>
                  <View style={styles.wrap}>{pill('Use it in my bot', () => applyTemplate(m), true)}</View>
                </>
              ) : (
                <>
                  <Text variant="caption" tone="danger" weight="700">Rejected by WhatsApp</Text>
                  <Text variant="caption" tone="muted">Open Templates to see why, or ask me to write it differently.</Text>
                  <View style={styles.wrap}>{pill('Write it differently', () => void writeTemplate(`${d.body}. WhatsApp rejected this, write a safer version.`, m.need))}</View>
                </>
              )}
          </>;
        }
        case 'need_number':
          return <>
            <Text variant="body">In Test mode the bot answers only your test numbers. What’s your WhatsApp number?</Text>
            <View style={styles.row}>
              <TextInput value={num} onChangeText={setNum} keyboardType="phone-pad" placeholder="e.g. 98765 43210" placeholderTextColor={colors.textFaint} accessibilityLabel="Your WhatsApp number" style={[styles.numInput, { borderColor: colors.border, color: colors.text, backgroundColor: colors.surface }]} />
              <Button size="sm" title="Use this number" disabled={!!busy || !num.trim()} onPress={() => {
                const n = testNumberOf(num);
                if (!n) { add({ id: mid(), from: 'ai', kind: 'text', text: 'That number doesn’t look right. Type your 10-digit mobile number, or the full number with country code.', tone: 'danger' }); return; }
                setNum(''); void publishTest(n);
              }} />
            </View>
          </>;
      }
    })();
    return (
      <View key={m.id} style={[styles.ai, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>{inner}</View>
    );
  };

  const empty = !msgs.length;
  const waiting = !editing && msgs.some((m) => m.from === 'ai' && m.kind === 'plan' && m.state === 'open');
  return (
    <View style={{ flex: 1, gap: 8 }}>
      <ScrollView ref={scroll} style={{ flex: 1 }} contentContainerStyle={{ gap: 10, paddingBottom: 8 }} keyboardShouldPersistTaps="handled">
        {empty ? (
          <View style={[styles.ai, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
            {editing ? (
              <>
                <Text variant="body">Tell me what to change, in your own words and any language. For example:</Text>
                <View style={styles.wrap}>
                  {['Make the welcome message shorter', 'Add a Hindi option', 'After booking, send the details to my Google Sheet', 'Outside business hours, say we are closed'].map((x) => pill(x, () => setText(x)))}
                </View>
                  </>
            ) : (
              <>
                <Text variant="body">Hi! Tell me about your business and what the bot should do, in your own words and any language. I may ask 2–3 quick questions, then I’ll show you the plan step by step. I build the bot only after you approve it.</Text>
                <View style={styles.wrap}>
                  {[
                    'I run a salon. I want customers to book a haircut or spa and get a reminder.',
                    'I run coaching classes. Collect name, class and city from new leads and alert my team.',
                    'Mera dental clinic hai. Appointment book karna hai aur price list dikhani hai.',
                  ].map((x) => pill(x.length > 46 ? x.slice(0, 44) + '…' : x, () => setText(x)))}
                </View>
              </>
            )}
          </View>
        ) : msgs.map(bubble)}
        {busy ? <Working label={busy} /> : null}
      </ScrollView>
      {actions}
      {!editing && !empty && !busy ? (
        <Pressable onPress={() => { setEditSteps(null); setMsgs(() => []); }} accessibilityRole="button" style={{ alignSelf: 'flex-start' }}>
          <Text variant="micro" weight="700" tone="primary">Start over with a new description</Text>
        </Pressable>
      ) : null}
      <View style={[styles.inputRow, { borderColor: colors.border, backgroundColor: colors.surface }]}>
        <TextInput
          value={text}
          onChangeText={setText}
          multiline
          editable={!busy}
          placeholder={editing ? 'Tell me what to change…' : waiting ? 'Type what to change in the plan, or say “approve”…' : 'Describe your business and what the bot should do…'}
          placeholderTextColor={colors.textFaint}
          accessibilityLabel={editing ? 'Tell the AI what to change' : 'Describe your bot'}
          onKeyPress={(e) => {
            const ne = e.nativeEvent as { key: string; shiftKey?: boolean };
            if (Platform.OS === 'web' && ne.key === 'Enter' && !ne.shiftKey) { (e as unknown as { preventDefault?: () => void }).preventDefault?.(); send(); }
          }}
          style={[styles.input, { color: colors.text }]}
        />
        <Pressable onPress={() => send()} disabled={!!busy || !text.trim()} accessibilityRole="button" accessibilityLabel="Send" style={[styles.sendBtn, { backgroundColor: colors.primary, opacity: busy || !text.trim() ? 0.5 : 1 }]}>
          <Send size={17} color={colors.onPrimary} />
        </Pressable>
      </View>
      <Text variant="micro" tone="faint" center>{editing ? 'Changes go to the draft. Nothing goes live until you publish.' : 'Nothing is built until you approve the plan. The new bot starts switched off.'}</Text>
    </View>
  );
}

/** The bot's steps in order, in plain words (read-only). Tapping one starts a change request in the chat. */
function StepList({ flow, onAsk }: { flow: Flow; onAsk: (label: string) => void }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const rows = stepsInOrder(flow);
  if (!rows.length) return null;
  return (
    <View style={{ gap: 4 }}>
      <Pressable onPress={() => setOpen((o) => !o)} accessibilityRole="button"><Text variant="caption" weight="700" tone="primary">{open ? 'Hide the steps' : `See all ${rows.length} steps`}</Text></Pressable>
      {open ? rows.map((r, i) => (
        <View key={r.id} style={[styles.card, { borderColor: colors.border, backgroundColor: colors.surface }]}>
          <View style={styles.row}>
            <Text variant="caption" weight="700" style={{ flex: 1 }}>{`${i + 1}. ${r.label}`}</Text>
            {r.ai ? <View style={[styles.done, { borderColor: colors.primary + '55', backgroundColor: colors.primarySoft }]}><Text variant="micro" weight="700" tone="primary">AI</Text></View> : null}
          </View>
          <Text variant="micro" tone="muted">{r.kind}</Text>
          <Pressable onPress={() => onAsk(r.label)} accessibilityRole="button"><Text variant="micro" weight="700" tone="primary">Ask in chat to change this</Text></Pressable>
        </View>
      )) : null}
    </View>
  );
}

/** The chat as a side panel inside a bot ("Ask AI to change it"). */
export function BuildChatPanel({ open, onClose, ...p }: Props & { open: boolean; onClose: () => void }) {
  const { colors } = useTheme();
  const desktop = useDesktop();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={[styles.overlay, { backgroundColor: colors.overlay, alignItems: desktop ? 'flex-end' : 'stretch' }]}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={[styles.panel, { backgroundColor: colors.background, borderColor: colors.border, width: desktop ? 460 : '100%', paddingTop: 14 + (desktop ? 0 : insets.top), paddingBottom: 14 + (desktop ? 0 : insets.bottom) }]}>
          <View style={styles.row}>
            <Sparkles size={18} color={colors.primary} />
            <Text variant="h3" style={{ flex: 1 }}>Build with AI</Text>
            {p.statusNote ? (
              <View style={[styles.statusPill, { backgroundColor: (STATUS_TONE[p.statusNote] ?? colors.textMuted) + '22' }]}>
                <Text variant="micro" weight="700" style={{ color: STATUS_TONE[p.statusNote] ?? colors.textMuted }}>{p.statusNote}</Text>
              </View>
            ) : null}
            {p.status ? (
              <View style={[styles.statusPill, { backgroundColor: (STATUS_TONE[p.status] ?? colors.textMuted) + '22' }]}>
                <Text variant="micro" weight="700" style={{ color: STATUS_TONE[p.status] ?? colors.textMuted }}>{p.status}</Text>
              </View>
            ) : null}
            <Pressable onPress={onClose} hitSlop={8} accessibilityLabel="Close"><X size={18} color={colors.textMuted} /></Pressable>
          </View>
          <BuildChat {...p} />
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const STATUS_TONE: Record<string, string> = { Off: '#64748B', Test: '#B7791F', Live: '#16A34A', 'Changes not live yet': '#B7791F', 'Needs attention': '#DC2626' };

/** The top-bar button that opens the chat inside a bot. */
export function AskAiButton({ onPress, short }: { onPress: () => void; short?: boolean }) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel="Ask AI to change it" {...hoverTitle('Ask AI to change this bot')} style={[styles.askBtn, { borderColor: colors.primary, backgroundColor: colors.primarySoft }]}>
      <MessageCircle size={15} color={colors.primary} />
      <Text variant="caption" weight="700" tone="primary">{short ? 'Ask AI' : 'Ask AI to change it'}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  me: { alignSelf: 'flex-end', maxWidth: '85%', borderRadius: 14, borderBottomRightRadius: 4, paddingHorizontal: 12, paddingVertical: 8 },
  ai: { alignSelf: 'flex-start', maxWidth: '96%', borderRadius: 14, borderBottomLeftRadius: 4, borderWidth: 1, padding: 12, gap: 8 },
  done: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  card: { borderWidth: 1, borderRadius: 10, padding: 8, gap: 4 },
  wa: { borderRadius: 10, padding: 10, gap: 6, maxWidth: 320 },
  waBtn: { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: '#cfd8cf', paddingTop: 6, alignItems: 'center' },
  inputRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, borderWidth: 1, borderRadius: 14, padding: 6 },
  input: { flex: 1, minHeight: 40, maxHeight: 140, paddingHorizontal: 8, paddingVertical: 8, fontSize: 15, textAlignVertical: 'top' },
  sendBtn: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  stepInput: { flex: 1, borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, fontSize: 14, minHeight: 38, textAlignVertical: 'top' },
  numInput: { flex: 1, borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, fontSize: 15 },
  overlay: { flex: 1 },
  panel: { flex: 1, borderLeftWidth: 1, padding: 14, gap: 10 },
  statusPill: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 3 },
  askBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
});
