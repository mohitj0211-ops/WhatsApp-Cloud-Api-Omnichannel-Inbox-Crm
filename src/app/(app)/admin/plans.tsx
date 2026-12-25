/**
 * Admin → Plans (WA Starbuz admins only): assign each client ACCOUNT a plan
 * (Starter / BYOK / Managed / Custom), flip features, set validity, turn on/off.
 * Plans belong to an account; the chosen plan is applied to all of that account's
 * channels at once. Reads/writes the engine's /admin/plans/* routes.
 */
import { useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { Button, Card, Chip, EmptyState, Input, Screen, SearchField, SegmentedControl, Sheet, Switch, Text } from '@/components/ui';
import { showAlert } from '@/lib/dialog';
import { toast } from '@/lib/toast';
import { refreshEntitlement } from '@/services/entitlement';
import {
  PLAN_LABEL,
  removePlanAccount,
  setPlanAccount,
  usePlanChannels,
  type KeyMode,
  type PlanCaps,
  type PlanChannel,
  type PlanFeatures,
  type PlanId,
} from '@/services/plans';
import { useTheme } from '@/theme/ThemeProvider';

const PRESETS: Record<'starter' | 'byok' | 'managed', { features: PlanFeatures; keyMode: KeyMode; caps: PlanCaps }> = {
  starter: { features: { botBuilder: true, aiBotBuilder: false, aiAgent: false }, keyMode: 'none', caps: { replies: 0, builds: 0 } },
  byok: { features: { botBuilder: true, aiBotBuilder: true, aiAgent: true }, keyMode: 'byok', caps: { replies: 0, builds: 0 } },
  managed: { features: { botBuilder: true, aiBotBuilder: true, aiAgent: true }, keyMode: 'managed', caps: { replies: 3000, builds: 200 } },
};

type Account = {
  acct: string;
  name: string;
  email: string;
  panels: string[];
  channels: PlanChannel[];
  plan: PlanId | 'mixed';
  locked: boolean;
};

type Draft = { presetId: PlanId; features: PlanFeatures; keyMode: KeyMode; caps: PlanCaps; from: string; until: string; status: 'active' | 'off' };

const toDate = (iso: string | null | undefined) => (iso ? String(iso).slice(0, 10) : '');

function groupAccounts(channels: PlanChannel[]): Account[] {
  const map = new Map<string, PlanChannel[]>();
  for (const c of channels) {
    const key = String(c.acct || c.user_id || c.owner_email || `${c.panel}:${c.name}`);
    (map.get(key) ?? map.set(key, []).get(key)!).push(c);
  }
  const accounts: Account[] = [];
  for (const [acct, chans] of map) {
    // The account's plan is stored once; every channel of the account carries the same stored record.
    const plan = (chans[0].stored?.plan ?? 'legacy') as PlanId;
    const locked = chans.some((c) => c.effective.locked);
    accounts.push({
      acct,
      name: chans[0].owner_name || chans[0].owner_email || 'Unknown owner',
      email: chans[0].owner_email || '',
      panels: [...new Set(chans.map((c) => c.panel).filter(Boolean) as string[])],
      channels: chans,
      plan,
      locked,
    });
  }
  return accounts.sort((a, b) => a.name.localeCompare(b.name));
}

function draftFromAccount(a: Account): Draft {
  // Use the first channel as the representative; if the account is "mixed", the admin re-sets all.
  const c = a.channels[0];
  const r = c.stored ?? c.effective;
  return {
    presetId: (c.stored?.plan as PlanId) ?? 'starter',
    features: { ...r.features },
    keyMode: (c.stored?.keyMode ?? c.effective.keyMode) as KeyMode,
    caps: { ...(r.caps ?? { replies: 0, builds: 0 }) },
    from: toDate(r.validity?.from),
    until: toDate(r.validity?.until),
    status: (c.stored?.status ?? 'active') as 'active' | 'off',
  };
}

export default function PlansAdminPage() {
  const { colors } = useTheme();
  const qc = useQueryClient();
  const q = usePlanChannels();
  const [search, setSearch] = useState('');
  const [sel, setSel] = useState<Account | null>(null);

  const accounts = useMemo(() => groupAccounts(q.data?.channels ?? []), [q.data]);
  const filtered = useMemo(() => {
    const s = search.trim().toLowerCase();
    if (!s) return accounts;
    return accounts.filter((a) => `${a.name} ${a.email} ${a.channels.map((c) => `${c.name ?? ''} ${c.number ?? ''}`).join(' ')}`.toLowerCase().includes(s));
  }, [accounts, search]);

  if (q.data === null)
    return (
      <Screen title="Plans" back scroll>
        <EmptyState title="Only for WA Starbuz admins" body="This page is where admins assign plans to client accounts." />
      </Screen>
    );

  return (
    <Screen title="Plans" subtitle="Give each client account a plan. The plan applies to all of that account's WhatsApp numbers." hero back scroll maxWidth={1100}>
      <View style={{ gap: 12, marginTop: 8 }}>
        <SearchField value={search} onChangeText={setSearch} placeholder="Search by owner, email or number" />

        {q.isLoading ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 40 }} />
        ) : q.isError ? (
          <EmptyState title="Couldn't load accounts" body={(q.error as Error).message} />
        ) : !filtered.length ? (
          <EmptyState title="No accounts" body={search ? 'Nothing matches your search.' : 'No client accounts were found on either panel.'} />
        ) : (
          <View style={{ gap: 8 }}>
            <Text variant="caption" tone="muted">{filtered.length} account{filtered.length === 1 ? '' : 's'}</Text>
            {filtered.map((a) => (
              <AccountRow key={a.acct} a={a} onPress={() => setSel(a)} />
            ))}
          </View>
        )}
      </View>

      {sel ? (
        <PlanEditor
          account={sel}
          onClose={() => setSel(null)}
          onSaved={async () => {
            // Refresh the owner-side entitlement for every channel on this account, so if the
            // admin just changed their OWN account the dashboard reflects it without re-login.
            sel.channels.forEach((c) => refreshEntitlement(c.cid));
            await qc.invalidateQueries({ queryKey: ['plan-channels'] });
            setSel(null);
          }}
        />
      ) : null}
    </Screen>
  );
}

function badgeFor(a: Account): { label: string; tone: 'ok' | 'muted' | 'warn' } {
  if (a.locked) return { label: 'Paused / expired', tone: 'warn' };
  if (a.plan === 'mixed') return { label: 'Mixed', tone: 'warn' };
  if (a.plan === 'legacy') return { label: 'Default · Starter', tone: 'muted' };
  return { label: PLAN_LABEL[a.plan] ?? a.plan, tone: 'ok' };
}

function AccountRow({ a, onPress }: { a: Account; onPress: () => void }) {
  const { colors } = useTheme();
  const b = badgeFor(a);
  const tint = b.tone === 'ok' ? colors.success : b.tone === 'warn' ? colors.warning : colors.textMuted;
  const n = a.channels.length;
  return (
    <Card onPress={onPress} style={{ padding: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="body" numberOfLines={1}>{a.name}</Text>
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {[a.email, `${n} number${n === 1 ? '' : 's'}`, a.panels.join(', ')].filter(Boolean).join('  ·  ')}
          </Text>
        </View>
        <View style={[styles.pill, { borderColor: tint }]}>
          <Text variant="micro" style={{ color: tint }}>{b.label}</Text>
        </View>
      </View>
    </Card>
  );
}

function PlanEditor({ account, onClose, onSaved }: { account: Account; onClose: () => void; onSaved: () => void }) {
  const [d, setD] = useState<Draft>(() => draftFromAccount(account));
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<Draft>) => setD((x) => ({ ...x, ...p }));
  const n = account.channels.length;

  const applyPreset = (id: 'starter' | 'byok' | 'managed') => {
    const p = PRESETS[id];
    set({ presetId: id, features: { ...p.features }, keyMode: p.keyMode, caps: { ...p.caps } });
  };
  const setFeature = (k: keyof PlanFeatures, v: boolean) => set({ presetId: 'custom', features: { ...d.features, [k]: v } });
  const setKeyMode = (km: KeyMode) => set({ presetId: 'custom', keyMode: km });
  const setCap = (k: keyof PlanCaps, v: string) => set({ presetId: 'custom', caps: { ...d.caps, [k]: Math.max(0, parseInt(v || '0', 10) || 0) } });

  const save = async () => {
    setBusy(true);
    try {
      await setPlanAccount(account.acct, {
        plan: d.presetId,
        features: d.features,
        keyMode: d.keyMode,
        caps: d.caps,
        validity: { from: d.from.trim() || null, until: d.until.trim() || null },
        status: d.status,
      });
      toast(n > 1 ? `Plan saved for all ${n} numbers` : 'Plan saved');
      onSaved();
    } catch (e) {
      showAlert('Could not save', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const clear = async () => {
    setBusy(true);
    try {
      await removePlanAccount(account.acct);
      toast('Plan removed — back to the default plan');
      onSaved();
    } catch (e) {
      showAlert('Could not remove', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const numbers = account.channels.map((c) => c.number || c.name).filter(Boolean).join(', ');

  return (
    <Sheet
      open
      onClose={onClose}
      title={account.name}
      subtitle={[account.email, `${n} number${n === 1 ? '' : 's'}`].filter(Boolean).join('  ·  ')}
      footer={
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button title={n > 1 ? `Save for all ${n} numbers` : 'Save plan'} onPress={save} loading={busy} style={{ flex: 1 }} />
        </View>
      }
    >
      <View style={{ gap: 18 }}>
        {n > 1 ? (
          <Text variant="micro" tone="muted">This plan applies to all of this account’s numbers: {numbers}</Text>
        ) : null}

        <Field label="Plan">
          <View style={styles.chips}>
            {(['starter', 'byok', 'managed'] as const).map((id) => (
              <Chip key={id} label={PLAN_LABEL[id]} selected={d.presetId === id} onPress={() => applyPreset(id)} />
            ))}
            <Chip label="Custom" selected={d.presetId === 'custom'} onPress={() => set({ presetId: 'custom' })} />
          </View>
        </Field>

        <Field label="Features">
          <ToggleRow label="Manual bot builder" value={d.features.botBuilder} onChange={(v) => setFeature('botBuilder', v)} />
          <ToggleRow label="AI bot builder (Build with AI, AI templates)" value={d.features.aiBotBuilder} onChange={(v) => setFeature('aiBotBuilder', v)} />
          <ToggleRow label="AI agent" value={d.features.aiAgent} onChange={(v) => setFeature('aiAgent', v)} />
        </Field>

        <Field label="AI key" hint="None = no AI. Own key = client connects their own. Managed = we supply the Haiku key.">
          <SegmentedControl<KeyMode>
            value={d.keyMode}
            onChange={setKeyMode}
            options={[{ value: 'none', label: 'None' }, { value: 'byok', label: 'Own key' }, { value: 'managed', label: 'Managed' }]}
          />
        </Field>

        {d.keyMode === 'managed' ? (
          <Field label="Monthly caps (managed)" hint="0 = unlimited.">
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Input label="AI replies" keyboardType="number-pad" value={String(d.caps.replies)} onChangeText={(v) => setCap('replies', v)} style={{ flex: 1 }} />
              <Input label="AI build actions" keyboardType="number-pad" value={String(d.caps.builds)} onChangeText={(v) => setCap('builds', v)} style={{ flex: 1 }} />
            </View>
          </Field>
        ) : null}

        <Field label="Validity" hint="Leave blank for no limit. Format: YYYY-MM-DD. After the end date, paid features lock but data stays readable.">
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Input label="Starts" placeholder="YYYY-MM-DD" value={d.from} onChangeText={(v) => set({ from: v })} style={{ flex: 1 }} />
            <Input label="Ends" placeholder="YYYY-MM-DD" value={d.until} onChangeText={(v) => set({ until: v })} style={{ flex: 1 }} />
          </View>
        </Field>

        <Field label="Account">
          <ToggleRow label="Active (off = pauses bots & AI until renewed)" value={d.status === 'active'} onChange={(v) => set({ status: v ? 'active' : 'off' })} />
        </Field>

        {account.plan !== 'legacy' ? (
          <Button title="Remove plan (back to default: Starter)" variant="ghost" onPress={clear} loading={busy} />
        ) : null}
      </View>
    </Sheet>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 8 }}>
      <Text variant="caption" style={{ fontWeight: '600' }}>{label}</Text>
      {hint ? <Text variant="micro" tone="muted">{hint}</Text> : null}
      {children}
    </View>
  );
}

function ToggleRow({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={styles.toggleRow}>
      <Text variant="body" style={{ flex: 1 }}>{label}</Text>
      <Switch value={value} onChange={onChange} />
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
});
