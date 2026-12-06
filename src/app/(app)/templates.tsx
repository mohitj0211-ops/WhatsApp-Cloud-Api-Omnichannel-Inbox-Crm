/** Templates for the default WhatsApp channel, one tap from the bottom bar. */
import { useTranslation } from 'react-i18next';

import { RequireCan } from '@/components/RequireCan';
import { EmptyState, Screen } from '@/components/ui';
import { TemplateLibrary } from '@/components/whatsapp/TemplateLibrary';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { useDesktop } from '@/hooks/useDesktop';

function TemplatesScreen() {
  const { t } = useTranslation();
  const { channelId, channelName } = useWhatsAppConfig();
  const desktop = useDesktop();
  return (
    <Screen title={t('whatsapp.templates')} subtitle={channelName || undefined} hero={desktop} back={!desktop ? false : undefined} scroll maxWidth={1200}>
      {channelId ? <TemplateLibrary channelId={channelId} /> : <EmptyState title={t('tplPage.noChannel')} body={t('tplPage.noChannelBody')} />}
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
