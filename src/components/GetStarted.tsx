/**
 * The first-run checklist: connect a number, add a template or quick reply, make a bot,
 * try an AI agent, bring in the team. Each line ticks itself from the account's real data
 * (a check that fails counts as not done, so the card never silently disappears);
 * the card goes away once everything is done or the person closes it.
 */
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Check, ChevronRight, X } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card, Text } from '@/components/ui';
import { useQuickReplies, useTeam, useTemplates, useWaChannels } from '@/hooks/queries';
import { useDialogStore } from '@/lib/dialog';
import { emailSupport } from '@/lib/support';
import { agentKeys, agentsEnabled, listAgents } from '@/services/agents';
import { useAuthStore, useIsOwner } from '@/stores/auth';
import { botKeys, botsEnabled, listBots } from '@/services/bots';
import { useAccountsStore } from '@/stores/accounts';
import { useGetStartedStore } from '@/stores/getStarted';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';

type Item = { key: string; done: boolean | undefined; go: () => void };

export function GetStarted() {
  const { t } = useTranslation();
  const { colors, radius } = useTheme();
  const account = useAccountsStore((s) => s.activeId) ?? '';
  const hidden = useGetStartedStore((s) => !!s.hidden[account]);
  const hide = useGetStartedStore((s) => s.hide);
  const { channelId } = useWhatsAppConfig();
  const on = !hidden && !!account;

  const isOwner = useIsOwner();
  const workspace = useAuthStore((s) => s.context?.accountName ?? '');
  const channels = useWaChannels(on);
  const templates = useTemplates(on ? channelId : null);
  const replies = useQuickReplies();
  const bots = useQuery({ queryKey: botKeys.list(channelId), queryFn: () => listBots(channelId!), enabled: on && !!channelId && botsEnabled(), staleTime: 5 * 60_000 });
  const agents = useQuery({ queryKey: agentKeys.list(channelId), queryFn: () => listAgents(channelId!), enabled: on && !!channelId && agentsEnabled(), staleTime: 5 * 60_000 });
  const team = useTeam();

  if (!on) return null;
  // Done from the data; a check that failed or can't run yet (no number) counts as "not done".
  const state = <T,>(q: { data?: T; isError: boolean; fetchStatus: string }, ok: (d: T) => boolean): boolean | undefined =>
    q.data !== undefined ? ok(q.data) : q.isError || q.fetchStatus === 'idle' ? false : undefined;
  const hasReply = state(replies, (d) => d.length > 0);
  const hasTemplate = state(templates, (d) => d.length > 0);
  const teamHow = () =>
    useDialogStore.getState().push({
      title: t('getStarted.teamHowTitle'),
      message: t('getStarted.teamHowBody'),
      tone: 'info',
      buttons: [
        { text: t('common.cancel'), style: 'cancel' },
        { text: t('getStarted.emailUs'), onPress: () => emailSupport('Please add my team to WA Starbuz', `Workspace: ${workspace}\n\nPlease add these people (name and email):\n\n`) },
      ],
    });
  const items: Item[] = [
    { key: 'number', done: state(channels, (d) => d.length > 0), go: () => router.push('/(app)/channels') },
    {
      key: 'reply',
      done: hasReply || hasTemplate ? true : hasReply === undefined || hasTemplate === undefined ? undefined : false,
      go: () => router.push(channelId ? '/(app)/templates' : '/(app)/settings/quick-replies'),
    },
    ...(botsEnabled() ? [{ key: 'bot', done: state(bots, (d) => d.rows.length > 0), go: () => router.push('/(app)/bots') }] : []),
    ...(agentsEnabled() ? [{ key: 'agent', done: state(agents, (d) => d.agents.length > 0), go: () => router.push('/(app)/agents') }] : []),
    ...(isOwner ? [{ key: 'team', done: state(team, (d) => d.length > 1), go: teamHow }] : []),
  ];
  const known = items.filter((i) => i.done !== undefined);
  const doneCount = items.filter((i) => i.done).length;
  // Nothing to show until we know, and nothing once everything is done.
  if (known.length < items.length || doneCount === items.length) return null;

  return (
    <Card style={{ gap: 12 }}>
      <View style={styles.head}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="h3">{t('getStarted.title')}</Text>
          <Text variant="caption" tone="muted">{t('getStarted.progress', { done: doneCount, total: items.length })}</Text>
        </View>
        <Pressable onPress={() => hide(account)} hitSlop={12} accessibilityRole="button" accessibilityLabel={t('getStarted.hide')} style={styles.close}>
          <X size={18} color={colors.textMuted} />
        </Pressable>
      </View>
      <View style={[styles.bar, { backgroundColor: colors.surfaceAlt }]}>
        <View style={[styles.bar, { width: `${Math.round((doneCount / items.length) * 100)}%`, backgroundColor: colors.primary }]} />
      </View>
      <View>
        {items.map((i, k) => (
          <Pressable
            key={i.key}
            onPress={i.go}
            disabled={!!i.done}
            accessibilityRole="button"
            style={({ pressed }) => [styles.row, { borderTopColor: colors.border, borderTopWidth: k ? StyleSheet.hairlineWidth : 0, borderRadius: radius.sm }, pressed && { backgroundColor: colors.surfaceAlt }]}
          >
            <View style={[styles.tick, i.done ? { backgroundColor: colors.success, borderColor: colors.success } : { borderColor: colors.borderStrong }]}>
              {i.done ? <Check size={13} color={colors.onStatus} strokeWidth={3} /> : null}
            </View>
            <View style={{ flex: 1, gap: 1 }}>
              <Text variant="bodyStrong" tone={i.done ? 'muted' : 'default'} style={i.done ? { textDecorationLine: 'line-through' } : null}>
                {t(`getStarted.${i.key}.title`)}
              </Text>
              {i.done ? null : <Text variant="caption" tone="muted">{t(`getStarted.${i.key}.hint`)}</Text>}
            </View>
            {i.done ? null : <ChevronRight size={18} color={colors.textFaint} />}
          </Pressable>
        ))}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  close: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
  bar: { height: 6, borderRadius: 3, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, minHeight: 52 },
  tick: { width: 24, height: 24, borderRadius: 12, borderWidth: 2, alignItems: 'center', justifyContent: 'center' },
});
