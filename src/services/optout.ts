/**
 * Opt-out: people who reply STOP (or tap a "Stop messages" button) are left out
 * of broadcasts unless the sender chooses to include them.
 *
 * Two sources, merged:
 *   - the contact's `opt_out` custom field (`1` / yes / true), the same field the
 *     old panel used;
 *   - STOP / START replies the WA Starbuz connector caught from the channel's
 *     webhook, newest first. They are also written back to the contact's field
 *     (`syncOptOuts`), with the signed-in person's own login, so they show up in
 *     filters and on the contact.
 */
import { env } from '@/config/env';
import { phoneKey } from '@/lib/phone';
import { activeClientId, crm } from '@/services/crm/client';
import { readJson, writeJson } from '@/services/storage';
import { activeAccountId, tokenFor } from '@/stores/accounts';
import { originHeaders } from '@/services/sso/client';

export const OPT_OUT_FIELD = 'opt_out';
const YES = ['1', 'yes', 'true', 'y'];
export const isOptedOutValue = (v: unknown) => YES.includes(String(v ?? '').trim().toLowerCase());

type OptEvent = { n: string; a: 'stop' | 'start'; t: number };

/** STOP / START replies since `since` (ms), from the connector. Empty when it isn't set up. */
const fetchEvents = async (channelId: string, since = 0): Promise<OptEvent[]> => {
  if (!env.legacyUrl || !channelId) return [];
  try {
    const res = await fetch(`${env.legacyUrl}/legacy/channels/${channelId}/optouts?since=${since}`, {
      headers: { authorization: `Bearer ${tokenFor(activeAccountId())}`, 'x-client-id': activeClientId(), ...originHeaders() },
    });
    if (!res.ok) return [];
    const body = (await res.json()) as { events?: OptEvent[] };
    return body.events ?? [];
  } catch {
    return [];
  }
};

/** Latest STOP/START per number (last-10-digit key). */
const latest = (events: OptEvent[]) => {
  const out = new Map<string, { a: OptEvent['a']; n: string; t: number }>();
  for (const e of [...events].sort((x, y) => x.t - y.t)) out.set(phoneKey(e.n), e);
  return out;
};

const optOutConditions = () =>
  YES.map((value, i) => ({ operator: i ? ('or' as const) : null, field_id: OPT_OUT_FIELD, field_type: 'string' as const, condition: 'equal to' as const, value }));

/** Does this account have the opt_out field at all? */
const hasField = async () => {
  try {
    const res = await crm().customFields.list({ rows: 100, search: OPT_OUT_FIELD });
    return res.data.some((f) => f.slug === OPT_OUT_FIELD);
  } catch {
    return true;
  }
};

/** Makes sure the account has the opt_out field (creates it when missing). */
export const ensureOptOutField = async () => {
  if (await hasField()) return;
  await crm().customFields.create({ name: 'Opt out', slug: OPT_OUT_FIELD, dataType: 'text' });
};

/**
 * Every opted-out number on this channel, as last-10-digit keys: contacts with
 * opt_out = yes, plus STOP replies not yet undone by START.
 */
export const optedOutKeys = async (channelId: string): Promise<Set<string>> => {
  const keys = new Set<string>();
  try {
    for await (const c of crm().contacts.iterate({ rows: 100, filter: { conditions: optOutConditions() } })) {
      const phone = c.profile?.whatsapp?.identifier;
      if (phone) keys.add(phoneKey(phone));
      if (keys.size > 50_000) break;
    }
  } catch {
    /* no field on this account: rely on the replies */
  }
  for (const [k, e] of latest(await fetchEvents(channelId))) {
    if (e.a === 'stop') keys.add(k);
    else keys.delete(k);
  }
  return keys;
};

/** How many contacts are opted out (for the campaign Audience step). */
export const countOptedOut = async (channelId: string): Promise<number> => (await optedOutKeys(channelId)).size;

const syncKey = (channelId: string) => `optout.synced.${channelId}`;

/**
 * Writes STOP / START replies that arrived since the last sync onto the
 * contacts' opt_out field. Safe to run from several devices: it only sets the
 * value the latest reply asks for.
 */
export const syncOptOuts = async (channelId: string): Promise<number> => {
  if (!env.legacyUrl || !channelId) return 0;
  const since = readJson<number>(syncKey(channelId)) ?? 0;
  const events = await fetchEvents(channelId, since);
  if (!events.length) return 0;
  if (!(await hasField())) {
    try {
      await crm().customFields.create({ name: 'Opt out', slug: OPT_OUT_FIELD, dataType: 'text' });
    } catch {
      return 0;
    }
  }
  let changed = 0;
  for (const [, e] of latest(events)) {
    try {
      const res = await crm().contacts.list({ rows: 5, search: e.n.slice(-10) });
      const want = e.a === 'stop' ? '1' : '0';
      for (const c of res.data) {
        const id = c.profile?.whatsapp?.identifier ?? '';
        if (phoneKey(id) !== phoneKey(e.n)) continue;
        const hash = { ...(c.custom_field_hash ?? {}) } as Record<string, unknown>;
        if (String(hash[OPT_OUT_FIELD] ?? '') === want) continue;
        hash[OPT_OUT_FIELD] = want;
        await crm().contacts.update(c.id, { custom_field_hash: hash });
        changed += 1;
      }
    } catch {
      /* try again next sync */
      return changed;
    }
  }
  writeJson(syncKey(channelId), Math.max(...events.map((e) => e.t)));
  return changed;
};

/** Asks the connector to add the channel's STOP webhook (with this login), once per channel per device. */
const ensureWebhook = async (channelId: string) => {
  if (!env.legacyUrl) return;
  // v2: the webhook now also brings delivery results (who got it, who failed and why), so every device asks once more.
  const key = `optout.hook.v2.${channelId}`;
  if (readJson<boolean>(key)) return;
  try {
    const res = await fetch(`${env.legacyUrl}/legacy/channels/${channelId}/optouts/setup`, {
      method: 'POST',
      headers: { authorization: `Bearer ${tokenFor(activeAccountId())}`, 'x-client-id': activeClientId(), ...originHeaders() },
    });
    if (res.ok) writeJson(key, true);
  } catch {
    /* next app start */
  }
};

const synced = new Set<string>();
/** Runs `syncOptOuts` once per channel per app session (and again every 10 minutes while open). */
export const syncOptOutsInBackground = (channelIds: string[]) => {
  for (const id of channelIds) {
    const k = `${activeAccountId() ?? ''}|${id}`;
    if (synced.has(k)) continue;
    synced.add(k);
    // Both retry on the timer: a login that was still refreshing at start-up is fine ten minutes later.
    const run = () => {
      void ensureWebhook(id);
      void syncOptOuts(id).catch(() => 0);
    };
    setTimeout(run, 5000);
    setInterval(run, 10 * 60_000);
  }
};
