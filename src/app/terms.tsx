import type { Metadata } from 'expo-router/server';

import { COMPANY, CONTACT, LegalPage, PLACE } from '@/components/LegalPage';

export function generateMetadata(): Metadata {
  return { title: 'Terms of Service · WA Starbuz', description: 'The terms for using WA Starbuz.' };
}

export default function Terms() {
  return (
    <LegalPage
      title="Terms of Service"
      updated="13 December 2026"
      intro={`These terms apply to WA Starbuz (wapp.starbuz.co and the WA Starbuz apps), provided by ${COMPANY}, ${PLACE}. By using WA Starbuz you agree to them.`}
      blocks={[
        { h: 'The service', p: 'WA Starbuz lets businesses manage WhatsApp Business conversations, contacts, templates, campaigns and automated bots, and optionally connect Google Sheets and Meta ad accounts.' },
        {
          h: 'Your responsibilities',
          list: [
            'Follow the WhatsApp Business Policy and Commerce Policy, and Meta and Google terms.',
            'Message only people who have agreed to hear from you, and honour opt-outs.',
            'Keep your sign-in details safe and be responsible for what your team does in your account.',
            'Do not use WA Starbuz for spam, fraud or anything unlawful.',
          ],
        },
        { h: 'Charges', p: 'WhatsApp conversation charges are set by Meta and are paid from your wallet. Subscription prices are as agreed with Starbuzz Digimark.' },
        { h: 'Your data', p: 'You own the data you put into WA Starbuz. We handle it as described in our Privacy Policy.' },
        { h: 'Third-party services', p: 'Google, Meta and WhatsApp features depend on those services. If they change or stop their APIs, the matching WA Starbuz features may change or stop.' },
        { h: 'Availability and liability', p: 'We work to keep WA Starbuz running but provide it "as is". To the extent the law allows, we are not liable for indirect losses or lost profits, and our total liability is limited to the fees you paid in the last three months.' },
        { h: 'Ending use', p: 'You can stop using WA Starbuz at any time. We may suspend accounts that break these terms.' },
        { h: 'Law', p: 'These terms are governed by the laws of India; courts in Chhatrapati Sambhajinagar, Maharashtra have jurisdiction.' },
        { h: 'Contact', p: CONTACT },
      ]}
    />
  );
}
