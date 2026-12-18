/**
 * Bot run history: every bot conversation with its status, filters like
 * Pabbly's task history, and a step-by-step panel with errors and re-run.
 */
import * as Clipboard from 'expo-clipboard';
import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { ChevronLeft, Copy, RefreshCw, Search } from 'lucide-react-native';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { RunPanel, runStatusOf, triggerText, useToneColor, when } from '@/components/bots/RunPanel';
import { Button, Screen, Skeleton, Text } from '@/components/ui';
import { useDesktop } from '@/hooks/useDesktop';
import { toast } from '@/lib/toast';
import { botKeys, listBots, listRuns, runKeys, type RunFilters } from '@/services/bots';
import { ChannelSwitcher } from '@/components/channels/ChannelSwitcher';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';

const STATUS_CHIPS: [string, string][] = [
  ['', 'All'],
  ['failed,partial', 'Failed'],
  ['success,handed_over', 'Success'],
  ['waiting,running,retrying', 'In progress'],
  ['no_reply', 'No reply'],
  ['stopped', 'Stopped'],
];
const PERIODS: [string, string, number][] = [['today', 'Today', 0], ['7', '7 days', 7], ['30', '30 days', 30]];

/** A fresh page per channel, so bot and step filters from another number don't carry over. */
export default function BotRuns() {
  const { channelId } = useWhatsAppConfig();
  return <BotRunsPage key={channelId ?? ''} />;
}

function BotRunsPage() {
  const params = useLocalSearchParams<{ bot?: string; step?: string; run?: string; status?: string }>();
  const { channelId } = useWhatsAppConfig();
  const { colors } = useTheme();
  const tone = useToneColor();
  const desktop = useDesktop();
  // Opened from a bot (Studio history button): only that bot's conversations.
  const locked = params.bot ?? '';
  const [botPick, setBot] = useState('');
  const bot = locked || botPick;
  const [step, setStep] = useState(params.step ?? '');
  const [status, setStatus] = useState(params.status ?? '');
  const [period, setPeriod] = useState('30');
  const [kind, setKind] = useState<'' | 'normal' | 'rerun'>('');
  const [text, setText] = useState('');
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(50);
  const [open, setOpen] = useState<string | null>(params.run ?? null);

  const [now] = useState(() => Date.now());
  const p = PERIODS.find((x) => x[0] === period)!;
  const from = p[2] === 0 ? new Date(new Date(now).setHours(0, 0, 0, 0)).getTime() : now - p[2] * 86400000;
  const digitsOnly = /^\+?[\d\s-]{6,}$/.test(q.trim());
  const filters: RunFilters = { bot: bot || undefined, step: step || undefined, status: status || undefined, from, kind: kind || undefined, ...(digitsOnly ? { n: q.replace(/\D/g, '') } : { q: q.trim() || undefined }), limit };
  const bots = useQuery({ queryKey: botKeys.list(channelId), queryFn: () => listBots(channelId!), enabled: !!channelId });
  const runs = useQuery({ queryKey: runKeys.list(channelId, filters), queryFn: () => listRuns(channelId!, filters), enabled: !!channelId, refetchInterval: 15000 });
  const stats = runs.data?.stats;
  const lockedName = locked ? bots.data?.rows.find((b) => b.id === locked)?.name ?? 'this bot' : '';

  const list = (
    <View style={{ gap: 14 }}>
      {locked ? null : <ChannelSwitcher />}
      <View style={styles.tiles}>
        <Tile n={stats?.runs} label="Conversations" color={colors.primary} />
        <Tile n={stats?.success} label="Finished well" color={colors.success} />
        <Tile n={stats?.failed} label="Failed or partial" color={colors.danger} />
        <Tile n={stats?.waiting} label="In progress" color={colors.warning} />
        <Tile n={stats?.sent} label="Messages sent" color={colors.text} />
      </View>

      <View style={[styles.filters, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={[styles.search, { borderColor: colors.border, backgroundColor: colors.surfaceAlt }]}>
          <Search size={15} color={colors.textMuted} />
          <TextInput
            value={text}
            onChangeText={setText}
            onSubmitEditing={() => setQ(text)}
            onBlur={() => setQ(text)}
            placeholder="Search a number, a run ID, or any text in the data (e.g. an email)"
            placeholderTextColor={colors.textFaint}
            style={{ flex: 1, color: colors.text, paddingVertical: 9, fontSize: 14 }}
          />
        </View>
        <ChipLine label="Status" value={status} options={STATUS_CHIPS} onChange={setStatus} />
        {locked ? null : <ChipLine label="Bot" value={bot} options={[['', 'All bots'], ...(bots.data?.rows ?? []).map((b) => [b.id, b.name] as [string, string])]} onChange={(v) => { setBot(v); setStep(''); }} />}
        <ChipLine label="When" value={period} options={PERIODS.map(([k, l]) => [k, l] as [string, string])} onChange={setPeriod} />
        <ChipLine label="Type" value={kind} options={[['', 'All'], ['normal', 'Normal'], ['rerun', 'Re-runs']]} onChange={(v) => setKind(v as typeof kind)} />
        {step ? (
          <Pressable onPress={() => setStep('')}>
            <Text variant="micro" tone="primary" weight="600">Only conversations that reached one step · show all ✕</Text>
          </Pressable>
        ) : null}
      </View>

      <View style={[styles.table, { backgroundColor: colors.surface, borderColor: colors.border }]}>
        <View style={[styles.tr, styles.th, { borderBottomColor: colors.border }]}>
          <Text variant="micro" weight="700" tone="muted" style={styles.cStatus}>Status and date</Text>
          {desktop ? <Text variant="micro" weight="700" tone="muted" style={styles.cBot}>Bot</Text> : null}
          <Text variant="micro" weight="700" tone="muted" style={styles.cContact}>Contact</Text>
          {desktop ? <Text variant="micro" weight="700" tone="muted" style={styles.cWhat}>What happened</Text> : null}
          {desktop ? <Text variant="micro" weight="700" tone="muted" style={styles.cId}>Run ID</Text> : null}
        </View>
        {(runs.data?.rows ?? []).map((r) => {
          const st = runStatusOf(r);
          return (
            <Pressable key={r.id} onPress={() => setOpen(r.id)} style={[styles.tr, { borderBottomColor: colors.border, backgroundColor: open === r.id ? colors.primarySoft : 'transparent' }]}>
              <View style={styles.cStatus}>
                <View style={[styles.pill, { backgroundColor: tone(st.tone) + '22' }]}>
                  <Text variant="micro" weight="700" style={{ color: tone(st.tone) }}>{st.label}</Text>
                </View>
                <Text variant="micro" tone="muted">{when(r.at)}</Text>
              </View>
              {desktop ? (
                <View style={styles.cBot}>
                  <Text variant="caption" weight="600" numberOfLines={1}>{r.botName}</Text>
                  <Text variant="micro" tone="muted" numberOfLines={1}>
                    {r.rerunOf ? '↻ ' : ''}{triggerText(r.trigger)}
                  </Text>
                </View>
              ) : null}
              <View style={styles.cContact}>
                <Text variant="caption" weight="600" numberOfLines={1}>{r.name || `+${r.n}`}</Text>
                <Text variant="micro" tone="muted">+{r.n}</Text>
              </View>
              {desktop ? (
                <View style={styles.cWhat}>
                  <Text variant="micro" numberOfLines={2} tone={r.error || r.late ? 'danger' : 'default'}>
                    {r.error ?? (r.late ? 'Sent, but WhatsApp could not deliver a message' : r.retry ? `Retry ${r.retry.attempt}/${r.retry.of} at ${when(r.retry.at)}` : r.lastStep ? `${r.steps} step${r.steps === 1 ? '' : 's'} · last: ${r.lastStep}` : `${r.steps} step${r.steps === 1 ? '' : 's'}`)}
                  </Text>
                  <Text variant="micro" tone="faint">{r.sent} sent{r.noReport ? ` · ${r.noReport} not confirmed by WhatsApp` : ''}{r.reruns ? ` · re-run ${r.reruns}×` : ''}</Text>
                </View>
              ) : null}
              {desktop ? (
                <Pressable style={styles.cId} onPress={() => { void Clipboard.setStringAsync(r.id); toast('Run ID copied'); }}>
                  <Text variant="micro" tone="primary" numberOfLines={1}>{r.id}</Text>
                  <Copy size={11} color={colors.primary} />
                </Pressable>
              ) : null}
            </Pressable>
          );
        })}
        {runs.isLoading
          ? [0, 1, 2, 3].map((k) => (
              <View key={k} style={[styles.tr, { borderBottomColor: colors.border }]}>
                <View style={styles.cStatus}><Skeleton h={18} w={70} r={9} /><Skeleton h={10} w={90} /></View>
                <View style={styles.cContact}><Skeleton h={14} w="70%" /><Skeleton h={10} w="50%" /></View>
                {desktop ? <View style={styles.cWhat}><Skeleton h={12} w="80%" /></View> : null}
              </View>
            ))
          : null}
        {runs.data && !runs.data.rows.length ? (
          <View style={{ padding: 20, gap: 10, alignItems: 'flex-start' }}>
            <Text tone="muted">{q || status || botPick || kind || step ? 'No conversations match these filters.' : 'No conversations yet. When a bot answers someone, the conversation shows up here.'}</Text>
            {q || status || botPick || kind || step ? <Button size="sm" variant="secondary" title="Clear filters" onPress={() => { setText(''); setQ(''); setStatus(''); if (!locked) setBot(''); setKind(''); setStep(''); }} /> : null}
          </View>
        ) : null}
        {runs.error ? (
          <View style={{ padding: 16, gap: 10, alignItems: 'flex-start' }}>
            <Text tone="danger">Could not load the run history. {(runs.error as Error).message}</Text>
            <Button size="sm" variant="secondary" title="Try again" onPress={() => void runs.refetch()} />
          </View>
        ) : null}
        {runs.data && runs.data.total > runs.data.rows.length ? (
          <Pressable onPress={() => setLimit((l) => Math.min(200, l + 50))} style={{ padding: 12, alignItems: 'center' }}>
            <Text variant="caption" tone="primary" weight="700">Show more ({runs.data.total - runs.data.rows.length} more)</Text>
          </Pressable>
        ) : null}
      </View>
      <Text variant="micro" tone="faint">Kept for 30 days. Every bot conversation is one row; open it to see each step, what went in and out, and why a step failed.</Text>
    </View>
  );

  return (
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: colors.background }}>
      <View style={{ flex: 1 }}>
        <Screen
          title={locked ? `Run history · ${lockedName}` : 'Bot run history'}
          subtitle={locked ? 'Every conversation of this bot, step by step' : 'Every bot conversation, step by step'}
          hero
          back={false}
          scroll
          maxWidth={1200}
          onRefresh={() => runs.refetch()}
          right={
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <HeroBtn icon={<ChevronLeft size={15} color={colors.primary} />} label={locked ? 'Back to the bot' : 'Bots'} onPress={() => router.push(locked ? `/(app)/bots/${locked}` : '/(app)/bots')} />
              {locked ? <HeroBtn icon={<Search size={14} color={colors.primary} />} label="All bots" onPress={() => router.replace('/(app)/bots/runs')} /> : null}
              <HeroBtn icon={<RefreshCw size={14} color={colors.primary} />} label="Refresh" onPress={() => void runs.refetch()} />
            </View>
          }
        >
          {list}
        </Screen>
      </View>
      {open && channelId ? (
        desktop ? (
          <View style={[styles.drawer, { borderLeftColor: colors.border }]}>
            <RunPanel key={open} channelId={channelId} runId={open} onClose={() => setOpen(null)} onOpenRun={setOpen} />
          </View>
        ) : (
          <Modal visible animationType="slide" onRequestClose={() => setOpen(null)}>
            <RunPanel key={open} channelId={channelId} runId={open} onClose={() => setOpen(null)} onOpenRun={setOpen} />
          </Modal>
        )
      ) : null}
    </View>
  );
}

function Tile({ n, label, color }: { n?: number; label: string; color: string }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.tile, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Text variant="h1" style={{ color, fontVariant: ['tabular-nums'] }}>{n ?? '–'}</Text>
      <Text variant="micro" tone="muted">{label}</Text>
    </View>
  );
}
function ChipLine({ label, value, options, onChange }: { label: string; value: string; options: [string, string][]; onChange: (v: string) => void }) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
      <Text variant="micro" weight="700" tone="muted" style={{ width: 52 }}>{label}</Text>
      {options.map(([v, l]) => (
        <Pressable key={v || 'all'} onPress={() => onChange(v)} style={[styles.chip, { borderColor: value === v ? colors.primary : colors.border, backgroundColor: value === v ? colors.primary : colors.surface }]}>
          <Text variant="micro" weight="600" style={{ color: value === v ? colors.onPrimary : colors.text }} numberOfLines={1}>{l}</Text>
        </Pressable>
      ))}
    </View>
  );
}
function HeroBtn({ icon, label, onPress }: { icon: React.ReactNode; label: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} style={[styles.heroBtn, { backgroundColor: colors.primarySoft }]}>
      {icon}
      <Text variant="caption" weight="700" tone="primary">{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { flexGrow: 1, flexBasis: 150, borderWidth: 1, borderRadius: 14, padding: 14, gap: 2 },
  filters: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 10 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 10, paddingHorizontal: 10 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4, maxWidth: 220 },
  table: { borderWidth: 1, borderRadius: 14, overflow: 'hidden' },
  tr: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth },
  th: { paddingVertical: 8 },
  cStatus: { width: 150, gap: 4 },
  cBot: { flex: 1.2, gap: 2 },
  cContact: { flex: 1, gap: 2 },
  cWhat: { flex: 1.6, gap: 2 },
  cId: { width: 150, flexDirection: 'row', alignItems: 'center', gap: 4 },
  pill: { alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: 8, paddingVertical: 2 },
  drawer: { width: 580, borderLeftWidth: StyleSheet.hairlineWidth },
  heroBtn: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 10, paddingHorizontal: 12, height: 34 },
});
