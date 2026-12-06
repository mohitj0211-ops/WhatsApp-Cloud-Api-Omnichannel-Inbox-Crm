/**
 * "Get notified of new messages" strip at the top of the inbox, shown until
 * this device has said yes or no. Turning it on asks the system (on the Android
 * app: the phone's own prompt) and registers the device for message pushes.
 */
import { BellRing, X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, StyleSheet, View } from 'react-native';

import { Button, Text } from '@/components/ui';
import { showAlert } from '@/lib/dialog';
import { describeCrmError } from '@/services/crm/client';
import { registerPushDevice } from '@/services/notifications';
import { useTheme } from '@/theme/ThemeProvider';

const DISMISS_KEY = 'push-prompt-dismissed';

const webState = (): 'unsupported' | NotificationPermission =>
  typeof window === 'undefined' || typeof Notification === 'undefined' || !('serviceWorker' in navigator) ? 'unsupported' : Notification.permission;

export function PushPrompt() {
  const { t } = useTranslation();
  const { colors, radius } = useTheme();
  const [state, setState] = useState(() => (Platform.OS === 'web' ? webState() : 'unsupported'));
  const [hidden, setHidden] = useState(() => {
    try {
      return Platform.OS === 'web' && localStorage.getItem(DISMISS_KEY) === '1';
    } catch {
      return false;
    }
  });
  const [busy, setBusy] = useState(false);

  // Already allowed: keep the registration fresh (FCM rotates tokens).
  useEffect(() => {
    if (state === 'granted') void registerPushDevice({ ask: false });
  }, [state]);

  if (Platform.OS !== 'web' || hidden || state === 'unsupported' || state === 'granted') return null;

  const turnOn = async () => {
    setBusy(true);
    try {
      const res = await registerPushDevice({ ask: true });
      setState(webState());
      if (res.ok) showAlert(t('push.on'), t('push.onBody'), 'success');
      else if (res.reason === 'permission') showAlert(t('push.blocked'), t('push.blockedBody'));
      else if (res.reason === 'token') showAlert(t('notif.failed'), t('push.noToken'));
      else showAlert(t('notif.failed'), describeCrmError(res.error));
    } finally {
      setBusy(false);
    }
  };
  const dismiss = () => {
    setHidden(true);
    try {
      localStorage.setItem(DISMISS_KEY, '1');
    } catch {
      // private mode: it just shows again next time
    }
  };

  const denied = state === 'denied';
  return (
    <View style={[styles.box, { backgroundColor: colors.primarySoft, borderRadius: radius.md }]}>
      <BellRing size={20} color={colors.primary} />
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyStrong">{denied ? t('push.blocked') : t('push.title')}</Text>
        <Text variant="caption" tone="muted">
          {denied ? t('push.blockedBody') : t('push.body')}
        </Text>
      </View>
      {!denied ? <Button size="sm" title={t('push.turnOn')} loading={busy} onPress={() => void turnOn()} /> : null}
      <Pressable onPress={dismiss} hitSlop={10} accessibilityLabel={t('common.close')}>
        <X size={16} color={colors.textMuted} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { flexDirection: 'row', alignItems: 'center', gap: 12, marginHorizontal: 16, marginTop: 12, padding: 12 },
});
