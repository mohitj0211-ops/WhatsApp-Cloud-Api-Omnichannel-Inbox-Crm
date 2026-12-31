/**
 * Bot Studio flow helpers: new steps, each step's outputs (the dots you connect
 * from), automatic layout, pre-publish checks, starter templates and the
 * in-browser simulator behind the phone preview. The simulator follows the same
 * rules as the engine on the connector (src/bots.js there).
 */
import { previewExtra, readDate } from '@/lib/dateVars';
import type { ActionItem, BizHours, Choice, Cond, Flow, MessageItem, Step, StepType, Trigger, Triggers } from '@/services/bots';

export const uid = (p = 'x') => `${p}${Math.random().toString(36).slice(2, 8)}${Date.now().toString(36).slice(-3)}`;

export const STEP_META: Record<StepType, { label: string; color: string; hint: string }> = {
  message: { label: 'Send message', color: '#0B7A5E', hint: 'Text, buttons, list, image, video, file or link' },
  question: { label: 'Ask a question', color: '#6B4FC8', hint: 'Wait for an answer and save it' },
  condition: { label: 'Condition', color: '#1B7F8C', hint: 'Go different ways by what you know' },
  action: { label: 'Action', color: '#C2620A', hint: 'CRM fields and tags, Google Sheets, other apps, team alerts and more' },
  delay: { label: 'Wait', color: '#64748B', hint: 'Pause, then continue' },
  split: { label: 'A/B split', color: '#B8437A', hint: 'Send people down random paths' },
  goto: { label: 'Go to step', color: '#4F625C', hint: 'Jump to another step' },
  foreach: { label: 'For each item', color: '#7A5C12', hint: 'Repeat steps for every item in a list' },
  booking: { label: 'Book a slot', color: '#0E7490', hint: 'Shows free days and times from your Bookings calendar and books one' },
};
export const STEP_ORDER: StepType[] = ['message', 'question', 'booking', 'condition', 'action', 'delay', 'split', 'goto', 'foreach'];

export function newStep(type: StepType, flow: Flow): Step {
  const id = uid('s');
  const n = Object.values(flow.steps).filter((s) => s.type === type).length + 1;
  const name = `${STEP_META[type].label} ${n}`;
  switch (type) {
    case 'message':
      return { id, name, type, items: [{ id: uid('i'), kind: 'text', text: '', buttons: [] }], next: null };
    case 'question':
      return { id, name, type, kind: 'text', text: '', saveTo: '', retry: "Sorry, I didn't get that. Please try again.", attempts: 2, expiry: 1440, next: null, noMatch: null, noInput: null };
    case 'condition':
      return { id, name, type, groups: [{ id: uid('g'), match: 'all', conds: [{ field: 'var:', op: 'is', value: '' }], next: null }], otherwise: null };
    case 'action':
      return { id, name, type, items: [{ id: uid('a'), kind: 'set_field', key: '', value: '' }], next: null };
    case 'delay':
      return { id, name, type, minutes: 5, next: null };
    case 'split':
      return { id, name, type, branches: [{ id: uid('b'), pct: 50, next: null }, { id: uid('b'), pct: 50, next: null }] };
    case 'goto':
      return { id, name, type, target: null };
    case 'foreach':
      return { id, name, type, list: '', max: 20, body: null, next: null };
    case 'booking':
      return { id, name, type, text: 'Pick a day for your appointment 👇', next: null, noSlots: null, cancelled: null };
  }
}

/** One connectable output of a step. `key` is what setOut() understands. */
export type Out = { key: string; label: string; next: string | null | undefined; tone?: 'main' | 'warn' | 'muted' };

export const choiceList = (s: Step): Choice[] => {
  if (s.type === 'message') return s.items.flatMap((it) => (it.kind === 'list' ? it.rows : it.kind === 'text' || it.kind === 'template' ? it.buttons ?? [] : []));
  if (s.type === 'question' && s.kind === 'choice') return s.choices ?? [];
  return [];
};

export function outputsOf(s: Step): Out[] {
  switch (s.type) {
    case 'message': {
      const ch = choiceList(s);
      if (ch.length)
        return [
          ...ch.map((c) => ({ key: `c:${c.id}`, label: c.title || 'Button', next: c.next })),
          { key: 'otherwise', label: 'Typed something else', next: s.otherwise, tone: 'muted' as const },
        ];
      return [{ key: 'next', label: 'Then', next: s.next, tone: 'main' }];
    }
    case 'question':
      return [
        ...(s.kind === 'choice' ? (s.choices ?? []).map((c) => ({ key: `c:${c.id}`, label: c.title || 'Choice', next: c.next })) : [{ key: 'next', label: 'Answered', next: s.next, tone: 'main' as const }]),
        { key: 'noMatch', label: 'Wrong answer', next: s.noMatch, tone: 'warn' },
        { key: 'noInput', label: 'No reply in time', next: s.noInput, tone: 'muted' },
      ];
    case 'condition':
      return [...s.groups.map((g, i) => ({ key: `g:${g.id}`, label: describeGroup(g.conds, g.match) || `Rule ${i + 1}`, next: g.next })), { key: 'otherwise', label: 'Otherwise', next: s.otherwise, tone: 'muted' }];
    case 'action':
      return [
        { key: 'next', label: s.items.some((a) => a.kind === 'agent') ? 'When the agent hands back' : s.items.some((a) => a.kind === 'calendly_link') ? 'Booked' : 'Then', next: s.next, tone: 'main' },
        ...s.items.flatMap((a) => (a.kind === 'calendly_link' ? [{ key: `k:${a.id}`, label: `Not booked in ${fmtMinutes((a.waitHours ?? 24) * 60)}`, next: a.notBookedNext ?? null, tone: 'muted' as const }] : [])),
        ...(s.items.some((a) => ['webhook', 'sheets', 'meta_event', 'ai_reply', 'notify', 'list_take', 'email', 'wa_send', 'calendly_link'].includes(a.kind)) ? [{ key: 'failed', label: 'If it failed', next: s.failed, tone: 'warn' as const }] : []),
        ...s.items.flatMap((a) => (a.kind === 'rzp_link' ? [{ key: `p:${a.id}`, label: 'When paid', next: a.paidNext ?? null, tone: 'main' as const }] : [])),
        ...s.items.flatMap((a) => (a.kind === 'human' && a.timeoutMin ? [{ key: `h:${a.id}`, label: `Team didn't reply in ${fmtMinutes(a.timeoutMin)}`, next: a.timeoutNext ?? null, tone: 'warn' as const }] : [])),
      ];
    case 'delay':
      return [{ key: 'next', label: s.untilOpen ? 'When we are open' : s.until ? (s.until.field ? `On the date in ${s.until.field || 'a field'}` : `On ${s.until.date || 'a date'}`) : `After ${fmtMinutes(s.minutes)}`, next: s.next, tone: 'main' }];
    case 'split':
      return s.branches.map((b, i) => ({ key: `b:${b.id}`, label: `${String.fromCharCode(65 + i)} · ${b.pct}%`, next: b.next }));
    case 'booking':
      return [
        { key: 'next', label: 'Booked', next: s.next, tone: 'main' },
        { key: 'noSlots', label: 'No free times', next: s.noSlots, tone: 'warn' },
        { key: 'cancelled', label: 'Didn’t book', next: s.cancelled, tone: 'muted' },
      ];
    case 'foreach':
      return [
        { key: 'body', label: 'For each item', next: s.body, tone: 'main' },
        { key: 'next', label: 'When all are done', next: s.next, tone: 'muted' },
      ];
    case 'goto':
      return [
        { key: 'target', label: 'Jump to', next: s.target, tone: 'main' },
        { key: 'after', label: `After ${s.maxLoops ?? 3} jumps`, next: s.after ?? null, tone: 'muted' },
      ];
  }
}

/** Returns a copy of the step with that output pointing at `to`. */
export function setOut(s: Step, key: string, to: string | null): Step {
  const c = structuredClone(s) as Step;
  const [k, id] = key.split(':');
  if (k === 'c') {
    if (c.type === 'message')
      c.items = c.items.map((it) =>
        it.kind === 'list' ? { ...it, rows: it.rows.map((r) => (r.id === id ? { ...r, next: to } : r)) } : it.kind === 'text' || it.kind === 'template' ? { ...it, buttons: (it.buttons ?? []).map((b) => (b.id === id ? { ...b, next: to } : b)) } : it,
      );
    if (c.type === 'question') c.choices = (c.choices ?? []).map((b) => (b.id === id ? { ...b, next: to } : b));
  } else if (k === 'g' && c.type === 'condition') c.groups = c.groups.map((g) => (g.id === id ? { ...g, next: to } : g));
  else if (k === 'b' && c.type === 'split') c.branches = c.branches.map((b) => (b.id === id ? { ...b, next: to } : b));
  else if (k === 'target' && c.type === 'goto') c.target = to;
  else if (k === 'p' && c.type === 'action') c.items = c.items.map((a) => (a.id === id && a.kind === 'rzp_link' ? { ...a, paidNext: to } : a));
  else if (k === 'h' && c.type === 'action') c.items = c.items.map((a) => (a.id === id && a.kind === 'human' ? { ...a, timeoutNext: to } : a));
  else if (k === 'k' && c.type === 'action') c.items = c.items.map((a) => (a.id === id && a.kind === 'calendly_link' ? { ...a, notBookedNext: to } : a));
  else (c as Record<string, unknown>)[k] = to;
  return c;
}

export const fmtMinutes = (m: number) => (m >= 1440 && m % 1440 === 0 ? `${m / 1440} day${m === 1440 ? '' : 's'}` : m >= 60 && m % 60 === 0 ? `${m / 60} hour${m === 60 ? '' : 's'}` : `${m} min`);

export const FIELD_LABEL = (f: string) =>
  ({ 'contact.name': 'Name', 'contact.number': 'Number', 'time.hour': 'Hour of day', 'time.weekday': 'Day of week', 'time.date': 'Today’s date', 'time.hhmm': 'Time now', last_message: 'Their last message', business_hours: 'Business hours' } as Record<string, string>)[f] ?? (f.startsWith('var:') ? f.slice(4) || 'field' : f);
export const DEFAULT_HOURS: BizHours = { mon: '10:00-19:00', tue: '10:00-19:00', wed: '10:00-19:00', thu: '10:00-19:00', fri: '10:00-19:00', sat: '10:00-19:00', sun: 'closed', holidays: [] };
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'] as const;
/** Open right now (India time) by these hours? Used by the phone preview. */
export function isOpenNow(h: BizHours | undefined, at = new Date()): boolean {
  const hours = h ?? { mon: '09:00-18:00', tue: '09:00-18:00', wed: '09:00-18:00', thu: '09:00-18:00', fri: '09:00-18:00', sat: '09:00-18:00', sun: 'closed' };
  const ist = new Date(at.getTime() + (at.getTimezoneOffset() + 330) * 60000);
  const date = `${ist.getFullYear()}-${String(ist.getMonth() + 1).padStart(2, '0')}-${String(ist.getDate()).padStart(2, '0')}`;
  if ((hours.holidays ?? []).includes(date)) return false;
  const spec = String(hours[DAYS[ist.getDay()]] ?? 'closed');
  const now = ist.getHours() * 60 + ist.getMinutes();
  return spec.split(',').some((r) => { const m = /(\d{1,2}):?(\d{2})?\s*-\s*(\d{1,2}):?(\d{2})?/.exec(r); if (!m) return false; const a = +m[1] * 60 + +(m[2] ?? 0), b = +m[3] * 60 + +(m[4] ?? 0); return b > a ? now >= a && now < b : now >= a || now < b; });
}
const OP_LABEL: Record<string, string> = {
  is: 'is',
  is_not: 'is not',
  contains: 'contains',
  not_contains: "doesn't contain",
  starts: 'starts with',
  gt: '>',
  lt: '<',
  is_set: 'is filled',
  is_not_set: 'is empty',
  between: 'between',
  ends: 'ends with',
  in_list: 'is one of',
  gte: '≥',
  lte: '≤',
  date_before: 'is a date before',
  date_after: 'is a date after',
  date_on: 'is the date',
  within_days: 'is within the next … days',
  ago_days: 'was at least … days ago',
  is_open: 'is open now',
  is_closed: 'is closed now',
};
/** Operators offered for ordinary fields (business hours has its own two). */
export const OPS = (Object.keys(OP_LABEL) as Cond['op'][]).filter((o) => o !== 'is_open' && o !== 'is_closed');
export const DATE_OPS: Cond['op'][] = ['date_before', 'date_after', 'date_on', 'within_days', 'ago_days'];
export const opLabel = (o: string) => OP_LABEL[o] ?? o;
const DAY: Record<string, string> = { mon: 'Monday', tue: 'Tuesday', wed: 'Wednesday', thu: 'Thursday', fri: 'Friday', sat: 'Saturday', sun: 'Sunday' };
const hourText = (h: number) => (Number.isNaN(h) ? '?' : h === 0 ? '12 am' : h < 12 ? `${h} am` : h === 12 ? '12 noon' : `${h - 12} pm`);
/** One condition in plain words, with times and days written the way people say them. */
function describeCond(c: Cond): string {
  if (c.field === 'time.hour') {
    const [a, b] = String(c.value ?? '').split(/\s*(?:,|to|-)\s*/).map((x) => parseInt(x, 10));
    if (c.op === 'between') return `the time is between ${hourText(a)} and ${hourText((b ?? a) + 1)}`;
    if (c.op === 'lt') return `it is before ${hourText(a)}`;
    if (c.op === 'gt') return `it is after ${hourText(a + 1)}`;
  }
  if (c.field === 'time.weekday' && (c.op === 'is' || c.op === 'is_not')) return `today ${c.op === 'is' ? 'is' : 'is not'} ${DAY[String(c.value ?? '').toLowerCase()] ?? c.value}`;
  if (c.field === 'business_hours') return c.op === 'is_closed' ? 'we are closed now' : 'we are open now';
  if (c.op === 'within_days') return `${FIELD_LABEL(c.field)} is within the next ${c.value || '?'} days`;
  if (c.op === 'ago_days') return `${FIELD_LABEL(c.field)} was at least ${c.value || '?'} days ago`;
  if (c.op === 'in_list') return `${FIELD_LABEL(c.field)} is one of ${c.value || '…'}`;
  return `${FIELD_LABEL(c.field)} ${opLabel(c.op)}${c.op === 'is_set' || c.op === 'is_not_set' ? '' : ` "${c.value ?? ''}"`}`;
}
export function describeGroup(conds: Cond[], match: 'all' | 'any') {
  const parts = conds.map(describeCond);
  return parts.join(match === 'any' ? ' or ' : ' and ');
}

/** Which steps no path reaches (from the start). */
/** Where the flow begins: every trigger card's step (or the first step for older bots). */
export const entryPoints = (flow: Flow): string[] => {
  const t = (flow.triggers ?? []).flatMap((x) => [x.next, ...(x.more ?? [])]).filter((x): x is string => !!x);
  return t.length ? [...new Set(t)] : flow.start ? [flow.start] : [];
};
export const triggerIds = (flow: Flow) => new Set((flow.triggers ?? []).map((t) => t.id));

export function reachable(flow: Flow): Set<string> {
  const seen = new Set<string>();
  const q = entryPoints(flow);
  while (q.length) {
    const id = q.shift()!;
    if (seen.has(id) || !flow.steps[id]) continue;
    seen.add(id);
    for (const o of outputsOf(flow.steps[id])) if (o.next) q.push(o.next);
  }
  return seen;
}

/**
 * A stable step number for every step, so the builder, the search and the
 * "fix this" list can all point to the same "#7". Numbered top-to-bottom in the
 * order the flow runs (breadth-first from the triggers), with any step no path
 * reaches numbered last, in the order it was added.
 */
export function stepNumbers(flow: Flow): Record<string, number> {
  const order: string[] = [];
  const seen = new Set<string>();
  const q = entryPoints(flow);
  while (q.length) {
    const id = q.shift()!;
    if (!id || seen.has(id) || !flow.steps[id]) continue;
    seen.add(id);
    order.push(id);
    for (const o of outputsOf(flow.steps[id])) if (o.next && !seen.has(o.next)) q.push(o.next);
  }
  for (const id of Object.keys(flow.steps)) if (!seen.has(id)) { seen.add(id); order.push(id); }
  const map: Record<string, number> = {};
  order.forEach((id, i) => { map[id] = i + 1; });
  return map;
}

/**
 * Automatic layout: columns by distance from the start, steps in a column in
 * the order they were found; unreachable steps go in a last column.
 */
export function layout(flow: Flow): { col: Record<string, number>; columns: string[][] } {
  const col: Record<string, number> = {};
  const columns: string[][] = [];
  // Trigger cards sit in the first column; steps follow.
  const trig = flow.triggers ?? [];
  const first = trig.length ? 1 : 0;
  if (trig.length) { columns[0] = trig.map((t) => t.id); for (const t of trig) col[t.id] = 0; }
  const q: [string, number][] = entryPoints(flow).map((id) => [id, first]);
  while (q.length) {
    const [id, d] = q.shift()!;
    if (col[id] !== undefined || !flow.steps[id]) continue;
    col[id] = d;
    (columns[d] ||= []).push(id);
    const s = flow.steps[id];
    if (s.type === 'goto') continue; // a jump doesn't pull its target to the right
    for (const o of outputsOf(s)) if (o.next) q.push([o.next, d + 1]);
  }
  const loose = Object.keys(flow.steps).filter((id) => col[id] === undefined);
  if (loose.length) {
    const d = Math.max(columns.length, first + 1);
    columns[d] = loose;
    for (const id of loose) col[id] = d;
  }
  return { col, columns };
}

/** fix: a one-tap repair the issues list can offer (today: set a question's answer type). */
export type Issue = { step?: string; level: 'error' | 'warn'; text: string; fix?: { label: string; questionKind: string } };

/**
 * What kind of answer a question's wording asks for: “Your name?” → text, “Your mobile number?” → phone,
 * “Which date?” → date, “Your email?” → email, “How many…” → number. null when it isn't clear.
 * (The bot generator on the server uses the same rules.)
 */
export function kindFromWording(text: string): 'text' | 'number' | 'email' | 'phone' | 'date' | null {
  const t = (text || '').toLowerCase();
  if (/e-?mail|ईमेल/.test(t)) return 'email';
  if (/(phone|mobile|whatsapp|contact) ?(no|number|num)|\bnumber to (call|reach)|फ़ोन|फोन|मोबाइल/.test(t)) return 'phone';
  if (/\b(date|which day|what day|when would|when do you|kab)\b|तारीख/.test(t)) return 'date';
  if (/\b(name|naam)\b|नाम/.test(t)) return 'text';
  if (/\b(city|town|area|address|shehar)\b|शहर/.test(t)) return 'text';
  if (/\b(how many|age|budget|quantity|how much|kitne)\b/.test(t)) return 'number';
  return null;
}
const ANSWER_LABEL: Record<string, string> = { text: 'a typed answer (like a name or a city)', number: 'a number', email: 'an email address', phone: 'a phone number', date: 'a date' };
const FIX_LABEL: Record<string, string> = { text: 'Accept any typed answer', number: 'Expect a number', email: 'Expect an email', phone: 'Expect a phone number', date: 'Expect a date' };
const WA_BUTTON_MAX = 20;
const slugOfField = (x: string) => x.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
/** crmSlugs: the CRM fields that exist (pass undefined while they are still loading, so nothing is flagged by mistake). */
/** The day of an event in plain words: "Today", "Yesterday", or "19 Dec" (with the year when it is not this year). Uses the device's own time zone. */
export function dayLabel(when: number | string | Date, now: Date = new Date()): string {
  const d = new Date(when);
  if (isNaN(d.getTime())) return '';
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const days = Math.round((start(now) - start(d)) / 86_400_000);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${d.getDate()} ${MONTHS[d.getMonth()]}${d.getFullYear() === now.getFullYear() ? '' : ` ${d.getFullYear()}`}`;
}

/** The text to show in a "words, separated by commas" box. What the owner typed stays as typed
 *  (spaces, a trailing comma) while it still means the saved list; when the list was changed
 *  somewhere else (the card on the canvas, or the side panel), the saved list wins. */
export function listBoxText(typed: string, saved: string[] | undefined, whole = false): string {
  const want = (saved ?? []).map((w) => w.trim()).filter(Boolean);
  const got = whole ? (typed.trim() ? [typed.trim()] : []) : typed.split(',').map((w) => w.trim()).filter(Boolean);
  return got.length === want.length && got.every((w, i) => w === want[i]) ? typed : want.join(', ');
}

export function checkFlow(flow: Flow, triggers: Triggers, crmSlugs?: string[]): Issue[] {
  const out: Issue[] = [];
  const have = crmSlugs ? new Set(crmSlugs.map(slugOfField)) : null;
  const missing = (sid: string, nm: string, key?: string) => {
    if (have && key && key.trim() && !have.has(slugOfField(key)))
      out.push({ step: sid, level: 'error', text: `“${nm}”: your CRM has no field called “${key.trim()}” yet. On that step, create the field or remove it (the answer then stays in the bot only), then publish again.` });
  };
  const trig = flow.triggers ?? [];
  if (trig.length) {
    for (const t of trig) {
      if (!t.next) out.push({ step: t.id, level: 'error', text: 'A trigger card isn’t connected to a step (tap its “+”).' });
      if (t.kind === 'schedule') {
        if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(t.time ?? '10:00')) out.push({ step: t.id, level: 'error', text: 'The schedule time must look like 10:00.' });
        if ((t.audience ?? 'numbers') === 'numbers' && !(t.numbers ?? []).length) out.push({ step: t.id, level: 'error', text: 'The schedule has no numbers yet.' });
        if (t.audience === 'field' && !t.field) out.push({ step: t.id, level: 'error', text: 'The schedule needs the field that picks its contacts.' });
        if (t.repeat === 'once' && !/^\d{4}-\d{2}-\d{2}$/.test(t.date ?? '')) out.push({ step: t.id, level: 'error', text: 'Pick the date for the schedule.' });
        if (t.next && flow.steps[t.next]?.type === 'message' && !(flow.steps[t.next] as Extract<Step, { type: 'message' }>).items.some((i) => i.kind === 'template' || i.kind === 'carousel')) out.push({ step: t.id, level: 'warn', text: 'WhatsApp delivers a plain message only to people who wrote to you in the last 24 hours. For a scheduled start, make the first message an approved template or carousel, or the others will never receive it.' });
        if (t.repeat === 'weekly' && !(t.weekdays ?? ['mon']).length) out.push({ step: t.id, level: 'error', text: 'Pick at least one weekday for the schedule.' });
      }
      if (t.kind === 'keyword' && !(t.words ?? []).some((w) => w.trim())) out.push({ step: t.id, level: 'error', text: 'A keyword trigger has no words yet.' });
      if (t.kind === 'keyword' && t.match === 'regex' && (t.words ?? []).some((w) => { try { new RegExp(w, 'i'); return false; } catch { return true; } })) out.push({ step: t.id, level: 'error', text: 'The keyword rule you wrote has a mistake, so it would never match. Fix it in the trigger, or pick “Contains”.' });
      if (t.kind === 'sheet_row' && !(t.spreadsheetId && t.phoneCol)) out.push({ step: t.id, level: 'error', text: 'The Google Sheet trigger needs a sheet and its phone number column.' });
      if (t.kind === 'sheet_row' && t.next && flow.steps[t.next]?.type === 'message' && !(flow.steps[t.next] as Extract<Step, { type: 'message' }>).items.some((i) => i.kind === 'template')) out.push({ step: t.id, level: 'warn', text: 'People from a sheet haven’t messaged you yet: the first message should be an approved template.' });
    }
  } else {
    if (!flow.start) out.push({ level: 'error', text: 'The bot has no first step.' });
    if (!triggers.keywords.some((k) => k.words.length) && !triggers.fallback && !triggers.anyMessage)
      out.push({ level: 'error', text: 'Add a trigger from the Triggers column, so something starts this bot.' });
  }
  const reach = reachable(flow);
  let wait = 0;
  for (const s of Object.values(flow.steps)) {
    const nm = stepDisplayName(s);
    // Text the builder left for the owner to finish ("<fill in price>") must never reach a customer.
    if (/<\s*fill in[^>]*>|\[\s*fill in[^\]]*\]/i.test(JSON.stringify(s))) out.push({ step: s.id, level: 'error', text: `“${nm}” still has a part marked “fill in”. Write the real details there before publishing.` });
    if (!reach.has(s.id) && s.id !== flow.errorStep) out.push({ step: s.id, level: 'warn', text: `“${nm}” is not connected to the flow.` });
    if (s.type === 'message') {
      if (!s.items.length) out.push({ step: s.id, level: 'error', text: `“${nm}” has nothing to send.` });
      for (const it of s.items) {
        if ((it.kind === 'text' || it.kind === 'list') && !it.text.trim())
          out.push({ step: s.id, level: 'error', text: `“${nm}” has an empty message.` });
        if (it.kind === 'media' && !/^https:\/\//.test(it.url)) out.push({ step: s.id, level: 'error', text: `“${nm}”: add the file’s web link (it starts with https://).` });
        if (it.kind === 'cta' && (!/^https?:\/\//.test(it.url) || !it.title.trim())) out.push({ step: s.id, level: 'error', text: `“${nm}”: the link button needs a title and a link.` });
        const ch = it.kind === 'list' ? it.rows : it.kind === 'text' ? it.buttons ?? [] : [];
        if (ch.some((c) => !c.title.trim())) out.push({ step: s.id, level: 'error', text: `“${nm}” has a button without a title.` });
        if (it.kind === 'text' && ch.length <= 3 && ch.some((c) => c.title.length > WA_BUTTON_MAX)) out.push({ step: s.id, level: 'warn', text: `“${nm}”: WhatsApp shows only ${WA_BUTTON_MAX} characters on a button.` });
        if (ch.length > 10) out.push({ step: s.id, level: 'error', text: `“${nm}”: WhatsApp allows up to 10 options.` });
        const titles = ch.map((c) => c.title.trim().toLowerCase()).filter(Boolean);
        if (new Set(titles).size < titles.length) out.push({ step: s.id, level: 'error', text: `“${nm}”: two buttons have the same title. WhatsApp needs each one to be different.` });
        if ((it.kind === 'list' || ch.length > 3) && ch.some((c) => c.title.length > 24)) out.push({ step: s.id, level: 'warn', text: `“${nm}”: WhatsApp shows only 24 characters of a list option. Shorten the longer ones.` });
        const body = it.kind === 'text' || it.kind === 'list' || it.kind === 'cta' ? it.text : '';
        if (body.length > (ch.length || it.kind !== 'text' ? 1024 : 4096)) out.push({ step: s.id, level: 'error', text: `“${nm}”: the message is too long for WhatsApp (${body.length} characters; the most is ${ch.length || it.kind !== 'text' ? 1024 : 4096}).` });
        if ('footer' in it && it.footer && it.footer.length > 60) out.push({ step: s.id, level: 'warn', text: `“${nm}”: the small text at the bottom can be at most 60 characters.` });
        if (ch.length && ch.some((c) => !c.next) && !(s.next || s.otherwise)) out.push({ step: s.id, level: 'warn', text: `“${nm}”: ${ch.filter((c) => !c.next).length === 1 ? 'one button leads' : 'some buttons lead'} nowhere, so the bot stops when tapped. Connect ${ch.filter((c) => !c.next).length === 1 ? 'it' : 'them'} with the “+” dot.` });
      }
    }
    if (s.type === 'question') {
      if (!s.text.trim()) out.push({ step: s.id, level: 'error', text: `“${nm}” has no question text.` });
      if (s.kind === 'choice' && !(s.choices ?? []).length) out.push({ step: s.id, level: 'error', text: `“${nm}” has no choices.` });
      if (s.kind === 'choice' && !s.dynamic?.field) {
        const cs = s.choices ?? [];
        const blank = cs.filter((c) => !c.title.trim()).length;
        if (blank) out.push({ step: s.id, level: 'error', text: `“${nm}” has ${blank === 1 ? 'a choice' : `${blank} choices`} without a title. Type a title on ${blank === 1 ? 'it' : 'each one'}, or remove ${blank === 1 ? 'it' : 'them'}.` });
        const lim = (s.display === 'list' || cs.length > 3) ? 24 : WA_BUTTON_MAX;
        if (cs.some((c) => c.title.length > lim)) out.push({ step: s.id, level: 'warn', text: `“${nm}”: WhatsApp shows only ${lim} characters of each choice.` });
        const ts = cs.map((c) => c.title.trim().toLowerCase()).filter(Boolean);
        if (new Set(ts).size < ts.length) out.push({ step: s.id, level: 'error', text: `“${nm}”: two choices have the same title. WhatsApp needs each one to be different.` });
        if (cs.length > 10) out.push({ step: s.id, level: 'error', text: `“${nm}”: WhatsApp allows up to 10 choices.` });
        if (cs.some((c) => !c.next) && !s.next) out.push({ step: s.id, level: 'warn', text: `“${nm}”: some choices lead nowhere, so the bot stops after them. Connect them with the “+” dot.` });
      }
      {
        const want = kindFromWording(s.text);
        const kind = s.kind || 'text';
        if (want && want !== kind && ['text', 'number', 'email', 'phone', 'date'].includes(kind))
          out.push({ step: s.id, level: 'warn', text: `“${nm}” asks for ${ANSWER_LABEL[want]}, but it only accepts ${ANSWER_LABEL[kind]}, so customers' answers would be refused again and again.`, fix: { label: FIX_LABEL[want], questionKind: want } });
      }
      if (s.text.length > 1024) out.push({ step: s.id, level: 'error', text: `“${nm}”: the question is too long for WhatsApp (${s.text.length} characters; the most is 1024).` });
      if (s.kind === 'regex' && (() => { try { new RegExp(s.pattern || '.+', 'i'); return false; } catch { return true; } })()) out.push({ step: s.id, level: 'error', text: `“${nm}”: the rule for the answer has a mistake, so every answer would be accepted. Pick one of the ready choices, or fix your own rule.` });
      missing(s.id, nm, s.crmField);
      for (const f of s.fields ?? []) missing(s.id, nm, f.crmField);
      if (s.kind === 'collect' && !(s.fields ?? []).some((f) => f.key.trim())) out.push({ step: s.id, level: 'error', text: `“${nm}”: add at least one detail to collect.` });
      else if (s.kind !== 'collect' && !s.saveTo) out.push({ step: s.id, level: 'warn', text: `“${nm}” doesn't save the answer to a field.` });
    }
    if (s.type === 'condition' && s.groups.some((g) => g.conds.some((c) => !c.field || c.field === 'var:'))) out.push({ step: s.id, level: 'error', text: `“${nm}” has a rule without a field.` });
    if (s.type === 'action')
      for (const a of s.items) {
        if ((a.kind === 'set_field' || a.kind === 'clear_field') && !a.key.trim()) out.push({ step: s.id, level: 'error', text: `“${nm}”: choose a field.` });
        if (a.kind === 'tag' && !a.tags.length) out.push({ step: s.id, level: 'error', text: `“${nm}”: add at least one tag.` });
        if (a.kind === 'assign' && a.rotate) { if ((a.members ?? []).filter((m) => m.memberEmail).length < 2) out.push({ step: s.id, level: 'error', text: `“${nm}”: pick two or more teammates to share chats between.` }); }
        else if (a.kind === 'assign' && !a.member) out.push({ step: s.id, level: 'error', text: `“${nm}”: choose who gets the chat.` });
        if (a.kind === 'start_bot' && !a.bot) out.push({ step: s.id, level: 'error', text: `“${nm}”: choose which bot to start.` });
        if ((a.kind === 'list_take' || a.kind === 'list_find' || a.kind === 'list_add') && !a.list) out.push({ step: s.id, level: 'error', text: `“${nm}”: choose which list to use.` });
        if (a.kind === 'list_find' && a.list && !a.col) out.push({ step: s.id, level: 'error', text: `“${nm}”: choose the column to look in.` });
        if (a.kind === 'agent' && !a.agentId) out.push({ step: s.id, level: 'error', text: `“${nm}”: choose which AI agent takes over.` });
        if (a.kind === 'agent' && s.items[s.items.length - 1]?.id !== a.id) out.push({ step: s.id, level: 'warn', text: `“${nm}”: put “Hand over to an AI agent” last; actions after it don’t run.` });
        if (a.kind === 'email' && !a.to.trim()) out.push({ step: s.id, level: 'error', text: `“${nm}”: who should the email go to?` });
        if (a.kind === 'math' && !a.key.trim()) out.push({ step: s.id, level: 'error', text: `“${nm}”: choose the field to change.` });
        if (a.kind === 'human' && a.timeoutMin && !a.timeoutNext) out.push({ step: s.id, level: 'warn', text: `“${nm}”: pick the step to run when the team doesn't reply in time.` });
        if (a.kind === 'notify' && !a.to.length) out.push({ step: s.id, level: 'error', text: `“${nm}”: add a team number to alert.` });
        if (a.kind === 'wa_send') for (const p of waSendProblems(a)) out.push({ step: s.id, level: 'error', text: `“${nm}”: ${p}` });
        if (a.kind === 'calendly_link' && !a.eventType) out.push({ step: s.id, level: 'error', text: `“${nm}”: connect Calendly and pick the event they should book.` });
        if (a.kind === 'crm_field' && !a.key) out.push({ step: s.id, level: 'error', text: `“${nm}”: choose which contact field to save to.` });
        if (a.kind === 'crm_field') missing(s.id, nm, a.key);
        if (a.kind === 'sheets' && a.mode === 'google' && !a.spreadsheetId) out.push({ step: s.id, level: 'error', text: `“${nm}”: choose the Google Sheet.` });
        if (a.kind === 'sheets' && a.mode !== 'google' && !/^https:\/\/script\.google\.com\//.test(a.url)) out.push({ step: s.id, level: 'error', text: `“${nm}”: connect your Google Sheet (pick it, or paste its link).` });
        if (a.kind === 'sheets' && a.op !== 'lookup' && !a.columns.some((c) => c.col)) out.push({ step: s.id, level: 'error', text: `“${nm}”: add at least one column.` });
        if (a.kind === 'format' && !a.saveTo) out.push({ step: s.id, level: 'error', text: `“${nm}”: choose the field to save the result in.` });
        if ((a.kind === 'rzp_link' || a.kind === 'rzp_order') && !String(a.amount ?? '').trim()) out.push({ step: s.id, level: 'error', text: `“${nm}”: add the amount in rupees.` });
        if (a.kind === 'rzp_refund' && !String(a.paymentId ?? '').trim()) out.push({ step: s.id, level: 'error', text: `“${nm}”: add the payment id to refund.` });
        if (a.kind === 'webhook' && !/^https:\/\//.test(a.url)) out.push({ step: s.id, level: 'error', text: `“${nm}”: paste the other app’s web link (it starts with https://).` });
      }
    if (s.type === 'delay' && !s.until && !s.untilOpen) wait += s.minutes;
    if (s.type === 'delay' && s.until && !(s.until.field || s.until.date)) out.push({ step: s.id, level: 'error', text: `“${nm}”: choose the date to wait for.` });
    // Language versions with no words yet (the original words would be sent instead).
    for (const src of [s as { langs?: Record<string, { text?: string }> }, ...(s.type === 'message' ? (s.items as { langs?: Record<string, { text?: string }> }[]) : [])]) for (const [lc, tr] of Object.entries(src.langs ?? {})) if (!String(tr?.text ?? '').trim()) out.push({ step: s.id, level: 'warn', text: `“${s.name || 'Message'}”: write the ${({ hi: 'Hindi', mr: 'Marathi', gu: 'Gujarati', bn: 'Bengali', ta: 'Tamil', te: 'Telugu', kn: 'Kannada', ml: 'Malayalam', pa: 'Punjabi' } as Record<string, string>)[lc] ?? lc} message, or remove that language.` });
    if (s.type === 'message') for (const it of s.items) if ((it.kind === 'product' && !(it.catalogId && it.productId)) || (it.kind === 'products' && !(it.catalogId && it.productIds.trim()))) out.push({ step: s.id, level: 'error', text: `“${s.name || 'Message'}”: pick the catalogue and the product(s) to show.` });
    if (s.type === 'message') for (const it of s.items) if (it.kind === 'carousel' && (!it.name || it.cards.filter((c) => c.image.trim()).length < 2)) out.push({ step: s.id, level: 'error', text: `“${nm}”: choose a carousel template and add a picture link on each card.` });
    if (s.type === 'message') for (const it of s.items) if (it.kind === 'template' && !it.name) out.push({ step: s.id, level: 'error', text: `“${nm}”: choose an approved template.` });
    if (s.type === 'foreach' && !s.list.trim()) out.push({ step: s.id, level: 'error', text: `“${nm}”: choose the field that holds the list.` });
    if (s.type === 'foreach' && !s.body) out.push({ step: s.id, level: 'error', text: `“${nm}”: connect the steps to repeat for each item.` });
    if (s.type === 'booking' && !s.text.trim()) out.push({ step: s.id, level: 'error', text: `“${nm}”: add the message shown above the free days.` });
    if (s.type === 'goto' && !s.target) out.push({ step: s.id, level: 'error', text: `“${nm}” doesn't say where to jump.` });
    if (s.type === 'split' && s.branches.reduce((a, b) => a + b.pct, 0) !== 100) out.push({ step: s.id, level: 'warn', text: `“${nm}”: the paths don't add up to 100%.` });
  }
  if (wait >= 1380) out.push({ level: 'warn', text: 'Waits add up to 23 hours or more: after 24 hours from the customer’s last message, only template messages go through.' });
  return out;
}

/** Every field the flow saves or reads (for pickers). */
export function fieldsIn(flow: Flow): string[] {
  const f = new Set<string>();
  for (const s of Object.values(flow.steps)) {
    if (s.type === 'question' && s.saveTo) f.add(s.saveTo);
    if (s.type === 'question' && s.kind === 'collect') for (const c of s.fields ?? []) if (c.key) f.add(c.key);
    if (s.type === 'action') for (const a of s.items) if ((a.kind === 'set_field' || a.kind === 'clear_field') && a.key) f.add(a.key);
    if (s.type === 'action')
      for (const a of s.items) {
        if (a.kind === 'webhook' && a.saveTo) f.add(a.saveTo);
        if (a.kind === 'webhook') for (const m of a.responseMap ?? []) if (m.field) f.add(m.field);
        if (a.kind === 'format' && a.saveTo) f.add(a.saveTo);
        if (a.kind === 'sheets' && a.op === 'lookup' && a.saveRow) for (const c of a.columns) if (c.col) f.add(c.col.toLowerCase().replace(/[^a-z0-9_]+/g, '_'));
      }
    if (s.type === 'question' && s.kind === 'location' && s.saveTo) f.add(`${s.saveTo}_address`);
    if (s.type === 'condition') for (const g of s.groups) for (const c of g.conds) if (c.field.startsWith('var:') && c.field.length > 4) f.add(c.field.slice(4));
  }
  return [...f].sort();
}

// ---------- simulator (phone preview) ----------
export type SimBubble = { id: string; from: 'bot' | 'me' | 'note'; text: string; buttons?: string[]; list?: { button: string; rows: string[] }; media?: { kind: string; url: string }; cta?: { title: string; url: string }; step?: string };
export type SimState = { step: string | null; wait: null | { kind: 'choice' | 'question'; tries: number }; vars: Record<string, string>; ended: boolean };
const validDate = (x: string) => {
  const t = x.trim();
  if (readDate(t)) return true; // 24/12, 25 Dec, kal, monday…
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(t);
  if (m) {
    const d = +m[1], mo = +m[2], y = +m[3] < 100 ? 2000 + +m[3] : +m[3];
    const dt = new Date(Date.UTC(y, mo - 1, d));
    return dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
  }
  return !/^\d+$/.test(t) && !Number.isNaN(Date.parse(t));
};
const VALID: Record<string, (x: string) => boolean> = {
  text: (x) => x.trim().length > 0,
  number: (x) => /^-?\d+([.,]\d+)?$/.test(x.trim()),
  email: (x) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(x.trim()),
  phone: (x) => x.replace(/\D/g, '').length >= 10 && x.replace(/\D/g, '').length <= 15,
  date: validDate,
};
const norm = (s: string) => s.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{M}\p{N} ]+/gu, ' ').replace(/\s+/g, ' ').trim();

export function fillVars(text: string, vars: Record<string, string>) {
  const plain = (k: string) => {
    if (k === 'name') return vars._name ?? '';
    if (k === 'first_name') return (vars._name ?? '').split(' ')[0];
    if (k === 'number' || k === 'phone') return vars._number ?? '';
    return vars[k] ?? '';
  };
  // {{today+3}}, {{now+2h|hh:mm A}}, {{name|there}} as the engine shows them
  return text.replace(/\{\{\s*([a-zA-Z0-9_.]+)\s*(?:([+-])\s*(\d{1,5})\s*([dhm])?)?\s*(?:\|\s*([^{}|]{1,40}?)\s*)?\}\}/g, (_m, k: string, sign?: string, num?: string, unit?: string, pat?: string) => previewExtra(k, sign, num, unit, pat, plain) ?? plain(k));
}

const numOf = (t: string) => { const x = String(t ?? '').replace(/[₹$,\s]/g, ''); return x === '' ? NaN : Number(x); };
function matchCond(c: Cond, vars: Record<string, string>) {
  const now = new Date();
  const raw =
    c.field === 'contact.name' ? vars._name : c.field === 'contact.number' ? vars._number : c.field === 'time.hour' ? String(now.getHours()) : c.field === 'time.weekday' ? ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'][now.getDay()] : vars[c.field.replace(/^var:/, '')];
  const a = (raw ?? '').toLowerCase().trim();
  const b = (c.value ?? '').toLowerCase().trim();
  switch (c.op) {
    case 'is': return a === b || (!Number.isNaN(numOf(a)) && numOf(a) === numOf(b));
    case 'is_not': return !(a === b || (!Number.isNaN(numOf(a)) && numOf(a) === numOf(b)));
    case 'contains': return a.includes(b);
    case 'not_contains': return !a.includes(b);
    case 'starts': return a.startsWith(b);
    case 'gt': return numOf(a) > numOf(b);
    case 'lt': return numOf(a) < numOf(b);
    case 'is_set': return a !== '';
    case 'is_not_set': return a === '';
    case 'between': { const [x, y] = b.split(/\s*(?:,|to|(?<=\d)\s*-)\s*/).map(numOf); return numOf(a) >= x && numOf(a) <= y; }
    case 'ends': return a.endsWith(b);
    case 'in_list': return b.split(',').map((x) => x.trim()).filter(Boolean).includes(a);
    case 'gte': return numOf(a) >= numOf(b);
    case 'lte': return numOf(a) <= numOf(b);
    case 'is_open': return isOpenNow(c.hours);
    case 'is_closed': return !isOpenNow(c.hours);
    default: { // dates: compared as text YYYY-MM-DD in the preview
      const d = (x: string) => { const t = Date.parse(x); return Number.isNaN(t) ? NaN : Math.floor(t / 86400000); };
      const today = Math.floor(Date.now() / 86400000);
      if (c.op === 'date_before') return d(a) < d(b);
      if (c.op === 'date_after') return d(a) > d(b);
      if (c.op === 'date_on') return d(a) === d(b);
      if (c.op === 'within_days') return d(a) - today >= 0 && d(a) - today <= numOf(b);
      if (c.op === 'ago_days') return today - d(a) >= numOf(b);
      return false;
    }
  }
}

function bubblesFor(it: MessageItem, vars: Record<string, string>, step: string): SimBubble[] {
  const id = uid('m');
  if (it.kind === 'media') return [{ id, from: 'bot', text: fillVars(it.caption ?? '', vars), media: { kind: it.media, url: it.url }, step }];
  if (it.kind === 'cta') return [{ id, from: 'bot', text: fillVars(it.text, vars), cta: { title: it.title, url: it.url }, step }];
  if (it.kind === 'template') {
    const body = (it.preview || `Template: ${it.name || '(choose one)'}`).replace(/\{\{\s*(\d+)\s*\}\}/g, (_, k: string) => fillVars(it.params[Number(k) - 1] ?? '', vars));
    const bt = (it.buttons ?? []).map((b) => b.title);
    return [{ id, from: 'bot', text: body, buttons: bt.length ? bt : undefined, step }];
  }
  if (it.kind === 'location') return [{ id, from: 'bot', text: `📍 ${it.name || 'Location'}${it.address ? ` · ${it.address}` : ''}`, step }];
  if (it.kind === 'address_request') return [{ id, from: 'bot', text: `${fillVars(it.text, vars)}\n[🏠 Fill in address]`, step }];
  if (it.kind === 'location_request') return [{ id, from: 'bot', text: `${fillVars(it.text, vars)}\n[📍 Send location]`, step }];
  if (it.kind === 'contact') return [{ id, from: 'bot', text: `👤 ${fillVars(it.name, vars) || 'Contact'} · +${fillVars(it.phone, vars).replace(/\D/g, '')}`, step }];
  if (it.kind === 'list') return [{ id, from: 'bot', text: fillVars(it.text, vars), list: { button: it.button || 'Choose', rows: it.rows.map((r) => r.title) }, step }];
  if (it.kind === 'carousel') return [{ id, from: 'bot', text: `${(it.preview || 'Carousel').replace(/\{\{\s*(\d+)\s*\}\}/g, (_, k: string) => fillVars(it.params?.[Number(k) - 1] ?? '', vars))} · ▤ ${it.cards.length} swipeable cards`, step }];
  if (it.kind === 'product' || it.kind === 'products' || it.kind === 'catalog') return [{ id, from: 'bot', text: `🛍️ ${it.kind === 'catalog' ? 'Catalogue' : it.kind === 'product' ? 'Product' : 'Products'}${it.text ? ` · ${fillVars(it.text, vars)}` : ''}`, step }];
  if (it.kind === 'form') return [{ id, from: 'bot', text: `${fillVars(it.text ?? '', vars) || 'Please fill this form'}\n[📋 ${it.cta || 'Open form'}]`, step }];
  const bt = (it.buttons ?? []).map((b) => b.title);
  if (bt.length > 3) return [{ id, from: 'bot', text: fillVars(it.text, vars), list: { button: 'Choose', rows: bt }, step }];
  return [{ id, from: 'bot', text: fillVars(it.text, vars), buttons: bt.length ? bt : undefined, step }];
}

/** Runs from `from` until the bot waits or ends; returns the new state and bubbles. */
export function simRun(flow: Flow, st: SimState, from: string | null | undefined): { st: SimState; out: SimBubble[] } {
  const out: SimBubble[] = [];
  const s2: SimState = { ...st, vars: { ...st.vars }, wait: null, ended: false };
  let id = from ?? null;
  let guard = 0;
  while (id) {
    if (++guard > 30) { out.push({ id: uid('n'), from: 'note', text: 'Stopped: more than 30 steps in a row (loop?)' }); break; }
    const s = flow.steps[id];
    if (!s) break;
    s2.step = id;
    if (s.type === 'message') {
      for (const it of s.items) out.push(...bubblesFor(it, s2.vars, id));
      if (choiceList(s).length) { s2.wait = { kind: 'choice', tries: 0 }; return { st: s2, out }; }
      id = s.next ?? null;
    } else if (s.type === 'question') {
      const ch = s.kind === 'choice' ? (s.dynamic?.field ? dynSample(s2.vars[s.dynamic.field]) : s.choices ?? []) : [];
      if (s.kind === 'location') out.push({ id: uid('m'), from: 'bot', text: `${fillVars(s.text, s2.vars)}\n[📍 Send location]`, step: id });
      else out.push(
        ch.length > 3 || (ch.length && s.display === 'list')
          ? { id: uid('m'), from: 'bot', text: fillVars(s.text, s2.vars), list: { button: s.listButton || 'Choose', rows: ch.map((c) => c.title) }, step: id }
          : { id: uid('m'), from: 'bot', text: fillVars(s.text, s2.vars), buttons: ch.length ? ch.map((c) => c.title) : s.skip ? [s.skip] : undefined, step: id },
      );
      s2.wait = { kind: 'question', tries: 0 };
      return { st: s2, out };
    } else if (s.type === 'condition') {
      const g = s.groups.find((gr) => (gr.conds.length ? (gr.match === 'any' ? gr.conds.some((c) => matchCond(c, s2.vars)) : gr.conds.every((c) => matchCond(c, s2.vars))) : false));
      id = g ? g.next ?? null : s.otherwise ?? null;
    } else if (s.type === 'action') {
      for (const a of s.items) applyAction(a, s2, out);
      if (s.items.some((a) => a.kind === 'human')) { s2.ended = true; return { st: s2, out }; }
      id = s.next ?? null;
    } else if (s.type === 'delay') {
      out.push({ id: uid('n'), from: 'note', text: `⏱ waits ${s.untilOpen ? 'until you are open' : s.until ? `until ${s.until.field ? `{{${s.until.field}}}` : s.until.date || 'a date'}` : fmtMinutes(s.minutes)} (skipped in preview)` });
      id = s.next ?? null;
    } else if (s.type === 'split') {
      const total = s.branches.reduce((a, b) => a + b.pct, 0) || 1;
      let r = Math.random() * total;
      let pick = s.branches[0];
      for (const b of s.branches) { r -= b.pct; if (r <= 0) { pick = b; break; } }
      id = pick?.next ?? null;
    } else if (s.type === 'foreach') {
      out.push({ id: uid('n'), from: 'note', text: `🔁 repeats “${s.body ? flow.steps[s.body]?.name ?? 'steps' : 'steps'}” for each item in {{${s.list.replace(/[{}]/g, '') || 'list'}}} (skipped in preview)` });
      id = s.next ?? null;
    } else if (s.type === 'booking') {
      out.push({ id: uid('m'), from: 'bot', text: fillVars(s.text, s2.vars), list: { button: 'Pick a day', rows: ['Free days from your Bookings calendar', 'Cancel'] }, step: id });
      out.push({ id: uid('n'), from: 'note', text: '📅 Then free times, then it books (try it on your test number). The preview carries on as “Booked”.' });
      Object.assign(s2.vars, { booking_date: 'Monday, 21 December', booking_time: '10:30 am', booking_service: 'appointment' });
      id = s.next ?? null;
    } else if (s.type === 'goto') id = s.target ?? null;
  }
  s2.ended = true;
  s2.step = null;
  out.push({ id: uid('n'), from: 'note', text: 'Bot finished' });
  return { st: s2, out };
}

function applyAction(a: ActionItem, st: SimState, out: SimBubble[]) {
  if (a.kind === 'set_field' && a.key) { st.vars[a.key] = fillVars(a.value, st.vars); out.push({ id: uid('n'), from: 'note', text: `✎ ${a.key} = ${st.vars[a.key]}` }); }
  if (a.kind === 'clear_field' && a.key) { delete st.vars[a.key]; out.push({ id: uid('n'), from: 'note', text: `✎ ${a.key} cleared` }); }
  if (a.kind === 'human') out.push({ id: uid('n'), from: 'note', text: '👤 Handed over to a human: the bot stays quiet for this contact' });
  if (a.kind === 'webhook') out.push({ id: uid('n'), from: 'note', text: '↗ Details are sent to the other app (not in preview)' });
  if (a.kind === 'format' && a.saveTo) { st.vars[a.saveTo] = fillVars(a.input, st.vars); out.push({ id: uid('n'), from: 'note', text: `✎ ${a.saveTo} = ${st.vars[a.saveTo]} (format not applied in preview)` }); }
  if (a.kind === 'math' && a.key) {
    const cur = parseFloat(st.vars[a.key] ?? '') || 0, v = parseFloat(fillVars(a.value, st.vars)) || 0;
    const r = a.op === 'add' ? cur + v : a.op === 'subtract' ? cur - v : a.op === 'multiply' ? cur * v : a.op === 'divide' ? (v ? cur / v : cur) : v;
    st.vars[a.key] = String(Math.round(r * 100) / 100);
    out.push({ id: uid('n'), from: 'note', text: `✎ ${a.key} = ${st.vars[a.key]}` });
  }
  if (a.kind === 'ticket') { const k = a.saveTo || 'ticket'; st.vars[k] = `${a.prefix ?? ''}${String(a.start ?? 1).padStart(a.pad ?? 4, '0')}`; out.push({ id: uid('n'), from: 'note', text: `✎ ${k} = ${st.vars[k]}` }); }
  if (a.kind === 'agent') out.push({ id: uid('n'), from: 'note', text: `🤖 ${a.agentName || 'The AI agent'} takes the chat.${a.task ? ` Job: ${a.task}` : ''}${a.backWhen ? ` Hands back when: ${a.backWhen}.` : ''} Then the bot continues (not in preview)` });
  if (a.kind === 'start_bot') out.push({ id: uid('n'), from: 'note', text: `↪ ${a.botName || 'Another bot'} starts here (not in preview)` });
  if (['tag', 'crm_field', 'assign', 'close', 'notify', 'wa_send', 'calendly_link', 'optout', 'sheets', 'meta_event', 'typing', 'email', 'list_take', 'list_find', 'list_add'].includes(a.kind)) out.push({ id: uid('n'), from: 'note', text: `⚙ ${actionSummary(a)} (not in preview)` });
}

export function simAnswer(flow: Flow, st: SimState, text: string): { st: SimState; out: SimBubble[] } {
  const s = st.step ? flow.steps[st.step] : null;
  if (!s || !st.wait) return { st, out: [] };
  const ch = choiceList(s);
  const pick = ch.find((c) => norm(c.title) === norm(text));
  if (s.type === 'message') {
    if (pick) return simRun(flow, st, pick.next);
    if (s.otherwise) return simRun(flow, st, s.otherwise);
    return { st, out: [{ id: uid('n'), from: 'note', text: 'Waiting for a button tap' }] };
  }
  if (s.type === 'question' && s.kind === 'collect') {
    const keys = (s.fields ?? []).map((f) => f.key).filter(Boolean);
    const vars = { ...st.vars };
    const first = keys.find((k) => !String(vars[k] ?? '').trim());
    if (first) vars[first] = text.trim();
    const missing = (s.fields ?? []).filter((f) => f.key && !String(vars[f.key] ?? '').trim());
    if (!missing.length) return simRun(flow, { ...st, vars }, s.next);
    const list = missing.map((f) => f.label || f.key).join(', ');
    return { st: { ...st, vars }, out: [{ id: uid('n'), from: 'note', text: `✎ ${first} = ${text.trim()} (the live bot lets the AI read every detail from one message)` }, { id: uid('m'), from: 'bot', text: fillVars((s.ask || 'Thanks! I still need your {missing}.').replace(/\{missing\}/g, list), vars) }] };
  }
  if (s.type === 'question') {
    if (s.skip && norm(text) === norm(s.skip)) return simRun(flow, st, s.next);
    const dyn = s.type === 'question' && s.kind === 'choice' && s.dynamic?.field ? dynSample(st.vars[s.dynamic.field]).find((c) => norm(c.title) === norm(text)) : null;
    const ok = s.kind === 'choice' ? !!(pick || dyn) : s.kind === 'regex' ? (() => { try { return new RegExp(s.pattern || '.+', 'i').test(text.trim()); } catch { return true; } })() : ['location', 'media'].includes(s.kind) ? true : (VALID[s.kind] ?? VALID.text)(text);
    if (ok) {
      const vars = { ...st.vars };
      if (s.saveTo) vars[s.saveTo] = s.kind === 'choice' ? (pick ?? dyn)!.title : s.kind === 'phone' ? text.replace(/\D/g, '') : text.trim();
      const r = simRun(flow, { ...st, vars }, s.kind === 'choice' && pick ? pick.next : s.next);
      return { st: r.st, out: [...(s.saveTo ? [{ id: uid('n'), from: 'note' as const, text: `✎ ${s.saveTo} = ${vars[s.saveTo]}` }] : []), ...r.out] };
    }
    const tries = st.wait.tries + 1;
    if (tries >= Math.max(1, s.attempts ?? 2)) return simRun(flow, st, s.noMatch);
    return { st: { ...st, wait: { ...st.wait, tries } }, out: [{ id: uid('m'), from: 'bot', text: fillVars(s.retry || "Sorry, I didn't get that. Please try again.", st.vars) }] };
  }
  return { st, out: [] };
}

/** Options a "choices from a field" question would show, for the preview. */
function dynSample(raw: string | undefined): Choice[] {
  let list: unknown = raw;
  try { list = raw ? JSON.parse(raw) : null; } catch { list = String(raw ?? '').split(/\n|,/); }
  if (!Array.isArray(list) || !list.length) list = ['Option 1', 'Option 2', 'Option 3'];
  return (list as unknown[]).slice(0, 10).map((x, i) => ({ id: `d${i}`, title: String(typeof x === 'object' && x ? (x as Record<string, unknown>).title ?? (x as Record<string, unknown>).name ?? JSON.stringify(x) : x).trim().slice(0, 24), next: null }));
}

// ---------- starters ----------
export type Starter = { key: string; name: string; blurb: string; /** Small picture for the gallery. */ emoji?: string; /** What it is for, to group the gallery. */ group?: 'Start' | 'Sales' | 'Support' | 'Engage'; build: () => { flow: Flow; triggers: Triggers } };
const kw = (...words: string[]): Triggers => ({ keywords: [{ id: uid('k'), match: 'is', words }], fallback: false, fallbackEvery: 60, anyMessage: false });

export const STARTERS: Starter[] = [
  { key: 'blank', name: 'Start from blank', blurb: 'An empty canvas with one message', build: () => { const f: Flow = { start: null, steps: {} }; const s = newStep('message', f); f.steps[s.id] = s; f.start = s.id; return { flow: f, triggers: kw() }; } },
  {
    key: 'welcome',
    name: 'Welcome menu',
    emoji: '👋',
    group: 'Start',
    blurb: 'Greets people and offers 3 choices',
    build: () => {
      const a = uid('s'), b = uid('s'), c = uid('s'), d = uid('s'), h = uid('s');
      const flow: Flow = {
        start: a,
        steps: {
          [a]: { id: a, name: 'Welcome', type: 'message', items: [{ id: uid('i'), kind: 'text', text: 'Hi {{first_name}} 👋 Welcome! How can we help you today?', buttons: [
            { id: uid('c'), title: 'Our programs', next: b }, { id: uid('c'), title: 'Prices', next: c }, { id: uid('c'), title: 'Talk to us', next: d }] }] },
          [b]: { id: b, name: 'Programs', type: 'message', items: [{ id: uid('i'), kind: 'text', text: 'Here are our programs: …', buttons: [] }], next: null },
          [c]: { id: c, name: 'Prices', type: 'message', items: [{ id: uid('i'), kind: 'text', text: 'Our prices start at …', buttons: [] }], next: null },
          [d]: { id: d, name: 'Ask for a human', type: 'message', items: [{ id: uid('i'), kind: 'text', text: 'Sure! Someone from our team will reply here shortly 🙂', buttons: [] }], next: h },
          [h]: { id: h, name: 'Hand over', type: 'action', items: [{ id: uid('a'), kind: 'human', hours: 12 }], next: null },
        },
      };
      return { flow, triggers: kw('hi', 'hello', 'menu') };
    },
  },
  {
    key: 'lead',
    name: 'Lead qualifier',
    emoji: '🔥',
    group: 'Sales',
    blurb: 'Asks name, city and interest, then hands over hot leads',
    build: () => {
      const a = uid('s'), b = uid('s'), c = uid('s'), d = uid('s'), e = uid('s'), f2 = uid('s'), g = uid('s');
      const yes = uid('c'), later = uid('c');
      const flow: Flow = {
        start: a,
        steps: {
          [a]: { id: a, name: 'Ask name', type: 'question', kind: 'text', text: 'Hi! May I know your name?', saveTo: 'lead_name', crmField: 'lead_name', retry: 'Please type your name.', attempts: 2, expiry: 1440, next: b, noMatch: null, noInput: null },
          [b]: { id: b, name: 'Ask city', type: 'question', kind: 'text', text: 'Thanks {{lead_name}}! Which city are you from?', saveTo: 'city', crmField: 'city', retry: 'Please type your city.', attempts: 2, expiry: 1440, next: c, noMatch: null, noInput: null },
          [c]: { id: c, name: 'Interest', type: 'question', kind: 'choice', text: 'When would you like to start?', choices: [{ id: yes, title: 'This month', next: d }, { id: later, title: 'Later', next: e }], saveTo: 'start_when', retry: 'Please tap one of the options.', attempts: 2, expiry: 1440, next: null, noMatch: null, noInput: null },
          [d]: { id: d, name: 'Hot lead', type: 'message', items: [{ id: uid('i'), kind: 'text', text: 'Great! Our team will call you today 📞', buttons: [] }], next: f2 },
          [f2]: { id: f2, name: 'Hand over', type: 'action', items: [{ id: uid('a'), kind: 'crm_field', key: 'lead_status', value: 'hot' }, { id: uid('a'), kind: 'tag', op: 'add', tags: ['Hot lead'] }, { id: uid('a'), kind: 'human', hours: 24 }], next: null },
          [e]: { id: e, name: 'Later', type: 'message', items: [{ id: uid('i'), kind: 'text', text: 'No problem! We will keep you posted.', buttons: [] }], next: g },
          [g]: { id: g, name: 'Mark warm', type: 'action', items: [{ id: uid('a'), kind: 'crm_field', key: 'lead_status', value: 'warm' }, { id: uid('a'), kind: 'tag', op: 'add', tags: ['Warm lead'] }], next: null },
        },
      };
      return { flow, triggers: kw('interested', 'info') };
    },
  },
  {
    key: 'webinar',
    name: 'Webinar registration',
    emoji: '🎥',
    group: 'Engage',
    blurb: 'Collects an email, confirms and sends the link',
    build: () => {
      const a = uid('s'), b = uid('s'), c = uid('s'), n = uid('s');
      const flow: Flow = {
        start: a,
        steps: {
          [a]: { id: a, name: 'Invite', type: 'message', items: [{ id: uid('i'), kind: 'text', text: 'Hi {{first_name}}! Want to join our free webinar this Sunday?', buttons: [{ id: uid('c'), title: 'Yes, register me', next: b }, { id: uid('c'), title: 'Not now', next: n }] }] },
          [b]: { id: b, name: 'Email', type: 'question', kind: 'email', text: 'Lovely! Please share your email so we can send the joining link.', saveTo: 'email', retry: 'That doesn’t look like an email. Please try again.', attempts: 2, expiry: 1440, next: c, noMatch: n, noInput: null },
          [c]: { id: c, name: 'Confirm', type: 'message', items: [{ id: uid('i'), kind: 'cta', text: 'You are registered ✅ See you on Sunday!', title: 'Add to calendar', url: 'https://example.com' }], next: null },
          [n]: { id: n, name: 'Maybe later', type: 'message', items: [{ id: uid('i'), kind: 'text', text: 'No worries! Reply WEBINAR any time to register.', buttons: [] }], next: null },
        },
      };
      return { flow, triggers: kw('webinar') };
    },
  },
  {
    key: 'appointment',
    name: 'Book an appointment',
    blurb: 'Asks name, day and time, saves the request and hands it to your team',
    emoji: '📅',
    group: 'Sales',
    build: () => {
      const a = uid('s'), b = uid('s'), c = uid('s'), d = uid('s'), e = uid('s');
      const flow: Flow = {
        start: a,
        steps: {
          [a]: { id: a, name: 'Ask name', type: 'question', kind: 'text', text: 'Hi! Happy to book a slot for you 🙂 May I know your name?', saveTo: 'lead_name', crmField: 'lead_name', retry: 'Please type your name.', attempts: 2, expiry: 1440, next: b, noMatch: null, noInput: null },
          [b]: { id: b, name: 'Which day', type: 'question', kind: 'choice', text: 'Thanks {{lead_name}}! Which day suits you?', choices: [{ id: uid('c'), title: 'Today', next: c }, { id: uid('c'), title: 'Tomorrow', next: c }, { id: uid('c'), title: 'Later this week', next: c }], saveTo: 'appt_day', retry: 'Please tap one of the options.', attempts: 2, expiry: 1440, next: null, noMatch: null, noInput: null },
          [c]: { id: c, name: 'Which time', type: 'question', kind: 'choice', text: 'And what time of day?', choices: [{ id: uid('c'), title: 'Morning', next: d }, { id: uid('c'), title: 'Afternoon', next: d }, { id: uid('c'), title: 'Evening', next: d }], saveTo: 'appt_time', retry: 'Please tap one of the options.', attempts: 2, expiry: 1440, next: null, noMatch: null, noInput: null },
          [d]: { id: d, name: 'Request noted', type: 'message', items: [{ id: uid('i'), kind: 'text', text: 'Done ✅ We have noted {{appt_day}}, {{appt_time}}. Our team will confirm the exact time here shortly.', buttons: [] }], next: e },
          [e]: { id: e, name: 'Save and hand over', type: 'action', items: [{ id: uid('a'), kind: 'crm_field', key: 'appointment', value: '{{appt_day}}, {{appt_time}}' }, { id: uid('a'), kind: 'tag', op: 'add', tags: ['Appointment request'] }, { id: uid('a'), kind: 'human', hours: 12 }], next: null },
        },
      };
      return { flow, triggers: kw('book', 'appointment', 'slot') };
    },
  },
  {
    key: 'faq',
    name: 'FAQ menu',
    blurb: 'A list of common questions with answers, and a way back to the menu',
    emoji: '❓',
    group: 'Support',
    build: () => {
      const m = uid('s'), t = uid('s'), l = uid('s'), f = uid('s'), h = uid('s'), hh = uid('s');
      const back = () => [{ id: uid('c'), title: 'Main menu', next: m }, { id: uid('c'), title: 'Talk to us', next: h }];
      const flow: Flow = {
        start: m,
        steps: {
          [m]: { id: m, name: 'FAQ menu', type: 'question', kind: 'choice', display: 'list', listButton: 'See questions', text: 'Hi {{first_name}} 👋 What would you like to know?', choices: [
            { id: uid('c'), title: 'Timings', next: t }, { id: uid('c'), title: 'Location', next: l }, { id: uid('c'), title: 'Fees', next: f }, { id: uid('c'), title: 'Talk to us', next: h }], saveTo: 'faq_topic', retry: 'Please pick one from the list.', attempts: 2, expiry: 1440, next: null, noMatch: h, noInput: null },
          [t]: { id: t, name: 'Timings', type: 'message', items: [{ id: uid('i'), kind: 'text', text: 'We are open Monday to Saturday, 10 am to 7 pm.', buttons: back() }] },
          [l]: { id: l, name: 'Location', type: 'message', items: [{ id: uid('i'), kind: 'text', text: 'You can find us at: (your address here).', buttons: back() }] },
          [f]: { id: f, name: 'Fees', type: 'message', items: [{ id: uid('i'), kind: 'text', text: 'Our fees start at ₹… Ask us for the full price list.', buttons: back() }] },
          [h]: { id: h, name: 'Talk to us', type: 'message', items: [{ id: uid('i'), kind: 'text', text: 'Sure! Someone from our team will reply here shortly 🙂', buttons: [] }], next: hh },
          [hh]: { id: hh, name: 'Hand over', type: 'action', items: [{ id: uid('a'), kind: 'human', hours: 12 }], next: null },
        },
      };
      return { flow, triggers: kw('faq', 'help', 'questions') };
    },
  },
  {
    key: 'feedback',
    name: 'Feedback and rating',
    blurb: 'Asks for a rating; happy customers get your review link, unhappy ones reach your team',
    emoji: '⭐',
    group: 'Engage',
    build: () => {
      const a = uid('s'), c = uid('s'), good = uid('s'), bad = uid('s'), why = uid('s'), thanks = uid('s'), save = uid('s');
      const flow: Flow = {
        start: a,
        steps: {
          [a]: { id: a, name: 'Ask rating', type: 'question', kind: 'choice', display: 'list', listButton: 'Rate us', text: 'Hi {{first_name}}! How was your experience with us?', choices: [
            { id: uid('c'), title: '5 - Excellent', next: c }, { id: uid('c'), title: '4 - Good', next: c }, { id: uid('c'), title: '3 - Okay', next: c }, { id: uid('c'), title: '2 - Poor', next: c }, { id: uid('c'), title: '1 - Very poor', next: c }], saveTo: 'rating', crmField: 'rating', retry: 'Please pick a rating from the list.', attempts: 2, expiry: 2880, next: null, noMatch: null, noInput: null },
          [c]: { id: c, name: 'Happy?', type: 'condition', groups: [{ id: uid('g'), match: 'any', conds: [{ field: 'var:rating', op: 'starts', value: '5' }, { field: 'var:rating', op: 'starts', value: '4' }], next: good }], otherwise: bad },
          [good]: { id: good, name: 'Thank you', type: 'message', items: [{ id: uid('i'), kind: 'cta', text: 'Thank you so much 🙏 It would mean a lot if you shared this on Google.', title: 'Leave a review', url: 'https://g.page/r/your-review-link' }], next: null },
          [bad]: { id: bad, name: 'Sorry', type: 'message', items: [{ id: uid('i'), kind: 'text', text: 'We are sorry it wasn’t great 😔', buttons: [] }], next: why },
          [why]: { id: why, name: 'What went wrong', type: 'question', kind: 'text', text: 'Could you tell us what went wrong? Our team will look into it personally.', saveTo: 'feedback', crmField: 'feedback', retry: 'Please type a few words.', attempts: 2, expiry: 2880, next: thanks, noMatch: thanks, noInput: null },
          [thanks]: { id: thanks, name: 'Thanks for telling us', type: 'message', items: [{ id: uid('i'), kind: 'text', text: 'Thank you for telling us 🙏 Someone from our team will get back to you here soon.', buttons: [] }], next: save },
          [save]: { id: save, name: 'Flag for the team', type: 'action', items: [{ id: uid('a'), kind: 'tag', op: 'add', tags: ['Unhappy customer'] }, { id: uid('a'), kind: 'human', hours: 24 }], next: null },
        },
      };
      return { flow, triggers: kw('feedback', 'rate') };
    },
  },
  {
    key: 'hours',
    name: 'Office-hours reply',
    blurb: 'Answers messages nothing else matched: “we’ll reply soon” during hours, “we’re closed” after',
    emoji: '🕘',
    group: 'Support',
    build: () => {
      const c = uid('s'), open = uid('s'), closed = uid('s');
      const flow: Flow = {
        start: c,
        steps: {
          [c]: { id: c, name: 'Open now?', type: 'condition', groups: [{ id: uid('g'), match: 'all', conds: [{ field: 'time.hour', op: 'between', value: '10, 18' }, { field: 'time.weekday', op: 'is_not', value: 'sun' }], next: open }], otherwise: closed },
          [open]: { id: open, name: 'We are open', type: 'message', items: [{ id: uid('i'), kind: 'text', text: 'Thanks for your message 🙂 Someone from our team will reply here shortly.', buttons: [] }], next: null },
          [closed]: { id: closed, name: 'We are closed', type: 'message', items: [{ id: uid('i'), kind: 'text', text: 'Thanks for writing to us! We are closed right now (open Mon–Sat, 10 am–7 pm). We will reply first thing when we open.', buttons: [] }], next: null },
        },
      };
      return { flow, triggers: { keywords: [], fallback: true, fallbackEvery: 360, anyMessage: false } };
    },
  },
  {
    key: 'order',
    name: 'Order help',
    blurb: 'Asks the order number and what they need, then hands it to your team',
    emoji: '📦',
    group: 'Support',
    build: () => {
      const a = uid('s'), b = uid('s'), done = uid('s'), act = uid('s');
      const flow: Flow = {
        start: a,
        steps: {
          [a]: { id: a, name: 'Order number', type: 'question', kind: 'text', text: 'Sure, I can help with your order. What is your order number?', saveTo: 'order_id', crmField: 'order_id', retry: 'Please type your order number.', attempts: 2, expiry: 1440, next: b, noMatch: null, noInput: null },
          [b]: { id: b, name: 'What they need', type: 'question', kind: 'choice', text: 'Thanks! What do you need help with?', choices: [{ id: uid('c'), title: 'Where is my order', next: done }, { id: uid('c'), title: 'Change or cancel', next: done }, { id: uid('c'), title: 'Something else', next: done }], saveTo: 'order_issue', crmField: 'order_issue', retry: 'Please tap one of the options.', attempts: 2, expiry: 1440, next: null, noMatch: null, noInput: null },
          [done]: { id: done, name: 'We are on it', type: 'message', items: [{ id: uid('i'), kind: 'text', text: 'Got it ✅ Order {{order_id}}: {{order_issue}}. Our team will update you here shortly.', buttons: [] }], next: act },
          [act]: { id: act, name: 'Hand over', type: 'action', items: [{ id: uid('a'), kind: 'tag', op: 'add', tags: ['Order help'] }, { id: uid('a'), kind: 'human', hours: 12 }], next: null },
        },
      };
      return { flow, triggers: kw('order', 'track', 'delivery') };
    },
  },
  {
    key: 'offer',
    name: 'Offer follow-up',
    blurb: 'Shares an offer; interested people are tagged and passed to your team',
    emoji: '🎁',
    group: 'Sales',
    build: () => {
      const a = uid('s'), yes = uid('s'), no = uid('s'), yesA = uid('s'), noA = uid('s');
      const flow: Flow = {
        start: a,
        steps: {
          [a]: { id: a, name: 'The offer', type: 'message', items: [{ id: uid('i'), kind: 'text', text: 'Hi {{first_name}}! 🎁 This week only: (your offer here). Would you like the details?', buttons: [{ id: uid('c'), title: 'Yes, tell me', next: yes }, { id: uid('c'), title: 'Not now', next: no }] }] },
          [yes]: { id: yes, name: 'Interested', type: 'message', items: [{ id: uid('i'), kind: 'text', text: 'Wonderful! Our team will share the details with you here shortly.', buttons: [] }], next: yesA },
          [yesA]: { id: yesA, name: 'Tag and hand over', type: 'action', items: [{ id: uid('a'), kind: 'tag', op: 'add', tags: ['Offer interested'] }, { id: uid('a'), kind: 'crm_field', key: 'lead_status', value: 'hot' }, { id: uid('a'), kind: 'human', hours: 24 }], next: null },
          [no]: { id: no, name: 'Not now', type: 'message', items: [{ id: uid('i'), kind: 'text', text: 'No problem 🙂 Reply OFFER any time if you change your mind.', buttons: [] }], next: noA },
          [noA]: { id: noA, name: 'Tag', type: 'action', items: [{ id: uid('a'), kind: 'tag', op: 'add', tags: ['Offer not now'] }], next: null },
        },
      };
      return { flow, triggers: kw('offer') };
    },
  },
];

/**
 * Bots made before trigger cards existed keep their keywords and default reply
 * in the bot settings: turn those into trigger cards leading to the first step.
 */
export function withTriggers(flow: Flow, legacy?: Triggers): Flow {
  if (flow.triggers?.length || !legacy) return flow;
  const to = flow.start ?? null;
  const t: Trigger[] = [
    ...legacy.keywords.filter((k) => k.words.length).map((k): Trigger => ({ id: uid('t'), kind: 'keyword', match: k.match, words: k.words, next: to })),
    ...(legacy.anyMessage ? [{ id: uid('t'), kind: 'any', next: to } as Trigger] : []),
    ...(legacy.fallback ? [{ id: uid('t'), kind: 'no_match', every: legacy.fallbackEvery, next: to } as Trigger] : []),
  ];
  return t.length ? { ...flow, triggers: t } : flow;
}

/** One line describing an action, for cards and the preview. */
const VAR_WORDS: Record<string, string> = { name: 'their name', first_name: 'their first name', number: 'their number', phone: 'their number', today: 'today’s date', tomorrow: 'tomorrow’s date', now: 'the time now', time: 'the time', weekday: 'the weekday', last_message: 'their last message', payment_link: 'the payment link', ticket: 'the ticket number' };
/** A saved field's key in plain words: lead_status → “Lead status”. */
export const plainField = (k?: string) => { const x = String(k ?? '').replace(/^var:/, '').replace(/[{}]/g, '').replace(/[_.]+/g, ' ').trim(); return x ? x[0].toUpperCase() + x.slice(1) : 'a field'; };
/** Text with {{fields}} shown as plain words: “Hi {{lead_name}}” → “Hi [Lead name]”. */
export const plainVars = (t?: string) => String(t ?? '').replace(/\{\{\s*([a-zA-Z0-9_.]+)\s*(?:[+-]\s*\d{1,5}\s*[dhm]?)?\s*(?:\|[^{}]{1,40})?\}\}/g, (_m, k: string) => `[${VAR_WORDS[k] ?? plainField(k)}]`);

export function actionSummary(a: ActionItem): string {
  switch (a.kind) {
    case 'set_field': return a.key ? `Remember ${plainField(a.key)}: ${plainVars(a.value) || '(empty)'}` : 'Remember a detail (choose the field)';
    case 'clear_field': return `Clear ${plainField(a.key)}`;
    case 'human': return `Hand over to a human (bot quiet ${a.hours ?? 12}h)`;
    case 'tag': return `${a.op === 'add' ? 'Add' : 'Remove'} tag${a.tags.length > 1 ? 's' : ''} ${a.tags.join(', ') || '(none yet)'}`;
    case 'crm_field': return a.key ? `Save on the contact: ${plainField(a.key)} = ${plainVars(a.value) || '(empty)'}` : 'Save on the contact (choose the field)';
    case 'assign': return `Assign to ${a.memberName || 'a teammate'}`;
    case 'close': return 'Close the chat';
    case 'board': return a.column ? `Move to ${a.column}${a.boardLabel ? ` on ${a.boardLabel}` : ''}` : 'Move on the board';
    case 'start_bot': return `Start bot “${a.botName || 'choose one'}”`;
    case 'agent': return `Hand over to AI agent ${a.agentName || '…'}`;
    case 'email': return `Email ${a.to || '…'}: ${a.subject || ''}`;
    case 'ticket': return `Ticket number like ${a.prefix ?? ''}${'0'.repeat(Math.max(0, (a.pad ?? 4) - 1))}1`;
    case 'list_take': return `Give the next ${a.list ? plainField(a.list).toLowerCase() : 'item'}${a.col ? ` where ${a.col} is ${plainVars(a.value) || '…'}` : ''}`;
    case 'list_find': return `Look up ${a.col || '…'} “${plainVars(a.value) || '…'}” in ${a.list ? plainField(a.list).toLowerCase() : 'a list'}`;
    case 'list_add': return `Add a row to ${a.list || 'a list'}`;
    case 'math': return `${({ add: 'Add', subtract: 'Subtract', multiply: 'Multiply', divide: 'Divide', set: 'Set' } as Record<string, string>)[a.op]} ${plainVars(a.value)} ${a.op === 'set' ? 'as' : a.op === 'add' ? 'to' : a.op === 'subtract' ? 'from' : 'on'} ${plainField(a.key)}`;
    case 'notify': return `Alert ${a.to.length || 'no'} team number${a.to.length === 1 ? '' : 's'}`;
    case 'optout': return 'Opt the contact out';
    case 'wa_send': return `Send WhatsApp to ${a.toMode === 'field' ? `the number in ${plainField(a.field || '') || 'a field'}` : a.toMode === 'team' ? a.memberName || 'a teammate' : a.to ? showWaNumber(a.to) : 'another number'}${a.useText ? '' : a.template?.name ? `: ${a.template.name.replace(/_/g, ' ')}` : ''}`;
    case 'calendly_link': return `Send Calendly link${a.eventName ? `: ${a.eventName}` : ''}`;
    case 'sheets': return `${a.op === 'lookup' ? 'Find a row in' : a.op === 'update' ? 'Update a row in' : 'Add a row to'} ${a.sheetTitle || 'Google Sheet'}${a.sheet ? ` · ${a.sheet}` : ''}`;
    case 'format': return `Tidy up the text, save as ${plainField(a.saveTo)}`;
    case 'typing': return `Show “typing…” for ${a.seconds ?? 2}s`;
    case 'meta_event': return `Tell Meta: ${a.event}`;
    case 'webhook': { const host = a.url ? (() => { try { return new URL(a.url).host; } catch { return ''; } })() : ''; return /pabbly/i.test(host) || (a as { provider?: string }).provider === 'pabbly' ? 'Sends to Pabbly' : /zapier/i.test(host) ? 'Sends to Zapier' : /make\.com|integromat/i.test(host) ? 'Sends to Make' : host ? `Sends to ${host}` : 'Send to another app (add its link)'; }
    default: return 'Action';
  }
}

/** Names the builder gives action steps by itself (so they can be renamed from their contents). */
const AUTO_ACTION_NAMES = new Set(['', 'action', 'actions', 'tag', 'crm field', 'save field', 'clear field', 'assign', 'close chat', 'hand over', 'alert team', 'opt out', 'google sheet', 'format', 'typing', 'meta event', 'webhook', 'send to another app', 'pause automation', 'stay in this bot']);
const CRM_KINDS = new Set(['tag', 'crm_field', 'assign', 'close', 'set_field', 'clear_field']);
/** True when an action step still has a name the builder chose, not one the person typed. */
export const isAutoActionName = (name?: string) => AUTO_ACTION_NAMES.has((name ?? '').trim().toLowerCase()) || /^crm: \d+ changes$/i.test((name ?? '').trim()) || / \+ \d+ more$/.test(name ?? '');
/** A name for an action step from what it does: "Add tag Hot lead", "CRM: 5 changes", "Alert team + 1 more". */
export function actionStepTitle(items: ActionItem[]): string {
  if (!items.length) return 'Action';
  if (items.length === 1) return actionSummary(items[0]).slice(0, 48);
  if (items.every((a) => CRM_KINDS.has(a.kind))) return `CRM: ${items.length} changes`;
  return `${actionSummary(items[0]).slice(0, 36)} + ${items.length - 1} more`;
}

/** Every step a trigger starts, in order: its first connection, then the extra ones. */
export const triggerTargets = (t: Trigger): { key: string; next: string | null }[] => [
  { key: 'next', next: t.next ?? null },
  ...(t.more ?? []).map((m, i) => ({ key: `more:${i}`, next: m || null })),
];
/** Points a trigger's connection (`next` or `more:i`) at a step; null removes an extra one. */
export function setTriggerOut(t: Trigger, key: string, to: string | null): Trigger {
  if (key === 'next') return { ...t, next: to };
  if (key === 'more:new') return to ? { ...t, more: [...(t.more ?? []), to] } : t;
  const i = Number(key.split(':')[1]);
  const more = [...(t.more ?? [])];
  if (to) more[i] = to; else more.splice(i, 1);
  return { ...t, more };
}


// ---------- data a step can use: only what earlier steps (and the trigger) have produced ----------
export type DataItem = { field: string; label: string; sample?: string; group: 'contact' | 'trigger' | 'step'; source: string; stepId?: string };
const slugField = (c: string) => c.toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);
export const CONTACT_DATA: DataItem[] = [
  { field: 'first_name', label: 'First name', sample: 'Rahul', group: 'contact', source: 'The contact' },
  { field: 'name', label: 'Full name', sample: 'Rahul Sharma', group: 'contact', source: 'The contact' },
  { field: 'number', label: 'Phone number', sample: '919876543210', group: 'contact', source: 'The contact' },
  { field: 'last_message', label: 'Their last message', sample: 'Hi, I want details', group: 'contact', source: 'The contact' },
  { field: 'now', label: 'Date and time now', sample: '18 Dec, 2:09 pm', group: 'contact', source: 'The contact' },
  { field: 'today', label: 'Today’s date', sample: '2026-12-18', group: 'contact', source: 'The contact' },
  { field: 'tomorrow', label: 'Tomorrow’s date', sample: '2026-12-19', group: 'contact', source: 'The contact' },
  { field: 'time', label: 'Time now', sample: '14:09', group: 'contact', source: 'The contact' },
  { field: 'weekday', label: 'Day of the week', sample: 'Friday', group: 'contact', source: 'The contact' },
];
const QUESTION_SAMPLE: Record<string, string> = { email: 'rahul@example.com', phone: '919876543210', number: '25', date: '25 Dec 2026', text: 'Their answer', location: '19.8762,75.3433', media: 'file link', choice: 'The option they tap' };
/** What one step puts into the contact's fields (name shown, sample value). */
export function producedBy(s: Step): { field: string; label: string; sample?: string }[] {
  const out: { field: string; label: string; sample?: string }[] = [];
  if (s.type === 'question' && s.kind === 'collect') for (const c of s.fields ?? []) if (c.key) out.push({ field: c.key, label: `${c.label || prettyName(c.key)} (collected)`, sample: undefined });
  if (s.type === 'question' && s.saveTo) {
    const q = (s.text || '').replace(/\s+/g, ' ').slice(0, 36);
    out.push({ field: s.saveTo, label: q ? `Answer to “${q}”` : prettyName(s.saveTo), sample: QUESTION_SAMPLE[s.kind] ?? 'Their answer' });
    if (s.kind === 'address') for (const [k, l, v] of [['pincode', 'PIN code', '431001'], ['city', 'City', 'Aurangabad'], ['state', 'State', 'Maharashtra'], ['house', 'House / flat', 'B-12'], ['area', 'Area', 'CIDCO'], ['street', 'Street', 'Jalna Road']]) out.push({ field: `${s.saveTo}_${k}`, label: `${l} (from the address)`, sample: v });
    if (s.kind === 'location') out.push({ field: `${s.saveTo}_address`, label: 'Address of the location', sample: 'Chhatrapati Sambhajinagar' });
    if (s.multi) out.push({ field: `${s.saveTo}_count`, label: 'How many messages they sent', sample: '3' });
  }
  if (s.type === 'action')
    for (const a of s.items) {
      if (a.kind === 'set_field' && a.key) out.push({ field: a.key, label: prettyName(a.key), sample: a.value && !a.value.includes('{{') ? a.value : undefined });
      if (a.kind === 'format' && a.saveTo) out.push({ field: a.saveTo, label: `${prettyName(a.saveTo)} (formatted)` });
      if (a.kind === 'webhook') {
        if (a.saveTo) out.push({ field: a.saveTo, label: 'Whole reply from the other app' });
        for (const m of a.responseMap ?? []) if (m.field) out.push({ field: m.field, label: prettyName(m.field), sample: a.samples?.[m.field] });
      }
      if (a.kind === 'sheets' && a.op === 'lookup' && a.saveRow) {
        const seen = Object.entries(a.samples ?? {});
        if (seen.length) for (const [f, v] of seen) out.push({ field: f, label: `${prettyName(f)} (from the sheet row)`, sample: v });
        else out.push({ field: '', label: 'Columns of the sheet appear here after you test this step' });
      }
      if (a.kind === 'ai_reply' && a.saveTo) out.push({ field: a.saveTo, label: 'The AI’s answer' });
      if (a.kind === 'ai_intent') out.push({ field: a.saveTo || 'intent', label: 'What they want (intent)', sample: a.intents?.[0] });
      if (a.kind === 'ai_language') out.push({ field: a.saveTo || 'language', label: 'Their language', sample: 'Hindi' });
      if (a.kind === 'rzp_link') out.push({ field: a.saveTo || 'payment_link', label: 'Razorpay payment link', sample: 'https://rzp.io/i/abc123' });
      if (a.kind === 'rzp_order') out.push({ field: a.saveTo || 'order_id', label: 'Razorpay order id', sample: 'order_Nabc123' });
      if (a.kind === 'rzp_refund') { out.push({ field: 'refund_id', label: 'Refund id', sample: 'rfnd_abc123' }); out.push({ field: 'refund_status', label: 'Refund status', sample: 'processed' }); }
      if (a.kind === 'rzp_payment') for (const [f, l, s] of [['pay_status', 'Payment status', 'captured'], ['pay_amount', 'Payment amount', '499'], ['pay_method', 'Payment method', 'upi'], ['pay_email', 'Payer email', 'a@b.com']]) out.push({ field: f, label: l, sample: s });
      if (a.kind === 'ticket') out.push({ field: a.saveTo || 'ticket', label: 'Ticket number', sample: `${a.prefix ?? ''}${String(a.start ?? 1).padStart(a.pad ?? 4, '0')}` });
      if (a.kind === 'list_take' || a.kind === 'list_find') {
        const pre = a.saveTo ? `${a.saveTo}_` : '';
        for (const c of a.cols ?? []) out.push({ field: `${pre}${c}`, label: `${prettyName(c)} (from the ${a.list} list)` });
        if (a.kind === 'list_find') out.push({ field: `${pre}found`, label: `Found in ${a.list || 'the list'}? (yes / no)`, sample: 'yes' });
      }
      if (a.kind === 'ai_extract') for (const f of a.fields ?? []) if (f) out.push({ field: slugField(f), label: `${prettyName(f)} (found by AI)` });
    }
  return out;
}
const prettyName = (f: string) => f.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
function triggerData(t: Trigger): DataItem[] {
  const src = t.title ?? TRIGGER_DATA_SRC[t.kind] ?? 'The trigger';
  const mk = (field: string, label: string, sample?: string): DataItem => ({ field, label, sample, group: 'trigger', source: src, stepId: t.id });
  if (t.kind === 'ctwa') return [mk('ad_headline', 'Headline of the ad they clicked', 'Genius Baby Masterclass'), mk('ad_id', 'Ad id', '1200000000000'), mk('ad_url', 'Link of the ad', 'https://fb.me/…'), mk('ad_source', 'Where it was clicked (ad or post)', 'ad')];
  if (t.kind === 'order' && (t.statuses ?? []).includes('abandoned')) return [mk('cart_url', 'Link to finish the order', 'https://shop…/checkout'), mk('order_items', 'Items in the cart', '2 × Cotton kurta'), mk('order_total', 'Cart total', '1499'), mk('cart_completed', 'Did they order since? (yes / no)', 'no'), mk('order_id', 'Order number', '#1042'), mk('order_status', 'Order status', 'paid')];
  if (t.kind === 'order') return [mk('order_id', 'Order number', '#1042'), mk('order_total', 'Order total', '1499'), mk('order_currency', 'Currency', 'INR'), mk('order_status', 'Order status', 'paid'), mk('order_items', 'Items ordered', '2 × Cotton kurta'), mk('order_url', 'Order link', 'https://shop…'), mk('order_tracking', 'Tracking link', 'https://track…'), ...Object.entries(t.samples ?? {}).filter(([k]) => !k.startsWith('order_')).map(([k, v]) => mk(k, prettyName(k), v))];
  if (t.kind === 'missed_call') return [mk('call_time', 'Time of the call', '18 Dec, 2:09 pm'), mk('call_to', 'Number they called', '918000000000')];
  if (t.kind === 'phone_received') return [mk('phone_found', 'The phone number they sent', '919876543210')];
  if (t.kind === 'webhook') {
    const seen = Object.entries(t.samples ?? {}).map(([k, v]) => mk(k, prettyName(k), v));
    if (t.provider === 'razorpay' || t.preset) {
      const base = [['amount', 'Amount paid', '999'], ['currency', 'Currency', 'INR'], ['status', 'Payment status', t.preset === 'payment_failed' ? 'failed' : 'captured'], ['ref', 'Payment id', 'pay_ABC123'], ['order_id', 'Order id', 'order_XYZ'], ['email', 'Customer email', 'name@example.com'], ['method', 'Payment method', 'upi'], ['error', 'Reason it failed', '']] as const;
      return [...base.filter(([k]) => !seen.find((x) => x.field === k)).map(([k, l, v]) => mk(k, l, v || undefined)), ...seen];
    }
    return seen;
  }
  return [];
}
const TRIGGER_DATA_SRC: Record<string, string> = { order: 'Order', missed_call: 'Missed call', ctwa: 'Click-to-WhatsApp ad', phone_received: 'Phone number received', webhook: 'Another app' };
/** Everything the step `stepId` can use: contact basics, data from the trigger that leads here, and answers from steps before it. */
export function availableData(flow: Flow, stepId: string): DataItem[] {
  const pred = new Map<string, string[]>();
  const link = (from: string, to?: string | null) => { if (to) { const l = pred.get(to) ?? []; l.push(from); pred.set(to, l); } };
  for (const t of flow.triggers ?? []) for (const x of triggerTargets(t)) link(t.id, x.next);
  for (const s of Object.values(flow.steps)) for (const o of outputsOf(s)) link(s.id, o.next);
  const dist = new Map<string, number>();
  const q: string[] = [stepId];
  dist.set(stepId, 0);
  while (q.length) {
    const id = q.shift()!;
    for (const p of pred.get(id) ?? []) if (!dist.has(p)) { dist.set(p, dist.get(id)! + 1); q.push(p); }
  }
  dist.delete(stepId);
  const ids = [...dist.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id);
  // examples for dates and times are worked out now, so they never look out of date
  const live = (f: string) => (f === 'weekday' ? previewExtra('today', undefined, undefined, undefined, 'dddd', () => '') : ['now', 'today', 'tomorrow', 'time'].includes(f) ? previewExtra(f, '+', '0', undefined, undefined, () => '') : null);
  const out: DataItem[] = CONTACT_DATA.map((d) => ({ ...d, sample: live(d.field) ?? d.sample }));
  if (flow.errorStep === stepId) out.push({ field: 'error_message', label: 'What went wrong', sample: 'The other app answered with an error.', group: 'step', source: 'The failed step', stepId: '' }, { field: 'error_step', label: 'Which step failed', sample: 'Send details', group: 'step', source: 'The failed step', stepId: '' });
  for (const id of ids) {
    const t = flow.triggers?.find((x) => x.id === id);
    if (t) { out.push(...triggerData(t)); continue; }
    const s = flow.steps[id];
    if (!s) continue;
    const name = s.name || STEP_META[s.type].label;
    for (const p of producedBy(s)) out.push({ ...p, group: 'step', source: name, stepId: id });
  }
  return out;
}


// ---------- "Send WhatsApp to another number" ----------
/** A WhatsApp number with country code ("98765 43210" → "919876543210"), or "". Same rules as the engine. */
export function normWaNumber(raw: string): string {
  let d = String(raw || '').replace(/\D/g, '');
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  if (d.length === 10 && /^[6-9]/.test(d)) d = '91' + d;
  if (d.startsWith('00')) d = d.slice(2);
  return d.length >= 11 && d.length <= 15 ? d : '';
}
export const showWaNumber = (raw: string) => { const d = normWaNumber(raw) || String(raw || '').replace(/\D/g, ''); return d.length === 12 && d.startsWith('91') ? `+91 ${d.slice(2, 7)} ${d.slice(7)}` : d ? `+${d}` : ''; };
/** What is still missing in a "Send WhatsApp to another number" action, in plain words. */
export function waSendProblems(a: Extract<ActionItem, { kind: 'wa_send' }>): string[] {
  const out: string[] = [];
  if (a.toMode === 'field' && !a.field) out.push('pick the saved field that holds the number.');
  if (a.toMode === 'number' && !normWaNumber(a.to ?? '')) out.push(a.to ? 'the number doesn’t look right. Write it with the country code, like +91 98765 43210.' : 'add the WhatsApp number to send to.');
  if (a.toMode === 'team' && !normWaNumber(a.memberPhone ?? '')) out.push('add your teammate’s WhatsApp number.');
  if (!a.useText && !a.template?.name) out.push('pick an approved template (needed because this person may not have messaged you in the last 24 hours).');
  if (a.useText && !String(a.text ?? '').trim()) out.push('write the message.');
  return out;
}

/** The name shown for a step: an action step still called just "Action" says what it does ("Send WhatsApp to +91…"). */
export function stepDisplayName(s: Step): string {
  if (s.type === 'action' && s.items.length && isAutoActionName(s.name) && (s.items.length > 1 || !s.name || /^actions?$/i.test(s.name.trim()))) return actionStepTitle(s.items);
  return s.name || STEP_META[s.type].label;
}
/** A label for picking a step from a list: its name plus its first words, so two "Send message" steps can be told apart. */
export function stepPickLabel(s: Step): string {
  const nm = stepDisplayName(s);
  const raw = s.type === 'message' ? (s.items.find((i) => 'text' in i && typeof (i as { text?: unknown }).text === 'string') as { text?: string } | undefined)?.text ?? '' : s.type === 'question' ? s.text : '';
  const words = String(raw).replace(/\{\{[^}]*\}\}/g, '…').replace(/\s+/g, ' ').trim().split(' ').slice(0, 5).join(' ');
  return words && !nm.toLowerCase().includes(words.toLowerCase()) ? `${nm}: “${words}${String(raw).trim().split(/\s+/).length > 5 ? '…' : ''}”` : nm;
}
