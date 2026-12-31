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

import { PlanBanner } from '@/components/plan/PlanBanner';
import { Screen, Skeleton, Text } from '@/components/ui';
import { agentKeys, agentsEnabled, listAgents } from '@/services/agents';
import { useEntitlementLoaded, useFeatures, type MyEntitlement } from '@/services/entitlement';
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

/** One monthly usage bar — identical design for AI replies and AI bot builds. */
function UsageMeter({ used, limit, noun, sub }: { used: number; limit: number; noun: string; sub: string }) {
  const { colors, radius } = useTheme();
  const pct = limit > 0 ? Math.min(100, Math.max(2, Math.round((100 * used) / limit))) : 2;
  const out = limit > 0 && used >= limit;
  const warn = limit > 0 && used >= 0.8 * limit;
  const tone = out ? colors.danger : warn ? colors.warning : colors.primary;
  const fmt = (n: number) => n.toLocaleString('en-IN');
  return (
    <View style={{ backgroundColor: colors.surface, borderColor: warn ? tone : colors.border, borderWidth: 1, borderRadius: radius.lg, padding: 16, gap: 10 }}>
      <Text variant="bodyStrong">{`${fmt(used)} of ${fmt(limit)} ${noun} used this month`}</Text>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.surfaceAlt, overflow: 'hidden' }}>
        <View style={{ height: 8, borderRadius: 4, width: `${pct}%`, backgroundColor: tone }} />
      </View>
      <Text variant="caption" tone={out ? 'danger' : warn ? 'warning' : 'muted'}>{out ? 'Used up for this month — it resets on the 1st.' : sub}</Text>
    </View>
  );
}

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

/** Placeholder shown while the real entitlement loads, so the everything-on fallback
 *  never flashes the wrong plan. Mirrors the real layout: hero, what's-included, allowance
 *  and two usage meters. */
function PlanSkeleton() {
  const { colors, radius } = useTheme();
  const card = { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: radius.lg, padding: 16 } as const;
  return (
    <View style={{ gap: 16, paddingBottom: 40 }}>
      <View style={[card, { backgroundColor: colors.primarySoft, borderColor: colors.primarySoft, gap: 10 }]}>
        <Skeleton h={11} w="30%" />
        <Skeleton h={26} w="55%" r={10} />
        <Skeleton h={13} w="80%" />
      </View>
      <View style={[card, { gap: 16 }]}>
        <Skeleton h={10} w="35%" />
        {[0, 1, 2].map((i) => (
          <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Skeleton h={34} w={34} r={10} />
            <View style={{ flex: 1, gap: 6 }}>
              <Skeleton h={13} w="45%" />
              <Skeleton h={10} w="70%" />
            </View>
          </View>
        ))}
      </View>
      <View style={[card, { flexDirection: 'row', alignItems: 'center', gap: 12 }]}>
        <Skeleton h={34} w={34} r={10} />
        <View style={{ flex: 1, gap: 6 }}>
          <Skeleton h={13} w="40%" />
          <Skeleton h={10} w="75%" />
        </View>
      </View>
      {[0, 1].map((i) => (
        <View key={i} style={[card, { gap: 10 }]}>
          <Skeleton h={13} w="55%" />
          <Skeleton h={8} w="100%" r={4} />
          <Skeleton h={10} w="85%" />
        </View>
      ))}
    </View>
  );
}

export default function MyPlanScreen() {
  const { t } = useTranslation();
  const { colors, radius } = useTheme();
  const channelId = useWhatsAppConfig().channelId;
  const e = useFeatures(channelId);
  const loaded = useEntitlementLoaded(channelId); // false while the real plan is still loading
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
      {!loaded ? <PlanSkeleton /> : (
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

        {/* This month's AI usage — the same meter design for AI replies and AI bot builds.
            Limit comes from the plan's caps (the same reliable source as the allowance line
            above), so the meter shows for every managed-AI account; live usage fills "used"
            when the agents call has resolved, else it reads 0 until it lands. BYOK/legacy
            plans are uncapped, so no meter. */}
        {e.keyMode === 'managed' && e.features.aiAgent && e.caps.replies > 0 ? (
          <UsageMeter used={budget?.used ?? 0} limit={budget?.limit || e.caps.replies} noun={t('plan.meterReplies', { defaultValue: 'AI replies' })} sub={t('plan.meterRepliesSub', { defaultValue: 'Replies from your AI agents and bot AI steps. Resets on the 1st of each month.' })} />
        ) : null}
        {e.keyMode === 'managed' && e.features.aiBotBuilder && e.caps.builds > 0 ? (
          <UsageMeter used={build?.used ?? 0} limit={build?.limit || e.caps.builds} noun={t('plan.meterBuilds', { defaultValue: 'AI bot builds' })} sub={t('plan.meterBuildsSub', { defaultValue: 'Each time AI builds or rewrites a bot or template. Resets on the 1st of each month.' })} />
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
      )}
    </Screen>
  );
}
