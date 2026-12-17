/**
 * TagMango product: a CRM of its own, kept apart from the WA Starbuz CRM.
 *
 * Everything here talks to the WA Starbuz connector's TagMango store (the
 * connector holds the TagMango key, receives TagMango's webhooks and keeps the
 * customers, services and webinars). Nothing is read from or written to the
 * workspace's CPaaS contacts.
 */
import { connectorError } from '@/lib/friendlyError';
import { env } from '@/config/env';
import { activeClientId } from '@/services/crm/client';
import { originHeaders } from '@/services/sso/client';
import { activeAccountId, tokenFor } from '@/stores/accounts';

const ERRORS: Record<string, string> = {
  template_not_approved: 'WhatsApp has not approved this message yet.',
  channel_not_ready: 'This WhatsApp number is not fully connected yet.',
  not_connected: 'TagMango is not connected on this WhatsApp number yet.',
  tagmango_key_rejected: 'TagMango did not accept that key. Copy it again from Dashboard → Automation → Platform Integrations.',
  key_looks_wrong: 'That does not look like a TagMango key. Paste the whole key without spaces.',
  no_hook_registered: 'TagMango did not accept the connection. Check the key and try again.',
  server_secret_missing: 'The server is not ready to keep keys safely yet. Ask your admin to finish its setup.',
  bearer_key_missing: 'Add the Developer Tools key in Settings first (it is only needed to load existing customers).',
  template_required: 'Choose a template first.',
  unknown_event: 'That event is not supported.',
  name_required: 'Give it a name.',
  number_required: 'Type a WhatsApp number with its country code.',
  opted_out: 'That number has opted out of messages.',
  send_failed: 'WhatsApp did not accept the message. Check the template is approved and the number is on WhatsApp.',
  too_many_recipients: 'That is more than 5,000 people at once. Narrow it down with a filter.',
  no_rows: 'There are no rows to import.',
  not_found: 'That no longer exists.',
};

const call = async <T>(path: string, body?: unknown): Promise<T> => {
  if (!env.legacyUrl) throw new Error('TagMango is not available here.');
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
  if (!res.ok) throw new Error(connectorError(res.status, data.error, ERRORS, 'tagmango'));
  return data as T;
};

const base = (c: string) => `/legacy/channels/${c}/tagmango`;
export const tagmangoEnabled = () => !!env.legacyUrl;

export type TmStatus = {
  connected: boolean;
  host: string;
  keyHint: string;
  bearer: boolean;
  defaultDial: string;
  tz: string;
  quiet?: { on: boolean; from: number; to: number };
  quietNow?: boolean;
  fx?: Record<string, number>;
  connectedAt: number | null;
  hooks: { ok: string[]; failed: string[] } | null;
  counts: { people: number; customers: number; leads: number; active: number; webinars: number; upcoming: number; rules: number; queued: number; sentToday: number; failed: number };
  revenue: Record<string, number>;
  revenueNote?: string;
  lastEvent: number | null;
  events24h: number;
  probe: { at: number; running?: boolean; error?: string; report: { path: string; status: number; items: number; keys: string[] }[]; imported: { added: number; skipped: number; total: number } } | null;
  sendCap: { perHour: number; used: number };
};
export type TmService = { name: string; status: 'active' | 'expired' | 'pending' | 'failed' | 'refunded'; amount: number; currency: string; orderId: string; at: number; expiresAt?: number; lifetime?: boolean };
export type TmPerson = { id: string; name: string; email: string; phone: string; country: string; kind: 'customer' | 'lead'; services: TmService[]; tags: string[]; createdAt: number; updatedAt: number; last: string; courses: Record<string, number>; notes: number };
export type TmFilter = { q?: string; kind?: 'all' | 'customer' | 'lead'; service?: string; status?: string; tag?: string; country?: string; webinar?: string; from?: string; to?: string; noService?: boolean; services?: string[]; exclude?: string[]; tags?: string[]; countries?: string[]; ids?: string[]; source?: 'all' | 'organic' | 'imported'; validity?: string[] };
export type TmPersonDetail = TmPerson & { noteList: { id: string; text: string; at: number }[]; webinars: { id: string; title: string; from: string; attended: boolean }[]; history: { t: number; type: string; info?: string }[]; messages: { id: string; rule: string; status: string; at: number; err?: string }[] };
export type TmTemplateRef = { name: string; language: string; params: string[]; buttonParams?: string[]; header?: { type: 'image' | 'video' | 'document'; url: string } | null; preview?: string; category?: string; paramNames?: string[] };
export type TmRule = { id: string; name: string; on: boolean; event: string; match: { service: string; webinar: string; course: string }; delayMin: number; template: TmTemplateRef; stats?: { sent: number; queued: number; failed: number; skipped: number } };
export type TmSegment = { id: string; name: string; filter: TmFilter; count: number };
export type TmWebinar = { id: string; title: string; from: string; to: string; link: string; tz: string; status: string; zoom: { type: string } | null; mangoes: string[]; registrants: number; attended: number };
export type TmWebinarFull = TmWebinar & { regs: { id: string; name: string; phone: string; email: string; attended: boolean; reminders: string[] }[] };
export type TmJob = { id: string; rule: string; by: string; n: string; name: string; status: 'queued' | 'sent' | 'failed' | 'skipped'; due: number; at?: number; err?: string };

const qs = (f: TmFilter & { page?: number; limit?: number }) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(f)) {
    if (Array.isArray(v)) { if (v.length && k !== 'ids') p.set(k, v.join('|')); continue; }
    if (v !== undefined && v !== '' && v !== false && v !== 'all') p.set(k, v === true ? '1' : String(v));
  }
  const s = p.toString();
  return s ? `?${s}` : '';
};

export const tmKeys = {
  status: (c: string | null) => ['tm', c, 'status'] as const,
  people: (c: string | null, f: unknown) => ['tm', c, 'people', f] as const,
  filters: (c: string | null) => ['tm', c, 'filters'] as const,
  services: (c: string | null) => ['tm', c, 'services'] as const,
  trend: (c: string | null) => ['tm', c, 'trend'] as const,
  segments: (c: string | null) => ['tm', c, 'segments'] as const,
  webinars: (c: string | null) => ['tm', c, 'webinars'] as const,
  webinar: (c: string | null, id: string) => ['tm', c, 'webinar', id] as const,
  rules: (c: string | null) => ['tm', c, 'rules'] as const,
  pack: (c: string | null) => ['tm', c, 'pack'] as const,
  messages: (c: string | null, f: unknown) => ['tm', c, 'messages', f] as const,
  numbers: (c: string | null) => ['tm', c, 'numbers'] as const,
  broadcasts: (c: string | null) => ['tm', c, 'broadcasts'] as const,
  jobs: (c: string | null) => ['tm', c, 'jobs'] as const,
  events: (c: string | null) => ['tm', c, 'events'] as const,
  person: (c: string | null, id: string) => ['tm', c, 'person', id] as const,
};

export const tmStatus = (c: string) => call<TmStatus>(base(c));
export const tmConnect = (c: string, b: { apiKey: string; host?: string; bearerKey?: string; defaultDial?: string }) => call<TmStatus>(`${base(c)}/connect`, b);
export const tmDisconnect = (c: string, wipe = false) => call<TmStatus>(`${base(c)}/disconnect`, { wipe });
export const tmSettings = (c: string, b: { bearerKey?: string; host?: string; tz?: string; defaultDial?: string; quiet?: { on: boolean; from: number; to: number }; fx?: Record<string, number> }) => call<TmStatus>(`${base(c)}/settings`, b);
export const tmPeople = (c: string, f: TmFilter & { page?: number; limit?: number; sort?: string; dir?: string }) => call<{ total: number; page: number; rows: TmPerson[] }>(`${base(c)}/customers${qs(f)}`);
export const tmPerson = (c: string, id: string) => call<TmPersonDetail>(`${base(c)}/customers/${id}`);
export const tmTagPerson = (c: string, id: string, b: { add?: string[]; remove?: string[] }) => call<TmPerson>(`${base(c)}/customers/${id}/tags`, b);
export const tmNote = (c: string, id: string, b: { text?: string; remove?: string }) => call<{ notes: unknown[] }>(`${base(c)}/customers/${id}/note`, b);
export const tmBulkTag = (c: string, filter: TmFilter, b: { add?: string[]; remove?: string[] }) => call<{ changed: number }>(`${base(c)}/bulk-tag`, { filter, ...b });
export const tmFilters = (c: string) => call<{ services: { name: string; active: number; expired: number; pending: number; failed: number; refunded: number; total: number }[]; tags: Record<string, number>; countries: Record<string, number>; vars: string[]; events: string[] }>(`${base(c)}/filters`);
export type TmAnalytics = {
  range: { from: string; to: string }; signups: number; customers: number; sales: number; revenue: Record<string, number>;
  messages: { sent: number; failed: number; queued: number; skipped: number; delivered?: number; read?: number; replied?: number };
  days: { d: string; signups: number; sales: number; sent: number; failed: number; revenue: Record<string, number> }[];
  countries: { code: string; n: number }[]; services: { name: string; sales: number; revenue: number; currency: string }[];
  automations: { name: string; sent: number; failed: number }[];
  workshops: { total: number; registrations: number; attended: number; rate: number };
};
export const tmAnalytics = (c: string, from: string, to: string) => call<TmAnalytics>(`${base(c)}/analytics?from=${from}&to=${to}`);
export type TmPackRow = {
  key: string; event: string; title: string; hint: string; name: string; body: string; labels: string[]; example: string[]; preview: string;
  status: string; reason: string; category: string; ruleId: string; on: boolean; delayMin: number; service: string; sent: number;
};
export type TmPack = { setUp: boolean; error: string; failed: { key: string; err: string }[]; rows: TmPackRow[] };
export const tmPack = (c: string, sync = false) => call<TmPack>(`${base(c)}/pack${sync ? '?sync=1' : ''}`);
export const tmPackSetup = (c: string) => call<TmPack>(`${base(c)}/pack`, {});
export const tmPackEdit = (c: string, key: string, b: { delayMin?: number; service?: string }) => call<unknown>(`${base(c)}/pack/${key}`, b);
export const tmTrend = (c: string) => call<{ days: { d: string; customers: number; leads: number }[] }>(`${base(c)}/trend`);
export const tmServices = (c: string) => call<{ rows: { name: string; active: number; expired: number; pending: number; failed: number; refunded: number; revenue: number; currency: string }[] }>(`${base(c)}/services`);
export const tmSegments = (c: string) => call<{ rows: TmSegment[] }>(`${base(c)}/segments`);
export const tmSaveSegment = (c: string, b: { id?: string; name: string; filter: TmFilter }) => call<TmSegment>(`${base(c)}/segments`, b);
export const tmRemoveSegment = (c: string, id: string) => call<{ ok: boolean }>(`${base(c)}/segments/${id}/remove`, {});
export const tmWebinars = (c: string) => call<{ rows: TmWebinar[] }>(`${base(c)}/webinars`);
export const tmWebinar = (c: string, id: string) => call<TmWebinarFull>(`${base(c)}/webinars/${id}`);
export const tmEvents = (c: string) => call<{ rows: { t: number; type: string; n?: string; name?: string; info?: string }[] }>(`${base(c)}/events?limit=150`);
export const tmRules = (c: string) => call<{ rows: TmRule[] }>(`${base(c)}/rules`);
export const tmSaveRule = (c: string, r: Partial<TmRule> & { event: string; template: TmTemplateRef }) => call<TmRule>(`${base(c)}/rules`, r);
export const tmToggleRule = (c: string, id: string, on: boolean) => call<TmRule>(`${base(c)}/rules/${id}/toggle`, { on });
export const tmRemoveRule = (c: string, id: string) => call<{ ok: boolean }>(`${base(c)}/rules/${id}/remove`, {});
export const tmTestRule = (c: string, id: string, number: string, name?: string) => call<{ ok: boolean }>(`${base(c)}/rules/${id}/test`, { number, name });
export const tmJobs = (c: string) => call<{ rows: TmJob[] }>(`${base(c)}/jobs`);
export const tmCancelJob = (c: string, id: string) => call<{ ok: boolean }>(`${base(c)}/jobs/${id}/cancel`, {});
export const tmRetryJobs = (c: string) => call<{ retried: number }>(`${base(c)}/jobs/retry`, {});
export type TmExtra = { n: string; name: string };
export const tmBroadcastPreview = (c: string, filter: TmFilter, template: TmTemplateRef, extra: TmExtra[] = []) => call<{ recipients: number; optedOut: number; sample: string[]; preview: string[] }>(`${base(c)}/broadcast`, { filter, template, extra, dryRun: true });
export const tmBroadcast = (c: string, filter: TmFilter, template: TmTemplateRef, name: string, extra: TmExtra[] = []) => call<{ queued: number; optedOut: number; batch: string }>(`${base(c)}/broadcast`, { filter, template, name, extra, dryRun: false });
export const tmImport = (c: string, rows: Record<string, string>[]) => call<{ added: number; skipped: number; total: number }>(`${base(c)}/import`, { rows });
export const tmBackfill = (c: string) => call<NonNullable<TmStatus['probe']>>(`${base(c)}/backfill`, {});
export const tmSimulate = (c: string, event: string, body: Record<string, unknown>) => call<{ understood: Record<string, string>; rules: { id: string; name: string; delayMin: number; params: string[] }[] }>(`${base(c)}/simulate`, { event, body });

/** Words an automation or message can use in a template blank. */
export const TM_VARS: { key: string; label: string }[] = [
  { key: 'first_name', label: 'First name' }, { key: 'name', label: 'Full name' }, { key: 'email', label: 'Email' }, { key: 'phone', label: 'Phone' },
  { key: 'service', label: 'Service' }, { key: 'amount', label: 'Amount' }, { key: 'currency', label: 'Currency' }, { key: 'order_id', label: 'Order id' },
  { key: 'webinar', label: 'Webinar title' }, { key: 'webinar_link', label: 'Zoom / join link' }, { key: 'webinar_date', label: 'Webinar date' }, { key: 'webinar_time', label: 'Webinar time' }, { key: 'webinar_datetime', label: 'Webinar date and time' },
  { key: 'course', label: 'Course' }, { key: 'link', label: 'Link' }, { key: 'last_purchase', label: 'Last purchase date' }, { key: 'plan', label: 'Plan type' },
];

/** What each TagMango event means, in plain words. */
export const TM_EVENT_LABEL: Record<string, string> = {
  'user.signup': 'Someone signs up',
  'lead.capture': 'A lead form is filled',
  'account.free-mango-subscribed': 'Someone joins a free service',
  'order.created.initiated': 'A purchase is started',
  'order.created.completed': 'A purchase is completed',
  'order.created.failed': 'A payment fails',
  'order.recurring.created': 'A renewal is paid',
  'order.refund.initiated': 'A refund starts',
  'subscription.expired': 'A subscription expires',
  'user.deleted': 'A customer is deleted',
  'course.completed.10': 'Course 10% done',
  'course.completed.50': 'Course 50% done',
  'course.completed.100': 'Course finished',
  'webinar.registered': 'Someone registers for a Zoom session',
  'webinar.created.all': 'A Zoom session is created for them',
  'webinar.rescheduled': 'A Zoom session is rescheduled',
  'webinar.cancelled': 'A Zoom session is cancelled',
  'webinar.attended': 'Someone attends a Zoom session',
  'webinar.reminder.1day': 'Zoom session in 1 day',
  'webinar.reminder.30min': 'Zoom session in 30 minutes',
  'webinar.reminder.15min': 'Zoom session in 15 minutes',
  'webinar.completed.all': 'A Zoom session ends',
  'webinar.zoom.assigned': 'A Zoom meeting is assigned',
  'subscription.expiring.1day': 'A subscription ends within 24 hours',
};

export const tmPackTestAll = (c: string, numbers: string[]) => call<{ sent: number; failed: number; results: { message: string; to: string; ok: boolean; error?: string }[] }>(`${base(c)}/pack/testall`, { numbers });
export type TmBroadcast = { id: string; name: string; at: number; total: number; queued: number; sent: number; delivered: number; read: number; replied: number; failed: number };
export const tmBroadcasts = (c: string) => call<{ rows: TmBroadcast[] }>(`${base(c)}/broadcasts`);

export type TmLogState = 'queued' | 'sent' | 'delivered' | 'read' | 'replied' | 'failed' | 'skipped';
export type TmLogRow = { id: string; at: number; due: number; rule: string; by: string; n: string; name: string; state: TmLogState; tries: number; err: string; template: string; text: string; vars: Record<string, string>; deliveredAt: number; readAt: number; repliedAt: number };
export type TmLogQuery = { page: number; status?: string; rule?: string; q?: string; from?: string; to?: string };
export const tmMessages = (c: string, f: TmLogQuery) => {
  const p = new URLSearchParams({ page: String(f.page), limit: '30' });
  for (const k of ['status', 'rule', 'q', 'from', 'to'] as const) if (f[k]) p.set(k, f[k] as string);
  return call<{ total: number; page: number; counts: Partial<Record<TmLogState, number>>; rules: string[]; rows: TmLogRow[] }>(`${base(c)}/messages?${p}`);
};
export type TmNumberRow = { k: string; n: string; c: 0 | 1; s: string };
export const tmNumbers = (c: string) => call<{ connected: boolean; rows: TmNumberRow[] }>(`${base(c)}/numbers`);
