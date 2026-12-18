/** WhatsApp for TagMango: ready-made messages per event (like TagMango's Events), the templates behind them, and the activity log. */
import { useDesktop } from '@/hooks/useDesktop';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, Switch, View } from 'react-native';

import { Card, Input, Text } from '@/components/ui';
import { confirmAction, showAlert } from '@/lib/dialog';
import { toast } from '@/lib/toast';
import {
  tmFilters, tmKeys, tmPack, tmPackEdit, tmPackSetup, tmTestRule, tmToggleRule, type TmPackRow,
} from '@/services/tagmango';
import { AdvancedAutomations } from './Automations';
import { TM, TmButton as Button, TmChip as Chip, TmEmpty, TmLoading as Loading, TmPill, TmSeg, TmDrawer as Sheet } from './tm';
import { PickField, useTmChannel } from './ui';

type View_ = 'events' | 'templates' | 'custom';
const DELAYS = [{ v: 0, l: 'Right away' }, { v: 5, l: '5 min' }, { v: 30, l: '30 min' }, { v: 60, l: '1 hour' }, { v: 1440, l: '1 day' }];
const NEEDS_SERVICE = (e: string) => e.startsWith('order.') || e.startsWith('subscription.') || e === 'account.free-mango-subscribed';

const STATE: Record<string, { label: string; kind: 'active' | 'pending' | 'failed' | 'expired' | 'info' }> = {
  APPROVED: { label: 'Approved', kind: 'active' },
  PENDING: { label: 'Waiting for WhatsApp', kind: 'pending' },
  IN_APPEAL: { label: 'Waiting for WhatsApp', kind: 'pending' },
  REJECTED: { label: 'Rejected', kind: 'failed' },
  PAUSED: { label: 'Paused', kind: 'expired' },
  DISABLED: { label: 'Disabled', kind: 'failed' },
  MISSING: { label: 'Not found', kind: 'failed' },
  NOT_SUBMITTED: { label: 'Not sent yet', kind: 'info' },
};
const stateOf = (s: string) => STATE[s] ?? { label: s.toLowerCase(), kind: 'info' as const };

const SOURCE: Record<string, string> = {
  'first name': 'The person’s first name, from TagMango',
  service: 'Name of the service they bought or joined',
  link: 'Link to that service in TagMango',
  course: 'Name of the course',
  'Zoom session': 'Title of the Zoom session',
  'date and time': 'When the Zoom session starts, in your time zone',
  'joining link': 'The Zoom joining link',
};

/** The template with each blank highlighted and named, so it is clear what goes where. */
function VarBubble({ body, labels, numbered }: { body: string; labels: string[]; numbered?: boolean }) {
  const parts = body.split(/(\{\{\d+\}\})/g);
  return (
    <View style={{ backgroundColor: '#E7DFD4', borderRadius: 14, padding: 12 }}>
      <View style={{ backgroundColor: '#FFFFFF', borderRadius: 10, borderTopLeftRadius: 2, padding: 10, maxWidth: 380 }}>
        <Text style={{ color: '#111B21', fontSize: 14, lineHeight: 22 }}>
          {parts.map((p, i) => {
            const m = p.match(/^\{\{(\d+)\}\}$/);
            if (!m) return p;
            const n = Number(m[1]);
            return <Text key={i} style={{ backgroundColor: '#FFE3D0', color: TM.orangeDark, fontWeight: '700' }}>{` ${numbered ? `${n}: ` : ''}${labels[n - 1] ?? 'value'} `}</Text>;
          })}
        </Text>
      </View>
    </View>
  );
}

/** A WhatsApp-style bubble with the sample message. */
function Bubble({ text }: { text: string }) {
  return (
    <View style={{ backgroundColor: '#E7DFD4', borderRadius: 14, padding: 12 }}>
      <View style={{ backgroundColor: '#FFFFFF', borderRadius: 10, borderTopLeftRadius: 2, padding: 10, maxWidth: 360 }}>
        <Text style={{ color: '#111B21', fontSize: 14, lineHeight: 20 }}>{text}</Text>
      </View>
    </View>
  );
}

export function Automations({ seed }: { seed: { event?: string; webinar?: string } | null }) {
  const channelId = useTmChannel();
  const wide = useDesktop();
  const qc = useQueryClient();
  const [view, setView] = useState<View_>(seed ? 'custom' : 'events');
  const [open, setOpen] = useState<TmPackRow | null>(null);
  const [test, setTest] = useState('');
  const [busy, setBusy] = useState(false);
  const pack = useQuery({ queryKey: tmKeys.pack(channelId), queryFn: () => tmPack(channelId!), enabled: !!channelId, refetchInterval: 15000 });
  const filters = useQuery({ queryKey: tmKeys.filters(channelId), queryFn: () => tmFilters(channelId!), enabled: !!channelId && !!open && NEEDS_SERVICE(open.event) });
  const reload = () => void qc.invalidateQueries({ queryKey: ['tm', channelId] });
  const rows = pack.data?.rows ?? [];
  const waiting = rows.filter((r) => r.status === 'PENDING' || r.status === 'IN_APPEAL').length;
  const rejected = rows.filter((r) => r.status === 'REJECTED');
  const missing = rows.filter((r) => r.status === 'MISSING' || r.status === 'NOT_SUBMITTED').length;
  const marketing = rows.filter((r) => r.status === 'APPROVED' && r.category === 'MARKETING').length;
  const approved = rows.filter((r) => r.status === 'APPROVED').length;

  const setup = async () => {
    setBusy(true);
    try { const r = await tmPackSetup(channelId!); toast(r.failed.length ? 'Some messages could not be sent to WhatsApp' : 'Sent to WhatsApp for approval'); reload(); }
    catch (e) { void showAlert('Not set up', e instanceof Error ? e.message : 'Try again'); }
    setBusy(false);
  };
  const toggle = async (r: TmPackRow) => {
    if (!r.on && r.status !== 'APPROVED') { void showAlert('Not approved yet', 'WhatsApp has to approve this message before it can be sent. This usually takes a few minutes, sometimes up to a day.'); return; }
    if (!r.on) {
      const yes = await confirmAction({ title: 'Turn on?', message: `${r.title} will be sent to real people from your WhatsApp number whenever this happens in TagMango.`, confirmText: 'Turn on', cancelText: 'Cancel' });
      if (!yes) return;
    }
    try { await tmToggleRule(channelId!, r.ruleId, !r.on); reload(); }
    catch (e) { void showAlert('Not changed', e instanceof Error && /approved/i.test(e.message) ? 'WhatsApp has not approved this message yet.' : e instanceof Error ? e.message : 'Try again'); }
  };
  const save = async (patch: { delayMin?: number; service?: string }) => {
    if (!open) return;
    setOpen({ ...open, ...patch });
    try { await tmPackEdit(channelId!, open.key, patch); reload(); } catch (e) { void showAlert('Not saved', e instanceof Error ? e.message : 'Try again'); }
  };
  const sendTest = async () => {
    if (!open?.ruleId) return;
    setBusy(true);
    try { await tmTestRule(channelId!, open.ruleId, test.trim()); toast('Test message sent'); }
    catch (e) { void showAlert('Test not sent', e instanceof Error ? e.message : 'Try again'); }
    setBusy(false);
  };

  return (
    <View style={{ gap: 16 }}>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <TmSeg value={view} options={[{ value: 'events', label: 'Events' }, { value: 'templates', label: 'Templates' }, { value: 'custom', label: 'Your own & activity' }]} onChange={setView} />
        {view !== 'custom' ? <Button size="sm" variant="secondary" title="Refresh status" onPress={async () => { await qc.fetchQuery({ queryKey: tmKeys.pack(channelId), queryFn: () => tmPack(channelId!, true) }); reload(); }} /> : null}
      </View>

      {view === 'custom' ? <AdvancedAutomations seed={seed} /> : pack.isLoading ? <Loading /> : !pack.data?.setUp ? (
        <TmEmpty title="Set up your WhatsApp messages" body={pack.data?.error ? `WhatsApp said: ${pack.data.error}` : 'We send 16 ready-made messages to WhatsApp for approval on your own number, one for each TagMango event. Nothing is sent to your customers.'}
          action={busy ? 'Sending…' : 'Set up messages'} onAction={() => void setup()} />
      ) : (
        <>
          {missing ? (
            <Card style={{ borderColor: TM.orange, backgroundColor: 'rgba(242,104,28,0.06)' }}>
              <Text weight="700">{missing} new message{missing === 1 ? '' : 's'} to send to WhatsApp</Text>
              <Text variant="caption" tone="muted">We improved some wording. Send them for approval, then switch them on once approved.</Text>
              <View style={{ alignSelf: 'flex-start', marginTop: 8 }}><Button size="sm" title={busy ? 'Sending…' : 'Send for approval'} onPress={() => void setup()} loading={busy} /></View>
            </Card>
          ) : null}
          {marketing ? <Text variant="caption" tone="muted">{marketing} approved message{marketing === 1 ? ' is' : 's are'} billed by WhatsApp at the Marketing rate (higher cost).</Text> : null}
          {waiting ? (
            <Card style={{ borderColor: '#F5C77E', backgroundColor: 'rgba(245,158,11,0.08)' }}>
              <Text weight="700">WhatsApp is reviewing {waiting} message{waiting === 1 ? '' : 's'}</Text>
              <Text variant="caption" tone="muted">This takes a few minutes, sometimes up to a day. You can turn each one on as soon as it shows Approved. {approved} approved so far.</Text>
            </Card>
          ) : null}
          {rejected.length ? (
            <Card style={{ borderColor: '#F3A6A6', backgroundColor: 'rgba(239,68,68,0.06)' }}>
              <Text weight="700">{rejected.length} message{rejected.length === 1 ? ' was' : 's were'} rejected by WhatsApp</Text>
              <Text variant="caption" tone="muted">{rejected.map((r) => r.title).join(', ')}. Open one to see why, and tell us so we can reword it.</Text>
            </Card>
          ) : null}
          {pack.data.failed.length ? <Text variant="caption" style={{ color: TM.red }}>{pack.data.failed.length} could not be sent to WhatsApp: {pack.data.failed[0]?.err}. <Text variant="caption" weight="700" onPress={() => void setup()}>Try again</Text></Text> : null}

          {view === 'events' ? (
            <Card padded={false}>
              <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 10, gap: 8 }}>
                <Text variant="caption" tone="muted" weight="700" style={{ flex: 1 }}>WhatsApp message</Text>
                {wide ? <Text variant="caption" tone="muted" weight="700" style={{ width: 150 }}>Status</Text> : null}
                <Text variant="caption" tone="muted" weight="700" style={{ width: 60, textAlign: 'center' }}>ON</Text>
                <View style={{ width: 36 }} />
              </View>
              {rows.map((r) => (
                <Pressable key={r.key} onPress={() => setOpen(r)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 12, borderTopWidth: 1, borderColor: 'rgba(128,128,128,0.18)' }}>
                  <View style={{ flex: 1 }}>
                    <Text weight="600" numberOfLines={2}>{r.title}</Text>
                    {wide ? null : <View style={{ alignSelf: 'flex-start', marginVertical: 2 }}><TmPill label={stateOf(r.status).label} kind={stateOf(r.status).kind} /></View>}
                    <Text variant="caption" tone="muted" numberOfLines={1}>{r.hint}{r.status === 'APPROVED' && r.category === 'MARKETING' ? ' · Marketing rate' : ''}{r.sent ? ` · ${r.sent} sent` : ''}</Text>
                  </View>
                  {wide ? <View style={{ width: 150, alignItems: 'flex-start' }}><TmPill label={stateOf(r.status).label} kind={stateOf(r.status).kind} /></View> : null}
                  <View style={{ width: 60, alignItems: 'center' }}>
                    <Switch value={r.on} onValueChange={() => void toggle(r)} trackColor={{ true: TM.orange, false: '#D0D5DD' }} thumbColor="#fff" />
                  </View>
                  <View style={{ width: 36, alignItems: 'center' }}><Pencil size={16} color={TM.grey} /></View>
                </Pressable>
              ))}
            </Card>
          ) : (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
              {rows.map((r) => (
                <Pressable key={r.key} onPress={() => setOpen(r)} style={{ flexGrow: 1, flexBasis: 280, maxWidth: 420, minWidth: 0, gap: 8 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text weight="700" style={{ flex: 1 }} numberOfLines={1}>{r.title}</Text>
                    <TmPill label={stateOf(r.status).label} kind={stateOf(r.status).kind} />
                  </View>
                  <VarBubble body={r.body} labels={r.labels} />
                  <Text variant="caption" tone="faint">{r.category.toLowerCase()} · {r.name}</Text>
                </Pressable>
              ))}
            </View>
          )}
        </>
      )}

      <Sheet open={!!open} onClose={() => { setOpen(null); setTest(''); }} title={open?.title ?? ''} subtitle={open?.hint}
        footer={<Button title="Done" onPress={() => { setOpen(null); setTest(''); }} />}>
        {open ? (
          <View style={{ gap: 16 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <TmPill label={stateOf(open.status).label} kind={stateOf(open.status).kind} />
              <View style={{ flex: 1 }} />
              <Text variant="caption" tone="muted">{open.on ? 'ON' : 'OFF'}</Text>
              <Switch value={open.on} onValueChange={() => void toggle(open).then(() => setOpen(null))} trackColor={{ true: TM.orange, false: '#D0D5DD' }} thumbColor="#fff" />
            </View>
            {open.status === 'REJECTED' ? <Text variant="caption" style={{ color: TM.red }}>WhatsApp rejected this message{open.reason ? ` (${open.reason.toLowerCase().replace(/_/g, ' ')})` : ''}. Tell us and we will reword it.</Text> : null}
            <View style={{ gap: 6 }}>
              <Text variant="caption" weight="700">The message, with the blanks highlighted</Text>
              <VarBubble body={open.body} labels={open.labels} numbered />
            </View>
            <View style={{ gap: 6 }}>
              <Text variant="caption" weight="700">Where each blank comes from</Text>
              <Card padded={false}>
                {open.labels.map((l, i) => (
                  <View key={i} style={{ flexDirection: 'row', gap: 10, padding: 10, borderTopWidth: i ? 1 : 0, borderColor: 'rgba(128,128,128,0.18)' }}>
                    <Text weight="700" style={{ width: 28, color: TM.orangeDark }}>{i + 1}</Text>
                    <View style={{ flex: 1 }}>
                      <Text weight="600">{l}</Text>
                      <Text variant="caption" tone="muted">{SOURCE[l] ?? 'From TagMango'}. Example: {open.example[i]}</Text>
                    </View>
                  </View>
                ))}
              </Card>
              <Text variant="caption" tone="muted">These are filled automatically from the TagMango event that triggers the message. If TagMango does not send a value, a dash is used.</Text>
            </View>
            <View style={{ gap: 6 }}>
              <Text variant="caption" weight="700">Example of what the person receives</Text>
              <Bubble text={open.preview} />
            </View>
            <View style={{ gap: 6 }}>
              <Text variant="caption" weight="700">Send after</Text>
              <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                {DELAYS.map((d) => <Chip key={d.v} label={d.l} selected={open.delayMin === d.v} onPress={() => void save({ delayMin: d.v })} small />)}
              </View>
            </View>
            {NEEDS_SERVICE(open.event) ? (
              <PickField label="Only for this service" value={open.service} placeholder="All services" clearLabel="All services"
                options={(filters.data?.services ?? []).map((s) => ({ value: s.name, label: s.name }))} onPick={(service) => void save({ service })} />
            ) : null}
            {open.status === 'APPROVED' ? (
              <View style={{ gap: 6 }}>
                <Input label="Send a test to my own number" value={test} onChangeText={setTest} keyboardType="phone-pad" placeholder="919876543210" />
                <Button title="Send test" variant="secondary" onPress={() => void sendTest()} loading={busy} disabled={test.replace(/\D/g, '').length < 8} />
              </View>
            ) : null}
          </View>
        ) : null}
      </Sheet>
    </View>
  );
}
