/**
 * Desktop contacts list: one row per contact in aligned columns (name, tags,
 * any custom fields the viewer picked, last updated), a checkbox to select,
 * hover highlight, and the row opens the contact panel. The columns button at
 * the end of the header picks which columns show.
 */
import type { CustomField } from '@ab-ecosystem/cpaas';
import { Check, MessageCircle, Search, SlidersHorizontal } from 'lucide-react-native';
import { memo, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { iconButton } from '@/lib/a11y';
import { ContactChips } from '@/components/leads/ContactChips';
import { Avatar, Button, Row, Sheet, Text } from '@/components/ui';
import { useFields, useTags } from '@/hooks/queries';
import { isOptedOutValue, OPT_OUT_FIELD } from '@/services/optout';
import { messageOnWhatsApp } from '@/lib/actions';
import { formatPhone } from '@/lib/phone';
import { fromNow } from '@/lib/time';
import { fieldLabel, formatFieldValue } from '@/services/crm/fields';
import type { Lead } from '@/services/crm/leads';
import { MAX_FIELD_COLUMNS, useContactColumns } from '@/stores/contactColumns';
import { openContact } from '@/stores/contactPanel';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';

const COLS = { name: 2.4, labels: 3.2, tagsWithFields: 2, field: 1.4, updated: 1.1 };

/** The tags column shows only once the account has tags (an empty column for everyone helps nobody). */
const useShowTags = () => {
  const [cols] = useContactColumns();
  const tags = useTags();
  return cols.tags && (tags.isLoading || (tags.data?.length ?? 0) > 0);
};

/** The picked field columns that still exist, in the order picked. */
const usePickedFields = (): CustomField[] => {
  const [cols] = useContactColumns();
  const fields = useFields();
  return useMemo(
    () => cols.fields.map((slug) => (fields.data ?? []).find((f) => f.slug === slug)).filter((f): f is CustomField => !!f),
    [cols.fields, fields.data],
  );
};

export function LeadTableHeader({ allSelected, onSelectAll }: { allSelected: boolean; onSelectAll: () => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const cell = (label: string, flex: number) => (
    <Text variant="caption" weight="600" tone="muted" style={{ flex }} numberOfLines={1}>
      {label}
    </Text>
  );
  const picked = usePickedFields();
  const showTags = useShowTags();
  const [picking, setPicking] = useState(false);
  return (
    <View style={[styles.row, styles.header, { borderBottomColor: colors.border }]}>
      <Box checked={allSelected} onPress={onSelectAll} />
      {cell(t('common.name'), COLS.name)}
      {/* With field columns picked this is a tags-only column (if the account has tags); otherwise a
          default "Details" column that fills with each contact's tags + captured field values. */}
      {picked.length ? (showTags ? cell(t('columns.tags'), COLS.tagsWithFields) : null) : cell(t('columns.details', 'Details'), COLS.labels)}
      {picked.map((f) => cell(fieldLabel(f), COLS.field))}
      {cell(t('leads.updated'), COLS.updated)}
      <Pressable
        onPress={() => setPicking(true)}
        hitSlop={6}
        accessibilityLabel={t('columns.title')}
        style={(state) => [styles.colBtn, { backgroundColor: (state as { hovered?: boolean }).hovered ? colors.surfacePressed : colors.surfaceAlt }]}
      >
        <SlidersHorizontal size={15} color={colors.textMuted} />
      </Pressable>
      {picking ? <ColumnPicker onClose={() => setPicking(false)} /> : null}
    </View>
  );
}

/** Choose the table's columns: tags on/off and up to MAX_FIELD_COLUMNS custom fields. */
function ColumnPicker({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const { colors, radius } = useTheme();
  const fields = useFields();
  const [cols, setCols] = useContactColumns();
  const [draft, setDraft] = useState(cols);
  const [q, setQ] = useState('');
  const all = fields.data ?? [];
  const shown = all.filter((f) => !q.trim() || fieldLabel(f).toLowerCase().includes(q.trim().toLowerCase()));
  const full = draft.fields.length >= MAX_FIELD_COLUMNS;
  const toggle = (slug: string) =>
    setDraft((d) => (d.fields.includes(slug) ? { ...d, fields: d.fields.filter((x) => x !== slug) } : full ? d : { ...d, fields: [...d.fields, slug] }));
  const item = (key: string, label: string, checked: boolean, onPress: () => void, disabled?: boolean, hint?: string) => (
    <Pressable
      key={key}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="checkbox"
      accessibilityState={{ checked, disabled: !!disabled }}
      accessibilityLabel={label}
      style={({ pressed }) => [styles.pickRow, { borderRadius: radius.sm, backgroundColor: pressed ? colors.surfaceAlt : 'transparent', opacity: disabled ? 0.45 : 1 }]}
    >
      <Box checked={checked} />
      <Text style={{ flex: 1, fontWeight: checked ? '600' : '400' }} numberOfLines={1}>
        {label}
      </Text>
      {hint ? (
        <Text variant="caption" tone="faint">
          {hint}
        </Text>
      ) : null}
    </Pressable>
  );
  return (
    <Sheet
      open
      onClose={onClose}
      title={t('columns.title')}
      subtitle={t('columns.subtitle', { max: MAX_FIELD_COLUMNS })}
      scroll={false}
      footer={
        <Row gap={10}>
          <Button title={t('columns.reset')} variant="ghost" onPress={() => setDraft({ tags: true, fields: [] })} />
          <Button
            title={t('columns.apply')}
            full
            style={{ flex: 1 }}
            onPress={() => {
              setCols(draft);
              onClose();
            }}
          />
        </Row>
      }
    >
      <View style={{ gap: 6 }}>
        {item('tags', t('columns.tags'), draft.tags, () => setDraft((d) => ({ ...d, tags: !d.tags })))}
        <Text variant="caption" weight="600" tone="faint" style={{ paddingTop: 10, paddingHorizontal: 4 }}>
          {t('columns.customFields', { count: draft.fields.length, max: MAX_FIELD_COLUMNS })}
        </Text>
        {all.length > 8 ? (
          <Row gap={8} style={[styles.search, { backgroundColor: colors.surfaceAlt, borderRadius: radius.md }]}>
            <Search size={16} color={colors.textMuted} />
            <TextInput
              value={q}
              onChangeText={setQ}
              placeholder={t('segBuilder.searchFields')}
              placeholderTextColor={colors.textFaint}
              style={{ flex: 1, color: colors.text, fontFamily: fonts.regular, fontSize: 15, paddingVertical: 8 }}
            />
          </Row>
        ) : null}
        <ScrollView style={{ maxHeight: 380 }}>
          {shown.map((f) => {
            const on = draft.fields.includes(f.slug);
            const pos = draft.fields.indexOf(f.slug);
            return item(f.slug, fieldLabel(f), on, () => toggle(f.slug), !on && full, on ? `#${pos + 1}` : undefined);
          })}
          {!all.length ? (
            <Text variant="caption" tone="muted" style={{ padding: 8 }}>
              {t('columns.noFields')}
            </Text>
          ) : null}
        </ScrollView>
      </View>
    </Sheet>
  );
}

/** A tick box. Without onPress it only shows the state (its row is the button), so there is no button inside a button. */
function Box({ checked, onPress }: { checked: boolean; onPress?: () => void }) {
  const { colors } = useTheme();
  const look = [styles.box, { borderColor: checked ? colors.primary : colors.borderStrong, backgroundColor: checked ? colors.primary : 'transparent' }];
  const tick = checked ? <Check size={12} color={colors.onPrimary} strokeWidth={3} /> : null;
  if (!onPress) return <View style={look}>{tick}</View>;
  return (
    <Pressable onPress={onPress} hitSlop={8} {...iconButton(checked ? 'Selected' : 'Select')} accessibilityRole="checkbox" accessibilityState={{ checked }} style={look}>
      {tick}
    </Pressable>
  );
}

function LeadTableRowInner({ lead, selected, selecting, onSelect }: { lead: Lead; selected: boolean; selecting: boolean; onSelect: () => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const picked = usePickedFields();
  const showTags = useShowTags();
  const optedOut = isOptedOutValue(lead.fields?.[OPT_OUT_FIELD]);
  return (
    <Pressable
      onPress={() => (selecting ? onSelect() : openContact(lead.id))}
      style={({ hovered }: { hovered?: boolean; pressed?: boolean }) => [
        styles.row,
        { borderBottomColor: colors.border, backgroundColor: selected ? colors.primarySoft : hovered ? colors.surfaceAlt : colors.surface },
      ]}
    >
      <Box checked={selected} onPress={onSelect} />
      <View style={[styles.nameCell, { flex: COLS.name }]}>
        <Avatar name={lead.name} uri={lead.avatarUrl} size={34} />
        <View style={{ flex: 1 }}>
          <Row gap={6}>
            <Text variant="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>
              {lead.name}
            </Text>
            {optedOut ? (
              <View style={[styles.optPill, { backgroundColor: colors.dangerSoft }]}>
                <Text style={{ fontSize: 10, fontWeight: '800', color: colors.danger }}>{t('optout.badge')}</Text>
              </View>
            ) : null}
          </Row>
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {lead.phone ? formatPhone(lead.phone) : t('leads.noNumber')}
          </Text>
        </View>
      </View>
      {picked.length ? (
        showTags ? (
          <View style={{ flex: COLS.tagsWithFields, overflow: 'hidden' }}>
            <ContactChips hash={null} tags={lead.tags} max={2} />
          </View>
        ) : null
      ) : (
        // Default "Details" column: tags + captured field values (all fields, not only flagged ones).
        <View style={{ flex: COLS.labels, overflow: 'hidden' }}>
          <ContactChips hash={lead.fields} tags={lead.tags} max={4} allFields />
        </View>
      )}
      {picked.map((f) => {
        const v = formatFieldValue(f, lead.fields?.[f.slug]);
        return (
          <Text key={f.slug} variant="caption" tone={v ? undefined : 'faint'} numberOfLines={2} style={{ flex: COLS.field }}>
            {v || '—'}
          </Text>
        );
      })}
      <Text variant="caption" tone="muted" numberOfLines={1} style={{ flex: COLS.updated, fontVariant: ['tabular-nums'] }}>
        {fromNow(lead.updatedAt)}
      </Text>
      <View style={styles.actions}>
        <Pressable
          onPress={() => messageOnWhatsApp({ phone: lead.phone, leadId: lead.id })}
          disabled={!lead.phone}
          accessibilityLabel={t('leads.openChat')}
          {...({ title: t('leads.openChat') } as object)}
          style={[styles.act, { backgroundColor: colors.whatsappSoft }]}
        >
          <MessageCircle size={16} color={colors.whatsapp} />
        </Pressable>
      </View>
    </Pressable>
  );
}

export const LeadTableRow = memo(LeadTableRowInner);

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, marginHorizontal: 16 },
  header: { paddingVertical: 8 },
  box: { width: 18, height: 18, borderRadius: 5, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  nameCell: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  colBtn: { width: 32, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center', marginStart: 10 },
  pickRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 8, paddingVertical: 10 },
  search: { paddingHorizontal: 12, alignItems: 'center' },
  actions: { width: 42, flexDirection: 'row', gap: 8, justifyContent: 'flex-end' },
  optPill: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: 6 },
  act: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
});
