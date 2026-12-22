/**
 * How an inbox count is written. The inbox only knows the chats it has loaded so far (the newest
 * first, more as you scroll), and the server gives no totals, so a count is exact only once every
 * chat is loaded. Until then it is never shown as if it were final:
 *   - before the first answer from the server: "…" (the saved list from last time isn't counted);
 *   - while older chats are still unloaded: "24+" (at least this many);
 *   - everything loaded: "24".
 */
export type CountState = {
  /** The server has answered at least once since the app opened. */
  ready: boolean;
  /** Older chats exist that are not loaded yet. */
  partial: boolean;
};

export const countState = (inbox: { fresh?: boolean; loaded: boolean; nextPage: number | null; state: string }): CountState => ({
  // No connection at all: the saved chats are all there is to count.
  ready: !!inbox.fresh || (inbox.loaded && inbox.state === 'error'),
  partial: inbox.nextPage !== null || !inbox.fresh,
});

/** The count as text; `cap` shortens big numbers to "99+" (small badges). */
export const countText = (n: number, s: CountState, cap?: number): string => {
  if (!s.ready) return '…';
  if (cap && n > cap) return `${cap}+`;
  const shown = n.toLocaleString('en-IN');
  return s.partial && n > 0 ? `${shown}+` : shown;
};

/** A sentence with the count in it ("24 chats need a reply") gets the same "+" after its number. */
export const countInSentence = (sentence: string, n: number, s: CountState): string =>
  s.ready && s.partial && n > 0 ? sentence.replace(String(n), `${n}+`) : sentence;
