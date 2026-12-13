/** Pop-up used from a "+" dot: pick a new step type (it is created already connected) or an existing step. */
import { Lock, Search, X } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Text } from '@/components/ui';
import { STEP_META } from '@/lib/botFlow';
import type { Flow } from '@/services/bots';
import { ACTION_GROUPS, type ActionDef } from './catalog';
import { useTheme } from '@/theme/ThemeProvider';
import { STEP_ICON } from './Canvas';

export type PickerAction = { label: string; danger?: boolean; icon?: ReactNode; onPress: () => void };

export function StepPicker({
  open,
  title,
  sub,
  flow,
  exclude,
  actions,
  onNew,
  onExisting,
  onClose,
}: {
  open: boolean;
  title: string;
  sub?: string;
  flow: Flow;
  exclude?: string;
  actions?: PickerAction[];
  onNew?: (d: ActionDef) => void;
  onExisting?: (id: string) => void;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const [q, setQ] = useState('');
  const others = Object.values(flow.steps).filter((s) => s.id !== exclude && (s.name ?? STEP_META[s.type].label).toLowerCase().includes(q.toLowerCase()));
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={[styles.overlay, { backgroundColor: colors.overlay }]} onPress={onClose}>
        <Pressable style={[styles.box, { backgroundColor: colors.background, borderColor: colors.border }]} onPress={() => {}}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
            <View style={{ flex: 1 }}>
              <Text variant="h3">{title}</Text>
              {sub ? <Text variant="caption" tone="muted">{sub}</Text> : null}
            </View>
            <Pressable onPress={onClose} hitSlop={8}><X size={20} color={colors.textMuted} /></Pressable>
          </View>
          <ScrollView style={{ maxHeight: 520 }} contentContainerStyle={{ gap: 14 }}>
            {actions?.length ? (
              <View style={{ gap: 6 }}>
                {actions.map((a) => (
                  <Pressable key={a.label} onPress={() => { a.onPress(); onClose(); }} style={[styles.action, { borderColor: colors.border, backgroundColor: colors.surface }]}>
                    {a.icon}
                    <Text variant="bodyStrong" tone={a.danger ? 'danger' : 'default'}>{a.label}</Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            {onNew ? (
              <View style={{ gap: 10 }}>
                {ACTION_GROUPS.map((g) => (
                  <View key={g.title} style={{ gap: 6 }}>
                    <Text variant="micro" weight="700" tone="muted">{g.title.toUpperCase()}</Text>
                    <View style={styles.grid}>
                      {g.items.map((d) => (
                        <Pressable key={d.key} disabled={d.soon} onPress={() => { onNew(d); onClose(); }} style={[styles.tile, { borderColor: colors.border, backgroundColor: colors.surface, opacity: d.soon ? 0.5 : 1 }]}>
                          <View style={[styles.icon, { backgroundColor: d.color + '1A' }]}><d.Icon size={16} color={d.color} /></View>
                          <View style={{ flex: 1 }}>
                            <Text variant="caption" weight="700">{d.label}</Text>
                            <Text variant="micro" tone="muted" numberOfLines={1}>{d.soon ? 'Coming next' : d.hint}</Text>
                          </View>
                          {d.soon ? <Lock size={12} color={colors.textFaint} /> : null}
                        </Pressable>
                      ))}
                    </View>
                  </View>
                ))}
              </View>
            ) : null}
            {onExisting && Object.keys(flow.steps).length > 1 ? (
              <View style={{ gap: 6 }}>
                <Text variant="caption" weight="700" tone="muted">OR CONNECT TO AN EXISTING STEP</Text>
                <View style={[styles.search, { borderColor: colors.border, backgroundColor: colors.surface }]}>
                  <Search size={15} color={colors.textMuted} />
                  <TextInput value={q} onChangeText={setQ} placeholder="Search steps" placeholderTextColor={colors.textFaint} style={{ flex: 1, color: colors.text, paddingVertical: 8, fontSize: 14 }} />
                </View>
                {others.map((s) => {
                  const Icon = STEP_ICON[s.type];
                  return (
                    <Pressable key={s.id} onPress={() => { onExisting(s.id); onClose(); }} style={[styles.action, { borderColor: colors.border, backgroundColor: colors.surface }]}>
                      <Icon size={15} color={STEP_META[s.type].color} />
                      <Text variant="caption" weight="600" style={{ flex: 1 }}>{s.name || STEP_META[s.type].label}</Text>
                    </Pressable>
                  );
                })}
              </View>
            ) : null}
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16 },
  box: { width: '100%', maxWidth: 560, borderRadius: 18, borderWidth: 1, padding: 18, gap: 14 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tile: { flexGrow: 1, flexBasis: 200, flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 12, padding: 10 },
  icon: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  action: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 10, padding: 10 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 10, paddingHorizontal: 10 },
});
