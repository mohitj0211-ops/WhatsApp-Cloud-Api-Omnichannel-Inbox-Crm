/**
 * Channels: every connection the account sends and receives on (WhatsApp, SMS,
 * RCS, email, webchat) and what can be done to one. Channels are connected
 * outside this app; here they are only managed.
 *
 * Everything that lives with Meta (business profile, registration, test sends)
 * goes through `getProp` / `setProp`. See node_modules/@ab-ecosystem/cpaas/docs/channels.
 */
import type {
  ActivityLog,
  Channel,
  ChannelType,
  UpdateChannelDetailsInput,
  WalletLog,
} from '@ab-ecosystem/cpaas';

import { formatPhone } from '@/lib/phone';

import type { PickedFile } from './whatsapp';
import { crm } from './client';
import { dailyLimitLabel, legacyEnabled, numberLimit } from '@/services/legacy';

export type { Channel, ChannelType };

/**
 * A channel's category as the platform reports it. Wider than the SDK's
 * `ChannelType`: accounts also hold Instagram, Facebook and other channels
 * created by the older stack, and a new category must not break the list.
 */
export type ChannelKind = string;

/** Known kinds, in the order the type filter lists them. Anything else follows, by name. */
export const CHANNEL_KINDS = ['whatsapp', 'instagram', 'facebook', 'messenger', 'telegram', 'sms', 'rcs', 'email', 'webchat'];

const KIND_COLORS: Record<string, string> = {
  whatsapp: '#25D366',
  instagram: '#E1306C',
  facebook: '#1877F2',
  messenger: '#0084FF',
  telegram: '#229ED9',
  sms: '#7C3AED',
  rcs: '#1A73E8',
  email: '#0EA5E9',
  webchat: '#2A2283',
};
export const kindColor = (kind: ChannelKind) => KIND_COLORS[kind] ?? '#64748B';

/** "line_business" → "Line business", for a kind with no translation yet. */
export const humanizeKind = (kind: ChannelKind) => {
  const words = kind.replace(/[_-]+/g, ' ').trim();
  return words ? words[0].toUpperCase() + words.slice(1) : kind;
};

export const sortKinds = (kinds: Iterable<ChannelKind>) => {
  const rank = (k: string) => (CHANNEL_KINDS.includes(k) ? CHANNEL_KINDS.indexOf(k) : CHANNEL_KINDS.length);
  return [...new Set(kinds)].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
};
export const CHANNEL_COLORS = ['#25D366', '#075E54', '#2A2283', '#0EA5E9', '#7C3AED', '#DB2777', '#F59E0B', '#EF4444'];

export const channelType = (c: Pick<Channel, 'meta'>): ChannelKind => (c.meta?.category || 'whatsapp').toLowerCase();
export const channelName = (c: Channel) => c.basic_details?.name || c.basic_details?.channel_identity || 'Channel';
/** The channel's address: a WhatsApp number formatted for reading, else the identity as stored. */
export const channelIdentity = (c: Channel) => {
  const id = c.basic_details?.channel_identity ?? '';
  return channelType(c) === 'whatsapp' ? formatPhone(id) : id;
};
export const channelColor = (c: Channel) => c.basic_details?.color_code || kindColor(channelType(c));
/** `null` when the agency hides the wallet from this caller. */
export const walletBalance = (c: Channel): number | null => (typeof c.wallet?.balance === 'number' ? c.wallet.balance : null);

/**
 * The balance when the channel record hides it ('NULL' for this login). The
 * wallet log holds top-ups only, so: the closing balance of the newest top-up,
 * minus what conversations were charged since then (matches the panel's
 * balance to the paisa). Null when there is no
 * top-up history.
 */
export const balanceFromLog = async (id: string): Promise<number | null> => {
  const res = await crm().wallet.list(id, { page: 1, rows: 1 });
  const last = res.data[0];
  if (!last || typeof last.endBalance !== 'number') return null;
  const since = Math.floor(new Date(last.createdAt).getTime() / 1000);
  const stats = await crm().billing.stats(id, 'summary', { range: { start: since, end: 0 } });
  const spent = (stats.data ?? []).reduce((n, r) => n + (Number(r.totalDeductionAmount) || 0), 0);
  // Both are stored as ten-thousandths of the currency unit.
  return (last.endBalance - spent) / 10000;
};

/**
 * Where a channel stands, for a badge:
 * - `setup`: a WhatsApp number that is created but not yet registered with Meta.
 * - `off`: switched off.
 * - `live`: active.
 */
export type ChannelState = 'live' | 'setup' | 'off';
export const channelState = (c: Channel): ChannelState => {
  if (channelType(c) === 'whatsapp' && c.cloud?.wa_biz_registration === 'pending') return 'setup';
  return c.active ? 'live' : 'off';
};

/** Permission key for an action on a channel of this type (`CRM.CHANNEL.WHATSAPP.UPDATE`…). */
export const channelPermission = (type: ChannelKind, verb: 'LIST' | 'READ' | 'CREATE' | 'UPDATE' | 'DELETE' | 'REGISTER' | 'SEND') =>
  `CRM.CHANNEL.${type.toUpperCase()}.${verb}`;

/* ------------------------------- channels ------------------------------- */

export const listChannels = async (query: { type?: ChannelType; search?: string } = {}): Promise<Channel[]> => {
  const out: Channel[] = [];
  for (let page = 1; page <= 10; page += 1) {
    const res = await crm().channels.list({ ...query, rows: 100, page });
    out.push(...res.data);
    if (page >= res.pagination.pages) break;
  }
  return out;
};

/** `null` for no such channel (the API answers `{ data: {} }`, never a 404). */
export const getChannel = async (id: string): Promise<Channel | null> => {
  const { data } = await crm().channels.get(id);
  return 'id' in data ? (data as Channel) : null;
};

export const updateChannel = (id: string, input: UpdateChannelDetailsInput) => crm().channels.updateDetails(id, input);

/** Re-points Meta's webhooks at the platform, so replies and delivery reports arrive. */
export const repairDelivery = (id: string) => crm().channels.setProp<{ webhook?: string }>(id, 'webhook_listener_update');

/** The agency's hosted top-up page for this channel's currency. */
export const rechargeUrl = async (id: string): Promise<string> => {
  const { data } = await crm().channels.getProp<string | { url?: string }>(id, 'recharge_url');
  return typeof data === 'string' ? data : (data?.url ?? '');
};

/** A deep link into Meta's WhatsApp Manager for this number. */
export const whatsAppManagerUrl = async (id: string): Promise<string> => {
  const { data } = await crm().channels.getProp<string>(id, 'redirect_url', { target: 'wa_manager' });
  return typeof data === 'string' ? data : '';
};

/* ----------------------------- registration ----------------------------- */

/** A number new to the Cloud API: registering it with a 6-digit PIN turns messaging on. */
export const registerWithPin = (id: string, pin: string) => crm().channels.setProp(id, 'wa_pin_update', { body: { pin } });

/** A number moved from the WhatsApp Business app: already registered with Meta, just activate it. */
export const activateBizAppNumber = (id: string) => crm().channels.setProp(id, 'wa_biz_update');

export const sendTestMessage = (id: string, to: string, text: string) =>
  crm().channels.setProp(id, 'test_message', { body: { to: to.replace(/\D/g, ''), type: 'text', text: { body: text } } });

/* --------------------------- Meta's number info -------------------------- */

/** Meta's phone-number record. Field names are Meta's; any may be missing. */
export type NumberHealth = {
  verified_name?: string;
  display_phone_number?: string;
  quality_rating?: string;
  /** From the connector: Meta retired `messaging_limit_tier` in this record, and it still answers with an old value. */
  daily_limit?: string;
  name_status?: string;
  code_verification_status?: string;
  status?: string;
  throughput?: { level?: string };
  is_official_business_account?: boolean;
};

/** Meta wraps most reads as `{ data: [x] }`; the platform sometimes passes x straight through. */
const unwrap = <T>(v: unknown): T => {
  const inner = (v as { data?: unknown })?.data;
  if (Array.isArray(inner)) return (inner[0] ?? {}) as T;
  return (v ?? {}) as T;
};

export const numberHealth = async (id: string): Promise<NumberHealth> => {
  const [record, limit] = await Promise.all([
    crm().channels.getProp(id, 'general'),
    // No answer means the limit is left out: an old number would be worse than none.
    legacyEnabled() ? numberLimit(id).catch(() => null) : null,
  ]);
  return { ...unwrap<NumberHealth>(record.data), daily_limit: dailyLimitLabel(limit) };
};

/* ---------------------------- business profile --------------------------- */

export type BusinessProfile = {
  about?: string;
  address?: string;
  description?: string;
  email?: string;
  websites?: string[];
  vertical?: string;
  profile_picture_url?: string;
};

/** Meta's business categories. */
export const VERTICALS = [
  'OTHER',
  'AUTO',
  'BEAUTY',
  'APPAREL',
  'EDU',
  'ENTERTAIN',
  'EVENT_PLAN',
  'FINANCE',
  'GROCERY',
  'GOVT',
  'HOTEL',
  'HEALTH',
  'NONPROFIT',
  'PROF_SERVICES',
  'RETAIL',
  'TRAVEL',
  'RESTAURANT',
] as const;

export const getBusinessProfile = async (id: string): Promise<BusinessProfile> =>
  unwrap<BusinessProfile>((await crm().channels.getProp(id, 'business_profile')).data);

export const saveBusinessProfile = (id: string, update: Omit<BusinessProfile, 'profile_picture_url'>) =>
  crm().channels.setProp(id, 'business_profile', { body: { update } });

/** Whether the agency lets this channel's about text be edited. */
export const canEditAbout = async (id: string): Promise<boolean> => {
  try {
    const { data } = await crm().channels.getProp<{ about?: boolean }>(id, 'channel_config');
    return data?.about !== false;
  } catch {
    return true;
  }
};

export const uploadProfilePicture = async (id: string, f: PickedFile) => {
  const raw = f.file ?? (await (await fetch(f.uri)).blob());
  return crm().channels.setProp(id, 'profile_pic', { raw, contentType: f.mimeType });
};

/* ------------------------------ money & logs ----------------------------- */

/** Ledger amounts are stored in ten-thousandths. */
export const fromLedger = (amount: number) => amount / 10_000;

export const walletLog = async (id: string, page = 1): Promise<{ rows: WalletLog[]; pages: number }> => {
  const res = await crm().wallet.list(id, { page, rows: 25 });
  return { rows: res.data, pages: res.pagination.pages };
};

/** What conversations cost over the last `days`, by message category. */
/** What one (new-panel) campaign has been charged on a channel, in currency units. */
export const campaignCost = async (channelId: string, campaignId: string) => {
  const res = await crm().billing.stats(channelId, 'summary', { campaign: [campaignId] });
  const rows = res.data ?? [];
  return { amount: rows.reduce((n, r) => n + (Number(r.totalDeductionAmount) || 0), 0) / 10000, conversations: rows.reduce((n, r) => n + (r.totalRecords || 0), 0) };
};

export const spendByCategory = async (id: string, days = 30) => {
  const start = Math.floor(Date.now() / 1000) - days * 86400;
  const res = await crm().billing.stats(id, 'summary', { range: { start, end: 0 } });
  return res.data;
};

export const activityLog = async (id: string, page = 1): Promise<{ rows: ActivityLog[]; pages: number }> => {
  const res = await crm().activity.list(id, { page, rows: 25 });
  return { rows: res.data, pages: res.pagination.pages };
};

/** Below this (in the wallet's currency) the dashboard warns that the next campaign may not go out. */
export const LOW_BALANCE = 500;

/* ---- billing rows, QR codes, compliance, catalog switches, message analytics ---- */
const listOf = <T,>(v: unknown): T[] => {
  const inner = (v as { data?: unknown })?.data;
  if (Array.isArray(inner)) return inner as T[];
  if (Array.isArray(v)) return v as T[];
  return v && typeof v === 'object' && Object.keys(v as object).length ? [v as T] : [];
};

/** Message categories as the billing list stores them. The page shows them with spaces ("Marketing lite"). */
const BILLING_CATEGORIES = ['marketing', 'marketing_lite', 'utility', 'authentication', 'authentication_international', 'service', 'referral_conversion'];

/**
 * What the owner typed in the billing search, as the server stores it:
 * a number typed the way the page shows it ("+91 97676 10197") becomes its digits, and a category
 * typed the way the page shows it ("marketing lite") becomes its stored name ("marketing_lite").
 * Anything else (a country, a template name) is sent as typed.
 */
export const billingSearchTerm = (typed: string): string => {
  const text = typed.trim().replace(/\s+/g, ' ');
  if (!text) return '';
  if (/^\+?[\d\s().-]+$/.test(text) && /\d/.test(text)) return text.replace(/\D/g, '');
  const words = text.toLowerCase();
  if (words.includes(' ') && BILLING_CATEGORIES.some((c) => c.replace(/_/g, ' ').startsWith(words))) return words.replace(/ /g, '_');
  return text;
};

export type BillingRow = { id: string; to: string; category: string; country: string; template: string; billable: boolean; amount: number; currency: string; at: string };
/** One page of billed conversations (newest first). `days` limits the period; 0 = all time. */
export const billingRows = async (id: string, page = 1, opts: { search?: string; days?: number } = {}): Promise<{ rows: BillingRow[]; pages: number; total: number }> => {
  const range = opts.days ? { start: Math.floor(Date.now() / 1000) - opts.days * 86400, end: 0 } : undefined;
  const search = billingSearchTerm(opts.search ?? '');
  const res = await crm().billing.list(id, { page, rows: 25, ...(search ? { search } : {}), ...(range ? { range } : {}) } as never);
  const str = (v: unknown) => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '');
  return {
    rows: res.data.map((r) => {
      const m = (r.meta ?? {}) as Record<string, unknown>;
      return {
        id: r.id,
        to: str(m.recipient ?? m.recipient_id ?? m.to) || (/^wamid/i.test(r.identifier) ? '' : r.identifier),
        category: str(m.category ?? m.pricing_category ?? m.conversation_category).replace(/_/g, ' ').toLowerCase(),
        country: str(m.country ?? m.country_name ?? m.recipient_country),
        template: str(m.template ?? m.template_name),
        billable: r.deduction?.billable !== false,
        amount: fromLedger(Number(r.deduction?.amount) || 0),
        currency: r.deduction?.currency || 'INR',
        at: r.createdAt,
      };
    }),
    pages: res.pagination?.pages ?? 1,
    total: (res.pagination as { total?: number } | undefined)?.total ?? res.data.length,
  };
};

export type QrCode = { code: string; prefilled_message: string; deep_link_url: string; qr_image_url?: string };
export const listQrCodes = async (id: string): Promise<QrCode[]> => listOf<QrCode>((await crm().channels.getProp(id, 'qr_code')).data).filter((q) => q && q.code);
/** New QR code (no `code`), or change the message of an existing one. */
export const saveQrCode = (id: string, message: string, code?: string) =>
  crm().channels.setProp(id, 'qr_code', { body: { update: code ? { edit: true, code, message, format: 'PNG', data: { message, format: 'PNG' } } : { message, format: 'PNG' } } });

type Contact = { email?: string; landline_number?: string; mobile_number?: string; name?: string };
export type Compliance = { entity_name?: string; entity_type?: string; entity_type_custom?: string; is_registered?: boolean; customer_care_details?: Contact; grievance_officer_details?: Contact };
export const ENTITY_TYPES = ['LIMITED_LIABILITY_PARTNERSHIP', 'SOLE_PROPRIETORSHIP', 'PARTNERSHIP', 'PUBLIC_COMPANY', 'PRIVATE_COMPANY', 'OTHER'];
export const getCompliance = async (id: string): Promise<Compliance> => unwrap<Compliance>((await crm().channels.getProp(id, 'business_compliance')).data);
export const saveCompliance = (id: string, update: Compliance) => crm().channels.setProp(id, 'business_compliance', { body: { update } });

/** Loose on purpose: catches a missing "@" or domain, not every invalid address. */
export const looksLikeEmail = (v: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim());

const filled = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const mergeContact = (saved: Contact = {}, form: Contact = {}): Contact => {
  const out: Contact = {};
  for (const k of ['name', 'email', 'mobile_number', 'landline_number'] as const) {
    const v = filled(form[k]) || filled(saved[k]);
    if (v) out[k] = v;
  }
  return out;
};

/**
 * What "Save details" sends: what the owner typed, on top of what was already saved.
 * A box left empty never wipes a saved value (it keeps it), and nothing empty is sent at all.
 * `changed` is false when the form holds nothing new, so there is nothing to save.
 */
export const complianceUpdate = (saved: Compliance, form: Compliance): { update: Compliance; changed: boolean } => {
  const update: Compliance = {};
  const name = filled(form.entity_name) || filled(saved.entity_name);
  if (name) update.entity_name = name;
  const type = filled(form.entity_type) || filled(saved.entity_type);
  if (type) update.entity_type = type;
  if (type === 'OTHER') {
    const custom = filled(form.entity_type_custom) || filled(saved.entity_type_custom);
    if (custom) update.entity_type_custom = custom;
  }
  const care = mergeContact(saved.customer_care_details, form.customer_care_details);
  if (Object.keys(care).length) update.customer_care_details = care;
  const officer = mergeContact(saved.grievance_officer_details, form.grievance_officer_details);
  if (Object.keys(officer).length) update.grievance_officer_details = officer;
  // The same shape built from the saved copy alone: any difference is something the owner typed.
  const before = JSON.stringify({
    n: filled(saved.entity_name), t: filled(saved.entity_type), c: filled(saved.entity_type) === 'OTHER' ? filled(saved.entity_type_custom) : '',
    care: mergeContact(saved.customer_care_details), officer: mergeContact(saved.grievance_officer_details),
  });
  const after = JSON.stringify({ n: name, t: type, c: type === 'OTHER' ? filled(update.entity_type_custom) : '', care, officer });
  return { update, changed: before !== after };
};

export type Commerce = { is_cart_enabled?: boolean; is_catalog_visible?: boolean };
export const getCommerce = async (id: string): Promise<Commerce> => unwrap<Commerce>((await crm().channels.getProp(id, 'business_commerce')).data);
export const saveCommerce = (id: string, update: Commerce) => crm().channels.setProp(id, 'business_commerce', { body: { update } });
export const metaLink = async (id: string, target: 'meta_catalog_manager' | 'link_whatsApp_catalog'): Promise<string> => {
  const u = (await crm().channels.getProp<string>(id, 'redirect_url', { target })).data;
  return typeof u === 'string' ? u : '';
};

/** Messages sent and delivered over the last `days` days, from Meta. */
export const messageTotals = async (id: string, days = 30): Promise<{ sent: number; delivered: number }> => {
  const end = Math.floor(Date.now() / 1000);
  const data = (await crm().channels.getProp(id, 'message_analytics', { start: end - days * 86400, end, breakdown: 'DAY' })).data as unknown;
  let sent = 0, delivered = 0;
  const walk = (v: unknown) => {
    if (Array.isArray(v)) return v.forEach(walk);
    if (!v || typeof v !== 'object') return;
    const o = v as Record<string, unknown>;
    if (typeof o.sent === 'number') sent += o.sent;
    if (typeof o.delivered === 'number') delivered += o.delivered;
    Object.values(o).forEach((x) => { if (x && typeof x === 'object') walk(x); });
  };
  walk(data);
  return { sent, delivered };
};

/** How many broadcasts the billing page adds up one by one; older ones are counted under "everything else". */
export const BROADCAST_COST_LIMIT = 40;

/** The newest broadcasts first, then the limit: a long history must never push out the latest ones. */
export const newestCasts = <T extends { when: number; ids: string[] }>(casts: T[], limit = BROADCAST_COST_LIMIT): T[] =>
  casts.filter((c) => c.ids.length).sort((a, b) => b.when - a.when).slice(0, limit);

/**
 * What the period's total holds beyond the listed broadcasts (other messages, older broadcasts),
 * so the list adds up to the total. Never negative.
 */
export const restOfCharges = (total: { amount: number; conversations: number }, listed: { amount: number; conversations: number }[]) => ({
  amount: Math.max(0, Math.round((total.amount - listed.reduce((n, r) => n + r.amount, 0)) * 10_000) / 10_000),
  conversations: Math.max(0, total.conversations - listed.reduce((n, r) => n + r.conversations, 0)),
});

/**
 * What each recent broadcast cost on this channel (broadcasts that cost nothing here are left out).
 * `casts` are the broadcasts to add up, each with the campaign ids that carried it.
 */
export type CastCost = { id: string; name: string; when: number; amount: number; conversations: number };
export const costByBroadcast = async (channelId: string, casts: { id: string; name: string; when: number; ids: string[] }[], days = 0): Promise<CastCost[]> => {
  const range = days ? { range: { start: Math.floor(Date.now() / 1000) - days * 86400, end: 0 } } : {};
  const out: CastCost[] = [];
  const list = newestCasts(casts);
  for (let i = 0; i < list.length; i += 5) {
    const part = await Promise.all(
      list.slice(i, i + 5).map(async (c) => {
        const res = await crm().billing.stats(channelId, 'summary', { campaign: c.ids, ...range } as never).catch(() => ({ data: [] as { totalDeductionAmount?: number; totalRecords?: number }[] }));
        const rows = res.data ?? [];
        return { id: c.id, name: c.name, when: c.when, amount: fromLedger(rows.reduce((n, r) => n + (Number(r.totalDeductionAmount) || 0), 0)), conversations: rows.reduce((n, r) => n + (r.totalRecords || 0), 0) };
      }),
    );
    out.push(...part);
  }
  return out.filter((r) => r.conversations > 0).sort((a, b) => b.when - a.when);
};
