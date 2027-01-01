/**
 * WhatsApp Forms — list + entry to the builder. Clients build in-chat forms (Meta Flows)
 * the same way they build templates: pick a starting point or start blank, then design it
 * visually. No JSON, ever. Rows show Live/Draft/Retired and a reversible Active/Inactive state,
 * with multi-select for bulk activate / deactivate / retire.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Archive, BarChart3, CheckCircle2, CheckSquare, ClipboardList, Eye, EyeOff, Inbox, MoreVertical, Pencil, Plus, Sparkles, Square, Trash2, X } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { ChannelSwitcher } from '@/components/channels/ChannelSwitcher';
import { PlanBanner } from '@/components/plan/PlanBanner';
import { EmptyState, Screen, Skeleton, Text } from '@/components/ui';
import { confirmAction } from '@/lib/dialog';
import { toast } from '@/lib/toast';
import { deprecateForm, FORM_PRESETS, formKeys, formsEnabled, listForms, publishForm, removeForm, setFormActive, type FormSummary } from '@/services/forms';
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
// (publish a draft, activate/deactivate a live form, retire, delete a draft). In select mode the
// whole row toggles selection instead of opening.
function FormRow({ form, channelId, selecting, selected, onToggleSelect }: { form: FormSummary; channelId: string; selecting: boolean; selected: boolean; onToggleSelect: () => void }) {
  const { colors, radius } = useTheme();
  const qc = useQueryClient();
  const [menu, setMenu] = useState(false);
  const s = (form.status || '').toUpperCase();
  const inactive = form.active === false;
  const st = inactive ? { label: 'Inactive', color: colors.textFaint } : statusTone(form.status, colors);
  const canToggleActive = s === 'PUBLISHED' || s === 'THROTTLED';
  const card = { backgroundColor: colors.surface, borderColor: selected ? colors.primary : colors.border, borderWidth: selected ? 2 : 1, borderRadius: radius.lg } as const;
  const done = (msg: string) => { qc.invalidateQueries({ queryKey: formKeys.list(channelId) }); toast(msg, { tone: 'success' }); setMenu(false); };
  const fail = (e: unknown) => toast((e as Error)?.message || 'Something went wrong.', { tone: 'danger' });
  const pub = useMutation({ mutationFn: () => publishForm(channelId, form.id), onSuccess: () => done('Form published'), onError: fail });
  const dep = useMutation({ mutationFn: () => deprecateForm(channelId, form.id), onSuccess: () => done('Form retired'), onError: fail });
  const del = useMutation({ mutationFn: () => removeForm(channelId, form.id), onSuccess: () => done('Form deleted'), onError: fail });
  const act = useMutation({ mutationFn: (next: boolean) => setFormActive(channelId, form.id, next), onSuccess: (_d, next) => done(next ? 'Form activated' : 'Form deactivated'), onError: fail });
  const busy = pub.isPending || dep.isPending || del.isPending || act.isPending;

  const doPublish = () => pub.mutate();
  const doDeprecate = async () => { setMenu(false); if (await confirmAction({ title: 'Retire this form?', message: 'Retiring is permanent on WhatsApp — the form can’t be brought back (you’d publish a fresh copy). To pause it reversibly, use Deactivate instead.', confirmText: 'Retire', cancelText: 'Keep', destructive: true })) dep.mutate(); };
  const doDelete = async () => { setMenu(false); if (await confirmAction({ title: 'Delete this draft?', message: 'This removes the form for good.', confirmText: 'Delete', cancelText: 'Keep', destructive: true })) del.mutate(); };
  const doToggleActive = () => { setMenu(false); act.mutate(inactive); }; // inactive→activate(true), active→deactivate(false)

  const actionBtn = (icon: React.ReactNode, label: string, onPress: () => void, danger?: boolean) => (
    <Pressable onPress={onPress} disabled={busy} accessibilityRole="button" style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 9, paddingVertical: 10, paddingHorizontal: 12, borderRadius: radius.md, backgroundColor: pressed ? colors.surfaceAlt : 'transparent', opacity: busy ? 0.5 : 1 }]}>
      {icon}
      <Text variant="caption" weight="600" style={danger ? { color: colors.danger } : undefined}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={[card, { overflow: 'hidden' }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16 }}>
        <Pressable
          onPress={() => (selecting ? onToggleSelect() : router.push(`/(app)/forms/${form.id}`))}
          accessibilityRole="button"
          style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, opacity: inactive && !selecting ? 0.55 : 1 }}
        >
          {selecting ? (
            selected ? <CheckSquare size={22} color={colors.primary} /> : <Square size={22} color={colors.textMuted} />
          ) : (
            <View style={{ width: 40, height: 40, borderRadius: 11, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
              <ClipboardList size={19} color={colors.primary} />
            </View>
          )}
          <View style={{ flex: 1, gap: 3 }}>
            <Text variant="bodyStrong" numberOfLines={1}>{form.name || 'Untitled form'}</Text>
            <Text variant="caption" tone="muted" numberOfLines={1}>{(form.categories?.[0] || 'FORM').replace(/_/g, ' ').toLowerCase()}</Text>
          </View>
        </Pressable>
        {!selecting && form.submissions ? (
          <Pressable onPress={() => router.push(`/(app)/forms/submissions?form=${form.id}`)} accessibilityLabel="View submissions" style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.primarySoft, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 }}>
            <Inbox size={12} color={colors.primaryText} />
            <Text variant="micro" weight="700" style={{ color: colors.primaryText }}>{form.submissions}</Text>
          </Pressable>
        ) : null}
        <View style={{ backgroundColor: st.color, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 }}>
          <Text variant="micro" style={{ color: '#fff', fontWeight: '700' }}>{st.label}</Text>
        </View>
        {!selecting ? (
          <Pressable onPress={() => setMenu((v) => !v)} accessibilityLabel="Form actions" hitSlop={8} style={{ padding: 4 }}>
            <MoreVertical size={18} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </View>
      {menu && !selecting ? (
        <View style={{ borderTopWidth: 1, borderTopColor: colors.border, padding: 6, gap: 2 }}>
          {actionBtn(<Pencil size={15} color={colors.text} />, 'Edit', () => { setMenu(false); router.push(`/(app)/forms/${form.id}`); })}
          {s === 'DRAFT' ? actionBtn(<CheckCircle2 size={15} color={colors.success} />, 'Publish (go live)', doPublish) : null}
          {canToggleActive ? actionBtn(inactive ? <Eye size={15} color={colors.success} /> : <EyeOff size={15} color={colors.text} />, inactive ? 'Activate' : 'Deactivate (pause)', doToggleActive) : null}
          {s === 'PUBLISHED' || s === 'THROTTLED' ? actionBtn(<Archive size={15} color={colors.text} />, 'Retire (permanent)', doDeprecate) : null}
          {form.submissions ? actionBtn(<Inbox size={15} color={colors.text} />, 'View submissions', () => { setMenu(false); router.push(`/(app)/forms/submissions?form=${form.id}`); }) : null}
          {s !== 'PUBLISHED' && s !== 'THROTTLED' ? actionBtn(<Trash2 size={15} color={colors.danger} />, 'Delete', doDelete, true) : null}
        </View>
      ) : null}
    </View>
  );
}

export default function FormsScreen() {
  const { colors, radius } = useTheme();
  const { channelId, channelName } = useWhatsAppConfig();
  const qc = useQueryClient();
  const q = useQuery({
    queryKey: formKeys.list(channelId),
    queryFn: () => listForms(channelId!),
    enabled: !!channelId && formsEnabled(),
    refetchInterval: 30_000,
  });
  const forms: FormSummary[] = q.data ?? [];

  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const toggleSel = (id: string) => setSelected((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const clearSel = () => { setSelected(new Set()); setSelecting(false); };

  const bulk = useMutation({
    mutationFn: async (action: 'activate' | 'deactivate' | 'retire') => {
      const ids = [...selected];
      for (const id of ids) {
        if (action === 'activate') await setFormActive(channelId!, id, true);
        else if (action === 'deactivate') await setFormActive(channelId!, id, false);
        else await deprecateForm(channelId!, id);
      }
      return { action, count: ids.length };
    },
    onSuccess: (r) => { qc.invalidateQueries({ queryKey: formKeys.list(channelId) }); toast(`${r.count} form${r.count === 1 ? '' : 's'} ${r.action === 'retire' ? 'retired' : r.action === 'activate' ? 'activated' : 'deactivated'}`, { tone: 'success' }); clearSel(); },
    onError: (e) => toast((e as Error)?.message || 'Something went wrong.', { tone: 'danger' }),
  });
  const runBulk = async (action: 'activate' | 'deactivate' | 'retire') => {
    if (!selected.size) return;
    if (action === 'retire' && !(await confirmAction({ title: `Retire ${selected.size} form${selected.size === 1 ? '' : 's'}?`, message: 'Retiring is permanent on WhatsApp. To pause reversibly, use Deactivate instead.', confirmText: 'Retire', cancelText: 'Keep', destructive: true }))) return;
    bulk.mutate(action);
  };

  const card = { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: radius.lg, padding: 16 } as const;
  const toolBtn = (icon: React.ReactNode, label: string, onPress: () => void, minWidth = 150) => (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [{ flex: 1, minWidth, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: pressed ? colors.surfaceAlt : colors.surface, borderRadius: radius.lg, paddingVertical: 12 }]}>
      {icon}<Text variant="bodyStrong">{label}</Text>
    </Pressable>
  );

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
            {!selecting ? (
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                <Pressable onPress={() => router.push('/(app)/forms/ai')} accessibilityRole="button" style={({ pressed }) => [{ flex: 1, minWidth: 160, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.primary, backgroundColor: pressed ? colors.primarySoft : colors.surface, borderRadius: radius.lg, paddingVertical: 12 }]}>
                  <Sparkles size={17} color={colors.primary} />
                  <Text variant="bodyStrong" style={{ color: colors.primaryText }}>Build with AI</Text>
                </Pressable>
                {toolBtn(<Inbox size={17} color={colors.text} />, 'Submissions', () => router.push('/(app)/forms/submissions'))}
                {toolBtn(<BarChart3 size={17} color={colors.text} />, 'Analytics', () => router.push('/(app)/forms/analytics'))}
                {toolBtn(<CheckSquare size={17} color={colors.text} />, 'Select', () => setSelecting(true), 120)}
              </View>
            ) : (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap', backgroundColor: colors.primarySoft, borderRadius: radius.lg, padding: 10 }}>
                <Text variant="caption" weight="700" style={{ color: colors.primaryText, marginStart: 4 }}>{selected.size} selected</Text>
                <View style={{ flex: 1 }} />
                <Pressable onPress={() => runBulk('activate')} disabled={!selected.size || bulk.isPending} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: radius.md, paddingVertical: 8, paddingHorizontal: 12, backgroundColor: pressed ? colors.surfaceAlt : colors.surface, borderWidth: 1, borderColor: colors.border, opacity: !selected.size || bulk.isPending ? 0.5 : 1 }]}>
                  <Eye size={15} color={colors.success} /><Text variant="caption" weight="700">Activate</Text>
                </Pressable>
                <Pressable onPress={() => runBulk('deactivate')} disabled={!selected.size || bulk.isPending} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: radius.md, paddingVertical: 8, paddingHorizontal: 12, backgroundColor: pressed ? colors.surfaceAlt : colors.surface, borderWidth: 1, borderColor: colors.border, opacity: !selected.size || bulk.isPending ? 0.5 : 1 }]}>
                  <EyeOff size={15} color={colors.text} /><Text variant="caption" weight="700">Deactivate</Text>
                </Pressable>
                <Pressable onPress={() => runBulk('retire')} disabled={!selected.size || bulk.isPending} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: radius.md, paddingVertical: 8, paddingHorizontal: 12, backgroundColor: pressed ? colors.surfaceAlt : colors.surface, borderWidth: 1, borderColor: colors.border, opacity: !selected.size || bulk.isPending ? 0.5 : 1 }]}>
                  <Archive size={15} color={colors.text} /><Text variant="caption" weight="700">Retire</Text>
                </Pressable>
                <Pressable onPress={clearSel} accessibilityLabel="Cancel selection" hitSlop={8} style={{ padding: 6 }}>
                  <X size={18} color={colors.textMuted} />
                </Pressable>
              </View>
            )}
            <Text variant="micro" tone="muted" style={{ marginStart: 2 }}>“Live” means the form is published and accepted by WhatsApp — customers can open it. Deactivate pauses it reversibly; Retire is permanent.</Text>
            {forms.map((f) => <FormRow key={f.id} form={f} channelId={channelId!} selecting={selecting} selected={selected.has(f.id)} onToggleSelect={() => toggleSel(f.id)} />)}
          </View>
        )}

        {q.isError && channelId ? (
          <Text tone="danger" variant="caption">{(q.error as Error)?.message || 'Could not load your forms.'}</Text>
        ) : null}
      </View>
    </Screen>
  );
}
