/**
 * The Triggers and Actions columns of the Bot Studio: everything DoubleTick,
 * the WA Starbuz builder and uChat offer, in one list. Items marked `soon`
 * are shown locked until the engine can run them.
 */
import {
  AlarmClock, AtSign, BellRing, Bot, Brain, CalendarClock, CalendarDays, CircleSlash, Clock, Columns3, CornerDownRight, FileSpreadsheet, FileText,
  GitBranch, GitFork, Hand, Hash, Headphones, Hourglass, Image as ImageIcon, Link2, List, ListChecks, LogOut, Megaphone, MessageCircle,
  MessageSquare, MessageSquarePlus, MessageSquareX, Mic, MousePointerClick, PhoneCall, PhoneIncoming, PhoneMissed, Save, Send, ShoppingBag,
  Sparkles, Sun, Tag, TagsIcon, Timer, Trash2, UserCheck, UserPlus, Video, Webhook, XCircle, Zap, type LucideIcon,
} from 'lucide-react-native';

import { newStep, uid } from '@/lib/botFlow';
import type { Flow, Step, Trigger, TriggerKind } from '@/services/bots';

export type TriggerDef = { kind: TriggerKind; label: string; hint: string; Icon: LucideIcon; color: string; soon?: boolean; from: string };
export type TriggerGroup = { title: string; items: TriggerDef[] };

const G = '#059669', B = '#0050C8', P = '#7C3AED', O = '#D97706', T = '#0D9488', R = '#DB2777', S = '#475569';

export const TRIGGER_GROUPS: TriggerGroup[] = [
  {
    title: 'Messages',
    items: [
      { kind: 'keyword', label: 'Keyword', hint: 'A message matches words you choose', Icon: Hash, color: G, from: 'DoubleTick · WA Starbuz · uChat' },
      { kind: 'any', label: 'Any message', hint: 'Every message that isn’t an answer to a bot', Icon: MessageCircle, color: G, from: 'DoubleTick · WA Starbuz' },
      { kind: 'no_match', label: 'No keyword matched', hint: 'Default reply when nothing else matched', Icon: MessageSquareX, color: G, from: 'DoubleTick · uChat' },
      { kind: 'first_daily', label: 'First message of the day', hint: 'The contact’s first message each day', Icon: Sun, color: G, from: 'DoubleTick' },
      { kind: 'new_contact', label: 'New contact', hint: 'Someone writes for the first time', Icon: UserPlus, color: G, from: 'DoubleTick · uChat' },
      { kind: 'optout', label: 'Opt-out (STOP)', hint: 'The contact sends STOP or unsubscribe', Icon: LogOut, color: G, from: 'uChat' },
    ],
  },
  {
    title: 'Ads & broadcasts',
    items: [
      { kind: 'ctwa', label: 'Click-to-WhatsApp ad', hint: 'Someone writes from a Facebook/Instagram ad', Icon: Megaphone, color: B, from: 'DoubleTick · WA Starbuz · uChat' },
      { kind: 'template_button', label: 'Broadcast button tapped', hint: 'A quick-reply button on a template', Icon: MousePointerClick, color: B, from: 'uChat · DoubleTick' },
      { kind: 'template_delivered', label: 'Template delivered', hint: 'A broadcast reached the contact', Icon: Send, color: B, soon: true, from: 'DoubleTick' },
    ],
  },
  {
    title: 'Apps & data',
    items: [
      { kind: 'webhook', label: 'Inbound webhook', hint: 'Another app (Pabbly, a form) starts the bot', Icon: Webhook, color: P, from: 'DoubleTick · WA Starbuz' },
      { kind: 'sheet_row', label: 'New Google Sheet row', hint: 'A row is added to a sheet', Icon: FileSpreadsheet, color: P, soon: true, from: 'DoubleTick' },
      { kind: 'order', label: 'New order or payment', hint: 'Shop order, payment done or failed', Icon: ShoppingBag, color: P, soon: true, from: 'WA Starbuz · uChat' },
    ],
  },
  {
    title: 'Contact & chat',
    items: [
      { kind: 'tag_added', label: 'Tag added', hint: 'A tag is put on the contact', Icon: Tag, color: O, soon: true, from: 'uChat' },
      { kind: 'tag_removed', label: 'Tag removed', hint: 'A tag is taken off', Icon: TagsIcon, color: O, soon: true, from: 'uChat' },
      { kind: 'field_changed', label: 'Field changed', hint: 'A contact field gets a new value', Icon: ListChecks, color: O, soon: true, from: 'DoubleTick · uChat' },
      { kind: 'agent_assigned', label: 'Chat assigned', hint: 'The chat is given to an agent', Icon: UserCheck, color: O, soon: true, from: 'DoubleTick · uChat' },
      { kind: 'chat_opened', label: 'Chat opened', hint: 'A conversation is opened', Icon: MessageSquarePlus, color: O, soon: true, from: 'DoubleTick · uChat' },
      { kind: 'chat_closed', label: 'Chat closed', hint: 'A conversation is marked done', Icon: XCircle, color: O, soon: true, from: 'DoubleTick · uChat' },
    ],
  },
  {
    title: 'Schedule & calls',
    items: [
      { kind: 'date_based', label: 'Date or time', hint: 'Before an appointment, on a birthday…', Icon: CalendarClock, color: T, soon: true, from: 'uChat' },
      { kind: 'sla', label: 'No reply from the team', hint: 'A chat waits too long for an agent', Icon: AlarmClock, color: T, soon: true, from: 'DoubleTick' },
      { kind: 'missed_call', label: 'Missed call', hint: 'Someone gives a missed call', Icon: PhoneMissed, color: T, soon: true, from: 'WA Starbuz' },
      { kind: 'incoming_call', label: 'Incoming WhatsApp call', hint: 'A call to the WhatsApp number', Icon: PhoneIncoming, color: T, soon: true, from: 'DoubleTick' },
    ],
  },
];
export const TRIGGER_DEF: Record<string, TriggerDef> = Object.fromEntries(TRIGGER_GROUPS.flatMap((g) => g.items).map((t) => [t.kind, t]));

const hex = (n: number) => Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join('');
export function newTrigger(kind: TriggerKind): Trigger {
  const base: Trigger = { id: uid('t'), kind, next: null };
  if (kind === 'keyword') return { ...base, match: 'is', words: [] };
  if (kind === 'no_match') return { ...base, every: 60 };
  if (kind === 'ctwa') return { ...base, adIds: [] };
  if (kind === 'template_button') return { ...base, buttons: [] };
  if (kind === 'webhook') return { ...base, secret: hex(24) };
  return base;
}

// ---------- actions ----------
export type ActionDef = { key: string; label: string; hint: string; Icon: LucideIcon; color: string; soon?: boolean; from: string; make?: (f: Flow) => Step };
export type ActionGroup = { title: string; items: ActionDef[] };

const msg = (f: Flow, item: Record<string, unknown>, name?: string): Step => {
  const s = newStep('message', f) as Extract<Step, { type: 'message' }>;
  return { ...s, ...(name ? { name } : {}), items: [{ id: uid('i'), ...item } as never] };
};
const ask = (f: Flow, kind: string, text: string, saveTo: string, name: string): Step => ({ ...(newStep('question', f) as object), name, kind, text, saveTo } as Step);
const act = (f: Flow, item: Record<string, unknown>, name: string): Step => ({ ...(newStep('action', f) as object), name, items: [{ id: uid('a'), ...item }] } as Step);

export const ACTION_GROUPS: ActionGroup[] = [
  {
    title: 'Messages',
    items: [
      { key: 'text', label: 'Text & buttons', hint: 'A message with up to 10 buttons', Icon: MessageSquare, color: B, from: 'all', make: (f) => newStep('message', f) },
      { key: 'list', label: 'List message', hint: 'A menu of up to 10 options', Icon: List, color: B, from: 'all', make: (f) => msg(f, { kind: 'list', text: '', button: 'View options', rows: [{ id: uid('c'), title: '', next: null }] }, 'List') },
      { key: 'image', label: 'Image', hint: 'A picture with a caption', Icon: ImageIcon, color: B, from: 'all', make: (f) => msg(f, { kind: 'media', media: 'image', url: '' }, 'Image') },
      { key: 'video', label: 'Video', hint: 'A video with a caption', Icon: Video, color: B, from: 'all', make: (f) => msg(f, { kind: 'media', media: 'video', url: '' }, 'Video') },
      { key: 'file', label: 'File / PDF', hint: 'A document such as a brochure', Icon: FileText, color: B, from: 'all', make: (f) => msg(f, { kind: 'media', media: 'document', url: '' }, 'File') },
      { key: 'audio', label: 'Audio', hint: 'A voice note or audio file', Icon: Mic, color: B, from: 'uChat', make: (f) => msg(f, { kind: 'media', media: 'audio', url: '' }, 'Audio') },
      { key: 'cta', label: 'Link button', hint: 'A button that opens a website', Icon: Link2, color: B, from: 'DoubleTick · uChat', make: (f) => msg(f, { kind: 'cta', text: '', title: '', url: '' }, 'Link') },
      { key: 'template', label: 'Send template', hint: 'An approved template, works after 24 h', Icon: Send, color: B, from: 'all', make: (f) => msg(f, { kind: 'template', name: '', language: 'en', params: [] }, 'Template') },
      { key: 'catalog', label: 'Catalogue / product', hint: 'Products from your WhatsApp catalogue', Icon: ShoppingBag, color: B, soon: true, from: 'DoubleTick · uChat' },
    ],
  },
  {
    title: 'Ask',
    items: [
      { key: 'ask_text', label: 'Ask a question', hint: 'Any text answer, saved to a field', Icon: MessageCircle, color: P, from: 'all', make: (f) => ask(f, 'text', '', '', 'Question') },
      { key: 'ask_choice', label: 'Ask with choices', hint: 'Buttons or a list to pick from', Icon: ListChecks, color: P, from: 'all', make: (f) => ({ ...ask(f, 'choice', '', '', 'Choice'), choices: [{ id: uid('c'), title: '', next: null }, { id: uid('c'), title: '', next: null }] } as Step) },
      { key: 'ask_email', label: 'Ask for email', hint: 'Checks it is a real email', Icon: AtSign, color: P, from: 'uChat · WA Starbuz', make: (f) => ask(f, 'email', 'What’s your email address?', 'email', 'Email') },
      { key: 'ask_phone', label: 'Ask for phone', hint: 'Checks it is a phone number', Icon: PhoneCall, color: P, from: 'uChat · WA Starbuz', make: (f) => ask(f, 'phone', 'Which number can we call you on?', 'phone', 'Phone') },
      { key: 'ask_number', label: 'Ask for a number', hint: 'Age, budget, quantity…', Icon: Hash, color: P, from: 'uChat', make: (f) => ask(f, 'number', '', '', 'Number') },
      { key: 'ask_date', label: 'Ask for a date', hint: 'Birthday, preferred date…', Icon: CalendarDays, color: P, from: 'uChat', make: (f) => ask(f, 'date', '', 'date', 'Date') },
    ],
  },
  {
    title: 'Logic & flow',
    items: [
      { key: 'condition', label: 'Condition', hint: 'Go different ways by what you know', Icon: GitBranch, color: T, from: 'all', make: (f) => newStep('condition', f) },
      {
        key: 'hours', label: 'Working hours', hint: 'Open (Mon–Sat 10–7) or closed', Icon: Clock, color: T, from: 'DoubleTick',
        make: (f) => ({ ...(newStep('condition', f) as object), name: 'Working hours', groups: [{ id: uid('g'), match: 'all', conds: [{ field: 'time.hour', op: 'between', value: '10-19' }, { field: 'time.weekday', op: 'is_not', value: 'sun' }], next: null }], otherwise: null } as Step),
      },
      { key: 'split', label: 'A/B split', hint: 'Send people down random paths', Icon: GitFork, color: T, from: 'uChat', make: (f) => newStep('split', f) },
      { key: 'delay', label: 'Wait', hint: 'Pause for minutes or hours', Icon: Hourglass, color: T, from: 'all', make: (f) => newStep('delay', f) },
      { key: 'goto', label: 'Go to step', hint: 'Jump to another step', Icon: CornerDownRight, color: T, from: 'WA Starbuz · uChat', make: (f) => newStep('goto', f) },
      { key: 'wait_till', label: 'Wait until a date', hint: 'Continue on a date or a saved date', Icon: Timer, color: T, from: 'DoubleTick', make: (f) => ({ ...(newStep('delay', f) as object), name: 'Wait until', until: { date: '', time: '10:00' } } as Step) },
    ],
  },
  {
    title: 'Contact',
    items: [
      { key: 'set_field', label: 'Save a field', hint: 'Store a value on the contact', Icon: Save, color: O, from: 'all', make: (f) => act(f, { kind: 'set_field', key: '', value: '' }, 'Save field') },
      { key: 'clear_field', label: 'Clear a field', hint: 'Empty a saved value', Icon: Trash2, color: O, from: 'DoubleTick · uChat', make: (f) => act(f, { kind: 'clear_field', key: '' }, 'Clear field') },
      { key: 'human', label: 'Talk to a human', hint: 'Bot goes quiet, your team replies', Icon: Hand, color: O, from: 'all', make: (f) => act(f, { kind: 'human', hours: 12 }, 'Hand over') },
      { key: 'tag', label: 'Add / remove tag', hint: 'Tag the contact in the CRM', Icon: Tag, color: O, from: 'all', make: (f) => act(f, { kind: 'tag', op: 'add', tags: [] }, 'Tag') },
      { key: 'crm_field', label: 'Save to CRM field', hint: 'Write a value to a CRM custom field', Icon: Save, color: O, from: 'DoubleTick · WA Starbuz', make: (f) => act(f, { kind: 'crm_field', key: '', value: '' }, 'CRM field') },
      { key: 'assign', label: 'Assign to agent', hint: 'Give the chat to a teammate', Icon: Headphones, color: O, from: 'all', make: (f) => act(f, { kind: 'assign', member: '' }, 'Assign') },
      { key: 'close', label: 'Close the chat', hint: 'Mark the conversation done', Icon: CircleSlash, color: O, from: 'DoubleTick · uChat', make: (f) => act(f, { kind: 'close' }, 'Close chat') },
      { key: 'optout', label: 'Opt out', hint: 'Stop broadcasts to this contact', Icon: LogOut, color: O, from: 'DoubleTick · uChat', make: (f) => act(f, { kind: 'optout' }, 'Opt out') },
      { key: 'board', label: 'Move on the board', hint: 'Move the lead to a board column', Icon: Columns3, color: O, soon: true, from: 'uChat' },
    ],
  },
  {
    title: 'Data & apps',
    items: [
      { key: 'webhook', label: 'Call a webhook / API', hint: 'Send the data to Pabbly, Zapier, your server', Icon: Webhook, color: R, from: 'all', make: (f) => act(f, { kind: 'webhook', url: '', method: 'POST' }, 'Webhook') },
      { key: 'sheets', label: 'Google Sheets', hint: 'Add or update a row', Icon: FileSpreadsheet, color: R, soon: true, from: 'DoubleTick · uChat' },
    ],
  },
  {
    title: 'AI & team',
    items: [
      { key: 'ai_reply', label: 'AI reply', hint: 'Answers from your own knowledge', Icon: Sparkles, color: S, soon: true, from: 'DoubleTick · uChat' },
      { key: 'ai_router', label: 'AI intent router', hint: 'Understands what they mean', Icon: Brain, color: S, soon: true, from: 'WA Starbuz · uChat' },
      { key: 'notify', label: 'Notify the team', hint: 'WhatsApp alert to team numbers', Icon: BellRing, color: S, from: 'uChat', make: (f) => act(f, { kind: 'notify', to: [], text: 'New lead: {{name}} (+{{number}})' }, 'Alert team') },
      { key: 'ai_agent', label: 'AI agent', hint: 'A full AI conversation with tools', Icon: Bot, color: S, soon: true, from: 'DoubleTick · uChat' },
    ],
  },
];
export const ACTION_ICON_FALLBACK = Zap;
