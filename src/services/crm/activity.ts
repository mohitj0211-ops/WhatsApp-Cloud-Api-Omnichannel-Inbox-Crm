/**
 * What the team changed on a contact (tags added or removed, opt-in turned on or off), kept on the
 * WA Starbuz connector per channel and shown as small grey lines inside the chat:
 * "Tags added: Hot lead, Paid by Mohit". Nothing here is sent to the customer.
 */
import type { ContactTag } from '@ab-ecosystem/cpaas';
import { useQuery, type QueryClient } from '@tanstack/react-query';

import { connectorCall } from '@/services/broadcasts';
import { useAuthStore } from '@/stores/auth';
import { useWhatsAppConfig, whatsAppConfig } from '@/stores/whatsapp';

export type ActivityEvent = { id: string; text: string; by?: string; at: number };

const myName = () => {
  const p = useAuthStore.getState().profile;
  return [p?.firstName, p?.lastName].filter(Boolean).join(' ') || p?.email || '';
};

/** The contact's activity, oldest first. Empty when the connector isn't reachable. */
export const useActivity = (contactId: string | null | undefined) => {
  const ch = useWhatsAppConfig().channelId;
  return useQuery({
    queryKey: ['activity', ch, contactId],
    enabled: !!contactId && !!ch,
    queryFn: async () => {
      try {
        return (await connectorCall<{ events: ActivityEvent[] }>(`/legacy/channels/${ch}/activity/${contactId}`)).events ?? [];
      } catch {
        return [] as ActivityEvent[];
      }
    },
    staleTime: 30_000,
  });
};

/** Records one line (best effort: a failed log never blocks the change itself). */
export const logActivity = async (contactId: string, text: string, qc?: QueryClient) => {
  const ch = whatsAppConfig().channelId;
  if (!ch || !contactId) return;
  try {
    await connectorCall(`/legacy/channels/${ch}/activity/${contactId}`, { text, by: myName() });
    await qc?.invalidateQueries({ queryKey: ['activity', ch, contactId] });
  } catch {
    /* not logged */
  }
};

/** Logs "Tags added: …" and / or "Tags removed: …" for a change from `before` to `after` (tag ids). */
export const logTagChange = async (contactId: string, before: string[], after: string[], known: Pick<ContactTag, 'id' | 'name'>[], qc?: QueryClient) => {
  const name = (id: string) => known.find((x) => x.id === id)?.name ?? id;
  const added = after.filter((x) => !before.includes(x)).map(name);
  const removed = before.filter((x) => !after.includes(x)).map(name);
  if (added.length) await logActivity(contactId, `Tags added: ${added.join(', ')}`, qc);
  if (removed.length) await logActivity(contactId, `Tags removed: ${removed.join(', ')}`, qc);
};
