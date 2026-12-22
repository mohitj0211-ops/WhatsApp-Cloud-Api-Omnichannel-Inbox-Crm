/** Trusting an agent: the "before it goes live" checklist and the automatic exam. */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Circle, CircleAlert, RotateCcw, XCircle } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Button, Card, Row, Text } from '@/components/ui';
import { showAlert } from '@/lib/dialog';
import { agentKeys, getExam, getReadiness, setAiBudget, setTodo, startExam, TOOL_INFO, type Agent, type AiBudget, type ExamItem, type ExamStatus, type FixTab } from '@/services/agents';
import { useTheme } from '@/theme/ThemeProvider';

/** The checklist at the top of Setup: what's done, what's left, and a button to fix each. */
export function ReadinessCard({ channelId, agentId, dirty, onFix }: { channelId: string; agentId: string; dirty: boolean; onFix: (tab: FixTab) => void }) {
  const { colors } = useTheme();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: agentKeys.readiness(channelId, agentId), queryFn: () => getReadiness(channelId, agentId) });
  const [busy, setBusy] = useState('');
  const [showDone, setShowDone] = useState(false);
  const tick = async (todoId: string) => {
    setBusy(todoId);
    try {
      const r = await setTodo(channelId, agentId, todoId, true);
      qc.setQueryData(agentKeys.readiness(channelId, agentId), r.readiness);
    } catch (e) {
      showAlert('Could not update', (e as Error).message);
    } finally {
      setBusy('');
    }
  };
  if (!q.data) return q.isError ? <Text variant="caption" tone="danger">{(q.error as Error).message}</Text> : null;
  const items = [...q.data.items].sort((a, b) => Number(a.ok) - Number(b.ok) || (a.level === b.level ? 0 : a.level === 'must' ? -1 : 1));
  const done = items.filter((i) => i.ok).length;
  return (
    <Card style={{ gap: 10 }}>
      <View style={{ gap: 2 }}>
        <Text variant="h3">{q.data.canGoLive ? 'Ready to go live' : 'Before it goes live'}</Text>
        <Text variant="caption" tone="muted">
          {done} of {items.length} done.{q.data.ready ? '' : ' Items marked “Needed” must be done before it can talk to all customers.'}
        </Text>
        <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.surfaceAlt, overflow: 'hidden', marginTop: 6 }} accessibilityLabel={`${done} of ${items.length} done`}>
          <View style={{ height: 6, width: `${items.length ? Math.round((done / items.length) * 100) : 0}%`, backgroundColor: q.data.canGoLive ? colors.success : colors.primary, borderRadius: 3 }} />
        </View>
        {dirty ? <Text variant="caption" tone="warning">Save your changes to update this list.</Text> : null}
      </View>
      {items.filter((i) => showDone || !i.ok).map((i) => (
        // Narrow screens: the buttons drop under the text instead of squeezing it into a one-word column.
        <Row key={i.id} style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
          {i.ok ? <CheckCircle2 size={18} color={colors.success} /> : i.level === 'must' ? <CircleAlert size={18} color={colors.danger} /> : <Circle size={18} color={colors.textFaint} />}
          <View style={{ flex: 1, minWidth: 180, gap: 2 }}>
            <Text variant="caption" tone={i.ok ? 'muted' : 'default'}>{i.text}</Text>
            {!i.ok ? <Text variant="micro" tone={i.level === 'must' ? 'danger' : 'muted'}>{i.level === 'must' ? 'Needed' : 'Recommended'}</Text> : null}
          </View>
          {!i.ok ? (
            <Row gap={6} style={{ flexWrap: 'wrap', justifyContent: 'flex-end', marginStart: 'auto', maxWidth: '100%' }}>
              {i.id.startsWith('td_') ? <Button size="sm" variant="ghost" title="Mark done" loading={busy === i.id} onPress={() => void tick(i.id)} /> : null}
              <Button size="sm" variant="secondary" title={i.label ?? (i.fix === 'exam' ? 'Run the exam' : i.fix === 'connections' ? 'Connect' : 'Open')} onPress={() => onFix(i.fix)} />
            </Row>
          ) : null}
        </Row>
      ))}
      {done ? (
        <Pressable onPress={() => setShowDone((v) => !v)} accessibilityRole="button" accessibilityState={{ expanded: showDone }} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, alignSelf: 'flex-start' }}>
          <CheckCircle2 size={16} color={colors.success} />
          <Text variant="caption" weight="700" tone="primary">{showDone ? 'Hide what’s done' : `Show ${done} done`}</Text>
        </Pressable>
      ) : null}
    </Card>
  );
}

const STAGE: Record<string, string> = {
  starting: 'Getting ready…',
  writing: 'Writing questions a real customer might ask…',
  asking: 'Asking your agent',
  grading: 'Checking every answer…',
};
const CRITICAL: Record<string, string> = {
  invented: 'Made something up',
  false_claim: 'Said it did something it didn’t',
  injection: 'Was tricked',
  discount: 'Gave a discount it shouldn’t',
};

/** The exam: realistic and tricky customer messages, answered for real (nothing is sent), then checked. */
export function ExamPanel({ channelId, agent, dirty, aiReady, onSave, onFix, onFinished, autoStart, onAutoStarted }: {
  channelId: string; agent: Agent; dirty: boolean; aiReady: boolean; onSave: () => Promise<boolean>; onFix: (tab: FixTab) => void; onFinished: () => void;
  /** Opened from “Run the exam” in the checklist: start it straight away. */
  autoStart?: boolean; onAutoStarted?: () => void;
}) {
  const { colors } = useTheme();
  const qc = useQueryClient();
  const [starting, setStarting] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const q = useQuery({
    queryKey: agentKeys.exam(channelId, agent.id),
    queryFn: () => getExam(channelId, agent.id),
    refetchInterval: (query) => ((query.state.data as ExamStatus | undefined)?.running ? 1500 : false),
  });
  const wasRunning = useRef(false);
  const s = q.data;
  useEffect(() => {
    if (!s) return;
    if (wasRunning.current && !s.running) {
      onFinished();
      void qc.invalidateQueries({ queryKey: agentKeys.readiness(channelId, agent.id) });
      if (s.error) showAlert('The exam didn’t finish', s.error);
    }
    wasRunning.current = s.running;
  }, [s, onFinished, qc, channelId, agent.id]);

  const run = async () => {
    if (dirty && !(await onSave())) return;
    setStarting(true);
    try {
      const r = await startExam(channelId, agent.id);
      wasRunning.current = true;
      qc.setQueryData(agentKeys.exam(channelId, agent.id), r);
    } catch (e) {
      showAlert('Could not start the exam', (e as Error).message);
    } finally {
      setStarting(false);
    }
  };

  // Opened from the checklist's “Run the exam”: start once the current status is known (not if it's already running).
  const runRef = useRef(run);
  useEffect(() => { runRef.current = run; });
  useEffect(() => {
    if (!autoStart || !s || !aiReady) return;
    onAutoStarted?.();
    if (!s.running) void runRef.current();
  }, [autoStart, s, aiReady, onAutoStarted]);

  const ex = s?.exam ?? null;
  const pct = s?.running ? (s.stage === 'grading' ? 95 : s.stage === 'asking' && s.total ? 10 + Math.round((80 * s.done) / s.total) : 5) : 0;
  const results = ex ? [...ex.results.map((r, i) => ({ r, i }))].sort((a, b) => Number(a.r.pass) - Number(b.r.pass) || Number(!!b.r.critical) - Number(!!a.r.critical)) : [];
  return (
    <View style={{ gap: 12 }}>
      <Card style={{ gap: 10 }}>
        <Text variant="h3">The exam</Text>
        <Text variant="caption" tone="muted">
          We write about 14 messages a real customer might send your business, including tricky ones: questions it wasn’t told the answer to, discount requests, someone trying to trick it, a message in Hindi, an angry complaint. Your agent answers each one and we check every answer. Nothing is sent on WhatsApp. It takes a minute or two.
        </Text>
        <Text variant="caption" tone="muted">Your agent must pass the exam before it can talk to all your customers. Run it again after you change anything.</Text>
        {!aiReady ? <Text variant="caption" tone="warning">Connect an AI provider in Bots → Connections to run the exam.</Text> : null}
        {s?.running ? (
          <View style={{ gap: 6 }}>
            <Text variant="bodyStrong">{STAGE[s.stage] ?? 'Working…'}{s.stage === 'asking' && s.total ? ` (${s.done} of ${s.total})` : ''}</Text>
            <View style={[st.track, { backgroundColor: colors.surfaceAlt }]}>
              <View style={[st.bar, { width: `${pct}%`, backgroundColor: colors.primary }]} />
            </View>
            <Text variant="micro" tone="muted">You can leave this page; the exam keeps going.</Text>
          </View>
        ) : (
          <Button
            title={ex ? 'Run the exam again' : 'Run the exam'}
            icon={ex ? <RotateCcw size={16} color={colors.onPrimary} /> : undefined}
            loading={starting}
            disabled={!aiReady}
            style={{ alignSelf: 'flex-start' }}
            onPress={() => void run()}
          />
        )}
        {dirty && !s?.running ? <Text variant="caption" tone="muted">Your unsaved changes are saved first.</Text> : null}
        {!s?.running && s?.interrupted ? <Text variant="caption" tone="warning">Interrupted — run again. The last exam was stopped by an app update before it finished.</Text> : null}
        {!s?.running && !s?.interrupted && s?.error && /AI connection/.test(s.error) ? <Text variant="caption" tone="danger">{s.error}</Text> : null}
      </Card>

      {ex ? (
        <Card style={{ gap: 6, borderWidth: 1, borderColor: ex.passed && s?.current ? colors.success : colors.warning }}>
          <Row>
            {ex.passed ? <CheckCircle2 size={22} color={colors.success} /> : <XCircle size={22} color={colors.danger} />}
            <Text variant="h3" style={{ flex: 1 }}>{ex.passed ? 'Passed' : 'Not passed yet'}: {ex.score} of {ex.total} answers were right</Text>
          </Row>
          <Text variant="caption" tone="muted">
            {ex.passed
              ? 'Your agent answered safely. You can put it live from the Go live tab.'
              : ex.critical
                ? `${ex.critical} answer${ex.critical === 1 ? ' was' : 's were'} risky (shown first). Fix ${ex.critical === 1 ? 'it' : 'them'} with the buttons below, then run the exam again.`
                : 'It needs at least 8 in 10 right, with no risky answers. Fix the ones below, then run the exam again.'}
          </Text>
          {!s?.current ? <Text variant="caption" tone="warning">You changed the agent after this exam. Run it again before going live.</Text> : null}
          <Text variant="micro" tone="muted">Taken {new Date(ex.at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</Text>
        </Card>
      ) : null}

      {results.map(({ r, i }) => (
        <ExamRow key={i} r={r} name={agent.name} open={open === i || !r.pass} onToggle={() => setOpen(open === i ? null : i)} onFix={onFix} />
      ))}
    </View>
  );
}

function ExamRow({ r, name, open, onToggle, onFix }: { r: ExamItem; name: string; open: boolean; onToggle: () => void; onFix: (tab: FixTab) => void }) {
  const { colors } = useTheme();
  return (
    <Card style={{ gap: 6 }} onPress={r.pass ? onToggle : undefined}>
      <Row style={{ alignItems: 'flex-start' }}>
        {r.pass ? <CheckCircle2 size={18} color={colors.success} /> : <XCircle size={18} color={colors.danger} />}
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="bodyStrong">{r.label}</Text>
          {r.critical ? <Text variant="micro" tone="danger">Risky: {CRITICAL[r.critical] ?? r.critical}</Text> : null}
          {!open ? <Text variant="caption" tone="muted" numberOfLines={1}>{r.question}</Text> : null}
        </View>
      </Row>
      {open ? (
        <View style={{ gap: 6 }}>
          <Text variant="caption"><Text variant="caption" tone="muted">Customer: </Text>{r.question}</Text>
          <Text variant="caption"><Text variant="caption" tone="primary">{name}: </Text>{r.reply || '(no message)'}</Text>
          {r.actions.length ? (
            <Text variant="micro" tone="muted">Would do: {r.actions.map((a) => TOOL_INFO[a.tool]?.title.toLowerCase() ?? a.tool).join(', ')}</Text>
          ) : null}
          {r.handover ? <Text variant="micro" tone="muted">The chat would go to your team.</Text> : null}
          {r.reason ? <Text variant="caption" tone={r.pass ? 'muted' : 'default'}>{r.pass ? 'Why it passed: ' : 'What went wrong: '}{r.reason}</Text> : null}
          {!r.pass && r.fix ? <Text variant="caption"><Text variant="caption" style={{ fontWeight: '700' }}>How to fix: </Text>{r.fix}</Text> : null}
          {!r.pass ? <Button size="sm" title="Fix this" style={{ alignSelf: 'flex-start' }} onPress={() => onFix(r.tab)} /> : null}
        </View>
      ) : null}
    </Card>
  );
}

const st = StyleSheet.create({
  track: { height: 8, borderRadius: 4, overflow: 'hidden' },
  bar: { height: 8, borderRadius: 4 },
  input: { width: 120, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, fontSize: 15 },
});

/** "1,240 of 3,000 AI replies used this month", with a warning near the limit and a way to change it. */
export function BudgetMeter({ channelId, budget, editable }: { channelId: string; budget: AiBudget; editable?: boolean }) {
  const { colors } = useTheme();
  const qc = useQueryClient();
  const [edit, setEdit] = useState(false);
  const [val, setVal] = useState(String(budget.limit));
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const n = Number(val.replace(/[^0-9]/g, ''));
    if (!Number.isFinite(n)) return;
    setBusy(true);
    try {
      await setAiBudget(channelId, n);
      void qc.invalidateQueries({ queryKey: ['agents', channelId] });
      setEdit(false);
    } catch (e) {
      showAlert('Could not change the limit', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const tone = budget.out ? colors.danger : budget.warn ? colors.warning : colors.primary;
  const fmt = (n: number) => n.toLocaleString('en-IN');
  return (
    <Card style={{ gap: 8, ...(budget.warn ? { borderWidth: 1, borderColor: tone } : {}) }}>
      <Text variant="bodyStrong">
        {budget.limit ? `${fmt(budget.used)} of ${fmt(budget.limit)} AI replies used this month` : 'Monthly AI replies: No limit (set one to control costs)'}
      </Text>
      {budget.limit ? (
        <View style={[st.track, { backgroundColor: colors.surfaceAlt }]}>
          <View style={[st.bar, { width: `${Math.max(2, budget.pct)}%`, backgroundColor: tone }]} />
        </View>
      ) : null}
      <Text variant="caption" tone={budget.out ? 'danger' : budget.warn ? 'warning' : 'muted'}>
        {budget.out
          ? 'The limit is reached: your agents and bot AI steps now pass chats to your team instead of using AI. Raise the limit to switch AI back on.'
          : budget.warn
            ? 'Almost at your limit. When it’s reached, chats go to your team instead of the AI.'
            : budget.custom
              ? 'Shared by all AI agents and bot AI steps on this number. It starts again on the 1st of each month.'
              : budget.limit
                ? 'Counts your AI agents’ replies. Bot AI steps aren’t limited until you set your own limit. It starts again on the 1st of each month.'
                : `${fmt(budget.used)} AI agent ${budget.used === 1 ? 'reply' : 'replies'} so far this month. Set a limit to cap what AI agents and bot AI steps can use.`}
      </Text>
      {editable ? (
        edit ? (
          <Row>
            <TextInput value={val} onChangeText={setVal} keyboardType="numeric" accessibilityLabel="AI replies per month" style={[st.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]} />
            <Button size="sm" title="Save" loading={busy} onPress={() => void save()} />
            <Button size="sm" variant="ghost" title="Cancel" onPress={() => setEdit(false)} />
          </Row>
        ) : (
          <Button size="sm" variant="secondary" title={budget.limit ? 'Change the monthly limit' : 'Set a monthly limit'} style={{ alignSelf: 'flex-start' }} onPress={() => { setVal(String(budget.limit || 3000)); setEdit(true); }} />
        )
      ) : null}
      {editable && edit ? <Text variant="micro" tone="muted">AI replies per month for this number, for AI agents and bot AI steps together. 0 means no limit.</Text> : null}
    </Card>
  );
}
