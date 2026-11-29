/**
 * Which columns the desktop contacts table shows, per account, on this device:
 * the tags column on or off, and the custom fields picked as extra columns
 * (in the order picked).
 */
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

import { kvStorage } from '@/services/storage';
import { useAccountsStore } from '@/stores/accounts';

export type ContactColumns = { tags: boolean; fields: string[] };
export const DEFAULT_COLUMNS: ContactColumns = { tags: true, fields: [] };
/** More than this and the table gets too cramped to read. */
export const MAX_FIELD_COLUMNS = 6;

type State = {
  byAccount: Record<string, ContactColumns>;
  set: (accountId: string, c: ContactColumns) => void;
};

export const useContactColumnsStore = create<State>()(
  persist(
    (set) => ({
      byAccount: {},
      set: (accountId, c) => set((s) => ({ byAccount: { ...s.byAccount, [accountId]: c } })),
    }),
    { name: 'contact-columns', storage: createJSONStorage(() => kvStorage) },
  ),
);

/** The active account's columns and a setter. */
export const useContactColumns = (): [ContactColumns, (c: ContactColumns) => void] => {
  const acct = useAccountsStore((s) => s.activeId) ?? 'none';
  const cols = useContactColumnsStore((s) => s.byAccount[acct]) ?? DEFAULT_COLUMNS;
  const setCols = useContactColumnsStore((s) => s.set);
  return [cols, (c) => setCols(acct, c)];
};
