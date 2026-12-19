/** First screen of the product: paste the TagMango key; everything else follows from the webhooks. */
import { ChannelPicker } from './ChannelPicker';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';

import { Card, Input, Text } from '@/components/ui';
import { TmButton as Button } from './tm';
import { toast } from '@/lib/toast';
import { tmConnect, tmKeys } from '@/services/tagmango';
import { useTheme } from '@/theme/ThemeProvider';
import { useTmChannel } from './ui';

export function Connect() {
  const { colors } = useTheme();
  const channelId = useTmChannel();
  const qc = useQueryClient();
  const [key, setKey] = useState('');
  const [bearer, setBearer] = useState('');
  const [host, setHost] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  const go = async () => {
    if (!channelId) return;
    setBusy(true); setErr('');
    try {
      const s = await tmConnect(channelId, { apiKey: key.trim(), bearerKey: bearer.trim() || undefined, host: host.trim() || undefined });
      qc.setQueryData(tmKeys.status(channelId), s);
      setKey(''); setBearer('');
      toast(`Connected. ${s.hooks?.ok.length ?? 0} live updates switched on.`);
    } catch (e) { setErr(e instanceof Error ? e.message : 'Could not connect'); }
    setBusy(false);
  };

  return (
    <View style={{ gap: 14 }}>
      <Text variant="h3">Step 1: choose the WhatsApp number</Text>
      <ChannelPicker showTemplates={false} />
      <Text variant="caption" tone="muted">When you connect in step 2, we send 16 ready-made messages to WhatsApp for approval on the number selected above.</Text>
      <Card style={{ gap: 12 }}>
        <Text variant="h3">Step 2: connect your TagMango</Text>
        <Text tone="muted">Paste your TagMango key once. From then on customers, leads, services and Zoom sessions arrive here by themselves, and you can message them from your own WhatsApp number.</Text>
        <View style={{ gap: 4 }}>
          <Text variant="caption" weight="700">Where to find it</Text>
          <Text variant="caption" tone="muted">TagMango dashboard → Automation → Platform Integrations → copy the key (the one shown for Zapier or Pabbly works).</Text>
        </View>
        <Input label="TagMango key" value={key} onChangeText={setKey} placeholder="Paste the key" autoCapitalize="none" autoCorrect={false} secureTextEntry autoComplete="new-password" />
        <Input label="Developer Tools key (optional, loads existing customers)" value={bearer} onChangeText={setBearer} placeholder="TagMango → Developer Tools → API Keys" autoCapitalize="none" autoCorrect={false} secureTextEntry autoComplete="new-password" />
        <Input label="Your TagMango address (only with the Developer Tools key)" value={host} onChangeText={setHost} placeholder="hub.yourbrand.com" autoCapitalize="none" autoCorrect={false} />
        {err ? <Text variant="caption" tone="danger">{err}</Text> : null}
        <Button title="Connect" loading={busy} disabled={key.trim().length < 20 || !channelId} onPress={go} />
      </Card>
      <View style={{ borderRadius: 12, padding: 12, backgroundColor: colors.primarySoft }}>
        <Text variant="caption" tone="primary">This TagMango CRM is separate from your WhatsApp contacts. Nothing here is added to, or read from, your WA Starbuz CRM. The key is kept encrypted on the server and is never shown again.</Text>
      </View>
    </View>
  );
}
