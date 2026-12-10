import { useEffect } from 'react';

import { useWaChannels } from '@/hooks/queries';
import { syncOptOutsInBackground } from '@/services/optout';
import { syncSavedReplies } from '@/services/saveReplies';

/**
 * Keeps contacts' Opt out field in step with STOP / START replies while the app
 * is open, and writes button replies to the field a broadcast asked to save them in.
 */
export const useOptOutSync = () => {
  const channels = useWaChannels();
  const ids = (channels.data ?? []).map((c) => c.id).join(',');
  useEffect(() => {
    if (!ids) return;
    syncOptOutsInBackground(ids.split(','));
    void syncSavedReplies(ids.split(','));
    const timer = setInterval(() => void syncSavedReplies(ids.split(',')), 2 * 60_000);
    return () => clearInterval(timer);
  }, [ids]);
};
