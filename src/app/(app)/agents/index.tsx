/** AI agents: assistants that chat with customers on WhatsApp, set up once per channel. */
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { BarChart3, CheckCircle2, Plus, Sparkles } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { Avatar, Button, Card, EmptyState, Row, Screen, Skeleton, StatusDot, Text } from '@/components/ui';
import { AiProblemCard, MODE_LABEL, modeColor, NoAiCard, useIsClient } from '@/components/agents/parts';
import { BudgetMeter } from '@/components/agents/TrustPanels';
import { agentKeys, agentsEnabled, listAgents, TOOL_INFO } from '@/services/agents';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { PlanBanner } from '@/components/plan/PlanBanner';
import { UsageMeterMini } from '@/components/plan/UsageMeterMini';
import { useFeatures } from '@/services/entitlement';
import { useTheme } from '@/theme/ThemeProvider';

export default function AgentsScreen() {
  const { colors } = useTheme();
  const { channelId, channelName } = useWhatsAppConfig();
  const feat = useFeatures(channelId);
  const q = useQuery({ queryKey: agentKeys.list(channelId), queryFn: () => listAgents(channelId!), enabled: !!channelId && agentsEnabled(), refetchInterval: 30000 });
  const newAgent = () => router.push('/(app)/agents/new');

  const agents = q.data?.agents ?? [];
  const isClient = useIsClient();
  if (!isClient) return <Screen title="AI agents" back><Skeleton h={80} r={14} /></Screen>;
  // Plan gate: when the account's plan doesn't include AI agents (or is locked/expired/off),
  // show the plan notice instead of the agent setup. Defaults to allowed while the plan loads.
  if (channelId && !feat.features.aiAgent)
    return (
      <Screen title="AI agents" subtitle={channelName ? `On ${channelName}` : undefined} back scroll>
        <View style={{ gap: 12 }}>
          <PlanBanner channelId={channelId} />
          {!feat.locked ? (
            <EmptyState
              icon={<Sparkles />}
              title="AI agents aren’t in your plan"
              body="Your current plan doesn’t include AI agents. Reach out to upgrade and switch them on for your WhatsApp number."
            />
          ) : null}
        </View>
      </Screen>
    );
  return (
    <Screen
      title="AI agents"
      subtitle={channelName ? `On ${channelName}` : undefined}
      back
      scroll
      action={channelId ? { label: 'New agent', icon: <Plus size={18} color={colors.onPrimary} />, onPress: newAgent } : undefined}
      onRefresh={() => q.refetch()}
    >
      <View style={{ gap: 12 }}>
        <PlanBanner channelId={channelId} />
        {!channelId ? <EmptyState icon={<Sparkles />} title="Connect your WhatsApp number first" body="AI agents answer customers on your WhatsApp number. Connect it first, then set up your agent here." action="Connect my number" onAction={() => router.push('/(app)/channels')} /> : null}
        {q.data && !q.data.aiReady ? <NoAiCard /> : null}
        {q.data?.aiReady && q.data.aiProblem ? <AiProblemCard text={q.data.aiProblem.text} /> : null}
        {q.data?.budget && channelId && agents.length ? <BudgetMeter channelId={channelId} budget={q.data.budget} editable /> : null}
        {/* Compact replies meter for the gap where the fuller editable BudgetMeter isn't shown (e.g. before the first agent exists) — so the allowance is visible from the start. */}
        {channelId && !(q.data?.budget && agents.length) ? <UsageMeterMini channelId={channelId} kind="replies" /> : null}
        {agents.length ? <Button variant="secondary" title="Results: leads, hand-overs, goals" icon={<BarChart3 size={16} color={colors.primary} />} style={{ alignSelf: 'flex-start' }} onPress={() => router.push('/(app)/agents/results' as never)} /> : null}
        {q.isLoading ? <Skeleton h={80} r={14} /> : null}
        {q.isError ? (
          <View style={[st.err, { backgroundColor: colors.dangerSoft }]}>
            <Text variant="caption" weight="600" tone="danger" style={{ flex: 1 }}>{`Your agents couldn't be loaded (${(q.error as Error).message || 'no connection'}). Check your internet and try again.`}</Text>
            <Button size="sm" variant="secondary" title="Try again" onPress={() => void q.refetch()} />
          </View>
        ) : null}
        {q.data && !agents.length ? (
          <EmptyState
            icon={<Sparkles />}
            title="Your first AI agent"
            body="Tell us about your business and we’ll set up an agent that answers customers on WhatsApp in your words, collects their details and hands over to your team when needed. It’s tested before it talks to customers."
            action="Create an agent"
            onAction={newAgent}
          />
        ) : null}
        <View style={st.grid}>
        {agents.map((a) => {
          const c = modeColor(a.mode, colors);
          const means = a.mode === 'live' ? 'Answering your customers' : a.mode === 'test' ? 'Answering only your test numbers' : 'Not answering anyone';
          const tools = a.tools.map((t) => TOOL_INFO[t]?.title.toLowerCase() ?? t);
          return (
            <Card key={a.id} style={st.card} onPress={() => router.push({ pathname: '/(app)/agents/[id]', params: { id: a.id } })}>
              <View style={{ gap: 10 }}>
                <Row style={{ alignItems: 'center' }} gap={12}>
                  <Avatar name={a.name} size={44} />
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text variant="h3" numberOfLines={1}>{a.name}</Text>
                    <Text variant="micro" tone="muted" numberOfLines={1}>{means}</Text>
                  </View>
                  <View style={[st.pill, { backgroundColor: c + '22' }]}>
                    <StatusDot color={c} size={7} />
                    <Text variant="micro" weight="700" style={{ color: c }}>{MODE_LABEL[a.mode]}</Text>
                  </View>
                </Row>
                {a.role ? <Text variant="caption" tone="muted" numberOfLines={2}>{a.role}</Text> : null}
                <View style={st.chips}>
                  {a.examPassed ? (
                    <View style={[st.chip, { backgroundColor: colors.successSoft }]}>
                      <CheckCircle2 size={12} color={colors.success} />
                      <Text variant="micro" weight="700" tone="success">Passed the exam</Text>
                    </View>
                  ) : (
                    <View style={[st.chip, { backgroundColor: colors.surfaceAlt }]}><Text variant="micro" weight="700" tone="muted">Exam not passed yet</Text></View>
                  )}
                  <View style={[st.chip, { backgroundColor: colors.surfaceAlt }]}><Text variant="micro" weight="600">Knows {a.knowledge} {a.knowledge === 1 ? 'thing' : 'things'}</Text></View>
                  {tools.length ? <View style={[st.chip, { backgroundColor: colors.surfaceAlt }]}><Text variant="micro" weight="600" numberOfLines={1}>Can {tools.slice(0, 2).join(', ')}{tools.length > 2 ? ` +${tools.length - 2}` : ''}</Text></View> : null}
                </View>
                <View style={[st.stats, { borderTopColor: colors.border }]}>
                  <Stat n={a.stats?.conversations ?? 0} label={a.stats?.conversations === 1 ? 'chat' : 'chats'} />
                  <Stat n={a.stats?.handovers ?? 0} label="handed to team" />
                  {a.usage ? <Stat n={a.usage.month} label="AI replies this month" /> : null}
                </View>
              </View>
            </Card>
          );
        })}
        </View>
      </View>

    </Screen>
  );
}

function Stat({ n, label }: { n: number; label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4 }}>
      <Text variant="bodyStrong" style={{ fontVariant: ['tabular-nums'] }}>{n}</Text>
      <Text variant="micro" tone="muted">{label}</Text>
    </View>
  );
}

const st = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  card: { flexGrow: 1, flexBasis: 320 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3, maxWidth: '100%' },
  stats: { flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, rowGap: 4, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 10 },
  err: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, padding: 12 },
});

/** Any error on this screen shows "Something went wrong / Try again" here, and the rest of the app keeps working. */
export { ScreenErrorBoundary as ErrorBoundary } from '@/components/ScreenErrorBoundary';
