/**
 * A thin strip at the top of every page when the default number's wallet is low:
 * messages stop sending when it reaches zero. "Top up" opens the recharge page;
 * the strip can be hidden until the app is opened again.
 */
import * as WebBrowser from 'expo-web-browser';
import { Wallet, X } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, StyleSheet, View } from 'react-native';

import { Button, Text } from '@/components/ui';
import { useChannel, useWalletBalance } from '@/hooks/channels';
import { showAlert } from '@/lib/dialog';
import { formatMoney } from '@/lib/money';
import { describeCrmError } from '@/services/crm/client';
import { LOW_BALANCE, rechargeUrl } from '@/services/crm/channels';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';

/** Hidden for the rest of this visit once closed (comes back next time the app opens). */
let closedFor: string | null = null;

/** `floating`: the phone version, a rounded card over the top of the screen (below the status bar). */
export function LowWalletBanner({ floating }: { floating?: boolean } = {}) {
  const { t } = useTranslation();
  const { colors, radius } = useTheme();
  const { channelId } = useWhatsAppConfig();
  const channel = useChannel(channelId ?? undefined);
  const { balance, currency } = useWalletBalance(channel.data);
  const [closed, setClosed] = useState(closedFor === channelId);
  const [opening, setOpening] = useState(false);
  if (!channelId || balance == null || balance >= LOW_BALANCE || closed) return null;
  const empty = balance <= 0;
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
  return (
    <View
      accessibilityRole="alert"
      style={[
        styles.bar,
        { backgroundColor: empty ? colors.dangerSoft : colors.signalSoft, borderBottomColor: empty ? colors.danger : colors.signal },
        floating ? [styles.float, { borderRadius: radius.lg, borderColor: empty ? colors.danger : colors.signal }] : null,
      ]}
    >
      <Wallet size={18} color={empty ? colors.danger : colors.text} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="bodyStrong" numberOfLines={1} style={{ fontVariant: ['tabular-nums'] }}>
          {t('lowWallet.title', { amount: formatMoney(balance, currency) })}
        </Text>
        <Text variant="caption" tone="muted" numberOfLines={2}>{t('lowWallet.body')}</Text>
      </View>
      <Button size="sm" title={t('lowWallet.action')} loading={opening} onPress={() => void topUp()} style={{ borderRadius: radius.md }} />
      <Pressable
        onPress={() => { closedFor = channelId; setClosed(true); }}
        hitSlop={12}
        accessibilityRole="button"
        accessibilityLabel={t('lowWallet.dismiss')}
        style={styles.close}
      >
        <X size={18} color={colors.textMuted} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 10, borderBottomWidth: 1 },
  float: { borderWidth: 1, paddingHorizontal: 12, gap: 10, shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 12, shadowOffset: { width: 0, height: 4 }, elevation: 4 },
  close: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' },
});
