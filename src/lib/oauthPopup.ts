/**
 * "Continue with Facebook / Google" in a popup, so the page you are on (a bot
 * you are editing) stays as it is. Resolves with the one-time code, which the
 * server exchanges for access.
 */
import { Platform } from 'react-native';

import { googleOauth } from '@/services/bots';

export const oauthRedirect = () => (Platform.OS === 'web' && typeof window !== 'undefined' ? `${window.location.origin}/oauth-callback` : '');

export function oauthPopup(url: string, state: string): Promise<string> {
  return new Promise((resolve, reject) => {
    if (Platform.OS !== 'web' || typeof window === 'undefined') return reject(new Error('Open WA Starbuz on the website to connect.'));
    const w = 560, h = 720;
    const left = Math.max(0, window.screenX + (window.outerWidth - w) / 2);
    const top = Math.max(0, window.screenY + (window.outerHeight - h) / 2);
    const pop = window.open(url, 'wa-oauth', `width=${w},height=${h},left=${left},top=${top}`);
    if (!pop) return reject(new Error('The browser blocked the login window. Allow pop-ups for this site and try again.'));
    let done = false;
    const finish = (fn: () => void) => { if (done) return; done = true; window.removeEventListener('message', onMsg); clearInterval(timer); fn(); };
    const onMsg = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.data?.type !== 'wa-oauth' || e.data.state !== state) return;
      if (e.data.error || !e.data.code) finish(() => reject(new Error(e.data.error || 'Login was cancelled')));
      else finish(() => resolve(String(e.data.code)));
    };
    window.addEventListener('message', onMsg);
    const timer = setInterval(() => { if (pop.closed) finish(() => reject(new Error('Login window closed'))); }, 700);
  });
}

/** Facebook Login for Business (like DoubleTick): with a configuration id, Facebook asks which business portfolio and ad accounts to share. */
export const facebookLoginUrl = (appId: string, state: string, configId?: string) =>
  `https://www.facebook.com/v21.0/dialog/oauth?client_id=${encodeURIComponent(appId)}&redirect_uri=${encodeURIComponent(oauthRedirect())}&response_type=code&state=${encodeURIComponent(state)}${configId ? `&config_id=${encodeURIComponent(configId)}&override_default_response_type=true` : '&scope=ads_read,business_management'}`;

export const googleLoginUrl = (clientId: string, state: string) =>
  `https://accounts.google.com/o/oauth2/v2/auth?client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent(oauthRedirect())}&response_type=code&access_type=offline&prompt=consent&include_granted_scopes=true&scope=${encodeURIComponent('openid email https://www.googleapis.com/auth/drive.file')}&state=${encodeURIComponent(state)}`;

/** Google login in a popup; resolves when the account is connected on the server. */
export async function connectGoogle(channelId: string, clientId: string) {
  const state = `google:${Math.random().toString(36).slice(2, 10)}`;
  const code = await oauthPopup(googleLoginUrl(clientId, state), state);
  return googleOauth(channelId, code, oauthRedirect());
}
