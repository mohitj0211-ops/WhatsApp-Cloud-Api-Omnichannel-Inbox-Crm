/**
 * Everyone a campaign went to, person by person: their name (from contacts when
 * the report only has the number), where the message got to with the times
 * (sent → delivered → read), what they replied, and why it failed. The status
 * tabs filter the list; search narrows what is loaded; Export saves a CSV of
 * the whole tab. Tapping a person opens their chat.
 */
import { ListSkeleton } from '@/components/ListSkeleton';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { AlertTriangle, CheckCheck, Download, MessageCircleReply, Search, Send, Users, XCircle } from 'lucide-react-native';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Button, Card, Row, Text } from '@/components/ui';
import { showAlert } from '@/lib/dialog';
import { formatPhone, phoneKey } from '@/lib/phone';
import { findLeadByPhone } from '@/services/crm/leads';
import { legacyRecipients, repliesBetween, type Recipient, type RecipientStatus } from '@/services/legacy';
import { readJson, writeJson } from '@/services/storage';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';

export type RecipientTotals = { all: number; sent: number; delivered: number; read: number; replied: number; failed: number };

/**
 * Some numbers can't give the person-by-person list at all, and finding that out
 * takes several seconds. Once a number has said no, that is remembered for a few
 * hours so its reports open straight on the plain note instead of loading bars.
 */
const OFF_FOR = 6 * 3600_000;
const offKey = (channelId: string) => `rcpt.off.${channelId}`;
const listKnownOff = (channelId: string) => Date.now() - (readJson<number>(offKey(channelId)) ?? 0) < OFF_FOR;

const TABS: RecipientStatus[] = ['all', 'sent', 'delivered', 'read', 'replied', 'failed'];
const isHovered = (state: object) => !!(state as { hovered?: boolean }).hovered;
const ms = (s: number | null) => (!s ? null : s > 1e12 ? s : s * 1000);
const clock = (s: number | null) => (s ? new Date(ms(s)!).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');
/** "32 min", "2 h 5 min", "1 day" between two times. */
const gap = (a: number | null, b: number | null) => {
  if (!a || !b) return '';
  const m = Math.max(0, Math.round((ms(b)! - ms(a)!) / 60_000));
  if (m < 1) return '<1 min';
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h} h${m % 60 ? ` ${m % 60} min` : ''}`;
  return `${Math.round(h / 24)} d`;
};

/** WhatsApp's failure reasons in plain words. */
const explain = (err: string, t: (k: string) => string) => {
  const e = err.toLowerCase();
  if (e.includes('130429') || e.includes('rate limit')) return t('rcpt.why.rate');
  if (e.includes('131026') || e.includes('undeliverable')) return t('rcpt.why.undeliverable');
  if (e.includes('131047') || e.includes('re-engagement') || e.includes('24 hours')) return t('rcpt.why.window');
  if (e.includes('131049') || e.includes('ecosystem') || e.includes('healthy')) return t('rcpt.why.limit');
  if (e.includes('131050') || e.includes('stopped')) return t('rcpt.why.optout');
  if (e.includes('132') || e.includes('template')) return t('rcpt.why.template');
  if (e.includes('131056') || e.includes('pair rate')) return t('rcpt.why.pair');
  return '';
};

const statusOf = (r: Recipient): Exclude<RecipientStatus, 'all' | 'replied'> => (r.failed || r.error ? 'failed' : r.read ? 'read' : r.delivered ? 'delivered' : 'sent');

export function CampaignRecipients({
  channelId,
  campaignIds,
  totals,
  from,
  title,
  onReplyCount,
}: {
  channelId: string;
  /** The old-panel campaign(s) that carried it (a big broadcast is split in parts). */
  campaignIds: string[];
  totals: RecipientTotals;
  /** When it went out (ms), to find replies. */
  from: number | null;
  title?: string;
  /** Tells the page how many people were seen replying, so its top "Replied" number matches the tab here. */
  onReplyCount?: (n: number) => void;
}) {
  const { t } = useTranslation();
  const { colors, radius } = useTheme();
  const [tab, setTab] = useState<RecipientStatus>('all');
  const [search, setSearch] = useState('');
  const [exporting, setExporting] = useState(false);
  const [knownOff, setKnownOff] = useState(() => listKnownOff(channelId));

  // Pages run through each campaign in turn.
  const q = useInfiniteQuery({
    queryKey: ['recipients', channelId, campaignIds.join(','), tab],
    queryFn: async ({ pageParam }) => {
      const id = campaignIds[pageParam.idx];
      const r = await legacyRecipients(channelId, id, tab, pageParam.page);
      return { ...r, at: pageParam };
    },
    initialPageParam: { idx: 0, page: 0 },
    getNextPageParam: (last) =>
      last.more ? { idx: last.at.idx, page: last.at.page + 1 } : last.at.idx + 1 < campaignIds.length ? { idx: last.at.idx + 1, page: 0 } : undefined,
    enabled: campaignIds.length > 0 && !knownOff,
    staleTime: 60_000,
    // One try: when the list can't be had, asking again only makes the wait longer.
    retry: false,
  });
  const failed = q.isError && !q.data;
  useEffect(() => {
    if (!failed) return;
    writeJson(offKey(channelId), Date.now());
    setKnownOff(true);
  }, [failed, channelId]);
  /** The person-by-person list can't be shown (now, or remembered from a moment ago). */
  const listOff = knownOff || failed;
  const tryAgain = () => {
    writeJson(offKey(channelId), 0);
    setKnownOff(false);
    void q.refetch();
  };
  const rows = useMemo(() => q.data?.pages.flatMap((p) => p.rows) ?? [], [q.data]);

  // Replies the connector caught (the old panel's own reply count is often 0).
  const replies = useQuery({
    queryKey: ['recipient-replies', channelId, from],
    queryFn: async () => {
      const r = await repliesBetween(channelId, from!, from! + 3 * 86400_000);
      const by = new Map<string, { text: string; t: number; button: boolean }[]>();
      for (const x of r.replies) by.set(phoneKey(x.n), [...(by.get(phoneKey(x.n)) ?? []), { text: x.x, t: x.t, button: x.k === 'button' }]);
      return by;
    },
    enabled: !!from,
    staleTime: 60_000,
  });

  // Names from contacts for rows that only have a number (what is on screen).
  const missing = [...rows.filter((r) => !r.name).map((r) => r.n), ...(tab === 'replied' && replies.data ? [...replies.data.keys()].filter((k) => !rows.some((r) => phoneKey(r.n) === k)) : [])];
  const names = useQuery({
    queryKey: ['recipient-names', channelId, missing.join(',')],
    queryFn: async () => {
      const out = new Map<string, { name: string; id: string } | null>();
      for (let i = 0; i < missing.length; i += 6) {
        await Promise.all(
          missing.slice(i, i + 6).map(async (n) => {
            const l = await findLeadByPhone(n).catch(() => null);
            out.set(n, l ? { name: l.name, id: l.id } : null);
          }),
        );
      }
      return out;
    },
    enabled: missing.length > 0,
    staleTime: 10 * 60_000,
  });

  const replyCount = replies.data ? [...replies.data.keys()].length : 0;
  useEffect(() => {
    onReplyCount?.(replyCount);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [replyCount]);
  const counts: Record<RecipientStatus, number> = { ...totals, replied: Math.max(totals.replied, replyCount) };
  const term = search.trim().toLowerCase();
  const shown = rows.filter((r) => {
    if (!term) return true;
    const nm = (r.name || names.data?.get(r.n)?.name || '').toLowerCase();
    return nm.includes(term) || r.n.includes(term.replace(/\D/g, '') || '§');
  });
  // On the Failed tab: the reasons, grouped.
  const reasons = useMemo(() => {
    if (tab !== 'failed') return [];
    const m = new Map<string, number>();
    for (const r of rows) m.set(r.error || t('rcpt.noReason'), (m.get(r.error || t('rcpt.noReason')) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [rows, tab, t]);

  const exportCsv = async () => {
    if (Platform.OS !== 'web') return;
    setExporting(true);
    try {
      const all: Recipient[] = [];
      for (const id of campaignIds) {
        for (let page = 0; page < 400; page += 1) {
          const r = await legacyRecipients(channelId, id, tab, page);
          all.push(...r.rows);
          if (!r.more) break;
        }
      }
      const head = ['Name', 'WhatsApp number', 'Status', 'Sent', 'Delivered', 'Read', 'Reply', 'Error'];
      const lines = [head, ...all.map((r) => {
        const rep = replies.data?.get(phoneKey(r.n));
        return [r.name || names.data?.get(r.n)?.name || '', r.n, statusOf(r), clock(r.sent), clock(r.delivered), clock(r.read), rep?.map((x) => x.text).join(' | ') || r.reply, r.error];
      })];
      const csv = lines.map((l) => l.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(',')).join('\n');
      const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `${(title || 'campaign').replace(/[^\w.-]+/g, '_').slice(0, 60)}_${tab}.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 2000);
    } catch {
      showAlert(t('rcpt.exportFailed'));
    } finally {
      setExporting(false);
    }
  };

  const tone = (s: RecipientStatus) =>
    s === 'failed' ? colors.danger : s === 'read' ? colors.success : s === 'delivered' ? colors.accent : s === 'replied' ? colors.warning : s === 'sent' ? colors.primary : colors.text;
  const icon = (s: RecipientStatus, c: string) =>
    s === 'failed' ? <XCircle size={15} color={c} /> : s === 'replied' ? <MessageCircleReply size={15} color={c} /> : s === 'all' ? <Users size={15} color={c} /> : s === 'sent' ? <Send size={15} color={c} /> : <CheckCheck size={15} color={c} />;
  const pct = (n: number) => (counts.all ? Math.round((n / counts.all) * 100) : 0);

  return (
    <Card style={{ gap: 12, padding: 0, overflow: 'hidden' }}>
      {/* The totals are the filter: tap one to list those people. */}
      <View style={[styles.tabs, { borderColor: colors.border }]}>
        {TABS.map((s) => {
          const on = tab === s;
          const c = tone(s);
          return (
            <Pressable
              key={s}
              onPress={() => setTab(s)}
              style={(st) => [styles.tab, { borderBottomColor: on ? c : 'transparent', backgroundColor: on ? `${c}12` : isHovered(st) ? colors.surfaceAlt : 'transparent' }]}
            >
              <Row gap={6} style={{ alignItems: 'baseline' }}>
                <Text style={{ fontSize: 18, fontWeight: '900', color: on ? c : colors.text }}>{s === 'all' ? counts.all.toLocaleString() : `${pct(counts[s])}%`}</Text>
                {s !== 'all' ? (
                  <Text variant="caption" tone="muted">
                    {counts[s].toLocaleString()}
                  </Text>
                ) : null}
              </Row>
              <Row gap={5} style={{ alignItems: 'center' }}>
                {icon(s, c)}
                <Text variant="caption" style={{ color: on ? c : colors.textMuted, fontWeight: '700' }}>
                  {t(`rcpt.tab.${s}`)}
                </Text>
              </Row>
            </Pressable>
          );
        })}
      </View>

      <View style={{ paddingHorizontal: 14, gap: 10 }}>
        <Row gap={10} style={{ alignItems: 'center', flexWrap: 'wrap' }}>
          <Row gap={8} style={[styles.search, { backgroundColor: colors.surfaceAlt, borderRadius: radius.md }]}>
            <Search size={15} color={colors.textMuted} />
            <TextInput
              value={search}
              onChangeText={setSearch}
              placeholder={t('rcpt.search')}
              placeholderTextColor={colors.textFaint}
              style={{ flex: 1, color: colors.text, fontFamily: fonts.regular, fontSize: 14, paddingVertical: 7 }}
            />
          </Row>
          {/* Export saves the list that is on screen in full, so it is only offered once that list has loaded. */}
          {Platform.OS === 'web' && campaignIds.length && !listOff && rows.length ? (
            <Button size="sm" variant="secondary" title={t('rcpt.export', { tab: t(`rcpt.tab.${tab}`) })} icon={<Download size={15} color={colors.primaryText} />} loading={exporting} onPress={() => void exportCsv()} />
          ) : null}
        </Row>

        {tab === 'failed' && reasons.length ? (
          <View style={[styles.reasons, { backgroundColor: colors.dangerSoft ?? `${colors.danger}14`, borderRadius: radius.md }]}>
            {reasons.map(([why, n]) => (
              <Row key={why} gap={8} style={{ alignItems: 'flex-start' }}>
                <AlertTriangle size={14} color={colors.danger} style={{ marginTop: 2 }} />
                <View style={{ flex: 1 }}>
                  <Text variant="caption" style={{ fontWeight: '700' }}>
                    {n} × {why}
                  </Text>
                  {explain(why, t) ? (
                    <Text variant="micro" tone="muted">
                      {explain(why, t)}
                    </Text>
                  ) : null}
                </View>
              </Row>
            ))}
          </View>
        ) : null}
        {tab === 'replied' && !totals.replied && replyCount ? (
          <Text variant="caption" tone="muted">
            {t('rcpt.repliedNote', { count: replyCount })}
          </Text>
        ) : null}
      </View>

      {/* The people. */}
      <View>
        {q.isLoading ? <ListSkeleton /> : null}
        {listOff && !(tab === 'replied' && replyCount) ? (
          <View style={[styles.note, { backgroundColor: colors.surfaceAlt, borderRadius: radius.md }]}>
            <Text variant="caption" style={{ fontWeight: '700' }}>
              {t('rcpt.unavailableTitle')}
            </Text>
            <Text variant="caption" tone="muted">
              {t('rcpt.unavailableBody', { tab: t('rcpt.tab.replied') })}
            </Text>
            <Row gap={8} style={{ flexWrap: 'wrap' }}>
              {replyCount ? <Button size="sm" variant="secondary" title={t('rcpt.seeReplies', { count: replyCount })} onPress={() => setTab('replied')} /> : null}
              <Button size="sm" variant="ghost" title={t('common.retry')} onPress={tryAgain} />
            </Row>
          </View>
        ) : null}
        {!q.isLoading && !listOff && !shown.length && !(tab === 'replied' && replyCount) ? (
          <Text variant="caption" tone="muted" style={{ padding: 14 }}>
            {term ? t('rcpt.noMatch') : t('rcpt.none')}
          </Text>
        ) : null}
        {(tab === 'replied' && (!totals.replied || listOff) ? repliedRows(replies.data, rows) : shown).map((r, i) => {
          const who = names.data?.get(r.n);
          const name = r.name || who?.name || '';
          const st = statusOf(r);
          const rep = replies.data?.get(phoneKey(r.n));
          return (
            <Pressable
              key={`${r.n}-${i}`}
              onPress={() => (who ? router.push({ pathname: '/(app)/chat/[id]', params: { id: who.id } }) : undefined)}
              style={(s) => [styles.row, { borderColor: colors.border, backgroundColor: isHovered(s) ? colors.surfaceAlt : 'transparent' }]}
            >
              <View style={{ flex: 1, minWidth: 160, gap: 1 }}>
                <Text variant="bodyStrong" numberOfLines={1}>
                  {name || formatPhone(r.n)}
                </Text>
                {name ? (
                  <Text variant="micro" tone="muted">
                    {formatPhone(r.n)}
                  </Text>
                ) : null}
              </View>
              <View style={[styles.pill, { backgroundColor: `${tone(st)}1A` }]}>
                <Text style={{ fontSize: 11, fontWeight: '800', color: tone(st) }}>{t(`rcpt.st.${st}`)}</Text>
              </View>
              <View style={{ flex: 2, minWidth: 220, gap: 2 }}>
                {st === 'failed' ? (
                  <Text variant="caption" style={{ color: colors.danger }} numberOfLines={2}>
                    {r.error || t('rcpt.noReason')}
                  </Text>
                ) : (
                  <Text variant="caption" tone="muted" numberOfLines={1}>
                    {[
                      r.sent ? `${t('rcpt.st.sent')} ${clock(r.sent)}` : '',
                      r.delivered ? `${t('rcpt.st.delivered')} +${gap(r.sent, r.delivered)}` : '',
                      r.read ? `${t('rcpt.st.read')} +${gap(r.sent, r.read)}` : '',
                    ]
                      .filter(Boolean)
                      .join('  →  ')}
                  </Text>
                )}
                {rep?.length || r.reply ? (
                  <Row gap={5} style={{ alignItems: 'center' }}>
                    <MessageCircleReply size={12} color={colors.warning} />
                    <Text variant="caption" numberOfLines={1} style={{ flex: 1, fontWeight: '600' }}>
                      {rep?.map((x) => x.text).join('  ·  ') || r.reply}
                    </Text>
                  </Row>
                ) : null}
              </View>
            </Pressable>
          );
        })}
        {q.hasNextPage && !(tab === 'replied' && !totals.replied) ? (
          <View style={{ padding: 12 }}>
            <Button variant="secondary" size="sm" title={t('rcpt.more')} loading={q.isFetchingNextPage} onPress={() => void q.fetchNextPage()} />
          </View>
        ) : null}
      </View>
    </Card>
  );
}

/** When the report itself counts no replies, the people the connector saw reply, as rows. */
const repliedRows = (by: Map<string, { text: string; t: number; button: boolean }[]> | undefined, loaded: Recipient[]): Recipient[] => {
  if (!by) return [];
  return [...by.entries()].map(([k, list]) => {
    const hit = loaded.find((r) => phoneKey(r.n) === k);
    return hit ?? { n: k, name: '', sent: null, delivered: null, read: null, failed: null, error: '', reply: list.map((x) => x.text).join(' · '), replied: Math.floor(list[0].t / 1000) };
  });
};

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', flexWrap: 'wrap', borderBottomWidth: 1 },
  tab: { flexGrow: 1, flexBasis: 110, paddingHorizontal: 14, paddingVertical: 12, gap: 4, borderBottomWidth: 3 },
  search: { flex: 1, minWidth: 200, alignItems: 'center', paddingHorizontal: 12 },
  reasons: { padding: 12, gap: 8 },
  note: { margin: 14, padding: 12, gap: 6, alignItems: 'flex-start' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, flexWrap: 'wrap', paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth },
  pill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999, minWidth: 74, alignItems: 'center' },
});
