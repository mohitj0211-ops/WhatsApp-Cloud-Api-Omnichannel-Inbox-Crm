/**
 * Desktop menu rail: one icon button (and an optional badge). The rail widens while the
 * pointer is over it and every button then shows its name beside the icon;
 * the narrow rail keeps the pages wide the rest of the time.
 */
import { createContext, useContext, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';

/** Whether the rail is widened (pointer over it): buttons show their names. */
export const RailExpanded = createContext(false);

type Props = {
  label: string;
  /** A second line in the hover label (e.g. the wallet balance). */
  hint?: string;
  active?: boolean;
  badge?: number;
  /** A small dot instead of a count (e.g. a low wallet). */
  dot?: string;
  onPress: () => void;
  children: ReactNode;
};

export function RailButton({ label, hint, active, badge, dot, onPress, children }: Props) {
  const [hover, setHover] = useState(false);
  const expanded = useContext(RailExpanded);
  const { colors } = useTheme();
  // Unread and waiting counts use marigold: the one colour that means "needs you".
  const badgeStyle = [styles.badge, { backgroundColor: colors.signal, borderColor: colors.rail }];
  const dotEdge = { borderColor: colors.rail };
  const bar = active ? <View style={[styles.bar, { backgroundColor: '#FFFFFF' }]} /> : null;
  if (expanded)
    return (
      <Pressable
        onPress={onPress}
        onHoverIn={() => setHover(true)}
        onHoverOut={() => setHover(false)}
        accessibilityLabel={label}
        style={[styles.wide, active ? { backgroundColor: colors.railActive } : hover ? styles.hover : null]}
      >
        {bar}
        <View style={styles.wideIcon}>
          {children}
          {dot ? <View style={[styles.dot, dotEdge, { backgroundColor: dot, top: 2, end: 2 }]} /> : null}
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[styles.wideText, active ? { color: '#fff' } : null]} numberOfLines={1}>
            {label}
          </Text>
          {hint ? (
            <Text style={styles.tipHint} numberOfLines={1}>
              {hint}
            </Text>
          ) : null}
        </View>
        {badge && badge > 0 ? (
          <View style={[...badgeStyle, styles.wideBadge]}>
            <Text style={styles.badgeText}>{badge > 99 ? '99+' : badge}</Text>
          </View>
        ) : null}
      </Pressable>
    );
  return (
    <View style={{ position: 'relative', zIndex: hover ? 50 : 1 }}>
      <Pressable
        onPress={onPress}
        onHoverIn={() => setHover(true)}
        onHoverOut={() => setHover(false)}
        accessibilityLabel={label}
        style={[styles.btn, active ? { backgroundColor: colors.railActive } : hover ? styles.hover : null]}
      >
        {bar}
        {children}
        {badge && badge > 0 ? (
          <View style={badgeStyle}>
            <Text style={styles.badgeText}>{badge > 99 ? '99+' : badge}</Text>
          </View>
        ) : null}
        {dot ? <View style={[styles.dot, dotEdge, { backgroundColor: dot }]} /> : null}
      </Pressable>
      {hover ? (
        <View pointerEvents="none" style={styles.tip}>
          <Text style={styles.tipText} numberOfLines={1}>
            {label}
          </Text>
          {hint ? (
            <Text style={styles.tipHint} numberOfLines={1}>
              {hint}
            </Text>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wide: { height: 44, borderRadius: 12, flexDirection: 'row', alignItems: 'center', gap: 10, paddingStart: 0, paddingEnd: 10, alignSelf: 'stretch' },
  wideIcon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  wideText: { color: 'rgba(255,255,255,0.82)', fontSize: 13.5, fontWeight: '600', whiteSpace: 'nowrap' } as never,
  wideBadge: { position: 'relative', top: 0, end: 0 },
  btn: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  /** The selected section: a short white bar on the rail's edge. */
  bar: { position: 'absolute', start: -10, top: 12, bottom: 12, width: 3, borderRadius: 2 },
  hover: { backgroundColor: 'rgba(255,255,255,0.08)' },
  badge: {
    position: 'absolute',
    top: 3,
    end: 2,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
  },
  badgeText: { color: '#1F1300', fontSize: 9.5, fontWeight: '800' },
  dot: { position: 'absolute', top: 8, end: 8, width: 8, height: 8, borderRadius: 4, borderWidth: 1.5 },
  tip: {
    position: 'absolute',
    start: 52,
    top: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#10231E',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  tipText: { color: '#fff', fontSize: 12.5, fontWeight: '700', whiteSpace: 'nowrap' } as never,
  tipHint: { color: 'rgba(255,255,255,0.7)', fontSize: 11.5, marginTop: 1, whiteSpace: 'nowrap' } as never,
});
