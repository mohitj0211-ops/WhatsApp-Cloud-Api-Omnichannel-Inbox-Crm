/**
 * Firebase web app config. These are public identifiers (the same ones shipped
 * in google-services.json / GoogleService-Info.plist), not secrets. Keep in
 * sync with public/firebase-messaging-sw.js, which can't import this file.
 */
/** WA Starbuz's own Firebase project (wastarbuz-app), set as the FCM resource in the partner panel. */
export const firebaseWebConfig = {
  apiKey: 'AIzaSyA4ZzgA47WHUFytr87nXWnT8yLctmIj1D0',
  authDomain: 'wastarbuz-app.firebaseapp.com',
  projectId: 'wastarbuz-app',
  storageBucket: 'wastarbuz-app.firebasestorage.app',
  messagingSenderId: '430463162780',
  appId: '1:430463162780:web:83e69a3c956268cca3369d',
} as const;

/** Web Push certificate (public key) of wastarbuz-app; EXPO_PUBLIC_FIREBASE_VAPID_KEY overrides it. */
export const firebaseVapidKey = 'BPNz2SkSoAQbKu7kjRPODTO_A3NvQ9TRFr-pd2CNwGS0YXbpoiuG9fKwDbzQclgWZAos50-bFLkreQLFZOPfyVk';
