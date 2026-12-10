/* Firebase Messaging service worker: shows push notifications while the web app
 * is closed or in a background tab. Clicks open webpush.fcmOptions.link, which
 * the CPaaS sets. Config mirrors src/config/firebase.ts; keep the SDK version in
 * step with the `firebase` package. */
importScripts('https://www.gstatic.com/firebasejs/13.1.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/13.1.0/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: 'AIzaSyCRmM3JoEoPZrxhSDQgvkb-l_behuN5BTc',
  authDomain: 'team-inbox-cf6af.firebaseapp.com',
  projectId: 'team-inbox-cf6af',
  storageBucket: 'team-inbox-cf6af.firebasestorage.app',
  messagingSenderId: '282238246056',
  appId: '1:282238246056:web:83e69a3c956268cca3369d',
});

// Our own notifications (data-only pushes, and pushes that arrive while the app is open)
// open the chat they are about. Registered before Firebase's handler; Firebase's own
// notifications carry no `wasb` flag and are left to it.
self.addEventListener('notificationclick', (event) => {
  const data = event.notification.data || {};
  if (!data.wasb) return;
  event.stopImmediatePropagation();
  event.notification.close();
  const url = new URL(data.url || '/', self.location.origin).href;
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      for (const c of list) {
        if (new URL(c.url).origin === self.location.origin && 'focus' in c) {
          c.focus();
          if ('navigate' in c) return c.navigate(url).catch(() => undefined);
          return undefined;
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});

const messaging = firebase.messaging();

/** Turns a push into a notification. Used for data-only pushes (Firebase shows the others). */
const show = (payload) => {
  const d = payload.data || {};
  const title = d.title || d.name || d.sender || 'New WhatsApp message';
  const body = d.body || d.message || d.text || '';
  const chat = d.chat || d.chat_id || d.contact || '';
  return self.registration.showNotification(title, {
    body,
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    tag: chat || undefined,
    renotify: !!chat,
    vibrate: [0, 250, 250, 250],
    data: { wasb: true, url: chat ? `/chat/${chat}` : '/' },
  });
};

messaging.onBackgroundMessage((payload) => {
  if (payload.notification) return undefined; // already shown by Firebase
  return show(payload);
});
