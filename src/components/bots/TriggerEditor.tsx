/** Side panel for a trigger card: how it starts the bot, and its settings. */
import { ConnectDrawer, ConnectNotice } from './ConnectDrawer';
import * as Clipboard from 'expo-clipboard';
import { Copy, Trash2, X } from 'lucide-react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui';
import { env } from '@/config/env';
import { toast } from '@/lib/toast';
import { confirmAction } from '@/lib/dialog';
import { router } from 'expo-router';

import { hookLast, metaAds, metaDisconnect, metaStatus, recentAds, type Flow, type SheetInfo, type Trigger } from '@/services/bots';
import { formKeys, formsEnabled, listForms } from '@/services/forms';
import { BrandLogo } from './BrandLogo';
import { useTheme } from '@/theme/ThemeProvider';
import { TRIGGER_DEF } from './catalog';
import { listBoxText, stepDisplayName } from '@/lib/botFlow';
import { SheetPicker } from './SheetPicker';
import { PabblyTrigger } from './PabblySimple';
import { Advanced, Box, Chips, Hint, Pill } from './StepEditor';

type Props = { trigger: Trigger; flow: Flow; channelId: string; botId: string; published: boolean; onChange: (t: Trigger) => void; onDelete: () => void; onClose: () => void };

const EXPLAIN: Partial<Record<Trigger['kind'], string>> = {
  any: 'Every message that isn’t an answer to a bot starts this bot. Keyword triggers still win. Use it for one main bot only.',
  no_match: 'Runs when a message matches no keyword and no bot is waiting for an answer: your default reply.',
  first_daily: 'Runs on the contact’s first message of the day (India time), unless a keyword or another bot catches it first.',
  new_contact: 'Runs when someone writes for the very first time since bots were switched on for this number.',
  optout: 'Runs when the contact sends STOP or unsubscribe, e.g. to confirm they won’t get more messages. Broadcasts already skip opted-out contacts.',
  ctwa: 'Runs when someone writes to you by tapping a Click-to-WhatsApp ad on Facebook or Instagram. The ad’s id and headline are saved to {{ad_id}} and {{ad_headline}}.',
  template_button: 'Runs when someone taps a quick-reply button on a template you sent (a broadcast). Leave it empty for any button, or list the button titles.',
};

export function TriggerEditor({ trigger: t, flow, channelId, botId, published, onChange, onDelete, onClose }: Props) {
  const { colors } = useTheme();
  const def = TRIGGER_DEF[t.kind];
  // The box shows what is saved on the trigger, so the card on the canvas and this panel never disagree.
  const [typed, setRaw] = useState((t.kind === 'template_button' ? t.buttons : t.kind === 'ctwa' ? t.adIds : t.words)?.join(', ') ?? '');
  const raw = listBoxText(typed, t.kind === 'template_button' ? t.buttons : t.kind === 'ctwa' ? t.adIds : t.words, t.kind === 'keyword' && t.match === 'regex');
  const list = (v: string) => v.split(',').map((w) => w.trim()).filter(Boolean);
  const link = `${env.legacyUrl}/bothook/${channelId}/${botId}/${t.secret ?? ''}`;
  const eventLink = `${env.legacyUrl}/botevent/${channelId}/${botId}/${t.secret ?? ''}`;
  const targets = [t.next, ...(t.more ?? [])].filter((x): x is string => !!x && !!flow.steps[x]);
  const meta = useQuery({ queryKey: ['bots', 'meta', channelId], queryFn: () => metaStatus(channelId), enabled: t.kind === 'ctwa' && !!channelId });
  const tree = useQuery({ queryKey: ['bots', 'meta-ads', channelId], queryFn: () => metaAds(channelId), enabled: t.kind === 'ctwa' && !!meta.data?.connected, staleTime: 300_000 });
  const qc = useQueryClient();
  const [acctOpen, setAcctOpen] = useState(false);
  const disconnectMeta = async () => {
    const ok = await confirmAction({ title: 'Disconnect this ad account?', message: 'Bots keep running. Click-to-WhatsApp triggers still start for every ad, but you will not be able to pick campaigns by name until you connect an ad account again.', confirmText: 'Disconnect', cancelText: 'Cancel' });
    if (!ok) return;
    qc.setQueryData(['bots', 'meta', channelId], await metaDisconnect(channelId));
    void qc.invalidateQueries({ queryKey: ['bots', 'meta-ads', channelId] });
    toast('Ad account disconnected');
  };
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [adQ, setAdQ] = useState('');
  const [sheetInfo, setSheetInfo] = useState<SheetInfo | null>(null);
  const toggle = (k: 'campaignIds' | 'adsetIds' | 'adIds', id: string, label: string) => {
    const cur = t[k] ?? [];
    const on = cur.includes(id);
    onChange({ ...t, [k]: on ? cur.filter((x) => x !== id) : [...cur, id], adLabels: { ...(t.adLabels ?? {}), [id]: label } });
  };
  const ads = useQuery({ queryKey: ['bots', 'ads', channelId], queryFn: () => recentAds(channelId), enabled: t.kind === 'ctwa' && !!channelId, staleTime: 60000 });
  const formsQ = useQuery({ queryKey: formKeys.list(channelId), queryFn: () => listForms(channelId), enabled: t.kind === 'form_submit' && !!channelId && formsEnabled(), staleTime: 30000 });
  const Icon = def?.Icon;
  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={[styles.icon, { backgroundColor: colors.primarySoft }]}>{Icon ? <Icon size={18} color={colors.primary} /> : null}</View>
        <View style={{ flex: 1 }}>
          <Text variant="micro" weight="700" tone="primary">Starts when</Text>
          <Text variant="h3">{t.title ?? def?.label ?? t.kind}</Text>
        </View>
        <Pressable onPress={onClose} hitSlop={8} accessibilityRole="button" accessibilityLabel="Close"><X size={20} color={colors.textMuted} /></Pressable>
      </View>
      {EXPLAIN[t.kind] ? <Hint>{EXPLAIN[t.kind]}</Hint> : null}

      {t.kind === 'keyword' ? (
        <Section title="Match">
          <Chips value={t.match ?? 'is'} options={[['is', 'Exactly'], ['contains', 'Contains'], ['starts', 'Starts with'], ['ends', 'Ends with'], ['not_contains', 'Has none of'], ...(t.match === 'regex' ? [['regex', 'My own rule'] as [string, string]] : [])]} onChange={(m) => onChange({ ...t, match: m as Trigger['match'] })} />
          {t.match === 'regex' ? (
            <>
              <Text variant="caption" weight="600">Your own matching rule</Text>
              <Box value={raw} placeholder="Type the rule here" onChangeText={(v) => { setRaw(v); onChange({ ...t, words: v.trim() ? [v.trim()] : [] }); }} />
              {(() => { try { if (raw.trim()) new RegExp(raw.trim(), 'i'); return <Hint>For people who know “regular expressions”. Example: order\s*#?\d+ starts the bot for “order 123” and “Order #45”. Capital letters don’t matter. Not sure? Pick “Contains” above instead.</Hint>; } catch { return <Text variant="caption" tone="danger">This rule has a mistake, so it would never match. Check the brackets and slashes, or pick “Contains” above.</Text>; } })()}
            </>
          ) : (
            <>
              <Box value={raw} placeholder="Words, separated by commas: hi, hello, menu" onChangeText={(v) => { setRaw(v); onChange({ ...t, words: list(v) }); }} />
              <Hint>{t.match === 'not_contains'
                ? 'Starts when a message has none of these words (and no other keyword matched). Good for “anything that isn’t about prices”. It never interrupts a bot that is waiting for an answer.'
                : t.match === 'ends'
                ? 'Starts when the message ends with one of these words. Capital letters and punctuation are ignored.'
                : 'Capital letters and punctuation are ignored. A keyword always starts the bot again from its step, even mid-conversation.'}</Hint>
            </>
          )}
          {t.match !== 'regex' ? <Advanced><Pill label="Match by my own rule" onPress={() => onChange({ ...t, match: 'regex' })} /><Hint>Only for technical users: starts the bot when a message fits a rule you write (a “regular expression”).</Hint></Advanced> : null}
        </Section>
      ) : null}
      {t.kind === 'media_received' ? (
        <Section title="Which kinds of message">
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
            {([['image', 'Photo'], ['video', 'Video'], ['document', 'File / PDF'], ['audio', 'Voice note'], ['location', 'Location']] as const).map(([v, l]) => {
              const on = (t.mediaTypes ?? []).includes(v);
              return <Pill key={v} on={on} label={l} onPress={() => onChange({ ...t, mediaTypes: on ? (t.mediaTypes ?? []).filter((x) => x !== v) : [...(t.mediaTypes ?? []), v] })} />;
            })}
          </View>
          <Hint>{(t.mediaTypes ?? []).length ? 'Starts only for the kinds picked above.' : 'Nothing picked: starts for any photo, video, file, voice note or location.'} Later steps can use {'{{media_url}}'}, {'{{media_type}}'} and the caption {'{{media_caption}}'}; a location gives {'{{location}}'} and {'{{location_address}}'}. A bot that is waiting for an answer gets the file as the answer instead.</Hint>
        </Section>
      ) : null}
      {t.kind === 'sla' ? (
        <Section title="Wait for">
          <Chips value={String(t.minutes ?? 30)} options={[['10', '10 min'], ['30', '30 min'], ['60', '1 hour'], ['240', '4 hours'], ['720', '12 hours']]} onChange={(v) => onChange({ ...t, minutes: Number(v) })} />
          <Hint>Starts when a customer wrote and nobody (your team or a bot) has replied for this long. It runs once per waiting customer, only inside WhatsApp’s 24-hour window, and not while another bot is already talking to them. A good next step: “Sorry for the wait, our team will reply soon” and an alert to your team.</Hint>
        </Section>
      ) : null}
      {t.kind === 'no_match' ? (
        <Section title="How often per contact">
          <Chips value={String(t.every ?? 0)} options={[['0', 'Every time'], ['60', 'Once an hour'], ['1440', 'Once a day'], ['10080', 'Once a week']]} onChange={(v) => onChange({ ...t, every: Number(v) })} />
        </Section>
      ) : null}
      {t.kind === 'ctwa' && meta.data?.connected ? (
        <Section title="Ad account">
          <Text variant="bodyStrong">{meta.data.accountName}</Text>
          <Hint>{`${meta.data.business ? `${meta.data.business} · ` : ''}${meta.data.accountId ?? ''}`}</Hint>
          <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
            <Pill on={false} label="Change account" onPress={() => setAcctOpen(true)} />
            <Pill on={false} label="Disconnect" onPress={() => void disconnectMeta()} />
          </View>
        </Section>
      ) : null}
      {t.kind === 'ctwa' ? <ConnectDrawer key={String(acctOpen)} open={acctOpen} onClose={() => setAcctOpen(false)} initial="meta" /> : null}
      {t.kind === 'ctwa' && meta.data?.connected ? (
        <Section title={`Which campaigns / ad sets / ads · ${meta.data.accountName}`}>
          <Box value={adQ} placeholder="Search campaigns, ad sets, ads" onChangeText={setAdQ} />
          {tree.isLoading ? <Hint>Loading your campaigns…</Hint> : null}
          {(tree.data?.campaigns ?? []).filter((c) => !adQ || [c.name, ...c.adsets.flatMap((a) => [a.name, ...a.ads.map((x) => x.name)])].some((x) => x.toLowerCase().includes(adQ.toLowerCase()))).slice(0, 30).map((c) => (
            <View key={c.id} style={{ gap: 4 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Pressable onPress={() => setOpen((o) => ({ ...o, [c.id]: !o[c.id] }))} hitSlop={6}><Text variant="caption" tone="muted">{open[c.id] ? '▾' : '▸'}</Text></Pressable>
                <Pill on={(t.campaignIds ?? []).includes(c.id)} label={`${c.active ? '🟢' : '⚪'} ${c.name}`} onPress={() => toggle('campaignIds', c.id, c.name)} />
              </View>
              {open[c.id] ? c.adsets.map((a) => (
                <View key={a.id} style={{ paddingLeft: 22, gap: 4 }}>
                  <Pill on={(t.adsetIds ?? []).includes(a.id)} label={`Ad set · ${a.name}`} onPress={() => toggle('adsetIds', a.id, a.name)} />
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, paddingLeft: 14 }}>
                    {a.ads.map((x) => <Pill key={x.id} on={(t.adIds ?? []).includes(x.id)} label={`${x.status === 'ACTIVE' ? '' : '⏸ '}${x.name}`} onPress={() => toggle('adIds', x.id, x.name)} />)}
                  </View>
                </View>
              )) : null}
            </View>
          ))}
          <Hint>Nothing picked = every ad. Pick a campaign to cover all its ad sets and ads, or open it (▸) to pick single ad sets or ads. Ad names and campaigns are saved to {'{{ad_name}}'} and {'{{ad_campaign}}'}.</Hint>
        </Section>
      ) : null}
      {t.kind === 'ctwa' && meta.data && !meta.data.connected ? <ConnectNotice app="meta" text="Connect your Meta ad account to choose campaigns, ad sets and ads by name." /> : null}
      {t.kind === 'ctwa' && !meta.data?.connected ? (
        <Section title="Which ads">
          <Box value={raw} placeholder="Any ad (or ad ids, separated by commas)" onChangeText={(v) => { setRaw(v); onChange({ ...t, adIds: list(v) }); }} />
          {(ads.data ?? []).length ? (
            <>
              <Text variant="caption" tone="muted">Ads people recently came from (tap to add):</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {(ads.data ?? []).filter((a) => a.id).map((a) => {
                  const on = (t.adIds ?? []).includes(a.id);
                  return <Pill key={a.id} on={on} label={`${a.headline || 'Ad'} · ${a.id.slice(-6)} · ${a.count}×`} onPress={() => { const ids = on ? (t.adIds ?? []).filter((x) => x !== a.id) : [...(t.adIds ?? []), a.id]; setRaw(ids.join(', ')); onChange({ ...t, adIds: ids }); }} />;
                })}
              </View>
            </>
          ) : <Hint>No ad clicks seen on this number yet. Once someone writes from an ad, it shows here so you can pick it.</Hint>}
          <Hint>Leave empty to run for every ad. To send different ads to different flows, add one trigger per ad. The ad’s headline, id and link are saved to {'{{ad_headline}}'}, {'{{ad_id}}'} and {'{{ad_url}}'}. An ad click always restarts the bot, even mid-conversation.</Hint>
        </Section>
      ) : null}
      {t.kind === 'template_delivered' ? (
        <Section title="Which delivery report">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {(['delivered', 'read', 'failed'] as const).map((x) => <Pill key={x} on={(t.status ?? 'delivered') === x} label={x === 'delivered' ? 'Delivered' : x === 'read' ? 'Read (blue ticks)' : 'Failed'} onPress={() => onChange({ ...t, status: x })} />)}
          </View>
          <Hint>Starts when WhatsApp reports this for a message sent to a person, such as a broadcast or a template. Each contact starts it at most once an hour, and the bot’s own messages never start it. Turn this bot on, then open Connections once so delivery reports reach WA Starbuz.</Hint>
        </Section>
      ) : null}
      {t.kind === 'schedule' ? (
        <Section title="When">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {([['daily', 'Every day'], ['weekly', 'Every week'], ['monthly', 'Every month'], ['once', 'Once']] as const).map(([x, l]) => <Pill key={x} on={(t.repeat ?? 'daily') === x} label={l} onPress={() => onChange({ ...t, repeat: x })} />)}
          </View>
          {t.repeat === 'weekly' ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const).map((d) => { const cur = t.weekdays ?? ['mon']; const on = cur.includes(d); return <Pill key={d} on={on} label={d.charAt(0).toUpperCase() + d.slice(1)} onPress={() => onChange({ ...t, weekdays: on ? cur.filter((x) => x !== d) : [...cur, d] })} />; })}
            </View>
          ) : null}
          {t.repeat === 'monthly' ? <Box value={String(t.dom ?? 1)} placeholder="Day of the month (1 to 28)" onChangeText={(v) => onChange({ ...t, dom: Math.max(1, Math.min(28, parseInt(v.replace(/\D/g, ''), 10) || 1)) })} /> : null}
          {t.repeat === 'once' ? <Box value={t.date ?? ''} placeholder="Date, e.g. 2026-12-25" onChangeText={(v) => onChange({ ...t, date: v.trim() })} /> : null}
          <Box value={t.time ?? '10:00'} placeholder="Time of day, e.g. 10:00 (India time)" onChangeText={(v) => onChange({ ...t, time: v.trim() })} />
          <Text variant="micro" weight="700" tone="muted">Who gets it</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {([['numbers', 'These numbers'], ['field', 'Contacts with a saved field'], ['recent', 'Wrote in the last 24 hours']] as const).map(([x, l]) => <Pill key={x} on={(t.audience ?? 'numbers') === x} label={l} onPress={() => onChange({ ...t, audience: x })} />)}
          </View>
          {(t.audience ?? 'numbers') === 'numbers' ? <Box value={(t.numbers ?? []).join(', ')} multiline placeholder="Numbers with country code, separated by commas" onChangeText={(v) => onChange({ ...t, numbers: v.split(/[\s,;]+/).map((x) => x.replace(/\D/g, '')).filter(Boolean) })} /> : null}
          {t.audience === 'field' ? (
            <>
              <Box value={t.field ?? ''} placeholder="Field name, e.g. plan" onChangeText={(v) => onChange({ ...t, field: v.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_') })} />
              <Box value={t.value ?? ''} placeholder="Only when it equals… (optional)" onChangeText={(v) => onChange({ ...t, value: v })} />
            </>
          ) : null}
          <Hint>Starts the bot at that time (India time) for up to 500 people, one every 2 seconds. Each person starts it once a day. Only works while the bot is published and ON; a bot in test mode only reaches its test numbers. People outside the 24-hour window need the first step to be an approved template.</Hint>
        </Section>
      ) : null}
      {t.kind === 'tag_added' || t.kind === 'tag_removed' ? (
        <Section title="Which tag">
          <Box value={t.tag ?? ''} placeholder="Tag name, e.g. Hot lead (leave empty for any tag)" onChangeText={(tag) => onChange({ ...t, tag })} />
          <Hint>{`Starts when your team ${t.kind === 'tag_added' ? 'puts' : 'takes'} this tag ${t.kind === 'tag_added' ? 'on' : 'off'} a contact in WA Starbuz (the inbox, the contact page or a bulk edit). Changes made anywhere else are not seen here. Each contact starts it at most once a minute. The tag must be spelled the same as in your CRM; capital letters don’t matter.`}</Hint>
        </Section>
      ) : null}
      {t.kind === 'field_changed' ? (
        <Section title="Which field">
          <Box value={t.field ?? ''} placeholder="Field name, e.g. lead_status (empty = any field)" onChangeText={(v) => onChange({ ...t, field: v.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_') })} />
          <Box value={t.value ?? ''} placeholder="Only when it becomes this value, e.g. hot (empty = any value)" onChangeText={(value) => onChange({ ...t, value })} />
          <Hint>Starts when your team changes that field on a contact in WA Starbuz. Changes made anywhere else, or by a bot, are not seen here.</Hint>
        </Section>
      ) : null}
      {t.kind === 'agent_assigned' || t.kind === 'chat_closed' ? (
        <Section title="How it works"><Hint>{t.kind === 'agent_assigned' ? 'Starts when a chat is given to a team member in WA Starbuz.' : 'Starts when your team marks a chat as done in WA Starbuz.'} Changes made anywhere else are not seen here. Each contact starts it at most once a minute.</Hint></Section>
      ) : null}
      {t.kind === 'date_based' ? (
        <Section title="Which date">
          <Box value={t.field ?? ''} placeholder="Field that holds the date, e.g. appointment_date" onChangeText={(v) => onChange({ ...t, field: v.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_') })} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {(['before', 'on', 'after'] as const).map((x) => <Pill key={x} on={(t.when ?? 'before') === x} label={x === 'on' ? 'On the day' : x === 'before' ? 'Days before' : 'Days after'} onPress={() => onChange({ ...t, when: x, days: x === 'on' ? 0 : t.days || 1 })} />)}
          </View>
          {(t.when ?? 'before') !== 'on' ? <Box value={String(t.days ?? 1)} placeholder="How many days" onChangeText={(v) => onChange({ ...t, days: parseInt(v.replace(/\D/g, ''), 10) || 0 })} /> : null}
          <Box value={t.time ?? '09:00'} placeholder="Time of day, e.g. 09:00 (India time)" onChangeText={(v) => onChange({ ...t, time: v.trim() })} />
          <Hint>Checked every 5 minutes against the date saved in that bot field for each contact (set by a Sheet row, another app or a question). Each contact starts it once per day. The date can be 2026-12-25 or 25/12/2026. These people may be outside the 24-hour window, so start with an approved template.</Hint>
        </Section>
      ) : null}
      {t.kind === 'sheet_row' ? (
        <Section title="Which Google Sheet">
          <ConnectNotice app="google" text="Sign in with Google once; then pick the sheet here." />
          <SheetPicker channelId={channelId} value={{ spreadsheetId: t.spreadsheetId, sheetTitle: t.sheetTitle, sheet: t.sheet }} onChange={(v) => onChange({ ...t, ...v })} onInfo={setSheetInfo} />
          {sheetInfo?.columns.length ? (
            <>
              <Text variant="caption" weight="700">Phone number column</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {sheetInfo.columns.filter(Boolean).map((c) => <Pill key={c} on={t.phoneCol === c} label={c} onPress={() => onChange({ ...t, phoneCol: c })} />)}
              </View>
            </>
          ) : null}
          <Hint>Checked every 2 minutes. Each new row starts the bot for that row’s number (10-digit numbers get +91); rows already in the sheet are skipped. Every other column is saved as a field (“City” → {'{{city}}'}). These people haven’t messaged you, so start with an approved template.</Hint>
        </Section>
      ) : null}
      {t.kind === 'phone_received' ? <Section title="How it works"><Hint>Starts when the customer types a phone number in the chat (10 to 13 digits) and no keyword matched. The number is saved as {'{{phone_found}}'}. A bot that is waiting for an answer to a question gets the number as the answer instead.</Hint></Section> : null}
      {t.kind === 'form_submit' ? (
        <Section title="Which form">
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Pill on={!t.formId} label="Any form" onPress={() => onChange({ ...t, formId: '' })} />
            {(formsQ.data ?? []).map((f) => <Pill key={f.id} on={t.formId === f.id} label={f.name || 'Untitled'} onPress={() => onChange({ ...t, formId: f.id })} />)}
          </View>
          <Hint>Starts when someone finishes {t.formId ? 'this form' : 'any of your WhatsApp forms'} on WhatsApp. Each answer is saved as {'{{form_<field>}}'} (for example {'{{form_email}}'}), so later steps can use it or a Condition step can branch on it. If a “Send a form” step is already waiting for this person’s form, that step handles it instead.</Hint>
        </Section>
      ) : null}
      {t.kind === 'template_button' ? (
        <Section title="Which buttons">
          <Box value={raw} placeholder="Any button (or titles: Yes I'm in, Interested)" onChangeText={(v) => { setRaw(v); onChange({ ...t, buttons: list(v) }); }} />
        </Section>
      ) : null}
      {t.kind === 'webhook' && t.provider === 'razorpay' ? (
        <Section title="Connect Razorpay">
          <Row2><BrandLogo brand="razorpay" size={30} /><Text variant="caption" weight="700">Razorpay dashboard → Settings → Webhooks</Text></Row2>
          <Hint>{`1. Add a webhook and paste the link below.\n2. Tick the event ${({ payment_failed: '“payment.failed”', payment_authorized: '“payment.authorized”', link_expired: '“payment_link.expired” and “payment_link.cancelled”', link_partial: '“payment_link.partially_paid”', dispute: '“payment.dispute.created”' } as Record<string, string>)[t.preset ?? ''] ?? '“payment.captured”' + ' (and “payment_link.paid” if you use payment links)'}.\n3. Choose a webhook secret in Razorpay and paste the same secret here, so only real Razorpay events are accepted.\n4. Ask for the customer’s phone at checkout (or put it in the order notes as “phone”) so the bot knows who to message.`}</Hint>
          <Box value={t.signSecret ?? ''} placeholder="Razorpay webhook secret (the one you set there)" onChangeText={(signSecret) => onChange({ ...t, signSecret })} />
          <Hint>These become fields in the next steps: amount, currency, status, ref (payment id), order_id, email, method, error, and every note you attach to the payment.</Hint>
        </Section>
      ) : null}
      {t.kind === 'webhook' && t.provider === 'pabbly' ? (
        <Section title="Connect Pabbly Connect">
          <PabblyTrigger t={t} link={link} channelId={channelId} botId={botId} onChange={onChange} />
        </Section>
      ) : null}
      {t.kind === 'order' || t.kind === 'missed_call' ? (
        <Section title={t.kind === 'order' ? 'Which order updates' : 'Connect your missed-call number'}>
          {t.kind === 'order' ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              <Pill on={!(t.statuses ?? []).length} label="Any" onPress={() => onChange({ ...t, statuses: [] })} />
              {([['created', 'New order'], ['paid', 'Paid'], ['fulfilled', 'Shipped'], ['cancelled', 'Cancelled'], ['updated', 'Changed'], ['abandoned', 'Cart left without ordering']] as const).map(([v, l]) => {
                const on = (t.statuses ?? []).includes(v);
                return <Pill key={v} on={on} label={l} onPress={() => onChange({ ...t, statuses: on ? (t.statuses ?? []).filter((x) => x !== v) : [...(t.statuses ?? []), v] })} />;
              })}
            </View>
          ) : null}
          {t.kind === 'order' && (t.statuses ?? []).includes('abandoned') ? (
            <>
              <Text variant="caption" weight="700">Remind them about the cart after</Text>
              <Chips value={String(t.abandonAfterMin ?? 60)} options={[['30', '30 min'], ['60', '1 hour'], ['180', '3 hours'], ['720', '12 hours'], ['1440', '1 day']]} onChange={(v) => onChange({ ...t, abandonAfterMin: Number(v) })} />
              <Hint>{'If they place the order before then, no reminder goes out. Send them {{cart_url}} so they can finish in one tap. “Any” does not include left carts; tick it here.'}</Hint>
            </>
          ) : null}
          <Hint>{t.kind === 'order'
            ? 'In your shop or store app (or Pabbly), send each order to the link below with the customer’s phone. The bot gets {{order_id}}, {{order_total}}, {{order_status}}, {{order_items}}, {{order_url}} and {{order_tracking}}.'
            : 'In your missed-call service, set this link as the “call received” webhook. The caller’s number starts the bot; {{call_time}} and {{call_to}} are saved.'}</Hint>
          <View style={[styles.code, { backgroundColor: colors.surfaceAlt }]}>
            <Text variant="micro" selectable style={{ fontFamily: 'monospace', color: colors.text }}>{eventLink}</Text>
          </View>
          <Pressable onPress={() => { void Clipboard.setStringAsync(eventLink); toast('Link copied'); }} style={[styles.copy, { backgroundColor: colors.primarySoft }]}>
            <Copy size={13} color={colors.primaryText} />
            <Text variant="micro" weight="700" tone="primary">Copy link</Text>
          </Pressable>
          <Hint>These customers usually haven’t written to you in the last 24 hours, so make the first step an approved template.</Hint>
        </Section>
      ) : null}
      {t.kind === 'order' || t.kind === 'missed_call' ? <HookCapture channelId={channelId} botId={botId} t={t} onChange={onChange} /> : null}
      {t.kind === 'webhook' && t.provider !== 'pabbly' ? <HookCapture channelId={channelId} botId={botId} t={t} onChange={onChange} /> : null}
      {t.kind === 'webhook' && t.provider !== 'pabbly' ? (
        <Section title="Link for your other app">
          <View style={[styles.code, { backgroundColor: colors.surfaceAlt }]}>
            <Text variant="micro" selectable style={{ fontFamily: 'monospace', color: colors.text }}>{link}</Text>
          </View>
          <Pressable onPress={() => { void Clipboard.setStringAsync(link); toast('Link copied'); }} style={[styles.copy, { backgroundColor: colors.primarySoft }]}>
            <Copy size={13} color={colors.primaryText} />
            <Text variant="micro" weight="700" tone="primary">Copy link</Text>
          </Pressable>
          <Hint>Paste this link into your website form, shop or automation app (Pabbly, Zapier, Make). It must send the customer’s WhatsApp number; their name and other details are optional.</Hint>
          <DevDetails />
          {t.preset ? <Hint>{`For a payment, send these fields: amount, status and ref (the payment or order id). They become {{amount}}, {{status}} and {{ref}} in the steps after this. In Razorpay or Pabbly, point the ${t.preset === 'payment_received' ? 'payment captured' : 'payment failed'} event at this link.`}</Hint> : null}
          <Hint>The fields are saved on the contact and can be used as {'{{course}}'} in messages. It works once the bot is published{published ? '' : ' (publish to activate this link)'}, and only for test numbers while the bot is in Test. WhatsApp allows free messages only within 24 hours of the customer’s last message.</Hint>
        </Section>
      ) : null}

      <Section title="Then">
        {targets.length ? targets.map((x, i) => <Text key={x} variant="caption">{`${targets.length > 1 ? `${i + 1}. ` : ''}Runs “${stepDisplayName(flow.steps[x])}”`}</Text>) : <Text variant="caption">Not connected yet: tap the “+” on the card to add the first step.</Text>}
        <Hint>Use “Connect another step” on the card to start several steps from this trigger. They run one after another: when one branch finishes (or waits and then finishes), the next one runs.</Hint>
      </Section>

      <Pressable onPress={onDelete} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 }}>
        <Trash2 size={15} color={colors.danger} />
        <Text variant="caption" weight="600" tone="danger">Remove this trigger</Text>
      </Pressable>
    </View>
  );
}

function Row2({ children }: { children: React.ReactNode }) { return <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>{children}</View>; }

/** Shows the newest real event this link received, so the next steps can pick its fields by name. */
function HookCapture({ channelId, botId, t, onChange }: { channelId: string; botId: string; t: Trigger; onChange: (t: Trigger) => void }) {
  const { colors } = useTheme();
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState<{ at: number; number: string; name: string; fields: Record<string, string> } | null | undefined>(undefined);
  const check = async () => {
    setBusy(true);
    try { const r = await hookLast(channelId, botId, t.secret ?? ''); setLast(r.last); if (!r.last) toast('Nothing received yet. Send a test from the other app, then check again.'); }
    catch (e) { toast(e instanceof Error ? e.message : 'Could not check'); }
    setBusy(false);
  };
  const use = () => { if (!last) return; onChange({ ...t, samples: { ...(last.name ? { name: last.name } : {}), ...last.fields } }); toast('Fields saved. They now appear in “Insert data” for the next steps.'); };
  const saved = Object.keys(t.samples ?? {});
  return (
    <Section title="Test with a real event">
      <Hint>Send one test from the other app (the bot must be saved as a draft; publishing is only needed to really start conversations). Then check here to see exactly what arrived.</Hint>
      <Pressable onPress={() => void check()} disabled={busy} style={[styles.copy, { backgroundColor: colors.primarySoft }]}><Text variant="micro" weight="700" tone="primary">{busy ? 'Checking…' : 'Check for the latest event'}</Text></Pressable>
      {last ? (
        <View style={[styles.code, { backgroundColor: colors.surfaceAlt, gap: 2 }]}>
          <Text variant="micro" tone="muted">Received {new Date(last.at).toLocaleTimeString()}{last.number ? ` · number ${last.number}` : ' · no phone number found'}</Text>
          {Object.entries(last.fields).slice(0, 14).map(([k, v]) => <Text key={k} variant="micro" style={{ fontFamily: 'monospace', color: colors.text }}>{`{{${k}}} = ${v.slice(0, 60)}`}</Text>)}
        </View>
      ) : null}
      {last ? <Pressable onPress={use} style={[styles.copy, { backgroundColor: colors.primarySoft }]}><Text variant="micro" weight="700" tone="primary">Use these fields in my steps</Text></Pressable> : null}
      {saved.length ? <Hint>{`Fields available to the next steps: ${saved.join(', ')}`}</Hint> : null}
    </Section>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.section, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Text variant="caption" weight="700" style={{ color: colors.textMuted }}>{title}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  icon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  section: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 10 },
  code: { borderRadius: 8, padding: 10 },
  copy: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
});

/** The exact format, folded away: only the person wiring up a form or server needs it. */
function DevDetails() {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <Pressable onPress={() => setOpen((o) => !o)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={{ minHeight: 36, justifyContent: 'center', alignSelf: 'flex-start' }}>
        <Text variant="caption" weight="700" tone="primary">{open ? 'Hide the details for your developer' : 'Show the details for your developer'}</Text>
      </Pressable>
      {open ? (
        <>
          <Hint>Send a POST request with a JSON body like this:</Hint>
          <View style={[styles.code, { backgroundColor: colors.surfaceAlt }]}>
            <Text variant="micro" selectable style={{ fontFamily: 'monospace', color: colors.text }}>{'{\n  "number": "919876543210",\n  "name": "Priya",\n  "fields": { "course": "Parenting 101" }\n}'}</Text>
          </View>
        </>
      ) : null}
    </View>
  );
}
