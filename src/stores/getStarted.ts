/** Whether the "Get started" checklist was closed, per account (kept on this device). */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { kvStorage } from '@/services/storage';

type State = { hidden: Record<string, boolean>; hide: (account: string) => void };

export const useGetStartedStore = create<State>()(
  persist((set) => ({ hidden: {}, hide: (account) => set((s) => ({ hidden: { ...s.hidden, [account]: true } })) }), {
    name: 'get-started',
    storage: createJSONStorage(() => kvStorage),
  }),
);
