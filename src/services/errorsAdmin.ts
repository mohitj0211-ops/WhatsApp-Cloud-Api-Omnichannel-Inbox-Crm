/** WA Starbuz → Errors (admins only): the error log the connector keeps for the website, app and itself. */
import { useQuery } from '@tanstack/react-query';

import { env } from '@/config/env';
import { connectorError } from '@/lib/friendlyError';
import { activeClientId } from '@/services/crm/client';
import { originHeaders } from '@/services/sso/client';
import { activeAccountId, tokenFor, useAccountsStore } from '@/stores/accounts';

export type ErrorEntry = {
  id: string;
  source: 'web' | 'android' | 'ios' | 'connector';
  kind: string;
  message: string;
  where?: string;
  status?: number;
  first: number;
  last: number;
  count: number;
  users: string[];
  resolved: boolean;
  resolvedAt?: number;
  resolvedBy?: string;
  reopened?: number;
  detail?: string;
  stack?: string;
  version?: string;
  device?: string;
  page?: string;
};
export type ErrorLog = { entries: ErrorEntry[]; lastDigest: number; emailOn: boolean; backupOn: boolean };

const call = async <T>(path: string, body?: unknown): Promise<T> => {
  const res = await fetch(`${env.legacyUrl}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      authorization: `Bearer ${tokenFor(activeAccountId())}`,
      'x-client-id': activeClientId(),
      ...originHeaders(),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw Object.assign(new Error(connectorError(res.status, data.error, {}, 'errors')), { status: res.status });
  return data as T;
};

export const errorLog = () => call<ErrorLog>('/telemetry/admin/errors');
export const resolveErrors = (ids: string[] | 'all') => call<{ ok: true }>('/telemetry/admin/errors/resolve', ids === 'all' ? { all: true } : { ids });

/** The log, for admins; `null` for everyone else (the menu item stays hidden). Refreshes every minute. */
export function useErrorLog(enabled = true) {
  const acct = useAccountsStore((s) => s.activeId);
  return useQuery({
    queryKey: ['error-log', acct],
    queryFn: async () => {
      try {
        return await errorLog();
      } catch (e) {
        if ((e as { status?: number }).status === 403) return null;
        throw e;
      }
    },
    enabled: enabled && !!env.legacyUrl && !!acct,
    staleTime: 30_000,
    refetchInterval: 60_000,
    retry: 1,
  });
}
