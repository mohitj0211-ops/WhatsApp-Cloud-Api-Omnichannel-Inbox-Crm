import { useQuery } from '@tanstack/react-query';
import { Redirect, router } from 'expo-router';
import { useEffect } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Card, Text } from '@/components/ui';
import { teamCampaigns, teamMe, TeamError } from '@/services/team/client';
import { useTeamStore } from '@/stores/team';
import { useTheme } from '@/theme/ThemeProvider';

/** Home for an invited team member: pick an invited profile, see its campaign history. */
export default function TeamHome() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const token = useTeamStore((s) => s.token);
  const me = useTeamStore((s) => s.me);
  const active = useTeamStore((s) => s.activeChannelId);
  const setActive = useTeamStore((s) => s.setActiveChannel);
  const setMe = useTeamStore((s) => s.setMe);
  const signOut = useTeamStore((s) => s.signOut);

  // Refresh membership on open (roles/channels may have changed) — async callback, no cascading render.
  useEffect(() => {
    if (!token) return;
    teamMe().then((r) => setMe(r.me)).catch(() => undefined);
  }, [token, setMe]);

  const campaigns = useQuery({
    queryKey: ['team-campaigns', active],
    queryFn: () => teamCampaigns(active as string, 1),
    enabled: !!token && !!active,
  });

  if (!token || !me) return <Redirect href="/team/login" />;

  const channels = me.channels;
  const rows = campaigns.data?.rows ?? [];
  const loadErr = campaigns.error instanceof TeamError ? campaigns.error.message : campaigns.error ? 'Could not load campaigns.' : null;

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingTop: insets.top + 16, gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <View>
          <Text variant="h2">Your profiles</Text>
          <Text tone="muted" variant="caption">{me.email}{me.role ? ` · ${me.role}` : ''}</Text>
        </View>
        <Button title="Sign out" variant="ghost" size="sm" onPress={() => { signOut(); router.replace('/team/login'); }} />
      </View>

      {me.mustReset ? (
        <Card>
          <Text weight="600">Set your own password</Text>
          <Text tone="muted" variant="caption">Your password was set by your admin. Please change it from your profile soon.</Text>
        </Card>
      ) : null}

      {channels.length === 0 ? (
        <Card><Text tone="muted">No profiles have been shared with you yet. Your admin can invite you.</Text></Card>
      ) : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {channels.map((c) => {
            const on = c.channelId === active;
            return (
              <Pressable
                key={c.channelId}
                onPress={() => setActive(c.channelId)}
                style={[styles.chip, { borderColor: on ? colors.primary : colors.border, backgroundColor: on ? colors.primary : 'transparent' }]}
              >
                <Text variant="caption" weight="600" style={{ color: on ? '#fff' : colors.text }}>{c.name}</Text>
              </Pressable>
            );
          })}
        </View>
      )}

      {active ? (
        <View style={{ gap: 10 }}>
          <Text variant="h3">Campaign history</Text>
          {campaigns.isLoading ? <Text tone="muted">Loading…</Text> : null}
          {loadErr ? <Text tone="danger" variant="caption">{loadErr}</Text> : null}
          {!campaigns.isLoading && !loadErr && rows.length === 0 ? <Text tone="muted">No campaigns yet for this profile.</Text> : null}
          {rows.map((r) => (
            <Card key={r.id}>
              <Text weight="600">{r.name || 'Untitled campaign'}</Text>
              <Text tone="muted" variant="caption">
                {r.status}{typeof r.receivers === 'number' ? ` · ${r.receivers} recipients` : ''}{r.messages ? ` · ${r.messages} messages` : ''}
              </Text>
            </Card>
          ))}
        </View>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  chip: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999, borderWidth: 1 },
});
