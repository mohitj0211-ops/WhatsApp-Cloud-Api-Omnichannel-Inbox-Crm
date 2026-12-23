/**
 * Team members & roles — manage who can use this account's number and what
 * they can do. Owners (and members granted a team-management permission) can:
 *   • see members and pending invites
 *   • invite someone by email and give them a role
 *   • change a member's role or remove them
 *   • create, edit and delete roles, ticking exactly what each role may do
 *
 * All of this talks to the partner SSO directly (see services/sso/client);
 * the server emails each invite its own join link. A member whose email has
 * access to more than one number switches between them from Manage accounts.
 */
import type { Invitation, Member, PermissionCatalogue, Role } from '@ab-ecosystem/sso';
import { Mail, Pencil, Plus, Shield, Trash2, UserPlus, X } from 'lucide-react-native';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { PermissionMatrix } from '@/components/team/PermissionMatrix';
import { Button, Card, Chip, EmptyState, Input, Row, Screen, SegmentedControl, Sheet, Text } from '@/components/ui';
import { confirmAction, showAlert } from '@/lib/dialog';
import {
  createInvite,
  createRole,
  deleteRole,
  expandPermissions,
  getPermissions,
  listInvites,
  listMembers,
  listRoles,
  revokeInvite,
  revokeMember,
  updateMember,
  updateRole,
} from '@/services/sso/client';
import { toast } from '@/lib/toast';
import { useAuthStore, useCanManageTeam } from '@/stores/auth';
import { useTheme } from '@/theme/ThemeProvider';

type Tab = 'members' | 'roles';

/**
 * Ready-made roles, so a non-technical owner can pick "this role is for support"
 * instead of ticking permissions one by one. Each one's permissions are matched
 * against the live catalogue (`templateKeys`), not hard-coded, so they stay
 * correct whatever the plan includes.
 */
type RoleTemplate = { key: string; title: string; description: string; scope: 'own' | 'all'; pick: (a: { key: string; verb: string }, feature: string) => boolean };

const ROLE_TEMPLATES: RoleTemplate[] = [
  { key: 'admin', title: 'Administrator', description: 'Full access to everything, including the team and settings.', scope: 'all', pick: () => true },
  { key: 'manager', title: 'Manager', description: 'Can do everything day to day, but not permanently delete records.', scope: 'all', pick: (a) => a.verb.toLowerCase() !== 'delete' },
  { key: 'support', title: 'Support agent', description: 'Handles WhatsApp chats and the contacts they work with. Sees only their own chats.', scope: 'own', pick: (a, f) => /CHAT/i.test(f) || (/CONTACT/i.test(f) && /(list|update|create)/i.test(a.verb)) || /CANNED_REPLY/i.test(a.key) },
  { key: 'marketer', title: 'Marketer', description: 'Runs campaigns and templates and works with the contact list.', scope: 'all', pick: (a, f) => /CAMPAIGN|TEMPLATE|SEGMENT/i.test(f) || (/CONTACT/i.test(f) && /(list|export)/i.test(a.verb)) },
  { key: 'viewer', title: 'Viewer (read-only)', description: 'Can see things, but not change anything.', scope: 'own', pick: (a) => a.verb.toLowerCase() === 'list' },
];

/** The action keys a template selects, read from the live permission catalogue. */
function templateKeys(catalogue: PermissionCatalogue | undefined, tpl: RoleTemplate): string[] {
  const out: string[] = [];
  for (const g of catalogue?.groups ?? []) for (const f of g.features ?? []) for (const a of f.actions ?? []) if (tpl.pick({ key: a.key, verb: a.verb }, f.key)) out.push(a.key);
  return out;
}

/** Owner self-row + members + pending invites, loaded together. */
type TeamData = { members: Member[]; invites: Invitation[] };

export default function TeamScreen() {
  const { colors } = useTheme();
  const token = useAuthStore((s) => s.token);
  const ctx = useAuthStore((s) => s.context);
  const profile = useAuthStore((s) => s.profile);
  const canManage = useCanManageTeam();

  const [tab, setTab] = useState<Tab>('members');

  if (!canManage) {
    return (
      <Screen title="Team members" subtitle="Manage who can use this account" hero back scroll maxWidth={900}>
        <EmptyState icon={<Shield size={26} color={colors.primary} />} title="You don't manage this team" body="Ask the account owner to invite members or change roles." />
      </Screen>
    );
  }

  return (
    <Screen title="Team members" subtitle="Invite people, give them a role, and manage access" hero back scroll maxWidth={900}>
      <View style={{ marginTop: 6, marginBottom: 12 }}>
        <SegmentedControl<Tab>
          value={tab}
          onChange={setTab}
          options={[
            { value: 'members', label: 'Members' },
            { value: 'roles', label: 'Roles' },
          ]}
        />
      </View>
      {!token ? null : tab === 'members' ? (
        <MembersTab token={token} ownerEmail={profile?.email ?? ''} ownerName={[profile?.firstName, profile?.lastName].filter(Boolean).join(' ') || profile?.email || 'You'} isOwner={ctx?.isOwner ?? true} />
      ) : (
        <RolesTab token={token} />
      )}
    </Screen>
  );
}

/* ------------------------------------------------------------------ */
/* Members                                                             */
/* ------------------------------------------------------------------ */

function MembersTab({ token, ownerEmail, ownerName, isOwner }: { token: string; ownerEmail: string; ownerName: string; isOwner: boolean }) {
  const { colors, radius } = useTheme();
  const [data, setData] = useState<TeamData | null>(null);
  const [roles, setRoles] = useState<Role[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);
  const [editMember, setEditMember] = useState<Member | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [members, invites, roleList] = await Promise.all([listMembers(token, 'active'), listInvites(token).catch(() => []), listRoles(token).catch(() => [])]);
      setData({ members, invites: invites.filter((i) => (i.status ?? 'pending').toLowerCase() === 'pending') });
      setRoles(roleList);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load your team');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load sets loading state
    void load();
  }, [load]);

  if (loading && !data) return <Loading />;
  if (error && !data)
    return <EmptyState title="Team couldn't be loaded" body={error} action="Retry" onAction={() => void load()} />;

  const members = data?.members ?? [];
  const invites = data?.invites ?? [];

  return (
    <View style={{ gap: 16 }}>
      <Button title="Invite a member" variant="primary" icon={<UserPlus size={17} color={colors.onPrimary} />} onPress={() => setInviting(true)} />

      <Section title="Members" count={members.length + (isOwner ? 1 : 0)}>
        <Card padded={false}>
          {isOwner ? <MemberRow name={ownerName} email={ownerEmail} roleLabel="Owner" owner first /> : null}
          {members.map((m, i) => (
            <MemberRow
              key={m.id}
              name={m.name || m.email || 'Member'}
              email={m.email ?? ''}
              roleLabel={m.role?.title || 'No role'}
              status={m.status}
              first={!isOwner && i === 0}
              onPress={() => setEditMember(m)}
            />
          ))}
          {!members.length && !isOwner ? (
            <View style={{ padding: 16 }}>
              <Text tone="muted">No members yet.</Text>
            </View>
          ) : null}
        </Card>
      </Section>

      {invites.length ? (
        <Section title="Pending invites" count={invites.length}>
          <Card padded={false}>
            {invites.map((inv, i) => (
              <Row key={inv.id} style={[{ alignItems: 'center', padding: 14, gap: 10 }, i > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border } : null]}>
                <Mail size={16} color={colors.textMuted} />
                <View style={{ flex: 1 }}>
                  <Text variant="bodyStrong" numberOfLines={1}>
                    {inv.email}
                  </Text>
                  <Text variant="caption" tone="muted">
                    {inv.role?.title ? `Invited as ${inv.role.title}` : 'Invited — no role'}
                  </Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Revoke invite for ${inv.email}`}
                  onPress={() =>
                    void confirmAction({ title: 'Revoke invite?', message: `${inv.email} will no longer be able to join with this invite.`, confirmText: 'Revoke', cancelText: 'Cancel', destructive: true }).then(async (ok) => {
                      if (!ok) return;
                      try {
                        await revokeInvite(token, inv.id);
                        await load();
                      } catch (e) {
                        showAlert('Could not revoke', e instanceof Error ? e.message : 'Please try again.');
                      }
                    })
                  }
                  style={[styles.iconBtn, { borderRadius: radius.sm }]}
                >
                  <X size={16} color={colors.danger} />
                </Pressable>
              </Row>
            ))}
          </Card>
        </Section>
      ) : null}

      {inviting ? <InviteSheet token={token} roles={roles} onClose={() => setInviting(false)} onDone={() => { setInviting(false); void load(); }} /> : null}
      {editMember ? <MemberSheet token={token} member={editMember} roles={roles} onClose={() => setEditMember(null)} onDone={() => { setEditMember(null); void load(); }} /> : null}
    </View>
  );
}

function MemberRow({ name, email, roleLabel, status, owner, first, onPress }: { name: string; email: string; roleLabel: string; status?: string; owner?: boolean; first?: boolean; onPress?: () => void }) {
  const { colors } = useTheme();
  const revoked = (status ?? '').toLowerCase() === 'revoked';
  const body = (
    <Row style={[{ alignItems: 'center', padding: 14, gap: 12 }, !first ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border } : null]}>
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {name}
        </Text>
        {email ? (
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {email}
          </Text>
        ) : null}
      </View>
      <Chip label={revoked ? 'Revoked' : roleLabel} tone={owner ? 'primary' : revoked ? 'danger' : 'neutral'} small />
    </Row>
  );
  if (!onPress) return body;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`Edit ${name}`} style={({ hovered, pressed }: { hovered?: boolean; pressed?: boolean }) => [{ backgroundColor: hovered || pressed ? colors.surfaceAlt : 'transparent' }]}>
      {body}
    </Pressable>
  );
}

/** A role chooser used by both the invite and member sheets. */
function RolePicker({ roles, value, onChange }: { roles: Role[]; value: string | null; onChange: (id: string | null) => void }) {
  return (
    <View>
      <Text variant="caption" weight="600" tone="muted" style={{ marginBottom: 8 }}>
        Role
      </Text>
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        <Chip label="No role" selected={!value} onPress={() => onChange(null)} />
        {roles.map((r) => (
          <Chip key={r.id} label={r.title} selected={value === r.id} onPress={() => onChange(r.id)} />
        ))}
      </Row>
      {!roles.length ? (
        <Text variant="caption" tone="faint" style={{ marginTop: 6 }}>
          No roles yet — add one in the Roles tab to control what a member can do. Without a role, a member can sign in but has no permissions.
        </Text>
      ) : null}
    </View>
  );
}

function InviteSheet({ token, roles, onClose, onDone }: { token: string; roles: Role[]; onClose: () => void; onDone: () => void }) {
  const [email, setEmail] = useState('');
  const [roleId, setRoleId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());

  const submit = async () => {
    if (!valid) {
      setErr('Enter a valid email address');
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      await createInvite(token, { email: email.trim(), role: roleId });
      onDone();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not send the invite');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      locked={busy}
      title="Invite a member"
      subtitle="We'll email them a link to join this account."
      footer={<Button title="Send invite" variant="primary" loading={busy} disabled={!valid} onPress={() => void submit()} />}
    >
      <View style={{ gap: 16 }}>
        <Input label="Email address" value={email} onChangeText={setEmail} placeholder="name@company.com" autoCapitalize="none" keyboardType="email-address" error={err ?? undefined} />
        <RolePicker roles={roles} value={roleId} onChange={setRoleId} />
      </View>
    </Sheet>
  );
}

function MemberSheet({ token, member, roles, onClose, onDone }: { token: string; member: Member; roles: Role[]; onClose: () => void; onDone: () => void }) {
  const { colors } = useTheme();
  const [roleId, setRoleId] = useState<string | null>(member.role?.id ?? null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      await updateMember(token, member.id, { role: roleId });
      onDone();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not update this member');
      setBusy(false);
    }
  };

  const remove = () =>
    void confirmAction({ title: 'Remove member?', message: `${member.name || member.email} will lose access to this account. You can invite them again later.`, confirmText: 'Remove', cancelText: 'Cancel', destructive: true }).then(async (ok) => {
      if (!ok) return;
      setBusy(true);
      try {
        await revokeMember(token, member.id);
        onDone();
      } catch (e) {
        showAlert('Could not remove', e instanceof Error ? e.message : 'Please try again.');
        setBusy(false);
      }
    });

  return (
    <Sheet open onClose={onClose} locked={busy} title={member.name || member.email || 'Member'} subtitle={member.email || undefined} footer={<Button title="Save role" variant="primary" loading={busy} onPress={() => void save()} />}>
      <View style={{ gap: 18 }}>
        <RolePicker roles={roles} value={roleId} onChange={setRoleId} />
        {err ? <Text tone="danger" variant="caption">{err}</Text> : null}
        <Button title="Remove from account" variant="danger" icon={<Trash2 size={16} color={colors.danger} />} onPress={remove} disabled={busy} />
      </View>
    </Sheet>
  );
}

/* ------------------------------------------------------------------ */
/* Roles                                                               */
/* ------------------------------------------------------------------ */

function RolesTab({ token }: { token: string }) {
  const { colors } = useTheme();
  const [roles, setRoles] = useState<Role[] | null>(null);
  const [catalogue, setCatalogue] = useState<PermissionCatalogue | undefined>(undefined);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Role | 'new' | null>(null);
  const [adding, setAdding] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [roleList, cat] = await Promise.all([listRoles(token), getPermissions(token).catch(() => undefined)]);
      setRoles(roleList);
      setCatalogue(cat);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load roles');
    } finally {
      setLoading(false);
    }
  }, [token]);

  const addTemplate = async (tpl: RoleTemplate) => {
    setAdding(tpl.key);
    try {
      await createRole(token, { title: tpl.title, description: tpl.description, permission: expandPermissions(catalogue, templateKeys(catalogue, tpl)), data_scope: tpl.scope });
      await load();
      toast(`Added the “${tpl.title}” role`);
    } catch (e) {
      showAlert('Could not add that role', e instanceof Error ? e.message : 'Please try again.');
    } finally {
      setAdding(null);
    }
  };

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial load sets loading state
    void load();
  }, [load]);

  if (loading && !roles) return <Loading />;
  if (error && !roles) return <EmptyState title="Roles couldn't be loaded" body={error} action="Retry" onAction={() => void load()} />;

  const list = roles ?? [];
  const have = new Set(list.map((r) => r.title.trim().toLowerCase()));

  return (
    <View style={{ gap: 16 }}>
      <Button title="Create a role" variant="primary" icon={<Plus size={17} color={colors.onPrimary} />} onPress={() => setEditing('new')} />

      <View style={{ gap: 8 }}>
        <Text variant="caption" weight="600" tone="muted" style={{ paddingHorizontal: 4 }}>
          Ready-made roles — tap Add to use one, then tweak it if you like
        </Text>
        <Card padded={false}>
          {ROLE_TEMPLATES.map((tpl, i) => {
            const added = have.has(tpl.title.toLowerCase());
            return (
              <Row key={tpl.key} style={[{ alignItems: 'center', gap: 12, padding: 14 }, i > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border } : null]}>
                <View style={{ flex: 1 }}>
                  <Text variant="bodyStrong">{tpl.title}</Text>
                  <Text variant="caption" tone="muted">{tpl.description}</Text>
                </View>
                <Button size="sm" variant={added ? 'ghost' : 'secondary'} title={added ? 'Added' : 'Add'} disabled={added || adding !== null} loading={adding === tpl.key} onPress={() => void addTemplate(tpl)} />
              </Row>
            );
          })}
        </Card>
      </View>

      {!list.length ? (
        <EmptyState icon={<Shield size={24} color={colors.primary} />} title="No custom roles yet" body="Pick a ready-made role above, or create your own and tick exactly what it can do." />
      ) : (
        <Card padded={false}>
          {list.map((r, i) => (
            <Pressable
              key={r.id}
              onPress={() => setEditing(r)}
              accessibilityRole="button"
              accessibilityLabel={`Edit role ${r.title}`}
              style={({ hovered, pressed }: { hovered?: boolean; pressed?: boolean }) => [
                { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
                i > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border } : null,
                { backgroundColor: hovered || pressed ? colors.surfaceAlt : 'transparent' },
              ]}
            >
              <Shield size={18} color={colors.textMuted} />
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong" numberOfLines={1}>
                  {r.title}
                </Text>
                <Text variant="caption" tone="muted" numberOfLines={1}>
                  {(r.permission?.length ?? 0)} permission{(r.permission?.length ?? 0) === 1 ? '' : 's'}
                  {r.data_scope === 'all' ? ' · all records' : ' · own records'}
                  {r.description ? ` · ${r.description}` : ''}
                </Text>
              </View>
              <Pencil size={15} color={colors.textFaint} />
            </Pressable>
          ))}
        </Card>
      )}
      {editing ? <RoleEditor token={token} role={editing === 'new' ? null : editing} catalogue={catalogue} onClose={() => setEditing(null)} onDone={() => { setEditing(null); void load(); }} /> : null}
    </View>
  );
}

function RoleEditor({ token, role, catalogue, onClose, onDone }: { token: string; role: Role | null; catalogue?: PermissionCatalogue; onClose: () => void; onDone: () => void }) {
  const { colors } = useTheme();
  const [title, setTitle] = useState(role?.title ?? '');
  const [description, setDescription] = useState(role?.description ?? '');
  const [scope, setScope] = useState<'own' | 'all'>(role?.data_scope === 'all' ? 'all' : 'own');
  const [selected, setSelected] = useState<Set<string>>(() => new Set(role?.permission ?? []));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const toggle = useCallback((key: string, next: boolean) => {
    setSelected((prev) => {
      const n = new Set(prev);
      if (next) n.add(key);
      else n.delete(key);
      return n;
    });
  }, []);

  const count = selected.size;

  const applyTemplate = (tpl: RoleTemplate) => {
    setTitle((cur) => cur || tpl.title);
    setDescription(tpl.description);
    setScope(tpl.scope);
    setSelected(new Set(templateKeys(catalogue, tpl)));
  };

  const save = async () => {
    if (!title.trim()) {
      setErr('Give the role a name');
      return;
    }
    setBusy(true);
    setErr(null);
    const permission = expandPermissions(catalogue, selected);
    try {
      if (role) await updateRole(token, role.id, { title: title.trim(), description: description.trim(), permission, data_scope: scope });
      else await createRole(token, { title: title.trim(), description: description.trim(), permission, data_scope: scope });
      onDone();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not save this role');
      setBusy(false);
    }
  };

  const remove = () =>
    role
      ? void confirmAction({ title: 'Delete role?', message: `"${role.title}" will be removed. Members who have it will keep access but lose its permissions.`, confirmText: 'Delete', cancelText: 'Cancel', destructive: true }).then(async (ok) => {
          if (!ok) return;
          setBusy(true);
          try {
            await deleteRole(token, role.id);
            onDone();
          } catch (e) {
            showAlert('Could not delete', e instanceof Error ? e.message : 'Please try again.');
            setBusy(false);
          }
        })
      : undefined;

  return (
    <Sheet
      open
      onClose={onClose}
      locked={busy}
      scroll
      width={640}
      title={role ? 'Edit role' : 'Create a role'}
      subtitle={`${count} permission${count === 1 ? '' : 's'} selected`}
      footer={<Button title={role ? 'Save role' : 'Create role'} variant="primary" loading={busy} onPress={() => void save()} />}
    >
      <View style={{ gap: 18 }}>
        {!role && catalogue ? (
          <View>
            <Text variant="caption" weight="600" tone="muted" style={{ marginBottom: 8 }}>
              Start from a template (optional)
            </Text>
            <Row gap={8} style={{ flexWrap: 'wrap' }}>
              {ROLE_TEMPLATES.map((tpl) => (
                <Chip key={tpl.key} label={tpl.title} onPress={() => applyTemplate(tpl)} />
              ))}
            </Row>
          </View>
        ) : null}
        <Input label="Role name" value={title} onChangeText={setTitle} placeholder="e.g. Support agent" error={err && !title.trim() ? err : undefined} />
        <Input label="Description (optional)" value={description} onChangeText={setDescription} placeholder="What this role is for" />
        <View>
          <Text variant="caption" weight="600" tone="muted" style={{ marginBottom: 8 }}>
            Which records this role can see
          </Text>
          <SegmentedControl<'own' | 'all'>
            value={scope}
            onChange={setScope}
            options={[
              { value: 'own', label: 'Only their own' },
              { value: 'all', label: 'All records' },
            ]}
          />
        </View>
        <View>
          <Text variant="caption" weight="600" tone="muted" style={{ marginBottom: 10 }}>
            Permissions
          </Text>
          {catalogue ? (
            <PermissionMatrix catalogue={catalogue} selected={selected} onToggle={toggle} disabled={busy} />
          ) : (
            <Text tone="muted" variant="caption">
              {"The permission list couldn't be loaded, so this role will be saved with no permissions. Close and reopen to try again."}
            </Text>
          )}
        </View>
        {err && title.trim() ? <Text tone="danger" variant="caption">{err}</Text> : null}
        {role ? <Button title="Delete role" variant="danger" icon={<Trash2 size={16} color={colors.danger} />} onPress={remove} disabled={busy} /> : null}
      </View>
    </Sheet>
  );
}

/* ------------------------------------------------------------------ */

function Section({ title, count, children }: { title: string; count: number; children: React.ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <Row style={{ paddingHorizontal: 4, alignItems: 'baseline' }}>
        <Text variant="caption" weight="600" tone="muted" style={{ flex: 1 }}>
          {title}
        </Text>
        <Text variant="caption" tone="faint" style={{ fontVariant: ['tabular-nums'] }}>
          {count}
        </Text>
      </Row>
      {children}
    </View>
  );
}

function Loading() {
  const { colors } = useTheme();
  return (
    <View style={{ paddingVertical: 40, alignItems: 'center' }}>
      <ActivityIndicator color={colors.primary} />
    </View>
  );
}

const styles = StyleSheet.create({
  iconBtn: { padding: 8 },
});
