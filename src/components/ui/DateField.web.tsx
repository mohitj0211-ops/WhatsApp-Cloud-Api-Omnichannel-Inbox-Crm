/** Web: the browser's own date input (its calendar on click), value as `YYYY-MM-DD`. */
import { createElement } from 'react';
import { View } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';

export type DateFieldProps = { value: string; onChange: (day: string) => void; placeholder: string; min?: string; max?: string };

export const toDay = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export function DateField({ value, onChange, placeholder, min, max }: DateFieldProps) {
  const { colors } = useTheme();
  return (
    <View style={{ flex: 1 }}>
      {createElement('input', {
        type: 'date',
        value,
        min: min || undefined,
        max: max || undefined,
        'aria-label': placeholder,
        onChange: (e: { target: { value: string } }) => onChange(e.target.value),
        style: {
          width: '100%',
          boxSizing: 'border-box',
          height: 38,
          padding: '0 8px',
          border: `1px solid ${value ? colors.primary : colors.border}`,
          borderRadius: 8,
          background: colors.surface,
          color: colors.text,
          fontSize: 13,
          fontFamily: 'inherit',
        },
      })}
    </View>
  );
}
