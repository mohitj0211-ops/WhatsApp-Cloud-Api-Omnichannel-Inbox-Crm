/** React Query hooks for channels. Writes invalidate `channelKeys.all` and the WhatsApp channel list. */
import { useQuery, useQueryClient } from '@tanstack/react-query';

import { balanceFromLog, getChannel, listChannels, walletBalance, type Channel } from '@/services/crm/channels';
import { waKeys } from './queries';

export const channelKeys = {
  all: ['channels'] as const,
  list: ['channels', 'list'] as const,
  one: (id: string) => ['channels', 'one', id] as const,
  prop: (id: string, prop: string) => ['channels', 'prop', id, prop] as const,
};

export const useChannels = () => useQuery({ queryKey: channelKeys.list, queryFn: () => listChannels(), staleTime: 60_000 });

export const useChannel = (id: string | undefined) =>
  useQuery({
    queryKey: channelKeys.one(id ?? ''),
    queryFn: () => getChannel(id!),
    enabled: !!id,
    staleTime: 30_000,
  });

export const useRefreshChannels = () => {
  const qc = useQueryClient();
  return () => Promise.all([qc.invalidateQueries({ queryKey: channelKeys.all }), qc.invalidateQueries({ queryKey: waKeys.channels })]);
};

/**
 * A channel's wallet balance: from the channel record, or, when the record
 * hides it, from the newest wallet entry. Null when neither is readable.
 */
export const useWalletBalance = (c: Channel | undefined | null): { balance: number | null; currency: string; loading: boolean } => {
  const direct = c ? walletBalance(c) : null;
  const q = useQuery({
    queryKey: ['channels', 'balance', c?.id ?? ''],
    queryFn: () => balanceFromLog(c!.id),
    enabled: !!c && direct == null,
    staleTime: 60_000,
    retry: false,
  });
  return { balance: direct ?? q.data ?? null, currency: c?.wallet?.currency || 'INR', loading: q.isLoading && direct == null };
};
