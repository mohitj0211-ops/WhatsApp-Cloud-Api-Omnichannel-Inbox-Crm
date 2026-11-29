/**
 * Hands a large list (e.g. thousands of contact ids) to the next screen
 * without putting it in the URL. The receiver reads it once by token.
 */
const stash = new Map<string, string[]>();
let n = 0;

export const STASH_PREFIX = 'stash:';

/** Keeps the ids and returns a short token to pass as a route param. */
export const stashIds = (ids: string[]): string => {
  const token = `${STASH_PREFIX}${Date.now().toString(36)}${(n++).toString(36)}`;
  stash.set(token, ids);
  return token;
};

/** The ids behind a token (or the param itself split on commas when it isn't one). */
export const readIds = (param: string | undefined): string[] => {
  if (!param) return [];
  if (param.startsWith(STASH_PREFIX)) return stash.get(param) ?? [];
  return param.split(',').filter(Boolean);
};
