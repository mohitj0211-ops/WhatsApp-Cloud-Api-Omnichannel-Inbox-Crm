/**
 * The first-run checklist: connect a number, bring in contacts, get a template approved,
 * make a bot, send a campaign. Each line ticks itself from the account's real data;
 * the card goes away once everything is done or the person closes it.
 */
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Check, ChevronRight, X } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card, Text } from '@/components/ui';
import { useLeadsPage, useTemplates, useWaChannels } from '@/hooks/queries';
import { botKeys, botsEnabled, listBots } from '@/services/bots';
import { campaignKeys } from '@/components/campaigns/shared';
import { listCampaigns } from '@/services/crm/campaigns';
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

  const channels = useWaChannels(on);
  const contacts = useLeadsPage({}, 1, 1);
  const templates = useTemplates(on ? channelId : null);
  const bots = useQuery({ queryKey: botKeys.list(channelId), queryFn: () => listBots(channelId!), enabled: on && !!channelId && botsEnabled(), staleTime: 5 * 60_000 });
  const camps = useQuery({ queryKey: [...campaignKeys.list('all'), 'get-started'], queryFn: () => listCampaigns(), enabled: on, staleTime: 5 * 60_000 });

  if (!on) return null;
  const items: Item[] = [
    { key: 'number', done: channels.data ? channels.data.length > 0 : undefined, go: () => router.push('/(app)/channels') },
    { key: 'contacts', done: contacts.data ? contacts.data.total >= 10 : undefined, go: () => router.push('/(app)/(tabs)/contacts') },
    { key: 'template', done: templates.data ? templates.data.some((x) => x.status === 'approved') : undefined, go: () => router.push('/(app)/templates') },
    ...(botsEnabled() ? [{ key: 'bot', done: bots.data ? bots.data.rows.length > 0 : undefined, go: () => router.push('/(app)/bots') }] : []),
    { key: 'campaign', done: camps.data ? (camps.data.data?.length ?? 0) > 0 : undefined, go: () => router.push('/(app)/campaigns/new') },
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
              {i.done ? <Check size={13} color={colors.onPrimary} strokeWidth={3} /> : null}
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
