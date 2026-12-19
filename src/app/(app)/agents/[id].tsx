/** One AI agent: setup, knowledge, skills, rules, a practice chat, going live and its conversations. */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { Trash2 } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';

import { Button, Row, Screen, Skeleton, StatusDot, Text, UnderlineTabs } from '@/components/ui';
import { KnowledgePanel } from '@/components/agents/KnowledgePanel';
import { GoLivePanel, HistoryPanel } from '@/components/agents/LivePanel';
import { MODE_LABEL, modeColor, NoAiCard } from '@/components/agents/parts';
import { RulesPanel, SetupPanel } from '@/components/agents/SetupPanel';
import { SkillsPanel } from '@/components/agents/SkillsPanel';
import { TryPanel } from '@/components/agents/TryPanel';
import { confirmAction, showAlert } from '@/lib/dialog';
import { toast } from '@/lib/toast';
import { agentKeys, getAgent, removeAgent, saveAgent, setAgentMode, type Agent, type AgentMode } from '@/services/agents';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';

type Tab = 'setup' | 'knowledge' | 'skills' | 'rules' | 'try' | 'live' | 'history';

/** Only the parts the user edits are sent back. */
const editable = (a: Agent): Partial<Agent> => ({
  name: a.name, role: a.role, business: a.business, tone: a.tone, language: a.language, goals: a.goals, dos: a.dos, donts: a.donts,
  greeting: a.greeting, testNumbers: a.testNumbers, triggers: a.triggers, skills: a.skills, guardrails: a.guardrails,
});

export default function AgentScreen() {
  const { colors } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { channelId } = useWhatsAppConfig();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: agentKeys.one(channelId, id), queryFn: () => getAgent(channelId!, id), enabled: !!channelId && !!id });
  const [tab, setTab] = useState<Tab>('setup');
  const [draft, setDraft] = useState<Agent | null>(null);
  const [saving, setSaving] = useState(false);
  const loaded = useRef(false);

  useEffect(() => {
    if (q.data && !loaded.current) { setDraft(q.data); loaded.current = true; }
  }, [q.data]);

  const dirty = !!draft && !!q.data && JSON.stringify(editable(draft)) !== JSON.stringify(editable(q.data));
  const change = (p: Partial<Agent>) => setDraft((d) => (d ? { ...d, ...p } : d));
  const refresh = async () => {
    const fresh = await q.refetch();
    // Knowledge and numbers come from the server; the user's unsaved edits stay.
    if (fresh.data) setDraft((d) => (d ? { ...d, knowledge: fresh.data.knowledge, stats: fresh.data.stats, mode: fresh.data.mode } : fresh.data));
    void qc.invalidateQueries({ queryKey: agentKeys.list(channelId) });
  };

  const save = async () => {
    if (!draft || !channelId) return false;
    setSaving(true);
    try {
      const a = await saveAgent(channelId, id, editable(draft));
      qc.setQueryData(agentKeys.one(channelId, id), { ...q.data, ...a });
      setDraft((d) => (d ? { ...d, ...a } : a));
      void qc.invalidateQueries({ queryKey: agentKeys.list(channelId) });
      toast('Saved');
      return true;
    } catch (e) {
      showAlert('Could not save', (e as Error).message);
      return false;
    } finally {
      setSaving(false);
    }
  };

  const mode = async (m: AgentMode) => {
    if (!draft || !channelId || m === draft.mode) return;
    if (m === 'live') {
      const ok = await confirmAction({
        title: `Put ${draft.name} live?`,
        message: 'It will start answering real customers on WhatsApp whenever its starts match. Try it in Test mode first if you haven’t.',
        confirmText: 'Go live',
        cancelText: 'Cancel',
      });
      if (!ok) return;
    }
    if (dirty && !(await save())) return;
    setSaving(true);
    try {
      const a = await setAgentMode(channelId, id, m);
      qc.setQueryData(agentKeys.one(channelId, id), { ...q.data, ...a });
      setDraft((d) => (d ? { ...d, mode: a.mode } : a));
      void qc.invalidateQueries({ queryKey: agentKeys.list(channelId) });
      toast(m === 'off' ? 'Switched off' : m === 'test' ? 'Test mode: only your test numbers' : 'Live');
    } catch (e) {
      showAlert('Could not change that', (e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async () => {
    if (!draft || !channelId) return;
    const ok = await confirmAction({ title: `Delete ${draft.name}?`, message: 'Its setup and knowledge are removed. Bots that hand over to it will skip that step.', confirmText: 'Delete', cancelText: 'Cancel', destructive: true });
    if (!ok) return;
    await removeAgent(channelId, id).catch((e: Error) => showAlert('Failed', e.message));
    void qc.invalidateQueries({ queryKey: agentKeys.list(channelId) });
    router.back();
  };

  const aiReady = q.data?.aiReady !== false;
  return (
    <Screen
      title={draft?.name ?? 'AI agent'}
      subtitle={draft ? `${MODE_LABEL[draft.mode]}${draft.role ? ` · ${draft.role}` : ''}` : undefined}
      back
      scroll
      actions={draft ? [{ label: 'Delete agent', icon: <Trash2 size={18} color={colors.danger} />, onPress: () => void remove() }] : undefined}
      scrollKey={tab}
      footer={
        dirty ? (
          <Row style={{ justifyContent: 'flex-end' }}>
            <Button variant="ghost" title="Undo changes" onPress={() => q.data && setDraft({ ...q.data, knowledge: draft?.knowledge, stats: draft?.stats })} />
            <Button title="Save changes" loading={saving} onPress={() => void save()} />
          </Row>
        ) : undefined
      }
    >
      {!draft ? (
        q.isError ? <Text tone="danger">{(q.error as Error).message}</Text> : <Skeleton h={200} r={14} />
      ) : (
        <View style={{ gap: 14 }}>
          {!aiReady ? <NoAiCard /> : null}
          <Row gap={6}>
            <StatusDot color={modeColor(draft.mode, colors)} />
            <Text variant="caption" tone="muted">
              {draft.mode === 'live' ? 'Live: answering customers' : draft.mode === 'test' ? `Test: answering ${draft.testNumbers.length} test number${draft.testNumbers.length === 1 ? '' : 's'} only` : 'Off: answering nobody'}
            </Text>
          </Row>
          <UnderlineTabs<Tab>
            value={tab}
            onChange={(t) => { setTab(t); if (t === 'history') void refresh(); }}
            options={[
              { value: 'setup', label: 'Setup' },
              { value: 'knowledge', label: 'Knowledge', count: draft.knowledge?.length ?? 0 },
              { value: 'skills', label: 'Skills' },
              { value: 'rules', label: 'Rules' },
              { value: 'try', label: 'Try it' },
              { value: 'live', label: 'Go live' },
              { value: 'history', label: 'Conversations' },
            ]}
          />
          {tab === 'setup' ? <SetupPanel agent={draft} onChange={change} /> : null}
          {tab === 'knowledge' && channelId ? <KnowledgePanel channelId={channelId} agentId={id} items={draft.knowledge ?? []} onChanged={() => void refresh()} /> : null}
          {tab === 'skills' && channelId ? <SkillsPanel channelId={channelId} skills={draft.skills ?? {}} onChange={(skills) => change({ skills })} /> : null}
          {tab === 'rules' ? <RulesPanel g={draft.guardrails ?? {}} onChange={(guardrails) => change({ guardrails })} /> : null}
          {tab === 'try' && channelId ? <TryPanel channelId={channelId} agent={draft} aiReady={aiReady} /> : null}
          {tab === 'live' ? <GoLivePanel agent={draft} onChange={change} onMode={(m) => void mode(m)} saving={saving} aiReady={aiReady} /> : null}
          {tab === 'history' && channelId ? <HistoryPanel channelId={channelId} agent={draft} /> : null}
        </View>
      )}
    </Screen>
  );
}
