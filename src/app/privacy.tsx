import type { Metadata } from 'expo-router/server';

import { COMPANY, CONTACT, LegalPage, PLACE } from '@/components/LegalPage';

export function generateMetadata(): Metadata {
  return { title: 'Privacy Policy · WA Starbuz', description: 'How WA Starbuz collects, uses, stores and deletes data, including Google and Meta account data.' };
}

export default function Privacy() {
  return (
    <LegalPage
      title="Privacy Policy"
      updated="13 December 2026"
      intro={`This policy explains what data WA Starbuz (wapp.starbuz.co and the WA Starbuz mobile apps), operated by ${COMPANY}, ${PLACE}, collects and how it is used. WA Starbuz is a WhatsApp Business inbox, CRM and automation tool for businesses.`}
      blocks={[
        {
          h: 'Data we collect',
          list: [
            'Account data: your name, email address and phone number when you sign in.',
            'Business messaging data: WhatsApp messages, contacts, tags, custom fields, templates and campaign results of the WhatsApp Business channels you connect.',
            'Automation data: the bots you build and the answers your customers give inside them.',
            'Google account data (only if you choose "Continue with Google"): your Google email address, and access to the specific Google Sheets files you pick in the Google file picker.',
            'Meta account data (only if you choose "Continue with Facebook"): the ad accounts you allow, and the names and ids of their campaigns, ad sets and ads.',
          ],
        },
        {
          h: 'How we use Google user data',
          p: 'WA Starbuz requests only the email and drive.file scopes. drive.file gives access only to the spreadsheets you select or that WA Starbuz creates for you; we cannot see any other file in your Google Drive. We use this access only to do what you set up in a bot: add a row, update a row, find a row, or watch a sheet for new rows to start a bot. We do not use Google data for advertising, we do not sell it, we do not let people read it except with your permission, for security reasons or when the law requires it, and we do not use it to train AI or machine-learning models.',
        },
        {
          p: "WA Starbuz's use and transfer of information received from Google APIs to any other app will adhere to the Google API Services User Data Policy, including the Limited Use requirements.",
        },
        {
          h: 'How we use Meta (Facebook) data',
          p: 'We use read-only access (ads_read, business_management) to list your campaigns, ad sets and ads, so you can choose which Click-to-WhatsApp ads start a bot and see ad names in reports. If you add a dataset id, we send conversion events for leads that came from your ads back to your own Meta dataset. We do not change, create or pause your ads.',
        },
        {
          h: 'Sharing',
          p: 'We do not sell personal data. Data is processed by our hosting providers (Railway, in the United States) and sent to Meta (WhatsApp Cloud API) and Google only to carry out the features you use. We may disclose data if required by law.',
        },
        {
          h: 'Storage and security',
          p: 'Data is sent over HTTPS. Google and Meta tokens are stored on our servers only, never in your browser, and are used only for your channel. Access is limited to the team members you add to your account.',
        },
        {
          h: 'Retention and deletion',
          p: 'You can disconnect Google or Meta at any time from Bots → Connections; this deletes the stored tokens immediately. You can also remove WA Starbuz from your Google account (myaccount.google.com/permissions) or Facebook settings. To delete all your data, see the Data deletion page or email us; we delete it within 30 days.',
        },
        { h: 'Children', p: 'WA Starbuz is a business tool and is not meant for anyone under 18.' },
        { h: 'Changes', p: 'We will update this page when this policy changes and change the date above.' },
        { h: 'Contact', p: `Questions or requests: ${CONTACT}` },
      ]}
    />
  );
}
