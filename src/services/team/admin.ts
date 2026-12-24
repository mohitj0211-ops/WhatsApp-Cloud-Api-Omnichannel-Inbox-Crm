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
  { name: 'Support agent', perms: ['inbox.view', 'inbox.reply', 'contacts.read', 'contacts.update', 'quickreplies.read', 'campaigns.read'] },
  { name: 'Marketer', perms: ['contacts.read', 'segments.read', 'segments.create', 'campaigns.read', 'campaigns.create', 'broadcasts.send', 'templates.read'] },
  { name: 'Viewer', perms: ['inbox.view', 'inbox.all', 'contacts.read', 'campaigns.read', 'templates.read'] },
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
/**
 * Granular permission catalog, grouped like the old panel (feature → resource →
 * action). The owner ticks any combination; the engine stores the keys verbatim
 * and gates on them. `*` (handled separately in the UI) is full access.
 * Keys are the contract with the engine — never rename a key in use; add new ones.
 */
export type PermAction = { key: string; label: string };
export type PermResource = { resource: string; actions: PermAction[] };
export type PermGroup = { group: string; resources: PermResource[] };

export const PERMISSION_GROUPS: PermGroup[] = [
  {
    group: 'Inbox',
    resources: [
      { resource: 'Chats', actions: [
        { key: 'inbox.view', label: 'Open inbox' },
        { key: 'inbox.reply', label: 'Reply' },
        { key: 'inbox.assign', label: 'Assign / transfer' },
        { key: 'inbox.delete', label: 'Delete chats' },
      ] },
      { resource: 'Chat access', actions: [
        { key: 'inbox.all', label: 'See all chats (off = only chats assigned to them)' },
      ] },
    ],
  },
  {
    group: 'Contacts',
    resources: [
      { resource: 'Contacts', actions: [
        { key: 'contacts.read', label: 'Read' },
        { key: 'contacts.create', label: 'Create' },
        { key: 'contacts.update', label: 'Update' },
        { key: 'contacts.export', label: 'Export' },
        { key: 'contacts.delete', label: 'Delete' },
      ] },
      { resource: 'Custom fields', actions: [
        { key: 'fields.read', label: 'Read' },
        { key: 'fields.create', label: 'Create' },
        { key: 'fields.update', label: 'Update' },
        { key: 'fields.delete', label: 'Delete' },
      ] },
      { resource: 'Tags', actions: [
        { key: 'tags.read', label: 'Read' },
        { key: 'tags.manage', label: 'Manage' },
      ] },
      { resource: 'Segments', actions: [
        { key: 'segments.read', label: 'Read' },
        { key: 'segments.create', label: 'Create' },
        { key: 'segments.update', label: 'Update' },
        { key: 'segments.delete', label: 'Delete' },
      ] },
      { resource: 'Quick replies', actions: [
        { key: 'quickreplies.read', label: 'Read' },
        { key: 'quickreplies.manage', label: 'Manage' },
      ] },
    ],
  },
  {
    group: 'Campaigns',
    resources: [
      { resource: 'Broadcasts', actions: [
        { key: 'campaigns.read', label: 'See campaign history' },
        { key: 'broadcasts.send', label: 'Send broadcasts' },
        { key: 'campaigns.create', label: 'Create' },
        { key: 'campaigns.update', label: 'Update' },
        { key: 'campaigns.delete', label: 'Delete' },
      ] },
    ],
  },
  {
    group: 'Templates',
    resources: [
      { resource: 'Templates', actions: [
        { key: 'templates.read', label: 'Read' },
        { key: 'templates.create', label: 'Create' },
        { key: 'templates.update', label: 'Update' },
        { key: 'templates.delete', label: 'Delete' },
      ] },
    ],
  },
  {
    group: 'Bots',
    resources: [
      { resource: 'Bots', actions: [
        { key: 'bots.read', label: 'Read' },
        { key: 'bots.create', label: 'Create' },
        { key: 'bots.update', label: 'Update' },
        { key: 'bots.delete', label: 'Delete' },
      ] },
    ],
  },
  {
    group: 'Channels',
    resources: [
      { resource: 'Channels', actions: [
        { key: 'channels.read', label: 'Read' },
        { key: 'channels.update', label: 'Update' },
      ] },
    ],
  },
];

/** Flat list of every grantable key (excludes the `*` master toggle). */
export const ALL_PERMISSION_KEYS: string[] = PERMISSION_GROUPS.flatMap((g) => g.resources.flatMap((r) => r.actions.map((a) => a.key)));
