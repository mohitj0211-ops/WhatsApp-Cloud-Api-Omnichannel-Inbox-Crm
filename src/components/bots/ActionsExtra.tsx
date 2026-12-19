/**
 * Two bot actions and the Calendly connection:
 * - "Send WhatsApp to another number" (wa_send): manager, sales person, a number the bot saved…
 * - "Send a Calendly booking link" (calendly_link): Booked / Not booked paths.
 * - CalendlyPanel: paste the Personal Access Token once, see the event types.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarCheck } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Linking, Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Button, Text } from '@/components/ui';
import { useTeam } from '@/hooks/queries';
import { normWaNumber, showWaNumber, stepPickLabel, waSendProblems } from '@/lib/botFlow';
import { showAlert } from '@/lib/dialog';
import { toast } from '@/lib/toast';
import { calendlyGet, calendlySave, type ActionItem, type Flow, type MessageItem } from '@/services/bots';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';
import { ConnectDrawer } from './ConnectDrawer';
import { Box, Chips, Hint, Pill, TemplateItemEditor, TextWithFields } from './StepEditor';

export const calendlyKey = (c: string | null) => ['bots', 'calendly', c] as const;
export const useCalendly = () => {
  const { channelId } = useWhatsAppConfig();
  return useQuery({ queryKey: calendlyKey(channelId), queryFn: () => calendlyGet(channelId!), enabled: !!channelId, staleTime: 30000 });
};

type WaSend = Extract<ActionItem, { kind: 'wa_send' }>;
type Tpl = Extract<MessageItem, { kind: 'template' }>;
const emptyTpl = (id: string): Tpl => ({ id: `${id}_t`, kind: 'template', name: '', language: 'en', params: [] });

export function WaSendEditor({ a, fields, own, onChange }: { a: WaSend; fields: string[]; own: string[]; onChange: (a: ActionItem) => void }) {
  const { colors } = useTheme();
  const team = useTeam();
  const mode = a.toMode ?? 'number';
  const numberOk = mode === 'number' ? !!normWaNumber(a.to ?? '') : mode === 'team' ? !!normWaNumber(a.memberPhone ?? '') : true;
  const typed = mode === 'number' ? a.to ?? '' : mode === 'team' ? a.memberPhone ?? '' : '';
  const problems = waSendProblems(a);
  // Opened from "Pick a template": bring the template picker into view.
  const tplRef = useRef<unknown>(null);
  const needTpl = !a.useText && !a.template?.name;
  useEffect(() => {
    if (Platform.OS !== 'web' || !needTpl) return;
    const t = setTimeout(() => { (tplRef.current as unknown as { scrollIntoView?: (o: object) => void } | null)?.scrollIntoView?.({ block: 'center', behavior: 'smooth' }); }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return (
    <>
      <Text variant="caption" weight="700">Who gets it</Text>
      <Chips value={mode} options={[['number', 'A fixed number'], ['field', 'A number the bot saved'], ['team', 'A teammate']]} onChange={(v) => onChange({ ...a, toMode: v as WaSend['toMode'] })} />
      {mode === 'number' ? (
        <Box value={a.to ?? ''} placeholder="WhatsApp number with country code, e.g. +91 98765 43210" keyboard="numeric" onChangeText={(to) => onChange({ ...a, to })} />
      ) : null}
      {mode === 'field' ? (
        <>
          <View style={styles.wrap}>
            {own.map((f) => <Pill key={f} on={a.field === f} label={f.replace(/_/g, ' ')} onPress={() => onChange({ ...a, field: f })} />)}
          </View>
          <Box value={a.field ?? ''} placeholder="Or type the field name, e.g. manager_phone" onChangeText={(field) => onChange({ ...a, field: field.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_') })} />
          <Hint>Use a field that holds a phone number, like the one a question saved (e.g. “Your manager’s number?”).</Hint>
        </>
      ) : null}
      {mode === 'team' ? (
        <>
          <View style={styles.wrap}>
            {(team.data ?? []).map((m) => <Pill key={m.userId} on={a.member === m.userId} label={m.name || m.email} onPress={() => onChange({ ...a, member: m.userId, memberName: m.name || m.email })} />)}
            {team.isLoading ? <Hint>Loading your team…</Hint> : null}
          </View>
          <Box value={a.memberPhone ?? ''} placeholder={`${a.memberName || 'Their'} WhatsApp number, e.g. +91 98765 43210`} keyboard="numeric" onChangeText={(memberPhone) => onChange({ ...a, memberPhone })} />
        </>
      ) : null}
      {mode !== 'field' && typed ? (
        numberOk ? <Text variant="micro" tone="muted">{`Sends to ${showWaNumber(typed)}`}</Text> : <Text variant="micro" style={{ color: colors.danger }}>Write the number with the country code, like +91 98765 43210.</Text>
      ) : null}

      <Text variant="caption" weight="700">What to send</Text>
      <Chips value={a.useText ? 'text' : 'template'} options={[['template', 'Approved template (works any time)'], ['text', 'Free text']]} onChange={(v) => onChange({ ...a, useText: v === 'text' })} />
      {a.useText ? (
        <>
          <TextWithFields value={a.text ?? ''} placeholder="Message, e.g. New lead {{name}} ({{phone}}) wants {{service}}" fields={fields} onChange={(text) => onChange({ ...a, text })} />
          <Hint>Free text only reaches them if they messaged this WhatsApp number in the last 24 hours. Otherwise WhatsApp blocks it and the step shows “failed”. Pick an approved template to be safe.</Hint>
          {a.text ? (
            <View style={[styles.bubble, { backgroundColor: '#DCF8C6' }]}>
              <Text variant="caption" style={{ color: '#111' }}>{a.text.replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi, (_, f: string) => (/name/i.test(f) ? 'Priya' : /phone|number/i.test(f) ? '+91 98765 43210' : `[${f}]`))}</Text>
            </View>
          ) : null}
        </>
      ) : (
        <>
          <View ref={tplRef as never} />
          <TemplateItemEditor item={a.template ?? emptyTpl(a.id)} fields={fields} onChange={(t) => onChange({ ...a, template: t.kind === 'template' ? { ...t, buttons: [] } : a.template })} />
          <Hint>Fill each blank with the bot’s saved answers, e.g. {'{{name}}'}, {'{{phone}}'}, {'{{city}}'}. No fitting template? Create one in Templates (or ask Build with AI) and wait for WhatsApp to approve it.</Hint>
        </>
      )}
      <Text variant="caption" weight="700">Spam guard</Text>
      <Chips value={String(a.maxPerHour ?? 20)} options={[['5', '5 an hour'], ['20', '20 an hour'], ['50', '50 an hour']]} onChange={(v) => onChange({ ...a, maxPerHour: Number(v) })} />
      <Hint>The same message never goes to the same number more often than this from this bot. Extra ones are skipped (shown in run history) and the bot carries on.</Hint>
      <View style={[styles.note, { borderColor: colors.warning + '66', backgroundColor: colors.warning + '14' }]}>
        <Text variant="caption" weight="700">Only message people who agreed to hear from you.</Text>
        <Text variant="micro" tone="muted">{problems.length ? `Still to do: ${problems.join(' ')}` : 'Run history shows “Sent to +91…”, then delivered or the reason it failed.'}</Text>
      </View>
    </>
  );
}

type CalStep = Extract<ActionItem, { kind: 'calendly_link' }>;
export function CalendlyStepEditor({ a, flow, stepId, fields, onChange }: { a: CalStep; flow: Flow; stepId: string; fields: string[]; onChange: (a: ActionItem) => void }) {
  const { colors } = useTheme();
  const cal = useCalendly();
  const [open, setOpen] = useState(false);
  const c = cal.data;
  return (
    <>
      {!c?.connected ? (
        <View style={[styles.note, { borderColor: '#006BFF55', backgroundColor: '#006BFF10', flexDirection: 'row', alignItems: 'center', gap: 10 }]}>
          <CalendarCheck size={18} color="#006BFF" />
          <View style={{ flex: 1 }}>
            <Text variant="caption" weight="700">Connect Calendly first</Text>
            <Text variant="micro" tone="muted">Paste your Calendly access token once; then pick the event here.</Text>
          </View>
          <Pressable onPress={() => setOpen(true)} style={[styles.btn, { backgroundColor: '#006BFF' }]}><Text variant="caption" weight="700" style={{ color: '#fff' }}>Connect</Text></Pressable>
        </View>
      ) : (
        <>
          <Text variant="caption" weight="700">Which meeting should they book?</Text>
          <View style={styles.wrap}>
            {(c.eventTypes ?? []).map((e) => <Pill key={e.uri} on={a.eventType === e.uri} label={`${e.name}${e.duration ? ` · ${e.duration} min` : ''}`} onPress={() => onChange({ ...a, eventType: e.uri, eventName: e.name })} />)}
            {!(c.eventTypes ?? []).length ? <Hint>No active event types in your Calendly. Create one in Calendly, then tap Refresh in Connections → Calendly.</Hint> : null}
          </View>
        </>
      )}
      <TextWithFields value={a.text ?? 'Please pick a time that suits you here: {{calendly_link}}'} placeholder="Message with the link" fields={[...fields, 'calendly_link']} onChange={(text) => onChange({ ...a, text })} />
      <Text variant="caption" weight="700">Wait for the booking for</Text>
      <Chips value={String(a.waitHours ?? 24)} options={[['2', '2 hours'], ['6', '6 hours'], ['24', '1 day'], ['48', '2 days'], ['72', '3 days']]} onChange={(v) => onChange({ ...a, waitHours: Number(v) })} />
      <Text variant="caption" tone="muted">If they don’t book in time, continue at</Text>
      <View style={styles.wrap}>
        {Object.values(flow.steps).filter((x) => x.id !== stepId).map((x) => <Pill key={x.id} on={a.notBookedNext === x.id} label={stepPickLabel(x)} onPress={() => onChange({ ...a, notBookedNext: a.notBookedNext === x.id ? null : x.id })} />)}
      </View>
      <Hint>{'Each customer gets their own one-time link with their name filled in. When they book, the bot saves {{booking_time}}, tags them “Booked” and continues on the “Booked” path. You can also connect the paths on the card.'}</Hint>
      {c?.connected && !c.bookingUpdates ? <Text variant="micro" style={{ color: colors.warning }}>{c.note || 'Your Calendly plan doesn’t allow booking updates. The link still works, but the bot can’t tell when they book.'}</Text> : null}
      <ConnectDrawer open={open} onClose={() => setOpen(false)} initial="calendly" />
    </>
  );
}

/** Connections › Calendly: paste the Personal Access Token once (never shown again), see the event types. */
export function CalendlyPanel() {
  const { colors } = useTheme();
  const { channelId } = useWhatsAppConfig();
  const qc = useQueryClient();
  const q = useCalendly();
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const run = async (body: { token?: string; disconnect?: boolean; refresh?: boolean }) => {
    if (!channelId) return;
    setBusy(true);
    try {
      const r = await calendlySave(channelId, body);
      qc.setQueryData(calendlyKey(channelId), r);
      setToken('');
      if (r.problem) showAlert('Calendly', r.problem);
      else toast(body.disconnect ? 'Calendly disconnected' : body.refresh ? 'Calendly refreshed' : 'Calendly connected');
    } catch (e) { showAlert('Could not reach the server', e instanceof Error ? e.message : String(e)); }
    setBusy(false);
  };
  const d = q.data;
  if (d?.connected) {
    return (
      <View style={{ gap: 10 }}>
        <Text variant="caption">{`Connected${d.name ? ` as ${d.name}` : ''}${d.email ? ` (${d.email})` : ''}`}</Text>
        <Text variant="caption" weight="700">Your event types</Text>
        {(d.eventTypes ?? []).map((e) => <Text key={e.uri} variant="caption">{`• ${e.name}${e.duration ? ` (${e.duration} min)` : ''}`}</Text>)}
        {!(d.eventTypes ?? []).length ? <Text variant="micro" tone="muted">No active event types yet. Create one in Calendly, then tap Refresh.</Text> : null}
        <Text variant="micro" style={{ color: d.bookingUpdates ? colors.success : colors.warning }}>{d.bookingUpdates ? 'Booking updates: On. The bot knows when someone books or cancels.' : d.note || 'Booking updates: Off.'}</Text>
        <Text variant="micro" tone="muted">Your token is stored on the server and is never shown again.</Text>
        <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
          <Button title="Refresh" variant="secondary" onPress={() => void run({ refresh: true })} disabled={busy} />
          <Button title="Disconnect Calendly" variant="secondary" onPress={() => void run({ disconnect: true })} disabled={busy} />
        </View>
      </View>
    );
  }
  return (
    <View style={{ gap: 10 }}>
      <Text variant="caption" weight="700">Connect in 3 steps</Text>
      <Text variant="micro" tone="muted">{'1. In Calendly, open Integrations → API and webhooks.\n2. Under “Personal access tokens”, tap “Get a token now” (or “Generate new token”), give it any name, and copy it.\n3. Paste it below yourself and tap Connect. We then list your event types.'}</Text>
      <Text variant="micro" tone="primary" onPress={() => void Linking.openURL('https://calendly.com/integrations/api_webhooks')}>Open Calendly API and webhooks</Text>
      <TextInput value={token} onChangeText={setToken} placeholder="Paste your Calendly access token" placeholderTextColor={colors.textFaint} secureTextEntry autoComplete="new-password" autoCapitalize="none" autoCorrect={false} style={[styles.input, { borderColor: colors.border, color: colors.text, backgroundColor: colors.surface }]} />
      <Button title={busy ? 'Checking with Calendly…' : 'Connect Calendly'} onPress={() => void run({ token: token.trim() })} disabled={busy || token.trim().length < 20} />
      <Text variant="micro" tone="muted">Knowing when someone booked needs a paid Calendly plan (Standard or higher). On the free plan the link still works, but the bot can’t tell when they book.</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  note: { borderWidth: 1, borderRadius: 12, padding: 10, gap: 4 },
  btn: { borderRadius: 8, paddingHorizontal: 12, paddingVertical: 7 },
  bubble: { alignSelf: 'flex-start', maxWidth: '90%', borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7 },
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14 },
});
