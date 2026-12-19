/** Plain-language Pabbly Connect / Zapier / Make setup, for the trigger (Pabbly → bot) and the action (bot → Pabbly). No JSON, no code. */
import * as Clipboard from 'expo-clipboard';
import { Check, Copy } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui';
import { HOOK_APPS, hookAppOf, hookLinkProblem, linkIn, sampleFor, type HookApp } from '@/lib/integrations';
import { toast } from '@/lib/toast';
import { hookLast, testStep, type ActionItem, type Trigger } from '@/services/bots';
import { useTheme } from '@/theme/ThemeProvider';
import { BrandLogo } from './BrandLogo';
import { Box, Hint, Pill, TextWithFields, useDataItems } from './StepEditor';

function Step({ n, title, children, done }: { n: number; title: string; children?: React.ReactNode; done?: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <View style={[styles.num, { backgroundColor: done ? colors.success : colors.primarySoft }]}>{done ? <Check size={13} color="#fff" /> : <Text variant="micro" weight="700" tone="primary">{n}</Text>}</View>
      <View style={{ flex: 1, gap: 6 }}>
        <Text variant="caption" weight="700">{title}</Text>
        {children}
      </View>
    </View>
  );
}
function CopyBtn({ text, label, done }: { text: string; label: string; done?: string }) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={() => { void Clipboard.setStringAsync(text); toast(done ?? 'Copied'); }} style={[styles.btn, { backgroundColor: colors.primarySoft }]}>
      <Copy size={13} color={colors.primaryText} /><Text variant="micro" weight="700" tone="primary">{label}</Text>
    </Pressable>
  );
}
const slug = (v: string) => v.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 30);

/** Pabbly starts the bot: copy the link, tell Pabbly what to send, press "Listen", done. */
export function PabblyTrigger({ t, link, channelId, botId, onChange }: { t: Trigger; link: string; channelId: string; botId: string; onChange: (t: Trigger) => void }) {
  const { colors } = useTheme();
  const [extra, setExtra] = useState('');
  const [listening, setListening] = useState(false);
  const [got, setGot] = useState<{ at: number; fields: Record<string, string>; number: string } | null>(null);
  const stop = useRef(false);
  useEffect(() => () => { stop.current = true; }, []);
  const mine = t.wantFields ?? [];
  const rows: [string, string][] = [['number', 'Customer’s phone number with country code (needed)'], ['name', 'Customer’s name (optional)'], ...mine.map((k): [string, string] => [k, 'Your own detail'])];
  const listen = async () => {
    setListening(true); setGot(null); stop.current = false;
    let base = 0;
    try { base = (await hookLast(channelId, botId, t.secret ?? '')).last?.at ?? 0; } catch { /* none yet */ }
    for (let i = 0; i < 40 && !stop.current; i++) {
      try {
        const r = await hookLast(channelId, botId, t.secret ?? '');
        if (r.last && r.last.at > base) {
          setGot({ at: r.last.at, fields: r.last.fields, number: r.last.number });
          onChange({ ...t, samples: { ...(r.last.name ? { name: r.last.name } : {}), ...r.last.fields } });
          toast('Pabbly connected. Its details are ready to use in your steps.');
          setListening(false);
          return;
        }
      } catch { /* keep listening */ }
      await new Promise((res) => setTimeout(res, 3000));
    }
    setListening(false);
    if (!stop.current) toast('Nothing arrived yet. Run the test in Pabbly, then press Listen again.');
  };
  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><BrandLogo brand="pabbly" size={30} /><Text variant="caption" weight="700">Start this bot from a Pabbly workflow</Text></View>
      <Step n={1} title="Copy this link">
        <CopyBtn text={link} label="Copy link" done="Link copied. Paste it in Pabbly." />
      </Step>
      <Step n={2} title="In Pabbly, add the step “API by Pabbly”">
        <Hint>Choose the method POST, paste the link in the URL box, and set the payload type to JSON.</Hint>
      </Step>
      <Step n={3} title="Under Payload, add these rows">
        <Hint>On the left type the name shown here, on the right pick the matching value from your Pabbly trigger.</Hint>
        <View style={{ gap: 6 }}>
          {rows.map(([k, why]) => (
            <View key={k} style={[styles.row, { borderColor: colors.border, backgroundColor: colors.surface }]}>
              <View style={{ flex: 1 }}><Text variant="caption" weight="700" style={{ fontFamily: 'monospace' }}>{k}</Text><Text variant="micro" tone="muted">{why}</Text></View>
              <CopyBtn text={k} label="Copy" done={`“${k}” copied`} />
              {k !== 'number' && k !== 'name' ? <Pressable onPress={() => onChange({ ...t, wantFields: mine.filter((x) => x !== k) })} hitSlop={6}><Text variant="micro" tone="danger" weight="700">Remove</Text></Pressable> : null}
            </View>
          ))}
        </View>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <Box value={extra} placeholder="Another detail, e.g. course or amount" onChangeText={setExtra} style={{ flex: 1 }} />
          <Pill label="Add" onPress={() => { const k = slug(extra); if (k && !['number', 'name'].includes(k) && !mine.includes(k)) onChange({ ...t, wantFields: [...mine, k] }); setExtra(''); }} />
        </View>
        <Hint>Each detail becomes something you can put into your messages, like {'{{course}}'}.</Hint>
      </Step>
      <Step n={4} title="Test it" done={!!got}>
        <Pressable onPress={() => void listen()} disabled={listening} style={[styles.big, { backgroundColor: listening ? colors.surfaceAlt : colors.primary }]}>
          <Text variant="caption" weight="700" style={{ color: listening ? colors.text : '#fff' }}>{listening ? 'Waiting for Pabbly… (run the test in Pabbly now)' : got ? 'Listen again' : 'Listen for Pabbly'}</Text>
        </Pressable>
        <Hint>Press this, then press “Save & Send Test” in Pabbly. When it arrives, we pick up its details by ourselves.</Hint>
        {got ? (
          <View style={[styles.row, { borderColor: colors.success + '55', backgroundColor: colors.successSoft, flexDirection: 'column', alignItems: 'flex-start' }]}>
            <Text variant="caption" weight="700">{got.number ? 'Received. Pabbly is connected.' : 'Received, but no phone number was found: add the “number” row.'}</Text>
            <Text variant="micro" tone="muted">{`Details you can use: ${Object.keys(got.fields).join(', ') || 'none besides the number'}`}</Text>
          </View>
        ) : null}
      </Step>
      <Hint>{t.secret ? 'The bot has to be published to start real conversations. Test events work as soon as the bot is saved.' : ''}</Hint>
    </View>
  );
}

/** The bot sends the contact's details to a Pabbly / Zapier / Make workflow: open the app, copy its link, tap “Paste link”, done (a test goes out by itself). */
export function PabblyAction({ a, fields, onChange, testing, onTest, result, app = 'pabbly' }: { a: Extract<ActionItem, { kind: 'webhook' }>; fields: string[]; onChange: (a: ActionItem) => void; testing: boolean; onTest: (a?: ActionItem) => void; result: { ok: boolean; status?: number; error?: string } | null; app?: HookApp }) {
  const { colors } = useTheme();
  const info = HOOK_APPS[app];
  const send = a.send ?? {};
  const set = (p: Partial<NonNullable<typeof a.send>>) => onChange({ ...a, send: { ...send, ...p } });
  const extra = a.extra ?? [];
  const items = useDataItems();
  const [pick, setPick] = useState(false);
  const [typed, setTyped] = useState(false);
  const addData = (field: string, label: string) => { onChange({ ...a, extra: [...extra, { k: slug(label) || field, v: `{{${field}}}` }] }); setPick(false); };
  const groups: { title: string; rows: typeof items }[] = [];
  for (const d of items) { if (['name', 'number'].includes(d.field)) continue; const title = d.group === 'contact' ? 'About the contact' : d.group === 'trigger' ? `From the trigger · ${d.source}` : `From step · ${d.source}`; const g = groups.find((x) => x.title === title); if (g) g.rows.push(d); else groups.push({ title, rows: [d] }); }
  const problem = hookLinkProblem(a.url, app);
  const okUrl = /^https:\/\/\S+/.test(a.url.trim()) && !problem;
  const applyLink = (raw: string) => {
    const url = linkIn(raw) || raw.trim();
    const next = { ...a, url, method: 'POST' as const, provider: hookAppOf(url) || app };
    onChange(next);
    if (/^https:\/\/\S+$/.test(url) && !hookLinkProblem(url, app)) onTest(next);
  };
  const paste = async () => {
    try {
      const txt = await Clipboard.getStringAsync();
      if (!linkIn(txt)) { toast(`No link found. Copy the link in ${info.name} first, or type it below.`); setTyped(true); return; }
      applyLink(txt);
    } catch { setTyped(true); toast('Your browser blocked pasting. Paste the link in the box instead.'); }
  };
  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>{app === 'pabbly' ? <BrandLogo brand="pabbly" size={30} /> : null}<Text variant="caption" weight="700">{`Send the details to ${info.name}`}</Text></View>
      <Step n={1} title={`Open ${info.name}`} done={okUrl}>
        <Hint>{info.start}</Hint>
        <Pressable onPress={() => void Linking.openURL(info.open)} style={[styles.btn, { backgroundColor: colors.primarySoft }]}><Text variant="micro" weight="700" tone="primary">{`Open ${info.name}`}</Text></Pressable>
      </Step>
      <Step n={2} title="Copy its link" done={okUrl}>
        <Hint>{info.where}</Hint>
      </Step>
      <Step n={3} title="Paste it here" done={okUrl}>
        <Pressable onPress={() => void paste()} disabled={testing} style={[styles.big, { backgroundColor: colors.primary, opacity: testing ? 0.6 : 1 }]}>
          <Text variant="caption" weight="700" style={{ color: '#fff' }}>{testing ? `Sending a test to ${info.name}…` : okUrl ? 'Paste a different link' : 'Paste link'}</Text>
        </Pressable>
        {typed || a.url ? <Box value={a.url} placeholder={`Or paste the ${info.name} link here`} onChangeText={(url) => onChange({ ...a, url: url.trim(), method: 'POST' })} /> : <Pressable onPress={() => setTyped(true)}><Text variant="micro" tone="muted">Type or paste it yourself</Text></Pressable>}
        {problem ? <Text variant="micro" tone="danger">{problem}</Text> : null}
        <Hint>{`We send a test with sample details straight away, so ${info.name} learns every field.`}</Hint>
        {result ? (
          <View style={[styles.row, { borderColor: (result.ok ? colors.success : colors.danger) + '55', backgroundColor: result.ok ? colors.successSoft : colors.dangerSoft, flexDirection: 'column', alignItems: 'flex-start' }]}>
            <Text variant="caption" weight="700">{result.ok ? `✓ ${info.name} received it` : `${info.name} didn't get it`}</Text>
            <Text variant="micro" tone="muted">{result.ok ? info.after : result.error || 'Check the link and try again.'}</Text>
          </View>
        ) : null}
        {okUrl && !testing ? <Pressable onPress={() => onTest()}><Text variant="micro" tone="primary" weight="700">Send a test again</Text></Pressable> : null}
      </Step>
      <Step n={4} title={`What to send to ${info.name}`}>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          <Pill on={send.phone !== false} label="Phone number" onPress={() => set({ phone: send.phone === false })} />
          <Pill on={send.name !== false} label="Name" onPress={() => set({ name: send.name === false })} />
          <Pill on={send.all !== false} label="Everything saved about them" onPress={() => set({ all: send.all === false })} />
        </View>
        {extra.map((x, i) => (
          <View key={i} style={{ gap: 4 }}>
            <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
              <Box value={x.k} placeholder={`Name ${info.name} will show, e.g. interest`} onChangeText={(k) => onChange({ ...a, extra: extra.map((y, j) => (j === i ? { ...y, k } : y)) })} style={{ flex: 1 }} />
              <Pressable onPress={() => onChange({ ...a, extra: extra.filter((_, j) => j !== i) })} hitSlop={6}><Text variant="micro" tone="danger" weight="700">Remove</Text></Pressable>
            </View>
            <TextWithFields value={x.v} placeholder="Value: pick with Insert data, or type text" fields={fields} onChange={(v) => onChange({ ...a, extra: extra.map((y, j) => (j === i ? { ...y, v } : y)) })} />
          </View>
        ))}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          <Pill on={pick} label="+ Pick data to send" onPress={() => setPick(!pick)} />
          <Pill label="+ Own label and value" onPress={() => onChange({ ...a, extra: [...extra, { k: '', v: '' }] })} />
        </View>
        {pick ? (
          <View style={[styles.row, { borderColor: colors.border, backgroundColor: colors.surface, flexDirection: 'column', alignItems: 'stretch' }]}>
            <Hint>Tap anything to send it. Data from earlier steps shows up here once those steps are connected before this one.</Hint>
            {groups.map((g) => (
              <View key={g.title} style={{ gap: 4 }}>
                <Text variant="micro" weight="700" tone="muted">{g.title}</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {g.rows.map((d) => <Pill key={d.source + d.field} label={d.sample ? `${d.label} · ${d.sample.slice(0, 18)}` : d.label} onPress={() => addData(d.field, d.label)} />)}
                </View>
              </View>
            ))}
          </View>
        ) : null}
      </Step>
    </View>
  );
}
const styles = StyleSheet.create({
  num: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  btn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8, alignSelf: 'flex-start' },
  big: { paddingVertical: 11, borderRadius: 10, alignItems: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 10, padding: 8 },
});

/** For an AI agent's “send details to another app”: pick the app, paste its link, a test goes out by itself. */
export function HookLinkSetup({ channelId, url, provider, fields, onChange }: { channelId: string; url: string; provider?: HookApp; fields: string[]; onChange: (v: { url: string; provider?: HookApp }) => void }) {
  const { colors } = useTheme();
  const app: HookApp = provider ?? (hookAppOf(url) || 'pabbly');
  const info = HOOK_APPS[app];
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<{ ok: boolean; error?: string } | null>(null);
  const test = async (u: string) => {
    setBusy(true); setRes(null);
    try { const r = await testStep(channelId, { kind: 'webhook', provider: hookAppOf(u) || app, url: u, method: 'POST', send: { phone: true, name: true, all: true } }, sampleFor(fields)); setRes({ ok: r.ok, error: r.error }); }
    catch (e) { setRes({ ok: false, error: e instanceof Error ? e.message : 'Could not send the test.' }); }
    finally { setBusy(false); }
  };
  const applyRaw = (raw: string) => { const u = linkIn(raw) || raw.trim(); onChange({ url: u, provider: hookAppOf(u) || app }); if (/^https:\/\/\S+$/.test(u) && !hookLinkProblem(u, app)) void test(u); };
  const paste = async () => {
    try { const t = await Clipboard.getStringAsync(); if (linkIn(t)) applyRaw(t); else toast(`No link found. Copy the link in ${info.name} first, or type it below.`); }
    catch { toast('Your browser blocked pasting. Paste the link in the box instead.'); }
  };
  const problem = hookLinkProblem(url, app);
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {(['pabbly', 'zapier', 'make'] as const).map((x) => <Pill key={x} on={x === app} label={HOOK_APPS[x].name} onPress={() => { setRes(null); onChange({ url, provider: x }); }} />)}
      </View>
      <Hint>{`1. ${info.start} 2. ${info.where} 3. Tap “Paste link”.`}</Hint>
      <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
        <Pressable onPress={() => void Linking.openURL(info.open)} style={[styles.btn, { backgroundColor: colors.primarySoft }]}><Text variant="micro" weight="700" tone="primary">{`Open ${info.name}`}</Text></Pressable>
        <Pressable onPress={() => void paste()} disabled={busy} style={[styles.btn, { backgroundColor: colors.primary }]}><Text variant="micro" weight="700" style={{ color: '#fff' }}>{busy ? 'Sending a test…' : 'Paste link'}</Text></Pressable>
        {url && !problem ? <Pressable onPress={() => void test(url)} disabled={busy} style={[styles.btn, { backgroundColor: colors.primarySoft }]}><Text variant="micro" weight="700" tone="primary">Send a test</Text></Pressable> : null}
      </View>
      <Box value={url} placeholder={`Or paste the ${info.name} link here`} onChangeText={(u) => onChange({ url: u.trim(), provider: app })} />
      {problem ? <Text variant="micro" tone="danger">{problem}</Text> : null}
      {res ? <Text variant="caption" weight="700" style={{ color: res.ok ? colors.success : colors.danger }}>{res.ok ? `✓ ${info.name} received it. ${info.after}` : res.error || `${info.name} didn't get it. Check the link.`}</Text> : null}
    </View>
  );
}
