/**
 * Product feedback: what users asked the bot builder or an AI agent for that WA Starbuz
 * couldn't do, and what failed. The connector collects most of it by itself; the app
 * adds what only it can see (a screen crashing, a request that never reached the server).
 * Admins read it on Product feedback (the menu item shows only for them).
 *
 * Reports carry the channel and the problem only, never the person's name, email or number.
 */
import { useQuery } from '@tanstack/react-query';
import { Platform } from 'react-native';

import { env } from '@/config/env';
import { connectorError } from '@/lib/friendlyError';
import { activeClientId } from '@/services/crm/client';
import { originHeaders } from '@/services/sso/client';
import { activeAccountId, tokenFor, useAccountsStore } from '@/stores/accounts';

export type FeedbackArea = 'bot_generate' | 'bot_change' | 'bot_run' | 'agent_chat' | 'agent_setup' | 'agent_exam' | 'app_error';
export type FeedbackKind = 'cannot_do' | 'error' | 'failed' | 'unanswered';
export type FeedbackStatus = 'new' | 'planned' | 'fixed' | 'ignore';
export type FeedbackEntry = {
  id: string;
  at: number;
  lastAt: number;
  count: number;
  area: FeedbackArea;
  kind: FeedbackKind;
  title: string;
  ask?: string;
  asks?: string[];
  detail?: string;
  status: FeedbackStatus;
  businesses: number;
  reopenedAt?: number;
  statusBy?: string;
};

const headers = (json: boolean): Record<string, string> => ({
  authorization: `Bearer ${tokenFor(activeAccountId())}`,
  'x-client-id': activeClientId(),
  ...originHeaders(),
  ...(json ? { 'content-type': 'application/json' } : {}),
});

const call = async <T>(path: string, body?: unknown): Promise<T> => {
  const res = await fetch(`${env.legacyUrl}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: headers(body !== undefined),
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw Object.assign(new Error(connectorError(res.status, data.error, {}, 'product feedback')), { status: res.status });
  return data as T;
};

export type FeedbackFilters = { area?: string; kind?: string; status?: string; days?: number };
export const feedbackList = (f: FeedbackFilters) => {
  const q = new URLSearchParams();
  if (f.area) q.set('area', f.area);
  if (f.kind) q.set('kind', f.kind);
  if (f.status) q.set('status', f.status);
  if (f.days) q.set('days', String(f.days));
  return call<{ entries: FeedbackEntry[]; total: number }>(`/admin/feedback?${q.toString()}`);
};
export const setFeedbackStatus = (id: string, status: FeedbackStatus) => call<{ ok: true }>(`/admin/feedback/${encodeURIComponent(id)}/status`, { status });

/** The list, for admins; `null` for everyone else. */
export function useFeedbackList(f: FeedbackFilters, enabled = true) {
  const acct = useAccountsStore((s) => s.activeId);
  return useQuery({
    queryKey: ['product-feedback', acct, f],
    queryFn: async () => {
      try {
        return await feedbackList(f);
      } catch (e) {
        if ((e as { status?: number }).status === 403) return null;
        throw e;
      }
    },
    enabled: enabled && !!env.legacyUrl && !!acct,
    staleTime: 30_000,
    refetchInterval: 120_000,
    retry: 1,
  });
}

// ---------- reporting from the app ----------
let lastChannel = '';
const recent = new Map<string, number>();
const channelOf = (path: string) => /\/legacy\/channels\/([a-f0-9]{24})\//i.exec(path)?.[1] ?? '';
/** The path without ids, so the same failure groups together. */
const shapeOf = (path: string) =>
  path
    .split('?')[0]
    .replace(/\/legacy\/channels\/[a-f0-9]{24}/i, '')
    .replace(/\/(b|ag|kd|td|run|t|d|r)_[a-z0-9]+/gi, '/:$1')
    .replace(/\/[0-9]{6,}/g, '/:n');
const areaOf = (path: string): FeedbackArea => (/\/agents/.test(path) ? 'agent_setup' : /\/bots\/generate/.test(path) ? 'bot_generate' : 'app_error');

/** Sends one report. Never throws, never blocks; the same report goes at most once a minute. */
export function reportProductIssue(channelId: string, r: { area: FeedbackArea; kind?: FeedbackKind; title: string; detail?: string }) {
  try {
    if (__DEV__ || !env.legacyUrl || !/^[a-f0-9]{24}$/i.test(channelId)) return;
    const key = `${channelId}|${r.area}|${r.title}`;
    const now = Date.now();
    if ((recent.get(key) ?? 0) > now - 60_000) return;
    recent.set(key, now);
    if (recent.size > 200) recent.clear();
    void fetch(`${env.legacyUrl}/legacy/channels/${channelId}/feedback/app-error`, {
      method: 'POST',
      headers: headers(true),
      body: JSON.stringify({ area: r.area, kind: r.kind ?? 'error', title: r.title.slice(0, 160), detail: (r.detail ?? '').slice(0, 800) }),
    }).catch(() => undefined);
  } catch {
    // Reporting is optional.
  }
}

/**
 * Bots and AI agents requests: remembers the channel, and reports the failures the server
 * can't see itself (the request never arrived, or a proxy answered with a 5xx or not JSON).
 * Ordinary answers like 400/403/404 are not reported: the server already logs real gaps.
 */
export function noteServiceResult(path: string, outcome: { status?: number; json?: boolean; error?: unknown }) {
  try {
    const cid = channelOf(path);
    if (cid) lastChannel = cid;
    if (!cid) return;
    const shape = shapeOf(path);
    if (outcome.error !== undefined) {
      // Offline is the user's network, not ours.
      if (Platform.OS === 'web' && typeof navigator !== 'undefined' && navigator.onLine === false) return;
      // Our own cancel or time limit (navigating away, or the retry window closing while the
      // server is slow or restarting) throws AbortError — that isn't "the request never arrived".
      // A real unreachable server throws a TypeError ("Failed to fetch"), which still reports.
      if ((outcome.error as { name?: string })?.name === 'AbortError') return;
      reportProductIssue(cid, { area: areaOf(path), title: `Request didn't reach the server: ${shape}`, detail: String((outcome.error as Error)?.message ?? outcome.error).slice(0, 300) });
    } else if ((outcome.status ?? 0) >= 500 && !outcome.json) {
      reportProductIssue(cid, { area: areaOf(path), title: `Server error ${outcome.status} on ${shape}` });
    }
  } catch {
    // Reporting is optional.
  }
}

/** A screen crashed (from the root error boundary): reported when it is a bots or AI agents screen. */
export function reportScreenCrash(error: Error, page: string) {
  if (!lastChannel || !/\/(bots|agents)(\/|$)/.test(page)) return;
  const area: FeedbackArea = /\/agents/.test(page) ? 'agent_setup' : 'app_error';
  const where = /\/agents/.test(page) ? 'AI agents' : 'Bots';
  reportProductIssue(lastChannel, { area, title: `${where} screen crashed: ${String(error?.message ?? error).slice(0, 100)}`, detail: `${page.replace(/[a-f0-9]{24}/gi, ':id')} · ${String(error?.stack ?? '').slice(0, 600)}` });
}
