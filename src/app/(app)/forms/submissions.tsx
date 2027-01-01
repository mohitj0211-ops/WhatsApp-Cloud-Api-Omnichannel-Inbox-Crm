/**
 * Form submissions module. Landing shows one card per form (plus an "All submissions" card);
 * tapping a card drills into that form's replies — searchable, openable, exportable to CSV.
 * Every reply (nfm_reply) is captured by the engine and also written to the contact's CRM.
 */
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { BarChart3, ChevronLeft, ChevronRight, ClipboardList, Download, Eye, Inbox, Layers } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';

import { Input, Screen, Skeleton, Text } from '@/components/ui';
import { SubmissionDetailModal } from '@/components/forms/SubmissionDetailModal';
import { formKeys, formsEnabled, listForms, listSubmissions, type FormSubmission, type FormSummary } from '@/services/forms';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';

const fmtDate = (ms: number) => { try { return new Date(ms).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };
const fmtPhone = (n: string) => (n ? `+${n}` : '—');

export default function SubmissionsScreen() {
  const { colors, radius } = useTheme();
  const { channelId } = useWhatsAppConfig();
  const params = useLocalSearchParams<{ form?: string }>();
  // null = show the forms grid; otherwise a form id, or 'all' for every form's submissions
  const [selected, setSelected] = useState<string | null>(params.form ? String(params.form) : null);
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [detail, setDetail] = useState<FormSubmission | null>(null);

  const formsQ = useQuery({ queryKey: formKeys.list(channelId), queryFn: () => listForms(channelId!), enabled: !!channelId && formsEnabled() });
  const subsQ = useQuery({ queryKey: ['forms', 'subs', channelId, selected], queryFn: () => listSubmissions(channelId!, selected ?? 'all'), enabled: !!channelId && formsEnabled() && selected !== null, refetchInterval: 20_000 });

  const forms = formsQ.data ?? [];
  const totalSubs = forms.reduce((a, f) => a + (f.submissions || 0), 0);
  const resp = subsQ.data;
  const fieldCols = resp?.fields?.map((f) => f.label) ?? [];
  const isAll = selected === 'all';
  const selectedForm = forms.find((f) => f.id === selected);
  const headerName = isAll ? 'All submissions' : (selectedForm?.name || resp?.name || 'Submissions');

  const filtered = useMemo(() => {
    const all = resp?.submissions ?? [];
    const t = q.trim().toLowerCase();
    if (!t) return all;
    return all.filter((s) => `${s.from} ${s.formName} ${Object.entries(s.answers).map(([k, v]) => `${k} ${v}`).join(' ')}`.toLowerCase().includes(t));
  }, [resp, q]);

  const exportCsv = () => {
    if (!filtered.length) return;
    const cols = isAll ? ['Date', 'Form', 'From', 'Answers'] : ['Date', 'From', ...fieldCols];
    const rows = filtered.map((s) => isAll
      ? [fmtDate(s.at), s.formName || '—', fmtPhone(s.from), Object.entries(s.answers).map(([k, v]) => `${k}: ${v}`).join(' | ')]
      : [fmtDate(s.at), fmtPhone(s.from), ...fieldCols.map((c) => s.answers[c] ?? '')]);
    const esc = (v: string) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = [cols.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `${(headerName).replace(/[^\w]+/g, '_')}_submissions.csv`;
      a.click(); URL.revokeObjectURL(url);
    }
  };

  const colW = 150;
  const drill = (id: string) => { setSelected(id); setQ(''); setOpen(null); };
  const backToGrid = () => { setSelected(null); setQ(''); setOpen(null); };

  // ---- Landing: a card per form + an "All submissions" card ----
  const renderCard = ({ key, title, count, subtitle, icon, onPress, accent }: { key?: string; title: string; count: number; subtitle: string; icon: React.ReactNode; onPress: () => void; accent?: boolean }) => (
    <Pressable key={key} onPress={onPress} accessibilityRole="button" style={({ pressed }) => [{
      flexGrow: 1, flexBasis: 280, minWidth: 240, backgroundColor: pressed ? colors.surfaceAlt : colors.surface,
      borderColor: accent ? colors.primary : colors.border, borderWidth: 1, borderRadius: radius.lg, padding: 16,
      flexDirection: 'row', alignItems: 'center', gap: 14,
    }]}>
      <View style={{ width: 46, height: 46, borderRadius: 13, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>{icon}</View>
      <View style={{ flex: 1, gap: 3 }}>
        <Text variant="bodyStrong" numberOfLines={1}>{title}</Text>
        <Text variant="caption" tone="muted" numberOfLines={1}>{subtitle}</Text>
      </View>
      <View style={{ alignItems: 'flex-end', gap: 2 }}>
        <Text variant="h2" style={{ color: count ? colors.primaryText : colors.textMuted }}>{count}</Text>
        <Text variant="micro" tone="muted">{count === 1 ? 'reply' : 'replies'}</Text>
      </View>
      <ChevronRight size={18} color={colors.textMuted} />
    </Pressable>
  );

  return (
    <Screen title="Form submissions" subtitle="Every reply your forms collected" hero back scroll maxWidth={1200} onRefresh={() => (selected === null ? formsQ.refetch() : subsQ.refetch())}>
      <View style={{ gap: 14, marginTop: 8 }}>
        {selected === null ? (
          // ================= FORMS GRID =================
          formsQ.isLoading ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}><Skeleton h={80} r={14} /><Skeleton h={80} r={14} /></View>
          ) : !forms.length ? (
            <View style={{ alignItems: 'center', gap: 10, paddingVertical: 40 }}>
              <View style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}><Inbox size={24} color={colors.textMuted} /></View>
              <Text variant="bodyStrong">No forms yet</Text>
              <Text tone="muted" center style={{ maxWidth: 420 }}>Build a form first — replies will show up here, grouped by form.</Text>
              <Pressable onPress={() => router.push('/(app)/forms')} style={{ marginTop: 4 }}><Text variant="caption" weight="700" style={{ color: colors.primary }}>Go to Forms →</Text></Pressable>
            </View>
          ) : (
            <View style={{ gap: 12 }}>
              {renderCard({ title: 'All submissions', subtitle: 'Every form together', count: totalSubs, accent: true, icon: <Layers size={22} color={colors.primary} />, onPress: () => drill('all') })}
              <Text variant="micro" tone="muted" weight="700" style={{ letterSpacing: 0.6, marginTop: 2 }}>BY FORM</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
                {forms.map((f: FormSummary) => renderCard({ key: f.id, title: f.name || 'Untitled form', subtitle: (f.categories?.[0] || 'FORM').replace(/_/g, ' ').toLowerCase(), count: f.submissions || 0, icon: <ClipboardList size={22} color={colors.primary} />, onPress: () => drill(f.id) }))}
              </View>
            </View>
          )
        ) : (
          // ================= ONE FORM'S SUBMISSIONS =================
          <View style={{ gap: 14 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Pressable onPress={backToGrid} accessibilityLabel="Back to forms" style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 6, paddingHorizontal: 10, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: pressed ? colors.surfaceAlt : colors.surface }]}>
                <ChevronLeft size={16} color={colors.text} /><Text variant="caption" weight="700">All forms</Text>
              </Pressable>
              <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>{headerName}</Text>
            </View>

            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <View style={{ flex: 1, minWidth: 180 }}><Input value={q} onChangeText={setQ} placeholder="Search submissions…" /></View>
              <Text variant="caption" tone="muted">{resp?.total ?? 0} total</Text>
              <Pressable onPress={() => router.push('/(app)/forms/analytics')} accessibilityRole="button" style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 7, borderWidth: 1, borderColor: colors.border, backgroundColor: pressed ? colors.surfaceAlt : colors.surface, borderRadius: radius.md, paddingVertical: 9, paddingHorizontal: 14 }]}>
                <BarChart3 size={16} color={colors.primary} /><Text variant="caption" weight="700">Analytics</Text>
              </Pressable>
              <Pressable onPress={exportCsv} disabled={!filtered.length} accessibilityRole="button" style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 7, borderWidth: 1, borderColor: colors.border, backgroundColor: pressed ? colors.surfaceAlt : colors.surface, borderRadius: radius.md, paddingVertical: 9, paddingHorizontal: 14, opacity: filtered.length ? 1 : 0.4 }]}>
                <Download size={16} color={colors.primary} /><Text variant="caption" weight="700">Export CSV</Text>
              </Pressable>
            </View>

            {subsQ.isLoading ? (
              <View style={{ gap: 8 }}><Skeleton h={44} r={10} /><Skeleton h={44} r={10} /><Skeleton h={44} r={10} /></View>
            ) : !filtered.length ? (
              <View style={{ alignItems: 'center', gap: 10, paddingVertical: 40 }}>
                <View style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}><Inbox size={24} color={colors.textMuted} /></View>
                <Text variant="bodyStrong">{q ? 'No matches' : 'No submissions yet'}</Text>
                <Text tone="muted" center style={{ maxWidth: 420 }}>{q ? 'Try a different search.' : 'When someone fills this form on WhatsApp, their answers show up here and in their CRM record.'}</Text>
              </View>
            ) : isAll || !fieldCols.length ? (
              <View style={{ gap: 10 }}>
                {filtered.map((s) => {
                  const expanded = open === s.id;
                  return (
                    <Pressable key={s.id} onPress={() => setOpen(expanded ? null : s.id)} style={{ backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: radius.lg, padding: 14, gap: 8 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>{fmtPhone(s.from)}</Text>
                        {isAll && s.formName ? <View style={{ backgroundColor: colors.primarySoft, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 2 }}><Text variant="micro" weight="700" style={{ color: colors.primaryText }}>{s.formName}</Text></View> : null}
                        <Text variant="micro" tone="muted">{fmtDate(s.at)}</Text>
                      </View>
                      {Object.entries(s.answers).slice(0, expanded ? 100 : 3).map(([k, v]) => (
                        <View key={k} style={{ flexDirection: 'row', gap: 8 }}>
                          <Text variant="caption" tone="muted" style={{ width: 130 }} numberOfLines={1}>{k}</Text>
                          <Text variant="caption" style={{ flex: 1 }}>{v}</Text>
                        </View>
                      ))}
                      {!expanded && Object.keys(s.answers).length > 3 ? <Text variant="micro" style={{ color: colors.primary }}>+{Object.keys(s.answers).length - 3} more — tap to expand</Text> : null}
                      <Pressable onPress={() => setDetail(s)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginTop: 2 }}>
                        <Eye size={14} color={colors.primary} /><Text variant="micro" weight="700" style={{ color: colors.primary }}>View submitted form</Text>
                      </Pressable>
                    </Pressable>
                  );
                })}
              </View>
            ) : (
              <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, overflow: 'hidden' }}>
                <ScrollView horizontal showsHorizontalScrollIndicator>
                  <View>
                    <View style={{ flexDirection: 'row', backgroundColor: colors.surfaceAlt, borderBottomWidth: 1, borderColor: colors.border }}>
                      <View style={{ width: 56, padding: 10 }} />
                      <View style={{ width: 130, padding: 10 }}><Text variant="micro" weight="700" tone="muted">DATE</Text></View>
                      <View style={{ width: 130, padding: 10 }}><Text variant="micro" weight="700" tone="muted">FROM</Text></View>
                      {fieldCols.map((c) => <View key={c} style={{ width: colW, padding: 10 }}><Text variant="micro" weight="700" tone="muted" numberOfLines={1}>{c.toUpperCase()}</Text></View>)}
                    </View>
                    {filtered.map((s, i) => (
                      <View key={s.id} style={{ flexDirection: 'row', backgroundColor: i % 2 ? colors.surface : colors.surfaceAlt + '55', borderBottomWidth: i === filtered.length - 1 ? 0 : 1, borderColor: colors.border }}>
                        <Pressable onPress={() => setDetail(s)} style={{ width: 56, padding: 10, alignItems: 'center', justifyContent: 'center' }}><Eye size={16} color={colors.primary} /></Pressable>
                        <View style={{ width: 130, padding: 10 }}><Text variant="caption" tone="muted">{fmtDate(s.at)}</Text></View>
                        <View style={{ width: 130, padding: 10 }}><Text variant="caption">{fmtPhone(s.from)}</Text></View>
                        {fieldCols.map((c) => <View key={c} style={{ width: colW, padding: 10 }}><Text variant="caption" numberOfLines={2}>{s.answers[c] ?? '—'}</Text></View>)}
                      </View>
                    ))}
                  </View>
                </ScrollView>
              </View>
            )}

            {!isAll && selectedForm ? (
              <Pressable onPress={() => router.push(`/(app)/forms/${selected}`)}><Text variant="caption" style={{ color: colors.primary }}>Open “{headerName}” in the builder →</Text></Pressable>
            ) : null}
          </View>
        )}
      </View>

      <SubmissionDetailModal submission={detail} onClose={() => setDetail(null)} />
    </Screen>
  );
}
