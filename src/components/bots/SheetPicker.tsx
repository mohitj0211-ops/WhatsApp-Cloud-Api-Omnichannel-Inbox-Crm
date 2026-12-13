/**
 * Choose a Google Sheet like DoubleTick: sign in with Google once, pick the
 * spreadsheet in Google's own file window, then the tab. Columns come from row 1.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Text } from '@/components/ui';
import { pickSpreadsheet } from '@/lib/googlePicker';
import { connectGoogle } from '@/lib/oauthPopup';
import { toast } from '@/lib/toast';
import { googleSheet, googleStatus, googleToken, type SheetInfo } from '@/services/bots';
import { useTheme } from '@/theme/ThemeProvider';
import { Box, Chips, Hint } from './StepEditor';

export type SheetValue = { spreadsheetId?: string; sheetTitle?: string; sheet?: string };

export function SheetPicker({ channelId, value, onChange, onInfo }: { channelId: string | null | undefined; value: SheetValue; onChange: (v: SheetValue) => void; onInfo?: (i: SheetInfo | null) => void }) {
  const { colors } = useTheme();
  const qc = useQueryClient();
  const gq = useQuery({ queryKey: ['bots', 'google', channelId], queryFn: () => googleStatus(channelId!), enabled: !!channelId });
  const [busy, setBusy] = useState(false);
  const [paste, setPaste] = useState('');
  const info = useQuery({
    queryKey: ['bots', 'sheet', channelId, value.spreadsheetId, value.sheet],
    queryFn: () => googleSheet(channelId!, value.spreadsheetId!, value.sheet),
    enabled: !!channelId && !!value.spreadsheetId && !!gq.data?.connected,
    staleTime: 60_000,
    retry: false,
  });
  useEffect(() => { onInfo?.(info.data ?? null); }, [info.data, onInfo]);

  const login = async () => {
    if (!channelId || !gq.data?.clientId) return;
    setBusy(true);
    try { qc.setQueryData(['bots', 'google', channelId], await connectGoogle(channelId, gq.data.clientId)); toast('Google connected'); }
    catch (e) { toast(e instanceof Error ? e.message : 'Google not connected'); }
    finally { setBusy(false); }
  };
  const choose = async () => {
    if (!channelId || !gq.data) return;
    setBusy(true);
    try {
      const doc = await pickSpreadsheet(await googleToken(channelId), gq.data.apiKey, gq.data.appId);
      if (doc) onChange({ spreadsheetId: doc.id, sheetTitle: doc.name, sheet: '' });
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not open the file picker'); }
    finally { setBusy(false); }
  };

  if (!gq.data) return <Hint>Loading…</Hint>;
  if (!gq.data.connected) {
    return gq.data.clientId ? (
      <View style={{ gap: 6 }}>
        <Pressable onPress={() => void login()} style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 10, alignItems: 'center', backgroundColor: colors.surface }}>
          <Text variant="bodyStrong">{busy ? 'Connecting…' : 'Sign in with Google'}</Text>
        </Pressable>
        <Hint>Sign in once for this WhatsApp number; then pick any spreadsheet.</Hint>
      </View>
    ) : <Hint>Google sign-in isn’t set up on the server yet.</Hint>;
  }
  return (
    <View style={{ gap: 8 }}>
      <Text variant="caption" tone="muted">{`Google: ${gq.data.email || 'connected'}`}</Text>
      {gq.data.apiKey ? (
        <Pressable onPress={() => void choose()} style={{ borderWidth: 1, borderColor: colors.primary, borderRadius: 10, padding: 10, backgroundColor: colors.primarySoft }}>
          <Text variant="bodyStrong" tone="primary">{busy ? 'Opening…' : value.spreadsheetId ? `📗 ${value.sheetTitle || info.data?.title || 'Spreadsheet'} · change` : 'Select a spreadsheet'}</Text>
        </Pressable>
      ) : (
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <View style={{ flex: 1 }}><Box value={paste || value.spreadsheetId || ''} placeholder="Paste the Google Sheet link" onChangeText={setPaste} /></View>
          <Pressable onPress={() => paste && onChange({ spreadsheetId: paste.trim(), sheet: '' })} style={{ justifyContent: 'center', paddingHorizontal: 10 }}><Text tone="primary" weight="700">Open</Text></Pressable>
        </View>
      )}
      {info.error ? <Text variant="caption" tone="danger">{info.error instanceof Error ? info.error.message : 'Could not open the sheet'}</Text> : null}
      {info.data ? (
        <>
          <Text variant="caption" tone="muted">Sheet (tab)</Text>
          <Chips value={value.sheet || info.data.tab} options={info.data.tabs.map((x) => [x, x] as [string, string])} onChange={(sheet) => onChange({ ...value, sheetTitle: info.data!.title, sheet })} />
          <Hint>{info.data.columns.length ? `Row 1 is used as the header: ${info.data.columns.filter(Boolean).join(', ')}` : 'This tab is empty; columns you map are added to row 1.'}</Hint>
        </>
      ) : null}
    </View>
  );
}
