/**
 * Web shell around every signed-in page.
 *
 * Desktop (≥ 900 px): a narrow dark menu of icons (names on hover) with the
 * account switcher, search, the work sections, and wallet, settings and profile
 * at the bottom;
 * contacts open in a panel that slides in from the right. Narrow windows get
 * the phone-style bottom strip. `flexDirection: 'row'` mirrors under RTL.
 */
import { LowWalletBanner } from '@/components/channels/LowWalletBanner';
import { Redirect, Stack, usePathname, useRouter, type Href } from 'expo-router';
import { AlertTriangle, Bot, Boxes, ChevronDown, ChevronUp, ClipboardList, Columns3, Database, Ellipsis, Layers, LayoutTemplate, Lightbulb, Megaphone, MessageCircle, Radio, Search, Settings, Sliders, Sparkles, Tags, Users, type LucideIcon } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';

import { SidebarRootsContext } from '@/components/ui/Screen';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';

import { AccountRailButton } from '@/components/accounts/AccountSwitcher';
import { BrandMark } from '@/components/Brand';
import { RailWallet } from '@/components/channels/SidebarWallet';
import { useErrorLog } from '@/services/errorsAdmin';
import { useFeatures } from '@/services/entitlement';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { RailButton, RailExpanded } from '@/components/navigation/RailTip';
import { ContactPanel } from '@/components/leads/ContactPanel';
import { ToastHost } from '@/components/ui/ToastHost';
import { HIDDEN } from '@/components/navigation/FloatingTabBar';
import { AppLockGate } from '@/components/accounts/AppLock';
import { Avatar, Text } from '@/components/ui';
import { useDesktop } from '@/hooks/useDesktop';
import { useAccountFromLink, useAppGuard, useEndAddingOutsideAuth } from '@/lib/authGuard';
import { useDefaultChannelSync } from '@/hooks/queries';
import { useOptOutSync } from '@/hooks/useOptOutSync';
import { unreadCount, useAccountInbox } from '@/services/inbox/store';
import { useAccountsStore } from '@/stores/accounts';
import { useAuthStore, useCan, useCanAny, useMyName } from '@/stores/auth';
import { usePageTitleStore } from '@/lib/pageTitle';
import { P } from '@/lib/permissions';
import { useTheme } from '@/theme/ThemeProvider';

type Item = { href: Href; match: string[]; label: string; Icon: LucideIcon; show: boolean };

const isActive = (path: string, match: string[]) => match.some((m) => (m === '/' ? path === '/' : path === m || path.startsWith(`${m}/`)));

export default function AppLayoutWeb() {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const wide = useDesktop();
  const pathname = usePathname();
  // Admins only (the log answers null for everyone else): problems from the website, app and server.
  const errorLog = useErrorLog();
  const errorsOpen = errorLog.data ? errorLog.data.entries.filter((e) => !e.resolved).length : 0;
  const router = useRouter();
  // A member sees the sections their role can open.
  const can = {
    contacts: useCan(P.contacts.list),
    chats: useCan(P.chats.list),
    campaigns: useCan(P.campaigns.list),
    channels: useCanAny([...P.channelsAny]),
    fields: useCan(P.fields.create),
  };
  // Hide features that aren't in the active channel's plan (defaults to all-on while loading).
  const feat = useFeatures(useWhatsAppConfig().channelId).features;
  const name = useMyName();
  const profile = useAuthStore((s) => s.profile);
  const guard = useAppGuard();
  useEndAddingOutsideAuth();
  useDefaultChannelSync();
  useOptOutSync();
  // Unread chats, as a badge on the phone strip's Inbox tab.
  const waiting = unreadCount(useAccountInbox(useAccountsStore((s) => s.activeId)));
  useAccountFromLink();
  // The rail widens with names while the pointer rests on it (a short delay so passing over it doesn't flicker).
  const [railOpen, setRailOpen] = useState(false);
  const railTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const railHover = (on: boolean) => {
    if (railTimer.current) clearTimeout(railTimer.current);
    railTimer.current = setTimeout(() => setRailOpen(on), on ? 180 : 120);
  };

  // Short windows: the menu list scrolls. A fade and a small arrow at the cut edge say so, the icons sit a
  // little closer together, and the section you are in is scrolled into view.
  const { height: winHeight } = useWindowDimensions();
  const compact = winHeight < 720;
  const railScroll = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const railBox = useRef({ view: 0, content: 0, y: 0 });
  const [railMore, setRailMore] = useState({ up: false, down: false });
  const railEdges = () => {
    const { view, content, y } = railBox.current;
    const up = y > 4;
    const down = view > 0 && content - view - y > 4;
    setRailMore((m) => (m.up === up && m.down === down ? m : { up, down }));
  };
  const onRailScroll = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    railBox.current.y = e.nativeEvent.contentOffset.y;
    railEdges();
  };
  useEffect(() => {
    if (!wide || typeof document === 'undefined') return;
    // After the page (and the rail's width) has settled; tried again later too, because on a first load or a
    // refresh the menu is not on screen yet.
    const bring = () => {
      const item = document.getElementById('rail-current');
      const box = (railScroll.current as unknown as { getScrollableNode?: () => HTMLElement | null } | null)?.getScrollableNode?.();
      if (!item || !box || !box.contains(item)) return;
      const a = item.getBoundingClientRect();
      const b = box.getBoundingClientRect();
      const pad = 28;
      if (a.top < b.top + pad) railScroll.current?.scrollTo({ y: Math.max(0, box.scrollTop + a.top - b.top - pad), animated: true });
      else if (a.bottom > b.bottom - pad) railScroll.current?.scrollTo({ y: box.scrollTop + a.bottom - b.bottom + pad, animated: true });
    };
    const timers = [60, 700, 2000, 5000].map((ms) => setTimeout(bring, ms));
    return () => timers.forEach(clearTimeout);
  }, [pathname, wide, winHeight]);

  // The menu, grouped by what you are doing: talking, who you talk to, reaching out, setup.
  const chat: Item[] = [{ href: '/(app)/(tabs)/inbox', match: ['/inbox', '/chat', '/'], label: t('tabs.inbox'), Icon: MessageCircle, show: can.chats }];
  const audience: Item[] = [
    { href: '/(app)/(tabs)/contacts', match: ['/contacts', '/lead', '/trash'], label: t('tabs.leads'), Icon: Users, show: can.contacts },
    { href: '/(app)/segments', match: ['/segments'], label: t('nav.segments'), Icon: Layers, show: can.contacts },
    { href: '/(app)/tags', match: ['/tags', '/settings/tags'], label: t('nav.tags'), Icon: Tags, show: can.contacts },
    { href: '/(app)/fields', match: ['/fields', '/settings/fields'], label: t('nav.fields'), Icon: Sliders, show: can.fields },
    { href: '/(app)/(tabs)/board', match: ['/board'], label: t('tabs.board'), Icon: Columns3, show: can.contacts },
  ];
  const marketing: Item[] = [
    { href: '/(app)/campaigns', match: ['/campaigns'], label: t('tabs.campaigns'), Icon: Megaphone, show: can.campaigns },
    { href: '/(app)/templates', match: ['/templates'], label: t('whatsapp.templates'), Icon: LayoutTemplate, show: can.channels },
    { href: '/(app)/forms', match: ['/forms'], label: 'Forms', Icon: ClipboardList, show: can.channels },
    { href: '/(app)/forms/submissions', match: ['/forms/submissions', '/forms/analytics'], label: 'Form CRM', Icon: Database, show: can.channels },
    { href: '/(app)/bots', match: ['/bots'], label: 'Bots', Icon: Bot, show: can.channels && feat.botBuilder },
    { href: '/(app)/agents', match: ['/agents'], label: 'AI agents', Icon: Sparkles, show: can.channels && feat.aiAgent },
  ];
  const setup: Item[] = [{ href: '/(app)/channels', match: ['/channels', '/whatsapp'], label: t('channels.title'), Icon: Radio, show: can.channels }];
  // Products: separate tools with their own CRM (the first is TagMango), apart from the WhatsApp contacts above.
  const products: Item = { href: '/(app)/products', match: ['/products', '/tagmango'], label: 'All Products', Icon: Boxes, show: can.channels };
  // The phone strip's five: the everyday sections.
  const work: Item[] = [chat[0], audience[0], audience[4], marketing[0]];
  const whatsapp: Item[] = [...audience.slice(1, 4), marketing[1], marketing[2], marketing[3], marketing[4], ...setup, products];
  const settings: Item = {
    // Wide windows open the settings layout directly; the bottom strip's More page stays the phone way in.
    href: wide ? '/(app)/settings/profile' : '/(app)/(tabs)/more',
    match: ['/more', '/settings'],
    label: t('more.settings'),
    Icon: Settings,
    show: true,
  };

  // The browser tab names the section you are in.
  const section = [...work, ...whatsapp].find((i) => i.show && isActive(pathname, i.match)) ?? (isActive(pathname, settings.match) ? settings : null);
  // A page that shows one thing (a channel) names it in the browser tab.
  const pageTitle = usePageTitleStore((s) => s.title);
  const sectionLabel = pageTitle ?? section?.label;
  useEffect(() => {
    if (typeof document !== 'undefined') document.title = sectionLabel ? `${sectionLabel} · WA Starbuz` : 'WA Starbuz';
  }, [sectionLabel]);

  /** One menu icon; the more specific items win over Settings' broad "/settings" match. */
  const railItem = (i: Item) => {
    const peers = [...work, ...whatsapp];
    // Longest matching path wins, so e.g. "Form CRM" (/forms/submissions) stays highlighted instead of
    // also lighting up the broader "Forms" (/forms) entry.
    const lenOf = (it: Item) => Math.max(0, ...it.match.map((m) => (m === '/' ? (pathname === '/' ? 1 : 0) : (pathname === m || pathname.startsWith(`${m}/`) ? m.length : 0))));
    const mine = lenOf(i);
    const claimed = peers.some((x) => x !== i && x.show && isActive(pathname, x.match));
    const longerPeer = mine > 0 && peers.some((x) => x !== i && x.show && lenOf(x) > mine);
    const active = mine > 0 && !longerPeer && !(i === settings && claimed);
    return (
      // The wrapper only names the current section, so the list can scroll to it.
      <View key={i.label} nativeID={active ? 'rail-current' : undefined} style={{ alignSelf: railOpen ? 'stretch' : 'center' }}>
        <RailButton label={i.label} active={active} badge={i.match[0] === '/inbox' ? waiting : undefined} onPress={() => router.navigate(i.href)}>
          <i.Icon size={20} strokeWidth={active ? 2.25 : 2} color={active ? '#FFFFFF' : colors.railText} />
        </RailButton>
      </View>
    );
  };
  const railGroup = (items: Item[], first = false) => {
    const shown = items.filter((i) => i.show);
    if (!shown.length) return null;
    return (
      <View style={{ gap: compact ? 2 : 4, alignItems: railOpen ? 'stretch' : 'center' }}>
        {first ? null : <View style={[styles.railRule, compact ? { marginVertical: 3 } : null, railOpen ? { width: 'auto' as never, marginHorizontal: 6 } : null]} />}
        {shown.map(railItem)}
      </View>
    );
  };

  if (guard.redirect) return <Redirect href={guard.redirect} />;
  if (!guard.ready) return null;

  const roots = [...work, ...whatsapp].filter((i) => i.show).map((i) => i.match[0]);
  const stack = (
    <SidebarRootsContext.Provider value={wide ? roots : []}>
      <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.background } }} />
    </SidebarRootsContext.Provider>
  );

  if (!wide) {
    // Phone-sized window: the main sections as a bottom strip, the rest under More.
    // The same tabs as the phone app: Inbox, Contacts, Campaigns, Templates, More (Board is under More).
    const main = [...work.filter((i) => i.show && i.match[0] !== '/board'), ...whatsapp.filter((i) => i.show && i.match[0] === '/templates')];
    const bottom = [...main, { ...settings, label: t('tabs.more'), Icon: Ellipsis, match: [...settings.match, '/board', '/channels', '/whatsapp', '/segments', '/tags', '/fields'] }];
    return (
      <AppLockGate>
        <View style={[styles.root, { backgroundColor: colors.background }]}>
          <View style={styles.content}>
            <LowWalletBanner />
            {stack}
          </View>
          {/* Full-screen pages (an open chat) hide the strip, as on phones. */}
          {HIDDEN.some((h) => pathname.startsWith(h)) ? null : (
            <View style={[styles.bottomBar, { backgroundColor: colors.surface, borderColor: colors.border }]}>
              {bottom.map((i) => {
                const active = isActive(pathname, i.match);
                return (
                  <Pressable
                    key={i.label}
                    onPress={() => router.navigate(i.href)}
                    style={[styles.bottomItem, active && { backgroundColor: colors.primarySoft }]}
                  >
                    <View>
                      <i.Icon size={22} color={active ? colors.primary : colors.textMuted} />
                      {i.match[0] === '/inbox' && waiting > 0 ? (
                        <View style={[styles.badge, { backgroundColor: colors.signal, borderColor: colors.surface }]}>
                          <Text style={{ color: '#1F1300', fontSize: 10, fontWeight: '800' }}>{waiting > 99 ? '99+' : waiting}</Text>
                        </View>
                      ) : null}
                    </View>
                    <Text variant="micro" tone={active ? 'primary' : 'muted'} numberOfLines={1} style={{ fontWeight: active ? '700' : '500', letterSpacing: 0 }}>
                      {i.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>
      </AppLockGate>
    );
  }

  return (
    <AppLockGate>
      <View style={[styles.root, { backgroundColor: colors.background, flexDirection: 'row' }]}>
        {/* A narrow menu (names on hover) so the pages, the inbox above all, get the width. */}
        <View style={styles.railSlot}>
        <RailExpanded.Provider value={railOpen}>
        <View
          style={[styles.rail, { backgroundColor: colors.rail }, railOpen ? styles.railOpen : null]}
          {...({ onPointerEnter: () => railHover(true), onPointerLeave: () => railHover(false) } as object)}
        >
          <View style={{ alignItems: railOpen ? 'stretch' : 'center', gap: 8, paddingTop: 12, paddingHorizontal: railOpen ? 10 : 0 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingStart: railOpen ? 5 : 0 }}>
              <BrandMark size={34} />
              {railOpen ? (
                <Text style={{ color: '#fff', fontWeight: '800', fontSize: 15, whiteSpace: 'nowrap' } as never} numberOfLines={1}>
                  WA Starbuz
                </Text>
              ) : null}
            </View>
            <AccountRailButton />
            {can.contacts ? (
              <RailButton label={t('common.search')} onPress={() => router.navigate('/(app)/search')}>
                <Search size={20} color={colors.railText} />
              </RailButton>
            ) : null}
          </View>
          <View style={{ flex: 1, minHeight: 0 }}>
            <ScrollView
              ref={railScroll}
              style={{ flex: 1, minHeight: 0 }}
              contentContainerStyle={{ paddingVertical: compact ? 6 : 10, gap: compact ? 3 : 6, alignItems: railOpen ? 'stretch' : 'center', paddingHorizontal: railOpen ? 10 : 0 }}
              showsVerticalScrollIndicator={false}
              scrollEventThrottle={32}
              onScroll={onRailScroll}
              onLayout={(e) => { railBox.current.view = e.nativeEvent.layout.height; railEdges(); }}
              onContentSizeChange={(_w, h) => { railBox.current.content = h; railEdges(); }}
            >
              {railGroup(chat, true)}
              {railGroup(audience)}
              {railGroup(marketing)}
              {railGroup([...setup, products])}
            </ScrollView>
            {/* More of the menu above or below: a fade over the cut icons and a small arrow. */}
            {railMore.up ? (
              <View style={[styles.railFade, { top: 0, backgroundImage: `linear-gradient(to bottom, ${colors.rail} 30%, transparent)` } as never]}>
                <ChevronUp size={14} color="rgba(255,255,255,0.75)" />
              </View>
            ) : null}
            {railMore.down ? (
              <View style={[styles.railFade, { bottom: 0, justifyContent: 'flex-end', backgroundImage: `linear-gradient(to top, ${colors.rail} 30%, transparent)` } as never]}>
                <ChevronDown size={14} color="rgba(255,255,255,0.75)" />
              </View>
            ) : null}
          </View>
          <View style={[styles.railFooter, { backgroundColor: colors.rail }, railOpen ? { alignItems: 'stretch', paddingHorizontal: 10 } : null]}>
            {can.channels ? <RailWallet /> : null}
            {errorLog.data ? (
              <RailButton label="Errors" hint={errorsOpen ? `${errorsOpen} open` : 'All clear'} active={pathname === '/errors'} badge={errorsOpen} onPress={() => router.navigate('/(app)/errors' as Href)}>
                <AlertTriangle size={20} color={errorsOpen ? '#FCA5A5' : 'rgba(255,255,255,0.72)'} />
              </RailButton>
            ) : null}
            {errorLog.data ? (
              <RailButton label="Product feedback" hint="What users asked for that we can't do yet" active={pathname === '/admin/feedback'} onPress={() => router.navigate('/(app)/admin/feedback' as Href)}>
                <Lightbulb size={20} color="rgba(255,255,255,0.72)" />
              </RailButton>
            ) : null}
            {railItem(settings)}
            <RailButton label={name || t('more.settings')} hint={profile?.email} onPress={() => router.navigate('/(app)/settings/profile')}>
              <Avatar name={name} uri={profile?.avatarUrl} size={32} />
            </RailButton>
          </View>
        </View>
        </RailExpanded.Provider>
        </View>
        {/* Pages use the full width; each one caps its own reading width where it helps. */}
        <View style={styles.content}>
          <LowWalletBanner />
          {stack}
          <ContactPanel />
          <ToastHost />
        </View>
      </View>
    </AppLockGate>
  );
}

const styles = StyleSheet.create({
  badge: { position: 'absolute', top: -5, end: -10, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, alignItems: 'center', justifyContent: 'center', borderWidth: 2 },
  root: { flex: 1 },
  content: { flex: 1, position: 'relative', overflow: 'hidden' },
  // The slot keeps the page where it is; the rail itself widens over the page.
  railSlot: { width: 64, zIndex: 30 },
  rail: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    start: 0,
    width: 64,
    overflow: 'visible' as never,
    transitionProperty: 'width, box-shadow',
    transitionDuration: '160ms',
  } as never,
  railOpen: { width: 232, boxShadow: '8px 0 28px rgba(4,20,15,0.32)' } as never,
  railRule: { width: 28, height: StyleSheet.hairlineWidth, backgroundColor: 'rgba(255,255,255,0.16)', marginVertical: 6 },
  railFade: { position: 'absolute', start: 0, end: 0, height: 34, alignItems: 'center', zIndex: 3, pointerEvents: 'none' } as never,
  // Opaque and above the list: the list scrolls under it (its overflow stays visible for the hover tips).
  railFooter: { alignItems: 'center', gap: 6, paddingVertical: 10, zIndex: 2, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.12)' },
  brand: { paddingHorizontal: 18, paddingTop: 22, paddingBottom: 18 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    height: 38,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  sectionTitle: { color: 'rgba(255,255,255,0.42)', paddingHorizontal: 12, marginBottom: 4, letterSpacing: 0.8 },
  sideItem: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 9, borderRadius: 10 },
  sideActive: { backgroundColor: 'rgba(255,255,255,0.14)' },
  sideHover: { backgroundColor: 'rgba(255,255,255,0.07)' },
  footer: { padding: 10, gap: 4, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: 'rgba(255,255,255,0.1)' },
  profile: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 8, borderRadius: 10 },
  bottomBar: { flexDirection: 'row', borderTopWidth: StyleSheet.hairlineWidth, paddingVertical: 6 },
  bottomItem: { flex: 1, alignItems: 'center', gap: 3, paddingVertical: 6, borderRadius: 10, marginHorizontal: 4 },
});
