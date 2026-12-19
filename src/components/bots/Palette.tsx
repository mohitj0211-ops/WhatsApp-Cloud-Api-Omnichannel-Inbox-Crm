/** The left column of the bot editor: Triggers / Actions tabs over the app-first picker. */
import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';
import type { ActionDef, TriggerDef } from './catalog';
import { AppPicker } from './AppPicker';

export function Palette({ tab, onTab, triggerCount, onTrigger, onAction, hint }: { tab: 'triggers' | 'actions'; onTab: (t: 'triggers' | 'actions') => void; triggerCount: number; onTrigger: (d: TriggerDef) => void; onAction: (d: ActionDef) => void; hint: string }) {
  const { colors } = useTheme();
  return (
    <View style={{ flex: 1, gap: 8 }}>
      <View style={[styles.ptabs, { backgroundColor: colors.surfaceAlt }]}>
        {(['triggers', 'actions'] as const).map((k) => (
          <Pressable key={k} onPress={() => onTab(k)} accessibilityRole="tab" accessibilityState={{ selected: tab === k }} style={[styles.ptab, tab === k && { backgroundColor: colors.surface }]}>
            <Text variant="caption" weight="700" tone={tab === k ? 'primary' : 'muted'}>{k === 'triggers' ? `Starts when${triggerCount ? ` (${triggerCount})` : ''}` : 'Steps'}</Text>
          </Pressable>
        ))}
      </View>
      <AppPicker key={tab} kind={tab} hotkey hint={hint} onPick={(i) => ('kind' in i ? onTrigger(i) : onAction(i))} />
    </View>
  );
}

const styles = StyleSheet.create({
  ptabs: { flexDirection: 'row', borderRadius: 10, padding: 3, gap: 3 },
  ptab: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 8, minHeight: 36, borderRadius: 8 },
});
