/** Small two-way switch used on Contacts, Campaigns and Templates to separate WA Starbuz items from TagMango ones. */
import { Pressable, View } from 'react-native';

import { Text } from '@/components/ui';
import { TM } from './tm';
import { useTheme } from '@/theme/ThemeProvider';

export type Source = 'wa' | 'tm' | 'phone';
export function SourceSwitch({ value, onChange, waLabel = 'WA Starbuz', tmLabel = 'TagMango', phoneLabel, showTm = true }: { value: Source; onChange: (v: Source) => void; waLabel?: string; tmLabel?: string; phoneLabel?: string; showTm?: boolean }) {
  const { colors } = useTheme();
  const item = (v: Source, label: string) => (
    <Pressable key={v} onPress={() => onChange(v)} style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, backgroundColor: value === v ? (v === 'tm' ? TM.orange : colors.primary) : 'transparent' }}>
      <Text weight="700" style={{ fontSize: 13, color: value === v ? '#fff' : colors.textMuted }}>{label}</Text>
    </Pressable>
  );
  return <View style={{ flexDirection: 'row', backgroundColor: colors.surfaceAlt, borderRadius: 12, padding: 3, alignSelf: 'flex-start' }}>{item('wa', waLabel)}{showTm ? item('tm', tmLabel) : null}{phoneLabel ? item('phone', phoneLabel) : null}</View>;
}
