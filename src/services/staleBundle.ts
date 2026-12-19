/**
 * After a new version of the website goes live, a page opened earlier can ask for a code file
 * (a "chunk") that the update replaced. That shows up as AsyncRequireError / "Loading chunk ... failed" /
 * a failed dynamic import. The fix is simply to reload the page once to get the new version.
 * The reload is guarded with sessionStorage so a real, lasting problem can never cause a reload loop.
 */
import { Platform } from 'react-native';

const KEY = 'wa-stale-reload';
const WINDOW_MS = 30_000;

const CHUNK_ERROR =
  /AsyncRequireError|ChunkLoadError|Loading (?:CSS )?chunk|Loading module .* failed|Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Unable to resolve module .*_expo\/static/i;

/** True when the error means "this page is older than the website" (web only). */
export function isChunkError(e: unknown): boolean {
  if (Platform.OS !== 'web' || !e) return false;
  const err = e as { name?: unknown; message?: unknown };
  const text = typeof e === 'string' ? e : `${String(err.name ?? '')} ${String(err.message ?? '')}`;
  return CHUNK_ERROR.test(text);
}

/** True when a reload is allowed now (none in the last 30 seconds in this tab). */
export function canReloadForUpdate(): boolean {
  try {
    return Date.now() - Number(window.sessionStorage.getItem(KEY) || 0) > WINDOW_MS;
  } catch {
    return false;
  }
}

/** Shows "Updating… one moment" over the page (used outside React, before the reload). */
function showUpdating() {
  try {
    if (document.getElementById('wa-updating')) return;
    const el = document.createElement('div');
    el.id = 'wa-updating';
    el.setAttribute('role', 'status');
    el.textContent = 'Updating… one moment';
    el.style.cssText =
      'position:fixed;inset:0;z-index:2147483647;display:flex;align-items:center;justify-content:center;background:#FFFFFF;color:#0E0E11;font:600 18px system-ui,-apple-system,Segoe UI,Roboto,sans-serif';
    document.body.appendChild(el);
  } catch {
    // The reload still happens.
  }
}

/**
 * Reloads the page once to pick up the new version. Returns true when a reload was started
 * (the caller should then show "Updating… one moment" instead of an error).
 */
export function reloadOnceForUpdate(overlay = true): boolean {
  if (Platform.OS !== 'web' || typeof window === 'undefined' || !canReloadForUpdate()) return false;
  try {
    window.sessionStorage.setItem(KEY, String(Date.now()));
  } catch {
    return false;
  }
  if (overlay) showUpdating();
  setTimeout(() => window.location.reload(), 300);
  return true;
}

let installed = false;
/** Catches chunk errors that never reach a screen (route preloads, lazy imports in effects). */
export function installStaleBundleReload() {
  if (installed || Platform.OS !== 'web' || typeof window === 'undefined') return;
  installed = true;
  window.addEventListener('unhandledrejection', (ev) => {
    if (isChunkError(ev.reason) && reloadOnceForUpdate()) ev.preventDefault();
  });
  window.addEventListener('error', (ev) => {
    if (isChunkError(ev.error ?? ev.message) && reloadOnceForUpdate()) ev.preventDefault();
  });
}
