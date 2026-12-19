/** Putting the agent to work (Off / Test / Live and when it starts), its conversations and its numbers. */
import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, ChevronDown, ChevronUp, CircleAlert, Search } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Button, Card, Row, StatTile, Text } from '@/components/ui';
import { agentKeys, agentRuns, TOOL_INFO, type Agent, type AgentMode, type AgentRun, type ToolName } from '@/services/agents';
import { useTheme } from '@/theme/ThemeProvider';

import { CorrectReply } from './LearnPanel';
import { Lines, ToggleCard } from './parts';

export function GoLivePanel({ agent, onChange, onMode, saving, aiReady, examOk, onOpenExam }: {
  agent: Agent; onChange: (a: Partial<Agent>) => void; onMode: (m: AgentMode) => void; saving: boolean; aiReady: boolean; examOk: boolean; onOpenExam: () => void;
}) {
  const { colors } = useTheme();
  const t = agent.triggers;
  const setT = (p: Partial<Agent['triggers']>) => onChange({ triggers: { ...t, ...p } });
  return (
    <View style={{ gap: 12 }}>
      <Card style={{ gap: 10 }}>
        <Text variant="h3">Who it answers</Text>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {(['off', 'test', 'live'] as const).map((m) => {
            const on = agent.mode === m;
            const c = m === 'live' ? colors.success : m === 'test' ? colors.warning : colors.textMuted;
            return (
              <Pressable
                key={m}
                onPress={() => onMode(m)}
                disabled={saving}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                accessibilityLabel={m === 'off' ? 'Off: not answering anyone' : m === 'test' ? 'Test: only your test numbers' : 'Live: all your customers'}
                style={[st.seg, { borderColor: on ? c : colors.border, backgroundColor: on ? (m === 'live' ? colors.successSoft : m === 'test' ? colors.warningSoft : colors.surfaceAlt) : colors.surface }]}
              >
                <Text variant="bodyStrong" style={{ color: on ? c : colors.text }}>{m === 'off' ? 'Off' : m === 'test' ? 'Test' : 'Live'}</Text>
                <Text variant="micro" tone="muted" center>{m === 'off' ? 'Not answering anyone' : m === 'test' ? 'Only your test numbers' : 'All your customers'}</Text>
              </Pressable>
            );
          })}
        </View>
        <Text variant="caption" tone="muted">
          {agent.mode === 'live'
            ? 'It is answering customers now, whenever one of the starts below matches.'
            : agent.mode === 'test'
              ? 'It only answers the test numbers below. Everyone else is left alone.'
              : 'It answers nobody. Bots and your team work as usual.'}
        </Text>
        {!aiReady ? <Text variant="caption" tone="warning">Connect an AI provider in Bots → Connections before switching it on.</Text> : null}
        {saving ? <Text variant="caption" tone="muted">Saving…</Text> : null}
      </Card>

      <Card style={{ gap: 8, borderWidth: 1, borderColor: examOk ? colors.success : colors.warning }}>
        <Row>
          {examOk ? <CheckCircle2 size={18} color={colors.success} /> : <CircleAlert size={18} color={colors.warning} />}
          <Text variant="bodyStrong" style={{ flex: 1 }}>{examOk ? 'Passed the exam: it can go live' : 'Live needs a passed exam'}</Text>
        </Row>
        <Text variant="caption" tone="muted">
          To keep your customers safe, an agent can only go live after it passes the exam on its current setup. The exam checks it doesn’t make things up, doesn’t say something is booked or paid when it isn’t, can’t be tricked into discounts, and hands over to your team when it should. If you change the agent, run the exam again. Test mode works any time.
        </Text>
        {!examOk ? <Button size="sm" title="Open the exam" style={{ alignSelf: 'flex-start' }} onPress={onOpenExam} /> : null}
      </Card>

      <Card style={{ gap: 10 }}>
        <Lines label="Test numbers" hint="With country code, for example 919876543210. In Test mode it answers only these." items={agent.testNumbers} onChange={(testNumbers) => onChange({ testNumbers: testNumbers.map((n) => n.replace(/[^0-9]/g, '')).filter((n) => n.length >= 10) })} placeholder="919876543210" max={10} />
      </Card>

      <Text variant="h3">When it starts a conversation</Text>
      <ToggleCard title="Every new chat" body="Someone writes to you for the first time (or after a long gap) and no bot picks it up." on={t.newChats} onChange={(newChats) => setT({ newChats })} />
      <ToggleCard title="Let the AI decide" body="For a new chat, the AI reads the customer’s first message and picks the best agent (by each agent’s job) among the agents that have this on. Useful with two or more agents, like Sales and Support. Only one agent ever answers a chat." on={!!t.aiPick} onChange={(aiPick) => setT({ aiPick })} />
      <ToggleCard title="Any message no bot answers" body="It takes every message your bots don’t handle. Your bots always go first." on={t.anyMessage} onChange={(anyMessage) => setT({ anyMessage })} />
      <Card>
        <Lines label="Keywords" hint="When a message contains one of these words, it starts, even if a bot would answer." items={t.keywords} onChange={(keywords) => setT({ keywords: keywords.map((k) => k.toLowerCase()) })} placeholder="fees" max={30} />
      </Card>
      <Card>
        <Text variant="bodyStrong">From a bot</Text>
        <Text variant="caption" tone="muted">In any bot, add the step “Hand over to AI agent” and choose this agent. The agent can also hand back to a bot or to your team.</Text>
      </Card>
    </View>
  );
}

const STATUS: Record<AgentRun['status'], string> = { active: 'Talking now', handed_over: 'Handed to your team', to_bot: 'Passed to a bot', to_agent: 'Passed to another AI agent', finished: 'Finished', ended: 'Ended (quiet)', stopped: 'Stopped' };
export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** How a conversation started, in a short line ("Keyword: <whole message>" from older records included). */
const startedBy = (why: string) => {
  const m = /^Keyword: ([\s\S]*)$/.exec(why);
  if (!m) return why;
  const t = m[1].trim();
  return `Started by: “${t.length > 40 ? `${t.slice(0, 40)}…` : t}”`;
};
const SENTENCE: Partial<Record<ToolName, string>> = {
  handover: 'Handed the chat to your team',
  back_to_bot: 'Passed the chat back to the bot',
  start_bot: 'Passed the chat to a bot',
  end_chat: 'Marked the chat done',
};
/** One thing the agent did, as a plain sentence. */
const activity = (a: { tool: ToolName; result?: string; error?: string }) => {
  const title = TOOL_INFO[a.tool]?.title ?? 'Do something';
  if (a.error) return `Couldn’t ${title.charAt(0).toLowerCase()}${title.slice(1)}: ${a.error}`;
  return SENTENCE[a.tool] ?? a.result ?? title;
};
const when = (ms: number) => new Date(ms).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });

export function HistoryPanel({ channelId, agent, onLearned }: { channelId: string; agent: Agent; /** A reply was corrected: the agent's knowledge, rules and exam state changed. */ onLearned?: () => void }) {
  const { colors } = useTheme();
  const [q, setQ] = useState('');
  const [find, setFind] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const runs = useQuery({ queryKey: [...agentKeys.runs(channelId, agent.id), find], queryFn: () => agentRuns(channelId, agent.id, find), refetchInterval: 20000 });
  const s = agent.stats;
  const days = Object.entries(s?.days ?? {}).sort(([a], [b]) => (a < b ? 1 : -1)).slice(0, 14);
  // Hand-overs also happen without the AI's action (words like “person”, reply limits): count them all, so the numbers agree.
  const tools = Object.entries({ ...(s?.tools ?? {}), handover: s?.handovers ?? 0 }).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  return (
    <View style={{ gap: 12 }}>
      <Row style={{ flexWrap: 'wrap' }}>
        <StatTile style={{ flex: 1, minWidth: 140 }} value={String(s?.conversations ?? 0)} label="Conversations" />
        <StatTile style={{ flex: 1, minWidth: 140 }} value={String(s?.replies ?? 0)} label="Replies sent" />
        <StatTile style={{ flex: 1, minWidth: 140 }} value={String(s?.handovers ?? 0)} label="Handed to your team" />
        <StatTile style={{ flex: 1, minWidth: 140 }} value={s?.conversations ? `${Math.round(100 - (100 * (s.handovers || 0)) / s.conversations)}%` : '–'} label="Handled without help" />
      </Row>

      {tools.length || days.length ? (
        <Card style={{ gap: 6 }}>
          {tools.length ? <Text variant="bodyStrong">What it did</Text> : null}
          {tools.map(([k, n]) => (
            <Row key={k} style={{ justifyContent: 'space-between' }}>
              <Text variant="caption">{TOOL_INFO[k as ToolName]?.title ?? k}</Text>
              <Text variant="caption" tone="muted">{n}</Text>
            </Row>
          ))}
          {days.length ? <Text variant="bodyStrong" style={{ marginTop: 8 }}>By day</Text> : null}
          {days.map(([d, v]) => (
            <Row key={d} style={{ justifyContent: 'space-between' }}>
              <Text variant="caption">{new Date(d).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</Text>
              <Text variant="caption" tone="muted">{plural(v.conversations, 'chat')} · {plural(v.replies, 'reply', 'replies')} · {v.handovers} handed over</Text>
            </Row>
          ))}
        </Card>
      ) : null}

      <Card style={{ gap: 8 }}>
        <Text variant="h3">Conversations</Text>
        <Row>
          <TextInput
            value={q}
            onChangeText={setQ}
            onSubmitEditing={() => setFind(q.trim())}
            placeholder="Search by name or number"
            placeholderTextColor={colors.textFaint}
            style={[st.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
          />
          <Button size="sm" variant="secondary" icon={<Search size={16} color={colors.primaryText} />} title="Search" onPress={() => setFind(q.trim())} />
        </Row>
        {runs.isLoading ? <Text tone="muted">Loading…</Text> : null}
        {runs.isError ? <Text tone="danger">{(runs.error as Error).message}</Text> : null}
        {runs.data && !runs.data.runs.length ? <Text tone="muted">No conversations yet. Try it in Test mode with your own number.</Text> : null}
        {(runs.data?.runs ?? []).map((r) => (
          <View key={r.id} style={[st.run, { borderColor: colors.border }]}>
            <Pressable onPress={() => setOpen(open === r.id ? null : r.id)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong">{r.name || `+${r.n}`}</Text>
                <Text variant="micro" tone="muted">{when(r.at)} · {STATUS[r.status] ?? r.status} · {plural(r.turns.length, 'message')}{r.why ? ` · ${startedBy(r.why)}` : ''}</Text>
              </View>
              {open === r.id ? <ChevronUp size={18} color={colors.textMuted} /> : <ChevronDown size={18} color={colors.textMuted} />}
            </Pressable>
            {open === r.id ? (
              <View style={{ gap: 8, marginTop: 8 }}>
                {r.turns.map((t, i) => (
                  <View key={i} style={{ gap: 4 }}>
                    {t.in ? <Text variant="caption"><Text variant="caption" tone="muted">Customer: </Text>{t.in}</Text> : null}
                    {t.out ? <Text variant="caption"><Text variant="caption" tone="primary">{agent.name}: </Text>{t.out}</Text> : null}
                    {t.out && t.in ? <CorrectReply channelId={channelId} agentId={agent.id} runId={r.id} index={i} turn={t} onSaved={onLearned} /> : null}
                    {t.knowledge.length ? <Text variant="micro" tone="muted">Read: {t.knowledge.join(', ')}</Text> : null}
                    {t.actions.map((a, j) => (
                      <Text key={j} variant="micro" tone={a.error ? 'danger' : 'muted'}>
                        {activity(a)}
                      </Text>
                    ))}
                    {t.note ? <Text variant="micro" tone="muted">{t.note}</Text> : null}
                  </View>
                ))}
                {r.note ? <Text variant="micro" tone="muted">{r.note}</Text> : null}
              </View>
            ) : null}
          </View>
        ))}
      </Card>
    </View>
  );
}

const st = StyleSheet.create({
  seg: { flex: 1, borderWidth: 1.5, borderRadius: 12, paddingVertical: 10, paddingHorizontal: 6, alignItems: 'center', gap: 2, minHeight: 56, justifyContent: 'center' },
  input: { flex: 1, borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8, fontSize: 15 },
  run: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 10 },
});
