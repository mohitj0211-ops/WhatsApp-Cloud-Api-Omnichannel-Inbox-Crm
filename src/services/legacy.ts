/**
 * The old panel's campaign history, read through the WA Starbuz connector
 * (EXPO_PUBLIC_LEGACY_URL). Read-only. The connector checks with the gateway
 * that the signed-in person can open the channel before it answers, so this
 * only ever shows a channel's own campaigns.
 */
import { env } from '@/config/env';
import { activeClientId } from '@/services/crm/client';
import { activeAccountId, tokenFor } from '@/stores/accounts';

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
  channel_not_found: "This channel isn't in the old panel.",
  no_crm_key: "The old panel has no CRM key for this channel's owner.",
  old_panel_unreachable: "The old panel didn't answer. Try again in a moment.",
  gateway_unreachable: "Couldn't check your login just now. Try again in a moment.",
  slow_down: 'Too many requests. Wait a minute and try again.',
};

async function get<T>(path: string): Promise<T> {
  const res = await fetch(`${env.legacyUrl}${path}`, {
    headers: { authorization: `Bearer ${tokenFor(activeAccountId())}`, 'x-client-id': activeClientId() },
  });
  const body = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(ERRORS[body.error ?? ''] ?? `Old panel error (${res.status})`);
  return body as T;
}

export const legacyCampaigns = (channelId: string, page: number) =>
  get<{ page: number; rows: LegacyCampaign[]; more: boolean }>(`/legacy/channels/${channelId}/campaigns?page=${page}`);

export const legacyReport = (channelId: string, campaignId: string) =>
  get<LegacyReport>(`/legacy/channels/${channelId}/campaigns/${campaignId}/report`);
