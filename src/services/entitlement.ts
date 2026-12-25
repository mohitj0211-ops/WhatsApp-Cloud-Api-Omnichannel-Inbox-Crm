/**
 * The signed-in owner's plan for a channel, read from the engine so the dashboard can
 * hide features that aren't in the plan and show expiry/locked notices. Read-only; the
 * engine still hard-enforces. Defaults to everything-on while loading or on any error,
 * so features never flash-hidden for grandfathered/ungated channels.
 */
import { useQuery } from '@tanstack/react-query';

import { env } from '@/config/env';
import { activeClientId } from '@/services/crm/client';
import { originHeaders } from '@/services/sso/client';
import { activeAccountId, tokenFor } from '@/stores/accounts';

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

export const useEntitlement = (channelId: string | undefined | null) =>
  useQuery({
    queryKey: ['entitlement', channelId],
    enabled: !!channelId && !!env.legacyUrl,
    staleTime: 60_000,
    queryFn: async (): Promise<MyEntitlement> => {
      try {
        const r = await fetch(`${base()}/legacy/channels/${channelId}/entitlement`, {
          headers: { authorization: `Bearer ${tokenFor(activeAccountId())}`, 'x-client-id': activeClientId(), ...originHeaders() },
        });
        if (!r.ok) return FULL_ENTITLEMENT;
        return (await r.json()) as MyEntitlement;
      } catch {
        return FULL_ENTITLEMENT;
      }
    },
  });

/** The channel's entitlement, defaulting to everything-on while loading or unknown. */
export const useFeatures = (channelId: string | undefined | null): MyEntitlement =>
  useEntitlement(channelId).data ?? FULL_ENTITLEMENT;
