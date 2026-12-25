/**
 * Admin-side plan entitlements, talking to OUR engine's /admin/plans/* routes.
 * Authenticated with the admin's existing dashboard sign-in (same token + client-id
 * the /legacy routes use); the engine confirms the caller is an admin before allowing
 * anything. Read-only listing for everyone else returns null so the screen hides.
 */
import { useQuery } from '@tanstack/react-query';

import { env } from '@/config/env';
import { activeClientId } from '@/services/crm/client';
import { originHeaders } from '@/services/sso/client';
import { activeAccountId, tokenFor } from '@/stores/accounts';

export type KeyMode = 'none' | 'byok' | 'managed';
export type PlanId = 'starter' | 'byok' | 'managed' | 'custom' | 'legacy';

export type PlanFeatures = { botBuilder: boolean; aiBotBuilder: boolean; aiAgent: boolean };
export type PlanCaps = { replies: number; builds: number };
export type PlanValidity = { from: string | null; until: string | null };

export type PlanRecord = {
  plan: PlanId;
  features: PlanFeatures;
  keyMode: KeyMode;
  caps: PlanCaps;
  validity: PlanValidity;
  status: 'active' | 'off';
  note?: string;
  updatedBy?: string;
  updatedAt?: string | null;
  grandfathered?: boolean;
};

export type PlanEffective = PlanRecord & {
  locked: boolean;
  expired: boolean;
  notStarted: boolean;
  off: boolean;
  keyModeEffective?: KeyMode;
};

export type PlanChannel = {
  panel?: string;
  cid: string;
  channel_id?: string;
  acct?: string | null;
  user_id?: string;
  name?: string;
  number?: string;
  active?: boolean;
  wallet_balance?: number;
  owner_name?: string | null;
  owner_email?: string | null;
  stored: PlanRecord | null;
  effective: PlanEffective;
};

export type PlanPreset = { label: string; features: PlanFeatures; keyMode: KeyMode; caps: PlanCaps };

/** What an admin can send to update a channel's plan. All fields optional. */
export type PlanUpdate = Partial<{
  plan: PlanId;
  features: PlanFeatures;
  keyMode: KeyMode;
  caps: PlanCaps;
  validity: Partial<PlanValidity>;
  status: 'active' | 'off';
  note: string;
}>;

const base = () => (env.legacyUrl || '').replace(/\/+$/, '');

async function raw(path: string, init: RequestInit = {}): Promise<Response> {
  if (!base()) throw new Error('Plan management is not available in this app build.');
  return fetch(`${base()}${path}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${tokenFor(activeAccountId())}`,
      'x-client-id': activeClientId(),
      ...originHeaders(),
      ...(init.headers ?? {}),
    },
  });
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await raw(path, init);
  } catch {
    throw new Error("Can't reach WA Starbuz. Check your internet connection and try again.");
  }
  const body = (await res.json().catch(() => ({}))) as { message?: string; error?: string } & Record<string, unknown>;
  if (!res.ok) throw new Error(body?.message || body?.error || 'Something went wrong. Try again.');
  return body as T;
}

/**
 * Returns null (not an error) ONLY when the caller is definitively not an admin (403),
 * so the UI can hide. A 401 means the sign-in token isn't ready yet (common right after a
 * page refresh, before the SSO token is rehydrated) — we throw so react-query retries and
 * the page recovers on its own, instead of caching "not an admin" until the next re-login.
 */
async function callOrNull<T>(path: string): Promise<T | null> {
  let res: Response;
  try {
    res = await raw(path);
  } catch {
    throw new Error("Can't reach WA Starbuz. Check your internet connection and try again.");
  }
  if (res.status === 403) return null; // genuinely not an admin
  if (res.status === 401) throw new Error('auth-not-ready'); // token still rehydrating → retry
  const body = (await res.json().catch(() => ({}))) as { message?: string } & Record<string, unknown>;
  if (!res.ok) throw new Error(body?.message || 'Something went wrong. Try again.');
  return body as T;
}

export const PLAN_PRESET_ORDER: PlanId[] = ['starter', 'byok', 'managed', 'custom'];
export const PLAN_LABEL: Record<PlanId, string> = {
  starter: 'Starter (no AI)',
  byok: 'Pro — own key',
  managed: 'Pro — Managed AI',
  custom: 'Custom',
  legacy: 'Full (not set)',
};

/** All client channels across both panels, each with its current plan. Null for non-admins. */
export const listPlanChannels = () => callOrNull<{ count: number; channels: PlanChannel[] }>('/admin/plans/channels');

// Plans are keyed by ACCOUNT; one assignment covers all of that account's channels (incl. future ones).
export const getPlanAccount = (acct: string) =>
  call<{ acct: string; stored: PlanRecord | null; effective: PlanEffective }>(`/admin/plans/account/${encodeURIComponent(acct)}`);
export const setPlanAccount = (acct: string, body: PlanUpdate) =>
  call<{ acct: string; stored: PlanRecord; effective: PlanEffective }>(`/admin/plans/account/${encodeURIComponent(acct)}`, { method: 'PUT', body: JSON.stringify(body) });
export const setPlanAccountStatus = (acct: string, status: 'active' | 'off') =>
  call<{ acct: string; stored: PlanRecord; effective: PlanEffective }>(`/admin/plans/account/${encodeURIComponent(acct)}/status`, { method: 'PUT', body: JSON.stringify({ status }) });
export const removePlanAccount = (acct: string) =>
  call<{ acct: string; stored: null; effective: PlanEffective }>(`/admin/plans/account/${encodeURIComponent(acct)}`, { method: 'DELETE' });

export const listPlanAdmins = () => call<{ envAdmins: string[]; added: string[]; all: string[] }>('/admin/plans/admins');
export const setPlanAdmins = (admins: string[]) =>
  call<{ envAdmins: string[]; added: string[]; all: string[] }>('/admin/plans/admins', { method: 'PUT', body: JSON.stringify({ admins }) });

export const planKeys = {
  channels: ['plan-channels'] as const,
};

/** The channel list for the admin screen; data === null means "not an admin". */
export const usePlanChannels = () =>
  useQuery({
    queryKey: planKeys.channels,
    queryFn: listPlanChannels,
    staleTime: 60_000,
    enabled: !!env.legacyUrl,
    // On a page refresh the SSO token rehydrates a beat after mount; retry so a transient
    // 401 ("auth-not-ready") resolves to the real answer instead of stranding the screen.
    refetchOnMount: 'always',
    retry: 5,
    retryDelay: (n) => Math.min(1000 * (n + 1), 4000),
  });
