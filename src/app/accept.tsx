/**
 * Team invite landing page. Opened from the link the server emails an invitee
 * (`/accept?token=…`). It sits outside the signed-in / signed-out guards so it
 * works either way:
 *   • mode "signup" → send them to sign-up, carrying the invite token so the
 *     account is created already verified and attached to the inviting account.
 *   • mode "accept" (they already have a login here) → accept and switch onto
 *     the joined account if signed in, otherwise ask them to sign in first.
 */
import { router, useLocalSearchParams } from 'expo-router';
import type { InvitationLookup } from '@ab-ecosystem/sso';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { AuthShell } from '@/components/AuthShell';
import { Button, Text } from '@/components/ui';
import { HOME } from '@/lib/nav';
import { acceptInvitation, getInvitation } from '@/services/sso/client';
import { useAuthStore } from '@/stores/auth';
import { useTheme } from '@/theme/ThemeProvider';

export default function AcceptInviteScreen() {
  const { colors } = useTheme();
  const { token: inviteToken } = useLocalSearchParams<{ token?: string }>();
  const appToken = useAuthStore((s) => s.token);
  const status = useAuthStore((s) => s.status);
  const switchAccount = useAuthStore((s) => s.switchAccount);

  const [lookup, setLookup] = useState<InvitationLookup | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!inviteToken || typeof inviteToken !== 'string') {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- one-shot guard for a missing token
      setError('This invite link is missing its code.');
      setLoading(false);
      return;
    }
    let live = true;
    getInvitation(inviteToken)
      .then((r) => {
        if (live) setLookup(r);
      })
      .catch((e) => {
        if (live) setError(e instanceof Error ? e.message : 'This invite is no longer valid.');
      })
      .finally(() => {
        if (live) setLoading(false);
      });
    return () => {
      live = false;
    };
  }, [inviteToken]);

  const toSignup = () =>
    router.replace({ pathname: '/(auth)/signup', params: { invite: String(inviteToken), email: lookup?.email ?? '' } });

  const accept = async () => {
    if (!appToken || typeof inviteToken !== 'string') return;
    setBusy(true);
    setError(null);
    try {
      const res = await acceptInvitation(appToken, inviteToken);
      const accountId = res.accountId ?? res.account_id;
      if (accountId) await switchAccount(accountId);
      router.replace(HOME);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not accept this invite.');
      setBusy(false);
    }
  };

  const signedIn = status === 'signedIn' && !!appToken;

  return (
    <AuthShell title="Join the team" subtitle={lookup ? `${lookup.invited_by} invited you` : undefined}>
      {loading ? (
        <View style={{ paddingVertical: 32, alignItems: 'center' }}>
          <ActivityIndicator color={colors.primary} />
        </View>
      ) : error ? (
        <View style={{ gap: 16 }}>
          <Text tone="danger">{error}</Text>
          <Button title="Go to sign in" variant="secondary" onPress={() => router.replace('/(auth)/login')} />
        </View>
      ) : lookup ? (
        <View style={{ gap: 18 }}>
          <View style={{ gap: 4 }}>
            <Text tone="muted" variant="caption">
              Invitation for
            </Text>
            <Text variant="bodyStrong">{lookup.email}</Text>
            {lookup.role ? (
              <Text tone="muted" variant="caption">
                Role: {lookup.role}
              </Text>
            ) : null}
          </View>

          {lookup.mode === 'signup' ? (
            <>
              <Text tone="muted">{"Create your account to join. We'll use the email above."}</Text>
              <Button title="Create account & join" variant="primary" onPress={toSignup} />
            </>
          ) : signedIn ? (
            <Button title="Accept & switch to this account" variant="primary" loading={busy} onPress={() => void accept()} />
          ) : (
            <>
              <Text tone="muted">Sign in with {lookup.email}, then open this link again to join.</Text>
              <Button title="Sign in" variant="primary" onPress={() => router.replace('/(auth)/login')} />
            </>
          )}
        </View>
      ) : null}
    </AuthShell>
  );
}
