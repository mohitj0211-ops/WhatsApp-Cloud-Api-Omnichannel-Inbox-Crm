/**
 * Web: Firebase Messaging token for this browser. Needs notification permission
 * already granted (asked from a user gesture, see ensureNotificationPermission)
 * and EXPO_PUBLIC_FIREBASE_VAPID_KEY. Background messages are shown by
 * public/firebase-messaging-sw.js; while the tab is open we show them here.
 */
import { getApps, initializeApp } from 'firebase/app';
import { getMessaging, getToken, isSupported, onMessage, type Messaging } from 'firebase/messaging';

import { env } from '@/config/env';
import { firebaseWebConfig } from '@/config/firebase';

let listening = false;

const showForeground = (messaging: Messaging) => {
  if (listening) return;
  listening = true;
  onMessage(messaging, (payload) => {
    const n = payload.notification ?? {};
    const d = payload.data ?? {};
    const title = n.title || d.title || d.name || 'New WhatsApp message';
    const body = n.body || d.body || d.message || '';
    const chat = d.chat || d.chat_id || d.contact || '';
    // Looking at that chat right now: it is already on screen.
    if (chat && document.visibilityState === 'visible' && window.location.pathname === `/chat/${chat}`) return;
    // Android Chrome (and the Android app) refuses `new Notification()` in a page: show it
    // through the service worker, which also handles the tap (see firebase-messaging-sw.js).
    void navigator.serviceWorker.ready
      .then((reg) =>
        reg.showNotification(title, {
          body,
          icon: '/icon-192.png',
          badge: '/icon-192.png',
          tag: chat || undefined,
          data: { wasb: true, url: chat ? `/chat/${chat}` : '/' },
        }),
      )
      .catch(() => undefined);
  });
};

export const getPushToken = async (): Promise<string | null> => {
  if (!('Notification' in window) || Notification.permission !== 'granted') return null;
  if (!(await isSupported())) return null;
  const app = getApps()[0] ?? initializeApp(firebaseWebConfig);
  const registration = await navigator.serviceWorker.register('/firebase-messaging-sw.js');
  const messaging = getMessaging(app);
  showForeground(messaging);
  // Without our own key, Firebase's default web-push key is used (it works for the platform's project).
  return getToken(messaging, { ...(env.firebaseVapidKey ? { vapidKey: env.firebaseVapidKey } : {}), serviceWorkerRegistration: registration });
};
