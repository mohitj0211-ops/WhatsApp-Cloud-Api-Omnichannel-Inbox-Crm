/**
 * Form submissions module. Every WhatsApp form reply (nfm_reply) the engine captured is shown
 * here, grouped by form, in a clean table you can search, open, and export to CSV. Answers are
 * also written into each contact's CRM automatically (handled on the engine).
 */
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { BarChart3, Download, Eye, FileText, Image as ImageIcon, Inbox, X } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, View } from 'react-native';

import { Input, Screen, Skeleton, Text } from '@/components/ui';
import { formKeys, formsEnabled, listForms, listSubmissions, type FormSubmission } from '@/services/forms';
import { canExport, saveSubmissionImage, saveSubmissionPdf } from '@/lib/submissionExport';
import { toast } from '@/lib/toast';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';

const fmtDate = (ms: number) => { try { return new Date(ms).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };
const fmtPhone = (n: string) => (n ? `+${n}` : '—');

export default function SubmissionsScreen() {
  const { colors, radius } = useTheme();
  const { channelId } = useWhatsAppConfig();
  const params = useLocalSearchParams<{ form?: string }>();
  const [formId, setFormId] = useState<string>(params.form ? String(params.form) : 'all');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  const [detail, setDetail] = useState<FormSubmission | null>(null);
  const [busy, setBusy] = useState<'' | 'img' | 'pdf'>('');

  const runExport = async (kind: 'img' | 'pdf') => {
    if (!detail) return;
    setBusy(kind);
    try { await (kind === 'img' ? saveSubmissionImage(detail) : saveSubmissionPdf(detail)); }
    catch (e) { toast((e as Error).message || "Couldn't generate the file", { tone: 'danger' }); }
    finally { setBusy(''); }
  };

  const formsQ = useQuery({ queryKey: formKeys.list(channelId), queryFn: () => listForms(channelId!), enabled: !!channelId && formsEnabled() });
  const subsQ = useQuery({ queryKey: ['forms', 'subs', channelId, formId], queryFn: () => listSubmissions(channelId!, formId), enabled: !!channelId && formsEnabled(), refetchInterval: 20_000 });

  const forms = formsQ.data ?? [];
  const resp = subsQ.data;
  const fieldCols = resp?.fields?.map((f) => f.label) ?? [];
  const isAll = formId === 'all';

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
      a.href = url; a.download = `${(resp?.name || (isAll ? 'all-forms' : 'submissions')).replace(/[^\w]+/g, '_')}_submissions.csv`;
      a.click(); URL.revokeObjectURL(url);
    }
  };

  const colW = 150;
  const chip = (active: boolean) => ({ borderWidth: 1, borderColor: active ? colors.primary : colors.border, backgroundColor: active ? colors.primary : colors.surface, borderRadius: 999, paddingVertical: 7, paddingHorizontal: 13, flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6 });

  return (
    <Screen title="Form submissions" subtitle="Every reply your forms collected" hero back scroll maxWidth={1200} onRefresh={() => subsQ.refetch()}>
      <View style={{ gap: 14, marginTop: 8 }}>
        {/* form selector */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 2 }}>
          <Pressable onPress={() => { setFormId('all'); setOpen(null); }} style={chip(isAll)}>
            <Text variant="caption" weight="700" style={{ color: isAll ? colors.onPrimary : colors.text }}>All forms</Text>
          </Pressable>
          {forms.map((f) => {
            const active = formId === f.id;
            return (
              <Pressable key={f.id} onPress={() => { setFormId(f.id); setOpen(null); }} style={chip(active)}>
                <Text variant="caption" weight="700" style={{ color: active ? colors.onPrimary : colors.text }} numberOfLines={1}>{f.name || 'Untitled'}</Text>
                {f.submissions ? <View style={{ backgroundColor: active ? '#ffffff33' : colors.primarySoft, borderRadius: 999, paddingHorizontal: 6, minWidth: 18, alignItems: 'center' }}><Text variant="micro" weight="700" style={{ color: active ? '#fff' : colors.primaryText }}>{f.submissions}</Text></View> : null}
              </Pressable>
            );
          })}
        </ScrollView>

        {/* toolbar */}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <View style={{ flex: 1, minWidth: 180 }}>
            <Input value={q} onChangeText={setQ} placeholder="Search submissions…" />
          </View>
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
            <Text tone="muted" center style={{ maxWidth: 420 }}>{q ? 'Try a different search.' : 'When someone fills one of your forms on WhatsApp, their answers show up here and in their CRM record.'}</Text>
          </View>
        ) : isAll || !fieldCols.length ? (
          // All-forms (or a form with no known columns): submission cards
          <View style={{ gap: 10 }}>
            {filtered.map((s) => {
              const expanded = open === s.id;
              return (
                <Pressable key={s.id} onPress={() => setOpen(expanded ? null : s.id)} style={{ backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: radius.lg, padding: 14, gap: 8 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>{fmtPhone(s.from)}</Text>
                    {s.formName ? <View style={{ backgroundColor: colors.primarySoft, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 2 }}><Text variant="micro" weight="700" style={{ color: colors.primaryText }}>{s.formName}</Text></View> : null}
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
          // One form with known columns: a proper table
          <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, overflow: 'hidden' }}>
            <ScrollView horizontal showsHorizontalScrollIndicator>
              <View>
                {/* header */}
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

        {resp && !isAll && resp.name ? (
          <Pressable onPress={() => router.push(`/(app)/forms/${formId}`)}><Text variant="caption" style={{ color: colors.primary }}>Open “{resp.name}” in the builder →</Text></Pressable>
        ) : null}
      </View>

      <Modal visible={!!detail} transparent animationType="fade" onRequestClose={() => setDetail(null)}>
        <Pressable onPress={() => setDetail(null)} style={{ flex: 1, backgroundColor: '#00000088', alignItems: 'center', justifyContent: 'center', padding: 18 }}>
          <Pressable onPress={(e) => e.stopPropagation?.()} style={{ width: '100%', maxWidth: 560, maxHeight: '90%', backgroundColor: colors.surface, borderRadius: radius.xl, overflow: 'hidden' }}>
            {detail ? (
              <>
                <View style={{ backgroundColor: colors.primary, padding: 18, flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
                  <View style={{ flex: 1 }}>
                    <Text variant="bodyStrong" style={{ color: '#fff' }}>{detail.formName || 'Form submission'}</Text>
                    <Text variant="micro" style={{ color: '#ffffffcc', marginTop: 2 }}>Submitted via WhatsApp</Text>
                  </View>
                  <Pressable onPress={() => setDetail(null)} hitSlop={10}><X size={20} color="#fff" /></Pressable>
                </View>
                <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ padding: 18, gap: 2 }}>
                  <View style={{ flexDirection: 'row', gap: 24, marginBottom: 10 }}>
                    <View><Text variant="micro" tone="muted">FROM</Text><Text variant="caption" weight="700">{fmtPhone(detail.from)}</Text></View>
                    <View><Text variant="micro" tone="muted">RECEIVED</Text><Text variant="caption" weight="700">{fmtDate(detail.at)}</Text></View>
                  </View>
                  {Object.entries(detail.answers).map(([k, v]) => (
                    <View key={k} style={{ flexDirection: 'row', gap: 12, paddingVertical: 9, borderTopWidth: 1, borderColor: colors.border }}>
                      <Text variant="caption" tone="muted" weight="600" style={{ width: '42%' }}>{k}</Text>
                      <Text variant="caption" style={{ flex: 1 }}>{String(v) || '—'}</Text>
                    </View>
                  ))}
                  <Text variant="micro" tone="muted" style={{ marginTop: 10 }}>Reference: {detail.id}</Text>
                </ScrollView>
                <View style={{ flexDirection: 'row', gap: 10, padding: 14, borderTopWidth: 1, borderColor: colors.border }}>
                  {canExport() ? (
                    <>
                      <Pressable onPress={() => runExport('img')} disabled={!!busy} style={({ pressed }) => [{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: pressed ? colors.surfaceAlt : colors.surface, borderRadius: radius.lg, paddingVertical: 11, opacity: busy ? 0.6 : 1 }]}>
                        <ImageIcon size={17} color={colors.primary} /><Text variant="bodyStrong">{busy === 'img' ? 'Saving…' : 'Save as image'}</Text>
                      </Pressable>
                      <Pressable onPress={() => runExport('pdf')} disabled={!!busy} style={({ pressed }) => [{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: pressed ? colors.surfaceAlt : colors.surface, borderRadius: radius.lg, paddingVertical: 11, opacity: busy ? 0.6 : 1 }]}>
                        <FileText size={17} color={colors.primary} /><Text variant="bodyStrong">{busy === 'pdf' ? 'Saving…' : 'Save as PDF'}</Text>
                      </Pressable>
                    </>
                  ) : (
                    <Text variant="caption" tone="muted" center style={{ flex: 1 }}>Open this on the web dashboard to download as image or PDF.</Text>
                  )}
                </View>
              </>
            ) : null}
          </Pressable>
        </Pressable>
      </Modal>
    </Screen>
  );
}
