/**
 * Bot actions that change the CRM (tags, contact fields, assigning, closing a
 * chat) are queued by the bot engine, because the server has no lasting CRM
 * login. While the dashboard is open, this applies them with the signed-in
 * person's own login and reports each result back, so run history shows it.
 */
import type { Chat } from '@ab-ecosystem/cpaas';

import { phoneKey } from '@/lib/phone';
import { crmAck, crmQueue, type CrmJob } from '@/services/bots';
import { crm } from '@/services/crm/client';
import { createField, listAllCustomFields } from '@/services/crm/fields';
import { markDone, searchChats, setChatTags, transferChat } from '@/services/inbox/manager';
import { activeAccountId } from '@/stores/accounts';

const COLORS = ['#2A2283', '#16A34A', '#F59E0B', '#EF4444', '#7C3AED', '#0D9488', '#DB2777', '#0EA5E9'];
const busy = new Set<string>();

const findChat = async (acct: string, n: string): Promise<Chat | null> => {
  const rows = await searchChats(acct, String(n).slice(-10));
  return rows.find((c) => phoneKey(String((c.profile?.whatsapp as { identifier?: string } | undefined)?.identifier ?? '')) === phoneKey(n)) ?? null;
};

let tagCache: { at: number; rows: { id: string; name: string }[] } | null = null;
const allTags = async () => {
  if (tagCache && Date.now() - tagCache.at < 60_000) return tagCache.rows;
  const rows: { id: string; name: string }[] = [];
  for (let page = 1; page < 20; page++) {
    const res = await crm().contactTags.list({ page, rows: 100 });
    rows.push(...res.data.map((t) => ({ id: t.id, name: t.name })));
    if (res.data.length < 100) break;
  }
  tagCache = { at: Date.now(), rows };
  return rows;
};
const tagId = async (name: string, create: boolean): Promise<string | null> => {
  const hit = (await allTags()).find((t) => t.name.trim().toLowerCase() === name.trim().toLowerCase());
  if (hit) return hit.id;
  if (!create) return null;
  const made = (await crm().contactTags.create({ name: name.trim(), color: COLORS[Math.floor(Math.random() * COLORS.length)] })) as { id?: string; _id?: string };
  tagCache = null;
  return made.id ?? made._id ?? null;
};

let fieldCache: { at: number; slugs: Map<string, string> } | null = null;
/** The CRM field for a key the bot used (slug or name); creates a text field when there is none. */
async function ensureField(key: string): Promise<string> {
  if (!fieldCache || Date.now() - fieldCache.at > 120_000) {
    const all = await listAllCustomFields();
    fieldCache = { at: Date.now(), slugs: new Map(all.flatMap((f) => [[f.slug, f.slug], [(f.name || '').trim().toLowerCase(), f.slug]] as [string, string][])) };
  }
  const hit = fieldCache.slugs.get(key) ?? fieldCache.slugs.get(key.trim().toLowerCase());
  if (hit) return hit;
  const made = (await createField({ name: key.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()), type: 'text', taken: fieldCache.slugs.values() })) as { slug?: string };
  fieldCache = null;
  return made.slug ?? key;
}

async function apply(acct: string, j: CrmJob): Promise<void> {
  if (j.kind === 'crm_field') {
    if (!j.key) throw new Error('No field name');
    const slug = await ensureField(j.key);
    const res = await crm().contacts.list({ rows: 5, search: String(j.n).slice(-10) });
    const hits = res.data.filter((c) => phoneKey(c.profile?.whatsapp?.identifier ?? '') === phoneKey(j.n));
    if (!hits.length) throw new Error('Contact not found in the CRM yet');
    for (const c of hits) await crm().contacts.update(c.id, { custom_field_hash: { ...(c.custom_field_hash ?? {}), [slug]: j.value ?? '' } });
    return;
  }
  const chat = await findChat(acct, j.n);
  if (!chat) throw new Error('Chat not found in the inbox yet');
  if (j.kind === 'tag') {
    const have = (chat.tags ?? []).map((t) => t.id);
    const ids = (await Promise.all((j.tags ?? []).map((t) => tagId(t, j.op !== 'remove')))).filter((x): x is string => !!x);
    const next = j.op === 'remove' ? have.filter((x) => !ids.includes(x)) : [...new Set([...have, ...ids])];
    if (next.length !== have.length || next.some((x) => !have.includes(x))) await setChatTags(acct, chat, next);
  } else if (j.kind === 'assign') {
    if (!j.member) throw new Error('No teammate chosen');
    await transferChat(acct, chat, j.member);
  } else if (j.kind === 'close') {
    await markDone(acct, chat);
  }
}

export async function syncBotCrm(channelIds: string[]) {
  const acct = activeAccountId();
  if (!acct) return;
  for (const cid of channelIds) {
    if (busy.has(cid)) continue;
    busy.add(cid);
    try {
      const jobs = await crmQueue(cid).catch(() => [] as CrmJob[]);
      const results: { id: string; ok: boolean; err?: string }[] = [];
      for (const j of jobs.slice(0, 40)) {
        try { await apply(acct, j); results.push({ id: j.id, ok: true }); }
        catch (e) { results.push({ id: j.id, ok: false, err: e instanceof Error ? e.message : String(e) }); }
      }
      if (results.length) await crmAck(cid, results).catch(() => undefined);
    } finally {
      busy.delete(cid);
    }
  }
}
