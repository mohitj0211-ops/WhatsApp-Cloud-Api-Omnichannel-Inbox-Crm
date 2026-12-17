/** Small shared pieces for the TagMango product screens. */
import { useQuery } from '@tanstack/react-query';
import { ChevronDown } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { FlatList, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Chip, ChipRow, SearchField, Sheet, Text } from '@/components/ui';
import { tagmangoEnabled, tmFilters, tmKeys, tmStatus, tmWebinars, type TmFilter, type TmService } from '@/services/tagmango';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';

export const useTmChannel = () => useWhatsAppConfig().channelId;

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
        <Text variant="h3">{title}</Text>
        {right}
      </View>
      {children}
    </View>
  );
}

/** Product tabs, one scrolling line. */
export function Tabs<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  const { colors } = useTheme();
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 6 }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} onPress={() => onChange(o.value)} style={[styles.tab, { backgroundColor: on ? colors.primary : colors.surfaceAlt }]}>
            <Text variant="caption" weight="700" style={{ color: on ? '#fff' : colors.textMuted }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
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

/** The one filter every part of the product uses: who, by service, status, tag, country, webinar. */
export function FilterEditor({ value, onChange, compact }: { value: TmFilter; onChange: (f: TmFilter) => void; compact?: boolean }) {
  const channelId = useTmChannel();
  const fq = useQuery({ queryKey: tmKeys.filters(channelId), queryFn: () => tmFilters(channelId!), enabled: !!channelId, staleTime: 15000 });
  const wq = useQuery({ queryKey: tmKeys.webinars(channelId), queryFn: () => tmWebinars(channelId!), enabled: !!channelId, staleTime: 15000 });
  const set = (p: Partial<TmFilter>) => onChange({ ...value, ...p });
  const tags = Object.entries(fq.data?.tags ?? {}).sort((a, b) => b[1] - a[1]).slice(0, 14);
  const countries = Object.entries(fq.data?.countries ?? {}).sort((a, b) => b[1] - a[1]).slice(0, 8);
  return (
    <View style={{ gap: 10 }}>
      {compact ? null : <SearchField value={value.q ?? ''} onChangeText={(q) => set({ q })} placeholder="Search name, phone or email" />}
      <ChipRow>
        {(['all', 'customer', 'lead'] as const).map((k) => <Chip key={k} label={k === 'all' ? 'Everyone' : k === 'customer' ? 'Customers' : 'Leads'} selected={(value.kind ?? 'all') === k} onPress={() => set({ kind: k })} />)}
        <Chip label="Never purchased" selected={!!value.noService} onPress={() => set({ noService: !value.noService })} />
      </ChipRow>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        <PickField label="Service" value={value.service ?? ''} placeholder="Any service" clearLabel="Any service" options={(fq.data?.services ?? []).map((s) => ({ value: s.name, label: s.name, hint: `${s.active} active` }))} onPick={(service) => set({ service })} />
        <PickField label="Zoom session" value={value.webinar ?? ''} placeholder="Any session" clearLabel="Any session" options={(wq.data?.rows ?? []).map((w) => ({ value: w.id, label: w.title || w.id, hint: `${w.registrants} registered` }))} onPick={(webinar) => set({ webinar })} />
      </View>
      <ChipRow>
        {['all', 'active', 'expired', 'pending', 'failed', 'refunded'].map((s) => <Chip key={s} label={s === 'all' ? 'Any status' : s[0].toUpperCase() + s.slice(1)} selected={(value.status ?? 'all') === s} onPress={() => set({ status: s })} small />)}
      </ChipRow>
      {tags.length ? <ChipRow>{tags.map(([t, n]) => <Chip key={t} label={`${t} · ${n}`} selected={value.tag === t} onPress={() => set({ tag: value.tag === t ? '' : t })} small tone="accent" />)}</ChipRow> : null}
      {countries.length > 1 ? <ChipRow>{countries.map(([c, n]) => <Chip key={c} label={`${c} · ${n}`} selected={value.country === c} onPress={() => set({ country: value.country === c ? '' : c })} small />)}</ChipRow> : null}
    </View>
  );
}

export const describeFilter = (f: TmFilter) => {
  const bits: string[] = [];
  if (f.kind && f.kind !== 'all') bits.push(f.kind === 'customer' ? 'customers' : 'leads');
  if (f.service) bits.push(f.service);
  if (f.status && f.status !== 'all') bits.push(f.status);
  if (f.webinar) bits.push('registered for a Zoom session');
  if (f.tag) bits.push(`tag ${f.tag}`);
  if (f.country) bits.push(f.country);
  if (f.noService) bits.push('never purchased');
  if (f.q) bits.push(`“${f.q}”`);
  return bits.length ? bits.join(' · ') : 'Everyone';
};

const styles = StyleSheet.create({
  tab: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  pick: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, paddingHorizontal: 12, minHeight: 44 },
  opt: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
});
