/**
 * Submissions view (secondary tab of the Form CRM). Landing is a searchable list of forms (scales
 * to hundreds) with an "All submissions" entry pinned on top; tapping one drills into that form's
 * replies as clean, expandable cards — searchable, openable, exportable. This is the raw event log;
 * the Contacts tab is the people-first view on top of it.
 */
import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { BarChart3, ChevronLeft, ChevronRight, ClipboardList, Download, Eye, Inbox, Layers, Search } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Platform, Pressable, TextInput, View } from 'react-native';

import { Input, Skeleton, Text } from '@/components/ui';
import { SubmissionDetailModal } from '@/components/forms/SubmissionDetailModal';
import { formKeys, formsEnabled, listForms, listSubmissions, type FormSubmission, type FormSummary } from '@/services/forms';
import { useTheme } from '@/theme/ThemeProvider';

const fmtDate = (ms: number) => { try { return new Date(ms).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };
const fmtPhone = (n: string) => (n ? `+${n}` : '—');

/** Old submissions stored raw slug values ("8_00", "not_sure"). Prettify them for display only. */
const prettyVal = (v: unknown): string => {
  if (v === null || v === undefined) return '';
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  const s = String(v);
  const t = s.match(/^(\d{1,2})_(\d{2})(?:_(am|pm))?$/i);
  if (t) return `${t[1]}:${t[2]}${t[3] ? ' ' + t[3].toUpperCase() : ''}`;
  if (/^[a-z0-9]+(?:_[a-z0-9]+)+$/.test(s)) return s.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
  return s;
};

export function SubmissionsTab({ channelId }: { channelId: string | null }) {
  const { colors, radius } = useTheme();
  const enabled = !!channelId && formsEnabled();
  const [selected, setSelected] = useState<string | null>(null);
  const [formQuery, setFormQuery] = useState('');
  const [q, setQ] = useState('');
  const [openRow, setOpenRow] = useState<string | null>(null);
  const [detail, setDetail] = useState<FormSubmission | null>(null);

  const formsQ = useQuery({ queryKey: formKeys.list(channelId), queryFn: () => listForms(channelId!), enabled });
  const subsQ = useQuery({ queryKey: ['forms', 'subs', channelId, selected], queryFn: () => listSubmissions(channelId!, selected ?? 'all'), enabled: enabled && selected !== null, refetchInterval: 20_000 });

  const forms = useMemo(() => formsQ.data ?? [], [formsQ.data]);
  const totalSubs = forms.reduce((a, f) => a + (f.submissions || 0), 0);
  const resp = subsQ.data;
  const fieldCols = resp?.fields?.map((f) => f.label) ?? [];
  const isAll = selected === 'all';
  const selectedForm = forms.find((f) => f.id === selected);
  const headerName = isAll ? 'All submissions' : (selectedForm?.name || resp?.name || 'Submissions');

  const visibleForms = useMemo(() => {
    const t = formQuery.trim().toLowerCase();
    return t ? forms.filter((f) => (f.name || '').toLowerCase().includes(t)) : forms;
  }, [forms, formQuery]);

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
      ? [fmtDate(s.at), s.formName || '—', fmtPhone(s.from), Object.entries(s.answers).map(([k, v]) => `${k}: ${prettyVal(v)}`).join(' | ')]
      : [fmtDate(s.at), fmtPhone(s.from), ...fieldCols.map((c) => prettyVal(s.answers[c] ?? ''))]);
    const esc = (v: string) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = [cols.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = `${headerName.replace(/[^\w]+/g, '_')}_submissions.csv`;
      a.click(); URL.revokeObjectURL(url);
    }
  };

  const drill = (id: string) => { setSelected(id); setQ(''); setOpenRow(null); };
  const backToList = () => { setSelected(null); setQ(''); setOpenRow(null); };

  const formRow = ({ key, title, count, subtitle, icon, onPress, accent }: { key?: string; title: string; count: number; subtitle: string; icon: React.ReactNode; onPress: () => void; accent?: boolean }) => (
    <Pressable key={key} onPress={onPress} accessibilityRole="button" style={({ pressed }) => [{
      backgroundColor: pressed ? colors.surfaceAlt : colors.surface,
      borderColor: accent ? colors.primary : colors.border, borderWidth: 1, borderRadius: radius.md, paddingVertical: 11, paddingHorizontal: 14,
      flexDirection: 'row', alignItems: 'center', gap: 12,
    }]}>
      <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>{icon}</View>
      <View style={{ flex: 1, gap: 1 }}>
        <Text variant="bodyStrong" numberOfLines={1}>{title}</Text>
        <Text variant="micro" tone="muted" numberOfLines={1}>{subtitle}</Text>
      </View>
      <View style={{ alignItems: 'flex-end' }}>
        <Text variant="bodyStrong" style={{ color: count ? colors.primaryText : colors.textMuted }}>{count}</Text>
        <Text variant="micro" tone="muted">{count === 1 ? 'reply' : 'replies'}</Text>
      </View>
      <ChevronRight size={18} color={colors.textMuted} />
    </Pressable>
  );

  return (
    <View style={{ gap: 14 }}>
      {selected === null ? (
        formsQ.isLoading ? (
          <View style={{ gap: 10 }}><Skeleton h={58} r={12} /><Skeleton h={58} r={12} /><Skeleton h={58} r={12} /></View>
        ) : !forms.length ? (
          <View style={{ alignItems: 'center', gap: 10, paddingVertical: 40 }}>
            <View style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}><Inbox size={24} color={colors.textMuted} /></View>
            <Text variant="bodyStrong">No forms yet</Text>
            <Text tone="muted" center style={{ maxWidth: 420 }}>Build a form first — replies will show up here, grouped by form.</Text>
            <Pressable onPress={() => router.push('/(app)/forms')} style={{ marginTop: 4 }}><Text variant="caption" weight="700" style={{ color: colors.primary }}>Go to Forms →</Text></Pressable>
          </View>
        ) : (
          <View style={{ gap: 10 }}>
            {formRow({ title: 'All submissions', subtitle: 'Every form together', count: totalSubs, accent: true, icon: <Layers size={20} color={colors.primary} />, onPress: () => drill('all') })}
            {forms.length > 8 ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: 12, height: 42, backgroundColor: colors.surface, marginTop: 2 }}>
                <Search size={15} color={colors.textMuted} />
                <TextInput value={formQuery} onChangeText={setFormQuery} placeholder={`Search ${forms.length} forms…`} placeholderTextColor={colors.textFaint} style={{ flex: 1, color: colors.text, fontSize: 14 }} />
              </View>
            ) : null}
            <Text variant="micro" tone="muted" weight="700" style={{ letterSpacing: 0.6, marginTop: 2 }}>BY FORM{formQuery ? ` · ${visibleForms.length}` : ''}</Text>
            {visibleForms.map((f: FormSummary) => formRow({ key: f.id, title: f.name || 'Untitled form', subtitle: (f.categories?.[0] || 'FORM').replace(/_/g, ' ').toLowerCase(), count: f.submissions || 0, icon: <ClipboardList size={20} color={colors.primary} />, onPress: () => drill(f.id) }))}
            {!visibleForms.length ? <Text variant="caption" tone="muted" style={{ padding: 10 }}>No forms match “{formQuery}”.</Text> : null}
          </View>
        )
      ) : (
        <View style={{ gap: 14 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Pressable onPress={backToList} accessibilityLabel="Back to forms" style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 6, paddingHorizontal: 10, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: pressed ? colors.surfaceAlt : colors.surface }]}>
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
            <View style={{ gap: 8 }}><Skeleton h={72} r={12} /><Skeleton h={72} r={12} /><Skeleton h={72} r={12} /></View>
          ) : !filtered.length ? (
            <View style={{ alignItems: 'center', gap: 10, paddingVertical: 40 }}>
              <View style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}><Inbox size={24} color={colors.textMuted} /></View>
              <Text variant="bodyStrong">{q ? 'No matches' : 'No submissions yet'}</Text>
              <Text tone="muted" center style={{ maxWidth: 420 }}>{q ? 'Try a different search.' : 'When someone fills this form on WhatsApp, their answers show up here and in their CRM record.'}</Text>
            </View>
          ) : (
            <View style={{ gap: 10 }}>
              {filtered.map((s) => {
                const entries = Object.entries(s.answers);
                const expanded = openRow === s.id;
                const shown = expanded ? entries : entries.slice(0, 4);
                return (
                  <View key={s.id} style={{ backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: radius.lg, padding: 14, gap: 10 }}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>{fmtPhone(s.from)}</Text>
                      {isAll && s.formName ? <View style={{ backgroundColor: colors.primarySoft, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 2 }}><Text variant="micro" weight="700" style={{ color: colors.primaryText }} numberOfLines={1}>{s.formName}</Text></View> : null}
                      <Text variant="micro" tone="muted">{fmtDate(s.at)}</Text>
                    </View>
                    {shown.length ? (
                      <View style={{ gap: 6 }}>
                        {shown.map(([k, v]) => (
                          <View key={k} style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
                            <Text variant="micro" weight="700" tone="muted" style={{ width: 120, paddingTop: 1 }} numberOfLines={2}>{k}</Text>
                            <Text variant="caption" style={{ flex: 1 }}>{prettyVal(v) || '—'}</Text>
                          </View>
                        ))}
                      </View>
                    ) : null}
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 16, marginTop: 1 }}>
                      <Pressable onPress={() => setDetail(s)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                        <Eye size={14} color={colors.primary} /><Text variant="micro" weight="700" style={{ color: colors.primary }}>View submitted form</Text>
                      </Pressable>
                      {entries.length > 4 ? (
                        <Pressable onPress={() => setOpenRow(expanded ? null : s.id)}>
                          <Text variant="micro" weight="700" style={{ color: colors.primary }}>{expanded ? 'Show less' : `+${entries.length - 4} more`}</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  </View>
                );
              })}
            </View>
          )}

          {!isAll && selectedForm ? (
            <Pressable onPress={() => router.push(`/(app)/forms/${selected}`)}><Text variant="caption" style={{ color: colors.primary }}>Open “{headerName}” in the builder →</Text></Pressable>
          ) : null}
        </View>
      )}

      <SubmissionDetailModal submission={detail} onClose={() => setDetail(null)} />
    </View>
  );
}
