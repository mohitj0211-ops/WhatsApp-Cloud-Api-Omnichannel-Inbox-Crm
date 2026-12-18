/** Contact tags: create with a colour, see who has each, delete. Segments have their own page. */
import { useTranslation } from 'react-i18next';
import { useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Plus, Trash2 } from 'lucide-react-native';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { confirmAction, showAlert } from '@/lib/dialog';
import { Button, Card, Divider, Input, Row, Screen, Text } from '@/components/ui';
import { keys, useTags } from '@/hooks/queries';
import { crm, describeCrmError } from '@/services/crm/client';
import { useTheme } from '@/theme/ThemeProvider';
import { useCan } from '@/stores/auth';
import { P } from '@/lib/permissions';

const PALETTE = ['#2A2283', '#16A34A', '#F59E0B', '#EF4444', '#7C3AED', '#0D9488', '#DB2777', '#0EA5E9'];

export default function TagsScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const qc = useQueryClient();
  const tags = useTags();
  const [name, setName] = useState('');
  const [color, setColor] = useState(PALETTE[0]);
  const [busy, setBusy] = useState(false);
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
      void qc.invalidateQueries({ queryKey: keys.tags });
    } catch (err) {
      showAlert('Could not create tag', describeCrmError(err));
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

  return (
    <Screen title={t('nav.tags')} subtitle={t('tagsPage.sub')} hero back={false} scroll maxWidth={900} onRefresh={() => tags.refetch()}>
      <View style={{ gap: 14, marginTop: 8 }}>
        {can.tagCreate ? (
          <Card style={{ gap: 10 }}>
            <Text variant="h3">New tag</Text>
            <Input
              placeholder="e.g. VIP, Webinar May, Do not call"
              value={name}
              onChangeText={setName}
              autoCapitalize="words"
              onSubmitEditing={() => void create()}
            />
            <Row gap={8}>
              {PALETTE.map((c) => (
                <Pressable
                  key={c}
                  onPress={() => setColor(c)}
                  style={[
                    styles.swatch,
                    {
                      backgroundColor: c,
                      borderWidth: color === c ? 3 : 0,
                      borderColor: colors.text,
                    },
                  ]}
                />
              ))}
            </Row>
            <Button
              title="Create tag"
              icon={<Plus size={16} color={colors.onPrimary} />}
              onPress={() => void create()}
              loading={busy}
              disabled={!name.trim()}
            />
          </Card>
        ) : null}

        <Card padded={false}>
          {(tags.data ?? []).map((t, i) => (
            <View key={t.id}>
              <Row gap={12} style={styles.row}>
                <Pressable
                  style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 }}
                  onPress={() => router.push({ pathname: '/(app)/(tabs)/contacts', params: { tag: t.id } })}
                  accessibilityRole="button"
                  accessibilityLabel={t.name}
                >
                  <View style={[styles.swatchSm, { backgroundColor: t.color || colors.textFaint }]} />
                  <Text variant="bodyStrong" style={{ flex: 1 }}>
                    {t.name}
                  </Text>
                  <ChevronRight size={16} color={colors.textFaint} />
                </Pressable>
                {can.tagDelete ? (
                  <Pressable onPress={() => void remove(t.id, t.name)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Delete ${t.name}`}>
                    <Trash2 size={16} color={colors.danger} />
                  </Pressable>
                ) : null}
              </Row>
              {i < (tags.data?.length ?? 0) - 1 ? <Divider inset={40} /> : null}
            </View>
          ))}
          {!tags.data?.length ? (
            <Text tone="muted" style={{ padding: 14 }}>
              No tags yet.
            </Text>
          ) : null}
        </Card>

      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  swatch: { width: 28, height: 28, borderRadius: 14 },
  swatchSm: { width: 14, height: 14, borderRadius: 7 },
  row: { padding: 12 },
});
