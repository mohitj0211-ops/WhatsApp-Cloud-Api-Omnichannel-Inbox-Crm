/**
 * Form CRM — the people-first home for everything your forms collect. Two tabs:
 *  • Contacts    — the real CRM: every person, their stage, tags, fields and form history.
 *  • Submissions — the raw reply log, grouped by form (searchable, exportable).
 */
import { useState } from 'react';
import { View } from 'react-native';

import { Screen, UnderlineTabs } from '@/components/ui';
import { ContactsTab } from '@/components/crm/ContactsTab';
import { SubmissionsTab } from '@/components/crm/SubmissionsTab';
import { useWhatsAppConfig } from '@/stores/whatsapp';

type Tab = 'contacts' | 'submissions';

export default function FormCrmScreen() {
  const { channelId } = useWhatsAppConfig();
  const [tab, setTab] = useState<Tab>('contacts');

  return (
    <Screen title="Form CRM" subtitle="Your contacts and everything they've told you" hero scroll maxWidth={1200}>
      <View style={{ marginTop: 4, marginBottom: 14 }}>
        <UnderlineTabs<Tab>
          value={tab}
          onChange={setTab}
          options={[{ value: 'contacts', label: 'Contacts' }, { value: 'submissions', label: 'Submissions' }]}
        />
      </View>
      {tab === 'contacts' ? <ContactsTab channelId={channelId} /> : <SubmissionsTab channelId={channelId} />}
    </Screen>
  );
}
