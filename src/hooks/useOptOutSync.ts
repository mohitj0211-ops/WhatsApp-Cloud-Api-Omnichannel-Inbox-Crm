import { useEffect } from 'react';

import { useWaChannels } from '@/hooks/queries';
import { syncOptOutsInBackground } from '@/services/optout';

/** Keeps contacts' Opt out field in step with STOP / START replies while the app is open. */
export const useOptOutSync = () => {
  const channels = useWaChannels();
  const ids = (channels.data ?? []).map((c) => c.id).join(',');
  useEffect(() => {
    if (ids) syncOptOutsInBackground(ids.split(','));
  }, [ids]);
};
