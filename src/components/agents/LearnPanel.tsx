/**
 * An agent that gets better over time: questions it couldn't answer (one-tap “Add answer”),
 * “Correct this” on its replies, passing chats to another agent, and what it remembers about a customer.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Brain, CheckCircle2, MessageCircleQuestion, Pencil, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Card, Row, Text } from '@/components/ui';
import { confirmAction, showAlert } from '@/lib/dialog';
import { toast } from '@/lib/toast';
import {
  agentKeys, agentMemory, answerUnanswered, clearAgentMemory, correctReply, dismissUnanswered, listAgents, listUnanswered, memoryKey, unansweredKey,
  type AgentSkills, type AgentTurn,
} from '@/services/agents';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';

import { Field, Pills, ToggleCard } from './parts';

const ago = (ms: number) => {
  const m = Math.round((Date.now() - ms) / 60000);
  if (m < 60) return m <= 1 ? 'just now' : `${m} minutes ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} hour${h === 1 ? '' : 's'} ago`;
  const d = Math.round(h / 24);
  return `${d} day${d === 1 ? '' : 's'} ago`;
};

/** Questions customers asked that the agent couldn't answer, most asked first, each with “Add answer”. */
export function UnansweredCard({ channelId, agentId, onChanged }: { channelId: string; agentId: string; onChanged?: () => void }) {
  const { colors } = useTheme();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: unansweredKey(channelId, agentId), queryFn: () => listUnanswered(channelId, agentId), refetchInterval: 60000 });
  const [open, setOpen] = useState<string | null>(null);
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const items = q.data?.items ?? [];

  const save = async (uid: string) => {
    if (answer.trim().length < 2) { showAlert('Write the answer', 'Write the answer your agent should give to this question.'); return; }
    setBusy(true);
    try {
      const r = await answerUnanswered(channelId, agentId, uid, answer.trim());
      qc.setQueryData(unansweredKey(channelId, agentId), r);
      setOpen(null); setAnswer('');
      toast('Answer added');
      showAlert('Answer added', r.message);
      onChanged?.();
    } catch (e) {
      showAlert('Could not save', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const dismiss = async (uid: string) => {
    try { qc.setQueryData(unansweredKey(channelId, agentId), await dismissUnanswered(channelId, agentId, uid)); }
    catch (e) { showAlert('Could not remove it', (e as Error).message); }
  };

  return (
    <Card style={{ gap: 10 }}>
      <Row gap={8}>
        <MessageCircleQuestion size={18} color={colors.primary} />
        <Text variant="h3" style={{ flex: 1 }}>Questions it couldn’t answer</Text>
      </Row>
      <Text variant="caption" tone="muted">
        When a customer asks something your agent doesn’t know, it shows up here. Add the answer once and it will use it from then on.
      </Text>
      {q.isLoading ? <Text tone="muted">Loading…</Text> : null}
      {q.isError ? <Text tone="danger">{(q.error as Error).message}</Text> : null}
      {q.data && !items.length ? (
        <Row gap={6}>
          <CheckCircle2 size={16} color={colors.success} />
          <Text variant="caption" tone="success">
            Nothing waiting.{q.data.answered ? ` You have added ${q.data.answered} answer${q.data.answered === 1 ? '' : 's'} so far.` : ''}
          </Text>
        </Row>
      ) : null}
      {items.map((u) => (
        <View key={u.id} style={{ gap: 6, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10 }}>
          <Text variant="bodyStrong">“{u.question}”</Text>
          <Text variant="micro" tone="muted">
            {u.fromExamOnly ? 'From the exam' : `Asked ${u.count} time${u.count === 1 ? '' : 's'}`} · last {ago(u.last)}
            {u.again ? ' · asked again after you added an answer' : ''}
          </Text>
          {u.examples.length > 1 ? <Text variant="micro" tone="muted">Also asked as: {u.examples.filter((x) => x !== u.question).map((x) => `“${x}”`).join(', ')}</Text> : null}
          {open === u.id ? (
            <View style={{ gap: 8 }}>
              <Field label="The answer" value={answer} onChange={setAnswer} lines={3} placeholder="Yes, there is free parking in the basement." />
              <Row gap={8}>
                <Button size="sm" title="Save answer" loading={busy} onPress={() => void save(u.id)} />
                <Button size="sm" variant="ghost" title="Cancel" onPress={() => { setOpen(null); setAnswer(''); }} />
              </Row>
            </View>
          ) : (
            <Row gap={8}>
              <Button size="sm" title="Add answer" onPress={() => { setOpen(u.id); setAnswer(''); }} />
              <Button size="sm" variant="ghost" title="Not needed" onPress={() => void dismiss(u.id)} />
            </Row>
          )}
        </View>
      ))}
    </Card>
  );
}

/** “Correct this” under one of the agent's replies in Conversations. */
export function CorrectReply({ channelId, agentId, runId, index, turn, onSaved }: {
  channelId: string; agentId: string; runId: string; index: number; turn: AgentTurn; onSaved?: () => void;
}) {
  const { colors } = useTheme();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [answer, setAnswer] = useState('');
  const [rule, setRule] = useState<'' | 'always' | 'never'>('');
  const [ruleText, setRuleText] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(turn.corrected ?? null);
  if (!turn.in || !turn.out) return null;

  const save = async () => {
    if (answer.trim().length < 2) { showAlert('Write the right reply', 'Write what your agent should have said.'); return; }
    if (rule && ruleText.trim().length < 3) { showAlert('Write the rule', rule === 'always' ? 'Write what it should always do.' : 'Write what it should never do.'); return; }
    setBusy(true);
    try {
      const r = await correctReply(channelId, agentId, { run: runId, turn: index, answer: answer.trim(), ...(rule ? { rule, ruleText: ruleText.trim() } : {}) });
      setDone(r.turn.corrected ?? { at: Date.now(), answer: answer.trim() });
      setOpen(false);
      void qc.invalidateQueries({ queryKey: agentKeys.one(channelId, agentId) });
      void qc.invalidateQueries({ queryKey: agentKeys.readiness(channelId, agentId) });
      showAlert('Thanks, it learned that', r.message);
      onSaved?.();
    } catch (e) {
      showAlert('Could not save', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (done && !open) {
    return (
      <Row gap={4} style={{ alignItems: 'flex-start' }}>
        <CheckCircle2 size={12} color={colors.success} style={{ marginTop: 2 }} />
        <Text variant="micro" tone="success" style={{ flex: 1 }}>Corrected: “{done.answer}”{done.ruleText ? ` · Rule: ${done.ruleText}` : ''}</Text>
      </Row>
    );
  }
  if (!open) {
    return (
      <Button size="sm" variant="ghost" title="Correct this" icon={<Pencil size={14} color={colors.primary} />} style={{ alignSelf: 'flex-start' }} onPress={() => { setOpen(true); setAnswer(''); }} />
    );
  }
  return (
    <View style={{ gap: 8, padding: 10, borderRadius: 10, borderWidth: 1, borderColor: colors.border }}>
      <Field label="What should it have said?" hint="It will use this answer when customers ask the same thing." value={answer} onChange={setAnswer} lines={3} placeholder="Our clinic opens at 10 am, Monday to Saturday." />
      <Text variant="bodyStrong">Is this also a rule for how it behaves?</Text>
      <Pills
        options={[{ value: '', label: 'No, just this answer' }, { value: 'always', label: 'Always do…' }, { value: 'never', label: 'Never do…' }]}
        value={[rule]}
        onChange={([v]) => setRule((v ?? '') as '' | 'always' | 'never')}
      />
      {rule ? <Field label={rule === 'always' ? 'It should always' : 'It should never'} value={ruleText} onChange={setRuleText} placeholder={rule === 'always' ? 'Ask for the patient’s name first' : 'Promise a time slot'} /> : null}
      <Text variant="micro" tone="muted">After a correction, run the exam again before you put this agent live.</Text>
      <Row gap={8}>
        <Button size="sm" title="Save correction" loading={busy} onPress={() => void save()} />
        <Button size="sm" variant="ghost" title="Cancel" onPress={() => setOpen(false)} />
      </Row>
    </View>
  );
}

/** Skill: pass the chat to another AI agent on this number. */
export function PassAgentSkill({ channelId, selfId, skills, onChange }: { channelId: string; selfId?: string; skills: AgentSkills; onChange: (s: AgentSkills) => void }) {
  const list = useQuery({ queryKey: agentKeys.list(channelId), queryFn: () => listAgents(channelId) });
  const pa = skills.passAgent ?? {};
  const others = (list.data?.agents ?? []).filter((a) => a.id !== selfId);
  const set = (v: AgentSkills['passAgent']) => onChange({ ...skills, passAgent: v });
  return (
    <ToggleCard
      title="Pass to another AI agent"
      body="Hands the chat to another of your AI agents when the customer needs that one, for example from Sales to Support. The other agent must be switched on."
      on={!!pa.on}
      onChange={(on) => set({ ...pa, on })}
      note={pa.on && !others.length ? 'Make another AI agent first.' : pa.on && !(pa.agents ?? []).length ? 'Choose the agents it may pass chats to.' : undefined}
    >
      <Pills
        multi
        options={others.map((a) => ({ value: a.id, label: a.name }))}
        value={(pa.agents ?? []).map((a) => a.id)}
        onChange={(ids) => set({ ...pa, agents: ids.map((id) => { const old = (pa.agents ?? []).find((a) => a.id === id); return { id, name: others.find((a) => a.id === id)?.name ?? old?.name ?? id, when: old?.when }; }) })}
      />
      {(pa.agents ?? []).map((a, i) => (
        <Field key={a.id} label={`When to pass to ${a.name}`} value={a.when ?? ''} onChange={(when) => set({ ...pa, agents: (pa.agents ?? []).map((x, j) => (j === i ? { ...x, when } : x)) })} placeholder="When an existing customer has a problem" />
      ))}
    </ToggleCard>
  );
}

/** On a contact: what each AI agent remembers from earlier chats, with “Forget”. */
export function AgentMemoryCard({ phone }: { phone?: string | null }) {
  const { colors } = useTheme();
  const { channelId } = useWhatsAppConfig();
  const n = String(phone ?? '').replace(/\D/g, '');
  const qc = useQueryClient();
  const q = useQuery({ queryKey: memoryKey(channelId, n), queryFn: () => agentMemory(channelId!, n), enabled: !!channelId && n.length >= 10, retry: false });
  const notes = q.data?.notes ?? [];
  if (!channelId || !notes.length) return null;
  const forget = async (agentId?: string) => {
    const ok = await confirmAction({ title: 'Forget this?', message: 'The AI agent will start fresh with this customer next time. Their contact details are not changed.', confirmText: 'Forget', cancelText: 'Cancel', destructive: true });
    if (!ok) return;
    try { await clearAgentMemory(channelId, n, agentId); void qc.invalidateQueries({ queryKey: memoryKey(channelId, n) }); toast('Forgotten'); }
    catch (e) { showAlert('Could not do that', (e as Error).message); }
  };
  return (
    <Card style={{ gap: 8 }}>
      <Row gap={8}>
        <Brain size={16} color={colors.primary} />
        <Text variant="bodyStrong" style={{ flex: 1 }}>What your AI agents remember</Text>
      </Row>
      <Text variant="micro" tone="muted">A short note from earlier chats, so the agent doesn’t ask again next time.</Text>
      {notes.map((x) => (
        <View key={x.agentId} style={{ gap: 4, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8 }}>
          <Row>
            <Text variant="caption" weight="700" style={{ flex: 1 }}>{x.agent} · {ago(x.at)}</Text>
            <Button size="sm" variant="ghost" title="Forget" icon={<Trash2 size={14} color={colors.danger} />} onPress={() => void forget(x.agentId)} />
          </Row>
          <Text variant="caption" selectable>{x.text}</Text>
        </View>
      ))}
    </Card>
  );
}
