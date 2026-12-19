/**
 * Asking the WA Starbuz team for help: things a new workspace can't do on its own
 * yet (connecting a WhatsApp number, adding team members) open an email to support.
 */
import { Linking } from 'react-native';

import { showAlert } from '@/lib/dialog';

export const SUPPORT_EMAIL = 'connect@starbuzzdigimark.com';

/** Opens the person's email app with a ready message; if none opens, shows the address to write to. */
export const emailSupport = (subject: string, body: string) => {
  const url = `mailto:${SUPPORT_EMAIL}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  Linking.openURL(url).catch(() => showAlert('Write to us', `Email ${SUPPORT_EMAIL} and we will help you.`, 'info'));
};
