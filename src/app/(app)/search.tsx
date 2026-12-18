/**
 * One search box for the whole workspace. Results come in three groups: contacts (the CRM),
 * chats (conversations in the inbox) and messages (words inside recent conversations on this
 * device). On a computer the arrow keys move through every result and Enter opens it.
 */
import type { Chat } from '@ab-ecosystem/cpaas';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { MessageCircle, Search, UserRound, X } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { ListSkeleton } from '@/components/leads/ListSkeleton';
import { Avatar, Button, EmptyState, Row, Screen, Text } from '@/components/ui';
import { useLeads } from '@/hooks/queries';
import { useTemplateLookup } from '@/hooks/useTemplateLookup';
import { iconButton } from '@/lib/a11y';
import { formatPhone } from '@/lib/phone';
import { isMine } from '@/services/inbox/albums';
import { searchChats } from '@/services/inbox/manager';
import { previewText } from '@/services/inbox/render';
import { identifierOf } from '@/services/inbox/send';
import { useAccountInbox } from '@/services/inbox/store';
import { useAccountsStore } from '@/stores/accounts';
import { openContact } from '@/stores/contactPanel';
import { useTheme } from '@/theme/ThemeProvider';

const CONTACTS = 8;
const CHATS = 6;
const MESSAGES = 10;

type Hit = { key: string; open: () => void };

const chatName = (c: Chat) => [c.name?.first_name, c.name?.last_name].filter(Boolean).join(' ') || formatPhone(identifierOf(c)) || '—';
const when = (ts: number) => {
  const d = new Date(ts * 1000);
  const today = new Date();
  return d.toDateString() === today.toDateString()
    ? d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    : d.toLocaleDateString([], { day: 'numeric', month: 'short' });
};

/** Waits until typing pauses before searching the server. */
function useSettled(value: string, ms = 250) {
  const [v, setV] = useState(value);
  useEffect(() => {
    const id = setTimeout(() => setV(value), ms);
    return () => clearTimeout(id);
  }, [value, ms]);
  return v;
}

export default function SearchScreen() {
  const { t } = useTranslation();
  const { colors, radius } = useTheme();
  const [q, setQ] = useState('');
  const term = useSettled(q.trim());
  const ready = term.length >= 2;
  const acct = useAccountsStore((s) => s.activeId);
  const inbox = useAccountInbox(acct);
  const lookup = useTemplateLookup();

  const leads = useLeads({ search: ready ? term : undefined });
  const contacts = useMemo(() => (ready ? (leads.data?.pages.flatMap((p) => p.leads) ?? []) : []), [leads.data, ready]);
  const chats = useQuery({
    queryKey: ['search-chats', acct, term],
    queryFn: () => searchChats(acct!, term),
    enabled: ready && !!acct,
    staleTime: 30_000,
  });
  // Words inside conversations already on this device (newest first). The server has no message search.
  const messages = useMemo(() => {
    if (!ready) return [];
    const needle = term.toLowerCase();
    const byId = new Map(inbox.chats.map((c) => [c.id, c]));
    const out: { chat: Chat; id: string; text: string; at: number; mine: boolean }[] = [];
    for (const [cid, list] of Object.entries(inbox.threads)) {
      const chat = byId.get(cid);
      if (!chat) continue;
      for (const m of list) {
        const text = previewText(m.content, lookup);
        if (text && text.toLowerCase().includes(needle)) out.push({ chat, id: String(m.id ?? m.message_id), text, at: m.timestamp ?? 0, mine: isMine(m) });
      }
    }
    return out.sort((a, b) => b.at - a.at).slice(0, MESSAGES);
  }, [ready, term, inbox.threads, inbox.chats, lookup]);

  const chatList = (chats.data ?? []).slice(0, CHATS);
  const openChat = (id: string) => router.push({ pathname: '/(app)/chat/[id]', params: { id } });

  // Every result in reading order, for the arrow keys.
  const hits: Hit[] = [
    ...contacts.slice(0, CONTACTS).map((l) => ({ key: `l:${l.id}`, open: () => openContact(l.id) })),
    ...chatList.map((c) => ({ key: `c:${c.id}`, open: () => openChat(c.id) })),
    ...messages.map((m) => ({ key: `m:${m.chat.id}:${m.id}`, open: () => openChat(m.chat.id) })),
  ];
  // The keyboard highlight belongs to the current search; new words start with nothing highlighted.
  const [pick, setPick] = useState<{ term: string; i: number }>({ term, i: -1 });
  const active = pick.term === term ? pick.i : -1;
  const hitsRef = useRef(hits);
  const activeRef = useRef(active);
  const termRef = useRef(term);
  useEffect(() => {
    hitsRef.current = hits;
    activeRef.current = active;
    termRef.current = term;
  });
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      const n = hitsRef.current.length;
      if (e.key === 'Escape') {
        setQ('');
        return;
      }
      if (!n) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const i = activeRef.current;
        setPick({ term: termRef.current, i: e.key === 'ArrowDown' ? Math.min(n - 1, i + 1) : Math.max(0, i - 1) });
      } else if (e.key === 'Enter') {
        const h = hitsRef.current[Math.max(0, activeRef.current)];
        if (h) {
          e.preventDefault();
          h.open();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const isActive = (key: string) => active >= 0 && hits[active]?.key === key;

  const loading = ready && (leads.isLoading || chats.isLoading);
  const nothing = ready && !loading && !contacts.length && !chatList.length && !messages.length;

  return (
    <Screen title={t('searchPage.title', { defaultValue: 'Search' })} back padded={false} maxWidth={820}>
      <View style={[styles.search, { backgroundColor: colors.surface, borderColor: colors.borderStrong, borderRadius: radius.md }]}>
        <Search size={18} color={colors.textFaint} />
        <TextInput
          autoFocus
          placeholder={t('searchPage.placeholder', { defaultValue: 'Name, number or words from a message' })}
          placeholderTextColor={colors.textFaint}
          value={q}
          onChangeText={setQ}
          returnKeyType="search"
          autoCorrect={false}
          accessibilityLabel={t('searchPage.title', { defaultValue: 'Search' })}
          style={[styles.input, { color: colors.text }]}
        />
        {q ? (
          <Pressable onPress={() => setQ('')} hitSlop={10} style={[styles.clear, { backgroundColor: colors.surfaceAlt }]} {...iconButton(t('common.clear', { defaultValue: 'Clear' }))}>
            <X size={14} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </View>
      {Platform.OS === 'web' && hits.length ? (
        <Text variant="caption" tone="faint" style={{ paddingHorizontal: 20, marginTop: -2, marginBottom: 6 }}>
          {t('searchPage.keys', { defaultValue: 'Use ↑ ↓ to move and Enter to open. Esc clears the search.' })}
        </Text>
      ) : null}

      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 48, gap: 20 }} keyboardShouldPersistTaps="handled">
        {!ready ? (
          <EmptyState
            icon={<Search size={26} color={colors.primaryText} />}
            title={t('searchPage.hintTitleAll', { defaultValue: 'Find anyone, any chat' })}
            body={t('searchPage.hintBodyAll', { defaultValue: 'Type at least two letters: a name, part of a phone number, or words someone wrote.' })}
          />
        ) : null}
        {loading && !contacts.length && !chatList.length ? <ListSkeleton rows={5} avatar label="Searching" /> : null}
        {nothing ? <EmptyState title={t('searchPage.noMatchesAll', { q: term, defaultValue: 'Nothing matches “{{q}}”' })} body={t('searchPage.noMatchesBody')} /> : null}

        {contacts.length ? (
          <Group
            title={t('searchPage.contacts', { defaultValue: 'Contacts' })}
            count={contacts.length}
            more={
              contacts.length > CONTACTS || leads.hasNextPage
                ? { label: t('searchPage.allContacts', { defaultValue: 'See all in Contacts' }), onPress: () => router.push({ pathname: '/(app)/(tabs)/contacts', params: { q: term } }) }
                : undefined
            }
          >
            {contacts.slice(0, CONTACTS).map((l) => (
              <ResultRow
                key={l.id}
                active={isActive(`l:${l.id}`)}
                onPress={() => openContact(l.id)}
                leading={<Avatar name={l.name} uri={l.avatarUrl} size={36} />}
                title={l.name}
                line={l.phone ? formatPhone(l.phone) : t('leads.noNumber')}
                kind={<UserRound size={14} color={colors.textFaint} />}
                highlight={term}
              />
            ))}
          </Group>
        ) : null}

        {chatList.length ? (
          <Group title={t('searchPage.chats', { defaultValue: 'Chats' })} count={chatList.length}>
            {chatList.map((c) => (
              <ResultRow
                key={c.id}
                active={isActive(`c:${c.id}`)}
                onPress={() => openChat(c.id)}
                leading={<Avatar name={chatName(c)} uri={c.profile?.whatsapp?.profile_pic} size={36} />}
                title={chatName(c)}
                line={formatPhone(identifierOf(c))}
                meta={c.last_seen ? when(c.last_seen) : undefined}
                kind={<MessageCircle size={14} color={colors.textFaint} />}
                highlight={term}
              />
            ))}
          </Group>
        ) : null}

        {messages.length ? (
          <Group title={t('searchPage.messages', { defaultValue: 'Messages' })} count={messages.length} note={t('searchPage.messagesNote', { defaultValue: 'From recent conversations opened on this device' })}>
            {messages.map((m) => (
              <ResultRow
                key={`${m.chat.id}:${m.id}`}
                active={isActive(`m:${m.chat.id}:${m.id}`)}
                onPress={() => openChat(m.chat.id)}
                leading={<Avatar name={chatName(m.chat)} uri={m.chat.profile?.whatsapp?.profile_pic} size={36} />}
                title={chatName(m.chat)}
                line={`${m.mine ? `${t('searchPage.you', { defaultValue: 'You' })}: ` : ''}${m.text}`}
                meta={when(m.at)}
                highlight={term}
                lines={2}
              />
            ))}
          </Group>
        ) : null}
      </ScrollView>
    </Screen>
  );
}

function Group({ title, count, note, more, children }: { title: string; count: number; note?: string; more?: { label: string; onPress: () => void }; children: ReactNode }) {
  const { colors, radius } = useTheme();
  return (
    <View style={{ gap: 8 }} accessibilityRole="list" accessibilityLabel={title}>
      <Row style={{ alignItems: 'baseline', paddingHorizontal: 4 }}>
        <Text variant="h3" style={{ flex: 1 }} accessibilityRole="header">
          {title}
        </Text>
        <Text variant="caption" tone="faint" style={{ fontVariant: ['tabular-nums'] }}>
          {count}
        </Text>
      </Row>
      {note ? (
        <Text variant="caption" tone="faint" style={{ paddingHorizontal: 4, marginTop: -4 }}>
          {note}
        </Text>
      ) : null}
      <View style={{ backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: radius.lg, overflow: 'hidden' }}>{children}</View>
      {more ? <Button title={more.label} variant="ghost" size="sm" onPress={more.onPress} style={{ alignSelf: 'flex-start' }} /> : null}
    </View>
  );
}

function ResultRow({
  title,
  line,
  meta,
  leading,
  kind,
  active,
  onPress,
  highlight,
  lines = 1,
}: {
  title: string;
  line?: string;
  meta?: string;
  leading: ReactNode;
  kind?: ReactNode;
  active: boolean;
  onPress: () => void;
  highlight: string;
  lines?: number;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={line ? `${title}, ${line}` : title}
      accessibilityState={{ selected: active }}
      style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [
        styles.row,
        { borderTopColor: colors.border, backgroundColor: active ? colors.primarySoft : pressed || hovered ? colors.surfaceAlt : 'transparent' },
      ]}
    >
      {leading}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Row gap={6}>
          <Marked text={title} q={highlight} variant="bodyStrong" />
          {kind}
        </Row>
        {line ? <Marked text={line} q={highlight} variant="caption" muted lines={lines} /> : null}
      </View>
      {meta ? (
        <Text variant="caption" tone="faint" style={{ fontVariant: ['tabular-nums'] }}>
          {meta}
        </Text>
      ) : null}
    </Pressable>
  );
}

/** The text with the searched words in bold, so it is clear why a result matched. */
function Marked({ text, q, variant, muted, lines = 1 }: { text: string; q: string; variant: 'bodyStrong' | 'caption'; muted?: boolean; lines?: number }) {
  const i = q ? text.toLowerCase().indexOf(q.toLowerCase()) : -1;
  const tone = muted ? 'muted' : undefined;
  if (i < 0)
    return (
      <Text variant={variant} tone={tone} numberOfLines={lines} style={{ flexShrink: 1 }}>
        {text}
      </Text>
    );
  // Long message: start a little before the match so it is visible.
  const start = lines > 1 && i > 60 ? i - 40 : 0;
  const head = (start ? '…' : '') + text.slice(start, i);
  return (
    <Text variant={variant} tone={tone} numberOfLines={lines} style={{ flexShrink: 1 }}>
      {head}
      <Text variant={variant} weight="700" style={{ color: muted ? undefined : undefined }}>
        {text.slice(i, i + q.length)}
      </Text>
      {text.slice(i + q.length)}
    </Text>
  );
}

const styles = StyleSheet.create({
  search: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, paddingHorizontal: 14, height: 50, marginHorizontal: 16, marginTop: 4, marginBottom: 10 },
  input: { flex: 1, fontSize: 16 },
  clear: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 11, minHeight: 56, borderTopWidth: StyleSheet.hairlineWidth },
});
