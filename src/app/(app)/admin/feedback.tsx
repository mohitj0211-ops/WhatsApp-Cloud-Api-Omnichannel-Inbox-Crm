/**
 * Product feedback (WA Starbuz admins only): what businesses asked the bot builder or their
 * AI agents for that we couldn't do, and what failed while doing it. Collected automatically,
 * grouped, most frequent first, so the next versions fix what matters most.
 */
import * as Clipboard from 'expo-clipboard';
import { useQueryClient } from '@tanstack/react-query';
import { Copy } from 'lucide-react-native';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { Button, EmptyState, Screen, Text } from '@/components/ui';
import { showAlert } from '@/lib/dialog';
import { fromNow } from '@/lib/time';
import { toast } from '@/lib/toast';
import { setFeedbackStatus, useFeedbackList, type FeedbackEntry, type FeedbackStatus } from '@/services/productFeedback';
import { useTheme } from '@/theme/ThemeProvider';

const AREAS: [string, string][] = [
  ['', 'Everything'],
  ['bot_generate', 'Bot from a description'],
  ['bot_change', 'Bot changed by prompt'],
  ['bot_run', 'Bots running'],
  ['agent_chat', 'AI agent chats'],
  ['agent_setup', 'AI agent setup'],
  ['agent_exam', 'AI agent exam'],
  ['app_error', 'App problems'],
];
const AREA_LABEL = Object.fromEntries(AREAS);
const KINDS: [string, string][] = [
  ['', 'All kinds'],
  ['cannot_do', "Can't do yet"],
  ['unanswered', 'No answer'],
  ['failed', 'Failed'],
  ['error', 'Error'],
];
const KIND_LABEL = Object.fromEntries(KINDS);
const STATUSES: [FeedbackStatus | '', string][] = [
  ['', 'Any status'],
  ['new', 'New'],
  ['planned', 'Planned'],
  ['fixed', 'Fixed'],
  ['ignore', 'Ignored'],
];
const DAYS: [number, string][] = [
  [7, 'Last 7 days'],
  [30, 'Last 30 days'],
  [0, 'All time'],
];

export default function ProductFeedbackPage() {
  const { colors, radius } = useTheme();
  const qc = useQueryClient();
  const [area, setArea] = useState('');
  const [kind, setKind] = useState('');
  const [status, setStatus] = useState<FeedbackStatus | ''>('new');
  const [days, setDays] = useState(30);
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const q = useFeedbackList({ area, kind, status, days });

  const change = async (id: string, s: FeedbackStatus) => {
    setBusy(true);
    try {
      await setFeedbackStatus(id, s);
      await qc.invalidateQueries({ queryKey: ['product-feedback'] });
      toast(`Marked ${STATUSES.find((x) => x[0] === s)?.[1].toLowerCase() ?? s}`);
    } catch (e) {
      showAlert('Could not update', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  if (q.data === null)
    return (
      <Screen title="Product feedback" back scroll>
        <EmptyState title="Only for WA Starbuz admins" body="This page shows what businesses asked for that WA Starbuz can't do yet." />
      </Screen>
    );

  const list = q.data?.entries ?? [];
  return (
    <Screen title="Product feedback" subtitle="What businesses asked bots and AI agents for that we can't do yet, and what failed. Most frequent first." hero back scroll maxWidth={1100}>
      <View style={{ gap: 12, marginTop: 8 }}>
        <View style={styles.filters}>
          {AREAS.map(([k, label]) => (
            <Chip key={k || 'all'} label={label} on={area === k} onPress={() => setArea(k)} />
          ))}
        </View>
        <View style={styles.filters}>
          {KINDS.map(([k, label]) => (
            <Chip key={k || 'all'} label={label} on={kind === k} onPress={() => setKind(k)} />
          ))}
          <View style={{ width: 12 }} />
          {STATUSES.map(([k, label]) => (
            <Chip key={k || 'any'} label={label} on={status === k} onPress={() => setStatus(k)} />
          ))}
          <View style={{ width: 12 }} />
          {DAYS.map(([k, label]) => (
            <Chip key={k} label={label} on={days === k} onPress={() => setDays(k)} />
          ))}
        </View>

        {q.isLoading ? (
          <ActivityIndicator color={colors.primary} style={{ marginTop: 40 }} />
        ) : q.isError ? (
          <EmptyState title="Couldn't load product feedback" body={(q.error as Error).message} />
        ) : !list.length ? (
          <EmptyState title="Nothing here" body="Nothing matches these filters. New items show up here by themselves." />
        ) : (
          <View style={{ gap: 8 }}>
            <Text variant="caption" tone="muted">
              {q.data?.total ?? list.length} item{(q.data?.total ?? list.length) === 1 ? '' : 's'}
            </Text>
            {list.map((e) => (
              <Row key={e.id} e={e} open={open === e.id} onToggle={() => setOpen(open === e.id ? null : e.id)} onStatus={(s) => void change(e.id, s)} busy={busy} radius={radius.md} />
            ))}
          </View>
        )}
      </View>
    </Screen>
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

function Row({ e, open, onToggle, onStatus, busy, radius }: { e: FeedbackEntry; open: boolean; onToggle: () => void; onStatus: (s: FeedbackStatus) => void; busy: boolean; radius: number }) {
  const { colors } = useTheme();
  const tone = e.kind === 'cannot_do' ? colors.primary : e.kind === 'unanswered' ? colors.warning : colors.danger;
  const copy = async () => {
    await Clipboard.setStringAsync(
      [
        `${AREA_LABEL[e.area] ?? e.area} · ${KIND_LABEL[e.kind] ?? e.kind}`,
        e.title,
        `Seen ${e.count}× by ${e.businesses} business${e.businesses === 1 ? '' : 'es'} · last ${new Date(e.lastAt).toLocaleString()}`,
        e.asks?.length ? `They asked:\n- ${e.asks.join('\n- ')}` : '',
        e.detail && `Details: ${e.detail}`,
      ]
        .filter(Boolean)
        .join('\n'),
    );
    toast('Copied');
  };
  return (
    <View style={[styles.row, { borderRadius: radius, backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Pressable onPress={onToggle} style={styles.rowHead}>
        <View style={[styles.count, { backgroundColor: `${tone}1A` }]}>
          <Text weight="700" style={{ color: tone }}>{e.count}×</Text>
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text weight="600" numberOfLines={open ? undefined : 2}>{e.title}</Text>
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {AREA_LABEL[e.area] ?? e.area} · {KIND_LABEL[e.kind] ?? e.kind} · last {fromNow(e.lastAt)} · {e.businesses} business{e.businesses === 1 ? '' : 'es'}
            {e.reopenedAt && e.status === 'new' ? ' · came back after a fix' : ''}
          </Text>
          {e.ask && !open ? (
            <Text variant="caption" numberOfLines={1}>
              “{e.ask}”
            </Text>
          ) : null}
        </View>
        <View style={[styles.pill, { borderColor: colors.border }]}>
          <Text variant="micro" weight="700">{STATUSES.find((x) => x[0] === e.status)?.[1] ?? e.status}</Text>
        </View>
      </Pressable>
      {open ? (
        <View style={{ gap: 8, paddingTop: 10, marginTop: 10, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border }}>
          {e.asks?.length ? (
            <View style={{ gap: 4 }}>
              <Text variant="caption" tone="muted">What they asked</Text>
              {e.asks.map((a, i) => (
                <Text key={i} variant="caption" selectable>
                  “{a}”
                </Text>
              ))}
            </View>
          ) : null}
          {e.detail ? (
            <View style={{ gap: 4 }}>
              <Text variant="caption" tone="muted">Details</Text>
              <Text variant="caption" selectable>{e.detail}</Text>
            </View>
          ) : null}
          <Text variant="caption" tone="muted">
            First seen {new Date(e.at).toLocaleString()}
            {e.statusBy ? ` · status set by ${e.statusBy}` : ''}
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 4 }}>
            {STATUSES.filter(([k]) => k && k !== e.status).map(([k, label]) => (
              <Button key={k} size="sm" variant={k === 'planned' || k === 'fixed' ? 'primary' : 'secondary'} title={`Mark ${label.toLowerCase()}`} disabled={busy} onPress={() => onStatus(k as FeedbackStatus)} />
            ))}
            <Button size="sm" variant="secondary" title="Copy" onPress={() => void copy()} icon={<Copy size={14} color={colors.text} />} />
          </View>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  chip: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, borderWidth: 1 },
  row: { padding: 12, borderWidth: StyleSheet.hairlineWidth },
  rowHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  count: { minWidth: 44, height: 32, paddingHorizontal: 6, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  pill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, borderWidth: 1 },
});
