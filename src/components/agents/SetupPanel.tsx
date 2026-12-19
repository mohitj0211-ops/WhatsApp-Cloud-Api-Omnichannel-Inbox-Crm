/** Who the agent is (persona, business, tone, language) and the rules it keeps. */
import { View } from 'react-native';

import { Card, Row, Switch, Text } from '@/components/ui';
import type { Agent, BizHours, Guardrails } from '@/services/agents';

import { Field, Lines, Pills } from './parts';

export function SetupPanel({ agent, onChange }: { agent: Agent; onChange: (a: Partial<Agent>) => void }) {
  return (
    <View style={{ gap: 12 }}>
      <Card style={{ gap: 12 }}>
        <Text variant="h3">Who it is</Text>
        <Field label="Name" hint="Customers see this when it introduces itself." value={agent.name} onChange={(name) => onChange({ name })} placeholder="Riya" />
        <Field label="Its job" value={agent.role} onChange={(role) => onChange({ role })} placeholder="Admissions helper for our baby-care courses" />
        <Field label="About your business" hint="What you sell, who it’s for, where you are, how people join. Longer details go in Knowledge." value={agent.business} onChange={(business) => onChange({ business })} lines={6} placeholder="We run online courses for new parents…" />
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

export function RulesPanel({ g, onChange }: { g: Guardrails; onChange: (g: Guardrails) => void }) {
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
      <Card style={{ gap: 14 }}>
        <Text variant="h3">Limits</Text>
        {sw('Stay on topic', 'Politely steers back to your business when asked about anything else.', g.onTopic !== false, (onTopic) => set({ onTopic }))}
        {sw('May offer discounts', 'Off: it never promises a discount or special price.', !!g.allowDiscounts, (allowDiscounts) => set({ allowDiscounts }))}
        {sw('May promise refunds', 'Off: refund questions go to your team.', !!g.allowRefunds, (allowRefunds) => set({ allowRefunds }))}
        <Text variant="bodyStrong">Replies before handing over</Text>
        <Pills options={[{ value: '10', label: '10' }, { value: '25', label: '25' }, { value: '50', label: '50' }, { value: '0', label: 'No limit' }]} value={[String(g.maxReplies ?? 25)]} onChange={([v]) => set({ maxReplies: Number(v) })} />
        <Text variant="bodyStrong">A conversation ends after no messages for</Text>
        <Pills options={[{ value: '30', label: '30 minutes' }, { value: '60', label: '1 hour' }, { value: '240', label: '4 hours' }, { value: '1440', label: '1 day' }]} value={[String(g.idleMinutes ?? 60)]} onChange={([v]) => set({ idleMinutes: Number(v) })} />
        <Lines label="Words that bring in a person" hint="If a customer writes any of these, it hands over at once." items={g.escalationWords ?? []} onChange={(escalationWords) => set({ escalationWords })} placeholder="complaint" max={30} />
        <Field label="Message when handing over" value={g.handoverText ?? ''} onChange={(handoverText) => set({ handoverText })} lines={2} placeholder="Let me connect you with our team. They will reply here shortly." />
        <Field label="If it can’t answer" hint="Sent if the AI is unavailable. Leave empty to hand over to your team instead." value={g.fallback ?? ''} onChange={(fallback) => set({ fallback })} lines={2} placeholder="Thanks for your message! Our team will get back to you soon." />
      </Card>

      <Card style={{ gap: 12 }}>
        {sw('Business hours', 'Set when you are open (India time).', !!hours, (on) => set({ hours: on ? { mon: '09:00-18:00', tue: '09:00-18:00', wed: '09:00-18:00', thu: '09:00-18:00', fri: '09:00-18:00', sat: '10:00-14:00', sun: 'closed' } : null }))}
        {hours ? (
          <>
            {DAYS.map((d) => (
              <Field key={d.k} label={d.label} value={hours[d.k] ?? ''} onChange={(v) => set({ hours: { ...hours, [d.k]: v } })} placeholder="09:00-18:00 or closed" />
            ))}
            <Text variant="bodyStrong">Outside these hours</Text>
            <Pills options={[{ value: 'reply', label: 'Keep replying' }, { value: 'message', label: 'Send a closed message' }]} value={[g.afterHours ?? 'reply']} onChange={([afterHours]) => set({ afterHours })} />
            {g.afterHours === 'message' ? (
              <Field label="Closed message" value={g.afterHoursText ?? ''} onChange={(afterHoursText) => set({ afterHoursText })} lines={2} placeholder="Thanks for writing! We’re closed now and will reply when we open." />
            ) : null}
          </>
        ) : null}
      </Card>
    </View>
  );
}
