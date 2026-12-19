// Date maths and defaults inside {{fields}} for previews: {{today+3|DD MMM}}, {{now+2h}}, {{name|there}}. India time.
/** What a {{…}} with date maths or a default looks like in previews. */
export function previewExtra(key: string, sign: string | undefined, num: string | undefined, unit: string | undefined, pattern: string | undefined, plain: (k: string) => string, now = Date.now()): string | null {
  if (!sign && !pattern) return null;
  const dateStyle = /YYYY|MMM|MM|DD|dddd|ddd|HH|hh|mm|\bD\b/;
  if (pattern && !dateStyle.test(pattern)) { const v = plain(key); return v ? null : pattern; }
  const builtin = ['today', 'tomorrow', 'yesterday', 'now', 'time'].includes(key);
  if (!builtin) return null; // a saved date: shown as the field in previews
  const n = sign ? (sign === '-' ? -1 : 1) * Number(num) : 0;
  const ms = unit === 'h' ? 3600000 : unit === 'm' ? 60000 : 86400000;
  const base = key === 'tomorrow' ? now + 86400000 : key === 'yesterday' ? now - 86400000 : now;
  const d = new Date(base + n * ms + 5.5 * 3600000);
  const p = (v: number) => String(v).padStart(2, '0');
  const M = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'], W = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const hh = d.getUTCHours();
  const map: Record<string, string> = { YYYY: String(d.getUTCFullYear()), MMM: M[d.getUTCMonth()], MM: p(d.getUTCMonth() + 1), DD: p(d.getUTCDate()), D: String(d.getUTCDate()), dddd: W[d.getUTCDay()], ddd: W[d.getUTCDay()].slice(0, 3), HH: p(hh), hh: p(hh % 12 || 12), mm: p(d.getUTCMinutes()), A: hh < 12 ? 'AM' : 'PM' };
  const pat = pattern || (key === 'now' || unit === 'h' || unit === 'm' ? 'DD MMM, hh:mm A' : key === 'time' ? 'HH:mm' : 'YYYY-MM-DD');
  return pat.replace(/YYYY|MMM|MM|DD|dddd|ddd|D|HH|hh|mm|A/g, (k) => map[k]);
}


// ---------- dates the way people type them in India ----------
const MON: Record<string, number> = { jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3, apr: 4, april: 4, may: 5, jun: 6, june: 6, jul: 7, july: 7, aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10, nov: 11, november: 11, dec: 12, december: 12 };
const WEEK: Record<string, number> = { sun: 0, sunday: 0, ravivar: 0, raviwar: 0, "रविवार": 0, mon: 1, monday: 1, somvar: 1, somwar: 1, "सोमवार": 1, tue: 2, tues: 2, tuesday: 2, mangalvar: 2, mangalwar: 2, "मंगलवार": 2, wed: 3, wednesday: 3, budhvar: 3, budhwar: 3, "बुधवार": 3, thu: 4, thur: 4, thurs: 4, thursday: 4, guruvar: 4, guruwar: 4, "गुरुवार": 4, fri: 5, friday: 5, shukravar: 5, shukrawar: 5, "शुक्रवार": 5, sat: 6, saturday: 6, shanivar: 6, shaniwar: 6, "शनिवार": 6 };
const okDay = (y: number, mo: number, d: number) => { const dt = new Date(Date.UTC(y, mo - 1, d)); return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d; };
const iso = (y: number, mo: number, d: number) => `${y}-${String(mo).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
/**
 * A date typed by a customer, as YYYY-MM-DD (India time), or null: 24/12, 24-12-2026, 24.12.26, 25 Dec, Dec 25, 25 december 2026,
 * today / aaj, tomorrow / kal, day after tomorrow / parso, monday / next monday / somvar. Without a year: the next such date.
 */
export function readDate(text: string, now = Date.now()): string | null {
  const raw = String(text ?? "").trim().toLowerCase().replace(/(\d)(st|nd|rd|th)\b/g, "$1").replace(/,/g, " ").replace(/\s+/g, " ");
  if (!raw || raw.length > 40) return null;
  const today = new Date(now + 5.5 * 3600000);
  const ty = today.getUTCFullYear(), tm = today.getUTCMonth() + 1, td = today.getUTCDate();
  const plus = (days: number) => { const d = new Date(Date.UTC(ty, tm - 1, td) + days * 86400000); return iso(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()); };
  if (/^(today|aaj|आज|आज ही)$/.test(raw)) return plus(0);
  if (/^(tomorrow|tmrw|tmr|kal|कल|उद्या|udya)$/.test(raw)) return plus(1);
  if (/^(day after tomorrow|parso|parson|परसों|परवा)$/.test(raw)) return plus(2);
  const wk = /^(next |this |coming |agle |अगले )?(\S+)$/.exec(raw);
  if (wk && WEEK[wk[2]] !== undefined) { const d = (WEEK[wk[2]] - today.getUTCDay() + 7) % 7; return plus(d || 7); }
  const noYear = (mo: number, d: number) => { let y = ty; if (!okDay(y, mo, d)) return null; if (iso(y, mo, d) < plus(0)) y += 1; return okDay(y, mo, d) ? iso(y, mo, d) : null; };
  const fullY = (y: number) => (y < 100 ? 2000 + y : y);
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(raw);
  if (m) return okDay(+m[1], +m[2], +m[3]) ? iso(+m[1], +m[2], +m[3]) : null;
  if ((m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(raw))) { const y = fullY(+m[3]); return okDay(y, +m[2], +m[1]) ? iso(y, +m[2], +m[1]) : null; }
  if ((m = /^(\d{1,2})[/.-](\d{1,2})$/.exec(raw))) return noYear(+m[2], +m[1]);
  if ((m = /^(\d{1,2}) ?([a-z]{3,9})\.?(?: (\d{2}|\d{4}))?$/.exec(raw)) && MON[m[2]]) return m[3] ? (okDay(fullY(+m[3]), MON[m[2]], +m[1]) ? iso(fullY(+m[3]), MON[m[2]], +m[1]) : null) : noYear(MON[m[2]], +m[1]);
  if ((m = /^([a-z]{3,9})\.? (\d{1,2})(?: (\d{2}|\d{4}))?$/.exec(raw)) && MON[m[1]]) return m[3] ? (okDay(fullY(+m[3]), MON[m[1]], +m[2]) ? iso(fullY(+m[3]), MON[m[1]], +m[2]) : null) : noYear(MON[m[1]], +m[2]);
  return null;
}
