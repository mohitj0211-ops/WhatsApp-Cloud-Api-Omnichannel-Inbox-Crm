/** Plain-language Pabbly Connect setup, for the trigger (Pabbly → bot) and the action (bot → Pabbly). No JSON, no code. */
import * as Clipboard from 'expo-clipboard';
import { Check, Copy } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui';
import { toast } from '@/lib/toast';
import { hookLast, type ActionItem, type Trigger } from '@/services/bots';
import { useTheme } from '@/theme/ThemeProvider';
import { BrandLogo } from './BrandLogo';
import { Box, Hint, Pill, TextWithFields, useDataItems } from './StepEditor';

function Step({ n, title, children, done }: { n: number; title: string; children?: React.ReactNode; done?: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      <View style={[styles.num, { backgroundColor: done ? '#059669' : colors.primarySoft }]}>{done ? <Check size={13} color="#fff" /> : <Text variant="micro" weight="700" tone="primary">{n}</Text>}</View>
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
      <Copy size={13} color={colors.primary} /><Text variant="micro" weight="700" tone="primary">{label}</Text>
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
          <View style={[styles.row, { borderColor: '#05966955', backgroundColor: '#05966910', flexDirection: 'column', alignItems: 'flex-start' }]}>
            <Text variant="caption" weight="700">{got.number ? 'Received. Pabbly is connected.' : 'Received, but no phone number was found: add the “number” row.'}</Text>
            <Text variant="micro" tone="muted">{`Details you can use: ${Object.keys(got.fields).join(', ') || 'none besides the number'}`}</Text>
          </View>
        ) : null}
      </Step>
      <Hint>{t.secret ? 'The bot has to be published to start real conversations. Test events work as soon as the bot is saved.' : ''}</Hint>
    </View>
  );
}

/** The bot sends the contact's details to a Pabbly workflow. */
export function PabblyAction({ a, fields, onChange, testing, onTest, result }: { a: Extract<ActionItem, { kind: 'webhook' }>; fields: string[]; onChange: (a: ActionItem) => void; testing: boolean; onTest: () => void; result: { ok: boolean; status?: number; error?: string } | null }) {
  const { colors } = useTheme();
  const send = a.send ?? {};
  const set = (p: Partial<NonNullable<typeof a.send>>) => onChange({ ...a, send: { ...send, ...p } });
  const extra = a.extra ?? [];
  const items = useDataItems();
  const [pick, setPick] = useState(false);
  const addData = (field: string, label: string) => { onChange({ ...a, extra: [...extra, { k: slug(label) || field, v: `{{${field}}}` }] }); setPick(false); };
  const groups: { title: string; rows: typeof items }[] = [];
  for (const d of items) { if (['name', 'number'].includes(d.field)) continue; const title = d.group === 'contact' ? 'About the contact' : d.group === 'trigger' ? `From the trigger · ${d.source}` : `From step · ${d.source}`; const g = groups.find((x) => x.title === title); if (g) g.rows.push(d); else groups.push({ title, rows: [d] }); }
  const okUrl = /^https:\/\/\S+/.test(a.url.trim());
  return (
    <View style={{ gap: 14 }}>
      <Step n={1} title="In Pabbly, start a workflow with “Webhook by Pabbly”" done={okUrl}>
        <Hint>Pabbly shows a “Webhook URL” (a web link). Copy it.</Hint>
      </Step>
      <Step n={2} title="Paste that link here" done={okUrl}>
        <Box value={a.url} placeholder="Paste the Pabbly webhook link" onChangeText={(url) => onChange({ ...a, url: url.trim(), method: 'POST' })} />
        {a.url && !okUrl ? <Text variant="micro" tone="danger">The link must start with https://</Text> : null}
      </Step>
      <Step n={3} title="Choose what to send to Pabbly">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          <Pill on={send.phone !== false} label="Phone number" onPress={() => set({ phone: send.phone === false })} />
          <Pill on={send.name !== false} label="Name" onPress={() => set({ name: send.name === false })} />
          <Pill on={send.all !== false} label="Everything saved about them" onPress={() => set({ all: send.all === false })} />
        </View>
        {extra.map((x, i) => (
          <View key={i} style={{ gap: 4 }}>
            <View style={{ flexDirection: 'row', gap: 6, alignItems: 'center' }}>
              <Box value={x.k} placeholder="Name Pabbly will show, e.g. interest" onChangeText={(k) => onChange({ ...a, extra: extra.map((y, j) => (j === i ? { ...y, k } : y)) })} style={{ flex: 1 }} />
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
                <Text variant="micro" weight="700" tone="muted" style={{ textTransform: 'uppercase' }}>{g.title}</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                  {g.rows.map((d) => <Pill key={d.source + d.field} label={d.sample ? `${d.label} · ${d.sample.slice(0, 18)}` : d.label} onPress={() => addData(d.field, d.label)} />)}
                </View>
              </View>
            ))}
          </View>
        ) : null}
      </Step>
      <Step n={4} title="Send a test" done={!!result?.ok}>
        <Pressable onPress={onTest} disabled={testing || !okUrl} style={[styles.big, { backgroundColor: colors.primary, opacity: testing || !okUrl ? 0.5 : 1 }]}>
          <Text variant="caption" weight="700" style={{ color: '#fff' }}>{testing ? 'Sending…' : 'Send a test to Pabbly'}</Text>
        </Pressable>
        <Hint>Pabbly receives sample details. Then in Pabbly press “Save” on the webhook step so it learns the fields, and add your next step there.</Hint>
        {result ? <Text variant="caption" weight="700" style={{ color: result.ok ? '#059669' : '#DC2626' }}>{result.ok ? 'Pabbly received it.' : result.error || 'Pabbly did not accept it. Check the link.'}</Text> : null}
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
