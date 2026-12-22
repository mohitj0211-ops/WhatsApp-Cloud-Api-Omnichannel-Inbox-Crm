/** One AI agent: setup, knowledge, skills, rules, a practice chat, going live and its conversations. */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { CheckCircle2, MoreHorizontal, Trash2 } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Keyboard, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';

import { Button, Row, Screen, Skeleton, StatusDot, Text, UnderlineTabs } from '@/components/ui';
import { KnowledgePanel } from '@/components/agents/KnowledgePanel';
import { GoLivePanel, HistoryPanel } from '@/components/agents/LivePanel';
import { AiProblemCard, MODE_LABEL, modeColor, NoAiCard, PendingLines, useIsClient } from '@/components/agents/parts';
import { RulesPanel, SetupPanel } from '@/components/agents/SetupPanel';
import { SkillsPanel } from '@/components/agents/SkillsPanel';
import { TryPanel } from '@/components/agents/TryPanel';
import { UnansweredCard } from '@/components/agents/LearnPanel';
import { BudgetMeter, ExamPanel, ReadinessCard } from '@/components/agents/TrustPanels';
import { confirmAction, showAlert, useDialogStore } from '@/lib/dialog';
import { goBack } from '@/lib/nav';
import { toast } from '@/lib/toast';
import { AgentError, agentKeys, getAgent, removeAgent, saveAgent, setAgentMode, type Agent, type AgentMode, type FixTab } from '@/services/agents';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { keys, useFields } from '@/hooks/queries';
import { createField } from '@/services/crm/fields';
import { useTheme } from '@/theme/ThemeProvider';

/** Contact details that aren't custom fields. */
const BUILT_IN = new Set(['name', 'phone', 'email', 'first_name', 'last_name']);
type Tab = 'setup' | 'knowledge' | 'skills' | 'rules' | 'try' | 'exam' | 'live' | 'history' | 'improve';
const TABS: Tab[] = ['setup', 'knowledge', 'skills', 'rules', 'try', 'exam', 'live', 'history', 'improve'];

/** Only the parts the user edits are sent back. */
const editable = (a: Agent): Partial<Agent> => ({
  name: a.name, role: a.role, business: a.business, tone: a.tone, language: a.language, goals: a.goals, dos: a.dos, donts: a.donts,
  greeting: a.greeting, testNumbers: a.testNumbers, triggers: a.triggers, skills: a.skills, guardrails: a.guardrails,
});

export default function AgentScreen() {
  const { colors } = useTheme();
  const { id, tab: tab0 } = useLocalSearchParams<{ id: string; tab?: string }>();
  const { channelId } = useWhatsAppConfig();
  const qc = useQueryClient();
  // networkMode 'always': never sit "paused" (grey forever) because the browser briefly reported being offline.
  const q = useQuery({ queryKey: agentKeys.one(channelId, id), queryFn: () => getAgent(channelId!, id), enabled: !!channelId && !!id, networkMode: 'always', retry: 1 });
  const [tab, setTab] = useState<Tab>(TABS.includes(tab0 as Tab) ? (tab0 as Tab) : 'setup');
  const [draft, setDraft] = useState<Agent | null>(null);
  const [saving, setSaving] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const isClient = useIsClient();
  // The saved copy the draft started from. A newer copy from the server (a cached page refreshing, a
  // background save) replaces the draft only while the owner hasn't edited anything: no false "Unsaved changes".
  const [saved, setSaved] = useState<Agent | null>(null);
  if (q.data && q.data !== saved) {
    // (Adjusting state while rendering, as React suggests for "the data changed".)
    const untouched = !draft || !saved || JSON.stringify(editable(draft)) === JSON.stringify(editable(saved));
    setSaved(q.data);
    if (untouched) setDraft(q.data);
  }
  const draftRef = useRef<Agent | null>(null);
  useEffect(() => { draftRef.current = draft; }, [draft]);
  const base = useRef<Agent | null>(null);
  useEffect(() => { base.current = saved; }, [saved]);
  // Still grey after a while: say so and offer to try again.
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (draft) return;
    const t = setTimeout(() => setSlow(true), 8000);
    return () => clearTimeout(t);
  }, [draft]);

  // Details the agent saves must exist as contact fields: create missing ones here (in this panel), once per visit.
  // Done on the saved copy and saved straight away, so opening the page never shows "Unsaved changes".
  const fields = useFields();
  const fieldsDone = useRef(false);
  useEffect(() => {
    const saved = q.data, crm = saved?.skills?.crm;
    if (fieldsDone.current || !saved || !channelId || !fields.data || !crm?.on || !(crm.fields ?? []).length) return;
    fieldsDone.current = true;
    const have = new Map(fields.data.flatMap((f) => [[f.slug, f.slug], [(f.name || '').trim().toLowerCase(), f.slug]] as [string, string][]));
    const find = (f: { key: string; label?: string }) => have.get(f.key) ?? have.get((f.label ?? '').trim().toLowerCase()) ?? have.get(f.key.replace(/_/g, ' '));
    const missing = (crm.fields ?? []).filter((f) => !BUILT_IN.has(f.key) && !find(f));
    void (async () => {
      const made: string[] = [];
      for (const f of missing) {
        try {
          const label = f.label?.trim() || f.key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
          const r = (await createField({ name: label, type: 'text', taken: have.values() })) as { slug?: string };
          if (r.slug) { have.set(r.slug, r.slug); have.set(label.toLowerCase(), r.slug); made.push(label); }
        } catch { /* left as is: it is created the first time a detail is saved */ }
      }
      if (made.length) { toast(`Added contact ${made.length === 1 ? 'field' : 'fields'}: ${made.join(', ')}`); void qc.invalidateQueries({ queryKey: keys.fields }); }
      const next = (crm.fields ?? []).map((f) => (BUILT_IN.has(f.key) ? f : { ...f, key: find(f) ?? f.key }));
      if (!next.some((f, i) => f.key !== crm.fields![i].key)) return;
      try {
        const a = await saveAgent(channelId, id, { skills: { ...saved.skills, crm: { ...crm, fields: next } } });
        const merged = { ...(qc.getQueryData<Agent>(agentKeys.one(channelId, id)) ?? saved), ...a };
        // Keep any edit made meanwhile; only the field keys change.
        setDraft((d) => (d && base.current && JSON.stringify(editable(d)) !== JSON.stringify(editable(base.current)) ? { ...d, skills: { ...d.skills, crm: { ...(d.skills.crm ?? {}), fields: next } } } : d));
        qc.setQueryData(agentKeys.one(channelId, id), merged);
      } catch { /* the keys still work: details are matched again when saved */ }
    })();
  }, [q.data, channelId, id, fields.data, qc]);

  // Lines typed in a box but not added yet count as changes, and Save adds them first.
  const pendingRef = useRef(new Map<string, () => void>());
  const [pendingCount, setPendingCount] = useState(0);
  const reportPending = useCallback((k: string, commit: (() => void) | null) => {
    if (commit) pendingRef.current.set(k, commit);
    else pendingRef.current.delete(k);
    setPendingCount(pendingRef.current.size);
  }, []);

  const dirty = (!!draft && !!saved && JSON.stringify(editable(draft)) !== JSON.stringify(editable(saved))) || pendingCount > 0;
  const change = (p: Partial<Agent>) => setDraft((d) => (d ? { ...d, ...p } : d));
  /** `learned`: a correction or a new answer may have added an Always/Never rule on the server; keep it (and any unsaved rule edits). */
  const refresh = useCallback(async (learned = false) => {
    const fresh = await q.refetch();
    // Knowledge, numbers and the exam come from the server; the user's unsaved edits stay.
    if (fresh.data) {
      const f = fresh.data;
      const merge = (mine: string[] = [], theirs: string[] = []) => [...mine, ...theirs.filter((x) => !mine.includes(x))];
      setDraft((d) => (d ? { ...d, knowledge: f.knowledge, stats: f.stats, mode: f.mode, exam: f.exam, examCurrent: f.examCurrent, todo: f.todo, ...(learned ? { dos: merge(d.dos, f.dos), donts: merge(d.donts, f.donts) } : {}) } : f));
    }
    if (learned) void qc.invalidateQueries({ queryKey: agentKeys.exam(channelId, id) });
    void qc.invalidateQueries({ queryKey: agentKeys.list(channelId) });
    void qc.invalidateQueries({ queryKey: agentKeys.readiness(channelId, id) });
  }, [q, qc, channelId, id]);
  const [autoExam, setAutoExam] = useState(false);
  const fix = (t: FixTab) => {
    if (t === 'connections') router.push('/(app)/bots/meta');
    else setTab(t);
  };
  // The checklist's “Run the exam” opens the Exam tab and starts it.
  const runExamNow = (t: FixTab) => {
    if (t === 'exam') setAutoExam(true);
    fix(t);
  };
  const autoStarted = useCallback(() => setAutoExam(false), []);

  const save = async () => {
    if (!draft || !channelId) return false;
    setSaving(true);
    for (const commit of [...pendingRef.current.values()]) commit();
    Keyboard.dismiss();
    await new Promise((r) => setTimeout(r, 80));
    const cur = draftRef.current ?? draft;
    try {
      const a = await saveAgent(channelId, id, editable(cur));
      qc.setQueryData(agentKeys.one(channelId, id), { ...q.data, ...a });
      setDraft((d) => (d ? { ...d, ...a } : a));
      void qc.invalidateQueries({ queryKey: agentKeys.list(channelId) });
      void qc.invalidateQueries({ queryKey: agentKeys.readiness(channelId, id) });
      toast('Saved');
      return true;
    } catch (e) {
      showAlert('Could not save', (e as Error).message);
      return false;
    } finally {
      setSaving(false);
    }
  };

  // Leaving with unsaved changes asks first: the Back arrow (and Android's back button), and a refresh or closed tab on the web.
  const leave = () => goBack('/(app)/agents');
  const askLeave = () => {
    if (!dirty) return leave();
    useDialogStore.getState().push({
      title: 'You have unsaved changes',
      message: 'Save them before you leave, or they will be lost.',
      tone: 'warning',
      buttons: [
        { text: 'Stay', style: 'cancel' },
        { text: 'Leave without saving', onPress: leave },
        { text: 'Save and leave', onPress: () => void save().then((ok) => { if (ok) leave(); }) },
      ],
    });
  };
  const askLeaveRef = useRef(askLeave);
  useEffect(() => { askLeaveRef.current = askLeave; });
  useEffect(() => {
    if (!dirty) return;
    if (Platform.OS === 'web') {
      if (typeof window === 'undefined' || !window.addEventListener) return;
      // The browser shows its own "Leave site? Changes may not be saved" question.
      const h = (ev: BeforeUnloadEvent) => { ev.preventDefault(); ev.returnValue = ''; };
      window.addEventListener('beforeunload', h);
      return () => window.removeEventListener('beforeunload', h);
    }
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { askLeaveRef.current(); return true; });
    return () => sub.remove();
  }, [dirty]);

  const mode = async (m: AgentMode) => {
    if (!draft || !channelId || m === draft.mode) return;
    if (m === 'live' && (dirty || !draft.exam?.passed || !draft.examCurrent)) {
      const go = await confirmAction({
        title: 'Run the exam first',
        message: dirty
          ? 'You have unsaved changes. Save them and run the exam on the new setup; when it passes, you can go live.'
          : !draft.exam
            ? 'Before it talks to all your customers, your agent must pass the exam. It takes a minute or two and nothing is sent on WhatsApp.'
            : !draft.examCurrent
              ? 'You changed the agent after its last exam. Run the exam again; when it passes, you can go live.'
              : 'Your agent didn’t pass its last exam. Fix the problems it shows and run it again.',
        confirmText: 'Open the exam',
        cancelText: 'Not now',
      });
      if (go) setTab('exam');
      return;
    }
    if (m === 'live') {
      const ok = await confirmAction({
        title: `Put ${draft.name} live?`,
        message: 'It will start answering real customers on WhatsApp whenever its starts match. Try it in Test mode first if you haven’t.',
        confirmText: 'Go live',
        cancelText: 'Cancel',
      });
      if (!ok) return;
    }
    if (dirty && !(await save())) return;
    setSaving(true);
    try {
      const a = await setAgentMode(channelId, id, m);
      qc.setQueryData(agentKeys.one(channelId, id), { ...q.data, ...a });
      setDraft((d) => (d ? { ...d, mode: a.mode } : a));
      void qc.invalidateQueries({ queryKey: agentKeys.list(channelId) });
      toast(m === 'off' ? 'Switched off' : m === 'test' ? 'Test mode: only your test numbers' : 'Live');
    } catch (e) {
      if (e instanceof AgentError && e.code === 'exam_needed') {
        if (await confirmAction({ title: 'Run the exam first', message: e.message, confirmText: 'Open the exam', cancelText: 'Not now' })) setTab('exam');
      } else showAlert('Could not change that', (e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!draft || !channelId) return;
    const ok = await confirmAction({ title: `Delete ${draft.name}?`, message: 'Its setup and knowledge are removed. Bots that hand over to it will skip that step.', confirmText: 'Delete', cancelText: 'Cancel', destructive: true });
    if (!ok) return;
    await removeAgent(channelId, id).catch((e: Error) => showAlert('Failed', e.message));
    void qc.invalidateQueries({ queryKey: agentKeys.list(channelId) });
    router.back();
  };

  const aiReady = q.data?.aiReady !== false;
  return (
    <PendingLines.Provider value={reportPending}>
    <Screen
      title={(isClient && draft?.name) || 'AI agent'}
      subtitle={draft && isClient ? `${MODE_LABEL[draft.mode]}${draft.role ? ` · ${draft.role}` : ''}` : undefined}
      back
      onBack={askLeave}
      scroll
      actions={draft ? [{ label: 'More', icon: <MoreHorizontal size={18} color={colors.text} />, onPress: () => setMoreOpen(true) }] : undefined}
      scrollKey={tab}
      footer={
        draft && tab !== 'history' && tab !== 'improve' ? (
          <Row style={{ justifyContent: 'flex-end', flexWrap: 'wrap' }}>
            {dirty ? (
              <Text variant="caption" tone="warning" style={{ flex: 1, minWidth: 120 }}>Unsaved changes</Text>
            ) : (
              <Row gap={4} style={{ flex: 1, minWidth: 120 }}>
                <CheckCircle2 size={14} color={colors.success} />
                <Text variant="caption" tone="success">All changes saved</Text>
              </Row>
            )}
            {dirty ? <Button variant="ghost" title="Undo changes" onPress={() => saved && setDraft({ ...saved, knowledge: draft?.knowledge, stats: draft?.stats })} /> : null}
            <Button title={dirty ? 'Save changes' : 'Saved'} loading={saving} disabled={!dirty} onPress={() => void save()} />
          </Row>
        ) : undefined
      }
    >
      {!draft || !isClient ? (
        q.isError && isClient ? (
          <View style={{ gap: 10 }}>
            <Text tone="danger">{(q.error as Error).message}</Text>
            <Button title="Try again" style={{ alignSelf: 'flex-start' }} onPress={() => void q.refetch()} />
          </View>
        ) : isClient && !channelId ? (
          <View style={{ gap: 10 }}>
            <Text tone="muted">Choose your WhatsApp number first, then open the agent again.</Text>
            <Button title="Back to AI agents" style={{ alignSelf: 'flex-start' }} onPress={() => router.replace('/(app)/agents')} />
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            <Skeleton h={200} r={14} />
            {slow && isClient ? (
              <Row>
                <Text variant="caption" tone="muted" style={{ flex: 1 }}>This is taking longer than usual.</Text>
                <Button size="sm" title="Try again" loading={q.isFetching} onPress={() => { setSlow(false); void q.refetch(); }} />
              </Row>
            ) : null}
          </View>
        )
      ) : (
        <View style={{ gap: 14 }}>
          {!aiReady ? <NoAiCard /> : null}
          {aiReady && q.data?.aiProblem ? <AiProblemCard text={q.data.aiProblem.text} /> : null}
          {q.data?.budget?.warn && channelId ? <BudgetMeter channelId={channelId} budget={q.data.budget} /> : null}
          <Pressable
            onPress={() => setTab('live')}
            accessibilityRole="button"
            accessibilityLabel="Change who it answers"
            style={({ pressed }) => [st.status, { backgroundColor: modeColor(draft.mode, colors) + (pressed ? '2E' : '1A'), borderColor: modeColor(draft.mode, colors) + '40' }]}
          >
            <StatusDot color={modeColor(draft.mode, colors)} />
            <View style={{ flex: 1, minWidth: 160 }}>
              <Text variant="bodyStrong" style={{ color: modeColor(draft.mode, colors) }}>
                {draft.mode === 'live' ? 'Live: answering your customers' : draft.mode === 'test' ? `Test: answering only ${draft.testNumbers.length} test number${draft.testNumbers.length === 1 ? '' : 's'}` : 'Off: not answering anyone'}
              </Text>
              {q.data?.usage ? <Text variant="micro" tone="muted">AI replies: {q.data.usage.today} today, {q.data.usage.month} this month</Text> : null}
            </View>
            <Text variant="caption" weight="700" tone="primary">{draft.mode === 'live' ? 'Change' : draft.mode === 'test' ? 'Go live…' : 'Switch on…'}</Text>
          </Pressable>
          <UnderlineTabs<Tab>
            value={tab}
            onChange={(t) => { setTab(t); if (t === 'history' || t === 'setup' || t === 'improve') void refresh(); }}
            options={[
              { value: 'setup', label: 'Setup' },
              { value: 'knowledge', label: 'Knowledge', count: draft.knowledge?.length ?? 0 },
              { value: 'skills', label: 'Skills' },
              { value: 'rules', label: 'Rules' },
              { value: 'try', label: 'Try it' },
              { value: 'exam', label: draft.exam?.passed && draft.examCurrent ? 'Exam ✓' : 'Exam' },
              { value: 'live', label: 'Go live' },
              { value: 'history', label: 'Conversations' },
              { value: 'improve', label: 'Improve' },
            ]}
          />
          {tab === 'setup' && channelId ? <ReadinessCard channelId={channelId} agentId={id} dirty={dirty} onFix={runExamNow} /> : null}
          {tab === 'setup' ? <SetupPanel agent={draft} onChange={change} /> : null}
          {tab === 'knowledge' && channelId ? <KnowledgePanel channelId={channelId} agentId={id} items={draft.knowledge ?? []} onChanged={() => void refresh()} /> : null}
          {tab === 'skills' && channelId ? <SkillsPanel channelId={channelId} agentId={id} skills={draft.skills ?? {}} onChange={(skills) => change({ skills })} /> : null}
          {tab === 'rules' ? <RulesPanel g={draft.guardrails ?? {}} onChange={(guardrails) => change({ guardrails })} channelId={channelId ?? undefined} budget={q.data?.budget} usage={q.data?.usage} /> : null}
          {tab === 'try' && channelId ? <TryPanel channelId={channelId} agent={draft} aiReady={aiReady} /> : null}
          {tab === 'exam' && channelId ? <ExamPanel channelId={channelId} agent={draft} dirty={dirty} aiReady={aiReady} onSave={save} onFix={fix} onFinished={() => void refresh()} autoStart={autoExam} onAutoStarted={autoStarted} /> : null}
          {tab === 'live' ? <GoLivePanel agent={draft} onChange={change} onMode={(m) => void mode(m)} saving={saving} aiReady={aiReady} examOk={!!draft.exam?.passed && !!draft.examCurrent && !dirty} onOpenExam={() => setTab('exam')} /> : null}
          {tab === 'history' && channelId ? <HistoryPanel channelId={channelId} agent={draft} onLearned={() => void refresh(true)} /> : null}
          {tab === 'improve' && channelId ? <UnansweredCard channelId={channelId} agentId={id} onChanged={() => void refresh(true)} /> : null}
        </View>
      )}
      <Modal visible={moreOpen} transparent animationType="fade" onRequestClose={() => setMoreOpen(false)}>
        <Pressable style={st.scrim} onPress={() => setMoreOpen(false)}>
          <Pressable style={[st.sheet, { backgroundColor: colors.surface }]} onPress={(e) => e.stopPropagation()}>
            <Text variant="h3">{draft?.name ?? 'AI agent'}</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => { setMoreOpen(false); void remove(); }}
              style={[st.item, { borderColor: colors.border }]}
            >
              <Trash2 size={18} color={colors.danger} />
              <Text tone="danger">Delete this agent</Text>
            </Pressable>
            <Button variant="ghost" title="Close" onPress={() => setMoreOpen(false)} />
          </Pressable>
        </Pressable>
      </Modal>
    </Screen>
    </PendingLines.Provider>
  );
}

const st = StyleSheet.create({
  status: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 10, minHeight: 48, flexWrap: 'wrap' },
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 16 },
  sheet: { borderRadius: 16, padding: 16, gap: 10, maxWidth: 420, width: '100%', alignSelf: 'center' },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, paddingHorizontal: 12, borderWidth: 1, borderRadius: 10 },
});

/** Any error on this screen shows "Something went wrong / Try again" here, and the rest of the app keeps working. */
export { ScreenErrorBoundary as ErrorBoundary } from '@/components/ScreenErrorBoundary';
