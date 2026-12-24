/**
 * Team-member session (Option B), kept separate from the owner (SSO) accounts.
 * A member signs in against our engine and holds a bearer session here. This is
 * for people invited to one or more client profiles — not the account owner.
 *
 * Note: the session token is kept in app storage for now; moving it to
 * SecureStore is a hardening follow-up before wide rollout.
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { kvStorage } from '@/services/storage';
import type { TeamMe } from '@/services/team/client';

type TeamState = {
  token: string | null;
  me: TeamMe | null;
  activeChannelId: string | null;
  setSession: (token: string, me: TeamMe) => void;
  setMe: (me: TeamMe) => void;
  setActiveChannel: (channelId: string | null) => void;
  signOut: () => void;
};

export const useTeamStore = create<TeamState>()(
  persist(
    (set) => ({
      token: null,
      me: null,
      activeChannelId: null,
      setSession: (token, me) => set({ token, me, activeChannelId: me.channels[0]?.channelId ?? null }),
      setMe: (me) => set({ me }),
      setActiveChannel: (activeChannelId) => set({ activeChannelId }),
      signOut: () => set({ token: null, me: null, activeChannelId: null }),
    }),
    { name: 'team-session', storage: createJSONStorage(() => kvStorage) },
  ),
);
