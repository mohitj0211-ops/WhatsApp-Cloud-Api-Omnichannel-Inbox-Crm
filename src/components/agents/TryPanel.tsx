/** A practice chat: the real agent answers, but nothing is sent on WhatsApp and no step really runs. */
import { BookOpen, RotateCcw, Send, Wrench } from 'lucide-react-native';
import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { Button, Card, Row, Text } from '@/components/ui';
import { TOOL_INFO, testAgent, type Agent, type TestReply } from '@/services/agents';
import { useTheme } from '@/theme/ThemeProvider';

type Msg = { r: 'user' | 'assistant'; t: string; info?: TestReply };

const argText = (a: Record<string, unknown>) =>
  Object.entries(a)
    .filter(([k, v]) => k !== 'crm' && v !== undefined && v !== '')
    .map(([k, v]) => `${k}: ${typeof v === 'object' ? Object.entries(v as Record<string, unknown>).map(([x, y]) => `${x} ${String(y)}`).join(', ') : String(v)}`)
    .join(' · ');

export function TryPanel({ channelId, agent, aiReady }: { channelId: string; agent: Agent; aiReady: boolean }) {
  const { colors } = useTheme();
  const [msgs, setMsgs] = useState<Msg[]>(agent.greeting ? [{ r: 'assistant', t: agent.greeting }] : []);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<{ text: string; why: string } | null>(null);

  const send = async (again?: string) => {
    const t = (again ?? text).trim();
    if (!t || busy) return;
    if (!again) setText('');
    setFailed(null);
    const history = msgs.map(({ r, t: m }) => ({ r, t: m }));
    setMsgs((m) => [...m, { r: 'user', t }]);
    setBusy(true);
    try {
      // Only what shapes the answer is sent (not the conversations or the exam).
      const draft: Partial<Agent> = {
        name: agent.name, role: agent.role, business: agent.business, tone: agent.tone, language: agent.language, goals: agent.goals, dos: agent.dos, donts: agent.donts,
        greeting: agent.greeting, skills: agent.skills, guardrails: agent.guardrails,
      };
      const r = await testAgent(channelId, agent.id, t, history, draft);
      setMsgs((m) => [...m, { r: 'assistant', t: r.reply || '(no message)', info: r }]);
    } catch (e) {
      // Take the unanswered message back out, so trying again doesn't send it twice.
      setMsgs((m) => (m.length && m[m.length - 1].r === 'user' && m[m.length - 1].t === t ? m.slice(0, -1) : m));
      setFailed({ text: t, why: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ gap: 12 }}>
      <Card>
        <Row style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}>
            <Text variant="h3">Try it</Text>
            <Text variant="caption" tone="muted">Chat as a customer. It uses your latest changes, even ones you haven’t saved yet. Nothing is sent on WhatsApp and nothing is really saved, tagged or paid.</Text>
          </View>
          <Button size="sm" variant="ghost" icon={<RotateCcw size={16} color={colors.textMuted} />} title="Start over" onPress={() => { setMsgs(agent.greeting ? [{ r: 'assistant', t: agent.greeting }] : []); setFailed(null); }} />
        </Row>
        {!aiReady ? <Text variant="caption" tone="warning" style={{ marginTop: 8 }}>Connect an AI provider in Bots → Connections to try your agent.</Text> : null}
      </Card>

      <View style={{ gap: 8 }}>
        {msgs.map((m, i) => (
          <View key={i} style={{ alignItems: m.r === 'user' ? 'flex-end' : 'flex-start', gap: 4 }}>
            <View style={[st.bubble, m.r === 'user' ? { backgroundColor: colors.primary } : { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1 }]}>
              <Text style={{ color: m.r === 'user' ? colors.onPrimary : colors.text }}>{m.t}</Text>
            </View>
            {m.info?.aiProblem ? <Text variant="caption" tone="danger">Your AI connection isn’t working: {m.info.aiProblem}. Fix it in Bots → Connections.</Text> : null}
            {m.info ? <Behind info={m.info} /> : null}
          </View>
        ))}
        {busy ? <Text variant="caption" tone="muted">Typing…</Text> : null}
        {failed ? (
          <View style={{ alignItems: 'flex-end', gap: 4 }}>
            <View style={[st.bubble, { backgroundColor: colors.surfaceAlt, borderColor: colors.danger, borderWidth: 1 }]}>
              <Text>{failed.text}</Text>
            </View>
            <Text variant="caption" tone="danger">Couldn’t get a reply. {failed.why}</Text>
            <Row gap={6}>
              <Button size="sm" title="Try again" icon={<RotateCcw size={14} color={colors.onPrimary} />} onPress={() => void send(failed.text)} />
              <Button size="sm" variant="ghost" title="Discard" onPress={() => setFailed(null)} />
            </Row>
          </View>
        ) : null}
      </View>

      <Row>
        <TextInput
          value={text}
          onChangeText={setText}
          onSubmitEditing={() => void send()}
          placeholder="Write as a customer…"
          placeholderTextColor={colors.textFaint}
          style={[st.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
        />
        <Button icon={<Send size={18} color={colors.onPrimary} />} title="Send" loading={busy} disabled={!text.trim()} onPress={() => void send()} />
      </Row>
    </View>
  );
}

/** Under each reply: what it read and what it would have done. */
function Behind({ info }: { info: TestReply }) {
  const { colors } = useTheme();
  if (!info.knowledge.length && !info.actions.length && !info.note) return null;
  return (
    <View style={[st.behind, { backgroundColor: colors.surfaceAlt }]}>
      {info.knowledge.length ? (
        <Row style={{ alignItems: 'flex-start' }} gap={6}>
          <BookOpen size={14} color={colors.textMuted} />
          <Text variant="micro" tone="muted" style={{ flex: 1 }}>Read: {[...new Set(info.knowledge.map((k) => k.title))].join(', ')}</Text>
        </Row>
      ) : null}
      {info.actions.map((a, i) => (
        <Row key={i} style={{ alignItems: 'flex-start' }} gap={6}>
          <Wrench size={14} color={colors.primary} />
          <Text variant="micro" style={{ flex: 1 }}>
            Would {(TOOL_INFO[a.tool]?.title ?? a.tool).toLowerCase()}
            {argText(a.args) ? ` (${argText(a.args)})` : ''}
          </Text>
        </Row>
      ))}
      {info.handover ? <Text variant="micro" tone="warning">The chat would now go to your team and the agent would stop replying.</Text> : null}
      {info.ended && !info.handover ? <Text variant="micro" tone="muted">The agent would stop here.</Text> : null}
      {info.note ? <Text variant="micro" tone="muted">{info.note}</Text> : null}
    </View>
  );
}

const st = StyleSheet.create({
  bubble: { maxWidth: '85%', borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8 },
  behind: { maxWidth: '85%', borderRadius: 10, padding: 8, gap: 4 },
  input: { flex: 1, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 },
});
