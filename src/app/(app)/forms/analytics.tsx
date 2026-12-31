/**
 * Form analytics — submissions at a glance. Built from captured submissions: totals, a 14-day
 * trend, today/this week, and a per-form breakdown. (Meta's sent/opened/completed flow metrics
 * are a possible later addition.)
 */
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Screen, Skeleton, Text } from '@/components/ui';
import { formsEnabled, listSubmissions } from '@/services/forms';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';

const DAY = 86_400_000;
const istDayKey = (ms: number) => { const d = new Date(ms + 5.5 * 3600_000); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`; };
const istLabel = (ms: number) => { const d = new Date(ms + 5.5 * 3600_000); return `${d.getUTCDate()}/${d.getUTCMonth() + 1}`; };

function Stat({ label, value }: { label: string; value: number }) {
  const { colors, radius } = useTheme();
  return (
    <View style={{ flex: 1, minWidth: 120, backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: radius.lg, padding: 16, gap: 4 }}>
      <Text variant="h2" style={{ color: colors.primaryText }}>{value.toLocaleString('en-IN')}</Text>
      <Text variant="caption" tone="muted">{label}</Text>
    </View>
  );
}

export default function FormAnalytics() {
  const { colors, radius } = useTheme();
  const { channelId } = useWhatsAppConfig();
  const q = useQuery({ queryKey: ['forms', 'subs', channelId, 'all'], queryFn: () => listSubmissions(channelId!, 'all'), enabled: !!channelId && formsEnabled(), refetchInterval: 30_000 });
  const [mountNow] = useState(() => Date.now());

  const stats = useMemo(() => {
    const subs = q.data?.submissions ?? [];
    const now = q.dataUpdatedAt || mountNow;
    const todayKey = istDayKey(now);
    const weekAgo = now - 7 * DAY;
    const total = subs.length;
    const today = subs.filter((s) => istDayKey(s.at) === todayKey).length;
    const week = subs.filter((s) => s.at >= weekAgo).length;
    const byForm = new Map<string, { name: string; count: number }>();
    for (const s of subs) { const k = s.formId || '—'; const e = byForm.get(k) || { name: s.formName || 'Unlinked', count: 0 }; e.count++; byForm.set(k, e); }
    const forms = [...byForm.values()].sort((a, b) => b.count - a.count);
    // last 14 days trend
    const days: { key: string; label: string; count: number }[] = [];
    for (let i = 13; i >= 0; i--) { const t = now - i * DAY; days.push({ key: istDayKey(t), label: istLabel(t), count: 0 }); }
    const idx = new Map(days.map((d, i) => [d.key, i]));
    for (const s of subs) { const i = idx.get(istDayKey(s.at)); if (i != null) days[i].count++; }
    const peak = Math.max(1, ...days.map((d) => d.count));
    return { total, today, week, forms, days, peak };
  }, [q.data, q.dataUpdatedAt, mountNow]);

  return (
    <Screen title="Form analytics" subtitle="How your forms are performing" hero back scroll maxWidth={1100} onRefresh={() => q.refetch()}>
      <View style={{ gap: 16, marginTop: 8 }}>
        {q.isLoading ? (
          <View style={{ gap: 12 }}><Skeleton h={90} r={14} /><Skeleton h={220} r={14} /></View>
        ) : (
          <>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
              <Stat label="Total submissions" value={stats.total} />
              <Stat label="This week" value={stats.week} />
              <Stat label="Today" value={stats.today} />
              <Stat label="Forms collecting" value={stats.forms.length} />
            </View>

            {/* 14-day trend */}
            <View style={{ backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: radius.lg, padding: 16, gap: 12 }}>
              <Text variant="bodyStrong">Last 14 days</Text>
              <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 4, height: 140 }}>
                {stats.days.map((d) => (
                  <View key={d.key} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
                    <Text variant="micro" tone="muted">{d.count || ''}</Text>
                    <View style={{ width: '70%', height: Math.max(3, Math.round((110 * d.count) / stats.peak)), borderRadius: 4, backgroundColor: d.count ? colors.primary : colors.surfaceAlt }} />
                    <Text variant="micro" tone="muted" style={{ fontSize: 9 }}>{d.label}</Text>
                  </View>
                ))}
              </View>
              {!stats.total ? <Text variant="caption" tone="muted" center>No submissions yet — they’ll appear here as forms get filled.</Text> : null}
            </View>

            {/* per-form breakdown */}
            {stats.forms.length ? (
              <View style={{ backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: radius.lg, padding: 16, gap: 12 }}>
                <Text variant="bodyStrong">By form</Text>
                {stats.forms.map((f, i) => (
                  <View key={i} style={{ gap: 5 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <Text variant="caption" weight="600" numberOfLines={1} style={{ flex: 1 }}>{f.name}</Text>
                      <Text variant="caption" tone="muted">{f.count}</Text>
                    </View>
                    <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.surfaceAlt, overflow: 'hidden' }}>
                      <View style={{ height: 8, borderRadius: 4, width: `${Math.round((100 * f.count) / (stats.forms[0]?.count || 1))}%`, backgroundColor: colors.primary }} />
                    </View>
                  </View>
                ))}
              </View>
            ) : null}

            <Pressable onPress={() => router.push('/(app)/forms/submissions')}><Text variant="caption" style={{ color: colors.primary }}>See all submissions →</Text></Pressable>
          </>
        )}
      </View>
    </Screen>
  );
}
