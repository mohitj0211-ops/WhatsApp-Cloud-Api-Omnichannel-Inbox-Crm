/**
 * More. Profile hero card, then grouped settings rows with coloured icons.
 */
import { GetStarted } from '@/components/GetStarted';
import * as Application from 'expo-application';
import { Redirect, router, type Href } from 'expo-router';
import { Bell, BookUser, Layers, Building2, ChevronRight, Columns3, CreditCard, Info, Languages, LayoutTemplate, Lightbulb, LogOut, Moon, Palette, Radio, Sliders, Tags, Trash2, Users, Zap, Bot, Wallet, AlertTriangle, Boxes, Sparkles } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { AccountPill, ColorThemeSheet } from '@/components/accounts/AccountSwitcher';
import { BrandMark } from '@/components/Brand';
import { TAB_BAR_SPACE } from '@/components/navigation/FloatingTabBar';
import { WalletsSheet } from '@/components/channels/ChannelSwitcher';
import { useErrorLog } from '@/services/errorsAdmin';
import { Avatar, Group, GroupRow, Hero, Row, StatusPill, Text } from '@/components/ui';
import { LANGUAGES } from '@/i18n';
import { confirmAction } from '@/lib/dialog';
import { useAccountsStore, useActiveSession } from '@/stores/accounts';
import { useAuthStore, useCan, useCanAny, useCanManageTeam, useIsOwner, useMyName } from '@/stores/auth';
import { P } from '@/lib/permissions';
import { useSettingsStore } from '@/stores/settings';
import { useTheme } from '@/theme/ThemeProvider';
import { rtlFlip } from '@/lib/rtl';
import { useDesktop } from '@/hooks/useDesktop';
import { useFeatures } from '@/services/entitlement';
import { useWhatsAppConfig } from '@/stores/whatsapp';

export default function MoreScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const profile = useAuthStore((s) => s.profile);
  const context = useAuthStore((s) => s.context);
  const session = useActiveSession();
  const sessionCount = useAccountsStore((s) => s.sessions.length);
  const [colorOpen, setColorOpen] = useState(false);
  const [wallets, setWallets] = useState(false);
  // Admins only: the error log answers null for everyone else.
  const errorLog = useErrorLog();
  const errorsOpen = errorLog.data ? errorLog.data.entries.filter((e) => !e.resolved).length : 0;
  const signOut = useAuthStore((s) => s.signOut);
  const isOwner = useIsOwner();
  const canManageTeam = useCanManageTeam();
  const feat = useFeatures(useWhatsAppConfig().channelId).features;
  // A member sees what their role allows.
  const can = {
    trash: useCanAny([P.contacts.update, P.contacts.delete]),
    channels: useCanAny([...P.channelsAny]),
    board: useCan(P.contacts.list),
    fields: useCanAny([P.fields.create, P.fields.update, P.fields.delete]),
    // Syncing the phone's contacts adds contacts; phones only.
    phoneSync: useCanAny([P.contacts.create]) && Platform.OS !== 'web',
  };
  const name = useMyName();
  const theme = useSettingsStore((s) => s.theme);
  const setTheme = useSettingsStore((s) => s.setTheme);
  const language = useSettingsStore((s) => s.language);
  const go = (href: Href) => () => router.push(href);
  // Desktop: the groups in two columns.
  const desktop = useDesktop();
  const half = desktop ? styles.half : undefined;
  type Item = { key: string; icon: ReactNode; tint: string; title: string; subtitle?: string; href: Href };
  // Rows of a group, skipping the ones switched off (false); the last one gets no divider.
  const rows = (items: (Item | false)[]) => {
    const shown = items.filter((x): x is Item => !!x);
    return shown.map((x, i) => (
      <GroupRow key={x.key} last={i === shown.length - 1} icon={x.icon} tint={x.tint} title={x.title} subtitle={x.subtitle} onPress={go(x.href)} />
    ));
  };

  // Desktop has the settings layout (menu beside each page) instead of this list.
  if (desktop) return <Redirect href="/(app)/settings/profile" />;

  const confirmSignOut = () =>
    void confirmAction({
      title: t('auth.signOutConfirmTitle'),
      message: t('auth.signOutConfirmBody'),
      confirmText: t('auth.signOut'),
      cancelText: t('common.cancel'),
      destructive: true,
    }).then((ok) => {
      if (ok) void signOut();
    });

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={{ paddingBottom: TAB_BAR_SPACE + 24 }}
      showsVerticalScrollIndicator={false}
    >
      <Hero top={<AccountPill inPage />}>
        <Pressable onPress={go('/(app)/settings/profile')} style={styles.profile}>
          <View style={styles.avatarRing}>
            <Avatar name={name} uri={profile?.avatarUrl} size={60} />
          </View>
          <View style={{ flex: 1, gap: 4 }}>
            <Text variant="h2" style={{ color: '#fff' }} numberOfLines={1}>
              {name}
            </Text>
            <Text variant="caption" style={{ color: colors.onHeroMuted }} numberOfLines={1}>
              {profile?.email}
            </Text>
            <Row gap={6}>
              <StatusPill label={context?.accountName || t('more.myWorkspace')} color="#fff" onHero />
              <StatusPill label={isOwner ? t('common.owner') : context?.role?.title || t('common.member')} color="#fff" onHero />
            </Row>
          </View>
          <ChevronRight size={20} color="#fff" style={rtlFlip()} />
        </Pressable>
      </Hero>

      <View style={[styles.body, desktop && styles.bodyWide]}>
        <View style={{ width: '100%' }}><GetStarted /></View>
        <Group style={half}>
          <GroupRow
            icon={<Building2 size={18} color={session?.color ?? colors.primary} />}
            tint={session?.color ?? colors.primary}
            title={t('accounts.manage')}
            subtitle={t('accounts.signedIn', { count: sessionCount })}
            onPress={go('/(app)/settings/accounts')}
          />
          {/* Team members parked for now — hidden from the live app (screen/code kept). */}
          {false && canManageTeam ? (
            <GroupRow
              last
              icon={<Users size={18} color={colors.primary} />}
              tint={colors.primary}
              title={t('team.title', { defaultValue: 'Team members' })}
              subtitle={t('team.moreSub', { defaultValue: 'Invite people and manage roles' })}
              onPress={go('/(app)/settings/team')}
            />
          ) : null}
        </Group>

        {/* The contact data: its fields, labels, replies, and where contacts come from. */}
        <Group style={half} title={t('more.contactsData')}>
          {rows([
            {
              key: 'segments',
              icon: <Layers size={18} color={colors.primary} />,
              tint: colors.primary,
              title: t('nav.segments'),
              subtitle: t('segPage.moreSub'),
              href: '/(app)/segments',
            },
            can.fields && {
              key: 'fields',
              icon: <Sliders size={18} color={colors.sms} />,
              tint: colors.sms,
              title: t('more.fields'),
              subtitle: t('more.fieldsSub'),
              href: '/(app)/fields',
            },
            {
              key: 'tags',
              icon: <Tags size={18} color={colors.accent} />,
              tint: colors.accent,
              title: t('more.tags'),
              subtitle: t('more.tagsSub'),
              href: '/(app)/tags',
            },
            {
              key: 'quick',
              icon: <Zap size={18} color={colors.warning} />,
              tint: colors.warning,
              title: t('quick.title'),
              subtitle: t('quick.moreSub'),
              href: '/(app)/settings/quick-replies',
            },
            can.phoneSync && {
              key: 'phoneSync',
              icon: <BookUser size={18} color={colors.primary} />,
              tint: colors.primary,
              title: t('phoneSync.title'),
              subtitle: t('phoneSync.moreSub', { workspace: session?.workspaceName ?? '' }),
              href: '/(app)/settings/phone-contacts',
            },
            can.board && {
              key: 'board',
              icon: <Columns3 size={18} color={colors.primary} />,
              tint: colors.primary,
              title: t('tabs.board'),
              subtitle: t('board.listSub'),
              href: '/(app)/(tabs)/board',
            },
            can.trash && {
              key: 'trash',
              icon: <Trash2 size={18} color={colors.danger} />,
              tint: colors.danger,
              title: t('trash.title'),
              subtitle: t('more.trashSub'),
              href: '/(app)/trash',
            },
          ])}
        </Group>

        {/* WhatsApp API channels and their templates. */}
        {can.channels ? (
          <Group style={half} title={t('more.whatsapp')}>
            <GroupRow
              icon={<LayoutTemplate size={18} color={colors.primary} />}
              tint={colors.primary}
              title={t('whatsapp.templates')}
              subtitle={t('tplPage.moreSub')}
              onPress={go('/(app)/templates')}
            />
            {feat.botBuilder ? (
              <GroupRow
                icon={<Bot size={18} color={colors.accent} />}
                tint={colors.accent}
                title="Bots"
                subtitle="Automatic replies, built in the Bot Studio"
                onPress={go('/(app)/bots')}
              />
            ) : null}
            {feat.aiAgent ? (
              <GroupRow
                icon={<Sparkles size={18} color={colors.primary} />}
                tint={colors.primary}
                title="AI agents"
                subtitle="An assistant that chats with customers in your words"
                onPress={go('/(app)/agents')}
              />
            ) : null}
            <GroupRow
              icon={<Boxes size={18} color={colors.success} />}
              tint={colors.success}
              title="All Products"
              subtitle="TagMango and other tools, each with its own CRM"
              onPress={go('/(app)/products')}
            />
            <GroupRow
              icon={<Wallet size={18} color={colors.warning} />}
              tint={colors.warning}
              title="Wallets"
              subtitle="Balance and top up for each WhatsApp number"
              onPress={() => setWallets(true)}
            />
            {errorLog.data ? (
              <GroupRow
                icon={<AlertTriangle size={18} color={colors.danger} />}
                tint={colors.danger}
                title="Errors"
                subtitle={errorsOpen ? `${errorsOpen} open · website, app and server` : 'All clear · website, app and server'}
                onPress={() => router.push('/(app)/errors' as Href)}
              />
            ) : null}
            {errorLog.data ? (
              <GroupRow
                icon={<Lightbulb size={18} color={colors.primary} />}
                tint={colors.primary}
                title="Product feedback"
                subtitle="What users asked bots and AI agents for that we can't do yet"
                onPress={() => router.push('/(app)/admin/feedback' as Href)}
              />
            ) : null}
            {errorLog.data ? (
              <GroupRow
                icon={<CreditCard size={18} color={colors.primary} />}
                tint={colors.primary}
                title="Plans"
                subtitle="Assign Starter / BYOK / Managed plans to client accounts"
                onPress={() => router.push('/(app)/admin/plans' as Href)}
              />
            ) : null}
            <GroupRow
              last
              icon={<Radio size={18} color={colors.success} />}
              tint={colors.success}
              title={t('channels.title')}
              subtitle={t('channels.moreSub')}
              onPress={go('/(app)/channels')}
            />
          </Group>
        ) : null}

        <Group style={half} title={t('more.preferences')}>
          <GroupRow
            icon={<Bell size={18} color={colors.warning} />}
            tint={colors.warning}
            title={t('more.notifications')}
            subtitle={t('more.notificationsSub')}
            onPress={go('/(app)/settings/notifications')}
          />
          <GroupRow
            icon={<Languages size={18} color={colors.accent} />}
            tint={colors.accent}
            title={t('more.language')}
            subtitle={LANGUAGES.find((l) => l.code === language)?.native ?? 'English'}
            onPress={go('/(app)/settings/language')}
          />
          <GroupRow
            icon={<Palette size={18} color={colors.primary} />}
            tint={colors.primary}
            title={t('accounts.color')}
            subtitle={session?.workspaceName}
            right={<View style={[styles.swatchDot, { backgroundColor: session?.color ?? colors.primary }]} />}
            onPress={() => setColorOpen(true)}
          />
          <GroupRow
            last
            icon={<Moon size={18} color={colors.textMuted} />}
            tint={colors.textMuted}
            title={t('more.appearance')}
            subtitle={theme === 'system' ? t('more.followsDevice') : theme === 'dark' ? t('more.dark') : t('more.light')}
            onPress={() => setTheme(theme === 'system' ? 'light' : theme === 'light' ? 'dark' : 'system')}
          />
        </Group>

        <Group style={half} title={t('more.workspace')}>
          <GroupRow
            last
            icon={<Info size={18} color={colors.textMuted} />}
            tint={colors.textMuted}
            title={t('more.about')}
            subtitle={t('more.version', {
              version: Application.nativeApplicationVersion ?? '1.0.0',
            })}
            onPress={go('/(app)/settings/about')}
          />
        </Group>

        <Group style={half}>
          <GroupRow
            last
            danger
            icon={<LogOut size={18} color={colors.danger} />}
            tint={colors.danger}
            title={t('auth.signOut')}
            onPress={confirmSignOut}
            right={<View />}
          />
        </Group>

        <ColorThemeSheet open={colorOpen} onClose={() => setColorOpen(false)} />
        {wallets ? <WalletsSheet onClose={() => setWallets(false)} /> : null}
        <View style={[styles.footer, { width: '100%' }]}>
          <BrandMark size={26} />
          <Text variant="micro" tone="faint">
            WA Starbuz
          </Text>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  profile: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatarRing: {
    padding: 3,
    borderRadius: 40,
    backgroundColor: 'rgba(255,255,255,0.2)',
  },
  body: { paddingHorizontal: 16, gap: 20, marginTop: 20 },
  bodyWide: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start' },
  half: { flexBasis: '45%', flexGrow: 1 },
  footer: { alignItems: 'center', gap: 6, opacity: 0.6, marginTop: 4 },
  swatchDot: { width: 22, height: 22, borderRadius: 7 },
});
