/**
 * Errors (WA Starbuz admins only): what went wrong for users on the website, the Android app
 * and our connector server, grouped, with who it happened to and when. Mark fixed to clear;
 * an error that comes back shows again. New ones are also emailed every hour.
 */
import * as Clipboard from 'expo-clipboard';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Check, Copy, Globe, Server, Smartphone } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { Button, EmptyState, Screen, Text } from '@/components/ui';
import { showAlert } from '@/lib/dialog';
import { fromNow } from '@/lib/time';
import { toast } from '@/lib/toast';
import { resolveErrors, useErrorLog, type ErrorEntry } from '@/services/errorsAdmin';
import { useTheme } from '@/theme/ThemeProvider';

const SOURCES: [string, string][] = [
  ['', 'All'],
  ['web', 'Website'],
  ['android', 'Android app'],
  ['connector', 'Server'],
];
const SOURCE_LABEL: Record<string, string> = { web: 'Website', android: 'Android app', ios: 'iPhone app', connector: 'Server' };

export default function ErrorsPage() {
  const { colors, radius } = useTheme();
  const qc = useQueryClient();
  const log = useErrorLog();
  const [source, setSource] = useState('');
  const [showFixed, setShowFixed] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const entries = useMemo(() => log.data?.entries ?? [], [log.data]);
  const list = useMemo(() => entries.filter((e) => (!source || e.source === source) && e.resolved === showFixed), [entries, source, showFixed]);
  const openCount = entries.filter((e) => !e.resolved).length;
  // "Now" is when the log was read (refreshed every minute), so rendering stays pure.
  const now = log.dataUpdatedAt;
  const today = entries.filter((e) => !e.resolved && e.last > now - 86400_000).length;

  const resolve = async (ids: string[] | 'all') => {
    setBusy(true);
    try {
      await resolveErrors(ids);
      await qc.invalidateQueries({ queryKey: ['error-log'] });
      toast(ids === 'all' ? 'All marked fixed' : 'Marked fixed');
    } catch (e) {
      showAlert('Could not update', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (log.data === null)
    return (
      <Screen title="Errors" back scroll>
        <EmptyState title="Only for WA Starbuz admins" body="This page shows technical problems from the website, the app and the server." />
      </Screen>
    );

  return (
    <Screen title="Errors" subtitle="Problems on the website, the Android app and our server" hero back scroll maxWidth={1100}>
      <View style={{ gap: 14, marginTop: 8 }}>
        <View style={styles.tiles}>
          <Tile label="Open" value={openCount} tone={openCount ? colors.danger : colors.success} />
          <Tile label="Seen in 24 h" value={today} tone={colors.warning} />
          <Tile label="Email summary" value={log.data?.emailOn ? 'Hourly' : 'Off'} tone={log.data?.emailOn ? colors.success : colors.textMuted} />
          <Tile label="Daily backup" value={log.data?.backupOn ? 'On' : 'Off'} tone={log.data?.backupOn ? colors.success : colors.textMuted} />
        </View>

        <View style={styles.filters}>
          {SOURCES.map(([k, label]) => (
            <Chip key={k} label={label} on={source === k} onPress={() => setSource(k)} />
          ))}
          <View style={{ flex: 1 }} />
          <Chip label={showFixed ? 'Showing fixed' : 'Show fixed'} on={showFixed} onPress={() => setShowFixed((v) => !v)} />
          {!showFixed && list.length > 1 ? <Button size="sm" variant="secondary" title="Mark all fixed" disabled={busy} onPress={() => void resolve('all')} /> : null}
        </View>

        {log.isLoading ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 40 }} />
        ) : log.isError ? (
          <EmptyState title="Couldn't load the errors" body={(log.error as Error).message} />
        ) : !list.length ? (
          <EmptyState title={showFixed ? 'Nothing marked fixed yet' : 'No open errors'} body={showFixed ? 'Fixed errors stay here for 30 days.' : 'Everything is running smoothly.'} />
        ) : (
          <View style={{ gap: 8 }}>
            {list.map((e) => (
              <Row key={e.id} e={e} now={now} open={open === e.id} onToggle={() => setOpen(open === e.id ? null : e.id)} onResolve={() => void resolve([e.id])} busy={busy} radius={radius.md} />
            ))}
          </View>
        )}
      </View>
    </Screen>
  );
}

function Tile({ label, value, tone }: { label: string; value: number | string; tone: string }) {
  const { colors, radius } = useTheme();
  return (
    <View style={[styles.tile, { borderRadius: radius.md, backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Text variant="caption" tone="muted">{label}</Text>
      <Text style={{ fontSize: 22, fontWeight: '800', color: tone }}>{value}</Text>
    </View>
  );
}

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} style={[styles.chip, { borderColor: on ? colors.primary : colors.border, backgroundColor: on ? colors.primarySoft : colors.surface }]}>
      <Text variant="caption" weight="600" style={{ color: on ? colors.primary : colors.text }}>{label}</Text>
    </Pressable>
  );
}

function Row({ e, now, open, onToggle, onResolve, busy, radius }: { e: ErrorEntry; now: number; open: boolean; onToggle: () => void; onResolve: () => void; busy: boolean; radius: number }) {
  const { colors } = useTheme();
  const Icon = e.source === 'connector' ? Server : e.source === 'web' ? Globe : Smartphone;
  const fresh = e.last > now - 3600_000;
  const copy = async () => {
    await Clipboard.setStringAsync(
      [
        `${SOURCE_LABEL[e.source] ?? e.source} · ${e.kind}`,
        e.message,
        e.where && `Where: ${e.where}`,
        e.page && `Screen: ${e.page}`,
        `Seen ${e.count}× · first ${new Date(e.first).toLocaleString()} · last ${new Date(e.last).toLocaleString()}`,
        e.users.length ? `Users: ${e.users.join(', ')}` : '',
        e.version && `Version: ${e.version}`,
        e.device && `Device: ${e.device}`,
        e.stack,
      ]
        .filter(Boolean)
        .join('\n'),
    );
    toast('Copied');
  };
  return (
    <View style={[styles.row, { borderRadius: radius, backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Pressable onPress={onToggle} style={styles.rowHead}>
        <View style={[styles.icon, { backgroundColor: e.resolved ? colors.surfaceAlt : `${colors.danger}1A` }]}>
          {e.resolved ? <Check size={16} color={colors.success} /> : <Icon size={16} color={colors.danger} />}
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text weight="600" numberOfLines={open ? undefined : 2}>{e.message}</Text>
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {SOURCE_LABEL[e.source] ?? e.source} · {e.count}× · last {fromNow(e.last)}
            {e.users.length ? ` · ${e.users.length === 1 ? e.users[0] : `${e.users.length} users`}` : ''}
            {e.reopened && !e.resolved ? ' · came back' : ''}
          </Text>
        </View>
        {fresh && !e.resolved ? (
          <View style={[styles.pill, { backgroundColor: `${colors.danger}1A` }]}>
            <AlertTriangle size={11} color={colors.danger} />
            <Text variant="micro" weight="700" style={{ color: colors.danger }}>Last hour</Text>
          </View>
        ) : null}
      </Pressable>
      {open ? (
        <View style={{ gap: 6, paddingTop: 10, marginTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }}>
          <Detail k="Where" v={e.where} />
          <Detail k="Screen" v={e.page} />
          <Detail k="Kind" v={`${e.kind}${e.status ? ` · HTTP ${e.status}` : ''}`} />
          <Detail k="First seen" v={new Date(e.first).toLocaleString()} />
          <Detail k="Users" v={e.users.join(', ')} />
          <Detail k="Version" v={e.version} />
          <Detail k="Device" v={e.device} />
          {e.resolved ? <Detail k="Marked fixed" v={`${e.resolvedAt ? new Date(e.resolvedAt).toLocaleString() : ''}${e.resolvedBy ? ` by ${e.resolvedBy}` : ''}`} /> : null}
          {e.stack ? (
            <Text selectable style={{ fontSize: 11, color: colors.textMuted, fontFamily: 'monospace', backgroundColor: colors.surfaceAlt, padding: 8, borderRadius: 6 }} numberOfLines={14}>
              {e.stack}
            </Text>
          ) : null}
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 4 }}>
            {!e.resolved ? <Button size="sm" title="Mark fixed" disabled={busy} onPress={onResolve} /> : null}
            <Button size="sm" variant="secondary" title="Copy details" onPress={() => void copy()} icon={<Copy size={14} color={colors.text} />} />
          </View>
        </View>
      ) : null}
    </View>
  );
}

function Detail({ k, v }: { k: string; v?: string }) {
  if (!v) return null;
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      <Text variant="caption" tone="muted" style={{ width: 92 }}>{k}</Text>
      <Text variant="caption" selectable style={{ flex: 1 }}>{v}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { flexGrow: 1, flexBasis: 140, padding: 12, borderWidth: StyleSheet.hairlineWidth, gap: 2 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  row: { padding: 12, borderWidth: StyleSheet.hairlineWidth },
  rowHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  icon: { width: 32, height: 32, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
});
