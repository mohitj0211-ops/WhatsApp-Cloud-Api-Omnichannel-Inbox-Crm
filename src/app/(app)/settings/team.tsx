/**
 * Team members & roles (Option B) — manage who can use this account's WhatsApp
 * numbers and what they can do. This talks to OUR engine (not the login
 * service's plan-gated team feature): the owner invites by email, the engine
 * emails a set-password link, and the member signs in against the engine. The
 * owner can also set or reset a member's password, change their role and the
 * numbers they can open, disable them, or remove them.
 *
 * A member's password is stored hashed on the engine, so the owner can set or
 * reset it but never see it.
 */
import { useQuery } from '@tanstack/react-query';
import { KeyRound, Mail, Plus, Shield, Trash2, UserPlus } from 'lucide-react-native';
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
  TEAM_PERMISSIONS,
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
          {members.map((m, i) => (
            <MemberRow
              key={m.email}
              name={m.email}
              email={m.channels.length ? `${m.channels.length} number${m.channels.length === 1 ? '' : 's'}` : 'No numbers yet'}
              roleLabel={m.disabled ? 'Disabled' : m.role || 'No role'}
              disabled={m.disabled}
              first={false}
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

function RolePicker({ roles, value, onChange }: { roles: AdminRole[]; value: string | null; onChange: (id: string | null) => void }) {
  return (
    <View>
      <Text variant="caption" weight="600" tone="muted" style={{ marginBottom: 8 }}>Role</Text>
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        <Chip label="No role" selected={!value} onPress={() => onChange(null)} />
        {roles.map((r) => (
          <Chip key={r.id} label={r.name} selected={value === r.id} onPress={() => onChange(r.id)} />
        ))}
      </Row>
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
  const [roleId, setRoleId] = useState<string | null>(roles[0]?.id ?? null);
  const [picked, setPicked] = useState<Set<string>>(() => new Set(channels.length === 1 ? [channels[0].channelId] : []));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) && picked.size > 0;

  const toggle = (id: string) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const submit = async () => {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return setErr('Enter a valid email address');
    if (picked.size === 0) return setErr('Pick at least one WhatsApp number to share');
    setBusy(true);
    setErr(null);
    try {
      const chans = channels.filter((c) => picked.has(c.channelId));
      await adminInvite(email.trim(), roleId, chans);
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
        <RolePicker roles={roles} value={roleId} onChange={setRoleId} />
        <ChannelPicker channels={channels} selected={picked} onToggle={toggle} />
      </View>
    </Sheet>
  );
}

function MemberSheet({ member, roles, channels, onClose, onDone }: { member: AdminMember; roles: AdminRole[]; channels: AdminChannel[]; onClose: () => void; onDone: () => void }) {
  const { colors } = useTheme();
  const [roleId, setRoleId] = useState<string | null>(member.roleId ?? null);
  const [picked, setPicked] = useState<Set<string>>(() => new Set(member.channels.map((c) => c.channelId)));
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const toggle = (id: string) => setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  const save = async () => {
    setBusy(true);
    setErr(null);
    try {
      const chans = channels.filter((c) => picked.has(c.channelId));
      await adminUpdateMember(member.email, { roleId, channels: chans, disabled: member.disabled });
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
    <Sheet open onClose={onClose} locked={busy} scroll title={member.email} subtitle={member.role || 'No role'} footer={<Button title="Save changes" variant="primary" loading={busy} onPress={() => void save()} />}>
      <View style={{ gap: 18 }}>
        <RolePicker roles={roles} value={roleId} onChange={setRoleId} />
        <ChannelPicker channels={channels} selected={picked} onToggle={toggle} />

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
  const [editing, setEditing] = useState(false);

  if (rolesQ.isLoading) return <Loading />;
  if (rolesQ.error) return <EmptyState title="Roles couldn't be loaded" body={rolesQ.error instanceof Error ? rolesQ.error.message : 'Please try again.'} action="Retry" onAction={() => void rolesQ.refetch()} />;

  const roles = rolesQ.data ?? [];
  const refresh = () => { void rolesQ.refetch(); };

  const del = (r: AdminRole) =>
    void confirmAction({ title: 'Delete role?', message: `"${r.name}" will be removed. Members who had it keep access but lose its permissions.`, confirmText: 'Delete', cancelText: 'Cancel', destructive: true }).then(async (ok) => {
      if (!ok) return;
      try { await adminDeleteRole(r.id); refresh(); } catch (e) { showAlert('Could not delete', e instanceof Error ? e.message : 'Please try again.'); }
    });

  return (
    <View style={{ gap: 16 }}>
      <Button title="Create a role" variant="primary" icon={<Plus size={17} color={colors.onPrimary} />} onPress={() => setEditing(true)} />
      {!roles.length ? (
        <EmptyState icon={<Shield size={24} color={colors.primary} />} title="No roles yet" body="Create a role and tick what it can do, then assign it when you invite someone." />
      ) : (
        <Card padded={false}>
          {roles.map((r, i) => (
            <Row key={r.id} style={[{ alignItems: 'center', gap: 12, padding: 14 }, i > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border } : null]}>
              <Shield size={18} color={colors.textMuted} />
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong" numberOfLines={1}>{r.name}</Text>
                <Text variant="caption" tone="muted" numberOfLines={1}>
                  {r.perms.includes('*') ? 'Full access' : `${r.perms.length} permission${r.perms.length === 1 ? '' : 's'}`}
                </Text>
              </View>
              <Pressable accessibilityRole="button" accessibilityLabel={`Delete role ${r.name}`} onPress={() => del(r)} style={styles.iconBtn}>
                <Trash2 size={16} color={colors.danger} />
              </Pressable>
            </Row>
          ))}
        </Card>
      )}
      {editing ? <RoleEditor onClose={() => setEditing(false)} onDone={() => { setEditing(false); refresh(); }} /> : null}
    </View>
  );
}

function RoleEditor({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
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
      await adminCreateRole(name.trim(), [...selected]);
      toast(`Added the "${name.trim()}" role`);
      onDone();
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Could not save this role');
      setBusy(false);
    }
  };

  return (
    <Sheet open onClose={onClose} locked={busy} scroll title="Create a role" subtitle="Tick what this role can do" footer={<Button title="Create role" variant="primary" loading={busy} onPress={() => void save()} />}>
      <View style={{ gap: 18 }}>
        <Input label="Role name" value={name} onChangeText={setName} placeholder="e.g. Support agent" />
        <View style={{ gap: 10 }}>
          <Text variant="caption" weight="600" tone="muted">Permissions</Text>
          <Row gap={8} style={{ flexWrap: 'wrap' }}>
            {TEAM_PERMISSIONS.map((p) => (
              <Chip key={p.key} label={p.label} selected={p.key === '*' ? fullAccess : fullAccess ? false : selected.has(p.key)} onPress={() => toggle(p.key)} />
            ))}
          </Row>
        </View>
        {err ? <Text tone="danger" variant="caption">{err}</Text> : null}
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

const styles = StyleSheet.create({
  iconBtn: { padding: 8 },
});
