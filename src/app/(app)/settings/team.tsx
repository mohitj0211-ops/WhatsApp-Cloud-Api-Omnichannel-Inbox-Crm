/**
 * Team members & roles (Option B) — each client account owner manages their own
 * team against our engine (not the login service's plan-gated feature). Owners can
 * invite by email with one or more roles and a choice of WhatsApp numbers, set or
 * reset a member's password, disable or remove them, and create/edit/delete roles
 * (including one-tap ready-made roles). Passwords are stored hashed, so an owner can
 * set or reset one but never see it.
 */
import { useQuery } from '@tanstack/react-query';
import { KeyRound, Mail, Pencil, Plus, Shield, Trash2, UserPlus } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { Button, Card, Chip, EmptyState, Input, Row, Screen, SegmentedControl, Sheet, Text } from '@/components/ui';
import { confirmAction, showAlert } from '@/lib/dialog';
import { toast } from '@/lib/toast';
import { channelName, channelType, listChannels } from '@/services/crm/channels';
import {
  adminCreateRole,
  adminDeleteRole,
  adminInvite,
  adminListMembers,
  adminListRoles,
  adminRemoveMember,
  adminSetPassword,
  adminUpdateMember,
  adminUpdateRole,
  ROLE_TEMPLATES,
  PERMISSION_GROUPS,
  type AdminChannel,
  type AdminMember,
  type AdminRole,
} from '@/services/team/admin';
import { useAuthStore, useCanManageTeam } from '@/stores/auth';
import { useTheme } from '@/theme/ThemeProvider';

type Tab = 'members' | 'roles';

export default function TeamScreen() {
  const { colors } = useTheme();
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
    <Screen title="Team members" subtitle="Invite people, give them roles, and manage access" hero back scroll maxWidth={900}>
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
      {tab === 'members' ? (
        <MembersTab ownerEmail={profile?.email ?? ''} ownerName={[profile?.firstName, profile?.lastName].filter(Boolean).join(' ') || profile?.email || 'You'} />
      ) : (
        <RolesTab />
      )}
    </Screen>
  );
}

/* ------------------------------------------------------------------ */
/* Members                                                             */
/* ------------------------------------------------------------------ */

function useWaChannels() {
  return useQuery({
    queryKey: ['team-wa-channels'],
    queryFn: async (): Promise<AdminChannel[]> => {
      const list = await listChannels();
      return list.filter((c) => channelType(c) === 'whatsapp').map((c) => ({ channelId: c.id, name: channelName(c) }));
    },
  });
}

const useToggleSet = (initial: string[]) => {
  const [set, setSet] = useState<Set<string>>(() => new Set(initial));
  const toggle = (id: string) => setSet((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  return [set, toggle] as const;
};

function MembersTab({ ownerEmail, ownerName }: { ownerEmail: string; ownerName: string }) {
  const { colors } = useTheme();
  const membersQ = useQuery({ queryKey: ['team-members'], queryFn: adminListMembers });
  const rolesQ = useQuery({ queryKey: ['team-roles'], queryFn: adminListRoles });
  const channelsQ = useWaChannels();
  const [inviting, setInviting] = useState(false);
  const [editMember, setEditMember] = useState<AdminMember | null>(null);

  if (membersQ.isLoading) return <Loading />;
  if (membersQ.error)
    return <EmptyState title="Team couldn't be loaded" body={membersQ.error instanceof Error ? membersQ.error.message : 'Please try again.'} action="Retry" onAction={() => void membersQ.refetch()} />;

  const members = membersQ.data ?? [];
  const roles = rolesQ.data ?? [];
  const channels = channelsQ.data ?? [];
  const refresh = () => { void membersQ.refetch(); };

  return (
    <View style={{ gap: 16 }}>
      <Button title="Invite a member" variant="primary" icon={<UserPlus size={17} color={colors.onPrimary} />} onPress={() => setInviting(true)} />

      <Section title="Members" count={members.length + 1}>
        <Card padded={false}>
          <MemberRow name={ownerName} email={ownerEmail} roleLabel="Owner" owner first />
          {members.map((m) => (
            <MemberRow
              key={m.email}
              name={m.email}
              email={m.channels.length ? `${m.channels.length} number${m.channels.length === 1 ? '' : 's'}` : 'No numbers yet'}
              roleLabel={m.disabled ? 'Disabled' : m.roles.length ? m.roles.join(', ') : 'No role'}
              disabled={m.disabled}
              onPress={() => setEditMember(m)}
            />
          ))}
          {!members.length ? (
            <View style={{ padding: 16 }}>
              <Text tone="muted">No members yet. Invite someone to get started.</Text>
            </View>
          ) : null}
        </Card>
      </Section>

      {inviting ? (
        <InviteSheet roles={roles} channels={channels} onClose={() => setInviting(false)} onDone={() => { setInviting(false); refresh(); }} />
      ) : null}
      {editMember ? (
        <MemberSheet member={editMember} roles={roles} channels={channels} onClose={() => setEditMember(null)} onDone={() => { setEditMember(null); refresh(); }} />
      ) : null}
    </View>
  );
}

function MemberRow({ name, email, roleLabel, disabled, owner, first, onPress }: { name: string; email: string; roleLabel: string; disabled?: boolean; owner?: boolean; first?: boolean; onPress?: () => void }) {
  const { colors } = useTheme();
  const body = (
    <Row style={[{ alignItems: 'center', padding: 14, gap: 12 }, !first ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border } : null]}>
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong" numberOfLines={1}>{name}</Text>
        {email ? <Text variant="caption" tone="muted" numberOfLines={1}>{email}</Text> : null}
      </View>
      <Chip label={roleLabel} tone={owner ? 'primary' : disabled ? 'danger' : 'neutral'} small />
    </Row>
  );
  if (!onPress) return body;
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`Edit ${name}`} style={({ hovered, pressed }: { hovered?: boolean; pressed?: boolean }) => [{ backgroundColor: hovered || pressed ? colors.surfaceAlt : 'transparent' }]}>
      {body}
    </Pressable>
  );
}

/** Multi-select role chooser, used by the invite and member sheets. */
function RolePicker({ roles, selected, onToggle }: { roles: AdminRole[]; selected: Set<string>; onToggle: (id: string) => void }) {
  return (
    <View>
      <Text variant="caption" weight="600" tone="muted" style={{ marginBottom: 8 }}>Roles (pick one or more)</Text>
      {roles.length ? (
        <Row gap={8} style={{ flexWrap: 'wrap' }}>
          {roles.map((r) => (
            <Chip key={r.id} label={r.name} selected={selected.has(r.id)} onPress={() => onToggle(r.id)} />
          ))}
        </Row>
      ) : (
        <Text variant="caption" tone="faint">No roles yet — add one in the Roles tab first.</Text>
      )}
    </View>
  );
}

function ChannelPicker({ channels, selected, onToggle }: { channels: AdminChannel[]; selected: Set<string>; onToggle: (id: string) => void }) {
  return (
    <View>
      <Text variant="caption" weight="600" tone="muted" style={{ marginBottom: 8 }}>Which WhatsApp numbers they can use</Text>
      {channels.length === 0 ? (
        <Text variant="caption" tone="faint">No WhatsApp numbers found on this account.</Text>
      ) : (
        <Row gap={8} style={{ flexWrap: 'wrap' }}>
          {channels.map((c) => (
            <Chip key={c.channelId} label={c.name} selected={selected.has(c.channelId)} onPress={() => onToggle(c.channelId)} />
          ))}
        </Row>
      )}
    </View>
  );
}

function InviteSheet({ roles, channels, onClose, onDone }: { roles: AdminRole[]; channels: AdminChannel[]; onClose: () => void; onDone: () => void }) {
  const [email, setEmail] = useState('');
  const [roleSel, toggleRole] = useToggleSet(roles[0] ? [roles[0].id] : []);
  const [picked, togglePick] = useToggleSet(channels.length === 1 ? [channels[0].channelId] : []);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) && picked.size > 0;

  const submit = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setErr('Enter a valid email address');
    if (picked.size === 0) return setErr('Pick at least one WhatsApp number to share');
    setBusy(true);
    setErr(null);
    try {
      await adminInvite(email.trim(), [...roleSel], channels.filter((c) => picked.has(c.channelId)));
      toast('Invite sent');
      onDone();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not send the invite');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet open onClose={onClose} locked={busy} title="Invite a member" subtitle="We'll email them a link to set their password and join." footer={<Button title="Send invite" variant="primary" loading={busy} disabled={!valid} onPress={() => void submit()} />}>
      <View style={{ gap: 16 }}>
        <Input label="Email address" value={email} onChangeText={setEmail} placeholder="name@company.com" autoCapitalize="none" keyboardType="email-address" error={err ?? undefined} />
        <RolePicker roles={roles} selected={roleSel} onToggle={toggleRole} />
        <ChannelPicker channels={channels} selected={picked} onToggle={togglePick} />
      </View>
    </Sheet>
  );
}

function MemberSheet({ member, roles, channels, onClose, onDone }: { member: AdminMember; roles: AdminRole[]; channels: AdminChannel[]; onClose: () => void; onDone: () => void }) {
  const { colors } = useTheme();
  const [roleSel, toggleRole] = useToggleSet(member.roleIds);
  const [picked, togglePick] = useToggleSet(member.channels.map((c) => c.channelId));
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      await adminUpdateMember(member.email, { roleIds: [...roleSel], channels: channels.filter((c) => picked.has(c.channelId)), disabled: member.disabled });
      toast('Saved');
      onDone();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not update this member');
      setBusy(false);
    }
  };

  const setPassword = async () => {
    if (newPassword.length < 8) return setErr('Use at least 8 characters for the password');
    setBusy(true);
    setErr(null);
    try {
      await adminSetPassword(member.email, { password: newPassword });
      setNewPassword('');
      toast('Password set — they\u2019ll be asked to change it on next sign-in');
      setBusy(false);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not set the password');
      setBusy(false);
    }
  };

  const sendReset = async () => {
    setBusy(true);
    setErr(null);
    try {
      await adminSetPassword(member.email, { sendReset: true });
      toast('Reset link emailed');
      setBusy(false);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not send a reset link');
      setBusy(false);
    }
  };

  const toggleDisabled = async () => {
    setBusy(true);
    try {
      await adminUpdateMember(member.email, { disabled: !member.disabled });
      onDone();
    } catch (e) {
      showAlert('Could not update', e instanceof Error ? e.message : 'Please try again.');
      setBusy(false);
    }
  };

  const remove = () =>
    void confirmAction({ title: 'Remove member?', message: `${member.email} will lose access to all shared numbers. You can invite them again later.`, confirmText: 'Remove', cancelText: 'Cancel', destructive: true }).then(async (ok) => {
      if (!ok) return;
      setBusy(true);
      try {
        await adminRemoveMember(member.email);
        onDone();
      } catch (e) {
        showAlert('Could not remove', e instanceof Error ? e.message : 'Please try again.');
        setBusy(false);
      }
    });

  return (
    <Sheet open onClose={onClose} locked={busy} scroll title={member.email} subtitle={member.roles.length ? member.roles.join(', ') : 'No role'} footer={<Button title="Save changes" variant="primary" loading={busy} onPress={() => void save()} />}>
      <View style={{ gap: 18 }}>
        <RolePicker roles={roles} selected={roleSel} onToggle={toggleRole} />
        <ChannelPicker channels={channels} selected={picked} onToggle={togglePick} />

        <View style={{ gap: 10 }}>
          <Text variant="caption" weight="600" tone="muted">Password</Text>
          <Text variant="caption" tone="faint">You can set a new password (they must change it on next sign-in), or email them a reset link. You can&apos;t see their current password.</Text>
          <Input label="Set a new password" value={newPassword} onChangeText={setNewPassword} placeholder="At least 8 characters" secureTextEntry left={<KeyRound size={18} color={colors.textMuted} />} />
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            <Button title="Set password" variant="secondary" size="sm" disabled={busy || newPassword.length < 8} onPress={() => void setPassword()} />
            <Button title="Email reset link" variant="ghost" size="sm" icon={<Mail size={15} color={colors.primary} />} disabled={busy} onPress={() => void sendReset()} />
          </Row>
        </View>

        {err ? <Text tone="danger" variant="caption">{err}</Text> : null}

        <Row gap={8} style={{ flexWrap: 'wrap' }}>
          <Button title={member.disabled ? 'Enable member' : 'Disable member'} variant="secondary" disabled={busy} onPress={() => void toggleDisabled()} />
          <Button title="Remove from team" variant="danger" icon={<Trash2 size={16} color={colors.danger} />} onPress={remove} disabled={busy} />
        </Row>
      </View>
    </Sheet>
  );
}

/* ------------------------------------------------------------------ */
/* Roles                                                               */
/* ------------------------------------------------------------------ */

function RolesTab() {
  const { colors } = useTheme();
  const rolesQ = useQuery({ queryKey: ['team-roles'], queryFn: adminListRoles });
  const [editing, setEditing] = useState<AdminRole | 'new' | null>(null);
  const [adding, setAdding] = useState<string | null>(null);

  if (rolesQ.isLoading) return <Loading />;
  if (rolesQ.error) return <EmptyState title="Roles couldn't be loaded" body={rolesQ.error instanceof Error ? rolesQ.error.message : 'Please try again.'} action="Retry" onAction={() => void rolesQ.refetch()} />;

  const roles = rolesQ.data ?? [];
  const have = new Set(roles.map((r) => r.name.trim().toLowerCase()));
  const refresh = () => { void rolesQ.refetch(); };

  const addTemplate = async (tpl: { name: string; perms: string[] }) => {
    setAdding(tpl.name);
    try { await adminCreateRole(tpl.name, tpl.perms); refresh(); toast(`Added the "${tpl.name}" role`); }
    catch (e) { showAlert('Could not add that role', e instanceof Error ? e.message : 'Please try again.'); }
    finally { setAdding(null); }
  };

  const del = (r: AdminRole) =>
    void confirmAction({ title: 'Delete role?', message: `"${r.name}" will be removed. Members who had it keep access but lose its permissions.`, confirmText: 'Delete', cancelText: 'Cancel', destructive: true }).then(async (ok) => {
      if (!ok) return;
      try { await adminDeleteRole(r.id); refresh(); } catch (e) { showAlert('Could not delete', e instanceof Error ? e.message : 'Please try again.'); }
    });

  return (
    <View style={{ gap: 16 }}>
      <Button title="Create a role" variant="primary" icon={<Plus size={17} color={colors.onPrimary} />} onPress={() => setEditing('new')} />

      <View style={{ gap: 8 }}>
        <Text variant="caption" weight="600" tone="muted" style={{ paddingHorizontal: 4 }}>Ready-made roles — tap Add, then edit if you like</Text>
        <Card padded={false}>
          {ROLE_TEMPLATES.map((tpl, i) => {
            const added = have.has(tpl.name.toLowerCase());
            return (
              <Row key={tpl.name} style={[{ alignItems: 'center', gap: 12, padding: 14 }, i > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border } : null]}>
                <View style={{ flex: 1 }}>
                  <Text variant="bodyStrong">{tpl.name}</Text>
                  <Text variant="caption" tone="muted">{tpl.perms.includes('*') ? 'Full access' : `${tpl.perms.length} permission${tpl.perms.length === 1 ? '' : 's'}`}</Text>
                </View>
                <Button size="sm" variant={added ? 'ghost' : 'secondary'} title={added ? 'Added' : 'Add'} disabled={added || adding !== null} loading={adding === tpl.name} onPress={() => void addTemplate(tpl)} />
              </Row>
            );
          })}
        </Card>
      </View>

      {!roles.length ? (
        <EmptyState icon={<Shield size={24} color={colors.primary} />} title="No roles yet" body="Add a ready-made role above, or create your own and tick what it can do." />
      ) : (
        <Card padded={false}>
          {roles.map((r, i) => (
            <Pressable
              key={r.id}
              onPress={() => setEditing(r)}
              accessibilityRole="button"
              accessibilityLabel={`Edit role ${r.name}`}
              style={({ hovered, pressed }: { hovered?: boolean; pressed?: boolean }) => [
                { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
                i > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border } : null,
                { backgroundColor: hovered || pressed ? colors.surfaceAlt : 'transparent' },
              ]}
            >
              <Shield size={18} color={colors.textMuted} />
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong" numberOfLines={1}>{r.name}</Text>
                <Text variant="caption" tone="muted" numberOfLines={1}>{r.perms.includes('*') ? 'Full access' : `${r.perms.length} permission${r.perms.length === 1 ? '' : 's'}`}</Text>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={`Delete role ${r.name}`} onPress={() => del(r)} style={{ padding: 6 }}>
                <Trash2 size={15} color={colors.danger} />
              </Pressable>
              <Pencil size={15} color={colors.textFaint} />
            </Pressable>
          ))}
        </Card>
      )}
      {editing ? <RoleEditor role={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onDone={() => { setEditing(null); refresh(); }} /> : null}
    </View>
  );
}

function RoleEditor({ role, onClose, onDone }: { role: AdminRole | null; onClose: () => void; onDone: () => void }) {
  const { colors } = useTheme();
  const [name, setName] = useState(role?.name ?? '');
  const [selected, setSelected] = useState<Set<string>>(() => new Set(role?.perms ?? []));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const fullAccess = selected.has('*');

  const toggle = (key: string) =>
    setSelected((prev) => {
      const n = new Set(prev);
      if (key === '*') return n.has('*') ? new Set<string>() : new Set(['*']);
      n.delete('*');
      if (n.has(key)) n.delete(key); else n.add(key);
      return n;
    });

  const save = async () => {
    if (!name.trim()) return setErr('Give the role a name');
    if (selected.size === 0) return setErr('Tick at least one thing this role can do');
    setBusy(true);
    setErr(null);
    try {
      if (role) await adminUpdateRole(role.id, name.trim(), [...selected]);
      else await adminCreateRole(name.trim(), [...selected]);
      toast(role ? 'Role updated' : `Added the "${name.trim()}" role`);
      onDone();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not save this role');
      setBusy(false);
    }
  };

  const remove = () =>
    role
      ? void confirmAction({ title: 'Delete role?', message: `"${role.name}" will be removed.`, confirmText: 'Delete', cancelText: 'Cancel', destructive: true }).then(async (ok) => {
          if (!ok) return;
          setBusy(true);
          try { await adminDeleteRole(role.id); onDone(); } catch (e) { showAlert('Could not delete', e instanceof Error ? e.message : 'Please try again.'); setBusy(false); }
        })
      : undefined;

  return (
    <Sheet open onClose={onClose} locked={busy} scroll title={role ? 'Edit role' : 'Create a role'} subtitle="Tick what this role can do" footer={<Button title={role ? 'Save role' : 'Create role'} variant="primary" loading={busy} onPress={() => void save()} />}>
      <View style={{ gap: 18 }}>
        <Input label="Role name" value={name} onChangeText={setName} placeholder="e.g. Support agent" />
        <View style={{ gap: 6 }}>
          <Text variant="caption" weight="600" tone="muted">Full access</Text>
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            <Chip label="Everything (full access)" selected={fullAccess} onPress={() => toggle('*')} />
          </Row>
          <Text variant="caption" tone="faint">Turn this off to pick exactly what this role can do, feature by feature.</Text>
        </View>
        {!fullAccess ? (
          <View style={{ gap: 16 }}>
            {PERMISSION_GROUPS.map((g) => (
              <View key={g.group} style={{ gap: 10 }}>
                <Text variant="caption" weight="700">{g.group}</Text>
                {g.resources.map((rsc) => (
                  <View key={rsc.resource} style={{ gap: 6, paddingLeft: 2 }}>
                    <Text variant="caption" tone="muted">{rsc.resource}</Text>
                    <Row gap={8} style={{ flexWrap: 'wrap' }}>
                      {rsc.actions.map((a) => (
                        <Chip key={a.key} label={a.label} selected={selected.has(a.key)} onPress={() => toggle(a.key)} />
                      ))}
                    </Row>
                  </View>
                ))}
              </View>
            ))}
          </View>
        ) : null}
        {err ? <Text tone="danger" variant="caption">{err}</Text> : null}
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
        <Text variant="caption" weight="600" tone="muted" style={{ flex: 1 }}>{title}</Text>
        <Text variant="caption" tone="faint" style={{ fontVariant: ['tabular-nums'] }}>{count}</Text>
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
