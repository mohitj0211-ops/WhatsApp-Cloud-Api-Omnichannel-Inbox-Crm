/**
 * Sending another template from a broadcast's thread in the inbox. It takes the saved setup of the
 * thread's latest broadcast (who it went to, and how), swaps in the new template and its variables,
 * and sends it now or at a set time through the same path as the campaign wizard. The new broadcast
 * joins the thread, and its setup is kept for the next follow-up (and for Duplicate).
 */
import type { Template } from '@ab-ecosystem/cpaas';

import { copyIdOf, getDraft, saveDraft, sendBroadcast, triggerBroadcast } from '@/services/broadcasts';
import { claimTracking, prepareCampaign, type CampaignAudience, type CampaignDraft, type RetargetGroup } from '@/services/crm/campaigns';
import type { LeadFilter } from '@/lib/filters';
import type { VariableSource } from '@/stores/whatsapp';
import {
  parseTemplate,
  parseTemplateForSend,
  reusableHeaderUrl,
  senderContext,
  slotsOf,
  slotSamples,
  uploadSendMedia,
  type MediaFormat,
} from '@/services/crm/whatsapp';
import { addToLibrary, unwrapMultipart } from '@/services/mediaLibrary';

/** The part of the campaign wizard's saved setup a follow-up needs. */
export type ThreadSnap = {
  name: string;
  channel: string | null;
  template: { name: string; language: string } | null;
  mapping: Record<string, VariableSource>;
  kind: 'leads' | 'selected' | 'numbers' | 'file' | 'retarget';
  segTile?: boolean;
  picked?: boolean;
  filter?: LeadFilter;
  selectedIds?: string[];
  numbers?: string;
  sheet?: { fileName: string; headers: string[]; rows: Record<string, string>[] } | null;
  column?: string;
  retargetId?: string;
  group?: RetargetGroup;
  includeOptedOut?: boolean;
  trackLinks?: boolean;
  [k: string]: unknown;
};

/** The saved setup of a broadcast (null when it has none, e.g. one sent before setups were kept). */
export const threadSetup = async (channelId: string, broadcastId: string) => {
  const d = await getDraft(channelId, copyIdOf(broadcastId)).catch(() => null);
  return (d?.state as unknown as ThreadSnap | undefined) ?? null;
};

/** Who a saved setup sends to, in the wizard's terms. */
export const audienceOf = (s: ThreadSnap): CampaignAudience | null => {
  if (s.kind === 'leads') return s.segTile && !s.filter?.segment && !s.filter?.conditions?.length ? null : { kind: 'leads', filter: s.filter ?? {} };
  if (s.kind === 'selected') return s.selectedIds?.length ? { kind: 'selected', ids: s.selectedIds } : null;
  if (s.kind === 'numbers') return s.numbers?.trim() ? { kind: 'numbers', text: s.numbers } : null;
  if (s.kind === 'file') return s.sheet && s.column ? { kind: 'file', ...s.sheet, column: s.column } : null;
  return s.retargetId ? { kind: 'retarget', campaignId: s.retargetId, group: s.group ?? 'failed' } : null;
};

/** A media header needs a file: the template's own approved sample is reused (otherwise use the full setup). */
export const headerLinkOf = (template: Template) => {
  const parsed = parseTemplateForSend(template);
  const media = ['IMAGE', 'VIDEO', 'DOCUMENT'].includes(parsed.header.format);
  return { media, link: media ? reusableHeaderUrl(parsed) || null : null, format: parsed.header.format };
};

/**
 * A media header's file, ready to send: the template's own approved file, fetched once and hosted
 * like an upload (as the campaign wizard does), and kept in the channel's library.
 */
export const templateMediaLink = async (channelId: string, template: Template): Promise<string> => {
  const h = headerLinkOf(template);
  if (!h.media) return '';
  if (h.link) return h.link;
  const sample = parseTemplate(template.components).header.mediaUrl;
  if (!sample) throw new Error('needsMedia');
  const format = h.format as MediaFormat;
  const blob = await unwrapMultipart(await (await fetch(sample)).blob());
  const ext = format === 'IMAGE' ? 'jpg' : format === 'VIDEO' ? 'mp4' : 'pdf';
  const name = `${template.name}.${ext}`;
  const link = await uploadSendMedia(format, { uri: sample, name, mimeType: blob.type || 'application/octet-stream', size: blob.size, file: blob });
  await addToLibrary(channelId, { link, name, format, size: blob.size, mime: blob.type }).catch(() => undefined);
  return link;
};

export const sendInThread = async (o: {
  channelId: string;
  rootId: string;
  snap: ThreadSnap;
  template: Template;
  mapping: Record<string, VariableSource>;
  name: string;
  audienceLabel: string;
  /** Null: send now. */
  at: Date | null;
  /** The header file for a media template (from `templateMediaLink`). */
  headerLink?: string | null;
}) => {
  const audience = audienceOf(o.snap);
  if (!audience) throw new Error('noAudience');
  const base = headerLinkOf(o.template);
  const h = { ...base, link: base.media ? o.headerLink || base.link : null };
  if (h.media && !h.link) throw new Error('needsMedia');
  const d: CampaignDraft = {
    name: o.name,
    channelId: o.channelId,
    template: o.template,
    mapping: o.mapping,
    headerMedia: h.media && h.link ? { format: h.format as 'IMAGE' | 'VIDEO' | 'DOCUMENT', link: h.link } : undefined,
    audience,
    includeOptedOut: !!o.snap.includeOptedOut,
    trackLinks: o.snap.trackLinks !== false,
  };
  const prep = await prepareCampaign(d, senderContext());
  if (!prep.receivers.length) throw new Error('noRecipients');
  // What the thread's bubble shows: fixed text as typed, per-person values as the approved sample.
  const samples = slotSamples(o.template);
  const values: Record<string, string> = {};
  for (const s of slotsOf(parseTemplateForSend(o.template))) {
    const m = o.mapping[s.key];
    values[s.key] = m?.kind === 'text' && !/\{\{/.test(m.value) ? m.value : (samples[s.key] ?? '');
  }
  const out = await sendBroadcast(
    o.channelId,
    { name: o.name, values, header: h.link, audience: o.audienceLabel, skipped: prep.optedOut, thread: o.rootId },
    prep.legacy,
    o.at ?? undefined,
  );
  await claimTracking(o.channelId, prep.tags, out.id);
  // Its setup is kept, so the next follow-up (or Duplicate) starts from it.
  const state = {
    ...o.snap,
    name: o.name,
    template: { name: o.template.name, language: o.template.language },
    mapping: o.mapping,
    linkPick: h.link ? { link: h.link, name: 'header', source: 'library' } : null,
    when: o.at ? 'later' : 'now',
    at: (o.at ?? new Date()).getTime(),
    step: 0,
  };
  await saveDraft(o.channelId, { relay: out.id, name: o.name, template: o.template.name, audience: o.audienceLabel, state }).catch(() => undefined);
  await triggerBroadcast(o.channelId, out.id, o.at ?? null);
  return { id: out.id, receivers: out.receivers, optedOut: prep.optedOut, incomplete: prep.incomplete };
};
