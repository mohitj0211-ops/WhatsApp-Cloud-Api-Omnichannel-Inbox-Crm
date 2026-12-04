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
import { useQueryClient } from '@tanstack/react-query';
import { Layers, RotateCcw, Save, Users } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { blankCond, completeEntries, ConditionRows, entriesToRows, MatchCount, useFieldDefs, useMatchCount, type Cond } from '@/components/leads/SegmentBuilder';
import { Button, Input, Row, Text } from '@/components/ui';
import { keys, useSegments } from '@/hooks/queries';
import { showAlert } from '@/lib/dialog';
import { buildContactFilter, countActiveFilters, type LeadFilter } from '@/lib/filters';
import { crm, describeCrmError } from '@/services/crm/client';
import { useTheme } from '@/theme/ThemeProvider';

const FILTER_TAG = 'filter' as const;

/** Conditions only, comparable regardless of row keys. */
const sig = (rows: Cond[], defs: ReturnType<typeof useFieldDefs>) => JSON.stringify(completeEntries(rows, defs));

export function ContactsAudience({ value, onChange }: { value: LeadFilter; onChange: (f: LeadFilter) => void }) {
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
      setNewName('');
      setSegId(s.id);
      setLoadedFor(s.id);
      showAlert(t('segments.saved'), undefined, 'success');
    } catch (e) {
      showAlert(t('segBuilder.saveFailed'), describeCrmError(e));
    } finally {
      setSaving(null);
    }
  };

  const chip = (id: string | undefined, label: string, icon: React.ReactNode) => {
    const on = segId === id;
    return (
      <Pressable
        key={id ?? 'all'}
        onPress={() => pick(id)}
        accessibilityRole="radio"
        accessibilityState={{ checked: on }}
        style={[styles.seg, { borderRadius: radius.pill, borderColor: on ? colors.primary : colors.border, backgroundColor: on ? colors.primarySoft : colors.surface }]}
      >
        {icon}
        <Text variant="bodyStrong" style={{ color: on ? colors.primary : colors.text }} numberOfLines={1}>
          {label}
        </Text>
      </Pressable>
    );
  };

  return (
    <View style={{ gap: 14 }}>
      <View style={{ gap: 8 }}>
        <Text variant="caption" tone="muted">
          {t('aud.startFrom')}
        </Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 2 }}>
          {chip(undefined, t('aud.allContacts'), <Users size={15} color={!segId ? colors.primary : colors.textMuted} />)}
          {(segments.data ?? []).map((s) => chip(s.id, s.name, <Layers size={15} color={segId === s.id ? colors.primary : colors.textMuted} />))}
        </ScrollView>
      </View>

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
              <Button size="sm" variant="ghost" title={t('aud.reset')} icon={<RotateCcw size={14} color={colors.primary} />} onPress={() => setRows(segRows)} />
              <Button
                size="sm"
                variant="secondary"
                title={t('aud.updateSegment', { name: seg.name })}
                icon={<Save size={14} color={colors.primary} />}
                loading={saving === 'update'}
                disabled={incomplete || !complete.length}
                onPress={() => void updateSegment()}
              />
            </>
          ) : null}
          {!follows && complete.length && !naming ? (
            <Button size="sm" variant="secondary" title={t('segments.saveAs')} icon={<Layers size={14} color={colors.primary} />} onPress={() => setNaming(true)} />
          ) : null}
        </Row>
      </Row>
      {seg && edited ? (
        <Text variant="caption" tone="muted">
          {t('aud.editedNote', { name: seg.name })}
        </Text>
      ) : null}
      {naming ? (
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

const styles = StyleSheet.create({
  seg: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, paddingVertical: 9, borderWidth: 1.5 },
  box: { padding: 14, gap: 12, borderWidth: StyleSheet.hairlineWidth },
});
