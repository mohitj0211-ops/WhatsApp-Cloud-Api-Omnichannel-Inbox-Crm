/**
 * The default WhatsApp channel's wallet balance in the desktop sidebar, beside
 * Settings, with a Top up button that opens the channel's recharge page.
 */
import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { Wallet } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui';
import { RailButton } from '@/components/navigation/RailTip';
import { WalletsSheet } from '@/components/channels/ChannelSwitcher';
import { useChannel, useChannels, useWalletBalance } from '@/hooks/channels';
import { useWaChannels } from '@/hooks/queries';
import { showAlert } from '@/lib/dialog';
import { formatMoney } from '@/lib/money';
import { describeCrmError } from '@/services/crm/client';
import { LOW_BALANCE, rechargeUrl, walletBalance } from '@/services/crm/channels';
import { useWhatsAppConfig } from '@/stores/whatsapp';

export function SidebarWallet() {
  const { t } = useTranslation();
  const router = useRouter();
  const { channelId } = useWhatsAppConfig();
  const channel = useChannel(channelId ?? undefined);
  const { balance, currency, loading } = useWalletBalance(channel.data);
  const [opening, setOpening] = useState(false);
  if (!channelId || (!loading && balance == null)) return null;

  const topUp = async () => {
    setOpening(true);
    try {
      const url = await rechargeUrl(channelId);
      if (url) await WebBrowser.openBrowserAsync(url);
      else showAlert(t('channels.noTopUp'));
    } catch (err) {
      showAlert(t('channels.noTopUp'), describeCrmError(err));
    } finally {
      setOpening(false);
    }
  };

  const hov = (st: object) => !!(st as { hovered?: boolean }).hovered;
  const low = balance != null && balance < LOW_BALANCE;
  return (
    <View style={styles.wrap}>
      <Pressable
        onPress={() => router.navigate({ pathname: '/(app)/channels/[id]', params: { id: channelId } })}
        style={(st) => [styles.info, hov(st) && { backgroundColor: 'rgba(255,255,255,0.07)' }]}
        accessibilityLabel={t('channels.walletBalance')}
      >
        <Wallet size={18} color={low ? '#FCA5A5' : 'rgba(255,255,255,0.62)'} />
        <View style={{ flex: 1 }}>
          <Text variant="micro" numberOfLines={1} style={{ color: 'rgba(255,255,255,0.55)', letterSpacing: 0 }}>
            {low ? t('channels.walletLow') : t('channels.walletBalance')}
          </Text>
          {loading ? (
            <ActivityIndicator size="small" color="#fff" style={{ alignSelf: 'flex-start' }} />
          ) : (
            <Text variant="bodyStrong" numberOfLines={1} style={{ color: low ? '#FCA5A5' : '#fff' }}>
              {formatMoney(balance ?? 0, currency)}
            </Text>
          )}
        </View>
      </Pressable>
      <Pressable
        onPress={() => void topUp()}
        disabled={opening}
        style={(st) => [styles.topUp, { backgroundColor: low ? (hov(st) ? '#F87171' : '#EF4444') : hov(st) ? '#3F7DF5' : '#0050C8', opacity: opening ? 0.6 : 1 }]}
      >
        <Text variant="caption" style={{ color: '#fff', fontWeight: '700' }}>
          {t('channels.topUp')}
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingEnd: 6 },
  info: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 10 },
  topUp: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
});

/**
 * The same balance as one icon in the narrow desktop menu: the amount shows on hover, a red dot when low.
 * With several WhatsApp numbers it opens every number's wallet (with Top up), and the dot turns red
 * when any of them is low, not only the default one.
 */
export function RailWallet() {
  const { t } = useTranslation();
  const router = useRouter();
  const { channelId, channelName } = useWhatsAppConfig();
  const channel = useChannel(channelId ?? undefined);
  const { balance, currency, loading } = useWalletBalance(channel.data);
  const waChannels = useWaChannels();
  const allChannels = useChannels();
  const [sheet, setSheet] = useState(false);
  const multi = (waChannels.data?.length ?? 0) > 1;
  const waIds = new Set((waChannels.data ?? []).map((c) => c.id));
  const lowOthers = (allChannels.data ?? []).filter((c) => waIds.has(c.id) && c.id !== channelId && (walletBalance(c) ?? Infinity) < LOW_BALANCE).length;
  if (!channelId || (!loading && balance == null && !multi)) return null;
  const low = balance != null && balance < LOW_BALANCE;
  const amount = loading ? '…' : balance != null ? formatMoney(balance, currency) : '–';
  return (
    <>
      <RailButton
        label={low || lowOthers ? t('channels.walletLow') : t('channels.walletBalance')}
        hint={multi ? `${channelName}: ${amount}${lowOthers ? ` · ${lowOthers} more low` : ''}` : amount}
        dot={low || lowOthers ? '#EF4444' : undefined}
        onPress={() => (multi ? setSheet(true) : router.navigate({ pathname: '/(app)/channels/[id]', params: { id: channelId } }))}
      >
        <Wallet size={20} color={low || lowOthers ? '#FCA5A5' : 'rgba(255,255,255,0.72)'} />
      </RailButton>
      {sheet ? <WalletsSheet onClose={() => setSheet(false)} /> : null}
    </>
  );
}
