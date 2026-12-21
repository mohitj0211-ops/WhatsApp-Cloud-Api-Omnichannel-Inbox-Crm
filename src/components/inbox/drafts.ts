/**
 * A message typed but not sent yet, kept per chat in the account's own storage (this browser's
 * storage on web), so a page refresh or a look at another chat doesn't lose it. Sending the
 * message (or emptying the box) forgets it; signing the account out clears its drafts with the
 * rest of its storage.
 */
import { kvFor } from '@/services/storage';

const PREFIX = 'inbox.draft.';
/** Longer than any WhatsApp message: not kept beyond this. */
const MAX_LENGTH = 4096;

/** Storage that failed (private mode, full) falls back to this, so a draft still survives switching chats. */
const memory = new Map<string, string>();
const memKey = (acct: string, chatId: string) => `${acct}:${chatId}`;

/** What was typed in this chat and not sent ('' when nothing). */
export const getDraft = (acct: string, chatId: string): string => {
  const held = memory.get(memKey(acct, chatId));
  if (held !== undefined) return held;
  try {
    return kvFor(acct).getString(PREFIX + chatId) ?? '';
  } catch {
    return '';
  }
};

/** Remembers the text typed in this chat; empty text forgets it. */
export const setDraft = (acct: string, chatId: string, text: string): void => {
  const keep = text.trim() ? text.slice(0, MAX_LENGTH) : '';
  memory.set(memKey(acct, chatId), keep);
  try {
    if (keep) kvFor(acct).set(PREFIX + chatId, keep);
    else kvFor(acct).remove(PREFIX + chatId);
  } catch {
    // Storage full or blocked: the draft lives in memory only.
  }
};

/** Forgets the draft (the message was sent). */
export const clearDraft = (acct: string, chatId: string): void => setDraft(acct, chatId, '');
