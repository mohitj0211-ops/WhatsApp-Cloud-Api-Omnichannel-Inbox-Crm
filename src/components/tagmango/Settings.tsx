import { ChannelPicker } from './ChannelPicker';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Card, Input, Text } from '@/components/ui';
import { TM, TmButton as Button } from './tm';
import { confirmAction, showAlert } from '@/lib/dialog';
import { toast } from '@/lib/toast';
import { tmBackfill, tmDisconnect, tmImport, tmKeys, tmPackTestAll, tmSettings, type TmStatus } from '@/services/tagmango';
import { ago, Section, useTmChannel } from './ui';

/** Very small CSV reader: header row, comma separated, quotes allowed. */
const parseCsv = (text: string): Record<string, string>[] => {
  const rows: string[][] = []; let row: string[] = []; let cur = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; } else if (c === '"') q = false; else cur += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cur); cur = ''; if (row.some((x) => x.trim())) rows.push(row); row = []; }
    else cur += c;
  }
  row.push(cur); if (row.some((x) => x.trim())) rows.push(row);
  const head = (rows.shift() ?? []).map((h) => h.trim().toLowerCase());
  return rows.map((r) => Object.fromEntries(head.map((h, i) => [h, (r[i] ?? '').trim()])));
};

export function Settings({ status }: { status: TmStatus }) {
  const channelId = useTmChannel();
  const qc = useQueryClient();
  const [bearer, setBearer] = useState('');
  const [host, setHost] = useState(status.host);
  const [csv, setCsv] = useState('');
  const [busy, setBusy] = useState('');
  const [details, setDetails] = useState(false);
  const [testNums, setTestNums] = useState('');
  const quiet = status.quiet ?? { on: false, from: 22, to: 8 };
  const [qFrom, setQFrom] = useState(String(quiet.from));
  const [qTo, setQTo] = useState(String(quiet.to));
  const [fx, setFx] = useState<Record<string, string>>(Object.fromEntries(Object.entries(status.fx ?? {}).map(([k, v]) => [k, String(v)])));
  const put = (s: TmStatus) => qc.setQueryData(tmKeys.status(channelId), s);
  const run = async (what: string, fn: () => Promise<void>) => {
    setBusy(what);
    try { await fn(); } catch (e) { void showAlert('Something went wrong', e instanceof Error ? e.message : 'Try again'); }
    setBusy('');
  };

  return (
    <View style={{ gap: 16 }}>
      <Section title="WhatsApp number">
        <ChannelPicker />
      </Section>
      <Section title="Connection">
        <Card style={{ gap: 6 }}>
          <Text>Connected {ago(status.connectedAt)} · key {status.keyHint}</Text>
          <Text variant="caption" tone="muted">{status.hooks ? `${status.hooks.ok.length} live updates on${status.hooks.failed.length ? `, ${status.hooks.failed.length} could not be switched on` : ''}.` : ''}</Text>
          <Text variant="caption" tone="muted">Messages go from the WhatsApp number selected above. Replies from people land in that number’s inbox.</Text>
        </Card>
      </Section>

      <Section title="Bring in existing customers">
        <Card style={{ gap: 10 }}>
          <Text variant="caption" tone="muted">New activity arrives by itself. For customers who joined before connecting, add your TagMango Developer Tools key (Ultimate plan) and press the button, or import a CSV below.</Text>
          <Input label="Developer Tools key" value={bearer} onChangeText={setBearer} placeholder={status.bearer ? 'Saved. Paste again to replace.' : 'Paste the key'} secureTextEntry autoComplete="new-password" autoCapitalize="none" autoCorrect={false} />
          <Input label="TagMango address" value={host} onChangeText={setHost} placeholder="hub.yourbrand.com" autoCapitalize="none" />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button size="sm" variant="secondary" title="Save key" loading={busy === 'key'} disabled={!bearer.trim() && host === status.host}
              onPress={() => run('key', async () => { put(await tmSettings(channelId!, { bearerKey: bearer.trim() || undefined, host: host.trim() })); setBearer(''); toast('Saved'); })} />
            <Button size="sm" title="Load existing customers" loading={busy === 'fill'} disabled={!status.bearer}
              onPress={() => run('fill', async () => { const r = await tmBackfill(channelId!); await qc.invalidateQueries({ queryKey: ['tm', channelId] }); toast(r.running ? 'Loading in the background' : `${r.imported.added} people added`); })} />
          </View>
          {status.probe ? <Text variant="caption" tone="muted">{status.probe.running ? `Loading from TagMango… ${status.probe.imported.added} people so far. You can leave this page.` : status.probe.error ? `Stopped: ${status.probe.error}` : `Last load ${ago(status.probe.at)}: ${status.probe.imported.added} people added.`}</Text> : null}
          {status.probe ? (
            <View style={{ gap: 2 }}>
              <Pressable onPress={() => setDetails(!details)}><Text variant="caption" weight="700" style={{ color: TM.orangeDark }}>{details ? 'Hide details' : 'Show details (what TagMango answered)'}</Text></Pressable>
              {details ? status.probe.report.map((r) => (
                <Text key={r.path} variant="micro" tone="faint">{r.path.replace('/api/v1/external', '')} → {r.status || 'no answer'}{r.items ? ` · ${r.items} items` : ''}{r.keys.length ? ` · ${r.keys.join(', ')}` : ''}</Text>
              )) : null}
            </View>
          ) : null}
        </Card>
        <Card style={{ gap: 10 }}>
          <Text variant="caption" tone="muted">Or paste a CSV exported from TagMango. First row must name the columns: name, email, phone, service (any order).</Text>
          <Input label="CSV" value={csv} onChangeText={setCsv} multiline placeholder={'name,email,phone,service\nAsha,asha@mail.com,919876543210,Brain Mastery'} autoCapitalize="none" />
          <Button size="sm" title="Import" loading={busy === 'csv'} disabled={csv.trim().length < 10}
            onPress={() => run('csv', async () => { const r = await tmImport(channelId!, parseCsv(csv)); setCsv(''); await qc.invalidateQueries({ queryKey: ['tm', channelId] }); toast(`${r.added} added, ${r.skipped} skipped`); })} />
        </Card>
      </Section>

      <Section title="Defaults">
        <Card style={{ gap: 10 }}>
          <Input label="Country code for numbers saved without one" value={status.defaultDial} onChangeText={() => {}} editable={false} />
          <Text variant="caption" tone="muted">Time zone for Zoom times in messages: {status.tz}</Text>
        </Card>
      </Section>

      <Section title="Test every message">
        <Card style={{ gap: 10 }}>
          <Text variant="caption" tone="muted">Sends all 16 messages once, with sample words, to the numbers below only (not to customers). Separate numbers with commas, with country code.</Text>
          <Input label="Your numbers" value={testNums} onChangeText={setTestNums} placeholder="919876543210, 917000000000" />
          <Button title="Send all 16 as a test" loading={busy === 'testall'} onPress={() => run('testall', async () => {
            const numbers = testNums.split(/[,\s]+/).filter(Boolean);
            if (!numbers.length) { void showAlert('Add a number', 'Type at least one WhatsApp number with its country code.'); return; }
            const ok = await confirmAction({ title: 'Send test messages?', message: `This sends 16 messages to each of ${numbers.length} number${numbers.length > 1 ? 's' : ''}.`, confirmText: 'Send', cancelText: 'Cancel' });
            if (!ok) return;
            const r = await tmPackTestAll(channelId ?? '', numbers);
            void showAlert('Test finished', `${r.sent} sent, ${r.failed} not sent.` + (r.failed ? '\n' + r.results.filter((x) => !x.ok).slice(0, 5).map((x) => `${x.message}: ${x.error}`).join('\n') : ''));
          })} />
        </Card>
      </Section>

      <Section title="Quiet hours">
        <Card style={{ gap: 10 }}>
          <Text variant="caption" tone="muted">Messages that come due during quiet hours wait and go out when they end. Hours are in {status.tz} (0–23).</Text>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <View style={{ flex: 1 }}><Input label="From hour" value={qFrom} onChangeText={setQFrom} keyboardType="number-pad" /></View>
            <View style={{ flex: 1 }}><Input label="Until hour" value={qTo} onChangeText={setQTo} keyboardType="number-pad" /></View>
          </View>
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Button title={quiet.on ? 'Save quiet hours' : 'Turn on quiet hours'} loading={busy === 'quiet'} onPress={() => run('quiet', async () => { put(await tmSettings(channelId ?? '', { quiet: { on: true, from: Number(qFrom), to: Number(qTo) } })); toast('Quiet hours saved'); })} />
            {quiet.on ? <Button title="Turn off" variant="secondary" onPress={() => run('quiet', async () => { put(await tmSettings(channelId ?? '', { quiet: { on: false, from: Number(qFrom), to: Number(qTo) } })); toast('Quiet hours off'); })} /> : null}
          </View>
        </Card>
      </Section>

      <Section title="Exchange rates">
        <Card style={{ gap: 10 }}>
          <Text variant="caption" tone="muted">Used to show foreign payments in rupees. Rupees per one unit.</Text>
          {Object.keys(fx).map((k) => <Input key={k} label={k} value={fx[k]} onChangeText={(v) => setFx({ ...fx, [k]: v })} keyboardType="decimal-pad" />)}
          <Button title="Save rates" loading={busy === 'fx'} onPress={() => run('fx', async () => { put(await tmSettings(channelId ?? '', { fx: Object.fromEntries(Object.entries(fx).map(([k, v]) => [k, Number(v)])) })); toast('Rates saved'); })} />
        </Card>
      </Section>

      <Section title="Disconnect">
        <Card style={{ gap: 10 }}>
          <Text variant="caption" tone="muted">Switches off the live updates in TagMango and forgets the key. Your people, segments and automations stay here unless you also erase them.</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button size="sm" variant="secondary" title="Disconnect" loading={busy === 'off'} onPress={async () => {
              if (!(await confirmAction({ title: 'Disconnect TagMango?', message: 'Automations stop until you connect again.', confirmText: 'Disconnect', cancelText: 'Cancel', destructive: true }))) return;
              await run('off', async () => { put(await tmDisconnect(channelId!, false)); });
            }} />
            <Button size="sm" variant="danger" title="Disconnect and erase" loading={busy === 'wipe'} onPress={async () => {
              if (!(await confirmAction({ title: 'Erase everything?', message: 'All TagMango people, segments, automations and logs are deleted from here. This cannot be undone.', confirmText: 'Erase', cancelText: 'Cancel', destructive: true }))) return;
              await run('wipe', async () => { put(await tmDisconnect(channelId!, true)); });
            }} />
          </View>
        </Card>
      </Section>
    </View>
  );
}
