/**
 * The browser tab's title for the page that is open. A page that shows one thing (a channel, a bot, a
 * contact) calls `usePageTitle(name)`; the web shell then shows "name · WA Starbuz" instead of only the
 * section's name. Phones ignore it.
 */
import { useEffect } from 'react';
import { create } from 'zustand';

export const usePageTitleStore = create<{ title: string | null }>()(() => ({ title: null }));

export const usePageTitle = (title: string | null | undefined) => {
  useEffect(() => {
    if (!title) return;
    usePageTitleStore.setState({ title });
    return () => {
      if (usePageTitleStore.getState().title === title) usePageTitleStore.setState({ title: null });
    };
  }, [title]);
};
