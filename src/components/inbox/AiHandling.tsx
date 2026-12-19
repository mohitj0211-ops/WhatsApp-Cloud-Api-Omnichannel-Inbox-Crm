/**
 * Inbox: which chats an AI agent is answering. A small "AI: <name>" mark in the chat list and the
 * chat header, and a bar under the header with "Take over" (the agent stops; your team replies)
 * and "Give back to AI" (the agent answers the customer's next message).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Sparkles, UserRound } from 'lucide-react-native';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';
import { StyleSheet, View } from 'react-native';

import { Button, Text } from '@/components/ui';
import { toast } from '@/lib/toast';
import { agentChats, agentKeys, agentsEnabled, giveBackChat, takeOverChat, type AgentChat } from '@/services/agents';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';

const key10 = (phone: string | null | undefined) => String(phone ?? '').replace(/\D/g, '').slice(-10);

/** Chats handled by AI agents on this number, looked up by phone. */
export function useAgentChats() {
  const { channelId } = useWhatsAppConfig();
  const q = useQuery({
    queryKey: agentKeys.chats(channelId),
    queryFn: () => agentChats(channelId!),
    enabled: !!channelId && agentsEnabled(),
    refetchInterval: 20_000,
    staleTime: 10_000,
    retry: false,
  });
  const map = useMemo(() => {
    const m = new Map<string, AgentChat & { n: string }>();
    for (const [n, c] of Object.entries(q.data?.chats ?? {})) m.set(key10(n), { ...c, n });
    return m;
  }, [q.data]);
  return { channelId, stamp: q.dataUpdatedAt, find: (phone: string | null | undefined) => (key10(phone).length === 10 ? map.get(key10(phone)) : undefined) };
}

/** "AI: Riya" while the agent answers this chat; "Team" after your team took it. */
export function AiChatBadge({ chat }: { chat: AgentChat | undefined }) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  if (!chat) return null;
  const ai = chat.state === 'ai';
  const label = ai ? t('aiChat.badge', { name: chat.name }) : t('aiChat.teamBadge');
  return (
    <View style={[styles.pill, { backgroundColor: ai ? colors.primarySoft : colors.surfaceAlt }]} accessibilityLabel={ai ? t('aiChat.handling', { name: chat.name }) : t('aiChat.teamHas', { name: chat.name })}>
      {ai ? <Sparkles size={10} color={colors.primary} /> : <UserRound size={10} color={colors.textMuted} />}
      <Text numberOfLines={1} style={{ fontSize: 11, fontWeight: '600', color: ai ? colors.primary : colors.textMuted, maxWidth: 110 }}>
        {label}
      </Text>
    </View>
  );
}

/** The bar under the chat header: who is answering, and the one button to switch. */
export function AiChatBar({ phone }: { phone: string }) {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const qc = useQueryClient();
  const { channelId, find } = useAgentChats();
  const chat = find(phone);
  const m = useMutation({
    mutationFn: async (to: 'team' | 'ai') => (to === 'team' ? takeOverChat(channelId!, chat?.n ?? phone) : giveBackChat(channelId!, chat?.n ?? phone, chat?.agent)),
    onSuccess: (_r, to) => {
      toast(to === 'team' ? t('aiChat.tookOver') : t('aiChat.gaveBack', { name: chat?.name ?? '' }), { tone: 'success' });
      void qc.invalidateQueries({ queryKey: agentKeys.chats(channelId) });
    },
    onError: (e) => toast((e as Error)?.message || t('aiChat.failed'), { tone: 'danger' }),
  });
  if (!chat || !channelId) return null;
  const ai = chat.state === 'ai';
  return (
    <View style={[styles.bar, { backgroundColor: ai ? colors.primarySoft : colors.surfaceAlt, borderBottomColor: colors.border }]}>
      {ai ? <Sparkles size={16} color={colors.primary} /> : <UserRound size={16} color={colors.textMuted} />}
      <Text variant="caption" style={{ flex: 1, color: ai ? colors.primary : colors.textMuted }} numberOfLines={2}>
        {ai ? t('aiChat.handling', { name: chat.name }) : t('aiChat.teamHas', { name: chat.name })}
      </Text>
      <Button size="sm" variant={ai ? 'primary' : 'outline'} title={ai ? t('aiChat.takeOver') : t('aiChat.giveBack')} loading={m.isPending} onPress={() => m.mutate(ai ? 'team' : 'ai')} />
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 999, marginHorizontal: 4 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
});
