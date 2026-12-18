import { cloneElement, isValidElement, useEffect, type ReactElement, type ReactNode } from 'react';
import { AccessibilityInfo, ActivityIndicator, Animated, Easing, Pressable, StyleSheet, View, type StyleProp, type ViewProps, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme/ThemeProvider';
import { Button } from './Button';
import { Text } from './Text';

/** A horizontal line of things; any other View prop (accessibility, testID, layout handlers) passes through. */
export function Row({ children, style, gap = 8, ...rest }: Omit<ViewProps, 'style' | 'children'> & { children: ReactNode; style?: StyleProp<ViewStyle>; gap?: number }) {
  return (
    <View {...rest} style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>
      {children}
    </View>
  );
}

export function Spacer({ h = 12 }: { h?: number }) {
  return <View style={{ height: h }} />;
}

export function Divider({ inset = 0 }: { inset?: number }) {
  const { colors } = useTheme();
  return (
    <View
      style={{
        height: StyleSheet.hairlineWidth,
        backgroundColor: colors.border,
        marginStart: inset,
      }}
    />
  );
}

export function EmptyState({
  icon,
  title,
  body,
  action,
  onAction,
}: {
  icon?: ReactNode;
  title: string;
  body?: string;
  action?: string;
  onAction?: () => void;
}) {
  const { colors } = useTheme();
  // A calm tile in the soft main colour; the icon takes the main colour whatever the caller passed.
  const tinted = isValidElement(icon) ? cloneElement(icon as ReactElement<{ color?: string; size?: number }>, { color: colors.primaryText, size: 28 }) : icon;
  return (
    <View style={styles.empty}>
      {icon ? <View style={[styles.emptyIcon, { backgroundColor: colors.primarySoft }]}>{tinted}</View> : null}
      <Text variant="h2" center style={{ maxWidth: 360 }}>
        {title}
      </Text>
      {body ? (
        <Text tone="muted" center style={{ maxWidth: 340 }}>
          {body}
        </Text>
      ) : null}
      {action && onAction ? <Button title={action} onPress={onAction} style={{ marginTop: 12, alignSelf: 'center', minWidth: 200 }} /> : null}
    </View>
  );
}

export function Loading({ label }: { label?: string }) {
  const { colors } = useTheme();
  return (
    <View style={styles.loading}>
      <ActivityIndicator color={colors.primary} />
      {label ? (
        <Text variant="caption" tone="muted">
          {label}
        </Text>
      ) : null}
    </View>
  );
}

/** One shared, gentle pulse for every placeholder on screen, so they breathe together. */
const pulse = new Animated.Value(1);
let pulsing = 0;
let loop: Animated.CompositeAnimation | null = null;
const startPulse = () => {
  pulsing += 1;
  if (loop) return;
  loop = Animated.loop(
    Animated.sequence([
      Animated.timing(pulse, { toValue: 0.55, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    ]),
  );
  // Respect "reduce motion": placeholders then stay still.
  void AccessibilityInfo.isReduceMotionEnabled()
    .then((reduce) => {
      if (!reduce && loop && pulsing > 0) loop.start();
    })
    .catch(() => loop?.start());
};
const stopPulse = () => {
  pulsing = Math.max(0, pulsing - 1);
  if (pulsing === 0 && loop) {
    loop.stop();
    loop = null;
    pulse.setValue(1);
  }
};

export function Skeleton({ h = 16, w = '100%', r = 8, style }: { h?: number; w?: number | `${number}%`; r?: number; style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  useEffect(() => {
    startPulse();
    return stopPulse;
  }, []);
  return (
    <Animated.View
      style={[
        {
          height: h,
          width: w,
          borderRadius: r,
          backgroundColor: colors.skeleton,
          opacity: pulse,
        },
        style,
      ]}
    />
  );
}

export function SectionTitle({ title, action, onAction }: { title: string; action?: string; onAction?: () => void }) {
  return (
    <Row style={{ justifyContent: 'space-between', marginBottom: 8, marginTop: 4 }}>
      <Text variant="h3">{title}</Text>
      {action && onAction ? (
        <Pressable onPress={onAction} hitSlop={8}>
          <Text variant="caption" tone="primary">
            {action}
          </Text>
        </Pressable>
      ) : null}
    </Row>
  );
}

/** Round icon button used in headers and toolbars. */
export function IconButton({
  children,
  onPress,
  tone = 'neutral',
  size = 40,
  style,
  label,
}: {
  children: ReactNode;
  onPress?: () => void;
  /** What it does, for screen readers (it shows only an icon). */
  label?: string;
  tone?: 'neutral' | 'primary' | 'danger' | 'success';
  size?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const { colors } = useTheme();
  const bg = {
    neutral: colors.surfaceAlt,
    primary: colors.primarySoft,
    danger: colors.dangerSoft,
    success: colors.successSoft,
  }[tone];
  return (
    <Pressable
      onPress={onPress}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: pressed && tone === 'neutral' ? colors.surfacePressed : bg,
          alignItems: 'center',
          justifyContent: 'center',
          opacity: pressed && tone !== 'neutral' ? 0.75 : 1,
          transform: [{ scale: pressed ? 0.95 : 1 }],
        },
        style,
      ]}
    >
      {children}
    </Pressable>
  );
}

/** A labelled stat for summary strips (`6 · 55:46`). */
export function Stat({
  icon,
  value,
  label,
  tone = 'default',
}: {
  icon?: ReactNode;
  value: string;
  label?: string;
  tone?: 'default' | 'success' | 'danger' | 'primary' | 'warning';
}) {
  return (
    <Row gap={6}>
      {icon}
      <Text variant="bodyStrong" tone={tone}>
        {value}
      </Text>
      {label ? (
        <Text variant="caption" tone="faint">
          {label}
        </Text>
      ) : null}
    </Row>
  );
}

export function SegmentedControl<T extends string>({
  value,
  options,
  onChange,
}: {
  value: T;
  options: { value: T; label: string }[];
  onChange: (v: T) => void;
}) {
  const { colors, radius } = useTheme();
  return (
    <View style={[styles.segment, { backgroundColor: colors.surfaceAlt, borderRadius: radius.md }]}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            style={[
              styles.segmentItem,
              {
                borderRadius: radius.sm,
                backgroundColor: active ? colors.surface : 'transparent',
              },
              active && styles.segmentActive,
            ]}
          >
            <Text variant="caption" tone={active ? 'default' : 'muted'} weight={active ? '700' : '500'}>
              {o.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  empty: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 48,
    paddingHorizontal: 24,
  },
  emptyIcon: {
    width: 68,
    height: 68,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  loading: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 32,
  },
  segment: { flexDirection: 'row', padding: 3 },
  segmentItem: { flex: 1, paddingVertical: 8, alignItems: 'center' },
  segmentActive: {
    shadowColor: '#0B2A22',
    shadowOpacity: 0.1,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
});
