/**
 * Chat options that need their own sheet: automation (pause / resume / pause
 * for a while), start a chatbot, edit tags, and chat info (assignee,
 * automation, ad referral, reply windows, blocks).
 */
import type { Chat } from '@ab-ecosystem/cpaas';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Bot, ExternalLink, Pause, Play, Trash2 } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Linking, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { iconButton } from '@/lib/a11y';
import { Button, Chip, Input, Row, Sheet, Text } from '@/components/ui';
import { useTags, useTeam, useWaChannels } from '@/hooks/queries';
import { toast } from '@/lib/toast';
import { showAlert } from '@/lib/dialog';
import { formatPhone } from '@/lib/phone';
import { crm, describeCrmError } from '@/services/crm/client';
import { botsPausedFor, pauseBots, resumeBots } from '@/services/bots';
import { useBotStore, useSavedBots } from '@/services/inbox/bots';
import { automationState, chatReferrals, inboxFor, setAutomation, setChatTags, startChatbot } from '@/services/inbox/manager';
import { channelFor, identifierOf } from '@/services/inbox/send';
import { useTheme } from '@/theme/ThemeProvider';
import { logTagChange } from '@/services/crm/activity';

const fail = (t: (k: string) => string) => (e: unknown) => showAlert(t('inbox.actionFailed'), describeCrmError(e));

const PAUSES = [3600, 4 * 3600, 24 * 3600, 7 * 86400];

export function AutomationSheet({ acct, chat, onClose }: { acct: string; chat: Chat; onClose: () => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const channel = channelFor(acct, chat.id);
  const num = identifierOf(chat);
  const botState = useQuery({ queryKey: ['bots-paused', channel, num], queryFn: () => botsPausedFor(channel, num), enabled: !!channel && !!num });
  const base = automationState(chat);
  const state = base === 'paused' || botState.data?.session?.paused ? 'paused' : base;
  const run = (action: 'pause' | 'resume', seconds?: number) => {
    onClose();
    // One tap covers everything: the chat's own automation and the bots built in the bot builder.
    const bots = channel && num ? (action === 'resume' ? resumeBots(channel, num) : pauseBots(channel, num, seconds)).catch(() => undefined) : Promise.resolve();
    void Promise.all([setAutomation(acct, chat, action, seconds), bots])
      .then(() => toast(action === 'resume' ? t('inbox.autoResumed') : t('inbox.autoPaused')))
      .catch(fail(t));
  };
  return (
    <Sheet open onClose={onClose} title={t('inbox.automation')} subtitle={t(`inbox.auto.${state}`)}>
      <View style={{ gap: 10 }}>
        {state === 'paused' ? <Button title={t('inbox.resumeAuto')} icon={<Play size={16} color={colors.onPrimary} />} onPress={() => run('resume')} /> : null}
        <Text variant="caption" tone="muted">
          {t('inbox.pauseFor')}
        </Text>
        <Row gap={6} style={{ flexWrap: 'wrap' }}>
          {PAUSES.map((s) => (
            <Chip key={s} label={t(`inbox.pause.${s}`)} onPress={() => run('pause', s)} />
          ))}
        </Row>
        <Button variant="secondary" title={t('inbox.pauseNow')} icon={<Pause size={16} color={colors.primary} />} onPress={() => run('pause')} />
        <Text variant="caption" tone="faint">
          {t('inbox.pauseHint')}
        </Text>
      </View>
    </Sheet>
  );
}

export function ChatbotSheet({ acct, chat, onClose }: { acct: string; chat: Chat; onClose: () => void }) {
  const { t } = useTranslation();
  const { colors, radius } = useTheme();
  const bots = useSavedBots(acct);
  const save = useBotStore((s) => s.save);
  const remove = useBotStore((s) => s.remove);
  const [adding, setAdding] = useState(!bots.length);
  const [name, setName] = useState('');
  const [id, setId] = useState('');
  const [node, setNode] = useState('');
  const channel = channelFor(acct, chat.id);

  const start = (bot: { id: string; node: string; name: string }) => {
    onClose();
    void startChatbot(acct, chat, channel, bot.id, bot.node)
      .then(() => toast(t('inbox.botStarted', { name: bot.name || bot.id })))
      .catch(fail(t));
  };

  return (
    <Sheet open onClose={onClose} title={t('inbox.startBot')} subtitle={t('inbox.startBotSub')}>
      <View style={{ gap: 8 }}>
        {bots.map((b) => (
          <View key={`${b.id}:${b.node}`} style={[styles.bot, { borderColor: colors.border, borderRadius: radius.md }]}>
            <Bot size={18} color={colors.primary} />
            <Pressable style={{ flex: 1 }} onPress={() => start(b)}>
              <Text variant="bodyStrong">{b.name || b.id}</Text>
              <Text variant="caption" tone="muted" numberOfLines={1}>
                {b.node ? `${b.id} · ${b.node}` : b.id}
              </Text>
            </Pressable>
            <Pressable onPress={() => remove(acct, b.id)} hitSlop={8} {...iconButton(t('common.remove', { defaultValue: 'Remove' }))}>
              <Trash2 size={16} color={colors.textFaint} />
            </Pressable>
          </View>
        ))}
        {adding ? (
          <View style={{ gap: 8 }}>
            <Input label={t('inbox.botName')} value={name} onChangeText={setName} placeholder={t('inbox.botNamePh')} />
            <Input label={t('inbox.botId')} value={id} onChangeText={setId} autoCapitalize="none" placeholder={t('inbox.botIdPh')} />
            <Input label={t('inbox.botNode')} value={node} onChangeText={setNode} autoCapitalize="none" placeholder={t('inbox.botNodePh')} />
            <Button
              title={t('inbox.saveAndStart')}
              disabled={!id.trim()}
              onPress={() => {
                const bot = { id: id.trim(), name: name.trim(), node: node.trim() };
                save(acct, bot);
                start(bot);
              }}
            />
          </View>
        ) : (
          <Button variant="ghost" title={t('inbox.addBot')} onPress={() => setAdding(true)} />
        )}
      </View>
    </Sheet>
  );
}

const TAG_COLORS = ['#2A2283', '#16A34A', '#F59E0B', '#EF4444', '#7C3AED', '#0D9488', '#DB2777', '#0EA5E9'];

/**
 * A chat's tags: search the list, tick or untick, or type a new name and create it on the spot
 * (it is ticked straight away). Saved in one go, without a second "are you sure".
 */
export function TagsSheet({ acct, chat, onClose }: { acct: string; chat: Chat; onClose: () => void }) {
  const { t } = useTranslation();
  const qc = useQueryClient();
  const all = useTags();
  const before = (chat.tags ?? []).map((x) => x.id);
  return (
    <TagPickerSheet
      initial={before}
      known={chat.tags ?? []}
      onClose={onClose}
      onSave={(ids) =>
        void setChatTags(acct, chat, ids)
          .then(() => {
            void logTagChange(chat.id, before, ids, [...(all.data ?? []), ...(chat.tags ?? [])], qc);
            void qc.invalidateQueries({ queryKey: ['lead', chat.id] });
          })
          .catch(fail(t))
      }
    />
  );
}

/** The tag picker itself: also used for a contact's tags in the details panel. */
export function TagPickerSheet({
  initial,
  known = [],
  onSave,
  onClose,
}: {
  initial: string[];
  known?: { id: string; name: string; color?: string }[];
  onSave: (ids: string[]) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { colors, radius } = useTheme();
  const qc = useQueryClient();
  const tags = useTags();
  const [picked, setPicked] = useState<string[]>(initial);
  const [q, setQ] = useState('');
  const [creating, setCreating] = useState(false);
  const toggle = (tid: string) => setPicked((cur) => (cur.includes(tid) ? cur.filter((x) => x !== tid) : [...cur, tid]));
  const all = tags.data ?? [];
  const query = q.trim().toLowerCase();
  const shown = query ? all.filter((x) => x.name.toLowerCase().includes(query)) : all;
  const exact = all.some((x) => x.name.toLowerCase() === query);
  const create = async () => {
    const name = q.trim();
    if (!name) return;
    setCreating(true);
    try {
      const made = (await crm().contactTags.create({ name, color: TAG_COLORS[all.length % TAG_COLORS.length] })) as { id?: string; _id?: string };
      await qc.invalidateQueries({ queryKey: ['tags'] });
      const id = made?.id ?? made?._id;
      if (id) setPicked((cur) => [...cur, String(id)]);
      setQ('');
    } catch (e) {
      showAlert(t('inbox.actionFailed'), describeCrmError(e));
    } finally {
      setCreating(false);
    }
  };
  return (
    <Sheet
      open
      onClose={onClose}
      title={t('inbox.editTags')}
      width={440}
      footer={
        <Button
          title={t('common.save')}
          onPress={() => {
            onClose();
            onSave(picked);
          }}
        />
      }
    >
      <View style={[styles.tagSearch, { backgroundColor: colors.surfaceAlt, borderRadius: radius.md }]}>
        <TextInput
          value={q}
          onChangeText={setQ}
          placeholder={t('tags.searchOrCreate')}
          placeholderTextColor={colors.textFaint}
          autoFocus
          onSubmitEditing={() => (shown.length === 1 && !exact ? toggle(shown[0].id) : !exact && query ? void create() : undefined)}
          style={[styles.tagInput, { color: colors.text }]}
        />
      </View>
      {picked.length ? (
        <Row gap={6} style={{ flexWrap: 'wrap' }}>
          {picked.map((id) => {
            const tg = all.find((x) => x.id === id) ?? known.find((x) => x.id === id);
            if (!tg) return null;
            return <Chip key={id} small label={`${tg.name}  ×`} color={tg.color} selected onPress={() => toggle(id)} />;
          })}
        </Row>
      ) : null}
      {tags.isLoading ? <ActivityIndicator /> : null}
      <View style={{ gap: 1 }}>
        {shown.map((tag) => {
          const on = picked.includes(tag.id);
          return (
            <Pressable
              key={tag.id}
              onPress={() => toggle(tag.id)}
              style={(st) => [styles.tagRow, { borderRadius: radius.sm, backgroundColor: (st as { hovered?: boolean }).hovered ? colors.surfaceAlt : 'transparent' }]}
            >
              <View style={[styles.tagBox, { borderColor: on ? colors.primary : colors.borderStrong, backgroundColor: on ? colors.primary : 'transparent' }]}>
                {on ? <Text style={{ color: colors.onPrimary, fontSize: 11, fontWeight: '900' }}>✓</Text> : null}
              </View>
              <View style={[styles.tagDot, { backgroundColor: tag.color || colors.textFaint }]} />
              <Text variant="caption" style={{ flex: 1, fontWeight: on ? '700' : '500' }}>
                {tag.name}
              </Text>
            </Pressable>
          );
        })}
      </View>
      {query && !exact ? (
        <Button
          variant="secondary"
          size="sm"
          loading={creating}
          title={t('tags.createNamed', { name: q.trim() })}
          onPress={() => void create()}
        />
      ) : null}
      {!tags.isLoading && !all.length && !query ? (
        <Text variant="caption" tone="muted">
          {t('inbox.noTags')}
        </Text>
      ) : null}
    </Sheet>
  );
}

export function ChatInfoSheet({ acct, chat, onClose }: { acct: string; chat: Chat; onClose: () => void }) {
  const { t } = useTranslation();
  const { colors, radius } = useTheme();
  const team = useTeam();
  const channels = useWaChannels();
  const sessions = useQuery({ queryKey: ['inbox', 'sessions', acct, chat.id, 'info'], queryFn: () => inboxFor(acct)?.sessions(chat.id) ?? [] });
  const referrals = useQuery({ queryKey: ['inbox', 'referrals', acct, chat.id], queryFn: () => chatReferrals(acct, chat.id) });
  const meta = chat.chat_metadata;
  const agent = team.data?.find((m) => m.userId === chat.agent);
  const now = sessions.dataUpdatedAt / 1000;
  const blocked = Object.entries(meta?.blocked ?? {})
    .filter(([, v]) => v)
    .map(([k]) => t(`inbox.blocked.${k}`));
  const rows: [string, string][] = [
    [t('inbox.phone'), formatPhone(identifierOf(chat))],
    [t('inbox.assignedTo'), chat.agent ? (agent?.name ?? t('inbox.someone')) : t('inbox.f.assignment_none')],
    [t('inbox.automation'), t(`inbox.auto.${automationState(chat)}`)],
    [t('inbox.f.closed'), meta?.marked_as_done ? t('inbox.done') : meta?.closed ? t('inbox.f.closed_closed') : t('inbox.f.closed_open')],
    ...(blocked.length ? ([[t('inbox.f.block'), blocked.join(', ')]] as [string, string][]) : []),
    ...((chat.tags ?? []).length ? ([[t('inbox.tags'), (chat.tags ?? []).map((x) => x.name).join(', ')]] as [string, string][]) : []),
  ];
  return (
    <Sheet open onClose={onClose} title={t('inbox.chatInfo')}>
      <View style={{ gap: 12 }}>
        {rows.map(([k, v]) => (
          <View key={k} style={styles.kv}>
            <Text tone="muted">{k}</Text>
            <Text variant="bodyStrong" style={{ flexShrink: 1, textAlign: 'right' }}>
              {v}
            </Text>
          </View>
        ))}
        <Text variant="caption" tone="muted">
          {t('inbox.windows')}
        </Text>
        {(channels.data ?? []).map((ch) => {
          const seen = sessions.data?.find((x) => x.channel === ch.id)?.last_seen ?? 0;
          const open = !!seen && now - seen < 86400;
          return (
            <View key={ch.id} style={styles.kv}>
              <Text>{ch.name}</Text>
              <Text variant="caption" tone={open ? 'success' : 'muted'}>
                {open ? t('inbox.windowOpen') : t('inbox.windowClosed')}
              </Text>
            </View>
          );
        })}
        {referrals.data?.length ? (
          <View style={[styles.ad, { backgroundColor: colors.surfaceAlt, borderRadius: radius.md }]}>
            <Text variant="caption" tone="muted">
              {t('inbox.fromAd')}
            </Text>
            {referrals.data.map((r) => {
              const p = r.payload as { headline?: string; body?: string; source_url?: string; source_type?: string };
              return (
                <Pressable key={r.id} disabled={!p.source_url} onPress={() => p.source_url && void Linking.openURL(p.source_url)} style={{ gap: 2 }}>
                  <Row gap={6}>
                    <Text variant="bodyStrong" style={{ flex: 1 }}>
                      {p.headline || p.source_type || t('inbox.ad')}
                    </Text>
                    {p.source_url ? <ExternalLink size={14} color={colors.primary} /> : null}
                  </Row>
                  {p.body ? (
                    <Text variant="caption" tone="muted" numberOfLines={3}>
                      {p.body}
                    </Text>
                  ) : null}
                  <Text variant="micro" tone="faint">
                    {new Date(r.createdAt).toLocaleDateString()}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  tagSearch: { paddingHorizontal: 12, height: 40, justifyContent: 'center' },
  tagInput: { fontSize: 14, height: 38, outlineStyle: 'none' } as never,
  tagRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, paddingHorizontal: 6 },
  tagBox: { width: 18, height: 18, borderRadius: 5, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  tagDot: { width: 9, height: 9, borderRadius: 5 },
  bot: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderWidth: 1 },
  kv: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 12 },
  ad: { padding: 12, gap: 8 },
});
