/**
 * Template variables, edited in place: each one is a text box to type or paste
 * into, and the box being edited shows the fields in one sideways row, where a
 * pick from a searchable list inserts that field (filled per lead at send time). A value that is just
 * one field is stored as that field. Everything starts empty.
 */
import { Check, ChevronDown, ClipboardPaste, MousePointerClick, Plus, Search, Sparkles, X } from 'lucide-react-native';
import { useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, TextInput, View, type TextInputSelectionChangeEvent } from 'react-native';

import { Row, Sheet, Text } from '@/components/ui';
import { ChipRow } from '@/components/ui/ChipRow';
import { useFields } from '@/hooks/queries';

import { fieldLabel } from '@/services/crm/fields';
import { BASE_FIELDS, FIELD_TOKEN, fieldToken, type FieldOption, type Slot } from '@/services/crm/whatsapp';
import type { VariableSource } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';

/** Name and phone, then every custom field the workspace has. */
const isHovered = (state: object) => !!(state as { hovered?: boolean }).hovered;

export const useVariableFields = (): FieldOption[] => {
  const fields = useFields();
  const { t } = useTranslation();
  return useMemo(
    () => [
      ...BASE_FIELDS.map((f) => ({ key: f.key, label: String(t(`wa.field.${f.key}`, { defaultValue: f.label })) })),
      ...(fields.data ?? []).map((f) => ({ key: f.slug, label: fieldLabel(f) })),
    ],
    [fields.data, t],
  );
};

const toText = (src?: VariableSource) => (!src ? '' : src.kind === 'field' ? fieldToken(src.key) : src.value);
const toSource = (text: string): VariableSource | null => {
  if (!text.trim()) return null;
  const only = /^\[\[\s*([a-zA-Z0-9_]+)\s*\]\]$/.exec(text.trim());
  return only ? { kind: 'field', key: only[1] } : { kind: 'text', value: text };
};

export function VariableMapper({
  slots: allSlots,
  mapping,
  onChange,
  resolve,
  extraFields,
  samples,
  contextOf,
}: {
  slots: Slot[];
  mapping: Record<string, VariableSource>;
  onChange: (next: Record<string, VariableSource>) => void;
  /** The value a slot resolves to for the current lead (for the hint line). */
  resolve?: (slot: Slot) => string;
  /** More sources offered first, e.g. a CSV file's columns. */
  extraFields?: FieldOption[];
  /** Meta's approved sample value per slot key, shown as a hint with a "Use sample" shortcut. */
  samples?: Record<string, string>;
  /** The words around a slot in the message ("Hi … , this is Pooja"), so it's clear what goes there. */
  contextOf?: (slot: Slot) => string | undefined;
}) {
  const { t } = useTranslation();
  const { colors, radius } = useTheme();
  const leadFields = useVariableFields();
  const fields = extraFields?.length ? [...extraFields, ...leadFields] : leadFields;
  // The box being edited shows the field chips.
  const [active, setActive] = useState<string | null>(null);
  const [pasting, setPasting] = useState(false);
  const [pasted, setPasted] = useState('');
  // Tracked link codes are filled automatically for each person: nothing to ask.
  const slots = allSlots.filter((s) => !s.tracked);
  const trackedCount = allSlots.length - slots.length;
  const trackedNote = trackedCount ? (
    <Row gap={6} style={{ alignItems: 'center' }}>
      <MousePointerClick size={14} color="#16A34A" />
      <Text variant="caption" tone="success">
        {t('track.auto')}
      </Text>
    </Row>
  ) : null;

  if (!slots.length)
    return trackedNote ?? (
      <Text variant="caption" tone="muted">
        {t('wa.noVariables')}
      </Text>
    );

  const set = (key: string, text: string) => {
    const src = toSource(text);
    const { [key]: _old, ...rest } = mapping;
    onChange(src ? { ...rest, [key]: src } : rest);
  };

  // One tap fills every empty blank with its approved sample (as the old "Auto fill" did).
  const fillable = slots.filter((x) => samples?.[x.key] && !mapping[x.key]);
  const fillAll = () => {
    const next = { ...mapping };
    for (const x of fillable) next[x.key] = { kind: 'text', value: samples![x.key] };
    onChange(next);
  };

  // The old panel's "Auto fill": paste one value per line, in the order of the blanks.
  const applyPasted = () => {
    const lines = pasted.split(/\r?\n/).map((l) => l.trim());
    const next = { ...mapping };
    slots.forEach((x, i) => {
      const v = lines[i];
      if (v) next[x.key] = toSource(v) ?? { kind: 'text', value: v };
    });
    onChange(next);
    setPasting(false);
    setPasted('');
  };

  return (
    <View style={{ gap: 10 }}>
      {trackedNote}
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        {fillable.length ? (
          <Pressable onPress={fillAll} style={(st) => [styles.fillAll, { borderColor: colors.primary, backgroundColor: isHovered(st) ? colors.primarySoft : 'transparent', borderRadius: radius.md }]}>
            <Sparkles size={15} color={colors.primary} />
            <Text variant="caption" style={{ color: colors.primary, fontWeight: '800' }}>
              {t('wa.fillAll', { count: fillable.length })}
            </Text>
          </Pressable>
        ) : null}
        <Pressable onPress={() => setPasting(true)} style={(st) => [styles.fillAll, { borderColor: colors.borderStrong, backgroundColor: isHovered(st) ? colors.surfaceAlt : 'transparent', borderRadius: radius.md }]}>
          <ClipboardPaste size={15} color={colors.text} />
          <Text variant="caption" style={{ fontWeight: '800' }}>
            {t('wa.pasteValues')}
          </Text>
        </Pressable>
      </Row>
      {pasting ? (
        <Sheet
          open
          onClose={() => setPasting(false)}
          title={t('wa.pasteValues')}
          subtitle={t('wa.pasteValuesHint', { count: slots.length })}
          footer={
            <Pressable onPress={applyPasted} style={[styles.fillAll, { alignSelf: 'stretch', justifyContent: 'center', backgroundColor: colors.primary, borderColor: colors.primary, borderRadius: radius.md }]}>
              <Text variant="bodyStrong" style={{ color: '#fff' }}>
                {t('wa.pasteApply')}
              </Text>
            </Pressable>
          }
        >
          <TextInput
            value={pasted}
            onChangeText={setPasted}
            multiline
            autoFocus
            placeholder={slots.map((x, i) => `${i + 1}. ${samples?.[x.key] || t('wa.blankN', { n: x.name })}`).join('\n')}
            placeholderTextColor={colors.textFaint}
            style={[styles.paste, { borderColor: colors.border, borderRadius: radius.md, color: colors.text, fontFamily: fonts.regular }]}
          />
        </Sheet>
      ) : null}
      {slots.map((s, i) => (
        <VariableRow
          key={s.key}
          index={i + 1}
          context={contextOf?.(s)}
          slot={s}
          text={toText(mapping[s.key])}
          fields={fields}
          active={active === s.key}
          onFocus={() => setActive(s.key)}
          onChange={(v) => set(s.key, v)}
          resolved={resolve?.(s)}
          showResolved={!!resolve}
          sample={samples?.[s.key]}
        />
      ))}
    </View>
  );
}

function VariableRow({
  index,
  context,
  slot,
  text,
  fields,
  active,
  onFocus,
  onChange,
  resolved,
  showResolved,
  sample,
}: {
  index: number;
  context?: string;
  slot: Slot;
  text: string;
  fields: FieldOption[];
  active: boolean;
  onFocus: () => void;
  onChange: (v: string) => void;
  resolved?: string;
  showResolved: boolean;
  sample?: string;
}) {
  const { t } = useTranslation();
  const { colors, radius } = useTheme();
  const selection = useRef({ start: text.length, end: text.length });
  const labelOf = (k: string) => fields.find((f) => f.key === k)?.label ?? k;
  const insert = (key: string) => {
    const { start, end } = selection.current;
    const token = fieldToken(key);
    onChange(text.slice(0, start) + token + text.slice(end));
    selection.current = { start: start + token.length, end: start + token.length };
  };
  const hasTokens = /\[\[\s*[a-zA-Z0-9_]+\s*\]\]/.test(text);
  const [picking, setPicking] = useState(false);

  const filled = !!text.trim();
  return (
    <View
      style={[
        styles.card,
        {
          borderRadius: radius.lg,
          backgroundColor: colors.surfaceAlt,
          borderColor: active ? colors.primary : colors.border,
          borderLeftColor: filled ? colors.success : colors.warning,
        },
      ]}
    >
      <View style={styles.head}>
        <View style={[styles.num, { backgroundColor: filled ? colors.success : colors.primary }]}>
          {filled ? <Check size={13} color="#fff" strokeWidth={3} /> : <Text style={{ color: '#fff', fontSize: 12, fontWeight: '800' }}>{index}</Text>}
        </View>
        <Text variant="bodyStrong" style={{ flex: 1 }}>
          {slot.part === 'button' ? t('wa.blankLink', { n: slot.name }) : slot.part === 'header' ? t('wa.blankHeader', { n: slot.name }) : t('wa.blankN', { n: slot.name })}
        </Text>
        <Text variant="micro" style={{ color: filled ? colors.success : colors.warning, letterSpacing: 0.3, fontWeight: '700' }}>
          {(filled ? t('wa.filled') : t('wa.needed')).toUpperCase()}
        </Text>
      </View>
      {context ? (
        <Text variant="caption" tone="muted" numberOfLines={2}>
          {context.split(/(\{\{\s*[a-zA-Z0-9_]+\s*\}\})/g).map((p, i) =>
            /^\{\{/.test(p) ? (
              new RegExp(`^\\{\\{\\s*${slot.name}\\s*\\}\\}$`).test(p) ? (
                <Text key={i} variant="caption" style={{ color: colors.primary, fontWeight: '800', backgroundColor: colors.primarySoft }}>
                  {` ${t('wa.thisBlank')} `}
                </Text>
              ) : (
                '…'
              )
            ) : (
              p
            ),
          )}
        </Text>
      ) : null}
      <View style={[styles.box, { borderRadius: radius.md, borderColor: active ? colors.primary : colors.borderStrong, backgroundColor: colors.surface }]}>
        <TextInput
          value={text}
          onChangeText={onChange}
          onFocus={onFocus}
          onSelectionChange={(e: TextInputSelectionChangeEvent) => {
            selection.current = e.nativeEvent.selection;
          }}
          placeholder={t('wa.typeOrPick')}
          placeholderTextColor={colors.textFaint}
          multiline
          style={[styles.input, { color: colors.text, fontFamily: fonts.regular }]}
        />
        {text ? (
          <Pressable onPress={() => onChange('')} hitSlop={10} accessibilityLabel={t('wa.clearValue')}>
            <X size={16} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </View>
      {hasTokens ? (
        <Text variant="caption" tone="muted" numberOfLines={2}>
          {t('wa.looksLike')}{' '}
          <Text variant="caption" style={{ fontWeight: '600', color: colors.text }}>
            {text.replace(FIELD_TOKEN, (_: string, k: string) => `{${labelOf(k)}}`)}
          </Text>
        </Text>
      ) : null}
      {showResolved && text ? (
        <Text variant="caption" tone={resolved ? 'muted' : 'danger'} numberOfLines={1}>
          {resolved ? `→ ${resolved}` : t('wa.emptyForLead')}
        </Text>
      ) : null}
      {/* Quick fills: the approved sample, then contact fields (all of them while typing in this box). */}
      <ChipRow bleed={0}>
        {sample && text !== sample ? (
          <Pressable onPress={() => onChange(sample)} style={[styles.quick, { backgroundColor: colors.primarySoft, borderColor: colors.primary }]} accessibilityLabel={t('wa.useSample')}>
            <Sparkles size={13} color={colors.primary} />
            <Text variant="caption" numberOfLines={1} style={{ color: colors.primary, fontWeight: '700', maxWidth: 260 }}>
              {t('wa.useSampleValue', { value: sample })}
            </Text>
          </Pressable>
        ) : null}
        <Pressable
          onPress={() => setPicking(true)}
          style={(st) => [styles.quick, { backgroundColor: isHovered(st) ? colors.primarySoft : colors.surface, borderColor: colors.borderStrong }]}
          accessibilityLabel={t('wa.insertField')}
        >
          <Plus size={13} color={colors.primary} />
          <Text variant="caption" style={{ color: colors.text, fontWeight: '700' }}>
            {t('wa.insertField')}
          </Text>
          <ChevronDown size={13} color={colors.textMuted} />
        </Pressable>
      </ChipRow>
      {picking ? (
        <FieldPicker
          fields={fields}
          onClose={() => setPicking(false)}
          onPick={(k) => {
            insert(k);
            setPicking(false);
          }}
        />
      ) : null}
    </View>
  );
}

/** Every field a blank can take, searchable; a pick inserts it where the cursor was. */
function FieldPicker({ fields, onPick, onClose }: { fields: FieldOption[]; onPick: (key: string) => void; onClose: () => void }) {
  const { t } = useTranslation();
  const { colors, radius } = useTheme();
  const [q, setQ] = useState('');
  const term = q.trim().toLowerCase();
  const shown = term ? fields.filter((f) => f.label.toLowerCase().includes(term) || f.key.toLowerCase().includes(term)) : fields;
  return (
    <Sheet open onClose={onClose} title={t('wa.insertField')} subtitle={t('wa.insertFieldHint')} scroll={false}>
      <Row gap={8} style={[styles.search, { backgroundColor: colors.surfaceAlt, borderRadius: radius.md }]}>
        <Search size={16} color={colors.textMuted} />
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder={t('wa.searchFields')}
          placeholderTextColor={colors.textFaint}
          autoFocus
          onSubmitEditing={() => shown[0] && onPick(shown[0].key)}
          style={{ flex: 1, color: colors.text, fontFamily: fonts.regular, fontSize: 15, paddingVertical: 8 }}
        />
      </Row>
      <ScrollView style={{ maxHeight: 420, marginTop: 8 }} keyboardShouldPersistTaps="handled">
        {shown.map((f) => (
          <Pressable
            key={f.key}
            onPress={() => onPick(f.key)}
            style={(st) => [styles.option, { backgroundColor: isHovered(st) || st.pressed ? colors.surfaceAlt : 'transparent', borderRadius: radius.sm }]}
          >
            <Text style={{ fontWeight: '600' }}>{f.label}</Text>
          </Pressable>
        ))}
        {!shown.length ? (
          <Text variant="caption" tone="muted" style={{ padding: 12 }}>
            {t('wa.noFieldMatch')}
          </Text>
        ) : null}
      </ScrollView>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  search: { alignItems: 'center', paddingHorizontal: 12 },
  paste: { minHeight: 160, borderWidth: 1, padding: 12, fontSize: 15, textAlignVertical: 'top' },
  fillAll: { flexDirection: 'row', alignItems: 'center', gap: 8, alignSelf: 'flex-start', paddingHorizontal: 14, paddingVertical: 9, borderWidth: 1.5 },
  option: { paddingHorizontal: 12, paddingVertical: 11 },
  card: { padding: 14, gap: 10, borderWidth: 1, borderLeftWidth: 4 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  num: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  box: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 4, borderWidth: 1 },
  quick: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  input: { flex: 1, fontSize: 16, lineHeight: 22, paddingVertical: 8, maxHeight: 140 },
});
