/**
 * Bot Studio: bots are built here and run on the WA Starbuz connector, which
 * reads the channel's incoming messages and replies as session messages.
 * A bot answers only once it is published and switched on; "Test" answers just
 * its test numbers, "Live" answers everyone.
 */
import { env } from '@/config/env';
import { activeClientId } from '@/services/crm/client';
import { activeAccountId, tokenFor } from '@/stores/accounts';

export type StepType = 'message' | 'question' | 'condition' | 'action' | 'delay' | 'split' | 'goto';

export type Choice = { id: string; title: string; desc?: string; next?: string | null };
export type MessageItem =
  | { id: string; kind: 'text'; text: string; buttons?: Choice[] }
  | { id: string; kind: 'media'; media: 'image' | 'video' | 'document' | 'audio'; url: string; caption?: string; filename?: string }
  | { id: string; kind: 'list'; text: string; button?: string; rows: Choice[] }
  | { id: string; kind: 'cta'; text: string; title: string; url: string };
export type QuestionKind = 'text' | 'number' | 'email' | 'phone' | 'date' | 'choice';
export type CondOp = 'is' | 'is_not' | 'contains' | 'not_contains' | 'starts' | 'gt' | 'lt' | 'is_set' | 'is_not_set' | 'between';
export type Cond = { field: string; op: CondOp; value?: string };
export type CondGroup = { id: string; match: 'all' | 'any'; conds: Cond[]; next?: string | null };
export type ActionItem =
  | { id: string; kind: 'set_field'; key: string; value: string }
  | { id: string; kind: 'clear_field'; key: string }
  | { id: string; kind: 'human'; hours?: number }
  | { id: string; kind: 'webhook'; url: string; method?: 'POST' | 'GET'; saveTo?: string };

type Base = { id: string; name?: string };
export type Step =
  | (Base & { type: 'message'; items: MessageItem[]; next?: string | null; otherwise?: string | null; failed?: string | null })
  | (Base & {
      type: 'question';
      kind: QuestionKind;
      text: string;
      choices?: Choice[];
      display?: 'buttons' | 'list';
      listButton?: string;
      saveTo?: string;
      retry?: string;
      attempts?: number;
      expiry?: number;
      skip?: string;
      next?: string | null;
      noMatch?: string | null;
      noInput?: string | null;
    })
  | (Base & { type: 'condition'; groups: CondGroup[]; otherwise?: string | null })
  | (Base & { type: 'action'; items: ActionItem[]; next?: string | null; failed?: string | null })
  | (Base & { type: 'delay'; minutes: number; next?: string | null })
  | (Base & { type: 'split'; branches: { id: string; pct: number; next?: string | null }[] })
  | (Base & { type: 'goto'; target?: string | null });

export type Flow = { start: string | null; steps: Record<string, Step> };
export type Keyword = { id: string; match: 'is' | 'contains' | 'starts'; words: string[] };
export type Triggers = { keywords: Keyword[]; fallback: boolean; fallbackEvery: number; anyMessage: boolean };

export type BotSummary = {
  id: string;
  name: string;
  enabled: boolean;
  mode: 'test' | 'live';
  testNumbers: string[];
  triggers: Triggers;
  createdAt: number;
  updatedAt: number;
  publishedAt: number | null;
  version: number;
  hasChanges: boolean;
  started: number;
  finished: number;
  steps: number;
};
export type Bot = BotSummary & { draft: Flow; published: Flow | null; versions: { v: number; at: number; steps: number }[] };
export type BotStats = { started: number; finished: number; steps: Record<string, { reached: number; out: Record<string, number> }> };
export type BotLog = { t: number; bot?: string; n?: string; ev: string; step?: string; x?: string; err?: string; v?: number };

const ERRORS: Record<string, string> = {
  sign_in_required: 'Please sign in again.',
  no_access_to_channel: "This login can't open that channel.",
  not_found: 'This bot no longer exists.',
  no_start: 'Add a first step before publishing.',
  not_published: 'Publish the bot before switching it on.',
  too_large: 'This bot is too big to save.',
  too_many: 'You can have up to 100 bots on a channel.',
  slow_down: 'Too many changes at once. Wait a few seconds.',
};

const call = async <T>(path: string, body?: unknown): Promise<T> => {
  if (!env.legacyUrl) throw new Error('Bots are not available here.');
  const res = await fetch(`${env.legacyUrl}${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      authorization: `Bearer ${tokenFor(activeAccountId())}`,
      'x-client-id': activeClientId(),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(ERRORS[data.error ?? ''] ?? `Bot service error (${res.status})`);
  return data as T;
};

const base = (channelId: string) => `/legacy/channels/${channelId}`;
export const botsEnabled = () => !!env.legacyUrl;
export const botKeys = {
  list: (c: string | null) => ['bots', c] as const,
  one: (c: string | null, id: string) => ['bots', c, id] as const,
  stats: (c: string | null, id: string) => ['bots', c, id, 'stats'] as const,
};

export const listBots = (c: string) => call<{ off: boolean; number: string; rows: BotSummary[] }>(`${base(c)}/bots`);
export const getBot = (c: string, id: string) => call<{ bot: Bot }>(`${base(c)}/bots/${id}`).then((r) => r.bot);
export const createBot = (c: string, b: { name: string; draft: Flow; triggers: Triggers; testNumbers: string[] }) =>
  call<{ bot: Bot }>(`${base(c)}/bots`, b).then((r) => r.bot);
export const saveBot = (c: string, id: string, patch: Partial<{ name: string; draft: Flow; triggers: Triggers; testNumbers: string[] }>) =>
  call<{ ok: true; bot: BotSummary }>(`${base(c)}/bots/${id}`, patch).then((r) => r.bot);
export const publishBot = (c: string, id: string) => call<{ bot: Bot }>(`${base(c)}/bots/${id}/publish`, {}).then((r) => r.bot);
export const enableBot = (c: string, id: string, enabled: boolean, mode?: 'test' | 'live') =>
  call<{ bot: BotSummary }>(`${base(c)}/bots/${id}/enable`, { enabled, ...(mode ? { mode } : {}) }).then((r) => r.bot);
export const revertBot = (c: string, id: string, v: number) => call<{ bot: Bot }>(`${base(c)}/bots/${id}/revert`, { v }).then((r) => r.bot);
export const duplicateBot = (c: string, id: string) => call<{ bot: Bot }>(`${base(c)}/bots/${id}/duplicate`, {}).then((r) => r.bot);
export const removeBot = (c: string, id: string) => call(`${base(c)}/bots/${id}/remove`, {});
export const resetBotStats = (c: string, id: string) => call(`${base(c)}/bots/${id}/resetstats`, {});
export const setAllBotsOff = (c: string, off: boolean) => call(`${base(c)}/bots`, { off });
export const botStats = (c: string, id: string) => call<{ stats: BotStats; active: number; logs: BotLog[] }>(`${base(c)}/bots/${id}/stats`);
