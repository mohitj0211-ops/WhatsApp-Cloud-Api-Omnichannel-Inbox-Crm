import { Redirect, router } from 'expo-router';
import { Lock, Mail } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { AuthShell } from '@/components/AuthShell';
import { Button, Input, Text } from '@/components/ui';
import { teamForgot, teamLogin, TeamError } from '@/services/team/client';
import { useTeamStore } from '@/stores/team';

/** Sign-in for an invited team member (against our engine, not the owner login). */
export default function TeamLoginScreen() {
  const token = useTeamStore((s) => s.token);
  const setSession = useTeamStore((s) => s.setSession);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  if (token) return <Redirect href="/team" />;

  const submit = async () => {
    setError(null);
    setNote(null);
    if (!email.trim() || !password) return setError('Enter your email and password.');
    setBusy(true);
    try {
      const { token: t, me } = await teamLogin(email.trim(), password);
      setSession(t, me);
      router.replace('/team');
    } catch (e) {
      setError(e instanceof TeamError ? e.message : 'Could not sign in. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const forgot = async () => {
    setError(null);
    if (!email.trim()) return setError('Enter your email first, then tap "Forgot password".');
    try {
      await teamForgot(email.trim());
      setNote('If that email has an account, a reset link is on its way.');
    } catch {
      setNote('If that email has an account, a reset link is on its way.');
    }
  };

  return (
    <AuthShell title="Team sign in" subtitle="For people invited to manage a WhatsApp account">
      <View style={{ gap: 12 }}>
        <Input label="Email" value={email} onChangeText={setEmail} placeholder="you@email.com" autoCapitalize="none" keyboardType="email-address" left={<Mail size={18} />} />
        <Input label="Password" value={password} onChangeText={setPassword} placeholder="Your password" secureTextEntry left={<Lock size={18} />} onSubmitEditing={submit} />
        {error ? <Text tone="danger" variant="caption">{error}</Text> : null}
        {note ? <Text tone="muted" variant="caption">{note}</Text> : null}
        <Button title="Sign in" full loading={busy} onPress={submit} />
        <Button title="Forgot password" variant="ghost" full onPress={forgot} />
        <Text tone="muted" variant="caption" center>
          New here? Open the invite link from your email to set your password.
        </Text>
      </View>
    </AuthShell>
  );
}
