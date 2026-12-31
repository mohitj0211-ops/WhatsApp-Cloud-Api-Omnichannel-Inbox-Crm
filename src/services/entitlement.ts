/**
 * The signed-in owner's plan for a channel, read from the engine so the dashboard can
 * hide features that aren't in the plan and show expiry/locked notices. Read-only; the
 * engine still hard-enforces. Defaults to everything-on while loading or on any error,
 * so features never flash-hidden for grandfathered/ungated channels.
 *
 * Implemented with an imperative fetch driven by useEffect (not react-query): the effect
 * runs reliably on mount and whenever the active account or channel changes, and retries
 * while the SSO token is still being restored after a page refresh. A module-level cache
 * is shared across every caller (nav rail, pages, banners) and notifies subscribers when
 * it updates, so all of them re-render together.
 */
import { useEffect, useState } from 'react';

import { env } from '@/config/env';
import { activeClientId } from '@/services/crm/client';
import { originHeaders } from '@/services/sso/client';
import { activeAccountId, tokenFor, useAccountsStore } from '@/stores/accounts';

export type EntFeatures = { botBuilder: boolean; aiBotBuilder: boolean; aiAgent: boolean };
export type MyEntitlement = {
  plan: string;
  features: EntFeatures;
  keyMode: 'none' | 'byok' | 'managed';
  caps: { replies: number; builds: number };
  validity: { from: string | null; until: string | null };
  locked: boolean;
  expired: boolean;
  notStarted: boolean;
  off: boolean;
};

export const FULL_ENTITLEMENT: MyEntitlement = {
  plan: 'legacy',
  features: { botBuilder: true, aiBotBuilder: true, aiAgent: true },
  keyMode: 'byok',
  caps: { replies: 0, builds: 0 },
  validity: { from: null, until: null },
  locked: false, expired: false, notStarted: false, off: false,
};

const base = () => (env.legacyUrl || '').replace(/\/+$/, '');
const authHeaders = () => ({
  authorization: `Bearer ${tokenFor(activeAccountId())}`,
  'x-client-id': activeClientId(),
  ...originHeaders(),
});
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// ---- shared cache + subscribers --------------------------------------------
const entCache = new Map<string, MyEntitlement>();
const entInFlight = new Set<string>();
// Channels whose load attempt has finished (resolved OR definitively given up). Used by
// useEntitlementLoaded so a screen can show a skeleton instead of flashing the
// everything-on fallback before the real plan lands.
const entSettled = new Set<string>();
const subs = new Set<() => void>();
const notify = () => subs.forEach((f) => f());

/**
 * Fetch one channel's entitlement and cache it. Retries a few times on 401 / 5xx /
 * network error so a page refresh (token not restored yet) resolves once the token lands,
 * rather than getting stuck on the everything-on fallback.
 */
async function loadEntitlement(channelId: string, tries = 5): Promise<void> {
  if (!channelId || !env.legacyUrl) return;
  if (entInFlight.has(channelId)) return;
  entInFlight.add(channelId);
  try {
    for (let i = 0; i < tries; i++) {
      try {
        const r = await fetch(`${base()}/legacy/channels/${channelId}/entitlement`, { headers: authHeaders() });
        if (r.status === 401 || r.status >= 500) { await sleep(800); continue; } // token not ready / transient
        if (r.ok) {
          entCache.set(channelId, (await r.json()) as MyEntitlement);
          notify();
        }
        return; // 200 cached, or a definitive non-retryable status (403/404) → stop
      } catch {
        await sleep(800);
      }
    }
  } finally {
    entInFlight.delete(channelId);
    entSettled.add(channelId); // attempt finished — stop any skeleton waiting on this channel
    notify();
  }
}

/** Force a re-fetch for a channel (e.g. right after an admin saves that account's plan). */
export function refreshEntitlement(channelId: string | null | undefined): void {
  if (!channelId) return;
  entInFlight.delete(channelId);
  entSettled.delete(channelId);
  void loadEntitlement(channelId);
}

/**
 * Whether the channel's entitlement has actually resolved (or definitively failed), as
 * opposed to still loading on the everything-on fallback. A screen can gate on this to
 * show a skeleton until the real plan lands, so it never flashes the wrong plan. True when
 * there is nothing to load (no channel, or no legacy backend) so callers don't hang.
 */
export function useEntitlementLoaded(channelId: string | null | undefined): boolean {
  const activeId = useAccountsStore((s) => s.activeId); // re-run when the active account changes
  const read = () => !channelId || !env.legacyUrl || entSettled.has(channelId);
  const [loaded, setLoaded] = useState<boolean>(read);
  useEffect(() => {
    let alive = true;
    const apply = () => { if (alive) setLoaded(!channelId || !env.legacyUrl || entSettled.has(channelId)); };
    subs.add(apply);
    apply();
    if (channelId && env.legacyUrl) void loadEntitlement(channelId);
    return () => { alive = false; subs.delete(apply); };
  }, [channelId, activeId]);
  return loaded;
}

const readEnt = (channelId: string | null | undefined): MyEntitlement =>
  (channelId && entCache.get(channelId)) || FULL_ENTITLEMENT;

/**
 * The channel's entitlement, defaulting to everything-on while loading or unknown.
 *
 * The value is kept in component state (not read straight off the module cache on each
 * render) so the React Compiler — enabled in this app — can't memoize a stale read: the
 * subscriber updates state, which the compiler tracks, forcing the re-render.
 */
export function useFeatures(channelId: string | null | undefined): MyEntitlement {
  const activeId = useAccountsStore((s) => s.activeId); // re-run when the active account changes
  const [val, setVal] = useState<MyEntitlement>(() => readEnt(channelId));
  useEffect(() => {
    let alive = true;
    const apply = () => { if (alive) setVal(readEnt(channelId)); };
    subs.add(apply);
    apply(); // sync to whatever is already cached
    if (channelId && env.legacyUrl) void loadEntitlement(channelId);
    return () => { alive = false; subs.delete(apply); };
    // activeId is intentionally a dep so switching accounts re-fetches with the new token
  }, [channelId, activeId]);
  return val;
}

// ---- admin check (survives refresh) ----------------------------------------
// The engine's /admin/plans/admins returns 200 for an admin account and 403 otherwise.
// We retry on 401/5xx/network so a refresh (token not ready yet) resolves to the true
// answer instead of briefly looking like "not admin" and hiding the Admin entry forever.
let adminState: boolean | undefined;
let adminForAccount: string | null = null;
let adminInFlight = false;
const adminSubs = new Set<() => void>();
const notifyAdmin = () => adminSubs.forEach((f) => f());

async function loadAdmin(accountId: string | null, tries = 5): Promise<void> {
  if (!env.legacyUrl) return;
  if (adminInFlight) return;
  adminInFlight = true;
  try {
    for (let i = 0; i < tries; i++) {
      try {
        const r = await fetch(`${base()}/admin/plans/admins`, { headers: authHeaders() });
        if (r.status === 401 || r.status >= 500) { await sleep(800); continue; } // token not ready / transient
        adminState = r.status === 200;
        adminForAccount = accountId;
        notifyAdmin();
        return;
      } catch {
        await sleep(800);
      }
    }
  } finally {
    adminInFlight = false;
  }
}

/**
 * Admin status for the active account, as a tri-state:
 *   undefined → still resolving (don't show "admins only" yet)
 *   true/false → resolved answer
 * Robust across page refresh — retries while the token is still being restored.
 */
export function useAdminStatus(): boolean | undefined {
  const activeId = useAccountsStore((s) => s.activeId);
  const read = (): boolean | undefined => (adminForAccount === activeId ? adminState : undefined);
  const [val, setVal] = useState<boolean | undefined>(read);
  useEffect(() => {
    let alive = true;
    const apply = () => { if (alive) setVal(read()); };
    adminSubs.add(apply);
    if (env.legacyUrl && activeId) {
      if (adminForAccount !== activeId) adminState = undefined; // account changed → re-resolve
      adminInFlight = false;
      void loadAdmin(activeId);
    }
    apply();
    return () => { alive = false; adminSubs.delete(apply); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);
  return val;
}

/** True when the active account is a platform admin. Robust across page refresh. */
export function useIsAdmin(): boolean {
  return useAdminStatus() === true;
}
