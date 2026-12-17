import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { tmKeys, tmNumbers, type TmNumberRow } from '@/services/tagmango';
import { useWhatsAppConfig } from '@/stores/whatsapp';

/** Phone numbers of the people in the TagMango CRM, so chats and contacts from TagMango can be marked and filtered. */
export const useTagmangoNumbers = () => {
  const cfg = useWhatsAppConfig();
  const channelId = cfg.tagmangoChannelId || cfg.channelId;
  const q = useQuery({ queryKey: tmKeys.numbers(channelId), queryFn: () => tmNumbers(channelId!), enabled: !!channelId, staleTime: 120_000, retry: false });
  const map = useMemo(() => new Map<string, TmNumberRow>((q.data?.rows ?? []).map((r) => [r.k, r])), [q.data]);
  return {
    connected: !!q.data?.connected,
    count: q.data?.rows.length ?? 0,
    find: (phone: string | undefined | null): TmNumberRow | undefined => (phone ? map.get(String(phone).replace(/\D/g, '').slice(-10)) : undefined),
  };
};
