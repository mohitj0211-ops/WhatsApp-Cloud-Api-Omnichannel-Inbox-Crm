/**
 * Files a channel's team already uploaded for sends (header images, videos,
 * PDFs), kept by the WA Starbuz connector so they can be picked again on any
 * device without uploading twice. Only the public link and details are stored.
 */
import { env } from '@/config/env';
import { activeClientId } from '@/services/crm/client';
import { activeAccountId, tokenFor } from '@/stores/accounts';

export type MediaFormat = 'IMAGE' | 'VIDEO' | 'DOCUMENT';
export type LibraryFile = { link: string; name: string; format: MediaFormat; size: number; mime?: string; at: number };

const call = async <T>(path: string, body?: unknown): Promise<T> => {
  if (!env.legacyUrl) throw new Error('libraryUnavailable');
  const res = await fetch(`${env.legacyUrl}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: {
      authorization: `Bearer ${tokenFor(activeAccountId())}`,
      'x-client-id': activeClientId(),
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error('libraryUnavailable');
  return (await res.json()) as T;
};

export const libraryEnabled = () => !!env.legacyUrl;

/** This channel's saved files, newest first; only one kind when `format` is given. */
export const listLibrary = (channelId: string, format?: MediaFormat) =>
  call<{ files: LibraryFile[] }>(`/legacy/channels/${channelId}/media${format ? `?format=${format}` : ''}`).then((r) => r.files);

/** Remembers an uploaded file. Best effort: a failure never stops a send. */
export const addToLibrary = (channelId: string, file: Omit<LibraryFile, 'at'>) =>
  call(`/legacy/channels/${channelId}/media`, file).catch(() => undefined);

export const removeFromLibrary = (channelId: string, link: string) => call(`/legacy/channels/${channelId}/media/remove`, { link });
