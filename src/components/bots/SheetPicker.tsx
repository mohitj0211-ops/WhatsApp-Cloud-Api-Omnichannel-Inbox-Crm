/**
 * Choose a Google Sheet: connect Google once, then either “Create a new sheet for me” (made with the
 * step's columns as row 1) or pick a spreadsheet in Google's own file window, then the tab. Columns come from row 1.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';

import { Text } from '@/components/ui';
import { pickSpreadsheet } from '@/lib/googlePicker';
import { connectGoogle } from '@/lib/oauthPopup';
import { toast } from '@/lib/toast';
import { googleCreateSheet, googleSheet, googleStatus, googleToken, type SheetInfo } from '@/services/bots';
import { useTheme } from '@/theme/ThemeProvider';
import { Box, Chips, Hint } from './StepEditor';

export type SheetValue = { spreadsheetId?: string; sheetTitle?: string; sheet?: string };

export function SheetPicker({ channelId, value, onChange, onInfo, columns, newTitle }: { channelId: string | null | undefined; value: SheetValue; onChange: (v: SheetValue) => void; onInfo?: (i: SheetInfo | null) => void; /** Row 1 for “Create a new sheet for me”. */ columns?: string[]; newTitle?: string }) {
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

  const create = async () => {
    if (!channelId) return;
    setBusy(true);
    try {
      const cols = (columns ?? []).map((c) => c.trim()).filter(Boolean);
      const made = await googleCreateSheet(channelId, newTitle?.trim() || 'WhatsApp leads', cols.length ? cols : ['Name', 'Phone', 'Date']);
      qc.setQueryData(['bots', 'sheet', channelId, made.id, made.tab], made);
      onChange({ spreadsheetId: made.id, sheetTitle: made.title, sheet: made.tab });
      toast(`Created “${made.title}” in your Google Drive`);
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not create the sheet'); }
    finally { setBusy(false); }
  };

  if (!gq.data) return <Hint>Loading…</Hint>;
  if (!gq.data.connected) {
    return gq.data.clientId ? (
      <View style={{ gap: 6 }}>
        <Pressable onPress={() => void login()} style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 10, alignItems: 'center', backgroundColor: colors.surface }}>
          <Text variant="bodyStrong">{busy ? 'Connecting…' : 'Connect Google'}</Text>
        </Pressable>
        <Hint>Connect once for this WhatsApp number. Then we can make a new sheet for you, or you pick one of yours.</Hint>
      </View>
    ) : <Hint>Google sign-in isn’t set up on the server yet.</Hint>;
  }
  return (
    <View style={{ gap: 8 }}>
      <Text variant="caption" tone="muted">{`Google: ${gq.data.email || 'connected'}`}</Text>
      {!value.spreadsheetId ? (
        <Pressable onPress={() => void create()} disabled={busy} style={{ borderRadius: 10, padding: 10, alignItems: 'center', backgroundColor: colors.primary, opacity: busy ? 0.6 : 1 }}>
          <Text variant="bodyStrong" style={{ color: '#fff' }}>{busy ? 'Working…' : 'Create a new sheet for me'}</Text>
        </Pressable>
      ) : null}
      {!value.spreadsheetId && columns?.length ? <Hint>{`It gets these columns: ${columns.filter(Boolean).join(', ')}`}</Hint> : null}
      {gq.data.apiKey ? (
        <Pressable onPress={() => void choose()} style={{ borderWidth: 1, borderColor: colors.primary, borderRadius: 10, padding: 10, backgroundColor: colors.primarySoft }}>
          <Text variant="bodyStrong" tone="primary">{busy ? 'Opening…' : value.spreadsheetId ? `📗 ${value.sheetTitle || info.data?.title || 'Spreadsheet'} · change` : 'Or pick one of my sheets'}</Text>
        </Pressable>
      ) : (
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <View style={{ flex: 1 }}><Box value={paste || value.spreadsheetId || ''} placeholder="Paste the Google Sheet link" onChangeText={setPaste} /></View>
          <Pressable onPress={() => paste && onChange({ spreadsheetId: paste.trim(), sheet: '' })} style={{ justifyContent: 'center', paddingHorizontal: 10 }}><Text tone="primary" weight="700">Open</Text></Pressable>
        </View>
      )}
      {value.spreadsheetId && /^[a-zA-Z0-9_-]{20,}$/.test(value.spreadsheetId) ? (
        <Pressable onPress={() => void Linking.openURL(`https://docs.google.com/spreadsheets/d/${value.spreadsheetId}/edit`)}><Text variant="micro" tone="primary" weight="700">Open the sheet</Text></Pressable>
      ) : null}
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
