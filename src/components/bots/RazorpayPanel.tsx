/** Connections › Razorpay: save the API keys once (write-only), see test or live mode, disconnect. */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';
import { Linking } from 'react-native';

import { Button, Text } from '@/components/ui';
import { showAlert } from '@/lib/dialog';
import { toast } from '@/lib/toast';
import { razorpayGet, razorpaySave } from '@/services/bots';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';

export const razorpayKey = (c: string | null) => ['bots', 'razorpay', c] as const;

export function RazorpayPanel() {
  const { colors } = useTheme();
  const { channelId } = useWhatsAppConfig();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: razorpayKey(channelId), queryFn: () => razorpayGet(channelId!), enabled: !!channelId });
  const [keyId, setKeyId] = useState('');
  const [secret, setSecret] = useState('');
  const [busy, setBusy] = useState(false);
  const input = [styles.input, { borderColor: colors.border, color: colors.text, backgroundColor: colors.surface }];
  const run = async (body: { keyId?: string; keySecret?: string; disconnect?: boolean }) => {
    if (!channelId) return;
    setBusy(true);
    try { qc.setQueryData(razorpayKey(channelId), await razorpaySave(channelId, body)); setKeyId(''); setSecret(''); toast(body.disconnect ? 'Razorpay disconnected' : 'Razorpay connected'); }
    catch (e) { showAlert('Could not connect', e instanceof Error ? e.message : String(e)); }
    setBusy(false);
  };
  if (q.data?.connected) {
    return (
      <View style={{ gap: 10 }}>
        <Text variant="caption">{`Key ${q.data.keyId} · ${q.data.mode === 'live' ? 'LIVE mode: real money' : 'TEST mode: no real money'}`}</Text>
        <Text variant="micro" tone="muted">The secret is stored on the server and is never shown again. Payment-received triggers need the separate webhook link, shown inside the trigger.</Text>
        <Button title="Disconnect Razorpay" variant="secondary" onPress={() => void run({ disconnect: true })} disabled={busy} />
      </View>
    );
  }
  return (
    <View style={{ gap: 10 }}>
      <Text variant="micro" tone="muted">{'In Razorpay: Account & Settings → API Keys → Generate Key. Paste both here yourself; the secret is only shown once by Razorpay. Start with a Test key to try things without real money.'}</Text>
      <TextInput value={keyId} onChangeText={setKeyId} placeholder="Key Id (rzp_test_… or rzp_live_…)" placeholderTextColor={colors.textFaint} autoCapitalize="none" autoCorrect={false} style={input} />
      <TextInput value={secret} onChangeText={setSecret} placeholder="Key Secret" placeholderTextColor={colors.textFaint} secureTextEntry autoComplete="new-password" autoCapitalize="none" autoCorrect={false} style={input} />
      <Button title={busy ? 'Checking the keys…' : 'Connect Razorpay'} onPress={() => void run({ keyId, keySecret: secret })} disabled={busy || !keyId || !secret} />
      <Text variant="micro" tone="primary" onPress={() => void Linking.openURL('https://dashboard.razorpay.com/app/website-app-settings/api-keys')}>Open Razorpay API keys</Text>
    </View>
  );
}
const styles = StyleSheet.create({ input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14 } });
