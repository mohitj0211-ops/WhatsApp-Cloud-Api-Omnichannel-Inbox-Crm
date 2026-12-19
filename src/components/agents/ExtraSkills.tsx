/** AI agent skills "Alert my team on WhatsApp" and "Book with Calendly". */
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Text } from '@/components/ui';
import { CalendlyPanel, useCalendly } from '@/components/bots/ActionsExtra';
import { Pill, TemplateItemEditor } from '@/components/bots/StepEditor';
import { normWaNumber, showWaNumber } from '@/lib/botFlow';
import type { MessageItem } from '@/services/bots';
import { TOOL_INFO, type AgentSkills } from '@/services/agents';
import { useTheme } from '@/theme/ThemeProvider';

import { Field, ToggleCard } from './parts';

type Tpl = Extract<MessageItem, { kind: 'template' }>;

export function ExtraSkills({ skills, set, fieldKeys }: { skills: AgentSkills; set: <K extends keyof AgentSkills>(k: K, v: AgentSkills[K]) => void; fieldKeys: string[] }) {
  const { colors } = useTheme();
  const at = skills.alertTeam ?? {};
  const cs = skills.calendly ?? {};
  const cal = useCalendly();
  const [connect, setConnect] = useState(false);
  const tpl: Tpl = { id: 'agent_alert', kind: 'template', name: at.template?.name ?? '', language: at.template?.language ?? 'en', params: at.template?.params ?? [], ...(at.template?.preview ? { preview: at.template.preview } : {}) };
  const numberOk = !!normWaNumber(at.to ?? '');
  return (
    <>
      <ToggleCard
        title={TOOL_INFO.alert_team.title}
        body={TOOL_INFO.alert_team.body}
        on={!!at.on}
        onChange={(on) => set('alertTeam', { ...at, on })}
        note={at.on && !numberOk ? 'Add your team’s WhatsApp number with the country code.' : at.on && !at.template?.name ? 'Pick an approved template for the alert.' : undefined}
      >
        <Field label="Team WhatsApp number" hint={numberOk ? `Alerts go to ${showWaNumber(at.to ?? '')}` : 'With the country code, e.g. +91 98765 43210'} value={at.to ?? ''} onChange={(to) => set('alertTeam', { ...at, to })} keyboard="phone-pad" placeholder="+91 98765 43210" />
        <Field label="Whose number is it? (optional)" value={at.memberName ?? ''} onChange={(memberName) => set('alertTeam', { ...at, memberName })} placeholder="Rahul (sales)" />
        <Text variant="caption" weight="700">Template for the alert</Text>
        <TemplateItemEditor item={tpl} fields={['name', 'phone', 'agent_note', ...fieldKeys]} onChange={(t) => t.kind === 'template' && set('alertTeam', { ...at, template: { name: t.name, language: t.language, params: t.params, preview: t.preview } })} />
        <Text variant="micro" tone="muted">In the template’s blanks you can use:</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {['Their name', 'Their phone', 'Why the agent alerted you'].map((l) => (
            <View key={l} style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 }}>
              <Text variant="micro">{l}</Text>
            </View>
          ))}
        </View>
        <Text variant="micro" tone="muted">WhatsApp needs an approved template because your teammate may not have messaged this number in the last 24 hours.</Text>
        <Field label="When to alert" value={at.when ?? ''} onChange={(when) => set('alertTeam', { ...at, when })} placeholder="A hot lead who wants to buy this week, or an emergency" />
        <Text variant="micro" style={{ color: colors.warning }}>Only message people who agreed to hear from you. At most 20 alerts an hour go to the same number.</Text>
      </ToggleCard>

      <ToggleCard
        title={TOOL_INFO.calendly_link.title}
        body={TOOL_INFO.calendly_link.body}
        on={!!cs.on}
        onChange={(on) => set('calendly', { ...cs, on })}
        note={cs.on && !cal.data?.connected ? 'Connect Calendly below first.' : cs.on && !cs.eventType ? 'Pick the meeting they should book.' : cs.on && cal.data && !cal.data.bookingUpdates ? 'Your Calendly plan doesn’t send booking updates, so the agent can’t confirm bookings (the link still works).' : undefined}
      >
        {cal.data?.connected ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {(cal.data.eventTypes ?? []).map((e) => <Pill key={e.uri} on={cs.eventType === e.uri} label={`${e.name}${e.duration ? ` · ${e.duration} min` : ''}`} onPress={() => set('calendly', { ...cs, eventType: e.uri, eventName: e.name })} />)}
          </View>
        ) : connect ? <CalendlyPanel /> : (
          <Pressable onPress={() => setConnect(true)}><Text variant="caption" tone="primary" weight="700">Connect Calendly</Text></Pressable>
        )}
        <Field label="Message with the link" hint="The booking link is added at the end of your message." value={cs.text ?? ''} onChange={(text) => set('calendly', { ...cs, text })} placeholder="Please pick a time that suits you here:" />
        <Field label="When to send it" value={cs.when ?? ''} onChange={(when) => set('calendly', { ...cs, when })} placeholder="When they want to book a call or a consultation" />
      </ToggleCard>
    </>
  );
}
