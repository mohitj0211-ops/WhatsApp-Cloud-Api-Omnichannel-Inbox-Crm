/** Email for bots: the mailbox (SMTP) that "Send an email" steps send from, for this WhatsApp number. */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { ChevronLeft } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { Button, Screen, Skeleton, Text } from '@/components/ui';
import { useDesktop } from '@/hooks/useDesktop';
import { confirmAction } from '@/lib/dialog';
import { toast } from '@/lib/toast';
import { getBotMail, saveBotMail, testBotMail } from '@/services/bots';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';

const PRESETS: [string, string, number][] = [['Gmail / Google Workspace', 'smtp.gmail.com', 587], ['Zoho Mail (India)', 'smtppro.zoho.in', 587], ['Outlook / Microsoft 365', 'smtp.office365.com', 587], ['Hostinger', 'smtp.hostinger.com', 465]];

export default function BotEmailScreen() {
  const { colors } = useTheme();
  const desktop = useDesktop();
  const { channelId, channelName } = useWhatsAppConfig();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['botmail', channelId], queryFn: () => getBotMail(channelId!), enabled: !!channelId });
  const [f, setF] = useState({ host: '', port: '587', user: '', pass: '', fromName: '', fromEmail: '', replyTo: '' });
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (q.data) setF((x) => ({ ...x, host: q.data.host ?? '', port: String(q.data.port || 587), user: q.data.user ?? '', fromName: q.data.fromName ?? '', fromEmail: q.data.fromEmail ?? '', replyTo: q.data.replyTo ?? '' }));
  }, [q.data]);
  const set = (k: keyof typeof f) => (v: string) => setF((x) => ({ ...x, [k]: v }));
  const refresh = () => void qc.invalidateQueries({ queryKey: ['botmail', channelId] });

  const save = async () => {
    if (!f.host || !f.user) return toast('Fill in the mail server and the login email');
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
  const d = q.data;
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
        <Text variant="caption" weight="700" tone="muted">Your email provider</Text>
        <View style={styles.wrap}>
          {PRESETS.map(([l, h, p]) => <Button key={h} size="sm" variant={f.host === h ? 'primary' : 'secondary'} title={l} onPress={() => setF((x) => ({ ...x, host: h, port: String(p) }))} />)}
        </View>
        <View style={styles.row}>
          <View style={{ flex: 1 }}>{input('host', 'Mail server, e.g. smtp.gmail.com')}</View>
          <View style={{ width: 90 }}>{input('port', 'Port', { keyboardType: 'numeric' })}</View>
        </View>
        {input('user', 'Login email, e.g. hello@yourshop.com', { keyboardType: 'email-address' })}
        {input('pass', d?.hasPassword ? 'Password (saved; type only to change it)' : 'Password (for Gmail, an “app password”)', { secureTextEntry: true, autoComplete: 'new-password' })}
        {input('fromName', 'Sender name, e.g. Starbuz Clinic')}
        {input('fromEmail', 'Send from (leave empty to use the login email)', { keyboardType: 'email-address' })}
        {input('replyTo', 'Replies go to (optional)', { keyboardType: 'email-address' })}
        <Text variant="micro" tone="muted">For Gmail, turn on 2-step verification and create an app password in your Google account; your normal password will not work.</Text>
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
