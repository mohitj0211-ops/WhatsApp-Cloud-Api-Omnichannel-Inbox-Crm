/**
 * WhatsApp Forms — list + entry to the builder. Clients build in-chat forms (Meta Flows)
 * the same way they build templates: pick a starting point or start blank, then design it
 * visually. No JSON, ever.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Archive, BarChart3, CheckCircle2, ClipboardList, Inbox, MoreVertical, Pencil, Plus, Sparkles, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { ChannelSwitcher } from '@/components/channels/ChannelSwitcher';
import { PlanBanner } from '@/components/plan/PlanBanner';
import { EmptyState, Screen, Skeleton, Text } from '@/components/ui';
import { confirmAction } from '@/lib/dialog';
import { toast } from '@/lib/toast';
import { deprecateForm, FORM_PRESETS, formKeys, formsEnabled, listForms, publishForm, removeForm, type FormSummary } from '@/services/forms';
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

// One form in the list: opens the builder on tap, with a ⋯ menu for lifecycle actions
// (publish a draft, retire a live form, delete a draft) so the client needn't open each one.
function FormRow({ form, channelId }: { form: FormSummary; channelId: string }) {
  const { colors, radius } = useTheme();
  const qc = useQueryClient();
  const [menu, setMenu] = useState(false);
  const st = statusTone(form.status, colors);
  const s = (form.status || '').toUpperCase();
  const card = { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: radius.lg } as const;
  const done = (msg: string) => { qc.invalidateQueries({ queryKey: formKeys.list(channelId) }); toast(msg, { tone: 'success' }); setMenu(false); };
  const fail = (e: unknown) => toast((e as Error)?.message || 'Something went wrong.', { tone: 'danger' });
  const pub = useMutation({ mutationFn: () => publishForm(channelId, form.id), onSuccess: () => done('Form published'), onError: fail });
  const dep = useMutation({ mutationFn: () => deprecateForm(channelId, form.id), onSuccess: () => done('Form retired'), onError: fail });
  const del = useMutation({ mutationFn: () => removeForm(channelId, form.id), onSuccess: () => done('Form deleted'), onError: fail });
  const busy = pub.isPending || dep.isPending || del.isPending;

  const doPublish = () => pub.mutate();
  const doDeprecate = async () => { setMenu(false); if (await confirmAction({ title: 'Retire this form?', message: 'Customers will no longer be able to open it. This cannot be undone.', confirmText: 'Retire', cancelText: 'Keep', destructive: true })) dep.mutate(); };
  const doDelete = async () => { setMenu(false); if (await confirmAction({ title: 'Delete this draft?', message: 'This removes the form for good.', confirmText: 'Delete', cancelText: 'Keep', destructive: true })) del.mutate(); };

  const actionBtn = (icon: React.ReactNode, label: string, onPress: () => void, danger?: boolean) => (
    <Pressable onPress={onPress} disabled={busy} accessibilityRole="button" style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 9, paddingVertical: 10, paddingHorizontal: 12, borderRadius: radius.md, backgroundColor: pressed ? colors.surfaceAlt : 'transparent', opacity: busy ? 0.5 : 1 }]}>
      {icon}
      <Text variant="caption" weight="600" style={danger ? { color: colors.danger } : undefined}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={[card, { overflow: 'hidden' }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 }}>
        <Pressable onPress={() => router.push(`/(app)/forms/${form.id}`)} accessibilityRole="button" style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ width: 40, height: 40, borderRadius: 11, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
            <ClipboardList size={19} color={colors.primary} />
          </View>
          <View style={{ flex: 1, gap: 3 }}>
            <Text variant="bodyStrong" numberOfLines={1}>{form.name || 'Untitled form'}</Text>
            <Text variant="caption" tone="muted" numberOfLines={1}>{(form.categories?.[0] || 'FORM').replace(/_/g, ' ').toLowerCase()}</Text>
          </View>
        </Pressable>
        {form.submissions ? (
          <Pressable onPress={() => router.push(`/(app)/forms/submissions?form=${form.id}`)} accessibilityLabel="View submissions" style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.primarySoft, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 }}>
            <Inbox size={12} color={colors.primaryText} />
            <Text variant="micro" weight="700" style={{ color: colors.primaryText }}>{form.submissions}</Text>
          </Pressable>
        ) : null}
        <View style={{ backgroundColor: st.color, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 }}>
          <Text variant="micro" style={{ color: '#fff', fontWeight: '700' }}>{st.label}</Text>
        </View>
        <Pressable onPress={() => setMenu((v) => !v)} accessibilityLabel="Form actions" hitSlop={8} style={{ padding: 4 }}>
          <MoreVertical size={18} color={colors.textMuted} />
        </Pressable>
      </View>
      {menu ? (
        <View style={{ borderTopWidth: 1, borderTopColor: colors.border, padding: 6, gap: 2 }}>
          {actionBtn(<Pencil size={15} color={colors.text} />, 'Edit', () => { setMenu(false); router.push(`/(app)/forms/${form.id}`); })}
          {s === 'DRAFT' ? actionBtn(<CheckCircle2 size={15} color={colors.success} />, 'Publish (go live)', doPublish) : null}
          {s === 'PUBLISHED' ? actionBtn(<Archive size={15} color={colors.text} />, 'Retire', doDeprecate) : null}
          {form.submissions ? actionBtn(<Inbox size={15} color={colors.text} />, 'View submissions', () => { setMenu(false); router.push(`/(app)/forms/submissions?form=${form.id}`); }) : null}
          {s !== 'PUBLISHED' ? actionBtn(<Trash2 size={15} color={colors.danger} />, 'Delete', doDelete, true) : null}
        </View>
      ) : null}
    </View>
  );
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
            {forms.map((f) => <FormRow key={f.id} form={f} channelId={channelId!} />)}
          </View>
        )}

        {q.isError && channelId ? (
          <Text tone="danger" variant="caption">{(q.error as Error)?.message || 'Could not load your forms.'}</Text>
        ) : null}
      </View>
    </Screen>
  );
}
