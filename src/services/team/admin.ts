/**
 * Owner-side team management (Option B), talking to OUR engine's /team/admin/*
 * routes. Authenticated with the owner's existing dashboard sign-in (the same
 * token + client-id the /legacy routes use); the engine confirms the caller is
 * an admin via the login service before allowing any of this.
 */
import { env } from '@/config/env';
import { activeClientId } from '@/services/crm/client';
import { originHeaders } from '@/services/sso/client';
import { activeAccountId, tokenFor } from '@/stores/accounts';

export type AdminChannel = { panel?: string; channelId: string; name: string };
export type AdminMember = {
  email: string; roles: string[]; roleIds: string[];
  disabled: boolean; mustReset: boolean; channels: AdminChannel[]; createdAt?: number;
};
export type AdminRole = { id: string; name: string; perms: string[] };

/** Ready-made roles an owner can add in one tap, then customise. */
export const ROLE_TEMPLATES: { name: string; perms: string[] }[] = [
  { name: 'Administrator', perms: ['*'] },
  { name: 'Manager', perms: ['*'] },
  { name: 'Support agent', perms: ['inbox.read', 'inbox.reply', 'contacts.read', 'contacts.edit', 'campaigns.read'] },
  { name: 'Marketer', perms: ['broadcasts.read', 'broadcasts.send', 'campaigns.read', 'templates.read', 'contacts.read'] },
  { name: 'Viewer', perms: ['inbox.read', 'inbox.all', 'contacts.read', 'broadcasts.read', 'campaigns.read', 'templates.read'] },
];

const FRIENDLY: Record<string, string> = {
  not_admin: 'Only the account owner can manage the team.',
  no_channels: 'Pick at least one WhatsApp number to share.',
  bad_email: 'Enter a valid email address.',
  bad_role: 'That role no longer exists. Pick another.',
  no_member: 'That member no longer exists.',
  weak_password: 'Use at least 8 characters.',
  sign_in_required: 'Please sign in again.',
};

const base = () => (env.legacyUrl || '').replace(/\/+$/, '');

async function admin<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!base()) throw new Error('Team management is not available in this app build.');
  let res: Response;
  try {
    res = await fetch(`${base()}${path}`, {
      ...init,
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${tokenFor(activeAccountId())}`,
        'x-client-id': activeClientId(),
        ...originHeaders(),
        ...(init.headers ?? {}),
      },
    });
  } catch {
    throw new Error("Can't reach WA Starbuz. Check your internet connection and try again.");
  }
  const body = (await res.json().catch(() => ({}))) as { error?: string; detail?: string } & Record<string, unknown>;
  if (!res.ok) {
    const code = body?.error;
    throw new Error((code && FRIENDLY[code]) || body?.detail || 'Something went wrong. Try again.');
  }
  return body as T;
}

export const adminListMembers = () => admin<{ members: AdminMember[] }>('/team/admin/members').then((r) => r.members);
export const adminListRoles = () => admin<{ roles: AdminRole[] }>('/team/admin/roles').then((r) => r.roles);

export const adminInvite = (email: string, roleIds: string[], channels: AdminChannel[]) =>
  admin<{ ok: boolean; invited: string; link: string; email_result: unknown }>('/team/admin/invite', {
    method: 'POST',
    body: JSON.stringify({ email, roleIds, channels }),
  });

/** Owner sets a new password directly (forces a change on next sign-in), or sends a reset link. */
export const adminSetPassword = (email: string, opts: { password?: string; sendReset?: boolean }) =>
  admin<{ ok: boolean; sent?: boolean; mustReset?: boolean }>(`/team/admin/members/${encodeURIComponent(email)}/password`, {
    method: 'POST',
    body: JSON.stringify(opts.sendReset ? { sendReset: true } : { password: opts.password }),
  });

export const adminUpdateMember = (email: string, patch: { roleIds?: string[]; channels?: AdminChannel[]; disabled?: boolean }) =>
  admin<{ ok: boolean }>(`/team/admin/members/${encodeURIComponent(email)}`, { method: 'PATCH', body: JSON.stringify(patch) });

export const adminRemoveMember = (email: string) =>
  admin<{ ok: boolean }>(`/team/admin/members/${encodeURIComponent(email)}`, { method: 'DELETE' });

export const adminCreateRole = (name: string, perms: string[]) =>
  admin<{ ok: boolean; role: AdminRole }>('/team/admin/roles', { method: 'POST', body: JSON.stringify({ name, perms }) });

/** Edit an existing role (keeps its id, changes name/permissions). */
export const adminUpdateRole = (id: string, name: string, perms: string[]) =>
  admin<{ ok: boolean; role: AdminRole }>('/team/admin/roles', { method: 'POST', body: JSON.stringify({ id, name, perms }) });

export const adminDeleteRole = (id: string) =>
  admin<{ ok: boolean }>(`/team/admin/roles/${encodeURIComponent(id)}`, { method: 'DELETE' });

/**
 * What an owner can grant a role, ticked per role. The engine enforces these keys
 * as screens move into team mode; the owner can mix and match them freely.
 */
export const TEAM_PERMISSIONS: { key: string; label: string }[] = [
  { key: '*', label: 'Full access (everything)' },
  { key: 'inbox.read', label: 'See chats assigned to them' },
  { key: 'inbox.all', label: 'See all chats (not just assigned)' },
  { key: 'inbox.reply', label: 'Reply to chats' },
  { key: 'contacts.read', label: 'See contacts' },
  { key: 'contacts.edit', label: 'Add & edit contacts' },
  { key: 'broadcasts.read', label: 'See broadcasts' },
  { key: 'broadcasts.send', label: 'Send broadcasts' },
  { key: 'campaigns.read', label: 'See campaign history' },
  { key: 'templates.read', label: 'See message templates' },
];
