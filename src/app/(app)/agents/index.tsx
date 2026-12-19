/** AI agents: assistants that chat with customers on WhatsApp, set up once per channel. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Plus, Sparkles } from 'lucide-react-native';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';

import { Button, Card, EmptyState, Row, Screen, Skeleton, StatusDot, Text } from '@/components/ui';
import { Field, MODE_LABEL, modeColor, NoAiCard } from '@/components/agents/parts';
import { showAlert } from '@/lib/dialog';
import { agentKeys, agentsEnabled, createAgent, listAgents, TOOL_INFO } from '@/services/agents';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';

export default function AgentsScreen() {
  const { colors } = useTheme();
  const { channelId, channelName } = useWhatsAppConfig();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: agentKeys.list(channelId), queryFn: () => listAgents(channelId!), enabled: !!channelId && agentsEnabled(), refetchInterval: 30000 });
  const [newOpen, setNewOpen] = useState(false);
  const [name, setName] = useState('');
  const [role, setRole] = useState('');

  const create = useMutation({
    mutationFn: () => createAgent(channelId!, { name: name.trim() || 'New agent', role: role.trim() }),
    onSuccess: (a) => {
      setNewOpen(false); setName(''); setRole('');
      void qc.invalidateQueries({ queryKey: agentKeys.list(channelId) });
      router.push({ pathname: '/(app)/agents/[id]', params: { id: a.id } });
    },
    onError: (e: Error) => showAlert('Could not create the agent', e.message),
  });

  const agents = q.data?.agents ?? [];
  return (
    <Screen
      title="AI agents"
      subtitle={channelName ? `On ${channelName}` : undefined}
      back
      scroll
      action={channelId ? { label: 'New agent', icon: <Plus size={18} color={colors.onPrimary} />, onPress: () => setNewOpen(true) } : undefined}
      onRefresh={() => q.refetch()}
    >
      <View style={{ gap: 12 }}>
        {!channelId ? <EmptyState icon={<Sparkles />} title="Choose a WhatsApp channel" body="AI agents work on one WhatsApp number at a time. Pick a channel first." /> : null}
        {q.data && !q.data.aiReady ? <NoAiCard /> : null}
        {q.isLoading ? <Skeleton h={80} r={14} /> : null}
        {q.isError ? <Text tone="danger">{(q.error as Error).message}</Text> : null}
        {q.data && !agents.length ? (
          <EmptyState
            icon={<Sparkles />}
            title="Your first AI agent"
            body="An agent answers customers on WhatsApp in your words: it knows your prices and courses, collects details, and hands over to your team when needed."
            action="Create an agent"
            onAction={() => setNewOpen(true)}
          />
        ) : null}
        {agents.map((a) => (
          <Card key={a.id} onPress={() => router.push({ pathname: '/(app)/agents/[id]', params: { id: a.id } })}>
            <Row style={{ alignItems: 'flex-start' }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="h3">{a.name}</Text>
                {a.role ? <Text variant="caption" tone="muted" numberOfLines={2}>{a.role}</Text> : null}
                <Text variant="micro" tone="muted">
                  {a.knowledge} knowledge items · {a.tools.length ? a.tools.map((t) => TOOL_INFO[t]?.title.toLowerCase() ?? t).slice(0, 3).join(', ') + (a.tools.length > 3 ? '…' : '') : 'only chats'}
                </Text>
                <Text variant="micro" tone="muted">
                  {a.stats?.conversations ?? 0} conversations · {a.stats?.handovers ?? 0} handed to your team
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

      <Modal visible={newOpen} transparent animationType="fade" onRequestClose={() => setNewOpen(false)}>
        <Pressable style={st.scrim} onPress={() => setNewOpen(false)}>
          <Pressable style={[st.sheet, { backgroundColor: colors.surface }]} onPress={(e) => e.stopPropagation()}>
            <Text variant="h2">New AI agent</Text>
            <Text variant="caption" tone="muted">You can change everything later. It starts switched off.</Text>
            <View style={{ gap: 12, marginVertical: 14 }}>
              <Field label="Name" value={name} onChange={setName} placeholder="Riya" />
              <Field label="Its job" value={role} onChange={setRole} placeholder="Answers questions about our courses and books trial classes" />
            </View>
            <Row style={{ justifyContent: 'flex-end' }}>
              <Button variant="ghost" title="Cancel" onPress={() => setNewOpen(false)} />
              <Button title="Create" loading={create.isPending} onPress={() => create.mutate()} />
            </Row>
          </Pressable>
        </Pressable>
      </Modal>
    </Screen>
  );
}

const st = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: 16 },
  sheet: { borderRadius: 16, padding: 16, maxWidth: 520, width: '100%', alignSelf: 'center' },
});
