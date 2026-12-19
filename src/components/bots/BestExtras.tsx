/**
 * Extra editors for the bot builder, kept apart from StepEditor:
 * - LanguageVersions: the same message in Hindi, Marathi… (only the words change, the paths stay)
 * - RotateAssign: share new chats between teammates in turn
 * - DateChips: one-tap dates for a message ({{today+3|DD MMM}} and friends)
 */
import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Plus, X } from 'lucide-react-native';

import { Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import { getBotHours, getBotLimits, saveBotHours, saveBotLimits, type BizHours, type Choice, type Langs } from '@/services/bots';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { toast } from '@/lib/toast';

export const LANGS: [string, string][] = [['hi', 'Hindi'], ['mr', 'Marathi'], ['gu', 'Gujarati'], ['bn', 'Bengali'], ['ta', 'Tamil'], ['te', 'Telugu'], ['kn', 'Kannada'], ['ml', 'Malayalam'], ['pa', 'Punjabi']];
const langName = (c: string) => LANGS.find(([k]) => k === c)?.[1] ?? c;

function Field({ value, onChangeText, placeholder, multiline, maxLength }: { value: string; onChangeText: (v: string) => void; placeholder?: string; multiline?: boolean; maxLength?: number }) {
  const { colors } = useTheme();
  return (
    <TextInput
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor={colors.textFaint}
      multiline={multiline}
      maxLength={maxLength}
      style={[s.box, { borderColor: colors.border, color: colors.text, backgroundColor: colors.surfaceAlt, minHeight: multiline ? 64 : 40 }]}
    />
  );
}
function Chip({ label, on, onPress }: { label: string; on?: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={[s.pill, { borderColor: on ? colors.primary : colors.border, backgroundColor: on ? colors.primary : colors.surface }]}>
      <Text variant="micro" weight="600" style={{ color: on ? '#fff' : colors.text }}>{label}</Text>
    </Pressable>
  );
}
const Note = ({ children }: { children: string }) => <Text variant="micro" tone="muted" style={{ lineHeight: 16 }}>{children}</Text>;

/** The same message in other languages. `choices` are the buttons / options of this message (their paths stay the same). */
export function LanguageVersions({ value, choices, titleMax, onChange }: { value?: Langs; choices: Choice[]; titleMax: number; onChange: (v: Langs | undefined) => void }) {
  const { colors } = useTheme();
  const langs = value ?? {};
  const added = Object.keys(langs);
  const [open, setOpen] = useState(added.length > 0);
  const [adding, setAdding] = useState(false);
  const set = (code: string, part: Langs[string] | null) => {
    const next = { ...langs };
    if (part) next[code] = part; else delete next[code];
    onChange(Object.keys(next).length ? next : undefined);
  };
  if (!open) {
    return (
      <Pressable onPress={() => { setOpen(true); setAdding(true); }} style={s.link} accessibilityRole="button">
        <Plus size={14} color={colors.primaryText} />
        <Text variant="caption" tone="primary" weight="600">Add this message in Hindi, Marathi…</Text>
      </Pressable>
    );
  }
  const btns = choices.filter((c) => c.title.trim());
  return (
    <View style={[s.card, { borderColor: colors.border }]}>
      <Text variant="caption" weight="700">Other languages</Text>
      {added.map((code) => {
        const part = langs[code];
        return (
          <View key={code} style={{ gap: 6 }}>
            <View style={s.row}>
              <Text variant="caption" weight="600" style={{ flex: 1 }}>{langName(code)}</Text>
              <Pressable onPress={() => set(code, null)} hitSlop={6} accessibilityRole="button" accessibilityLabel={`Remove ${langName(code)}`}><X size={15} color={colors.textMuted} /></Pressable>
            </View>
            <Field value={part.text ?? ''} multiline placeholder={`The message in ${langName(code)}`} onChangeText={(text) => set(code, { ...part, text })} />
            {btns.map((c) => (
              <Field key={c.id} value={part.choices?.[c.id] ?? ''} maxLength={titleMax} placeholder={`“${c.title}” in ${langName(code)}`} onChangeText={(t) => set(code, { ...part, choices: { ...(part.choices ?? {}), [c.id]: t } })} />
            ))}
          </View>
        );
      })}
      {adding || !added.length ? (
        <View style={s.wrap}>
          {LANGS.filter(([k]) => !added.includes(k)).map(([k, l]) => <Chip key={k} label={l} onPress={() => { set(k, { text: '' }); setAdding(false); }} />)}
        </View>
      ) : (
        <Pressable onPress={() => setAdding(true)} style={s.link} accessibilityRole="button">
          <Plus size={14} color={colors.primaryText} />
          <Text variant="caption" tone="primary" weight="600">Add another language</Text>
        </Pressable>
      )}
      <Note>The bot picks the contact’s language by itself: from a “Choose your language” question saved as “language”, from the “AI: their language” step, or from the letters they type in. Buttons lead to the same next steps in every language.</Note>
    </View>
  );
}

type Member = { member: string; memberName?: string; memberEmail?: string };
type Mate = { userId: string; name: string; email: string };
/** Share chats between several teammates, one after another. */
export function RotateAssign({ rotate, members, team, onChange }: { rotate?: boolean; members?: Member[]; team: Mate[]; onChange: (x: { rotate: boolean; members: Member[] }) => void }) {
  const picked = members ?? [];
  const has = (m: Mate) => picked.some((x) => x.member === m.userId);
  const toggle = (m: Mate) => onChange({ rotate: true, members: has(m) ? picked.filter((x) => x.member !== m.userId) : [...picked, { member: m.userId, memberName: m.name || m.email, memberEmail: m.email }] });
  return (
    <View style={{ gap: 6 }}>
      <View style={s.wrap}>
        <Chip label="One teammate" on={!rotate} onPress={() => onChange({ rotate: false, members: picked })} />
        <Chip label="Share between teammates" on={!!rotate} onPress={() => onChange({ rotate: true, members: picked })} />
      </View>
      {rotate ? (
        <>
          <View style={s.wrap}>{team.filter((m) => m.email).map((m) => <Chip key={m.userId} label={m.name || m.email} on={has(m)} onPress={() => toggle(m)} />)}</View>
          <Note>{picked.length < 2 ? 'Pick two or more teammates.' : 'Each new chat goes to the next teammate in turn. A customer who comes back goes to the same teammate as before.'}</Note>
        </>
      ) : null}
    </View>
  );
}

/** Other ways to say the same message: one is picked at random each time. */
export function Variants({ value, onChange }: { value?: string[]; onChange: (v: string[] | undefined) => void }) {
  const { colors } = useTheme();
  const list = value ?? [];
  const set = (l: string[]) => onChange(l.length ? l : undefined);
  return (
    <View style={{ gap: 6 }}>
      {list.map((v, i) => (
        <View key={i} style={s.row}>
          <View style={{ flex: 1 }}><Field value={v} multiline placeholder={`Another way to say it (${i + 2})`} onChangeText={(t) => set(list.map((x, j) => (j === i ? t : x)))} /></View>
          <Pressable onPress={() => set(list.filter((_, j) => j !== i))} hitSlop={6} accessibilityRole="button" accessibilityLabel="Remove this wording"><X size={15} color={colors.textMuted} /></Pressable>
        </View>
      ))}
      {list.length < 3 ? (
        <Pressable onPress={() => set([...list, ''])} style={s.link} accessibilityRole="button">
          <Plus size={14} color={colors.primaryText} />
          <Text variant="caption" tone="primary" weight="600">Add another way to say it</Text>
        </Pressable>
      ) : null}
      {list.length ? <Note>Each time, one of these is sent at random, so repeat customers don’t see the exact same words.</Note> : null}
    </View>
  );
}

/** One-tap dates to put in a message. */
export const DATE_SNIPPETS: [string, string][] = [
  ['Today’s date', '{{today|DD MMM YYYY}}'],
  ['Tomorrow', '{{tomorrow|DD MMM}}'],
  ['In 3 days', '{{today+3|DD MMM}}'],
  ['Day name', '{{today|dddd}}'],
  ['Time now', '{{now|hh:mm A}}'],
  ['In 2 hours', '{{now+2h|hh:mm A}}'],
];
export function DateChips({ onInsert }: { onInsert: (snippet: string) => void }) {
  return (
    <View style={{ gap: 4 }}>
      <Text variant="micro" weight="700" tone="muted">Dates and times (India time)</Text>
      <View style={s.wrap}>{DATE_SNIPPETS.map(([l, v]) => <Chip key={l} label={l} onPress={() => onInsert(v)} />)}</View>
      <Note>{'Change the number to any days. For a saved date, add or take away days the same way: the day before an appointment is {{appointment_date-1|DD MMM}}. {{name|there}} shows “there” when the name is not known.'}</Note>
    </View>
  );
}

/** How many automatic messages (schedules, dates, sheet rows) one person may get a day from this number. */
export function AutoLimit({ channelId }: { channelId: string }) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['bot-limits', channelId], queryFn: () => getBotLimits(channelId) });
  const cur = q.data?.autoPerDay ?? 0;
  const set = async (n: number) => {
    try { await saveBotLimits(channelId, n); void qc.invalidateQueries({ queryKey: ['bot-limits', channelId] }); toast(n ? `Saved: at most ${n} automatic message${n > 1 ? 's' : ''} a day to one person.` : 'Saved: no daily limit.'); }
    catch (e) { toast((e as Error).message); }
  };
  return (
    <View style={{ gap: 6 }}>
      <Text variant="caption" weight="700">Automatic messages per person, per day</Text>
      <View style={s.wrap}>{[0, 1, 2, 3, 5].map((n) => <Chip key={n} label={n ? String(n) : 'No limit'} on={cur === n} onPress={() => void set(n)} />)}</View>
      <Note>Counts messages your bots start by themselves (schedules, dates, new sheet rows). Replies to customers are never limited. Bots also never interrupt a conversation that is going on, or a chat your team is handling.</Note>
    </View>
  );
}

const DAYS: [keyof BizHours, string][] = [['mon', 'Mon'], ['tue', 'Tue'], ['wed', 'Wed'], ['thu', 'Thu'], ['fri', 'Fri'], ['sat', 'Sat'], ['sun', 'Sun']];
/** Choose between the number's business hours (shared by all bots) and this step's own hours. */
export function HoursChoice({ shared, onChange }: { shared?: boolean; onChange: (shared: boolean) => void }) {
  return (
    <View style={s.wrap}>
      <Chip label="My business hours" on={!!shared} onPress={() => onChange(true)} />
      <Chip label="Special hours for this step" on={!shared} onPress={() => onChange(false)} />
    </View>
  );
}
/** The number's business hours and holidays, edited once and used by every step set to “My business hours”. */
export function SharedHours() {
  const { colors } = useTheme();
  const { channelId } = useWhatsAppConfig();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['bot-hours', channelId], queryFn: () => getBotHours(channelId!), enabled: !!channelId });
  const [edited, setH] = useState<BizHours | null>(null);
  const h = edited ?? q.data?.hours ?? null;
  const [busy, setBusy] = useState(false);
  if (!h) return <Note>{q.isError ? 'Could not load your business hours. Try again in a moment.' : 'Loading your business hours…'}</Note>;
  const save = async () => {
    setBusy(true);
    try { const r = await saveBotHours(channelId!, h!); setH(r.hours); void qc.invalidateQueries({ queryKey: ['bot-hours', channelId] }); toast(`Saved. Every bot on this number now uses these hours (${r.openNow ? 'open' : 'closed'} right now).`); }
    catch (e) { toast((e as Error).message); }
    finally { setBusy(false); }
  };
  return (
    <View style={[s.card, { borderColor: colors.border }]}>
      <Text variant="caption" weight="700">Your business hours (India time){q.data ? ` · ${q.data.openNow ? 'open now' : 'closed now'}` : ''}</Text>
      {DAYS.map(([d, l]) => {
        const v = String(h[d] ?? 'closed');
        const closed = v === 'closed' || !v;
        return (
          <View key={d} style={s.row}>
            <Text variant="caption" style={{ width: 36 }}>{l}</Text>
            <Chip label={closed ? 'Closed' : 'Open'} on={!closed} onPress={() => setH({ ...h, [d]: closed ? '10:00-19:00' : 'closed' })} />
            {!closed ? <View style={{ flex: 1 }}><Field value={v} placeholder="10:00-19:00" onChangeText={(t) => setH({ ...h, [d]: t })} /></View> : null}
          </View>
        );
      })}
      <Field value={(h.holidays ?? []).join(', ')} placeholder="Holidays (closed all day), e.g. 2026-12-25, 2027-01-26" onChangeText={(t) => setH({ ...h, holidays: t.split(/[,\s]+/).map((x) => x.trim()).filter(Boolean) })} />
      <Pressable onPress={save} disabled={busy} accessibilityRole="button" style={[s.save, { backgroundColor: colors.primary, opacity: busy ? 0.6 : 1 }]}>
        <Text variant="caption" weight="700" style={{ color: '#fff' }}>{busy ? 'Saving…' : 'Save business hours'}</Text>
      </Pressable>
      <Note>Set once for this WhatsApp number. Every “Are we open?” and “Wait until we are open” step set to “My business hours” uses them, in all your bots, and your AI agents use them to answer “are you open?”. For a lunch break write two shifts: 10:00-14:00, 15:00-19:00.</Note>
    </View>
  );
}

const s = StyleSheet.create({
  save: { alignSelf: 'flex-start', borderRadius: 9, paddingHorizontal: 14, paddingVertical: 8 },
  box: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, fontSize: 14, textAlignVertical: 'top' },
  pill: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  link: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4 },
  card: { borderWidth: 1, borderRadius: 12, padding: 10, gap: 8 },
});
