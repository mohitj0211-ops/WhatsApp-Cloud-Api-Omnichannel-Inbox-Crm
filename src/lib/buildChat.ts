/** Pure helpers for the "Build with AI" chat (kept free of React so they can be tested). */

export type ChatIntent = 'explain' | 'template' | 'try' | 'publish_test' | 'selftest' | 'change';

/** What a typed chat message asks for. Anything else is a change to the bot. */
export function intentOf(text: string): ChatIntent {
  const t = text.trim().toLowerCase();
  if (/^(please\s+)?(explain( my| the| this)? bot|what does (my|this|the) bot do\??|explain)$/.test(t)) return 'explain';
  if (/^(please\s+)?(write|make|create|draft)\s+(me\s+)?(a\s+|an\s+)?(new\s+)?(whatsapp\s+)?template\b/.test(t)) return 'template';
  if (/^(try it|preview|show (me )?the preview)$/.test(t)) return 'try';
  if (/^(publish|switch on|turn on)( it)?( in)? test( mode)?$/.test(t)) return 'publish_test';
  if (/^test my bot$/.test(t)) return 'selftest';
  return 'change';
}

export type PlanIntent = 'approve' | 'fresh' | 'change';
const YES = /^(?:(?:ok(?:ay)?|yes|yep|ha+n?|ji(?: ha+n)?|हाँ|हां|ठीक है|theek hai|thik hai|sahi hai|approved?|i approve|approve it|looks? (?:good|fine|great|perfect)|perfect|great|go ahead|build(?: it| this| the bot)?(?: now)?|make it|bana ?do|banao|बना दो|बनाओ|final|confirm(?:ed)?|please|pls)[\s,.!]*)+$/i;
const FRESH = /\b(?:new|another|different|fresh|revamped?|alternate|other|second) (?:version|plan|flow|one|option|approach|way)\b|\btry (?:it )?again\b|\bstart over\b|\bredo\b|\bnaya (?:version|plan)\b|\bdobara\b|दूसरा|नया/i;
/** What a typed message means while a plan is waiting for approval: build it, plan it afresh, or change it. */
export function planIntentOf(text: string): PlanIntent {
  const t = text.trim();
  if (t.length <= 60 && YES.test(t)) return 'approve';
  if (FRESH.test(t)) return 'fresh';
  return 'change';
}

/** The steps as the owner left them after editing by hand: trimmed, numbering typed in front dropped, empty rows gone. */
export const tidySteps = (steps: string[]) => steps.map((x) => x.replace(/^\s*(?:step\s*)?\d+\s*[.):-]\s*/i, '').replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 20);

/** The template wording after "write a template …", or '' when nothing was said. */
export const templateAbout = (text: string) =>
  text.trim().replace(/^(please\s+)?(write|make|create|draft)\s+(me\s+)?(a\s+|an\s+)?(new\s+)?(whatsapp\s+)?template\b\s*(?:for|to|about)?\s*:?\s*/i, '').trim();

/** The template body with its example values in place of {{1}}, {{2}}…, as the customer would see it. */
export const fillExamples = (body: string, examples: Record<string, string>) =>
  body.replace(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g, (m, v: string) => examples[v] || m);

/** A test number in the form the bot engine keeps: country code + number, digits only. */
export function testNumberOf(raw: string): string | null {
  let d = raw.replace(/\D/g, '');
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  if (d.length === 10) d = `91${d}`;
  return d.length >= 11 && d.length <= 15 ? d : null;
}

/** Answers tapped under the questions, merged into the typed reply: one line per question. */
export function mergeAnswer(current: string, question: string, answer: string): string {
  const q = question.replace(/\?+\s*$/, '').trim();
  const line = `${q}: ${answer}`;
  const lines = current.split('\n').filter((l) => l.trim() && !l.startsWith(`${q}:`));
  return [...lines, line].join('\n');
}

type AnyStep = { id?: string; type?: string; noSlots?: string | null; cancelled?: string | null; name?: string; text?: string; next?: string | null; otherwise?: string | null; noMatch?: string | null; noInput?: string | null; failed?: string | null; body?: string; target?: string;
  items?: { kind?: string; text?: string; notBookedNext?: string | null; timeoutNext?: string | null; paidNext?: string | null; buttons?: { next?: string | null }[]; rows?: { next?: string | null }[] }[]; choices?: { next?: string | null }[]; groups?: { next?: string | null }[]; branches?: { next?: string | null }[] };
const KIND_WORDS: Record<string, string> = { booking: 'Books a slot', message: 'Sends a message', question: 'Asks a question', condition: 'Checks something', action: 'Does something', delay: 'Waits', split: 'A/B split', goto: 'Jumps to another step', foreach: 'Repeats for each item' };
const AI_KINDS = new Set(['ai_reply', 'ai_intent', 'ai_extract', 'ai_language', 'agent']);

/** Steps in the order a customer meets them (from the starts), then any others, with a plain label. */
export function stepsInOrder(flow: { start?: string | null; triggers?: { next?: string | null }[]; steps: Record<string, unknown> }): { id: string; label: string; kind: string; ai: boolean }[] {
  const steps = flow.steps as Record<string, AnyStep>;
  const order: string[] = [];
  const q: string[] = [...(flow.triggers ?? []).map((t) => t.next ?? ''), flow.start ?? ''].filter((x) => x && steps[x]);
  while (q.length && order.length < 300) {
    const id = q.shift()!;
    if (order.includes(id)) continue;
    order.push(id);
    const st = steps[id];
    const nx = [st.next, st.otherwise, st.noMatch, st.noInput, st.failed, st.body, st.target, st.noSlots, st.cancelled,
      ...(st.items ?? []).flatMap((i) => [i.notBookedNext, i.timeoutNext, i.paidNext]),
      ...(st.items ?? []).flatMap((i) => [...(i.buttons ?? []), ...(i.rows ?? [])].map((b) => b.next)),
      ...(st.choices ?? []).map((c) => c.next), ...(st.groups ?? []).map((g) => g.next), ...(st.branches ?? []).map((b) => b.next)];
    for (const n of nx) if (n && steps[n] && !order.includes(n)) q.push(n);
  }
  for (const id of Object.keys(steps)) if (!order.includes(id)) order.push(id);
  return order.map((id) => {
    const st = steps[id] ?? {};
    const txt = st.text || st.items?.find((i) => i.text)?.text || '';
    const short = txt.replace(/\s+/g, ' ').trim();
    const label = st.name?.trim() || (short ? (short.length > 50 ? `${short.slice(0, 49)}…` : short) : KIND_WORDS[st.type ?? ''] || 'A step');
    return { id, label, kind: KIND_WORDS[st.type ?? ''] ?? 'Step', ai: (st.items ?? []).some((i) => AI_KINDS.has(i.kind ?? '')) };
  });
}

/** A step label for a chip: {{booking_date}} → [booking date], cut at a word, never inside a placeholder. */
export function friendlyLabel(t: string, n = 44): string {
  let s = String(t ?? '').replace(/\s+/g, ' ').trim().replace(/\{\{\s*([A-Za-z0-9_.]+)\s*\}\}/g, (_m, v: string) => `[${v.replace(/^(contact|item)\./, '').replace(/[_.]/g, ' ')}]`);
  s = s.replace(/\{\{[^}]*$/, '').trim();
  if (s.length <= n && !s.endsWith('…')) return s;
  s = s.replace(/…$/, '').slice(0, n);
  const sp = s.lastIndexOf(' ');
  if (sp > n * 0.5) s = s.slice(0, sp);
  s = s.replace(/\[[^\]]*$/, '').replace(/[\s,.;:–-]+$/, '');
  return `${s}…`;
}
