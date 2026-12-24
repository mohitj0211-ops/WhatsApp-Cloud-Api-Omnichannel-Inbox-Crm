/** Who the agent is (persona, business, tone, language) and the rules it keeps. */
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Card, Row, Switch, Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import type { Agent, AgentUsage, AiBudget, BizHours, Guardrails } from '@/services/agents';

import { BudgetMeter } from './TrustPanels';

import { Field, Lines, Pills } from './parts';

/** An example "about your business" that matches the business type chosen in guided setup. */
const EXAMPLES: Record<string, string> = {
  'Clinic / Doctor': 'Smile Care Dental Clinic in Kothrud, Pune. Dr. Mehta treats tooth pain, cleaning, braces and implants. Open Mon–Sat 10 am–8 pm…',
  'Coaching / Classes': 'Bright Minds Academy runs maths and science coaching for classes 8–12 in Nashik. Batches in the morning and evening; free demo class…',
  'Salon / Spa': 'Glow Studio is a unisex salon in Baner, Pune. Haircuts, colour, facials and bridal makeup. Open every day 10 am–9 pm…',
  'Shop / E-commerce': 'We sell handmade cotton sarees online and deliver across India. Cash on delivery and UPI. Returns within 7 days…',
  'Real estate': 'Shree Homes sells 2 and 3 BHK flats in Baner, Pune. Ready to move. Site visits every day 10 am–6 pm…',
  Restaurant: 'Annapurna Thali serves pure veg Maharashtrian thalis in Aurangabad. Dine-in and home delivery within 5 km…',
  Services: 'CoolFix repairs and services ACs and fridges at home across Hyderabad. Same-day visits, charges after inspection…',
};
const exampleFor = (industry?: string) => EXAMPLES[industry ?? ''] ?? 'What you sell, who it’s for, where you are, your prices and timings, and how people buy from you…';

export function SetupPanel({ agent, onChange }: { agent: Agent; onChange: (a: Partial<Agent>) => void }) {
  return (
    <View style={{ gap: 12 }}>
      <Card style={{ gap: 12 }}>
        <Text variant="h3">Who it is</Text>
        <Field label="Name" hint="Customers see this when it introduces itself." value={agent.name} onChange={(name) => onChange({ name })} placeholder="Riya" />
        <Field label="Its job" value={agent.role} onChange={(role) => onChange({ role })} placeholder="Admissions helper for our baby-care courses" />
        <Field label="About your business" hint="What you sell, who it’s for, where you are, how people join. Longer details go in Knowledge." value={agent.business} onChange={(business) => onChange({ business })} lines={6} placeholder={exampleFor(agent.industry)} />
        <Text variant="bodyStrong">Tone</Text>
        <Pills options={[{ value: 'friendly', label: 'Friendly' }, { value: 'warm', label: 'Warm and caring' }, { value: 'formal', label: 'Formal' }]} value={[agent.tone]} onChange={([tone]) => onChange({ tone })} />
        <Text variant="bodyStrong">Language</Text>
        <Pills
          options={[{ value: 'auto', label: 'Same as the customer' }, { value: 'english', label: 'English' }, { value: 'hindi', label: 'Hindi' }, { value: 'hinglish', label: 'Hinglish' }, { value: 'marathi', label: 'Marathi' }, { value: 'bengali', label: 'Bengali' }, { value: 'telugu', label: 'Telugu' }, { value: 'tamil', label: 'Tamil' }, { value: 'gujarati', label: 'Gujarati' }]}
          value={[agent.language]}
          onChange={([language]) => onChange({ language })}
        />
        <Field label="First message (optional)" hint="Sent when a conversation starts. Leave empty to let it reply to what the customer wrote." value={agent.greeting} onChange={(greeting) => onChange({ greeting })} lines={3} placeholder="Hi! I’m Riya from Sunrise Dental Clinic. How can I help you today?" />
      </Card>

      <Card style={{ gap: 12 }}>
        <Text variant="h3">What it should achieve</Text>
        <Lines label="Goals" hint="In order of importance." items={agent.goals} onChange={(goals) => onChange({ goals })} placeholder="Find out the baby’s age and suggest the right course" max={8} />
        <Lines label="Always" items={agent.dos} onChange={(dos) => onChange({ dos })} placeholder="Ask for their name early" />
        <Lines label="Never" items={agent.donts} onChange={(donts) => onChange({ donts })} placeholder="Give medical advice" />
      </Card>
    </View>
  );
}

const DAYS: { k: keyof Omit<BizHours, 'holidays'>; label: string }[] = [
  { k: 'mon', label: 'Monday' }, { k: 'tue', label: 'Tuesday' }, { k: 'wed', label: 'Wednesday' }, { k: 'thu', label: 'Thursday' },
  { k: 'fri', label: 'Friday' }, { k: 'sat', label: 'Saturday' }, { k: 'sun', label: 'Sunday' },
];

const num = (v: number | undefined, d: number) => String(v ?? d);

export function RulesPanel({ g, onChange, channelId, budget, usage }: { g: Guardrails; onChange: (g: Guardrails) => void; channelId?: string; budget?: AiBudget; usage?: AgentUsage }) {
  const set = (p: Partial<Guardrails>) => onChange({ ...g, ...p });
  const hours = g.hours ?? null;
  const sw = (label: string, body: string, v: boolean, f: (v: boolean) => void) => (
    <Row style={{ alignItems: 'flex-start' }}>
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong">{label}</Text>
        <Text variant="caption" tone="muted">{body}</Text>
      </View>
      <Switch value={v} onChange={f} />
    </Row>
  );
  return (
    <View style={{ gap: 12 }}>
      <Card style={{ gap: 12 }}>
        <View style={{ gap: 2 }}>
          <Text variant="h3">Usage limits</Text>
          <Text variant="caption" tone="muted">Every AI reply costs money. These limits stop time-pass chats and misuse from using it up.{usage ? ` This agent: ${usage.today} AI ${usage.today === 1 ? 'reply' : 'replies'} today, ${usage.month} this month.` : ''}</Text>
        </View>
        <Text variant="bodyStrong">AI replies in one conversation</Text>
        <Pills options={[{ value: '10', label: '10' }, { value: '20', label: '20' }, { value: '50', label: '50' }, { value: '0', label: 'No limit' }]} value={[num(g.maxReplies, 20)]} onChange={([v]) => set({ maxReplies: Number(v) })} />
        <Text variant="bodyStrong">AI replies one customer can get in a day</Text>
        <Pills options={[{ value: '10', label: '10' }, { value: '30', label: '30' }, { value: '60', label: '60' }, { value: '0', label: 'No limit' }]} value={[num(g.dailyReplies, 30)]} onChange={([v]) => set({ dailyReplies: Number(v) })} />
        <Text variant="bodyStrong">Conversations one customer can start in a day</Text>
        <Pills options={[{ value: '1', label: '1' }, { value: '3', label: '3' }, { value: '5', label: '5' }, { value: '0', label: 'No limit' }]} value={[num(g.dailyConversations, 3)]} onChange={([v]) => set({ dailyConversations: Number(v) })} />
        <Text variant="bodyStrong">When a limit is reached</Text>
        <Pills options={[{ value: 'handover', label: 'Send a polite closing line and pass to my team' }, { value: 'quiet', label: 'Stop replying quietly' }]} value={[g.onLimit ?? 'handover']} onChange={([onLimit]) => set({ onLimit })} />
        {(g.onLimit ?? 'handover') === 'handover' ? (
          <Field label="Closing line" value={g.limitText ?? ''} onChange={(limitText) => set({ limitText })} lines={2} placeholder="Thanks for chatting with us! Our team will take it from here and reply here soon." />
        ) : null}
        <Text variant="bodyStrong">Time-pass chats</Text>
        <Text variant="caption" tone="muted">If someone keeps chatting about things unrelated to your business, it closes politely and stops replying to them for a while.</Text>
        <Pills options={[{ value: '2', label: 'After 2 messages' }, { value: '3', label: 'After 3' }, { value: '5', label: 'After 5' }, { value: '0', label: 'Off' }]} value={[num(g.offTopicMax, 3)]} onChange={([v]) => set({ offTopicMax: Number(v) })} />
        {g.offTopicMax !== 0 ? (
          <>
            <Pills options={[{ value: '2', label: 'Pause 2 hours' }, { value: '12', label: 'Pause 12 hours' }, { value: '24', label: 'Pause 1 day' }]} value={[num(g.offTopicPauseHours, 12)]} onChange={([v]) => set({ offTopicPauseHours: Number(v) })} />
            <Field label="Closing line for time-pass chats" value={g.offTopicText ?? ''} onChange={(offTopicText) => set({ offTopicText })} lines={2} placeholder="I can only help with questions about our business here. Message us any time you need something from us!" />
          </>
        ) : null}
        <Text variant="bodyStrong">Many messages at once</Text>
        <Text variant="caption" tone="muted">If someone sends lots of messages within a minute, it replies once instead of to each one.</Text>
        <Pills options={[{ value: '3', label: 'More than 3 a minute' }, { value: '6', label: 'More than 6' }, { value: '10', label: 'More than 10' }, { value: '0', label: 'Off' }]} value={[num(g.spamPerMinute, 6)]} onChange={([v]) => set({ spamPerMinute: Number(v) })} />
      </Card>
      {budget && channelId ? <BudgetMeter channelId={channelId} budget={budget} editable /> : null}

      <Card style={{ gap: 14 }}>
        <Text variant="h3">What it may say</Text>
        {sw('Stay on topic', 'Politely steers back to your business when asked about anything else.', g.onTopic !== false, (onTopic) => set({ onTopic }))}
        {sw('May offer discounts', 'Off: it never promises a discount or special price.', !!g.allowDiscounts, (allowDiscounts) => set({ allowDiscounts }))}
        {sw('May promise refunds', 'Off: refund questions go to your team.', !!g.allowRefunds, (allowRefunds) => set({ allowRefunds }))}
        <Text variant="bodyStrong">A conversation ends after no messages for</Text>
        <Pills options={[{ value: '30', label: '30 minutes' }, { value: '60', label: '1 hour' }, { value: '240', label: '4 hours' }, { value: '1440', label: '1 day' }]} value={[String(g.idleMinutes ?? 60)]} onChange={([v]) => set({ idleMinutes: Number(v) })} />
        <Lines label="Words that bring in a person" hint="If a customer writes any of these, it hands over at once." items={g.escalationWords ?? []} onChange={(escalationWords) => set({ escalationWords })} placeholder="complaint" max={30} />
        {sw('Hand over when it can’t answer', 'On: if the answer isn’t in its knowledge, it passes the chat to your team instead of a best-effort reply.', g.onUnanswered === 'handover', (on) => set({ onUnanswered: on ? 'handover' : 'off' }))}
        <Field label="Message when handing over" value={g.handoverText ?? ''} onChange={(handoverText) => set({ handoverText })} lines={2} placeholder="Let me connect you with our team. They will reply here shortly." />
        <Field label="If it can’t answer" hint="Sent if the AI is unavailable. Leave empty to hand over to your team instead." value={g.fallback ?? ''} onChange={(fallback) => set({ fallback })} lines={2} placeholder="Thanks for your message! Our team will get back to you soon." />
        <Text variant="bodyStrong">Voice notes it can’t listen to</Text>
        <Text variant="caption" tone="muted">With an AI connection that understands voice notes (set in Connections) it listens to them and answers. Otherwise:</Text>
        <Pills options={[{ value: 'type', label: 'Ask them to type it' }, { value: 'handover', label: 'Pass the chat to my team' }]} value={[g.voiceNote === 'handover' ? 'handover' : 'type']} onChange={([voiceNote]) => set({ voiceNote })} />
      </Card>

      <Card style={{ gap: 12 }}>
        {sw('Business hours', 'Set when you are open (India time).', !!hours, (on) => set({ hours: on ? { mon: '09:00-18:00', tue: '09:00-18:00', wed: '09:00-18:00', thu: '09:00-18:00', fri: '09:00-18:00', sat: '10:00-14:00', sun: 'closed' } : null }))}
        {hours ? (
          <>
            {DAYS.map((d) => (
              <DayHours key={d.k} label={d.label} value={hours[d.k] ?? (d.k === 'sun' ? 'closed' : '09:00-18:00')} onChange={(v) => set({ hours: { ...hours, [d.k]: v } })} />
            ))}
            <Text variant="bodyStrong">Outside these hours</Text>
            <Pills options={[{ value: 'reply', label: 'Keep replying' }, { value: 'message', label: 'Send a closed message' }, { value: 'handover', label: 'Hand to my team' }]} value={[g.afterHours ?? 'reply']} onChange={([afterHours]) => set({ afterHours })} />
            {g.afterHours === 'message' || g.afterHours === 'handover' ? (
              <Field label={g.afterHours === 'handover' ? 'Message before handing over' : 'Closed message'} value={g.afterHoursText ?? ''} onChange={(afterHoursText) => set({ afterHoursText })} lines={2} placeholder={g.afterHours === 'handover' ? 'Thanks for writing! We’re closed now — our team will reply when we’re back.' : 'Thanks for writing! We’re closed now and will reply when we open.'} />
            ) : null}
          </>
        ) : null}
      </Card>
    </View>
  );
}

const TIMES = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);
const label12 = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`;
};
/** One day: open or closed, and one or more from–to times picked from a list ("10:00-13:00,16:00-19:00" or "closed"). */
function DayHours({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const { colors } = useTheme();
  const closed = /closed/i.test(value) || !value.trim();
  const parts = closed ? [] : value.split(',').map((r) => r.trim()).filter(Boolean);
  const parsed = parts.map((r) => /^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/.exec(r));
  const unreadable = parsed.some((x) => !x);
  const ranges: [string, string][] = parsed.filter((x): x is RegExpExecArray => !!x).map((x) => [`${x[1].padStart(2, '0')}:${x[2]}`, `${x[3].padStart(2, '0')}:${x[4]}`]);
  if (!closed && !ranges.length) ranges.push(['09:00', '18:00']);
  const [pick, setPick] = useState<{ i: number; end: 0 | 1 } | null>(null);
  const write = (rs: [string, string][]) => onChange(rs.length ? rs.map(([f, t]) => `${f}-${t}`).join(',') : 'closed');
  const setTime = (i: number, end: 0 | 1, t: string) => write(ranges.map((r, j) => (j === i ? (end ? [r[0], t] : [t, r[1]]) : r)) as [string, string][]);
  const current = pick ? ranges[pick.i]?.[pick.end] : '';
  return (
    <View style={{ gap: 6 }}>
      <Row style={{ alignItems: 'center' }}>
        <Text variant="bodyStrong" style={{ width: 100 }}>{label}</Text>
        <Switch value={!closed} onChange={(on) => onChange(on ? '09:00-18:00' : 'closed')} />
        <Text variant="caption" tone="muted">{closed ? 'Closed' : 'Open'}</Text>
      </Row>
      {!closed
        ? ranges.map(([from, to], i) => (
            <Row key={i} gap={6} style={{ flexWrap: 'wrap', paddingLeft: 8 }}>
              <Pressable accessibilityRole="button" onPress={() => setPick({ i, end: 0 })} style={[ss.time, { borderColor: colors.border, backgroundColor: colors.surface }]}><Text variant="caption">{label12(from)}</Text></Pressable>
              <Text variant="caption" tone="muted">to</Text>
              <Pressable accessibilityRole="button" onPress={() => setPick({ i, end: 1 })} style={[ss.time, { borderColor: colors.border, backgroundColor: colors.surface }]}><Text variant="caption">{label12(to)}</Text></Pressable>
              {ranges.length > 1 ? <Pressable accessibilityRole="button" onPress={() => write(ranges.filter((_, j) => j !== i))} hitSlop={6}><Text variant="caption" tone="danger">Remove</Text></Pressable> : null}
              {from === to ? <Text variant="caption" tone="danger">Opening and closing times can’t be the same.</Text> : null}
            </Row>
          ))
        : null}
      {!closed && ranges.length < 3 ? (
        <Pressable accessibilityRole="button" onPress={() => write([...ranges, [ranges.at(-1)?.[1] ?? '16:00', '19:00']])} style={{ paddingLeft: 8 }}>
          <Text variant="caption" tone="primary">+ Add a break (a second time range)</Text>
        </Pressable>
      ) : null}
      {!closed && unreadable ? <Text variant="caption" tone="warning">Part of “{value}” couldn’t be read. Check the times above.</Text> : null}
      <Modal visible={!!pick} transparent animationType="fade" onRequestClose={() => setPick(null)}>
        <Pressable style={ss.scrim} onPress={() => setPick(null)}>
          <Pressable style={[ss.sheet, { backgroundColor: colors.surface }]} onPress={(e) => e.stopPropagation()}>
            <Text variant="h3">{label}: {pick?.end ? 'closes at' : 'opens at'}</Text>
            <ScrollView style={{ maxHeight: 360 }}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {TIMES.map((t) => {
                  const on = t === current;
                  return (
                    <Pressable key={t} onPress={() => { if (pick) setTime(pick.i, pick.end, t); setPick(null); }} style={[ss.time, { borderColor: on ? colors.primary : colors.border, backgroundColor: on ? colors.primarySoft : colors.surface }]}>
                      <Text variant="caption">{label12(t)}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const ss = StyleSheet.create({
  time: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 16 },
  sheet: { borderRadius: 16, padding: 16, gap: 10, maxWidth: 460, width: '100%', alignSelf: 'center' },
});
