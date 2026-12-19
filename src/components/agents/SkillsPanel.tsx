/** What the agent may do besides talking: each skill is a switch with a plain explanation. */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Search, X } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';

import { Button, Card, Row, Text } from '@/components/ui';
import { keys, useFields, useTags, useTeam, useTemplates } from '@/hooks/queries';
import { showAlert } from '@/lib/dialog';
import { createField } from '@/services/crm/fields';
import { botKeys, googleStatus, listBots, razorpayGet } from '@/services/bots';
import { TOOL_INFO, type AgentSkills } from '@/services/agents';
import { getBooking } from '@/services/booking';
import { router } from 'expo-router';
import { useTheme } from '@/theme/ThemeProvider';

import { PassAgentSkill } from './LearnPanel';
import { Field, Lines, Pills, ToggleCard } from './parts';
import { SheetPicker } from '@/components/bots/SheetPicker';
import { HookLinkSetup } from '@/components/bots/PabblySimple';
import { ExtraSkills } from './ExtraSkills';

type Props = { channelId: string; skills: AgentSkills; onChange: (s: AgentSkills) => void; agentId?: string };

export function SkillsPanel({ channelId, skills, onChange, agentId }: Props) {
  const set = <K extends keyof AgentSkills>(k: K, v: AgentSkills[K]) => onChange({ ...skills, [k]: v });
  const fields = useFields();
  const tags = useTags();
  const team = useTeam();
  const tpl = useTemplates(channelId, 'approved');
  const bots = useQuery({ queryKey: botKeys.list(channelId), queryFn: () => listBots(channelId) });
  const rzp = useQuery({ queryKey: ['agents', channelId, 'rzp'], queryFn: () => razorpayGet(channelId) });
  const google = useQuery({ queryKey: ['agents', channelId, 'google'], queryFn: () => googleStatus(channelId) });

  const crm = skills.crm ?? {};
  const tg = skills.tags ?? {};
  const ho = skills.handover ?? {};
  const tp = skills.template ?? {};
  const md = skills.media ?? {};
  const pay = skills.payment ?? {};
  const sh = skills.sheet ?? {};
  const wh = skills.webhook ?? {};
  const sb = skills.startBot ?? {};
  const ec = skills.endChat ?? {};
  const bk = skills.booking ?? {};
  const bookings = useQuery({ queryKey: ['booking', channelId], queryFn: () => getBooking(channelId) });

  const fieldOpts = (fields.data ?? []).map((f) => ({ value: f.slug, label: f.name || f.slug }));
  const tagList = (tags.data ?? []) as { id: string; name: string }[];

  return (
    <View style={{ gap: 12 }}>
      <Text variant="caption" tone="muted">
        Switch on only what this agent needs. It can never do anything that is off here, and it checks every step against the limits you set.
      </Text>

      <ToggleCard title={TOOL_INFO.handover.title} body={TOOL_INFO.handover.body} on={ho.on !== false} onChange={(on) => set('handover', { ...ho, on })}>
        <Field label="When should it hand over?" hint="In your words. It also hands over when a customer asks for a person." value={ho.rules ?? ''} onChange={(rules) => set('handover', { ...ho, rules })} lines={3} placeholder="When someone wants to book a call, complains, or asks about a refund." />
        <Text variant="bodyStrong">Give the chat to</Text>
        <Pills
          options={[{ value: '', label: 'Nobody in particular' }, ...(team.data ?? []).map((m) => ({ value: m.email, label: m.name || m.email }))]}
          value={[ho.memberEmail ?? '']}
          onChange={([email]) => {
            const m = (team.data ?? []).find((x) => x.email === email);
            set('handover', { ...ho, memberEmail: email || undefined, member: m?.userId, memberName: m?.name });
          }}
        />
        <Text variant="bodyStrong">Stay quiet for</Text>
        <Pills
          options={[{ value: '2', label: '2 hours' }, { value: '12', label: '12 hours' }, { value: '24', label: '1 day' }, { value: '72', label: '3 days' }]}
          value={[String(ho.hours ?? 12)]}
          onChange={([h]) => set('handover', { ...ho, hours: Number(h) })}
        />
      </ToggleCard>

      <ToggleCard title={TOOL_INFO.save_field.title} body={TOOL_INFO.save_field.body} on={!!crm.on} onChange={(on) => set('crm', { ...crm, on })}>
        <FieldPicker
          options={fieldOpts}
          chosen={crm.fields ?? []}
          onChange={(list) => set('crm', { ...crm, fields: list })}
        />
      </ToggleCard>

      <ToggleCard title={TOOL_INFO.tag.title} body={TOOL_INFO.tag.body} on={!!tg.on} onChange={(on) => set('tags', { ...tg, on })} note={tg.on && !(tg.allowed ?? []).length ? 'Choose at least one tag it may use.' : undefined}>
        <Text variant="bodyStrong">Tags it may use</Text>
        <Pills
          multi
          options={tagList.map((t) => ({ value: t.name, label: t.name }))}
          value={tg.allowed ?? []}
          onChange={(allowed) => set('tags', { ...tg, allowed, ids: Object.fromEntries(allowed.map((n) => [n, tagList.find((t) => t.name === n)?.id ?? ''])) })}
        />
        <Field label="When to use them (optional)" value={tg.rules ?? ''} onChange={(rules) => set('tags', { ...tg, rules })} lines={2} placeholder="“Hot lead” when they want to join this month." />
      </ToggleCard>

      <ToggleCard title={TOOL_INFO.book_slot.title} body="Checks free times in your Bookings calendar, books the slot the customer picks, sends the confirmation, and can cancel or move it. Reminders go out as set in Bookings." on={!!bk.on} onChange={(on) => set('booking', { ...bk, on })} note={bk.on && bookings.data && !bookings.data.ready ? 'Set your services and working hours in Bookings first.' : undefined}>
        <Button size="sm" variant="secondary" title="Open Bookings (hours, services, reminders)" onPress={() => router.push('/(app)/bots/bookings' as never)} />
      </ToggleCard>

      <ToggleCard title={TOOL_INFO.send_template.title} body={TOOL_INFO.send_template.body} on={!!tp.on} onChange={(on) => set('template', { ...tp, on })} note={tp.on && !(tp.items ?? []).length ? 'Choose the templates it may send.' : undefined}>
        <Pills
          multi
          options={(tpl.data ?? []).map((t) => ({ value: `${t.name}|${t.language}`, label: `${t.name.replace(/_/g, ' ')} (${t.language})` }))}
          value={(tp.items ?? []).map((i) => `${i.name}|${i.lang ?? 'en'}`)}
          onChange={(vals) => set('template', { ...tp, items: vals.map((v) => { const [name, lang] = v.split('|'); const old = (tp.items ?? []).find((i) => i.name === name); return { name, lang, when: old?.when, params: old?.params }; }) })}
        />
        {(tp.items ?? []).map((it, i) => (
          <Field key={it.name} label={`When to send ${it.name.replace(/_/g, ' ')}`} value={it.when ?? ''} onChange={(when) => set('template', { ...tp, items: (tp.items ?? []).map((x, j) => (j === i ? { ...x, when } : x)) })} placeholder="When they ask for the brochure" />
        ))}
        <Text variant="caption" tone="muted">Templates with blanks get the customer’s name and details filled in where possible.</Text>
      </ToggleCard>

      <ToggleCard title={TOOL_INFO.send_media.title} body={TOOL_INFO.send_media.body} on={!!md.on} onChange={(on) => set('media', { ...md, on })} note={md.on && !(md.items ?? []).length ? 'Add at least one file or picture.' : undefined}>
        <MediaList items={md.items ?? []} onChange={(items) => set('media', { ...md, items })} />
      </ToggleCard>

      <ToggleCard
        title={TOOL_INFO.payment_link.title}
        body={TOOL_INFO.payment_link.body}
        on={!!pay.on}
        onChange={(on) => set('payment', { ...pay, on })}
        note={pay.on && rzp.data && !rzp.data.connected ? 'Razorpay is not connected yet. Connect it in Bots → Connections.' : undefined}
      >
        <Field label="Largest amount it may ask for (₹)" hint="It never makes a link above this, and only uses prices from its knowledge." value={pay.maxAmount ? String(pay.maxAmount) : ''} onChange={(v) => set('payment', { ...pay, maxAmount: Number(v.replace(/[^0-9]/g, '')) || undefined })} keyboard="numeric" placeholder="5000" />
      </ToggleCard>

      <ToggleCard
        title={TOOL_INFO.add_to_sheet.title}
        body={TOOL_INFO.add_to_sheet.body}
        on={!!sh.on}
        onChange={(on) => set('sheet', { ...sh, on })}
        note={sh.on && google.data && !google.data.connected ? 'Tap “Connect Google” below.' : sh.on && !sh.sheet ? 'Pick your sheet, or tap “Create a new sheet for me”.' : undefined}
      >
        <SheetPicker channelId={channelId} value={{ spreadsheetId: sh.sheet, sheetTitle: sh.sheetTitle, sheet: sh.tab }} onChange={(v) => set('sheet', { ...sh, sheet: v.spreadsheetId, sheetTitle: v.sheetTitle, tab: v.sheet })} columns={sh.columns ?? ['Name', 'Phone', 'Date']} newTitle={sh.newTitle} />
        <Lines label="Columns to fill" hint="The headings in your sheet. New ones are added if missing." items={sh.columns ?? []} onChange={(columns) => set('sheet', { ...sh, columns })} placeholder="Name" max={20} />
        <Field label="When to add a row" value={sh.when ?? ''} onChange={(when) => set('sheet', { ...sh, when })} placeholder="Once you have their name, city and preferred batch" />
      </ToggleCard>

      <ToggleCard title={TOOL_INFO.webhook.title} body={TOOL_INFO.webhook.body} on={!!wh.on} onChange={(on) => set('webhook', { ...wh, on })} note={wh.on && !/^https:\/\//.test(wh.url ?? '') ? 'Add an address that starts with https://' : undefined}>
        <HookLinkSetup channelId={channelId} url={wh.url ?? ''} provider={wh.provider} fields={[...(crm.fields ?? []).map((f) => (typeof f === 'string' ? f : f.key)).filter(Boolean)]} onChange={(v) => set('webhook', { ...wh, ...v })} />
        <Field label="When to send" value={wh.when ?? ''} onChange={(when) => set('webhook', { ...wh, when })} placeholder="When they confirm a booking" />
      </ToggleCard>

      <ToggleCard title={TOOL_INFO.start_bot.title} body={TOOL_INFO.start_bot.body} on={!!sb.on} onChange={(on) => set('startBot', { ...sb, on })} note={sb.on && !(sb.bots ?? []).length ? 'Choose the bots it may hand back to.' : undefined}>
        <Pills
          multi
          options={(bots.data?.rows ?? []).map((b) => ({ value: b.id, label: b.name }))}
          value={(sb.bots ?? []).map((b) => b.id)}
          onChange={(ids) => set('startBot', { ...sb, bots: ids.map((id) => { const old = (sb.bots ?? []).find((b) => b.id === id); return { id, name: bots.data?.rows.find((b) => b.id === id)?.name ?? old?.name ?? id, when: old?.when }; }) })}
        />
        {(sb.bots ?? []).map((b, i) => (
          <Field key={b.id} label={`When to start “${b.name}”`} value={b.when ?? ''} onChange={(when) => set('startBot', { ...sb, bots: (sb.bots ?? []).map((x, j) => (j === i ? { ...x, when } : x)) })} placeholder="When they want to see the menu again" />
        ))}
      </ToggleCard>

      <ExtraSkills skills={skills} set={set} fieldKeys={(crm.fields ?? []).map((f) => (typeof f === 'string' ? f : f.key)).filter(Boolean)} />

      <ToggleCard title={TOOL_INFO.end_chat.title} body={TOOL_INFO.end_chat.body} on={!!ec.on} onChange={(on) => set('endChat', { on })} />
      <PassAgentSkill channelId={channelId} selfId={agentId} skills={skills} onChange={onChange} />
    </View>
  );
}

type Media = NonNullable<NonNullable<AgentSkills['media']>['items']>[number];
function MediaList({ items, onChange }: { items: Media[]; onChange: (v: Media[]) => void }) {
  const { colors } = useTheme();
  const [d, setD] = useState<Media>({ title: '', url: '', kind: 'document', caption: '', when: '' });
  const ok = d.title.trim() && /^https:\/\/\S+/.test(d.url.trim()) && !items.some((x) => x.title === d.title.trim());
  return (
    <View style={{ gap: 10 }}>
      {items.map((m, i) => (
        <Row key={m.title} style={{ alignItems: 'flex-start' }}>
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">{m.title}</Text>
            <Text variant="micro" tone="muted" numberOfLines={1}>{m.kind === 'image' ? 'Picture' : m.kind === 'video' ? 'Video' : 'File'} · {m.when || 'when it fits'}</Text>
          </View>
          <Pressable hitSlop={8} onPress={() => onChange(items.filter((_, j) => j !== i))} accessibilityLabel={`Remove ${m.title}`}>
            <X size={16} color={colors.textMuted} />
          </Pressable>
        </Row>
      ))}
      {items.length < 20 ? (
        <Card elevated={false} style={{ backgroundColor: colors.surfaceAlt, gap: 10 }}>
          <Field label="Name" value={d.title} onChange={(title) => setD({ ...d, title })} placeholder="Price list" />
          <Pills options={[{ value: 'document', label: 'File (PDF…)' }, { value: 'image', label: 'Picture' }, { value: 'video', label: 'Video' }]} value={[d.kind]} onChange={([kind]) => setD({ ...d, kind: kind as Media['kind'] })} />
          <Field label="Link to the file" hint="A public https link (for example from Google Drive set to “anyone with the link”, or your website)." value={d.url} onChange={(url) => setD({ ...d, url })} keyboard="url" placeholder="https://…" />
          <Field label="Message with it (optional)" value={d.caption ?? ''} onChange={(caption) => setD({ ...d, caption })} />
          <Field label="When to send it" value={d.when ?? ''} onChange={(when) => setD({ ...d, when })} placeholder="When they ask for prices" />
          <Button size="sm" variant="secondary" icon={<Plus size={16} color={colors.primaryText} />} title="Add" disabled={!ok} onPress={() => { onChange([...items, { ...d, title: d.title.trim(), url: d.url.trim() }]); setD({ title: '', url: '', kind: 'document', caption: '', when: '' }); }} />
        </Card>
      ) : null}
    </View>
  );
}

// Fields people usually want an agent to collect come first.
const COMMON = ['name', 'city', 'email', 'phone', 'age', 'budget', 'course', 'service', 'product', 'date', 'time', 'location', 'address', 'requirement', 'interest', 'source', 'company', 'gender', 'pincode'];
const rankOf = (label: string) => {
  const l = label.toLowerCase();
  const i = COMMON.findIndex((w) => l.includes(w));
  return i < 0 ? COMMON.length : i;
};

/** Chosen fields as removable chips, then a short list of likely ones with a search box (not a wall of 40+). */
function FieldPicker({ options, chosen, onChange }: {
  options: { value: string; label: string }[];
  chosen: { key: string; label?: string; crm?: boolean }[];
  onChange: (f: { key: string; label?: string; crm?: boolean }[]) => void;
}) {
  const { colors } = useTheme();
  const [q, setQ] = useState('');
  const [all, setAll] = useState(false);
  const qc = useQueryClient();
  const [making, setMaking] = useState(false);
  // New fields are made right here (and appear in the old panel by themselves).
  const makeField = async (label: string) => {
    setMaking(true);
    try {
      const r = (await createField({ name: label, type: 'text', taken: options.map((o) => o.value) })) as { slug?: string };
      if (r.slug) { onChange([...chosen, { key: r.slug, label, crm: true }]); setQ(''); }
      void qc.invalidateQueries({ queryKey: keys.fields });
    } catch (e) {
      showAlert('Could not create the field', (e as Error).message);
    } finally {
      setMaking(false);
    }
  };
  const picked = new Set(chosen.map((f) => f.key));
  const rest = options
    .filter((o) => !picked.has(o.value))
    .filter((o) => !q.trim() || `${o.label} ${o.value}`.toLowerCase().includes(q.trim().toLowerCase()))
    .sort((a, b) => rankOf(a.label) - rankOf(b.label) || a.label.localeCompare(b.label));
  const shown = q.trim() || all ? rest : rest.slice(0, 10);
  return (
    <View style={{ gap: 8 }}>
      <Text variant="bodyStrong">Details it may save</Text>
      {chosen.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {chosen.map((f) => (
            <Pressable
              key={f.key}
              onPress={() => onChange(chosen.filter((x) => x.key !== f.key))}
              accessibilityLabel={`Remove ${f.label ?? f.key}`}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7, borderColor: colors.primary, backgroundColor: colors.primarySoft }}
            >
              <Text variant="caption" style={{ color: colors.primaryText, fontWeight: '600' }}>{f.label || options.find((o) => o.value === f.key)?.label || f.key}</Text>
              <X size={14} color={colors.primaryText} />
            </Pressable>
          ))}
        </View>
      ) : (
        <Text variant="caption" tone="muted">None chosen: it can still note details for this chat only. Pick the ones to save to the contact.</Text>
      )}
      <Row style={{ borderWidth: 1, borderRadius: 10, borderColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: 10 }} gap={6}>
            <Search size={16} color={colors.textMuted} />
            <TextInput value={q} onChangeText={setQ} placeholder={options.length ? `Find or create a field (${options.length} in total)` : 'Create a field, e.g. Budget'} placeholderTextColor={colors.textFaint} style={{ flex: 1, paddingVertical: 9, fontSize: 15, color: colors.text }} />
          </Row>
      {options.length ? (
        <>
          <Pills
            multi
            options={shown}
            value={[]}
            onChange={([k]) => {
              const o = options.find((x) => x.value === k);
              if (o) { onChange([...chosen, { key: o.value, label: o.label, crm: true }]); setQ(''); }
            }}
          />
          {!q.trim() && !all && rest.length > 10 ? <Button size="sm" variant="ghost" title={`Show all ${rest.length}`} style={{ alignSelf: 'flex-start' }} onPress={() => setAll(true)} /> : null}
        </>
      ) : null}
      {q.trim() && !rest.some((o) => o.label.trim().toLowerCase() === q.trim().toLowerCase()) && !chosen.some((f) => (f.label ?? f.key).trim().toLowerCase() === q.trim().toLowerCase()) ? (
        <Row>
          {!rest.length ? <Text variant="caption" tone="muted" style={{ flex: 1 }}>No field called “{q.trim()}” yet.</Text> : <View style={{ flex: 1 }} />}
          <Button size="sm" variant="secondary" icon={<Plus size={14} color={colors.text} />} title={`Create “${q.trim()}”`} loading={making} onPress={() => void makeField(q.trim())} />
        </Row>
      ) : null}
      {!options.length && !q.trim() ? <Text variant="caption" tone="muted">Type a detail above, like “Budget”, to create it as a contact field.</Text> : null}
    </View>
  );
}
