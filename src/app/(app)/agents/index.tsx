/** AI agents: assistants that chat with customers on WhatsApp, set up once per channel. */
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { BarChart3, CheckCircle2, Plus, Sparkles } from 'lucide-react-native';
import { View } from 'react-native';

import { Button, Card, EmptyState, Row, Screen, Skeleton, StatusDot, Text } from '@/components/ui';
import { AiProblemCard, MODE_LABEL, modeColor, NoAiCard, useIsClient } from '@/components/agents/parts';
import { BudgetMeter } from '@/components/agents/TrustPanels';
import { agentKeys, agentsEnabled, listAgents, TOOL_INFO } from '@/services/agents';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';

export default function AgentsScreen() {
  const { colors } = useTheme();
  const { channelId, channelName } = useWhatsAppConfig();
  const q = useQuery({ queryKey: agentKeys.list(channelId), queryFn: () => listAgents(channelId!), enabled: !!channelId && agentsEnabled(), refetchInterval: 30000 });
  const newAgent = () => router.push('/(app)/agents/new');

  const agents = q.data?.agents ?? [];
  const isClient = useIsClient();
  if (!isClient) return <Screen title="AI agents" back><Skeleton h={80} r={14} /></Screen>;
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
        {!channelId ? <EmptyState icon={<Sparkles />} title="Connect your WhatsApp number first" body="AI agents answer customers on your WhatsApp number. Connect it first, then set up your agent here." action="Connect my number" onAction={() => router.push('/(app)/channels')} /> : null}
        {q.data && !q.data.aiReady ? <NoAiCard /> : null}
        {q.data?.aiReady && q.data.aiProblem ? <AiProblemCard text={q.data.aiProblem.text} /> : null}
        {q.data?.budget && channelId && agents.length ? <BudgetMeter channelId={channelId} budget={q.data.budget} editable /> : null}
        {agents.length ? <Button variant="secondary" title="Results: leads, hand-overs, goals" icon={<BarChart3 size={16} color={colors.primary} />} style={{ alignSelf: 'flex-start' }} onPress={() => router.push('/(app)/agents/results' as never)} /> : null}
        {q.isLoading ? <Skeleton h={80} r={14} /> : null}
        {q.isError ? <Text tone="danger">{(q.error as Error).message}</Text> : null}
        {q.data && !agents.length ? (
          <EmptyState
            icon={<Sparkles />}
            title="Your first AI agent"
            body="Tell us about your business and we’ll set up an agent that answers customers on WhatsApp in your words, collects their details and hands over to your team when needed. It’s tested before it talks to customers."
            action="Create an agent"
            onAction={newAgent}
          />
        ) : null}
        {agents.map((a) => (
          <Card key={a.id} onPress={() => router.push({ pathname: '/(app)/agents/[id]', params: { id: a.id } })}>
            <Row style={{ alignItems: 'flex-start' }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="h3">{a.name}</Text>
                {a.role ? <Text variant="caption" tone="muted" numberOfLines={2}>{a.role}</Text> : null}
                <Text variant="micro" tone="muted">
                  {a.knowledge} knowledge {a.knowledge === 1 ? 'item' : 'items'} · {a.tools.length ? a.tools.map((t) => TOOL_INFO[t]?.title.toLowerCase() ?? t).slice(0, 3).join(', ') + (a.tools.length > 3 ? '…' : '') : 'only chats'}
                </Text>
                {a.examPassed ? (
                  <Row gap={4}>
                    <CheckCircle2 size={12} color={colors.success} />
                    <Text variant="micro" tone="success">Passed the exam</Text>
                  </Row>
                ) : null}
                <Text variant="micro" tone="muted">
                  {a.usage ? `${a.usage.month} AI ${a.usage.month === 1 ? 'reply' : 'replies'} this month · ` : ''}{a.stats?.conversations ?? 0} {a.stats?.conversations === 1 ? 'conversation' : 'conversations'} · {a.stats?.handovers ?? 0} handed to your team
                </Text>
              </View>
              <Row gap={6}>
                <StatusDot color={modeColor(a.mode, colors)} />
                <Text variant="caption">{MODE_LABEL[a.mode]}</Text>
              </Row>
            </Row>
          </Card>
        ))}
      </View>

    </Screen>
  );
}

/** Any error on this screen shows "Something went wrong / Try again" here, and the rest of the app keeps working. */
export { ScreenErrorBoundary as ErrorBoundary } from '@/components/ScreenErrorBoundary';
