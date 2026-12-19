/**
 * Built-in bookings on the connector (src/booking.js there): services, working hours and free slots,
 * the bookings list, reminders and "no reply" follow-ups, and the Razorpay "payment received" link.
 */
import { env } from '@/config/env';
import { connectorError } from '@/lib/friendlyError';
import { activeClientId } from '@/services/crm/client';
import { originHeaders } from '@/services/sso/client';
import { activeAccountId, tokenFor } from '@/stores/accounts';

export type DayKey = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';
export const DAY_KEYS: DayKey[] = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
export const DAY_LABEL: Record<DayKey, string> = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };
export type BookingService = { id?: string; name: string; minutes: number; price?: string };
export type PickedTemplate = { name: string; lang: string; params: string[] } | null;
export type BookingSettings = {
  on: boolean;
  services: BookingService[];
  days: Record<DayKey, string>;
  slotMin: number;
  perSlot: number;
  bufferMin: number;
  aheadDays: number;
  noticeMin: number;
  holidays: string[];
  confirmText: string;
  reminders: { h24: boolean; h2: boolean; text: string; template: PickedTemplate };
  followup: { on: boolean; hours: number; text: string; template: PickedTemplate };
  paid: { text: string; tag: string };
};
export type Booking = {
  id: string; n: string; name: string; service: string; minutes: number; price?: string; date: string; time: string;
  status: 'booked' | 'cancelled' | 'done'; by: 'bot' | 'agent' | 'team'; at: number; when: string; note?: string;
  r24?: string; r2?: string;
};
export type BookingTodo = { id: string; kind: string; text: string; count: number; at: number };
export type PayHook = { ready: boolean; path?: string; secret?: string; events?: string[]; lastAt?: number; lastError?: string; text: string; tag: string };
export type BookingState = { settings: BookingSettings; ready: boolean; bookings: Booking[]; todo: BookingTodo[]; pay: PayHook };

const call = async <T>(path: string, body?: unknown): Promise<T> => {
  if (!env.legacyUrl) throw new Error('Bookings are not available here.');
  const res = await fetch(`${env.legacyUrl}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      authorization: `Bearer ${tokenFor(activeAccountId())}`,
      'x-client-id': activeClientId(),
      ...originHeaders(),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  // The server explains booking problems in plain words ("10 am on Monday is not free.").
  if (!res.ok) throw new Error(res.status === 400 && data.error && /\s/.test(data.error) ? data.error : connectorError(res.status, data.error, {}, 'bookings'));
  return data as T;
};
const base = (c: string) => `/legacy/channels/${c}/booking`;

export const bookingKeys = { all: (c: string | null) => ['booking', c] as const, slots: (c: string | null, date: string, service: string) => ['booking', c, 'slots', date, service] as const };
export const getBooking = (c: string, all = false) => call<BookingState>(`${base(c)}${all ? '?all=1' : ''}`);
export const saveBookingSettings = (c: string, s: Partial<BookingSettings>) => call<{ settings: BookingSettings }>(`${base(c)}/settings`, s).then((r) => r.settings);
export const freeDays = (c: string, service = '') => call<{ days: { date: string; count: number; label: string }[] }>(`${base(c)}/slots${service ? `?service=${encodeURIComponent(service)}` : ''}`).then((r) => r.days);
export const freeTimes = (c: string, date: string, service = '') => call<{ times: { time: string; label: string }[] }>(`${base(c)}/slots?date=${encodeURIComponent(date)}${service ? `&service=${encodeURIComponent(service)}` : ''}`).then((r) => r.times);
export const addBooking = (c: string, b: { number: string; name?: string; service?: string; date: string; time: string; note?: string }) => call<{ booking: Booking }>(`${base(c)}/add`, b).then((r) => r.booking);
export const cancelBooking = (c: string, id: string, notify: boolean) => call<{ booking: Booking; told: string }>(`${base(c)}/${id}/cancel`, { notify });
export const moveBooking = (c: string, id: string, date: string, time: string, notify: boolean) => call<{ booking: Booking; told: string }>(`${base(c)}/${id}/move`, { date, time, notify });
export const doneBooking = (c: string, id: string) => call<{ booking: Booking }>(`${base(c)}/${id}/done`, {});
export const dismissBookingTodo = (c: string, id: string) => call(`${base(c)}/todo/${id}/done`, {});
export const savePayHook = (c: string, b: { create?: boolean; remove?: boolean; text?: string; tag?: string }) => call<{ pay: PayHook }>(`${base(c)}/payhook`, b).then((r) => r.pay);
export const payHookUrl = (p: PayHook) => (p.path ? `${env.legacyUrl}${p.path}` : '');

/** "10:00-13:00, 14:00-19:00" → readable "10 am – 1 pm, 2 pm – 7 pm". */
export const hoursWords = (spec: string) =>
  !spec || spec === 'closed'
    ? 'Closed'
    : spec.split(',').map((r) => r.trim().split('-').map((t) => { const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'am' : 'pm'}`; }).join(' – ')).join(', ');

// ---------- templates the reminders and follow-ups can use ----------
type TplLike = { name: string; language: string; status?: string; category?: string; parameterFormat?: string; components?: unknown[] };
const LANG_WORD: Record<string, string> = { en: 'English', hi: 'Hindi', mr: 'Marathi', bn: 'Bengali', te: 'Telugu', ta: 'Tamil', gu: 'Gujarati', kn: 'Kannada', ml: 'Malayalam', pa: 'Punjabi', ur: 'Urdu', or: 'Odia', as: 'Assamese', ar: 'Arabic', es: 'Spanish', fr: 'French', de: 'German' };
/** "en_US" → "English (US)", "hi" → "Hindi". */
export const langWord = (code: string) => { const [l, r] = String(code || '').split(/[_-]/); const w = LANG_WORD[l?.toLowerCase()] ?? l ?? ''; return r ? `${w} (${r.toUpperCase()})` : w; };
/** A machine-made name (long random letters and digits) nobody would recognise. */
export const hashLike = (name: string) => /[a-f0-9]{10,}/i.test(name.replace(/_/g, '')) && /\d/.test(name) || /^[a-z0-9]{16,}$/i.test(name);
/** "appt_reminder_v2" → "Appt reminder v2". */
export const friendlyTemplateName = (name: string) => { const t = name.replace(/[_-]+/g, ' ').trim(); return t.charAt(0).toUpperCase() + t.slice(1); };
const comp = (t: TplLike, type: string) => (t.components ?? []).find((c) => String((c as { type?: string }).type).toUpperCase() === type) as Record<string, unknown> | undefined;
export const templateBody = (t: TplLike) => String(comp(t, 'BODY')?.text ?? '');
export const templateBlanks = (t: TplLike) => (templateBody(t).match(/\{\{\s*\d+\s*\}\}/g) ?? []).length;
/**
 * Fits a reminder or follow-up: approved, utility or marketing, numbered blanks only (at most `maxBlanks`),
 * no picture/video/file header and no button link with a blank (we can't fill those), and a real name.
 */
export function templateFits(t: TplLike, maxBlanks = 4) {
  if (t.status && t.status !== 'approved') return false;
  if (!['UTILITY', 'MARKETING'].includes(String(t.category ?? '').toUpperCase())) return false;
  if (String(t.parameterFormat ?? 'POSITIONAL').toUpperCase() === 'NAMED') return false;
  if (hashLike(t.name)) return false;
  const h = comp(t, 'HEADER');
  if (h && (String(h.format ?? 'TEXT').toUpperCase() !== 'TEXT' || /\{\{/.test(String(h.text ?? '')))) return false;
  const btns = (comp(t, 'BUTTONS')?.buttons as { url?: string }[] | undefined) ?? [];
  if (btns.some((b) => /\{\{/.test(String(b.url ?? '')))) return false;
  return !!templateBody(t) && templateBlanks(t) <= maxBlanks;
}
