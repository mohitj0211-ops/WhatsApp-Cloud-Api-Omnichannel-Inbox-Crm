/**
 * Bot Studio: bots are built here and run on the WA Starbuz connector, which
 * reads the channel's incoming messages and replies as session messages.
 * A bot answers only once it is published and switched on; "Test" answers just
 * its test numbers, "Live" answers everyone.
 */
import { connectorError, humanish } from '@/lib/friendlyError';
import { fetchGetWithRetry } from '@/services/fetchRetry';
import { env } from '@/config/env';
import { activeClientId } from '@/services/crm/client';
import { activeAccountId, tokenFor } from '@/stores/accounts';
import { originHeaders } from '@/services/sso/client';
import { noteServiceResult } from '@/services/productFeedback';

export type StepType = 'message' | 'question' | 'condition' | 'action' | 'delay' | 'split' | 'goto' | 'foreach' | 'booking';

export type Choice = { id: string; title: string; desc?: string; next?: string | null; /** Position of a template's quick-reply button. */ index?: number };
export type MsgHeader = { type: 'none' | 'text' | 'image' | 'video' | 'document'; text?: string; url?: string };
/** The same message in other languages: { hi: { text, choices: { <button id>: 'title' } } }. Only the words change. */
export type Langs = Record<string, { text?: string; choices?: Record<string, string> }>;
export type MessageItem =
  | { id: string; kind: 'text'; text: string; buttons?: Choice[]; header?: MsgHeader; footer?: string; langs?: Langs; /** Other ways to say it: one of text + variants is picked at random each time. */ variants?: string[] }
  | { id: string; kind: 'media'; media: 'image' | 'video' | 'document' | 'audio'; url: string; caption?: string; filename?: string }
  | { id: string; kind: 'list'; text: string; button?: string; rows: Choice[]; header?: MsgHeader; footer?: string; langs?: Langs }
  | { id: string; kind: 'cta'; text: string; title: string; url: string; header?: MsgHeader; footer?: string }
  | { id: string; kind: 'location'; lat: string; lng: string; name?: string; address?: string }
  | { id: string; kind: 'contact'; name: string; phone: string; email?: string }
  /** WhatsApp's address form (India) and "Send location" button, sent as part of a message. */
  | { id: string; kind: 'address_request'; text: string; prefill?: Record<string, string> }
  | { id: string; kind: 'location_request'; text: string }
  | { id: string; kind: 'product'; catalogId: string; productId: string; text: string; footer?: string }
  | { id: string; kind: 'products'; catalogId: string; productIds: string; title?: string; text: string; sectionTitle?: string; footer?: string }
  | { id: string; kind: 'catalog'; text: string; thumbnailId?: string; footer?: string }
  /** Open one of the business's published WhatsApp forms (Meta Flow) inside the chat. */
  | { id: string; kind: 'form'; formId: string; cta: string; text?: string; formName?: string; /** Wait for the submission and save its answers (full-fledged). Off = just send the form. */ waitForReply?: boolean; /** Variable prefix the answers are saved under, e.g. "form" → {{form_email}}. */ saveTo?: string }
  | { id: string; kind: 'carousel'; name: string; language?: string; /** Body blanks above the cards. */ params?: string[]; preview?: string; cards: CarouselCard[] }
  | {
      id: string;
      kind: 'template';
      /** The same template approved in other languages (codes like 'hi'): a contact whose language matches gets that one. */
      otherLangs?: string[];
      name: string;
      language: string;
      /** Body blanks {{1}}, {{2}}… (can use {{fields}}). */
      params: string[];
      header?: { type: 'image' | 'video' | 'document'; url: string } | null;
      headerText?: string;
      /** URL button blanks. */
      buttonParams?: string[];
      /** The template's body text, for showing it on the card. */
      preview?: string;
      buttons?: Choice[];
    };
export type CarouselCard = { id: string; image: string; video?: boolean; params?: string[]; buttonParams?: string[] };
export type CollectField = { key: string; label: string; crmField?: string };
export type QuestionKind = 'collect' | 'text' | 'number' | 'email' | 'phone' | 'date' | 'choice' | 'location' | 'media' | 'regex' | 'address';
export type CondOp =
  | 'is' | 'is_not' | 'contains' | 'not_contains' | 'starts' | 'ends' | 'in_list' | 'gt' | 'lt' | 'gte' | 'lte' | 'is_set' | 'is_not_set' | 'between'
  | 'date_before' | 'date_after' | 'date_on' | 'within_days' | 'ago_days' | 'is_open' | 'is_closed';
/** Opening hours, India time: "09:00-18:00", "10:00-14:00, 15:00-17:00" or "closed"; holidays as YYYY-MM-DD. */
export type BizHours = { mon?: string; tue?: string; wed?: string; thu?: string; fri?: string; sat?: string; sun?: string; holidays?: string[]; /** Use the number's own business hours (set once, shared by every bot). */ shared?: boolean };
export type Cond = { field: string; op: CondOp; value?: string; /** Business hours rule only. */ hours?: BizHours };
export type CondGroup = { id: string; match: 'all' | 'any'; conds: Cond[]; next?: string | null };
export type ActionItem =
  | { id: string; kind: 'set_field'; key: string; value: string }
  | { id: string; kind: 'clear_field'; key: string }
  | { id: string; kind: 'human'; hours?: number; /** If nobody from the team writes within this many minutes, continue at timeoutNext. */ timeoutMin?: number; timeoutNext?: string | null }
  | { id: string; kind: 'rzp_link'; amount: string; description?: string; expiryMin?: number; saveTo?: string; /** When the link is paid, the bot carries on here (Bookings → Payments must be set up). */ paidNext?: string | null }
  | { id: string; kind: 'rzp_order'; amount: string; saveTo?: string }
  | { id: string; kind: 'rzp_refund'; paymentId?: string; amount?: string }
  | { id: string; kind: 'rzp_payment'; paymentId?: string }
  | {
      id: string;
      kind: 'webhook';
      url: string;
      method?: 'POST' | 'GET' | 'PUT';
      saveTo?: string;
      headers?: { k: string; v: string }[];
      bodyMode?: 'all' | 'custom';
      /** Pabbly: the simple setup (flat body, no JSON). */
      provider?: 'pabbly' | 'zapier' | 'make' | 'custom';
      send?: { phone?: boolean; name?: boolean; all?: boolean };
      extra?: { k: string; v: string }[];
      body?: string;
      /** Save parts of a JSON answer into fields: path like `data.id` or `slots`. */
      responseMap?: { path: string; field: string }[];
      /** Real values seen when the step was tested, shown as examples in later steps. */
      samples?: Record<string, string>;
    }
  | {
      id: string;
      kind: 'sheets';
      url: string;
      sheet?: string;
      op: 'append' | 'update' | 'lookup';
      key?: string;
      keyValue?: string;
      columns: { col: string; value: string }[];
      saveRow?: boolean;
      secret?: string;
      /** 'google' = through the connected Google account; otherwise the Apps Script link in `url`. */
      mode?: 'google' | 'script';
      spreadsheetId?: string;
      sheetTitle?: string;
      /** Name for “Create a new sheet for me” (set when a bot is made from a description). */
      newTitle?: string;
      samples?: Record<string, string>;
    }
  | { id: string; kind: 'format'; input: string; op: 'upper' | 'lower' | 'title' | 'trim' | 'first_word' | 'digits' | 'replace' | 'number' | 'date'; from?: string; to?: string; pattern?: string; addDays?: number; saveTo: string }
  | { id: string; kind: 'typing'; seconds?: number }
  | { id: string; kind: 'meta_event'; event: string; value?: string; currency?: string }
  | { id: string; kind: 'optout' }
  | { id: string; kind: 'ai_reply'; prompt: string; saveTo?: string; send?: boolean }
  | { id: string; kind: 'ai_intent'; intents: string[]; saveTo?: string; source?: string }
  | { id: string; kind: 'ai_language'; saveTo?: string; source?: string }
  | { id: string; kind: 'ai_extract'; fields: string[]; source?: string }
  | { id: string; kind: 'stay'; minutes?: number }
  | { id: string; kind: 'notify'; to: string[]; text: string }
  | { id: string; kind: 'tag'; op: 'add' | 'remove'; tags: string[]; tagIds?: Record<string, string> }
  | { id: string; kind: 'crm_field'; key: string; value: string; create?: boolean }
  | { id: string; kind: 'crm_form'; formName?: string; fields: { label: string; value: string }[] }
  | { id: string; kind: 'assign'; member: string; memberName?: string; memberEmail?: string; /** Share chats between `members` in turn. */ rotate?: boolean; members?: { member: string; memberName?: string; memberEmail?: string }[] }
  | { id: string; kind: 'close' }
  | { id: string; kind: 'board'; field: string; column: string; boardLabel?: string }
  | { id: string; kind: 'start_bot'; bot: string; botName?: string }
  | { id: string; kind: 'math'; key: string; op: 'add' | 'subtract' | 'multiply' | 'divide' | 'set'; value: string }
  /** Small in-app lists (coupons, slots, branches). `cols` remembers the list's columns so later steps can pick them. */
  | { id: string; kind: 'list_take'; list: string; col?: string; value?: string; saveTo?: string; oncePerContact?: boolean; cols?: string[] }
  | { id: string; kind: 'list_find'; list: string; col: string; value: string; saveTo?: string; cols?: string[] }
  /** Hand the chat to an AI agent; when it hands back to this bot, the bot continues at the step's `next`. */
  | { id: string; kind: 'agent'; agentId: string; agentName?: string; task?: string; backWhen?: string }
  | { id: string; kind: 'email'; to: string; subject: string; body: string; html?: boolean; replyTo?: string }
  | { id: string; kind: 'ticket'; prefix?: string; pad?: number; start?: number; counter?: string; saveTo?: string }
  | { id: string; kind: 'list_add'; list: string; values: Record<string, string>; cols?: string[] }
  /** Send a WhatsApp to ANOTHER number (manager, sales person…): an approved template filled from saved answers, or free text if they chatted in the last 24 hours. */
  | { id: string; kind: 'wa_send'; toMode: 'number' | 'field' | 'team'; to?: string; field?: string; member?: string; memberName?: string; memberPhone?: string; template?: Extract<MessageItem, { kind: 'template' }> | null; useText?: boolean; text?: string; maxPerHour?: number }
  /** Send a one-time Calendly booking link; `next` runs when they book, `notBookedNext` when they don't within waitHours. */
  | { id: string; kind: 'calendly_link'; eventType?: string; eventName?: string; waitHours?: number; text?: string; notBookedNext?: string | null };

type Base = { id: string; name?: string; note?: string; /** Counts as a goal (conversion) when a run reaches it. */ goal?: boolean; /** Own retry rule for this step when it fails: times (0–5), minutes to wait, also for errors that look permanent. */ failRetry?: { times?: number; wait?: number; all?: boolean } };
export type Step =
  | (Base & { type: 'message'; items: MessageItem[]; next?: string | null; otherwise?: string | null; failed?: string | null })
  | (Base & {
      type: 'question';
      kind: QuestionKind;
      text: string;
      langs?: Langs;
      choices?: Choice[];
      display?: 'buttons' | 'list';
      listButton?: string;
      saveTo?: string;
      retry?: string;
      attempts?: number;
      expiry?: number;
      skip?: string;
      header?: MsgHeader;
      footer?: string;
      /** Choices built from a field (a list saved by a webhook, a sheet…). */
      dynamic?: { field: string; path?: string } | null;
      /** Address form: filled in for them (name, phone_number…). */
      prefill?: Record<string, string>;
      media?: 'any' | 'image' | 'document' | 'video' | 'audio';
      pattern?: string;
      /** AI data collector: the details to gather, and what to say while some are missing. */
      fields?: CollectField[];
      ask?: string;
      /** Also save the answer to this CRM custom field. */
      crmField?: string;
      /** Remind once if there is no answer after afterMin minutes (inside the 24-hour window). */
      remind?: { afterMin: number; text: string } | null;
      /** Take several messages (e.g. photos) until the done word or max, then move on. */
      multi?: { doneWord?: string; max?: number } | null;
      next?: string | null;
      noMatch?: string | null;
      noInput?: string | null;
    })
  | (Base & { type: 'condition'; groups: CondGroup[]; otherwise?: string | null })
  | (Base & { type: 'action'; items: ActionItem[]; next?: string | null; failed?: string | null })
  | (Base & { type: 'delay'; minutes: number; until?: { date?: string; field?: string; time?: string; offsetMin?: number } | null; /** Wait until the business is next open. */ untilOpen?: boolean; hours?: BizHours; next?: string | null })
  | (Base & { type: 'split'; branches: { id: string; pct: number; next?: string | null }[] })
  /** Repeat `body` once per item of a list saved in a field (JSON list or one item per line), then go to `next`. */
  | (Base & { type: 'foreach'; list: string; path?: string; max?: number; body?: string | null; next?: string | null })
  /** Book a slot in the built-in calendar (Bookings): free days, then times; `next` when booked. */
  | (Base & { type: 'booking'; text: string; service?: string; confirm?: boolean; noSlotsText?: string; next?: string | null; noSlots?: string | null; cancelled?: string | null })
  | (Base & { type: 'goto'; target?: string | null; /** Stop looping after this many jumps (default 3) and go to `after` instead. */ maxLoops?: number; after?: string | null });

export type TriggerKind =
  | 'keyword' | 'any' | 'no_match' | 'first_daily' | 'new_contact' | 'optout' | 'ctwa' | 'template_button' | 'webhook' | 'phone_received' | 'payment_received' | 'payment_failed' | 'razorpay_received' | 'razorpay_failed' | 'razorpay_authorized' | 'razorpay_link_expired' | 'razorpay_link_partial' | 'razorpay_dispute' | 'pabbly' | 'schedule'
  // not running yet (shown locked in the Triggers column)
  | 'media_received' | 'order' | 'missed_call'
  | 'template_delivered' | 'sheet_row' | 'tag_added' | 'tag_removed' | 'field_changed' | 'agent_assigned' | 'chat_closed' | 'chat_opened' | 'date_based' | 'sla' | 'incoming_call'
  | 'form_submit';
export type Trigger = {
  id: string;
  kind: TriggerKind;
  /** Own name shown on the card (e.g. Payment received); `preset` marks a ready-made webhook. */
  title?: string;
  preset?: 'payment_received' | 'payment_failed' | 'payment_authorized' | 'link_expired' | 'link_partial' | 'dispute';
  /** Schedule: how often, at what time (India), which weekdays / day of month / date, and who gets it. */
  repeat?: 'daily' | 'weekly' | 'monthly' | 'once';
  weekdays?: string[];
  dom?: number;
  date?: string;
  audience?: 'numbers' | 'field' | 'recent';
  /** Pabbly trigger: the extra details the person said they will send. */
  wantFields?: string[];
  /** Schedule audience by field: only contacts whose field equals this (optional). */
  value?: string;
  numbers?: string[];
  /** Ready-made webhook for an app: Razorpay payments (checked with signSecret) or Pabbly Connect. */
  provider?: 'razorpay' | 'pabbly';
  signSecret?: string;
  /** Field names and sample values of the latest real event received, so later steps can pick them. */
  samples?: Record<string, string>;
  next?: string | null;
  /** More steps this trigger runs, one after another (fan-out). */
  more?: string[];
  match?: 'is' | 'contains' | 'starts' | 'ends' | 'not_contains' | 'regex';
  words?: string[];
  /** Photo, file or voice note trigger: which kinds start it (empty = any). */
  mediaTypes?: ('image' | 'video' | 'document' | 'audio' | 'location')[];
  /** Form submitted trigger: which form starts it (empty = any form). The answers arrive as {{form_<field>}}. */
  formId?: string;
  /** No reply from the team: minutes of waiting. */
  minutes?: number;
  /** Default reply: at most once every N minutes per contact (0 = every time). */
  every?: number;
  adIds?: string[];
  adsetIds?: string[];
  campaignIds?: string[];
  /** Names shown on the card for the picked campaigns / ad sets / ads. */
  adLabels?: Record<string, string>;
  buttons?: string[];
  /** Order trigger: which order updates start it (empty = any). */
  statuses?: ('created' | 'paid' | 'fulfilled' | 'cancelled' | 'updated' | 'abandoned')[];
  /** Abandoned cart: minutes to wait for the order before reminding (0–2880). */
  abandonAfterMin?: number;
  /** Inbound webhook: the secret part of its link. */
  secret?: string;
  /** Template delivered: which report starts the bot. Date-based: field, days before/after, time of day (India). */
  status?: 'delivered' | 'read' | 'failed';
  /** Tag added / removed: which tag (empty = any). */
  tag?: string;
  field?: string;
  when?: 'before' | 'on' | 'after';
  days?: number;
  time?: string;
  /** New row in a Google Sheet: the sheet, its tab and the phone-number column. */
  spreadsheetId?: string;
  sheetTitle?: string;
  sheet?: string;
  phoneCol?: string;
};
export type Flow = { start: string | null; /** Runs once when a step fails for good (alert the team, apologise). */ errorStep?: string | null; steps: Record<string, Step>; triggers?: Trigger[]; /** Card positions the user dragged to (canvas units). Empty = arranged automatically. */ pos?: Record<string, { x: number; y: number }> };
export type Keyword = { id: string; match: 'is' | 'contains' | 'starts'; words: string[] };
export type Triggers = { keywords: Keyword[]; fallback: boolean; fallbackEvery: number; anyMessage: boolean; kinds?: TriggerKind[] };

export type BotSummary = {
  id: string;
  name: string;
  /** Folder on the Bots page ("" = none) and short labels shown on the card. */
  folder?: string;
  labels?: string[];
  enabled: boolean;
  mode: 'test' | 'live';
  testNumbers: string[];
  triggers: Triggers;
  createdAt: number;
  updatedAt: number;
  publishedAt: number | null;
  version: number;
  hasChanges: boolean;
  /** Locked: no edits or publishing until unlocked. */
  locked?: boolean;
  started: number;
  finished: number;
  steps: number;
  /** Automatic retries for temporary errors (0–5). */
  retry: number;
  /** When the draft last changed (to spot two people editing at once). */
  draftAt?: number;
};
export type Bot = BotSummary & { draft: Flow; published: Flow | null; versions: { v: number; at: number; steps: number }[] };
export type BotStats = { started: number; finished: number; steps: Record<string, { reached: number; out: Record<string, number> }> };
export type BotLog = { t: number; bot?: string; n?: string; ev: string; step?: string; x?: string; err?: string; v?: number };

const ERRORS: Record<string, string> = {
  sign_in_required: 'Please sign in again.',
  no_access_to_channel: "This login can't open that channel.",
  not_found: 'This bot no longer exists.',
  refused: 'The CRM would not accept the new field. Please try again in a moment.',
  no_crm_key: 'This channel has no CRM link yet.',
  name_required: 'Type a name for the field first.',
  no_start: 'Add a first step before publishing.',
  not_published: 'Publish the bot before switching it on.',
  too_large: 'This bot is too big to save.',
  too_many: 'You can have up to 100 bots on a channel.',
  slow_down: 'Too many changes at once. Wait a few seconds.',
  bot_gone: 'This bot no longer exists or is not published.',
  window_closed: 'More than 24 hours have passed since this customer last wrote, so WhatsApp only allows a template now. It can be re-run after they message again.',
  step_gone: 'That step is no longer in the published bot.',
  edit_conflict: 'Someone else changed this bot after you opened it. Reload to see their changes.',
  selftest_gone: "This bot doesn't exist any more.",
  selftest_empty: 'Add a few steps to your bot first, then test it.',
  selftest_no_start: 'Your bot has no first step yet. Connect a start (like a keyword) to a step, then test it.',
  selftest_limit: "You've tested this bot many times today. Please try again tomorrow.",
};

const call = async <T>(path: string, body?: unknown): Promise<T> => {
  if (!env.legacyUrl) throw new Error('Bots are not available here.');
  const init: RequestInit = {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      authorization: `Bearer ${tokenFor(activeAccountId())}`,
      'x-client-id': activeClientId(),
      ...originHeaders(),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  };
  // Reads retry quickly while the server restarts for an update (no 15-second spinner).
  const res = await (body === undefined ? fetchGetWithRetry(`${env.legacyUrl}${path}`, init) : fetch(`${env.legacyUrl}${path}`, init)).catch((e: unknown) => {
    noteServiceResult(path, { error: e });
    throw e;
  });
  let json = true;
  const data = (await res.json().catch(() => ((json = false), {}))) as { error?: string; message?: string };
  noteServiceResult(path, { status: res.status, json });
  if (!res.ok) {
    // The server's own plain sentence (for example "Your Google connection has expired…") beats a general one.
    const said = [data.message, data.error].find((x) => typeof x === 'string' && humanish(x) && !ERRORS[x]);
    throw Object.assign(new Error(said && res.status < 500 && res.status !== 401 ? said : connectorError(res.status, data.error, ERRORS, 'bots')), { code: data.error ?? '' });
  }
  return data as T;
};

const base = (channelId: string) => `/legacy/channels/${channelId}`;
export const botsEnabled = () => !!env.legacyUrl;
export const botKeys = {
  list: (c: string | null) => ['bots', c] as const,
  one: (c: string | null, id: string) => ['bots', c, id] as const,
  stats: (c: string | null, id: string) => ['bots', c, id, 'stats'] as const,
};

/** Creates a custom field in the CRM's own store, so it shows in the CRM, Contacts and bots. */
export const listBots = (c: string) => call<{ off: boolean; number: string; rows: BotSummary[] }>(`${base(c)}/bots`);
export const getBot = (c: string, id: string) => call<{ bot: Bot }>(`${base(c)}/bots/${id}`).then((r) => r.bot);
export const createBot = (c: string, b: { name: string; draft: Flow; triggers: Triggers; testNumbers: string[] }) =>
  call<{ bot: Bot }>(`${base(c)}/bots`, b).then((r) => r.bot);
/** `base` = the draftAt the editor loaded: the server refuses a draft based on an older copy (code edit_conflict). */
export const saveBot = (c: string, id: string, patch: Partial<{ name: string; draft: Flow; triggers: Triggers; testNumbers: string[]; retry: number; folder: string; labels: string[]; base: number; force: boolean }>) =>
  call<{ ok: true; bot: BotSummary }>(`${base(c)}/bots/${id}`, patch).then((r) => r.bot);
export const publishBot = (c: string, id: string) => call<{ bot: Bot }>(`${base(c)}/bots/${id}/publish`, {}).then((r) => r.bot);
export const enableBot = (c: string, id: string, enabled: boolean, mode?: 'test' | 'live') =>
  call<{ bot: BotSummary }>(`${base(c)}/bots/${id}/enable`, { enabled, ...(mode ? { mode } : {}) }).then((r) => r.bot);
export const revertBot = (c: string, id: string, v: number) => call<{ bot: Bot }>(`${base(c)}/bots/${id}/revert`, { v }).then((r) => r.bot);
export const duplicateBot = (c: string, id: string) => call<{ bot: Bot }>(`${base(c)}/bots/${id}/duplicate`, {}).then((r) => r.bot);
export const removeBot = (c: string, id: string) => call(`${base(c)}/bots/${id}/remove`, {});
/** Locked bots can't be edited or published (switching Off/Test/Live still works). */
export const lockBot = (c: string, id: string, locked: boolean) => call<{ bot: BotSummary }>(`${base(c)}/bots/${id}/lock`, { locked }).then((r) => r.bot);
/** Copies a bot (as a draft, switched off) to another channel of the same owner. Connections to apps are not copied. */
export const copyBotTo = (c: string, id: string, toChannelId: string) => call<{ bot: BotSummary }>(`${base(c)}/bots/${id}/copy`, { toChannelId }).then((r) => r.bot);
/** A bot as a file (links to apps, sheets, teammates and alert numbers are left out), and a new bot (Off, Test mode) from such a file. */
export const exportBot = (c: string, id: string) => call<{ file: { name: string } }>(`${base(c)}/bots/${id}/export`).then((r) => r.file);
export const importBot = (c: string, file: unknown) => call<{ bot: BotSummary }>(`${base(c)}/bots/import`, { file }).then((r) => r.bot);
/** The number's own business hours and holidays (India time), shared by every bot step set to use them. */
export const getBotHours = (c: string) => call<{ hours: BizHours; saved: boolean; openNow: boolean }>(`${base(c)}/bothours`);
export const saveBotHours = (c: string, hours: BizHours) => call<{ hours: BizHours; openNow: boolean }>(`${base(c)}/bothours`, { hours });
/** At most N messages a day per person from schedules, dates and sheet rows (0 = no limit). */
export const getBotLimits = (c: string) => call<{ autoPerDay: number }>(`${base(c)}/botlimits`);
export const saveBotLimits = (c: string, autoPerDay: number) => call<{ autoPerDay: number }>(`${base(c)}/botlimits`, { autoPerDay });
export const resetBotStats = (c: string, id: string) => call(`${base(c)}/bots/${id}/resetstats`, {});
export const setAllBotsOff = (c: string, off: boolean) => call(`${base(c)}/bots`, { off });
// "Test my bot": pretend customers play the draft on the server (nothing is sent). UI: components/bots/SelfTest.tsx.
export type SelfTestMsg = { from: 'customer' | 'bot' | 'note'; text: string; buttons?: string[]; step?: string; tap?: boolean; silent?: boolean };
export type SelfTestJourney = { id: string; kind: 'path' | 'ai'; title: string; ok: boolean; outcome: string; problem: { kind: string; step: string | null; stepName: string; text: string; fix: string } | null; tip: { text: string; fix: string; step?: string } | null; chat: SelfTestMsg[] };
export type SelfTestResult = { at: number; total: number; worked: number; stuck: number; summary: string; journeys: SelfTestJourney[]; aiNote?: string; ai?: boolean; skipped?: number; draftAt?: number | null };
export type SelfTestView = { running: boolean; stage: string; error: string; result: SelfTestResult | null };
export const startSelfTest = (c: string, id: string, draft?: Flow, ai = true) => call<SelfTestView>(`${base(c)}/bots/${id}/selftest`, { ...(draft ? { draft } : {}), ai });
export const getSelfTest = (c: string, id: string) => call<SelfTestView>(`${base(c)}/bots/${id}/selftest`);
export const botStats = (c: string, id: string) => call<{ stats: BotStats; active: number; logs: BotLog[] }>(`${base(c)}/bots/${id}/stats`);

// ---------- run history ----------
export type RunStatus = 'running' | 'waiting' | 'retrying' | 'success' | 'partial' | 'failed' | 'no_reply' | 'stopped' | 'handed_over';
export type RunError = { code: number | null; http: number | null; title: string; detail?: string; transient: boolean; raw?: unknown; from?: string; late?: boolean };
export type RunStep = {
  i: number;
  sid: string;
  name: string;
  type: StepType | 'tap';
  at: number;
  done?: number;
  status: 'running' | 'ok' | 'failed' | 'waiting' | 'skipped';
  in: unknown;
  out: unknown;
  err?: RunError;
  fails?: number;
  /** Which try this is (2, 3…) when the step was retried on the same row. */
  attempt?: number;
  /** Earlier tries of this step that failed, oldest first. */
  attempts?: { at: number; err: string | null }[];
};
export type RunSummary = {
  id: string;
  bot: string;
  botName: string;
  n: string;
  name: string;
  trigger: { kind: 'keyword' | 'tap' | 'default' | 'any' | 'rerun' | 'resume'; x?: string };
  at: number;
  updated: number;
  status: RunStatus;
  steps: number;
  failed: number;
  sent: number;
  noReport?: number;
  rerunOf: string | null;
  reruns: number;
  /** WhatsApp reported a failure after the message was sent. */
  late?: boolean;
  lateFailure?: boolean;
  label?: string | null;
  retry: { sid: string; attempt: number; of: number; at: number } | null;
  note: string | null;
  lastStep: string | null;
  error: string | null;
};
export type RunFilters = { bot?: string; status?: string; q?: string; n?: string; from?: number; to?: number; kind?: 'rerun' | 'normal'; step?: string; offset?: number; limit?: number };

export const runKeys = { list: (c: string | null, f: RunFilters) => ['botruns', c, f] as const, one: (c: string | null, id: string) => ['botruns', c, 'one', id] as const };
export const listRuns = (c: string, f: RunFilters) => {
  const qs = Object.entries(f).filter(([, v]) => v !== undefined && v !== '' && v !== null).map(([k, v]) => `${k}=${encodeURIComponent(String(v))}`).join('&');
  return call<{ total: number; stats: { runs: number; success: number; failed: number; waiting: number; other?: number; sent: number }; rows: RunSummary[] }>(`${base(c)}/botruns${qs ? `?${qs}` : ''}`);
};
export const getRun = (c: string, id: string) =>
  call<{ run: Omit<RunSummary, 'steps'> & { steps: RunStep[]; failed: number }; windowOpen: boolean; lastIn: number; botExists: boolean }>(`${base(c)}/botruns/${id}`);
export const rerunRun = (c: string, id: string, from: 'failed' | 'start') => call<{ ok: true; run: RunSummary }>(`${base(c)}/botruns/${id}/rerun`, { from });
const contactDigits = (n: string) => n.replace(/\D/g, '');
/** Whether the bots are paused for this contact (a hand-over or a manual pause). */
export const botsPausedFor = (c: string, n: string) => call<{ session: { paused: boolean } | null }>(`${base(c)}/botvars/${contactDigits(n)}`);
/** Silences the bots for this contact: for a while (seconds) or, by default, a day. */
export const pauseBots = (c: string, n: string, seconds?: number) => call<{ ok: true }>(`${base(c)}/botvars/${contactDigits(n)}`, { pause: true, ...(seconds ? { seconds } : {}) });
/** Lifts the "talking to a human" quiet time, so the bots answer this contact again. */
export const resumeBots = (c: string, n: string) => call<{ ok: true }>(`${base(c)}/botvars/${n.replace(/\D/g, '')}`, {});
export const stopRun = (c: string, id: string) => call<{ ok: true; run: RunSummary }>(`${base(c)}/botruns/${id}/stop`, {});

export type SeenAd = { id: string; headline: string; url: string; count: number; first: number; last: number };
export const recentAds = (c: string) => call<{ rows: SeenAd[] }>(`${base(c)}/botads`).then((r) => r.rows);
export type CrmJob = { id: string; n: string; name: string; kind: 'tag' | 'crm_field' | 'assign' | 'close'; op?: 'add' | 'remove'; tags?: string[]; key?: string; value?: string; member?: string; at: number; status: string };
export const crmQueue = (c: string) => call<{ rows: CrmJob[] }>(`${base(c)}/botcrm`).then((r) => r.rows);
export const crmAck = (c: string, items: { id: string; ok: boolean; err?: string }[]) => call(`${base(c)}/botcrm/ack`, { items });

// ---------- Meta Ads connection ----------
export type MetaStatus = { connected: boolean; accountId?: string; accountName?: string; business?: string; datasetId?: string; via?: string; at?: number; user?: string; appId?: string; configId?: string };
export type MetaChoice = { choose: { id: string; name: string; active: boolean }[] };
export type MetaAds = { account: string; campaigns: { id: string; name: string; objective: string; active: boolean; adsets: { id: string; name: string; ads: { id: string; name: string; status: string }[] }[] }[] };
export const metaStatus = (c: string) => call<MetaStatus>(`${base(c)}/meta`);
export const metaConnect = (c: string, body: { token?: string; accountId?: string }) => call<MetaStatus | MetaChoice>(`${base(c)}/meta/connect`, body);
export const metaOauth = (c: string, code: string, redirectUri: string) => call<MetaStatus | MetaChoice>(`${base(c)}/meta/oauth`, { code, redirectUri });
export const metaDisconnect = (c: string) => call<MetaStatus>(`${base(c)}/meta/disconnect`, {});
export const metaDataset = (c: string, datasetId: string) => call<MetaStatus>(`${base(c)}/meta/dataset`, { datasetId });
export const metaAds = (c: string, fresh = false) => call<MetaAds>(`${base(c)}/meta/ads${fresh ? '?fresh=1' : ''}`);
export const sheetsTest = (c: string, url: string, sheet?: string, secret?: string) => call<{ ok: boolean; sheet?: string; columns?: string[]; error?: string }>(`${base(c)}/sheets/test`, { url, sheet, secret });

// ---------- Google account (Sheets) ----------
export type GoogleStatus = { connected: boolean; email: string; clientId: string; apiKey: string; appId: string };
export type SheetInfo = { id: string; title: string; tabs: string[]; tab: string; columns: string[] };
export const googleStatus = (c: string) => call<GoogleStatus>(`${base(c)}/google`);
export const googleOauth = (c: string, code: string, redirectUri: string) => call<GoogleStatus>(`${base(c)}/google/oauth`, { code, redirectUri });
export const googleDisconnect = (c: string) => call<GoogleStatus>(`${base(c)}/google/disconnect`, {});
export const googleSheet = (c: string, url: string, tab?: string) => call<SheetInfo>(`${base(c)}/google/sheet`, { url, tab });
export const googleCreateSheet = (c: string, title: string, columns: string[]) => call<SheetInfo & { url: string }>(`${base(c)}/google/create-sheet`, { title, columns });
export const googleToken = (c: string) => call<{ token: string }>(`${base(c)}/google/token`).then((r) => r.token);

export type AiSettings = { provider: '' | 'anthropic' | 'openai' | 'gemini'; model: string; hasKey: boolean; system: string; knowledge: string; fallback: string; maxPerDay: number; defaults: Record<string, string> };
export const aiGet = (c: string) => call<AiSettings>(`${base(c)}/botai`);
export const aiSave = (c: string, body: Partial<Omit<AiSettings, 'hasKey' | 'defaults'>> & { key?: string; clearKey?: boolean }) => call<AiSettings>(`${base(c)}/botai`, body);
export const aiTest = (c: string, question: string) => call<{ ok: boolean; reply: string }>(`${base(c)}/botai/test`, { question });

export const testStep = (c: string, action: unknown, sample?: Record<string, string>, confirmWrite?: boolean) => call<{ ok: boolean; status?: number; response?: string; raw?: string; found?: boolean; saved?: Record<string, string> | null; error?: string; received?: boolean; app?: string }>(`${base(c)}/bots/test-step`, { action, sample, confirmWrite });


// ---------- Meta catalogue, carousel templates, captured webhook events ----------
export type CatalogInfo = { connected: { id: string; visible: boolean; cart: boolean } | null; available: { id: string; name: string; count?: number; business?: string }[]; note?: string; login?: { limited?: boolean; connected: boolean; user?: string; appId?: string; configId?: string; error?: string } };
export const getCatalog = (c: string) => call<CatalogInfo>(`${base(c)}/catalog`);
export const catalogOauth = (c: string, code: string, redirectUri: string) => call<{ ok: boolean; user?: string }>(`${base(c)}/catalog/oauth`, { code, redirectUri });
export const catalogLogout = (c: string) => call<{ ok: boolean }>(`${base(c)}/catalog/disconnect`, {});
export const connectCatalog = (c: string, catalogId: string, visible = true, cart = true) => call<{ ok: boolean; manual?: boolean }>(`${base(c)}/catalog/connect`, { catalogId, visible, cart });
export type CatalogProduct = { id: string; name: string; price?: string; image?: string; availability?: string };
export const catalogProducts = (c: string, catalogId: string) => call<{ products: CatalogProduct[] }>(`${base(c)}/catalog/products?catalogId=${encodeURIComponent(catalogId)}`);
export type CarouselDraftCard = { mediaUrl: string; format: 'IMAGE' | 'VIDEO'; body: string; bodySamples?: string[]; buttons: { type: 'URL' | 'QUICK_REPLY' | 'PHONE_NUMBER'; text: string; url?: string; example?: string; phone?: string }[] };
export const createCarouselTemplate = (c: string, d: { name: string; language: string; body: string; bodySamples?: string[]; cards: CarouselDraftCard[] }) => call<{ ok: boolean; id?: string; status?: string; name?: string }>(`${base(c)}/templates/carousel`, d);
export type MetaCarouselTemplate = { id: string; name: string; language: string; status: string; components: unknown[] };
export const listCarouselTemplates = (c: string) => call<{ templates: MetaCarouselTemplate[] }>(`${base(c)}/templates/carousel`);
export const hookLast = (c: string, botId: string, secret: string) => call<{ last: { at: number; number: string; name: string; fields: Record<string, string> } | null }>(`${base(c)}/bots/${botId}/hook-last?secret=${encodeURIComponent(secret)}`);

export type RazorpayState = { connected: boolean; keyId?: string; mode?: 'test' | 'live' };
export type CalendlyState = { connected: boolean; name?: string; email?: string; eventTypes?: { uri: string; name: string; duration: number | null }[]; bookingUpdates?: boolean; note?: string; problem?: string };
export const calendlyGet = (c: string) => call<CalendlyState>(`${base(c)}/calendly`);
export const calendlySave = (c: string, body: { token?: string; disconnect?: boolean; refresh?: boolean }) => call<CalendlyState>(`${base(c)}/calendly`, body);
export const razorpayGet = (c: string) => call<RazorpayState>(`${base(c)}/razorpay`);
export const razorpaySave = (c: string, body: { keyId?: string; keySecret?: string; disconnect?: boolean }) => call<RazorpayState>(`${base(c)}/razorpay`, body);

// ---------- lists: small tables a bot hands out from, looks up in or adds to ----------
export type BotListInfo = { name: string; cols: string[]; count: number; unused: number; at: number };
export type BotListRow = Record<string, string> & { _usedBy?: string; _usedAt?: string };
export const listKeys = { all: (c: string | null) => ['botlists', c] as const, one: (c: string | null, n: string) => ['botlists', c, n] as const };
export const listLists = (c: string) => call<{ lists: BotListInfo[] }>(`${base(c)}/botlists`).then((r) => r.lists);
export const getList = (c: string, name: string) => call<{ list: BotListInfo & { rows: BotListRow[] } }>(`${base(c)}/botlists/${encodeURIComponent(name)}`).then((r) => r.list);
export const saveList = (c: string, name: string, cols: string[], rows: BotListRow[]) => call<{ list: BotListInfo }>(`${base(c)}/botlists/${encodeURIComponent(name)}`, { cols, rows }).then((r) => r.list);
export const removeList = (c: string, name: string) => call(`${base(c)}/botlists/${encodeURIComponent(name)}/remove`, {});
export const listSlug = (x: string) => x.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);

// ---------- your own templates: save a bot once, start new bots from it (shared across the owner's numbers) ----------
export type BotTemplateInfo = { id: string; name: string; blurb: string; emoji: string; createdAt: number; steps: number };
export const tplKeys = { all: (c: string | null) => ['bot-templates', c] as const };
export const saveAsTemplate = (c: string, id: string, t: { name: string; blurb?: string; emoji?: string }) => call<{ template: BotTemplateInfo }>(`${base(c)}/bots/${id}/template`, t).then((r) => r.template);
export const listTemplates = (c: string) => call<{ templates: BotTemplateInfo[] }>(`${base(c)}/bot-templates`).then((r) => r.templates);
export const getTemplate = (c: string, tid: string) => call<{ template: { id: string; name: string; blurb: string; emoji: string }; draft: Flow; triggers: Triggers }>(`${base(c)}/bot-templates/${tid}`);
export const removeTemplate = (c: string, tid: string) => call(`${base(c)}/bot-templates/${tid}/remove`, {});

// ---------- email (the channel's own SMTP) ----------
export type BotMail = { host: string; port: number; user: string; fromName: string; fromEmail: string; replyTo: string; hasPassword: boolean; ready: boolean; shared: boolean };
export const getBotMail = (c: string) => call<{ mail: BotMail }>(`${base(c)}/botmail`).then((r) => r.mail);
export const saveBotMail = (c: string, m: { host: string; port: number; user: string; pass?: string; fromName: string; fromEmail: string; replyTo: string } | { clear: true }) => call<{ mail?: BotMail }>(`${base(c)}/botmail`, m);
export const testBotMail = (c: string, to: string) => call<{ ok: boolean }>(`${base(c)}/botmail/test`, { to });

// ---------- usage numbers ----------
export type BotUsageRow = { id: string; name: string; runs: number; sent: number; finished: number; goals: number; conversion: number; daily: { day: string; runs: number; sent: number; finished: number; goals: number }[] };
export type BotUsage = { days: number; since: number; total: { runs: number; sent: number; finished: number; goals: number }; emailsToday: number; bots: BotUsageRow[] };
export const getBotUsage = (c: string, days = 30) => call<BotUsage>(`${base(c)}/bots/usage?days=${days}`);

// ---------- make or change a bot from a plain-language description ----------
export type GenChanges = { summary: string; added: { id: string; label: string }[]; removed: { id: string; label: string }[]; changed: { id: string; label: string }[] };
/** todo: what the owner still has to fill in or connect; cannot: what the description asked for that bots can't do yet. */
export type GenConnect = { kind: 'google' | 'sheet' | 'pabbly' | 'zapier' | 'make' | 'webhook' | 'email' | 'template' | 'calendly' | 'calendly_event'; step: string; text: string };
export type GenResult = { bot: { name: string; draft: Flow }; summary: string; notes: string[]; warnings: string[]; todo?: string[]; cannot?: string[]; /** One-tap jobs for other apps: which step needs Google, a sheet or a link. */ connect?: GenConnect[]; ready?: boolean; repaired?: boolean; changes?: GenChanges };
/** Thrown by generateBot: `code` is no_ai (no AI key), too_many, ai_failed, ai_bad_answer… with a plain `message`. */
export class GenError extends Error { cannot: string[] = []; constructor(public code: string, message: string) { super(message); } }
export type GenContext = { templates?: { name: string; language?: string; preview?: string }[]; fields?: string[]; tags?: string[]; team?: { userId: string; name: string; email?: string }[];
  /** Pre-picked on the Build-with-AI screen: the exact AI agent and WhatsApp form this bot should use (id or name). */
  useAgent?: string; useForm?: string };
export const generateBot = async (c: string, prompt: string, ctx: GenContext = {}, botId?: string): Promise<GenResult> => {
  if (!env.legacyUrl) throw new GenError('off', 'Bots are not available here.');
  const res = await fetch(`${env.legacyUrl}${base(c)}/bots/generate`, {
    method: 'POST',
    headers: { authorization: `Bearer ${tokenFor(activeAccountId())}`, 'x-client-id': activeClientId(), ...originHeaders(), 'content-type': 'application/json' },
    body: JSON.stringify({ prompt, ...(botId ? { botId } : {}), ...ctx }),
  });
  const data = (await res.json().catch(() => ({}))) as GenResult & { error?: string; message?: string };
  if (!res.ok) throw Object.assign(new GenError(data.error ?? 'failed', data.message || connectorError(res.status, data.error, ERRORS, 'bots')), { cannot: data.cannot ?? [] });
  return data;
};
