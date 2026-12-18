import * as Haptics from 'expo-haptics';
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { Text } from './Text';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success' | 'whatsapp' | 'outline' | 'light';
type Size = 'sm' | 'md' | 'lg';

export type ButtonProps = Omit<PressableProps, 'style' | 'children'> & {
  title?: string;
  variant?: Variant;
  size?: Size;
  loading?: boolean;
  icon?: ReactNode;
  iconRight?: ReactNode;
  full?: boolean;
  style?: StyleProp<ViewStyle>;
  haptic?: boolean;
  children?: ReactNode;
};

/** Rounded-rect button: solid primary, soft secondary, bordered outline, text ghost. */
export function Button({
  title,
  variant = 'primary',
  size = 'md',
  loading,
  icon,
  iconRight,
  full,
  style,
  haptic = true,
  disabled,
  onPress,
  children,
  ...rest
}: ButtonProps) {
  const { colors } = useTheme();
  const palette: Record<Variant, { bg: string; fg: string; border?: string }> = {
    primary: { bg: colors.primary, fg: colors.onPrimary },
    secondary: { bg: colors.surface, fg: colors.text, border: colors.borderStrong },
    ghost: { bg: 'transparent', fg: colors.primaryText },
    outline: { bg: colors.surface, fg: colors.text, border: colors.borderStrong },
    danger: { bg: colors.dangerSoft, fg: colors.danger },
    // (secondary is a bordered neutral; `outline` kept for older call sites)
    success: { bg: colors.success, fg: colors.onStatus },
    whatsapp: { bg: colors.whatsappSoft, fg: colors.scheme === 'dark' ? '#4ADE80' : '#0E6B4F' },
    light: { bg: colors.heroGlass, fg: colors.onHero },
  };
  const off = disabled && !loading && (variant === 'primary' || variant === 'success');
  // A disabled main button reads as a clear neutral, not a faded colour.
  const p = off ? { bg: colors.surfaceAlt, fg: colors.textMuted, border: colors.border } : palette[variant];
  const height = { sm: 36, md: 46, lg: 54 }[size];
  const isDisabled = disabled || loading;
  const content = loading ? (
    <ActivityIndicator color={p.fg} />
  ) : (
    <View style={styles.row}>
      {icon}
      {title ? (
        <Text variant={size === 'sm' ? 'caption' : 'bodyStrong'} style={{ color: p.fg, fontWeight: size === 'sm' ? '600' : '700' }} numberOfLines={1}>
          {title}
        </Text>
      ) : null}
      {children}
      {iconRight}
    </View>
  );
  return (
    <Pressable
      accessibilityRole="button"
      disabled={isDisabled}
      onPress={(e) => {
        if (haptic) void Haptics.selectionAsync();
        onPress?.(e);
      }}
      style={({ pressed }) => [
        styles.base,
        // Full-size buttons span their container (footers, forms, cards); small ones hug their label.
        { alignSelf: size === 'sm' ? 'flex-start' : 'stretch' },
        {
          height,
          borderRadius: size === 'sm' ? 10 : 12,
          opacity: off ? 1 : isDisabled ? 0.5 : pressed ? 0.9 : 1,
          // Pressed: the main colour deepens and the button dips a touch, so the tap is felt.
          backgroundColor: variant === 'primary' && pressed ? colors.primaryStrong : pressed && (variant === 'secondary' || variant === 'outline') ? colors.surfaceAlt : p.bg,
          transform: [{ scale: pressed && !isDisabled ? 0.98 : 1 }],
          borderWidth: p.border ? 1 : 0,
          borderColor: p.border,
          paddingHorizontal: size === 'sm' ? 14 : size === 'lg' ? 22 : 18,
        },
        full && { alignSelf: 'stretch' },
        style,
      ]}
      {...rest}
    >
      {content}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
});
