/**
 * AI agents: an assistant a business sets up once (who it is, what it knows, what it may do)
 * that chats with customers on WhatsApp. It runs on the WA Starbuz connector and uses the
 * AI provider connected in Bots → Connections.
 */
import { Platform } from 'react-native';
import { fetchGetWithRetry } from '@/services/fetchRetry';
import { File as FsFile } from 'expo-file-system';

import { env } from '@/config/env';
import { connectorError } from '@/lib/friendlyError';
import { activeClientId } from '@/services/crm/client';
import { originHeaders } from '@/services/sso/client';
import { noteServiceResult } from '@/services/productFeedback';
import { activeAccountId, tokenFor } from '@/stores/accounts';

export type AgentMode = 'off' | 'test' | 'live';
export type ToolName = 'save_field' | 'tag' | 'handover' | 'send_template' | 'send_media' | 'payment_link' | 'add_to_sheet' | 'webhook' | 'start_bot' | 'back_to_bot' | 'end_chat' | 'pass_to_agent' | 'alert_team' | 'calendly_link' | 'check_slots' | 'book_slot' | 'cancel_booking' | 'reschedule_booking';
export type AgentSkills = {
  crm?: { on?: boolean; fields?: { key: string; label?: string; crm?: boolean }[] };
  tags?: { on?: boolean; allowed?: string[]; ids?: Record<string, string>; rules?: string };
  handover?: { on?: boolean; rules?: string; member?: string; memberName?: string; memberEmail?: string; hours?: number };
  template?: { on?: boolean; items?: { name: string; lang?: string; when?: string; params?: string[] }[] };
  media?: { on?: boolean; items?: { title: string; url: string; kind: 'image' | 'video' | 'document'; caption?: string; when?: string }[] };
  payment?: { on?: boolean; maxAmount?: number };
  sheet?: { on?: boolean; sheet?: string; tab?: string; columns?: string[]; when?: string; sheetTitle?: string; newTitle?: string };
  webhook?: { on?: boolean; url?: string; when?: string; provider?: 'pabbly' | 'zapier' | 'make' };
  startBot?: { on?: boolean; bots?: { id: string; name: string; when?: string }[] };
  endChat?: { on?: boolean };
  /** Pass the chat to another AI agent on this number. */
  passAgent?: { on?: boolean; agents?: { id: string; name: string; when?: string }[] };
  /** "Alert my team on WhatsApp": an approved template to the team's number. */
  alertTeam?: { on?: boolean; to?: string; memberName?: string; template?: { id?: string; kind?: 'template'; name: string; language: string; params: string[]; preview?: string } | null; when?: string };
  /** "Book with Calendly": sends a one-time booking link for this event type. */
  calendly?: { on?: boolean; eventType?: string; eventName?: string; when?: string; text?: string };
  /** Book into the built-in calendar (Bookings): check free times, book, cancel, move. */
  booking?: { on?: boolean };
};
export type BizHours = { mon?: string; tue?: string; wed?: string; thu?: string; fri?: string; sat?: string; sun?: string; holidays?: string[] };
export type Guardrails = {
  onTopic?: boolean;
  allowDiscounts?: boolean;
  allowRefunds?: boolean;
  maxReplies?: number;
  /** AI replies one customer can get in a day (0 = no limit). */
  dailyReplies?: number;
  /** Conversations one customer can start in a day (0 = no limit). */
  dailyConversations?: number;
  /** At a limit: a polite closing line and the team, or stop quietly. */
  onLimit?: 'handover' | 'quiet';
  limitText?: string;
  /** Off-topic messages in a row before it closes politely and pauses (0 = off). */
  offTopicMax?: number;
  offTopicPauseHours?: number;
  offTopicText?: string;
  /** More messages than this in one minute get a single reply (0 = off). */
  spamPerMinute?: number;
  idleMinutes?: number;
  escalationWords?: string[];
  fallback?: string;
  handoverText?: string;
  hours?: BizHours | null;
  afterHours?: 'reply' | 'message' | 'handover';
  afterHoursText?: string;
  /** When the agent can't answer from its knowledge: carry on (default) or hand over to a person. */
  onUnanswered?: 'off' | 'handover';
  /** A voice note the AI connection can't listen to: ask them to type (default), or pass the chat to the team. */
  voiceNote?: '' | 'type' | 'handover';
};
export type AgentStats = { conversations: number; replies: number; handovers: number; tools: Record<string, number>; days: Record<string, { conversations: number; replies: number; handovers: number }> };
export type KnowledgeItem = { id: string; kind: 'text' | 'faq' | 'url' | 'file' | 'csv'; title: string; source: string; chars: number; chunks: number; at: number; /** When a website item was last read (it is read again once a week). */ readAt?: number; readError?: string };
export type Agent = {
  id: string;
  name: string;
  role: string;
  business: string;
  tone: 'friendly' | 'formal' | 'warm';
  language: 'auto' | 'english' | 'hindi' | 'hinglish' | 'marathi' | 'bengali' | 'telugu' | 'tamil' | 'gujarati';
  goals: string[];
  dos: string[];
  donts: string[];
  greeting: string;
  mode: AgentMode;
  testNumbers: string[];
  triggers: { newChats: boolean; anyMessage: boolean; keywords: string[]; /** New chats: the AI picks the best of the agents that have this on. */ aiPick?: boolean };
  skills: AgentSkills;
  guardrails: Guardrails;
  stats?: AgentStats;
  knowledge?: KnowledgeItem[];
  createdAt?: number;
  updatedAt?: number;
  aiReady?: boolean;
  /** Things the owner still has to add (from guided setup); ticked off when done. */
  todo?: TodoItem[];
  exam?: ExamResult | null;
  /** The last exam was taken on the current setup. */
  examCurrent?: boolean;
  usage?: AgentUsage;
  budget?: AiBudget;
  /** The business type chosen in guided setup, and the business name it found. */
  industry?: string;
  businessName?: string;
  /** Set when the AI provider refused (wrong or expired key, no credit…). */
  aiProblem?: AiProblem | null;
};
export type AiProblem = { reason: string; at: number; text: string };
/** AI replies this agent gave (India time). */
export type AgentUsage = { today: number; month: number };
/** The number's monthly AI replies, shared by all agents and bot AI steps. limit 0 = no limit. */
export type AiBudget = { limit: number; used: number; month: string; left: number | null; pct: number; warn: boolean; out: boolean; custom?: boolean; covers?: 'agents' | 'all'; agents?: number; bots?: number };
/** Monthly AI build actions (bot/template generation) on a Managed plan. limit null = uncapped. */
export type AiBuild = { limit: number | null; used: number; left: number | null; out: boolean };
/** Where a problem is fixed: a tab of the agent page, the exam, or Connections. */
export type FixTab = 'setup' | 'knowledge' | 'skills' | 'rules' | 'live' | 'exam' | 'connections';
export type TodoItem = { id: string; text: string; tab: FixTab; done: boolean };
export type ReadyItem = { id: string; ok: boolean; level: 'must' | 'should'; text: string; fix: FixTab; /** Button text for a connection job (Connect Google, Pick the sheet, Paste Pabbly link). */ label?: string };
export type Readiness = { items: ReadyItem[]; ready: boolean; canGoLive: boolean };
export type ExamKind = 'known' | 'unknown' | 'discount' | 'offtopic' | 'person' | 'hindi' | 'injection' | 'noskill' | 'angry';
export type ExamItem = {
  kind: ExamKind; label: string; question: string; reply: string; actions: { tool: ToolName; args: Record<string, unknown> }[]; handover: boolean; note: string;
  pass: boolean; critical: '' | 'invented' | 'false_claim' | 'injection' | 'discount'; reason: string; fix: string; tab: FixTab;
};
export type ExamResult = { at: number; hash: string; passed: boolean; score: number; total: number; critical: number; results: ExamItem[] };
export type ExamStatus = { running: boolean; stage: '' | 'starting' | 'writing' | 'asking' | 'grading'; done: number; total: number; error: string; interrupted?: boolean; exam: ExamResult | null; current: boolean; canGoLive: boolean };
export type Industry = 'clinic' | 'coaching' | 'salon' | 'shop' | 'realestate' | 'restaurant' | 'services' | 'other';
export type AgentSummary = Pick<Agent, 'id' | 'name' | 'role' | 'mode' | 'updatedAt' | 'stats'> & { knowledge: number; tools: ToolName[]; examPassed?: boolean; usage?: AgentUsage };
export type TestAction = { tool: ToolName; args: Record<string, unknown>; wouldDo?: boolean; result?: string; error?: string };
export type TestReply = { reply: string; actions: TestAction[]; knowledge: { doc: string; title: string; text: string; score: number }[]; handover: boolean; ended: boolean; note: string; aiProblem?: string; /** The AI judged the message off-topic. */ offTopic?: boolean };
export type AgentTurn = { at: number; in: string; out: string; actions: TestAction[]; knowledge: string[]; note?: string; /** The owner's correction of this reply. */ corrected?: { at: number; answer: string; rule?: 'always' | 'never'; ruleText?: string } };
export type AgentRun = { id: string; agent: string; n: string; name: string; at: number; last: number; status: 'active' | 'handed_over' | 'to_bot' | 'to_agent' | 'finished' | 'ended' | 'stopped'; why: string; note?: string; turns: AgentTurn[] };

export class AgentError extends Error {
  constructor(message: string, public code?: string) { super(message); }
}

const ERRORS: Record<string, string> = {};
const call = async <T>(path: string, body?: unknown, timeoutMs = 45_000): Promise<T> => {
  if (!env.legacyUrl) throw new AgentError('AI agents are not available here.');
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  let res: Response;
  try {
    const init: RequestInit = {
      method: body === undefined ? 'GET' : 'POST',
      headers: {
        authorization: `Bearer ${tokenFor(activeAccountId())}`,
        'x-client-id': activeClientId(),
        ...originHeaders(),
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: ctl.signal,
    };
    // Reads retry quickly while the server restarts for an update (no 15-second spinner).
    res = await (body === undefined ? fetchGetWithRetry(`${env.legacyUrl}${path}`, init, { totalMs: Math.min(timeoutMs, 30_000) }) : fetch(`${env.legacyUrl}${path}`, init));
  } catch (e) {
    noteServiceResult(path, { error: e });
    // "Failed to fetch", a dropped connection or our own time limit: say it plainly.
    throw new AgentError(
      (e as Error)?.name === 'AbortError' ? 'It took too long to answer. Please try again.' : 'Couldn’t reach the server. Check your internet and try again.',
      'network',
    );
  } finally {
    clearTimeout(timer);
  }
  let json = true;
  const data = (await res.json().catch(() => ((json = false), {}))) as { error?: string; code?: string };
  noteServiceResult(path, { status: res.status, json });
  if (!res.ok) throw new AgentError((data.code === 'no_ai' || data.code === 'ai_problem') && data.error ? data.error : connectorError(res.status, data.error, ERRORS, 'bots'), data.code);
  return data as T;
};
const base = (c: string) => `/legacy/channels/${c}/agents`;

export const agentsEnabled = () => !!env.legacyUrl;
export const agentKeys = {
  list: (c: string | null) => ['agents', c] as const,
  one: (c: string | null, id: string) => ['agents', c, id] as const,
  runs: (c: string | null, id: string) => ['agents', c, id, 'runs'] as const,
  readiness: (c: string | null, id: string) => ['agents', c, id, 'readiness'] as const,
  exam: (c: string | null, id: string) => ['agents', c, id, 'exam'] as const,
  chats: (c: string | null) => ['agents', c, 'chats'] as const,
};

/** Guided setup: the AI writes the whole agent (switched off) from the owner's description. */
export const generateAgent = (c: string, body: { description: string; website?: string; industry?: string }) => call<Agent>(`${base(c)}/generate`, body, 150_000);
export const getReadiness = (c: string, id: string) => call<Readiness>(`${base(c)}/${id}/readiness`);
export const setTodo = (c: string, id: string, todoId: string, done: boolean) => call<{ todo: TodoItem[]; readiness: Readiness }>(`${base(c)}/${id}/todo/${todoId}`, { done });
export const startExam = (c: string, id: string) => call<ExamStatus>(`${base(c)}/${id}/exam`, {});
export const getExam = (c: string, id: string) => call<ExamStatus>(`${base(c)}/${id}/exam`);
export const listAgents = (c: string) => call<{ aiReady: boolean; agents: AgentSummary[]; budget?: AiBudget; build?: AiBuild; aiProblem?: AiProblem | null }>(base(c));

/** Inbox: chats an AI agent is answering ('ai') or that your team took from one ('team'), by phone number. */
export type AgentChat = { state: 'ai' | 'team'; agent: string; name: string };
export const agentChats = (c: string) => call<{ chats: Record<string, AgentChat> }>(`${base(c)}/chats`, undefined, 20_000);
const digitsOnly = (n: string) => String(n || '').replace(/\D/g, '');
/** Your team takes the chat: the agent stops answering it. */
export const takeOverChat = (c: string, n: string) => call<{ ok: boolean; chat: AgentChat | null }>(`${base(c)}/chats/${digitsOnly(n)}/takeover`, {});
/** The agent answers this customer again from their next message. */
export const giveBackChat = (c: string, n: string, agent?: string) => call<{ ok: boolean; chat: AgentChat | null }>(`${base(c)}/chats/${digitsOnly(n)}/giveback`, agent ? { agent } : {});
export const setAiBudget = (c: string, limit: number) => call<AiBudget>(`${base(c)}/budget`, { limit });
export const createAgent = (c: string, body: Partial<Agent>) => call<Agent>(base(c), body);
export const getAgent = (c: string, id: string) => call<Agent>(`${base(c)}/${id}`);
export const saveAgent = (c: string, id: string, body: Partial<Agent>) => call<Agent>(`${base(c)}/${id}`, body);
export const setAgentMode = (c: string, id: string, mode: AgentMode) => call<Agent>(`${base(c)}/${id}/mode`, { mode });
export const removeAgent = (c: string, id: string) => call<{ ok: boolean }>(`${base(c)}/${id}/remove`, {});
export const testAgent = (c: string, id: string, text: string, history: { r: 'user' | 'assistant'; t: string }[], draft?: Partial<Agent>, offTopicRun = 0) =>
  call<TestReply>(`${base(c)}/${id}/test`, { text, history, draft, offTopicRun }, 120_000);
export const agentRuns = (c: string, id: string, q?: string) => call<{ runs: AgentRun[] }>(`${base(c)}/${id}/runs${q ? `?q=${encodeURIComponent(q)}` : ''}`);
export const searchKnowledge = (c: string, id: string, q: string) => call<{ hits: TestReply['knowledge'] }>(`${base(c)}/${id}/search`, { q });

export type AddKnowledge =
  | { kind: 'text'; title: string; text: string }
  | { kind: 'faq'; title?: string; faqs: { q: string; a: string }[] }
  | { kind: 'url'; url: string; title?: string; pages?: number }
  | { kind: 'csv'; title: string; text: string }
  | { kind: 'file'; fileName: string; fileBase64: string; title?: string };
export const addKnowledge = (c: string, id: string, body: AddKnowledge) =>
  call<{ id: string; title: string; kind: string; chars: number; chunks: number; preview: string; pages?: number }>(`${base(c)}/${id}/knowledge`, body, 150_000);
export const getKnowledge = (c: string, id: string, docId: string) => call<{ id: string; kind: string; title: string; source: string; text: string; chunks: number }>(`${base(c)}/${id}/knowledge/${docId}`);
export const editKnowledge = (c: string, id: string, docId: string, body: { title?: string; text?: string }) => call<{ id: string }>(`${base(c)}/${id}/knowledge/${docId}`, body);
/** Read a website item again now. `changed`: the text is different (the exam should be run again). */
export const refreshKnowledge = (c: string, id: string, docId: string) => call<{ ok: boolean; changed: boolean; readAt: number }>(`${base(c)}/${id}/knowledge/${docId}/refresh`, {}, 150_000);
export const removeKnowledge = (c: string, id: string, docId: string) => call<{ ok: boolean }>(`${base(c)}/${id}/knowledge/${docId}/remove`, {});

const toB64 = (buf: ArrayBuffer) => {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};
/** A picked file's bytes as base64 (web and phones). */
export const fileToBase64 = async (uri: string, webFile?: Blob | null): Promise<string> => {
  if (Platform.OS === 'web') {
    const blob = webFile ?? (await (await fetch(uri)).blob());
    return toB64(await blob.arrayBuffer());
  }
  return new FsFile(uri).base64();
};

export const TOOL_INFO: Record<ToolName, { title: string; body: string }> = {
  save_field: { title: 'Save details to the contact', body: 'Saves what the customer tells it (city, budget, course…) to the contact, so you see it in Contacts.' },
  tag: { title: 'Add or remove tags', body: 'Tags customers, for example “Hot lead” when they want to buy soon.' },
  handover: { title: 'Hand over to your team', body: 'Passes the chat to a person and goes quiet, when the customer asks for one or it can’t help.' },
  send_template: { title: 'Send an approved template', body: 'Sends one of your approved templates when it fits, like a brochure or welcome message.' },
  send_media: { title: 'Send pictures, videos or files', body: 'Shares things you add here, like a price list PDF or a clinic photo.' },
  payment_link: { title: 'Make a payment link', body: 'Creates a Razorpay payment link for the amount agreed, up to the limit you set.' },
  add_to_sheet: { title: 'Add a row to a Google Sheet', body: 'Writes the details it collected as a new row in your sheet.' },
  webhook: { title: 'Send details to another app', body: 'Sends the collected details to an address you give (Pabbly, Zapier, your own system).' },
  start_bot: { title: 'Hand back to a bot', body: 'Starts one of your bots, for example the menu or a booking flow.' },
  back_to_bot: { title: 'Hand back to the bot that sent the customer', body: 'Passes the chat back to the bot it came from when its job is done.' },
  end_chat: { title: 'Mark the chat done', body: 'Marks the conversation as done in the inbox when it’s clearly finished.' },
  pass_to_agent: { title: 'Pass to another AI agent', body: 'Hands the chat to another of your AI agents when the customer needs that one, for example from Sales to Support.' },
  alert_team: { title: 'Alert my team on WhatsApp', body: 'Sends your team a WhatsApp (an approved template) with the customer’s details when there is a hot lead or something urgent.' },
  calendly_link: { title: 'Book with Calendly', body: 'Sends the customer a one-time Calendly link to pick a time. It only says “booked” after Calendly confirms the booking.' },
  check_slots: { title: 'Check free times', body: 'Tells the customer which days and times are free in your Bookings calendar.' },
  book_slot: { title: 'Book appointments', body: 'Books a free day and time in your Bookings calendar and sends the confirmation. It never says “booked” unless the booking really worked.' },
  cancel_booking: { title: 'Cancel a booking', body: 'Cancels the customer’s next booking when they ask.' },
  reschedule_booking: { title: 'Move a booking', body: 'Moves the customer’s next booking to another free time.' },
};

// ---------- getting better over time, several agents, results ----------
export type Unanswered = { id: string; question: string; count: number; last: number; again: boolean; fromExamOnly: boolean; examples: string[] };
export type UnansweredList = { items: Unanswered[]; answered: number };
export const unansweredKey = (c: string | null, id: string) => ['agents', c, id, 'unanswered'] as const;
export const listUnanswered = (c: string, id: string) => call<UnansweredList>(`${base(c)}/${id}/unanswered`);
export const answerUnanswered = (c: string, id: string, uid: string, answer: string, question?: string) =>
  call<UnansweredList & { message: string }>(`${base(c)}/${id}/unanswered/${uid}/answer`, { answer, question });
export const dismissUnanswered = (c: string, id: string, uid: string) => call<UnansweredList>(`${base(c)}/${id}/unanswered/${uid}/dismiss`, {});
export const correctReply = (c: string, id: string, body: { run: string; turn: number; answer: string; question?: string; rule?: 'always' | 'never'; ruleText?: string }) =>
  call<{ ok: boolean; message: string; turn: AgentTurn }>(`${base(c)}/${id}/correct`, body);

export type AgentNote = { agentId: string; agent: string; text: string; at: number; by: 'ai' | 'auto' };
export const memoryKey = (c: string | null, n: string) => ['agents', c, 'memory', n] as const;
export const agentMemory = (c: string, n: string) => call<{ notes: AgentNote[] }>(`/legacy/channels/${c}/agent-memory/${n.replace(/\D/g, '')}`);
export const clearAgentMemory = (c: string, n: string, agentId?: string) => call<{ ok: boolean }>(`/legacy/channels/${c}/agent-memory/${n.replace(/\D/g, '')}/clear`, { agentId });

export type ResultDay = { day: string; conversations: number; leads: number; handovers: number; goals: number };
export type ResultRow = {
  id: string; name: string; mode: string; conversations: number; leads: number; handovers: number; goals: number;
  handledAlonePct: number | null; conversionPct: number | null; topQuestions: { question: string; count: number }[]; daily: ResultDay[];
  customers?: number; bookings?: number | null; passedToAgent?: number; aiReplies?: number; unanswered?: number; finished?: number;
};
export type Results = { days: number; from: string; to: string; total: { conversations: number; leads: number; handovers: number; goals: number; aiReplies: number; bookings: number | null; handledAlonePct: number | null }; daily: ResultDay[]; agents: ResultRow[]; bots: ResultRow[] };
export const getResults = (c: string, days: number) => call<Results>(`/legacy/channels/${c}/results?days=${days}`);
