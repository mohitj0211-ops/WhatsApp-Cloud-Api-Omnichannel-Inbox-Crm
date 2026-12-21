/**
 * Every campaign in one list, laid out like the old panel's campaign table:
 * quick actions first, then name, type, status, receivers and the four times
 * (created, scheduled for, processed, completed). Drafts, broadcasts sent from
 * here and campaigns sent earlier from the old panel all sit in it, newest first.
 * On phones each row becomes a compact card with the same facts and actions.
 */
import { BarChart3, CalendarClock, Copy, Download, FilePen, Pencil, Rows3, Rows4, Send, Trash2, X, Zap } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { router } from 'expo-router';
import { useStateColor } from '@/components/campaigns/shared';
import { Row, Text } from '@/components/ui';
import { useDesktop } from '@/hooks/useDesktop';
import type { LegacyCampaign } from '@/services/legacy';
import type { CampaignState } from '@/services/crm/campaigns';
import { readJson, writeJson } from '@/services/storage';
import { useTheme } from '@/theme/ThemeProvider';

export type TableRow = {
  key: string;
  kind: 'draft' | 'broadcast' | 'old' | 'crm';
  name: string;
  template?: string;
  type: 'immediate' | 'schedule' | 'draft';
  status: CampaignState;
  receivers: number | null;
  messages: number;
  createdAt: number | null;
  scheduledAt: number | null;
  processedAt: number | null;
  completedAt: number | null;
  /** Opens the row's page (report, Send screen, or the wizard for a draft). */
  open?: () => void;
  /** Old-panel rows: shown in a sheet with their report. */
  old?: LegacyCampaign;
  /** Ready broadcasts: sends it (asks first). */
  send?: () => void;
  /** Ready broadcasts: opens it in the wizard to change before sending. */
  edit?: () => void;
  duplicate?: () => void;
  /** Deletes the campaign (asks first). */
  del?: () => void;
  remove?: () => void;
  download?: () => void;
  /** "All channels" view: the WhatsApp number the campaign is on. */
  channel?: { name: string; color: string };
};

const ms = (x: number | null | undefined) => (!x ? null : x > 1e12 ? x : x * 1000);
const day = (x: number | null) => (x ? new Date(x).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const time = (x: number | null) => (x ? new Date(x).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '');
const isHovered = (state: object) => !!(state as { hovered?: boolean }).hovered;

export function CampaignTable({ rows, channelId }: { rows: TableRow[]; channelId: string }) {
  const desktop = useDesktop();
  // Earlier campaigns open their full report page, like any other.
  const openRow = (r: TableRow) => (r.open ? r.open() : r.old ? router.push({ pathname: '/(app)/campaigns/old/[cid]', params: { cid: r.old.id } }) : undefined);
  void channelId;
  return desktop ? <Table rows={rows} onOpen={openRow} /> : <Cards rows={rows} onOpen={openRow} />;
}

type Density = 'compact' | 'comfortable';
const DENSITY_KEY = 'ctable.density';

/** Column widths per density; the name column takes what is left. */
const colsFor = (d: Density) =>
  [
    { key: 'actions', w: d === 'compact' ? 156 : 176 },
    { key: 'name', flex: 1, min: 200 },
    { key: 'type', w: d === 'compact' ? 96 : 110 },
    { key: 'status', w: d === 'compact' ? 118 : 130 },
    { key: 'receivers', w: d === 'compact' ? 92 : 104, right: true },
    { key: 'created', w: d === 'compact' ? 104 : 118 },
    { key: 'scheduled', w: d === 'compact' ? 104 : 118 },
    { key: 'processed', w: d === 'compact' ? 104 : 118 },
    { key: 'completed', w: d === 'compact' ? 104 : 118 },
  ] as { key: string; w?: number; flex?: number; min?: number; right?: boolean }[];

/** "10 Dec, 19:34" (the year only when it isn't this year). */
const stamp = (x: number | null) => {
  if (!x) return '';
  const d = new Date(x);
  const sameYear = d.getFullYear() === new Date().getFullYear();
  return `${d.toLocaleDateString([], { day: 'numeric', month: 'short', ...(sameYear ? {} : { year: '2-digit' }) })}, ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
};

const WAITING: CampaignState[] = ['draft', 'ready'];

function Table({ rows, onOpen }: { rows: TableRow[]; onOpen: (r: TableRow) => void }) {
  const { t } = useTranslation();
  const { colors, radius, shadow } = useTheme();
  const [density, setDensity] = useState<Density>(() => (readJson<Density>(DENSITY_KEY) === 'comfortable' ? 'comfortable' : 'compact'));
  const compact = density === 'compact';
  const cols = colsFor(density);
  const cell = (k: string) => {
    const c = cols.find((x) => x.key === k)!;
    return c.w ? { width: c.w } : { flex: c.flex, minWidth: c.min };
  };
  const fs = compact ? 13 : 14;
  // Waiting to send first (drafts, ready), then everything that went or is going out.
  const waiting = rows.filter((r) => WAITING.includes(r.status));
  const rest = rows.filter((r) => !WAITING.includes(r.status));
  const groups = [
    { key: 'waiting', label: t('ctable.g.waiting'), rows: waiting },
    { key: 'sent', label: t('ctable.g.sent'), rows: rest },
  ].filter((g) => g.rows.length);
  const minWidth = cols.reduce((n, c) => n + (c.w ?? c.min ?? 0), 0) + 32;

  return (
    <View style={{ gap: 8 }}>
      <Row style={{ justifyContent: 'flex-end' }} gap={6}>
        {(['compact', 'comfortable'] as Density[]).map((d) => (
          <Pressable
            key={d}
            onPress={() => {
              setDensity(d);
              writeJson(DENSITY_KEY, d);
            }}
            style={(st) => [
              styles.densityBtn,
              { borderRadius: radius.sm, borderColor: density === d ? colors.primary : colors.border, backgroundColor: density === d ? colors.primarySoft : isHovered(st) ? colors.surfaceAlt : 'transparent' },
            ]}
          >
            {d === 'compact' ? <Rows4 size={13} color={density === d ? colors.primary : colors.textMuted} /> : <Rows3 size={13} color={density === d ? colors.primary : colors.textMuted} />}
            <Text variant="micro" style={{ color: density === d ? colors.primary : colors.textMuted, fontWeight: '700' }}>
              {t(`ctable.d.${d}`)}
            </Text>
          </Pressable>
        ))}
      </Row>
      <View style={[styles.table, { backgroundColor: colors.surface, borderRadius: radius.lg, borderColor: colors.border }, shadow.card]}>
        <ScrollView horizontal showsHorizontalScrollIndicator contentContainerStyle={{ flexGrow: 1 }}>
          <View style={{ flex: 1, minWidth }}>
            <Row style={[styles.head, { backgroundColor: colors.surfaceAlt, borderColor: colors.border, paddingVertical: compact ? 9 : 12 }]}>
              {cols.map((c) => (
                <Text key={c.key} variant="micro" tone="muted" style={[cell(c.key), styles.headText, c.right && { textAlign: 'right', paddingRight: 14 }]} numberOfLines={1}>
                  {t(`ctable.${c.key}`)}
                </Text>
              ))}
            </Row>
            {groups.map((g) => (
              <View key={g.key}>
                <Row gap={8} style={[styles.group, { backgroundColor: colors.background, borderColor: colors.border }]}>
                  <Text variant="micro" style={{ color: g.key === 'waiting' ? colors.warning : colors.textMuted, fontWeight: '800' }}>
                    {g.label}
                  </Text>
                  <Text variant="micro" tone="faint">
                    {g.rows.length}
                  </Text>
                </Row>
                {g.rows.map((r) => {
                  const accent = r.status === 'ready' ? colors.warning : r.status === 'draft' ? colors.textFaint : 'transparent';
                  return (
                    <Pressable
                      key={r.key}
                      onPress={() => onOpen(r)}
                      style={(st) => [
                        styles.row,
                        { borderColor: colors.border, borderLeftColor: accent, paddingVertical: compact ? 7 : 12, backgroundColor: isHovered(st) ? colors.surfaceAlt : 'transparent' },
                      ]}
                    >
                      <View style={cell('actions')}>
                        <Actions r={r} onOpen={onOpen} size={compact ? 15 : 17} />
                      </View>
                      <View style={[cell('name'), { paddingRight: 12 }]}>
                        <Text numberOfLines={1} style={{ fontSize: fs, fontWeight: '700', color: colors.text }}>
                          {r.name}
                        </Text>
                        {r.template ? (
                          <Text numberOfLines={1} style={{ fontSize: compact ? 11 : 12, color: colors.textFaint }}>
                            {r.template}
                          </Text>
                        ) : null}
                        {r.channel ? <ChannelTag c={r.channel} /> : null}
                      </View>
                      <View style={cell('type')}>
                        <TypeTag type={r.type} small={compact} />
                      </View>
                      <View style={cell('status')}>
                        <StatusBadge status={r.status} small={compact} />
                      </View>
                      <View style={[cell('receivers'), { paddingRight: 14 }]}>
                        <Text style={{ fontSize: fs, fontWeight: '800', textAlign: 'right', color: r.receivers != null ? colors.text : colors.textFaint }}>
                          {r.receivers != null ? r.receivers.toLocaleString() : '–'}
                        </Text>
                      </View>
                      <When cellStyle={cell('created')} at={r.createdAt} size={compact ? 12 : 13} />
                      <When cellStyle={cell('scheduled')} at={r.scheduledAt} size={compact ? 12 : 13} empty={r.type === 'immediate' ? t('ctable.immediate') : '–'} />
                      <When cellStyle={cell('processed')} at={r.processedAt} size={compact ? 12 : 13} />
                      <When cellStyle={cell('completed')} at={r.completedAt} size={compact ? 12 : 13} />
                    </Pressable>
                  );
                })}
              </View>
            ))}
          </View>
        </ScrollView>
      </View>
    </View>
  );
}

function When({ at, cellStyle, empty = '–', size = 12 }: { at: number | null; cellStyle: object; empty?: string; size?: number }) {
  const { colors } = useTheme();
  return (
    <View style={cellStyle}>
      <Text numberOfLines={1} style={{ fontSize: size, color: at ? colors.text : colors.textFaint }}>
        {at ? stamp(at) : empty}
      </Text>
    </View>
  );
}

/** Phones: one compact card per campaign, grouped like the table: waiting to send first. */
function Cards({ rows, onOpen }: { rows: TableRow[]; onOpen: (r: TableRow) => void }) {
  const { t } = useTranslation();
  const { colors, radius } = useTheme();
  const groups = [
    { key: 'waiting', label: t('ctable.g.waiting'), rows: rows.filter((r) => WAITING.includes(r.status)) },
    { key: 'sent', label: t('ctable.g.sent'), rows: rows.filter((r) => !WAITING.includes(r.status)) },
  ].filter((g) => g.rows.length);
  return (
    <View style={{ gap: 8 }}>
      {groups.map((g) => (
        <View key={g.key} style={{ gap: 8 }}>
          <Text variant="micro" style={{ color: g.key === 'waiting' ? colors.warning : colors.textMuted, fontWeight: '800', marginTop: 4 }}>
            {g.label} · {g.rows.length}
          </Text>
          {g.rows.map((r) => {
            const when = r.completedAt ?? r.processedAt ?? r.scheduledAt ?? r.createdAt;
            const accent = r.status === 'ready' ? colors.warning : r.status === 'draft' ? colors.textFaint : colors.border;
            return (
              <Pressable
                key={r.key}
                onPress={() => onOpen(r)}
                style={[styles.card, { backgroundColor: colors.surface, borderRadius: radius.lg, borderColor: colors.border, borderLeftColor: accent, borderLeftWidth: 3 }]}
              >
                <Row gap={8} style={{ alignItems: 'center' }}>
                  <Text numberOfLines={1} style={{ flex: 1, fontSize: 15, fontWeight: '700', color: colors.text }}>
                    {r.name}
                  </Text>
                  <StatusBadge status={r.status} small />
                </Row>
                {r.channel ? <ChannelTag c={r.channel} /> : null}
                <Row gap={10} style={{ alignItems: 'center', flexWrap: 'wrap' }}>
                  <TypeTag type={r.type} small />
                  {r.receivers != null ? (
                    <Text style={{ fontSize: 12, fontWeight: '800', color: colors.text }}>
                      {r.receivers.toLocaleString()} <Text style={{ fontSize: 12, fontWeight: '500', color: colors.textMuted }}>{t('ctable.people')}</Text>
                    </Text>
                  ) : null}
                  {when ? (
                    <Text style={{ fontSize: 12, color: colors.textMuted }}>{stamp(when)}</Text>
                  ) : null}
                </Row>
                <Actions r={r} onOpen={onOpen} size={16} phone />
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

/** The quick actions, as icons (with a tooltip on the web) or icons with words on phones. Send always shows its word. */
function Actions({ r, onOpen, labels, size = 16, phone }: { r: TableRow; onOpen: (r: TableRow) => void; labels?: boolean; size?: number; phone?: boolean }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const items: { key: string; icon: React.ReactNode; label: string; on: () => void; color: string }[] = [];
  if (r.kind === 'draft') items.push({ key: 'edit', icon: <FilePen size={size} color={colors.primary} />, label: t('ctable.a.continue'), on: () => onOpen(r), color: colors.primary });
  else if (r.status === 'ready' && r.kind !== 'old') {
    items.push({ key: 'send', icon: <Send size={size} color={colors.success} />, label: t('ctable.a.send'), on: r.send ?? (() => onOpen(r)), color: colors.success });
    if (r.edit) items.push({ key: 'edit', icon: <Pencil size={size} color={colors.primary} />, label: t('ctable.a.edit'), on: r.edit, color: colors.primary });
  }
  else items.push({ key: 'report', icon: <BarChart3 size={size} color={colors.primary} />, label: t('ctable.a.report'), on: () => onOpen(r), color: colors.primary });
  if (r.duplicate) items.push({ key: 'dup', icon: <Copy size={size} color={colors.warning} />, label: t('ctable.a.duplicate'), on: r.duplicate, color: colors.warning });
  if (r.download) items.push({ key: 'dl', icon: <Download size={size} color={colors.success} />, label: t('ctable.a.download'), on: r.download, color: colors.success });
  if (r.del) items.push({ key: 'del', icon: <Trash2 size={size} color={colors.danger} />, label: t('ctable.a.delete'), on: r.del, color: colors.danger });
  if (r.remove) items.push({ key: 'rm', icon: r.kind === 'draft' ? <Trash2 size={size} color={colors.danger} /> : <X size={size} color={colors.danger} />, label: t('ctable.a.remove'), on: r.remove, color: colors.danger });
  if (phone) {
    // The main action with its word, the rest as icons, on one line.
    const [main, ...rest] = items;
    return (
      <Row gap={6} style={{ alignItems: 'center', borderTopWidth: StyleSheet.hairlineWidth, borderColor: colors.border, paddingTop: 8 }}>
        {main ? (
          <Pressable
            onPress={(e) => {
              e.stopPropagation?.();
              main.on();
            }}
            style={[styles.mainAct, { backgroundColor: `${main.color}14` }]}
          >
            {main.icon}
            <Text variant="caption" style={{ color: main.color, fontWeight: '800' }}>
              {main.label}
            </Text>
          </Pressable>
        ) : null}
        <View style={{ flex: 1 }} />
        {rest.map((a) => (
          <Pressable
            key={a.key}
            onPress={(e) => {
              e.stopPropagation?.();
              a.on();
            }}
            accessibilityLabel={a.label}
            hitSlop={4}
            style={[styles.act, { width: 34, height: 34 }]}
          >
            {a.icon}
          </Pressable>
        ))}
      </Row>
    );
  }
  return (
    <Row gap={labels ? 14 : 2} style={{ alignItems: 'center', flexWrap: labels ? 'wrap' : 'nowrap' }}>
      {items.map((a) => (
        <Pressable
          key={a.key}
          onPress={(e) => {
            e.stopPropagation?.();
            a.on();
          }}
          accessibilityLabel={a.label}
          hitSlop={4}
          {...(Platform.OS === 'web' ? ({ title: a.label } as object) : {})}
          style={(st) => [labels ? styles.actLabelled : a.key === 'send' ? styles.actSend : [styles.act, { width: size + 12, height: size + 12 }], { backgroundColor: isHovered(st) ? `${a.color}33` : a.key === 'send' && !labels ? `${a.color}1F` : 'transparent' }]}
        >
          {a.icon}
          {labels || a.key === 'send' ? (
            <Text variant="caption" style={{ color: a.color, fontWeight: '700' }}>
              {a.label}
            </Text>
          ) : null}
        </Pressable>
      ))}
    </Row>
  );
}

function StatusBadge({ status, small }: { status: CampaignState; small?: boolean }) {
  const { t } = useTranslation();
  const stateColor = useStateColor();
  const c = stateColor(status);
  return (
    <View style={[styles.pill, { backgroundColor: `${c}1A` }]}>
      <View style={[styles.dot, { backgroundColor: c }]} />
      <Text style={{ color: c, fontSize: small ? 11 : 12, fontWeight: '700' }} numberOfLines={1}>
        {t(`camp.state.${status}`)}
      </Text>
    </View>
  );
}

/** Which WhatsApp number a campaign is on (the "All channels" view). */
function ChannelTag({ c }: { c: { name: string; color: string } }) {
  const { colors } = useTheme();
  const color = c.color || colors.whatsapp;
  return (
    <Row gap={5} style={{ alignItems: 'center', alignSelf: 'flex-start', marginTop: 2, paddingHorizontal: 7, paddingVertical: 2, borderRadius: 999, backgroundColor: `${color}1A` }}>
      <View style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: color }} />
      <Text numberOfLines={1} style={{ fontSize: 11, fontWeight: '700', color }}>
        {c.name}
      </Text>
    </Row>
  );
}

/** Immediate / Schedule / Draft, quietly: an icon and a word. */
function TypeTag({ type, small }: { type: TableRow['type']; small?: boolean }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const c = type === 'schedule' ? colors.primary : colors.textMuted;
  const Icon = type === 'immediate' ? Zap : type === 'schedule' ? CalendarClock : FilePen;
  return (
    <Row gap={5} style={{ alignItems: 'center' }}>
      <Icon size={small ? 13 : 14} color={c} />
      <Text style={{ color: c, fontSize: small ? 12 : 13, fontWeight: '600' }}>{t(`ctable.t.${type}`)}</Text>
    </Row>
  );
}

/** Builds a row for a campaign sent earlier from the old panel. */
export const oldRow = (c: LegacyCampaign): TableRow => {
  // The old panel's "pending" is saved but not triggered yet.
  const st: CampaignState =
    c.status === 'completed' ? 'completed' : c.status === 'pending' ? 'ready' : c.status === 'scheduled' ? 'scheduled' : c.status === 'failed' ? 'failed' : c.status === 'cancelled' ? 'cancelled' : 'sending';
  // The old panel's own Type column reads `type` (immediate / schedule); `mode` is a fallback.
  const kind = /^(immediate|schedule)/i.test(String(c.type ?? '')) ? String(c.type) : String(c.mode ?? '');
  const sched = /sched/i.test(kind);
  return {
    key: `old:${c.id}`,
    kind: 'old',
    name: c.name,
    type: sched ? 'schedule' : 'immediate',
    status: st,
    receivers: c.receivers ?? null,
    messages: c.messages || 1,
    createdAt: ms(c.createdAt),
    scheduledAt: sched ? ms(c.scheduledAt) : null,
    processedAt: ms(c.processedAt),
    completedAt: ms(c.completedAt),
    old: c,
  };
};

const styles = StyleSheet.create({
  table: { borderWidth: 1, overflow: 'hidden' },
  head: { paddingHorizontal: 16, borderBottomWidth: 1, alignItems: 'center' },
  headText: { fontWeight: '800', letterSpacing: 0.5 },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 13, borderBottomWidth: StyleSheet.hairlineWidth, borderLeftWidth: 3 },
  group: { paddingHorizontal: 16, paddingVertical: 6, borderBottomWidth: StyleSheet.hairlineWidth, alignItems: 'center' },
  pill: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  densityBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, paddingVertical: 4, borderWidth: 1 },
  act: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  // Send is the one action that messages people: it always shows its word, never a bare icon.
  actSend: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 28, paddingHorizontal: 8, borderRadius: 8, marginRight: 2 },
  actLabelled: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 4, paddingHorizontal: 6, borderRadius: 8 },
  badge: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, borderWidth: 1 },
  count: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  card: { padding: 12, gap: 8, borderWidth: 1 },
  mainAct: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 8 },
});
