/**
 * Contacts-first Form CRM. The durable contact store (wacrm) is the source of truth; form
 * submissions are grouped by phone to build each contact's history (and to derive contacts for
 * numbers captured before the store existed). Overview stats, search, stage/form filters and
 * saved segments sit on top; tapping a contact opens the rich profile.
 */
import { useQuery } from '@tanstack/react-query';
import { BarChart3, Bookmark, BookmarkPlus, Check, ChevronDown, Download, Inbox, Search, SlidersHorizontal, Users, UserPlus, Zap } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { router } from 'expo-router';

import { Avatar, EmptyState, SearchField, Sheet, Skeleton, StatTile, StatusPill, Text } from '@/components/ui';
import { ContactProfileSheet } from '@/components/crm/ContactProfileSheet';
import { StagesManager } from '@/components/crm/StagesManager';
import { SubmissionDetailModal } from '@/components/forms/SubmissionDetailModal';
import {
  contactName, crmKeys, formKeys, formsEnabled, listCrmContacts, listForms, listSubmissions,
  tagsOf, type CrmContact, type FormSubmission, type FormSummary,
} from '@/services/forms';
import { resolveStage, useStages } from '@/services/crm/stages';
import { useTheme } from '@/theme/ThemeProvider';

const WEEK = 7 * 24 * 3600 * 1000;
const tms = (iso?: string | null) => { if (!iso) return 0; const t = Date.parse(iso); return Number.isFinite(t) ? t : 0; };
const fmtAgo = (ms: number) => {
  if (!ms) return '';
  const d = Date.now() - ms; const day = 24 * 3600 * 1000;
  if (d < 3600_000) return `${Math.max(1, Math.round(d / 60000))}m ago`;
  if (d < day) return `${Math.round(d / 3600_000)}h ago`;
  if (d < 7 * day) return `${Math.round(d / day)}d ago`;
  try { return new Date(ms).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }); } catch { return ''; }
};

type Segment = { name: string; search: string; stage: string; form: string };
const segStore = {
  key: (c: string | null) => `wacrm.segments.${c || 'x'}`,
  load(c: string | null): Segment[] { try { if (Platform.OS === 'web' && typeof localStorage !== 'undefined') return JSON.parse(localStorage.getItem(this.key(c)) || '[]'); } catch { /* ignore */ } return []; },
  save(c: string | null, s: Segment[]) { try { if (Platform.OS === 'web' && typeof localStorage !== 'undefined') localStorage.setItem(this.key(c), JSON.stringify(s)); } catch { /* ignore */ } },
};

export function ContactsTab({ channelId }: { channelId: string | null }) {
  const { colors, radius } = useTheme();
  const enabled = !!channelId && formsEnabled();
  const [search, setSearch] = useState('');
  const [stage, setStage] = useState('all');
  const [form, setForm] = useState('all');
  const [openContact, setOpenContact] = useState<CrmContact | null>(null);
  const [detail, setDetail] = useState<FormSubmission | null>(null);
  const [segments, setSegments] = useState<Segment[]>(() => segStore.load(channelId));
  const stagesApi = useStages(channelId);
  const { stages } = stagesApi;
  const [manageStages, setManageStages] = useState(false);
  const [formFilterOpen, setFormFilterOpen] = useState(false);

  const contactsQ = useQuery({ queryKey: crmKeys.contacts(channelId), queryFn: () => listCrmContacts(channelId!), enabled, refetchInterval: 30_000 });
  const formsQ = useQuery({ queryKey: formKeys.list(channelId), queryFn: () => listForms(channelId!), enabled });
  const subsQ = useQuery({ queryKey: ['forms', 'subs', channelId, 'all'], queryFn: () => listSubmissions(channelId!, 'all'), enabled, refetchInterval: 30_000 });

  const [now] = useState(() => Date.now());
  const forms = useMemo(() => formsQ.data ?? [], [formsQ.data]);
  const formName = useMemo(() => { const m = new Map<string, string>(); for (const f of forms) m.set(f.id, f.name || 'Untitled form'); return m; }, [forms]);
  const sourceLabel = (s?: string | null) => {
    if (!s) return '';
    if (s === 'dashboard') return 'Added manually';
    const m = /^form:(.+)$/.exec(s); if (m) return formName.get(m[1]) || 'Form';
    return s === 'form' ? 'Form' : s;
  };
  const sourceFid = (s?: string | null) => { const m = /^form:(.+)$/.exec(s || ''); return m ? m[1] : ''; };

  // Submissions grouped by phone → each contact's history.
  const subs = useMemo(() => subsQ.data?.submissions ?? [], [subsQ.data]);
  const historyByPhone = useMemo(() => {
    const m = new Map<string, FormSubmission[]>();
    for (const s of subs) { const k = String(s.from || ''); if (!k) continue; (m.get(k) || m.set(k, []).get(k)!).push(s); }
    for (const arr of m.values()) arr.sort((a, b) => b.at - a.at);
    return m;
  }, [subs]);

  // Contacts: wacrm store first; if empty, derive from submissions so nothing is hidden.
  const contacts: CrmContact[] = useMemo(() => {
    const base = contactsQ.data ?? [];
    if (base.length) return base;
    const m = new Map<string, CrmContact>();
    for (const s of subs) {
      const phone = String(s.from || ''); if (!phone) continue;
      const cur = m.get(phone);
      const fields: Record<string, { label: string; value: string }> = cur?.fields || {};
      for (const [label, value] of Object.entries(s.answers || {})) { const slug = label.toLowerCase().replace(/[^a-z0-9]+/g, '_'); if (!(slug in fields) && String(value).trim()) fields[slug] = { label, value: String(value) }; }
      const nameGuess = Object.entries(s.answers || {}).find(([k]) => /name/i.test(k) && !/company|business|user/i.test(k))?.[1];
      m.set(phone, {
        id: phone, phone,
        firstName: cur?.firstName || (nameGuess ? String(nameGuess).split(/\s+/)[0] : null),
        lastName: cur?.lastName || null,
        email: cur?.email || (Object.entries(s.answers || {}).find(([k]) => /e-?mail/i.test(k))?.[1] as string) || null,
        fields, source: cur?.source || (s.formId ? `form:${s.formId}` : 'form'),
        createdAt: cur?.createdAt || new Date(s.at).toISOString(),
        updatedAt: new Date(Math.max(tms(cur?.updatedAt), s.at)).toISOString(),
      });
    }
    return [...m.values()].sort((a, b) => tms(b.updatedAt) - tms(a.updatedAt));
  }, [contactsQ.data, subs]);

  const lastActivity = (c: CrmContact) => Math.max(tms(c.updatedAt), historyByPhone.get(c.phone)?.[0]?.at || 0);

  // Stats
  const newThisWeek = contacts.filter((c) => now - (tms(c.createdAt) || lastActivity(c)) < WEEK).length;
  const liveForms = forms.filter((f) => String(f.status).toUpperCase().includes('PUBLISH') && f.active !== false).length;
  const totalSubs = subs.length || forms.reduce((a, f) => a + (f.submissions || 0), 0);

  // Filters
  const filtered = useMemo(() => {
    const t = search.trim().toLowerCase();
    return contacts.filter((c) => {
      if (stage !== 'all' && resolveStage(c, stages).key !== stage) return false;
      if (form !== 'all' && sourceFid(c.source) !== form) return false;
      if (!t) return true;
      const hay = `${contactName(c)} ${c.phone} ${c.email || ''} ${Object.values(c.fields || {}).map((f) => f.value).join(' ')} ${tagsOf(c).join(' ')}`.toLowerCase();
      return hay.includes(t);
    });
  }, [contacts, search, stage, form, stages]);

  const applySegment = (s: Segment) => { setSearch(s.search); setStage(s.stage); setForm(s.form); };
  const saveSegment = () => {
    const name = (Platform.OS === 'web' && typeof window !== 'undefined') ? window.prompt('Name this segment') : '';
    if (!name) return;
    const next = [...segments.filter((x) => x.name !== name), { name, search, stage, form }];
    setSegments(next); segStore.save(channelId, next);
  };
  const removeSegment = (name: string) => { const next = segments.filter((x) => x.name !== name); setSegments(next); segStore.save(channelId, next); };
  const hasFilter = !!search.trim() || stage !== 'all' || form !== 'all';

  const exportCsv = () => {
    if (!filtered.length || Platform.OS !== 'web' || typeof document === 'undefined') return;
    const cols = new Set<string>(); filtered.forEach((c) => Object.values(c.fields || {}).forEach((f) => cols.add(f.label)));
    const extra = [...cols].filter((l) => l !== 'Stage' && l !== 'Tags');
    const header = ['Name', 'Phone', 'Email', 'Stage', 'Tags', 'Source', 'Last activity', ...extra];
    const esc = (v: string) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = filtered.map((c) => {
      const byLabel: Record<string, string> = {}; Object.values(c.fields || {}).forEach((f) => { byLabel[f.label] = f.value; });
      return [contactName(c), `+${c.phone}`, c.email || '', resolveStage(c, stages).label, tagsOf(c).join('; '), sourceLabel(c.source), new Date(lastActivity(c)).toLocaleString('en-IN'), ...extra.map((l) => byLabel[l] || '')];
    });
    const csv = [header.map(esc).join(','), ...rows.map((r) => r.map(esc).join(','))].join('\n');
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob); const a = document.createElement('a');
    a.href = url; a.download = `contacts_${Date.now()}.csv`; a.click(); URL.revokeObjectURL(url);
  };

  const loading = contactsQ.isLoading || subsQ.isLoading;

  return (
    <View style={{ gap: 16 }}>
      {/* Overview stats */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {[
          { key: 'contacts', Icon: Users, tint: colors.primary, value: contacts.length, label: 'Contacts' },
          { key: 'new', Icon: UserPlus, tint: colors.accent, value: newThisWeek, label: 'New this week' },
          { key: 'live', Icon: Zap, tint: colors.warning, value: liveForms, label: 'Live forms' },
          { key: 'subs', Icon: Inbox, tint: colors.success, value: totalSubs, label: 'Submissions' },
        ].map((s) => (
          <StatTile key={s.key} icon={<s.Icon size={16} color={s.tint} />} tint={s.tint} value={String(s.value)} label={s.label}
            style={{ flexGrow: 1, flexBasis: 150, minWidth: 140, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, padding: 16 }} />
        ))}
      </View>

      {/* Toolbar: search + actions */}
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        <View style={{ flex: 1, minWidth: 200 }}><SearchField value={search} onChangeText={setSearch} placeholder="Search name, phone, email, any field…" /></View>
        <ToolbarBtn icon={<BookmarkPlus size={16} color={colors.primary} />} label="Save view" onPress={saveSegment} disabled={!hasFilter} />
        <ToolbarBtn icon={<BarChart3 size={16} color={colors.primary} />} label="Analytics" onPress={() => router.push('/(app)/forms/analytics')} />
        <ToolbarBtn icon={<Download size={16} color={colors.primary} />} label="Export" onPress={exportCsv} disabled={!filtered.length} />
      </View>

      {/* Saved segments */}
      {segments.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
          {segments.map((s) => (
            <Pressable key={s.name} onPress={() => applySegment(s)} onLongPress={() => removeSegment(s.name)} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6, paddingHorizontal: 11, borderRadius: 999, borderWidth: 1, borderColor: colors.border, backgroundColor: pressed ? colors.surfaceAlt : colors.surface }]}>
              <Bookmark size={12} color={colors.accent} /><Text variant="caption" weight="600">{s.name}</Text>
            </Pressable>
          ))}
          <Text variant="micro" tone="faint">long-press a view to remove</Text>
        </View>
      ) : null}

      {/* Stage filter + a searchable form filter (scales to many forms) */}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <FilterChip label="All stages" active={stage === 'all'} onPress={() => setStage('all')} />
        {stages.map((s) => <FilterChip key={s.key} label={s.label} color={s.color} active={stage === s.key} onPress={() => setStage(s.key)} />)}
        <Pressable onPress={() => setManageStages(true)} accessibilityLabel="Manage stages" style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 7, paddingHorizontal: 11, borderRadius: 999, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.borderStrong, backgroundColor: pressed ? colors.surfaceAlt : 'transparent' }]}>
          <SlidersHorizontal size={12} color={colors.textMuted} /><Text variant="caption" tone="muted" weight="600">Manage stages</Text>
        </Pressable>
        {forms.length > 1 ? (
          <Pressable onPress={() => setFormFilterOpen(true)} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 7, paddingHorizontal: 13, borderRadius: 999, borderWidth: 1, borderColor: form !== 'all' ? colors.primary : colors.border, backgroundColor: form !== 'all' ? `${colors.primary}1A` : pressed ? colors.surfaceAlt : colors.surface }]}>
            <Text variant="caption" weight={form !== 'all' ? '700' : '500'} style={{ color: form !== 'all' ? colors.primary : colors.textMuted }} numberOfLines={1}>{form === 'all' ? 'All forms' : (formName.get(form) || 'Form')}</Text>
            <ChevronDown size={13} color={form !== 'all' ? colors.primary : colors.textMuted} />
          </Pressable>
        ) : null}
      </View>

      {/* Contacts list */}
      {loading ? (
        <View style={{ gap: 8 }}><Skeleton h={66} r={14} /><Skeleton h={66} r={14} /><Skeleton h={66} r={14} /></View>
      ) : !filtered.length ? (
        <EmptyState icon={<Users size={24} color={colors.textMuted} />} title={hasFilter ? 'No matching contacts' : 'No contacts yet'} body={hasFilter ? 'Try clearing a filter or searching differently.' : 'When someone fills one of your forms on WhatsApp, they appear here as a contact.'} />
      ) : (
        <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.surface }}>
          {filtered.map((c, i) => {
            const st = resolveStage(c, stages); const tg = tagsOf(c); const act = lastActivity(c); const src = sourceLabel(c.source);
            return (
              <Pressable key={c.id || c.phone} onPress={() => setOpenContact(c)} style={({ pressed }) => [{
                flexDirection: 'row', alignItems: 'center', gap: 12, padding: 13,
                borderTopWidth: i ? 1 : 0, borderColor: colors.border, backgroundColor: pressed ? colors.surfaceAlt : 'transparent',
              }]}>
                <Avatar name={contactName(c)} size={44} />
                <View style={{ flex: 1, gap: 2, minWidth: 0 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text variant="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>{contactName(c)}</Text>
                    {tg.length ? <View style={{ flexDirection: 'row', gap: 4 }}>{tg.slice(0, 2).map((t) => <View key={t} style={{ backgroundColor: colors.accentSoft, borderRadius: 999, paddingHorizontal: 7, paddingVertical: 1 }}><Text variant="micro" weight="600" style={{ color: colors.accent }}>{t}</Text></View>)}{tg.length > 2 ? <Text variant="micro" tone="faint">+{tg.length - 2}</Text> : null}</View> : null}
                  </View>
                  <Text variant="caption" tone="muted" numberOfLines={1}>+{c.phone}{src ? `  ·  ${src}` : ''}</Text>
                </View>
                <View style={{ alignItems: 'flex-end', gap: 5 }}>
                  <StatusPill label={st.label} color={st.color} />
                  {act ? <Text variant="micro" tone="faint">{fmtAgo(act)}</Text> : null}
                </View>
              </Pressable>
            );
          })}
        </View>
      )}

      <ContactProfileSheet
        channelId={channelId}
        contact={openContact}
        history={openContact ? (historyByPhone.get(openContact.phone) || []) : []}
        sourceLabel={sourceLabel}
        stages={stages}
        onClose={() => setOpenContact(null)}
        onViewSubmission={(s) => setDetail(s)}
        onManageStages={() => setManageStages(true)}
      />
      <SubmissionDetailModal submission={detail} onClose={() => setDetail(null)} />
      <StagesManager api={stagesApi} open={manageStages} onClose={() => setManageStages(false)} />
      <FormFilterSheet open={formFilterOpen} forms={forms} value={form} onClose={() => setFormFilterOpen(false)} onChange={(v) => { setForm(v); setFormFilterOpen(false); }} />
    </View>
  );
}

/** Searchable form picker (scales to hundreds of forms) used by the form filter. */
function FormFilterSheet({ open, forms, value, onChange, onClose }: { open: boolean; forms: FormSummary[]; value: string; onChange: (v: string) => void; onClose: () => void }) {
  const { colors, radius } = useTheme();
  const [q, setQ] = useState('');
  const list = useMemo(() => { const t = q.trim().toLowerCase(); return t ? forms.filter((f) => (f.name || '').toLowerCase().includes(t)) : forms; }, [forms, q]);
  const row = (id: string, label: string, sub: string, on: boolean) => (
    <Pressable key={id} onPress={() => onChange(id)} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: radius.md, backgroundColor: on ? colors.primarySoft : pressed ? colors.surfaceAlt : 'transparent' }]}>
      <View style={{ flex: 1, gap: 1 }}>
        <Text variant="caption" weight={on ? '700' : '600'} style={{ color: on ? colors.primary : colors.text }} numberOfLines={1}>{label}</Text>
        {sub ? <Text variant="micro" tone="muted">{sub}</Text> : null}
      </View>
      {on ? <Check size={16} color={colors.primary} /> : null}
    </Pressable>
  );
  return (
    <Sheet open={open} onClose={onClose} width={520} scroll={false}>
      <Text variant="h2">Filter by form</Text>
      <View style={{ marginTop: 12, flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: 12, height: 44, backgroundColor: colors.surface }}>
        <Search size={16} color={colors.textMuted} />
        <TextInput value={q} onChangeText={setQ} placeholder="Search forms…" placeholderTextColor={colors.textFaint} autoFocus style={{ flex: 1, color: colors.text, fontSize: 14 }} />
      </View>
      <ScrollView style={{ marginTop: 10, maxHeight: 420 }} keyboardShouldPersistTaps="handled">
        {row('all', 'All forms', `${forms.length} forms`, value === 'all')}
        {list.map((f) => row(f.id, f.name || 'Untitled form', `${f.submissions || 0} ${f.submissions === 1 ? 'reply' : 'replies'}`, value === f.id))}
        {!list.length ? <Text variant="caption" tone="muted" style={{ padding: 12 }}>No forms match “{q}”.</Text> : null}
      </ScrollView>
    </Sheet>
  );
}

/* ---- module-scope helpers ---- */
function ToolbarBtn({ icon, label, onPress, disabled }: { icon: React.ReactNode; label: string; onPress: () => void; disabled?: boolean }) {
  const { colors, radius } = useTheme();
  return (
    <Pressable onPress={onPress} disabled={disabled} accessibilityRole="button" style={({ pressed }) => [{
      flexDirection: 'row', alignItems: 'center', gap: 7, borderWidth: 1, borderColor: colors.border,
      backgroundColor: pressed ? colors.surfaceAlt : colors.surface, borderRadius: radius.md, paddingVertical: 9, paddingHorizontal: 14, opacity: disabled ? 0.4 : 1,
    }]}>
      {icon}<Text variant="caption" weight="700">{label}</Text>
    </Pressable>
  );
}
function FilterChip({ label, active, onPress, color }: { label: string; active: boolean; onPress: () => void; color?: string }) {
  const { colors } = useTheme();
  const c = color || colors.primary;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [{
      flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 7, paddingHorizontal: 13, borderRadius: 999,
      borderWidth: 1, borderColor: active ? c : colors.border, backgroundColor: active ? `${c}1A` : pressed ? colors.surfaceAlt : colors.surface,
    }]}>
      {color ? <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: c }} /> : null}
      <Text variant="caption" weight={active ? '700' : '500'} style={{ color: active ? c : colors.textMuted }}>{label}</Text>
    </Pressable>
  );
}
