import type { Metadata } from 'expo-router/server';

import { LegalPage } from '@/components/LegalPage';

export function generateMetadata(): Metadata {
  return { title: 'WA Starbuz — WhatsApp inbox, CRM and bots', description: 'WA Starbuz by Starbuzz Digimark: a shared WhatsApp Business inbox, CRM, campaigns and bot builder.' };
}

export default function About() {
  return (
    <LegalPage
      title="WA Starbuz"
      intro="WA Starbuz is a WhatsApp Business platform by Starbuzz Digimark for growing businesses: a shared team inbox, contacts CRM, approved templates, campaigns, and a drag-and-drop bot builder."
      blocks={[
        {
          h: 'What you can do',
          list: [
            'Reply to WhatsApp customers together as a team, with tags, notes and assignment.',
            'Send approved template campaigns and see delivery and read reports.',
            'Build bots that send messages, ask questions, save answers to your CRM and send data to other tools.',
            'Start bots when someone writes to you from a Click-to-WhatsApp ad.',
          ],
        },
        {
          h: 'Google Sheets integration',
          p: 'With "Continue with Google", a bot can add, update or find rows in the Google Sheets you choose in the Google file picker (for example, saving each new lead), and can start when a new row is added. WA Starbuz only accesses the sheets you pick.',
        },
        {
          h: 'Meta Ads integration',
          p: 'With "Continue with Facebook", you choose which Click-to-WhatsApp campaigns, ad sets or ads start a bot, and see the ad name each lead came from. Access is read-only.',
        },
      ]}
    />
  );
}
