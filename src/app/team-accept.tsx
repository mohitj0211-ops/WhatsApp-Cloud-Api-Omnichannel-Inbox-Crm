import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { Lock } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { AuthShell } from '@/components/AuthShell';
import { Button, Input, Text } from '@/components/ui';
import { teamAccept, teamInviteInfo, teamReset, TeamError } from '@/services/team/client';
import { useTeamStore } from '@/stores/team';

/**
 * Landing for the invite / reset email link.
 *   /team-accept?team=<token>   -> first-time: set a password and sign in
 *   /team-accept?reset=<token>  -> reset an existing password
 */
export default function TeamAccept() {
  const { team, reset } = useLocalSearchParams<{ team?: string; reset?: string }>();
  const mode: 'invite' | 'reset' | null = team ? 'invite' : reset ? 'reset' : null;
  const linkToken = (team || reset || '') as string;
  const setSession = useTeamStore((s) => s.setSession);

  const [email, setEmail] = useState<string | null>(null);
  const [invalid, setInvalid] = useState(false);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!linkToken) return;
    teamInviteInfo(linkToken)
      .then((r) => setEmail(r.email))
      .catch(() => setInvalid(true));
  }, [linkToken]);

  if (!mode) return <Redirect href="/team/login" />;

  const submit = async () => {
    setError(null);
    if (password.length < 8) return setError('Use at least 8 characters.');
    if (password !== confirm) return setError('The two passwords do not match.');
    setBusy(true);
    try {
      const res = mode === 'invite' ? await teamAccept(linkToken, password) : await teamReset(linkToken, password);
      setSession(res.token, res.me);
      router.replace('/team');
    } catch (e) {
      setError(e instanceof TeamError ? e.message : 'Could not set your password. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const title = mode === 'invite' ? 'Set your password' : 'Reset your password';
  const subtitle = email ? `For ${email}` : 'Choose a password to sign in';

  return (
    <AuthShell title={title} subtitle={subtitle}>
      <View style={{ gap: 12 }}>
        {invalid ? (
          <>
            <Text tone="danger">This link is no longer valid.</Text>
            <Text tone="muted" variant="caption">Ask your admin to send a new invite, or use the Forgot password option on the sign-in screen.</Text>
            <Button title="Go to sign in" full onPress={() => router.replace('/team/login')} />
          </>
        ) : (
          <>
            <Input label="New password" value={password} onChangeText={setPassword} placeholder="At least 8 characters" secureTextEntry left={<Lock size={18} />} />
            <Input label="Confirm password" value={confirm} onChangeText={setConfirm} placeholder="Type it again" secureTextEntry left={<Lock size={18} />} onSubmitEditing={submit} />
            {error ? <Text tone="danger" variant="caption">{error}</Text> : null}
            <Button title="Set password & sign in" full loading={busy} onPress={submit} />
          </>
        )}
      </View>
    </AuthShell>
  );
}
