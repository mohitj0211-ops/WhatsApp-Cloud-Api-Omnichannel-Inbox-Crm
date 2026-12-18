import { createContext, useContext, useMemo, type PropsWithChildren } from 'react';
import { useColorScheme } from 'react-native';

import { shade, untilContrast } from '@/lib/color';
import { useAccountsStore } from '@/stores/accounts';
import { useSettingsStore } from '@/stores/settings';
import { buildColors, radius, shadow, spacing, typography, type Colors, type ColorScheme } from './tokens';

export type Theme = {
  colors: Colors;
  spacing: typeof spacing;
  radius: typeof radius;
  type: typeof typography;
  shadow: typeof shadow;
  scheme: ColorScheme;
};

const ThemeContext = createContext<Theme | null>(null);

/** Swaps the pine accent for an account colour, tuned for light or dark. */
const themed = (base: Colors, scheme: ColorScheme, accent?: string): Colors => {
  if (!accent) return base;
  const dark = scheme === 'dark';
  // Any account colour works: the fill is deepened until white text on it reads (4.5:1), and the
  // text version is lifted (dark) or deepened (light) until it reads on cards.
  const fill = untilContrast(accent, '#FFFFFF', 4.5, 0.06);
  const textOn = untilContrast(dark ? shade(accent, -0.28) : accent, base.surface, 4.5, dark ? -0.06 : 0.06);
  return {
    ...base,
    primary: fill,
    primaryStrong: shade(fill, 0.18),
    primaryText: textOn,
    primarySoft: dark ? shade(accent, 0.72) : shade(accent, -0.9),
    heroFrom: dark ? shade(accent, 0.88) : shade(accent, 0.84),
    heroTo: dark ? shade(accent, 0.62) : shade(accent, 0.55),
    // A whisper of the colour in the canvas and fills, so the whole app reads as this account.
    background: dark ? shade(accent, 0.94) : shade(accent, -0.965),
    surfaceAlt: dark ? shade(accent, 0.86) : shade(accent, -0.93),
    surfacePressed: dark ? shade(accent, 0.8) : shade(accent, -0.88),
    tabBar: dark ? shade(accent, 0.91) : base.tabBar,
    // The desktop menu rail is the account colour at its deepest.
    rail: dark ? shade(accent, 0.9) : shade(accent, 0.78),
    skeleton: dark ? shade(accent, 0.86) : shade(accent, -0.92),
  };
};

export function ThemeProvider({ children }: PropsWithChildren) {
  const system = useColorScheme();
  const preference = useSettingsStore((s) => s.theme);
  const scheme: ColorScheme = preference === 'system' ? (system === 'dark' ? 'dark' : 'light') : preference;
  // Each account's colour is its theme: buttons, highlights, tabs and header follow it.
  const accent = useAccountsStore((s) => s.sessions.find((x) => x.id === s.activeId)?.color);
  const value = useMemo<Theme>(
    () => ({
      colors: themed(buildColors(scheme), scheme, accent),
      spacing,
      radius,
      type: typography,
      shadow,
      scheme,
    }),
    [scheme, accent],
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export const useTheme = (): Theme => {
  const theme = useContext(ThemeContext);
  if (!theme) throw new Error('useTheme must be used inside <ThemeProvider>');
  return theme;
};
