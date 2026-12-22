/**
 * Contact fields: the workspace's custom fields as they are in CPaaS. Add your
 * own (text, number, date, dropdown, …), rename them, edit their options, and
 * choose which fields show as labels. Every dropdown is also a board. The app
 * creates no fields of its own.
 */
import type { CustomField } from '@ab-ecosystem/cpaas';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronDown, ChevronUp, Pencil, Plus, Trash2, X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { iconButton } from '@/lib/a11y';
import { Button, Card, Chip, EmptyState, Input, Row, Screen, SearchField, Sheet, Skeleton, Switch, Text } from '@/components/ui';
import { ListSkeleton } from '@/components/leads/ListSkeleton';
import { keys, useFields } from '@/hooks/queries';
import { ON_OPEN, useFieldValues, useWarmFieldValues } from '@/hooks/useFieldValues';
import { confirmAction, showAlert } from '@/lib/dialog';
import { P } from '@/lib/permissions';
import { describeCrmError } from '@/services/crm/client';
import {
  createField,
  deleteField,
  dropdownOptions,
  fieldLabel,
  hasOptions,
  propsWithOptions,
  updateField,
  USER_FIELD_TYPES,
  type UserFieldType,
} from '@/services/crm/fields';
import { useCan } from '@/stores/auth';
import { useTheme } from '@/theme/ThemeProvider';

export default function FieldsScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const fields = useFields();
  const canCreate = useCan(P.fields.create);
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<CustomField | null>(null);
  // The field whose values are shown (one at a time).
  const [open, setOpen] = useState<string | null>(null);
  const all = fields.data ?? [];
  useWarmFieldValues(all);
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const shown = q ? all.filter((f) => fieldLabel(f).toLowerCase().includes(q) || f.slug.toLowerCase().includes(q)) : all;
  const mine = shown.filter((f) => f.type !== 'system');
  const builtIn = shown.filter((f) => f.type === 'system');

  return (
    <Screen
      title={t('nav.fields')}
      subtitle={t('settings.fieldsSub')}
      hero
      back={false}
      scroll
      maxWidth={900}
      onRefresh={() => fields.refetch()}
      // New field at the top, not under a long list.
      action={canCreate ? { label: t('fields.add'), icon: <Plus size={18} color={colors.onPrimary} />, onPress: () => setAdding(true) } : undefined}
    >
      <View style={{ gap: 14, marginTop: 8 }}>
        {fields.isLoading ? <ListSkeleton label="Loading fields" /> : null}
        {fields.isError ? (
          <EmptyState title={t('fields.loadFailed', { defaultValue: 'Fields could not be loaded' })} body={describeCrmError(fields.error)} action={t('common.retry')} onAction={() => void fields.refetch()} />
        ) : null}
        {fields.data && !all.length ? (
          <EmptyState
            title={t('fields.noneYet')}
            body={t('fields.noneBody')}
            action={canCreate ? t('fields.add') : undefined}
            onAction={canCreate ? () => setAdding(true) : undefined}
          />
        ) : null}
        {all.length >= 8 ? <SearchField value={query} onChangeText={setQuery} placeholder={t('fields.find', { defaultValue: 'Find a field' })} /> : null}
        {all.length && !mine.length && !builtIn.length ? (
          <Text tone="muted" style={{ paddingHorizontal: 4 }}>
            {t('leads.noFieldMatch', { query, defaultValue: 'No field called "{{query}}".' })}
          </Text>
        ) : null}
        {[
          { key: 'mine', title: t('fields.yours', { defaultValue: 'Your fields' }), list: mine },
          { key: 'system', title: t('fields.builtInGroup', { defaultValue: 'Built-in fields' }), list: builtIn },
        ].map((g) =>
          g.list.length ? (
            <View key={g.key} style={{ gap: 8 }}>
              <Row style={{ paddingHorizontal: 4, alignItems: 'baseline' }}>
                <Text variant="caption" weight="600" tone="muted" style={{ flex: 1 }}>
                  {g.title}
                </Text>
                <Text variant="caption" tone="faint" style={{ fontVariant: ['tabular-nums'] }}>
                  {g.list.length}
                </Text>
              </Row>
              <Card padded={false}>
                {g.list.map((f, i) => {
                  const isOpen = open === f.slug;
                  return (
                    <View key={f.slug} style={i > 0 ? [styles.divider, { borderTopColor: colors.border }] : undefined}>
                      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                        <Pressable
                          onPress={() => setOpen(isOpen ? null : f.slug)}
                          accessibilityRole="button"
                          accessibilityState={{ expanded: isOpen }}
                          accessibilityHint={t('fields.showValuesHint', { defaultValue: 'Shows how many contacts have each value' })}
                          style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
                            styles.fieldRow,
                            { flex: 1 },
                            { backgroundColor: isOpen ? colors.surfaceAlt : pressed || hovered ? colors.surfaceAlt : 'transparent' },
                          ]}
                        >
                          <View style={{ flex: 1, gap: 6 }}>
                            <Text variant="bodyStrong" numberOfLines={1}>
                              {fieldLabel(f)}
                            </Text>
                            <Row gap={6} style={{ flexWrap: 'wrap' }}>
                              <Meta text={t(`fields.type.${f.dataType}`, { defaultValue: f.dataType })} />
                              {hasOptions(f.dataType) ? <Meta text={`${dropdownOptions(f).length} ${t('fields.options')}`} /> : null}
                              {f.showAsLabel ? <Meta text={t('fields.label')} tone="primary" /> : null}
                            </Row>
                          </View>
                          {isOpen ? <ChevronUp size={18} color={colors.textMuted} /> : <ChevronDown size={18} color={colors.textMuted} />}
                        </Pressable>
                        <Pressable
                          onPress={() => setEditing(f)}
                          hitSlop={8}
                          {...iconButton(`${t('common.edit')} ${fieldLabel(f)}`)}
                          style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [styles.editBtn, { marginEnd: 8 }, { backgroundColor: hovered ? colors.surfacePressed : 'transparent' }]}
                        >
                          <Pencil size={16} color={colors.textMuted} />
                        </Pressable>
                      </View>
                      {isOpen ? <FieldValues field={f} /> : null}
                    </View>
                  );
                })}
              </Card>
            </View>
          ) : null,
        )}
      </View>
      {adding ? <AddFieldSheet taken={all.map((f) => f.slug)} onClose={() => setAdding(false)} /> : null}
      {editing ? <EditFieldSheet field={editing} onClose={() => setEditing(null)} /> : null}
    </Screen>
  );
}

/** A field's values and how many contacts have each, most common first. */
function FieldValues({ field }: { field: CustomField }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const q = useFieldValues(field);
  const [all, setAll] = useState(false);
  // Opening a field shows the saved copy at once and re-counts it when it is more than a minute old.
  const { data, dataUpdatedAt, refetch } = q;
  useEffect(() => {
    if (data && Date.now() - dataUpdatedAt > ON_OPEN) void refetch();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the field opens
  }, []);
  if (q.isLoading)
    return (
      <View style={[styles.values, { backgroundColor: colors.surfaceAlt }]} accessibilityLabel="Counting values">
        {[0, 1, 2].map((i) => (
          <Row key={i} style={styles.valueRow}>
            <Skeleton w={`${30 + i * 15}%` as `${number}%`} h={12} />
            <View style={{ flex: 1 }} />
            <Skeleton w={30} h={12} />
          </Row>
        ))}
      </View>
    );
  if (q.isError && !q.data)
    return (
      <Row gap={10} style={{ padding: 14, alignItems: 'center' }}>
        <Text variant="caption" tone="muted" style={{ flex: 1 }}>
          {t('fieldVals.failed', { defaultValue: 'The counts could not be loaded.' })}
        </Text>
        <Button size="sm" variant="secondary" title={t('common.retry')} onPress={() => void refetch()} />
      </Row>
    );
  const d = q.data!;
  if (!d.values.length)
    return (
      <Text variant="caption" tone="muted" style={{ paddingHorizontal: 14, paddingBottom: 14 }}>
        {t('fieldVals.none')}
      </Text>
    );
  const shown = all ? d.values : d.values.slice(0, 10);
  return (
    <View style={[styles.values, { backgroundColor: colors.surfaceAlt }]}>
      {shown.map((v) => (
        <View key={v.value} style={styles.valueRow}>
          <Row gap={12}>
            <Text variant="body" numberOfLines={1} style={{ flex: 1 }}>
              {v.value}
            </Text>
            <Text variant="bodyStrong" style={{ fontVariant: ['tabular-nums'] }}>
              {v.count.toLocaleString('en-IN')}
            </Text>
          </Row>
          {/* Share of all contacts with a value: a quiet bar so the common answers stand out at a glance. */}
          <View style={[styles.bar, { backgroundColor: colors.border }]}>
            <View style={[styles.barFill, { backgroundColor: colors.primary, width: `${Math.max(2, Math.round((v.count / Math.max(1, d.total)) * 100))}%` }]} />
          </View>
        </View>
      ))}
      {(all || d.values.length <= 10) && d.other ? (
        <Row style={styles.valueRow}>
          <Text variant="body" tone="muted" style={{ flex: 1 }}>
            {t('fieldVals.other')}
          </Text>
          <Text variant="bodyStrong" tone="muted">
            {d.other.toLocaleString()}
          </Text>
        </Row>
      ) : null}
      {d.values.length > 10 ? (
        <Pressable onPress={() => setAll(!all)} style={{ paddingVertical: 8 }}>
          <Text variant="caption" style={{ color: colors.primaryText, fontWeight: '700' }}>
            {all ? t('fieldVals.less') : t('fieldVals.more', { count: d.values.length })}
          </Text>
        </Pressable>
      ) : null}
      <Row gap={6} style={{ alignItems: 'center' }}>
        <Text variant="caption" tone="faint" style={{ flex: 1 }}>
          {t('fieldVals.total', { count: d.total })}. {t('fieldVals.updated', { when: new Date(d.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) })}
        </Text>
        {q.isFetching ? <ActivityIndicator size="small" color={colors.textFaint} /> : null}
      </Row>
    </View>
  );
}

/** A small grey (or brand-tinted) tag under a field's name: its type, option count, "label". */
function Meta({ text, tone }: { text: string; tone?: 'primary' }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.meta, { backgroundColor: tone === 'primary' ? colors.primarySoft : colors.surfaceAlt }]}>
      <Text style={{ fontSize: 12, lineHeight: 16, fontWeight: '600', color: tone === 'primary' ? colors.primaryText : colors.textMuted }}>{text}</Text>
    </View>
  );
}

/**
 * Loads every field's counts in the background, one field at a time, for the
 * ones not saved yet or older than FRESH, so opening a field is instant.
 */

/** The saved options plus an option that was typed but not yet added with "+": saving counts it too. */
const withTyped = (options: string[], typed: string) => {
  const v = typed.trim();
  return v && !options.includes(v) ? [...options, v] : options;
};

function OptionsInput({ options, onChange, onTyping }: { options: string[]; onChange: (o: string[]) => void; onTyping: (text: string) => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [draft, setDraftOnly] = useState('');
  const setDraft = (v: string) => {
    setDraftOnly(v);
    onTyping(v);
  };
  const add = () => {
    const v = draft.trim();
    if (v && !options.includes(v)) onChange([...options, v]);
    setDraft('');
  };
  return (
    <View style={{ gap: 8 }}>
      <Row gap={6} style={{ flexWrap: 'wrap' }}>
        {options.map((o) => (
          <Chip
            key={o}
            small
            label={o}
            icon={
              <Pressable hitSlop={8} onPress={() => onChange(options.filter((x) => x !== o))}>
                <X size={12} color={colors.textMuted} />
              </Pressable>
            }
          />
        ))}
      </Row>
      <Row gap={8}>
        <View style={{ flex: 1 }}>
          <Input placeholder={t('fields.addOption')} value={draft} onChangeText={setDraft} onSubmitEditing={add} />
        </View>
        <Button icon={<Plus size={16} color={colors.onPrimary} />} onPress={add} style={styles.addBtn} />
      </Row>
    </View>
  );
}

function AddFieldSheet({ taken, onClose }: { taken: string[]; onClose: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const [name, setName] = useState('');
  const [type, setType] = useState<UserFieldType>('text');
  const [savedOptions, setOptions] = useState<string[]>([]);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const options = withTyped(savedOptions, typed);
    if (!name.trim()) return showAlert(t('fields.needName'));
    if (hasOptions(type) && !options.length) return showAlert(t('fields.needOptions'));
    setBusy(true);
    try {
      await createField({ name, type, options, taken });
      await qc.invalidateQueries({ queryKey: keys.fields });
      // Board columns follow the field's options.
      void qc.invalidateQueries({ queryKey: ['board'] });
      onClose();
    } catch (err) {
      showAlert(t('common.couldNotSave'), describeCrmError(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={t('fields.add')}
      subtitle={t('fields.addSub')}
      footer={<Button title={t('fields.create')} loading={busy} onPress={() => void save()} />}
    >
      <View style={{ gap: 12 }}>
        <Input label={t('fields.name')} value={name} onChangeText={setName} placeholder={t('fields.namePh')} autoFocus />
        <Text variant="caption" tone="muted">
          {t('fields.typeLabel')}
        </Text>
        <Row gap={6} style={{ flexWrap: 'wrap' }}>
          {USER_FIELD_TYPES.map((ty) => (
            <Chip key={ty} small label={t(`fields.type.${ty}`)} selected={type === ty} onPress={() => setType(ty)} />
          ))}
        </Row>
        {hasOptions(type) ? <OptionsInput options={savedOptions} onChange={setOptions} onTyping={setTyped} /> : null}
      </View>
    </Sheet>
  );
}

function Toggle({ label, hint, value, onChange }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <Row gap={12} style={{ justifyContent: 'space-between' }}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyStrong">{label}</Text>
        {hint ? (
          <Text variant="caption" tone="muted">
            {hint}
          </Text>
        ) : null}
      </View>
      <Switch value={value} onChange={onChange} />
    </Row>
  );
}

function EditFieldSheet({ field, onClose }: { field: CustomField; onClose: () => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const qc = useQueryClient();
  const canUpdate = useCan(P.fields.update);
  const canDelete = useCan(P.fields.delete) && field.type !== 'system';
  const [name, setName] = useState(field.name ?? '');
  const [savedOptions, setOptions] = useState<string[]>(() => dropdownOptions(field));
  const [typed, setTyped] = useState('');
  const [showAsLabel, setShowAsLabel] = useState(field.showAsLabel);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const options = withTyped(savedOptions, typed);
    setBusy(true);
    try {
      const optionsChanged = hasOptions(field.dataType) && options.join('\u0000') !== dropdownOptions(field).join('\u0000');
      await updateField(field.slug, {
        ...(name.trim() && name.trim() !== field.name ? { name: name.trim() } : {}),
        // Only when the options changed; the field's own option objects (labels…) are kept.
        ...(optionsChanged ? { props: propsWithOptions(field, options) } : {}),
        ...(showAsLabel !== field.showAsLabel ? { showAsLabel } : {}),
      });
      await qc.invalidateQueries({ queryKey: keys.fields });
      // Board columns follow the field's options.
      void qc.invalidateQueries({ queryKey: ['board'] });
      onClose();
    } catch (err) {
      showAlert(t('common.couldNotSave'), describeCrmError(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    const ok = await confirmAction({
      title: t('fields.deleteTitle', { name: fieldLabel(field) }),
      message: t('fields.deleteBody'),
      confirmText: t('common.delete'),
      cancelText: t('common.cancel'),
      destructive: true,
    });
    if (!ok) return;
    try {
      await deleteField(field);
      await qc.invalidateQueries({ queryKey: keys.fields });
      // Board columns follow the field's options.
      void qc.invalidateQueries({ queryKey: ['board'] });
      onClose();
    } catch (err) {
      showAlert(t('common.errorTitle'), describeCrmError(err));
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={fieldLabel(field)}
      subtitle={`${t(`fields.type.${field.dataType}`, { defaultValue: field.dataType })} · ${field.slug}`}
      footer={
        canUpdate || canDelete ? (
          <Row gap={10}>
            {canDelete ? (
              <Button title={t('common.delete')} variant="ghost" icon={<Trash2 size={16} color={colors.danger} />} onPress={() => void remove()} />
            ) : null}
            {canUpdate ? <Button title={t('common.save')} loading={busy} onPress={() => void save()} style={{ flex: 1 }} /> : null}
          </Row>
        ) : undefined
      }
    >
      <View style={{ gap: 12 }} pointerEvents={canUpdate ? 'auto' : 'none'}>
        <Input label={t('fields.name')} value={name} onChangeText={setName} editable={canUpdate} />
        {hasOptions(field.dataType) ? <OptionsInput options={savedOptions} onChange={setOptions} onTyping={setTyped} /> : null}
        <Toggle label={t('fields.showAsLabel')} hint={t('fields.showAsLabelHint')} value={showAsLabel} onChange={setShowAsLabel} />
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  values: { paddingHorizontal: 14, paddingVertical: 8, gap: 2 },
  valueRow: { paddingVertical: 7, gap: 6 },
  bar: { height: 4, borderRadius: 2, overflow: 'hidden' },
  barFill: { height: 4, borderRadius: 2 },
  meta: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: 999 },
  editBtn: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  addBtn: { width: 48, paddingHorizontal: 0 },
  fieldRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12, paddingStart: 16, paddingEnd: 8, minHeight: 56 },
  divider: { borderTopWidth: StyleSheet.hairlineWidth },
});
