/**
 * Top up a channel's wallet: one short question first (the payment page opens in a new tab,
 * outside WA Starbuz), then the channel's payment page. Every "Top up" in the app goes through here.
 */
import * as WebBrowser from 'expo-web-browser';
import type { TFunction } from 'i18next';

import { confirmAction, showAlert } from '@/lib/dialog';
import { rechargeUrl } from '@/services/crm/channels';
import { describeCrmError } from '@/services/crm/client';

export const openTopUp = async (channelId: string, t: TFunction): Promise<void> => {
  const ok = await confirmAction({
    title: t('channels.topUpAskTitle'),
    message: t('channels.topUpAskBody'),
    confirmText: t('channels.topUpAskYes'),
    cancelText: t('common.cancel'),
  });
  if (!ok) return;
  try {
    const url = await rechargeUrl(channelId);
    if (url) await WebBrowser.openBrowserAsync(url);
    else showAlert(t('channels.noTopUp'));
  } catch (err) {
    showAlert(t('channels.noTopUp'), describeCrmError(err));
  }
};
