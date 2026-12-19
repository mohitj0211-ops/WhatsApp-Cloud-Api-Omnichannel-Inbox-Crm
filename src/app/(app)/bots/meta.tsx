/**
 * Connections for bots, laid out like Pabbly Connect's Connections page: every app with its
 * status, and "Add connection" opening the Choose app → what it is for → Connect drawer.
 */
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { BrandLogo } from '@/components/bots/BrandLogo';
import { CONNECT_APPS, ConnectDrawer, useConnections, type AppKey } from '@/components/bots/ConnectDrawer';
import { Button, Card, Screen, Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';

export { metaKeys } from '@/components/bots/ConnectPanels';

export default function ConnectionsPage() {
  const { colors } = useTheme();
  const { state, count } = useConnections();
  const [open, setOpen] = useState<AppKey | 'new' | null>(null);
  return (
    <Screen title="Connections" subtitle="Connect the apps your bots use, once, and pick them inside any step" hero scroll maxWidth={820}
      action={{ label: 'Add connection', onPress: () => setOpen('new') }}
      actions={[{ label: 'Back to bots', onPress: () => router.push('/(app)/bots') }]}>
      <View style={{ gap: 12 }}>
        <Card>
          <Text variant="caption" tone="muted">{`${count} of ${CONNECT_APPS.length} apps connected. A connection is shared by all your bots on this number. Inside a bot, a step that needs an app shows a Connect button if it is not connected yet.`}</Text>
        </Card>
        {CONNECT_APPS.map((a) => (
          <Pressable key={a.key} onPress={() => setOpen(a.key)} style={[styles.row, { borderColor: colors.border, backgroundColor: colors.surface }]}>
            {a.brand ? <BrandLogo brand={a.brand} size={46} /> : <View style={[styles.icon, { backgroundColor: a.color + '1A' }]}><a.Icon size={22} color={a.color} /></View>}
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="bodyStrong">{a.name}</Text>
              <Text variant="micro" tone="muted">{state[a.key].detail}</Text>
              <Text variant="micro" tone="faint" numberOfLines={1}>{`Used by: ${a.events.map((e) => e.label).join(' · ')}`}</Text>
            </View>
            <View style={[styles.pill, { backgroundColor: state[a.key].connected ? colors.successSoft : colors.surfaceAlt }]}>
              <Text variant="micro" weight="700" style={{ color: state[a.key].connected ? colors.success : colors.textMuted }}>{state[a.key].connected ? 'Connected' : 'Not connected'}</Text>
            </View>
            <Text variant="caption" tone="primary" weight="700">{state[a.key].connected ? 'Manage' : 'Connect'}</Text>
          </Pressable>
        ))}
      </View>
      <ConnectDrawer key={String(open)} open={open !== null} onClose={() => setOpen(null)} initial={open && open !== 'new' ? open : null} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, borderWidth: 1, borderRadius: 14, padding: 14 },
  icon: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  pill: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
});

/** Any error on this screen shows "Something went wrong / Try again" here, and the rest of the app keeps working. */
export { ScreenErrorBoundary as ErrorBoundary } from '@/components/ScreenErrorBoundary';
