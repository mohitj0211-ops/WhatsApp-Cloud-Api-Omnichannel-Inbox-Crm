/**
 * Make a bot (or change one) by describing it in plain words. The server turns the description
 * into a draft; nothing is published or switched on here.
 */
import { AlertTriangle, Check, Sparkles, Wand2, X } from 'lucide-react-native';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Modal, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Button, Text } from '@/components/ui';
import { useFields, useTags, useTeam, useTemplates } from '@/hooks/queries';
import { createBot, GenError, generateBot, googleStatus, saveBot, type Flow, type GenChanges, type GenConnect, type GenContext, type GenResult } from '@/services/bots';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';
import { ConnectDrawer, ConnectNotice } from './ConnectDrawer';
import { useCalendly } from './ActionsExtra';
import { agentKeys, listAgents } from '@/services/agents';
import { formKeys, formsEnabled, listForms } from '@/services/forms';

/** Optional "use this AI agent / this form" chips on the Build-with-AI screen. The picked ids are sent
 *  with the description so the generated bot wires in exactly those. */
function UsePickers({ channelId, agent, form, onAgent, onForm, disabled }: { channelId: string; agent: string; form: string; onAgent: (id: string) => void; onForm: (id: string) => void; disabled?: boolean }) {
  const { colors } = useTheme();
  const aq = useQuery({ queryKey: agentKeys.list(channelId), queryFn: () => listAgents(channelId), staleTime: 30000 });
  const fq = useQuery({ queryKey: formKeys.list(channelId), queryFn: () => listForms(channelId), enabled: formsEnabled(), staleTime: 30000 });
  const agents = aq.data?.agents ?? [];
  const forms = fq.data ?? [];
  const chip = (on: boolean) => [styles.chip, { borderColor: on ? colors.primary : colors.border, backgroundColor: on ? colors.primarySoft : colors.surface }];
  if (!agents.length && !forms.length) return null;
  return (
    <View style={{ gap: 8 }}>
      {agents.length ? (
        <View style={{ gap: 4 }}>
          <Text variant="caption" weight="700" tone="muted">Use this AI agent (optional)</Text>
          <View style={styles.wrap}>
            {agents.map((g) => (
              <Pressable key={g.id} disabled={disabled} onPress={() => onAgent(agent === g.id ? '' : g.id)} style={chip(agent === g.id)}>
                <Text variant="caption" weight="600">{g.name}{g.mode === 'off' ? ' (Off)' : ''}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}
      {forms.length ? (
        <View style={{ gap: 4 }}>
          <Text variant="caption" weight="700" tone="muted">Use this WhatsApp form (optional)</Text>
          <View style={styles.wrap}>
            {forms.map((f) => (
              <Pressable key={f.id} disabled={disabled} onPress={() => onForm(form === f.id ? '' : f.id)} style={chip(form === f.id)}>
                <Text variant="caption" weight="600">{f.name || 'Untitled'}</Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
}

export const PROMPT_EXAMPLES: [string, string][] = [
  ['🦷 Dental clinic', 'Welcome menu for my dental clinic: when someone says hi, greet them and show Book appointment, Prices and Talk to doctor. Booking asks their name and preferred date and tags them Appointment. Prices shows our treatment list. Talk to doctor hands over to the team.'],
  ['🎓 Course leads', 'Collect name, city and which course they are interested in (Basic, Pro, Masterclass). Save them in the CRM, tag Pro and Masterclass leads as Hot lead, alert the team, then hand over to the team.'],
  ['🛍️ Order updates', 'When my shop sends a paid order, thank the customer with their order number and items. When an order is shipped, send the tracking link. If a cart is left for 1 hour, remind them with the link to finish the order.'],
  ['🕘 After hours', 'If someone writes outside business hours (Mon–Sat 10 am to 7 pm), tell them we are closed and will reply when we open, ask what they need, and alert the team in the morning.'],
  ['🇮🇳 Hinglish', 'Koi bhi "price" ya "fees" likhe to course list dikhao (Basic, Pro). Pro choose kare to Hot lead tag lagao aur team ko alert bhejo. Phir unka naam aur city poochho.'],
];

/** What the server needs to know about this account to make a bot that fits it. */
export function useGenContext(): GenContext {
  const { channelId } = useWhatsAppConfig();
  const tpl = useTemplates(channelId, 'approved');
  const fields = useFields();
  const tags = useTags();
  const team = useTeam();
  return useMemo(() => ({
    templates: (tpl.data ?? []).slice(0, 60).map((t) => {
      const comps = (t.components ?? []) as { type?: string; text?: string }[];
      return { name: t.name, language: t.language, preview: comps.find((c) => c.type === 'BODY')?.text?.slice(0, 300) };
    }),
    fields: ((fields.data ?? []) as { name?: string; key?: string; label?: string }[]).map((f) => f.key || f.name || f.label || '').filter(Boolean).slice(0, 100),
    tags: ((tags.data ?? []) as { name?: string }[]).map((t) => t.name ?? '').filter(Boolean).slice(0, 100),
    team: (team.data ?? []).filter((m) => m.userId && m.name).slice(0, 30).map((m) => ({ userId: m.userId, name: m.name, email: m.email })),
  }), [tpl.data, fields.data, tags.data, team.data]);
}

/** Notes from the description that the builder shows once, when the new bot opens. */
type Pending = { summary: string; notes: string[]; warnings: string[]; todo?: string[]; cannot?: string[]; connect?: GenConnect[] };
const pendingNotes = new Map<string, Pending>();
export const takeGenNotes = (botId: string) => { const p = pendingNotes.get(botId); pendingNotes.delete(botId); return p ?? null; };

const WAITING = ['Reading your description…', 'Planning the steps…', 'Writing the messages…', 'Connecting the paths…', 'Checking everything works…'];
export function Working({ label }: { label?: string }) {
  const { colors } = useTheme();
  const [i, setI] = useState(0);
  useEffect(() => { const t = setInterval(() => setI((x) => Math.min(x + 1, WAITING.length - 1)), 4500); return () => clearInterval(t); }, []);
  return (
    <View style={[styles.working, { backgroundColor: colors.primarySoft }]}>
      <ActivityIndicator color={colors.primary} />
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong" tone="primary">{label ?? 'Building your bot…'}</Text>
        <Text variant="caption" tone="muted">{WAITING[i]} This can take up to a minute.</Text>
      </View>
    </View>
  );
}

export function NoAi() {
  return <ConnectNotice app="ai" text="Connect your AI key once to make and change bots from a description. Then tap the button again." />;
}

/** "Describe your bot": the first option in New bot. Creates the bot (switched off) and opens it. */
export function DescribeBot({ channelId, name, testNumbers, onCreated }: { channelId: string; name: string; testNumbers: string[]; onCreated: (id: string) => void }) {
  const { colors } = useTheme();
  const ctx = useGenContext();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<GenError | null>(null);
  const [useAgent, setUseAgent] = useState('');
  const [useForm, setUseForm] = useState('');
  const create = async () => {
    if (text.trim().length < 10) { setErr(new GenError('short', 'Tell us a little more: who it is for and what it should do.')); return; }
    setBusy(true); setErr(null);
    try {
      const r = await generateBot(channelId, text.trim(), { ...ctx, ...(useAgent ? { useAgent } : {}), ...(useForm ? { useForm } : {}) });
      const b = await createBot(channelId, { name: name.trim() || r.bot.name || 'New bot', draft: { start: null, steps: {} }, triggers: { keywords: [], fallback: false, fallbackEvery: 0, anyMessage: false }, testNumbers });
      await saveBot(channelId, b.id, { draft: r.bot.draft });
      pendingNotes.set(b.id, { summary: r.summary, notes: r.notes ?? [], warnings: r.warnings ?? [], todo: r.todo, cannot: r.cannot, connect: r.connect });
      setText('');
      onCreated(b.id);
    } catch (e) {
      setErr(e instanceof GenError ? e : new GenError('failed', (e as Error).message));
    } finally { setBusy(false); }
  };
  return (
    <View style={{ gap: 10 }}>
      <TextInput value={text} onChangeText={setText} multiline editable={!busy} placeholder="Describe what the bot should do, in your own words. For example: when someone says hi, show my menu, ask their name and city, and alert my team about new leads." placeholderTextColor={colors.textFaint} accessibilityLabel="Describe your bot" style={[styles.big, { borderColor: colors.border, color: colors.text, backgroundColor: colors.surface }]} />
      <Text variant="caption" weight="700" tone="muted">Try one of these</Text>
      <View style={styles.wrap}>
        {PROMPT_EXAMPLES.map(([l, p]) => (
          <Pressable key={l} disabled={busy} onPress={() => setText(p)} style={[styles.chip, { borderColor: colors.border, backgroundColor: colors.surface }]}>
            <Text variant="caption" weight="600">{l}</Text>
          </Pressable>
        ))}
      </View>
      <UsePickers channelId={channelId} agent={useAgent} form={useForm} onAgent={setUseAgent} onForm={setUseForm} disabled={busy} />
      {busy ? <Working /> : null}
      {err ? (err.code === 'no_ai' ? <NoAi /> : <Text variant="caption" tone="danger">{err.message}</Text>) : null}
      {err?.cannot?.length ? <CannotList items={err.cannot} /> : null}
      <Text variant="micro" tone="muted">The new bot starts switched off. You check it in the builder, try it in the preview, then switch it on.</Text>
      <Button title={busy ? 'Building your bot…' : 'Create my bot'} icon={busy ? undefined : <Sparkles size={16} color={colors.onPrimary} />} disabled={busy || !text.trim()} onPress={() => void create()} />
    </View>
  );
}

const LINK_APP: Record<string, string> = { pabbly: 'Pabbly', zapier: 'Zapier', make: 'Make' };
/** Is this connection job done in the current draft? */
function connectDone(c: GenConnect, flow: Flow | undefined, calendlyOn = false): boolean {
  const st = flow?.steps?.[c.step] as { items?: { kind: string; spreadsheetId?: string; url?: string; to?: string; template?: { name?: string } | null; useText?: boolean; eventType?: string }[] } | undefined;
  const items = st?.items ?? [];
  if (c.kind === 'template') return items.some((a) => a.kind === 'wa_send' && (!!a.template?.name || !!a.useText));
  if (c.kind === 'calendly') return calendlyOn;
  if (c.kind === 'calendly_event') return items.some((a) => a.kind === 'calendly_link' && !!a.eventType);
  if (c.kind === 'google' || c.kind === 'sheet') return items.some((a) => a.kind === 'sheets' && !!a.spreadsheetId);
  if (c.kind === 'email') return false;
  return items.some((a) => a.kind === 'webhook' && /^https:\/\/\S+/.test(a.url ?? ''));
}
/** One-tap buttons for “connect another app” jobs: each opens the step that needs it, and shows ✓ once done. */
export function ConnectButtons({ items, flow, onOpen }: { items: GenConnect[]; flow?: Flow; onOpen: (stepId: string) => void }) {
  const { colors } = useTheme();
  const { channelId } = useWhatsAppConfig();
  const needGoogle = items.some((c) => c.kind === 'google' || c.kind === 'sheet');
  const g = useQuery({ queryKey: ['bots', 'google', channelId], queryFn: () => googleStatus(channelId!), enabled: !!channelId && needGoogle });
  const cal = useCalendly();
  const [calOpen, setCalOpen] = useState(false);
  const shown = items.filter((c, i) => items.findIndex((x) => x.step === c.step && x.kind === c.kind) === i).slice(0, 8);
  if (!shown.length) return null;
  return (
    <View style={{ gap: 6 }}>
      <Text variant="caption" weight="700">Connect your apps:</Text>
      {shown.map((c) => {
        const done = connectDone(c, flow, !!cal.data?.connected);
        const title = c.kind === 'template' ? 'Pick a template' : c.kind === 'calendly' ? 'Connect Calendly' : c.kind === 'calendly_event' ? 'Pick the Calendly event' : c.kind === 'google' || c.kind === 'sheet' ? (g.data && !g.data.connected ? 'Connect Google' : 'Pick or create the sheet') : LINK_APP[c.kind] ? `Paste ${LINK_APP[c.kind]} link` : c.kind === 'email' ? 'Set up email' : 'Paste the app link';
        return (
          <Pressable key={c.kind + c.step} onPress={() => (c.kind === 'calendly' && !done ? setCalOpen(true) : onOpen(c.step))} accessibilityRole="button" style={[styles.connect, { borderColor: done ? colors.success + '66' : colors.primary, backgroundColor: done ? colors.successSoft : colors.primarySoft }]}>
            {done ? <Check size={15} color={colors.success} /> : null}
            <View style={{ flex: 1 }}>
              <Text variant="caption" weight="700" tone={done ? undefined : 'primary'}>{done ? `${title} · done` : title}</Text>
              <Text variant="micro" tone="muted" numberOfLines={2}>{c.text}</Text>
            </View>
          </Pressable>
        );
      })}
      <ConnectDrawer open={calOpen} onClose={() => setCalOpen(false)} initial="calendly" />
    </View>
  );
}

/** Banner in the builder after a bot was made from a description. */
export function GenNotesBanner({ notes, onClose, flow, onOpenStep }: { notes: Pending; onClose: () => void; flow?: Flow; onOpenStep?: (stepId: string) => void }) {
  const { colors } = useTheme();
  // Owner jobs first (fill in, pick, connect); the model's own tips after. Technical clean-up notes stay hidden.
  // Jobs that have a button below aren't repeated as text.
  const asButtons = onOpenStep ? new Set((notes.connect ?? []).map((c) => c.text)) : new Set<string>();
  const items = (notes.todo ? [...notes.todo, ...notes.notes] : [...notes.notes, ...notes.warnings]).filter((x) => !asButtons.has(x));
  return (
    <View style={[styles.banner, { backgroundColor: colors.warning + '14', borderColor: colors.warning + '55' }]}>
      <View style={{ flex: 1, gap: 4 }}>
        <Text variant="bodyStrong">Your bot is ready to check</Text>
        {notes.summary ? <Text variant="caption">{notes.summary}</Text> : null}
        {items.length ? (
          <>
            <Text variant="caption" weight="700">Check these before publishing:</Text>
            {items.slice(0, 10).map((n, i) => <Text key={i} variant="caption">{`• ${n}`}</Text>)}
          </>
        ) : !asButtons.size ? <Text variant="caption">Nothing to fill in: try it in the preview, then publish.</Text> : null}
        {onOpenStep && notes.connect?.length ? <ConnectButtons items={notes.connect} flow={flow} onOpen={onOpenStep} /> : null}
        {notes.cannot?.length ? <CannotList items={notes.cannot} /> : null}
        <Text variant="micro" tone="muted">Fill in anything marked “fill in”, try it in the preview, then publish. It stays off until you switch it on.</Text>
      </View>
      <Pressable onPress={onClose} hitSlop={8} accessibilityLabel="Close"><X size={16} color={colors.textMuted} /></Pressable>
    </View>
  );
}

/** "Change with a prompt": asks for a change, shows what will change, applies it as one undoable edit. */
export function ChangeWithPrompt({ open, botId, flow, onApply, onClose, onOpenStep }: { open: boolean; botId: string; flow: Flow; onApply: (draft: Flow) => void; onClose: () => void; /** Opens a step's editor (used by the “connect your apps” buttons, after applying). */ onOpenStep?: (stepId: string) => void }) {
  const { colors } = useTheme();
  const { channelId } = useWhatsAppConfig();
  const ctx = useGenContext();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<GenError | null>(null);
  const [res, setRes] = useState<GenResult | null>(null);
  const base = useRef<Flow | null>(null);
  const reset = () => { setRes(null); setErr(null); setBusy(false); };
  const close = () => { reset(); onClose(); };
  const run = async () => {
    if (!channelId || text.trim().length < 4) return;
    setBusy(true); setErr(null); setRes(null);
    base.current = flow;
    try { setRes(await generateBot(channelId, text.trim(), ctx, botId)); }
    catch (e) { setErr(e instanceof GenError ? e : new GenError('failed', (e as Error).message)); }
    finally { setBusy(false); }
  };
  const apply = () => {
    if (!res) return;
    // Keep what the builder knows (positions, notes) for steps that survive.
    const pos = Object.fromEntries(Object.entries(flow.pos ?? {}).filter(([k]) => res.bot.draft.steps[k]));
    onApply({ ...res.bot.draft, pos: { ...pos, ...(res.bot.draft.pos ?? {}) } });
    setText('');
    close();
  };
  const ch: GenChanges | undefined = res?.changes;
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
      <Pressable style={[styles.overlay, { backgroundColor: colors.overlay }]} onPress={busy ? undefined : close}>
        <Pressable onPress={() => {}} style={[styles.box, { backgroundColor: colors.background, borderColor: colors.border }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Wand2 size={18} color={colors.primary} />
            <Text variant="h3" style={{ flex: 1 }}>Change with a prompt</Text>
            <Pressable onPress={close} hitSlop={8} accessibilityLabel="Close"><X size={18} color={colors.textMuted} /></Pressable>
          </View>
          <ScrollView style={{ maxHeight: 520 }} contentContainerStyle={{ gap: 10 }}>
            {!res ? (
              <>
                <TextInput value={text} onChangeText={setText} multiline editable={!busy} autoFocus placeholder="What should change? e.g. “Add a Prices option to the menu that shows our fee list” or “Ask for their email before handing over”." placeholderTextColor={colors.textFaint} style={[styles.big, { minHeight: 110, borderColor: colors.border, color: colors.text, backgroundColor: colors.surface }]} />
                <View style={styles.wrap}>
                  {['Add a Talk to team button to the first message', 'Also ask for their email and save it', 'Reply in Hindi too', 'Outside business hours, say we are closed'].map((p) => (
                    <Pressable key={p} disabled={busy} onPress={() => setText(p)} style={[styles.chip, { borderColor: colors.border, backgroundColor: colors.surface }]}><Text variant="caption">{p}</Text></Pressable>
                  ))}
                </View>
                {busy ? <Working label="Making the change…" /> : null}
                {err ? (err.code === 'no_ai' ? <NoAi /> : <Text variant="caption" tone="danger">{err.message}</Text>) : null}
                <Button title={busy ? 'Working…' : 'Show me the change'} disabled={busy || text.trim().length < 4} onPress={() => void run()} />
              </>
            ) : (
              <>
                <Text variant="bodyStrong">{res.summary || 'Here is what would change'}</Text>
                {ch ? (
                  <View style={{ gap: 4 }}>
                    {ch.added.length ? <Text variant="caption">{`➕ New steps: ${ch.added.map((x) => x.label || x.id).join(', ')}`}</Text> : null}
                    {ch.changed.length ? <Text variant="caption">{`✏️ Changed: ${ch.changed.map((x) => x.label || x.id).join(', ')}`}</Text> : null}
                    {ch.removed.length ? <Text variant="caption" tone="danger">{`🗑 Removed: ${ch.removed.map((x) => x.label || x.id).join(', ')}`}</Text> : null}
                    {!ch.added.length && !ch.changed.length && !ch.removed.length ? <Text variant="caption" tone="muted">No steps change (only the start or triggers).</Text> : null}
                  </View>
                ) : null}
                {(() => { const btn = onOpenStep ? new Set((res.connect ?? []).map((c) => c.text)) : new Set<string>(); const list = (res.todo ? [...res.todo, ...(res.notes ?? [])] : [...(res.notes ?? []), ...(res.warnings ?? [])]).filter((x) => !btn.has(x)); return list.length ? (
                  <View style={[styles.banner, { backgroundColor: colors.warning + '14', borderColor: colors.warning + '55' }]}>
                    <AlertTriangle size={15} color={colors.warning} />
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text variant="caption" weight="700">Check these before publishing:</Text>
                      {list.slice(0, 10).map((n, i) => <Text key={i} variant="caption">{`• ${n}`}</Text>)}
                    </View>
                  </View>
                ) : null; })()}
                {onOpenStep && res.connect?.length ? <ConnectButtons items={res.connect} flow={res.bot.draft} onOpen={(sid) => { apply(); onOpenStep(sid); }} /> : null}
                {onOpenStep && res.connect?.length ? <Text variant="micro" tone="muted">Tapping one applies the change and opens that step.</Text> : null}
                {res.cannot?.length ? <CannotList items={res.cannot} /> : null}
                <Text variant="micro" tone="muted">Apply changes the draft only. You can undo it with Undo, and nothing goes live until you publish.</Text>
                <View style={[styles.wrap, { justifyContent: 'flex-end' }]}>
                  <Button variant="ghost" title="Discard" onPress={() => { setRes(null); }} />
                  <Button title="Apply" onPress={apply} />
                </View>
              </>
            )}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/** What the description asked for that bots can't do yet, said honestly. */
export function CannotList({ items }: { items: string[] }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.banner, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="caption" weight="700">{"This bot can't do these yet:"}</Text>
        {items.slice(0, 8).map((n, i) => <Text key={i} variant="caption" tone="muted">{`• ${n}`}</Text>)}
        <Text variant="micro" tone="faint">We’ve noted them so we can add them in a future update.</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  big: { borderWidth: 1, borderRadius: 12, padding: 12, minHeight: 140, textAlignVertical: 'top', fontSize: 15 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
  working: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 12, padding: 12 },
  banner: { flexDirection: 'row', gap: 10, borderWidth: 1, borderRadius: 12, padding: 12, alignItems: 'flex-start' },
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16 },
  connect: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 10, padding: 10 },
  box: { width: '100%', maxWidth: 560, borderRadius: 16, borderWidth: 1, padding: 16, gap: 12 },
});
