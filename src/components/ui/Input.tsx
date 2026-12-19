import { useState, type ReactNode } from 'react';
import { Platform, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';
import { Text } from './Text';
import { useScriptScale } from '@/i18n/readable';

export type InputProps = TextInputProps & {
  label?: string;
  hint?: string;
  error?: string;
  left?: ReactNode;
  right?: ReactNode;
};

/** Filled input with a focus ring. */
export function Input({ label, hint, error, left, right, style, onFocus, onBlur, ...rest }: InputProps) {
  const { colors, radius } = useTheme();
  const scriptScale = useScriptScale();
  const [focused, setFocused] = useState(false);
  const border = error ? colors.danger : focused ? colors.primary : colors.border;
  return (
    <View style={styles.wrap}>
      {label ? (
        <Text variant="caption" style={[styles.label, { color: colors.textMuted }]}>
          {label}
        </Text>
      ) : null}
      <View
        style={[
          styles.field,
          {
            backgroundColor: colors.surface,
            borderColor: error || focused ? border : colors.borderStrong,
            borderRadius: radius.md,
          },
          // A soft ring around the focused field (web), so it is clear where typing goes.
          focused && Platform.OS === 'web' ? ({ boxShadow: `0 0 0 3px ${error ? colors.dangerSoft : colors.primarySoft}` } as object) : null,
        ]}
      >
        {left}
        <TextInput
          placeholderTextColor={colors.textFaint}
          style={[styles.input, { color: colors.text, fontFamily: fonts.regular, fontSize: 15 * scriptScale }, Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null, style]}
          autoCapitalize="none"
          autoCorrect={false}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          {...rest}
        />
        {right}
      </View>
      {error ? (
        <Text variant="caption" tone="danger">
          {error}
        </Text>
      ) : hint ? (
        <Text variant="caption" tone="faint">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 6 },
  label: { marginStart: 2, fontWeight: '600' },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    paddingHorizontal: 14,
    minHeight: 48,
    gap: 10,
  },
  input: { flex: 1, fontSize: 15, paddingVertical: 12 },
});
