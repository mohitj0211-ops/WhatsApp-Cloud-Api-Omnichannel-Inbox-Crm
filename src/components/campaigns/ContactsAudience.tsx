/**
 * Who gets a campaign, from the contacts: "All contacts" or a saved segment,
 * shown as its conditions right here so they can be adjusted for this campaign.
 *
 * - A segment picked and left as it is: the campaign follows the segment.
 * - A segment's conditions edited: this campaign uses the edited version, the
 *   saved segment is left alone unless "Update segment" is pressed (or the
 *   edit is saved as a new segment).
 * - All contacts: add conditions to narrow it, or leave it empty.
 */
import { toast } from '@/lib/toast';
import { useQueryClient } from '@tanstack/react-query';
import { Check, ChevronDown, Layers, Plus, RotateCcw, Save, Search, X } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { blankCond, completeEntries, ConditionRows, entriesToRows, MatchCount, useDescribeConditions, useFieldDefs, useMatchCount, type Cond } from '@/components/leads/SegmentBuilder';
import { Button, Input, Row, Sheet, Text } from '@/components/ui';
import { useDesktop } from '@/hooks/useDesktop';
import { fonts } from '@/theme/tokens';
import { keys, useSegments } from '@/hooks/queries';
import { showAlert } from '@/lib/dialog';
import { buildContactFilter, countActiveFilters, type LeadFilter } from '@/lib/filters';
import { crm, describeCrmError } from '@/services/crm/client';
import { useTheme } from '@/theme/ThemeProvider';

const FILTER_TAG = 'filter' as const;

/** Conditions only, comparable regardless of row keys. */
const sig = (rows: Cond[], defs: ReturnType<typeof useFieldDefs>) => JSON.stringify(completeEntries(rows, defs));

/**
 * `mode`: "contacts" (everyone, narrowed by conditions) or "segment" (pick one
 * saved segment from a searchable list, then adjust its conditions if needed).
 */
export function ContactsAudience({ value, onChange, mode = 'contacts' }: { value: LeadFilter; onChange: (f: LeadFilter) => void; mode?: 'contacts' | 'segment' }) {
  const { t } = useTranslation();
  const { colors, radius } = useTheme();
  const qc = useQueryClient();
  const defs = useFieldDefs();
  const segments = useSegments();

  // Start from what came in: a segment, conditions, or older quick picks (as conditions).
  const [segId, setSegId] = useState<string | undefined>(value.segment);
  const seg = segments.data?.find((s) => s.id === segId);
  const segRows = useMemo(() => (seg ? entriesToRows(seg.filter?.conditions ?? [], defs) : []), [seg, defs]);
  const [rows, setRows] = useState<Cond[]>(() => {
    const { segment: _s, search: _q, ...rest } = value;
    return countActiveFilters(rest) ? entriesToRows(buildContactFilter(rest).filter.conditions ?? [], defs) : [];
  });
  // Once a segment's conditions load, show them (only if nothing else was set yet).
  const [loadedFor, setLoadedFor] = useState<string | undefined>(undefined);
  if (seg && loadedFor !== seg.id) {
    setLoadedFor(seg.id);
    if (!rows.length || value.segment === seg.id) setRows(segRows.length ? segRows : []);
  }

  const complete = completeEntries(rows, defs);
  const incomplete = complete.length !== rows.length;
  const edited = !!seg && sig(rows, defs) !== sig(segRows, defs);
  const follows = !!seg && !edited;

  // What the campaign uses.
  const filter: LeadFilter = follows ? { segment: seg!.id } : complete.length ? { conditions: complete } : {};
  const key = JSON.stringify(filter);
  useEffect(() => {
    if (!incomplete) onChange(filter);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- key stands for the filter
  }, [key, incomplete]);

  const count = useMatchCount(follows ? [] : complete, !incomplete, follows ? seg!.id : undefined);

  const pick = (id?: string) => {
    setSegId(id);
    if (!id) setRows([]);
    else {
      const s = segments.data?.find((x) => x.id === id);
      setRows(s ? entriesToRows(s.filter?.conditions ?? [], defs) : []);
      setLoadedFor(id);
    }
  };

  const [saving, setSaving] = useState<'update' | 'new' | null>(null);
  // Building a brand-new segment right here, without leaving the campaign.
  const [creating, setCreating] = useState(false);
  const startNew = () => {
    setSegId(undefined);
    setRows([blankCond()]);
    setNewName('');
    setCreating(true);
    setNaming(true);
  };
  const cancelNew = () => {
    setCreating(false);
    setNaming(false);
    setRows([]);
  };
  const [newName, setNewName] = useState('');
  const [naming, setNaming] = useState(false);
  const updateSegment = async () => {
    if (!seg || incomplete) return;
    setSaving('update');
    try {
      await crm().segments.update(seg.id, { name: seg.name, description: seg.description, filter: { type: FILTER_TAG, conditions: complete } });
      await qc.invalidateQueries({ queryKey: keys.segments });
      showAlert(t('aud.segmentUpdated', { name: seg.name }), undefined, 'success');
    } catch (e) {
      showAlert(t('segBuilder.saveFailed'), describeCrmError(e));
    } finally {
      setSaving(null);
    }
  };
  const saveNew = async () => {
    if (!newName.trim() || incomplete || !complete.length) return;
    setSaving('new');
    try {
      const s = await crm().segments.create({ name: newName.trim(), filter: { type: FILTER_TAG, conditions: complete } });
      await qc.invalidateQueries({ queryKey: keys.segments });
      setNaming(false);
      setCreating(false);
      setNewName('');
      setSegId(s.id);
      setLoadedFor(s.id);
      toast(t('segments.saved'));
    } catch (e) {
      showAlert(t('segBuilder.saveFailed'), describeCrmError(e));
    } finally {
      setSaving(null);
    }
  };


  const [choosing, setChoosing] = useState(false);
  if (mode === 'segment' && !seg && !creating) {
    return (
      <View style={{ gap: 12 }}>
        <SegmentSelect value={undefined} onPick={pick} open={choosing} setOpen={setChoosing} onNew={startNew} />
        <Button variant="secondary" title={t('aud.newSegment')} icon={<Plus size={16} color={colors.primaryText} />} onPress={startNew} style={{ alignSelf: 'flex-start' }} />
        {!segments.isLoading && !segments.data?.length ? (
          <Text variant="caption" tone="muted">
            {t('aud.noSegmentsYet')}
          </Text>
        ) : null}
      </View>
    );
  }

  return (
    <View style={{ gap: 14 }}>
      {mode === 'segment' && creating ? (
        <Row gap={8} style={{ alignItems: 'center' }}>
          <View style={[styles.optIcon, { backgroundColor: colors.primarySoft }]}>
            <Plus size={18} color={colors.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">{t('aud.newSegment')}</Text>
            <Text variant="caption" tone="muted">
              {t('aud.newSegmentHint')}
            </Text>
          </View>
          <Button size="sm" variant="ghost" title={t('common.cancel')} icon={<X size={14} color={colors.primaryText} />} onPress={cancelNew} />
        </Row>
      ) : null}
      {mode === 'segment' && creating ? (
        <Input label={t('segments.name')} value={newName} onChangeText={setNewName} placeholder={t('segments.namePlaceholder')} autoFocus />
      ) : null}
      {mode === 'segment' && !creating ? <SegmentSelect value={seg} onPick={pick} open={choosing} setOpen={setChoosing} onNew={startNew} /> : null}

      <View style={[styles.box, { borderColor: colors.border, borderRadius: radius.lg, backgroundColor: colors.surfaceAlt }]}>
        <Row style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
          <Text variant="bodyStrong">{seg ? t('aud.segConditions', { name: seg.name }) : t('aud.conditions')}</Text>
          {seg && edited ? (
            <Text variant="micro" style={{ color: colors.warning, letterSpacing: 0 }}>
              {t('aud.edited')}
            </Text>
          ) : null}
        </Row>
        {rows.length ? (
          <ConditionRows rows={rows} setRows={setRows} emptyAllowed />
        ) : (
          <View style={{ gap: 8 }}>
            <Text variant="caption" tone="muted">
              {seg ? t('aud.segEmpty') : t('aud.everyone')}
            </Text>
            <Button size="sm" variant="secondary" title={t('filter.addCondition')} style={{ alignSelf: 'flex-start' }} onPress={() => setRows([blankCond()])} />
          </View>
        )}
      </View>

      <Row style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
        <MatchCount count={count} />
        <Row gap={8} style={{ flexWrap: 'wrap' }}>
          {seg && edited ? (
            <>
              <Button size="sm" variant="ghost" title={t('aud.reset')} icon={<RotateCcw size={14} color={colors.primaryText} />} onPress={() => setRows(segRows)} />
              <Button
                size="sm"
                variant="secondary"
                title={t('aud.updateSegment', { name: seg.name })}
                icon={<Save size={14} color={colors.primaryText} />}
                loading={saving === 'update'}
                disabled={incomplete || !complete.length}
                onPress={() => void updateSegment()}
              />
            </>
          ) : null}
          {!follows && complete.length && !naming && !creating ? (
            <Button size="sm" variant="secondary" title={t('segments.saveAs')} icon={<Layers size={14} color={colors.primaryText} />} onPress={() => setNaming(true)} />
          ) : null}
        </Row>
      </Row>
      {seg && edited ? (
        <Text variant="caption" tone="muted">
          {t('aud.editedNote', { name: seg.name })}
        </Text>
      ) : null}
      {creating ? (
        <View style={{ gap: 6 }}>
          <Button
            title={t('aud.saveAndUse')}
            icon={<Save size={16} color={colors.onPrimary} />}
            loading={saving === 'new'}
            disabled={!newName.trim() || incomplete || !complete.length}
            onPress={() => void saveNew()}
          />
          {!newName.trim() || incomplete || !complete.length ? (
            <Text variant="caption" tone="muted" center>
              {!complete.length || incomplete ? t('aud.newNeedsCondition') : t('aud.newNeedsName')}
            </Text>
          ) : null}
        </View>
      ) : null}
      {naming && !creating ? (
        <Row gap={8} style={{ alignItems: 'flex-end' }}>
          <View style={{ flex: 1 }}>
            <Input label={t('segments.name')} value={newName} onChangeText={setNewName} placeholder={t('segments.namePlaceholder')} autoFocus />
          </View>
          <Button size="sm" variant="ghost" title={t('common.cancel')} onPress={() => setNaming(false)} />
          <Button size="sm" title={t('segments.save')} loading={saving === 'new'} disabled={!newName.trim()} onPress={() => void saveNew()} />
        </Row>
      ) : null}
    </View>
  );
}

type Seg = NonNullable<ReturnType<typeof useSegments>['data']>[number];

/** One segment in the list: name, its conditions in words, and how many contacts it matches. */
function SegmentOption({ s, selected, onPress }: { s: Seg; selected: boolean; onPress: () => void }) {
  const { t } = useTranslation();
  const { colors, radius } = useTheme();
  const describe = useDescribeConditions();
  const count = useMatchCount([], true, s.id);
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.opt,
        { borderRadius: radius.md, borderColor: selected ? colors.primary : colors.border, backgroundColor: selected ? colors.primarySoft : pressed ? colors.surfaceAlt : colors.surface },
      ]}
    >
      <View style={[styles.optIcon, { backgroundColor: colors.primarySoft }]}>
        <Layers size={16} color={colors.primaryText} />
      </View>
      <View style={{ flex: 1, gap: 3 }}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {s.name}
        </Text>
        <Text variant="caption" tone="muted" numberOfLines={2}>
          {s.filter?.conditions?.length ? describe(s.filter.conditions) : s.description || t('aud.segEmpty')}
        </Text>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 2 }}>
        <Text variant="bodyStrong" tone="primary">
          {count.n != null ? count.n.toLocaleString() : '…'}
        </Text>
        <Text variant="micro" tone="faint" style={{ letterSpacing: 0 }}>
          {t('aud.contacts')}
        </Text>
      </View>
      {selected ? <Check size={16} color={colors.primaryText} strokeWidth={3} /> : null}
    </Pressable>
  );
}

/** A dropdown-style field for the saved segment, opening a searchable list. */
function SegmentSelect({ value, onPick, open, setOpen, onNew }: { value?: Seg; onPick: (id?: string) => void; open: boolean; setOpen: (v: boolean) => void; onNew?: () => void }) {
  const { t } = useTranslation();
  const { colors, radius } = useTheme();
  const desktop = useDesktop();
  const segments = useSegments();
  const [q, setQ] = useState('');
  const list = (segments.data ?? []).filter((s) => !q.trim() || s.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        style={({ pressed }) => [
          styles.field,
          { borderRadius: radius.lg, borderColor: value ? colors.primary : colors.borderStrong, backgroundColor: pressed ? colors.surfaceAlt : colors.surface },
        ]}
      >
        <View style={[styles.optIcon, { backgroundColor: colors.primarySoft }]}>
          <Layers size={18} color={colors.primary} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="micro" tone="faint">
            {t('aud.segment')}
          </Text>
          <Text variant="bodyStrong" numberOfLines={1} tone={value ? 'default' : 'muted'}>
            {value ? value.name : t('aud.pickSegment', { count: segments.data?.length ?? 0 })}
          </Text>
        </View>
        <ChevronDown size={18} color={colors.textMuted} />
      </Pressable>
      {open ? (
        <Sheet open onClose={() => setOpen(false)} title={t('aud.chooseSegment')} subtitle={t('aud.chooseSegmentHint')} scroll={false} width={desktop ? 640 : undefined}>
          <View style={{ gap: 12, maxHeight: desktop ? 560 : 600 }}>
            {(segments.data?.length ?? 0) > 5 ? (
              <Row gap={8} style={[styles.search, { backgroundColor: colors.surfaceAlt, borderRadius: radius.md }]}>
                <Search size={16} color={colors.textMuted} />
                <TextInput
                  value={q}
                  onChangeText={setQ}
                  placeholder={t('aud.searchSegments')}
                  placeholderTextColor={colors.textFaint}
                  style={{ flex: 1, color: colors.text, fontFamily: fonts.regular, fontSize: 15, paddingVertical: 10 }}
                  autoFocus={desktop}
                />
              </Row>
            ) : null}
            <ScrollView contentContainerStyle={{ gap: 8 }}>
              {onNew ? (
                <Pressable
                  onPress={() => {
                    setOpen(false);
                    onNew();
                  }}
                  style={({ pressed }) => [styles.opt, { borderRadius: radius.md, borderStyle: 'dashed', borderColor: colors.primary, backgroundColor: pressed ? colors.primarySoft : colors.surface }]}
                >
                  <View style={[styles.optIcon, { backgroundColor: colors.primarySoft }]}>
                    <Plus size={16} color={colors.primaryText} />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text variant="bodyStrong" tone="primary">
                      {t('aud.newSegment')}
                    </Text>
                    <Text variant="caption" tone="muted">
                      {t('aud.newSegmentHint')}
                    </Text>
                  </View>
                </Pressable>
              ) : null}
              {list.map((s) => (
                <SegmentOption
                  key={s.id}
                  s={s}
                  selected={value?.id === s.id}
                  onPress={() => {
                    onPick(s.id);
                    setOpen(false);
                  }}
                />
              ))}
              {!segments.isLoading && !list.length ? (
                <Text tone="muted" style={{ padding: 8 }}>
                  {segments.data?.length ? t('camp.noMatch') : t('aud.noSegments')}
                </Text>
              ) : null}
            </ScrollView>
          </View>
        </Sheet>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  field: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, minHeight: 64, borderWidth: 1.5 },
  opt: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderWidth: 1 },
  optIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  search: { paddingHorizontal: 12, alignItems: 'center' },
  seg: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 9, borderWidth: 1.5 },
  box: { padding: 14, gap: 12, borderWidth: StyleSheet.hairlineWidth },
});
