/**
 * One WhatsApp conversation, live over the inbox socket. Older history loads
 * as you scroll up; long-press a message to reply to it. Outside WhatsApp's
 * 24-hour reply window only templates can be sent, so the composer locks and
 * offers the template sender instead. A long press selects messages (then tap
 * more) to forward, copy, save or delete them together, or (one message) to
 * react with an emoji; reactions show under their message. 4+ photos in a row show
 * as one album. Messages are grouped under day chips
 * (Today, Yesterday, the date) like WhatsApp, and each one shows the channel
 * it came over, since one contact can write on several.
 */
import { hoverTitle } from '@/lib/hoverTitle';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import {
  ArrowLeft,
  Bot,
  CircleCheckBig,
  Clock,
  Copy,
  Download,
  EllipsisVertical,
  FileText,
  PanelRightClose,
  PanelRightOpen,
  Forward,
  Phone,
  Reply,
  Smile,
  Trash2,
  ChevronDown,
  UserRoundCog,
  X,
} from 'lucide-react-native';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, BackHandler, FlatList, Platform, Pressable, StyleSheet, useWindowDimensions, View, type ListViewToken } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { KeyboardAvoidingView, useKeyboardState } from 'react-native-keyboard-controller';

import { iconButton } from '@/lib/a11y';
import { Composer } from '@/components/inbox/Composer';
import { MediaViewer, type ViewerState } from '@/components/inbox/MediaViewer';
import { ChatActionsSheet } from '@/components/inbox/ChatActionsSheet';
import { MessageBubble, type MessageChannel } from '@/components/inbox/MessageBubble';
import { ChannelIcon } from '@/components/channels/ChannelBits';
import { ContactChips } from '@/components/leads/ContactChips';
import { copyableText, ForwardSheet, MessageInfo, MessageMenu, saveMessagesMedia, savableMedia } from '@/components/inbox/MessageSheets';
import { MediaAlbum } from '@/components/inbox/MediaAlbum';
import { AiChatBadge, AiChatBar, useAgentChats } from '@/components/inbox/AiHandling';
import { FormSubmissionsBar } from '@/components/inbox/FormSubmissionsBar';
import { ReactionBar, ReactionSheet } from '@/components/inbox/Reactions';
import { collectReactions, myReaction, reactionOf, type Reaction } from '@/services/inbox/reactions';
import { groupAlbums, rowMessages as msgsOfRow, rowTime as timeOfRow, type ThreadRow } from '@/services/inbox/albums';
import { useActivity } from '@/services/crm/activity';
import { confirmAction, showAlert } from '@/lib/dialog';
import { describeCrmError } from '@/services/crm/client';
import { useTabBarInset } from '@/components/navigation/FloatingTabBar';
import { Avatar, Button, Sheet, Text } from '@/components/ui';
import { goBack } from '@/lib/nav';
import { callPhone } from '@/lib/actions';
import { formatPhone } from '@/lib/phone';
import { automationState, closeChat, deleteMessage, inboxFor, loadThread, openChat } from '@/services/inbox/manager';
import { useNow } from '@/hooks/useNow';
import { useChannels } from '@/hooks/channels';
import { channelColor, channelName, channelType } from '@/services/crm/channels';
import { chatDayLabel, dayjs, formatWhen } from '@/lib/time';
import { useTeam, useTemplates, useWaChannels } from '@/hooks/queries';
import { useTemplateLookup } from '@/hooks/useTemplateLookup';
import { channelFor, identifierOf, sendReaction } from '@/services/inbox/send';
import { renderContent, templateMedia, type Rendered } from '@/services/inbox/render';
import { useAccountInbox, type ChatMessage } from '@/services/inbox/store';
import { useAccountsStore } from '@/stores/accounts';
import { useTheme } from '@/theme/ThemeProvider';
import { useCan } from '@/stores/auth';
import { isWebPreview } from '@/lib/webPreview';
import { P } from '@/lib/permissions';
import { rtlFlip } from '@/lib/rtl';
import { chatDetailsWanted, openContact, setChatDetailsWanted, useContactPanel } from '@/stores/contactPanel';
import { QuickTemplateSheet } from '@/components/inbox/QuickTemplateSheet';
import { useWhatsAppConfig } from '@/stores/whatsapp';

/** A team activity line inside the chat ("Tags added: Hot lead by Mohit"). */
type EventRow = { kind: 'event'; key: string; ts: number; text: string };
type Row = ThreadRow | EventRow;
const rowTime = (r: Row) => (r.kind === 'event' ? r.ts : timeOfRow(r));
const rowMessages = (r: Row) => (r.kind === 'event' ? [] : msgsOfRow(r));

const DAY = 24 * 3600;
/** Hover text on web buttons. */
const webTitle = (label: string) => hoverTitle(label);
const dayKey = (ts: number) => dayjs(ts * 1000).format('YYYY-MM-DD');

function DayChip({ label }: { label: string }) {
  const { colors, scheme } = useTheme();
  return (
    <View style={[styles.dayChip, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Text variant="caption" style={{ color: colors.textMuted, fontWeight: '600' }}>
        {label}
      </Text>
    </View>
  );
}

function EventChip({ text }: { text: string }) {
  const { colors, scheme } = useTheme();
  return (
    <View style={[styles.eventChip, { backgroundColor: colors.surfaceAlt }]}>
      <Text variant="caption" style={{ color: colors.textMuted, textAlign: 'center' }}>
        {text}
      </Text>
    </View>
  );
}

/**
 * One conversation. Full screen on phones (route `/chat/[id]`); on desktop web
 * it is the right pane of the Inbox (`embedded`: no back button).
 */
export function ChatView({ id, embedded = false }: { id: string; embedded?: boolean }) {
  const { t, i18n } = useTranslation();
  const { colors, scheme } = useTheme();
  const insets = useSafeAreaInsets();
  const bar = useTabBarInset();
  const acct = useAccountsStore((s) => s.activeId);
  const inbox = useAccountInbox(acct);
  const chat = inbox.chats.find((c) => c.id === id);
  const thread = useMemo(() => inbox.threads[id] ?? [], [inbox.threads, id]);
  const [loading, setLoading] = useState(!thread.length);
  const [older, setOlder] = useState(false);
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null);
  const [viewer, setViewer] = useState<ViewerState>(null);
  const now = useNow(60_000) / 1000;
  // The composer rides above the keyboard (edge-to-edge Android doesn't resize the window).
  const keyboardOpen = useKeyboardState((s) => s.isVisible);

  useEffect(() => {
    if (!acct || !id) return;
    void openChat(acct, id);
    void loadThread(acct, id)
      .catch(() => undefined) // the thread shows what is cached; a pull or reconnect loads it again
      .finally(() => setLoading(false));
    return () => closeChat(acct, id);
  }, [acct, id]);
  // Desktop: the contact (details, tags, fields, notes) opens beside the chat, as it was left last time.
  useEffect(() => {
    if (embedded && chatDetailsWanted()) openContact(id);
  }, [embedded, id]);

  // This chat's channel templates (from the phone, downloaded once if missing), so sent
  // templates show their full text with the values filled in.
  // One 24-hour window per channel: reply on the channel the contact wrote on most recently.
  // Re-read only when the contact writes (that is what moves a window), keeping the old answer meanwhile.
  const lastInboundId = [...thread].reverse().find((m) => m.direction === 'inbound')?.id ?? '';
  const sessions = useQuery({
    queryKey: ['inbox', 'sessions', acct, id, lastInboundId],
    placeholderData: keepPreviousData,
    // Local web preview has no socket: the sample chat's own time stands for its session.
    queryFn: () => (isWebPreview() ? [{ channel: 'preview-wa', last_seen: chat?.last_seen ?? 0 }] : (inboxFor(acct)?.sessions(id) ?? [])),
    enabled: !!acct && !!id && inbox.state === 'connected',
    staleTime: 60_000,
  });
  // The user can switch; otherwise the contact's most recent channel.
  const [pickedChannel, setPickedChannel] = useState<string | null>(null);
  const channelId = pickedChannel || sessions.data?.[0]?.channel || (acct && id ? channelFor(acct, id) : '');
  const [menuFor, setMenuFor] = useState<ChatMessage | null>(null);
  const [infoFor, setInfoFor] = useState<ChatMessage | null>(null);
  const [forwardFor, setForwardFor] = useState<ChatMessage[] | null>(null);
  // The message whose full emoji list is open.
  const [reactFor, setReactFor] = useState<ChatMessage | null>(null);
  // Selected messages (long press, then tap more), by id, in thread order when acted on.
  const [selected, setSelected] = useState<Map<string, ChatMessage>>(new Map());
  const [selectedFor, setSelectedFor] = useState(id);
  if (selectedFor !== id) {
    setSelectedFor(id);
    setSelected(new Map());
  }
  const [channelPicker, setChannelPicker] = useState(false);
  // The ⋮ menu, or one of the header shortcuts: status (done / close / archive / unread) and assign.
  const [chatMenu, setChatMenu] = useState<false | 'all' | 'status' | 'assign'>(false);
  const canUpdate = useCan(P.chats.update);
  const canTransfer = useCan(P.chats.transfer);
  const templates = useTemplates(channelId || null);
  const waChannels = useWaChannels();
  // Every channel (WhatsApp, Instagram, RCS…) by id, for the per-message badge. Roles that can't
  // list all channels still get their WhatsApp numbers.
  const allChannels = useChannels();
  const channelMap = useMemo(() => {
    const map = new Map<string, MessageChannel>();
    for (const c of waChannels.data ?? []) map.set(c.id, { kind: 'whatsapp', color: c.color, name: c.name });
    for (const c of allChannels.data ?? []) map.set(c.id, { kind: channelType(c), color: channelColor(c), name: channelName(c) });
    return map;
  }, [waChannels.data, allChannels.data]);
  const replyChannel = channelMap.get(channelId);
  const lookup = useTemplateLookup(channelId);

  // A template not on the phone yet (created after the last download): fetch the list once.
  const unknownTemplate = thread.some((m) => {
    const r = renderContent(m.content, lookup);
    return r.kind === 'template' && !r.parsed;
  });
  const refetchTemplates = templates.refetch;
  const [refetchedFor, setRefetchedFor] = useState('');
  if (unknownTemplate && channelId && refetchedFor !== channelId && !templates.isFetching) {
    setRefetchedFor(channelId);
    void refetchTemplates();
  }

  // The channel mark on each bubble only helps when this contact writes on more than one channel.
  // Who sent each of our messages: the team member, or Campaign / Bot / the WhatsApp app.
  const team = useTeam();
  const senderOf = (m: ChatMessage): string | undefined => {
    if (m.direction !== 'outbound' && (!m.status || m.status === 'received')) return undefined;
    if (m.sent_by_campaign) return t('inbox.byCampaign');
    if (m.sent_by_bot) return t('inbox.byBot');
    if (m.sent_by_biz_app) return t('inbox.byPhone');
    if (m.agent) return team.data?.find((x) => x.userId === m.agent)?.name;
    return undefined;
  };
  // Desktop: react, reply and more beside a message while the pointer is on it.
  const hoverFor = (m: ChatMessage) =>
    embedded && !selecting ? (
      <>
        {canSend && !expired && m.message_id && !reactionOf(m) ? (
          <Pressable onPress={() => setReactFor(m)} style={[styles.hoverBtn, { backgroundColor: colors.surface, borderColor: colors.border }]} {...webTitle(t('inbox.react'))} accessibilityLabel={t('inbox.react')}>
            <Smile size={16} color={colors.textMuted} />
          </Pressable>
        ) : null}
        {canSend ? (
          <Pressable onPress={() => setReplyTo(m)} style={[styles.hoverBtn, { backgroundColor: colors.surface, borderColor: colors.border }]} {...webTitle(t('inbox.reply'))} accessibilityLabel={t('inbox.reply')}>
            <Reply size={16} color={colors.textMuted} />
          </Pressable>
        ) : null}
        <Pressable onPress={() => setMenuFor(m)} style={[styles.hoverBtn, { backgroundColor: colors.surface, borderColor: colors.border }]} {...webTitle(t('leads.moreActions'))} accessibilityLabel={t('leads.moreActions')}>
          <ChevronDown size={16} color={colors.textMuted} />
        </Pressable>
      </>
    ) : undefined;
  const multiChannel = useMemo(() => new Set(thread.map((m) => m.channel).filter(Boolean)).size > 1, [thread]);
  const byProviderId = useMemo(() => new Map(thread.filter((m) => m.message_id).map((m) => [m.message_id, m])), [thread]);
  // Reactions sit under the message they react to, not in the list.
  const { reactions, rest } = useMemo(() => collectReactions(thread), [thread]);
  const reactionsOf = (ms: ChatMessage[]): Reaction[] | undefined => {
    // One message: the list itself, unchanged between renders (bubbles are memoized).
    if (ms.length === 1) return ms[0].message_id ? reactions.get(ms[0].message_id) : undefined;
    const all = ms.flatMap((m) => (m.message_id ? (reactions.get(m.message_id) ?? []) : []));
    return all.length ? all : undefined;
  };
  // Newest first for the inverted list; runs of photos become albums.
  const activity = useActivity(id);
  const data = useMemo(() => {
    const rows: Row[] = groupAlbums(rest);
    const events = (activity.data ?? []).map(
      (e): EventRow => ({ kind: 'event', key: e.id, ts: Math.floor(e.at / 1000), text: e.by ? `${e.text} by ${e.by}` : e.text }),
    );
    if (!events.length) return rows.reverse();
    // Messages stay in their order; each line goes in after the last message that's not newer than it.
    return [...rows, ...events].map((r, i) => ({ r, i })).sort((a, b) => rowTime(a.r) - rowTime(b.r) || a.i - b.i).map((x) => x.r).reverse();
  }, [rest, activity.data]);
  const dayLabel = (ts: number) => chatDayLabel(ts * 1000, { today: t('inbox.today'), yesterday: t('inbox.yesterday') }, i18n.language);
  // While scrolling, the day of the oldest message on screen floats at the top (as on WhatsApp).
  const [floatingDay, setFloatingDay] = useState<number | null>(null);
  const [scrolling, setScrolling] = useState(false);
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Stable: FlatList doesn't allow this handler to change between renders.
  const onViewable = useCallback(({ viewableItems }: { viewableItems: ListViewToken[] }) => {
    // Inverted: the highest index on screen is the topmost message.
    const top = viewableItems.reduce<ListViewToken | null>((a, v) => (!a || (v.index ?? 0) > (a.index ?? 0) ? v : a), null);
    if (top?.item) setFloatingDay(rowTime(top.item as Row));
  }, []);
  const scrollActive = () => {
    if (idleTimer.current) clearTimeout(idleTimer.current);
    setScrolling(true);
  };
  const scrollIdle = () => {
    if (idleTimer.current) clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => setScrolling(false), 1500);
  };
  useEffect(() => () => void (idleTimer.current && clearTimeout(idleTimer.current)), []);
  const name = chat ? [chat.name?.first_name, chat.name?.last_name].filter(Boolean).join(' ') || formatPhone(identifierOf(chat)) : '…';
  const phone = chat ? identifierOf(chat) : '';
  const aiChats = useAgentChats();
  const lastInbound = sessions.data ? (sessions.data.find((x) => x.channel === channelId)?.last_seen ?? 0) : (chat?.last_seen ?? 0);
  const expired = !!chat && (!lastInbound || now - lastInbound > DAY);
  // Desktop chat panes have room to name the header actions (unless the contact is docked beside it).
  const contactOpen = useContactPanel((s) => !!s.id);
  const [quickTpl, setQuickTpl] = useState(false);
  const defaultWaChannel = useWhatsAppConfig().channelId;
  const labelled = embedded && !contactOpen;
  // On a narrow phone the name needs the room: status and assign stay in the ⋮ menu instead of the header.
  const { width: winW } = useWindowDimensions();
  const narrow = !embedded && winW < 400;
  // Desktop: the chat column can get squeezed (filter column and contact both open on a 1280 px screen).
  // The name always stays; the shortcuts that are also in the ⋮ menu (status, assign) leave the header first,
  // and Call too while the contact (which has its own Call) is open beside the chat.
  const [paneW, setPaneW] = useState(0);
  const tight = embedded && paneW > 0 && paneW < 460;
  const fewer = narrow || tight;
  // The "reply window has closed" note puts its button under the text when there is no room beside it.
  const stackNote = paneW > 0 && paneW < 520;
  const canSend = useCan(P.chats.send);

  const loadOlder = async () => {
    if (!acct || older) return;
    setOlder(true);
    await loadThread(acct, id, true).catch(() => undefined);
    setOlder(false);
  };

  // Every image in the thread, oldest first, so the lightbox can swipe through them.
  const images = useMemo(
    () =>
      thread
        // A template's image header counts too.
        .map((m) => {
          const r = renderContent(m.content);
          return r.kind === 'template' ? templateMedia(r) : r;
        })
        .filter(
          (r): r is Extract<Rendered, { kind: 'media' }> =>
            !!r && r.kind === 'media' && (r.media === 'image' || r.media === 'sticker') && /^https?:/.test(r.link),
        )
        .map((r) => r.link),
    [thread],
  );
  const openMedia = (r: Rendered) => {
    if (r.kind !== 'media' || !r.link) return;
    if (r.media === 'image' || r.media === 'sticker') {
      // Not among the thread's photos (still uploading): just this one.
      const at = images.indexOf(r.link);
      setViewer(at < 0 ? { kind: 'images', links: [r.link], index: 0 } : { kind: 'images', links: images, index: at });
    } else if (r.media === 'video') setViewer({ kind: 'video', link: r.link });
    else if (r.media === 'document') setViewer({ kind: 'document', link: r.link, name: r.filename });
  };

  /** Selects these messages, or unselects them when they all already are. Unsent ones can't be selected. */
  const toggle = useCallback((all: ChatMessage[]) => {
    const ms = all.filter((m) => !m.pending && !m.id.startsWith('local-'));
    if (!ms.length) return;
    setSelected((cur) => {
      const next = new Map(cur);
      if (ms.every((m) => next.has(m.id))) ms.forEach((m) => next.delete(m.id));
      else ms.forEach((m) => next.set(m.id, m));
      return next;
    });
  }, []);
  const toggleOne = useCallback((m: ChatMessage) => toggle([m]), [toggle]);
  // What is selected and still in the thread (a message can be deleted or replaced meanwhile).
  const selectedList = useMemo(() => thread.filter((m) => selected.has(m.id)), [thread, selected]);
  const selecting = selectedList.length > 0;
  const picked = () => selectedList;
  const clearSelection = () => setSelected(new Map());
  // Android back clears the selection first, as in WhatsApp.
  useEffect(() => {
    if (!selecting) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setSelected(new Map());
      return true;
    });
    return () => sub.remove();
  }, [selecting]);
  const canDelete = useCan(P.chats.delete);
  const deleteSelected = async () => {
    const ms = picked();
    const ok = await confirmAction({
      title: t('inbox.deleteMsgsQ', { count: ms.length }),
      message: t('inbox.deleteMsgBody'),
      confirmText: t('common.delete'),
      cancelText: t('common.cancel'),
      destructive: true,
    });
    if (!ok || !acct) return;
    clearSelection();
    const results = await Promise.allSettled(ms.map((m) => deleteMessage(acct, id, m.id)));
    const failed = results.find((r): r is PromiseRejectedResult => r.status === 'rejected');
    if (failed) showAlert(t('inbox.actionFailed'), describeCrmError(failed.reason));
  };

  // One message selected, sent (it has a provider id) and not itself a reaction: it can be reacted to.
  const reactTarget = selectedList.length === 1 && canSend && !expired && selectedList[0].message_id && !reactionOf(selectedList[0]) ? selectedList[0] : null;
  const react = (target: ChatMessage, emoji: string) => {
    clearSelection();
    setReactFor(null);
    if (!acct || !chat) return;
    sendReaction(acct, chat, channelId, target, emoji).catch((e: unknown) => showAlert(t('inbox.actionFailed'), describeCrmError(e)));
  };

  const quotedOf = (m: ChatMessage) => {
    const c = (m.context ?? {}) as { id?: string; message_id?: string };
    const ref = c.message_id ?? c.id;
    return ref ? byProviderId.get(ref) : undefined;
  };

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'web' ? undefined : 'padding'}
      style={{ flex: 1, backgroundColor: colors.background }}
      onLayout={(e) => {
        const w = Math.round(e.nativeEvent.layout.width);
        if (w !== paneW) setPaneW(w);
      }}
    >
      {selecting ? (
        <View
          style={[
            styles.header,
            {
              paddingTop: embedded ? 12 : insets.top + 8,
              backgroundColor: colors.surface,
              borderBottomColor: colors.border,
              minHeight: (embedded ? 12 : insets.top + 8) + 48,
            },
          ]}
        >
          <Pressable onPress={clearSelection} hitSlop={10} style={styles.hbtn} accessibilityLabel={t('common.cancel')}>
            <X size={22} color={colors.text} />
          </Pressable>
          <Text variant="h3" style={{ flex: 1 }}>
            {selectedList.length}
          </Text>
          {selectedList.length === 1 && canSend ? (
            <Pressable
              onPress={() => {
                setReplyTo(selectedList[0]);
                clearSelection();
              }}
              hitSlop={8}
              style={styles.hbtn}
              {...iconButton(t('inbox.reply'))}
            >
              <Reply size={20} color={colors.text} />
            </Pressable>
          ) : null}
          {selectedList.some((m) => copyableText(m)) ? (
            <Pressable
              onPress={() => {
                void Clipboard.setStringAsync(picked().map(copyableText).filter(Boolean).join('\n\n'));
                clearSelection();
              }}
              hitSlop={8}
              style={styles.hbtn}
              {...iconButton(t('common.copy'))}
            >
              <Copy size={20} color={colors.text} />
            </Pressable>
          ) : null}
          {selectedList.some((m) => savableMedia(m)) ? (
            <Pressable
              onPress={() => {
                const ms = picked();
                clearSelection();
                void saveMessagesMedia(ms, t);
              }}
              hitSlop={8}
              style={styles.hbtn}
              {...iconButton(t('inbox.saveToPhone'))}
            >
              <Download size={20} color={colors.text} />
            </Pressable>
          ) : null}
          {canSend ? (
            <Pressable
              onPress={() => {
                setForwardFor(picked());
                clearSelection();
              }}
              hitSlop={8}
              style={styles.hbtn}
              {...iconButton(t('inbox.forward'))}
            >
              <Forward size={20} color={colors.text} />
            </Pressable>
          ) : null}
          {canDelete ? (
            <Pressable onPress={() => void deleteSelected()} hitSlop={8} style={styles.hbtn} {...iconButton(t('common.delete'))}>
              <Trash2 size={20} color={colors.danger} />
            </Pressable>
          ) : null}
          {selectedList.length === 1 ? (
            // Info, retry download and the rest of one message's options.
            <Pressable
              onPress={() => {
                setMenuFor(selectedList[0]);
                clearSelection();
              }}
              hitSlop={8}
              style={styles.hbtn}
              {...iconButton(t('leads.moreActions'))}
            >
              <EllipsisVertical size={20} color={colors.textMuted} />
            </Pressable>
          ) : null}
        </View>
      ) : (
        <View style={[styles.header, fewer && { gap: 6, paddingHorizontal: 6 }, { paddingTop: embedded ? 12 : insets.top + 8, backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
          {embedded ? null : (
            <Pressable onPress={() => goBack('/(app)/(tabs)/inbox')} hitSlop={10} style={styles.hbtn} {...iconButton(t('common.back'))}>
              <ArrowLeft size={22} color={colors.text} style={rtlFlip()} />
            </Pressable>
          )}
          <Avatar name={name} uri={chat?.profile?.whatsapp?.profile_pic} size={narrow ? 34 : 38} />
          <Pressable style={{ flex: 1, minWidth: tight ? 96 : 0 }} onPress={() => openContact(id)} accessibilityRole="button" accessibilityLabel={`${name}, ${t('leads.details')}`}>
            <Text variant="bodyStrong" numberOfLines={1}>
              {name}
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text variant="caption" tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
                {phone ? formatPhone(phone) : ''}
              </Text>
              {/* Only a working bot/automation gets a mark; paused or none shows nothing. */}
              {inbox.state === 'connected' && chat && automationState(chat) === 'running' ? (
                <View accessibilityLabel={t('inbox.auto.running')} style={[styles.botMark, { backgroundColor: colors.successSoft }]}>
                  <Bot size={12} color={colors.success} />
                </View>
              ) : null}
              <AiChatBadge chat={aiChats.find(phone)} />
            </View>
            {chat ? <ContactChips hash={chat.custom_field_hash as Record<string, unknown> | undefined} tags={chat.tags} scroll /> : null}
          </Pressable>
          {/* Tapping the name opens the contact; these are quick actions on the chat itself. */}
          {phone && !(tight && contactOpen) ? (
            <Pressable
              onPress={() => void callPhone(phone)}
              hitSlop={8}
              style={styles.hbtn}
              accessibilityRole="button"
              accessibilityLabel={t('common.call')}
              {...webTitle(t('common.call'))}
            >
              <Phone size={20} color={colors.textMuted} />
              {labelled ? <Text variant="caption" tone="muted" style={styles.hlabel}>{t('common.call')}</Text> : null}
            </Pressable>
          ) : null}
          {chat && canUpdate && !fewer ? (
            <Pressable
              onPress={() => setChatMenu('status')}
              hitSlop={8}
              style={styles.hbtn}
              accessibilityRole="button"
              accessibilityLabel={t('inbox.quickStatus')}
              {...webTitle(t('inbox.quickStatus'))}
            >
              <CircleCheckBig size={20} color={chat.chat_metadata?.marked_as_done || chat.chat_metadata?.closed ? colors.success : colors.textMuted} />
              {labelled ? (
                <Text variant="caption" tone="muted" style={styles.hlabel}>
                  {chat.chat_metadata?.marked_as_done || chat.chat_metadata?.closed ? t('inbox.resolved') : t('inbox.resolve')}
                </Text>
              ) : null}
            </Pressable>
          ) : null}
          {chat && canTransfer && !fewer ? (
            <Pressable
              onPress={() => setChatMenu('assign')}
              hitSlop={8}
              style={styles.hbtn}
              accessibilityRole="button"
              accessibilityLabel={t('inbox.transfer')}
              {...webTitle(t('inbox.transfer'))}
            >
              <UserRoundCog size={20} color={chat.agent ? colors.primary : colors.textMuted} />
              {labelled ? <Text variant="caption" tone="muted" style={styles.hlabel}>{t('inbox.assign')}</Text> : null}
            </Pressable>
          ) : null}
          {embedded ? (
            <Pressable
              onPress={() => {
                setChatDetailsWanted(!contactOpen);
                if (contactOpen) useContactPanel.getState().close();
                else openContact(id);
              }}
              hitSlop={8}
              style={styles.hbtn}
              accessibilityRole="button"
              accessibilityLabel={contactOpen ? t('inbox.hideDetails') : t('inbox.showDetails')}
              {...webTitle(contactOpen ? t('inbox.hideDetails') : t('inbox.showDetails'))}
            >
              {contactOpen ? <PanelRightClose size={20} color={colors.primary} /> : <PanelRightOpen size={20} color={colors.textMuted} />}
            </Pressable>
          ) : null}
          {chat ? (
            <Pressable
              onPress={() => setChatMenu('all')}
              hitSlop={8}
              style={styles.hbtn}
              accessibilityRole="button"
              accessibilityLabel={t('leads.moreActions')}
              {...webTitle(t('leads.moreActions'))}
            >
              <EllipsisVertical size={20} color={colors.textMuted} />
            </Pressable>
          ) : null}
        </View>
      )}
      {phone ? <AiChatBar phone={phone} /> : null}
      {phone ? <FormSubmissionsBar phone={phone} /> : null}
      {reactTarget ? (
        <ReactionBar
          current={myReaction(reactions.get(reactTarget.message_id))}
          onReact={(e) => react(reactTarget, e)}
          onMore={() => {
            setReactFor(reactTarget);
            clearSelection();
          }}
        />
      ) : null}

      {loading ? (
        <ActivityIndicator style={{ flex: 1 }} color={colors.primary} />
      ) : !data.length ? (
        // Outside the inverted list, so the text isn't drawn upside down / mirrored.
        <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
          <Text tone="muted" center style={{ padding: 24 }}>
            {t('inbox.noMessages')}
          </Text>
        </View>
      ) : (
        <View style={{ flex: 1 }}>
          <FlatList
            // Re-render bubbles once templates or channels arrive.
            // Re-render on new templates / channels, selection, and a new day (Today → Yesterday).
            extraData={`${templates.dataUpdatedAt}:${channelMap.size}:${selectedList.length}:${dayKey(now)}`}
            data={data}
            inverted
            keyExtractor={(row) => row.key}
            renderItem={({ item, index }) => {
              // Inverted, newest first: the next item is the older neighbour. A new day starts above this one.
              const olderRow = data[index + 1];
              const ts = rowTime(item);
              const newDay = !olderRow || dayKey(rowTime(olderRow)) !== dayKey(ts);
              if (item.kind === 'event')
                return (
                  <View>
                    {newDay ? <DayChip label={dayLabel(ts)} /> : null}
                    <EventChip text={item.text} />
                  </View>
                );
              const ms = rowMessages(item);
              const isSelected = ms.every((m) => selected.has(m.id));
              const first = ms[0];
              return (
                <View>
                  {newDay ? <DayChip label={dayLabel(ts)} /> : null}
                  <View style={isSelected ? { backgroundColor: `${colors.primary}26` } : undefined}>
                    {item.kind === 'album' ? (
                      <MediaAlbum
                        items={item.items}
                        channel={multiChannel && first.channel ? channelMap.get(first.channel) : undefined}
                        onOpen={openMedia}
                        onLongPress={() => toggle(item.items)}
                        onInfo={setInfoFor}
                        onForward={canSend && !selecting ? setForwardFor : undefined}
                        onSave={selecting ? undefined : (items) => void saveMessagesMedia(items, t)}
                        reactions={reactionsOf(item.items)}
                      />
                    ) : (
                      <MessageBubble
                        m={item.m}
                        quoted={quotedOf(item.m)}
                        // A long press selects (WhatsApp-style); the options for one message are under ⋮.
                        onMenu={toggleOne}
                        onInfo={setInfoFor}
                        lookup={lookup}
                        onOpen={openMedia}
                        channel={multiChannel && item.m.channel ? channelMap.get(item.m.channel) : undefined}
                        sender={senderOf(item.m)}
                        hoverActions={hoverFor(item.m)}
                        reactions={reactionsOf([item.m])}
                      />
                    )}
                    {/* While selecting, a tap anywhere on the row selects / unselects it instead of opening media. */}
                    {selecting ? (
                      <Pressable
                        style={StyleSheet.absoluteFill}
                        onPress={() => toggle(ms)}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: isSelected }}
                      />
                    ) : null}
                  </View>
                </View>
              );
            }}
            onEndReached={() => void loadOlder()}
            onEndReachedThreshold={0.3}
            ListFooterComponent={older ? <ActivityIndicator style={{ padding: 12 }} color={colors.primary} /> : undefined}
            contentContainerStyle={{ paddingVertical: 10 }}
            onViewableItemsChanged={onViewable}
            viewabilityConfig={VIEWABILITY}
            onScrollBeginDrag={scrollActive}
            onMomentumScrollBegin={scrollActive}
            onScrollEndDrag={scrollIdle}
            onMomentumScrollEnd={scrollIdle}
          />
          {scrolling && floatingDay ? (
            <View pointerEvents="none" style={styles.floatingDay}>
              <DayChip label={dayLabel(floatingDay)} />
            </View>
          ) : null}
        </View>
      )}

      {!expired && chat && lastInbound && canSend ? (
        <View style={[styles.window, { borderTopColor: colors.border, backgroundColor: colors.surface }]}>
          <View style={[styles.dot, { backgroundColor: colors.success }]} />
          <Text variant="caption" tone="muted" numberOfLines={1} style={{ flex: 1 }}>
            {t('inbox.windowUntil', { time: formatWhen((lastInbound + DAY) * 1000) })}
          </Text>
        </View>
      ) : null}
      {expired ? (
        <View style={[styles.expired, stackNote && { flexDirection: 'column', alignItems: 'stretch' }, { backgroundColor: colors.warningSoft }]}>
          <View style={{ flexDirection: 'row', alignItems: stackNote ? 'flex-start' : 'center', gap: 8, flex: stackNote ? undefined : 1 }}>
            <Clock size={16} color={colors.warning} style={stackNote ? { marginTop: 1 } : undefined} />
            <Text variant="caption" style={{ flex: 1, color: colors.text }}>
              {t('inbox.sessionExpired')}
            </Text>
          </View>
          {canSend ? (
            <Button
              title={t('inbox.sendTemplate')}
              size="sm"
              icon={<FileText size={14} color={colors.onPrimary} />}
              onPress={() => setQuickTpl(true)}
            />
          ) : null}
        </View>
      ) : null}

      {(waChannels.data?.length ?? 0) > 1 ? (
        <Pressable onPress={() => setChannelPicker(true)} style={[styles.via, { backgroundColor: colors.surface, borderTopColor: colors.border }]}>
          {replyChannel ? (
            <ChannelIcon type={replyChannel.kind} color={replyChannel.color} size={18} />
          ) : (
            <View style={[styles.dot, { backgroundColor: colors.success }]} />
          )}
          <Text variant="caption" tone="muted" numberOfLines={1} style={{ flex: 1 }}>
            {t('inbox.replyingVia', { name: replyChannel?.name ?? '—' })}
          </Text>
          <Text variant="caption" tone="primary" style={{ fontWeight: '700' }}>
            {t('inbox.switch')}
          </Text>
        </Pressable>
      ) : null}

      {chat && acct ? (
        <View style={{ paddingBottom: keyboardOpen ? 4 : bar ? bar + 4 : Math.max(insets.bottom, 8) }}>
          {expired ? null : canSend ? (
            <Composer
              acct={acct}
              chat={chat}
              channel={channelId}
              replyTo={replyTo}
              onClearReply={() => setReplyTo(null)}
              disabled={expired}
              onTemplate={() => setQuickTpl(true)}
            />
          ) : (
            // Read-only for a role that can't send: say so rather than offer a box that fails.
            <Text variant="caption" tone="muted" center style={{ padding: 14 }}>
              {t('perm.cantSend')}
            </Text>
          )}
        </View>
      ) : null}
      <MediaViewer state={viewer} onClose={() => setViewer(null)} />
      {menuFor && acct ? (
        <MessageMenu
          acct={acct}
          chatId={id}
          m={menuFor}
          onClose={() => setMenuFor(null)}
          onReply={() => {
            setReplyTo(menuFor);
            setMenuFor(null);
          }}
          onForward={() => {
            setForwardFor([menuFor]);
            setMenuFor(null);
          }}
          onInfo={() => {
            setInfoFor(menuFor);
            setMenuFor(null);
          }}
        />
      ) : null}
      {infoFor ? <MessageInfo m={infoFor} channelName={channelMap.get(infoFor.channel)?.name} onClose={() => setInfoFor(null)} /> : null}
      {reactFor ? (
        <ReactionSheet current={myReaction(reactions.get(reactFor.message_id))} onReact={(e) => react(reactFor, e)} onClose={() => setReactFor(null)} />
      ) : null}
      {quickTpl && chat ? (
        <QuickTemplateSheet contactId={chat.id} channelId={channelId || defaultWaChannel || ''} onClose={() => setQuickTpl(false)} />
      ) : null}
      {forwardFor && acct ? <ForwardSheet acct={acct} messages={forwardFor} onClose={() => setForwardFor(null)} /> : null}
      {chatMenu && chat && acct ? (
        <ChatActionsSheet
          acct={acct}
          chat={chat}
          title={chatMenu === 'status' ? t('inbox.quickStatus') : name}
          only={chatMenu === 'all' ? undefined : chatMenu}
          menu={embedded && chatMenu !== 'assign'}
          menuEnd={contactOpen ? 354 : 14}
          onClose={() => setChatMenu(false)}
        />
      ) : null}
      {channelPicker ? (
        <Sheet open onClose={() => setChannelPicker(false)} title={t('inbox.pickChannel')}>
          <View style={{ gap: 4 }}>
            {(waChannels.data ?? []).map((ch) => {
              const seen = sessions.data?.find((x) => x.channel === ch.id)?.last_seen ?? 0;
              const open = !!seen && now - seen < DAY;
              return (
                <Pressable
                  key={ch.id}
                  onPress={() => {
                    setPickedChannel(ch.id);
                    setChannelPicker(false);
                  }}
                  style={[styles.chRow, { backgroundColor: ch.id === channelId ? colors.primarySoft : 'transparent' }]}
                >
                  <View style={[styles.dot, { backgroundColor: ch.color }]} />
                  <View style={{ flex: 1 }}>
                    <Text variant="bodyStrong">{ch.name}</Text>
                    <Text variant="caption" tone={open ? 'success' : 'muted'}>
                      {ch.number ? `${formatPhone(ch.number)} · ` : ''}
                      {open ? t('inbox.windowOpen') : t('inbox.windowClosed')}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </Sheet>
      ) : null}
    </KeyboardAvoidingView>
  );
}

const VIEWABILITY = { itemVisiblePercentThreshold: 10 };

const styles = StyleSheet.create({
  eventChip: { alignSelf: 'center', maxWidth: '80%', paddingHorizontal: 12, paddingVertical: 5, borderRadius: 999, marginVertical: 6 },
  dayChip: {
    alignSelf: 'center',
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 999,
    marginVertical: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  floatingDay: { position: 'absolute', top: 2, start: 0, end: 0, alignItems: 'center' },
  botMark: { width: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, paddingBottom: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  hbtn: { minWidth: 40, minHeight: 40, padding: 6, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5, borderRadius: 10 },
  hlabel: { fontWeight: '600' },
  window: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 6, borderTopWidth: StyleSheet.hairlineWidth },
  expired: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 8 },
  via: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 7, borderTopWidth: StyleSheet.hairlineWidth },
  dot: { width: 10, height: 10, borderRadius: 5 },
  hoverBtn: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: StyleSheet.hairlineWidth },
  chRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: 12 },
});
