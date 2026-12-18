/** Small shared pieces for the TagMango product screens. */
import { useQuery } from '@tanstack/react-query';
import { ChevronDown, ChevronUp, SlidersHorizontal, X } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { SearchField, Text } from '@/components/ui';
import { TM, TmButton, TmCheck, TmChip as Chip, TmDate, TmSeg, TmTabs, TmDrawer as Sheet, useTmAccent } from './tm';
import { tagmangoEnabled, tmFilters, tmKeys, tmStatus, tmWebinars, type TmFilter, type TmService } from '@/services/tagmango';
import { useAccountsStore } from '@/stores/accounts';
import { useWhatsAppConfig, useWhatsAppStore } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';

/** The WhatsApp number TagMango works on: the one picked for TagMango, else the dashboard's default. */
export const useTmChannel = () => { const c = useWhatsAppConfig(); return c.tagmangoChannelId || c.channelId; };
export const useSetTmChannel = () => {
  const acct = useAccountsStore((s) => s.activeId);
  const set = useWhatsAppStore((s) => s.set);
  return (id: string) => { if (acct) set(acct, { tagmangoChannelId: id }); };
};

export const useTmStatus = () => {
  const channelId = useTmChannel();
  return useQuery({ queryKey: tmKeys.status(channelId), queryFn: () => tmStatus(channelId!), enabled: !!channelId && tagmangoEnabled(), refetchInterval: 20000 });
};

export const ago = (t: number | null | undefined) => {
  if (!t) return 'never';
  const s = Math.max(0, (Date.now() - t) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
};
export const dateOf = (iso: string | number | undefined) => {
  const t = typeof iso === 'number' ? iso : Date.parse(String(iso ?? ''));
  return t ? new Date(t).toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '';
};
export const money = (n: number, cur = 'INR') => {
  try { return new Intl.NumberFormat('en-IN', { style: 'currency', currency: cur || 'INR', maximumFractionDigits: 0 }).format(n); } catch { return `${cur} ${Math.round(n)}`; }
};
export const STATUS_TONE: Record<TmService['status'], 'success' | 'warning' | 'danger' | 'neutral'> = { active: 'success', pending: 'warning', failed: 'danger', expired: 'neutral', refunded: 'neutral' };

export function Section({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Text variant="h3" weight="700">{title}</Text>
        {right}
      </View>
      {children}
    </View>
  );
}

/** Product tabs, an underlined strip. */
export function Tabs<T extends string>(props: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return <TmTabs {...props} />;
}

/** A tappable field that opens a list to pick from. */
export function PickField({ label, value, placeholder, options, onPick, clearLabel }: { label: string; value: string; placeholder: string; options: { value: string; label: string; hint?: string }[]; onPick: (v: string) => void; clearLabel?: string }) {
  const { colors, radius } = useTheme();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const shown = options.filter((o) => !q || o.label.toLowerCase().includes(q.toLowerCase()));
  return (
    <View style={{ flex: 1, minWidth: 180 }}>
      <Text variant="caption" tone="muted" style={{ marginBottom: 4 }}>{label}</Text>
      <Pressable onPress={() => setOpen(true)} style={[styles.pick, { borderColor: colors.border, backgroundColor: colors.surface, borderRadius: radius.md }]}>
        <Text numberOfLines={1} style={{ flex: 1 }} tone={value ? 'default' : 'faint'}>{options.find((o) => o.value === value)?.label || value || placeholder}</Text>
        <ChevronDown size={16} color={colors.textMuted} />
      </Pressable>
      <Sheet open={open} onClose={() => setOpen(false)} title={label}>
        <View style={{ gap: 8 }}>
          {options.length > 8 ? <SearchField value={q} onChangeText={setQ} placeholder="Search" /> : null}
          <FlatList
            data={[{ value: '', label: clearLabel || 'Any', hint: '' }, ...shown]}
            keyExtractor={(o) => o.value || '_any'}
            style={{ maxHeight: 420 }}
            renderItem={({ item }) => (
              <Pressable onPress={() => { onPick(item.value); setOpen(false); setQ(''); }} style={[styles.opt, { borderColor: colors.border }]}>
                <Text style={{ flex: 1 }} weight={item.value === value ? '700' : '400'}>{item.label}</Text>
                {item.hint ? <Text variant="caption" tone="muted">{item.hint}</Text> : null}
              </Pressable>
            )}
          />
        </View>
      </Sheet>
    </View>
  );
}

/** A searchable list of checkboxes, for picking several services, tags or countries. */
function MultiList({ title, options, value, onChange, search, maxHeight = 200 }: { title: string; options: { value: string; label: string; hint?: string }[]; value: string[]; onChange: (v: string[]) => void; search?: boolean; maxHeight?: number }) {
  const A = useTmAccent();
  const { colors } = useTheme();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const shown = options.filter((o) => !q || o.label.toLowerCase().includes(q.toLowerCase()));
  const flip = (v: string) => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);
  return (
    <View style={{ gap: 8 }}>
      <Pressable onPress={() => setOpen(!open)} hitSlop={10} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 32 }}>
        <Text weight="700" style={{ flex: 1 }}>{title}{value.length ? ` · ${value.length} picked` : ''}</Text>
        {value.length ? <Pressable onPress={() => onChange([])} hitSlop={8}><Text variant="caption" style={{ color: A.orangeDark }} weight="600">Clear</Text></Pressable> : null}
        {open ? <ChevronUp size={18} color={colors.textMuted} /> : <ChevronDown size={18} color={colors.textMuted} />}
      </Pressable>
      {!open && value.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {value.slice(0, 4).map((v) => <Chip key={v} label={options.find((o) => o.value === v)?.label ?? v} tone="primary" small />)}
          {value.length > 4 ? <Chip label={`+${value.length - 4} more`} small /> : null}
        </View>
      ) : null}
      {open ? (
        <>
          {search ? <SearchField value={q} onChangeText={setQ} placeholder="Search" /> : null}
          <ScrollView style={{ maxHeight, borderWidth: 1, borderColor: colors.border, borderRadius: 12 }} nestedScrollEnabled>
            {shown.length === 0 ? <Text tone="faint" style={{ padding: 12 }}>Nothing here yet</Text> : shown.map((o, i) => (
              <Pressable key={o.value} onPress={() => flip(o.value)} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 10, borderTopWidth: i ? 1 : 0, borderColor: colors.border }}>
                <TmCheck on={value.includes(o.value)} onPress={() => flip(o.value)} size={18} />
                <Text style={{ flex: 1 }} numberOfLines={2}>{o.label}</Text>
                {o.hint ? <Text variant="micro" tone="muted">{o.hint}</Text> : null}
              </Pressable>
            ))}
          </ScrollView>
        </>
      ) : null}
    </View>
  );
}

const VALIDITY: [string, string][] = [['dated', 'Has an expiry date'], ['expiring7', 'Expires in 7 days'], ['expiring30', 'Expires in 30 days'], ['expired', 'Already expired'], ['lifetime', 'Lifetime']];
const STATUSES = ['all', 'active', 'expired', 'pending', 'failed', 'refunded'];
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** What is switched on, as removable pieces. */
function pieces(f: TmFilter): { label: string; clear: Partial<TmFilter> }[] {
  const out: { label: string; clear: Partial<TmFilter> }[] = [];
  if (f.kind && f.kind !== 'all') out.push({ label: f.kind === 'customer' ? 'Customers' : 'Leads', clear: { kind: 'all' } });
  if (f.service) out.push({ label: f.service, clear: { service: '' } });
  for (const n of f.services ?? []) out.push({ label: n, clear: { services: (f.services ?? []).filter((x) => x !== n) } });
  if (f.status && f.status !== 'all') out.push({ label: cap(f.status), clear: { status: 'all' } });
  for (const n of f.exclude ?? []) out.push({ label: `Not in ${n}`, clear: { exclude: (f.exclude ?? []).filter((x) => x !== n) } });
  if (f.webinar) out.push({ label: 'Zoom session', clear: { webinar: '' } });
  if (f.tag) out.push({ label: `Tag ${f.tag}`, clear: { tag: '' } });
  for (const n of f.tags ?? []) out.push({ label: `Tag ${n}`, clear: { tags: (f.tags ?? []).filter((x) => x !== n) } });
  if (f.country) out.push({ label: f.country, clear: { country: '' } });
  for (const n of f.countries ?? []) out.push({ label: n, clear: { countries: (f.countries ?? []).filter((x) => x !== n) } });
  if (f.from || f.to) out.push({ label: `Joined ${f.from || '…'} → ${f.to || '…'}`, clear: { from: '', to: '' } });
  if (f.source && f.source !== 'all') out.push({ label: f.source === 'imported' ? 'Imported by CSV' : 'From TagMango', clear: { source: 'all' } });
  for (const v of f.validity ?? []) out.push({ label: VALIDITY.find((x) => x[0] === v)?.[1] ?? v, clear: { validity: (f.validity ?? []).filter((x) => x !== v) } });
  if (f.noService) out.push({ label: 'Never purchased', clear: { noService: false } });
  return out;
}
export const filterCount = (f: TmFilter) => pieces(f).length;

/** The one filter every part of the product uses. A search bar, quick tabs and an "All filters" side panel like TagMango's. */
export function FilterEditor({ value, onChange, compact }: { value: TmFilter; onChange: (f: TmFilter) => void; compact?: boolean }) {
  const A = useTmAccent();
  const { colors } = useTheme();
  const channelId = useTmChannel();
  const fq = useQuery({ queryKey: tmKeys.filters(channelId), queryFn: () => tmFilters(channelId!), enabled: !!channelId, staleTime: 15000 });
  const wq = useQuery({ queryKey: tmKeys.webinars(channelId), queryFn: () => tmWebinars(channelId!), enabled: !!channelId, staleTime: 15000 });
  const [open, setOpen] = useState(false);
  const [d, setD] = useState<TmFilter>(value);
  const set = (p: Partial<TmFilter>) => onChange({ ...value, ...p });
  const dset = (p: Partial<TmFilter>) => setD((x) => ({ ...x, ...p }));
  const chips = pieces(value);
  const services = fq.data?.services ?? [];
  const tags = Object.entries(fq.data?.tags ?? {}).sort((a, b) => b[1] - a[1]);
  const countries = Object.entries(fq.data?.countries ?? {}).sort((a, b) => b[1] - a[1]);
  const apply = () => { onChange(d); setOpen(false); };
  const startOver = () => { onChange({ kind: 'all', q: value.q }); setOpen(false); };
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
        {compact ? null : <View style={{ flex: 1, minWidth: 220 }}><SearchField value={value.q ?? ''} onChangeText={(q) => set({ q })} placeholder="Search name, phone or email" /></View>}
        <Pressable onPress={() => { setD(value); setOpen(true); }} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, height: 44, paddingHorizontal: 16, borderRadius: 12, borderWidth: 1, borderColor: chips.length ? A.orange : colors.border, backgroundColor: chips.length ? A.orangeSoft : colors.surface }}>
          <SlidersHorizontal size={16} color={chips.length ? A.orangeDark : colors.text} />
          <Text weight="600" style={{ color: chips.length ? A.orangeDark : colors.text }}>Filters</Text>
          {chips.length ? <View style={{ minWidth: 20, height: 20, borderRadius: 10, backgroundColor: A.orange, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 }}><Text variant="micro" weight="700" style={{ color: '#fff' }}>{chips.length}</Text></View> : null}
        </Pressable>
        <TmSeg value={value.kind ?? 'all'} options={[{ value: 'all', label: 'Everyone' }, { value: 'customer', label: 'Customers' }, { value: 'lead', label: 'Leads' }]} onChange={(kind) => set({ kind })} />
      </View>
      {chips.length ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
          {chips.map((c, i) => (
            <Pressable key={c.label + i} onPress={() => set(c.clear)} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingLeft: 12, paddingRight: 8, paddingVertical: 5, borderRadius: 999, backgroundColor: A.orangeSoft }}>
              <Text variant="caption" weight="600" style={{ color: A.orangeDark }} numberOfLines={1}>{c.label}</Text>
              <X size={13} color={A.orangeDark} />
            </Pressable>
          ))}
          <Pressable onPress={startOver}><Text variant="caption" weight="600" tone="muted"> Clear all</Text></Pressable>
        </View>
      ) : null}

      <Sheet open={open} onClose={() => setOpen(false)} title="All filters" subtitle="Pick as many as you like, then apply."
        footer={<View style={{ flexDirection: 'row', gap: 10 }}><TmButton variant="outline" title="Clear all" onPress={() => setD({ kind: 'all', q: value.q })} style={{ flex: 1 }} /><TmButton title="Apply filters" onPress={apply} style={{ flex: 2 }} /></View>}>
        <View style={{ gap: 18 }}>
          <View style={{ gap: 6 }}>
            <Text weight="700">Joined between</Text>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <TmDate label="From" value={d.from ?? ''} onChange={(from) => dset({ from })} max={d.to || undefined} />
              <TmDate label="To" value={d.to ?? ''} onChange={(to) => dset({ to })} min={d.from || undefined} />
            </View>
          </View>
          <MultiList title="Services" search options={services.map((s) => ({ value: s.name, label: s.name, hint: `${s.active} active` }))} value={d.services ?? []} onChange={(services) => dset({ services, service: '' })} maxHeight={260} />
          <View style={{ gap: 6 }}>
            <Text weight="700">Status of the service</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {STATUSES.map((s) => <Chip key={s} label={s === 'all' ? 'Any' : cap(s)} selected={(d.status ?? 'all') === s} onPress={() => dset({ status: s })} small />)}
            </View>
          </View>
          <View style={{ gap: 6 }}>
            <Text weight="700">Validity of the service</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {VALIDITY.map(([v, l]) => {
                const on = (d.validity ?? []).includes(v);
                return <Chip key={v} label={l} selected={on} small onPress={() => dset({ validity: on ? (d.validity ?? []).filter((x) => x !== v) : [...(d.validity ?? []), v] })} />;
              })}
            </View>
          </View>
          <MultiList title="Leave out people who own" search options={services.map((s) => ({ value: s.name, label: s.name }))} value={d.exclude ?? []} onChange={(exclude) => dset({ exclude })} maxHeight={180} />
          <PickField label="Zoom session" value={d.webinar ?? ''} placeholder="Any session" clearLabel="Any session" options={(wq.data?.rows ?? []).map((w) => ({ value: w.id, label: w.title || w.id, hint: `${w.registrants} registered` }))} onPick={(webinar) => dset({ webinar })} />
          <MultiList title="Countries" options={countries.map(([c, n]) => ({ value: c, label: c, hint: String(n) }))} value={d.countries ?? []} onChange={(c) => dset({ countries: c, country: '' })} maxHeight={160} />
          {tags.length ? <MultiList title="Tags" options={tags.map(([t, n]) => ({ value: t, label: t, hint: String(n) }))} value={d.tags ?? []} onChange={(t) => dset({ tags: t, tag: '' })} maxHeight={160} /> : null}
          <View style={{ gap: 6 }}>
            <Text weight="700">Customer source</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {([['all', 'Any'], ['organic', 'From TagMango'], ['imported', 'Imported by CSV']] as const).map(([v, l]) => <Chip key={v} label={l} selected={(d.source ?? 'all') === v} small onPress={() => dset({ source: v })} />)}
            </View>
          </View>
          <Pressable onPress={() => dset({ noService: !d.noService })} hitSlop={10} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 32 }}>
            <TmCheck on={!!d.noService} onPress={() => dset({ noService: !d.noService })} />
            <Text style={{ flex: 1 }}>Only people who never purchased</Text>
          </Pressable>
        </View>
      </Sheet>
    </View>
  );
}

export const describeFilter = (f: TmFilter) => {
  if (f.ids?.length) return `${f.ids.length} selected ${f.ids.length === 1 ? 'person' : 'people'}`;
  const bits = pieces(f).map((p) => p.label);
  if (f.q) bits.push(`“${f.q}”`);
  return bits.length ? bits.join(' · ') : 'Everyone';
};

const styles = StyleSheet.create({
  tab: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  pick: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, paddingHorizontal: 12, minHeight: 44 },
  opt: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
});
