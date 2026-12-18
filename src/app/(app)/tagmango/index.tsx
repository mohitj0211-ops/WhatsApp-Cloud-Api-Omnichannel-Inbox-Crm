/** The Tag Mango product: its own dashboard and its own CRM, kept apart from the WhatsApp contacts. */
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { ChannelSwitcher } from '@/components/channels/ChannelSwitcher';
import { Automations } from '@/components/tagmango/Whatsapp';
import { Connect } from '@/components/tagmango/Connect';
import { Analytics } from '@/components/tagmango/Analytics';
import { Overview } from '@/components/tagmango/Overview';
import { People } from '@/components/tagmango/People';
import { Segments } from '@/components/tagmango/Segments';
import { Send } from '@/components/tagmango/Send';
import { Services } from '@/components/tagmango/Services';
import { Settings } from '@/components/tagmango/Settings';
import { TmBanner, TmEmpty as EmptyState, TmLoading as Loading, tmRoot, useTmFont } from '@/components/tagmango/tm';
import { MessageLog } from '@/components/tagmango/MessageLog';
import { Tabs, useTmStatus } from '@/components/tagmango/ui';
import { Webinars } from '@/components/tagmango/Webinars';
import { Screen } from '@/components/ui';
import { tagmangoEnabled, type TmFilter } from '@/services/tagmango';
import { useWaChannels } from '@/hooks/queries';
import { useWhatsAppConfig } from '@/stores/whatsapp';

type Tab = 'overview' | 'analytics' | 'people' | 'segments' | 'services' | 'webinars' | 'automations' | 'log' | 'send' | 'settings';
const TABS: { value: Tab; label: string }[] = [
  { value: 'overview', label: 'Overview' }, { value: 'analytics', label: 'Analytics' }, { value: 'people', label: 'People' }, { value: 'segments', label: 'Segments' }, { value: 'services', label: 'Services' },
  { value: 'webinars', label: 'Zoom sessions' }, { value: 'automations', label: 'Automations' }, { value: 'log', label: 'Message log' }, { value: 'send', label: 'Send' }, { value: 'settings', label: 'Settings' },
];

export default function TagMangoScreen() {
  const cfg = useWhatsAppConfig();
  const channelId = cfg.tagmangoChannelId || cfg.channelId;
  const channels = useWaChannels();
  const channelName = channels.data?.find((c) => c.id === channelId)?.name ?? cfg.channelName;
  useTmFont();
  const st = useTmStatus();
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Tab>(TABS.some((x) => x.value === params.tab) ? (params.tab as Tab) : 'overview');
  const [filter, setFilter] = useState<TmFilter>({ kind: 'all' });
  const [seed, setSeed] = useState<{ event?: string; webinar?: string } | null>(null);
  const goTab = (t: Tab) => { if (t !== 'automations') setSeed(null); setTab(t); };

  const toPeople = (f: TmFilter) => { setFilter({ kind: 'all', ...f }); goTab('people'); };
  const toSend = (f: TmFilter) => { setFilter({ kind: 'all', ...f }); goTab('send'); };

  let body;
  if (!tagmangoEnabled()) body = <EmptyState title="Not available" body="This app is not linked to the server that runs Tag Mango." />;
  else if (!channelId) body = <EmptyState title="Choose a WhatsApp number" body="Messages go out from your own number. Pick the channel above first." />;
  else if (st.isLoading) body = <Loading />;
  else if (st.error) body = <EmptyState title="TagMango could not be loaded" body="Check your internet connection, then pull down or reopen this page to try again." />;
  else if (!st.data?.connected) body = <Connect />;
  else {
    const s = st.data;
    body = (
      <View style={{ gap: 14 }}>
        <Tabs value={tab} options={TABS} onChange={goTab} />
        {tab === 'overview' ? <Overview status={s} go={(t) => goTab(t as Tab)} /> : null}
        {tab === 'analytics' ? <Analytics /> : null}
        {tab === 'people' ? <People filter={filter} setFilter={setFilter} message={toSend} /> : null}
        {tab === 'segments' ? <Segments open={toPeople} message={toSend} /> : null}
        {tab === 'services' ? <Services open={toPeople} message={toSend} /> : null}
        {tab === 'webinars' ? <Webinars message={toSend} automate={(webinar) => { setSeed({ event: 'webinar.registered', webinar }); setTab('automations'); }} /> : null}
        {tab === 'automations' ? <Automations seed={seed} /> : null}
        {tab === 'log' ? <MessageLog /> : null}
        {tab === 'send' ? <Send filter={filter} setFilter={setFilter} done={() => goTab('automations')} /> : null}
        {tab === 'settings' ? <Settings status={s} /> : null}
      </View>
    );
  }
  return (
    <Screen title="Tag Mango" subtitle={channelName ? `Sending from ${channelName}` : 'Your TagMango customers on WhatsApp'} hero back scroll maxWidth={1360} onRefresh={() => st.refetch()}>
      <View style={{ gap: 14, marginTop: 8 }} {...tmRoot}>
        <TmBanner title="TagMango CRM" note="Separate from your WhatsApp contacts" chips={st.data?.connected ? [`${st.data.counts.people.toLocaleString()} people`, `${st.data.counts.upcoming} upcoming Zoom`, `${st.data.counts.rules} automations`] : undefined} />
        <ChannelSwitcher />
        {body}
      </View>
    </Screen>
  );
}
