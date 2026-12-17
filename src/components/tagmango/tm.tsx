/** TagMango look for the Tag Mango product: their orange, black buttons, Poppins, solid status pills, table lists. */
import { createElement, useEffect, type ReactNode } from 'react';
import { Check, Minus } from 'lucide-react-native';
import { ActivityIndicator, Platform, Pressable, ScrollView, View, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';

import { Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';

export const TM = {
  orange: '#F2681C',
  orangeDark: '#D9540C',
  orangeSoft: '#FDEBDD',
  green: '#1F9D45',
  amber: '#E8920C',
  red: '#D92D20',
  grey: '#6B7280',
  violet: '#7C3AED',
  blue: '#0B8EE0',
};

/** Loads Poppins for the product screens (web only). */
export function useTmFont() {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined' || document.getElementById('tm-font')) return;
    const link = document.createElement('link');
    link.id = 'tm-font'; link.rel = 'stylesheet';
    link.href = 'https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&display=swap';
    document.head.appendChild(link);
    const st = document.createElement('style');
    st.id = 'tm-font-css';
    st.textContent = '[data-tm="1"], [data-tm="1"] * { font-family: Poppins, system-ui, -apple-system, "Segoe UI", sans-serif !important; }';
    document.head.appendChild(st);
  }, []);
}
export const tmRoot = Platform.OS === 'web' ? ({ dataSet: { tm: '1' } } as object) : {};

type BtnProps = Omit<PressableProps, 'style' | 'children'> & {
  title?: string; variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'success' | 'whatsapp' | 'outline' | 'light'; size?: 'sm' | 'md' | 'lg'; loading?: boolean; style?: StyleProp<ViewStyle>; full?: boolean; children?: ReactNode;
};
/** Orange primary, black secondary, like TagMango's own dashboard. Same props as the app Button. */
export function TmButton({ title, variant = 'primary', size = 'md', loading, style, disabled, onPress, full, children, ...rest }: BtnProps) {
  const { colors } = useTheme();
  const h = size === 'sm' ? 34 : size === 'lg' ? 48 : 40;
  const look = (() => {
    switch (variant) {
      case 'primary': case 'success': case 'whatsapp': return { bg: TM.orange, fg: '#fff', border: TM.orange };
      case 'secondary': return { bg: colors.text, fg: colors.background, border: colors.text };
      case 'danger': return { bg: TM.red, fg: '#fff', border: TM.red };
      case 'outline': case 'light': return { bg: 'transparent', fg: colors.text, border: colors.border };
      default: return { bg: 'transparent', fg: TM.orange, border: 'transparent' };
    }
  })();
  const off = disabled || loading;
  return (
    <Pressable
      accessibilityRole="button"
      disabled={off}
      onPress={onPress}
      style={[{ height: h, paddingHorizontal: size === 'sm' ? 14 : 18, borderRadius: 8, borderWidth: 1, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8, backgroundColor: look.bg, borderColor: look.border, opacity: off ? 0.45 : 1 }, full ? { alignSelf: 'stretch' } : null, style]}
      {...rest}>
      {loading ? <ActivityIndicator size="small" color={look.fg} /> : null}
      {title ? <Text variant="caption" weight="700" style={{ color: look.fg }}>{title}</Text> : children}
    </Pressable>
  );
}

/** Small filter / status chip: orange when selected. Same props as the app Chip. */
export function TmChip({ label, selected, tone = 'neutral', onPress, small, style }: { label: string; selected?: boolean; tone?: 'neutral' | 'primary' | 'success' | 'warning' | 'danger' | 'accent'; onPress?: () => void; small?: boolean; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  const t = { neutral: [colors.surfaceAlt, colors.textMuted], primary: [TM.orangeSoft, TM.orangeDark], success: ['#DCF5E4', '#17783A'], warning: ['#FDEFD3', '#9A5B00'], danger: ['#FDE3E0', '#B42318'], accent: ['#EDE7FD', '#5B21B6'] }[tone];
  const bg = selected ? TM.orange : t[0]; const fg = selected ? '#fff' : t[1];
  const body = (
    <View style={[{ paddingHorizontal: small ? 9 : 13, paddingVertical: small ? 3 : 6, borderRadius: 999, backgroundColor: bg }, style]}>
      <Text variant={small ? 'micro' : 'caption'} weight="600" style={{ color: fg }}>{label}</Text>
    </View>
  );
  return onPress ? <Pressable onPress={onPress}>{body}</Pressable> : body;
}

/** Solid uppercase status pill, like TagMango's ACTIVE. */
export function TmPill({ label, kind }: { label: string; kind: 'active' | 'pending' | 'failed' | 'expired' | 'refunded' | 'info' }) {
  const bg = { active: TM.green, pending: TM.amber, failed: TM.red, expired: TM.grey, refunded: TM.violet, info: TM.blue }[kind];
  return (
    <View style={{ backgroundColor: bg, borderRadius: 6, paddingHorizontal: 9, paddingVertical: 3, alignSelf: 'flex-start' }}>
      <Text variant="micro" weight="700" style={{ color: '#fff', letterSpacing: 0.4 }}>{label.toUpperCase()}</Text>
    </View>
  );
}

/** A big number with a label, an icon and a soft tint. */
export function TmStat({ label, value, color = TM.orange, icon, onPress }: { label: string; value: string; color?: string; icon?: ReactNode; onPress?: () => void }) {
  const { colors } = useTheme();
  const body = (
    <View style={{ backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 16, padding: 16, gap: 10, ...(Platform.OS === 'web' ? ({ boxShadow: '0 1px 2px rgba(16,24,40,0.04), 0 4px 14px rgba(16,24,40,0.04)' } as object) : null) }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: color + '1F', alignItems: 'center', justifyContent: 'center' }}>{icon ?? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color }} />}</View>
        <Text variant="caption" tone="muted" style={{ flex: 1 }}>{label}</Text>
      </View>
      <Text variant="h2" weight="700" style={{ color }}>{value}</Text>
    </View>
  );
  return <View style={{ flexGrow: 1, flexBasis: 170 }}>{onPress ? <Pressable onPress={onPress}>{body}</Pressable> : body}</View>;
}

/** A round-cornered checkbox; `partial` shows a dash. */
export function TmCheck({ on, partial, onPress, size = 20 }: { on: boolean; partial?: boolean; onPress: () => void; size?: number }) {
  const { colors } = useTheme();
  const filled = on || partial;
  return (
    <Pressable onPress={onPress} hitSlop={8} accessibilityRole="checkbox" accessibilityState={{ checked: on }} style={{ width: size, height: size, borderRadius: 6, borderWidth: 1.5, borderColor: filled ? TM.orange : colors.border, backgroundColor: filled ? TM.orange : colors.surface, alignItems: 'center', justifyContent: 'center' }}>
      {partial && !on ? <Minus size={size - 6} color="#fff" strokeWidth={3} /> : on ? <Check size={size - 6} color="#fff" strokeWidth={3} /> : null}
    </Pressable>
  );
}

/** Product tabs as an underlined strip, one scrolling line. */
export function TmTabs<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  const { colors } = useTheme();
  return (
    <View style={{ borderBottomWidth: 1, borderBottomColor: colors.border }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 22 }}>
        {options.map((o) => {
          const on = o.value === value;
          return (
            <Pressable key={o.value} onPress={() => onChange(o.value)} style={{ paddingVertical: 12, borderBottomWidth: 3, borderBottomColor: on ? TM.orange : 'transparent', marginBottom: -1 }}>
              <Text variant="caption" weight={on ? '700' : '500'} style={{ color: on ? TM.orange : colors.textMuted }}>{o.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
    </View>
  );
}

/** The product banner at the top of the dashboard. */
export function TmBanner({ title, subtitle, right }: { title: string; subtitle?: string; right?: ReactNode }) {
  const grad = Platform.OS === 'web' ? ({ backgroundImage: 'linear-gradient(120deg, #F2681C 0%, #F78B3E 55%, #FFB067 100%)' } as object) : { backgroundColor: TM.orange };
  return (
    <View style={[{ borderRadius: 20, padding: 20, flexDirection: 'row', alignItems: 'center', gap: 16, overflow: 'hidden' }, grad]}>
      <View style={{ position: 'absolute', right: -40, top: -60, width: 190, height: 190, borderRadius: 95, backgroundColor: 'rgba(255,255,255,0.14)' }} />
      <View style={{ position: 'absolute', right: 90, bottom: -80, width: 140, height: 140, borderRadius: 70, backgroundColor: 'rgba(255,255,255,0.10)' }} />
      <View style={{ width: 52, height: 52, borderRadius: 16, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' }}>
        <Text variant="h2" weight="700" style={{ color: TM.orange }}>T</Text>
      </View>
      <View style={{ flex: 1 }}>
        <Text variant="h3" weight="700" style={{ color: '#fff' }}>{title}</Text>
        {subtitle ? <Text variant="caption" style={{ color: 'rgba(255,255,255,0.92)' }}>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  );
}

/** Header row of a table. */
export function TmTableHead({ cols, lead }: { cols: { label: string; flex: number; align?: 'left' | 'right' }[]; lead?: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 10, backgroundColor: colors.surfaceAlt, borderTopLeftRadius: 16, borderTopRightRadius: 16, borderBottomWidth: 1, borderBottomColor: colors.border }}>
      {lead}
      {cols.map((c) => <Text key={c.label} variant="micro" weight="700" tone="muted" style={{ flex: c.flex, textAlign: c.align ?? 'left' }}>{c.label.toUpperCase()}</Text>)}
    </View>
  );
}
export function TmTable({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  return <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 16, backgroundColor: colors.surface, overflow: 'hidden', ...(Platform.OS === 'web' ? ({ boxShadow: '0 1px 2px rgba(16,24,40,0.04), 0 6px 20px rgba(16,24,40,0.05)' } as object) : null) }}>{children}</View>;
}

/** A date box: the browser's own calendar on the web, plain typing elsewhere. Value is YYYY-MM-DD. */
export function TmDate({ label, value, onChange, min, max }: { label: string; value: string; onChange: (v: string) => void; min?: string; max?: string }) {
  const { colors } = useTheme();
  return (
    <View style={{ flex: 1, gap: 4 }}>
      <Text variant="caption" tone="muted">{label}</Text>
      {Platform.OS === 'web' ? createElement('input', {
        type: 'date', value, min, max, onChange: (e: { target: { value: string } }) => onChange(e.target.value),
        style: { height: 44, borderRadius: 12, border: `1px solid ${colors.border}`, padding: '0 12px', fontSize: 15, background: colors.surface, color: colors.text, width: '100%', boxSizing: 'border-box', fontFamily: 'inherit' },
      }) : (
        <View style={{ height: 44, borderRadius: 12, borderWidth: 1, borderColor: colors.border, justifyContent: 'center', paddingHorizontal: 12 }}>
          <Text tone={value ? 'default' : 'faint'}>{value || 'YYYY-MM-DD'}</Text>
        </View>
      )}
    </View>
  );
}
