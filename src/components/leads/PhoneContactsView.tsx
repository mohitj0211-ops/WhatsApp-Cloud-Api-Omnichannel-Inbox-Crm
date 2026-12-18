/** "Phone contacts" inside Contacts: the phone's address book, tick people, broadcast to them. Mobile app only. */
import { router } from 'expo-router';
import { Check } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { FlatList, Platform, Pressable, View } from 'react-native';

import { Button, EmptyState, SearchField, Text } from '@/components/ui';
import { stashIds } from '@/lib/handoff';
import { formatPhone } from '@/lib/phone';
import { showAlert } from '@/lib/dialog';
import { findLeadByPhone } from '@/services/crm/leads';
import { askContactsPermission, hasContactsPermission, readDeviceContacts, syncContacts, type DeviceContact } from '@/services/phoneContacts';
import { useAccountsStore } from '@/stores/accounts';
import { useTheme } from '@/theme/ThemeProvider';

export function PhoneContactsView() {
  const { colors, radius } = useTheme();
  const acct = useAccountsStore((s) => s.activeId);
  const [contacts, setContacts] = useState<DeviceContact[] | null>(null);
  const [denied, setDenied] = useState(false);
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    void (async () => {
      const ok = (await hasContactsPermission().catch(() => false)) || (await askContactsPermission().catch(() => false));
      if (!ok) return setDenied(true);
      setContacts(await readDeviceContacts());
    })();
  }, []);

  const list = useMemo(() => {
    const term = q.trim().toLowerCase();
    const digits = q.replace(/\D/g, '');
    return (contacts ?? []).filter((c) => !term || c.name.toLowerCase().includes(term) || (digits.length > 2 && c.phones.some((p) => p.includes(digits))));
  }, [contacts, q]);
  const allOn = list.length > 0 && list.every((c) => picked.has(c.id));
  const toggle = (id: string) => setPicked((cur) => { const n = new Set(cur); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const toggleAll = () => setPicked(allOn ? new Set() : new Set(list.map((c) => c.id)));

  if (Platform.OS === 'web') return <EmptyState title="Phone contacts are in the mobile app" body="Open WA Starbuz on your phone to pick contacts from your address book. On the web you can import a CSV file instead." />;
  if (denied) return <EmptyState title="Allow access to contacts" body="Turn on Contacts for WA Starbuz in your phone settings, then come back here." />;
  if (!contacts) return <EmptyState title="Reading your contacts…" body="One moment." />;

  const broadcast = async () => {
    if (!acct) return;
    const chosen = contacts.filter((c) => picked.has(c.id));
    setBusy(true);
    try {
      // They join the CRM so the campaign can reach them; ones already there are kept as they are.
      await syncContacts(acct, chosen);
      const ids: string[] = [];
      for (let i = 0; i < chosen.length; i += 8) {
        const found = await Promise.all(chosen.slice(i, i + 8).map((c) => findLeadByPhone(c.phones[0], acct).catch(() => null)));
        for (const l of found) if (l) ids.push(l.id);
      }
      if (!ids.length) return void showAlert('Nobody to send to', 'None of the picked contacts could be added. Blocked contacts are skipped.');
      router.push({ pathname: '/(app)/campaigns/new', params: { leadIds: stashIds(ids), name: `Phone contacts · ${new Date().toLocaleDateString()}` } });
    } catch (e) {
      showAlert('Could not prepare the broadcast', e instanceof Error ? e.message : 'Try again');
    } finally {
      setBusy(false);
    }
  };

  return (
    <View style={{ flex: 1 }}>
      <View style={{ padding: 12, gap: 8 }}>
        <SearchField value={q} onChangeText={setQ} placeholder="Search your phone contacts by name or number" />
        <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
          <Pressable onPress={toggleAll}><Text weight="700" style={{ color: colors.primaryText }}>{allOn ? 'Clear selection' : `Select all ${list.length}`}</Text></Pressable>
          <Text variant="caption" tone="muted">{contacts.length} on this phone · {picked.size} picked</Text>
        </View>
      </View>
      <FlatList
        data={list}
        keyExtractor={(c) => c.id}
        contentContainerStyle={{ paddingBottom: 140 }}
        renderItem={({ item: c }) => {
          const on = picked.has(c.id);
          return (
            <Pressable onPress={() => toggle(c.id)} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10 }}>
              <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 1.5, borderColor: on ? colors.primary : colors.border, backgroundColor: on ? colors.primary : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
                {on ? <Check size={14} color={colors.onPrimary} /> : null}
              </View>
              <View style={{ flex: 1 }}>
                <Text weight="700" numberOfLines={1}>{c.name}</Text>
                <Text variant="caption" tone="muted">{formatPhone(c.phones[0])}</Text>
              </View>
            </Pressable>
          );
        }}
      />
      {picked.size ? (
        <View style={{ position: 'absolute', left: 12, right: 12, bottom: 90, padding: 10, borderRadius: radius.md, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, gap: 4 }}>
          <Button title={`Broadcast to ${picked.size}`} loading={busy} onPress={() => void broadcast()} />
          <Text variant="caption" tone="muted" style={{ textAlign: 'center' }}>Picked contacts are added to your WA Starbuz contacts so the campaign can reach them.</Text>
        </View>
      ) : null}
    </View>
  );
}
