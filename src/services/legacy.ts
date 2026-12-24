/**
 * The old panel's campaign history, read through the WA Starbuz connector
 * (EXPO_PUBLIC_LEGACY_URL). Read-only. The connector checks with the gateway
 * that the signed-in person can open the channel before it answers, so this
 * only ever shows a channel's own campaigns.
 */
import { connectorError } from '@/lib/friendlyError';
import { env } from '@/config/env';
import { activeClientId } from '@/services/crm/client';
import { activeAccountId, tokenFor } from '@/stores/accounts';
import { originHeaders } from '@/services/sso/client';

export type LegacyCampaign = {
  id: string;
  name: string;
  type: string;
  mode: string;
  status: string;
  receivers: number;
  queueSize: number;
  messages: number;
  scheduledAt: number | null;
  processedAt: number | null;
  completedAt: number | null;
  createdAt: number | null;
};
export type LegacyReport = {
  messages: { sent: number; delivered: number; read: number; replied: number; failed: number; buttons: { reply: string; count: number }[] }[];
};

export const legacyEnabled = () => !!env.legacyUrl;

const ERRORS: Record<string, string> = {
  sign_in_required: 'Please sign in again.',
  no_access_to_channel: "This login can't open that channel.",
  channel_not_found: "Earlier campaigns aren't available for this WhatsApp number. Contact WA Starbuz support.",
  no_crm_key: "Earlier campaigns aren't set up for this WhatsApp number yet. Contact WA Starbuz support.",
  old_panel_unreachable: "Couldn't load your earlier campaigns just now. Try again in a moment.",
  gateway_unreachable: "Couldn't check your login just now. Try again in a moment.",
  slow_down: 'Too many requests. Wait a minute and try again.',
  recipients_unavailable: "Couldn't load the list of recipients just now. Try again in a moment.",
};

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${env.legacyUrl}${path}`, {
    headers: { authorization: `Bearer ${tokenFor(activeAccountId())}`, 'x-client-id': activeClientId(), ...originHeaders() },
  });
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(connectorError(res.status, body.error, ERRORS, 'earlier campaigns'));
  return body as T;
}

export const legacyCampaigns = (channelId: string, page: number) =>
  get<{ page: number; rows: LegacyCampaign[]; more: boolean }>(`/legacy/channels/${channelId}/campaigns?page=${page}`);

export const legacyReport = (channelId: string, campaignId: string) =>
  get<LegacyReport>(`/legacy/channels/${channelId}/campaigns/${campaignId}/report`);

/** The number's current daily limit, read live from Meta. `limit` is null when it is unlimited or not known. */
export type NumberLimit = { tier: string | null; limit: number | null };
export const numberLimit = (channelId: string) => get<NumberLimit>(`/legacy/channels/${channelId}/number-limit`);
/** "2,000", "Unlimited", or nothing when Meta gave no limit. */
export const dailyLimitLabel = (l: NumberLimit | null): string | undefined =>
  l?.limit ? l.limit.toLocaleString('en-IN') : l?.tier === 'TIER_UNLIMITED' ? 'Unlimited' : undefined;

export type LegacyCharges = {
  start: number;
  end: number;
  currency: string;
  total: number;
  conversations: number;
  categories: { category: string; conversations: number; amount: number }[];
};

/** What the channel was charged between two times (unix seconds), by category. */
export const legacyCharges = (channelId: string, start: number, end: number) =>
  get<LegacyCharges>(`/legacy/channels/${channelId}/charges?start=${start}&end=${end}`);

/**
 * Sending windows for completed campaigns, merged where they overlap (two
 * campaigns sent at the same minute share one window, and its cost is split
 * between them by how many people each went to).
 */
export type CostWindow = { start: number; end: number; ids: string[]; weights: Record<string, number> };
export const costWindows = (rows: LegacyCampaign[]): CostWindow[] => {
  const spans = rows
    .filter((c) => c.status === 'completed' && c.completedAt && (c.processedAt || c.scheduledAt))
    .map((c) => ({ id: c.id, w: c.receivers || 1, start: Math.floor((c.processedAt || c.scheduledAt)! / 1000) - 30, end: Math.ceil(c.completedAt! / 1000) + 90 }))
    .sort((a, b) => a.start - b.start);
  const out: CostWindow[] = [];
  for (const s of spans) {
    const last = out[out.length - 1];
    if (last && s.start <= last.end && Math.max(last.end, s.end) - last.start <= 6 * 3600) {
      last.end = Math.max(last.end, s.end);
      last.ids.push(s.id);
      last.weights[s.id] = s.w;
    } else out.push({ start: s.start, end: Math.min(s.end, s.start + 6 * 3600), ids: [s.id], weights: { [s.id]: s.w } });
  }
  return out;
};

export type CampaignReply = { n: string; x: string; k: string; t: number };
/** Customer replies the connector saved between two times (ms); `since` is when saving began. */
export const repliesBetween = (channelId: string, from: number, to: number) =>
  get<{ replies: CampaignReply[]; since: number | null }>(`/legacy/channels/${channelId}/replies?from=${Math.floor(from)}&to=${Math.floor(to)}`);

/** One person a campaign went to, with when it reached them (unix seconds) or why it failed. */
export type Recipient = { n: string; name: string; sent: number | null; delivered: number | null; read: number | null; failed: number | null; error: string; reply: string; replied: number | null };
export type RecipientStatus = 'all' | 'sent' | 'delivered' | 'read' | 'replied' | 'failed';
/** A page (50) of a campaign's recipients, optionally only those at one status. */
export const legacyRecipients = (channelId: string, campaignId: string, status: RecipientStatus, page: number) =>
  get<{ rows: Recipient[]; page: number; more: boolean; keys?: string[] }>(
    `/legacy/channels/${channelId}/campaigns/${campaignId}/recipients?status=${status}&page=${page}`,
  );
