/** Contact tags: create with a colour, see who has each, delete. Segments have their own page. */
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { Check, ChevronRight, Plus, Trash2 } from 'lucide-react-native';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { iconButton } from '@/lib/a11y';
import { confirmAction, showAlert } from '@/lib/dialog';
import { Button, Card, EmptyState, Input, Row, Screen, SearchField, Text } from '@/components/ui';
import { ListSkeleton } from '@/components/leads/ListSkeleton';
import { toast } from '@/lib/toast';
import { keys, useTags } from '@/hooks/queries';
import { crm, describeCrmError } from '@/services/crm/client';
import { useTheme } from '@/theme/ThemeProvider';
import { useCan } from '@/stores/auth';
import { P } from '@/lib/permissions';

/** Dark tick on light swatches (amber, sky), white on the rest, so the chosen colour always shows. */
const tickOn = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  const l = (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255;
  return l > 0.6 ? '#1F1400' : '#fff';
};
const PALETTE = ['#2A2283', '#16A34A', '#F59E0B', '#EF4444', '#7C3AED', '#0D9488', '#DB2777', '#0EA5E9'];

export default function TagsScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const qc = useQueryClient();
  const tags = useTags();
  const [name, setName] = useState('');
  const [color, setColor] = useState(PALETTE[0]);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  // What the role allows (owners: everything); everyone can see the lists.
  const can = {
    tagCreate: useCan(P.tags.create),
    tagDelete: useCan(P.tags.delete),
  };

  const create = async () => {
    if (!name.trim()) return;
    setBusy(true);
    try {
      await crm().contactTags.create({ name: name.trim(), color });
      setName('');
      toast(t('tagsPage.created', { name: name.trim(), defaultValue: 'Tag "{{name}}" created' }));
      void qc.invalidateQueries({ queryKey: keys.tags });
    } catch (err) {
      showAlert(t('tagsPage.createFailed', { defaultValue: 'Could not create tag' }), describeCrmError(err));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string, label: string) => {
    const ok = await confirmAction({
      title: `Delete “${label}”?`,
      message: 'Contacts lose this tag. This cannot be undone.',
      confirmText: t('common.delete'),
      cancelText: t('common.cancel'),
      destructive: true,
    });
    if (!ok) return;
    await crm()
      .contactTags.delete(id)
      .catch((e: unknown) => showAlert('Could not delete tag', describeCrmError(e)));
    void qc.invalidateQueries({ queryKey: keys.tags });
  };

  const all = tags.data ?? [];
  const q = query.trim().toLowerCase();
  const shown = q ? all.filter((tg) => tg.name.toLowerCase().includes(q)) : all;
  const preview = name.trim() || t('tagsPage.previewName', { defaultValue: 'New tag' });

  return (
    <Screen title={t('nav.tags')} subtitle={t('tagsPage.sub')} hero back={false} scroll maxWidth={900} onRefresh={() => tags.refetch()}>
      <View style={{ gap: 16, marginTop: 8 }}>
        {can.tagCreate ? (
          <Card style={{ gap: 12 }}>
            <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
              <Text variant="h3">{t('tagsPage.newTag', { defaultValue: 'New tag' })}</Text>
              {/* How the tag will look on a contact. */}
              <TagPill name={preview} color={color} />
            </Row>
            <Input
              placeholder={t('tagsPage.placeholder', { defaultValue: 'e.g. VIP, Webinar May, Do not call' })}
              value={name}
              onChangeText={setName}
              autoCapitalize="words"
              onSubmitEditing={() => void create()}
            />
            <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }} accessibilityRole="radiogroup">
              {PALETTE.map((c) => {
                const on = color === c;
                return (
                  <Pressable
                    key={c}
                    onPress={() => setColor(c)}
                    {...iconButton(t('tagsPage.colour', { defaultValue: 'Colour' }))}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    hitSlop={4}
                    style={[styles.swatchRing, { borderColor: on ? c : 'transparent' }]}
                  >
                    <View style={[styles.swatch, { backgroundColor: c }]}>{on ? <Check size={14} color={tickOn(c)} strokeWidth={3} /> : null}</View>
                  </Pressable>
                );
              })}
            </View>
            <Button
              title={t('tagsPage.create', { defaultValue: 'Create tag' })}
              icon={<Plus size={16} color={colors.onPrimary} />}
              onPress={() => void create()}
              loading={busy}
              disabled={!name.trim()}
            />
          </Card>
        ) : null}

        <View style={{ gap: 8 }}>
          <Row style={{ paddingHorizontal: 4, alignItems: 'baseline' }}>
            <Text variant="caption" weight="600" tone="muted" style={{ flex: 1 }}>
              {t('tagsPage.yourTags', { defaultValue: 'Your tags' })}
            </Text>
            {all.length ? (
              <Text variant="caption" tone="faint" style={{ fontVariant: ['tabular-nums'] }}>
                {all.length}
              </Text>
            ) : null}
          </Row>
          {all.length > 10 ? <SearchField value={query} onChangeText={setQuery} placeholder={t('tagsPage.find', { defaultValue: 'Find a tag' })} /> : null}
          {tags.isLoading ? <ListSkeleton rows={4} label="Loading tags" /> : null}
          {tags.isError && !all.length ? (
            <EmptyState
              title={t('tagsPage.loadFailed', { defaultValue: 'Tags could not be loaded' })}
              body={describeCrmError(tags.error)}
              action={t('common.retry')}
              onAction={() => void tags.refetch()}
            />
          ) : null}
          {tags.data && !all.length ? (
            <Card>
              <Text tone="muted">
                {can.tagCreate
                  ? t('tagsPage.emptyCreate', { defaultValue: 'No tags yet. Create one above, then add it to contacts from their page or the inbox.' })
                  : t('tagsPage.empty', { defaultValue: 'No tags yet.' })}
              </Text>
            </Card>
          ) : null}
          {q && !shown.length ? (
            <Text tone="muted" style={{ paddingHorizontal: 4 }}>
              {t('tagsPage.noMatch', { query, defaultValue: 'No tag called "{{query}}".' })}
            </Text>
          ) : null}
          {shown.length ? (
            <Card padded={false}>
              {shown.map((tg, i) => (
                <Row key={tg.id} gap={4} style={[styles.row, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }]}>
                  <Pressable
                    style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
                      styles.open,
                      { backgroundColor: pressed || hovered ? colors.surfaceAlt : 'transparent' },
                    ]}
                    onPress={() => router.push({ pathname: '/(app)/(tabs)/contacts', params: { tag: tg.id } })}
                    accessibilityRole="button"
                    accessibilityLabel={t('tagsPage.showContacts', { name: tg.name, defaultValue: 'Show contacts tagged {{name}}' })}
                  >
                    <TagPill name={tg.name} color={tg.color || colors.textFaint} />
                    <View style={{ flex: 1 }} />
                    <Text variant="caption" tone="muted">
                      {t('tagsPage.contacts', { defaultValue: 'Contacts' })}
                    </Text>
                    <ChevronRight size={16} color={colors.textFaint} />
                  </Pressable>
                  {can.tagDelete ? (
                    <Pressable
                      onPress={() => void remove(tg.id, tg.name)}
                      hitSlop={6}
                      {...iconButton(t('tagsPage.delete', { name: tg.name, defaultValue: 'Delete {{name}}' }))}
                      style={({ hovered }: { pressed: boolean; hovered?: boolean }) => [styles.del, { backgroundColor: hovered ? colors.dangerSoft : 'transparent' }]}
                    >
                      <Trash2 size={16} color={colors.textMuted} />
                    </Pressable>
                  ) : null}
                </Row>
              ))}
            </Card>
          ) : null}
        </View>
      </View>
    </Screen>
  );
}

/** A tag as it looks on a contact: its colour as a dot on a soft tint of the same colour. */
function TagPill({ name, color }: { name: string; color: string }) {
  const { colors } = useTheme();
  const hex = /^#[0-9a-f]{6}$/i.test(color);
  return (
    <View style={[styles.pill, { backgroundColor: hex ? `${color}1F` : colors.surfaceAlt }]}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text style={{ fontSize: 13, fontWeight: '600', color: colors.text }} numberOfLines={1}>
        {name}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  swatchRing: { width: 36, height: 36, borderRadius: 18, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  swatch: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  row: { paddingHorizontal: 6, paddingVertical: 4, alignItems: 'center' },
  open: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingVertical: 10, borderRadius: 10, minHeight: 48 },
  del: { width: 40, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, maxWidth: 260 },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
