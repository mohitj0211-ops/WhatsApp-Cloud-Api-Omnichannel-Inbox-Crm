/** Pop-up used from a "+" dot: pick a new step type (it is created already connected) or an existing step. */
import { Search, X } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Text } from '@/components/ui';
import { STEP_META } from '@/lib/botFlow';
import type { Flow } from '@/services/bots';
import type { ActionDef } from './catalog';
import { AppPicker } from './AppPicker';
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
            <Pressable onPress={onClose} hitSlop={8} accessibilityRole="button" accessibilityLabel="Close"><X size={20} color={colors.textMuted} /></Pressable>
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
              <View style={{ gap: 6, height: 380 }}>
                <AppPicker kind="actions" autoFocus onPick={(i) => { if (!i.soon && 'key' in i) { onNew(i); onClose(); } }} />
              </View>
            ) : null}
            {onExisting && Object.keys(flow.steps).length > 1 ? (
              <View style={{ gap: 6 }}>
                <Text variant="caption" weight="700" tone="muted">Or connect to an existing step</Text>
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
  action: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 10, padding: 10 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 10, paddingHorizontal: 10 },
});
