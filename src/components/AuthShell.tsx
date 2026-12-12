/**
 * Shared frame for every auth screen (sign in, sign up, forgot password...).
 *
 * Phones: the WA Starbuz night sky on top (logo, headline, what the app does)
 * and the form card rising over it.
 * Wide screens: a split screen, the brand story on the left over the full
 * height of the window, the form card centred on the right.
 */
import { LinearGradient } from 'expo-linear-gradient';
import { ArrowLeft, Megaphone, MessageCircle, Users, type LucideIcon } from 'lucide-react-native';
import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BrandLogo, BrandMark, Reveal, StarField } from '@/components/Brand';
import { Text } from '@/components/ui';
import { useDesktop } from '@/hooks/useDesktop';
import { goBack } from '@/lib/nav';
import { rtlFlip } from '@/lib/rtl';
import { useTheme } from '@/theme/ThemeProvider';

type Props = {
  title: string;
  subtitle?: string;
  back?: boolean;
  /** Runs instead of plain `goBack()` (e.g. to cancel adding an account). */
  onBack?: () => void;
  children: ReactNode;
  footer?: ReactNode;
  showLogo?: boolean;
};

/** Native: keeps the focused field above the keyboard. Web: a plain scroll view (the browser does it). */
const Scroller = (Platform.OS === 'web' ? ScrollView : KeyboardAwareScrollView) as typeof KeyboardAwareScrollView;

const SKY = ['#020B24', '#05205A', '#0A47B8'] as const;

/** The three things WA Starbuz does, as clear glass pills. */
function Features({ stacked }: { stacked?: boolean }) {
  const { t } = useTranslation();
  const items: { Icon: LucideIcon; label: string; hint: string; tint: string }[] = [
    { Icon: MessageCircle, label: t('brand.featInbox'), hint: t('brand.featInboxHint'), tint: '#25D366' },
    { Icon: Users, label: t('brand.featCrm'), hint: t('brand.featCrmHint'), tint: '#9CC2FF' },
    { Icon: Megaphone, label: t('brand.featCampaigns'), hint: t('brand.featCampaignsHint'), tint: '#FFC857' },
  ];
  return (
    <View style={stacked ? { gap: 12 } : styles.pills}>
      {items.map(({ Icon, label, hint, tint }, i) => (
        <Reveal key={label} delay={320 + i * 90}>
          <View style={[styles.pill, stacked && styles.pillWide]}>
            <View style={[styles.pillIcon, { backgroundColor: `${tint}26` }]}>
              <Icon size={stacked ? 18 : 15} color={tint} />
            </View>
            <View style={{ flexShrink: 1 }}>
              <Text style={[styles.pillLabel, stacked && { fontSize: 16 }]}>{label}</Text>
              {stacked ? <Text style={styles.pillHint}>{hint}</Text> : null}
            </View>
          </View>
        </Reveal>
      ))}
    </View>
  );
}

export function AuthShell({ title, subtitle, back, onBack, children, footer, showLogo = true }: Props) {
  const { colors, radius, shadow } = useTheme();
  const insets = useSafeAreaInsets();
  const wide = useDesktop();
  const { t } = useTranslation();

  const backBtn = back ? (
    <Pressable onPress={onBack ?? (() => goBack())} hitSlop={10} style={[styles.back, { backgroundColor: colors.heroGlass }]}>
      <ArrowLeft size={20} color="#fff" style={rtlFlip()} />
    </Pressable>
  ) : null;

  const card = (
    <Reveal
      delay={wide ? 180 : 260}
      style={[
        styles.card,
        wide ? styles.cardWide : null,
        shadow.floating,
        { backgroundColor: colors.surface, borderRadius: radius.xl, borderColor: colors.border },
      ]}
    >
      {/* A thin brand line along the top of the card: royal blue into WhatsApp green. */}
      <LinearGradient colors={['#2E7BFF', '#0050C8', '#25D366']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.cardLine} />
      {children}
    </Reveal>
  );

  if (wide) {
    return (
      <View style={{ flex: 1, flexDirection: 'row', backgroundColor: colors.background }}>
        <LinearGradient colors={SKY} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.side}>
          <StarField dense />
          <View style={{ minHeight: 40 }}>{backBtn}</View>
          {showLogo ? (
            <Reveal>
              <BrandLogo height={52} light animated />
            </Reveal>
          ) : null}
          <View style={{ flex: 1, justifyContent: 'center', gap: 28, maxWidth: 520 }}>
            <Reveal delay={120}>
              <Text style={styles.sideTitle}>{t('brand.headline')}</Text>
            </Reveal>
            <Reveal delay={200}>
              <Text style={styles.sideSubtitle}>{t('brand.sub')}</Text>
            </Reveal>
            <Features stacked />
          </View>
          <Text style={styles.credit}>WA Starbuz · by Starbuzz Digimark</Text>
        </LinearGradient>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.formSide} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
          <View style={{ width: '100%', maxWidth: 460, gap: 18 }}>
            <Reveal delay={100} style={{ alignItems: 'center', gap: 10 }}>
              <View style={styles.halo}>
                <BrandMark size={64} animated />
              </View>
              <Text variant="h1" center>
                {title}
              </Text>
              {subtitle ? (
                <Text tone="muted" center style={{ fontSize: 15.5, lineHeight: 22 }}>
                  {subtitle}
                </Text>
              ) : null}
            </Reveal>
            {card}
            {footer ? <View style={styles.footer}>{footer}</View> : null}
          </View>
        </ScrollView>
      </View>
    );
  }

  return (
    // Phones: the focused field (email, password, code) is scrolled up above the keyboard.
    // The Android app draws edge to edge, so the window itself no longer shrinks for the keyboard.
    <Scroller
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ flexGrow: 1, paddingBottom: insets.bottom + 24 }}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
      bottomOffset={32}
    >
        <LinearGradient colors={SKY} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[styles.top, { paddingTop: insets.top + 14 }]}>
          <StarField dense />
          <View style={styles.topRow}>{backBtn}</View>
          {showLogo ? (
            <Reveal>
              <BrandLogo height={44} light animated />
            </Reveal>
          ) : null}
          <Reveal delay={120}>
            <Text variant="display" style={{ color: '#fff', marginTop: 20 }}>
              {title}
            </Text>
          </Reveal>
          {subtitle ? (
            <Reveal delay={220}>
              <Text style={{ color: 'rgba(255,255,255,0.86)', marginTop: 6, fontSize: 16, lineHeight: 23 }}>{subtitle}</Text>
            </Reveal>
          ) : null}
          <View style={{ marginTop: 16 }}>
            <Features />
          </View>
        </LinearGradient>
        {card}
        {footer ? <View style={styles.footer}>{footer}</View> : null}
    </Scroller>
  );
}

const styles = StyleSheet.create({
  top: { paddingHorizontal: 24, paddingBottom: 64, overflow: 'hidden' },
  topRow: { minHeight: 40, flexDirection: 'row', alignItems: 'center' },
  back: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  card: { marginHorizontal: 16, marginTop: -40, padding: 22, paddingTop: 26, gap: 14, overflow: 'hidden', borderWidth: StyleSheet.hairlineWidth },
  cardWide: { marginHorizontal: 0, marginTop: 0, padding: 28, paddingTop: 32 },
  cardLine: { position: 'absolute', top: 0, left: 0, right: 0, height: 4 },
  footer: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, paddingTop: 24, paddingHorizontal: 24, flexWrap: 'wrap' },
  side: { width: '46%', maxWidth: 680, minWidth: 420, paddingHorizontal: 56, paddingVertical: 40, overflow: 'hidden' },
  sideTitle: { color: '#FFFFFF', fontSize: 52, lineHeight: 58, fontWeight: '800', letterSpacing: -1 },
  sideSubtitle: { color: 'rgba(255,255,255,0.88)', fontSize: 19, lineHeight: 28 },
  credit: { color: 'rgba(255,255,255,0.55)', fontSize: 13, fontWeight: '600', letterSpacing: 0.4 },
  formSide: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 32, paddingVertical: 40 },
  halo: {
    padding: 10,
    borderRadius: 30,
    backgroundColor: 'rgba(46,123,255,0.12)',
    shadowColor: '#2E7BFF',
    shadowOpacity: 0.45,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 8 },
  },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 7,
    paddingStart: 7,
    paddingEnd: 12,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.10)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.22)',
  },
  pillWide: { borderRadius: 18, paddingVertical: 12, paddingStart: 12, paddingEnd: 18, gap: 14, alignSelf: 'flex-start' },
  pillIcon: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  pillLabel: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  pillHint: { color: 'rgba(255,255,255,0.72)', fontSize: 13.5, marginTop: 2 },
});
