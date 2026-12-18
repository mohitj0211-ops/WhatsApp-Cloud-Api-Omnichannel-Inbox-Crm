/**
 * Saved segments: each with its conditions in words and how many contacts it
 * matches right now, and one tap to see them, send them a campaign, edit or
 * delete. New segments are built with the same condition builder as Contacts.
 */
import type { Segment } from '@ab-ecosystem/cpaas';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Layers, Megaphone, Pencil, Plus, Trash2, Users } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { iconButton } from '@/lib/a11y';
import { MatchCount, SegmentBuilder, useDescribeConditions, useMatchCount } from '@/components/leads/SegmentBuilder';
import { Button, Card, EmptyState, Loading, Row, Screen, SearchField, Text } from '@/components/ui';
import { ListSkeleton } from '@/components/leads/ListSkeleton';
import { keys, useSegments } from '@/hooks/queries';
import { useDesktop } from '@/hooks/useDesktop';
import { confirmAction, showAlert } from '@/lib/dialog';
import { P } from '@/lib/permissions';
import { describeCrmError } from '@/services/crm/client';
import { deleteSegment } from '@/services/crm/segments';
import { useCan } from '@/stores/auth';
import { useTheme } from '@/theme/ThemeProvider';

function SegmentCard({ s, onEdit, onDelete, canEdit, canDelete, canCampaign }: { s: Segment; onEdit: () => void; onDelete: () => void; canEdit: boolean; canDelete: boolean; canCampaign: boolean }) {
  const { t } = useTranslation();
  const { colors, radius } = useTheme();
  const describe = useDescribeConditions();
  const count = useMatchCount([], true, s.id);
  const words = describe(s.filter?.conditions ?? []);
  return (
    <Card style={{ gap: 10 }}>
      <Row gap={12} style={{ alignItems: 'flex-start' }}>
        <View style={[styles.icon, { backgroundColor: colors.primarySoft, borderRadius: radius.md }]}>
          <Layers size={18} color={colors.primary} />
        </View>
        <View style={{ flex: 1, gap: 3, minWidth: 0 }}>
          <Text variant="bodyStrong" numberOfLines={1}>
            {s.name}
          </Text>
          {s.description ? (
            <Text variant="caption" tone="muted" numberOfLines={2}>
              {s.description}
            </Text>
          ) : null}
          <Text variant="caption" numberOfLines={3}>
            {words || t('segments.conditions', { count: s.filter?.conditions?.length ?? 0 })}
          </Text>
        </View>
        <MatchCount count={count} />
      </Row>
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        <Button
          size="sm"
          variant="secondary"
          title={t('segPage.viewContacts')}
          icon={<Users size={15} color={colors.primary} />}
          onPress={() => router.push({ pathname: '/(app)/(tabs)/contacts', params: { segment: s.id } })}
        />
        {canCampaign ? (
          <Button
            size="sm"
            variant="secondary"
            title={t('segPage.sendCampaign')}
            icon={<Megaphone size={15} color={colors.primary} />}
            onPress={() => router.push({ pathname: '/(app)/campaigns/new', params: { filter: JSON.stringify({ segment: s.id }) } })}
          />
        ) : null}
        {canEdit ? <Button size="sm" variant="ghost" title={t('common.edit')} icon={<Pencil size={15} color={colors.primary} />} onPress={onEdit} /> : null}
        {canDelete ? (
          <Pressable onPress={onDelete} hitSlop={8} style={{ marginStart: 'auto', padding: 6 }} {...iconButton(t('common.delete'))}>
            <Trash2 size={16} color={colors.danger} />
          </Pressable>
        ) : null}
      </Row>
    </Card>
  );
}

export default function SegmentsScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const qc = useQueryClient();
  const desktop = useDesktop();
  const segments = useSegments();
  const can = { create: useCan(P.segments.create), del: useCan(P.segments.delete), campaign: useCan(P.campaigns.create) };
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Segment | null>(null);
  const [search, setSearch] = useState('');
  const term = search.trim().toLowerCase();
  const list = (segments.data ?? []).filter((s) => !term || s.name.toLowerCase().includes(term) || (s.description ?? '').toLowerCase().includes(term));

  const remove = async (s: Segment) => {
    const ok = await confirmAction({
      title: t('segments.deleteTitle', { name: s.name }),
      message: t('segments.deleteBody'),
      confirmText: t('common.delete'),
      cancelText: t('common.cancel'),
      destructive: true,
    });
    if (!ok) return;
    await deleteSegment(s.id).catch((e: unknown) => showAlert(t('common.errorTitle'), describeCrmError(e)));
    void qc.invalidateQueries({ queryKey: keys.segments });
  };

  return (
    <Screen
      title={t('nav.segments')}
      subtitle={t('segPage.sub')}
      hero
      back={false}
      scroll
      maxWidth={1100}
      onRefresh={() => segments.refetch()}
      action={can.create ? { label: t('segments.new'), icon: <Plus size={18} color={colors.onPrimary} />, onPress: () => setCreating(true) } : undefined}
    >
      <View style={{ gap: 12, marginTop: 8 }}>
        {(segments.data?.length ?? 0) > 6 ? <SearchField value={search} onChangeText={setSearch} placeholder={t('segPage.search')} /> : null}
        {segments.isLoading ? <ListSkeleton label="Loading segments" /> : null}
        {segments.isError ? (
          <EmptyState title={t('segPage.loadFailed', { defaultValue: 'Segments could not be loaded' })} body={describeCrmError(segments.error)} action={t('common.retry')} onAction={() => void segments.refetch()} />
        ) : null}
        {segments.data && !segments.data.length ? (
          <EmptyState
            icon={<Layers size={26} color={colors.primaryText} />}
            title={t('segments.empty')}
            body={t('segPage.emptyBody')}
            action={can.create ? t('segments.new') : undefined}
            onAction={can.create ? () => setCreating(true) : undefined}
          />
        ) : null}
        <View style={desktop ? styles.grid : { gap: 12 }}>
          {list.map((s) => (
            <View key={s.id} style={desktop ? styles.cell : undefined}>
              <SegmentCard s={s} canEdit={can.create} canDelete={can.del} canCampaign={can.campaign} onEdit={() => setEditing(s)} onDelete={() => void remove(s)} />
            </View>
          ))}
        </View>
      </View>
      {creating ? <SegmentBuilder open onClose={() => setCreating(false)} /> : null}
      {editing ? <SegmentBuilder key={editing.id} open segment={editing} onClose={() => setEditing(null)} /> : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  icon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  cell: { flexBasis: 420, flexGrow: 1, maxWidth: '100%' },
});
