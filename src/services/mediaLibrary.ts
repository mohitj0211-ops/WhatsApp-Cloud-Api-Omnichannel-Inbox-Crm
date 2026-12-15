/**
 * Files a channel's team already uploaded for sends (header images, videos,
 * PDFs), kept by the WA Starbuz connector so they can be picked again on any
 * device without uploading twice. Only the public link and details are stored.
 */
import { env } from '@/config/env';
import { activeClientId } from '@/services/crm/client';
import { activeAccountId, tokenFor } from '@/stores/accounts';
import { originHeaders } from '@/services/sso/client';

export type MediaFormat = 'IMAGE' | 'VIDEO' | 'DOCUMENT';
export type LibraryFile = { link: string; name: string; format: MediaFormat; size: number; mime?: string; at: number };

const call = async <T>(path: string, body?: unknown): Promise<T> => {
  if (!env.legacyUrl) throw new Error('libraryUnavailable');
  const res = await fetch(`${env.legacyUrl}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: {
      authorization: `Bearer ${tokenFor(activeAccountId())}`,
      'x-client-id': activeClientId(),
      ...originHeaders(),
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

/**
 * Some template samples were stored on Meta still wrapped in the form they were
 * uploaded in ("------formdata-… Content-Type: image/jpeg … <bytes> …--").
 * Returns the file inside such a wrapper, or the blob unchanged.
 */
export const unwrapMultipart = async (blob: Blob): Promise<Blob> => {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (bytes.length < 4 || bytes[0] !== 0x2d || bytes[1] !== 0x2d) return blob;
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, Math.min(2048, bytes.length)));
  const firstLine = head.indexOf('\r\n');
  const start = head.indexOf('\r\n\r\n');
  if (firstLine < 0 || start < 0) return blob;
  const boundary = head.slice(0, firstLine);
  const type = /content-type:\s*([^\r\n;]+)/i.exec(head.slice(0, start))?.[1]?.trim();
  const tail = new TextEncoder().encode(`\r\n${boundary}`);
  let end = bytes.length;
  for (let i = bytes.length - tail.length; i > start; i -= 1) {
    let hit = true;
    for (let j = 0; j < tail.length; j += 1) if (bytes[i + j] !== tail[j]) { hit = false; break; }
    if (hit) { end = i; break; }
  }
  return new Blob([bytes.slice(start + 4, end)], { type: type || blob.type });
};
