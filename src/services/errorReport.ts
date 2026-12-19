/**
 * Sends errors from the website and the app to the connector's error log
 * (admins see them on WA Starbuz → Errors, and get an hourly email).
 *
 * Reported: crashes and render errors, unhandled promise failures, and server
 * answers that point to a problem on our side (5xx, refused requests, unknown codes).
 * Not reported: ordinary user mistakes (wrong password, a 404 after a delete) and
 * being offline. Repeats are dropped for a minute, and reports go out in small batches.
 * Reporting never throws and never blocks the screen.
 */
import * as Application from 'expo-application';
import { Platform } from 'react-native';

import { env } from '@/config/env';

type Report = {
  kind: string;
  message: string;
  where?: string;
  status?: number;
  detail?: string;
  stack?: string;
};

let context: { user?: string; page?: string } = {};
/** Who is signed in and which screen is open: attached to every report. */
export const setReportContext = (c: Partial<typeof context>) => {
  context = { ...context, ...c };
};
/** The screen that is open (for reports that need only the page). */
export const reportPage = () => context.page ?? '';

const source = Platform.OS === 'web' ? 'web' : Platform.OS === 'ios' ? 'ios' : 'android';
const version = Platform.OS === 'web' ? 'web' : `${Application.nativeApplicationVersion ?? '?'} (${Application.nativeBuildVersion ?? '?'})`;
const device = (() => {
  try {
    if (Platform.OS === 'web' && typeof navigator !== 'undefined') return navigator.userAgent.slice(0, 120);
    return `${Platform.OS} ${String(Platform.Version)}`;
  } catch {
    return Platform.OS;
  }
})();

const recent = new Map<string, number>();
let queue: Record<string, unknown>[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

const flush = async () => {
  timer = null;
  const batch = queue.splice(0, 10);
  if (!batch.length || !env.legacyUrl) return;
  try {
    // The connector checks the app's address like a browser's (phones send none of their own).
    const origin: Record<string, string> = Platform.OS === 'web' || !env.appOrigin ? {} : { Origin: env.appOrigin };
    await fetch(`${env.legacyUrl}/telemetry/error`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...origin },
      body: JSON.stringify({ errors: batch }),
    });
  } catch {
    // Offline: these are dropped, not retried (the error log is a signal, not an archive).
  }
  if (queue.length) timer = setTimeout(() => void flush(), 3000);
};

export function reportError(r: Report) {
  try {
    if (__DEV__ || !env.legacyUrl) return;
    const key = `${r.kind}|${r.message}|${r.where ?? ''}`;
    const now = Date.now();
    if ((recent.get(key) ?? 0) > now - 60_000) return;
    recent.set(key, now);
    if (recent.size > 200) recent.clear();
    queue.push({ ...r, source, version, device, user: context.user, page: context.page, message: String(r.message).slice(0, 500), stack: r.stack?.slice(0, 3000) });
    if (queue.length > 30) queue = queue.slice(-30);
    if (!timer) timer = setTimeout(() => void flush(), 2000);
  } catch {
    // Never let reporting break the app.
  }
}

/** A thrown value, reported as a crash. */
export const reportCrash = (e: unknown, kind = 'crash') => {
  const err = e instanceof Error ? e : new Error(typeof e === 'string' ? e : JSON.stringify(e)?.slice(0, 300));
  reportError({ kind, message: `${err.name}: ${err.message}`, stack: err.stack });
};

let installed = false;
/** Catches what nothing else catches: uncaught errors and unhandled promise failures. */
export function installGlobalErrorReporting() {
  if (installed) return;
  installed = true;
  try {
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
      window.addEventListener('error', (ev) => {
        // Extensions and third-party scripts report "Script error." with nothing to act on.
        if (!ev.error && /^Script error/i.test(ev.message)) return;
        reportCrash(ev.error ?? ev.message);
      });
      window.addEventListener('unhandledrejection', (ev) => reportCrash(ev.reason, 'unhandled'));
      return;
    }
    const g = globalThis as unknown as { ErrorUtils?: { getGlobalHandler: () => (e: unknown, fatal?: boolean) => void; setGlobalHandler: (h: (e: unknown, fatal?: boolean) => void) => void } };
    const prev = g.ErrorUtils?.getGlobalHandler();
    g.ErrorUtils?.setGlobalHandler((e, fatal) => {
      reportCrash(e, fatal ? 'crash' : 'error');
      // A crash closes the app right after: give the report a moment to leave.
      if (fatal) void flush();
      prev?.(e, fatal);
    });
  } catch {
    // Reporting is optional.
  }
}
