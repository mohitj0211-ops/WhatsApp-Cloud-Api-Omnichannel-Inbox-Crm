/**
 * Design tokens. One source of truth for colour, spacing, radius and type so
 * every screen reads as one product. Semantic names only: components never
 * reach for a raw hex.
 */

export const palette = {
  blue50: '#EEEEFA',
  blue100: '#DCDAF5',
  blue200: '#B9B5EC',
  blue400: '#8B83FF',
  blue500: '#5B4CF0',
  blue600: '#4F3FE0',
  blue700: '#2E1FB8',
  blue900: '#0F0B3A',
  green50: '#E9F9F0',
  green500: '#16A34A',
  green600: '#15803D',
  amber50: '#FFF6E5',
  amber500: '#F59E0B',
  amber600: '#D97706',
  red50: '#FEECEC',
  red500: '#EF4444',
  red600: '#DC2626',
  violet50: '#F1EDFF',
  violet500: '#7C3AED',
  teal500: '#0D9488',
  pink500: '#DB2777',
  gray0: '#FFFFFF',
  gray50: '#F4F5FA',
  gray100: '#EEF1F7',
  gray200: '#E1E6EF',
  gray300: '#C9D1DF',
  gray400: '#9AA5B8',
  gray500: '#6B7790',
  gray600: '#4B5569',
  gray700: '#323B4D',
  gray800: '#1F2634',
  gray900: '#121826',
  gray950: '#0B0F18',
} as const;

export type ColorScheme = 'light' | 'dark';

export const buildColors = (scheme: ColorScheme) => {
  const dark = scheme === 'dark';
  return {
    scheme,
    /** App canvas: a cool, faintly green-tinted neutral; in dark, deep pine-black. See docs/design-direction.md. */
    background: dark ? '#0A1311' : '#F4F6F5',
    /** Cards, sheets, inputs. */
    surface: dark ? '#111C19' : '#FFFFFF',
    /** Inset fill: inputs, chips, secondary buttons. */
    surfaceAlt: dark ? '#18251F' : '#EDF1EF',
    /** Pressed / hover fill. */
    surfacePressed: dark ? '#213129' : '#E2E8E5',
    border: dark ? '#22312C' : '#E1E7E4',
    borderStrong: dark ? '#33463F' : '#C9D3CE',
    text: dark ? '#EEF4F1' : '#0F1F1B',
    textMuted: dark ? '#A9BAB3' : '#4F625C',
    /** Hints and timestamps: still at least 4.5:1 on cards and the canvas. */
    textFaint: dark ? '#74867F' : '#62736D',
    /**
     * Pine: the main action colour (an account colour replaces it). It is a fill first:
     * white text on it is at least 4.5:1 in both themes. For small text and links on
     * cards use `primaryText`, which is lifted in dark mode so it stays readable.
     */
    primary: dark ? '#178466' : '#0B7A5E',
    primaryStrong: dark ? '#126B52' : '#075C47',
    primaryText: dark ? '#3CC49A' : '#0B7A5E',
    primarySoft: dark ? '#0F2C24' : '#E3F3EC',
    onPrimary: '#FFFFFF',
    /** Marigold: only for "needs you" (unread, waiting, low balance). Never a button. */
    signal: dark ? '#F5B23D' : '#E8920C',
    signalSoft: dark ? '#33260C' : '#FFF3DD',
    /** Text and counts on the marigold fill. */
    onSignal: '#1F1300',
    /** Marigold as text on cards (times, counts): darker in light mode so it can be read. */
    signalText: dark ? '#F5B23D' : '#9A5A00',
    success: dark ? '#3DD68C' : '#0B7A45',
    successSoft: dark ? '#0F2D1E' : '#E4F5EA',
    warning: dark ? '#FBBF24' : '#B45309',
    warningSoft: dark ? '#33280F' : '#FEF4E2',
    danger: dark ? '#F87171' : '#C4261B',
    dangerSoft: dark ? '#3A1C1F' : '#FDECEA',
    accent: dark ? '#B99BFF' : '#7C3AED',
    accentSoft: dark ? '#261D45' : '#F3EEFE',
    /** Text on a success or danger fill (light fills in dark mode take dark text). */
    onStatus: dark ? '#0A1311' : '#FFFFFF',
    whatsapp: '#25D366',
    whatsappSoft: dark ? '#103126' : '#E8F8EE',
    sms: dark ? '#2DD4BF' : '#0D9488',
    smsSoft: dark ? '#0F2F33' : '#E6F6F4',
    overlay: dark ? 'rgba(2,8,6,0.72)' : 'rgba(8,20,16,0.42)',
    skeleton: dark ? '#18251F' : '#E9EEEC',
    tabBar: dark ? '#111C19' : '#FFFFFF',
    /** Desktop menu rail: deep pine ink. */
    rail: dark ? '#07130F' : '#0C2A23',
    railText: 'rgba(255,255,255,0.68)',
    railActive: 'rgba(255,255,255,0.14)',
    /** Header: deep pine into green. High contrast for white text. */
    heroFrom: dark ? '#05110D' : '#0A2620',
    heroTo: dark ? '#0B3B2F' : '#0E5A46',
    onHero: '#FFFFFF',
    onHeroMuted: 'rgba(255,255,255,0.66)',
    heroGlass: 'rgba(255,255,255,0.10)',
    /** Toasts: an inverted surface so they read over any page. */
    toast: dark ? '#EEF4F1' : '#10231E',
    onToast: dark ? '#0F1F1B' : '#FFFFFF',
  } as const;
};

type RawColors = ReturnType<typeof buildColors>;
/** Colour roles; values are plain strings so an account theme can replace them. */
export type Colors = { [K in keyof RawColors]: K extends 'scheme' ? ColorScheme : string };

export const spacing = {
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  huge: 48,
} as const;

/** Radius has hierarchy: controls 12, cards 16, sheets 22, chips and badges pill. */
export const radius = {
  xs: 6,
  sm: 10,
  md: 12,
  lg: 16,
  xl: 22,
  pill: 999,
} as const;

/**
 * Figtree, loaded in the root layout: friendly, very legible at small sizes, clear numerals. Android picks the face by family name, not
 * by `fontWeight`, so `Text` maps each weight to its family.
 */
export const fonts = {
  light: 'Figtree_300Light',
  regular: 'Figtree_400Regular',
  medium: 'Figtree_500Medium',
  semibold: 'Figtree_600SemiBold',
  bold: 'Figtree_700Bold',
  extrabold: 'Figtree_800ExtraBold',
  black: 'Figtree_900Black',
} as const;

export const fontForWeight = (w?: string | number): string => {
  const n = typeof w === 'number' ? w : w === 'bold' ? 700 : w === 'normal' || !w ? 400 : Number(w) || 400;
  return n >= 900 ? fonts.black : n >= 800 ? fonts.extrabold : n >= 700 ? fonts.bold : n >= 600 ? fonts.semibold : n >= 500 ? fonts.medium : n <= 300 ? fonts.light : fonts.regular;
};

export const typography = {
  display: { fontSize: 30, lineHeight: 36, fontWeight: '800' as const, letterSpacing: -0.8 },
  h1: { fontSize: 24, lineHeight: 30, fontWeight: '700' as const, letterSpacing: -0.5 },
  h2: { fontSize: 18, lineHeight: 24, fontWeight: '700' as const, letterSpacing: -0.25 },
  h3: { fontSize: 16, lineHeight: 22, fontWeight: '600' as const, letterSpacing: -0.1 },
  body: { fontSize: 15, lineHeight: 22, fontWeight: '400' as const, letterSpacing: 0 },
  bodyStrong: { fontSize: 15, lineHeight: 22, fontWeight: '600' as const, letterSpacing: 0 },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: '500' as const, letterSpacing: 0 },
  micro: { fontSize: 11, lineHeight: 14, fontWeight: '600' as const, letterSpacing: 0.1 },
  mono: { fontSize: 15, lineHeight: 20, fontWeight: '600' as const, fontVariant: ['tabular-nums'] as const },
} as const;

export const shadow = {
  /** Cards are flat with a hairline border; this is a whisper, not a drop shadow. */
  card: {
    shadowColor: '#0B2A22',
    shadowOpacity: 0.035,
    shadowRadius: 3,
    shadowOffset: { width: 0, height: 1 },
    elevation: 0,
  },
  /** Only for things that float: menus, sheets, toasts, the open rail. */
  floating: {
    shadowColor: '#0B2A22',
    shadowOpacity: 0.16,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: 10 },
    elevation: 8,
  },
} as const;

/** Stable colour for an avatar / tag from any string. */
export const hashHue = (seed: string): number => {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return Math.abs(h) % 360;
};

export const avatarColors = (seed: string, scheme: ColorScheme) => {
  const hue = hashHue(seed);
  return scheme === 'dark' ? { bg: `hsl(${hue} 30% 20%)`, fg: `hsl(${hue} 70% 78%)` } : { bg: `hsl(${hue} 60% 94%)`, fg: `hsl(${hue} 45% 36%)` };
};
