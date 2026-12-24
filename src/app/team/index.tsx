import { useQuery } from '@tanstack/react-query';
import { Redirect, router } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Card, Text } from '@/components/ui';
import { memberCan, teamCampaigns, teamContacts, teamMe, TeamError } from '@/services/team/client';
import { useTeamStore } from '@/stores/team';
import { useTheme } from '@/theme/ThemeProvider';

type Section = 'broadcasts' | 'contacts';

/** Team-member workspace: profile switcher + the sections their role allows. */
export default function TeamHome() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const token = useTeamStore((s) => s.token);
  const me = useTeamStore((s) => s.me);
  const active = useTeamStore((s) => s.activeChannelId);
  const setActive = useTeamStore((s) => s.setActiveChannel);
  const setMe = useTeamStore((s) => s.setMe);
  const signOut = useTeamStore((s) => s.signOut);

  // Refresh membership on open (roles/channels may have changed).
  useEffect(() => {
    if (!token) return;
    teamMe().then((r) => setMe(r.me)).catch(() => undefined);
  }, [token, setMe]);

  const sections = useMemo<{ key: Section; label: string }[]>(() => {
    const out: { key: Section; label: string }[] = [];
    if (memberCan(me, 'campaigns.read') || memberCan(me, 'broadcasts.read')) out.push({ key: 'broadcasts', label: 'Broadcasts' });
    if (memberCan(me, 'contacts.read')) out.push({ key: 'contacts', label: 'Contacts' });
    return out;
  }, [me]);

  const [section, setSection] = useState<Section | null>(null);
  const current = section && sections.some((s) => s.key === section) ? section : sections[0]?.key ?? null;

  if (!token || !me) return <Redirect href="/team/login" />;

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingTop: insets.top + 16, gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View style={{ flex: 1 }}>
          <Text variant="h2">WA Starbuz</Text>
          <Text tone="muted" variant="caption">{me.email}{me.roles?.length ? ` · ${me.roles.join(', ')}` : ''}</Text>
        </View>
        <Button title="Sign out" variant="ghost" size="sm" onPress={() => { signOut(); router.replace('/team/login'); }} />
      </View>

      {me.mustReset ? (
        <Card><Text weight="600">Set your own password</Text><Text tone="muted" variant="caption">Your admin set a temporary password. Please change it soon from your profile.</Text></Card>
      ) : null}

      {me.channels.length > 1 ? (
        <View style={{ gap: 6 }}>
          <Text variant="caption" weight="600" tone="muted">Profile</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {me.channels.map((c) => {
              const on = c.channelId === active;
              return (
                <Pressable key={c.channelId} onPress={() => setActive(c.channelId)} style={[styles.chip, { borderColor: on ? colors.primary : colors.border, backgroundColor: on ? colors.primary : 'transparent' }]}>
                  <Text variant="caption" weight="600" style={{ color: on ? '#fff' : colors.text }}>{c.name}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}

      {sections.length === 0 ? (
        <Card><Text tone="muted">You don&apos;t have access to any sections yet. Your admin can grant you access.</Text></Card>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {sections.map((s) => {
            const on = s.key === current;
            return (
              <Pressable key={s.key} onPress={() => setSection(s.key)} style={[styles.tab, { borderBottomColor: on ? colors.primary : 'transparent' }]}>
                <Text weight={on ? '700' : '500'} style={{ color: on ? colors.text : colors.textMuted }}>{s.label}</Text>
              </Pressable>
            );
          })}
        </View>
      )}

      {current === 'broadcasts' && active ? <BroadcastsView channelId={active} /> : null}
      {current === 'contacts' && active ? <ContactsView channelId={active} /> : null}
    </ScrollView>
  );
}

function BroadcastsView({ channelId }: { channelId: string }) {
  const q = useQuery({ queryKey: ['team-campaigns', channelId], queryFn: () => teamCampaigns(channelId, 1) });
  const rows = q.data?.rows ?? [];
  const err = q.error instanceof TeamError ? q.error.message : q.error ? 'Could not load broadcasts.' : null;
  return (
    <View style={{ gap: 10 }}>
      <Text variant="h3">Broadcasts</Text>
      {q.isLoading ? <Text tone="muted">Loading…</Text> : null}
      {err ? <Text tone="danger" variant="caption">{err}</Text> : null}
      {!q.isLoading && !err && rows.length === 0 ? <Text tone="muted">No broadcasts yet for this profile.</Text> : null}
      {rows.map((r) => (
        <Card key={r.id}>
          <Text weight="600">{r.name || 'Untitled broadcast'}</Text>
          <Text tone="muted" variant="caption">{r.status}{typeof r.receivers === 'number' ? ` · ${r.receivers} recipients` : ''}{r.messages ? ` · ${r.messages} messages` : ''}</Text>
        </Card>
      ))}
    </View>
  );
}

/** Coerce any field to a safe display string — a contact's name can arrive as an
 *  object ({first_name,last_name,…}) from some panels; never hand React an object. */
function asText(v: unknown): string {
  if (v == null) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'number') return String(v);
  if (typeof v === 'object') {
    const o = v as Record<string, unknown>;
    const parts = [o.salutation, o.first_name, o.last_name, o.name, o.full_name].filter((x) => typeof x === 'string' && x.trim());
    return parts.join(' ').trim();
  }
  return '';
}

function ContactsView({ channelId }: { channelId: string }) {
  const q = useQuery({ queryKey: ['team-contacts', channelId], queryFn: () => teamContacts(channelId, 1) });
  const rows = q.data?.rows ?? [];
  const err = q.error instanceof TeamError ? q.error.message : q.error ? 'Could not load contacts.' : null;
  return (
    <View style={{ gap: 10 }}>
      <Text variant="h3">Contacts</Text>
      {q.isLoading ? <Text tone="muted">Loading…</Text> : null}
      {err ? <Text tone="danger" variant="caption">{err}</Text> : null}
      {!q.isLoading && !err && rows.length === 0 ? <Text tone="muted">No contacts yet for this profile.</Text> : null}
      {rows.map((c) => {
        const name = asText(c.name);
        const number = asText(c.number);
        const email = asText(c.email);
        return (
          <Card key={asText(c.id) || number || email}>
            <Text weight="600">{name || number || 'Contact'}</Text>
            <Text tone="muted" variant="caption">{[number, email].filter(Boolean).join(' · ') || '—'}</Text>
          </Card>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1 },
  tab: { paddingHorizontal: 4, paddingVertical: 8, borderBottomWidth: 2 },
});
