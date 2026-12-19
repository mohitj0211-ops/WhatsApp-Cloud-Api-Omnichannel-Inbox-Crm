/** Templates for the default WhatsApp channel, one tap from the bottom bar; the switcher changes the channel. */
import { router } from 'expo-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { View } from 'react-native';

import { ChannelSwitcher } from '@/components/channels/ChannelSwitcher';
import { RequireCan } from '@/components/RequireCan';
import { EmptyState, Screen } from '@/components/ui';
import { TemplateLibrary } from '@/components/whatsapp/TemplateLibrary';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { SourceSwitch } from '@/components/tagmango/SourceSwitch';
import { useTagmangoNumbers } from '@/hooks/useTagmangoNumbers';

function TemplatesScreen() {
  const { t } = useTranslation();
  const { channelId, channelName } = useWhatsAppConfig();
  const tm = useTagmangoNumbers();
  const [src, setSrc] = useState<'wa' | 'tm'>('wa');
  const scope = tm.connected ? src : undefined;
  return (
    <Screen title={t('whatsapp.templates')} subtitle={channelName || undefined} hero back={false} scroll maxWidth={1200}>
      <View style={{ marginTop: 8 }}>
        <ChannelSwitcher />
      </View>
      {tm.connected ? <View style={{ marginTop: 8 }}><SourceSwitch value={src} onChange={(v) => setSrc(v === 'tm' ? 'tm' : 'wa')} waLabel="WA Starbuz templates" tmLabel="TagMango templates" /></View> : null}
      {channelId ? <TemplateLibrary key={`${channelId}${scope ?? ''}`} channelId={channelId} scope={scope} /> : <EmptyState title={t('tplPage.noChannel')} body={t('tplPage.noChannelBody')} action={t('getStarted.connectNumber')} onAction={() => router.push('/(app)/channels')} />}
    </Screen>
  );
}

export default function Templates() {
  return (
    <RequireCan any={['CRM.CHANNEL.WHATSAPP.LIST']}>
      <TemplatesScreen />
    </RequireCan>
  );
}
