/**
 * Every campaign in one list, laid out like the old panel's campaign table:
 * quick actions first, then name, type, status, receivers and the four times
 * (created, scheduled for, processed, completed). Drafts, broadcasts sent from
 * here and campaigns sent earlier from the old panel all sit in it, newest first.
 * On phones each row becomes a compact card with the same facts and actions.
 */
import { BarChart3, Copy, Download, FilePen, Pencil, Send, Trash2, X } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { LegacyCard } from '@/components/campaigns/LegacyCampaigns';
import { useStateColor } from '@/components/campaigns/shared';
import { Row, Sheet, Text } from '@/components/ui';
import { useDesktop } from '@/hooks/useDesktop';
import type { LegacyCampaign } from '@/services/legacy';
import type { CampaignState } from '@/services/crm/campaigns';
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
  remove?: () => void;
  download?: () => void;
};

const ms = (x: number | null | undefined) => (!x ? null : x > 1e12 ? x : x * 1000);
const day = (x: number | null) => (x ? new Date(x).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' }) : '');
const time = (x: number | null) => (x ? new Date(x).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '');
const isHovered = (state: object) => !!(state as { hovered?: boolean }).hovered;

const COLS = [
  { key: 'actions', w: 104 },
  { key: 'name', flex: 1, min: 190 },
  { key: 'type', w: 100 },
  { key: 'status', w: 110 },
  { key: 'receivers', w: 84 },
  { key: 'created', w: 106 },
  { key: 'scheduled', w: 106 },
  { key: 'processed', w: 106 },
  { key: 'completed', w: 106 },
] as const;

export function CampaignTable({ rows, channelId }: { rows: TableRow[]; channelId: string }) {
  const desktop = useDesktop();
  const [oldOpen, setOldOpen] = useState<LegacyCampaign | null>(null);
  const openRow = (r: TableRow) => (r.old ? setOldOpen(r.old) : r.open?.());
  return (
    <>
      {desktop ? <Table rows={rows} onOpen={openRow} /> : <Cards rows={rows} onOpen={openRow} />}
      {oldOpen ? (
        <Sheet open onClose={() => setOldOpen(null)} title={oldOpen.name}>
          <LegacyCard channelId={channelId} c={oldOpen} startOpen />
        </Sheet>
      ) : null}
    </>
  );
}

function Table({ rows, onOpen }: { rows: TableRow[]; onOpen: (r: TableRow) => void }) {
  const { t } = useTranslation();
  const { colors, radius, shadow } = useTheme();
  const cell = (c: (typeof COLS)[number]) => ('w' in c ? { width: c.w } : { flex: c.flex, minWidth: c.min });
  return (
    <View style={[styles.table, { backgroundColor: colors.surface, borderRadius: radius.lg, borderColor: colors.border }, shadow.card]}>
      <ScrollView horizontal showsHorizontalScrollIndicator contentContainerStyle={{ flexGrow: 1 }}>
        <View style={{ flex: 1, minWidth: 1050 }}>
          <Row style={[styles.head, { backgroundColor: colors.surfaceAlt, borderColor: colors.border }]}>
            {COLS.map((c) => (
              <Text key={c.key} variant="micro" tone="muted" style={[cell(c), styles.headText]} numberOfLines={1}>
                {t(`ctable.${c.key}`).toUpperCase()}
              </Text>
            ))}
          </Row>
          {rows.map((r) => (
            <Pressable
              key={r.key}
              onPress={() => onOpen(r)}
              style={(st) => [styles.row, { borderColor: colors.border, backgroundColor: isHovered(st) ? colors.surfaceAlt : 'transparent' }]}
            >
              <View style={cell(COLS[0])}>
                <Actions r={r} onOpen={onOpen} />
              </View>
              <View style={[cell(COLS[1]), { gap: 2, paddingRight: 12 }]}>
                <Text variant="bodyStrong" numberOfLines={1}>
                  {r.name}
                </Text>
                {r.template ? (
                  <Text variant="micro" tone="faint" numberOfLines={1}>
                    {r.template}
                  </Text>
                ) : null}
              </View>
              <View style={cell(COLS[2])}>
                <TypeBadge type={r.type} />
              </View>
              <View style={cell(COLS[3])}>
                <StatusBadge status={r.status} />
              </View>
              <View style={cell(COLS[4])}>
                {r.receivers != null ? (
                  <View style={[styles.count, { backgroundColor: colors.primarySoft }]}>
                    <Text variant="caption" style={{ color: colors.primary, fontWeight: '800' }}>
                      {r.receivers.toLocaleString()}
                    </Text>
                  </View>
                ) : (
                  <Text tone="faint">–</Text>
                )}
              </View>
              <When cellStyle={cell(COLS[5])} at={r.createdAt} />
              <When cellStyle={cell(COLS[6])} at={r.scheduledAt} empty={r.type === 'immediate' ? t('ctable.immediate') : '–'} />
              <When cellStyle={cell(COLS[7])} at={r.processedAt} />
              <When cellStyle={cell(COLS[8])} at={r.completedAt} />
            </Pressable>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

function When({ at, cellStyle, empty = '–' }: { at: number | null; cellStyle: object; empty?: string }) {
  return (
    <View style={cellStyle}>
      {at ? (
        <>
          <Text variant="caption">{day(at)}</Text>
          <Text variant="micro" tone="muted">
            {time(at)}
          </Text>
        </>
      ) : (
        <Text variant="caption" tone="faint">
          {empty}
        </Text>
      )}
    </View>
  );
}

/** Phones: one compact card per campaign, same facts, same actions. */
function Cards({ rows, onOpen }: { rows: TableRow[]; onOpen: (r: TableRow) => void }) {
  const { t } = useTranslation();
  const { colors, radius, shadow } = useTheme();
  return (
    <View style={{ gap: 10 }}>
      {rows.map((r) => {
        const when = r.completedAt ?? r.processedAt ?? r.scheduledAt ?? r.createdAt;
        return (
          <Pressable key={r.key} onPress={() => onOpen(r)} style={[styles.card, { backgroundColor: colors.surface, borderRadius: radius.lg, borderColor: colors.border }, shadow.card]}>
            <Row gap={8} style={{ alignItems: 'center' }}>
              <Text variant="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>
                {r.name}
              </Text>
              <StatusBadge status={r.status} />
            </Row>
            <Row gap={8} style={{ alignItems: 'center', flexWrap: 'wrap' }}>
              <TypeBadge type={r.type} />
              {r.receivers != null ? (
                <Text variant="caption" tone="muted">
                  {t('camp.recipients', { count: r.receivers })}
                </Text>
              ) : null}
              {when ? (
                <Text variant="caption" tone="muted">
                  · {day(when)}, {time(when)}
                </Text>
              ) : null}
            </Row>
            <Actions r={r} onOpen={onOpen} labels />
          </Pressable>
        );
      })}
    </View>
  );
}

/** The quick actions, as icons (with a tooltip on the web) or icons with words on phones. */
function Actions({ r, onOpen, labels }: { r: TableRow; onOpen: (r: TableRow) => void; labels?: boolean }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const items: { key: string; icon: React.ReactNode; label: string; on: () => void; color: string }[] = [];
  if (r.kind === 'draft') items.push({ key: 'edit', icon: <FilePen size={16} color={colors.primary} />, label: t('ctable.a.continue'), on: () => onOpen(r), color: colors.primary });
  else if (r.status === 'ready' && r.kind !== 'old') {
    items.push({ key: 'send', icon: <Send size={16} color={colors.success} />, label: t('ctable.a.send'), on: r.send ?? (() => onOpen(r)), color: colors.success });
    if (r.edit) items.push({ key: 'edit', icon: <Pencil size={16} color={colors.primary} />, label: t('ctable.a.edit'), on: r.edit, color: colors.primary });
  }
  else items.push({ key: 'report', icon: <BarChart3 size={16} color={colors.primary} />, label: t('ctable.a.report'), on: () => onOpen(r), color: colors.primary });
  if (r.duplicate) items.push({ key: 'dup', icon: <Copy size={16} color={colors.warning} />, label: t('ctable.a.duplicate'), on: r.duplicate, color: colors.warning });
  if (r.download) items.push({ key: 'dl', icon: <Download size={16} color={colors.success} />, label: t('ctable.a.download'), on: r.download, color: colors.success });
  if (r.remove) items.push({ key: 'rm', icon: r.kind === 'draft' ? <Trash2 size={16} color={colors.danger} /> : <X size={16} color={colors.danger} />, label: t('ctable.a.remove'), on: r.remove, color: colors.danger });
  return (
    <Row gap={labels ? 14 : 4} style={{ alignItems: 'center', flexWrap: 'wrap' }}>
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
          style={(st) => [labels ? styles.actLabelled : styles.act, { backgroundColor: isHovered(st) ? `${a.color}1F` : 'transparent' }]}
        >
          {a.icon}
          {labels ? (
            <Text variant="caption" style={{ color: a.color, fontWeight: '700' }}>
              {a.label}
            </Text>
          ) : null}
        </Pressable>
      ))}
    </Row>
  );
}

function TypeBadge({ type }: { type: TableRow['type'] }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const c = type === 'immediate' ? colors.danger : type === 'schedule' ? colors.primary : colors.textMuted;
  return (
    <View style={[styles.badge, { borderColor: c }]}>
      <Text style={{ color: c, fontSize: 11, fontWeight: '800', letterSpacing: 0.4 }}>{t(`ctable.t.${type}`).toUpperCase()}</Text>
    </View>
  );
}

function StatusBadge({ status }: { status: CampaignState }) {
  const { t } = useTranslation();
  const stateColor = useStateColor();
  const c = stateColor(status);
  return (
    <View style={[styles.badge, { backgroundColor: `${c}1F`, borderColor: 'transparent' }]}>
      <Text style={{ color: c, fontSize: 11, fontWeight: '800', letterSpacing: 0.4 }} numberOfLines={1}>
        {t(`camp.state.${status}`).toUpperCase()}
      </Text>
    </View>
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
  head: { paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: 1, alignItems: 'center' },
  headText: { fontWeight: '800', letterSpacing: 0.5 },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingVertical: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  act: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  actLabelled: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 4, paddingHorizontal: 6, borderRadius: 8 },
  badge: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 6, borderWidth: 1 },
  count: { alignSelf: 'flex-start', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 },
  card: { padding: 14, gap: 8, borderWidth: 1 },
});
