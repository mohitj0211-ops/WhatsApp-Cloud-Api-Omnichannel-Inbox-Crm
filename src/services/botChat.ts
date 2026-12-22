/**
 * "Build with AI" chat: the short clarifying step, a plain explanation of a bot, a WhatsApp
 * template draft, and the CRM setup (contact fields and tags) a built bot needs.
 */
import { env } from '@/config/env';
import { crm, activeClientId } from '@/services/crm/client';
import { createField, listAllCustomFields } from '@/services/crm/fields';
import { createTemplate } from '@/services/crm/whatsapp';
import { GenError, type Flow } from '@/services/bots';
import { originHeaders } from '@/services/sso/client';
import { activeAccountId, tokenFor } from '@/stores/accounts';

export type ChatTurn = { r: 'user' | 'assistant'; t: string };
export type PlanResult = { ready: boolean; questions: { q: string; options: string[] }[]; understood: string; brief: string };
export type Outline = { title: string; steps: string[]; assumed: string[]; cannot: string[]; brief: string };
export type TemplateNeed = { step: string; why: string; text: string };
export type TemplateDraftAi = { name: string; category: 'UTILITY' | 'MARKETING'; language: string; body: string; examples: Record<string, string>; buttons: string[]; footer: string };

const post = async <T>(c: string, path: string, body: unknown): Promise<T> => {
  if (!env.legacyUrl) throw new GenError('off', 'Bots are not available here.');
  let res: Response;
  try {
    res = await fetch(`${env.legacyUrl}/legacy/channels/${c}${path}`, {
      method: 'POST',
      headers: { authorization: `Bearer ${tokenFor(activeAccountId())}`, 'x-client-id': activeClientId(), ...originHeaders(), 'content-type': 'application/json' },
      body: JSON.stringify(body),
    });
  } catch {
    throw new GenError('offline', 'Could not reach the server. Check your internet and try again.');
  }
  const data = (await res.json().catch(() => ({}))) as T & { error?: string; message?: string };
  if (!res.ok) throw new GenError(data.error ?? 'failed', data.message || 'Something went wrong. Try again in a minute.');
  return data;
};

export const planBot = (c: string, messages: ChatTurn[]) => post<PlanResult>(c, '/bots/plan', { messages });
/** The plan in plain numbered words, shown before anything is built. With a plan: one change, or a fresh version. */
export const outlineBot = (c: string, messages: ChatTurn[], o: { plan?: string[]; change?: string; fresh?: boolean } = {}) => post<Outline>(c, '/bots/outline', { messages, ...o });
/** The owner approved these steps (as shown, or edited by hand): the description the bot is built from. */
export const approvePlan = (c: string, messages: ChatTurn[], plan: string[]) => post<{ steps: string[]; brief: string }>(c, '/bots/outline', { messages, plan, approve: true });
export const explainFlow = (c: string, draft: Flow) => post<{ bullets: string[]; templateNeeds: TemplateNeed[] }>(c, '/bots/explain', { draft });
/** The AI template draft that fills the template creator (policy-checked, with the header and category chosen). */
export type AiTemplateDraft = {
  name: string;
  category: 'UTILITY' | 'MARKETING' | 'AUTHENTICATION';
  categoryReason?: string;
  language: string;
  header: { format: 'NONE' | 'TEXT' | 'IMAGE' | 'VIDEO' | 'DOCUMENT'; text: string };
  body: string;
  examples: Record<string, string>;
  footer: string;
  buttons: ({ type: 'QUICK_REPLY'; text: string } | { type: 'URL'; text: string; url: string } | { type: 'PHONE_NUMBER'; text: string; phone: string })[];
};
export type AiTemplateResult = { draft: AiTemplateDraft; categoryReason: string; warnings: string[] };
/** Write a WhatsApp-policy-safe template from a prompt (or revise the current one), to fill the creator. */
export const aiTemplate = (
  c: string,
  input: { about?: string; category?: string; header?: string; language?: string; current?: unknown; change?: string },
) => post<AiTemplateResult>(c, '/templates/ai', input);

export const draftTemplate = (c: string, about: string, language = 'en') => post<{ template: TemplateDraftAi }>(c, '/bots/template-draft', { about, language }).then((r) => r.template);

/** Sends the drafted template to WhatsApp for approval. Only ever called from the owner's tap. */
export const submitTemplate = (channelId: string, t: TemplateDraftAi) =>
  createTemplate(channelId, {
    name: t.name,
    category: t.category,
    language: t.language,
    header: { format: 'NONE', text: '' },
    body: t.body,
    bodySamples: t.examples,
    footer: t.footer,
    buttons: t.buttons.map((text) => ({ type: 'QUICK_REPLY' as const, text })),
    submit: true,
  });

/** Contact fields (saved to the CRM) and tags a bot uses. */
export function crmNeeds(flow: Flow): { fields: string[]; tags: string[] } {
  const fields = new Set<string>(), tags = new Set<string>();
  for (const st of Object.values(flow.steps ?? {}) as { type?: string; crmField?: string; items?: { kind?: string; key?: string; tags?: string[]; field?: string }[] }[]) {
    if (st?.type === 'question' && st.crmField) fields.add(st.crmField);
    for (const a of st?.items ?? []) {
      if (a?.kind === 'crm_field' && a.key) fields.add(a.key);
      if (a?.kind === 'tag') for (const t of a.tags ?? []) if (t?.trim()) tags.add(t.trim());
    }
  }
  return { fields: [...fields].slice(0, 30), tags: [...tags].slice(0, 30) };
}

const COLORS = ['#2A2283', '#16A34A', '#F59E0B', '#EF4444', '#7C3AED', '#0D9488', '#DB2777', '#0EA5E9'];
const norm = (s: string) => s.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
const pretty = (k: string) => k.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()).trim();

/**
 * Creates, in this panel, the contact fields and tags the bot needs that don't exist yet
 * (fields made here sync to the older panel on their own). Returns what it made and what failed.
 */
export async function ensureCrmSetup(flow: Flow): Promise<{ fields: string[]; tags: string[]; failed: string[] }> {
  const need = crmNeeds(flow);
  const made = { fields: [] as string[], tags: [] as string[], failed: [] as string[] };
  if (need.fields.length) {
    try {
      const all = await listAllCustomFields();
      const have = new Set(all.flatMap((f) => [f.slug, norm(f.name || ''), (f.name || '').trim().toLowerCase()]));
      const taken = new Set(all.map((f) => f.slug));
      for (const k of need.fields) {
        if (have.has(k) || have.has(norm(k)) || have.has(k.trim().toLowerCase())) continue;
        try {
          const f = (await createField({ name: pretty(k), type: 'text', taken })) as { slug?: string };
          if (f?.slug) taken.add(f.slug);
          have.add(norm(k));
          made.fields.push(pretty(k));
        } catch { made.failed.push(`contact field “${pretty(k)}”`); }
      }
    } catch { made.failed.push('contact fields'); }
  }
  if (need.tags.length) {
    try {
      const have = new Set<string>();
      for (let page = 1; page < 20; page++) {
        const res = await crm().contactTags.list({ page, rows: 100 });
        res.data.forEach((t) => have.add(t.name.trim().toLowerCase()));
        if (res.data.length < 100) break;
      }
      for (const t of need.tags) {
        if (have.has(t.toLowerCase())) continue;
        try {
          await crm().contactTags.create({ name: t, color: COLORS[have.size % COLORS.length] });
          have.add(t.toLowerCase());
          made.tags.push(t);
        } catch { made.failed.push(`tag “${t}”`); }
      }
    } catch { made.failed.push('tags'); }
  }
  return made;
}
