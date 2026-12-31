/**
 * WhatsApp Forms — list + entry to the builder. Clients build in-chat forms (Meta Flows)
 * the same way they build templates: pick a starting point or start blank, then design it
 * visually. No JSON, ever.
 */
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { BarChart3, ClipboardList, Inbox, Plus, Sparkles } from 'lucide-react-native';
import { Pressable, View } from 'react-native';

import { ChannelSwitcher } from '@/components/channels/ChannelSwitcher';
import { PlanBanner } from '@/components/plan/PlanBanner';
import { EmptyState, Screen, Skeleton, Text } from '@/components/ui';
import { FORM_PRESETS, formKeys, formsEnabled, listForms, type FormSummary } from '@/services/forms';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';

function statusTone(status: string, colors: ReturnType<typeof useTheme>['colors']) {
  const s = (status || '').toUpperCase();
  if (s === 'PUBLISHED') return { label: 'Live', color: colors.success };
  if (s === 'DRAFT') return { label: 'Draft', color: colors.warning };
  if (s === 'DEPRECATED') return { label: 'Retired', color: colors.textFaint };
  if (s === 'BLOCKED' || s === 'THROTTLED') return { label: s === 'BLOCKED' ? 'Blocked' : 'Throttled', color: colors.danger };
  return { label: status || '—', color: colors.textMuted };
}

export default function FormsScreen() {
  const { colors, radius } = useTheme();
  const { channelId, channelName } = useWhatsAppConfig();
  const q = useQuery({
    queryKey: formKeys.list(channelId),
    queryFn: () => listForms(channelId!),
    enabled: !!channelId && formsEnabled(),
    refetchInterval: 30_000,
  });
  const forms: FormSummary[] = q.data ?? [];

  const card = { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: radius.lg, padding: 16 } as const;

  return (
    <Screen
      title="Forms"
      subtitle={channelName ? `In-chat forms on ${channelName}` : 'In-chat WhatsApp forms'}
      hero
      back={false}
      scroll
      maxWidth={1100}
      onRefresh={() => q.refetch()}
      action={channelId ? { label: '✨ New form', onPress: () => router.push('/(app)/forms/new') } : undefined}
    >
      <View style={{ gap: 14, marginTop: 8 }}>
        <PlanBanner channelId={channelId} />
        <ChannelSwitcher />

        {!channelId ? (
          <EmptyState
            icon={<ClipboardList />}
            title="Connect your WhatsApp number first"
            body="Forms open right inside the WhatsApp chat so customers can fill them in a few taps. Connect your number, then build your first form here."
            action="Connect my number"
            onAction={() => router.push('/(app)/channels')}
          />
        ) : q.isLoading ? (
          <View style={{ gap: 10 }}>
            <Skeleton h={64} r={14} />
            <Skeleton h={64} r={14} />
          </View>
        ) : !forms.length ? (
          <View style={[card, { alignItems: 'center', gap: 12, paddingVertical: 28 }]}>
            <View style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
              <Sparkles size={24} color={colors.primaryText} />
            </View>
            <Text variant="h2" center>Make your first form</Text>
            <Text tone="muted" center style={{ maxWidth: 460 }}>
              Build a form customers fill right inside WhatsApp — name, phone, a dropdown, a date, whatever you need. Start from a ready-made one or build your own.
            </Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center', marginTop: 4 }}>
              {FORM_PRESETS.map((p) => (
                <Pressable
                  key={p.id}
                  onPress={() => router.push({ pathname: '/(app)/forms/new', params: { preset: p.id } })}
                  accessibilityRole="button"
                  style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: colors.border, backgroundColor: pressed ? colors.surfaceAlt : colors.surface, borderRadius: 999, paddingVertical: 8, paddingHorizontal: 12 }]}
                >
                  <Text>{p.emoji}</Text>
                  <Text variant="caption" weight="700">{p.label}</Text>
                </Pressable>
              ))}
            </View>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 4, flexWrap: 'wrap', justifyContent: 'center' }}>
              <Pressable onPress={() => router.push('/(app)/forms/ai')} accessibilityRole="button" style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: pressed ? colors.primaryStrong : colors.primary, borderRadius: radius.md, paddingVertical: 11, paddingHorizontal: 18 }]}>
                <Sparkles size={18} color={colors.onPrimary} />
                <Text variant="bodyStrong" style={{ color: colors.onPrimary }}>Build with AI</Text>
              </Pressable>
              <Pressable onPress={() => router.push('/(app)/forms/new')} accessibilityRole="button" style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: pressed ? colors.surfaceAlt : colors.surface, borderRadius: radius.md, paddingVertical: 11, paddingHorizontal: 18 }]}>
                <Plus size={18} color={colors.primary} />
                <Text variant="bodyStrong">Build my own</Text>
              </Pressable>
            </View>
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
              <Pressable onPress={() => router.push('/(app)/forms/ai')} accessibilityRole="button" style={({ pressed }) => [{ flex: 1, minWidth: 180, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.primary, backgroundColor: pressed ? colors.primarySoft : colors.surface, borderRadius: radius.lg, paddingVertical: 12 }]}>
                <Sparkles size={17} color={colors.primary} />
                <Text variant="bodyStrong" style={{ color: colors.primaryText }}>Build with AI</Text>
              </Pressable>
              <Pressable onPress={() => router.push('/(app)/forms/submissions')} accessibilityRole="button" style={({ pressed }) => [{ flex: 1, minWidth: 150, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: pressed ? colors.surfaceAlt : colors.surface, borderRadius: radius.lg, paddingVertical: 12 }]}>
                <Inbox size={17} color={colors.text} />
                <Text variant="bodyStrong">Submissions</Text>
              </Pressable>
              <Pressable onPress={() => router.push('/(app)/forms/analytics')} accessibilityRole="button" style={({ pressed }) => [{ flex: 1, minWidth: 150, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: pressed ? colors.surfaceAlt : colors.surface, borderRadius: radius.lg, paddingVertical: 12 }]}>
                <BarChart3 size={17} color={colors.text} />
                <Text variant="bodyStrong">Analytics</Text>
              </Pressable>
            </View>
            {forms.map((f) => {
              const st = statusTone(f.status, colors);
              return (
                <Pressable
                  key={f.id}
                  onPress={() => router.push(`/(app)/forms/${f.id}`)}
                  accessibilityRole="button"
                  style={({ pressed }) => [card, { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: pressed ? colors.surfaceAlt : colors.surface }]}
                >
                  <View style={{ width: 40, height: 40, borderRadius: 11, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
                    <ClipboardList size={19} color={colors.primary} />
                  </View>
                  <View style={{ flex: 1, gap: 3 }}>
                    <Text variant="bodyStrong" numberOfLines={1}>{f.name || 'Untitled form'}</Text>
                    <Text variant="caption" tone="muted" numberOfLines={1}>
                      {(f.categories?.[0] || 'FORM').replace(/_/g, ' ').toLowerCase()}
                    </Text>
                  </View>
                  {f.submissions ? (
                    <Pressable onPress={() => router.push(`/(app)/forms/submissions?form=${f.id}`)} accessibilityLabel="View submissions" style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.primarySoft, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 }}>
                      <Inbox size={12} color={colors.primaryText} />
                      <Text variant="micro" weight="700" style={{ color: colors.primaryText }}>{f.submissions}</Text>
                    </Pressable>
                  ) : null}
                  <View style={{ backgroundColor: st.color, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 }}>
                    <Text variant="micro" style={{ color: '#fff', fontWeight: '700' }}>{st.label}</Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        )}

        {q.isError && channelId ? (
          <Text tone="danger" variant="caption">{(q.error as Error)?.message || 'Could not load your forms.'}</Text>
        ) : null}
      </View>
    </Screen>
  );
}
