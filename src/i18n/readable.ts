/**
 * Indian scripts (Devanagari, Bengali, Tamil, Telugu, Gujarati) read small at the
 * sizes made for English: in those languages text is drawn a little larger, with
 * taller lines so vowel signs are not clipped, and without tight letter spacing.
 */
import { useTranslation } from 'react-i18next';
import type { TextStyle } from 'react-native';

export const SCRIPT_SCALE = 1.12;
/** Smallest size for these scripts: tiny labels (10–11 px) are hard to read in them. */
export const SCRIPT_MIN = 12.5;

/** 1 in English, larger in the other app languages. Re-renders when the language changes. */
export const useScriptScale = () => {
  const { i18n } = useTranslation();
  return (i18n.language || 'en').startsWith('en') ? 1 : SCRIPT_SCALE;
};

/** The style that makes one piece of text readable at `scale` (nothing in English). */
export const readable = (fontSize: number | undefined, lineHeight: number | undefined, scale: number): TextStyle | null => {
  if (scale === 1 || !fontSize) return null;
  const size = Math.max(Math.round(fontSize * scale * 2) / 2, SCRIPT_MIN);
  return { fontSize: size, lineHeight: Math.max(Math.round((lineHeight ?? fontSize * 1.3) * scale), Math.round(size * 1.45)), letterSpacing: 0 };
};
