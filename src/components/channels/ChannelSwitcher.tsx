/**
 * "Showing: <channel> ▾" for pages that work on one WhatsApp number at a time
 * (Templates, Bots, Campaigns). Only shown when the account has 2+ numbers.
 * Picking a number makes it the default channel, so every page that follows the
 * default (and the wallet) switches with it. `allOption` adds "All channels"
 * for lists that can show every number at once (Campaigns).
 *
 * The same list, with each number's wallet balance and a Top up button, is
 * also used on its own as the wallets sheet (`WalletsSheet`).
 */
import * as WebBrowser from 'expo-web-browser';
import { Check, ChevronDown, Layers, MessageCircle, Wallet } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';

import { SearchField, Sheet, Text } from '@/components/ui';
import { useChannel, useWalletBalance } from '@/hooks/channels';
import { useWaChannels } from '@/hooks/queries';
import { showAlert } from '@/lib/dialog';
import { formatMoney } from '@/lib/money';
import { LOW_BALANCE, rechargeUrl } from '@/services/crm/channels';
import type { WaChannel } from '@/services/crm/whatsapp';
import { useAccountsStore } from '@/stores/accounts';
import { useWhatsAppConfig, useWhatsAppStore } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';

export const ALL_CHANNELS = 'all';
const numberOf = (c: WaChannel) => (c.number ? `+${c.number.replace(/^\+/, '')}` : '');

/** Makes a channel the account's default (what Templates, Bots, Campaigns and the wallet show). */
export const useSetDefaultChannel = () => {
  const acct = useAccountsStore((s) => s.activeId);
  const set = useWhatsAppStore((s) => s.set);
  return (c: WaChannel) => {
    if (acct) set(acct, { channelId: c.id, channelName: c.name });
  };
};

export function ChannelSwitcher({
  allOption,
  value,
  onAll,
  onPickChannel,
  label = 'Showing',
}: {
  allOption?: boolean;
  value?: string;
  onAll?: () => void;
  /** After a single number is picked (it is already the default by then). */
  onPickChannel?: () => void;
  label?: string;
}) {
  const { colors, radius } = useTheme();
  const channels = useWaChannels();
  const { channelId } = useWhatsAppConfig();
  const setDefault = useSetDefaultChannel();
  const [open, setOpen] = useState(false);
  const list = channels.data ?? [];
  if (list.length < 2) return null;
  const all = allOption && value === ALL_CHANNELS;
  const current = list.find((c) => c.id === channelId);
  return (
    <>
      <Pressable
        onPress={() => setOpen(true)}
        style={({ pressed }) => [styles.pill, { borderRadius: radius.md, borderColor: colors.border, backgroundColor: pressed ? colors.surfaceAlt : colors.surface }]}
        accessibilityLabel="Change WhatsApp channel"
      >
        <View style={[styles.dot, { backgroundColor: all ? colors.primary : (current?.color ?? colors.whatsapp) }]}>
          {all ? <Layers size={13} color="#fff" /> : <MessageCircle size={13} color="#fff" />}
        </View>
        <Text variant="caption" tone="muted">{label}:</Text>
        <Text variant="caption" weight="700" numberOfLines={1} style={{ flexShrink: 1 }}>
          {all ? `All channels (${list.length})` : (current?.name ?? 'Pick a channel')}
        </Text>
        {!all && current && numberOf(current) ? (
          <Text variant="caption" tone="faint" numberOfLines={1} style={{ flexShrink: 2 }}>
            {numberOf(current)}
          </Text>
        ) : null}
        <ChevronDown size={16} color={colors.textMuted} />
      </Pressable>
      {open ? (
        <ChannelsSheet
          title="Choose a WhatsApp channel"
          allOption={allOption}
          selected={all ? ALL_CHANNELS : channelId}
          onClose={() => setOpen(false)}
          onPick={(c) => {
            setOpen(false);
            if (c === ALL_CHANNELS) onAll?.();
            else {
              setDefault(c);
              onPickChannel?.();
            }
          }}
        />
      ) : null}
    </>
  );
}

/** Every number's wallet balance, with Top up; tapping a row makes it the default channel. */
export function WalletsSheet({ onClose }: { onClose: () => void }) {
  const setDefault = useSetDefaultChannel();
  const { channelId } = useWhatsAppConfig();
  return (
    <ChannelsSheet
      title="Wallets"
      subtitle="Each WhatsApp number has its own wallet"
      wallets
      selected={channelId}
      onClose={onClose}
      onPick={(c) => {
        if (c !== ALL_CHANNELS) setDefault(c);
        onClose();
      }}
    />
  );
}

function ChannelsSheet({
  title,
  subtitle,
  allOption,
  wallets,
  selected,
  onPick,
  onClose,
}: {
  title: string;
  subtitle?: string;
  allOption?: boolean;
  wallets?: boolean;
  selected: string | null | undefined;
  onPick: (c: WaChannel | typeof ALL_CHANNELS) => void;
  onClose: () => void;
}) {
  const { colors, radius } = useTheme();
  const channels = useWaChannels();
  const [q, setQ] = useState('');
  const all = useMemo(() => channels.data ?? [], [channels.data]);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? all.filter((c) => c.name.toLowerCase().includes(s) || c.number.includes(s.replace(/\D/g, '') || '§')) : all;
  }, [all, q]);
  return (
    <Sheet open onClose={onClose} title={title} subtitle={subtitle ?? `${all.length} WhatsApp numbers`} scroll={false}>
      {all.length > 6 ? <SearchField value={q} onChangeText={setQ} placeholder="Search by name or number" /> : null}
      {allOption && !q ? (
        <Pressable
          onPress={() => onPick(ALL_CHANNELS)}
          style={({ pressed }) => [styles.row, { borderRadius: radius.sm, backgroundColor: selected === ALL_CHANNELS ? colors.primarySoft : pressed ? colors.surfaceAlt : 'transparent', marginTop: 8 }]}
        >
          <View style={[styles.rowDot, { backgroundColor: colors.primary }]}>
            <Layers size={14} color="#fff" />
          </View>
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong" style={selected === ALL_CHANNELS ? { color: colors.primaryText } : undefined}>All channels</Text>
            <Text variant="caption" tone="muted">Every number’s campaigns in one list</Text>
          </View>
          {selected === ALL_CHANNELS ? <Check size={18} color={colors.primary} /> : null}
        </Pressable>
      ) : null}
      <FlatList
        data={list}
        keyExtractor={(c) => c.id}
        style={{ maxHeight: 440, marginTop: 6 }}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item }) => <ChannelRow c={item} on={item.id === selected} wallets={wallets} onPick={() => onPick(item)} />}
      />
    </Sheet>
  );
}

function ChannelRow({ c, on, wallets, onPick }: { c: WaChannel; on: boolean; wallets?: boolean; onPick: () => void }) {
  const { colors, radius } = useTheme();
  const full = useChannel(c.id);
  const { balance, currency, loading } = useWalletBalance(full.data);
  const [opening, setOpening] = useState(false);
  const low = balance != null && balance < LOW_BALANCE;
  const topUp = async () => {
    setOpening(true);
    try {
      const url = await rechargeUrl(c.id);
      if (url) await WebBrowser.openBrowserAsync(url);
      else showAlert('Top up is not available for this number.');
    } catch (e) {
      showAlert('Top up is not available for this number.', (e as Error).message);
    } finally {
      setOpening(false);
    }
  };
  return (
    <Pressable
      // An inactive channel can't send, so it can't be the default; its wallet still shows.
      disabled={!c.active && !wallets}
      onPress={c.active ? onPick : undefined}
      style={({ pressed }) => [styles.row, { borderRadius: radius.sm, backgroundColor: on ? colors.primarySoft : pressed ? colors.surfaceAlt : 'transparent' }, !c.active && { opacity: 0.5 }]}
    >
      <View style={[styles.rowDot, { backgroundColor: c.color }]}>
        <MessageCircle size={14} color="#fff" />
      </View>
      <View style={{ flex: 1 }}>
        <Text variant="bodyStrong" numberOfLines={1} style={on ? { color: colors.primaryText } : undefined}>
          {c.name}
        </Text>
        <Text variant="caption" tone="muted" numberOfLines={1}>
          {numberOf(c)}
          {!c.active ? ' · inactive' : ''}
        </Text>
      </View>
      {loading ? (
        <ActivityIndicator size="small" color={colors.textMuted} />
      ) : balance != null ? (
        <View style={[styles.bal, { backgroundColor: low ? colors.dangerSoft : colors.surfaceAlt }]}>
          <Wallet size={12} color={low ? colors.danger : colors.textMuted} />
          <Text variant="micro" weight="700" style={{ color: low ? colors.danger : colors.text }}>
            {formatMoney(balance, currency)}
          </Text>
        </View>
      ) : null}
      {wallets ? (
        <Pressable
          onPress={(e) => {
            e.stopPropagation?.();
            void topUp();
          }}
          disabled={opening}
          style={[styles.topUp, { backgroundColor: low ? colors.danger : colors.primary, opacity: opening ? 0.6 : 1 }]}
        >
          <Text variant="micro" weight="700" style={{ color: '#fff' }}>Top up</Text>
        </Pressable>
      ) : on ? (
        <Check size={18} color={colors.primary} />
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 7, alignSelf: 'flex-start', maxWidth: '100%' },
  dot: { width: 22, height: 22, borderRadius: 7, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10 },
  rowDot: { width: 30, height: 30, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  bal: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 4, borderRadius: 999 },
  topUp: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
});
