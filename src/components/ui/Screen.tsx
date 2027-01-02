import { createContext, useContext, useEffect, useRef, type PropsWithChildren, type ReactNode } from 'react';
import { Platform, Pressable, RefreshControl, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ArrowLeft } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { router, usePathname } from 'expo-router';
import { goBack } from '@/lib/nav';

import { useTabBarInset } from '@/components/navigation/FloatingTabBar';
import { usePullRefresh } from '@/hooks/usePullRefresh';
import { ThemeToggle } from '@/components/ui/ThemeToggle';
import { Hero } from '@/components/ui/Hero';
import { useTheme } from '@/theme/ThemeProvider';
import { Text } from './Text';
import { KeyboardFooter } from './KeyboardFooter';
import { PageActions, type PageAction } from './PageHeader';
import { rtlFlip } from '@/lib/rtl';
import { useDesktop } from '@/hooks/useDesktop';

type Props = PropsWithChildren<{
  title?: string;
  subtitle?: string;
  back?: boolean;
  /** Runs instead of the plain "go back" (e.g. to ask about unsaved changes, or to go to the section's list after a refresh). */
  onBack?: () => void;
  /** Hide the back button even when the navigator could go back (e.g. a true entry point). */
  hideBack?: boolean;
  right?: ReactNode;
  scroll?: boolean;
  padded?: boolean;
  /** Desktop web: use the full width (boards, tables) instead of a centred column. */
  wide?: boolean;
  /** Desktop web: the centred column's width (default 880; detail pages with columns use more). */
  maxWidth?: number;
  style?: StyleProp<ViewStyle>;
  /** Content pinned to the bottom (CTA bar). */
  footer?: ReactNode;
  /** Desktop web: how wide the footer's actions may be (default 380). */
  footerWidth?: number;
  /** When this changes, a scrolling screen goes back to the top (e.g. the next step of a wizard). */
  scrollKey?: string | number;
  /** Pull-to-refresh on a scrolling screen. */
  onRefresh?: () => unknown;
  edges?: ('top' | 'bottom')[];
  /** A main list page: the gradient header the other main pages (Inbox, Contacts…) have. */
  hero?: boolean;
  /** The page's one main action, shown as a solid button in the header. */
  action?: PageAction;
  /** Quieter header actions (icon buttons). */
  actions?: PageAction[];
}>;

/** Set by a layout that already offers the way out (the desktop settings menu): pages under it drop their back button. */
export const HideBackContext = createContext(false);

/** Desktop web: the pages the sidebar links to. They are top level there, so they need no back button. */
export const SidebarRootsContext = createContext<string[]>([]);

/** Page chrome: safe area, optional header with back button, optional scroll. */
export function Screen({
  title,
  subtitle,
  back,
  onBack,
  hideBack: hideBackProp,
  right,
  scroll,
  padded = true,
  wide = false,
  maxWidth,
  style,
  footer,
  footerWidth,
  scrollKey,
  children,
  edges = ['top'],
  onRefresh,
  hero = false,
  action,
  actions,
}: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const hideBack = useContext(HideBackContext);
  const roots = useContext(SidebarRootsContext);
  const pathname = usePathname();
  const desktop = useDesktop();
  const headerActions =
    action || actions?.length ? (
      <>
        <PageActions action={action} actions={actions} onHero={hero && !desktop} />
        {right}
      </>
    ) : (
      right
    );
  // Show a back button whenever the navigator can actually go back, unless a screen opts out.
  // An explicit `back` prop still wins (some screens force it on/off); otherwise it's automatic.
  const canGoBack = (() => { try { return router.canGoBack?.() ?? false; } catch { return false; } })();
  const wantBack = back ?? canGoBack;
  const showBack = wantBack && !hideBack && !hideBackProp && !(desktop && roots.includes(pathname));
  const pull = usePullRefresh(onRefresh ?? (() => undefined));
  const scroller = useRef<{ scrollTo: (o: { y: number; animated: boolean }) => void } | null>(null);
  useEffect(() => {
    if (scrollKey !== undefined) scroller.current?.scrollTo({ y: 0, animated: false });
  }, [scrollKey]);
  // The app-wide bottom bar sits over every screen; keep a little air above it.
  const bar = useTabBarInset();
  const clear = bar ? bar + 8 : 0;
  // Desktop web: pages keep a readable width, centred (`wide` pages such as boards use it all).
  const cap = desktop && !wide ? [styles.cap, maxWidth ? { maxWidth } : null] : null;
  const body = (
    <View style={[padded && styles.padded, padded && desktop && styles.paddedDesktop, styles.body, cap, style, !scroll && !footer && clear ? { paddingBottom: clear } : null]}>{children}</View>
  );
  const backButton = showBack ? (
    <Pressable
      onPress={() => (onBack ? onBack() : goBack())}
      hitSlop={12}
      accessibilityRole="button"
      accessibilityLabel={t('common.back')}
      style={({ hovered }: { hovered?: boolean; pressed?: boolean }) => [
        styles.backBtn,
        desktop && styles.backBtnDesktop,
        { backgroundColor: desktop && !hovered ? 'transparent' : colors.surface, borderColor: desktop && !hovered ? 'transparent' : colors.border },
      ]}
    >
      <ArrowLeft size={desktop ? 18 : 20} color={colors.text} style={rtlFlip()} />
    </Pressable>
  ) : null;
  const heroBack = showBack ? (
    <Pressable
      onPress={() => (onBack ? onBack() : goBack())}
      hitSlop={12}
      accessibilityRole="button"
      accessibilityLabel={t('common.back')}
      style={({ pressed }: { pressed?: boolean }) => [styles.heroBack, { backgroundColor: desktop ? colors.surfaceAlt : colors.heroGlass, opacity: pressed ? 0.7 : 1 }]}
    >
      <ArrowLeft size={desktop ? 18 : 20} color={desktop ? colors.text : colors.onHero} style={rtlFlip()} />
    </Pressable>
  ) : null;
  return (
    <View
      style={[
        styles.root,
        {
          backgroundColor: colors.background,
          paddingTop: edges.includes('top') && !hero ? insets.top : 0,
          paddingBottom: edges.includes('bottom') ? insets.bottom : 0,
        },
      ]}
    >
      {hero && title ? (
        <Hero title={title} subtitle={subtitle} left={heroBack} right={headerActions} />
      ) : title || showBack || headerActions ? (
        <View style={[styles.header, desktop && styles.headerDesktop, cap]}>
          {backButton}
          <View style={{ flex: 1 }}>
            {title ? (
              // Phones: one line, shrinking a little beside a header button instead of wrapping (the web can't shrink to fit, so it wraps).
              <Text variant="h1" numberOfLines={Platform.OS === 'web' ? undefined : 1} adjustsFontSizeToFit minimumFontScale={0.75} accessibilityRole="header">
                {title}
              </Text>
            ) : null}
            {subtitle ? (
              <Text variant="caption" tone="muted">
                {subtitle}
              </Text>
            ) : null}
          </View>
          {headerActions}
          {/* Phones switch theme from More → Appearance. */}
          {title && desktop ? <ThemeToggle /> : null}
        </View>
      ) : null}
      {scroll ? (
        <ScrollView
          ref={scroller as never}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: footer ? 32 : clear + 32 }}
          showsVerticalScrollIndicator={false}
          refreshControl={
            onRefresh ? (
              <RefreshControl refreshing={pull.refreshing} onRefresh={() => void pull.onRefresh()} tintColor={colors.primary} colors={[colors.primary]} />
            ) : undefined
          }
        >
          {body}
        </ScrollView>
      ) : (
        body
      )}
      {footer ? (
        <KeyboardFooter bottomInset={clear ? 0 : insets.bottom}>
          <View
            style={[
              styles.footer,
              {
                paddingBottom: clear ? clear + 8 : Math.max(insets.bottom, 12),
                backgroundColor: colors.surface,
                borderTopColor: colors.border,
              },
            ]}
          >
            {/* Desktop: an action bar, its buttons at the end at a normal width, not across the page. */}
            <View style={[cap, desktop && styles.footerDesktop]}>
              <View style={desktop ? [styles.footerActions, footerWidth ? { width: footerWidth } : null] : undefined}>{footer}</View>
            </View>
          </View>
        </KeyboardFooter>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  cap: { width: '100%', maxWidth: 880, alignSelf: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 14,
  },
  headerDesktop: { paddingHorizontal: 24, paddingTop: 22, paddingBottom: 18 },
  paddedDesktop: { paddingHorizontal: 24 },
  backBtnDesktop: { width: 36, height: 36, borderRadius: 10 },
  heroBack: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { flex: 1 },
  padded: { paddingHorizontal: 16 },
  footerDesktop: { alignItems: 'flex-end' },
  footerActions: { width: 380, maxWidth: '100%' },
  footer: {
    paddingHorizontal: 16,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
});
