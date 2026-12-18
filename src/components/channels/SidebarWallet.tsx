/**
 * The default WhatsApp channel's wallet balance in the desktop sidebar, beside
 * Settings, with a Top up button that opens the channel's recharge page.
 */
import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { ChevronRight, Wallet } from 'lucide-react-native';
import { useContext, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui';
import { RailButton, RailExpanded } from '@/components/navigation/RailTip';
import { WalletsSheet } from '@/components/channels/ChannelSwitcher';
import { useChannel, useChannels, useWalletBalance } from '@/hooks/channels';
import { useWaChannels } from '@/hooks/queries';
import { showAlert } from '@/lib/dialog';
import { formatMoney } from '@/lib/money';
import { describeCrmError } from '@/services/crm/client';
import { LOW_BALANCE, rechargeUrl, walletBalance } from '@/services/crm/channels';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';

export function SidebarWallet() {
  const { t } = useTranslation();
  const { colors } = useTheme();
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
        <Wallet size={18} color={low ? colors.signal : 'rgba(255,255,255,0.62)'} />
        <View style={{ flex: 1 }}>
          <Text variant="micro" numberOfLines={1} style={{ color: 'rgba(255,255,255,0.55)', letterSpacing: 0 }}>
            {low ? t('channels.walletLow') : t('channels.walletBalance')}
          </Text>
          {loading ? (
            <ActivityIndicator size="small" color="#fff" style={{ alignSelf: 'flex-start' }} />
          ) : (
            <Text variant="bodyStrong" numberOfLines={1} style={{ color: low ? colors.signal : '#fff' }}>
              {formatMoney(balance ?? 0, currency)}
            </Text>
          )}
        </View>
      </Pressable>
      <Pressable
        onPress={() => void topUp()}
        disabled={opening}
        style={(st) => [styles.topUp, { backgroundColor: hov(st) ? colors.primaryStrong : colors.primary, opacity: opening ? 0.6 : 1 }]}
      >
        <Text variant="caption" style={{ color: colors.onPrimary, fontWeight: '700' }}>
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
  const { colors } = useTheme();
  const router = useRouter();
  const expanded = useContext(RailExpanded);
  const { channelId, channelName } = useWhatsAppConfig();
  const channel = useChannel(channelId ?? undefined);
  const { balance, currency, loading } = useWalletBalance(channel.data);
  const waChannels = useWaChannels();
  const allChannels = useChannels();
  const [sheet, setSheet] = useState(false);
  const [opening, setOpening] = useState(false);
  const [hover, setHover] = useState(false);
  const count = waChannels.data?.length ?? 0;
  const multi = count > 1;
  const waIds = new Set((waChannels.data ?? []).map((c) => c.id));
  const lowOthers = (allChannels.data ?? []).filter((c) => waIds.has(c.id) && c.id !== channelId && (walletBalance(c) ?? Infinity) < LOW_BALANCE).length;
  if (!channelId || (!loading && balance == null && !multi)) return null;
  const low = balance != null && balance < LOW_BALANCE;
  const lowCount = (low ? 1 : 0) + lowOthers;
  const amount = loading ? '…' : balance != null ? formatMoney(balance, currency) : '–';
  const open = () => (multi ? setSheet(true) : router.navigate({ pathname: '/(app)/channels/[id]', params: { id: channelId } }));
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
  const sheetEl = sheet ? <WalletsSheet onClose={() => setSheet(false)} /> : null;

  // Narrow menu: one icon; the hover label says the default number's balance and how many are low.
  if (!expanded)
    return (
      <>
        <RailButton
          label={lowCount ? `${t('channels.walletLow')}${multi ? ` · ${lowCount} of ${count}` : ''}` : multi ? `Wallets · ${count} numbers` : t('channels.walletBalance')}
          hint={multi ? `${channelName} · ${amount}` : amount}
          dot={lowCount ? colors.signal : undefined}
          onPress={open}
        >
          <Wallet size={20} color={lowCount ? colors.signal : 'rgba(255,255,255,0.72)'} />
        </RailButton>
        {sheetEl}
      </>
    );

  // Open menu: a small card. Wallet (+ how many are low), the balance with Top up, and which number it is.
  return (
    <>
      <Pressable
        onPress={open}
        onHoverIn={() => setHover(true)}
        onHoverOut={() => setHover(false)}
        accessibilityLabel={multi ? 'Wallets' : t('channels.walletBalance')}
        style={[card.wrap, hover && card.hover]}
      >
        <View style={card.head}>
          <Wallet size={14} color={lowCount ? colors.signal : 'rgba(255,255,255,0.6)'} />
          <Text style={card.label} numberOfLines={1}>
            {multi ? 'Wallets' : 'Wallet'}
          </Text>
          {lowCount ? (
            <View style={card.lowPill}>
              <Text style={[card.lowText, { color: colors.signal }]}>{multi ? `${lowCount} low` : 'Low'}</Text>
            </View>
          ) : null}
          <View style={{ flex: 1 }} />
          {multi ? <ChevronRight size={14} color="rgba(255,255,255,0.55)" /> : null}
        </View>
        <View style={card.row}>
          <View style={{ flex: 1, minWidth: 0 }}>
            {loading ? (
              <ActivityIndicator size="small" color="#fff" style={{ alignSelf: 'flex-start' }} />
            ) : (
              <Text style={[card.amount, low && { color: colors.signal }]} numberOfLines={1}>
                {amount}
              </Text>
            )}
            {multi ? (
              <Text style={card.name} numberOfLines={1}>
                {channelName}
              </Text>
            ) : null}
          </View>
          <Pressable
            onPress={(e) => {
              e.stopPropagation?.();
              void topUp();
            }}
            disabled={opening}
            style={[card.topUp, { backgroundColor: colors.primary, opacity: opening ? 0.6 : 1 }]}
          >
            <Text style={card.topUpText}>{t('channels.topUp')}</Text>
          </Pressable>
        </View>
      </Pressable>
      {sheetEl}
    </>
  );
}

const card = StyleSheet.create({
  wrap: { borderRadius: 12, padding: 10, gap: 6, backgroundColor: 'rgba(255,255,255,0.06)', borderWidth: StyleSheet.hairlineWidth, borderColor: 'rgba(255,255,255,0.12)' },
  hover: { backgroundColor: 'rgba(255,255,255,0.1)' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  label: { color: 'rgba(255,255,255,0.55)', fontSize: 10.5, fontWeight: '700', },
  lowPill: { backgroundColor: 'rgba(245,178,61,0.22)', paddingHorizontal: 6, paddingVertical: 1, borderRadius: 999 },
  lowText: { fontSize: 10.5, fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  amount: { color: '#fff', fontSize: 16, fontWeight: '800' },
  name: { color: 'rgba(255,255,255,0.5)', fontSize: 11.5, marginTop: 1 },
  topUp: { paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
  topUpText: { color: '#fff', fontSize: 12, fontWeight: '700' },
});
