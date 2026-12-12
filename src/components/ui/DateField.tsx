/**
 * A day picker (no time), value as `YYYY-MM-DD` ('' = not set). Android opens the system date
 * dialog; iOS shows an inline calendar. The web build has its own file (the browser's date input).
 */
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Calendar } from 'lucide-react-native';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { Text } from './Text';

export type DateFieldProps = { value: string; onChange: (day: string) => void; placeholder: string; min?: string; max?: string };

const pad = (n: number) => String(n).padStart(2, '0');
export const toDay = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fromDay = (s: string) => (s ? new Date(`${s}T00:00:00`) : new Date());
const label = (s: string) => fromDay(s).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' });

export function DateField({ value, onChange, placeholder, min, max }: DateFieldProps) {
  const { colors, radius } = useTheme();
  const [iosOpen, setIosOpen] = useState(false);
  const minimumDate = min ? fromDay(min) : undefined;
  const maximumDate = max ? fromDay(max) : undefined;
  return (
    <View style={{ gap: 6, flex: 1 }}>
      <Pressable
        onPress={() =>
          Platform.OS === 'android'
            ? DateTimePickerAndroid.open({
                value: fromDay(value),
                mode: 'date',
                minimumDate,
                maximumDate,
                onChange: (e, d) => e.type === 'set' && d && onChange(toDay(d)),
              })
            : setIosOpen((o) => !o)
        }
        style={[styles.btn, { borderRadius: radius.md, borderColor: value ? colors.primary : colors.border, backgroundColor: colors.surface }]}
      >
        <Calendar size={15} color={colors.primary} />
        <Text variant="caption" style={{ color: value ? colors.text : colors.textMuted, fontWeight: '500' }}>
          {value ? label(value) : placeholder}
        </Text>
      </Pressable>
      {Platform.OS === 'ios' && iosOpen ? (
        <DateTimePicker
          value={fromDay(value)}
          mode="date"
          display="inline"
          minimumDate={minimumDate}
          maximumDate={maximumDate}
          onChange={(_, d) => {
            if (d) onChange(toDay(d));
            setIosOpen(false);
          }}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  btn: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, height: 40, borderWidth: 1 },
});
