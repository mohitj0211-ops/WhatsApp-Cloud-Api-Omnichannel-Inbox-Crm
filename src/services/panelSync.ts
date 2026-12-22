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

export function isPanelSyncAdmin(email?: string | null): boolean {
  return !!email && ADMINS.includes(email.trim().toLowerCase());
}

/** Send the token to the connector when the account is an admin. Debounced per token (10 min). */
export function syncPanelSession(email: string | undefined, token: string, accessId?: string): void {
  if (!env.legacyUrl || !token || !isPanelSyncAdmin(email)) return;
  const now = Date.now();
  const at = lastSent.get(token);
  if (at && now - at < 10 * 60 * 1000) return;
  lastSent.set(token, now);
  if (lastSent.size > 20) for (const [k, t] of lastSent) if (now - t > 60 * 60 * 1000) lastSent.delete(k);
  void fetch(`${env.legacyUrl.replace(/\/+$/, '')}/legacy/session`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ token, email, clientId: accessId }),
  }).catch(() => {});
}
