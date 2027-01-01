/**
 * Hands the admin's current, auto-refreshed sign-in to the WA Starbuz connector so its MCP tools can
 * reach the full inbox, contacts and billing between visits. Only the admin account's token is sent,
 * and only the short-lived access token the browser already holds — never a password. It is a plain
 * best-effort POST to the connector's own origin; any failure is ignored silently.
 */
import { env } from '@/config/env';

/** Comma-separated admin emails allowed to seed the connector. Defaults to the WA Starbuz admin. */
const ADMINS = String(env.panelSyncAdmins || 'mohitj0211@gmail.com')
  .split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);

const lastSent = new Map<string, number>(); // token -> when last sent
const DEBOUNCE_MS = 4 * 60 * 1000;

export function isPanelSyncAdmin(email?: string | null): boolean {
  return !!email && ADMINS.includes(email.trim().toLowerCase());
}

/**
 * Hand any signed-in account's session to the connector, so each customer's own login lets the
 * connector flush that account's queued contacts back into its CpaaS (the connector only ever
 * writes a contact through the account that owns its channel). Debounced per token (4 min) so a
 * still-valid token is re-handed periodically — this is what lets the connector recover the session
 * after it restarts or after an idle tab, instead of it silently going stale.
 */
export function syncPanelSession(email: string | undefined, token: string, accessId?: string): void {
  if (!env.legacyUrl || !token) return;
  const now = Date.now();
  const at = lastSent.get(token);
  if (at && now - at < DEBOUNCE_MS) return;
  lastSent.set(token, now);
  if (lastSent.size > 20) for (const [k, t] of lastSent) if (now - t > 60 * 60 * 1000) lastSent.delete(k);
  void fetch(`${env.legacyUrl.replace(/\/+$/, '')}/legacy/session`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ token, email, clientId: accessId }),
  }).catch(() => {});
}

/**
 * Keep the connector's copy of the admin session fresh while a tab is open: re-run the given
 * resync on window focus, on tab-visible, and every 5 minutes. Idempotent — safe to call once.
 */
let heartbeatStarted = false;
export function startPanelSyncHeartbeat(resync: () => void): void {
  if (heartbeatStarted || typeof window === 'undefined') return;
  heartbeatStarted = true;
  const tick = () => { try { resync(); } catch { /* best-effort */ } };
  setInterval(tick, 5 * 60 * 1000);
  window.addEventListener?.('focus', tick);
  if (typeof document !== 'undefined') {
    document.addEventListener?.('visibilitychange', () => { if (document.visibilityState === 'visible') tick(); });
  }
  tick();
}
