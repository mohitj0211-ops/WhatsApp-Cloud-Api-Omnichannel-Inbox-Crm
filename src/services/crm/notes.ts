/**
 * Notes on a contact, newest first: the CPaaS contact-notes resource where the platform has it
 * switched on, otherwise internal notes kept on the WA Starbuz connector (per channel). Notes are
 * for the team only; nothing here is ever sent to the customer.
 */
import type { ContactNote } from '@ab-ecosystem/cpaas';

import { connectorCall } from '@/services/broadcasts';
import { useAuthStore } from '@/stores/auth';
import { whatsAppConfig } from '@/stores/whatsapp';
import { crm, isNotFound } from './client';

/** A note with who wrote it (connector notes carry the name). */
export type Note = ContactNote & { by?: string };

/** Whether this account's platform notes are off (learnt from a 404, then remembered for the session). */
let platformOff = false;

const viaConnector = () => {
  const ch = whatsAppConfig().channelId;
  if (!ch) throw new Error('Pick a WhatsApp channel first.');
  return ch;
};

export const listNotes = async (contactId: string, max = 200): Promise<Note[]> => {
  if (!platformOff) {
    try {
      const out: ContactNote[] = [];
      let cursor: string | undefined;
      do {
        const page = await crm().contactNotes.list(contactId, { limit: 100, cursor });
        out.push(...page.data);
        cursor = page.nextCursor ?? undefined;
      } while (cursor && out.length < max);
      return out.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    } catch (e) {
      if (!isNotFound(e)) throw e;
      platformOff = true;
    }
  }
  const r = await connectorCall<{ notes: { id: string; note: string; by?: string; createdAt: string }[] }>(`/legacy/channels/${viaConnector()}/notes/${contactId}`);
  return r.notes.map((n) => ({ ...n, contactId }) as unknown as Note);
};

export const addNote = async (contactId: string, note: string) => {
  if (!platformOff) return crm().contactNotes.create(contactId, { note: note.trim() });
  const p = useAuthStore.getState().profile;
  const by = [p?.firstName, p?.lastName].filter(Boolean).join(' ') || p?.email || '';
  return connectorCall(`/legacy/channels/${viaConnector()}/notes/${contactId}`, { note: note.trim(), by });
};

export const deleteNote = async (contactId: string, noteId: string) => {
  if (!platformOff) return crm().contactNotes.delete(contactId, noteId);
  return connectorCall(`/legacy/channels/${viaConnector()}/notes/${contactId}/${noteId}/remove`, {});
};
