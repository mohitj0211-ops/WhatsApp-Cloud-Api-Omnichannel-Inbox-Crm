/** Side panel: every setting of the selected step. Quick edits also work right on the card. */
import { ArrowDown, ArrowUp, Braces, Copy, Flag, Plus, Trash2, X } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Text } from '@/components/ui';
import { FIELD_LABEL, OPS, STEP_META, fieldsIn, opLabel, uid } from '@/lib/botFlow';
import type { ActionItem, Choice, Cond, Flow, MessageItem, QuestionKind, Step } from '@/services/bots';
import { useTheme } from '@/theme/ThemeProvider';
import { STEP_ICON } from './Canvas';

type Props = { step: Step; flow: Flow; onChange: (s: Step) => void; onDelete: () => void; onDuplicate: () => void; onMakeStart: () => void; onClose: () => void };

export function StepEditor({ step, flow, onChange, onDelete, onDuplicate, onMakeStart, onClose }: Props) {
  const { colors } = useTheme();
  const meta = STEP_META[step.type];
  const Icon = STEP_ICON[step.type];
  const fields = ['first_name', 'name', 'number', ...fieldsIn(flow)];
  return (
    <View style={{ gap: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={[styles.icon, { backgroundColor: meta.color + '1A' }]}><Icon size={18} color={meta.color} /></View>
        <View style={{ flex: 1 }}>
          <Text variant="h3">{step.name || meta.label}</Text>
          <Text variant="caption" tone="muted">{meta.hint}</Text>
        </View>
        <Pressable onPress={onClose} hitSlop={8}><X size={20} color={colors.textMuted} /></Pressable>
      </View>

      {step.type === 'message' ? <MessageEditor step={step} fields={fields} onChange={onChange} /> : null}
      {step.type === 'question' ? <QuestionEditor step={step} fields={fields} onChange={onChange} /> : null}
      {step.type === 'condition' ? <ConditionEditor step={step} fields={fieldsIn(flow)} onChange={onChange} /> : null}
      {step.type === 'action' ? <ActionEditor step={step} fields={fields} onChange={onChange} /> : null}
      {step.type === 'delay' ? <DelayEditor step={step} onChange={onChange} /> : null}
      {step.type === 'split' ? (
        <Section title="Paths">
          {step.branches.map((b, i) => (
            <Row key={b.id}>
              <Text variant="bodyStrong" style={{ width: 24 }}>{String.fromCharCode(65 + i)}</Text>
              <Box value={String(b.pct)} keyboard="numeric" style={{ width: 80 }} onChangeText={(v) => onChange({ ...step, branches: step.branches.map((x) => (x.id === b.id ? { ...x, pct: Math.max(0, Math.min(100, parseInt(v, 10) || 0)) } : x)) })} />
              <Text tone="muted">%</Text>
              {step.branches.length > 2 ? <IconBtn onPress={() => onChange({ ...step, branches: step.branches.filter((x) => x.id !== b.id) })}><Trash2 size={16} color={colors.danger} /></IconBtn> : null}
            </Row>
          ))}
          {step.branches.length < 5 ? <AddLink label="Add path" onPress={() => onChange({ ...step, branches: [...step.branches, { id: uid('b'), pct: 0, next: null }] })} /> : null}
        </Section>
      ) : null}
      {step.type === 'goto' ? (
        <Section title="Jump to">
          <View style={{ gap: 6 }}>
            {Object.values(flow.steps).filter((s) => s.id !== step.id).map((s) => (
              <Pressable key={s.id} onPress={() => onChange({ ...step, target: s.id })} style={[styles.pick, { borderColor: step.target === s.id ? colors.primary : colors.border, backgroundColor: step.target === s.id ? colors.primarySoft : colors.surface }]}>
                <Text variant="caption">{s.name || STEP_META[s.type].label}</Text>
              </Pressable>
            ))}
          </View>
        </Section>
      ) : null}

      <View style={[styles.footer, { borderTopColor: colors.border }]}>
        {flow.start !== step.id ? <FootBtn icon={<Flag size={15} color={colors.success} />} label="Make this the first step" onPress={onMakeStart} /> : <Hint>This is the first step of the bot.</Hint>}
        <FootBtn icon={<Copy size={15} color={colors.textMuted} />} label="Duplicate step" onPress={onDuplicate} />
        <FootBtn icon={<Trash2 size={15} color={colors.danger} />} label="Delete step" onPress={onDelete} danger />
      </View>
    </View>
  );
}

function DelayEditor({ step, onChange }: { step: Extract<Step, { type: 'delay' }>; onChange: (s: Step) => void }) {
  const unit = step.minutes >= 60 && step.minutes % 60 === 0 ? 'h' : 'm';
  const shown = unit === 'h' ? step.minutes / 60 : step.minutes;
  const put = (n: number, u: string) => onChange({ ...step, minutes: Math.max(1, Math.min(1380, n * (u === 'h' ? 60 : 1))) });
  return (
    <Section title="Wait for">
      <Row>
        <Box value={String(shown)} keyboard="numeric" style={{ width: 80 }} onChangeText={(v) => put(parseInt(v, 10) || 1, unit)} />
        <Chips value={unit} options={[['m', 'minutes'], ['h', 'hours']]} onChange={(u) => put(shown, u)} />
      </Row>
      <Hint>WhatsApp allows replies only within 24 hours of the customer’s last message, so waits stop at 23 hours.</Hint>
    </Section>
  );
}

// ---------- message ----------
function MessageEditor({ step, fields, onChange }: { step: Extract<Step, { type: 'message' }>; fields: string[]; onChange: (s: Step) => void }) {
  const { colors } = useTheme();
  const set = (i: number, it: MessageItem) => onChange({ ...step, items: step.items.map((x, k) => (k === i ? it : x)) });
  const move = (i: number, d: number) => { const a = [...step.items]; const j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; onChange({ ...step, items: a }); };
  const add = (it: MessageItem) => onChange({ ...step, items: [...step.items, it] });
  return (
    <>
      {step.items.map((it, i) => (
        <Section
          key={it.id}
          title={it.kind === 'text' ? 'Text' : it.kind === 'list' ? 'List of options' : it.kind === 'cta' ? 'Link button' : it.media[0].toUpperCase() + it.media.slice(1)}
          right={
            <Row>
              {step.items.length > 1 ? <IconBtn onPress={() => move(i, -1)}><ArrowUp size={15} color={colors.textMuted} /></IconBtn> : null}
              {step.items.length > 1 ? <IconBtn onPress={() => move(i, 1)}><ArrowDown size={15} color={colors.textMuted} /></IconBtn> : null}
              <IconBtn onPress={() => onChange({ ...step, items: step.items.filter((x) => x.id !== it.id) })}><Trash2 size={15} color={colors.danger} /></IconBtn>
            </Row>
          }
        >
          {it.kind === 'media' ? (
            <>
              <Box value={it.url} placeholder="https://… link to the file" onChangeText={(url) => set(i, { ...it, url })} />
              {it.media !== 'audio' ? <TextWithFields value={it.caption ?? ''} placeholder="Caption (optional)" fields={fields} onChange={(caption) => set(i, { ...it, caption })} /> : null}
              {it.media === 'document' ? <Box value={it.filename ?? ''} placeholder="File name shown, e.g. Brochure.pdf" onChangeText={(filename) => set(i, { ...it, filename })} /> : null}
            </>
          ) : (
            <TextWithFields value={it.text} placeholder="Message text" fields={fields} onChange={(text) => set(i, { ...it, text })} />
          )}
          {it.kind === 'cta' ? (
            <>
              <Box value={it.title} placeholder="Button text (max 20)" maxLength={20} onChangeText={(title) => set(i, { ...it, title })} />
              <Box value={it.url} placeholder="https://… where it opens" onChangeText={(url) => set(i, { ...it, url })} />
            </>
          ) : null}
          {it.kind === 'list' ? <Box value={it.button ?? ''} placeholder="List button text, e.g. View options" maxLength={20} onChangeText={(button) => set(i, { ...it, button })} /> : null}
          {it.kind === 'text' || it.kind === 'list' ? (
            <ChoicesEditor
              label={it.kind === 'list' ? 'Options' : 'Buttons'}
              choices={it.kind === 'list' ? it.rows : it.buttons ?? []}
              max={10}
              hint={it.kind === 'text' ? 'Up to 3 show as buttons; 4 or more become a list.' : undefined}
              withDesc={it.kind === 'list'}
              onChange={(c) => set(i, it.kind === 'list' ? { ...it, rows: c } : { ...it, buttons: c })}
            />
          ) : null}
        </Section>
      ))}
      <View>
        <Text variant="caption" tone="muted" style={{ marginBottom: 6 }}>Add to this message</Text>
        <View style={styles.wrap}>
          <SmallBtn label="+ Text" onPress={() => add({ id: uid('i'), kind: 'text', text: '', buttons: [] })} />
          <SmallBtn label="+ Image" onPress={() => add({ id: uid('i'), kind: 'media', media: 'image', url: '' })} />
          <SmallBtn label="+ Video" onPress={() => add({ id: uid('i'), kind: 'media', media: 'video', url: '' })} />
          <SmallBtn label="+ File" onPress={() => add({ id: uid('i'), kind: 'media', media: 'document', url: '' })} />
          <SmallBtn label="+ Audio" onPress={() => add({ id: uid('i'), kind: 'media', media: 'audio', url: '' })} />
          <SmallBtn label="+ List" onPress={() => add({ id: uid('i'), kind: 'list', text: '', button: 'View options', rows: [{ id: uid('c'), title: '', next: null }] })} />
          <SmallBtn label="+ Link button" onPress={() => add({ id: uid('i'), kind: 'cta', text: '', title: '', url: '' })} />
        </View>
      </View>
      {(step.items.some((it) => (it.kind === 'text' && (it.buttons ?? []).length) || it.kind === 'list')) ? <Hint>The bot waits for a tap. “Typed something else” lets you handle people who type instead.</Hint> : null}
    </>
  );
}

function ChoicesEditor({ label, choices, max, hint, withDesc, onChange }: { label: string; choices: Choice[]; max: number; hint?: string; withDesc?: boolean; onChange: (c: Choice[]) => void }) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <Text variant="caption" tone="muted">{label}</Text>
      {choices.map((c) => (
        <View key={c.id} style={{ gap: 4 }}>
          <Row>
            <Box style={{ flex: 1 }} value={c.title} placeholder="Title" maxLength={24} onChangeText={(title) => onChange(choices.map((x) => (x.id === c.id ? { ...x, title } : x)))} />
            <IconBtn onPress={() => onChange(choices.filter((x) => x.id !== c.id))}><Trash2 size={15} color={colors.danger} /></IconBtn>
          </Row>
          {withDesc ? <Box value={c.desc ?? ''} placeholder="Description (optional)" maxLength={72} onChangeText={(desc) => onChange(choices.map((x) => (x.id === c.id ? { ...x, desc } : x)))} /> : null}
        </View>
      ))}
      {choices.length < max ? <AddLink label={`Add ${label === 'Buttons' ? 'button' : label === 'Options' ? 'option' : 'choice'}`} onPress={() => onChange([...choices, { id: uid('c'), title: '', next: null }])} /> : null}
      {hint ? <Hint>{hint}</Hint> : null}
    </View>
  );
}

// ---------- question ----------
const KINDS: [QuestionKind, string][] = [['text', 'Text'], ['number', 'Number'], ['email', 'Email'], ['phone', 'Phone'], ['date', 'Date'], ['choice', 'Choice']];
function QuestionEditor({ step, fields, onChange }: { step: Extract<Step, { type: 'question' }>; fields: string[]; onChange: (s: Step) => void }) {
  return (
    <>
      <Section title="Question">
        <TextWithFields value={step.text} placeholder="What do you want to ask?" fields={fields} onChange={(text) => onChange({ ...step, text })} />
      </Section>
      <Section title="Answer type">
        <Chips value={step.kind} options={KINDS} onChange={(kind) => onChange({ ...step, kind: kind as QuestionKind, choices: kind === 'choice' ? step.choices?.length ? step.choices : [{ id: uid('c'), title: '', next: null }, { id: uid('c'), title: '', next: null }] : step.choices })} />
        {step.kind === 'choice' ? (
          <>
            <ChoicesEditor label="Choices" choices={step.choices ?? []} max={10} onChange={(choices) => onChange({ ...step, choices })} />
            <Chips value={step.display ?? 'buttons'} options={[['buttons', 'Show as buttons'], ['list', 'Show as list']]} onChange={(d) => onChange({ ...step, display: d as 'buttons' | 'list' })} />
          </>
        ) : (
          <Hint>{step.kind === 'text' ? 'Any reply is accepted.' : `Only a valid ${step.kind} is accepted; otherwise the retry message is sent.`}</Hint>
        )}
      </Section>
      <Section title="Save the answer to">
        <FieldInput value={step.saveTo ?? ''} fields={fields.filter((f) => !['first_name', 'name', 'number'].includes(f))} onChange={(saveTo) => onChange({ ...step, saveTo })} />
      </Section>
      <Section title="If the answer is wrong">
        <Box value={step.retry ?? ''} placeholder="Retry message" multiline onChangeText={(retry) => onChange({ ...step, retry })} />
        <Row>
          <Text variant="caption" tone="muted">Attempts before “Wrong answer” path</Text>
          <Chips value={String(step.attempts ?? 2)} options={[['1', '1'], ['2', '2'], ['3', '3'], ['5', '5']]} onChange={(v) => onChange({ ...step, attempts: Number(v) })} />
        </Row>
      </Section>
      <Section title="If no reply">
        <Chips value={String(step.expiry ?? 1440)} options={[['15', '15 min'], ['60', '1 hour'], ['360', '6 hours'], ['1440', '24 hours']]} onChange={(v) => onChange({ ...step, expiry: Number(v) })} />
        <Hint>After this time the “No reply in time” path runs (if connected).</Hint>
      </Section>
      {step.kind !== 'choice' ? (
        <Section title="Skip button (optional)">
          <Box value={step.skip ?? ''} placeholder="e.g. Skip" maxLength={20} onChangeText={(skip) => onChange({ ...step, skip })} />
        </Section>
      ) : null}
    </>
  );
}

// ---------- condition ----------
const BASE_FIELDS: [string, string][] = [['contact.name', 'Name'], ['contact.number', 'Number'], ['time.hour', 'Hour (IST)'], ['time.weekday', 'Weekday']];
function ConditionEditor({ step, fields, onChange }: { step: Extract<Step, { type: 'condition' }>; fields: string[]; onChange: (s: Step) => void }) {
  const { colors } = useTheme();
  const setG = (gid: string, f: (g: (typeof step.groups)[number]) => (typeof step.groups)[number]) => onChange({ ...step, groups: step.groups.map((g) => (g.id === gid ? f(g) : g)) });
  return (
    <>
      {step.groups.map((g, gi) => (
        <Section key={g.id} title={`Rule ${gi + 1}`} right={step.groups.length > 1 ? <IconBtn onPress={() => onChange({ ...step, groups: step.groups.filter((x) => x.id !== g.id) })}><Trash2 size={15} color={colors.danger} /></IconBtn> : undefined}>
          {g.conds.length > 1 ? <Chips value={g.match} options={[['all', 'All must match'], ['any', 'Any can match']]} onChange={(m) => setG(g.id, (x) => ({ ...x, match: m as 'all' | 'any' }))} /> : null}
          {g.conds.map((c, ci) => {
            const setC = (p: Partial<Cond>) => setG(g.id, (x) => ({ ...x, conds: x.conds.map((y, k) => (k === ci ? { ...y, ...p } : y)) }));
            return (
              <View key={ci} style={[styles.cond, { borderColor: colors.border }]}>
                <Text variant="micro" tone="muted">If</Text>
                <View style={styles.wrap}>
                  {[...BASE_FIELDS, ...fields.map((f) => [`var:${f}`, f] as [string, string])].map(([v, l]) => (
                    <Pill key={v} on={c.field === v} label={l} onPress={() => setC({ field: v })} />
                  ))}
                </View>
                <FieldInput value={c.field.startsWith('var:') ? c.field.slice(4) : ''} placeholder="…or type a field name" fields={[]} onChange={(f) => setC({ field: `var:${f}` })} />
                <View style={styles.wrap}>
                  {OPS.map((o) => <Pill key={o} on={c.op === o} label={opLabel(o)} onPress={() => setC({ op: o })} />)}
                </View>
                {c.op !== 'is_set' && c.op !== 'is_not_set' ? <Box value={c.value ?? ''} placeholder={c.op === 'between' ? 'e.g. 9-18' : 'Value'} onChangeText={(value) => setC({ value })} /> : null}
                <Row>
                  <Text variant="micro" tone="muted" style={{ flex: 1 }}>{FIELD_LABEL(c.field)} {opLabel(c.op)} {c.value}</Text>
                  {g.conds.length > 1 ? <IconBtn onPress={() => setG(g.id, (x) => ({ ...x, conds: x.conds.filter((_, k) => k !== ci) }))}><Trash2 size={14} color={colors.danger} /></IconBtn> : null}
                </Row>
              </View>
            );
          })}
          <AddLink label="Add condition" onPress={() => setG(g.id, (x) => ({ ...x, conds: [...x.conds, { field: 'var:', op: 'is', value: '' }] }))} />
        </Section>
      ))}
      <AddLink label="Add another rule (another path)" onPress={() => onChange({ ...step, groups: [...step.groups, { id: uid('g'), match: 'all', conds: [{ field: 'var:', op: 'is', value: '' }], next: null }] })} />
      <Hint>Rules are checked in order. When none match, the “Otherwise” path runs.</Hint>
    </>
  );
}

// ---------- action ----------
const ACTIONS: [ActionItem['kind'], string][] = [['set_field', 'Save a field'], ['clear_field', 'Clear a field'], ['human', 'Talk to a human'], ['webhook', 'Call a webhook']];
function ActionEditor({ step, fields, onChange }: { step: Extract<Step, { type: 'action' }>; fields: string[]; onChange: (s: Step) => void }) {
  const { colors } = useTheme();
  const set = (id: string, a: ActionItem) => onChange({ ...step, items: step.items.map((x) => (x.id === id ? a : x)) });
  const own = fields.filter((f) => !['first_name', 'name', 'number'].includes(f));
  return (
    <>
      {step.items.map((a) => (
        <Section key={a.id} title={ACTIONS.find((x) => x[0] === a.kind)?.[1] ?? a.kind} right={<IconBtn onPress={() => onChange({ ...step, items: step.items.filter((x) => x.id !== a.id) })}><Trash2 size={15} color={colors.danger} /></IconBtn>}>
          {a.kind === 'set_field' ? (
            <>
              <FieldInput value={a.key} fields={own} onChange={(key) => set(a.id, { ...a, key })} />
              <TextWithFields value={a.value} placeholder="Value (can use {{fields}})" fields={fields} onChange={(value) => set(a.id, { ...a, value })} />
            </>
          ) : null}
          {a.kind === 'clear_field' ? <FieldInput value={a.key} fields={own} onChange={(key) => set(a.id, { ...a, key })} /> : null}
          {a.kind === 'human' ? (
            <>
              <Hint>The bot stops and stays quiet for this contact, so your team can reply in the inbox.</Hint>
              <Chips value={String(a.hours ?? 12)} options={[['1', '1 hour'], ['12', '12 hours'], ['24', '24 hours'], ['72', '3 days']]} onChange={(v) => set(a.id, { ...a, hours: Number(v) })} />
            </>
          ) : null}
          {a.kind === 'webhook' ? (
            <>
              <Box value={a.url} placeholder="https://… (Pabbly, Zapier, Make, your server)" onChangeText={(url) => set(a.id, { ...a, url })} />
              <Chips value={a.method ?? 'POST'} options={[['POST', 'POST'], ['GET', 'GET']]} onChange={(m) => set(a.id, { ...a, method: m as 'POST' | 'GET' })} />
              <Hint>Sends the contact’s number, name and saved fields as JSON. Connect “If it failed” to handle errors.</Hint>
              <FieldInput value={a.saveTo ?? ''} placeholder="Save the response to a field (optional)" fields={own} onChange={(saveTo) => set(a.id, { ...a, saveTo })} />
            </>
          ) : null}
        </Section>
      ))}
      <View style={styles.wrap}>
        {ACTIONS.map(([k, l]) => (
          <SmallBtn key={k} label={`+ ${l}`} onPress={() => onChange({ ...step, items: [...step.items, k === 'set_field' ? { id: uid('a'), kind: k, key: '', value: '' } : k === 'clear_field' ? { id: uid('a'), kind: k, key: '' } : k === 'human' ? { id: uid('a'), kind: k, hours: 12 } : { id: uid('a'), kind: 'webhook', url: '', method: 'POST' }] })} />
        ))}
      </View>
    </>
  );
}

// ---------- small parts ----------
function Section({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.section, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Row>
        <Text variant="caption" weight="700" style={{ flex: 1, textTransform: 'uppercase', letterSpacing: 0.4, color: colors.textMuted }}>{title}</Text>
        {right}
      </Row>
      {children}
    </View>
  );
}
const Row = ({ children, style }: { children: ReactNode; style?: object }) => <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }, style]}>{children}</View>;
export function Hint({ children }: { children: ReactNode }) {
  return <Text variant="micro" tone="muted" style={{ lineHeight: 16 }}>{children}</Text>;
}
export function Box({ value, onChangeText, placeholder, multiline, keyboard, maxLength, style }: { value: string; onChangeText: (v: string) => void; placeholder?: string; multiline?: boolean; keyboard?: 'numeric'; maxLength?: number; style?: object }) {
  const { colors } = useTheme();
  return (
    <TextInput
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor={colors.textFaint}
      multiline={multiline}
      keyboardType={keyboard === 'numeric' ? 'number-pad' : 'default'}
      maxLength={maxLength}
      style={[styles.box, { borderColor: colors.border, color: colors.text, backgroundColor: colors.surfaceAlt, minHeight: multiline ? 72 : 40 }, style]}
    />
  );
}
function TextWithFields({ value, placeholder, fields, onChange }: { value: string; placeholder: string; fields: string[]; onChange: (v: string) => void }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <Box value={value} placeholder={placeholder} multiline onChangeText={onChange} />
      <Pressable onPress={() => setOpen((o) => !o)} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' }}>
        <Braces size={13} color={colors.primary} />
        <Text variant="micro" tone="primary" weight="600">Insert a field</Text>
      </Pressable>
      {open ? (
        <View style={styles.wrap}>
          {fields.map((f) => <Pill key={f} label={`{{${f}}}`} onPress={() => { onChange(`${value}${value && !value.endsWith(' ') ? ' ' : ''}{{${f}}}`); setOpen(false); }} />)}
        </View>
      ) : null}
    </View>
  );
}
function FieldInput({ value, fields, placeholder, onChange }: { value: string; fields: string[]; placeholder?: string; onChange: (v: string) => void }) {
  return (
    <View style={{ gap: 6 }}>
      <Box value={value} placeholder={placeholder ?? 'Field name, e.g. email, city, lead_status'} onChangeText={(v) => onChange(v.toLowerCase().replace(/[^a-z0-9_]+/g, '_').slice(0, 40))} />
      {fields.length ? <View style={styles.wrap}>{fields.filter((f) => f !== value).slice(0, 12).map((f) => <Pill key={f} label={f} onPress={() => onChange(f)} />)}</View> : null}
    </View>
  );
}
export function Chips({ value, options, onChange }: { value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return <View style={styles.wrap}>{options.map(([v, l]) => <Pill key={v} on={value === v} label={l} onPress={() => onChange(v)} />)}</View>;
}
export function Pill({ label, on, onPress }: { label: string; on?: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} style={[styles.pill, { borderColor: on ? colors.primary : colors.border, backgroundColor: on ? colors.primary : colors.surface }]}>
      <Text variant="micro" weight="600" style={{ color: on ? '#fff' : colors.text }}>{label}</Text>
    </Pressable>
  );
}
function SmallBtn({ label, onPress }: { label: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} style={[styles.small, { backgroundColor: colors.primarySoft }]}>
      <Text variant="micro" weight="700" tone="primary">{label}</Text>
    </Pressable>
  );
}
function AddLink({ label, onPress }: { label: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4 }}>
      <Plus size={14} color={colors.primary} />
      <Text variant="caption" tone="primary" weight="600">{label}</Text>
    </Pressable>
  );
}
const IconBtn = ({ onPress, children }: { onPress: () => void; children: ReactNode }) => <Pressable onPress={onPress} hitSlop={6} style={{ padding: 4 }}>{children}</Pressable>;
function FootBtn({ icon, label, onPress, danger }: { icon: ReactNode; label: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 }}>
      {icon}
      <Text variant="caption" weight="600" tone={danger ? 'danger' : 'default'}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  icon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  section: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 10 },
  box: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 8, fontSize: 14, textAlignVertical: 'top' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pill: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  small: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  pick: { borderWidth: 1, borderRadius: 10, padding: 10 },
  cond: { borderWidth: 1, borderRadius: 10, padding: 10, gap: 8 },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 10, gap: 2 },
});
