/** Admin hub (WA Starbuz admins only): manage plans/access and the platform. */
import { router } from 'expo-router';
import { AlertTriangle, ChevronRight, CreditCard, Lightbulb, type LucideIcon } from 'lucide-react-native';
import { Pressable, View } from 'react-native';

import { EmptyState, Loading, Screen, Text } from '@/components/ui';
import { useAdminStatus } from '@/services/entitlement';
import { useTheme } from '@/theme/ThemeProvider';

const ITEMS: { title: string; sub: string; Icon: LucideIcon; go: string }[] = [
  { title: 'Plans', sub: 'Give or pause access per client account', Icon: CreditCard, go: '/(app)/admin/plans' },
  { title: 'Errors', sub: 'Problems from the website, app and server', Icon: AlertTriangle, go: '/(app)/errors' },
  { title: 'Product feedback', sub: "What users asked for that we can't do yet", Icon: Lightbulb, go: '/(app)/admin/feedback' },
];

export default function AdminHome() {
  const { colors } = useTheme();
  const admin = useAdminStatus();
  if (admin === undefined)
    return (
      <Screen title="Admin" back scroll>
        <Loading label="Checking access…" />
      </Screen>
    );
  if (admin === false)
    return (
      <Screen title="Admin" back scroll>
        <EmptyState title="Only for WA Starbuz admins" body="This area is for WA Starbuz admins." />
      </Screen>
    );
  return (
    <Screen title="Admin" subtitle="Manage plans, client access and the platform." hero back scroll maxWidth={900}>
      <View style={{ gap: 12, marginTop: 8 }}>
        {ITEMS.map((it) => {
          const Icon = it.Icon;
          return (
            <Pressable
              key={it.title}
              onPress={() => router.push(it.go as never)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface }}
            >
              <View style={{ width: 48, height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.primarySoft }}>
                <Icon size={22} color={colors.primaryText} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="h3">{it.title}</Text>
                <Text variant="caption" tone="muted">{it.sub}</Text>
              </View>
              <ChevronRight size={20} color={colors.textMuted} />
            </Pressable>
          );
        })}
      </View>
    </Screen>
  );
}
