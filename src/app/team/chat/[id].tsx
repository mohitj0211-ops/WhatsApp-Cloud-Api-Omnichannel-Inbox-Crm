import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { ChevronLeft, Send } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar, Text } from '@/components/ui';
import { memberCan, teamChatMessages, teamSend, TeamError, type TeamMessage } from '@/services/team/client';
import { useTeamStore } from '@/stores/team';
import { toast } from '@/lib/toast';
import { useTheme } from '@/theme/ThemeProvider';

/** One conversation: messages + a composer (reply needs inbox.reply). */
export default function TeamChat() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const me = useTeamStore((s) => s.me);
  const active = useTeamStore((s) => s.activeChannelId);
  const { id, name, number } = useLocalSearchParams<{ id: string; name?: string; number?: string }>();
  const channelId = active || me?.channels[0]?.channelId || null;
  const canReply = memberCan(me, 'inbox.reply');

  const q = useQuery({
    queryKey: ['team-messages', channelId, id],
    queryFn: () => teamChatMessages(channelId as string, id, 1),
    enabled: !!channelId && !!id,
    refetchInterval: 15000,
  });
  // API returns newest-first; show oldest-first (newest at the bottom).
  const messages = useMemo<TeamMessage[]>(() => [...(q.data?.messages ?? [])].reverse(), [q.data]);
  const err = q.error instanceof TeamError ? q.error.message : q.error ? 'Could not load this conversation.' : null;

  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const send = async () => {
    const body = text.trim();
    if (!body || !channelId || !number) return;
    setSending(true);
    try {
      await teamSend(channelId, id, number, body);
      setText('');
      void q.refetch();
    } catch (e) {
      toast(e instanceof TeamError ? e.message : 'Could not send');
    } finally {
      setSending(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.background }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      {/* header */}
      <View style={{ paddingTop: insets.top + 8, paddingBottom: 10, paddingHorizontal: 8, flexDirection: 'row', alignItems: 'center', gap: 8, borderBottomWidth: 1, borderBottomColor: colors.border, backgroundColor: colors.surface }}>
        <Pressable onPress={() => router.back()} style={{ padding: 4 }}><ChevronLeft size={24} color={colors.text} /></Pressable>
        <Avatar name={name || number || 'Chat'} size={36} />
        <View style={{ flex: 1 }}>
          <Text weight="600" numberOfLines={1}>{name || number || 'Chat'}</Text>
          {number ? <Text tone="muted" variant="caption">{number}</Text> : null}
        </View>
      </View>

      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 12, gap: 8, justifyContent: 'flex-end', flexGrow: 1 }}>
        {q.isLoading ? <Text tone="muted">Loading…</Text> : null}
        {err ? <Text tone="danger" variant="caption">{err}</Text> : null}
        {!q.isLoading && !err && messages.length === 0 ? <Text tone="muted" style={{ textAlign: 'center', marginTop: 24 }}>No messages yet.</Text> : null}
        {messages.map((mm) => (
          <View key={mm.id || `${mm.at}-${mm.text.slice(0, 8)}`} style={{ alignSelf: mm.outgoing ? 'flex-end' : 'flex-start', maxWidth: '82%', backgroundColor: mm.outgoing ? colors.primarySoft : colors.surfaceAlt, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8 }}>
            <Text>{mm.text || (mm.type !== 'text' ? `[${mm.type}]` : '')}</Text>
            {mm.at ? <Text variant="caption" tone="faint" style={{ marginTop: 2, alignSelf: 'flex-end' }}>{new Date(mm.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</Text> : null}
          </View>
        ))}
      </ScrollView>

      {canReply ? (
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, padding: 10, paddingBottom: Math.max(insets.bottom, 10), borderTopWidth: 1, borderTopColor: colors.border, backgroundColor: colors.surface }}>
          <TextInput
            value={text}
            onChangeText={setText}
            placeholder="Type a message"
            placeholderTextColor={colors.textMuted}
            multiline
            style={{ flex: 1, maxHeight: 120, color: colors.text, backgroundColor: colors.surfaceAlt, borderRadius: 20, paddingHorizontal: 14, paddingTop: 10, paddingBottom: 10 }}
          />
          <Pressable onPress={() => void send()} disabled={sending || !text.trim()} style={{ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: text.trim() ? colors.primary : colors.border }}>
            <Send size={20} color={text.trim() ? colors.onPrimary : colors.textMuted} />
          </Pressable>
        </View>
      ) : (
        <View style={{ padding: 12, paddingBottom: Math.max(insets.bottom, 12), borderTopWidth: 1, borderTopColor: colors.border }}>
          <Text tone="muted" variant="caption" style={{ textAlign: 'center' }}>You can view this chat but your role can&apos;t reply.</Text>
        </View>
      )}
    </KeyboardAvoidingView>
  );
}
