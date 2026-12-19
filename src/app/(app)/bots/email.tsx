/** Email for bots: the mailbox (SMTP) that "Send an email" steps send from, for this WhatsApp number. */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Linking, StyleSheet, TextInput, View } from 'react-native';

import { Button, Screen, Skeleton, Text } from '@/components/ui';
import { useDesktop } from '@/hooks/useDesktop';
import { confirmAction } from '@/lib/dialog';
import { toast } from '@/lib/toast';
import { getBotMail, saveBotMail, testBotMail } from '@/services/bots';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';

type Provider = { key: string; label: string; host: string; port: number; help: string; link?: [string, string]; pass: string };
const PROVIDERS: Provider[] = [
  { key: 'gmail', label: 'Gmail / Google Workspace', host: 'smtp.gmail.com', port: 587, pass: 'Gmail app password (16 letters)', help: 'Gmail needs an “app password”, not your normal password: turn on 2-step verification in your Google account, then create an app password and paste it here.', link: ['Create a Gmail app password', 'https://myaccount.google.com/apppasswords'] },
  { key: 'outlook', label: 'Outlook / Microsoft 365', host: 'smtp.office365.com', port: 587, pass: 'Your Outlook password (or app password)', help: 'Use your Outlook email and password. If you sign in with a code on your phone, create an app password first.', link: ['Microsoft security settings', 'https://account.microsoft.com/security'] },
  { key: 'zoho', label: 'Zoho Mail', host: 'smtppro.zoho.in', port: 587, pass: 'Zoho app password', help: 'In Zoho, open Security → App passwords, create one for “WhatsApp bot” and paste it here.', link: ['Create a Zoho app password', 'https://accounts.zoho.in/home#security/app_password'] },
  { key: 'hostinger', label: 'Hostinger', host: 'smtp.hostinger.com', port: 465, pass: 'Your email account password', help: 'Use the password of this email account (set in Hostinger → Emails).' },
  { key: 'other', label: 'Other', host: '', port: 587, pass: 'Email password', help: 'Ask your email or website provider for the “SMTP server” and port, and type them below.' },
];
const providerOf = (host: string) => PROVIDERS.find((p) => p.host && p.host === host.trim().toLowerCase()) ?? (host ? PROVIDERS[PROVIDERS.length - 1] : null);

export default function BotEmailScreen() {
  const { colors } = useTheme();
  const desktop = useDesktop();
  const { channelId, channelName } = useWhatsAppConfig();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['botmail', channelId], queryFn: () => getBotMail(channelId!), enabled: !!channelId });
  const [f, setF] = useState({ host: '', port: '587', user: '', pass: '', fromName: '', fromEmail: '', replyTo: '' });
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);
  const prov = PROVIDERS.find((p) => p.key === picked) ?? providerOf(f.host);
  useEffect(() => {
    if (q.data) setF((x) => ({ ...x, host: q.data.host ?? '', port: String(q.data.port || 587), user: q.data.user ?? '', fromName: q.data.fromName ?? '', fromEmail: q.data.fromEmail ?? '', replyTo: q.data.replyTo ?? '' }));
  }, [q.data]);
  const d = q.data;
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  const refresh = () => void qc.invalidateQueries({ queryKey: ['botmail', channelId] });

  const save = async () => {
    if (!prov) return toast('First pick your email provider');
    if (!f.host || !f.user) return toast(prov.key === 'other' ? 'Type the mail server (SMTP) and your email address' : 'Type your email address');
    if (!f.pass && !d?.hasPassword) return toast(`Paste your ${prov.pass.toLowerCase()}`);
    setBusy(true);
    try {
      await saveBotMail(channelId!, { host: f.host.trim(), port: parseInt(f.port, 10) || 587, user: f.user.trim(), ...(f.pass ? { pass: f.pass } : {}), fromName: f.fromName.trim(), fromEmail: f.fromEmail.trim() || f.user.trim(), replyTo: f.replyTo.trim() });
      setF((x) => ({ ...x, pass: '' }));
      refresh();
      toast('Saved');
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not save'); }
    setBusy(false);
  };
  const test = async () => {
    if (!to.trim()) return toast('Type an email address to send the test to');
    setBusy(true);
    try { await testBotMail(channelId!, to.trim()); toast('Test email sent. Check the inbox (and spam).'); }
    catch (e) { toast(e instanceof Error ? e.message : 'The test email could not be sent'); }
    setBusy(false);
  };
  const clear = async () => {
    if (!(await confirmAction({ title: 'Remove these email settings?', message: 'Email steps will stop sending until you add them again.', confirmText: 'Remove', cancelText: 'Keep', destructive: true }))) return;
    try { await saveBotMail(channelId!, { clear: true }); setF({ host: '', port: '587', user: '', pass: '', fromName: '', fromEmail: '', replyTo: '' }); refresh(); } catch (e) { toast(e instanceof Error ? e.message : 'Could not remove'); }
  };

  const input = (k: keyof typeof f, placeholder: string, extra?: object) => (
    <TextInput value={f[k]} onChangeText={set(k)} placeholder={placeholder} placeholderTextColor={colors.textMuted} autoCapitalize="none" style={[styles.input, { borderColor: colors.border, color: colors.text, backgroundColor: colors.surface }]} {...extra} />
  );
  return (
    <Screen title="Email for bots" subtitle={channelName ? `The mailbox bots send email from, on ${channelName}` : 'The mailbox bots send email from'} hero back={false} scroll maxWidth={720}
      actions={[{ label: 'All bots', icon: <ChevronLeft size={18} color={desktop ? colors.text : colors.onHero} />, onPress: () => router.push('/(app)/bots') }]}>
      <View style={{ gap: 12, padding: 16 }}>
        {q.isLoading ? <Skeleton h={60} /> : (
          <View style={[styles.status, { backgroundColor: (d?.ready ? colors.success : colors.warning) + '1F' }]}>
            <Text variant="bodyStrong" style={{ color: d?.ready ? colors.success : colors.warning }}>
              {d?.ready ? (d.shared && !d.host ? 'Ready: using the shared company mailbox' : 'Ready to send') : 'Not set up yet'}
            </Text>
            <Text variant="caption" tone="muted">Bots can send up to 500 emails a day from this number. Your password is stored safely and never shown again.</Text>
          </View>
        )}
        <Text variant="caption" weight="700" tone="muted">1. Your email provider</Text>
        <View style={styles.wrap}>
          {PROVIDERS.map((p) => <Button key={p.key} size="sm" variant={prov?.key === p.key ? 'primary' : 'secondary'} title={p.label} onPress={() => { setPicked(p.key); setF((x) => ({ ...x, host: p.host || (providerOf(x.host)?.key === 'other' ? x.host : ''), port: String(p.port) })); }} />)}
        </View>
        {prov ? (
          <>
            <Text variant="caption" weight="700" tone="muted">2. Your email and password</Text>
            {prov.key === 'other' ? (
              <View style={styles.row}>
                <View style={{ flex: 1 }}>{input('host', 'Mail server (SMTP), e.g. mail.yourshop.com')}</View>
                <View style={{ width: 90 }}>{input('port', 'Port', { keyboardType: 'numeric' })}</View>
              </View>
            ) : null}
            {input('user', 'Your email address, e.g. hello@yourshop.com', { keyboardType: 'email-address' })}
            {input('pass', d?.hasPassword ? 'Password saved (type only to change it)' : prov.pass, { secureTextEntry: true, autoComplete: 'new-password' })}
            <Text variant="micro" tone="muted">{prov.help}</Text>
            {prov.link ? <Text variant="micro" tone="primary" weight="700" accessibilityRole="link" onPress={() => void Linking.openURL(prov.link![1])}>{`${prov.link[0]} →`}</Text> : null}
            <Text variant="caption" weight="700" tone="muted">3. How emails look (optional)</Text>
            {input('fromName', 'Sender name customers see, e.g. Starbuz Clinic')}
            {input('replyTo', 'Where replies should go (leave empty for the same email)', { keyboardType: 'email-address' })}
          </>
        ) : <Text variant="micro" tone="muted">Pick where your email account is. We fill in the technical settings for you.</Text>}
        <View style={styles.wrap}>
          <Button title={busy ? 'Saving…' : 'Save'} disabled={busy} onPress={() => void save()} />
          {d?.host ? <Button variant="ghost" title="Remove" onPress={() => void clear()} /> : null}
        </View>
        <Text variant="caption" weight="700" tone="muted">Send a test</Text>
        <View style={styles.row}>
          <View style={{ flex: 1 }}><TextInput value={to} onChangeText={setTo} placeholder="you@example.com" autoCapitalize="none" keyboardType="email-address" placeholderTextColor={colors.textMuted} style={[styles.input, { borderColor: colors.border, color: colors.text, backgroundColor: colors.surface }]} /></View>
          <Button title="Send test" variant="secondary" disabled={busy || !d?.ready} onPress={() => void test()} />
        </View>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10 },
  status: { borderRadius: 12, padding: 12, gap: 4 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  row: { flexDirection: 'row', gap: 8, alignItems: 'center' },
});

/** Any error on this screen shows "Something went wrong / Try again" here, and the rest of the app keeps working. */
export { ScreenErrorBoundary as ErrorBoundary } from '@/components/ScreenErrorBoundary';
