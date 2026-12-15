/**
 * "Save reply as": a broadcast can keep each person's button reply on their
 * contact, in a custom field (as the old panel did). The connector records every
 * reply from the channel's webhook; this writes the ones that answer a recent
 * broadcast's buttons into that broadcast's field, with the signed-in person's
 * own login. It runs in the background while the app is open, like the STOP sync.
 */
import { env } from '@/config/env';
import { phoneKey } from '@/lib/phone';
import { listBroadcasts, type Broadcast } from '@/services/broadcasts';
import { activeClientId, crm } from '@/services/crm/client';
import { readJson, writeJson } from '@/services/storage';
import { activeAccountId, tokenFor } from '@/stores/accounts';
import { originHeaders } from '@/services/sso/client';

type Reply = { n: string; x: string; k: string; t: number };

/** Replies are matched to a broadcast for this long after it went out. */
const WINDOW = 3 * 86400_000;
const norm = (s: string) => s.trim().toLowerCase();

const fetchReplies = async (channelId: string, from: number, to: number): Promise<Reply[]> => {
  const res = await fetch(`${env.legacyUrl}/legacy/channels/${channelId}/replies?from=${from}&to=${to}`, {
    headers: { authorization: `Bearer ${tokenFor(activeAccountId())}`, 'x-client-id': activeClientId(), ...originHeaders() },
  });
  if (!res.ok) return [];
  return ((await res.json()) as { replies?: Reply[] }).replies ?? [];
};

const doneKey = (channelId: string, id: string) => `savereply.${channelId}.${id}`;

/** Writes one broadcast's button replies that came in since the last run. Returns how many contacts changed. */
const syncOne = async (channelId: string, b: Broadcast): Promise<number> => {
  const cfg = b.saveReply;
  const sent = b.triggeredAt ?? b.scheduledAt ?? b.createdAt;
  if (!cfg?.field || !sent || Date.now() - sent > WINDOW + 86400_000) return 0;
  const since = Math.max(sent, readJson<number>(doneKey(channelId, b.id)) ?? 0);
  const until = Math.min(Date.now(), sent + WINDOW);
  if (since >= until) return 0;
  const map = new Map(Object.entries(cfg.map ?? {}).map(([k, v]) => [norm(k), v]));
  const replies = (await fetchReplies(channelId, since, until)).filter((r) => r.k === 'button' && map.has(norm(r.x)));
  // The latest answer per person wins.
  const latest = new Map<string, Reply>();
  for (const r of replies.sort((x, y) => x.t - y.t)) latest.set(phoneKey(r.n), r);
  let changed = 0;
  for (const [, r] of latest) {
    const value = map.get(norm(r.x)) || r.x;
    try {
      const res = await crm().contacts.list({ rows: 5, search: r.n.slice(-10) });
      for (const c of res.data) {
        if (phoneKey(c.profile?.whatsapp?.identifier ?? '') !== phoneKey(r.n)) continue;
        const hash = { ...(c.custom_field_hash ?? {}) } as Record<string, unknown>;
        if (String(hash[cfg.field] ?? '') === value) continue;
        hash[cfg.field] = value;
        await crm().contacts.update(c.id, { custom_field_hash: hash });
        changed += 1;
      }
    } catch {
      return changed; // try the rest next run
    }
  }
  writeJson(doneKey(channelId, b.id), replies.length ? Math.max(...replies.map((r) => r.t)) : until);
  return changed;
};

let running = false;
/** One pass over every channel's recent broadcasts that save replies. */
export const syncSavedReplies = async (channelIds: string[]) => {
  if (!env.legacyUrl || running) return;
  running = true;
  try {
    for (const ch of channelIds) {
      let list: Broadcast[] = [];
      try {
        list = await listBroadcasts(ch);
      } catch {
        continue;
      }
      for (const b of list.filter((x) => x.saveReply && x.status !== 'ready' && x.status !== 'cancelled')) await syncOne(ch, b);
    }
  } finally {
    running = false;
  }
};
