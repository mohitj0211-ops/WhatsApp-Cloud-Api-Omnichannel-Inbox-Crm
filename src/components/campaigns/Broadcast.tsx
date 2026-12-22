/**
 * A broadcast (sent through the connector) as a campaign: its list card and its
 * page. Same look and wording as other campaigns: status, delivery numbers,
 * message, link clicks and replies.
 */
import { toast } from '@/lib/toast';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { CalendarClock, CheckCheck, Copy, Eye, FilePen, FileText, Megaphone, MessageCircleReply, Radio, Send, Trash2, Users, XCircle } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { CampaignClicks } from '@/components/campaigns/CampaignClicks';
import { CampaignRecipients } from '@/components/campaigns/CampaignRecipients';
import { CampaignReplies } from '@/components/campaigns/CampaignReplies';
import { useStateColor } from '@/components/campaigns/shared';
import { Button, Card, EmptyState, Row, Screen, StatusPill, Text } from '@/components/ui';
import { TemplatePreview } from '@/components/whatsapp/TemplatePreview';
import { useTemplates, useWaChannels } from '@/hooks/queries';
import { useDesktop } from '@/hooks/useDesktop';
import { confirmAction, showAlert } from '@/lib/dialog';
import { broadcastListState, cancelBroadcast, copyIdOf, getBroadcast, removeDraft, triggerBroadcast, type Broadcast, type CampaignDraft } from '@/services/broadcasts';
import { parseTemplateForSend } from '@/services/crm/whatsapp';
import { describeCrmError } from '@/services/crm/client';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';

/** The old panel gives times in seconds or milliseconds: either becomes milliseconds. */
const toMs = (x: number) => (x > 1e12 ? x : x * 1000);
const fmt = (ms: number) => new Date(ms).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });

export const broadcastKeys = {
  list: (ch: string | null | undefined) => ['broadcasts', ch] as const,
  one: (ch: string | null | undefined, id: string) => ['broadcasts', ch, id] as const,
};

function Meta({ icon, text }: { icon: React.ReactNode; text: string }) {
  return (
    <Row gap={4} style={{ maxWidth: '100%' }}>
      {icon}
      <Text variant="caption" tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
        {text}
      </Text>
    </Row>
  );
}

/** A saved draft in the list: opens the wizard where it was left. */
export function DraftCard({ d, channelId }: { d: CampaignDraft; channelId: string }) {
  const { t } = useTranslation();
  const { colors, radius } = useTheme();
  const qc = useQueryClient();
  const stateColor = useStateColor();
  const remove = async () => {
    const ok = await confirmAction({ title: t('draft.removeQ'), message: t('draft.removeBody', { name: d.name || d.template }), confirmText: t('draft.remove'), cancelText: t('common.back'), destructive: true });
    if (!ok) return;
    try {
      await removeDraft(channelId, d.id);
      void qc.invalidateQueries({ queryKey: ['broadcasts', channelId, 'drafts'] });
    } catch (e) {
      showAlert(t('camp.actionFailed'), (e as Error).message);
    }
  };
  return (
    <Pressable onPress={() => router.push({ pathname: '/(app)/campaigns/new', params: { draft: d.id } })}>
      <Card style={{ gap: 10 }}>
        <Row style={{ justifyContent: 'space-between' }} gap={8}>
          <View style={[styles.icon, { backgroundColor: `${stateColor('draft')}1F`, borderRadius: radius.md }]}>
            <FilePen size={18} color={stateColor('draft')} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="bodyStrong" numberOfLines={1}>
              {d.name || d.template || t('draft.untitled')}
            </Text>
            <Text variant="caption" tone="muted" numberOfLines={1}>
              {t('draft.edited', { when: fmt(d.updatedAt) })}
            </Text>
          </View>
          <StatusPill label={t('camp.state.draft')} color={stateColor('draft')} />
        </Row>
        <Row gap={12} style={{ flexWrap: 'wrap', alignItems: 'center' }}>
          {d.template ? <Meta icon={<FileText size={13} color={colors.textMuted} />} text={d.template} /> : null}
          {d.audience ? <Meta icon={<Users size={13} color={colors.textMuted} />} text={d.audience} /> : null}
          <View style={{ flex: 1 }} />
          <Text variant="caption" style={{ color: colors.primaryText, fontWeight: '700' }}>
            {t('draft.continue')}
          </Text>
          <Pressable onPress={() => void remove()} hitSlop={8} accessibilityLabel={t('draft.remove')}>
            <Trash2 size={16} color={colors.textMuted} />
          </Pressable>
        </Row>
      </Card>
    </Pressable>
  );
}

/** The list card. Numbers load only for cards that have gone out. */
export function BroadcastCard({ b, channelId, channel }: { b: Broadcast; channelId: string; channel: string }) {
  const { t } = useTranslation();
  const { colors, radius } = useTheme();
  const stateColor = useStateColor();
  const listState = broadcastListState(b);
  const live = useQuery({
    queryKey: broadcastKeys.one(channelId, b.id),
    queryFn: () => getBroadcast(channelId, b.id),
    enabled: listState !== 'scheduled' && listState !== 'cancelled',
    staleTime: 60_000,
  });
  const st = live.data?.state;
  const state = st?.status ?? listState;
  const total = b.receivers || 1;
  const rate = (n: number) => Math.round((n / total) * 100);
  const when =
    state === 'ready'
      ? t('bc.readyCardSub')
      : state === 'cancelled'
        ? t('bc.cancelledSub', { when: fmt(b.createdAt) })
      : state === 'scheduled' && b.scheduledAt
      ? t('camp.whenScheduled', { when: fmt(b.scheduledAt) })
      : state === 'completed' && st?.completedAt
        ? t('camp.whenDone', { when: fmt(toMs(st.completedAt)) })
        : t('camp.whenStarted', { when: fmt(b.scheduledAt ?? b.createdAt) });
  return (
    <Pressable onPress={() => router.push({ pathname: '/(app)/campaigns/[id]', params: { id: b.id } })}>
      <Card style={{ gap: 10 }}>
        <Row style={{ justifyContent: 'space-between' }} gap={8}>
          <View style={[styles.icon, { backgroundColor: `${stateColor(state)}1F`, borderRadius: radius.md }]}>
            <Megaphone size={18} color={stateColor(state)} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text variant="bodyStrong" numberOfLines={1}>
              {b.name}
            </Text>
            <Text variant="caption" tone="muted" numberOfLines={1}>
              {when}
            </Text>
          </View>
          <StatusPill label={t(`camp.state.${state}`)} color={stateColor(state)} />
        </Row>
        <Row gap={12} style={{ flexWrap: 'wrap' }}>
          <Meta icon={<FileText size={13} color={colors.textMuted} />} text={b.template} />
          {channel ? <Meta icon={<Radio size={13} color={colors.textMuted} />} text={channel} /> : null}
          <Meta icon={<Users size={13} color={colors.textMuted} />} text={t('camp.recipients', { count: b.receivers })} />
          <View style={{ flex: 1 }} />
          <Pressable
            onPress={() => router.push({ pathname: '/(app)/campaigns/new', params: { draft: copyIdOf(b.id), copy: '1' } })}
            hitSlop={8}
            accessibilityLabel={t('bc.duplicate')}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}
          >
            <Copy size={14} color={colors.primaryText} />
            <Text variant="caption" style={{ color: colors.primaryText, fontWeight: '700' }}>
              {t('bc.duplicate')}
            </Text>
          </Pressable>
        </Row>
        {st && (st.sent || st.failed) ? (
          <Row gap={14} style={{ flexWrap: 'wrap' }}>
            <Meta icon={<Send size={13} color={colors.primaryText} />} text={`${t('camp.stat.sent')} ${rate(st.sent)}%`} />
            <Meta icon={<CheckCheck size={13} color={colors.success} />} text={`${t('camp.stat.delivered')} ${rate(st.delivered)}%`} />
            <Meta icon={<Eye size={13} color={colors.success} />} text={`${t('camp.stat.read')} ${rate(st.read)}%`} />
            {st.replied ? <Meta icon={<MessageCircleReply size={13} color={colors.primaryText} />} text={`${t('camp.stat.replied')} ${st.replied}`} /> : null}
            {st.failed ? <Meta icon={<XCircle size={13} color={colors.danger} />} text={`${t('camp.stat.failed')} ${st.failed}`} /> : null}
          </Row>
        ) : null}
      </Card>
    </Pressable>
  );
}

function Stat({ label, value, pct, color }: { label: string; value: number; pct?: number; color: string }) {
  const { colors, radius } = useTheme();
  return (
    <View style={[styles.stat, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.md }]}>
      <Text variant="micro" tone="faint">
        {label}
      </Text>
      <Text style={{ fontSize: 24, fontWeight: '900', color }}>{value.toLocaleString()}</Text>
      {pct != null ? (
        <View style={{ gap: 4 }}>
          <View style={[styles.bar, { backgroundColor: colors.surfaceAlt }]}>
            <View style={{ width: `${Math.min(100, pct)}%`, height: '100%', backgroundColor: color, borderRadius: 3 }} />
          </View>
          <Text variant="micro" tone="muted">
            {pct}%
          </Text>
        </View>
      ) : null}
    </View>
  );
}

/** The broadcast's page. Refreshes every 20s while it is going out. */
export function BroadcastView({ id }: { id: string }) {
  const { t } = useTranslation();
  const { colors, radius } = useTheme();
  const desktop = useDesktop();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  // People seen replying (from the recipients list below): the top tile shows the same number as its "Replied" tab.
  const [seenReplies, setSeenReplies] = useState(0);
  const stateColor = useStateColor();
  const { channelId } = useWhatsAppConfig();
  const channels = useWaChannels();
  const q = useQuery({
    queryKey: broadcastKeys.one(channelId, id),
    queryFn: () => getBroadcast(channelId!, id),
    enabled: !!channelId,
    refetchInterval: (query) => (query.state.data?.state.status === 'sending' ? 20_000 : false),
  });
  const templates = useTemplates(channelId);
  if (!channelId || q.isLoading) {
    return (
      <Screen title={t('camp.title')} back>
        <ActivityIndicator color={colors.primary} style={{ padding: 32 }} />
      </Screen>
    );
  }
  if (q.error || !q.data) {
    return (
      <Screen title={t('camp.title')} back>
        <EmptyState title={t('common.errorTitle')} body={q.error ? describeCrmError(q.error) : undefined} action={t('common.retry')} onAction={() => void q.refetch()} />
      </Screen>
    );
  }
  const { campaign: b, state: s } = q.data;
  const tpl = templates.data?.find((x) => x.name === b.template && x.language === b.language) ?? templates.data?.find((x) => x.name === b.template);
  const parsed = tpl ? parseTemplateForSend(tpl) : null;
  const total = b.receivers || 1;
  const pct = (n: number) => Math.round((n / total) * 100);
  const replied = Math.max(s.replied, seenReplies);
  const channel = channels.data?.find((c) => c.id === channelId)?.name ?? '';
  // The server refuses once it is about to start.
  const canCancel = s.status === 'scheduled' && !!b.scheduledAt;

  const ready = s.status === 'ready';
  const plannedAt = b.scheduledAt && b.scheduledAt > q.dataUpdatedAt + 60_000 ? b.scheduledAt : null;
  // The Send button: nothing has gone out until this is pressed.
  const send = async (at: Date | null) => {
    const ok = await confirmAction({
      title: at ? t('bc.sendLaterQ') : t('bc.sendNowQ'),
      message: at ? t('bc.sendLaterBody', { count: b.receivers, when: fmt(at.getTime()) }) : t('bc.sendNowBody', { count: b.receivers }),
      confirmText: at ? t('bc.schedule') : t('bc.sendNow'),
      cancelText: t('common.back'),
    });
    if (!ok) return;
    setBusy(true);
    try {
      await triggerBroadcast(channelId, id, at);
      void qc.invalidateQueries({ queryKey: ['broadcasts'] });
      showAlert(at ? t('bc.scheduledDone', { when: fmt(at.getTime()) }) : t('bc.sentDone'), t('bc.sentDoneBody', { count: b.receivers }));
      router.replace('/(app)/campaigns');
    } catch (e) {
      showAlert(t('camp.actionFailed'), (e as Error).message);
      void q.refetch();
    } finally {
      setBusy(false);
    }
  };
  const discard = async () => {
    const ok = await confirmAction({ title: t('bc.discardQ'), message: t('bc.discardBody'), confirmText: t('bc.discard'), cancelText: t('common.back'), destructive: true });
    if (!ok) return;
    try {
      await cancelBroadcast(channelId, id);
      void qc.invalidateQueries({ queryKey: ['broadcasts'] });
      router.replace('/(app)/campaigns');
    } catch (e) {
      showAlert(t('camp.actionFailed'), (e as Error).message);
    }
  };
  const readyCard = ready ? (
    <Card style={{ gap: 12, borderWidth: 1.5, borderColor: colors.warning }}>
      <Row gap={10} style={{ alignItems: 'center' }}>
        <View style={[styles.icon, { backgroundColor: colors.warningSoft, borderRadius: radius.md }]}>
          <Send size={18} color={colors.warning} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="h3">{t('bc.readyTitle')}</Text>
          <Text variant="caption" tone="muted">
            {plannedAt ? t('bc.readyBodyAt', { count: b.receivers, when: fmt(plannedAt) }) : t('bc.readyBody', { count: b.receivers })}
          </Text>
        </View>
      </Row>
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        {plannedAt ? (
          <>
            <Button title={t('bc.sendAt', { when: fmt(plannedAt) })} icon={<CalendarClock size={16} color={colors.onPrimary} />} onPress={() => void send(new Date(plannedAt))} loading={busy} disabled={busy} />
            <Button variant="secondary" title={t('bc.sendNowInstead')} icon={<Send size={16} color={colors.primaryText} />} onPress={() => void send(null)} disabled={busy} />
          </>
        ) : (
          <Button title={t('bc.sendNowCount', { count: b.receivers })} icon={<Send size={16} color={colors.onPrimary} />} onPress={() => void send(null)} loading={busy} disabled={busy} />
        )}
        <Button variant="ghost" title={t('bc.discard')} onPress={() => void discard()} disabled={busy} />
      </Row>
    </Card>
  ) : null;

  const cancel = async () => {
    const ok = await confirmAction({ title: t('camp.cancelQ'), message: t('camp.cancelBody'), confirmText: t('camp.cancel'), cancelText: t('common.back'), destructive: true });
    if (!ok) return;
    try {
      await cancelBroadcast(channelId, id);
      void qc.invalidateQueries({ queryKey: ['broadcasts'] });
      toast(t('bc.cancelledDone'));
    } catch (e) {
      showAlert(t('camp.actionFailed'), (e as Error).message);
    }
  };

  const facts = (
    <Card style={{ gap: 10 }}>
      <Row gap={8} style={{ alignItems: 'center' }}>
        <StatusPill label={t(`camp.state.${s.status}`)} color={stateColor(s.status)} />
        {s.status === 'sending' && s.queued ? (
          <Text variant="caption" tone="muted">
            {t('bc.queued', { count: s.queued })}
          </Text>
        ) : null}
      </Row>
      <Row gap={14} style={{ flexWrap: 'wrap' }}>
        <Meta icon={<FileText size={14} color={colors.textMuted} />} text={b.template} />
        {channel ? <Meta icon={<Radio size={14} color={colors.textMuted} />} text={channel} /> : null}
        {b.audience ? <Meta icon={<Users size={14} color={colors.textMuted} />} text={b.audience} /> : null}
      </Row>
      <View style={{ gap: 4 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Text variant="caption" tone="muted">
            {t('bc.created')}
          </Text>
          <Text variant="caption">{fmt(b.createdAt)}</Text>
        </Row>
        {b.scheduledAt ? (
          <Row style={{ justifyContent: 'space-between' }}>
            <Text variant="caption" tone="muted">
              {t('bc.scheduledFor')}
            </Text>
            <Text variant="caption">{fmt(b.scheduledAt)}</Text>
          </Row>
        ) : null}
        {s.completedAt ? (
          <Row style={{ justifyContent: 'space-between' }}>
            <Text variant="caption" tone="muted">
              {t('bc.completed')}
            </Text>
            <Text variant="caption">{fmt(toMs(s.completedAt))}</Text>
          </Row>
        ) : null}
        {b.skipped ? (
          <Text variant="caption" tone="muted">
            {t('optout.skipped', { count: b.skipped })}
          </Text>
        ) : null}
      </View>
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        <Button
          variant="secondary"
          title={t('bc.duplicate')}
          icon={<Copy size={16} color={colors.primaryText} />}
          onPress={() => router.push({ pathname: '/(app)/campaigns/new', params: { draft: copyIdOf(id), copy: '1' } })}
        />
        {canCancel ? <Button variant="secondary" title={t('camp.cancel')} icon={<CalendarClock size={16} color={colors.danger} />} onPress={() => void cancel()} /> : null}
      </Row>
    </Card>
  );

  const stats = (
    <View style={styles.stats}>
      <Stat label={t('bc.recipients')} value={b.receivers} color={colors.text} />
      <Stat label={t('camp.stat.sent')} value={s.sent} pct={pct(s.sent)} color={colors.primary} />
      <Stat label={t('camp.stat.delivered')} value={s.delivered} pct={pct(s.delivered)} color={colors.success} />
      <Stat label={t('camp.stat.read')} value={s.read} pct={pct(s.read)} color={colors.success} />
      <Stat label={t('camp.stat.replied')} value={replied} pct={pct(replied)} color={colors.primary} />
      <Stat label={t('camp.stat.failed')} value={s.failed} pct={pct(s.failed)} color={colors.danger} />
    </View>
  );

  const buttons = s.buttons.length ? (
    <Card style={{ gap: 8 }}>
      <Text variant="h3">{t('bc.buttonTaps')}</Text>
      {s.buttons.map((x) => (
        <Row key={x.reply} style={{ justifyContent: 'space-between' }}>
          <Text>{x.reply}</Text>
          <Text style={{ fontWeight: '800' }}>{x.count}</Text>
        </Row>
      ))}
    </Card>
  ) : null;

  const message = parsed ? (
    <Card style={{ gap: 8 }}>
      <Text variant="h3">{t('bc.message')}</Text>
      <TemplatePreview at={b.triggeredAt ?? b.scheduledAt ?? null} template={parsed} values={(n) => b.values?.[`body:${n}`] || undefined} headerValues={(n) => b.values?.[`header:${n}`] || undefined} mediaUri={b.header ?? undefined} />
    </Card>
  ) : null;

  const ran = s.status === 'sending' || s.status === 'completed';
  const from = Math.floor((b.scheduledAt ?? b.createdAt) / 1000);
  const engagement = ran ? (
    <>
      <CampaignClicks channelId={channelId} campaignId={id} delivered={s.delivered} />
      {b.oldIds?.length ? (
        <CampaignRecipients
          channelId={channelId}
          campaignIds={b.oldIds}
          title={b.name}
          from={(b.triggeredAt ?? b.scheduledAt ?? b.createdAt) || null}
          totals={{ all: b.receivers, sent: s.sent, delivered: s.delivered, read: s.read, replied: s.replied, failed: s.failed }}
          onReplyCount={setSeenReplies}
        />
      ) : (
        <CampaignReplies channelId={channelId} from={from} until={s.completedAt ? Math.floor(toMs(s.completedAt) / 1000) + 3 * 86400 : null} />
      )}
    </>
  ) : null;

  return (
    <Screen title={b.name} back scroll>
      <View style={{ gap: 14, marginTop: 8 }}>
        {desktop ? (
          <Row gap={16} style={{ alignItems: 'flex-start' }}>
            <View style={{ flex: 1, gap: 14, minWidth: 0 }}>
              {readyCard}
              {facts}
              {ready ? null : stats}
              {buttons}
              {engagement}
            </View>
            <View style={{ width: 380, gap: 14 }}>{message}</View>
          </Row>
        ) : (
          <>
            {readyCard}
            {facts}
            {ready ? null : stats}
            {buttons}
            {message}
            {engagement}
          </>
        )}
      </View>
      <View style={{ height: 40, borderRadius: radius.md }} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  icon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  stat: { flexGrow: 1, flexBasis: 140, padding: 12, gap: 6, borderWidth: 1 },
  bar: { height: 6, borderRadius: 3, overflow: 'hidden' },
});
