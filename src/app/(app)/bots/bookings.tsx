/**
 * Bookings: the built-in calendar for this WhatsApp number (no Google needed).
 * Upcoming bookings (today first) with move / cancel / done, plus the settings bots and AI agents book into:
 * services, working days and hours, slot length, reminders, "no reply" follow-ups and "payment received".
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { CalendarDays, ChevronLeft, Copy, Plus, X } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Field, Pills, ToggleCard } from '@/components/agents/parts';
import { Button, Card, Row, Screen, SegmentedControl, Skeleton, Switch, Text } from '@/components/ui';
import { useTemplates } from '@/hooks/queries';
import { useDesktop } from '@/hooks/useDesktop';
import { confirmAction } from '@/lib/dialog';
import { toast } from '@/lib/toast';
import {
  DAY_KEYS, DAY_LABEL, addBooking, friendlyTemplateName, langWord, templateBlanks, templateBody, templateFits, bookingKeys, cancelBooking, dismissBookingTodo, doneBooking, freeDays, freeTimes, getBooking, hoursWords, moveBooking, payHookUrl, saveBookingSettings, savePayHook,
  type Booking, type BookingSettings, type DayKey, type PickedTemplate,
} from '@/services/booking';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';

type Tab = 'upcoming' | 'settings' | 'reminders' | 'payments';
const istToday = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);

export default function BookingsScreen() {
  const { colors } = useTheme();
  const desktop = useDesktop();
  const { channelId, channelName } = useWhatsAppConfig();
  const q = useQuery({ queryKey: bookingKeys.all(channelId), queryFn: () => getBooking(channelId!), enabled: !!channelId, refetchInterval: 60000 });
  const [picked, setTab] = useState<Tab | null>(null);
  // Not set up yet: open on the settings.
  const tab: Tab = picked ?? (q.data && !q.data.ready ? 'settings' : 'upcoming');
  return (
    <Screen title="Bookings" subtitle={channelName ? `Appointments booked on ${channelName}` : 'Appointments your bots and AI agents book'} hero back={false} scroll maxWidth={860}
      actions={[{ label: 'All bots', icon: <ChevronLeft size={18} color={desktop ? colors.text : colors.onHero} />, onPress: () => router.push('/(app)/bots') }]}>
      <View style={{ gap: 12, padding: 16 }}>
        <SegmentedControl value={tab} onChange={setTab} options={[{ value: 'upcoming', label: 'Upcoming' }, { value: 'settings', label: 'Hours & services' }, { value: 'reminders', label: 'Reminders' }, { value: 'payments', label: 'Payments' }]} />
        {!channelId ? <Text tone="muted">Pick your WhatsApp number first.</Text> : q.isLoading || !q.data ? <Skeleton h={120} /> : (
          <>
            {q.data.todo.map((t) => (
              <Card key={t.id} style={{ borderColor: colors.warning, borderWidth: 1 }}>
                <Row style={{ alignItems: 'flex-start' }}>
                  <Text variant="caption" style={{ flex: 1 }}>{`${t.text}${t.count > 1 ? ` (${t.count} times)` : ''}`}</Text>
                  <Pressable hitSlop={8} accessibilityLabel="Hide" onPress={() => void dismissBookingTodo(channelId, t.id).then(() => q.refetch())}><X size={16} color={colors.textMuted} /></Pressable>
                </Row>
              </Card>
            ))}
            {tab === 'upcoming' ? <Upcoming channelId={channelId} /> : null}
            {tab === 'settings' ? <HoursSettings key={JSON.stringify(q.data.settings)} channelId={channelId} settings={q.data.settings} ready={q.data.ready} /> : null}
            {tab === 'reminders' ? <ReminderSettings key={JSON.stringify(q.data.settings)} channelId={channelId} settings={q.data.settings} /> : null}
            {tab === 'payments' ? <PaymentsReceived key={`${q.data.pay.text}|${q.data.pay.tag}`} channelId={channelId} /> : null}
          </>
        )}
      </View>
    </Screen>
  );
}

// ---------- upcoming bookings ----------
function Upcoming({ channelId }: { channelId: string }) {
  const { colors } = useTheme();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: bookingKeys.all(channelId), queryFn: () => getBooking(channelId) });
  const [moving, setMoving] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const refresh = () => void qc.invalidateQueries({ queryKey: ['booking', channelId] });
  const list = useMemo(() => q.data?.bookings ?? [], [q.data]);
  const byDay = useMemo(() => {
    const m = new Map<string, Booking[]>();
    for (const b of list) m.set(b.date, [...(m.get(b.date) ?? []), b]);
    return [...m.entries()];
  }, [list]);
  const today = istToday();
  const cancel = async (b: Booking) => {
    const ok = await confirmAction({ title: 'Cancel this booking?', message: `${b.name || `+${b.n}`} · ${b.when}. The time becomes free again, and we tell the customer on WhatsApp if they wrote in the last 24 hours.`, confirmText: 'Cancel booking', cancelText: 'Keep', destructive: true });
    if (!ok) return;
    try { const r = await cancelBooking(channelId, b.id, true); toast(r.told === 'sent' ? 'Cancelled. The customer was told.' : 'Cancelled'); refresh(); } catch (e) { toast(e instanceof Error ? e.message : 'Could not cancel'); }
  };
  if (!q.data?.ready) return <Text tone="muted">Set your services and working hours first (Hours & services). Then bots and AI agents can book.</Text>;
  return (
    <View style={{ gap: 12 }}>
      <Row>
        <Text variant="caption" tone="muted" style={{ flex: 1 }}>{list.length ? `${list.length} upcoming` : 'No upcoming bookings yet. They appear here when a bot or an AI agent books a slot.'}</Text>
        <Button size="sm" variant="secondary" title="Add a booking" icon={<Plus size={14} color={colors.text} />} onPress={() => setAdding((x) => !x)} />
      </Row>
      {adding ? <AddBooking channelId={channelId} services={q.data.settings.services.map((s) => s.name)} onDone={() => { setAdding(false); refresh(); }} /> : null}
      {byDay.map(([day, items]) => (
        <View key={day} style={{ gap: 6 }}>
          <Text variant="caption" weight="700" tone={day === today ? 'primary' : 'muted'}>{day === today ? `Today · ${items[0].when.split(',').slice(0, 2).join(',')}` : items[0].when.split(',').slice(0, 2).join(',')}</Text>
          {items.map((b) => (
            <Card key={b.id}>
              <Row style={{ alignItems: 'flex-start', gap: 10 }}>
                <View style={[styles.time, { backgroundColor: colors.primarySoft }]}><Text variant="bodyStrong" tone="primary">{b.when.split(', ').at(-1)}</Text></View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="bodyStrong">{b.name || `+${b.n}`}</Text>
                  <Text variant="caption" tone="muted">{[b.service, `${b.minutes} min`, b.price ? `₹${b.price}` : '', b.name ? `+${b.n}` : '', b.by === 'agent' ? 'Booked by the AI agent' : b.by === 'bot' ? 'Booked by a bot' : 'Added by your team'].filter(Boolean).join(' · ')}</Text>
                  {b.note ? <Text variant="caption">{b.note}</Text> : null}
                </View>
              </Row>
              <Row style={{ gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
                <Button size="sm" variant="secondary" title={moving === b.id ? 'Close' : 'Move'} onPress={() => setMoving(moving === b.id ? null : b.id)} />
                <Button size="sm" variant="ghost" title="Cancel" onPress={() => void cancel(b)} />
                <Button size="sm" variant="ghost" title="Mark done" onPress={() => void doneBooking(channelId, b.id).then(refresh).catch((e: Error) => toast(e.message))} />
              </Row>
              {moving === b.id ? (
                <SlotPicker channelId={channelId} service={b.service} buttonTitle="Move here" onPick={async (date, time) => {
                  try { const r = await moveBooking(channelId, b.id, date, time, true); toast(r.told === 'sent' ? 'Moved. The customer got the new time.' : 'Moved'); setMoving(null); refresh(); } catch (e) { toast(e instanceof Error ? e.message : 'Could not move'); }
                }} />
              ) : null}
            </Card>
          ))}
        </View>
      ))}
    </View>
  );
}

/** Free days, then free times, then a button. */
function SlotPicker({ channelId, service, buttonTitle, onPick }: { channelId: string; service?: string; buttonTitle: string; onPick: (date: string, time: string) => Promise<void> | void }) {
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [busy, setBusy] = useState(false);
  const days = useQuery({ queryKey: bookingKeys.slots(channelId, '', service ?? ''), queryFn: () => freeDays(channelId, service) });
  const times = useQuery({ queryKey: bookingKeys.slots(channelId, date, service ?? ''), queryFn: () => freeTimes(channelId, date, service), enabled: !!date });
  return (
    <View style={{ gap: 8, marginTop: 10 }}>
      <Text variant="caption" weight="700">Pick a free day</Text>
      {days.isLoading ? <Skeleton h={30} /> : (days.data ?? []).length ? (
        <Pills options={(days.data ?? []).map((d) => ({ value: d.date, label: `${d.label} (${d.count})` }))} value={[date]} onChange={([d]) => { setDate(d); setTime(''); }} />
      ) : <Text variant="caption" tone="muted">No free days in the coming weeks.</Text>}
      {date ? (
        <>
          <Text variant="caption" weight="700">Pick a time</Text>
          {times.isLoading ? <Skeleton h={30} /> : <Pills options={(times.data ?? []).map((t) => ({ value: t.time, label: t.label }))} value={[time]} onChange={([t]) => setTime(t)} />}
        </>
      ) : null}
      <Button size="sm" title={busy ? 'Saving…' : buttonTitle} disabled={!date || !time || busy} onPress={async () => { setBusy(true); try { await onPick(date, time); } finally { setBusy(false); } }} />
    </View>
  );
}

function AddBooking({ channelId, services, onDone }: { channelId: string; services: string[]; onDone: () => void }) {
  const [number, setNumber] = useState('');
  const [name, setName] = useState('');
  const [service, setService] = useState(services[0] ?? '');
  return (
    <Card>
      <View style={{ gap: 10 }}>
        <Field label="Customer’s WhatsApp number" value={number} onChange={setNumber} keyboard="phone-pad" placeholder="98765 43210" />
        <Field label="Name (optional)" value={name} onChange={setName} placeholder="Neha" />
        {services.length > 1 ? <Pills options={services.map((s) => ({ value: s, label: s }))} value={[service]} onChange={([s]) => setService(s)} /> : null}
        <SlotPicker channelId={channelId} service={service} buttonTitle="Book it" onPick={async (date, time) => {
          try { await addBooking(channelId, { number, name, service, date, time }); toast('Booked'); onDone(); } catch (e) { toast(e instanceof Error ? e.message : 'Could not book'); }
        }} />
      </View>
    </Card>
  );
}

// ---------- hours and services ----------
const SLOT_OPTS = [['15', '15 min'], ['20', '20 min'], ['30', '30 min'], ['45', '45 min'], ['60', '1 hour'], ['90', '1½ hours'], ['120', '2 hours']] as const;
function HoursSettings({ channelId, settings, ready }: { channelId: string; settings: BookingSettings; ready: boolean }) {
  const { colors } = useTheme();
  const qc = useQueryClient();
  const [s, setS] = useState<BookingSettings>(settings);
  const [holiday, setHoliday] = useState('');
  const [busy, setBusy] = useState(false);
  const set = <K extends keyof BookingSettings>(k: K, v: BookingSettings[K]) => setS((x) => ({ ...x, [k]: v }));
  const save = async () => {
    if (!s.services.some((x) => x.name.trim())) return toast('Add at least one service, e.g. “Consultation”');
    setBusy(true);
    try { await saveBookingSettings(channelId, { ...s, on: true, services: s.services.filter((x) => x.name.trim()) }); toast(ready ? 'Saved' : 'Saved. Bots and AI agents can book now.'); void qc.invalidateQueries({ queryKey: ['booking', channelId] }); }
    catch (e) { toast(e instanceof Error ? e.message : 'Could not save'); }
    setBusy(false);
  };
  const input = [styles.input, { borderColor: colors.border, color: colors.text, backgroundColor: colors.surface }];
  return (
    <View style={{ gap: 12 }}>
      <Card>
        <View style={{ gap: 10 }}>
          <Text variant="bodyStrong">What people can book</Text>
          {s.services.map((sv, i) => (
            <Row key={sv.id ?? i} style={{ gap: 8 }}>
              <TextInput value={sv.name} onChangeText={(name) => set('services', s.services.map((x, j) => (j === i ? { ...x, name } : x)))} placeholder="Service, e.g. Haircut" placeholderTextColor={colors.textFaint} style={[...input, { flex: 2 }]} />
              <TextInput value={String(sv.minutes || '')} onChangeText={(m) => set('services', s.services.map((x, j) => (j === i ? { ...x, minutes: Number(m.replace(/\D/g, '')) || 0 } : x)))} placeholder="Minutes" keyboardType="numeric" placeholderTextColor={colors.textFaint} style={[...input, { width: 80 }]} />
              <TextInput value={sv.price ?? ''} onChangeText={(price) => set('services', s.services.map((x, j) => (j === i ? { ...x, price } : x)))} placeholder="₹ (optional)" keyboardType="numeric" placeholderTextColor={colors.textFaint} style={[...input, { width: 100 }]} />
              <Pressable hitSlop={8} accessibilityLabel="Remove" onPress={() => set('services', s.services.filter((_, j) => j !== i))}><X size={16} color={colors.textMuted} /></Pressable>
            </Row>
          ))}
          <Button size="sm" variant="secondary" title="Add a service" icon={<Plus size={14} color={colors.text} />} onPress={() => set('services', [...s.services, { name: '', minutes: s.slotMin || 30, price: '' }])} />
          <Text variant="caption" tone="muted">Minutes is how long it takes. With one service, customers skip the “which service” question.</Text>
        </View>
      </Card>
      <Card>
        <View style={{ gap: 8 }}>
          <Text variant="bodyStrong">Working days and hours</Text>
          <Text variant="caption" tone="muted">Type hours like 10:00-19:00. For a lunch break: 10:00-13:00, 14:00-19:00.</Text>
          {DAY_KEYS.map((d: DayKey) => {
            const closed = !s.days[d] || s.days[d] === 'closed';
            return (
              <Row key={d} style={{ gap: 8 }}>
                <Text style={{ width: 96 }}>{DAY_LABEL[d]}</Text>
                <Switch value={!closed} onChange={(on) => set('days', { ...s.days, [d]: on ? '10:00-19:00' : 'closed' })} />
                {closed ? <Text tone="muted" style={{ flex: 1 }}>Closed</Text> : <TextInput value={s.days[d]} onChangeText={(v) => set('days', { ...s.days, [d]: v })} placeholder="10:00-19:00" placeholderTextColor={colors.textFaint} style={[...input, { flex: 1 }]} />}
              </Row>
            );
          })}
          {DAY_KEYS.some((d) => s.days[d] && s.days[d] !== 'closed') ? <Text variant="caption" tone="muted">{DAY_KEYS.filter((d) => s.days[d] !== 'closed').map((d) => `${DAY_LABEL[d].slice(0, 3)} ${hoursWords(s.days[d])}`).join(' · ')}</Text> : null}
        </View>
      </Card>
      <Card>
        <View style={{ gap: 10 }}>
          <Text variant="bodyStrong">Slots</Text>
          <Text variant="caption" tone="muted">A new time starts every</Text>
          <Pills options={SLOT_OPTS.map(([value, label]) => ({ value, label }))} value={[String(s.slotMin)]} onChange={([v]) => set('slotMin', Number(v))} />
          <Text variant="caption" tone="muted">How many people can book the same time</Text>
          <Pills options={['1', '2', '3', '4', '5', '10'].map((v) => ({ value: v, label: v }))} value={[String(s.perSlot)]} onChange={([v]) => set('perSlot', Number(v))} />
          <Text variant="caption" tone="muted">Free gap after each booking</Text>
          <Pills options={[['0', 'No gap'], ['5', '5 min'], ['10', '10 min'], ['15', '15 min'], ['30', '30 min']].map(([value, label]) => ({ value, label }))} value={[String(s.bufferMin)]} onChange={([v]) => set('bufferMin', Number(v))} />
          <Text variant="caption" tone="muted">How far ahead people can book</Text>
          <Pills options={[['3', '3 days'], ['7', '1 week'], ['14', '2 weeks'], ['30', '1 month'], ['60', '2 months']].map(([value, label]) => ({ value, label }))} value={[String(s.aheadDays)]} onChange={([v]) => set('aheadDays', Number(v))} />
          <Text variant="caption" tone="muted">Book at least this long before</Text>
          <Pills options={[['0', 'Any time'], ['30', '30 min'], ['60', '1 hour'], ['180', '3 hours'], ['1440', '1 day']].map(([value, label]) => ({ value, label }))} value={[String(s.noticeMin)]} onChange={([v]) => set('noticeMin', Number(v))} />
        </View>
      </Card>
      <Card>
        <View style={{ gap: 8 }}>
          <Text variant="bodyStrong">Holidays (no bookings)</Text>
          <Row style={{ gap: 8, flexWrap: 'wrap' }}>
            {s.holidays.map((h) => (
              <Pressable key={h} onPress={() => set('holidays', s.holidays.filter((x) => x !== h))} style={[styles.chip, { borderColor: colors.border }]}><Text variant="caption">{`${h}  ✕`}</Text></Pressable>
            ))}
          </Row>
          <Row style={{ gap: 8 }}>
            <TextInput value={holiday} onChangeText={setHoliday} placeholder="e.g. 25 Dec or 2026-12-25" placeholderTextColor={colors.textFaint} style={[...input, { flex: 1 }]} />
            <Button size="sm" variant="secondary" title="Add" disabled={!holiday.trim()} onPress={() => { set('holidays', [...s.holidays, holiday.trim()]); setHoliday(''); }} />
          </Row>
        </View>
      </Card>
      <Field label="Message after booking" hint="{{booking_service}}, {{booking_date}} and {{booking_time}} are filled in for you." value={s.confirmText} onChange={(v) => set('confirmText', v)} lines={3} />
      <Button title={busy ? 'Saving…' : 'Save'} disabled={busy} onPress={() => void save()} icon={<CalendarDays size={16} color={colors.onPrimary} />} />
      <Text variant="caption" tone="muted">Use it in a bot with the “Book a slot” step, or switch on “Book appointments” in an AI agent’s skills.</Text>
    </View>
  );
}

// ---------- reminders and follow-ups ----------
const BLANK_OPTS = [{ value: '{{name}}', label: 'Name' }, { value: '{{booking_service}}', label: 'Service' }, { value: '{{booking_date}}', label: 'Date' }, { value: '{{booking_time}}', label: 'Time' }];
/** Picks an approved template and fills its blanks with plain choices (Name, Date, Time…). */
function TemplatePick({ channelId, value, onChange, defaults }: { channelId: string; value: PickedTemplate; onChange: (t: PickedTemplate) => void; defaults: string[] }) {
  const { colors } = useTheme();
  const tpl = useTemplates(channelId, 'approved');
  const [find, setFind] = useState('');
  const all = tpl.data ?? [];
  const fits = all.filter((t) => templateFits(t, 4));
  const cur = value ? all.find((t) => t.name === value.name && t.language === value.lang) : undefined;
  const body = cur ? templateBody(cur) : '';
  const blanks = cur ? templateBlanks(cur) : 0;
  const fq = find.trim().toLowerCase();
  const shown = fits.filter((t) => !fq || `${friendlyTemplateName(t.name)} ${langWord(t.language)} ${templateBody(t)}`.toLowerCase().includes(fq)).slice(0, 12);
  const key = (t: { name: string; language: string }) => `${t.name}|${t.language}`;
  const label = (t: { name: string; language: string }) => `${friendlyTemplateName(t.name)} · ${langWord(t.language)}`;
  const options = [{ value: '', label: 'None' }, ...(cur && !shown.includes(cur) ? [cur] : []), ...shown].map((t) => (typeof t === 'object' && 'name' in t ? { value: key(t), label: label(t) } : t));
  return (
    <View style={{ gap: 8 }}>
      {fits.length > 6 ? <TextInput value={find} onChangeText={setFind} placeholder="Search your templates" placeholderTextColor={colors.textFaint} style={[styles.input, { borderColor: colors.border, color: colors.text, backgroundColor: colors.surface }]} /> : null}
      <Pills options={options} value={[value ? `${value.name}|${value.lang}` : '']}
        onChange={([v]) => {
          if (!v) return onChange(null);
          const t = all.find((x) => key(x) === v);
          if (!t) return;
          onChange({ name: t.name, lang: t.language, params: Array.from({ length: templateBlanks(t) }, (_, i) => defaults[i] ?? '{{name}}') });
        }} />
      {fits.length > shown.length && !fq ? <Text variant="caption" tone="muted">{`Showing ${shown.length} of ${fits.length}. Search to find others.`}</Text> : null}
      {fq && !shown.length ? <Text variant="caption" tone="muted">No template matches that.</Text> : null}
      {!fits.length ? <Text variant="caption" tone="muted">No approved template fits yet. It needs simple text with up to 4 blanks (no picture or link blanks). Create one under Templates and wait for WhatsApp to approve it.</Text> : null}
      {value && body ? <Text variant="caption" tone="muted">{body}</Text> : null}
      {value && blanks ? Array.from({ length: blanks }, (_, i) => (
        <Row key={i} style={{ gap: 8, flexWrap: 'wrap' }}>
          <Text variant="caption" style={{ width: 70 }}>{`Blank ${i + 1}`}</Text>
          <Pills options={BLANK_OPTS} value={[value.params[i] ?? '']} onChange={([p]) => onChange({ ...value, params: Array.from({ length: blanks }, (_, j) => (j === i ? p : value.params[j] ?? '{{name}}')) })} />
        </Row>
      )) : null}
    </View>
  );
}
function ReminderSettings({ channelId, settings }: { channelId: string; settings: BookingSettings }) {
  const qc = useQueryClient();
  const [s, setS] = useState<BookingSettings>(settings);
  const [busy, setBusy] = useState(false);
  const r = s.reminders, f = s.followup;
  const save = async () => {
    setBusy(true);
    try { await saveBookingSettings(channelId, { reminders: s.reminders, followup: s.followup }); toast('Saved'); void qc.invalidateQueries({ queryKey: ['booking', channelId] }); }
    catch (e) { toast(e instanceof Error ? e.message : 'Could not save'); }
    setBusy(false);
  };
  return (
    <View style={{ gap: 12 }}>
      <Text variant="caption" tone="muted">WhatsApp lets you send a normal message only within 24 hours of the customer’s last message. After that, only an approved template can go out. Pick one below so reminders always arrive; without one they are skipped and you see a note here.</Text>
      <ToggleCard title="Booking reminders" body="Reminds the customer before their booking." on={r.h24 || r.h2} onChange={(on) => setS((x) => ({ ...x, reminders: { ...r, h24: on, h2: on ? r.h2 : false } }))}>
        <Row style={{ gap: 16, flexWrap: 'wrap' }}>
          <Row style={{ gap: 6 }}><Switch value={r.h24} onChange={(h24) => setS((x) => ({ ...x, reminders: { ...r, h24 } }))} /><Text>1 day before</Text></Row>
          <Row style={{ gap: 6 }}><Switch value={r.h2} onChange={(h2) => setS((x) => ({ ...x, reminders: { ...r, h2 } }))} /><Text>2 hours before</Text></Row>
        </Row>
        <Field label="Reminder message" value={r.text} onChange={(text) => setS((x) => ({ ...x, reminders: { ...r, text } }))} lines={3} />
        <Text variant="bodyStrong">Template when 24 hours have passed</Text>
        <TemplatePick channelId={channelId} value={r.template} onChange={(template) => setS((x) => ({ ...x, reminders: { ...r, template } }))} defaults={['{{name}}', '{{booking_date}}', '{{booking_time}}', '{{booking_service}}']} />
      </ToggleCard>
      <ToggleCard title="Follow up when a lead goes quiet" body="If a customer stops replying after your last message, sends one friendly nudge (once). Only for chats after you switch this on." on={f.on} onChange={(on) => setS((x) => ({ ...x, followup: { ...f, on } }))}>
        <Text variant="bodyStrong">Send after</Text>
        <Pills options={[['2', '2 hours'], ['6', '6 hours'], ['20', '20 hours'], ['24', '1 day'], ['48', '2 days'], ['72', '3 days']].map(([value, label]) => ({ value, label }))} value={[String(f.hours)]} onChange={([v]) => setS((x) => ({ ...x, followup: { ...f, hours: Number(v) } }))} />
        <Field label="Follow-up message" value={f.text} onChange={(text) => setS((x) => ({ ...x, followup: { ...f, text } }))} lines={3} />
        {f.hours >= 20 ? (
          <>
            <Text variant="bodyStrong">Template when 24 hours have passed</Text>
            <TemplatePick channelId={channelId} value={f.template} onChange={(template) => setS((x) => ({ ...x, followup: { ...f, template } }))} defaults={['{{name}}']} />
          </>
        ) : null}
        <Text variant="caption" tone="muted">Skipped for people who booked, paid, opted out, or are talking to your team.</Text>
      </ToggleCard>
      <Button title={busy ? 'Saving…' : 'Save'} disabled={busy} onPress={() => void save()} />
    </View>
  );
}

// ---------- payment received ----------
function PaymentsReceived({ channelId }: { channelId: string }) {
  const { colors } = useTheme();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: bookingKeys.all(channelId), queryFn: () => getBooking(channelId) });
  const pay = q.data?.pay;
  const [text, setText] = useState(pay?.text ?? '');
  const [tag, setTag] = useState(pay?.tag ?? 'Paid');
  const [busy, setBusy] = useState(false);
  const run = async (b: { create?: boolean; text?: string; tag?: string }) => {
    setBusy(true);
    try { await savePayHook(channelId, b); void qc.invalidateQueries({ queryKey: ['booking', channelId] }); toast('Saved'); } catch (e) { toast(e instanceof Error ? e.message : 'Could not save'); }
    setBusy(false);
  };
  const copy = (v: string, what: string) => { void Clipboard.setStringAsync(v); toast(`${what} copied`); };
  return (
    <View style={{ gap: 12 }}>
      <Text variant="caption" tone="muted">When a customer pays a Razorpay payment link from a bot or an AI agent, we thank them, add a tag, save the amount as {'{{payment_amount}}'}, and the bot carries on from the payment step’s “When paid” path.</Text>
      {!pay?.ready ? (
        <Button title={busy ? 'Setting up…' : 'Set up payment received'} disabled={busy} onPress={() => void run({ create: true })} />
      ) : (
        <Card>
          <View style={{ gap: 10 }}>
            <Text variant="bodyStrong">Paste this in Razorpay once</Text>
            <Text variant="caption" tone="muted">In Razorpay open Account & Settings → Webhooks → Add new webhook. Paste the link and the secret below, tick “payment_link.paid” and “payment.captured”, and save.</Text>
            <Row style={{ gap: 8 }}>
              <Text variant="caption" style={{ flex: 1 }} numberOfLines={1}>{payHookUrl(pay)}</Text>
              <Pressable onPress={() => copy(payHookUrl(pay), 'Link')} style={[styles.copy, { backgroundColor: colors.primarySoft }]}><Copy size={14} color={colors.primary} /><Text variant="caption" tone="primary">Copy link</Text></Pressable>
            </Row>
            <Row style={{ gap: 8 }}>
              <Text variant="caption" style={{ flex: 1 }}>Secret: ••••••••</Text>
              <Pressable onPress={() => copy(pay.secret ?? '', 'Secret')} style={[styles.copy, { backgroundColor: colors.primarySoft }]}><Copy size={14} color={colors.primary} /><Text variant="caption" tone="primary">Copy secret</Text></Pressable>
            </Row>
            <Text variant="caption" tone={pay.lastError ? 'warning' : pay.lastAt ? 'success' : 'muted'}>{pay.lastError || (pay.lastAt ? `Working: last message from Razorpay ${new Date(pay.lastAt).toLocaleString()}` : 'Waiting for the first payment from Razorpay.')}</Text>
          </View>
        </Card>
      )}
      <Field label="Thank-you message" hint="Leave empty to send nothing. {{payment_amount}} is the amount paid." value={text} onChange={setText} lines={3} />
      <Field label="Tag to add" hint="Leave empty for no tag." value={tag} onChange={setTag} />
      <Button variant="secondary" title="Save" disabled={busy} onPress={() => void run({ text, tag })} />
    </View>
  );
}

const styles = StyleSheet.create({
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, fontSize: 14 },
  time: { borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6, minWidth: 74, alignItems: 'center' },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  copy: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 5 },
});
