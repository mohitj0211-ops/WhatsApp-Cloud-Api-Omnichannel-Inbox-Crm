/**
 * One message in a WhatsApp thread. Draws every kind the inbox receives:
 * text, image / video / audio / voice / document / sticker (with captions),
 * location, contacts, templates (variables filled in), interactive messages
 * and the exact button or list item a lead tapped. Reactions show as pills
 * under the message they react to (a sticker, like a reaction, has no bubble). Shows the
 * quoted message for replies, delivery ticks for outgoing ones, and which
 * channel (WhatsApp number, Instagram, RCS…) the message travelled over.
 */
import { formatTime } from '@/lib/time';
import type { Template } from '@ab-ecosystem/cpaas';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import * as WebBrowser from 'expo-web-browser';
import { useQuery } from '@tanstack/react-query';
import { Check, CheckCheck, CircleAlert, ClipboardList, Clock, Download, FileText, Image as ImageIcon, MapPin, MousePointerClick, Pause, Play, User, UserPlus, Video as VideoIcon } from 'lucide-react-native';
import { memo, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Linking, Pressable, StyleSheet, View } from 'react-native';

import { canExport, saveSubmissionImage, saveSubmissionPdf } from '@/lib/submissionExport';
import { toast } from '@/lib/toast';
import { describeCrmError } from '@/services/crm/client';
import { addSubmissionToContactCrm } from '@/services/crm/formSubmissions';
import { formsEnabled, listSubmissions, type FormSubmission } from '@/services/forms';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { iconButton } from '@/lib/a11y';
import { ChannelIcon } from '@/components/channels/ChannelBits';
import { Text } from '@/components/ui';
import { TemplatePreview } from '@/components/whatsapp/TemplatePreview';
import { LinkText } from './LinkText';
import { ReactionPills } from './Reactions';
import { previewText, renderContent, templateButtonUrl, templateMedia, type Rendered } from '@/services/inbox/render';
import type { ChatMessage } from '@/services/inbox/store';
import type { Reaction } from '@/services/inbox/reactions';
import { isMine } from '@/services/inbox/albums';
import { useTheme } from '@/theme/ThemeProvider';
import { ChatImage } from '@/components/inbox/ChatImage';

const open = (url: string) => {
  if (!url || url.startsWith('file:') || url.startsWith('content:')) return;
  void WebBrowser.openBrowserAsync(url).catch(() => Linking.openURL(url));
};

/** The channel a message came or went over, for its badge. */
export type MessageChannel = { kind: string; color: string; name: string };

const time = (ts: number) => formatTime(ts * 1000);

/** A bubble's colours, shared with the album card. */
export const useBubbleColors = (mine: boolean) => {
  const { colors } = useTheme();
  // Own messages sit on the soft brand tint; theirs on a plain card with a hairline. Both follow the theme.
  return {
    bg: mine ? colors.primarySoft : colors.surface,
    border: mine ? colors.primarySoft : colors.border,
    meta: mine ? colors.textMuted : colors.textFaint,
  };
};

/** Channel icon, time and ticks (or "not sent"), bottom right of a bubble. */
export function MessageMeta({
  m,
  mine,
  color,
  channel,
  onInfo,
}: {
  m: ChatMessage;
  mine: boolean;
  color: string;
  channel?: MessageChannel;
  onInfo: (m: ChatMessage) => void;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <View style={styles.meta}>
      {channel ? (
        <View accessibilityLabel={channel.name} style={styles.channel}>
          <ChannelIcon type={channel.kind} color={channel.color} size={15} />
        </View>
      ) : null}
      <Text style={{ color, fontSize: 11 }}>{time(m.timestamp)}</Text>
      {m.status === 'failed' ? (
        // Just the icon here; the reason opens on tap.
        <Pressable onPress={() => onInfo(m)} hitSlop={12} style={styles.failed}>
          <CircleAlert size={14} color={colors.danger} />
          <Text style={{ color: colors.danger, fontSize: 11, fontWeight: '600' }}>{t('inbox.notSent')}</Text>
        </Pressable>
      ) : mine ? (
        <Ticks m={m} color={color} />
      ) : null}
    </View>
  );
}

function Ticks({ m, color }: { m: ChatMessage; color: string }) {
  return <StatusTicks status={m.status} pending={m.pending} color={color} />;
}

/** WhatsApp-style ticks: ✓ sent, ✓✓ delivered, blue ✓✓ read (also on the chat list). */
export function StatusTicks({ status, pending, color, size = 14 }: { status: string; pending?: boolean; color: string; size?: number }) {
  const { colors } = useTheme();
  if (pending) return <Clock size={size - 2} color={color} />;
  if (status === 'failed') return <CircleAlert size={size - 1} color={colors.danger} />;
  if (status === 'read') return <CheckCheck size={size} color="#53BDEB" />;
  if (status === 'delivered') return <CheckCheck size={size} color={color} />;
  return <Check size={size} color={color} />;
}

/** Over media that is still uploading. */
function UploadSpinner() {
  return (
    <View pointerEvents="none" style={styles.uploading}>
      <ActivityIndicator color="#fff" />
    </View>
  );
}

function AudioChip({ link, tint }: { link: string; tint: string }) {
  const player = useAudioPlayer(link || null);
  const status = useAudioPlayerStatus(player);
  const pct = status.duration ? Math.min(1, status.currentTime / status.duration) : 0;
  const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  return (
    <View style={styles.audio}>
      <Pressable
        {...iconButton(status.playing ? 'Pause' : 'Play voice note')}
        onPress={() => {
          if (status.playing) player.pause();
          else {
            if (status.didJustFinish || (status.duration && status.currentTime >= status.duration)) void player.seekTo(0);
            player.play();
          }
        }}
        style={[styles.play, { backgroundColor: tint }]}
        hitSlop={6}
      >
        {status.playing ? <Pause size={16} color="#fff" fill="#fff" /> : <Play size={16} color="#fff" fill="#fff" />}
      </Pressable>
      <View style={{ flex: 1, gap: 4 }}>
        <View style={[styles.track, { backgroundColor: `${tint}33` }]}>
          <View style={[styles.trackFill, { width: `${pct * 100}%`, backgroundColor: tint }]} />
        </View>
        <Text variant="micro" tone="muted" style={{ letterSpacing: 0 }}>
          {mmss(status.playing || status.currentTime ? status.currentTime : status.duration || 0)}
        </Text>
      </View>
    </View>
  );
}

function Body({
  r,
  mine,
  lookup,
  onOpen,
  onLongPress,
  meta,
  localUri,
  uploading,
  messageId,
  submissionMeta,
}: {
  r: Rendered;
  /** Keeps a loaded photo steady when the same message comes back with a new link. */
  messageId?: string;
  mine: boolean;
  /** The file this was sent from: shown until the uploaded copy has loaded. */
  localUri?: string;
  /** Still uploading: a spinner over the media. */
  uploading?: boolean;
  /** A sent template draws the time and ticks itself, above its buttons. */
  meta?: React.ReactNode;
  lookup?: (name: string, language: string) => Template | undefined;
  onOpen?: (r: Rendered) => void;
  /** Media, documents and links take the tap; a long press still opens the message options. */
  onLongPress?: () => void;
  /** For a form reply: who sent it and when, so the answers can be exported as a PDF. */
  submissionMeta?: { id: string; from: string; at: number };
}) {
  const { t } = useTranslation();
  const { colors, radius } = useTheme();
  // Both sides use theme text colours: the own-message tint is light enough for normal text in either scheme.
  const darkMine = mine && colors.scheme === 'dark';
  const text = colors.text;
  const muted = colors.textMuted;
  const link = colors.primaryText;
  void lookup;

  switch (r.kind) {
    case 'text':
      return <LinkText text={r.text} style={{ color: text, fontSize: 15, lineHeight: 21 }} linkColor={link} />;
    case 'media':
      return (
        <View style={{ gap: 6 }}>
          {r.media === 'image' || r.media === 'sticker' ? (
            <Pressable onLongPress={onLongPress} delayLongPress={250} onPress={() => (onOpen ? onOpen(r) : open(r.link))}>
              <ChatImage
                uri={r.link}
                messageId={messageId}
                accessibilityLabel={r.caption || (r.media === 'sticker' ? 'Sticker' : 'Photo')}
                placeholder={localUri ? { uri: localUri } : undefined}
                placeholderContentFit="cover"
                transition={localUri ? 0 : 150}
                style={r.media === 'sticker' ? styles.sticker : [styles.image, { borderRadius: radius.sm, backgroundColor: colors.surfaceAlt }]}
                contentFit={r.media === 'sticker' ? 'contain' : 'cover'}
              />
              {uploading ? <UploadSpinner /> : null}
            </Pressable>
          ) : r.media === 'video' ? (
            <Pressable
              onLongPress={onLongPress}
              delayLongPress={250}
              onPress={() => (onOpen ? onOpen(r) : open(r.link))}
              {...iconButton('Play video')}
              style={[styles.image, styles.videoTile, { borderRadius: radius.sm }]}
            >
              {uploading ? (
                <UploadSpinner />
              ) : (
                <View style={styles.videoPlay}>
                  <Play size={22} color="#fff" fill="#fff" />
                </View>
              )}
              <VideoIcon size={14} color="#fff" style={{ position: 'absolute', start: 10, bottom: 10 }} />
            </Pressable>
          ) : r.media === 'audio' || r.media === 'voice' ? (
            <View>
              <AudioChip link={r.link} tint={colors.primary} />
              {uploading ? <UploadSpinner /> : null}
            </View>
          ) : (
            <Pressable
              onLongPress={onLongPress}
              delayLongPress={250}
              onPress={() => (onOpen ? onOpen(r) : open(r.link))}
              style={[styles.doc, { backgroundColor: mine ? colors.surface : colors.surfaceAlt, borderRadius: radius.sm }]}
            >
              {uploading ? <ActivityIndicator color={colors.primary} /> : <FileText size={22} color={colors.primary} />}
              <Text numberOfLines={2} style={{ flex: 1, color: text, fontWeight: '500' }}>
                {r.filename || t('inbox.document')}
              </Text>
            </Pressable>
          )}
          {r.caption ? <LinkText text={r.caption} style={{ color: text, fontSize: 15, lineHeight: 21 }} linkColor={link} /> : null}
        </View>
      );
    case 'location':
      return (
        <Pressable
          onLongPress={onLongPress}
          delayLongPress={250}
          onPress={() => void Linking.openURL(`https://maps.google.com/?q=${r.lat},${r.lng}`)}
          style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}
        >
          <MapPin size={20} color={colors.danger} />
          <View style={{ flex: 1 }}>
            <Text style={{ color: text, fontWeight: '600' }}>{r.name || t('inbox.location')}</Text>
            {r.address ? <Text style={{ color: muted, fontSize: 13 }}>{r.address}</Text> : null}
          </View>
        </Pressable>
      );
    case 'contacts':
      return (
        <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
          <User size={18} color={muted} />
          <Text style={{ color: text }}>{r.names.join(', ')}</Text>
        </View>
      );
    case 'template': {
      // The media header opens in the viewer like any other photo, video or document.
      const headerMedia = templateMedia(r);
      const openHeader = headerMedia ? () => (onOpen ? onOpen(headerMedia) : open(headerMedia.kind === 'media' ? headerMedia.link : '')) : undefined;
      // The header opens the media; each button does what it does for the lead (link, call).
      return r.parsed ? (
        <TemplatePreview
          bare
          template={r.parsed}
          values={(n) => r.values[n]}
          headerValues={(n) => r.headerValues[n]}
          mediaUri={r.mediaLink || undefined}
          mediaName={r.filename || undefined}
          meta={meta}
          onMediaPress={openHeader}
          onLongPress={onLongPress}
          onButtonPress={(b, i) => {
            if (b.type === 'URL') open(templateButtonUrl(r, b.url, i));
            else if (b.type === 'PHONE_NUMBER' && b.phone) void Linking.openURL(`tel:${b.phone.replace(/[^\d+]/g, '')}`);
          }}
        />
      ) : (
        <View style={{ gap: 4 }}>
          <Text variant="micro" style={{ color: muted, letterSpacing: 0 }}>
            📋 {r.name}
          </Text>
          {headerMedia ? (
            <Pressable onLongPress={onLongPress} delayLongPress={250} onPress={openHeader}>
              <Text style={{ color: link, fontWeight: '600' }}>
                {{ image: '📷', video: '🎬', document: '📄' }[r.media as string] ?? '📎'} {r.filename || r.media}
              </Text>
            </Pressable>
          ) : null}
          <LinkText text={r.fallback || Object.values(r.values).join(' · ')} style={{ color: text, fontSize: 15, lineHeight: 21 }} linkColor={link} />
        </View>
      );
    }
    case 'interactive':
      return (
        <View style={{ gap: 6 }}>
          {r.header ? <Text style={{ color: text, fontWeight: '700' }}>{r.header}</Text> : null}
          {r.body ? <LinkText text={r.body} style={{ color: text, fontSize: 15, lineHeight: 21 }} linkColor={link} /> : null}
          {r.footer ? <Text style={{ color: muted, fontSize: 12 }}>{r.footer}</Text> : null}
          {r.buttons.map((b, i) => (
            <View key={i} style={[styles.ibtn, { borderTopColor: colors.border }]}>
              <Text style={{ color: colors.primaryText, fontWeight: '600' }}>{b}</Text>
            </View>
          ))}
        </View>
      );
    case 'reply':
      return (
        <View style={{ gap: 4 }}>
          <View style={[styles.clicked, { backgroundColor: mine ? colors.surface : colors.primarySoft }]}>
            <MousePointerClick size={14} color={colors.primary} />
            <Text variant="micro" style={{ color: colors.primaryText, letterSpacing: 0 }}>
              {r.via === 'list' ? t('inbox.pickedFromList') : t('inbox.tappedButton')}
            </Text>
          </View>
          <Text style={{ color: text, fontSize: 15, fontWeight: '600' }}>{r.title}</Text>
          {r.description ? <Text style={{ color: muted, fontSize: 13 }}>{r.description}</Text> : null}
        </View>
      );
    case 'formReply':
      return <FormReplyBody r={r} text={text} muted={muted} colors={colors} meta={submissionMeta} />;
    case 'reaction':
      // Only when the message it reacts to isn't loaded (otherwise it sits under that message).
      return r.emoji ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Text style={{ fontSize: 22 }}>{r.emoji}</Text>
          <Text style={{ color: muted, fontStyle: 'italic', fontSize: 13 }}>{t('inbox.reactedToMessage')}</Text>
        </View>
      ) : (
        <Text style={{ color: muted, fontStyle: 'italic', fontSize: 13 }}>{t('inbox.reactionRemoved')}</Text>
      );
    default:
      return <Text style={{ color: muted, fontStyle: 'italic' }}>{t('inbox.unsupported', { type: r.type })}</Text>;
  }
}

function MessageBubbleInner({
  m,
  quoted,
  onMenu,
  onInfo,
  lookup,
  onOpen,
  channel,
  reactions,
  sender,
  hoverActions,
}: {
  m: ChatMessage;
  /** Who sent our message (team member, Campaign, Bot…), shown on top of it. */
  sender?: string;
  /** Desktop: small buttons beside the bubble while the pointer is on it (react, reply, more). */
  hoverActions?: ReactNode;
  quoted?: ChatMessage;
  /** Reactions to this message, drawn under it. */
  reactions?: Reaction[];
  /** Shown as a small icon by the time, so a contact writing on several channels is easy to follow. */
  channel?: MessageChannel;
  /** Long press: reply, forward, copy, info… */
  onMenu: (m: ChatMessage) => void;
  /** The failed icon: why it wasn't delivered. */
  onInfo: (m: ChatMessage) => void;
  lookup?: (name: string, language: string) => Template | undefined;
  /** Opens media in the in-app viewer. */
  onOpen?: (r: Rendered, m: ChatMessage) => void;
}) {
  const { colors, scheme } = useTheme();
  const mine = isMine(m);
  const r = useMemo(() => renderContent(m.content, lookup), [m.content, lookup]);
  const dark = scheme === 'dark';
  const { bg, border, meta: metaColor } = useBubbleColors(mine);
  // A sticker floats on the wallpaper, as on WhatsApp; its time sits on a small pill.
  const bare = r.kind === 'media' && r.media === 'sticker';
  const meta = bare ? colors.textMuted : metaColor;
  const wide = r.kind === 'template' || r.kind === 'media';
  const metaRow = bare ? (
    <View style={[styles.bareMeta, { backgroundColor: colors.surface }]}>
      <MessageMeta m={m} mine={mine} color={meta} channel={channel} onInfo={onInfo} />
    </View>
  ) : (
    <MessageMeta m={m} mine={mine} color={meta} channel={channel} onInfo={onInfo} />
  );
  // A drawn template carries the time itself (above its buttons, as WhatsApp does).
  const metaInside = r.kind === 'template' && !!r.parsed;

  const [hover, setHover] = useState(false);
  return (
    <View
      style={[styles.row, { alignItems: mine ? 'flex-end' : 'flex-start' }]}
      {...(hoverActions ? ({ onMouseEnter: () => setHover(true), onMouseLeave: () => setHover(false) } as object) : {})}
    >
      <View style={{ flexDirection: mine ? 'row-reverse' : 'row', alignItems: 'center', gap: 6, maxWidth: wide ? '86%' : '84%' }}>
      <Pressable
        onLongPress={() => !m.pending && onMenu(m)}
        delayLongPress={250}
        style={[
          styles.bubble,
          { backgroundColor: bg, borderColor: border, borderWidth: StyleSheet.hairlineWidth, borderTopEndRadius: mine ? 4 : 16, borderTopStartRadius: mine ? 16 : 4, flexShrink: 1, minWidth: 0 },
          // On a wide desktop pane, long text stays a readable line length instead of running the full width.
          { maxWidth: wide ? 560 : 520 },
          bare && { backgroundColor: 'transparent', borderWidth: 0, paddingHorizontal: 0 },
        ]}
      >
        {sender && mine ? (
          <Text style={{ color: colors.primaryText, fontSize: 12, fontWeight: '700' }} numberOfLines={1}>
            {sender}
          </Text>
        ) : null}
        {quoted ? (
          <View style={[styles.quote, { borderStartColor: colors.primary, backgroundColor: mine ? colors.surface : colors.surfaceAlt }]}>
            <Text variant="micro" style={{ color: colors.primaryText, letterSpacing: 0 }}>
              {quoted.direction === 'outbound' || quoted.status !== 'received' ? '↩ You' : '↩'}
            </Text>
            <Text numberOfLines={2} style={{ color: colors.textMuted, fontSize: 13 }}>
              {previewText(quoted.content, lookup)}
            </Text>
          </View>
        ) : null}
        <Body
          r={r}
          mine={mine && !dark}
          lookup={lookup}
          onOpen={onOpen ? (x) => onOpen(x, m) : undefined}
          onLongPress={m.pending ? undefined : () => onMenu(m)}
          meta={metaInside ? metaRow : undefined}
          localUri={m.localUri}
          messageId={m.id}
          submissionMeta={{ id: m.id, from: m.identifier, at: (m.timestamp || 0) * 1000 }}
          // Only while the file uploads; then the clock tick says it's on its way.
          uploading={m.pending && !m.sentLink}
        />
        {metaInside ? null : metaRow}
      </Pressable>
      {hoverActions && hover && !m.pending ? <View style={{ flexDirection: 'row', gap: 2 }}>{hoverActions}</View> : null}
      </View>
      {reactions?.length ? <ReactionPills reactions={reactions} mine={mine} /> : null}
    </View>
  );
}

export const MessageBubble = memo(MessageBubbleInner);

const last10Digits = (n: string) => String(n || '').replace(/\D/g, '').slice(-10);
// Option values come back as slugs (e.g. "double_stand", "i_agree"). Prettify ONLY slug-looking
// values (lowercase words joined by _ , or a bare lowercase word) so free text / emails / numbers
// are left untouched. Multi-select values are comma-joined — prettify each part.
const prettyAnswerValue = (v: string): string =>
  String(v ?? '').split(',').map((part) => {
    const t = part.trim();
    if (/^[a-z0-9]+(?:_[a-z0-9]+)+$/.test(t) || /^[a-z]{2,}$/.test(t)) return t.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    return t;
  }).filter(Boolean).join(', ');

/**
 * A WhatsApp Flow / form submission shown in the chat. Prefers the engine's stored submission
 * (correct question order, real labels, real form name) matched to this message by phone + time;
 * falls back to the raw reply. Offers one-click Save PDF, Save image, and Add to contact CRM.
 */
function FormReplyBody({ r, text, muted, colors, meta }: {
  r: Extract<Rendered, { kind: 'formReply' }>;
  text: string;
  muted: string;
  colors: ReturnType<typeof useTheme>['colors'];
  meta?: { id: string; from: string; at: number };
}) {
  const { channelId } = useWhatsAppConfig();
  const phone = last10Digits(meta?.from || '');
  const subsQ = useQuery({
    queryKey: ['forms', 'subs', channelId, 'all'],
    queryFn: () => listSubmissions(channelId!, 'all'),
    enabled: !!channelId && !!phone && formsEnabled(),
    staleTime: 15_000,
  });
  // Match this exact message to a stored submission (same contact, closest time within 15 min).
  const matched = useMemo(() => {
    if (!meta || !phone) return null;
    const list = (subsQ.data?.submissions ?? []).filter((s) => last10Digits(s.from) === phone);
    let best: FormSubmission | null = null, bestD = Infinity;
    for (const s of list) { const d = Math.abs((s.at || 0) - (meta.at || 0)); if (d < bestD) { bestD = d; best = s; } }
    return best && bestD <= 15 * 60_000 ? best : null;
  }, [subsQ.data, phone, meta]);

  // The submission to render/export — the stored one (clean) or one built from the raw reply.
  const submission: FormSubmission = useMemo(() => {
    if (matched) return { ...matched, answers: Object.fromEntries(Object.entries(matched.answers).map(([k, v]) => [k, prettyAnswerValue(String(v))])) };
    return {
      id: meta?.id || 'sub', formId: null, formName: r.name,
      from: String(meta?.from || '').replace(/\D/g, ''),
      answers: Object.fromEntries(r.answers.map((a) => [a.label, prettyAnswerValue(a.value)])),
      at: meta?.at || 0,
    };
  }, [matched, r, meta]);

  const rows = Object.entries(submission.answers);
  const [busy, setBusy] = useState<'' | 'img' | 'pdf' | 'crm'>('');
  const doExport = async (kind: 'img' | 'pdf') => {
    if (busy) return; setBusy(kind);
    try { await (kind === 'img' ? saveSubmissionImage : saveSubmissionPdf)(submission); }
    catch (e) { toast((e as Error)?.message || "Couldn't generate the file", { tone: 'danger' }); }
    finally { setBusy(''); }
  };
  const doCrm = async () => {
    if (busy) return; setBusy('crm');
    try {
      const res = await addSubmissionToContactCrm(submission);
      toast(res.fieldsSet ? `Saved to ${res.contactName}'s CRM — ${res.fieldsSet} field${res.fieldsSet === 1 ? '' : 's'}${res.contactCreated ? ' (new contact)' : ''}` : 'Nothing to save', { tone: 'success' });
    } catch (e) { toast(describeCrmError(e), { tone: 'danger' }); }
    finally { setBusy(''); }
  };

  const actionPill = (icon: ReactNode, label: string, onPress: () => void, spinning: boolean) => (
    <Pressable onPress={onPress} disabled={!!busy} accessibilityRole="button" hitSlop={6} style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 5, paddingHorizontal: 10, borderRadius: 999, borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border, backgroundColor: colors.surface, opacity: busy ? 0.6 : 1 }}>
      {spinning ? <ActivityIndicator size="small" color={colors.primary} /> : icon}
      <Text variant="micro" weight="700" style={{ color: colors.primaryText }}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={{ gap: 7, minWidth: 210 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <ClipboardList size={15} color={colors.primary} />
        <Text style={{ color: text, fontWeight: '700', flex: 1 }} numberOfLines={2}>{submission.formName || 'Form response'}</Text>
      </View>
      {rows.length ? (
        <View style={{ gap: 4, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, paddingTop: 6 }}>
          {rows.map(([k, v], i) => (
            <View key={i} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
              <Text style={{ color: muted, fontSize: 12.5, width: 120 }} numberOfLines={3}>{k}</Text>
              <Text style={{ color: text, fontSize: 13.5, flex: 1, fontWeight: '500' }}>{String(v) || '—'}</Text>
            </View>
          ))}
        </View>
      ) : (
        <Text style={{ color: muted, fontSize: 13 }}>Form submitted</Text>
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2, paddingTop: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }}>
        {actionPill(<UserPlus size={13} color={colors.primary} />, busy === 'crm' ? 'Saving…' : 'Add to CRM', doCrm, busy === 'crm')}
        {canExport() ? actionPill(<Download size={13} color={colors.primary} />, busy === 'pdf' ? 'Saving…' : 'PDF', () => doExport('pdf'), busy === 'pdf') : null}
        {canExport() ? actionPill(<ImageIcon size={13} color={colors.primary} />, busy === 'img' ? 'Saving…' : 'Image', () => doExport('img'), busy === 'img') : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { paddingHorizontal: 10, marginVertical: 2 },
  bareMeta: { alignSelf: 'flex-end', borderRadius: 8, paddingHorizontal: 6, paddingVertical: 1 },
  bubble: { borderRadius: 16, paddingHorizontal: 10, paddingVertical: 7, gap: 4 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-end' },
  channel: { opacity: 0.9 },
  failed: { flexDirection: 'row', alignItems: 'center', gap: 3 },
  quote: { borderStartWidth: 3, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 4, gap: 1 },
  image: { width: 240, height: 240 },
  sticker: { width: 130, height: 130 },
  uploading: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    start: 0,
    end: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.25)',
    borderRadius: 8,
  },
  videoTile: { backgroundColor: '#111', alignItems: 'center', justifyContent: 'center' },
  videoPlay: { width: 54, height: 54, borderRadius: 27, backgroundColor: 'rgba(0,0,0,0.5)', alignItems: 'center', justifyContent: 'center' },
  doc: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10, minWidth: 200 },
  audio: { flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 210 },
  play: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  track: { height: 4, borderRadius: 2, overflow: 'hidden' },
  trackFill: { height: 4 },
  ibtn: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 6, alignItems: 'center' },
  clicked: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
});
