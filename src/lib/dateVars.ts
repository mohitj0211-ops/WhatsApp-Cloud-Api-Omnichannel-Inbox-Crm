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

