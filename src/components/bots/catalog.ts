/**
 * The Triggers and Actions columns of the Bot Studio: everything the builder offers, in one list. Items marked `soon`
 * are shown locked until the engine can run them.
 */
import {
  AlarmClock, AtSign, BellRing, CalendarCheck, Bot, Brain, CalendarClock, CalendarDays, CircleSlash, Clock, Columns3, Calculator, Mail, Ticket, Store, Gift, ListPlus, Search as SearchIcon, CornerDownRight, Repeat, FileSpreadsheet, FileText,
  ClipboardList, GitBranch, GitFork, Hand, Hash, Headphones, Hourglass, Image as ImageIcon, Link2, List, ListChecks, LogOut, Megaphone, MessageCircle,
  MessageSquare, MessageSquarePlus, MessageSquareX, MousePointerClick, PhoneCall, PhoneIncoming, PhoneMissed, Save, Send, ShoppingBag,
  Sparkles, Sun, Tag, MapPin, Contact, Paperclip, MoreHorizontal, Type, Database, TagsIcon, Timer, Trash2, UserCheck, UserPlus, Webhook, XCircle, Zap, type LucideIcon,
} from 'lucide-react-native';

import { newStep, uid } from '@/lib/botFlow';
import type { Flow, Step, Trigger, TriggerKind } from '@/services/bots';

const rule = () => ({ id: uid('g'), match: 'all' as const, conds: [{ field: 'var:', op: 'is' as const, value: '' }], next: null });

export type TriggerDef = { kind: TriggerKind; label: string; hint: string; Icon: LucideIcon; color: string; soon?: boolean };
export type TriggerGroup = { title: string; items: TriggerDef[] };

/** Step colours: one quiet family around the brand pine, so categories read apart without shouting. */
const G = '#0B7A5E', B = '#2C6E9E', P = '#6B4FC8', O = '#C2620A', T = '#1B7F8C', R = '#B8437A', S = '#4F625C';

export const TRIGGER_GROUPS: TriggerGroup[] = [
  {
    title: 'Messages',
    items: [
      { kind: 'keyword', label: 'Keyword', hint: 'A message matches words you choose', Icon: Hash, color: G },
      { kind: 'any', label: 'Any message', hint: 'Every message that isn’t an answer to a bot', Icon: MessageCircle, color: G },
      { kind: 'no_match', label: 'No keyword matched', hint: 'Default reply when nothing else matched', Icon: MessageSquareX, color: G },
      { kind: 'first_daily', label: 'First message of the day', hint: 'The contact’s first message each day', Icon: Sun, color: G },
      { kind: 'new_contact', label: 'New contact', hint: 'Someone writes for the first time', Icon: UserPlus, color: G },
      { kind: 'phone_received', label: 'Phone number received', hint: 'They type a phone number in the chat', Icon: PhoneCall, color: G },
      { kind: 'optout', label: 'Opt-out (STOP)', hint: 'The contact sends STOP, unsubscribe, band karo or बंद करो', Icon: LogOut, color: G },
      { kind: 'media_received', label: 'Photo, file or voice note', hint: 'They send a picture, document, voice note or location', Icon: ImageIcon, color: G },
    ],
  },
  {
    title: 'Ads & broadcasts',
    items: [
      { kind: 'ctwa', label: 'Click-to-WhatsApp ad', hint: 'Someone writes from a Facebook/Instagram ad', Icon: Megaphone, color: B },
      { kind: 'template_button', label: 'Broadcast button tapped', hint: 'A quick-reply button on a template', Icon: MousePointerClick, color: B },
      { kind: 'template_delivered', label: 'Template delivered', hint: 'A message reached, was read by, or failed for a contact', Icon: Send, color: B },
    ],
  },
  {
    title: 'Apps & data',
    items: [
      { kind: 'webhook', label: 'Another app sends data', hint: 'Pabbly, a website form or any app starts the bot', Icon: Webhook, color: P },
      { kind: 'sheet_row', label: 'New Google Sheet row', hint: 'Message people as rows are added to a sheet', Icon: FileSpreadsheet, color: P },
      { kind: 'razorpay_received', label: 'Razorpay: payment received', hint: 'A customer pays through Razorpay', Icon: ShoppingBag, color: P },
      { kind: 'razorpay_failed', label: 'Razorpay: payment failed', hint: 'A Razorpay payment did not go through', Icon: XCircle, color: P },
      { kind: 'razorpay_authorized', label: 'Razorpay: payment authorized', hint: 'A payment is authorized but not yet captured', Icon: ShoppingBag, color: P },
      { kind: 'razorpay_link_expired', label: 'Razorpay: link expired or cancelled', hint: 'A payment link ran out or was cancelled unpaid', Icon: XCircle, color: P },
      { kind: 'razorpay_link_partial', label: 'Razorpay: link partly paid', hint: 'Someone paid only part of a payment link', Icon: ShoppingBag, color: P },
      { kind: 'razorpay_dispute', label: 'Razorpay: dispute opened', hint: 'A customer raised a dispute on a payment', Icon: XCircle, color: P },
      { kind: 'form_submit', label: 'WhatsApp form submitted', hint: 'Someone finishes one of your WhatsApp forms', Icon: ClipboardList, color: P },
      { kind: 'pabbly', label: 'Pabbly Connect: new event', hint: 'A Pabbly workflow sends data to start the bot', Icon: Webhook, color: P },
      { kind: 'payment_received', label: 'Payment received', hint: 'Razorpay, Pabbly or your server reports a paid order', Icon: ShoppingBag, color: P },
      { kind: 'payment_failed', label: 'Payment failed', hint: 'A payment did not go through', Icon: XCircle, color: P },
      { kind: 'order', label: 'New order or payment', hint: 'Your shop sends new, paid, shipped or cancelled orders', Icon: ShoppingBag, color: P },
    ],
  },
  {
    title: 'Contact & chat',
    items: [
      { kind: 'tag_added', label: 'Tag added', hint: 'A tag is put on the contact', Icon: Tag, color: O },
      { kind: 'tag_removed', label: 'Tag removed', hint: 'A tag is taken off', Icon: TagsIcon, color: O },
      { kind: 'field_changed', label: 'Field changed', hint: 'A contact field gets a new value', Icon: ListChecks, color: O },
      { kind: 'agent_assigned', label: 'Chat assigned', hint: 'The chat is given to an agent', Icon: UserCheck, color: O },
      { kind: 'chat_opened', label: 'Chat opened', hint: 'A conversation is opened', Icon: MessageSquarePlus, color: O },
      { kind: 'chat_closed', label: 'Chat closed', hint: 'A conversation is marked done', Icon: XCircle, color: O },
    ],
  },
  {
    title: 'Schedule & calls',
    items: [
      { kind: 'schedule', label: 'Schedule', hint: 'Start the bot at a set time, every day, week or month', Icon: Clock, color: T },
      { kind: 'date_based', label: 'Date or time', hint: 'Before an appointment, on a birthday…', Icon: CalendarClock, color: T },
      { kind: 'sla', label: 'No reply from the team', hint: 'A customer waits too long for an answer', Icon: AlarmClock, color: T },
      { kind: 'missed_call', label: 'Missed call', hint: 'Your missed-call number reports a call', Icon: PhoneMissed, color: T },
      { kind: 'incoming_call', label: 'Incoming WhatsApp call', hint: 'A call to the WhatsApp number', Icon: PhoneIncoming, color: T, soon: true },
    ],
  },
];
export const TRIGGER_DEF: Record<string, TriggerDef> = Object.fromEntries(TRIGGER_GROUPS.flatMap((g) => g.items).map((t) => [t.kind, t]));

const hex = (n: number) => Array.from({ length: n }, () => Math.floor(Math.random() * 16).toString(16)).join('');
export function newTrigger(kind: TriggerKind): Trigger {
  const base: Trigger = { id: uid('t'), kind, next: null };
  if (kind === 'keyword') return { ...base, match: 'is', words: [] };
  if (kind === 'no_match') return { ...base, every: 60 };
  if (kind === 'sla') return { ...base, minutes: 30 };
  if (kind === 'media_received') return { ...base, mediaTypes: [] };
  if (kind === 'ctwa') return { ...base, adIds: [] };
  if (kind === 'template_button') return { ...base, buttons: [] };
  if (kind === 'webhook') return { ...base, secret: hex(24) };
  if (kind === 'order') return { ...base, secret: hex(24), statuses: [] };
  if (kind === 'missed_call') return { ...base, secret: hex(24) };
  if (kind === 'razorpay_received' || kind === 'razorpay_failed') return { ...base, kind: 'webhook', secret: hex(24), provider: 'razorpay', preset: kind === 'razorpay_received' ? 'payment_received' : 'payment_failed', title: kind === 'razorpay_received' ? 'Razorpay: payment received' : 'Razorpay: payment failed', signSecret: '' };
  const RZ: Record<string, [NonNullable<Trigger['preset']>, string]> = { razorpay_authorized: ['payment_authorized', 'Razorpay: payment authorized'], razorpay_link_expired: ['link_expired', 'Razorpay: link expired or cancelled'], razorpay_link_partial: ['link_partial', 'Razorpay: link partly paid'], razorpay_dispute: ['dispute', 'Razorpay: dispute opened'] };
  if (RZ[kind]) return { ...base, kind: 'webhook', secret: hex(24), provider: 'razorpay', preset: RZ[kind][0], title: RZ[kind][1], signSecret: '' };
  if (kind === 'form_submit') return { ...base, formId: '' };
  if (kind === 'schedule') return { ...base, repeat: 'daily', time: '10:00', weekdays: ['mon'], dom: 1, audience: 'numbers', numbers: [] };
  if (kind === 'pabbly') return { ...base, kind: 'webhook', secret: hex(24), provider: 'pabbly', title: 'Pabbly Connect' };
  if (kind === 'payment_received' || kind === 'payment_failed') return { ...base, kind: 'webhook', secret: hex(24), preset: kind, title: kind === 'payment_received' ? 'Payment received' : 'Payment failed' };
  return base;
}

// ---------- actions ----------
export type ActionDef = { key: string; label: string; hint: string; Icon: LucideIcon; color: string; soon?: boolean; make?: (f: Flow) => Step };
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
      { key: 'text', label: 'Text & buttons', hint: 'A message with up to 10 buttons', Icon: MessageSquare, color: B, make: (f) => newStep('message', f) },
      { key: 'list', label: 'List message', hint: 'A menu of up to 10 options', Icon: List, color: B, make: (f) => msg(f, { kind: 'list', text: '', button: 'View options', rows: [{ id: uid('c'), title: '', next: null }] }, 'List') },
      { key: 'media', label: 'Image, video, file or audio', hint: 'Pick the type inside the step', Icon: ImageIcon, color: B, make: (f) => msg(f, { kind: 'media', media: 'image', url: '' }, 'Media') },
      { key: 'cta', label: 'Link button', hint: 'A button that opens a website', Icon: Link2, color: B, make: (f) => msg(f, { kind: 'cta', text: '', title: '', url: '' }, 'Link') },
      { key: 'template', label: 'Send template', hint: 'An approved template, works after 24 h', Icon: Send, color: B, make: (f) => msg(f, { kind: 'template', name: '', language: 'en', params: [] }, 'Template') },
      { key: 'form', label: 'Send a form', hint: 'Open one of your WhatsApp forms in the chat', Icon: ClipboardList, color: B, make: (f) => msg(f, { kind: 'form', formId: '', cta: 'Open form', text: 'Please fill this quick form 👇' }, 'Form') },
      { key: 'location', label: 'Location pin', hint: 'Send your shop or venue on the map', Icon: MapPin, color: B, make: (f) => msg(f, { kind: 'location', lat: '', lng: '' }, 'Location') },
      { key: 'contact', label: 'Contact card', hint: 'Share a number they can save', Icon: Contact, color: B, make: (f) => msg(f, { kind: 'contact', name: '', phone: '' }, 'Contact card') },
      { key: 'carousel', label: 'Carousel (swipe cards)', hint: 'Picture cards with buttons, from an approved template', Icon: Columns3, color: B, make: (f) => msg(f, { kind: 'carousel', name: '', language: 'en', params: [], cards: [] }, 'Carousel') },
      { key: 'product', label: 'Single product', hint: 'One product from your WhatsApp catalogue', Icon: ShoppingBag, color: B, make: (f) => msg(f, { kind: 'product', catalogId: '', productId: '', text: '' }, 'Product') },
      { key: 'products', label: 'Several products', hint: 'Up to 30 products in one message', Icon: ShoppingBag, color: B, make: (f) => msg(f, { kind: 'products', catalogId: '', productIds: '', text: '' }, 'Products') },
      { key: 'catalog', label: 'Catalogue', hint: 'A button that opens your whole catalogue', Icon: ShoppingBag, color: B, make: (f) => msg(f, { kind: 'catalog', text: '' }, 'Catalogue') },
    ],
  },
  {
    title: 'Ask',
    items: [
      { key: 'ask_collect', label: 'AI collects details', hint: 'Asks until it has name, city, budget… in any order', Icon: Brain, color: P, make: (f) => ({ ...(newStep('question', f) as object), name: 'Collect details', kind: 'collect', text: 'Please tell me your name, city and what you are looking for.', fields: [{ key: 'name', label: 'Name' }, { key: 'city', label: 'City' }], saveTo: '' } as Step) },
      { key: 'ask_text', label: 'Ask a question', hint: 'Any text answer, saved to a field', Icon: MessageCircle, color: P, make: (f) => ask(f, 'text', '', '', 'Question') },
      { key: 'ask_choice', label: 'Ask with choices', hint: 'Buttons or a list to pick from', Icon: ListChecks, color: P, make: (f) => ({ ...ask(f, 'choice', '', '', 'Choice'), choices: [{ id: uid('c'), title: '', next: null }, { id: uid('c'), title: '', next: null }] } as Step) },
      { key: 'ask_email', label: 'Ask for email', hint: 'Checks it is a real email', Icon: AtSign, color: P, make: (f) => ask(f, 'email', 'What’s your email address?', 'email', 'Email') },
      { key: 'ask_phone', label: 'Ask for phone', hint: 'Checks it is a phone number', Icon: PhoneCall, color: P, make: (f) => ask(f, 'phone', 'Which number can we call you on?', 'phone', 'Phone') },
      { key: 'ask_number', label: 'Ask for a number', hint: 'Age, budget, quantity…', Icon: Hash, color: P, make: (f) => ask(f, 'number', '', '', 'Number') },
      { key: 'ask_date', label: 'Ask for a date', hint: 'Birthday, preferred date…', Icon: CalendarDays, color: P, make: (f) => ask(f, 'date', '', 'date', 'Date') },
      { key: 'ask_address', label: 'Ask for delivery address', hint: 'WhatsApp’s address form; saves PIN code, city and more', Icon: Store, color: P, make: (f) => ({ ...ask(f, 'address', 'Please share your delivery address 🏠', 'address', 'Address'), prefill: { name: '{{name}}', phone_number: '{{phone}}' } } as Step) },
      { key: 'ask_location', label: 'Ask for location', hint: '“Send location” button, saves the pin', Icon: MapPin, color: P, make: (f) => ask(f, 'location', 'Please share your location 📍', 'location', 'Location') },
      { key: 'ask_media', label: 'Ask for a photo / file', hint: 'Prescription, ID, screenshot…', Icon: Paperclip, color: P, make: (f) => ask(f, 'media', 'Please send the photo or file here', 'file', 'File') },
      { key: 'ask_dynamic', label: 'Choices from a field', hint: 'Slots or products from another app or a sheet', Icon: ListChecks, color: P, make: (f) => ({ ...ask(f, 'choice', 'Please pick one', 'choice', 'Pick from list'), dynamic: { field: '' } } as Step) },
      { key: 'ask_regex', label: 'Ask for a code or ID', hint: 'PIN code, PAN, order number…', Icon: Hash, color: P, make: (f) => ({ ...ask(f, 'regex', '', '', 'Code or ID'), pattern: '^[0-9]{6}$' } as Step) },
    ],
  },
  {
    title: 'Logic & flow',
    items: [
      { key: 'condition', label: 'Condition', hint: 'Go different ways by what you know', Icon: GitBranch, color: T, make: (f) => newStep('condition', f) },
      { key: 'router', label: 'Router (several paths)', hint: 'A different path for each value, e.g. each intent', Icon: GitFork, color: T, make: (f) => ({ ...(newStep('condition', f) as object), name: 'Router', groups: [rule(), rule()], otherwise: null } as Step) },
      { key: 'filter', label: 'Only continue if…', hint: 'Stops here unless a rule is true', Icon: GitBranch, color: T, make: (f) => ({ ...(newStep('condition', f) as object), name: 'Only continue if', groups: [rule()], otherwise: null } as Step) },
      { key: 'stay', label: 'Stay in this bot', hint: 'Other bots’ keywords can’t pull them away for a while', Icon: Hand, color: T, make: (f) => act(f, { kind: 'stay', minutes: 30 }, 'Stay in this bot') },
      { key: 'split', label: 'A/B split', hint: 'Send people down random paths', Icon: GitFork, color: T, make: (f) => newStep('split', f) },
      { key: 'delay', label: 'Wait', hint: 'Pause for minutes or hours', Icon: Hourglass, color: T, make: (f) => newStep('delay', f) },
      { key: 'typing', label: 'Typing…', hint: 'Show “typing” for a moment', Icon: MoreHorizontal, color: T, make: (f) => act(f, { kind: 'typing', seconds: 2 }, 'Typing') },
      { key: 'format', label: 'Format text / date', hint: 'Title case, digits, date styles…', Icon: Type, color: T, make: (f) => act(f, { kind: 'format', input: '', op: 'title', saveTo: '' }, 'Format') },
      { key: 'start_bot', label: 'Start another bot', hint: 'Hand the chat to another of your bots', Icon: Bot, color: T, make: (f) => act(f, { kind: 'start_bot', bot: '' }, 'Start another bot') },
      { key: 'if_open', label: 'Are we open?', hint: 'Different paths in and out of business hours, holidays included', Icon: Clock, color: T, make: (f) => ({ ...(newStep('condition', f) as object), name: 'Are we open?', groups: [{ id: uid('g'), match: 'all', conds: [{ field: 'business_hours', op: 'is_open', hours: { mon: '10:00-19:00', tue: '10:00-19:00', wed: '10:00-19:00', thu: '10:00-19:00', fri: '10:00-19:00', sat: '10:00-19:00', sun: 'closed', holidays: [] } }], next: null }], otherwise: null } as unknown as Step) },
      { key: 'wait_open', label: 'Wait until we are open', hint: 'Pause outside business hours, then continue', Icon: Timer, color: T, make: (f) => ({ ...(newStep('delay', f) as object), name: 'Wait until open', untilOpen: true, hours: { mon: '10:00-19:00', tue: '10:00-19:00', wed: '10:00-19:00', thu: '10:00-19:00', fri: '10:00-19:00', sat: '10:00-19:00', sun: 'closed', holidays: [] } } as unknown as Step) },
      { key: 'math', label: 'Number maths', hint: 'Add points, total a cart, count tries', Icon: Calculator, color: T, make: (f) => act(f, { kind: 'math', key: '', op: 'add', value: '1' }, 'Number maths') },
      { key: 'ticket', label: 'Ticket number', hint: 'A running number like NG-0001 for each request', Icon: Ticket, color: T, make: (f) => act(f, { kind: 'ticket', prefix: 'T-', pad: 4, start: 1, counter: 'ticket', saveTo: 'ticket' }, 'Ticket number') },
      { key: 'goto', label: 'Go to step', hint: 'Jump to another step', Icon: CornerDownRight, color: T, make: (f) => newStep('goto', f) },
      { key: 'booking', label: 'Book a slot', hint: 'Free days and times from your Bookings calendar; books it and confirms', Icon: CalendarDays, color: T, make: (f) => newStep('booking', f) },
      { key: 'foreach', label: 'For each item', hint: 'Repeat steps for every item in a list (order items, slots…)', Icon: Repeat, color: T, make: (f) => newStep('foreach', f) },
      { key: 'wait_till', label: 'Wait until a date', hint: 'Continue on a date or a saved date', Icon: Timer, color: T, make: (f) => ({ ...(newStep('delay', f) as object), name: 'Wait until', until: { date: '', time: '10:00' } } as Step) },
    ],
  },
  {
    title: 'Contact',
    items: [
      { key: 'set_field', label: 'Remember for this chat', hint: 'Keep a value for later steps (not shown in Contacts)', Icon: Save, color: O, make: (f) => act(f, { kind: 'set_field', key: '', value: '' }, 'Save field') },
      { key: 'crm_field_add', label: 'Save to contact', hint: 'Save a detail on the contact, shown in Contacts', Icon: Database, color: O, make: (f) => act(f, { kind: 'crm_field', key: '', value: '' }, 'CRM field') },
      { key: 'clear_field', label: 'Clear a field', hint: 'Empty a saved value', Icon: Trash2, color: O, make: (f) => act(f, { kind: 'clear_field', key: '' }, 'Clear field') },
      { key: 'pause', label: 'Pause automation', hint: 'Stop all bots for this contact for a while', Icon: CircleSlash, color: O, make: (f) => act(f, { kind: 'human', hours: 24 }, 'Pause automation') },
      { key: 'human', label: 'Talk to a human', hint: 'Bot goes quiet, your team replies', Icon: Hand, color: O, make: (f) => act(f, { kind: 'human', hours: 12 }, 'Hand over') },
      { key: 'tag', label: 'Add / remove tag', hint: 'Tag the contact in the CRM', Icon: Tag, color: O, make: (f) => act(f, { kind: 'tag', op: 'add', tags: [] }, 'Tag') },
      { key: 'assign', label: 'Assign to teammate', hint: 'Give the chat to a teammate', Icon: Headphones, color: O, make: (f) => act(f, { kind: 'assign', member: '' }, 'Assign') },
      { key: 'close', label: 'Close the chat', hint: 'Mark the conversation done', Icon: CircleSlash, color: O, make: (f) => act(f, { kind: 'close' }, 'Close chat') },
      { key: 'optout', label: 'Opt out', hint: 'Stop broadcasts to this contact', Icon: LogOut, color: O, make: (f) => act(f, { kind: 'optout' }, 'Opt out') },
      { key: 'board', label: 'Move on the board', hint: 'Move the lead to a board column', Icon: Columns3, color: O, make: (f) => act(f, { kind: 'board', field: '', column: '' }, 'Move on board') },
    ],
  },
  {
    title: 'Data & apps',
    items: [
      { key: 'rzp_link', label: 'Razorpay: payment link', hint: 'Make a link for an amount; saved as {{payment_link}}', Icon: ShoppingBag, color: R, make: (f) => act(f, { kind: 'rzp_link', amount: '', description: 'Payment' }, 'Razorpay payment link') },
      { key: 'rzp_order', label: 'Razorpay: create order', hint: 'Creates an order id for checkout; saved as {{order_id}}', Icon: ShoppingBag, color: R, make: (f) => act(f, { kind: 'rzp_order', amount: '' }, 'Razorpay order') },
      { key: 'rzp_refund', label: 'Razorpay: refund', hint: 'Refund a payment, in full or part', Icon: ShoppingBag, color: R, make: (f) => act(f, { kind: 'rzp_refund', paymentId: '{{ref}}' }, 'Razorpay refund') },
      { key: 'rzp_payment', label: 'Razorpay: get payment', hint: 'Look up a payment’s status and amount', Icon: ShoppingBag, color: R, make: (f) => act(f, { kind: 'rzp_payment', paymentId: '{{ref}}' }, 'Razorpay payment') },
      { key: 'pabbly_send', label: 'Send to Pabbly Connect', hint: 'Posts this contact’s details to a Pabbly workflow', Icon: Webhook, color: R, make: (f) => act(f, { kind: 'webhook', url: '', method: 'POST', provider: 'pabbly' }, 'Send to Pabbly Connect') },
      { key: 'webhook', label: 'Send to another app', hint: 'Send details to Pabbly, Zapier, Make or any app, and save its reply', Icon: Webhook, color: R, make: (f) => act(f, { kind: 'webhook', url: '', method: 'POST' }, 'Send to another app') },
      { key: 'sheets', label: 'Google Sheets', hint: 'Add, update or find a row', Icon: FileSpreadsheet, color: R, make: (f) => act(f, { kind: 'sheets', url: '', op: 'append', columns: [{ col: 'Name', value: '{{name}}' }, { col: 'Phone', value: '{{number}}' }, { col: 'Time', value: '{{now}}' }] }, 'Google Sheet') },
      { key: 'email', label: 'Send an email', hint: 'To your team or the customer, with their details', Icon: Mail, color: R, make: (f) => act(f, { kind: 'email', to: '', subject: 'New lead: {{name}}', body: 'Name: {{name}}\nPhone: +{{number}}', html: true }, 'Send email') },
      { key: 'list_take', label: 'Give a coupon or slot', hint: 'Hands out the next unused row of your list', Icon: Gift, color: R, make: (f) => act(f, { kind: 'list_take', list: '', oncePerContact: true }, 'Give from list') },
      { key: 'list_find', label: 'Look up in a list', hint: 'Find a branch by PIN code, a price by product…', Icon: SearchIcon, color: R, make: (f) => act(f, { kind: 'list_find', list: '', col: '', value: '' }, 'Look up in list') },
      { key: 'list_add', label: 'Add to a list', hint: 'Keep a row of their details in your list', Icon: ListPlus, color: R, make: (f) => act(f, { kind: 'list_add', list: '', values: {} }, 'Add to list') },
      { key: 'meta_event', label: 'Tell Meta (ads)', hint: 'Report a lead or sale to Meta for your WhatsApp ads', Icon: Megaphone, color: R, make: (f) => act(f, { kind: 'meta_event', event: 'LeadSubmitted' }, 'Meta event') },
    ],
  },
  {
    title: 'AI & team',
    items: [
      { key: 'ai_reply', label: 'AI reply', hint: 'Answers from your own knowledge', Icon: Sparkles, color: S, make: (f) => act(f, { kind: 'ai_reply', prompt: '' }, 'AI reply') },
      { key: 'ai_intent', label: 'AI: what do they want?', hint: 'Names their intent so you can route it', Icon: Brain, color: S, make: (f) => act(f, { kind: 'ai_intent', intents: [], saveTo: 'intent' }, 'AI intent') },
      { key: 'ai_language', label: 'AI: their language', hint: 'Detects Hindi, English, Marathi…', Icon: Sparkles, color: S, make: (f) => act(f, { kind: 'ai_language', saveTo: 'language' }, 'AI language') },
      { key: 'ai_extract', label: 'AI: fill details', hint: 'Pulls name, city, budget out of what they wrote', Icon: Sparkles, color: S, make: (f) => act(f, { kind: 'ai_extract', fields: [] }, 'AI details') },
      { key: 'wa_send', label: 'Send WhatsApp to another number', hint: 'Your manager, sales person, or a number the bot saved', Icon: Send, color: S, make: (f) => act(f, { kind: 'wa_send', toMode: 'number', to: '', template: null, maxPerHour: 20 }, 'Send WhatsApp to another number') },
      { key: 'calendly_link', label: 'Send a Calendly booking link', hint: 'One-time link; Booked / Not booked paths', Icon: CalendarCheck, color: S, make: (f) => act(f, { kind: 'calendly_link', waitHours: 24, text: 'Please pick a time that suits you here: {{calendly_link}}', notBookedNext: null }, 'Calendly booking link') },
      { key: 'notify', label: 'Notify the team', hint: 'WhatsApp alert to team numbers', Icon: BellRing, color: S, make: (f) => act(f, { kind: 'notify', to: [], text: 'New lead: {{name}} (+{{number}})' }, 'Alert team') },
      { key: 'ai_agent', label: 'Hand over to an AI agent', hint: 'Your AI agent chats, then hands back to this bot', Icon: Bot, color: S, make: (f) => act(f, { kind: 'agent', agentId: '' }, 'AI agent') },
    ],
  },
];
export const ACTION_ICON_FALLBACK = Zap;
