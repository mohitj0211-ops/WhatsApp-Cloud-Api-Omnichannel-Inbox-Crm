import type { Metadata } from 'expo-router/server';

import { CONTACT, LegalPage } from '@/components/LegalPage';

export function generateMetadata(): Metadata {
  return { title: 'Data deletion · WA Starbuz', description: 'How to delete your data from WA Starbuz, including Facebook and Google data.' };
}

export default function DataDeletion() {
  return (
    <LegalPage
      title="Delete your data"
      updated="13 December 2026"
      intro="You can remove the Facebook (Meta) and Google data WA Starbuz keeps for you at any time."
      blocks={[
        {
          h: 'Disconnect Facebook or Google yourself',
          list: [
            'Sign in to WA Starbuz and open Bots → Connections.',
            'Click Disconnect on the Meta Ads card or the Google Sheets card.',
            'The stored access token and ad account details are deleted straight away.',
          ],
        },
        {
          h: 'Remove the app from your accounts',
          list: [
            'Facebook: Settings & privacy → Settings → Business integrations (or Apps and websites) → remove "WA Starbuz Connect".',
            'Google: myaccount.google.com/permissions → WA Starbuz Connect → Remove access.',
          ],
        },
        {
          h: 'Delete everything',
          p: `Email ${CONTACT} from the email address of your account with the subject "Delete my data". We delete your account data, contacts, messages, bots and connections within 30 days and reply to confirm.`,
        },
      ]}
    />
  );
}
