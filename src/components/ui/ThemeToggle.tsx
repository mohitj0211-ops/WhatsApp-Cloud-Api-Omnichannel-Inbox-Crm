/**
 * Light / dark switch for the top-right corner of every page header. One tap
 * flips to the other look and remembers it (Settings → Appearance can set it
 * back to follow the device).
 */
import { Moon, Sun } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Animated, Easing, Pressable, StyleSheet } from 'react-native';

import { useSettingsStore } from '@/stores/settings';
import { useTheme } from '@/theme/ThemeProvider';

export function ThemeToggle({ onHero = false }: { onHero?: boolean }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const setTheme = useSettingsStore((s) => s.setTheme);
  const dark = colors.scheme === 'dark';
  // A small turn each time the look changes.
  const [spin] = useState(() => new Animated.Value(0));
  useEffect(() => {
    spin.setValue(0);
    Animated.timing(spin, { toValue: 1, duration: 420, easing: Easing.out(Easing.back(1.6)), useNativeDriver: true }).start();
  }, [dark, spin]);
  const label = dark ? t('theme.toLight') : t('theme.toDark');
  const fg = onHero ? colors.onHero : colors.text;
  return (
    <Pressable
      onPress={() => setTheme(dark ? 'light' : 'dark')}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={label}
      // Web shows the label on hover.
      {...({ title: label } as object)}
      style={({ pressed }) => [
        styles.btn,
        { backgroundColor: onHero ? colors.heroGlass : colors.surfaceAlt, borderColor: onHero ? 'transparent' : colors.border, opacity: pressed ? 0.7 : 1 },
      ]}
    >
      <Animated.View style={{ transform: [{ rotate: spin.interpolate({ inputRange: [0, 1], outputRange: ['-90deg', '0deg'] }) }] }}>
        {dark ? <Sun size={18} color={fg} /> : <Moon size={18} color={fg} />}
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  btn: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth },
});
