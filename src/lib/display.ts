/**
 * House style for things shown to the owner. Use these everywhere instead of formatting by hand,
 * so every page shows dates, numbers and names the same way.
 *
 *  - Date and time: `formatWhen` (lib/time)   -> "Today · 3:51 PM", "20 Sep · 5:01 PM", "20 Sep 2025 · 5:01 PM"
 *  - Date only:     `formatDay` (lib/time)    -> "20 Sep", "20 Sep 2025"
 *  - Time only:     `formatTime` (lib/time)   -> "3:51 PM" (always 12-hour; only where the day is already clear, e.g. a message bubble)
 *  - Phone number:  `showPhone`               -> "+91 98765 43210"
 *  - Template name: `templateLabel`           -> "Ng mc session started" (never the raw snake_case name)
 *  - Language:      `languageName`            -> "English", "Hindi" (never "en", "en_US", "hi")
 *  - Category etc.: `plainWord`               -> "Marketing lite" from "marketing_lite" / "MARKETING_LITE"
 *  - Counts:        `countOf(1, 'message')`   -> "1 message", "2 messages"; numbers with separators via `num` (device format, same as `formatMoney` in lib/money; always use formatMoney for money)
 *  - Hover hints on the web: `hoverTitle` (lib/hoverTitle); a plain `title` prop does nothing in this app.
 */
import { formatPhone } from '@/lib/phone';

export { formatDay, formatTime, formatWhen } from '@/lib/time';
export { hoverTitle } from '@/lib/hoverTitle';

export const showPhone = (n: string | null | undefined): string => {
  const raw = String(n ?? '').trim();
  if (!raw) return '';
  const digits = raw.replace(/[^\d]/g, '');
  return digits.length >= 8 && digits.length <= 15 ? formatPhone(digits) : raw;
};

export const plainWord = (s: string | null | undefined): string => {
  const t = String(s ?? '').replace(/[_-]+/g, ' ').trim().toLowerCase();
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : '';
};

export const templateLabel = (name: string | null | undefined): string => plainWord(name);

const LANGS: Record<string, string> = {
  en: 'English', hi: 'Hindi', mr: 'Marathi', gu: 'Gujarati', bn: 'Bengali', ta: 'Tamil', te: 'Telugu', kn: 'Kannada', ml: 'Malayalam',
  pa: 'Punjabi', ur: 'Urdu', ar: 'Arabic', es: 'Spanish', fr: 'French', de: 'German', pt: 'Portuguese', id: 'Indonesian', ru: 'Russian',
};
const REGIONS: Record<string, string> = { US: 'US', GB: 'UK', IN: 'India', BR: 'Brazil', PT: 'Portugal', MX: 'Mexico', ES: 'Spain' };
export const languageName = (code: string | null | undefined): string => {
  const [l, r] = String(code ?? '').replace('-', '_').split('_');
  const base = LANGS[(l || '').toLowerCase()];
  if (!base) return String(code ?? '');
  return r && REGIONS[r.toUpperCase()] && r.toUpperCase() !== 'IN' ? `${base} (${REGIONS[r.toUpperCase()]})` : base;
};

export const num = (n: number | null | undefined): string => (n == null || Number.isNaN(n) ? '' : Math.round(n) === n ? n.toLocaleString() : n.toLocaleString(undefined, { maximumFractionDigits: 2 }));

export const countOf = (n: number, one: string, many?: string): string => `${num(n)} ${n === 1 ? one : many ?? `${one}s`}`;
