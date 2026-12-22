/**
 * Broadcasts: campaigns the dashboard sends through the WA Starbuz connector,
 * which delivers them over the account's working WhatsApp route and keeps the
 * dashboard's own record (name, template, values, audience, timing). Status and
 * delivery numbers come back from the connector, so these show and behave like
 * any other campaign.
 */
import { connectorError } from '@/lib/friendlyError';
import { env } from '@/config/env';
import { activeClientId } from '@/services/crm/client';
import type { LegacyPayload } from '@/services/crm/campaigns';
import { activeAccountId, tokenFor } from '@/stores/accounts';
import { originHeaders } from '@/services/sso/client';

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
  status: 'ready' | 'triggering' | 'scheduled' | 'sending' | 'cancelled';
  triggeredAt?: number;
  /** The old-panel campaign(s) that carried it. */
  oldIds?: string[];
  /** Button replies kept on the contact: the field, and what each button stores. */
  saveReply?: SaveReply | null;
  /** Status and times from the old panel's list (the relay list adds it). */
  live?: { status: 'ready' | 'scheduled' | 'sending' | 'completed' | 'cancelled'; startedAt: number | null; completedAt: number | null };
  values?: Record<string, string>;
  /** A follow-up sent from an inbox broadcast thread: that thread's first broadcast. */
  thread?: string | null;
};
export type BroadcastState = {
  status: 'ready' | 'scheduled' | 'sending' | 'completed' | 'cancelled';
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
  already_sent: 'This broadcast has already been sent.',
  in_progress: 'It is being sent right now.',
  nothing_to_send: 'There is no one left to send this to.',
  too_large: 'This draft is too big to save. Try fewer pasted numbers.',
  store_failed: "Couldn't save it. Try again.",
  delete_refused: "This campaign couldn't be deleted. It may already be sending or finished.",
  not_found: 'This campaign no longer exists.',
  slow_down: 'Too many requests. Wait a minute and try again.',
};

export const connectorCall = async <T>(path: string, body?: unknown): Promise<T> => {
  if (!env.legacyUrl) throw new Error('Broadcasts are not available here.');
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
  const data = (await res.json().catch(() => ({}))) as { error?: string; detail?: string };
  if (!res.ok) throw new Error(`${connectorError(res.status, data.error, ERRORS, 'broadcasts')}${data.error === 'send_rejected' && data.detail ? ` ${data.detail}` : ''}`);
  return data as T;
};

export type SaveReply = { field: string; map: Record<string, string> };
/** `thread`: the first broadcast of the inbox thread this one was sent from (a follow-up to the same people). */
export type BroadcastMeta = { name: string; values: Record<string, string>; header?: string | null; audience: string; skipped: number; saveReply?: SaveReply | null; thread?: string | null };

/**
 * Sets up a broadcast with its recipients, ready to send: nothing goes out
 * until its Send button (`triggerBroadcast`). Big audiences are stored in parts
 * of 5,000 under one record. Returns the record's id and how many it holds.
 */
export const sendBroadcast = async (channelId: string, meta: BroadcastMeta, legacy: LegacyPayload, at?: Date): Promise<{ id: string; receivers: number }> => {
  const parts = Math.ceil(legacy.receivers.length / 5000);
  let id: string | undefined;
  let receivers = 0;
  for (let i = 0; i < parts; i += 1) {
    const r = await connectorCall<{ id: string; receivers: number }>(`/legacy/channels/${channelId}/campaigns/send`, {
      title: meta.name,
      message: legacy.message,
      receivers: legacy.receivers.slice(i * 5000, (i + 1) * 5000),
      schedule: at ? at.getTime() : 0,
      relay: id ? { id } : { meta },
      hold: true,
    });
    id = r.id;
    receivers += r.receivers;
  }
  return { id: id!, receivers };
};

export const listBroadcasts = (channelId: string) => connectorCall<{ rows: Broadcast[] }>(`/legacy/channels/${channelId}/relay`).then((r) => r.rows);

export const getBroadcast = (channelId: string, id: string) =>
  connectorCall<{ campaign: Broadcast; state: BroadcastState }>(`/legacy/channels/${channelId}/relay/${id}`);

/** The Send button: sends a ready broadcast now, or at `at`. */
export const triggerBroadcast = (channelId: string, id: string, at?: Date | null) =>
  connectorCall<{ ok: true; receivers: number; scheduledAt: number | null }>(`/legacy/channels/${channelId}/relay/${id}/trigger`, at === undefined ? {} : { schedule: at ? at.getTime() : 0 });

/** Cancels a scheduled one or discards a ready one; `remove` drops a ready one from the list (it was edited). */
export const cancelBroadcast = (channelId: string, id: string, remove = false) => connectorCall(`/legacy/channels/${channelId}/relay/${id}/cancel`, remove ? { remove: true } : {});

/** Deletes a broadcast record from the list (a scheduled one is cancelled first). */
export const deleteBroadcast = (channelId: string, id: string) => connectorCall(`/legacy/channels/${channelId}/relay/${id}/remove`, {});
/** Deletes a campaign made in the old panel. */
export const deleteOldCampaign = (channelId: string, id: string) => connectorCall(`/legacy/channels/${channelId}/campaigns/${id}/remove`, {});

/** What the list shows for a record without fetching its report. */
export const broadcastListState = (b: Broadcast): BroadcastState['status'] =>
  b.live?.status ??
  (b.status === 'cancelled' ? 'cancelled' : b.status === 'ready' ? 'ready' : b.status === 'triggering' ? 'sending' : b.scheduledAt && b.scheduledAt > Date.now() ? 'scheduled' : Date.now() - (b.scheduledAt ?? b.createdAt) > 6 * 3600_000 ? 'completed' : 'sending');

/* ------------------------------ Drafts ------------------------------ */

export type CampaignDraft = { id: string; name: string; template: string; audience: string; createdAt: number; updatedAt: number; state?: Record<string, unknown> };

export const listDrafts = (channelId: string) => connectorCall<{ rows: CampaignDraft[] }>(`/legacy/channels/${channelId}/drafts`).then((r) => r.rows);
export const getDraft = (channelId: string, id: string) => connectorCall<{ draft: CampaignDraft }>(`/legacy/channels/${channelId}/drafts/${id}`).then((r) => r.draft);
export const saveDraft = (channelId: string, d: { id?: string; relay?: string; name: string; template: string; audience: string; state: Record<string, unknown> }) =>
  connectorCall<{ ok: true; id: string; updatedAt: number }>(`/legacy/channels/${channelId}/drafts`, d);
export const removeDraft = (channelId: string, id: string) => connectorCall(`/legacy/channels/${channelId}/drafts/${id}/remove`, {});
export const isDraftId = (id: string | undefined) => !!id && /^d_[a-z0-9]{6,32}$/.test(id);
/** The saved setup of a broadcast, opened as a new one by Duplicate. */
export const copyIdOf = (broadcastId: string) => `d_${broadcastId.slice(2)}`;
