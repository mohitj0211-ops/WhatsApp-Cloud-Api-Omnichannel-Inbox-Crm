/**
 * Link-click tracking through the WA Starbuz connector (go.starbuz.co).
 *
 * A template's link button is `https://go.starbuz.co/r/{{1}}`; the real address is
 * saved per template button. Each send asks for one code per person, so a tap is
 * logged (who, which link, which campaign, when) and then redirected.
 */
import { env } from '@/config/env';
import { activeClientId } from '@/services/crm/client';
import { activeAccountId, tokenFor } from '@/stores/accounts';
import { originHeaders } from '@/services/sso/client';

const call = async <T>(path: string, init?: { method?: string; body?: unknown }): Promise<T> => {
  if (!env.legacyUrl) throw new Error('trackingUnavailable');
  const res = await fetch(`${env.legacyUrl}${path}`, {
    method: init?.method ?? 'GET',
    headers: {
      authorization: `Bearer ${tokenFor(activeAccountId())}`,
      'x-client-id': activeClientId(),
      ...originHeaders(),
      ...(init?.body ? { 'content-type': 'application/json' } : {}),
    },
    body: init?.body ? JSON.stringify(init.body) : undefined,
  });
  if (!res.ok) throw new Error('trackingUnavailable');
  return (await res.json()) as T;
};

/** Saves where a template's tracked buttons really go: button index → address. */
export const saveTemplateLinks = (channelId: string, template: string, buttons: Record<string, string>) =>
  call(`/legacy/channels/${channelId}/links/template`, { method: 'POST', body: { template, buttons } });

/** Where each of this channel's tracked templates' buttons go: template name → index → address. */
export const templateLinks = (channelId: string) =>
  call<{ templates: Record<string, Record<string, string>> }>(`/legacy/channels/${channelId}/links/templates`).then((r) => r.templates);

/** One code per item, in order (null when the template's address isn't known). Batches of 5,000. */
export const trackingCodes = async (channelId: string, template: string, items: { n: string; btn: number; dest?: string }[], campaign: string) => {
  const out: (string | null)[] = [];
  for (let i = 0; i < items.length; i += 5000) {
    const r = await call<{ codes: (string | null)[] }>(`/legacy/channels/${channelId}/links/codes`, {
      method: 'POST',
      body: { template, campaign, items: items.slice(i, i + 5000) },
    });
    out.push(...r.codes);
  }
  return out;
};

/** Moves codes made before the campaign existed (tagged `pending:…`) onto the campaign's id. */
export const relabelTracking = (channelId: string, from: string, to: string) =>
  call(`/legacy/channels/${channelId}/links/tag`, { method: 'POST', body: { from, to } });

export type Click = { n: string; dest: string; t: number; tpl: string; cmp: string; btn: number };
/** Clicks for one campaign (by its tag) or in a time window (ms). */
export const clicksFor = (channelId: string, q: { campaign?: string; from?: number; to?: number }) =>
  call<{ clicks: Click[]; people: number; tracked: number | null }>(
    `/legacy/channels/${channelId}/clicks?${new URLSearchParams(Object.entries(q).filter(([, v]) => v != null).map(([k, v]) => [k, String(v)])).toString()}`,
  );
