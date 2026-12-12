/**
 * Desktop menu rail: one icon button with its name in a small label beside it on hover
 * (and an optional badge), so the menu can be a narrow strip and the pages get the width.
 */
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui';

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
  return (
    <View style={{ position: 'relative', zIndex: hover ? 50 : 1 }}>
      <Pressable
        onPress={onPress}
        onHoverIn={() => setHover(true)}
        onHoverOut={() => setHover(false)}
        accessibilityLabel={label}
        style={[styles.btn, active ? styles.active : hover ? styles.hover : null]}
      >
        {children}
        {badge && badge > 0 ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>{badge > 99 ? '99+' : badge}</Text>
          </View>
        ) : null}
        {dot ? <View style={[styles.dot, { backgroundColor: dot }]} /> : null}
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
  btn: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  active: { backgroundColor: 'rgba(129,140,248,0.32)' },
  hover: { backgroundColor: 'rgba(255,255,255,0.09)' },
  badge: {
    position: 'absolute',
    top: 3,
    end: 2,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    paddingHorizontal: 4,
    backgroundColor: '#EF4444',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: '#03164A',
  },
  badgeText: { color: '#fff', fontSize: 9.5, fontWeight: '800' },
  dot: { position: 'absolute', top: 8, end: 8, width: 8, height: 8, borderRadius: 4, borderWidth: 1.5, borderColor: '#03164A' },
  tip: {
    position: 'absolute',
    start: 52,
    top: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: '#0F172A',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
  },
  tipText: { color: '#fff', fontSize: 12.5, fontWeight: '700', whiteSpace: 'nowrap' } as never,
  tipHint: { color: 'rgba(255,255,255,0.7)', fontSize: 11.5, marginTop: 1, whiteSpace: 'nowrap' } as never,
});
