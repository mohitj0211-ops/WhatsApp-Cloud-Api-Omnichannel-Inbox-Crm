/** A practice chat: the real agent answers, but nothing is sent on WhatsApp and no step really runs. */
import { BookOpen, RotateCcw, Send, Wrench } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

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
  const { colors, scheme } = useTheme();
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  // WhatsApp's own chat colours, so the practice chat looks like the real thing.
  const wall = scheme === 'dark' ? '#0B141A' : '#EFE7DD';
  const inBub = scheme === 'dark' ? '#202C33' : '#FFFFFF';
  const outBub = scheme === 'dark' ? '#005C4B' : '#D9FDD3';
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
      // Off-topic answers in a row so far (the time-pass guard counts them, as on WhatsApp).
      let offTopicRun = 0;
      for (const m of [...msgs].reverse()) { if (m.r !== 'assistant') continue; if (m.info?.offTopic && !m.info.ended) offTopicRun++; else break; }
      const r = await testAgent(channelId, agent.id, t, history, draft, offTopicRun);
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
        <Text variant="micro" tone="muted" style={{ marginTop: 6 }}>Daily limits only apply on WhatsApp.</Text>
        {!aiReady ? <Text variant="caption" tone="warning" style={{ marginTop: 8 }}>Connect an AI provider in Bots → Connections to try your agent.</Text> : null}
      </Card>

      <View style={[st.chat, { borderColor: colors.border }]}>
        <View style={[st.chatTop, { backgroundColor: scheme === 'dark' ? '#202C33' : '#075E54' }]}>
          <View style={st.chatAvatar}><Text style={{ color: '#fff', fontWeight: '700' }}>{(agent.name || 'A').slice(0, 1).toUpperCase()}</Text></View>
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong" style={{ color: '#fff' }} numberOfLines={1}>{agent.name || 'Your agent'}</Text>
            <Text variant="micro" style={{ color: '#d1fae5' }}>{busy ? 'typing…' : 'practice chat · nothing is sent'}</Text>
          </View>
        </View>
        <ScrollView ref={scroll} style={{ backgroundColor: wall, height: 440 }} contentContainerStyle={{ padding: 12, gap: 8 }} onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}>
          {!msgs.length && !failed ? (
            <View style={[st.note, { backgroundColor: scheme === 'dark' ? '#1f2c34' : '#FFF5C4' }]}>
              <Text variant="micro" style={{ color: scheme === 'dark' ? '#e9edef' : '#54400b' }}>Write the way a customer would, e.g. “What are your fees?” or “Can I book for Saturday?”</Text>
            </View>
          ) : null}
          {msgs.map((m, i) => (
            <View key={i} style={{ alignItems: m.r === 'user' ? 'flex-end' : 'flex-start', gap: 4 }}>
              <View style={[st.bubble, { backgroundColor: m.r === 'user' ? outBub : inBub }, m.r === 'user' ? { borderTopRightRadius: 2 } : { borderTopLeftRadius: 2 }]}>
                <Text style={{ color: colors.text, fontSize: 14.5, lineHeight: 20 }}>{m.t}</Text>
              </View>
              {m.info ? <Behind info={m.info} /> : null}
            </View>
          ))}
          {busy ? (
            <View style={[st.bubble, { backgroundColor: inBub, alignSelf: 'flex-start', borderTopLeftRadius: 2 }]}>
              <Text variant="caption" tone="muted">typing…</Text>
            </View>
          ) : null}
          {failed ? (
            <View style={{ alignItems: 'flex-end', gap: 4 }}>
              <View style={[st.bubble, { backgroundColor: outBub, borderColor: colors.danger, borderWidth: 1, borderTopRightRadius: 2 }]}>
                <Text style={{ color: colors.text }}>{failed.text}</Text>
              </View>
              <Text variant="caption" tone="danger">Couldn’t get a reply. {failed.why}</Text>
              <Row gap={6}>
                <Button size="sm" title="Try again" icon={<RotateCcw size={14} color={colors.onPrimary} />} onPress={() => void send(failed.text)} />
                <Button size="sm" variant="ghost" title="Discard" onPress={() => setFailed(null)} />
              </Row>
            </View>
          ) : null}
        </ScrollView>
        <View style={[st.bar, { backgroundColor: scheme === 'dark' ? '#1f2c34' : '#F0F2F5' }]}>
          <TextInput
            value={text}
            onChangeText={setText}
            onSubmitEditing={() => void send()}
            blurOnSubmit={false}
            accessibilityLabel="Message as a customer"
            placeholder="Write as a customer…"
            placeholderTextColor={colors.textFaint}
            style={[st.input, { color: colors.text, backgroundColor: inBub }]}
          />
          <Pressable onPress={() => void send()} disabled={!text.trim() || busy} accessibilityRole="button" accessibilityLabel="Send" style={[st.send, { opacity: !text.trim() || busy ? 0.5 : 1 }]}>
            <Send size={18} color="#fff" />
          </Pressable>
        </View>
      </View>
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
  bubble: { maxWidth: '85%', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7 },
  chat: { borderWidth: 1, borderRadius: 16, overflow: 'hidden' },
  chatTop: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 10 },
  chatAvatar: { width: 34, height: 34, borderRadius: 17, backgroundColor: '#25D366', alignItems: 'center', justifyContent: 'center' },
  note: { alignSelf: 'center', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5, maxWidth: '90%' },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 8 },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: '#00A884', alignItems: 'center', justifyContent: 'center' },
  behind: { maxWidth: '85%', borderRadius: 10, padding: 8, gap: 4 },
  input: { flex: 1, borderRadius: 22, paddingHorizontal: 16, paddingVertical: 11, fontSize: 15 },
});
