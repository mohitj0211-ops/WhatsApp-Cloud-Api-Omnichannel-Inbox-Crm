/**
 * Segment builder: a named list of conditions in the CPaaS contact-filter DSL,
 * row by row: field → condition → value, joined with AND / OR. Any custom field,
 * tags, name, phone, created date and last seen. Shows how many contacts match
 * while you edit, and creates or updates the segment.
 *
 * The DSL is flat and `and` binds tighter than `or`: A and B or C means
 * (A and B) or C. The sheet says so under the rows.
 */
import type { ContactFilterEntry, CustomField, Segment } from '@ab-ecosystem/cpaas';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronDown, Copy, Plus, Search, Trash2 } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Button, Chip, Input, Row, SegmentedControl, Sheet, Text } from '@/components/ui';
import { keys, useFields, useTags } from '@/hooks/queries';
import { useDesktop } from '@/hooks/useDesktop';
import { showAlert } from '@/lib/dialog';
import { FILTER_TAG, MAX_CONDITIONS } from '@/lib/filters';
import { crm, describeCrmError } from '@/services/crm/client';
import { readJson, writeJson } from '@/services/storage';
import { dropdownOptions, fieldLabel } from '@/services/crm/fields';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';

type Kind = 'text' | 'number' | 'date' | 'choice' | 'tags' | 'presence';
type FieldDef = { id: string; label: string; kind: Kind; fieldType: ContactFilterEntry['field_type']; options?: string[]; group: 'system' | 'custom' };
type Op = 'and' | 'or';
type Within = { direction: 'LAST' | 'TODAY' | 'NEXT'; amount: string; unit: 'days' | 'weeks' | 'months' };
type Cond = { key: number; op: Op; field: string; condition: string; value: string; value2: string; tags: string[]; within: Within };

const TEXT_TYPES = new Set(['string', 'text', 'url', 'email', 'phone', 'country', 'language', 'timezone', 'dial_code', 'textarea', 'address']);
const NUMBER_TYPES = new Set(['number', 'decimal', 'amount', 'percent']);
const DATE_TYPES = new Set(['date', 'timestamp']);

const CONDITIONS: Record<Kind, string[]> = {
  text: ['equal to', 'not equal to', 'contains', 'does not contains', 'start with', 'end with', 'is empty', 'is not empty'],
  choice: ['equal to', 'not equal to', 'is empty', 'is not empty'],
  number: ['equal to', 'not equal to', 'greater than', 'greater than or equal to', 'less than', 'less than or equal to', 'is null', 'is not null'],
  date: ['within', 'is', 'after', 'before', 'between', 'is null', 'is not null'],
  tags: ['equal to', 'not equal to'],
  presence: ['is not null', 'is null'],
};
const NO_VALUE = new Set(['is empty', 'is not empty', 'is null', 'is not null', 'exist', 'does not exist']);
/** IST etc.: the shift from UTC midnight to the user's, as the DSL wants it. */
const offset = () => new Date().getTimezoneOffset() * 60 * 1000;
let seq = 1;

const fieldDefs = (fields: CustomField[], t: (k: string) => string): FieldDef[] => [
  { id: 'SYSTEM_PROFILE_NAME', label: t('segBuilder.field.name'), kind: 'text', fieldType: 'string', group: 'system' },
  { id: 'SYSTEM_IDENTIFIER', label: t('segBuilder.field.phone'), kind: 'text', fieldType: 'phone', group: 'system' },
  { id: 'tags', label: t('segBuilder.field.tags'), kind: 'tags', fieldType: 'string', group: 'system' },
  { id: 'SYSTEM_CREATED_ON', label: t('segBuilder.field.created'), kind: 'date', fieldType: 'date', group: 'system' },
  { id: 'SYSTEM_LAST_SEEN', label: t('segBuilder.field.lastSeen'), kind: 'date', fieldType: 'timestamp', group: 'system' },
  ...fields.map((f): FieldDef => {
    const dt = String(f.dataType ?? 'text');
    const kind: Kind =
      dt === 'dropdown' || dt === 'multi_select'
        ? 'choice'
        : NUMBER_TYPES.has(dt)
          ? 'number'
          : DATE_TYPES.has(dt)
            ? 'date'
            : TEXT_TYPES.has(dt)
              ? 'text'
              : 'presence';
    return { id: f.slug, label: fieldLabel(f), kind, fieldType: dt as ContactFilterEntry['field_type'], options: kind === 'choice' ? dropdownOptions(f) : undefined, group: 'custom' };
  }),
];

const blank = (field = 'SYSTEM_PROFILE_NAME', kind: Kind = 'text', op: Op = 'and'): Cond => ({
  key: seq++,
  op,
  field,
  condition: CONDITIONS[kind][0],
  value: '',
  value2: '',
  tags: [],
  within: { direction: 'LAST', amount: '7', unit: 'days' },
});

/** A condition row as the DSL entry, or null while it is incomplete. */
const toEntry = (c: Cond, def: FieldDef | undefined, first: boolean): ContactFilterEntry | null => {
  if (!def) return null;
  const base = { operator: first ? null : c.op, field_id: def.id, field_type: def.fieldType, condition: c.condition } as ContactFilterEntry;
  if (NO_VALUE.has(c.condition)) return base;
  if (def.kind === 'tags') return c.tags.length ? { ...base, value: c.tags } : null;
  if (def.kind === 'date') {
    if (c.condition === 'within') {
      if (c.within.direction === 'TODAY') return { ...base, direction: 'TODAY', offset: offset() } as ContactFilterEntry;
      const n = Number(c.within.amount);
      return n > 0 ? ({ ...base, direction: c.within.direction, timeUnit: c.within.unit, value: n, offset: offset() } as ContactFilterEntry) : null;
    }
    const ok = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d.trim());
    if (c.condition === 'between') return ok(c.value) && ok(c.value2) ? { ...base, value: JSON.stringify([c.value.trim(), c.value2.trim()]), offset: offset() } : null;
    return ok(c.value) ? { ...base, value: JSON.stringify([c.value.trim()]), offset: offset() } : null;
  }
  if (def.kind === 'number') return c.value.trim() && !Number.isNaN(Number(c.value)) ? { ...base, value: Number(c.value) } : null;
  return c.value.trim() ? { ...base, value: c.value.trim() } : null;
};

/** Back from a stored entry to an editable row (unknown fields are kept as text). */
const fromEntry = (e: ContactFilterEntry, defs: FieldDef[]): Cond => {
  const def = defs.find((d) => d.id === e.field_id);
  const c = blank(e.field_id, def?.kind ?? 'text', (e.operator ?? 'and') as Op);
  c.condition = e.condition;
  if (Array.isArray(e.value)) c.tags = e.value.map(String);
  else if (typeof e.value === 'string' && /^\[/.test(e.value)) {
    try {
      const arr = JSON.parse(e.value) as string[];
      c.value = arr[0] ?? '';
      c.value2 = arr[1] ?? '';
    } catch {
      c.value = e.value;
    }
  } else if (e.value != null) c.value = String(e.value);
  const x = e as ContactFilterEntry & { direction?: string; timeUnit?: string };
  if (e.condition === 'within')
    c.within = { direction: (x.direction as Within['direction']) || 'LAST', amount: e.value != null ? String(e.value) : '7', unit: (x.timeUnit as Within['unit']) || 'days' };
  return c;
};

/** Fields picked lately in the builder, newest first (per account, on this device). */
const RECENT_KEY = 'segBuilder.recentFields';
const RECENT_MAX = 5;
const recentFields = (): string[] => readJson<string[]>(RECENT_KEY) ?? [];
const rememberField = (id: string) => writeJson(RECENT_KEY, [id, ...recentFields().filter((x) => x !== id)].slice(0, RECENT_MAX));

/** A compact select: shows the current label, opens a searchable list. */
function Select({ label, value, options, onChange, width, searchable, recent }: { label: string; value: string; options: { value: string; label: string; group?: string }[]; onChange: (v: string) => void; width?: number; searchable?: boolean; recent?: { ids: string[]; group: string } }) {
  const { colors, radius } = useTheme();
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const current = options.find((o) => o.value === value)?.label ?? value;
  const matching = options.filter((o) => !q.trim() || o.label.toLowerCase().includes(q.trim().toLowerCase()));
  // Recently used first (only while not searching), then the full grouped list.
  const recentRows = !q.trim() && recent
    ? recent.ids.map((id) => options.find((o) => o.value === id)).filter((o): o is (typeof options)[number] => !!o).map((o) => ({ ...o, group: recent.group }))
    : [];
  const shown = [...recentRows, ...matching];
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        accessibilityLabel={label}
        style={[styles.select, { borderColor: colors.border, borderRadius: radius.sm, backgroundColor: colors.surface }, width ? { width } : { flex: 1 }]}
      >
        <Text variant="caption" numberOfLines={1} style={{ flex: 1, fontWeight: '600' }}>
          {current}
        </Text>
        <ChevronDown size={14} color={colors.textMuted} />
      </Pressable>
      {open ? (
        <Sheet open onClose={() => setOpen(false)} title={label} scroll={false}>
          {searchable ? (
            <Row gap={8} style={[styles.search, { backgroundColor: colors.surfaceAlt, borderRadius: radius.md }]}>
              <Search size={16} color={colors.textMuted} />
              <TextInput value={q} onChangeText={setQ} placeholder={t('segBuilder.searchFields')} placeholderTextColor={colors.textFaint} autoFocus style={{ flex: 1, color: colors.text, fontFamily: fonts.regular, fontSize: 15, paddingVertical: 8 }} />
            </Row>
          ) : null}
          <ScrollView style={{ maxHeight: 420, marginTop: 8 }}>
            {shown.map((o, i) => (
              <View key={`${o.group ?? ''}:${o.value}`}>
                {o.group && o.group !== shown[i - 1]?.group ? (
                  <Text variant="micro" tone="faint" style={{ paddingTop: 10, paddingBottom: 4, paddingHorizontal: 4 }}>
                    {o.group.toUpperCase()}
                  </Text>
                ) : null}
                <Pressable
                  onPress={() => {
                    onChange(o.value);
                    setOpen(false);
                    setQ('');
                  }}
                  style={({ pressed }) => [styles.option, { backgroundColor: o.value === value ? colors.primarySoft : pressed ? colors.surfaceAlt : 'transparent', borderRadius: radius.sm }]}
                >
                  <Text style={{ color: o.value === value ? colors.primary : colors.text, fontWeight: o.value === value ? '700' : '500' }}>{o.label}</Text>
                </Pressable>
              </View>
            ))}
          </ScrollView>
        </Sheet>
      ) : null}
    </>
  );
}

function SmallInput({ value, onChange, placeholder, numeric, width }: { value: string; onChange: (v: string) => void; placeholder: string; numeric?: boolean; width?: number }) {
  const { colors, radius } = useTheme();
  return (
    <TextInput
      value={value}
      onChangeText={onChange}
      placeholder={placeholder}
      placeholderTextColor={colors.textFaint}
      keyboardType={numeric ? 'numeric' : 'default'}
      style={[styles.input, { borderColor: colors.border, borderRadius: radius.sm, color: colors.text, fontFamily: fonts.regular, backgroundColor: colors.surface }, width ? { width } : { flex: 1 }]}
    />
  );
}

export function SegmentBuilder({ open, onClose, segment }: { open: boolean; onClose: () => void; segment?: Segment | null }) {
  const { t } = useTranslation();
  const { colors, radius } = useTheme();
  const desktop = useDesktop();
  const qc = useQueryClient();
  const fields = useFields();
  const tags = useTags();
  const defs = useMemo(() => fieldDefs(fields.data ?? [], t), [fields.data, t]);
  const defOf = (id: string) => defs.find((d) => d.id === id);

  const [name, setName] = useState(segment?.name ?? '');
  const [description, setDescription] = useState(segment?.description ?? '');
  const [rows, setRows] = useState<Cond[]>(() =>
    segment?.filter?.conditions?.length ? segment.filter.conditions.map((e) => fromEntry(e, defs)) : [blank()],
  );
  const [count, setCount] = useState<{ n: number | null; loading: boolean; error?: string }>({ n: null, loading: false });
  const [saving, setSaving] = useState(false);
  const [recent, setRecent] = useState<string[]>(recentFields);

  const entries = rows.map((r, i) => toEntry(r, defOf(r.field), i === 0));
  const complete = entries.filter((e): e is ContactFilterEntry => !!e);
  const filterKey = JSON.stringify(complete);

  // Live match count, a moment after the last edit.
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!open) return;
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      setCount((c) => ({ ...c, loading: true, error: undefined }));
      const conditions = complete.map((e, i) => ({ ...e, operator: i === 0 ? null : e.operator }));
      crm()
        .contacts.list({ filter: { type: FILTER_TAG, conditions }, rows: 1 })
        .then((r) => setCount({ n: r.pagination.total, loading: false }))
        .catch((e: unknown) => setCount({ n: null, loading: false, error: describeCrmError(e) }));
    }, 600);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- filterKey stands for the conditions
  }, [filterKey, open]);

  const update = (key: number, patch: Partial<Cond>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const setField = (key: number, id: string) => {
    rememberField(id);
    setRecent(recentFields());
    const kind = defOf(id)?.kind ?? 'text';
    setRows((rs) => rs.map((r) => (r.key === key ? { ...blank(id, kind, r.op), key: r.key } : r)));
  };

  const save = async () => {
    if (!name.trim()) return showAlert(t('segBuilder.needName'));
    if (complete.length !== rows.length) return showAlert(t('segBuilder.incomplete'));
    if (complete.length > MAX_CONDITIONS) return showAlert(t('segBuilder.tooMany', { max: MAX_CONDITIONS }));
    setSaving(true);
    try {
      const filter = { type: FILTER_TAG, conditions: complete.map((e, i) => ({ ...e, operator: i === 0 ? null : e.operator })) };
      const input = { name: name.trim(), description: description.trim() || undefined, filter };
      if (segment) await crm().segments.update(segment.id, input);
      else await crm().segments.create(input);
      void qc.invalidateQueries({ queryKey: keys.segments });
      onClose();
    } catch (e) {
      showAlert(t('segBuilder.saveFailed'), describeCrmError(e));
    } finally {
      setSaving(false);
    }
  };

  const duplicate = (key: number) =>
    setRows((rs) => {
      const i = rs.findIndex((x) => x.key === key);
      if (i < 0) return rs;
      const src = rs[i];
      const copy: Cond = { ...src, tags: [...src.tags], within: { ...src.within }, key: seq++, op: i === 0 ? 'or' : src.op };
      return [...rs.slice(0, i + 1), copy, ...rs.slice(i + 1)];
    });

  const fieldOptions = defs.map((d) => ({ value: d.id, label: d.label, group: d.group === 'system' ? t('segBuilder.groupContact') : t('segBuilder.groupCustom') }));
  const condLabel = (c: string) => t(`segBuilder.cond.${c.replace(/ /g, '_')}`, { defaultValue: c });

  const valueEditor = (r: Cond, def: FieldDef | undefined) => {
    if (!def || NO_VALUE.has(r.condition)) return <View style={{ flex: 1 }} />;
    if (def.kind === 'tags')
      return (
        <View style={{ flex: 1, flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {(tags.data ?? []).map((tg) => (
            <Chip
              key={tg.id}
              small
              label={tg.name}
              color={tg.color || undefined}
              selected={r.tags.includes(tg.id)}
              onPress={() => update(r.key, { tags: r.tags.includes(tg.id) ? r.tags.filter((x) => x !== tg.id) : [...r.tags, tg.id] })}
            />
          ))}
          {!tags.data?.length ? (
            <Text variant="caption" tone="muted">
              {t('segBuilder.noTags')}
            </Text>
          ) : null}
        </View>
      );
    if (def.kind === 'choice' && def.options?.length)
      return <Select label={def.label} value={r.value} options={def.options.map((o) => ({ value: o, label: o }))} onChange={(v) => update(r.key, { value: v })} />;
    if (def.kind === 'date') {
      if (r.condition === 'within')
        return (
          <Row gap={6} style={{ flex: 1, flexWrap: 'wrap' }}>
            <Select
              label={t('segBuilder.when')}
              width={110}
              value={r.within.direction}
              options={[
                { value: 'LAST', label: t('segBuilder.last') },
                { value: 'TODAY', label: t('segBuilder.today') },
                { value: 'NEXT', label: t('segBuilder.next') },
              ]}
              onChange={(v) => update(r.key, { within: { ...r.within, direction: v as Within['direction'] } })}
            />
            {r.within.direction !== 'TODAY' ? (
              <>
                <SmallInput width={70} numeric value={r.within.amount} onChange={(v) => update(r.key, { within: { ...r.within, amount: v.replace(/\D/g, '') } })} placeholder="7" />
                <Select
                  label={t('segBuilder.unit')}
                  width={100}
                  value={r.within.unit}
                  options={(['days', 'weeks', 'months'] as const).map((u) => ({ value: u, label: t(`segBuilder.${u}`) }))}
                  onChange={(v) => update(r.key, { within: { ...r.within, unit: v as Within['unit'] } })}
                />
              </>
            ) : null}
          </Row>
        );
      return (
        <Row gap={6} style={{ flex: 1 }}>
          <SmallInput value={r.value} onChange={(v) => update(r.key, { value: v })} placeholder="YYYY-MM-DD" />
          {r.condition === 'between' ? <SmallInput value={r.value2} onChange={(v) => update(r.key, { value2: v })} placeholder="YYYY-MM-DD" /> : null}
        </Row>
      );
    }
    return <SmallInput numeric={def.kind === 'number'} value={r.value} onChange={(v) => update(r.key, { value: v })} placeholder={t('segBuilder.valuePlaceholder')} />;
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      width={desktop ? 900 : undefined}
      title={segment ? t('segBuilder.editTitle') : t('segBuilder.newTitle')}
      subtitle={t('segBuilder.subtitle')}
      footer={
        <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
          <Row gap={8}>
            {count.loading ? <ActivityIndicator size="small" color={colors.primary} /> : null}
            <Text variant="caption" tone={count.error ? 'danger' : 'muted'} numberOfLines={2} style={{ flexShrink: 1 }}>
              {count.error
                ? count.error
                : count.n != null
                  ? t('segBuilder.matches', { count: count.n, formatted: count.n.toLocaleString() })
                  : t('segBuilder.counting')}
            </Text>
          </Row>
          <Row gap={8}>
            <Button size="sm" variant="ghost" title={t('common.cancel')} onPress={onClose} />
            <Button size="sm" title={segment ? t('segBuilder.saveChanges') : t('segBuilder.save')} loading={saving} disabled={saving || !name.trim()} onPress={() => void save()} />
          </Row>
        </Row>
      }
    >
      <View style={{ gap: 14 }}>
        <View style={desktop ? { flexDirection: 'row', gap: 12 } : { gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Input label={t('segBuilder.name')} value={name} onChangeText={setName} placeholder={t('segBuilder.namePlaceholder')} />
          </View>
          <View style={{ flex: 1 }}>
            <Input label={t('segBuilder.description')} value={description} onChangeText={setDescription} placeholder={t('segBuilder.descriptionPlaceholder')} />
          </View>
        </View>

        <Text variant="micro" tone="faint">
          {t('segBuilder.conditions').toUpperCase()}
        </Text>
        {rows.map((r, i) => {
          const def = defOf(r.field);
          const done = !!entries[i];
          return (
            <View key={r.key} style={{ gap: 8 }}>
              {i > 0 ? (
                <View style={{ width: 120 }}>
                  <SegmentedControl
                    value={r.op}
                    onChange={(op) => update(r.key, { op })}
                    options={[
                      { value: 'and', label: t('segBuilder.and') },
                      { value: 'or', label: t('segBuilder.or') },
                    ]}
                  />
                </View>
              ) : null}
              <View style={[styles.row, { borderColor: done ? colors.border : colors.warning, borderRadius: radius.md, backgroundColor: colors.surfaceAlt }, !desktop && { flexDirection: 'column', alignItems: 'stretch' }]}>
                <Select label={t('segBuilder.field.label')} width={desktop ? 200 : undefined} value={r.field} options={fieldOptions} onChange={(v) => setField(r.key, v)} searchable recent={{ ids: recent, group: t('segBuilder.groupRecent') }} />
                <Select
                  label={t('segBuilder.condition')}
                  width={desktop ? 190 : undefined}
                  value={r.condition}
                  options={(def ? CONDITIONS[def.kind] : CONDITIONS.text).map((c) => ({ value: c, label: condLabel(c) }))}
                  onChange={(v) => update(r.key, { condition: v })}
                />
                {valueEditor(r, def)}
                <Pressable onPress={() => duplicate(r.key)} hitSlop={8} accessibilityLabel={t('segBuilder.duplicateRow')} style={styles.trash}>
                  <Copy size={16} color={colors.textMuted} />
                </Pressable>
                <Pressable
                  onPress={() => setRows((rs) => (rs.length > 1 ? rs.filter((x) => x.key !== r.key) : [blank()]))}
                  hitSlop={8}
                  accessibilityLabel={t('segBuilder.removeRow')}
                  style={styles.trash}
                >
                  <Trash2 size={16} color={colors.danger} />
                </Pressable>
              </View>
            </View>
          );
        })}
        <Row gap={8} style={{ flexWrap: 'wrap' }}>
          <Button size="sm" variant="secondary" title={t('segBuilder.addAnd')} icon={<Plus size={15} color={colors.text} />} onPress={() => setRows((rs) => [...rs, blank('SYSTEM_PROFILE_NAME', 'text', 'and')])} />
          <Button size="sm" variant="secondary" title={t('segBuilder.addOr')} icon={<Plus size={15} color={colors.text} />} onPress={() => setRows((rs) => [...rs, blank('SYSTEM_PROFILE_NAME', 'text', 'or')])} />
        </Row>
        <Text variant="caption" tone="faint">
          {t('segBuilder.precedence')}
        </Text>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10, borderWidth: 1 },
  select: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, minHeight: 38, borderWidth: 1 },
  input: { minHeight: 38, paddingHorizontal: 10, borderWidth: 1, fontSize: 14 },
  option: { paddingHorizontal: 10, paddingVertical: 10 },
  search: { alignItems: 'center', paddingHorizontal: 12 },
  trash: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
});
