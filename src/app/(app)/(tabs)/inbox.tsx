/**
 * WhatsApp inbox (API mode): the active account's conversations, live over
 * the CPaaS socket. Other signed-in accounts stay connected in the
 * background, so switching here never loses their messages.
 */
import { GetStarted } from '@/components/GetStarted';
import type { Chat, ChatListFilter } from '@ab-ecosystem/cpaas';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import {
  Archive,
  ArchiveRestore,
  ArrowDownUp,
  Ban,
  Clock3,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search as SearchIcon,
  UserRound,
  UserX,
  Check,
  ChevronDown,
  ChevronUp,
  CheckCheck,
  EllipsisVertical,
  ListFilter,
  Megaphone,
  MessageCircle,
  MessageSquareDot,
  PencilLine,
  Pin,
  Trash2,
  UserRoundCog,
  UsersRound,
  X,
  UserPlus,
  Tag as TagIcon,
} from 'lucide-react-native';
import { createElement, useCallback, useEffect, useRef, useState } from 'react';
import { iconButton } from '@/lib/a11y';
import { DateField } from '@/components/ui/DateField';
import { BroadcastList, BroadcastThread } from '@/components/inbox/BroadcastThread';
import { countInSentence, countState, countText } from '@/components/inbox/counts';
import { useTranslation } from 'react-i18next';

import { BrandMark, Reveal } from '@/components/Brand';
import { ActivityIndicator, FlatList, Platform, Pressable, ScrollView, StyleSheet, TextInput, useWindowDimensions, View, type ListViewToken } from 'react-native';

import { PushPrompt } from '@/components/inbox/PushPrompt';
import { AccountPill } from '@/components/accounts/AccountSwitcher';
import { TAB_BAR_SPACE } from '@/components/navigation/FloatingTabBar';
import { Avatar, Button, Chip, EmptyState, Hero, HeroButton, Input, Row, SearchField, Sheet, Skeleton, Text } from '@/components/ui';
import { formatPhone, phoneKey } from '@/lib/phone';
import { PhoneInput } from '@/components/ui/PhoneInput';
import { BulkEditSheet } from '@/components/leads/BulkEditSheet';
import { ContactChips } from '@/components/leads/ContactChips';
import { useTags, useTeam, useWaChannels } from '@/hooks/queries';
import { useTagmangoNumbers } from '@/hooks/useTagmangoNumbers';
import { useChannels } from '@/hooks/channels';
import { channelColor, channelName, channelType } from '@/services/crm/channels';
import { ChatActionsSheet } from '@/components/inbox/ChatActionsSheet';
import { ChatView } from '@/components/inbox/ChatView';
import { useDesktop } from '@/hooks/useDesktop';
import { chatAction, ensureLastMessage, listFilteredChats, loadChats, phoneQuery, reconnectInboxes, searchChats, transferChat, type ChatAction } from '@/services/inbox/manager';
import { quickContact } from '@/services/crm/leads';
import { countInboxFilters, EMPTY_INBOX_FILTER, InboxFilterSheet, type InboxFilter } from '@/components/inbox/InboxFilterSheet';
import { showAlert } from '@/lib/dialog';
import { FilterSheet } from '@/components/leads/FilterSheet';
import { countActiveFilters } from '@/lib/filters';
import { describeCrmError } from '@/services/crm/client';
import { resolveCondition } from '@/services/crm/segments';
import { usePins } from '@/services/inbox/pins';
import { identifierOf } from '@/services/inbox/send';
import { AiChatBadge, useAgentChats } from '@/components/inbox/AiHandling';
import { useAccountInbox } from '@/services/inbox/store';
import { previewText, renderContent } from '@/services/inbox/render';
import { useTemplateLookup, type TemplateLookup } from '@/hooks/useTemplateLookup';
import { StatusTicks } from '@/components/inbox/MessageBubble';
import { useAccountsStore } from '@/stores/accounts';
import { setChatDetailsWanted, useContactPanel } from '@/stores/contactPanel';
import { LeadView } from '@/components/leads/LeadView';
import type { Colors } from '@/theme/tokens';
import { useTheme } from '@/theme/ThemeProvider';
import { formatDay, formatTime } from '@/lib/display';
import { P } from '@/lib/permissions';
import { useCan, useIsOwner, usePermissionsSettled } from '@/stores/auth';

type Filter = 'needs' | 'all' | 'unread' | 'mine' | 'unassigned' | 'open' | 'closed' | 'archived' | 'broadcasts' | 'tagmango';
/** Views the live list can't answer (who a chat is assigned to, archived ones): asked of the server. */
type DateRange = 'all' | 'today' | '7d' | '30d' | 'custom';
const RANGES: DateRange[] = ['all', 'today', '7d', '30d', 'custom'];
/** A picked custom period, as YYYY-MM-DD (either end may be open). */
type Custom = { from: string; to: string };
const dayStart = (d: string) => new Date(`${d}T00:00:00`).getTime();
/** Where the range starts (ms), to know how far back the list must be loaded; 0 = no start (custom "until"). */
const rangeFrom = (range: DateRange, custom: Custom): number | null => {
  if (range === 'all') return null;
  if (range === 'custom') return custom.from ? dayStart(custom.from) : custom.to ? 0 : null;
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  return range === 'today' ? start.getTime() : Date.now() - (range === '7d' ? 7 : 30) * 86400_000;
};
const asMs = (t: number | undefined) => (!t ? 0 : t < 1e12 ? t * 1000 : t);

/** Whether a chat's last activity (`last_seen`, seconds or ms) falls in the range. */
const inRange = (lastSeen: number | undefined, range: DateRange, custom?: Custom) => {
  if (range === 'all') return true;
  if (range === 'custom' && !custom?.from && !custom?.to) return true;
  if (!lastSeen) return false;
  const ms = lastSeen < 1e12 ? lastSeen * 1000 : lastSeen;
  if (range === 'custom') {
    if (custom?.from && ms < dayStart(custom.from)) return false;
    if (custom?.to && ms >= dayStart(custom.to) + 86400_000) return false;
    return true;
  }
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const from = range === 'today' ? start.getTime() : Date.now() - (range === '7d' ? 7 : 30) * 86400_000;
  return ms >= from;
};
const SERVER_VIEWS: Filter[] = ['mine', 'unassigned', 'closed', 'archived'];
/** The tabs; the rarer views sit in the Filters sheet. */
const TABS: Filter[] = ['needs', 'unread', 'mine', 'all'];
const MORE_VIEWS: Filter[] = ['unassigned', 'open', 'closed', 'archived', 'broadcasts'];
/** Sub-views that stay picked when moving between All chats / My chats / Unassigned; anything else starts at Open. */
const GROUP_KEEPS: Filter[] = ['open', 'closed', 'needs', 'unread', 'all'];
const viewLabel = (f: Filter) => `inbox.filter.${f}`;

// The open chat and the view live in the page's address (web), so a refresh, the browser's
// Back / Forward and a bookmark bring them back: /inbox?chat=…&view=closed&scope=me
const ALL_VIEWS: Filter[] = ['needs', 'all', 'unread', 'mine', 'unassigned', 'open', 'closed', 'archived', 'broadcasts', 'tagmango'];
type Place = { chat?: string; view?: string; scope?: string; broadcast?: string };
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;
const viewFrom = (v: string | undefined): Filter => (ALL_VIEWS.includes(v as Filter) ? (v as Filter) : 'needs');
const scopeFrom = (v: string | undefined): 'me' | 'none' | undefined => (v === 'me' || v === 'none' ? v : undefined);
const placeKey = (p: Place) => [p.chat ?? '', p.view ?? '', p.scope ?? '', p.broadcast ?? ''].join('|');
/** The search box's text, kept for this browser tab so a refresh doesn't empty it. */
const SEARCH_KEY = 'inbox.search.';
const savedSearch = (acct: string | null): string => {
  try {
    return (Platform.OS === 'web' && acct && window.sessionStorage.getItem(SEARCH_KEY + acct)) || '';
  } catch {
    return '';
  }
};
const saveSearch = (acct: string | null, q: string) => {
  try {
    if (Platform.OS !== 'web' || !acct) return;
    if (q) window.sessionStorage.setItem(SEARCH_KEY + acct, q);
    else window.sessionStorage.removeItem(SEARCH_KEY + acct);
  } catch {
    // private mode
  }
};

/** Hover state from a Pressable's style callback (web only). */
const hov = (st: object) => !!(st as { hovered?: boolean }).hovered;

const DAY = 86_400;
/** Today: the time. Yesterday: "Yesterday". Older: the date. */
const when = (ts: number | undefined, yesterday: string) => {
  if (!ts) return '';
  const d = new Date(ts * 1000);
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return formatTime(d);
  if (d.toDateString() === new Date(today.getTime() - DAY * 1000).toDateString()) return yesterday;
  return formatDay(d);
};

/** When the customer last wrote (seconds), from the chat's own record (`ic_message`) or a newer message this device has. */
const lastFromCustomer = (c: Chat, thread: ThreadMsg[] | undefined): number => {
  const p = (c.last_interaction_props ?? {}) as { ic_message?: { timestamp?: number }; message?: { direction?: number; timestamp?: number } };
  let at = p.ic_message?.timestamp ?? (p.message?.direction === 0 ? (p.message.timestamp ?? 0) : 0);
  for (const m of thread ?? []) if (m.direction !== 'outbound' && (!m.status || m.status === 'received') && (m.timestamp ?? 0) > at) at = m.timestamp ?? at;
  return at;
};
/** Did the customer write last? (`message.direction`: 0 the customer, 1 us; a newer local message wins.) */
const customerLast = (c: Chat, thread: ThreadMsg[] | undefined, fetched: ThreadMsg | undefined) => {
  const m = ((c.last_interaction_props ?? {}) as { message?: { direction?: number; timestamp?: number } }).message;
  const own = thread?.[thread.length - 1];
  const local = own && fetched ? ((fetched.timestamp ?? 0) > (own.timestamp ?? 0) ? fetched : own) : (own ?? fetched);
  if (local && (local.timestamp ?? 0) >= (m?.timestamp ?? 0)) return !(local.direction === 'outbound' || (!!local.status && local.status !== 'received'));
  return m?.direction === 0;
};
/** Waiting on us: unread, or the customer wrote last; and the chat isn't closed. */
const needsReply = (c: Chat, thread: ThreadMsg[] | undefined, fetched: ThreadMsg | undefined) =>
  !c.chat_metadata?.closed &&
  !c.chat_metadata?.marked_as_done &&
  ((c.chat_metadata?.unread ?? 0) > 0 || !!c.chat_metadata?.marked_as_unread || customerLast(c, thread, fetched));

/**
 * When the chat last had a message (seconds): the chat's own record, or a newer message this device
 * already has (one just sent, say), so the row's time never lags behind the text shown beside it.
 */
const lastAt = (c: Chat, thread: ThreadMsg[] | undefined, fetched: ThreadMsg | undefined): number | undefined => {
  const newest = Math.max(thread?.[thread.length - 1]?.timestamp ?? 0, fetched?.timestamp ?? 0);
  const seen = c.last_seen ? (c.last_seen < 1e12 ? c.last_seen : c.last_seen / 1000) : 0;
  // A time later than now isn't a real message time.
  const at = newest > seen && newest <= Date.now() / 1000 + 60 ? newest : seen;
  return at || undefined;
};

const nameOf = (c: Chat) => [c.name?.first_name, c.name?.last_name].filter(Boolean).join(' ') || formatPhone(identifierOf(c)) || '—';
type ThreadMsg = { content: unknown; direction?: string; status?: string; pending?: boolean; timestamp?: number };
const OUT_STATES = ['sent', 'delivered', 'read', 'failed'];
const VIEWABILITY = { itemVisiblePercentThreshold: 10, minimumViewTime: 150 };

/**
 * The chat's last message, one line (like WhatsApp), and its ticks when we sent it. CPaaS keeps
 * a preview on the chat (`last_interaction_props`, shaped differently by source); the newest
 * message this phone has for the chat wins when it is at least as new. A template is shown
 * with its text (looked up among the account's templates), not just 📋.
 */
const previewOf = (c: Chat, thread: ThreadMsg[] | undefined, fetched: ThreadMsg | undefined, lookup: TemplateLookup): { text: string; status: string; pending: boolean } => {
  const p = (c.last_interaction_props ?? {}) as Record<string, unknown>;
  const fromThread = thread?.[thread.length - 1];
  // The newest of: the loaded thread's last message, and the one fetched for this list.
  const last = fromThread && fetched ? ((fetched.timestamp ?? 0) > (fromThread.timestamp ?? 0) ? fetched : fromThread) : (fromThread ?? fetched);
  const at = typeof p.at === 'number' ? p.at : 0;
  if (last && (last.timestamp ?? 0) >= at) {
    const out = last.direction === 'outbound' || (!!last.status && last.status !== 'received');
    return { text: previewText(last.content, lookup), status: out ? (last.status ?? 'sent') : '', pending: !!last.pending };
  }
  const msg = (p.message ?? {}) as { direction?: number; type?: string; text?: string };
  const outbound = p.direction === 'outbound' || msg.direction === 1 || (typeof p.status === 'string' && OUT_STATES.includes(p.status));
  const status = outbound ? (typeof p.status === 'string' && OUT_STATES.includes(p.status) ? p.status : 'sent') : '';
  const text = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
  for (const src of [p.content, p.message, p.type ? p : undefined]) {
    if (src && typeof src === 'object' && renderContent(src).kind !== 'unknown') return { text: previewText(src, lookup), status, pending: false };
  }
  const direct = text(p.preview) || text(p.text) || text(p.body) || text(p.caption) || text((p.text as { body?: unknown } | undefined)?.body);
  if (direct) return { text: direct, status, pending: false };
  return { text: last ? previewText(last.content, lookup) : '', status, pending: false };
};

// Keyed by account: selection, filters, search and the open chat never carry over to another account.
/** The "needs you" colour (marigold) for unread counts and waiting times: a fill, its text, and text on it. */
const signalColors = (colors: Colors) => ({ bg: colors.signal, text: colors.signalText, on: colors.onSignal });

/** Placeholder rows the shape of real chat rows while the inbox loads. */
function ChatRowsSkeleton({ desktop }: { desktop?: boolean }) {
  const size = desktop ? 40 : 46;
  return (
    <View accessibilityLabel="Loading chats" style={{ paddingTop: 4 }}>
      {[0, 1, 2, 3, 4, 5, 6].map((i) => (
        <View key={i} style={[styles.row, desktop && styles.rowDesk, { alignItems: 'center' }]}>
          <Skeleton w={size} h={size} r={size / 2} />
          <View style={{ flex: 1, gap: 8 }}>
            <Row style={{ justifyContent: 'space-between' }}>
              <Skeleton w={`${45 + ((i * 17) % 30)}%` as `${number}%`} h={13} />
              <Skeleton w={34} h={10} />
            </Row>
            <Skeleton w={`${60 + ((i * 23) % 30)}%` as `${number}%`} h={11} />
          </View>
        </View>
      ))}
    </View>
  );
}

function InboxScreen() {
  const acct = useAccountsStore((s) => s.activeId);
  return <InboxBody key={acct ?? 'none'} />;
}

function InboxBody() {
  const { t } = useTranslation();
  const { colors, radius, shadow } = useTheme();
  const acct = useAccountsStore((s) => s.activeId);
  const inbox = useAccountInbox(acct);
  // Sent templates are previewed with their text, as the chat draws them.
  const lookup = useTemplateLookup();
  // Stable for the screen's life: the body is keyed by account, and FlatList can't swap this handler.
  const onViewable = useCallback(
    ({ viewableItems }: { viewableItems: ListViewToken[] }) => {
      if (acct) for (const v of viewableItems) if (v.item) ensureLastMessage(acct, v.item as Chat);
    },
    [acct],
  );
  // Where the address says we are (a refreshed page, a bookmark, Back / Forward).
  const rawPlace = useLocalSearchParams<{ chat?: string; view?: string; scope?: string; broadcast?: string }>();
  const urlPlace: Place = { chat: one(rawPlace.chat), view: one(rawPlace.view), scope: one(rawPlace.scope), broadcast: one(rawPlace.broadcast) };
  const [filter, setFilter] = useState<Filter>(() => viewFrom(urlPlace.view));
  // Desktop filter column: last activity within a period ("Date range").
  const [range, setRange] = useState<DateRange>('all');
  const [custom, setCustom] = useState<Custom>({ from: '', to: '' });
  // Desktop filter column: chats on these channels ("Filter by Channels").
  const [chans, setChans] = useState<string[]>([]);
  const waChannels = useWaChannels();
  // Only the owner can get a number connected; members with no number in view see the plain empty inbox.
  const owner = useIsOwner();
  const tm = useTagmangoNumbers();
  const isTm = (c: Chat) => !!tm.find(identifierOf(c));
  const aiChats = useAgentChats();
  const allChannels = useChannels();
  const channelList = (() => {
    const map = new Map<string, { id: string; label: string; kind: string; color?: string }>();
    for (const c of waChannels.data ?? []) map.set(c.id, { id: c.id, label: c.number ? `${c.name} · ${formatPhone(c.number)}` : c.name, kind: 'whatsapp', color: c.color });
    for (const c of allChannels.data ?? []) map.set(c.id, { id: c.id, label: channelName(c), kind: channelType(c), color: channelColor(c) });
    return [...map.values()];
  })();
  /** Whether a chat is on a channel: its messages say so, or its last message does, or it is the account's only channel of that kind. */
  const onChannel = (c: Chat, id: string) => {
    const ch = channelList.find((x) => x.id === id);
    if (!ch) return true;
    if ((inbox.threads[c.id] ?? []).some((m) => m.channel === id)) return true;
    if (JSON.stringify(c.last_interaction_props ?? {}).includes(id)) return true;
    return channelList.filter((x) => x.kind === ch.kind).length === 1 && !!c.profile?.[ch.kind];
  };
  // Desktop: newest first, or the chats waiting longest for a reply first.
  const [sort, setSort] = useState<'newest' | 'waiting'>('newest');
  // The chat list header's drop-down menus (Sort, More): one at a time; Escape, a click elsewhere,
  // picking an item or changing the view closes it.
  const [headMenu, setHeadMenu] = useState<null | 'sort' | 'more'>(null);
  const sortOpen = headMenu === 'sort';
  const listMenu = headMenu === 'more';
  useEffect(() => {
    if (Platform.OS !== 'web' || !headMenu) return;
    const doc = (globalThis as unknown as { document: Document }).document;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setHeadMenu(null);
    };
    const onDown = (e: MouseEvent) => {
      const el = e.target as Element | null;
      if (!el?.closest?.('#inbox-list-menu, #inbox-list-menu-sort, #inbox-list-menu-more')) setHeadMenu(null);
    };
    doc.addEventListener('keydown', onKey);
    doc.addEventListener('mousedown', onDown);
    return () => {
      doc.removeEventListener('keydown', onKey);
      doc.removeEventListener('mousedown', onDown);
    };
  }, [headMenu]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setHeadMenu(null);
  }, [filter]);
  const [askNumber, setAskNumber] = useState(false);
  // Desktop: the filter column, remembered on this browser.
  const [railOpen, setRailOpen] = useState(() => {
    try {
      return typeof window === 'undefined' || window.localStorage.getItem('inbox.filters') !== '0';
    } catch {
      return true;
    }
  });
  const toggleRail = () =>
    setRailOpen((o) => {
      try {
        window.localStorage.setItem('inbox.filters', o ? '0' : '1');
      } catch {
        // private mode
      }
      return !o;
    });
  const [viewsOpen, setViewsOpen] = useState(false);
  // The clock for "reply within": ticks once a minute.
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);
  const [search, setSearch] = useState(() => savedSearch(acct));
  const [results, setResults] = useState<Chat[] | null>(null);
  const [more, setMore] = useState(false);
  const [pulling, setPulling] = useState(false);

  const pins = usePins(acct);
  const [menuFor, setMenuFor] = useState<Chat | null>(null);
  // Multi-select (long-press): read, archive, transfer, edit contact fields / tags.
  const [selected, setSelected] = useState<Map<string, Chat>>(new Map());
  const [bulkEdit, setBulkEdit] = useState<false | true | 'addTags'>(false);
  const [bulkTransfer, setBulkTransfer] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const selecting = selected.size > 0;
  const canCampaign = useCan(P.campaigns.create);
  const desktop = useDesktop();
  const [openId, setOpenId] = useState<string | null>(() => urlPlace.chat ?? null);
  // Desktop: the broadcast thread open beside the Broadcasts view.
  const [openBroadcast, setOpenBroadcast] = useState<string | null>(() => urlPlace.broadcast ?? null);
  const team = useTeam();
  const allTags = useTags();
  const toggleSelect = (c: Chat) => {
    const next = new Map(selected);
    if (next.has(c.id)) next.delete(c.id);
    else next.set(c.id, c);
    setSelected(next);
  };
  const runBulk = async (fn: (c: Chat) => Promise<unknown>) => {
    if (!acct) return;
    setBulkBusy(true);
    const results = await Promise.allSettled([...selected.values()].map(fn));
    setBulkBusy(false);
    setSelected(new Map());
    if (serverMode) void runServer(filter, adv);
    const failed = results.filter((r) => r.status === 'rejected').length;
    if (failed) showAlert(t('bulk.someFailed', { count: failed }));
  };
  const bulkAction = (action: ChatAction) => runBulk((c) => chatAction(acct!, c, action));
  const [adv, setAdv] = useState<InboxFilter>(() => {
    const sc = scopeFrom(urlPlace.scope);
    return sc ? { ...EMPTY_INBOX_FILTER, view: { ...EMPTY_INBOX_FILTER.view, assignment: sc } } : EMPTY_INBOX_FILTER;
  });
  const [advOpen, setAdvOpen] = useState(false);
  // Server-side list for views the live list can't answer (archived, assignment, contact conditions…).
  const [server, setServer] = useState<{ chats: Chat[]; next: number | null; loading: boolean } | null>(null);
  const advCount = countInboxFilters(adv);
  const [leadOpen, setLeadOpen] = useState(false);
  const leadCount = countActiveFilters(adv.lead);
  const viewCount = advCount - leadCount;
  const serverMode = advCount > 0 || SERVER_VIEWS.includes(filter);
  /** Desktop filter column: one click to show only chats with a tag (any of the picked ones). */
  const pickedTags = adv.lead.tags ?? [];
  const toggleTagFilter = (id: string) => {
    const tags = pickedTags.includes(id) ? pickedTags.filter((x) => x !== id) : [...pickedTags, id];
    const next = { ...adv, lead: { ...adv.lead, tags: tags.length ? tags : undefined } };
    setAdv(next);
    void runServer(filter, next);
  };

  const setMember = (id: string | undefined) => {
    const next = { ...adv, member: id };
    setAdv(next);
    void runServer(filter, next);
  };
  const viewFor = (f: Filter, a: InboxFilter): ChatListFilter => ({
    ...a.view,
    ...(f === 'unread' ? { unread: 'unread' } : f === 'open' ? { closed: 'open' } : f === 'closed' ? { closed: 'closed' } : {}),
    ...(f === 'mine' ? { assignment: 'me' } : f === 'unassigned' ? { assignment: 'none' } : {}),
    archived: f === 'archived' ? 'archived' : 'unarchived',
  });
  const runServer = async (f: Filter, a: InboxFilter, more = false) => {
    if (!acct) return;
    if (!(countInboxFilters(a) > 0 || SERVER_VIEWS.includes(f))) return setServer(null);
    setServer((cur) => ({ chats: more ? (cur?.chats ?? []) : [], next: cur?.next ?? null, loading: true }));
    try {
      const conditions = (await resolveCondition(a.lead))?.conditions;
      const page = await listFilteredChats(acct, viewFor(f, a), conditions, more ? (server?.next ?? undefined) : undefined, a.member);
      setServer((cur) => ({ chats: more ? [...(cur?.chats ?? []), ...page.contacts] : page.contacts, next: page.nextPage, loading: false }));
    } catch (e) {
      setServer({ chats: [], next: null, loading: false });
      showAlert(t('inbox.actionFailed'), describeCrmError(e));
    }
  };

  // A view restored from the address that the server answers (Closed, My chats…): ask for it once the page is up.
  useEffect(() => {
    void runServer(filter, adv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Web: keep the address in step with what is open (replacing the current entry, so Back still
  // leaves the inbox in one step), and follow the address when it changes by itself (Back / Forward).
  const place: Place = {
    chat: openId ?? undefined,
    view: filter === 'needs' ? undefined : filter,
    scope: scopeFrom(adv.view.assignment),
    broadcast: filter === 'broadcasts' ? (openBroadcast ?? undefined) : undefined,
  };
  const wantKey = placeKey(place);
  const haveKey = placeKey(urlPlace);
  const placeRef = useRef({ wantKey, place, adv });
  const written = useRef(new Set<string>());
  useEffect(() => {
    placeRef.current = { wantKey, place, adv };
  });
  useEffect(() => {
    if (Platform.OS !== 'web' || wantKey === haveKey) return;
    written.current.add(wantKey);
    try {
      router.setParams({ chat: place.chat, view: place.view, scope: place.scope, broadcast: place.broadcast });
    } catch {
      // The address just stays as it was; the inbox itself is unaffected.
      written.current.delete(wantKey);
    }
    // Only when what is open changes (the address catching up must not write again).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wantKey]);
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const cur = placeRef.current;
    // Our own change arriving in the address: nothing to do.
    if (haveKey === cur.wantKey) return written.current.clear();
    if (written.current.delete(haveKey)) return;
    // The plain /inbox address (the menu's Inbox button) keeps what was open, and gets its address back.
    if (haveKey === placeKey({})) {
      written.current.add(cur.wantKey);
      try {
        router.setParams({ chat: cur.place.chat, view: cur.place.view, scope: cur.place.scope, broadcast: cur.place.broadcast });
      } catch {
        written.current.delete(cur.wantKey);
      }
      return;
    }
    // The address moved by itself (Back / Forward, an edited link): show what it says.
    const f = viewFrom(urlPlace.view);
    const sc = scopeFrom(urlPlace.scope);
    const nextAdv = scopeFrom(cur.adv.view.assignment) === sc ? cur.adv : { ...cur.adv, view: { ...cur.adv.view, assignment: sc } };
    /* eslint-disable react-hooks/set-state-in-effect */
    setOpenId(urlPlace.chat ?? null);
    setOpenBroadcast(urlPlace.broadcast ?? null);
    setFilter(f);
    if (nextAdv !== cur.adv) setAdv(nextAdv);
    /* eslint-enable react-hooks/set-state-in-effect */
    void runServer(f, nextAdv);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [haveKey]);

  // Date range: the server lists chats newest first and pages by `last_seen`, so the list can start
  // right at the end of the period and bring 15 at a time (more as you scroll) — no paging through
  // newer chats first, however far back the period is.
  const rangeStart = rangeFrom(range, custom);
  const rangeEnd = range === 'custom' && custom.to ? Math.floor((dayStart(custom.to) + 86400_000) / 1000) : undefined;
  const [ranged, setRanged] = useState<{ chats: Chat[]; next: number | null; loading: boolean } | null>(null);
  const rangeKey = rangeStart === null ? '' : `${rangeStart}|${rangeEnd}|${filter}|${JSON.stringify(adv)}`;
  const rangeSeq = useRef(0);
  const loadRange = async (more: boolean) => {
    if (!acct || rangeStart === null) return;
    const seq = more ? rangeSeq.current : ++rangeSeq.current;
    const cursor = more ? (ranged?.next ?? undefined) : rangeEnd;
    if (more && (cursor === undefined || ranged?.loading)) return;
    try {
      const conditions = (await resolveCondition(adv.lead))?.conditions;
      if (seq !== rangeSeq.current) return;
      setRanged((cur) => ({ chats: more ? (cur?.chats ?? []) : [], next: cur?.next ?? null, loading: true }));
      // Bring 15 chats from the period per load. Pages aren't strictly in date order, so an older
      // chat in a page doesn't end the period; only a page with nothing in it does.
      const end = rangeEnd ? rangeEnd * 1000 : Infinity;
      const found: Chat[] = [];
      let next: number | null | undefined = cursor;
      let done = false;
      for (let i = 0; i < 12 && found.length < 15; i += 1) {
        // The plain list sends no "not archived" condition (archived chats are left out here instead):
        // with it, the server skips chats that were never archived or unarchived.
        const view = { ...viewFor(filter, adv) };
        if (view.archived === 'unarchived') delete view.archived;
        const page = await listFilteredChats(acct, view, conditions, next ?? undefined, adv.member, 30);
        if (seq !== rangeSeq.current) return;
        const inside = page.contacts.filter(
          (c) => asMs(c.last_seen) >= rangeStart && asMs(c.last_seen) < end && (filter === 'archived' || !c.chat_metadata?.archived),
        );
        found.push(...inside);
        next = page.nextPage;
        if (!next || (page.contacts.length && !inside.length && page.contacts.every((c) => asMs(c.last_seen) < rangeStart))) {
          done = true;
          break;
        }
      }
      setRanged((cur) => {
        const have = more ? (cur?.chats ?? []) : [];
        const add = found.filter((c) => !have.some((x) => x.id === c.id));
        return { chats: [...have, ...add].sort((x, y) => asMs(y.last_seen) - asMs(x.last_seen)), next: done ? null : (next ?? null), loading: false };
      });
    } catch (e) {
      if (seq !== rangeSeq.current) return;
      setRanged({ chats: [], next: null, loading: false });
      showAlert(t('inbox.actionFailed'), describeCrmError(e));
    }
  };
  useEffect(() => {
    if (!rangeKey) return;
    // A fetch: its state is set after the server answers (the linter can't see past the call).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadRange(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rangeKey, acct]);
  const rangeMode = rangeStart !== null && !!ranged;
  const rangeLoading = rangeMode && !!ranged?.loading;

  /** Every active filter, for the phone's Filters button. */
  const quickCount = advCount + (range !== 'all' ? 1 : 0) + (chans.length ? 1 : 0);

  // (The React Compiler memoizes this.)
  const list = (() => {
    // Archived chats live in their own view; the live list is kept current by the socket.
    const live = inbox.chats.filter((c) => !c.chat_metadata?.archived);
    // Server rows take live updates (read state, archive…) from the socket's copy.
    // Search and server rows take live updates (tags, read state, archive…) from the store's copy.
    const fresh = (c: Chat) => inbox.chats.find((x) => x.id === c.id) ?? c;
    const base = results ? results.map(fresh) : rangeMode ? (ranged?.chats ?? []).map(fresh) : serverMode ? (server?.chats ?? []).map(fresh) : live;
    const shown = base.filter((c) =>
      filter === 'needs' && !results
        ? needsReply(c, inbox.threads[c.id], inbox.lasts?.[c.id])
        : filter === 'unread'
        ? (c.chat_metadata?.unread ?? 0) > 0 || c.chat_metadata?.marked_as_unread
        : filter === 'tagmango'
          ? isTm(c)
          : filter === 'open'
          ? !c.chat_metadata?.closed && !c.chat_metadata?.marked_as_done
          : filter === 'closed'
            ? !!(c.chat_metadata?.closed || c.chat_metadata?.marked_as_done)
            : true,
    ).filter((c) => inRange(c.last_seen, range, custom) && (!chans.length || chans.some((id) => onChannel(c, id))));
    // Pinned first, in pin order; then, if asked, the ones waiting longest for us.
    const rank = (c: Chat) => (pins.includes(c.id) ? pins.indexOf(c.id) : Number.MAX_SAFE_INTEGER);
    const waitedSince = (c: Chat) =>
      needsReply(c, inbox.threads[c.id], inbox.lasts?.[c.id]) ? lastFromCustomer(c, inbox.threads[c.id]) || Number.MAX_SAFE_INTEGER : Number.MAX_SAFE_INTEGER;
    return [...shown].sort((a, b) => rank(a) - rank(b) || (sort === 'waiting' ? waitedSince(a) - waitedSince(b) : 0));
  })();

  // Tab counts, from the live list: the chats loaded so far. Shown with a "+" (or "…" before the
  // server has answered) until every chat is loaded; see components/inbox/counts.
  const cs = countState(inbox);
  const counts = (() => {
    const live = inbox.chats.filter((c) => !c.chat_metadata?.archived);
    return {
      needs: live.filter((c) => needsReply(c, inbox.threads[c.id], inbox.lasts?.[c.id])).length,
      unread: live.filter((c) => (c.chat_metadata?.unread ?? 0) > 0 || c.chat_metadata?.marked_as_unread).length,
      unassigned: live.filter((c) => !c.agent).length,
      tagmango: tm.connected ? live.filter(isTm).length : 0,
    };
  })();

  // The first rows load their newest message straight away (web lists don't always report what's on screen).
  const firstIds = list.slice(0, 25).map((c) => c.id).join(',');
  useEffect(() => {
    if (!acct) return;
    for (const c of list.slice(0, 25)) ensureLastMessage(acct, c);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [acct, firstIds]);

  // The connection heals itself in the background, quietly: retry after 3 s, then a little longer each time (max 30 s).
  const retries = useRef(0);
  useEffect(() => {
    if (inbox.state === 'connected') {
      retries.current = 0;
      return;
    }
    if (inbox.state === 'connecting' && retries.current === 0) return;
    const wait = Math.min(30_000, 3_000 * 2 ** retries.current);
    const id = setTimeout(() => {
      retries.current += 1;
      reconnectInboxes();
    }, wait);
    return () => clearTimeout(id);
  }, [inbox.state]);

  const pickFilter = (f: Filter) => {
    setFilter(f);
    void runServer(f, adv);
  };

  // A typed number with no chat yet: offer to start one (contact + template, as no session is open).
  const typedPhone = phoneQuery(search);
  const noMatch = !!typedPhone && results !== null && !results.some((c) => identifierOf(c).replace(/\D/g, '').endsWith(typedPhone.local));
  const [newChat, setNewChat] = useState<{ phone: string } | null>(null);

  // Only the latest search may show its results (an older, slower reply is dropped).
  const searchSeq = useRef(0);
  const runSearch = async (q: string) => {
    setSearch(q);
    saveSearch(acct, q);
    const n = ++searchSeq.current;
    if (!acct || q.trim().length < 2) return setResults(null);
    const found = await searchChats(acct, q.trim()).catch(() => []);
    if (n === searchSeq.current) setResults(found);
  };
  // A search kept from before a refresh runs again once the page is back.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (search.trim().length >= 2) void runSearch(search);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);


  const status = inbox.state === 'connected' ? t('inbox.live') : inbox.state === 'error' ? inbox.error || t('inbox.offline') : t('inbox.connecting');

  // "My chats" and "Unassigned" (the filter column's groups) are part of the title, so the list says whose chats it shows.
  const scopeNow = filter === 'mine' ? undefined : filter === 'unassigned' ? undefined : scopeFrom(adv.view.assignment);
  const scopeTitle = scopeNow === 'me' ? t('inbox.myChats') : scopeNow === 'none' ? t('inbox.filter.unassigned') : '';
  const viewTitle = !scopeTitle || filter === 'broadcasts' ? t(viewLabel(filter)) : filter === 'all' ? scopeTitle : `${scopeTitle} · ${t(viewLabel(filter))}`;
  // What an empty list says: about the view that is open, never "No chats yet" when chats exist elsewhere.
  const mineNow = filter === 'mine' || scopeNow === 'me';
  const narrowed = viewCount - (adv.view.assignment ? 1 : 0) > 0 || leadCount > 0 || !!adv.member || range !== 'all' || chans.length > 0;
  const emptyText: { title: string; body?: string } = narrowed
    ? { title: t('inbox.emptyFiltered'), body: t('inbox.emptyFilteredBody') }
    : filter === 'archived'
      ? { title: t('inbox.emptyArchived') }
      : mineNow
        ? { title: t('inbox.emptyMine'), body: t('inbox.emptyMineBody') }
        : filter === 'unassigned' || scopeNow === 'none'
          ? { title: t('inbox.emptyUnassigned') }
          : filter === 'closed'
            ? { title: t('inbox.emptyClosed') }
            : filter === 'unread'
              ? { title: t('inbox.emptyUnread') }
              : filter === 'tagmango'
                ? { title: t('inbox.emptyTagmango') }
                : filter === 'open'
                  ? { title: t('inbox.emptyOpen') }
                  : { title: t('inbox.empty'), body: t('inbox.emptyBody') };
  const viewN = filter === 'needs' ? counts.needs : filter === 'unread' ? counts.unread : filter === 'unassigned' ? counts.unassigned : 0;
  const deskHeader = desktop ? (
    <View style={[styles.deskHead, { borderBottomColor: colors.border, backgroundColor: colors.surface }]}>
      {/* Above the search box, so the ⋮ menu that drops over it is fully visible. */}
      <Row gap={6} style={{ alignItems: 'center', position: 'relative', zIndex: 5 }}>
        <Pressable onPress={toggleRail} hitSlop={6} style={styles.iconBtn} {...iconButton(railOpen ? 'Hide filters' : 'Show filters')}>
          {railOpen ? <PanelLeftClose size={18} color={colors.textMuted} /> : <PanelLeftOpen size={18} color={colors.textMuted} />}
        </Pressable>
        <Text variant="bodyStrong" numberOfLines={1} style={{ flex: 1, fontSize: 16 }}>
          {viewTitle}
          {viewN && cs.ready ? <Text tone="muted" style={{ fontSize: 14 }}>{`  ${countText(viewN, cs)}`}</Text> : null}
        </Text>
        <View style={{ position: 'relative' }}>
          <Pressable nativeID="inbox-list-menu-sort" onPress={() => setHeadMenu((m) => (m === 'sort' ? null : 'sort'))} hitSlop={6} style={[styles.iconBtn, sort === 'waiting' && { backgroundColor: colors.primarySoft }]} {...iconButton('Sort')}>
            <ArrowDownUp size={17} color={sort === 'waiting' ? colors.primary : colors.textMuted} />
          </Pressable>
          {sortOpen ? (
            <View nativeID="inbox-list-menu" style={[styles.menu, shadow.floating, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              <Text variant="caption" weight="600" tone="faint" style={{ paddingHorizontal: 12, paddingVertical: 6 }}>
                {t('inbox.sortBy', { defaultValue: 'Sort by' })}
              </Text>
              {(
                [
                  ['newest', t('inbox.sortNewest', { defaultValue: 'Newest message first' })],
                  ['waiting', t('inbox.sortWaiting', { defaultValue: 'Waiting longest for reply' })],
                ] as const
              ).map(([k, label]) => (
                <Pressable
                  key={k}
                  onPress={() => {
                    setSort(k);
                    setHeadMenu(null);
                  }}
                  style={(st) => [styles.menuItem, (hov(st) || sort === k) && { backgroundColor: colors.surfaceAlt }]}
                >
                  <Text variant="caption" style={{ fontWeight: sort === k ? '700' : '500', color: sort === k ? colors.primaryText : colors.text }}>
                    {label}
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
        <View style={{ position: 'relative' }}>
          <Pressable nativeID="inbox-list-menu-more" onPress={() => setHeadMenu((m) => (m === 'more' ? null : 'more'))} hitSlop={6} style={styles.iconBtn} {...iconButton('More')}>
            <EllipsisVertical size={17} color={colors.textMuted} />
          </Pressable>
          {listMenu ? (
            <View nativeID="inbox-list-menu" style={[styles.menu, shadow.floating, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              {[
                { label: t('inbox.selectChats'), icon: <Check size={15} color={colors.text} />, on: () => list[0] && toggleSelect(list[0]) },
                { label: t('trash.title'), icon: <Trash2 size={15} color={colors.text} />, on: () => router.push('/(app)/trash') },
              ].map((x) => (
                <Pressable
                  key={x.label}
                  onPress={() => {
                    setHeadMenu(null);
                    x.on();
                  }}
                  style={(st) => [styles.menuItem, { flexDirection: 'row', gap: 8, alignItems: 'center' }, hov(st) && { backgroundColor: colors.surfaceAlt }]}
                >
                  {x.icon}
                  <Text variant="caption">{x.label}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>
      </Row>
      <View style={[styles.deskSearch, { backgroundColor: colors.surfaceAlt, borderRadius: radius.md }]}>
        <SearchIcon size={15} color={colors.textFaint} />
        <TextInput
          value={search}
          onChangeText={(q) => void runSearch(q)}
          placeholder={filter === 'broadcasts' ? t('inbox.searchBroadcasts', { defaultValue: 'Search broadcasts by name' }) : t('inbox.search')}
          placeholderTextColor={colors.textFaint}
          style={[styles.deskInput, { color: colors.text }]}
        />
        {search ? (
          <Pressable onPress={() => void runSearch('')} hitSlop={8}>
            <X size={15} color={colors.textFaint} />
          </Pressable>
        ) : null}
      </View>
      {pickedTags.length ? (
        <Row gap={6} style={{ flexWrap: 'wrap' }}>
          {pickedTags.map((id) => {
            const tg = allTags.data?.find((x) => x.id === id);
            return <Chip key={id} small selected color={tg?.color} label={`${tg?.name ?? '…'}  ×`} onPress={() => toggleTagFilter(id)} />;
          })}
        </Row>
      ) : null}
    </View>
  ) : null;

  const listPane = (
    <View style={{ flex: 1, backgroundColor: colors.background }}>
      {deskHeader}
      {filter === 'broadcasts' ? (
        <BroadcastList
          // Only the desktop header has a search box in this view.
          query={desktop ? search : undefined}
          selected={openBroadcast}
          onOpen={(id) => (desktop ? setOpenBroadcast(id) : router.push({ pathname: '/(app)/broadcast/[id]', params: { id } }))}
        />
      ) : (
        <ChatList
          desktop={desktop}
          data={list}
          extraData={aiChats.stamp}
          refreshing={pulling}
          onRefresh={async () => {
            if (!acct) return;
            setPulling(true);
            reconnectInboxes();
            await loadChats(acct, true).catch(() => undefined);
            if (serverMode) await runServer(filter, adv);
            setPulling(false);
          }}
          keyExtractor={(c) => c.id}
          // Rows on screen fetch their newest message (template text, ticks) when the chat isn't loaded.
          onViewableItemsChanged={onViewable}
          viewabilityConfig={VIEWABILITY}
          // Room under the last row, so the floating "New chat" button never sits on it.
          contentContainerStyle={{ paddingBottom: TAB_BAR_SPACE + 76 }}
          onEndReached={async () => {
            if (rangeMode) {
              if (!results) void loadRange(true);
              return;
            }
            if (serverMode) {
              if (server?.next && !server.loading) void runServer(filter, adv, true);
              return;
            }
            if (!acct || results || more || inbox.nextPage === null) return;
            // Short views (Needs reply, Unread) would otherwise page through every chat ever: stop at the recent ones.
            if ((filter === 'needs' || filter === 'unread') && inbox.chats.length >= 300) return;
            setMore(true);
            await loadChats(acct).catch(() => undefined);
            setMore(false);
          }}
          onEndReachedThreshold={0.4}
          ListHeaderComponent={
            <View>
              {desktop ? null : (
              <Hero
                top={<AccountPill inPage />}
                title={t('inbox.title')}
                subtitle={
                  inbox.state !== 'connected'
                    ? status
                    : !cs.ready
                      ? t('common.loading')
                      : counts.needs
                        ? countInSentence(t('inbox.needsCount', { count: counts.needs }), counts.needs, cs)
                        : t('inbox.caughtUp')
                }
                right={
                  desktop ? (
                    <HeroButton label={t('trash.title')} onPress={() => router.push('/(app)/trash')}>
                      <Trash2 size={16} color={colors.onHero} />
                    </HeroButton>
                  ) : undefined
                }
                overlap={<SearchField value={search} onChangeText={(q) => void runSearch(q)} placeholder={t('inbox.search')} elevated />}
              />
              )}
              <View style={{ paddingHorizontal: 12, paddingTop: 8 }}><GetStarted /></View>
              <PushPrompt />
              {/* Four tabs with counts; everything rarer is behind Filters. Desktop: the filter column. */}
              {desktop ? null : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.filters}>
                <Pressable
                  onPress={() => setViewsOpen(true)}
                  accessibilityRole="button"
                  accessibilityLabel={t('inbox.filters')}
                  style={[styles.advBtn, { backgroundColor: quickCount || MORE_VIEWS.includes(filter) ? colors.primary : colors.surface, borderColor: colors.border }]}
                >
                  <ListFilter size={15} color={quickCount || MORE_VIEWS.includes(filter) ? colors.onPrimary : colors.text} />
                  <Text style={{ color: quickCount || MORE_VIEWS.includes(filter) ? colors.onPrimary : colors.text, fontSize: 12, fontWeight: '700' }}>
                    {MORE_VIEWS.includes(filter) ? t(viewLabel(filter)) : t('inbox.filters')}
                    {quickCount ? ` · ${quickCount}` : ''}
                  </Text>
                </Pressable>
                {(tm.connected ? [...TABS, 'tagmango' as Filter] : TABS).map((f) => {
                  const n = f === 'needs' ? counts.needs : f === 'unread' ? counts.unread : f === 'tagmango' ? counts.tagmango : 0;
                  return <Chip key={f} small label={n && cs.ready ? `${t(viewLabel(f))} · ${countText(n, cs)}` : t(viewLabel(f))} selected={filter === f} onPress={() => pickFilter(f)} />;
                })}
              </ScrollView>
              )}
              {noMatch && typedPhone ? (
                <Pressable
                  onPress={() => setNewChat({ phone: typedPhone.intl })}
                  style={[styles.newChat, { backgroundColor: colors.primarySoft, borderRadius: radius.md }]}
                >
                  <UserPlus size={18} color={colors.primary} />
                  <View style={{ flex: 1 }}>
                    <Text variant="bodyStrong" tone="primary">
                      {t('inbox.newChatWith', { phone: formatPhone(typedPhone.intl) })}
                    </Text>
                    <Text variant="caption" tone="muted">
                      {t('inbox.newChatHint')}
                    </Text>
                  </View>
                </Pressable>
              ) : null}
            </View>
          }
          renderItem={({ item: c }) => {
            const signal = signalColors(colors);
            const unread = c.chat_metadata?.unread ?? 0;
            const flagged = unread > 0 || !!c.chat_metadata?.marked_as_unread;
            const isSelected = selected.has(c.id);
            const preview = previewOf(c, inbox.threads[c.id], inbox.lasts?.[c.id], lookup);
            // Waiting on us: how long WhatsApp still allows a free reply (24 hours from their message).
            // The reply window: 24 hours from the customer's last message. Shown while it is open, and once it has
            // closed on a chat still waiting for us.
            // A time later than now isn't a real message time (some live updates carry one): treat it as unknown.
            const rawAt = lastFromCustomer(c, inbox.threads[c.id]);
            const custAt = rawAt && rawAt <= now / 1000 + 60 ? rawAt : 0;
            const windowLeft = custAt ? Math.min(DAY, custAt + DAY - now / 1000) : 0;
            const waiting = !!custAt && (windowLeft > 0 || needsReply(c, inbox.threads[c.id], inbox.lasts?.[c.id]));
            const agentName = c.agent ? (team.data?.find((m) => m.userId === c.agent)?.name.split(' ')[0] ?? '') : '';
            return (
              <Pressable
                onPress={() => (selecting ? toggleSelect(c) : desktop ? setOpenId(c.id) : router.push({ pathname: '/(app)/chat/[id]', params: { id: c.id } }))}
                onLongPress={() => toggleSelect(c)}
                delayLongPress={300}
                style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
                  styles.row,
                  desktop && styles.rowDesk,
                  desktop && hovered && !(isSelected || openId === c.id) && { backgroundColor: colors.surfaceAlt },
                  { backgroundColor: isSelected || (desktop && openId === c.id) ? colors.primarySoft : pressed ? colors.surfaceAlt : 'transparent' },
                ]}
              >
                <View>
                  <Avatar name={nameOf(c)} uri={c.profile?.whatsapp?.profile_pic} size={desktop ? 40 : 46} />
                  {isSelected ? (
                    <View style={[styles.check, { backgroundColor: colors.primary, borderColor: colors.surface }]}>
                      <Check size={12} color={colors.onPrimary} strokeWidth={3} />
                    </View>
                  ) : null}
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <Row style={{ justifyContent: 'space-between' }}>
                    <Text variant="bodyStrong" numberOfLines={1} style={{ flex: 1, fontWeight: flagged ? '700' : '500' }}>
                      {nameOf(c)}
                    </Text>
                    <AiChatBadge chat={aiChats.find(identifierOf(c))} />
                    {tm.find(identifierOf(c)) ? (
                      <View style={[styles.pill, { backgroundColor: colors.surfaceAlt, marginHorizontal: 4 }]}>
                        <Text style={{ fontSize: 11, fontWeight: '600', color: colors.textMuted }}>TagMango</Text>
                      </View>
                    ) : null}
                    {c.chat_metadata?.blocked?.incoming || c.chat_metadata?.blocked?.outgoing ? (
                      <Ban size={13} color={colors.danger} style={{ marginHorizontal: 4 }} />
                    ) : null}
                    {pins.includes(c.id) ? <Pin size={13} color={colors.textFaint} style={{ marginHorizontal: 4 }} /> : null}
                    {desktop && waiting ? (
                      <View style={[styles.pill, styles.pillDesk, { backgroundColor: windowLeft > 0 ? colors.successSoft : colors.warningSoft }]}>
                        {windowLeft > 0 ? <Clock3 size={10} color={colors.success} /> : null}
                        <Text style={{ fontSize: 10.5, fontWeight: '700', color: windowLeft > 0 ? colors.success : colors.warning }}>
                          {windowLeft > 0 ? `${Math.max(1, Math.floor(windowLeft / 3600))}h` : t('inbox.templateOnly')}
                        </Text>
                      </View>
                    ) : null}
                    <Text variant="micro" style={{ color: flagged ? signal.text : colors.textFaint, letterSpacing: 0, fontVariant: ['tabular-nums'] }}>
                      {when(lastAt(c, inbox.threads[c.id], inbox.lasts?.[c.id]), t('inbox.yesterday'))}
                    </Text>
                  </Row>
                  <Row style={{ justifyContent: 'space-between' }}>
                    {preview.status ? (
                      <View style={{ marginEnd: 4 }}>
                        <StatusTicks status={preview.status} pending={preview.pending} color={colors.textFaint} size={15} />
                      </View>
                    ) : null}
                    <Text variant="caption" tone={flagged ? 'default' : 'muted'} numberOfLines={1} style={{ flex: 1 }}>
                      {preview.text}
                    </Text>
                    {flagged ? (
                      <View style={[styles.badge, { backgroundColor: signal.bg }]} accessibilityLabel={unread ? t('inbox.unreadCount', { count: unread, defaultValue: '{{count}} unread' }) : t('inbox.markedUnread', { defaultValue: 'Marked unread' })}>
                        <Text style={{ color: signal.on, fontSize: 11, fontWeight: '700', fontVariant: ['tabular-nums'] }}>{unread || '•'}</Text>
                      </View>
                    ) : null}
                  </Row>
                  {(!desktop && waiting) || agentName ? (
                    <Row gap={6} style={{ flexWrap: 'wrap' }}>
                      {!desktop && waiting ? (
                        <View style={[styles.pill, { backgroundColor: windowLeft > 0 ? colors.successSoft : colors.warningSoft }]}>
                          <Text style={{ fontSize: 11, fontWeight: '700', color: windowLeft > 0 ? colors.success : colors.warning }}>
                            {windowLeft > 0 ? t('inbox.replyWithin', { hours: Math.max(1, Math.floor(windowLeft / 3600)) }) : t('inbox.templateOnly')}
                          </Text>
                        </View>
                      ) : null}
                      {agentName ? (
                        <View style={[styles.pill, { backgroundColor: colors.surfaceAlt }]}>
                          <Text style={{ fontSize: 11, fontWeight: '700', color: colors.textMuted }} numberOfLines={1}>
                            {t('inbox.handledBy', { name: agentName })}
                          </Text>
                        </View>
                      ) : null}
                    </Row>
                  ) : null}
                  <ContactChips hash={c.custom_field_hash as Record<string, unknown> | undefined} tags={c.tags} max={desktop ? 2 : 3} />
                </View>
              </Pressable>
            );
          }}
          ItemSeparatorComponent={() => <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: colors.border, marginStart: desktop ? 64 : 74 }} />}
          ListEmptyComponent={
            !inbox.loaded || (serverMode && server?.loading && !server.chats.length && !results) ? (
              <ChatRowsSkeleton desktop={desktop} />
            ) : (
              <View style={[{ margin: 16 }, shadow.card]}>
                {filter === 'needs' && !results && !narrowed && !scopeNow ? (
                  <EmptyState
                    icon={<CheckCheck size={26} color={colors.primaryText} />}
                    title={t('inbox.caughtUpTitle')}
                    body={t('inbox.caughtUpBody')}
                    action={t('inbox.seeAll')}
                    onAction={() => pickFilter('all')}
                  />
                ) : owner && !results && waChannels.data && !waChannels.data.length ? (
                  // A new workspace: no number yet, so say what to do instead of "no chats".
                  <EmptyState
                    icon={<MessageCircle size={26} color={colors.primaryText} />}
                    title={t('inbox.noNumberTitle')}
                    body={t('inbox.noNumberBody')}
                    action={t('getStarted.connectNumber')}
                    onAction={() => router.push('/(app)/channels')}
                  />
                ) : (
                  <EmptyState
                    icon={<MessageCircle size={26} color={colors.primaryText} />}
                    title={results ? t('inbox.noResults') : filter === 'needs' && !narrowed ? t('inbox.caughtUpTitle') : emptyText.title}
                    body={results ? undefined : filter === 'needs' && !narrowed ? undefined : emptyText.body}
                  />
                )}
              </View>
            )
          }
          ListFooterComponent={
            rangeLoading ? (
              <Row gap={8} style={{ padding: 16, justifyContent: 'center', alignItems: 'center' }}>
                <ActivityIndicator color={colors.primary} />
                <Text variant="caption" tone="muted">
                  {t('inbox.loadingPeriod')}
                </Text>
              </Row>
            ) : more ? (
              <ActivityIndicator style={{ padding: 16 }} color={colors.primary} />
            ) : undefined
          }
        />
      )}
      {/* Phone: New chat, then the chat opens (with Send template). */}
      {!desktop && !selecting ? (
        <Pressable
          onPress={() => setAskNumber(true)}
          accessibilityLabel={t('inbox.newChat', { defaultValue: 'New chat' })}
          style={[styles.newBtn, shadow.floating, { backgroundColor: colors.primary, bottom: TAB_BAR_SPACE + 14 }]}
        >
          <Plus size={17} color={colors.onPrimary} />
          <Text style={{ color: colors.onPrimary, fontWeight: '700', fontSize: 13.5 }}>{t('inbox.newChat', { defaultValue: 'New chat' })}</Text>
        </Pressable>
      ) : null}
      {!desktop && askNumber ? (
        <Sheet open onClose={() => setAskNumber(false)} title={t('inbox.newChat', { defaultValue: 'New chat' })}>
          <NewChatPanel
            compact
            onClose={() => setAskNumber(false)}
            onStart={(chatId) => {
              setAskNumber(false);
              router.push({ pathname: '/(app)/chat/[id]', params: { id: chatId } });
            }}
            findChat={(intl) => inbox.chats.find((c) => phoneKey(identifierOf(c) ?? '') === phoneKey(intl))?.id}
          />
        </Sheet>
      ) : null}
      {desktop && !selecting ? (
        <Pressable onPress={() => setAskNumber(true)} style={[styles.newBtn, shadow.floating, { backgroundColor: colors.primary }]}>
          <Plus size={17} color={colors.onPrimary} />
          <Text style={{ color: colors.onPrimary, fontWeight: '700', fontSize: 13.5 }}>{t('inbox.newChat', { defaultValue: 'New chat' })}</Text>
        </Pressable>
      ) : null}
      {viewsOpen ? (
        <Sheet open onClose={() => setViewsOpen(false)} title={t('inbox.filters')}>
          <View style={{ gap: 4 }}>
            <Text variant="caption" weight="600" tone="faint">
              {t('inbox.moreViews')}
            </Text>
            <Row gap={6} style={{ flexWrap: 'wrap', marginBottom: 10 }}>
              {MORE_VIEWS.map((f) => (
                <Chip
                  key={f}
                  label={f === 'unassigned' && counts.unassigned && cs.ready ? `${t(viewLabel(f))} · ${countText(counts.unassigned, cs)}` : t(viewLabel(f))}
                  selected={filter === f}
                  onPress={() => {
                    setViewsOpen(false);
                    pickFilter(filter === f ? 'all' : f);
                  }}
                />
              ))}
            </Row>
            {/* The same quick filters as the desktop filter column. */}
            {(team.data?.length ?? 0) > 1 ? (
              <>
                <Text variant="caption" weight="600" tone="faint">
                  {t('inbox.teamMember')}
                </Text>
                <Row gap={6} style={{ flexWrap: 'wrap', marginBottom: 10 }}>
                  {(team.data ?? []).map((m) => (
                    <Chip key={m.userId} label={m.name} selected={adv.member === m.userId} onPress={() => setMember(adv.member === m.userId ? undefined : m.userId)} />
                  ))}
                </Row>
              </>
            ) : null}
            {allTags.data?.length ? (
              <>
                <Text variant="caption" weight="600" tone="faint">
                  {t('nav.tags')}
                </Text>
                <Row gap={6} style={{ flexWrap: 'wrap', marginBottom: 10 }}>
                  {allTags.data.map((tg) => (
                    <Chip key={tg.id} label={tg.name} color={tg.color} selected={pickedTags.includes(tg.id)} onPress={() => toggleTagFilter(tg.id)} />
                  ))}
                </Row>
              </>
            ) : null}
            {channelList.length > 1 ? (
              <>
                <Text variant="caption" weight="600" tone="faint">
                  {t('inbox.channels')}
                </Text>
                <Row gap={6} style={{ flexWrap: 'wrap', marginBottom: 10 }}>
                  {channelList.map((c) => (
                    <Chip
                      key={c.id}
                      label={c.label}
                      selected={chans.includes(c.id)}
                      onPress={() => setChans((cur) => (cur.includes(c.id) ? cur.filter((x) => x !== c.id) : [...cur, c.id]))}
                    />
                  ))}
                </Row>
              </>
            ) : null}
            <Text variant="caption" weight="600" tone="faint">
              {t('inbox.dateRange')}
            </Text>
            <Row gap={6} style={{ flexWrap: 'wrap', marginBottom: range === 'custom' ? 8 : 10 }}>
              {RANGES.map((r) => (
                <Chip key={r} label={t(`inbox.range.${r}`)} selected={range === r} onPress={() => setRange(r)} />
              ))}
            </Row>
            {range === 'custom' ? (
              <Row gap={8} style={{ marginBottom: 10 }}>
                <DateField value={custom.from} max={custom.to} placeholder={t('inbox.range.from')} onChange={(v) => setCustom((c) => ({ ...c, from: v }))} />
                <DateField value={custom.to} min={custom.from} placeholder={t('inbox.range.to')} onChange={(v) => setCustom((c) => ({ ...c, to: v }))} />
              </Row>
            ) : null}
            {[
              { key: 'chat', icon: <ListFilter size={18} color={colors.text} />, label: t('inbox.chatFilters'), hint: t('inbox.chatFiltersHint'), n: viewCount, on: () => setAdvOpen(true) },
              { key: 'lead', icon: <UsersRound size={18} color={colors.text} />, label: t('inbox.contactFilters'), hint: t('inbox.contactFiltersHint'), n: leadCount, on: () => setLeadOpen(true) },
            ].map((x) => (
              <Pressable
                key={x.key}
                onPress={() => {
                  setViewsOpen(false);
                  x.on();
                }}
                style={({ pressed }) => [styles.memberRow, { borderRadius: radius.md, backgroundColor: pressed ? colors.surfaceAlt : 'transparent' }]}
              >
                {x.icon}
                <View style={{ flex: 1 }}>
                  <Text variant="bodyStrong">{x.label}</Text>
                  <Text variant="caption" tone="muted">
                    {x.hint}
                  </Text>
                </View>
                {x.n ? <Chip small label={String(x.n)} selected /> : null}
              </Pressable>
            ))}
            {advCount || MORE_VIEWS.includes(filter) || range !== 'all' || chans.length ? (
              <Button
                variant="secondary"
                title={t('inbox.clearFilters')}
                onPress={() => {
                  setViewsOpen(false);
                  setAdv(EMPTY_INBOX_FILTER);
                  setFilter('needs');
                  setRange('all');
                  setCustom({ from: '', to: '' });
                  setChans([]);
                  setServer(null);
                }}
              />
            ) : null}
          </View>
        </Sheet>
      ) : null}
      <FilterSheet
        open={leadOpen}
        value={adv.lead}
        title={t('inbox.contactFilters')}
        onClose={() => setLeadOpen(false)}
        onApply={(lead) => {
          const next = { ...adv, lead };
          setAdv(next);
          setLeadOpen(false);
          void runServer(filter, next);
        }}
      />
      {advOpen ? (
        <InboxFilterSheet
          value={adv}
          onClose={() => setAdvOpen(false)}
          onApply={(a) => {
            // This sheet holds the inbox views; contact conditions stay as they are.
            a = { ...a, lead: adv.lead };
            setAdv(a);
            setAdvOpen(false);
            void runServer(filter, a);
          }}
        />
      ) : null}
      {selecting ? (
        <View style={[styles.bulkBar, shadow.floating, { backgroundColor: colors.surface, bottom: TAB_BAR_SPACE + 12 }]}>
          <Pressable onPress={() => setSelected(new Map())} hitSlop={10}>
            <X size={20} color={colors.textMuted} />
          </Pressable>
          <Text variant="bodyStrong" style={{ flex: 1 }}>
            {bulkBusy ? '…' : selected.size}
          </Text>
          <Pressable
            onPress={() => void bulkAction('markRead')}
            hitSlop={6}
            style={styles.bulkBtn}
            {...iconButton(t('inbox.markRead'))}
            disabled={bulkBusy}
          >
            <CheckCheck size={20} color={colors.text} />
          </Pressable>
          <Pressable
            onPress={() => void bulkAction(filter === 'archived' ? 'unarchive' : 'archive')}
            hitSlop={6}
            style={styles.bulkBtn}
            {...iconButton(t(filter === 'archived' ? 'inbox.unarchive' : 'inbox.archive'))}
            disabled={bulkBusy}
          >
            {filter === 'archived' ? <ArchiveRestore size={20} color={colors.text} /> : <Archive size={20} color={colors.text} />}
          </Pressable>
          <Pressable onPress={() => setBulkTransfer(true)} hitSlop={6} style={styles.bulkBtn} {...iconButton(t('inbox.transfer'))} disabled={bulkBusy}>
            <UserRoundCog size={20} color={colors.text} />
          </Pressable>
          <Pressable
            onPress={() => setBulkEdit('addTags')}
            hitSlop={6}
            style={styles.bulkBtn}
            {...iconButton(t('bulk.addTags'))}
            disabled={bulkBusy}
          >
            <TagIcon size={20} color={colors.primary} />
          </Pressable>
          <Pressable onPress={() => setBulkEdit(true)} hitSlop={6} style={styles.bulkBtn} {...iconButton(t('bulk.edit'))} disabled={bulkBusy}>
            <PencilLine size={20} color={colors.primary} />
          </Pressable>
          {/* A campaign to the picked chats' contacts (a chat's id is its contact's), as on Contacts. */}
          {canCampaign ? (
            <Pressable
              onPress={() => {
                const ids = [...selected.keys()];
                setSelected(new Map());
                router.push({ pathname: '/(app)/campaigns/new', params: { leadIds: ids.join(',') } });
              }}
              hitSlop={6}
              style={styles.bulkBtn}
              {...iconButton(t('camp.short'))}
              disabled={bulkBusy}
            >
              <Megaphone size={20} color={colors.primary} />
            </Pressable>
          ) : null}
          {selected.size === 1 ? (
            <Pressable onPress={() => setMenuFor([...selected.values()][0])} hitSlop={6} style={styles.bulkBtn} disabled={bulkBusy} {...iconButton(t('leads.moreActions'))}>
              <EllipsisVertical size={20} color={colors.text} />
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {bulkEdit ? (
        <BulkEditSheet
          ids={[...selected.keys()]}
          start={bulkEdit === 'addTags' ? 'addTags' : undefined}
          onClose={(changed) => {
            setBulkEdit(false);
            if (changed) {
              setSelected(new Map());
              if (acct) void loadChats(acct, true).catch(() => undefined);
              if (serverMode) void runServer(filter, adv);
            }
          }}
        />
      ) : null}
      {bulkTransfer ? (
        <Sheet open onClose={() => setBulkTransfer(false)} title={t('inbox.transferTo')} subtitle={t('bulk.chats', { count: selected.size })}>
          <View style={{ gap: 2 }}>
            {(team.data ?? []).map((m) => (
              <Pressable
                key={m.userId}
                onPress={() => {
                  setBulkTransfer(false);
                  void runBulk((c) => transferChat(acct!, c, m.userId));
                }}
                style={({ pressed }) => [styles.memberRow, { borderRadius: radius.md, backgroundColor: pressed ? colors.surfaceAlt : 'transparent' }]}
              >
                <Avatar name={m.name} size={34} />
                <Text variant="bodyStrong" style={{ flex: 1 }}>
                  {m.name}
                </Text>
              </Pressable>
            ))}
            {team.isLoading ? <ActivityIndicator color={colors.primary} style={{ padding: 16 }} /> : null}
          </View>
        </Sheet>
      ) : null}
      {newChat ? <NewChatSheet phone={newChat.phone} onClose={() => setNewChat(null)} /> : null}
      {menuFor && acct ? (
        <ChatActionsSheet
          acct={acct}
          chat={menuFor}
          title={nameOf(menuFor)}
          onClose={() => {
            setMenuFor(null);
            setSelected(new Map());
          }}
        />
      ) : null}
    </View>
  );

  const pane = desktop ? (
    <>
        {filter === 'broadcasts' && openBroadcast ? (
          <BroadcastThread key={openBroadcast} id={openBroadcast} onClose={() => setOpenBroadcast(null)} />
        ) : openId ? (
          <ChatView key={openId} id={openId} embedded />
        ) : (
          <View style={styles.noChat}>
            <Reveal style={{ alignItems: 'center', gap: 18, width: '100%', maxWidth: 520 }}>
              <BrandMark size={56} animated />
              <View style={{ alignItems: 'center', gap: 4 }}>
                <Text variant="h2">
                  {!cs.ready
                    ? t('common.loading')
                    : counts.needs
                      ? countInSentence(t('inbox.needsCount', { count: counts.needs }), counts.needs, cs)
                      : t('inbox.caughtUpTitle')}
                </Text>
                <Text tone="muted" center>
                  {t('inbox.pickChat')}
                </Text>
              </View>
              <Row gap={10} style={{ width: '100%' }}>
                {(
                  [
                    { f: 'needs', n: counts.needs, tone: colors.signalText },
                    { f: 'unread', n: counts.unread, tone: colors.primary },
                    { f: 'unassigned', n: counts.unassigned, tone: colors.textMuted },
                  ] as { f: Filter; n: number; tone: string }[]
                ).map((x) => (
                  <Pressable
                    key={x.f}
                    onPress={() => pickFilter(x.f)}
                    style={({ pressed }) => [
                      styles.paneTile,
                      { backgroundColor: colors.surface, borderRadius: radius.lg, borderColor: filter === x.f ? colors.primary : colors.border, opacity: pressed ? 0.8 : 1 },
                    ]}
                  >
                    <Text style={{ fontSize: 26, fontWeight: '800', color: x.tone, fontVariant: ['tabular-nums'] }}>{countText(x.n, cs)}</Text>
                    <Text variant="caption" tone="muted">
                      {t(viewLabel(x.f))}
                    </Text>
                  </Pressable>
                ))}
              </Row>
            </Reveal>
          </View>
        )}
    </>
  ) : null;

  // Desktop filter column, laid out, mine, unassigned), each
  // with the same states, then drop-down filters for team member, tags and date range.
  const scope = adv.view.assignment ?? 'all';
  const setView = (sc: 'all' | 'me' | 'none', f: Filter) => {
    const next = { ...adv, view: { ...adv.view, assignment: sc === 'all' ? undefined : sc } };
    setAdv(next);
    setFilter(f);
    void runServer(f, next);
  };
  const liveOpen = inbox.chats.filter((c) => !c.chat_metadata?.archived && !c.chat_metadata?.closed && !c.chat_metadata?.marked_as_done).length;
  const STATES: { f: Filter; label: string; n?: number; icon?: React.ReactNode }[] = [
    { f: 'open', label: t('inbox.filter.open'), n: liveOpen },
    { f: 'closed', label: t('inbox.filter.closed') },
    { f: 'needs', label: t('inbox.filter.needs'), n: counts.needs, icon: <MessageSquareDot size={14} color={colors.textFaint} /> },
    { f: 'unread', label: t('inbox.filter.unread'), n: counts.unread },
    { f: 'all', label: t('inbox.filter.all') },
    ...(tm.connected ? [{ f: 'tagmango' as Filter, label: 'TagMango', n: counts.tagmango }] : []),
  ];
  const groups: { sc: 'all' | 'me' | 'none'; label: string; icon: (c: string) => React.ReactNode }[] = [
    { sc: 'all', label: t('inbox.allChats'), icon: (c) => <MessageCircle size={17} color={c} /> },
    { sc: 'me', label: t('inbox.myChats'), icon: (c) => <UserRound size={17} color={c} /> },
    { sc: 'none', label: t('inbox.filter.unassigned'), icon: (c) => <UserX size={17} color={c} /> },
  ];
  const memberName = team.data?.find((m) => m.userId === adv.member)?.name;
  const tagNames = pickedTags.map((id) => allTags.data?.find((x) => x.id === id)?.name ?? '…');
  const shortDay = (d: string) => (d ? formatDay(new Date(`${d}T00:00:00`)) : '…');
  const rangeLabel = (r: DateRange) =>
    r === 'custom' && (custom.from || custom.to) ? `${shortDay(custom.from)} – ${shortDay(custom.to)}` : t(`inbox.range.${r}`);
  const filterRail = desktop && railOpen ? (
    <View style={[styles.filterCol, { borderEndColor: colors.border, backgroundColor: colors.surface }]}>
      <Row style={{ paddingHorizontal: 16, paddingTop: 16, paddingBottom: 12, alignItems: 'center' }}>
        <Text variant="h2" style={{ flex: 1 }} accessibilityRole="header">
          {t('inbox.title')}
        </Text>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }} accessibilityLabel={inbox.state === 'connected' ? t('inbox.live') : t('inbox.connecting')}>
          <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: inbox.state === 'connected' ? colors.success : colors.warning }} />
          <Text variant="caption" tone="muted">
            {inbox.state === 'connected' ? t('inbox.live') : inbox.state === 'error' ? t('inbox.reconnecting') : t('inbox.connecting')}
          </Text>
        </View>
      </Row>
      <ScrollView contentContainerStyle={{ paddingBottom: 16 }}>
        {groups.map((g) => {
          const openG = scope === g.sc && filter !== 'archived';
          return (
            <View key={g.sc} style={{ paddingHorizontal: 8 }}>
              <Pressable
                onPress={() => setView(g.sc, GROUP_KEEPS.includes(filter) ? filter : 'open')}
                accessibilityRole="button"
                accessibilityState={{ expanded: openG }}
                style={(st) => [styles.groupRow, { borderRadius: 12 }, hov(st) && { backgroundColor: colors.surfaceAlt }]}
              >
                {g.icon(openG ? colors.primary : colors.textMuted)}
                <Text variant="bodyStrong" style={{ flex: 1, fontSize: 14.5, color: colors.text }}>
                  {g.label}
                </Text>
                {openG ? <ChevronUp size={16} color={colors.textMuted} /> : <ChevronDown size={16} color={colors.textMuted} />}
              </Pressable>
              {openG ? (
                <View style={{ paddingBottom: 6 }}>
                  {STATES.map((v) => {
                    const on = filter === v.f;
                    return (
                      <Pressable
                        key={v.f}
                        onPress={() => setView(g.sc, v.f)}
                        accessibilityRole="button"
                        accessibilityState={{ selected: on }}
                        style={(st) => [styles.stateRow, { backgroundColor: on ? colors.primarySoft : hov(st) ? colors.surfaceAlt : 'transparent' }]}
                      >
                        <Text variant="caption" style={{ flex: 1, fontSize: 13.5, fontWeight: on ? '700' : '500', color: on ? colors.primaryText : colors.textMuted }}>
                          {v.label}
                        </Text>
                        {g.sc === 'all' && (v.n || (v.n !== undefined && !cs.ready)) ? (
                          <View
                            style={[
                              styles.stateCount,
                              { backgroundColor: on ? colors.primary : v.f === 'needs' ? colors.signalSoft : colors.surfaceAlt },
                            ]}
                          >
                            <Text style={{ fontSize: 11, fontWeight: '700', fontVariant: ['tabular-nums'], color: on ? colors.onPrimary : v.f === 'needs' ? colors.text : colors.textMuted }}>
                              {countText(v.n ?? 0, cs, 99)}
                            </Text>
                          </View>
                        ) : null}
                      </Pressable>
                    );
                  })}
                </View>
              ) : null}
            </View>
          );
        })}
        <View style={{ marginTop: 12, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, paddingHorizontal: 16, paddingTop: 16, gap: 12 }}>
          <Text variant="caption" weight="600" tone="muted">
            {t('inbox.filters')}
          </Text>
          <FilterDrop
            label={t('inbox.teamMember')}
            value={memberName}
            placeholder={t('inbox.filterByMember')}
            options={(team.data ?? []).map((m) => ({ id: m.userId, label: m.name }))}
            picked={adv.member ? [adv.member] : []}
            onToggle={(id) => setMember(adv.member === id ? undefined : id)}
            onClear={adv.member ? () => setMember(undefined) : undefined}
          />
          <FilterDrop
            label={t('nav.tags')}
            value={tagNames.length ? tagNames.join(', ') : undefined}
            placeholder={t('inbox.filterByTags')}
            options={(allTags.data ?? []).map((tg) => ({ id: tg.id, label: tg.name, color: tg.color }))}
            picked={pickedTags}
            multi
            search
            onToggle={toggleTagFilter}
            onClear={
              pickedTags.length
                ? () => {
                    const next = { ...adv, lead: { ...adv.lead, tags: undefined } };
                    setAdv(next);
                    void runServer(filter, next);
                  }
                : undefined
            }
          />
          {channelList.length ? (
            <FilterDrop
              label={t('inbox.channels')}
              value={chans.length ? chans.map((id) => channelList.find((x) => x.id === id)?.label ?? '…').join(', ') : undefined}
              placeholder={t('inbox.filterByChannels')}
              options={channelList.map((c) => ({ id: c.id, label: c.label, color: c.color }))}
              picked={chans}
              multi
              search
              onToggle={(id) => setChans((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]))}
              onClear={chans.length ? () => setChans([]) : undefined}
            />
          ) : null}
          <FilterDrop
            label={t('inbox.dateRange')}
            value={rangeLabel(range)}
            options={RANGES.map((r) => ({ id: r, label: rangeLabel(r) }))}
            picked={[range]}
            onToggle={(id) => setRange(id as DateRange)}
          />
          {range === 'custom' ? (
            <Row gap={8}>
              <DateField value={custom.from} max={custom.to} placeholder={t('inbox.range.from')} onChange={(v) => setCustom((c) => ({ ...c, from: v }))} />
              <DateField value={custom.to} min={custom.from} placeholder={t('inbox.range.to')} onChange={(v) => setCustom((c) => ({ ...c, to: v }))} />
            </Row>
          ) : null}
        </View>
        <View style={{ paddingHorizontal: 8, paddingTop: 16, gap: 2 }}>
          {[
            { key: 'archived', icon: <Archive size={16} color={colors.textMuted} />, label: t('inbox.filter.archived'), n: 0, on: () => setView('all', 'archived'), active: filter === 'archived' },
            { key: 'broadcasts', icon: <Megaphone size={16} color={colors.textMuted} />, label: t('inbox.filter.broadcasts'), n: 0, on: () => { setOpenId(null); setFilter('broadcasts'); }, active: filter === 'broadcasts' },
            { key: 'chat', icon: <ListFilter size={16} color={colors.textMuted} />, label: t('inbox.chatFilters'), n: viewCount - (adv.view.assignment ? 1 : 0), on: () => setAdvOpen(true), active: false },
            { key: 'lead', icon: <UsersRound size={16} color={colors.textMuted} />, label: t('inbox.contactFilters'), n: leadCount - (pickedTags.length ? 1 : 0), on: () => setLeadOpen(true), active: false },
          ].map((x) => (
            <Pressable
              key={x.key}
              onPress={x.on}
              style={(st) => [styles.viewRow, { backgroundColor: x.active ? colors.primarySoft : hov(st) ? colors.surfaceAlt : 'transparent' }]}
            >
              {x.icon}
              <Text variant="caption" style={{ flex: 1, color: x.active ? colors.primaryText : colors.text, fontWeight: x.active ? '700' : '500' }}>
                {x.label}
              </Text>
              {x.n > 0 ? (
                <View style={[styles.stateCount, { backgroundColor: colors.primarySoft }]}>
                  <Text style={{ fontSize: 11, fontWeight: '700', color: colors.primaryText, fontVariant: ['tabular-nums'] }}>{x.n}</Text>
                </View>
              ) : null}
            </Pressable>
          ))}
          {advCount || range !== 'all' || chans.length ? (
            <Pressable
              onPress={() => {
                setAdv(EMPTY_INBOX_FILTER);
                setRange('all');
                setCustom({ from: '', to: '' });
                setChans([]);
                setServer(null);
                void runServer(filter, EMPTY_INBOX_FILTER);
              }}
              style={styles.viewRow}
            >
              <X size={16} color={colors.primary} />
              <Text variant="caption" style={{ color: colors.primaryText, fontWeight: '600' }}>
                {t('inbox.clearFilters')}
              </Text>
            </Pressable>
          ) : null}
        </View>
      </ScrollView>
    </View>
  ) : null;

  if (!desktop) return listPane;
  const startPanel = askNumber ? (
    <NewChatPanel
      onClose={() => setAskNumber(false)}
      onStart={(chatId) => {
        setAskNumber(false);
        setOpenId(chatId);
      }}
      findChat={(intl) => inbox.chats.find((c) => phoneKey(identifierOf(c) ?? '') === phoneKey(intl))?.id}
    />
  ) : null;
  return <DesktopInbox filterRail={filterRail} listPane={startPanel ?? listPane} openId={openId} pane={pane} />;
}

type ListProps = React.ComponentProps<typeof FlatList<Chat>> & { desktop: boolean };
/**
 * The chat list. Phones keep FlatList. Desktop web draws every loaded row in a plain scroll view:
 * the web FlatList draws 10 rows and then waits for size / scroll signals that this layout doesn't
 * give it, so the rest stayed blank. Rows come 15–30 at a time, so drawing them all is cheap; the
 * next page loads when the scroll nears the bottom.
 */
function ChatList({ desktop, ...props }: ListProps) {
  const busy = useRef(false);
  if (!desktop) return <FlatList {...props} />;
  const { data, renderItem, keyExtractor, ListHeaderComponent, ListEmptyComponent, ListFooterComponent, ItemSeparatorComponent, onEndReached, contentContainerStyle } = props;
  const rows = (data ?? []) as Chat[];
  const el = (C: unknown) => (C == null ? null : typeof C === 'function' ? createElement(C as React.ComponentType) : (C as React.ReactElement));
  const reachEnd = () => {
    if (busy.current || !onEndReached) return;
    busy.current = true;
    void Promise.resolve(onEndReached({ distanceFromEnd: 0 })).finally(() => {
      busy.current = false;
    });
  };
  return (
    <ScrollView
      style={{ flex: 1 }}
      contentContainerStyle={contentContainerStyle}
      scrollEventThrottle={100}
      onScroll={(e) => {
        const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
        if (contentSize.height - (contentOffset.y + layoutMeasurement.height) < 300) reachEnd();
      }}
      // A short page (fewer rows than the screen) asks for more straight away.
      onContentSizeChange={(_, h) => {
        if (rows.length && h < 1200) reachEnd();
      }}
    >
      {el(ListHeaderComponent)}
      {rows.length
        ? rows.map((item, index) => (
            <View key={keyExtractor ? keyExtractor(item, index) : String(index)}>
              {renderItem?.({ item, index, separators: { highlight: () => {}, unhighlight: () => {}, updateProps: () => {} } })}
              {index < rows.length - 1 ? el(ItemSeparatorComponent) : null}
            </View>
          ))
        : el(ListEmptyComponent)}
      {el(ListFooterComponent)}
    </ScrollView>
  );
}

/**
 * A filter box in the desktop filter column (other tools style): shows the choice, opens a list
 * under it (with search for long lists); multi-pick lists tick several.
 */
function FilterDrop({
  label,
  value,
  placeholder,
  options,
  picked,
  multi,
  search,
  onToggle,
  onClear,
}: {
  label: string;
  value?: string;
  placeholder?: string;
  options: { id: string; label: string; color?: string }[];
  picked: string[];
  multi?: boolean;
  search?: boolean;
  onToggle: (id: string) => void;
  onClear?: () => void;
}) {
  const { colors, radius } = useTheme();
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const shown = q ? options.filter((o) => o.label.toLowerCase().includes(q.toLowerCase())) : options;
  return (
    <View style={{ gap: 6 }}>
      <Text variant="caption" tone="muted" style={{ fontSize: 13 }}>
        {label}
      </Text>
      <Pressable
        onPress={() => setOpen((o) => !o)}
        style={[styles.dropBox, { borderColor: open ? colors.primary : colors.border, borderRadius: radius.md, backgroundColor: colors.surface }]}
      >
        <Text numberOfLines={1} style={{ flex: 1, fontSize: 13.5, color: value ? colors.text : colors.textMuted }}>
          {value ?? placeholder}
        </Text>
        {onClear ? (
          <Pressable onPress={onClear} hitSlop={8} accessibilityLabel={t('inbox.clearFilters')}>
            <X size={15} color={colors.textMuted} />
          </Pressable>
        ) : null}
        {open ? <ChevronUp size={16} color={colors.textMuted} /> : <ChevronDown size={16} color={colors.textMuted} />}
      </Pressable>
      {open ? (
        <View style={[styles.dropList, { borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface }]}>
          {search && options.length > 6 ? (
            <TextInput
              value={q}
              onChangeText={setQ}
              placeholder={t('common.search')}
              placeholderTextColor={colors.textFaint}
              style={[styles.dropSearch, { borderColor: colors.border, color: colors.text }]}
            />
          ) : null}
          <ScrollView style={{ maxHeight: 220 }}>
            {shown.length ? (
              shown.map((o) => {
                const on = picked.includes(o.id);
                return (
                  <Pressable
                    key={o.id}
                    onPress={() => {
                      onToggle(o.id);
                      if (!multi) setOpen(false);
                    }}
                    style={(st) => [styles.dropRow, hov(st) && { backgroundColor: colors.surfaceAlt }]}
                  >
                    {o.color ? <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: o.color }} /> : null}
                    <Text numberOfLines={1} style={{ flex: 1, fontSize: 13.5, color: on ? colors.primaryText : colors.text, fontWeight: on ? '700' : '400' }}>
                      {o.label}
                    </Text>
                    {on ? <Check size={14} color={colors.primary} /> : null}
                  </Pressable>
                );
              })
            ) : (
              <Text variant="caption" tone="faint" style={{ padding: 10 }}>
                {t('inbox.noResults')}
              </Text>
            )}
          </ScrollView>
        </View>
      ) : null}
    </View>
  );
}

/**
 * Desktop "New chat"
 * number, optional name). Start chat opens the conversation beside it — the existing one when the
 * number already has a chat, otherwise a new contact — where the closed reply window offers
 * "Send template". Nothing is sent from here.
 */
function NewChatPanel({
  onClose,
  onStart,
  findChat,
  compact,
}: {
  onClose: () => void;
  onStart: (chatId: string) => void;
  findChat: (intl: string) => string | undefined;
  /** Inside the phone's bottom sheet: no title (the sheet has one), sized to its content. */
  compact?: boolean;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const ok = phone.replace(/\D/g, '').length >= 8;
  // Something typed, but not a full number yet: say why Start chat is still grey.
  const [typed, setTyped] = useState(false);
  const start = async () => {
    if (!ok || busy) return;
    const existing = findChat(phone);
    if (existing) return onStart(existing);
    setBusy(true);
    try {
      const lead = await quickContact(phone, name);
      onStart(lead.id);
    } catch (e) {
      showAlert(t('inbox.actionFailed'), describeCrmError(e));
    } finally {
      setBusy(false);
    }
  };
  const startRef = useRef(start);
  useEffect(() => {
    startRef.current = start;
  });
  // Enter starts, Escape cancels.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const doc = (globalThis as unknown as { document: Document }).document;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter') void startRef.current();
      if (e.key === 'Escape') onClose();
    };
    doc.addEventListener('keydown', onKey);
    return () => doc.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <View style={compact ? { gap: 4 } : { flex: 1, backgroundColor: colors.surface }}>
      <View style={compact ? { gap: 14 } : { padding: 16, gap: 14, flex: 1 }}>
        {compact ? null : <Text variant="h3">{t('inbox.newChat', { defaultValue: 'New chat' })}</Text>}
        <PhoneInput
          label={t('inbox.customerPhone')}
          value={phone}
          onChange={(v) => {
            setPhone(v);
            setTyped(true);
          }}
          autoFocus
        />
        {typed && !ok ? (
          <Text variant="caption" style={{ color: colors.danger, marginTop: -8 }}>
            {t('inbox.phoneNeeded')}
          </Text>
        ) : null}
        <Input label={t('inbox.newChatName')} value={name} onChangeText={setName} placeholder={t('services.optional')} autoCapitalize="words" />
        <Text variant="caption" tone="muted">
          {t('inbox.startChatHint')}
        </Text>
      </View>
      <Row gap={10} style={compact ? { paddingTop: 12 } : { padding: 16, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }}>
        <Button title={t('common.cancel')} variant="secondary" onPress={onClose} style={{ flex: 1 }} />
        <Button title={t('inbox.startChat')} disabled={!ok} loading={busy} onPress={() => void start()} style={{ flex: 1 }} />
      </Row>
    </View>
  );
}

/** Desktop: the list, the open chat, and the contact docked beside it (not over it). */
function DesktopInbox({ filterRail, listPane, openId, pane }: { filterRail: React.ReactNode; listPane: React.ReactNode; openId: string | null; pane: React.ReactNode }) {
  const { colors } = useTheme();
  const contactId = useContactPanel((s) => s.id);
  const closeContact = useContactPanel((s) => s.close);
  // With the filter column and the contact both open on a smaller screen (1280 px), the chat list
  // gives up some width so the open chat keeps room for the contact's name and the message box.
  const { width: winW } = useWindowDimensions();
  const squeezed = !!filterRail && !!contactId && !!openId && winW < 1440;
  useEffect(() => {
    useContactPanel.setState({ docked: true });
    return () => useContactPanel.setState({ docked: false });
  }, []);
  return (
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: colors.background }}>
      {filterRail}
      <View style={[styles.listPane, squeezed && { width: 300 }, { borderEndColor: colors.border }]}>{listPane}</View>
      <View style={{ flex: 1 }}>{pane}</View>
      {contactId ? (
        <View style={[styles.contactPane, { borderStartColor: colors.border, backgroundColor: colors.background }]}>
          <LeadView
            key={contactId}
            id={contactId}
            onClose={() => {
              setChatDetailsWanted(false);
              closeContact();
            }}
          />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  listPane: { width: 360, borderEndWidth: StyleSheet.hairlineWidth },
  filterCol: { width: 236, borderEndWidth: StyleSheet.hairlineWidth },
  groupRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, paddingVertical: 11, minHeight: 44 },
  stateRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingStart: 37, paddingEnd: 10, paddingVertical: 8, minHeight: 36, borderRadius: 10, marginVertical: 1 },
  stateCount: { minWidth: 22, height: 20, borderRadius: 999, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center' },
  dropBox: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, paddingHorizontal: 12, height: 40 },
  dropList: { borderWidth: 1, paddingVertical: 4, overflow: 'hidden' },
  dropSearch: { margin: 6, marginBottom: 2, borderWidth: 1, borderRadius: 8, paddingHorizontal: 10, height: 34, fontSize: 13 },
  dropRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 9 },
  viewRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, paddingVertical: 9, minHeight: 40, borderRadius: 10 },
  deskHead: { paddingHorizontal: 10, paddingTop: 10, paddingBottom: 10, gap: 8, borderBottomWidth: StyleSheet.hairlineWidth, zIndex: 10 },
  deskInput: { flex: 1, height: 34, fontSize: 13.5, outlineStyle: 'none' } as never,
  deskSearch: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, height: 36 },
  iconBtn: { width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  menu: { position: 'absolute', top: 36, end: 0, minWidth: 230, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, paddingVertical: 6, zIndex: 100 },
  menuItem: { paddingHorizontal: 12, paddingVertical: 9 },
  rowDesk: { paddingVertical: 9, paddingHorizontal: 12, gap: 10 },
  pillDesk: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 6, paddingVertical: 1, marginEnd: 6 },
  newBtn: { position: 'absolute', end: 16, bottom: 16, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, height: 40, borderRadius: 20 },
  contactPane: { width: 340, borderStartWidth: StyleSheet.hairlineWidth },
  noChat: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  paneTile: { flex: 1, padding: 14, gap: 2, borderWidth: 1 },
  newChat: { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 16, marginBottom: 8, padding: 12 },
  pill: { paddingHorizontal: 7, paddingVertical: 2, borderRadius: 8, maxWidth: 180 },
  filters: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 16, marginTop: 14, marginBottom: 6 },
  advBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, height: 30, borderRadius: 15, borderWidth: StyleSheet.hairlineWidth },
  err: { marginHorizontal: 16, padding: 12, marginBottom: 6, flexDirection: 'row', alignItems: 'center', gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  check: { position: 'absolute', end: -2, bottom: -2, width: 20, height: 20, borderRadius: 10, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
  bulkBar: { position: 'absolute', start: 16, end: 16, borderRadius: 22, padding: 10, paddingStart: 16, flexDirection: 'row', alignItems: 'center', gap: 6 },
  bulkBtn: { padding: 8 },
  memberRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, paddingHorizontal: 8 },
  badge: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 6, alignItems: 'center', justifyContent: 'center', marginStart: 8 },
});

/** Starts a chat with a number that has none yet: saves the contact, then opens the template sender. */
function NewChatSheet({ phone, onClose }: { phone: string; onClose: () => void }) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const start = async () => {
    setBusy(true);
    try {
      const lead = await quickContact(phone, name);
      onClose();
      router.push({ pathname: '/(app)/whatsapp/send', params: { leadId: lead.id } });
    } catch (e) {
      showAlert(t('inbox.actionFailed'), describeCrmError(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sheet
      open
      onClose={onClose}
      locked={busy}
      title={t('inbox.newChatWith', { phone: formatPhone(phone) })}
      subtitle={t('inbox.newChatHint')}
      footer={<Button title={t('inbox.sendTemplate')} loading={busy} onPress={() => void start()} />}
    >
      <Input label={t('inbox.newChatName')} value={name} onChangeText={setName} placeholder={t('services.optional')} autoCapitalize="words" />
    </Sheet>
  );
}

/** Members whose role can't open this page get a short explanation instead. */
/**
 * The Inbox is home. A member whose role can't open chats goes to the first
 * section they can (Contacts, then Campaigns, then More) instead of a dead end.
 */
export default function InboxScreenGate() {
  const chats = useCan(P.chats.list);
  const contacts = useCan(P.contacts.list);
  const campaigns = useCan(P.campaigns.list);
  // Only redirect once the member's permissions are known (until then everything reads as enforced).
  const settled = usePermissionsSettled();
  if (!chats && !settled) return null;
  if (!chats) return <Redirect href={contacts ? '/(app)/(tabs)/contacts' : campaigns ? '/(app)/campaigns' : '/(app)/(tabs)/more'} />;
  return <InboxScreen />;
}
