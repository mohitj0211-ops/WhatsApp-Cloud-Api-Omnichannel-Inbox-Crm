/**
 * Deep-ink header used at the top of the main screens. Content sits on
 * the gradient in white; an optional `overlap` child (e.g. a stats card or a
 * search bar) floats half over the bottom edge for a layered, modern look.
 */
import { LinearGradient } from 'expo-linear-gradient';
import type { ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useDesktop } from '@/hooks/useDesktop';
import { BrandLogo, StarField } from '@/components/Brand';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { useTheme } from '@/theme/ThemeProvider';
import { Text } from './Text';

type Props = {
  title?: string;
  subtitle?: string;
  left?: ReactNode;
  right?: ReactNode;
  children?: ReactNode;
  /** Floats over the bottom edge of the gradient. */
  overlap?: ReactNode;
  style?: StyleProp<ViewStyle>;
  compact?: boolean;
  /** Rendered above the title row (e.g. the account pill). */
  top?: ReactNode;
};

export function Hero({ title, subtitle, left, right, children, overlap, style, compact, top }: Props) {
  const { colors, radius } = useTheme();
  // The theme already tints the header with the active account's colour.
  const gradient: [string, string] = [colors.heroFrom, colors.heroTo];
  const insets = useSafeAreaInsets();
  // Desktop web: a flat band under the sidebar, not a rounded phone header.
  const desktop = useDesktop();
  const round = desktop ? 0 : radius.xl;
  // Desktop: a calm, flat page header (title, actions, then the search/filters under it), so the
  // page's own content is what stands out. Phones keep the branded header.
  if (desktop)
    return (
      <View style={style}>
        <View style={[styles.flat, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
          {top}
          {title || left || right ? (
            <View style={styles.row}>
              {left}
              <View style={{ flex: 1 }}>
                {title ? (
                  <Text variant="h1" style={{ color: colors.text, fontSize: 22, lineHeight: 28 }} numberOfLines={1}>
                    {title}
                  </Text>
                ) : null}
                {subtitle ? (
                  <Text variant="caption" tone="muted" numberOfLines={1}>
                    {subtitle}
                  </Text>
                ) : null}
              </View>
              {right}
              {title ? <ThemeToggle /> : null}
            </View>
          ) : null}
          {children ? <View style={{ marginTop: 12 }}>{children}</View> : null}
          {overlap ? <View style={{ marginTop: 12 }}>{overlap}</View> : null}
        </View>
      </View>
    );
  return (
    <View style={style}>
      <LinearGradient
        colors={gradient}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={[
          styles.gradient,
          {
            paddingTop: insets.top + (compact ? 8 : desktop ? 14 : 10),
            paddingBottom: overlap ? (desktop ? 44 : 40) : compact ? 16 : desktop ? 22 : 16,
            borderBottomLeftRadius: round,
            borderBottomRightRadius: round,
          },
        ]}
      >
        <StarField />
        {/* Phones have no sidebar: the brand rides along at the top of each main page. */}
        {/* Phones: one slim line with the brand and, when the page has one, the account switcher. */}
        {!desktop && !compact && title ? (
          <View style={styles.brandRow}>
            <BrandLogo height={24} light animated tagline={false} />
            <View style={{ flex: 1 }} />
            {top}
          </View>
        ) : (
          top
        )}
        {title || left || right ? (
          <View style={styles.row}>
            {left}
            <View style={{ flex: 1 }}>
              {title ? (
                <Text variant={compact || !desktop ? 'h2' : 'h1'} style={[{ color: colors.onHero }, !desktop && !compact && styles.phoneTitle]} numberOfLines={1}>
                  {title}
                </Text>
              ) : null}
              {subtitle ? (
                <Text variant="caption" style={{ color: colors.onHeroMuted }} numberOfLines={1}>
                  {subtitle}
                </Text>
              ) : null}
            </View>
            {right}
            {/* Phones switch theme from More → Appearance. */}
            {title && desktop ? <ThemeToggle onHero /> : null}
          </View>
        ) : null}
        {children ? <View style={{ marginTop: 16 }}>{children}</View> : null}
      </LinearGradient>
      {overlap ? <View style={styles.overlap}>{overlap}</View> : null}
    </View>
  );
}

/** A translucent round button for use on the gradient. */
export function HeroButton({
  children,
  onPress,
  label,
  primary,
  phoneLabel,
}: {
  children: ReactNode;
  onPress?: () => void;
  /** What it does: shown beside the icon on wide screens, read out by screen readers everywhere. */
  label?: string;
  /** The page's main action: a solid white button. */
  primary?: boolean;
  /** Show the label on phones too. */
  phoneLabel?: boolean;
}) {
  const { colors } = useTheme();
  const desktop = useDesktop();
  const showText = !!label && (desktop || phoneLabel);
  return (
    <Pressable
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={label}
      {...(Platform.OS === 'web' && label ? ({ title: label } as object) : {})}
      style={({ pressed }) => [
        styles.heroBtn,
        showText && styles.heroBtnText,
        // Desktop's flat header: dark buttons (their icons are white), the main one white with a border.
        desktop
          ? { backgroundColor: primary ? colors.surface : colors.primaryStrong, borderWidth: primary ? 1 : 0, borderColor: colors.primaryText, height: 34, opacity: pressed ? 0.7 : 1 }
          : { backgroundColor: primary ? '#FFFFFF' : colors.heroGlass, opacity: pressed ? 0.7 : 1 },
      ]}
    >
      {children}
      {showText ? (
        <Text variant="caption" style={{ color: primary ? (desktop ? colors.primaryText : colors.primary) : colors.onHero, fontWeight: '800' }} numberOfLines={1}>
          {label}
        </Text>
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  gradient: { paddingHorizontal: 20, overflow: 'hidden' },
  flat: { paddingHorizontal: 20, paddingTop: 14, paddingBottom: 14, borderBottomWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  brandRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 10, gap: 8 },
  phoneTitle: { fontSize: 24, lineHeight: 30 },
  overlap: { marginTop: -32, paddingHorizontal: 16 },
  heroBtn: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroBtnText: { width: 'auto', paddingHorizontal: 12, flexDirection: 'row', gap: 6 },
});
