/** Small helpers for steps that send data to other apps (Google Sheets, Pabbly, Zapier, Make). */

export type HookApp = 'pabbly' | 'zapier' | 'make';

export const HOOK_APPS: Record<HookApp, { name: string; open: string; start: string; where: string; host: RegExp; after: string }> = {
  pabbly: {
    name: 'Pabbly',
    open: 'https://connect.pabbly.com/',
    start: 'Make a new workflow. For the trigger, choose “Webhook by Pabbly”.',
    where: 'Pabbly shows a link under “Webhook URL”. Tap its copy button.',
    host: /(^|\.)pabbly\.com$/i,
    after: 'In Pabbly, the details appear under the webhook step. Add your next step there (for example Google Sheets, a CRM or Google Calendar).',
  },
  zapier: {
    name: 'Zapier',
    open: 'https://zapier.com/app/zaps',
    start: 'Make a new Zap. For the trigger, choose “Webhooks by Zapier”, then “Catch Hook”.',
    where: 'Zapier shows a “Webhook URL”. Tap “Copy”.',
    host: /(^|\.)zapier\.com$/i,
    after: 'In Zapier, press “Find new records” to see the test, then add your next step.',
  },
  make: {
    name: 'Make',
    open: 'https://www.make.com/',
    start: 'Make a new scenario. Add “Webhooks”, then “Custom webhook”, then “Add”.',
    where: 'Make shows the webhook address. Tap “Copy address to clipboard”.',
    host: /(^|\.)(make\.com|integromat\.com)$/i,
    after: 'In Make, the test shows up as the data structure. Add your next module after the webhook.',
  },
};

/** Which app a webhook link belongs to ('' when it is some other address). */
export function hookAppOf(url: string): HookApp | '' {
  try {
    const h = new URL(url.trim()).hostname;
    for (const k of Object.keys(HOOK_APPS) as HookApp[]) if (HOOK_APPS[k].host.test(h)) return k;
  } catch { /* not a link */ }
  return '';
}

/** A pasted text → the first https link in it (people often copy a little text around the link). */
export function linkIn(text: string): string {
  const m = /https:\/\/[^\s"'<>]+/i.exec(text || '');
  return m ? m[0].replace(/[.,;)]+$/, '') : '';
}

/** Is it a link the app gives for receiving data (not the app's own page)? Returns a plain problem or ''. */
export function hookLinkProblem(url: string, app: HookApp | ''): string {
  const u = url.trim();
  if (!u) return '';
  if (!/^https:\/\/\S+$/i.test(u)) return 'The link must start with https://';
  if (app === 'pabbly' && /pabbly\.com/i.test(u) && !/\/(sendwebhookdata|webhook)/i.test(u)) return 'This looks like the Pabbly page, not the webhook link. Copy the link under “Webhook URL”.';
  if (app === 'zapier' && /zapier\.com/i.test(u) && !/hooks\.zapier\.com/i.test(u)) return 'This looks like the Zapier page, not the webhook link. Copy the link under “Webhook URL”.';
  return '';
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');
const SAME: string[][] = [
  ['name', 'fullname', 'customername', 'leadname', 'studentname', 'patientname', 'clientname'],
  ['phone', 'phonenumber', 'mobile', 'mobilenumber', 'mobileno', 'number', 'whatsapp', 'whatsappnumber', 'contact', 'contactnumber'],
  ['email', 'emailid', 'emailaddress', 'mail'],
  ['date', 'time', 'timestamp', 'createdat', 'datetime', 'addedon'],
  ['city', 'location', 'town'],
];
/**
 * Step columns matched to the headings already in row 1 of the sheet: "Phone" → "Mobile Number",
 * "Name" → "Full Name". Columns with no match keep their name (they are added to row 1).
 */
export function matchColumns<T extends { col: string }>(cols: T[], headers: string[]): T[] {
  const heads = headers.filter(Boolean);
  const used = new Set<string>();
  const exact = new Map(heads.map((h) => [norm(h), h]));
  return cols.map((c) => {
    const n = norm(c.col);
    if (!n) return c;
    let hit = exact.get(n);
    if (!hit) {
      const group = SAME.find((g) => g.includes(n));
      if (group) hit = heads.find((h) => group.includes(norm(h)) && !used.has(h));
    }
    if (!hit || used.has(hit)) return c;
    used.add(hit);
    return hit === c.col ? c : { ...c, col: hit };
  });
}

/** Sample values for a test send, one per field the bot knows, so the other app learns every field at once. */
export function sampleFor(fields: string[]): Record<string, string> {
  const out: Record<string, string> = {};
  for (const f of fields) {
    if (!/^[a-z0-9_]{1,40}$/i.test(f) || ['name', 'first_name', 'number', 'phone', 'now', 'today'].includes(f) || f.startsWith('_')) continue;
    out[f] = /date/.test(f) ? new Date().toISOString().slice(0, 10) : /email/.test(f) ? 'sample@example.com' : /city/.test(f) ? 'Pune' : `Sample ${f.replace(/_/g, ' ')}`;
    if (Object.keys(out).length >= 30) break;
  }
  return out;
}
