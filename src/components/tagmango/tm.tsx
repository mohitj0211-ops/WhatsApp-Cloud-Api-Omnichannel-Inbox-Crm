/** TagMango look for the Tag Mango product: their orange, black buttons, Poppins, solid status pills, table lists. */
import { createContext, createElement, useContext, useEffect, useState, type ReactNode } from 'react';
import { Check, ChevronDown, ChevronUp, Minus, X } from 'lucide-react-native';
import { ActivityIndicator, Animated, Image, Modal, Platform, Pressable, ScrollView, StyleSheet, View, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';

import { Text } from '@/components/ui';
import { useDesktop } from '@/hooks/useDesktop';
import { useTheme } from '@/theme/ThemeProvider';

export const TM = {
  orange: '#F2681C',
  orangeDark: '#B84305',
  orangeSoft: '#FDEBDD',
  green: '#1F9D45',
  amber: '#E8920C',
  red: '#D92D20',
  grey: '#6B7280',
  violet: '#7C3AED',
  blue: '#0B8EE0',
};

/**
 * When TagMango lists are shown inside the app's own pages (the Contacts tab), they take the app's
 * colour instead of TagMango orange, so the page reads as one product. The TagMango page keeps orange.
 */
const PlainCtx = createContext(false);
export function TmPlain({ children }: { children: ReactNode }) {
  return <PlainCtx.Provider value>{children}</PlainCtx.Provider>;
}
export function useTmAccent() {
  const plain = useContext(PlainCtx);
  const { colors } = useTheme();
  return plain
    ? { orange: colors.primary, orangeDark: colors.primary, orangeSoft: colors.primarySoft, onOrange: colors.onPrimary }
    : { orange: TM.orange, orangeDark: TM.orangeDark, orangeSoft: TM.orangeSoft, onOrange: '#fff' };
}

/** Loads Poppins for the whole page while the Tag Mango screens are open (web only). */
export function useTmFont() {
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    if (!document.getElementById('tm-font')) {
      const link = document.createElement('link');
      link.id = 'tm-font'; link.rel = 'stylesheet';
      link.href = 'https://fonts.googleapis.com/css2?family=Poppins:wght@400;500;600;700&display=swap';
      document.head.appendChild(link);
    }
    const st = document.createElement('style');
    st.id = 'tm-font-css';
    st.textContent = '#root, #root * { font-family: Poppins, system-ui, -apple-system, "Segoe UI", sans-serif !important; }';
    document.head.appendChild(st);
    return () => { st.remove(); };
  }, []);
}
export const tmRoot = Platform.OS === 'web' ? ({ dataSet: { tm: '1' } } as object) : {};

type BtnProps = Omit<PressableProps, 'style' | 'children'> & {
  title?: string; variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'success' | 'whatsapp' | 'outline' | 'light'; size?: 'sm' | 'md' | 'lg'; loading?: boolean; style?: StyleProp<ViewStyle>; full?: boolean; children?: ReactNode;
};
/** Orange primary, black secondary, like TagMango's own dashboard. Same props as the app Button. */
export function TmButton({ title, variant = 'primary', size = 'md', loading, style, disabled, onPress, full, children, ...rest }: BtnProps) {
  const A = useTmAccent();
  const { colors } = useTheme();
  const h = size === 'sm' ? 34 : size === 'lg' ? 48 : 40;
  const look = (() => {
    switch (variant) {
      case 'primary': case 'success': case 'whatsapp': return { bg: A.orange, fg: A.onOrange, border: A.orange };
      case 'secondary': return { bg: colors.text, fg: colors.background, border: colors.text };
      case 'danger': return { bg: TM.red, fg: '#fff', border: TM.red };
      case 'outline': case 'light': return { bg: 'transparent', fg: colors.text, border: colors.border };
      default: return { bg: 'transparent', fg: A.orange, border: 'transparent' };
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
  const A = useTmAccent();
  const { colors } = useTheme();
  const t = { neutral: [colors.surfaceAlt, colors.textMuted], primary: [A.orangeSoft, A.orangeDark], success: [colors.successSoft, colors.success], warning: [colors.warningSoft, colors.warning], danger: [colors.dangerSoft, colors.danger], accent: [colors.accentSoft, colors.accent] }[tone];
  const bg = selected ? A.orange : t[0]; const fg = selected ? A.onOrange : t[1];
  const body = (
    <View style={[{ paddingHorizontal: small ? 9 : 13, paddingVertical: small ? 3 : 6, borderRadius: 999, backgroundColor: bg }, style]}>
      <Text variant={small ? 'micro' : 'caption'} weight="600" style={{ color: fg }}>{label}</Text>
    </View>
  );
  return onPress ? <Pressable onPress={onPress}>{body}</Pressable> : body;
}

/** Status pill: solid green when active, calmer soft tints for the rest. */
export function TmPill({ label, kind }: { label: string; kind: 'active' | 'pending' | 'failed' | 'expired' | 'refunded' | 'info' }) {
  const solid = kind === 'active';
  const c = { active: TM.green, pending: '#B26A00', failed: '#B42318', expired: '#4B5563', refunded: '#5B21B6', info: '#0B6FB0' }[kind];
  const tint = { active: TM.green, pending: TM.amber, failed: TM.red, expired: TM.grey, refunded: TM.violet, info: TM.blue }[kind];
  return (
    <View style={{ backgroundColor: solid ? tint : tint + '22', borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3, alignSelf: 'flex-start' }}>
      <Text variant="caption" weight="600" style={{ color: solid ? '#fff' : c, letterSpacing: 0 }}>{label}</Text>
    </View>
  );
}

/** A big number with a label, an icon and a soft tint. */
export function TmStat({ label, value, sub, color = TM.orange, icon, onPress }: { label: string; value: string; sub?: string; color?: string; icon?: ReactNode; onPress?: () => void }) {
  const { colors } = useTheme();
  const body = (
    <View style={{ backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 16, padding: 16, gap: 10, ...(Platform.OS === 'web' ? ({ boxShadow: '0 1px 2px rgba(16,24,40,0.04), 0 4px 14px rgba(16,24,40,0.04)' } as object) : null) }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: color + '1F', alignItems: 'center', justifyContent: 'center' }}>{icon ?? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: color }} />}</View>
        <Text variant="caption" tone="muted" style={{ flex: 1 }}>{label}</Text>
      </View>
      <Text variant="h2" weight="700" style={{ color }}>{value}</Text>
      {sub ? <Text variant="micro" tone="muted" numberOfLines={2}>{sub}</Text> : null}
    </View>
  );
  return <View style={{ flexGrow: 1, flexBasis: 170 }}>{onPress ? <Pressable onPress={onPress}>{body}</Pressable> : body}</View>;
}

/** A round-cornered checkbox; `partial` shows a dash. */
export function TmCheck({ on, partial, onPress, size = 22 }: { on: boolean; partial?: boolean; onPress: () => void; size?: number }) {
  const A = useTmAccent();
  const { colors } = useTheme();
  const filled = on || partial;
  return (
    <Pressable onPress={onPress} hitSlop={8} accessibilityRole="checkbox" accessibilityState={{ checked: on }} style={{ width: size, height: size, borderRadius: 6, borderWidth: 1.5, borderColor: filled ? A.orange : colors.border, backgroundColor: filled ? A.orange : colors.surface, alignItems: 'center', justifyContent: 'center' }}>
      {partial && !on ? <Minus size={size - 6} color="#fff" strokeWidth={3} /> : on ? <Check size={size - 6} color="#fff" strokeWidth={3} /> : null}
    </Pressable>
  );
}

/** Product tabs as an underlined strip, one scrolling line. */
export function TmTabs<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  const A = useTmAccent();
  const { colors } = useTheme();
  const desktop = useDesktop();
  const fade = Platform.OS === 'web' ? ({ backgroundImage: `linear-gradient(to right, transparent, ${colors.background})` } as object) : { backgroundColor: 'transparent' };
  return (
    <View style={{ borderBottomWidth: 1, borderBottomColor: colors.border }}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 22 }}>
        {options.map((o) => {
          const on = o.value === value;
          return (
            <Pressable key={o.value} onPress={() => onChange(o.value)} style={{ paddingVertical: 12, borderBottomWidth: 3, borderBottomColor: on ? A.orange : 'transparent', marginBottom: -1 }}>
              <Text variant="caption" weight={on ? '700' : '500'} style={{ color: on ? A.orange : colors.textMuted }}>{o.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>
      {desktop ? null : <View pointerEvents="none" style={[{ position: 'absolute', right: 0, top: 0, bottom: 0, width: 36 }, fade]} />}
    </View>
  );
}

export const TM_LOGO = 'https://docs.tagmango.com/logo.webp';
/** TagMango's own logo; falls back to a "T" if the image cannot load. */
export function TmLogo({ size = 40 }: { size?: number }) {
  const [bad, setBad] = useState(false);
  return (
    <View style={{ width: size, height: size, borderRadius: size * 0.3, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }}>
      {bad ? <Text weight="700" style={{ color: TM.orange, fontSize: size * 0.5 }}>T</Text> : <Image source={{ uri: TM_LOGO }} onError={() => setBad(true)} style={{ width: size * 0.82, height: size * 0.82 }} resizeMode="contain" accessibilityLabel="TagMango" />}
    </View>
  );
}

/** The product banner: logo, name and a few live numbers as chips. */
export function TmBanner({ title, chips, note }: { title: string; chips?: string[]; note?: string }) {
  const grad = Platform.OS === 'web' ? ({ backgroundImage: 'linear-gradient(120deg, #F2681C 0%, #F78B3E 60%, #FFB067 100%)' } as object) : { backgroundColor: TM.orange };
  return (
    <View style={[{ borderRadius: 18, paddingVertical: 12, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap', overflow: 'hidden' }, grad]}>
      <View style={{ position: 'absolute', right: -30, top: -50, width: 150, height: 150, borderRadius: 75, backgroundColor: 'rgba(255,255,255,0.14)' }} />
      <TmLogo size={40} />
      <View style={{ flex: 1, minWidth: 160 }}>
        <Text variant="h3" weight="700" style={{ color: '#fff' }}>{title}</Text>
        {note ? <Text variant="micro" style={{ color: 'rgba(255,255,255,0.92)' }}>{note}</Text> : null}
      </View>
      <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
        {(chips ?? []).map((c) => (
          <View key={c} style={{ backgroundColor: 'rgba(255,255,255,0.22)', borderRadius: 999, paddingHorizontal: 11, paddingVertical: 4 }}>
            <Text variant="micro" weight="600" style={{ color: '#fff' }}>{c}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

/** Header row of a table. Columns with a `key` can be sorted. */
export function TmTableHead({ cols, lead, sort, onSort }: { cols: { label: string; flex: number; align?: 'left' | 'right'; key?: string }[]; lead?: ReactNode; sort?: { key: string; dir: 'asc' | 'desc' }; onSort?: (key: string) => void }) {
  const A = useTmAccent();
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, paddingVertical: 10, backgroundColor: colors.surfaceAlt, borderTopLeftRadius: 16, borderTopRightRadius: 16, borderBottomWidth: 1, borderBottomColor: colors.border }}>
      {lead}
      {cols.map((c) => {
        const on = !!c.key && sort?.key === c.key;
        const label = (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, justifyContent: c.align === 'right' ? 'flex-end' : 'flex-start' }}>
            <Text variant="caption" weight="600" tone={on ? 'default' : 'muted'} style={on ? { color: A.orangeDark } : undefined}>{c.label}</Text>
            {on ? (sort?.dir === 'asc' ? <ChevronUp size={12} color={A.orangeDark} /> : <ChevronDown size={12} color={A.orangeDark} />) : null}
          </View>
        );
        return c.key && onSort ? <Pressable key={c.label} onPress={() => onSort(c.key!)} style={{ flex: c.flex }}>{label}</Pressable> : <View key={c.label} style={{ flex: c.flex }}>{label}</View>;
      })}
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

/** A row that lights up under the mouse. */
export function TmRow({ onPress, style, children }: { onPress?: () => void; style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const { colors } = useTheme();
  const [hover, setHover] = useState(false);
  return (
    <Pressable onPress={onPress} onHoverIn={() => setHover(true)} onHoverOut={() => setHover(false)} style={[style, hover ? { backgroundColor: colors.surfaceAlt } : null]}>
      {children}
    </Pressable>
  );
}

/** Two or three options as one rounded switch. */
export function TmSeg<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  const A = useTmAccent();
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', backgroundColor: colors.surfaceAlt, borderRadius: 12, padding: 3, alignSelf: 'flex-start' }}>
      {options.map((o) => {
        const on = o.value === value;
        return (
          <Pressable key={o.value} onPress={() => onChange(o.value)} style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, backgroundColor: on ? colors.surface : 'transparent' }}>
            <Text variant="caption" weight={on ? '700' : '500'} style={{ color: on ? A.orangeDark : colors.textMuted }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A panel that slides in from the right (full screen on a phone). Same props as the app's Sheet. */
export function TmDrawer({ open, onClose, title, subtitle, footer, children }: { open: boolean; onClose: () => void; title?: string; subtitle?: string; footer?: ReactNode; children?: ReactNode }) {
  const { colors } = useTheme();
  const desktop = useDesktop();
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, flexDirection: 'row', justifyContent: 'flex-end', backgroundColor: 'rgba(15,15,15,0.45)' }}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <View style={{ width: desktop ? 480 : '100%', maxWidth: '100%', height: '100%', backgroundColor: colors.surface }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 20, paddingVertical: 16, borderBottomWidth: 1, borderBottomColor: colors.border }}>
            <View style={{ flex: 1 }}>
              <Text variant="h3" weight="700" numberOfLines={2}>{title}</Text>
              {subtitle ? <Text variant="caption" tone="muted" numberOfLines={2}>{subtitle}</Text> : null}
            </View>
            <Pressable onPress={onClose} hitSlop={10} accessibilityRole="button" accessibilityLabel="Close" style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.surfaceAlt, alignItems: 'center', justifyContent: 'center' }}><X size={18} color={colors.text} /></Pressable>
          </View>
          <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 20, gap: 16 }} keyboardShouldPersistTaps="handled">{children}</ScrollView>
          {footer ? <View style={{ padding: 16, borderTopWidth: 1, borderTopColor: colors.border }}>{footer}</View> : null}
        </View>
      </View>
    </Modal>
  );
}

/** Grey placeholder rows while something loads, so the page does not jump. */
export function TmLoading({ rows = 6 }: { rows?: number }) {
  const { colors } = useTheme();
  const [o] = useState(() => new Animated.Value(0.5));
  useEffect(() => {
    const a = Animated.loop(Animated.sequence([Animated.timing(o, { toValue: 1, duration: 700, useNativeDriver: true }), Animated.timing(o, { toValue: 0.5, duration: 700, useNativeDriver: true })]));
    a.start();
    return () => a.stop();
  }, [o]);
  return (
    <Animated.View style={{ opacity: o, gap: 10 }} accessibilityLabel="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <View key={i} style={{ height: 56, borderRadius: 14, backgroundColor: colors.surfaceAlt }} />
      ))}
    </Animated.View>
  );
}

/** Empty page with an icon and one or two clear next steps. */
export function TmEmpty({ icon, title, body, action, onAction }: { icon?: ReactNode; title: string; body?: string; action?: string; onAction?: () => void }) {
  const A = useTmAccent();
  return (
    <View style={{ alignItems: 'center', gap: 10, paddingVertical: 36, paddingHorizontal: 20 }}>
      <View style={{ width: 64, height: 64, borderRadius: 32, backgroundColor: A.orangeSoft, alignItems: 'center', justifyContent: 'center' }}>{icon ?? <TmLogo size={36} />}</View>
      <Text variant="h3" weight="700" center>{title}</Text>
      {body ? <Text tone="muted" center style={{ maxWidth: 460 }}>{body}</Text> : null}
      {action && onAction ? <TmButton title={action} onPress={onAction} style={{ marginTop: 6 }} /> : null}
    </View>
  );
}
