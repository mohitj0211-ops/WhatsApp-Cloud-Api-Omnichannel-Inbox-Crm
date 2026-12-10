/**
 * Broadcasts: campaigns the dashboard sends through the WA Starbuz connector,
 * which delivers them over the account's working WhatsApp route and keeps the
 * dashboard's own record (name, template, values, audience, timing). Status and
 * delivery numbers come back from the connector, so these show and behave like
 * any other campaign.
 */
import { env } from '@/config/env';
import { activeClientId } from '@/services/crm/client';
import type { LegacyPayload } from '@/services/crm/campaigns';
import { activeAccountId, tokenFor } from '@/stores/accounts';

export type Broadcast = {
  id: string;
  name: string;
  template: string;
  language: string;
  header: string | null;
  audience: string;
  skipped: number;
  receivers: number;
  createdAt: number;
  scheduledAt: number | null;
  status: 'scheduled' | 'sending' | 'cancelled';
  values?: Record<string, string>;
};
export type BroadcastState = {
  status: 'scheduled' | 'sending' | 'completed' | 'cancelled';
  sent: number;
  delivered: number;
  read: number;
  replied: number;
  failed: number;
  queued: number;
  buttons: { reply: string; count: number }[];
  startedAt: number | null;
  completedAt: number | null;
};

export const isBroadcastId = (id: string | undefined) => !!id && /^r_[a-z0-9]{6,32}$/.test(id);
export const broadcastsEnabled = () => !!env.legacyUrl;

const ERRORS: Record<string, string> = {
  sign_in_required: 'Please sign in again.',
  no_access_to_channel: "This login can't open that channel.",
  no_crm_key: "This channel isn't set up for broadcasts yet. Contact support.",
  channel_not_found: "This channel isn't set up for broadcasts yet. Contact support.",
  send_unreachable: "The broadcast service didn't answer. Try again in a moment.",
  send_rejected: 'WhatsApp refused this broadcast.',
  already_started: 'It has already started, so it can no longer be cancelled.',
  not_found: 'This campaign no longer exists.',
  slow_down: 'Too many requests. Wait a minute and try again.',
};

const call = async <T>(path: string, body?: unknown): Promise<T> => {
  if (!env.legacyUrl) throw new Error('Broadcasts are not available here.');
  const res = await fetch(`${env.legacyUrl}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      authorization: `Bearer ${tokenFor(activeAccountId())}`,
      'x-client-id': activeClientId(),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string; detail?: string };
  if (!res.ok) throw new Error(`${ERRORS[data.error ?? ''] ?? `Broadcast error (${res.status})`}${data.error === 'send_rejected' && data.detail ? ` ${data.detail}` : ''}`);
  return data as T;
};

export type BroadcastMeta = { name: string; values: Record<string, string>; header?: string | null; audience: string; skipped: number };

/**
 * Sends a prepared campaign. Big audiences go in parts of 5,000 under one
 * record. Returns the record's id and how many it went to.
 */
export const sendBroadcast = async (channelId: string, meta: BroadcastMeta, legacy: LegacyPayload, at?: Date): Promise<{ id: string; receivers: number }> => {
  const parts = Math.ceil(legacy.receivers.length / 5000);
  let id: string | undefined;
  let receivers = 0;
  for (let i = 0; i < parts; i += 1) {
    const r = await call<{ id: string; receivers: number }>(`/legacy/channels/${channelId}/campaigns/send`, {
      title: meta.name,
      message: legacy.message,
      receivers: legacy.receivers.slice(i * 5000, (i + 1) * 5000),
      schedule: at ? at.getTime() : 0,
      relay: id ? { id } : { meta },
    });
    id = r.id;
    receivers += r.receivers;
  }
  return { id: id!, receivers };
};

export const listBroadcasts = (channelId: string) => call<{ rows: Broadcast[] }>(`/legacy/channels/${channelId}/relay`).then((r) => r.rows);

export const getBroadcast = (channelId: string, id: string) =>
  call<{ campaign: Broadcast; state: BroadcastState }>(`/legacy/channels/${channelId}/relay/${id}`);

export const cancelBroadcast = (channelId: string, id: string) => call(`/legacy/channels/${channelId}/relay/${id}/cancel`, {});

/** What the list shows for a record without fetching its report. */
export const broadcastListState = (b: Broadcast): BroadcastState['status'] =>
  b.status === 'cancelled' ? 'cancelled' : b.scheduledAt && b.scheduledAt > Date.now() ? 'scheduled' : Date.now() - (b.scheduledAt ?? b.createdAt) > 6 * 3600_000 ? 'completed' : 'sending';
