/**
 * Connections for bots: Meta Ads (Facebook login or a token) and Google Sheets
 * (Google login). Meta Ads connection for bots (like DoubleTick's "Lead from CTWA"): once an ad
 * account is connected, a Click-to-WhatsApp trigger can pick campaigns, ad sets
 * or single ads, and the "Tell Meta" step can report leads back to Meta.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { AiSettingsCard } from '@/components/bots/AiSettingsCard';
import { Button, Card, Screen, Text } from '@/components/ui';
import { showAlert } from '@/lib/dialog';
import { toast } from '@/lib/toast';
import { connectGoogle, facebookLoginUrl, oauthPopup, oauthRedirect } from '@/lib/oauthPopup';
import { googleDisconnect, googleStatus, metaAds, metaConnect, metaDataset, metaDisconnect, metaOauth, metaStatus, type MetaChoice, type MetaStatus } from '@/services/bots';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';

export const metaKeys = { status: (c?: string | null) => ['bots', 'meta', c] as const, ads: (c?: string | null) => ['bots', 'meta-ads', c] as const, google: (c?: string | null) => ['bots', 'google', c] as const };


export default function MetaAdsPage() {
  const { channelId } = useWhatsAppConfig();
  const { colors } = useTheme();
  const qc = useQueryClient();
  const gq = useQuery({ queryKey: metaKeys.google(channelId), queryFn: () => googleStatus(channelId!), enabled: !!channelId });
  const [gBusy, setGBusy] = useState(false);
  const st = useQuery({ queryKey: metaKeys.status(channelId), queryFn: () => metaStatus(channelId!), enabled: !!channelId });
  const ads = useQuery({ queryKey: metaKeys.ads(channelId), queryFn: () => metaAds(channelId!), enabled: !!channelId && !!st.data?.connected, staleTime: 300_000 });
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [choose, setChoose] = useState<MetaChoice['choose'] | null>(null);
  const [dataset, setDataset] = useState('');
  const [howTo, setHowTo] = useState(true);

  const done = (r: MetaStatus | MetaChoice) => {
    if ('choose' in r) { setChoose(r.choose); return; }
    setChoose(null);
    setToken('');
    qc.setQueryData(metaKeys.status(channelId), r);
    void qc.invalidateQueries({ queryKey: metaKeys.ads(channelId) });
    toast(`Connected: ${r.accountName}`);
  };
  const run = async (fn: () => Promise<MetaStatus | MetaChoice>) => {
    setBusy(true);
    try { done(await fn()); } catch (e) { showAlert('Could not connect', e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };

  const fbLogin = () => {
    if (!st.data?.appId) return;
    const state = `meta:${Math.random().toString(36).slice(2, 10)}`;
    void run(async () => metaOauth(channelId!, await oauthPopup(facebookLoginUrl(st.data!.appId!, state, st.data!.configId), state), oauthRedirect()));
  };
  const gLogin = async () => {
    if (!gq.data?.clientId || !channelId) return;
    setGBusy(true);
    try { qc.setQueryData(metaKeys.google(channelId), await connectGoogle(channelId, gq.data.clientId)); toast('Google connected'); }
    catch (e) { showAlert('Google not connected', e instanceof Error ? e.message : String(e)); }
    finally { setGBusy(false); }
  };

  const s = st.data;
  return (
    <Screen title="Connections" subtitle="Meta Ads for Click-to-WhatsApp bots, Google for Sheets" hero scroll maxWidth={820}
      right={<Button size="sm" variant="secondary" title="Back to bots" onPress={() => router.push('/(app)/bots')} />}>
      <View style={{ gap: 14 }}>
        {channelId ? <AiSettingsCard channelId={channelId} /> : null}
        <Card>
          <View style={{ gap: 8 }}>
            <Text variant="micro" weight="700" tone="muted">GOOGLE SHEETS</Text>
            {gq.data?.connected ? (
              <>
                <Text variant="h3">{gq.data.email || 'Google account'}</Text>
                <Text variant="caption" tone="muted">Bots can add, update and find rows in any sheet this account can edit. Pick the sheet inside the Google Sheets step.</Text>
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Button size="sm" variant="secondary" title="Switch account" loading={gBusy} onPress={() => void gLogin()} />
                  <Button size="sm" variant="ghost" title="Disconnect" onPress={() => void googleDisconnect(channelId!).then((r) => qc.setQueryData(metaKeys.google(channelId), r))} />
                </View>
              </>
            ) : gq.data?.clientId ? (
              <>
                <Text variant="caption" tone="muted">Sign in once with Google; then choose any of your sheets in a bot step. No scripts needed.</Text>
                <Button title="Continue with Google" loading={gBusy} onPress={() => void gLogin()} />
              </>
            ) : (
              <Text variant="caption" tone="muted">Google sign-in is being set up for WA Starbuz. Meanwhile the Google Sheets step works with a script link (instructions inside the step).</Text>
            )}
          </View>
        </Card>
        <Text variant="micro" weight="700" tone="muted">META ADS</Text>
        {s?.connected ? (
          <Card>
            <View style={{ gap: 8 }}>
              <Text variant="micro" weight="700" style={{ color: '#059669' }}>CONNECTED</Text>
              <Text variant="h3">{s.accountName}</Text>
              <Text variant="caption" tone="muted">{`${s.business ? `${s.business} · ` : ''}${s.accountId}${s.user ? ` · by ${s.user}` : ''} · ${s.via === 'facebook' ? 'Facebook login' : 'access token'}`}</Text>
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                <Button size="sm" variant="secondary" title="Refresh ads" onPress={() => void metaAds(channelId!, true).then((d) => qc.setQueryData(metaKeys.ads(channelId), d))} />
                <Button size="sm" variant="secondary" title="Change account" onPress={() => void run(() => metaConnect(channelId!, {}))} />
                <Button size="sm" variant="ghost" title="Disconnect" onPress={() => void metaDisconnect(channelId!).then((r) => qc.setQueryData(metaKeys.status(channelId), r))} />
              </View>
            </View>
          </Card>
        ) : (
          <Card>
            <View style={{ gap: 10 }}>
              <Text variant="h3">Connect an ad account</Text>
              <Text variant="caption" tone="muted">Without it, the Click-to-WhatsApp trigger still works for every ad (and by ad id). Connecting adds picking by campaign or ad set, ad names in run history, and reporting leads back to Meta.</Text>
              {s?.appId && Platform.OS === 'web' ? <Button title="Continue with Facebook" loading={busy} onPress={fbLogin} /> : null}
              {!s?.appId ? <Text variant="caption" tone="muted">Facebook sign-in is being set up for WA Starbuz. Meanwhile you can connect with a token below.</Text> : null}
              <Text variant="caption" weight="700" tone="muted">{s?.appId ? 'OR USE AN ACCESS TOKEN' : 'USE AN ACCESS TOKEN'}</Text>
              <TextInput value={token} onChangeText={setToken} secureTextEntry autoCapitalize="none" autoCorrect={false} placeholder="Paste a Meta access token with ads_read"
                placeholderTextColor={colors.textFaint} style={[styles.input, { borderColor: colors.border, color: colors.text, backgroundColor: colors.surface }]} />
              <Button title="Connect" loading={busy} disabled={!token.trim()} onPress={() => void run(() => metaConnect(channelId!, { token: token.trim() }))} />
              <Pressable onPress={() => setHowTo((x) => !x)}><Text variant="caption" tone="primary" weight="600">{howTo ? 'Hide' : 'How do I get a token?'}</Text></Pressable>
              {howTo ? (
                <Text variant="caption" tone="muted">
                  {'Use this when you cannot use “Continue with Facebook”. You need to be an admin of the client’s Meta Business account.\n\n1. Open business.facebook.com → Business settings (gear icon) → Users → System users → Add. Give it a name (e.g. “WA Starbuz bot”) and the role Admin.\n2. Click the system user → Add assets → Ad accounts → switch on the ad account that runs the Click-to-WhatsApp ads → give it “View performance” (or Manage) → Save.\n3. Add the Meta app to the business if it is not there: Business settings → Accounts → Apps → Add → the “WA Starbuz” app. Then, on the system user, Add assets → Apps.\n4. Click “Generate new token” → choose the app “WA Starbuz” → token expiry: Never → tick ads_read and business_management → Generate token → copy it.\n5. Come back here, paste it in the box above (“Paste a Meta access token”) and press Connect. The ad account then shows as connected.\n\nThe token is kept only on the WA Starbuz server and is never shown again. If Connect says it cannot read the ad account, the ad account was not assigned to the system user in step 2.'}
                </Text>
              ) : null}
            </View>
          </Card>
        )}

        {choose ? (
          <Card>
            <View style={{ gap: 8 }}>
              <Text variant="h3">Which ad account?</Text>
              {choose.map((a) => (
                <Pressable key={a.id} onPress={() => void run(() => metaConnect(channelId!, { accountId: a.id }))} style={[styles.row, { borderColor: colors.border }]}>
                  <Text variant="bodyStrong" style={{ flex: 1 }}>{a.name}</Text>
                  <Text variant="micro" tone="muted">{`${a.id}${a.active ? '' : ' · inactive'}`}</Text>
                </Pressable>
              ))}
            </View>
          </Card>
        ) : null}

        {s?.connected ? (
          <Card>
            <View style={{ gap: 8 }}>
              <Text variant="h3">Report leads to Meta (optional)</Text>
              <Text variant="caption" tone="muted">Add your dataset (pixel) id to use the bot step “Tell Meta (ads)”. Meta then optimises your Click-to-WhatsApp ads for people who become real leads or buyers.</Text>
              <View style={{ flexDirection: 'row', gap: 8 }}>
                <TextInput value={dataset || s.datasetId || ''} onChangeText={setDataset} keyboardType="numeric" placeholder="Dataset id, e.g. 1234567890"
                  placeholderTextColor={colors.textFaint} style={[styles.input, { flex: 1, borderColor: colors.border, color: colors.text, backgroundColor: colors.surface }]} />
                <Button size="sm" title="Save" onPress={() => void metaDataset(channelId!, dataset).then((r) => { qc.setQueryData(metaKeys.status(channelId), r); toast('Dataset saved'); })} />
              </View>
            </View>
          </Card>
        ) : null}

        {s?.connected ? (
          <Card>
            <View style={{ gap: 8 }}>
              <Text variant="h3">Campaigns in this account</Text>
              {ads.isLoading ? <Text tone="muted">Loading…</Text> : null}
              {ads.error ? <Text tone="danger">{ads.error instanceof Error ? ads.error.message : 'Could not load ads'}</Text> : null}
              {(ads.data?.campaigns ?? []).slice(0, 40).map((c) => (
                <View key={c.id} style={[styles.row, { borderColor: colors.border, flexDirection: 'column', alignItems: 'flex-start' }]}>
                  <Text variant="bodyStrong">{`${c.active ? '🟢 ' : '⚪ '}${c.name}`}</Text>
                  <Text variant="micro" tone="muted">{`${c.objective.replace('OUTCOME_', '').toLowerCase()} · ${c.adsets.length} ad set${c.adsets.length === 1 ? '' : 's'} · ${c.adsets.reduce((n, x) => n + x.ads.length, 0)} ads`}</Text>
                </View>
              ))}
              <Text variant="caption" tone="muted">Pick these in a bot: add the “Click-to-WhatsApp ad” trigger and choose campaigns, ad sets or ads in its panel.</Text>
            </View>
          </Card>
        ) : null}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 },
  row: { borderWidth: 1, borderRadius: 10, padding: 10, flexDirection: 'row', alignItems: 'center', gap: 8 },
});
