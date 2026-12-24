/**
 * Team-member access (Option B). A team member signs in against OUR engine
 * (EXPO_PUBLIC_LEGACY_URL), not the login service. The engine checks our own
 * membership store and serves each invited channel's data with that channel's
 * own token. This is entirely separate from the owner (SSO) sign-in.
 */
import { env } from '@/config/env';
import { useTeamStore } from '@/stores/team';

export type TeamChannel = { panel?: string; channelId: string; name: string };
export type TeamMe = { email: string; role: string | null; roles?: string[]; perms: string[]; mustReset: boolean; channels: TeamChannel[] };
export type TeamContact = { id: string; name: string; number: string; email: string; lastSeen?: string | null };

/** True if the member's combined roles allow an action ("*" = everything). */
export const memberCan = (me: TeamMe | null, perm: string) => !!me && (me.perms?.includes('*') || me.perms?.includes(perm));

export class TeamError extends Error {
  status?: number;
  code?: string;
  constructor(message: string, status?: number, code?: string) {
    super(message);
    this.name = 'TeamError';
    this.status = status;
    this.code = code;
  }
}

const FRIENDLY: Record<string, string> = {
  bad_credentials: 'Wrong email or password. Check them and try again.',
  sign_in_required: 'Please sign in again.',
  slow_down: 'Too many tries in a short time. Wait a few minutes and try again.',
  weak_password: 'Use at least 8 characters.',
  invite_invalid: 'This invite link is no longer valid. Ask your admin to send a new one.',
  reset_invalid: 'This reset link has expired. Ask for a new one.',
  no_access_to_channel: "You don't have access to this WhatsApp number.",
  not_allowed: "Your role can't do this.",
  bad_email: 'Enter a valid email address.',
  upstream: "Couldn't load this just now. Try again in a moment.",
};

const base = () => (env.legacyUrl || '').replace(/\/+$/, '');

async function call<T>(path: string, init: RequestInit = {}, auth = true): Promise<T> {
  if (!base()) throw new TeamError('Team access is not available in this app build.', 0, 'no_base');
  const token = auth ? useTeamStore.getState().token : null;
  let res: Response;
  try {
    res = await fetch(`${base()}${path}`, {
      ...init,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...(init.headers ?? {}) },
    });
  } catch {
    throw new TeamError("Can't reach WA Starbuz. Check your internet connection and try again.", 0, 'network');
  }
  const body = (await res.json().catch(() => ({}))) as { error?: string; detail?: string } & Record<string, unknown>;
  if (res.status === 401 && auth) useTeamStore.getState().signOut();
  if (!res.ok) {
    const code = body?.error;
    const msg = (code && FRIENDLY[code]) || body?.detail || 'Something went wrong. Try again in a moment.';
    throw new TeamError(msg, res.status, code);
  }
  return body as T;
}

type SessionResult = { token: string; me: TeamMe };

export const teamLogin = (email: string, password: string) =>
  call<SessionResult>('/team/login', { method: 'POST', body: JSON.stringify({ email, password }) }, false);

export const teamInviteInfo = (token: string) =>
  call<{ mode: 'invite' | 'reset'; email: string; role?: string | null }>(`/team/invite/${encodeURIComponent(token)}`, { method: 'GET' }, false);

export const teamAccept = (token: string, password: string) =>
  call<SessionResult>('/team/accept', { method: 'POST', body: JSON.stringify({ token, password }) }, false);

export const teamReset = (token: string, password: string) =>
  call<SessionResult>('/team/reset', { method: 'POST', body: JSON.stringify({ token, password }) }, false);

export const teamForgot = (email: string) =>
  call<{ ok: boolean }>('/team/forgot', { method: 'POST', body: JSON.stringify({ email }) }, false);

export const teamMe = () => call<{ me: TeamMe }>('/team/me', { method: 'GET' });

export const teamChangePassword = (current: string, password: string) =>
  call<{ ok: boolean }>('/team/change-password', { method: 'POST', body: JSON.stringify({ current, password }) });

export type LegacyCampaignRow = {
  id: string; name: string; type: string; mode: string; status: string;
  receivers: number; queueSize: number; messages: number;
  scheduledAt: number | null; processedAt: number | null; completedAt: number | null; createdAt: number | null;
};

export const teamCampaigns = (channelId: string, page = 1) =>
  call<{ page: number; rows: LegacyCampaignRow[]; more: boolean }>(`/team/channels/${encodeURIComponent(channelId)}/campaigns?page=${page}`, { method: 'GET' });

export const teamContacts = (channelId: string, page = 1) =>
  call<{ page: number; rows: TeamContact[]; more: boolean }>(`/team/channels/${encodeURIComponent(channelId)}/contacts?page=${page}`, { method: 'GET' });

export type TeamField = { id: string; name: string; type?: string; value: string };
export const teamContactFields = (channelId: string, chatId: string) =>
  call<{ fields: TeamField[] }>(`/team/channels/${encodeURIComponent(channelId)}/contacts/${encodeURIComponent(chatId)}/fields`, { method: 'GET' });

export const teamUpdateContactFields = (channelId: string, chatId: string, data: { id: string; value: string }[]) =>
  call<{ ok: boolean }>(`/team/channels/${encodeURIComponent(channelId)}/contacts/${encodeURIComponent(chatId)}/fields`, { method: 'POST', body: JSON.stringify({ data }) });

export type TeamChat = { id: string; name: string; number: string; lastSeen: string | null; lastMessage: string; unread: number };
export const teamChats = (channelId: string, page = 1) =>
  call<{ page: number; rows: TeamChat[]; more: boolean; scope: 'all' | 'assigned' }>(`/team/channels/${encodeURIComponent(channelId)}/chats?page=${page}`, { method: 'GET' });

export type TeamMessage = { id: string; text: string; type: string; outgoing: boolean; at: string | null };
export const teamChatMessages = (channelId: string, chatId: string, page = 1) =>
  call<{ page: number; messages: TeamMessage[]; more: boolean }>(`/team/channels/${encodeURIComponent(channelId)}/chats/${encodeURIComponent(chatId)}/messages?page=${page}`, { method: 'GET' });

export const teamSend = (channelId: string, chatId: string, to: string, text: string) =>
  call<{ ok: boolean; id: string | null }>(`/team/channels/${encodeURIComponent(channelId)}/chats/${encodeURIComponent(chatId)}/send`, { method: 'POST', body: JSON.stringify({ to, text }) });
