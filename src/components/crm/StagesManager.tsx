/**
 * Manage the Form CRM pipeline stages — add, rename, recolour, reorder and delete. Shares the
 * stages state with the Contacts tab (passed in) so changes reflect everywhere at once.
 */
import { ChevronDown, ChevronUp, Plus, RotateCcw, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';

import { Sheet, Text } from '@/components/ui';
import { STAGE_PALETTE, type StagesApi } from '@/services/crm/stages';
import { useTheme } from '@/theme/ThemeProvider';

type Api = StagesApi;

export function StagesManager({ api, open, onClose }: { api: Api; open: boolean; onClose: () => void }) {
  const { colors, radius } = useTheme();
  const { stages, addStage, updateStage, removeStage, moveStage, reset } = api;
  const [newLabel, setNewLabel] = useState('');
  const [newColor, setNewColor] = useState(STAGE_PALETTE[0]);
  const [pickerFor, setPickerFor] = useState<string | null>(null);

  const add = () => { const l = newLabel.trim(); if (!l) return; addStage(l, newColor); setNewLabel(''); setNewColor(STAGE_PALETTE[(stages.length + 1) % STAGE_PALETTE.length]); };

  return (
    <Sheet open={open} onClose={onClose} width={560} scroll>
      <Text variant="h1">Pipeline stages</Text>
      <Text variant="caption" tone="muted" style={{ marginTop: 4 }}>The stages contacts move through. Rename, recolour, reorder or remove them — changes apply across the CRM.</Text>

      <View style={{ marginTop: 18, gap: 8 }}>
        {stages.map((s, i) => (
          <View key={s.key} style={{ gap: 8, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: 10, backgroundColor: colors.surface }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Pressable onPress={() => setPickerFor(pickerFor === s.key ? null : s.key)} style={{ width: 26, height: 26, borderRadius: 8, backgroundColor: s.color, borderWidth: 1, borderColor: colors.border }} accessibilityLabel="Change colour" />
              <TextInput
                value={s.label}
                onChangeText={(label) => updateStage(s.key, { label })}
                placeholder="Stage name"
                placeholderTextColor={colors.textFaint}
                style={{ flex: 1, color: colors.text, fontSize: 14, paddingVertical: 6 }}
              />
              <Pressable onPress={() => moveStage(s.key, -1)} disabled={i === 0} hitSlop={6} style={{ opacity: i === 0 ? 0.3 : 1, padding: 4 }}><ChevronUp size={18} color={colors.textMuted} /></Pressable>
              <Pressable onPress={() => moveStage(s.key, 1)} disabled={i === stages.length - 1} hitSlop={6} style={{ opacity: i === stages.length - 1 ? 0.3 : 1, padding: 4 }}><ChevronDown size={18} color={colors.textMuted} /></Pressable>
              <Pressable onPress={() => removeStage(s.key)} disabled={stages.length <= 1} hitSlop={6} style={{ opacity: stages.length <= 1 ? 0.3 : 1, padding: 4 }}><Trash2 size={16} color={colors.danger} /></Pressable>
            </View>
            {pickerFor === s.key ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, paddingLeft: 2 }}>
                {STAGE_PALETTE.map((c) => (
                  <Pressable key={c} onPress={() => { updateStage(s.key, { color: c }); setPickerFor(null); }} style={{ width: 24, height: 24, borderRadius: 999, backgroundColor: c, borderWidth: s.color === c ? 3 : 1, borderColor: s.color === c ? colors.text : colors.border }} />
                ))}
              </View>
            ) : null}
          </View>
        ))}
      </View>

      {/* Add a stage */}
      <View style={{ marginTop: 14, flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: 10, backgroundColor: colors.surfaceAlt }}>
        <Pressable onPress={() => setNewColor(STAGE_PALETTE[(STAGE_PALETTE.indexOf(newColor) + 1) % STAGE_PALETTE.length])} style={{ width: 26, height: 26, borderRadius: 8, backgroundColor: newColor, borderWidth: 1, borderColor: colors.border }} accessibilityLabel="Cycle colour" />
        <TextInput value={newLabel} onChangeText={setNewLabel} onSubmitEditing={add} placeholder="Add a stage, e.g. Proposal sent" placeholderTextColor={colors.textFaint} style={{ flex: 1, color: colors.text, fontSize: 14, paddingVertical: 6 }} returnKeyType="done" />
        <Pressable onPress={add} disabled={!newLabel.trim()} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 8, paddingHorizontal: 12, borderRadius: radius.md, backgroundColor: newLabel.trim() ? colors.primary : colors.border, opacity: pressed ? 0.9 : 1 }]}>
          <Plus size={15} color={newLabel.trim() ? colors.onPrimary : colors.textMuted} /><Text variant="caption" weight="700" style={{ color: newLabel.trim() ? colors.onPrimary : colors.textMuted }}>Add</Text>
        </Pressable>
      </View>

      <Pressable onPress={reset} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 16, alignSelf: 'flex-start' }}>
        <RotateCcw size={13} color={colors.textMuted} /><Text variant="caption" tone="muted" weight="600">Reset to default stages</Text>
      </Pressable>
      <View style={{ height: 8 }} />
    </Sheet>
  );
}
