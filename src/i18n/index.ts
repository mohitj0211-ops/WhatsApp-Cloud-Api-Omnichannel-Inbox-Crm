/**
 * Internationalisation.
 *
 * - i18next + react-i18next, resources bundled (no network).
 * - Device language picked on first launch (expo-localization), then whatever
 *   the user chooses in Settings → Language, persisted in the settings store.
 * - Offered: English, Hindi, Bengali, Marathi, Telugu, Tamil, Gujarati. No right-to-left
 *   language is offered now, but switching to/from one still flips
 *   `I18nManager` (native) / `document.dir` (web). Native needs a reload for
 *   layout direction to take effect, so `applyLanguage` reports whether one
 *   is required and the Language screen offers it.
 */
import { getLocales } from 'expo-localization';
import { createInstance } from 'i18next';
import { initReactI18next } from 'react-i18next';
import { I18nManager, Platform } from 'react-native';

import en from './locales/en.json';
import gu from './locales/gu.json';
import hi from './locales/hi.json';
import mr from './locales/mr.json';
import ta from './locales/ta.json';
import te from './locales/te.json';
import bn from './locales/bn.json';

/** English plus six of the most-spoken languages in India. */
export type LanguageCode = 'en' | 'hi' | 'bn' | 'mr' | 'te' | 'ta' | 'gu';

export const LANGUAGES: {
  code: LanguageCode;
  name: string;
  native: string;
  rtl?: boolean;
}[] = [
  { code: 'en', name: 'English', native: 'English' },
  { code: 'hi', name: 'Hindi', native: 'हिन्दी' },
  { code: 'bn', name: 'Bengali', native: 'বাংলা' },
  { code: 'mr', name: 'Marathi', native: 'मराठी' },
  { code: 'te', name: 'Telugu', native: 'తెలుగు' },
  { code: 'ta', name: 'Tamil', native: 'தமிழ்' },
  { code: 'gu', name: 'Gujarati', native: 'ગુજરાતી' },
];

/** A language saved earlier that is no longer offered (e.g. Urdu) falls back to English. */
export const supportedLanguage = (code: string): LanguageCode => (LANGUAGES.some((l) => l.code === code) ? (code as LanguageCode) : 'en');

export const isRtlLanguage = (code: string) => LANGUAGES.find((l) => l.code === code)?.rtl === true;

/** Best match for the device locale, else English. */
export const detectLanguage = (): LanguageCode => {
  try {
    for (const loc of getLocales()) {
      const code = (loc.languageCode ?? '').toLowerCase() as LanguageCode;
      if (LANGUAGES.some((l) => l.code === code)) return code;
    }
  } catch {
    // no locale info (tests / web SSR)
  }
  return 'en';
};

const i18next = createInstance();
let initialised = false;

export const initI18n = (saved: LanguageCode) => {
  const language = supportedLanguage(saved);
  if (initialised) {
    if (i18next.language !== language) void i18next.changeLanguage(language);
    return i18next;
  }
  initialised = true;
  void i18next.use(initReactI18next).init({
    resources: {
      en: { translation: en },
      hi: { translation: hi },
      mr: { translation: mr },
      ta: { translation: ta },
      gu: { translation: gu },
      te: { translation: te },
      bn: { translation: bn },
    },
    lng: language,
    fallbackLng: 'en',
    interpolation: {
      escapeValue: false,
      // Numbers read with thousands separators everywhere ("66,671 contacts").
      alwaysFormat: true,
    },
    returnNull: false,
  });
  // alwaysFormat sends every {{value}} through the interpolator's format: give big numbers separators.
  type Fmt = (value: unknown, format: string | undefined, lng: string | undefined, options: unknown) => unknown;
  const ip = i18next.services.interpolator as unknown as { format: Fmt } | undefined;
  if (ip) {
    const base = ip.format;
    ip.format = (value, format, lng, options) =>
      format
        ? base(value, format, lng, options)
        : typeof value === 'number' && Number.isFinite(value) && Math.abs(value) >= 1000
          ? value.toLocaleString('en-IN')
          : value;
  }
  return i18next;
};

/**
 * Switches language and layout direction. Returns `true` when the native app
 * must reload for the direction change to apply.
 */
export const applyLanguage = async (picked: LanguageCode): Promise<boolean> => {
  const language = supportedLanguage(picked);
  await i18next.changeLanguage(language);
  const rtl = isRtlLanguage(language);
  if (Platform.OS === 'web') {
    if (typeof document !== 'undefined') {
      document.documentElement.dir = rtl ? 'rtl' : 'ltr';
      document.documentElement.lang = language;
    }
    return false;
  }
  I18nManager.allowRTL(rtl);
  if (I18nManager.isRTL !== rtl) {
    I18nManager.forceRTL(rtl);
    return true;
  }
  return false;
};

export { i18next };
