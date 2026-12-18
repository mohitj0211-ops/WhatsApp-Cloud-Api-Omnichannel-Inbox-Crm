/**
 * Link clicks for a campaign whose template has tracked link buttons: how many
 * people tapped, which link, who and when. Tapping a person opens their chat.
 */
import { ListSkeleton } from '@/components/ListSkeleton';
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { MousePointerClick } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { Card, Row, Text } from '@/components/ui';
import { formatPhone } from '@/lib/phone';
import { findLeadByPhone } from '@/services/crm/leads';
import { clicksFor } from '@/services/links';
import { useTheme } from '@/theme/ThemeProvider';

const host = (u: string) => {
  try {
    const x = new URL(u);
    return x.host.replace(/^www\./, '') + (x.pathname.length > 1 ? x.pathname : '');
  } catch {
    return u;
  }
};

export function CampaignClicks({ channelId, campaignId, delivered }: { channelId: string; campaignId: string; delivered?: number }) {
  const { t } = useTranslation();
  const { colors, radius } = useTheme();
  const q = useQuery({
    queryKey: ['campaign-clicks', channelId, campaignId],
    queryFn: async () => {
      const r = await clicksFor(channelId, { campaign: campaignId });
      // Each person once, with their taps.
      const byNum = new Map<string, typeof r.clicks>();
      for (const c of r.clicks) byNum.set(c.n, [...(byNum.get(c.n) ?? []), c]);
      const people = [...byNum.entries()].sort((a, b) => b[1][b[1].length - 1].t - a[1][a[1].length - 1].t).slice(0, 100);
      const names = new Map<string, { name: string; id: string } | null>();
      for (let i = 0; i < people.length; i += 6)
        await Promise.all(
          people.slice(i, i + 6).map(async ([n]) => {
            const l = await findLeadByPhone(n).catch(() => null);
            names.set(n, l ? { name: l.name, id: l.id } : null);
          }),
        );
      const links = new Map<string, number>();
      for (const c of r.clicks) links.set(c.dest, (links.get(c.dest) ?? 0) + 1);
      return { ...r, people: people.map(([n, list]) => ({ n, list, who: names.get(n) ?? null })), total: byNum.size, links: [...links.entries()] };
    },
    staleTime: 30_000,
    refetchInterval: 60_000,
  });
  // Nothing tracked in this campaign: say why, so an empty report isn't a mystery.
  if (!q.isLoading && !q.error && !q.data?.tracked && !q.data?.clicks.length)
    return (
      <Card style={{ gap: 6 }}>
        <Row gap={8}>
          <MousePointerClick size={18} color={colors.textMuted} />
          <Text variant="h3" style={{ flex: 1 }}>
            {t('track.clicksTitle')}
          </Text>
        </Row>
        <Text variant="caption" tone="muted">
          {t('track.noneTracked')}
        </Text>
      </Card>
    );
  const base = delivered || q.data?.tracked || 0;
  return (
    <Card style={{ gap: 10 }}>
      <Row gap={8}>
        <MousePointerClick size={18} color={colors.primary} />
        <Text variant="h3" style={{ flex: 1 }}>
          {t('track.clicksTitle')}
        </Text>
        {q.data ? (
          <Text variant="bodyStrong" style={{ color: colors.primaryText }}>
            {q.data.total}
            {base ? ` · ${Math.round((q.data.total / base) * 100)}%` : ''}
          </Text>
        ) : null}
      </Row>
      {q.isLoading ? <ListSkeleton rows={3} icon={false} /> : null}
      {q.error ? (
        <Text variant="caption" tone="danger">
          {(q.error as Error).message}
        </Text>
      ) : null}
      {q.data?.links.map(([dest, n]) => (
        <Row key={dest} gap={8}>
          <Text variant="caption" tone="muted" style={{ flex: 1 }} numberOfLines={1}>
            {host(dest)}
          </Text>
          <Text variant="caption" style={{ fontWeight: '700' }}>
            {t('track.taps', { count: n })}
          </Text>
        </Row>
      ))}
      {q.data && !q.data.total ? (
        <Text variant="caption" tone="muted">
          {t('track.noClicks')}
        </Text>
      ) : null}
      {q.data?.people.map((p) => (
        <Pressable
          key={p.n}
          disabled={!p.who}
          onPress={() => (p.who ? router.push({ pathname: '/(app)/chat/[id]', params: { id: p.who.id } }) : undefined)}
          style={({ pressed }) => [styles.row, { borderRadius: radius.sm, backgroundColor: pressed ? colors.surfaceAlt : 'transparent', borderColor: colors.border }]}
        >
          <View style={{ flex: 1 }}>
            <Text variant="caption" style={{ fontWeight: '700' }} numberOfLines={1}>
              {p.who?.name || formatPhone(p.n)}
            </Text>
            <Text variant="micro" tone="faint" style={{ letterSpacing: 0 }} numberOfLines={1}>
              {p.who ? `${formatPhone(p.n)} · ` : ''}
              {host(p.list[p.list.length - 1].dest)}
              {p.list.length > 1 ? ` · ${t('track.taps', { count: p.list.length })}` : ''}
            </Text>
          </View>
          <Text variant="micro" tone="faint" style={{ letterSpacing: 0 }}>
            {new Date(p.list[p.list.length - 1].t).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}
          </Text>
        </Pressable>
      ))}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8, paddingHorizontal: 6, borderTopWidth: StyleSheet.hairlineWidth },
});
