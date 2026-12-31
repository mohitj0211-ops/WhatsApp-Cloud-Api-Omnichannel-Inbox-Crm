/**
 * A compact, tappable monthly-usage strip for showing AI usage right where it's consumed:
 * the AI-bot-builds meter on the bot builder, the AI-replies meter on the AI agent screen
 * (empty state, before the fuller BudgetMeter appears). One thin bar + a line of text;
 * tapping it opens My Plan for the full view.
 *
 * Shows only for managed-AI accounts with a cap for that kind — BYOK/legacy are uncapped,
 * so it renders nothing. The limit comes from the plan caps (the reliable source, same as
 * My Plan); live "used" fills in from the shared agents query when it resolves, else 0.
 */
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useTranslation } from 'react-i18next';
import { Pressable, View } from 'react-native';

import { Text } from '@/components/ui';
import { agentKeys, agentsEnabled, listAgents } from '@/services/agents';
import { useFeatures } from '@/services/entitlement';
import { useTheme } from '@/theme/ThemeProvider';

export function UsageMeterMini({ channelId, kind }: { channelId: string | null; kind: 'replies' | 'builds' }) {
  const { colors, radius } = useTheme();
  const { t } = useTranslation();
  const e = useFeatures(channelId);
  const agentsQ = useQuery({
    queryKey: agentKeys.list(channelId),
    queryFn: () => listAgents(channelId!),
    enabled: !!channelId && agentsEnabled(),
    staleTime: 60_000,
  });

  // Managed AI only, and only for the feature this meter is about.
  if (e.keyMode !== 'managed') return null;
  if (kind === 'replies' && !e.features.aiAgent) return null;
  if (kind === 'builds' && !e.features.aiBotBuilder) return null;

  const cap = kind === 'replies' ? e.caps.replies : e.caps.builds;
  if (!cap || cap <= 0) return null;

  const usage = kind === 'replies' ? agentsQ.data?.budget : agentsQ.data?.build;
  const used = usage?.used ?? 0;
  const limit = usage?.limit || cap;
  const pct = limit > 0 ? Math.min(100, Math.max(2, Math.round((100 * used) / limit))) : 2;
  const out = limit > 0 && used >= limit;
  const warn = limit > 0 && used >= 0.8 * limit;
  const tone = out ? colors.danger : warn ? colors.warning : colors.primary;
  const fmt = (n: number) => n.toLocaleString('en-IN');
  const noun = kind === 'replies'
    ? t('plan.meterReplies', { defaultValue: 'AI replies' })
    : t('plan.meterBuilds', { defaultValue: 'AI bot builds' });

  return (
    <Pressable
      onPress={() => router.push('/settings/plan')}
      accessibilityRole="button"
      accessibilityLabel={t('plan.miniOpen', { defaultValue: 'View plan and usage' })}
      style={{
        backgroundColor: colors.surface,
        borderColor: warn ? tone : colors.border,
        borderWidth: 1,
        borderRadius: radius.lg,
        paddingHorizontal: 14,
        paddingVertical: 11,
        gap: 7,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
        <Text variant="caption" tone={out ? 'danger' : warn ? 'warning' : 'muted'} style={{ flex: 1 }}>
          {`${fmt(used)} of ${fmt(limit)} ${noun} used this month`}
        </Text>
        <Text variant="caption" style={{ color: colors.primary, fontWeight: '700' }}>
          {t('plan.miniView', { defaultValue: 'View plan' })}
        </Text>
      </View>
      <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.surfaceAlt, overflow: 'hidden' }}>
        <View style={{ height: 6, borderRadius: 3, width: `${pct}%`, backgroundColor: tone }} />
      </View>
    </Pressable>
  );
}
