/**
 * "My plan" — a client-facing, read-only view of the account's current plan: what it is,
 * what's switched on, the AI allowance, and the dates. Reads the same owner entitlement the
 * app uses to gate features (GET /legacy/channels/:id/entitlement via useFeatures), so it
 * always matches what the account can actually do. Plain language, no numbers/JSON.
 */
import { useQuery } from '@tanstack/react-query';
import { Linking, View } from 'react-native';
import { useTranslation } from 'react-i18next';
import { Bot, Check, KeyRound, Sparkles, Wrench, X, CalendarClock, ArrowUpRight, Infinity as InfinityIcon } from 'lucide-react-native';

import { BudgetMeter } from '@/components/agents/TrustPanels';
import { PlanBanner } from '@/components/plan/PlanBanner';
import { Screen, Text } from '@/components/ui';
import { agentKeys, agentsEnabled, listAgents } from '@/services/agents';
import { useFeatures, type MyEntitlement } from '@/services/entitlement';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';

const fmtDate = (s: string | null): string | null => {
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};
const daysLeft = (s: string | null): number | null => {
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : Math.ceil((d.getTime() - Date.now()) / 86_400_000);
};

const planName = (e: MyEntitlement): string => {
  if (e.plan === 'legacy') return 'Full access';
  if (e.keyMode === 'managed') return 'Pro · Managed AI';
  if (e.keyMode === 'byok') return 'Pro · Your own AI key';
  if (e.plan === 'custom') return 'Custom';
  return 'Starter';
};
const planTagline = (e: MyEntitlement): string => {
  if (e.plan === 'legacy') return 'Everything is switched on for this account.';
  if (e.keyMode === 'managed') return 'The full platform, with an AI agent we run for you.';
  if (e.keyMode === 'byok') return 'The full platform, with AI on your own API key.';
  if (e.features.botBuilder) return 'The full WhatsApp platform — campaigns, team inbox and bots.';
  return 'Your WhatsApp platform plan.';
};

function FeatureRow({ on, label, sub, Icon }: { on: boolean; label: string; sub?: string; Icon: typeof Bot }) {
  const { colors, radius } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, opacity: on ? 1 : 0.55 }}>
      <View style={{ width: 34, height: 34, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: on ? colors.primarySoft : colors.surfaceAlt }}>
        <Icon size={17} color={on ? colors.primary : colors.textFaint} />
      </View>
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong">{label}</Text>
        {sub ? <Text variant="caption" tone="muted">{sub}</Text> : null}
      </View>
      {on ? <Check size={18} color={colors.primary} /> : <X size={18} color={colors.textFaint} />}
    </View>
  );
}

export default function MyPlanScreen() {
  const { t } = useTranslation();
  const { colors, radius } = useTheme();
  const channelId = useWhatsAppConfig().channelId;
  const e = useFeatures(channelId);
  // Live AI-reply usage this month (used / limit), same source the agents screen uses.
  const agentsQ = useQuery({
    queryKey: agentKeys.list(channelId),
    queryFn: () => listAgents(channelId!),
    enabled: !!channelId && e.features.aiAgent && agentsEnabled(),
    staleTime: 60_000,
  });
  const budget = agentsQ.data?.budget;
  const build = agentsQ.data?.build;

  const status = e.off
    ? { label: t('plan.statusOff', { defaultValue: 'Switched off' }), tone: colors.warning }
    : e.expired
      ? { label: t('plan.statusExpired', { defaultValue: 'Expired' }), tone: colors.warning }
      : e.notStarted
        ? { label: t('plan.statusNotStarted', { defaultValue: 'Starts soon' }), tone: colors.warning }
        : { label: t('plan.statusActive', { defaultValue: 'Active' }), tone: colors.primary };

  const started = fmtDate(e.validity.from);
  const until = fmtDate(e.validity.until);
  const left = daysLeft(e.validity.until);

  const card = { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: radius.lg, padding: 16, gap: 12 } as const;

  // AI allowance line, per how the account's AI is set up.
  const aiLine =
    e.keyMode === 'managed'
      ? { Icon: Sparkles, title: t('plan.aiManaged', { defaultValue: 'AI we run for you' }), sub: e.caps.replies > 0 ? `Up to ${e.caps.replies.toLocaleString('en-IN')} AI replies and ${e.caps.builds.toLocaleString('en-IN')} AI bot builds a month` : 'Included — we supply the AI key' }
      : e.keyMode === 'byok'
        ? { Icon: InfinityIcon, title: t('plan.aiByok', { defaultValue: 'Unlimited AI — your own key' }), sub: 'You connect your own AI key, so there are no reply limits from us' }
        : { Icon: KeyRound, title: t('plan.aiNone', { defaultValue: 'No AI on this plan' }), sub: 'Add the AI agent any time to reply to customers automatically' };

  return (
    <Screen title={t('plan.title', { defaultValue: 'My plan' })} back scroll>
      <View style={{ gap: 16, paddingBottom: 40 }}>
        <PlanBanner channelId={channelId} />

        {/* Plan hero */}
        <View style={[card, { backgroundColor: colors.primarySoft, borderColor: colors.primarySoft }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Text variant="micro" style={{ color: colors.primary, fontWeight: '800', letterSpacing: 0.6 }}>
              {t('plan.yourPlan', { defaultValue: 'YOUR PLAN' })}
            </Text>
            <View style={{ backgroundColor: status.tone, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 }}>
              <Text variant="micro" style={{ color: '#fff', fontWeight: '700' }}>{status.label}</Text>
            </View>
          </View>
          <Text variant="h1" style={{ color: colors.primary }}>{planName(e)}</Text>
          <Text variant="caption" style={{ color: colors.primary, opacity: 0.85 }}>{planTagline(e)}</Text>
        </View>

        {/* What's included */}
        <View style={card}>
          <Text variant="micro" tone="faint" style={{ fontWeight: '800', letterSpacing: 0.6 }}>
            {t('plan.included', { defaultValue: "WHAT'S INCLUDED" })}
          </Text>
          <FeatureRow on={e.features.botBuilder} Icon={Wrench} label={t('plan.featBot', { defaultValue: 'Chatbot builder' })} sub={t('plan.featBotSub', { defaultValue: 'No-code bots for your WhatsApp' })} />
          <FeatureRow on={e.features.aiBotBuilder} Icon={Sparkles} label={t('plan.featAiBuild', { defaultValue: 'Build with AI' })} sub={t('plan.featAiBuildSub', { defaultValue: 'Describe a bot and it builds the whole flow' })} />
          <FeatureRow on={e.features.aiAgent} Icon={Bot} label={t('plan.featAgent', { defaultValue: 'AI agent' })} sub={t('plan.featAgentSub', { defaultValue: 'Answers your customers 24/7 in your brand voice' })} />
        </View>

        {/* AI allowance */}
        <View style={card}>
          <Text variant="micro" tone="faint" style={{ fontWeight: '800', letterSpacing: 0.6 }}>
            {t('plan.aiHeading', { defaultValue: 'AI' })}
          </Text>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ width: 34, height: 34, borderRadius: radius.md, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceAlt }}>
              <aiLine.Icon size={17} color={colors.primary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong">{aiLine.title}</Text>
              <Text variant="caption" tone="muted">{aiLine.sub}</Text>
            </View>
          </View>
        </View>

        {/* Live AI usage this month — for plans that include an AI agent */}
        {channelId && e.features.aiAgent && budget ? <BudgetMeter channelId={channelId} budget={budget} editable /> : null}

        {/* AI bot builds used this month — Managed plans cap builds too */}
        {e.features.aiBotBuilder && build && build.limit ? (
          <View style={card}>
            <Text variant="bodyStrong">{`${build.used.toLocaleString('en-IN')} of ${build.limit.toLocaleString('en-IN')} AI bot builds used this month`}</Text>
            <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.surfaceAlt, overflow: 'hidden' }}>
              <View style={{ height: 8, borderRadius: 4, width: `${Math.min(100, Math.max(2, Math.round((100 * build.used) / build.limit)))}%`, backgroundColor: build.out ? colors.danger : build.used >= 0.8 * build.limit ? colors.warning : colors.primary }} />
            </View>
            <Text variant="caption" tone={build.out ? 'danger' : 'muted'}>
              {build.out
                ? t('plan.buildsOut', { defaultValue: 'You’ve used all your AI bot builds this month. It resets on the 1st.' })
                : t('plan.buildsSub', { defaultValue: 'Counts each time AI builds or rewrites a bot or template. Resets on the 1st of each month.' })}
            </Text>
          </View>
        ) : null}

        {/* Dates */}
        {started || until ? (
          <View style={card}>
            <Text variant="micro" tone="faint" style={{ fontWeight: '800', letterSpacing: 0.6 }}>
              {t('plan.dates', { defaultValue: 'PLAN DATES' })}
            </Text>
            {started ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <CalendarClock size={16} color={colors.textMuted} />
                <Text variant="body" style={{ flex: 1 }} tone="muted">{t('plan.started', { defaultValue: 'Started' })}</Text>
                <Text variant="bodyStrong">{started}</Text>
              </View>
            ) : null}
            {until ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <CalendarClock size={16} color={colors.textMuted} />
                <Text variant="body" style={{ flex: 1 }} tone="muted">{e.expired ? t('plan.ended', { defaultValue: 'Ended' }) : t('plan.renews', { defaultValue: 'Renews / ends' })}</Text>
                <Text variant="bodyStrong">{until}{!e.expired && left !== null && left >= 0 ? `  ·  ${left} ${left === 1 ? 'day' : 'days'} left` : ''}</Text>
              </View>
            ) : null}
          </View>
        ) : null}

        {/* Upgrade CTA — only when there is no AI yet */}
        {e.keyMode === 'none' && !e.locked ? (
          <View style={[card, { borderColor: colors.primary, gap: 10 }]}>
            <Text variant="bodyStrong">{t('plan.upgradeTitle', { defaultValue: 'Want the AI agent?' })}</Text>
            <Text variant="caption" tone="muted">{t('plan.upgradeSub', { defaultValue: 'Let AI reply to your customers 24/7, build bots from a sentence, and write your templates.' })}</Text>
            <Text
              variant="bodyStrong"
              onPress={() => void Linking.openURL('https://wastarbuz.com/upgrade')}
              style={{ color: colors.primary, marginTop: 2 }}
            >
              {t('plan.upgradeCta', { defaultValue: 'See AI plans' })}  <ArrowUpRight size={15} color={colors.primary} />
            </Text>
          </View>
        ) : null}
      </View>
    </Screen>
  );
}
