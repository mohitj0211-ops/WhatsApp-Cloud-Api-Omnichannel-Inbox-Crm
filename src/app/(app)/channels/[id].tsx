/**
 * One channel: who it is, where it stands, and tabs for everything that can be
 * done with it. Which tabs show depends on the channel's kind (Profile and
 * Templates are WhatsApp's) and on whether its wallet is visible.
 *
 * Desktop web: a page header with the main actions on the right, and each tab
 * laid out in columns; phones: a summary card and stacked tabs.
 */
import { ListSkeleton } from '@/components/ListSkeleton';
import { router, useLocalSearchParams } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { ExternalLink, Wallet } from 'lucide-react-native';
import { useTranslation } from 'react-i18next';
import { Platform, StyleSheet, View } from 'react-native';

import { ChannelIcon, ChannelStateBadge, useKindLabel } from '@/components/channels/ChannelBits';
import { BillingTab, QrTab } from '@/components/channels/ChannelExtra';
import { ActivityTab, OverviewTab, ProfileTab, SettingsTab, WalletTab } from '@/components/channels/ChannelTabs';
import { TemplateLibrary } from '@/components/whatsapp/TemplateLibrary';
import { Button, Card, EmptyState, Row, Screen, Text, UnderlineTabs } from '@/components/ui';
import { useChannel, useRefreshChannels, useWalletBalance } from '@/hooks/channels';
import { useDesktop } from '@/hooks/useDesktop';
import { showAlert } from '@/lib/dialog';
import { openTopUp } from '@/components/channels/topUp';
import { usePageTitle } from '@/lib/pageTitle';
import { channelColor, channelIdentity, channelName, channelType, whatsAppManagerUrl, type Channel } from '@/services/crm/channels';
import { describeCrmError } from '@/services/crm/client';
import { useTheme } from '@/theme/ThemeProvider';

type Tab = 'overview' | 'profile' | 'templates' | 'wallet' | 'billing' | 'qr' | 'activity' | 'settings';

/**
 * The arrow always leads to the Channels list: back to it when it is the page you came from, and
 * opened in place of this page after a refresh or a pasted link (when there is nothing to go back to).
 */
const backToChannels = () => router.dismissTo('/(app)/channels');

const openLink = (get: () => Promise<string>, missing: string) => () =>
  void get()
    .then(async (url) => {
      if (url) await WebBrowser.openBrowserAsync(url);
      else showAlert(missing);
    })
    .catch((err: unknown) => showAlert(missing, describeCrmError(err)));

export default function ChannelScreen() {
  const { t } = useTranslation();
  // The open tab is part of the address (?tab=billing): a refresh keeps it, it can be bookmarked, and the browser's Back returns to the tab before.
  const { id, tab: tabParam } = useLocalSearchParams<{ id: string; tab?: string | string[] }>();
  const channel = useChannel(id);
  const wallet = useWalletBalance(channel.data);
  const refresh = useRefreshChannels();
  const desktop = useDesktop();
  // The browser tab names the channel, not just the section.
  usePageTitle(channel.data ? channelName(channel.data) : undefined);

  if (channel.isLoading)
    return (
      <Screen back onBack={backToChannels} title={t('channels.title')}>
        <ListSkeleton rows={3} />
      </Screen>
    );
  const c = channel.data;
  if (!c)
    return (
      <Screen back onBack={backToChannels} title={t('channels.title')}>
        {/* No technical reason on screen: say what may have happened and give the way back. */}
        <EmptyState title={t('channels.notFound')} body={t('channels.notFoundBody')} action={t('channels.backToChannels')} onAction={backToChannels} />
      </Screen>
    );

  const type = channelType(c);
  const wa = type === 'whatsapp';
  const tabs: { value: Tab; label: string }[] = [
    { value: 'overview', label: t('channels.tab.overview') },
    ...(wa ? [{ value: 'profile' as Tab, label: t('channels.tab.profile') }] : []),
    ...(wa && c.meta?.support_template !== false ? [{ value: 'templates' as Tab, label: t('whatsapp.templates') }] : []),
    ...(wallet.balance != null ? [{ value: 'wallet' as Tab, label: t('channels.tab.wallet') }] : []),
    ...(wa ? [{ value: 'billing' as Tab, label: 'Billing' }, { value: 'qr' as Tab, label: 'QR codes' }] : []),
    { value: 'activity', label: t('channels.tab.activity') },
    { value: 'settings', label: t('channels.tab.settings') },
  ];
  // A tab this channel doesn't have, or a made-up one, opens Overview.
  const asked = Array.isArray(tabParam) ? tabParam[0] : tabParam;
  const tab: Tab = tabs.find((x) => x.value === asked)?.value ?? 'overview';
  const setTab = (next: Tab) => {
    if (next === tab) return;
    // On the web each tab is a step in the browser's history; in the phone app the tab just changes in place.
    if (Platform.OS === 'web') router.push({ pathname: '/(app)/channels/[id]', params: next === 'overview' ? { id: c.id } : { id: c.id, tab: next } });
    else router.setParams({ tab: next === 'overview' ? undefined : next });
  };

  return (
    <Screen title={desktop ? undefined : channelName(c)} back onBack={backToChannels} scroll onRefresh={refresh} maxWidth={1200}>
      <View style={{ gap: desktop ? 20 : 14, marginTop: 8 }}>
        {desktop ? <DesktopHeader channel={c} /> : <MobileHeader channel={c} />}
        <UnderlineTabs value={tab} onChange={setTab} options={tabs} />
        {tab === 'overview' ? <OverviewTab channel={c} /> : null}
        {tab === 'profile' ? <ProfileTab key={c.id} channel={c} /> : null}
        {tab === 'templates' ? <TemplateLibrary channelId={c.id} /> : null}
        {tab === 'wallet' ? <WalletTab channel={c} onOpenBilling={wa ? () => setTab('billing') : undefined} /> : null}
        {tab === 'billing' ? <BillingTab channel={c} /> : null}
        {tab === 'qr' ? <QrTab channel={c} /> : null}
        {tab === 'activity' ? <ActivityTab channel={c} /> : null}
        {tab === 'settings' ? <SettingsTab key={c.id} channel={c} /> : null}
      </View>
    </Screen>
  );
}

function MobileHeader({ channel: c }: { channel: Channel }) {
  const kindLabel = useKindLabel();
  return (
    <Card>
      <Row gap={12}>
        <ChannelIcon type={channelType(c)} color={channelColor(c)} size={48} />
        {/* The channel's name is the page title above. */}
        <View style={{ flex: 1, gap: 4 }}>
          <Text variant="bodyStrong" numberOfLines={1}>
            {[kindLabel(channelType(c)), channelIdentity(c)].filter(Boolean).join(' · ')}
          </Text>
          <ChannelStateBadge channel={c} />
        </View>
      </Row>
    </Card>
  );
}

function DesktopHeader({ channel: c }: { channel: Channel }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const kindLabel = useKindLabel();
  const wa = channelType(c) === 'whatsapp';
  const wallet = useWalletBalance(c);
  return (
    <Row gap={18} style={styles.desktopHeader}>
      <ChannelIcon type={channelType(c)} color={channelColor(c)} size={64} />
      <View style={{ flex: 1, gap: 6 }}>
        <Text variant="h1" numberOfLines={1} accessibilityRole="header">
          {channelName(c)}
        </Text>
        <Row gap={10} style={{ flexWrap: 'wrap' }}>
          <Text tone="muted">{[kindLabel(channelType(c)), channelIdentity(c)].filter(Boolean).join(' · ')}</Text>
          <ChannelStateBadge channel={c} />
        </Row>
      </View>
      {wa ? (
        <Button
          title={t('channels.openManager')}
          variant="secondary"
          icon={<ExternalLink size={16} color={colors.text} />}
          onPress={openLink(() => whatsAppManagerUrl(c.id), t('common.errorTitle'))}
        />
      ) : null}
      {wallet.balance != null ? (
        <Button
          title={t('channels.topUp')}
          icon={<Wallet size={16} color={colors.onPrimary} />}
          onPress={() => void openTopUp(c.id, t)}
        />
      ) : null}
    </Row>
  );
}

const styles = StyleSheet.create({
  desktopHeader: { paddingVertical: 4 },
});
