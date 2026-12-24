import { useQuery } from '@tanstack/react-query';
import { Redirect, router } from 'expo-router';
import { Ellipsis, type LucideIcon, Megaphone, MessageCircle, Users } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar, Button, Card, EmptyState, Hero, Input, Text } from '@/components/ui';
import { memberCan, teamCampaigns, teamChats, teamContacts, teamMe, TeamError } from '@/services/team/client';
import { useTeamStore } from '@/stores/team';
import { useTheme } from '@/theme/ThemeProvider';

type Tab = 'inbox' | 'contacts' | 'campaigns' | 'more';

/** Member dashboard — mirrors the owner app (hero + bottom tab bar), scoped to the member's role. */
export default function TeamHome() {
  const token = useTeamStore((s) => s.token);
  const me = useTeamStore((s) => s.me);
  const active = useTeamStore((s) => s.activeChannelId);
  const setMe = useTeamStore((s) => s.setMe);

  useEffect(() => {
    if (!token) return;
    teamMe().then((r) => setMe(r.me)).catch(() => undefined);
  }, [token, setMe]);

  const tabs = useMemo<{ key: Tab; label: string; icon: LucideIcon }[]>(() => {
    const out: { key: Tab; label: string; icon: LucideIcon }[] = [];
    if (memberCan(me, 'inbox.view')) out.push({ key: 'inbox', label: 'Inbox', icon: MessageCircle });
    if (memberCan(me, 'contacts.read')) out.push({ key: 'contacts', label: 'Contacts', icon: Users });
    if (memberCan(me, 'campaigns.read') || memberCan(me, 'broadcasts.read')) out.push({ key: 'campaigns', label: 'Campaigns', icon: Megaphone });
    out.push({ key: 'more', label: 'More', icon: Ellipsis });
    return out;
  }, [me]);

  const [tab, setTab] = useState<Tab>('contacts');
  const current = tabs.some((t) => t.key === tab) ? tab : tabs[0]?.key ?? 'more';
  const channelId = active || me?.channels[0]?.channelId || null;

  if (!token || !me) return <Redirect href="/team/login" />;

  return (
    <View style={{ flex: 1 }}>
      {current === 'inbox' ? <InboxView channelId={channelId} /> : null}
      {current === 'contacts' ? <ContactsView channelId={channelId} /> : null}
      {current === 'campaigns' ? <BroadcastsView channelId={channelId} /> : null}
      {current === 'more' ? <MoreView /> : null}
      <MemberTabBar tabs={tabs} current={current} onSelect={setTab} />
    </View>
  );
}

/* ---------- bottom tab bar (mirrors FloatingTabBar) ---------- */
function MemberTabBar({ tabs, current, onSelect }: { tabs: { key: Tab; label: string; icon: LucideIcon }[]; current: Tab; onSelect: (t: Tab) => void }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const bottom = Math.max(insets.bottom, 8);
  return (
    <View style={[styles.bar, { backgroundColor: colors.tabBar, borderTopColor: colors.border, paddingBottom: bottom }]}>
      {tabs.map(({ key, label, icon: Icon }) => {
        const on = key === current;
        return (
          <Pressable key={key} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => onSelect(key)} style={styles.tab}>
            <View style={[styles.pill, on ? { backgroundColor: colors.primarySoft } : null]}>
              <Icon size={22} color={on ? colors.primaryText : colors.textMuted} strokeWidth={on ? 2.3 : 1.9} />
            </View>
            <Text variant="caption" style={{ color: on ? colors.primaryText : colors.textMuted, fontWeight: on ? '700' : '500', marginTop: 2 }}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/* ---------- Contacts ---------- */
/** A contact's name can arrive as an object ({first_name,last_name,…}); never hand React an object. */
function asText(v: unknown): string {
  if (v == null) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number') return String(v);
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>;
    return [o.salutation, o.first_name, o.last_name, o.name, o.full_name].filter((x) => typeof x === 'string' && (x as string).trim()).join(' ').trim();
  }
  return '';
}

function ContactsView({ channelId }: { channelId: string | null }) {
  const [q, setQ] = useState('');
  const query = useQuery({ queryKey: ['team-contacts', channelId], queryFn: () => teamContacts(channelId as string, 1), enabled: !!channelId });
  const rows = query.data?.rows ?? [];
  const err = query.error instanceof TeamError ? query.error.message : query.error ? 'Could not load contacts.' : null;
  const filtered = rows
    .map((c) => ({ id: asText(c.id), name: asText(c.name), number: asText(c.number), email: asText(c.email) }))
    .filter((c) => { const s = q.trim().toLowerCase(); return !s || c.name.toLowerCase().includes(s) || c.number.includes(s) || c.email.toLowerCase().includes(s); });

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 110 }}>
      <Hero title="Contacts" subtitle={rows.length ? `${rows.length} on this number` : undefined}>
        <Input placeholder="Search contacts" value={q} onChangeText={setQ} />
      </Hero>
      <View style={{ padding: 16, gap: 8 }}>
        {query.isLoading ? <Text tone="muted">Loading…</Text> : null}
        {err ? <Text tone="danger" variant="caption">{err}</Text> : null}
        {!query.isLoading && !err && filtered.length === 0 ? <EmptyState title="No contacts" body={q ? 'No contact matches your search.' : 'No contacts on this number yet.'} /> : null}
        {filtered.map((c) => (
          <Pressable key={c.id || c.number || c.email} onPress={() => c.id && router.push({ pathname: '/team/contact/[id]', params: { id: c.id, name: c.name, number: c.number } })}>
            <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Avatar name={c.name || c.number || 'Contact'} size={40} />
              <View style={{ flex: 1 }}>
                <Text weight="600">{c.name || c.number || 'Contact'}</Text>
                <Text tone="muted" variant="caption">{[c.number, c.email].filter(Boolean).join(' · ') || '—'}</Text>
              </View>
            </Card>
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}

/* ---------- Broadcasts ---------- */
function BroadcastsView({ channelId }: { channelId: string | null }) {
  const query = useQuery({ queryKey: ['team-campaigns', channelId], queryFn: () => teamCampaigns(channelId as string, 1), enabled: !!channelId });
  const rows = query.data?.rows ?? [];
  const err = query.error instanceof TeamError ? query.error.message : query.error ? 'Could not load broadcasts.' : null;
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 110 }}>
      <Hero title="Campaigns" subtitle={rows.length ? `${rows.length} recent` : undefined} />
      <View style={{ padding: 16, gap: 8 }}>
        {query.isLoading ? <Text tone="muted">Loading…</Text> : null}
        {err ? <Text tone="danger" variant="caption">{err}</Text> : null}
        {!query.isLoading && !err && rows.length === 0 ? <EmptyState title="No campaigns" body="No broadcasts have been sent on this number yet." /> : null}
        {rows.map((r) => (
          <Card key={r.id}>
            <Text weight="600">{asText(r.name) || 'Untitled broadcast'}</Text>
            <Text tone="muted" variant="caption">{[asText(r.status), typeof r.receivers === 'number' ? `${r.receivers} recipients` : '', r.messages ? `${r.messages} messages` : ''].filter(Boolean).join(' · ')}</Text>
          </Card>
        ))}
      </View>
    </ScrollView>
  );
}

/* ---------- Inbox ---------- */
function InboxView({ channelId }: { channelId: string | null }) {
  const { colors } = useTheme();
  const query = useQuery({ queryKey: ['team-chats', channelId], queryFn: () => teamChats(channelId as string, 1), enabled: !!channelId });
  const rows = query.data?.rows ?? [];
  const scope = query.data?.scope;
  const err = query.error instanceof TeamError ? query.error.message : query.error ? 'Could not load chats.' : null;
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 110 }}>
      <Hero title="Inbox" subtitle={scope === 'assigned' ? 'Chats assigned to you' : rows.length ? `${rows.length} chats` : undefined} />
      <View style={{ padding: 16, gap: 8 }}>
        {query.isLoading ? <Text tone="muted">Loading…</Text> : null}
        {err ? <Text tone="danger" variant="caption">{err}</Text> : null}
        {!query.isLoading && !err && rows.length === 0 ? (
          <EmptyState title={scope === 'assigned' ? 'No chats assigned to you' : 'No chats yet'} body={scope === 'assigned' ? 'Chats assigned to you will appear here.' : 'Conversations on this number will appear here.'} />
        ) : null}
        {rows.map((c) => (
          <Pressable key={c.id || c.number} onPress={() => c.id && router.push({ pathname: '/team/chat/[id]', params: { id: c.id, name: c.name, number: c.number } })}>
            <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <Avatar name={c.name || c.number || 'Chat'} size={44} />
              <View style={{ flex: 1 }}>
                <Text weight="600" numberOfLines={1}>{c.name || c.number || 'Chat'}</Text>
                <Text tone="muted" variant="caption" numberOfLines={1}>{c.lastMessage || c.number || '—'}</Text>
              </View>
              {c.unread > 0 ? (
                <View style={{ minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 6, backgroundColor: colors.signal, alignItems: 'center', justifyContent: 'center' }}>
                  <Text style={{ color: colors.onSignal, fontSize: 11, fontWeight: '800' }}>{c.unread > 99 ? '99+' : c.unread}</Text>
                </View>
              ) : null}
            </Card>
          </Pressable>
        ))}
      </View>
    </ScrollView>
  );
}

/* ---------- More ---------- */
function MoreView() {
  const { colors } = useTheme();
  const me = useTeamStore((s) => s.me);
  const active = useTeamStore((s) => s.activeChannelId);
  const setActive = useTeamStore((s) => s.setActiveChannel);
  const signOut = useTeamStore((s) => s.signOut);
  if (!me) return null;
  const activeId = active || me.channels[0]?.channelId || null;
  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 110 }}>
      <Hero title={me.email} subtitle={me.roles?.length ? me.roles.join(', ') : me.role ?? undefined} />
      <View style={{ padding: 16, gap: 16 }}>
        {me.channels.length > 0 ? (
          <View style={{ gap: 8 }}>
            <Text variant="caption" weight="600" tone="muted">WhatsApp number</Text>
            {me.channels.map((c) => {
              const on = c.channelId === activeId;
              return (
                <Pressable key={c.channelId} onPress={() => setActive(c.channelId)}>
                  <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12, borderColor: on ? colors.primary : colors.border, borderWidth: 1 }}>
                    <Avatar name={c.name} size={36} />
                    <Text weight="600" style={{ flex: 1 }}>{c.name}</Text>
                    {on ? <Text variant="caption" style={{ color: colors.primaryText }}>Active</Text> : null}
                  </Card>
                </Pressable>
              );
            })}
          </View>
        ) : null}
        <Button title="Sign out" variant="ghost" onPress={() => { signOut(); router.replace('/team/login'); }} />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  bar: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 8, ...(Platform.OS === 'web' ? { paddingBottom: 10 } : null) },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  pill: { width: 56, height: 32, borderRadius: 999, alignItems: 'center', justifyContent: 'center' },
});
