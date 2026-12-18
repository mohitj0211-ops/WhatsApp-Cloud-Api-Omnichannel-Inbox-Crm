import { useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  blankCond,
  completeEntries,
  ConditionRows,
  entriesToRows,
  MatchCount,
  useFieldDefs,
  useMatchCount,
  type Cond,
} from '@/components/leads/SegmentBuilder';
import { Button, Chip, Input, Row, Sheet, Text } from '@/components/ui';
import { keys, useSegments } from '@/hooks/queries';
import { useDesktop } from '@/hooks/useDesktop';
import { showAlert } from '@/lib/dialog';
import { buildContactFilter, countActiveFilters, type LeadFilter } from '@/lib/filters';
import { describeCrmError } from '@/services/crm/client';
import { canSaveAsSegment, createSegment } from '@/services/crm/segments';
import { useTheme } from '@/theme/ThemeProvider';

type Mode = 'filter' | 'segment';

type Props = {
  open: boolean;
  value: LeadFilter;
  onClose: () => void;
  /** Filter mode: called with the chosen filter. Segment mode: called with the filter after the segment is saved. */
  onApply: (f: LeadFilter) => void;
  title?: string;
  /** `segment` opens straight into "new segment": name + conditions + save. */
  mode?: Mode;
};

export function FilterSheet({ open, ...rest }: Props) {
  if (!open) return null;
  return <FilterForm {...rest} />;
}

function FilterForm({ value, onClose, onApply, title, mode: initialMode = 'filter' }: Omit<Props, 'open'>) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const desktop = useDesktop();
  const qc = useQueryClient();
  const defs = useFieldDefs();
  const [segment, setSegment] = useState<string | undefined>(value.segment);
  // Earlier quick picks (tags, added, dropdowns) open as condition rows, so everything is edited in one place.
  const initial = useMemo(() => {
    const { segment: _s, search: _q, ...rest } = value;
    return countActiveFilters(rest) ? (buildContactFilter(rest).filter.conditions ?? []) : [];
  }, [value]);
  const [rows, setRows] = useState<Cond[]>(() => entriesToRows(initial, defs));
  const [mode, setMode] = useState<Mode>(initialMode);
  const [segName, setSegName] = useState('');
  const [saving, setSaving] = useState(false);
  const segments = useSegments();
  const isSegment = mode === 'segment';

  const conditions = completeEntries(rows, defs);
  const incomplete = conditions.length !== rows.length;
  const draft: LeadFilter = { search: value.search, segment, conditions: conditions.length ? conditions : undefined };
  const count = countActiveFilters({ ...draft, search: undefined });
  const savable = canSaveAsSegment(draft);
  const matches = useMatchCount(conditions, true, segment);

  const reset = () => {
    setSegment(undefined);
    setRows([]);
  };

  const apply = () => {
    if (incomplete) return showAlert(t('segBuilder.incomplete'));
    onApply(draft);
  };

  const saveSegment = async () => {
    if (!segName.trim()) {
      showAlert(t('segments.nameRequired'));
      return;
    }
    if (incomplete) return showAlert(t('segBuilder.incomplete'));
    if (!savable) {
      showAlert(t('segments.needCondition'));
      return;
    }
    setSaving(true);
    try {
      const seg = await createSegment(segName, draft);
      await qc.invalidateQueries({ queryKey: keys.segments });
      // Filter by the new segment from now on; its conditions now live in the segment.
      onApply(initialMode === 'segment' ? draft : { search: draft.search, segment: seg.id });
    } catch (err) {
      showAlert(t('segments.couldNotSave'), describeCrmError(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      width={desktop ? 900 : undefined}
      title={isSegment ? t('segments.new') : (title ?? t('filter.title'))}
      subtitle={isSegment ? t('segments.newHint') : count ? t('filter.active', { count }) : t('filter.everything')}
      footer={
        isSegment ? (
          <Row gap={10}>
            <Button title={t('common.cancel')} variant="ghost" onPress={initialMode === 'segment' ? onClose : () => setMode('filter')} />
            <Button
              title={t('segments.save')}
              full
              style={{ flex: 1 }}
              loading={saving}
              disabled={!segName.trim() || !savable}
              onPress={() => void saveSegment()}
            />
          </Row>
        ) : (
          <View style={{ gap: 10 }}>
            <Row style={{ justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <MatchCount count={matches} />
              {savable ? (
                <Pressable onPress={() => setMode('segment')} hitSlop={6}>
                  <Text variant="bodyStrong" style={{ color: colors.primaryText }}>
                    {t('segments.saveAs')}
                  </Text>
                </Pressable>
              ) : null}
            </Row>
            <Row gap={10}>
              <Button title={t('filter.clear')} variant="ghost" onPress={reset} />
              <Button title={count ? t('filter.apply', { count }) : t('filter.showAll')} full style={{ flex: 1 }} onPress={apply} />
            </Row>
          </View>
        )
      }
    >
      {isSegment ? (
        <Input
          label={t('segments.name')}
          placeholder={t('segments.namePlaceholder')}
          value={segName}
          onChangeText={setSegName}
          autoFocus
          autoCapitalize="words"
        />
      ) : null}
      {!isSegment && segments.data?.length ? (
        <Group label={t('filter.segments')}>
          {segments.data.map((s) => (
            <Chip key={s.id} label={s.name} selected={segment === s.id} onPress={() => setSegment(segment === s.id ? undefined : s.id)} tone="accent" />
          ))}
        </Group>
      ) : null}
      {
        <View style={{ gap: 10 }}>
          <Text variant="caption" tone="muted">
            {t('filter.conditions')}
          </Text>
          {rows.length ? (
            <ConditionRows rows={rows} setRows={setRows} emptyAllowed />
          ) : (
            <Button size="sm" variant="secondary" title={t('filter.addCondition')} style={{ alignSelf: 'flex-start' }} onPress={() => setRows([blankCond()])} />
          )}
        </View>
      }
    </Sheet>
  );
}

function Group({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <Text variant="caption" tone="muted">
        {label}
      </Text>
      <Row gap={6} style={styles.wrap}>
        {children}
      </Row>
    </View>
  );
}

const styles = StyleSheet.create({ wrap: { flexWrap: 'wrap' } });
