/** All Products: every extra tool built on top of WhatsApp. Each product has its own dashboard and its own CRM. */
import { router } from 'expo-router';
import { Boxes, ChevronRight, ShieldCheck, Sparkles } from 'lucide-react-native';
import { Pressable, View } from 'react-native';

import { ChannelSwitcher } from '@/components/channels/ChannelSwitcher';
import { useTmStatus } from '@/components/tagmango/ui';
import { Chip, Screen, Skeleton, Text } from '@/components/ui';
import { useErrorLog } from '@/services/errorsAdmin';
import { tagmangoEnabled } from '@/services/tagmango';
import { useTheme } from '@/theme/ThemeProvider';

export default function ProductsScreen() {
  const { colors } = useTheme();
  const st = useTmStatus();
  const connected = st.data?.connected;
  const isAdmin = !!useErrorLog().data; // the error log answers null for non-admins
  return (
    <Screen title="All Products" subtitle="Tools that work with your WhatsApp number. Each one has its own dashboard and its own CRM." hero back={false} scroll maxWidth={1000}>
      <View style={{ gap: 14, marginTop: 8 }}>
        <ChannelSwitcher />
        {isAdmin ? (
          <Pressable
            onPress={() => router.push('/(app)/admin')}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 16, borderWidth: 1, borderColor: colors.primary + '66', backgroundColor: colors.primarySoft }}>
            <View style={{ width: 52, height: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primary }}>
              <ShieldCheck size={26} color={colors.onPrimary} />
            </View>
            <View style={{ flex: 1, gap: 4 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Text variant="h3">Admin</Text>
                <Chip label="Admins only" tone="success" small />
              </View>
              <Text variant="caption" tone="muted">Manage client plans and access (Starter / BYOK / Managed), pause accounts, and see errors and product feedback — all in one place.</Text>
            </View>
            <ChevronRight size={20} color={colors.textMuted} />
          </Pressable>
        ) : null}
        <Pressable
          disabled={!tagmangoEnabled()}
          onPress={() => router.push('/(app)/tagmango')}
          style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }}>
          <View style={{ width: 52, height: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primarySoft }}>
            <Boxes size={26} color={colors.primaryText} />
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text variant="h3">TagMango</Text>
              {st.isLoading ? <Skeleton h={18} w={90} r={9} /> : connected ? <Chip label="Connected" tone="success" small /> : <Chip label="Not connected" small />}
            </View>
            <Text variant="caption" tone="muted">Your TagMango customers, leads and Zoom sessions in one place. Segment them and message them from your own WhatsApp number, by hand or automatically.</Text>
            {connected && st.data ? <Text variant="caption" tone="faint">{st.data.counts.people} people, {st.data.counts.upcoming} upcoming Zoom sessions, {st.data.counts.rules} automations</Text> : null}
          </View>
          <ChevronRight size={20} color={colors.textMuted} />
        </Pressable>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 16, borderRadius: 16, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.border }}>
          <Sparkles size={18} color={colors.textMuted} />
          <Text tone="muted" style={{ flex: 1 }}>More products are coming here.</Text>
        </View>
      </View>
    </Screen>
  );
}
