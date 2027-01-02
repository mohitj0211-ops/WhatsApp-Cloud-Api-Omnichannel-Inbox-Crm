/**
 * One bot conversation, step by step (like Pabbly's task history): each step's
 * status, what went in and what came out, the error in plain words, and
 * Re-run (from the failed step, or the whole conversation) / Stop.
 */
import * as Clipboard from 'expo-clipboard';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, CircleSlash, Clock, Copy, Hand, Loader, MousePointerClick, RotateCcw, Search, Square, X, XCircle } from 'lucide-react-native';
import { useMemo, useState, type ReactNode } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Text } from '@/components/ui';
import { confirmAction, showAlert } from '@/lib/dialog';
import { toast } from '@/lib/toast';
import { countOf, formatWhen, showPhone } from '@/lib/display';
import { STEP_META, actionSummary } from '@/lib/botFlow';
import { getRun, rerunRun, resumeBots, runKeys, stopRun, type ActionItem, type RunError, type RunStatus, type RunStep } from '@/services/bots';
import { useTheme } from '@/theme/ThemeProvider';
import { STEP_ICON } from './Canvas';
import { TRIGGER_DEF } from './catalog';

/** The status to show for a run: a message WhatsApp dropped after sending makes it "Failed after send". */
export function runStatusOf(r: { status: RunStatus | string; late?: boolean; lateFailure?: boolean; label?: string | null }): { label: string; tone: 'success' | 'danger' | 'warning' | 'muted' | 'primary' } {
  if (r.late || r.lateFailure) return { label: 'Had a problem', tone: 'danger' };
  return RUN_STATUS[r.status as RunStatus] ?? { label: String(r.status), tone: 'muted' };
}
export const RUN_STATUS: Record<RunStatus, { label: string; tone: 'success' | 'danger' | 'warning' | 'muted' | 'primary' }> = {
  success: { label: 'Finished well', tone: 'success' },
  handed_over: { label: 'Handed to a human', tone: 'success' },
  partial: { label: 'Had a problem', tone: 'warning' },
  failed: { label: 'Had a problem', tone: 'danger' },
  waiting: { label: 'In progress', tone: 'primary' },
  running: { label: 'In progress', tone: 'primary' },
  retrying: { label: 'In progress', tone: 'warning' },
  no_reply: { label: 'No reply', tone: 'muted' },
  stopped: { label: 'Stopped or no reply', tone: 'muted' },
};
export const TRIGGER_LABEL: Record<string, string> = {
  keyword: 'Keyword', tap: 'Button tap', default: 'Default reply', any: 'Any message', rerun: 'Re-run', resume: 'Continued',
  tag_added: 'Tag added', tag_removed: 'Tag removed', field_changed: 'Field changed', agent_assigned: 'Chat assigned',
  chat_closed: 'Chat closed', chat_opened: 'Chat opened', date_based: 'Date reached', schedule: 'Schedule', sheet_row: 'New sheet row',
  webhook: 'Another app', template_delivered: 'Broadcast delivery', template_button: 'Broadcast button', ctwa: 'Ad click',
};
/** The trigger in plain words, e.g. "Tag added: test 2" (never "tag_added: tag_added: test 2"). */
export function triggerText(t: { kind: string; x?: string }): string {
  const label = TRIGGER_LABEL[t.kind] ?? TRIGGER_DEF[t.kind]?.label ?? t.kind.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
  let x = (t.x ?? '').trim();
  if (/^\([a-z_ ]+\)$/i.test(x)) x = ''; // "(schedule)", "(webhook)": a placeholder, not a detail
  // The engine sometimes repeats the kind at the start of the detail ("tag_added: test 2").
  while (x.toLowerCase().startsWith(`${t.kind.toLowerCase()}:`)) x = x.slice(t.kind.length + 1).trim();
  if (x.toLowerCase().startsWith(`${label.toLowerCase()}:`)) x = x.slice(label.length + 1).trim();
  return x ? `${label}: ${x}` : label;
}

export function useToneColor() {
  const { colors } = useTheme();
  return (t: string) => (t === 'success' ? colors.success : t === 'danger' ? colors.danger : t === 'warning' ? colors.warning : t === 'primary' ? colors.primary : colors.textMuted);
}
export const when = (ms: number) => formatWhen(ms);
/** Server wording for a failed save, in the owner's words. */
export const plainError = (s: string) => s.replace(/The CRM refused it/gi, 'Could not save to the contact').replace(/super fields/gi, 'contact fields');

export function RunPanel({ channelId, runId, onClose, onOpenRun }: { channelId: string; runId: string; onClose: () => void; onOpenRun: (id: string) => void }) {
  const { colors } = useTheme();
  const tone = useToneColor();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: runKeys.one(channelId, runId), queryFn: () => getRun(channelId, runId), refetchInterval: (d) => (d.state.data && ['waiting', 'running', 'retrying'].includes(d.state.data.run.status) ? 5000 : false) });
  const [menu, setMenu] = useState(false);
  const [busy, setBusy] = useState(false);
  const r = q.data?.run;
  const failedStep = r?.steps.find((s) => s.status === 'failed');
  const live = r && ['waiting', 'running', 'retrying'].includes(r.status);

  const refresh = () => { void qc.invalidateQueries({ queryKey: ['botruns', channelId] }); };
  const rerun = async (from: 'failed' | 'start') => {
    setMenu(false);
    if (!r) return;
    const ok = await confirmAction({
      title: from === 'failed' ? 'Send again from the failed step?' : 'Run the whole conversation again?',
      message: `This will message ${showPhone(r.n)}${r.name ? ` (${r.name})` : ''} again on WhatsApp, for real, using the bot's current published version. Only do this if the customer is still waiting for an answer.`,
      confirmText: `Yes, message ${showPhone(r.n)}`,
      cancelText: 'Cancel',
    });
    if (!ok) return;
    setBusy(true);
    try {
      const res = await rerunRun(channelId, runId, from);
      toast(`Re-run ${RUN_STATUS[res.run.status]?.label.toLowerCase() ?? res.run.status}`);
      refresh();
      onOpenRun(res.run.id);
    } catch (e) {
      showAlert('Could not re-run', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const stop = async () => {
    const ok = await confirmAction({ title: 'Stop this conversation?', message: 'Any scheduled retry is cancelled and the bot stops waiting for this contact.', confirmText: 'Stop', cancelText: 'Cancel', destructive: true });
    if (!ok) return;
    try { await stopRun(channelId, runId); refresh(); toast('Stopped'); } catch (e) { showAlert('Could not stop', (e as Error).message); }
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      <View style={[styles.head, { borderBottomColor: colors.border, backgroundColor: colors.surface }]}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
          <View style={{ flex: 1, gap: 3 }}>
            <Text variant="h3" numberOfLines={1}>{r ? `${r.botName} · ${r.name || showPhone(r.n)}` : 'Conversation'}</Text>
            {r ? (
              <>
                <Text variant="micro" tone="muted">
                  Started {when(r.at)} · {showPhone(r.n)} · {triggerText(r.trigger)} · {countOf(r.sent, 'message')} sent
                </Text>
                <Pressable onPress={() => { void Clipboard.setStringAsync(r.id); toast('Reference copied. Share it with support if you need help with this conversation.'); }} accessibilityRole="button" accessibilityLabel="Copy a reference for support" style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                  <Copy size={11} color={colors.textFaint} />
                  <Text variant="micro" tone="faint">Copy a reference for support</Text>
                </Pressable>
              </>
            ) : null}
          </View>
          <Pressable onPress={onClose} hitSlop={8} accessibilityRole="button" accessibilityLabel="Close"><X size={20} color={colors.textMuted} /></Pressable>
        </View>
        {r ? (
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <View style={[styles.pill, { backgroundColor: tone(runStatusOf(r).tone) + '22' }]}>
              <Text variant="micro" weight="700" style={{ color: tone(runStatusOf(r).tone) }}>{runStatusOf(r).label}</Text>
            </View>
            <View>
              <Pressable disabled={busy || !q.data?.botExists} onPress={() => setMenu((m) => !m)} accessibilityRole="button" accessibilityLabel="Run again for this customer" style={[styles.btn, { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, opacity: busy || !q.data?.botExists ? 0.5 : 1 }]}>
                <RotateCcw size={14} color={colors.textMuted} />
                <Text variant="caption" weight="700" tone="muted">{busy ? 'Sending…' : 'Run again…'}</Text>
                <ChevronDown size={14} color={colors.textMuted} />
              </Pressable>
              {menu ? (
                <View style={[styles.menu, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                  {failedStep ? <MenuItem label="From the failed step" sub={`Starts again at “${failedStep.name}”`} onPress={() => void rerun('failed')} /> : null}
                  <MenuItem label="Whole conversation" sub="Starts again from the first step" onPress={() => void rerun('start')} />
                </View>
              ) : null}
            </View>
            {r.status === 'handed_over' ? (
              <Pressable onPress={() => { void resumeBots(channelId, r.n).then(() => toast('Done. The bots will answer this contact again.')).catch((e) => showAlert('Could not do that', (e as Error).message)); }} style={[styles.btn, { borderWidth: 1, borderColor: colors.primary }]}>
                <Text variant="caption" weight="700" tone="primary">Let the bot answer again</Text>
              </Pressable>
            ) : null}
            {live ? (
              <Pressable onPress={() => void stop()} style={[styles.btn, { borderWidth: 1, borderColor: colors.danger }]}>
                <Square size={13} color={colors.danger} />
                <Text variant="caption" weight="700" tone="danger">Stop</Text>
              </Pressable>
            ) : null}
            {r.rerunOf ? (
              <Pressable onPress={() => onOpenRun(r.rerunOf!)}>
                <Text variant="micro" tone="primary" weight="600">Re-run of an earlier run →</Text>
              </Pressable>
            ) : null}
            {r.reruns ? <Text variant="micro" tone="muted">Re-run {r.reruns} time{r.reruns === 1 ? '' : 's'}</Text> : null}
          </View>
        ) : null}
      </View>

      {q.isLoading ? <ActivityIndicator style={{ marginTop: 30 }} /> : null}
      {q.error ? <Text tone="danger" style={{ padding: 16 }}>{(q.error as Error).message}</Text> : null}
      {r ? (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 14, gap: 8, paddingBottom: 40 }}>
          {r.retry ? (
            <Banner tone="warning" icon={<Clock size={16} color={colors.warning} />}>
              Automatic retry {r.retry.attempt} of {r.retry.of} of “{r.steps.find((s) => s.sid === r.retry!.sid)?.name ?? 'the failed step'}” is scheduled for {when(r.retry.at)}.
            </Banner>
          ) : null}
          {failedStep && !r.retry ? (
            <Banner tone="danger" icon={<XCircle size={16} color={colors.danger} />}>
              Had a problem at step {failedStep.i} “{failedStep.name}”: {plainError(failedStep.err?.title ?? '')}
              {failedStep.err?.transient ? ' (a temporary problem: a re-run usually works)' : ''}
            </Banner>
          ) : null}
          {(r.late || r.lateFailure) && !failedStep ? (
            <Banner tone="danger" icon={<XCircle size={16} color={colors.danger} />}>
              {r.steps.find((s) => s.err?.late)?.err?.title ?? 'A message was sent, but WhatsApp could not deliver it.'}
            </Banner>
          ) : null}
          {!q.data?.windowOpen && r.status !== 'success' ? (
            <Banner tone="muted" icon={<AlertTriangle size={16} color={colors.textMuted} />}>
              The customer last wrote more than 24 hours ago, so WhatsApp only allows a template now. Re-run is possible after they message again.
            </Banner>
          ) : null}
          {r.note && r.status !== 'failed' ? <Banner tone="muted" icon={<CircleSlash size={16} color={colors.textMuted} />}>{r.note}</Banner> : null}
          {groupTries(r.steps).map((g, i) => (
            <View key={`${g.last.i}-${g.last.at}`} style={{ gap: 8 }}>
              {i ? <View style={[styles.arrow, { backgroundColor: colors.borderStrong }]} /> : null}
              <StepRow step={g.last} tries={g.tries} of={r.retry?.sid === g.last.sid ? r.retry.of + 1 : undefined} />
            </View>
          ))}
          {!r.steps.length ? <Text tone="muted">No steps ran.</Text> : null}
        </ScrollView>
      ) : null}
    </View>
  );
}

/**
 * Automatic retries add the same step again. Show them as one card ("Try 2 of 3")
 * with the earlier failed tries tucked inside, instead of two cards with the same name.
 */
export function groupTries(steps: RunStep[]): { last: RunStep; tries: RunStep[] }[] {
  const out: { last: RunStep; tries: RunStep[] }[] = [];
  for (const s of steps) {
    // Newer runs keep earlier tries on the same row.
    if (s.attempts?.length) {
      out.push({ last: s, tries: s.attempts.map((a, k) => ({ ...s, status: 'failed' as const, at: a.at, err: a.err ? { code: null, http: null, title: a.err, transient: true } : undefined, attempts: undefined, i: s.i + k / 100 })) });
      continue;
    }
    const g = out[out.length - 1];
    if (g && s.type !== 'tap' && g.last.sid === s.sid && g.last.status === 'failed') {
      g.tries.push(g.last);
      g.last = s;
    } else out.push({ last: s, tries: [] });
  }
  return out;
}

type SentMsg = { id?: string; to?: string; status?: string; at?: number; err?: unknown; error?: unknown; reason?: string; title?: string };
const DELIVERY: Record<string, { label: string; tone: 'success' | 'danger' | 'warning' | 'muted' | 'primary'; hint: string }> = {
  read: { label: 'Read', tone: 'success', hint: 'The customer opened it.' },
  delivered: { label: 'Delivered', tone: 'success', hint: 'It reached the customer’s phone.' },
  sent: { label: 'Sent', tone: 'primary', hint: 'WhatsApp accepted it. Waiting for the phone to confirm.' },
  failed: { label: 'Not delivered', tone: 'danger', hint: 'WhatsApp could not deliver it.' },
};
/** Messages this step sent, with what WhatsApp said about each one. Read defensively: older runs have no list. */
export function sentOf(step: RunStep): SentMsg[] {
  const o = step.out as { sent?: unknown } | null | undefined;
  return Array.isArray(o?.sent) ? (o!.sent as SentMsg[]).filter((m) => m && typeof m === 'object') : [];
}
function reasonOf(m: SentMsg): string {
  const e = (m.err ?? m.error) as { title?: string; detail?: string; message?: string } | string | undefined;
  if (typeof e === 'string') return e;
  return m.reason || m.title || e?.title || e?.detail || e?.message || '';
}
function deliveryOf(m: SentMsg) {
  const st = String(m.status || 'sent').toLowerCase();
  const d = DELIVERY[st] ?? DELIVERY.sent;
  const stale = st === 'sent' && m.at && Date.now() - m.at > 180000;
  return stale ? { ...d, label: 'Not confirmed', tone: 'warning' as const, hint: 'WhatsApp has not confirmed delivery after 3 minutes. The phone may be off, or WhatsApp dropped it.' } : d;
}
/** The worst news across a step's messages, for the badge on the step's card. */
function stepDelivery(step: RunStep) {
  const list = sentOf(step);
  if (!list.length) return null;
  const ds = list.map(deliveryOf);
  return ds.find((d) => d.tone === 'danger') ?? ds.find((d) => d.tone === 'warning') ?? ds.find((d) => d.tone === 'primary') ?? ds[0];
}

function DeliveryList({ step }: { step: RunStep }) {
  const { colors } = useTheme();
  const tone = useToneColor();
  const list = sentOf(step);
  if (!list.length) return null;
  return (
    <View style={[styles.table, { borderColor: colors.border }]}>
      {list.map((m, i) => {
        const d = deliveryOf(m);
        const why = d.tone === 'danger' ? reasonOf(m) : '';
        return (
          <View key={m.id ?? i} style={[styles.tr, { alignItems: 'flex-start', borderTopColor: colors.border, borderTopWidth: i ? StyleSheet.hairlineWidth : 0 }]}>
            <Text variant="micro" tone="muted" style={{ width: '38%' }}>{list.length > 1 ? `Message ${i + 1}` : 'Message'}{m.to ? ` to ${showPhone(String(m.to))}` : ''}</Text>
            <View style={{ flex: 1, gap: 3 }}>
              <View style={[styles.pill, { alignSelf: 'flex-start', paddingVertical: 2, backgroundColor: tone(d.tone) + '22' }]}>
                <Text variant="micro" weight="700" style={{ color: tone(d.tone) }}>{d.label}</Text>
              </View>
              <Text variant="micro" tone="muted">{why ? `${d.hint} Reason: ${why}` : d.hint}</Text>
            </View>
          </View>
        );
      })}
    </View>
  );
}

function StepRow({ step, tries = [], of }: { step: RunStep; tries?: RunStep[]; of?: number }) {
  const { colors } = useTheme();
  const tone = useToneColor();
  const delivery = stepDelivery(step);
  const [showTries, setShowTries] = useState(false);
  const [open, setOpen] = useState(step.status === 'failed');
  const [tab, setTab] = useState<'in' | 'out'>(step.status === 'failed' ? 'out' : 'in');
  const [raw, setRaw] = useState(false);
  const [tech, setTech] = useState(false);
  const [find, setFind] = useState('');
  const Icon = step.type === 'tap' ? MousePointerClick : STEP_ICON[step.type] ?? Hand;
  const color = step.type === 'tap' ? colors.primary : STEP_META[step.type]?.color ?? colors.primary;
  const story = storyOf(step);
  // A question that ended without a usable answer is not a success, even though the bot moved on.
  const unhappy = step.status === 'ok' && /no valid answer|no reply|still missing/i.test(story);
  const status = unhappy ? <AlertTriangle size={18} color={colors.warning} /> : {
    ok: <CheckCircle2 size={18} color={colors.success} />,
    failed: <XCircle size={18} color={colors.danger} />,
    waiting: <Clock size={18} color={colors.primary} />,
    running: <Loader size={18} color={colors.primary} />,
    skipped: <CircleSlash size={18} color={colors.textFaint} />,
  }[step.status];
  const data = tab === 'in' ? step.in : step.out;
  // Messages and their delivery are shown as badges above, so keep them out of the plain table.
  const checks = useMemo(() => actionChecklist(step), [step]);
  // Messages, their delivery and the action checklist are shown above, so keep them out of the plain table.
  const shown = useMemo(() => {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return data;
    const hide = new Set<string>();
    if (tab === 'out' && sentOf(step).length) hide.add('sent');
    if (checks.length) hide.add(tab === 'out' ? 'results' : 'actions');
    const rest: Record<string, unknown> = hide.size ? Object.fromEntries(Object.entries(data as Record<string, unknown>).filter(([k]) => !hide.has(k))) : { ...(data as Record<string, unknown>) };
    // What an action returned beyond "done" (rows written to a sheet, a reply from another app) stays visible, under the action's own words.
    if (tab === 'out' && checks.length && Array.isArray((data as { results?: unknown }).results)) {
      ((data as { results: Record<string, unknown>[] }).results).forEach((r, i) => {
        const extra = Object.fromEntries(Object.entries(r ?? {}).filter(([k]) => !['action', 'ok', 'crm', 'queued', 'item', 'note'].includes(k)));
        if (Object.keys(extra).length) rest[checks[i]?.text ?? `Action ${i + 1}`] = extra;
      });
    }
    return rest;
  }, [tab, data, step, checks]);
  const rows = useMemo(() => flatten(shown).filter(([k, v]) => !find || `${k} ${v}`.toLowerCase().includes(find.toLowerCase())), [shown, find]);
  return (
    <View style={[styles.step, { backgroundColor: colors.surface, borderColor: step.status === 'failed' ? colors.danger + '88' : open ? colors.primary + '66' : colors.border }]}>
      <Pressable onPress={() => setOpen((o) => !o)} style={styles.stepHead}>
        <View style={[styles.icon, { backgroundColor: color + '1A' }]}><Icon size={15} color={color} /></View>
        <View style={{ flex: 1 }}>
          <Text variant="caption" weight="700" numberOfLines={1}>{step.i}. {step.name}</Text>
          <Text variant="micro" tone="muted">{step.type === 'tap' ? 'Button tap' : STEP_META[step.type]?.label} · {new Date(step.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</Text>
          {story ? <Text variant="micro" numberOfLines={open ? undefined : 2} style={{ color: step.status === 'failed' ? colors.danger : unhappy ? colors.warning : colors.text }}>{story}</Text> : null}
        </View>
        {tries.length ? (
          <View style={[styles.fails, { backgroundColor: colors.warningSoft }]}>
            <Text variant="micro" weight="700" tone="warning">Try {tries.length + 1}{of && of > tries.length + 1 ? ` of ${of}` : ''}</Text>
          </View>
        ) : step.fails && step.fails > 1 ? (
          <View style={[styles.fails, { backgroundColor: colors.warningSoft }]}>
            <Text variant="micro" weight="700" tone="warning">{step.fails}×</Text>
          </View>
        ) : null}
        {delivery ? (
          <View style={[styles.fails, { backgroundColor: tone(delivery.tone) + '22' }]}>
            <Text variant="micro" weight="700" style={{ color: tone(delivery.tone) }}>{delivery.label}</Text>
          </View>
        ) : null}
        {status}
        {open ? <ChevronUp size={16} color={colors.textMuted} /> : <ChevronDown size={16} color={colors.textMuted} />}
      </Pressable>
      {open ? (
        <View style={{ paddingHorizontal: 12, paddingBottom: 12, gap: 10 }}>
          {step.err ? <ErrorBox err={step.err} /> : null}
          <DeliveryList step={step} />
          {checks.length ? <ActionChecklist checks={checks} withStatus /> : null}
          <Pressable onPress={() => setTech((x) => !x)} accessibilityRole="button">
            <Text variant="micro" tone="primary" weight="600">{tech ? 'Hide technical details' : 'Show technical details (for support)'}</Text>
          </Pressable>
          {tech ? (<>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }}>
            {(['in', 'out'] as const).map((t) => (
              <Pressable key={t} onPress={() => setTab(t)} style={{ paddingVertical: 8, borderBottomWidth: 2, borderBottomColor: tab === t ? colors.primary : 'transparent' }}>
                <Text variant="caption" weight="700" tone={tab === t ? 'primary' : 'muted'}>{t === 'in' ? 'What went in' : 'What came out'}</Text>
              </Pressable>
            ))}
            <View style={{ flex: 1 }} />
            <Pressable onPress={() => setRaw((x) => !x)}>
              <Text variant="micro" tone="primary" weight="600">{raw ? 'Table view' : 'Code view'}</Text>
            </Pressable>
          </View>
          {tries.length ? (
            <Pressable onPress={() => setShowTries((x) => !x)}>
              <Text variant="micro" tone="primary" weight="600">
                {showTries ? 'Hide' : 'Show'} {tries.length} earlier {tries.length === 1 ? 'try' : 'tries'} that failed
              </Text>
            </Pressable>
          ) : null}
          {showTries
            ? tries.map((t, k) => (
                <View key={`${t.i}-${t.at}`} style={{ gap: 4 }}>
                  <Text variant="micro" weight="700" tone="muted">Try {k + 1} · {new Date(t.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', second: '2-digit' })}</Text>
                  {t.err ? <ErrorBox err={t.err} /> : <Text variant="micro" tone="faint">No error details.</Text>}
                </View>
              ))
            : null}
          {tab === 'in' ? (
            <Banner tone="success" icon={<CheckCircle2 size={14} color={colors.success} />} small>
              {step.type === 'message' || step.type === 'question' ? 'What the bot sent to WhatsApp' : step.type === 'condition' ? 'The rules it checked, with the contact’s actual values' : step.type === 'action' ? 'The actions it ran' : 'What this step started with'}
            </Banner>
          ) : null}
          {raw ? (
            <ScrollView horizontal style={[styles.raw, { backgroundColor: colors.surfaceAlt }]}>
              <Text style={{ fontFamily: 'monospace', fontSize: 12, color: colors.text }}>{JSON.stringify(data ?? null, null, 2)}</Text>
            </ScrollView>
          ) : (
            <>
              {rows.length > 6 ? (
                <View style={[styles.search, { borderColor: colors.border, backgroundColor: colors.surfaceAlt }]}>
                  <Search size={13} color={colors.textMuted} />
                  <TextInput value={find} onChangeText={setFind} placeholder={`Search ${tab === 'in' ? 'data in' : 'data out'}`} placeholderTextColor={colors.textFaint} style={{ flex: 1, color: colors.text, fontSize: 13, paddingVertical: 6 }} />
                </View>
              ) : null}
              {rows.length ? (
                <View style={[styles.table, { borderColor: colors.border }]}>
                  {rows.map(([k, v], i) => (
                    <View key={i} style={[styles.tr, { borderTopColor: colors.border, borderTopWidth: i ? StyleSheet.hairlineWidth : 0 }]}>
                      <Text variant="micro" tone="muted" style={{ width: '38%' }}>{k}</Text>
                      <Text variant="micro" selectable style={{ flex: 1, color: /^(failed|false)$/i.test(v) ? colors.danger : colors.text }}>{v}</Text>
                    </View>
                  ))}
                </View>
              ) : (
                (tab === 'out' && sentOf(step).length) || checks.length ? null : <Text variant="micro" tone="faint">{step.status === 'waiting' ? 'Waiting for the customer…' : 'Nothing here.'}</Text>
              )}
            </>
          )}
          </>) : null}
        </View>
      ) : null}
    </View>
  );
}

/** One plain sentence about what a step did, for the run's story. */
function storyOf(step: RunStep): string {
  const o = (step.out ?? {}) as Record<string, unknown>;
  const i = (step.in ?? {}) as Record<string, unknown>;
  const q = (x: unknown) => `“${String(x).slice(0, 80)}”`;
  if (step.status === 'failed') return `Didn't work: ${step.err?.title ?? 'something went wrong'}`;
  const resent = Array.isArray(o.resent) && o.resent.length ? ' WhatsApp had a hiccup, so it was sent again.' : '';
  if (step.type === 'tap') return o.tapped ? `The customer tapped ${q(o.tapped)}.` : 'The customer tapped a button.';
  if (o.tapped) return `The customer tapped ${q(o.tapped)}.`;
  if (o.path === 'Wrong answer') return `No valid answer after ${Array.isArray(o.tries) ? o.tries.length : 'several'} tries, so the bot moved on.`;
  if (o.path === 'Some details are still missing') return `Some details are still missing (${(o.missing as string[] | undefined)?.join(', ') ?? ''}), so the bot moved on.`;
  if (o.result === 'No reply in time') return 'No reply in time.';
  if (o.result) return `${String(o.result)}.`;
  if (o.skipped) return 'The customer skipped this question.';
  if (o.collected && typeof o.collected === 'object') return `Collected ${Object.entries(o.collected as Record<string, string>).map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v || '—'}`).join(', ')}.`;
  if (o.answer !== undefined) return `The customer answered ${q(o.answer)}${o.savedTo ? `, saved as ${String(o.savedTo).replace(/_/g, ' ')}` : ''}.`;
  const results = Array.isArray(o.results) ? (o.results as Record<string, unknown>[]) : [];
  if (step.status === 'waiting' && results.some((x) => x.action === 'calendly_link')) return 'Sent the Calendly link; waiting for them to book.';
  if (step.status === 'waiting') return step.type === 'delay' ? `Waiting until ${o.resumesAt ? formatWhen(String(o.resumesAt)) : 'later'}.${resent}` : `Sent; waiting for the customer to answer.${resent}`;
  if (step.type === 'condition' && o.path) return o.path === 'Otherwise' ? 'No rule matched, so it went the “Otherwise” way.' : `${String(o.path)} matched.`;
  if (step.type === 'split' && o.path) return `Took path ${String(o.path)}.`;
  if (step.type === 'goto') return o.note ? String(o.note) : `Jumped to ${q(i.jumpTo ?? 'a step')}.`;
  if (step.type === 'booking') return o.booked ? `Booked ${String(o.booked)}.` : o.path ? `${String(o.path)}.` : o.note ? `${String(o.note)}.` : '';
  if (step.type === 'foreach') return `Repeated for ${String(o.using ?? 0)} item${o.using === 1 ? '' : 's'}.${o.note ? ` ${String(o.note)}` : ''}`;
  if (step.type === 'delay') return o.note ? `${String(o.note)}.` : 'Waited, then carried on.';
  if (step.type === 'action') {
    const n = results.length;
    // "Send WhatsApp to another number": "Sent to +91 98765 43210 (template …)" or why it was skipped.
    const said = results.filter((x) => x.action === 'wa_send' && typeof x.note === 'string').map((x) => String(x.note));
    return n ? `Did ${n} thing${n === 1 ? '' : 's'} (see below).${said.length ? ` ${said.join(' ')}` : ''}${resent}` : 'Done.';
  }
  if (step.type === 'message' || step.type === 'question') { const n = sentOf(step).length; return o.note ? `${String(o.note)}.` : `Sent ${n || 'the'} message${n === 1 ? '' : 's'}.${resent}`; }
  return '';
}

function ErrorBox({ err }: { err: RunError }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.err, { backgroundColor: colors.dangerSoft, borderColor: colors.danger + '55' }]}>
      <Text variant="caption" weight="700" tone="danger">
        Failed{err.code ? ` (code ${err.code})` : err.http ? ` (${err.http})` : ''}: {err.title}
      </Text>
      {err.detail ? <Text variant="micro" style={{ color: colors.text }}>{err.from ?? 'WhatsApp'} said: {err.detail}</Text> : null}
      {err.late ? <Text variant="micro" tone="muted">WhatsApp accepted the message first and reported the failure afterwards.</Text> : null}
      <Text variant="micro" tone="muted">{err.transient ? 'Temporary problem: an automatic retry or a re-run usually works.' : 'This needs a fix before a re-run will work.'}</Text>
    </View>
  );
}

function Banner({ tone: t, icon, children, small }: { tone: 'danger' | 'warning' | 'success' | 'muted'; icon: ReactNode; children: ReactNode; small?: boolean }) {
  const { colors } = useTheme();
  const bg = t === 'danger' ? colors.dangerSoft : t === 'warning' ? colors.warningSoft : t === 'success' ? colors.successSoft : colors.surfaceAlt;
  return (
    <View style={[styles.banner, { backgroundColor: bg, padding: small ? 8 : 11 }]}>
      {icon}
      <Text variant={small ? 'micro' : 'caption'} style={{ flex: 1, color: colors.text }}>{children}</Text>
    </View>
  );
}

function MenuItem({ label, sub, onPress }: { label: string; sub: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} style={{ paddingVertical: 8, paddingHorizontal: 12 }}>
      <Text variant="caption" weight="700">{label}</Text>
      <Text variant="micro" tone="muted">{sub}</Text>
    </Pressable>
  );
}

/** Internal ids and codes: shown only in Raw data. */
const HIDDEN_KEYS = /^(id|ids|item|items?Id|tagIds|member|memberEmail|wamid|messageId|msgId|sid|chatId|chat_id|contactId|runId|secret|token)$/i;
const INTERNAL_VALUE = /^(q_|a_|s_|c_|run_|wamid\.)[A-Za-z0-9._=-]{6,}$|^[0-9a-f]{24}$/;

type Check = { text: string; status?: { label: string; tone: 'success' | 'danger' | 'warning' | 'muted' } };
/** What each action of an action step did, in plain words, with how it went. */
export function actionChecklist(step: RunStep): Check[] {
  const inn = (step.in ?? {}) as { actions?: ActionItem[] };
  const out = (step.out ?? {}) as { results?: Record<string, unknown>[] };
  const actions = Array.isArray(inn.actions) ? inn.actions : [];
  const results = Array.isArray(out.results) ? out.results : [];
  if (!actions.length && !results.length) return [];
  const n = Math.max(actions.length, results.length);
  const list: Check[] = [];
  for (let i = 0; i < n; i++) {
    const a = actions[i];
    const r = results[i];
    const text = a ? doneText(a) : r?.action === 'crm_field' ? 'Saved the answer on the contact' : String(r?.action ?? 'Action').replace(/_/g, ' ');
    list.push({ text, status: resultStatus(r, step, i < results.length) });
  }
  return list;
}
function doneText(a: ActionItem): string {
  switch (a.kind) {
    case 'tag': return `${a.op === 'remove' ? 'Removed' : 'Added'} tag${a.tags.length > 1 ? 's' : ''} ${a.tags.join(', ') || '(none chosen)'}`;
    case 'crm_field': return `Set ${a.key || 'a field'} to ${a.value === '' ? '(empty)' : a.value}`;
    case 'set_field': return `Saved ${a.key || 'a field'} as ${a.value === '' ? '(empty)' : a.value}`;
    case 'crm_form': return `Saved ${a.fields?.length ?? 0} answer${(a.fields?.length ?? 0) === 1 ? '' : 's'} as the form “${a.formName || 'form'}”`;
    case 'clear_field': return `Cleared ${a.key || 'a field'}`;
    case 'assign': return `Assigned to ${a.memberName || 'a teammate'}`;
    case 'close': return 'Closed the chat';
    case 'board': return `Moved to ${a.column || 'a column'}${a.boardLabel ? ` on ${a.boardLabel}` : ''}`;
    case 'human': return 'Handed over to the team';
    case 'optout': return 'Opted the contact out';
    default: return actionSummary(a);
  }
}
function resultStatus(r: Record<string, unknown> | undefined, step: RunStep, ran: boolean): Check['status'] {
  if (!ran || !r) return step.status === 'running' || step.status === 'waiting' ? { label: 'Waiting', tone: 'muted' } : step.status === 'failed' ? { label: 'Not run (an earlier action failed)', tone: 'muted' } : undefined;
  const crm = typeof r.crm === 'string' ? r.crm : '';
  if (r.ok === false) return { label: `Failed${step.err?.title ? `: ${step.err.title}` : ''}`, tone: 'danger' };
  if (/^failed/i.test(crm)) return { label: `Failed: ${crm.replace(/^failed:?\s*/i, '') || 'could not save to the contact'}`, tone: 'danger' };
  if (crm === 'applied') return { label: 'Saved', tone: 'success' };
  if (crm) return { label: crm.charAt(0).toUpperCase() + crm.slice(1), tone: 'warning' };
  if (r.queued) return { label: 'Saving…', tone: 'warning' };
  return { label: 'Done', tone: 'success' };
}
function ActionChecklist({ checks, withStatus }: { checks: Check[]; withStatus: boolean }) {
  const { colors } = useTheme();
  const tone = useToneColor();
  return (
    <View style={[styles.table, { borderColor: colors.border }]}>
      {checks.map((c, i) => {
        const st = withStatus ? c.status : undefined;
        const Icon = !st ? null : st.tone === 'success' ? CheckCircle2 : st.tone === 'danger' ? XCircle : Clock;
        return (
          <View key={i} style={[styles.tr, { alignItems: 'center', borderTopColor: colors.border, borderTopWidth: i ? StyleSheet.hairlineWidth : 0 }]}>
            {Icon && st ? <Icon size={14} color={tone(st.tone)} /> : <Text variant="micro" tone="muted" style={{ width: 14, textAlign: 'center' }}>{i + 1}</Text>}
            <Text variant="caption" selectable style={{ flex: 1, color: colors.text }}>{c.text}</Text>
            {st ? <Text variant="micro" weight="600" style={{ color: tone(st.tone), maxWidth: '45%', textAlign: 'right' }}>{st.label}</Text> : null}
          </View>
        );
      })}
    </View>
  );
}

/** Nested data as readable rows: "Messages 1 › Text › Body" → value. */
export function flatten(data: unknown, prefix = '', out: [string, string][] = []): [string, string][] {
  // Only code-style keys (firstName, saved_to) are turned into words; anything else (a tag or field name) keeps its case.
  const label = (k: string) => (/^\d+$/.test(k) ? String(Number(k) + 1) : /^[A-Za-z][A-Za-z0-9_]*$/.test(k) && !/\s/.test(k) && /[a-z]/.test(k) ? k.replace(/_/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase()) : k);
  if (data === null || data === undefined) return out;
  if (typeof data !== 'object') { out.push([prefix || 'Value', String(data)]); return out; }
  for (const [k, v] of Object.entries(data as Record<string, unknown>)) {
    if (v === undefined || HIDDEN_KEYS.test(k) || (typeof v === 'string' && INTERNAL_VALUE.test(v))) continue;
    const key = prefix ? `${prefix} › ${label(k)}` : label(k);
    if (v && typeof v === 'object') {
      if (Array.isArray(v) && v.length === 0) out.push([key, '(none)']);
      else flatten(v, key, out);
    } else if (/^(at|resumesAt)$/.test(k) && typeof v === 'number') out.push([key, when(v)]);
    else out.push([key, String(v)]);
    if (out.length > 400) break;
  }
  return out;
}

const styles = StyleSheet.create({
  head: { padding: 14, gap: 10, borderBottomWidth: StyleSheet.hairlineWidth, zIndex: 5 },
  pill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  btn: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 9, paddingHorizontal: 12, height: 34 },
  menu: { position: 'absolute', top: 38, left: 0, width: 260, borderWidth: 1, borderRadius: 12, paddingVertical: 4, zIndex: 20, elevation: 8 },
  banner: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, borderRadius: 10 },
  arrow: { width: 2, height: 12, alignSelf: 'center' },
  step: { borderWidth: 1, borderRadius: 12 },
  stepHead: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10 },
  icon: { width: 30, height: 30, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  fails: { borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1 },
  raw: { borderRadius: 8, padding: 10, maxHeight: 360 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 8, paddingHorizontal: 8 },
  table: { borderWidth: 1, borderRadius: 8, overflow: 'hidden' },
  tr: { flexDirection: 'row', gap: 10, paddingHorizontal: 10, paddingVertical: 6 },
  err: { borderWidth: 1, borderRadius: 10, padding: 10, gap: 4 },
});
