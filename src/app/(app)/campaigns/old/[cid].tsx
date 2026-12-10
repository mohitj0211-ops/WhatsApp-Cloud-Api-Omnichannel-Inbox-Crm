/**
 * The report of a campaign sent from the old panel: what it was and when, the
 * delivery totals, and everyone it went to (CampaignRecipients).
 */
import { useQuery, useQueryClient, type InfiniteData } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { CalendarClock, Megaphone, Users, Zap } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { CampaignRecipients } from '@/components/campaigns/CampaignRecipients';
import { useStateColor } from '@/components/campaigns/shared';
import { Card, EmptyState, Row, Screen, StatusPill, Text } from '@/components/ui';
import { legacyCampaigns, legacyReport, type LegacyCampaign } from '@/services/legacy';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';

const ms = (x: number | null | undefined) => (!x ? null : x > 1e12 ? x : x * 1000);
const fmt = (x: number | null) => (x ? new Date(x).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }) : '–');

export default function OldCampaignReport() {
  const { t } = useTranslation();
  const { colors, radius } = useTheme();
  const stateColor = useStateColor();
  const qc = useQueryClient();
  const { cid } = useLocalSearchParams<{ cid: string }>();
  const { channelId } = useWhatsAppConfig();

  // The campaign's row: from the list already loaded, else the first pages.
  const camp = useQuery({
    queryKey: ['legacy-campaign', channelId, cid],
    queryFn: async (): Promise<LegacyCampaign | null> => {
      const cached = qc.getQueryData<InfiniteData<{ rows: LegacyCampaign[] }>>(['legacy-campaigns', channelId]);
      const hit = cached?.pages.flatMap((p) => p.rows).find((c) => c.id === cid);
      if (hit) return hit;
      for (let page = 1; page <= 10; page += 1) {
        const r = await legacyCampaigns(channelId!, page);
        const found = r.rows.find((c) => c.id === cid);
        if (found) return found;
        if (!r.more) break;
      }
      return null;
    },
    enabled: !!channelId && !!cid,
  });
  const report = useQuery({ queryKey: ['legacy-report', cid], queryFn: () => legacyReport(channelId!, cid!), enabled: !!channelId && !!cid, staleTime: 60_000 });

  const c = camp.data;
  if (!channelId || camp.isLoading) {
    return (
      <Screen title={t('camp.title')} back>
        <ActivityIndicator color={colors.primary} style={{ padding: 32 }} />
      </Screen>
    );
  }
  if (!c) {
    return (
      <Screen title={t('camp.title')} back>
        <EmptyState title={camp.error ? t('common.errorTitle') : t('rcpt.notFound')} body={(camp.error as Error | null)?.message} />
      </Screen>
    );
  }
  const sum = (report.data?.messages ?? []).reduce(
    (a, m) => ({ sent: a.sent + m.sent, delivered: a.delivered + m.delivered, read: a.read + m.read, replied: a.replied + m.replied, failed: a.failed + m.failed }),
    { sent: 0, delivered: 0, read: 0, replied: 0, failed: 0 },
  );
  const status = c.status === 'completed' ? 'completed' : c.status === 'pending' ? 'ready' : c.status === 'scheduled' ? 'scheduled' : c.status === 'failed' ? 'failed' : c.status === 'cancelled' ? 'cancelled' : 'sending';
  const sched = /sched/i.test(`${c.type ?? ''} ${c.mode ?? ''}`);
  const facts: { label: string; value: string; icon: React.ReactNode }[] = [
    { label: t('ctable.type'), value: t(`ctable.t.${sched ? 'schedule' : 'immediate'}`), icon: sched ? <CalendarClock size={16} color={colors.primary} /> : <Zap size={16} color={colors.textMuted} /> },
    { label: t('ctable.receivers'), value: (c.receivers ?? 0).toLocaleString(), icon: <Users size={16} color={colors.primary} /> },
    { label: t('ctable.created'), value: fmt(ms(c.createdAt)), icon: <Megaphone size={16} color={colors.primary} /> },
    { label: t('ctable.scheduled'), value: sched ? fmt(ms(c.scheduledAt)) : t('ctable.immediate'), icon: <CalendarClock size={16} color={colors.primary} /> },
    { label: t('ctable.processed'), value: fmt(ms(c.processedAt)), icon: <CalendarClock size={16} color={colors.primary} /> },
    { label: t('ctable.completed'), value: fmt(ms(c.completedAt)), icon: <CalendarClock size={16} color={colors.success} /> },
  ];

  return (
    <Screen title={c.name} back scroll maxWidth={1180}>
      <View style={{ gap: 14, marginTop: 8 }}>
        <Card style={{ gap: 12 }}>
          <Row gap={8} style={{ alignItems: 'center' }}>
            <StatusPill label={t(`camp.state.${status}`)} color={stateColor(status)} />
            <Text variant="caption" tone="muted">
              {t('rcpt.fromOld')}
            </Text>
          </Row>
          <View style={styles.facts}>
            {facts.map((f) => (
              <View key={f.label} style={[styles.fact, { borderColor: colors.border, borderRadius: radius.md }]}>
                <Row gap={6} style={{ alignItems: 'center' }}>
                  {f.icon}
                  <Text variant="micro" tone="faint" style={{ letterSpacing: 0.4 }}>
                    {f.label.toUpperCase()}
                  </Text>
                </Row>
                <Text variant="bodyStrong">{f.value}</Text>
              </View>
            ))}
          </View>
        </Card>
        <CampaignRecipients
          channelId={channelId}
          campaignIds={[c.id]}
          title={c.name}
          from={ms(c.processedAt) ?? ms(c.scheduledAt) ?? ms(c.createdAt)}
          totals={{ all: c.receivers || sum.sent + sum.failed, sent: sum.sent, delivered: sum.delivered, read: sum.read, replied: sum.replied, failed: sum.failed }}
        />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  facts: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  fact: { flexGrow: 1, flexBasis: 160, padding: 12, gap: 6, borderWidth: 1 },
});
