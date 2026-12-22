/** Bot settings panel: what starts it, who it answers (Off / Test / Live), test link, versions and recent activity. */
import * as Clipboard from 'expo-clipboard';
import { Copy, ExternalLink, History, Plus, Trash2 } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui';
import { dayLabel } from '@/lib/botFlow';
import { toast } from '@/lib/toast';
import type { Bot, BotLog } from '@/services/bots';
import { useTheme } from '@/theme/ThemeProvider';
import { Box, Chips, Hint, Pill } from './StepEditor';

type Props = {
  bot: Bot;
  testWord: string;
  testNumbers: string[];
  channelNumber: string;
  logs: BotLog[];
  stepName: (id?: string) => string;
  onTestNumbers: (n: string[]) => void;
  onStatus: (s: 'off' | 'test' | 'live') => void;
  onRevert: (v: number) => void;
  onRetry: (n: number) => void;
  onHistory: () => void;
};

export function BotSettings({ bot, testWord, testNumbers, channelNumber, logs, stepName, onTestNumbers, onStatus, onRevert, onRetry, onHistory }: Props) {
  const { colors } = useTheme();
  const [num, setNum] = useState('');
  const status = !bot.enabled ? 'off' : bot.mode;
  const firstWord = testWord;
  // Newest first, whatever order they arrive in.
  const recent = [...logs].sort((a, b) => new Date(b.t).getTime() - new Date(a.t).getTime()).slice(0, 25);
  const link = channelNumber ? `https://wa.me/${channelNumber.replace(/\D/g, '')}${firstWord ? `?text=${encodeURIComponent(firstWord)}` : ''}` : '';

  return (
    <View style={{ gap: 14 }}>
      <Card title="Who it answers">
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {(['off', 'test', 'live'] as const).map((s) => (
            <Pressable
              key={s}
              onPress={() => onStatus(s)}
              accessibilityRole="radio"
              accessibilityState={{ selected: status === s }}
              accessibilityLabel={s === 'off' ? 'Off: not answering anyone' : s === 'test' ? 'Test: only your test numbers' : 'Live: all your customers'}
              style={[styles.seg, { borderColor: status === s ? (s === 'live' ? colors.success : s === 'test' ? colors.warning : colors.textMuted) : colors.border, backgroundColor: status === s ? (s === 'live' ? colors.successSoft : s === 'test' ? colors.warningSoft : colors.surfaceAlt) : colors.surface }]}
            >
              <Text variant="caption" weight="700">{s === 'off' ? 'Off' : s === 'test' ? 'Test' : 'Live'}</Text>
              <Text variant="micro" tone="muted" center>{s === 'off' ? 'Not answering anyone' : s === 'test' ? 'Only your test numbers' : 'All your customers'}</Text>
            </Pressable>
          ))}
        </View>
        {!bot.publishedAt ? <Hint>Publish the bot first; it then runs the published version, never the draft.</Hint> : bot.hasChanges ? <Hint>You have changes that are not published yet. The bot keeps running the last published version.</Hint> : null}
      </Card>

      <Card title="Test numbers">
        <Hint>In Test mode only these numbers get the bot's replies, so you can try it from your own phone before customers see it.</Hint>
        <View style={styles.wrap}>
          {testNumbers.map((n) => (
            <View key={n} style={[styles.chip, { backgroundColor: colors.surfaceAlt }]}>
              <Text variant="caption">+{n}</Text>
              <Pressable onPress={() => onTestNumbers(testNumbers.filter((x) => x !== n))} hitSlop={6} accessibilityRole="button" accessibilityLabel={`Remove the test number +${n}`}><Trash2 size={13} color={colors.danger} /></Pressable>
            </View>
          ))}
        </View>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <Box style={{ flex: 1 }} value={num} placeholder="Your WhatsApp number, e.g. 98765 43210" keyboard="numeric" onChangeText={(v) => setNum(v.replace(/\D/g, ''))} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add this test number"
            onPress={() => {
              const d = num.length === 10 ? `91${num}` : num.length === 11 && num.startsWith('0') ? `91${num.slice(1)}` : num;
              if (d.length < 11 || d.length > 15) { toast('Type a 10-digit mobile number (or with the country code, like 91…)'); return; }
              if (testNumbers.includes(d)) { toast('That number is already a test number'); setNum(''); return; }
              if (testNumbers.length >= 10) { toast('Up to 10 test numbers'); return; }
              onTestNumbers([...testNumbers, d]); setNum(''); toast(`+${d} added`);
            }}
            style={[styles.add, { backgroundColor: colors.primary }]}
          >
            <Plus size={16} color={colors.onPrimary} />
          </Pressable>
        </View>
        {link ? (
          <View style={{ gap: 6 }}>
            <Hint>{firstWord ? <>To test: switch to Test, then from a test number open this link (or send “{firstWord}” to {channelNumber}).</> : <>To test: switch to Test, then from a test number send a message to {channelNumber} that would start this bot.</>}</Hint>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <SmallAction icon={<Copy size={13} color={colors.primaryText} />} label="Copy test link" onPress={() => { void Clipboard.setStringAsync(link); toast('Test link copied'); }} />
              <SmallAction icon={<ExternalLink size={13} color={colors.primaryText} />} label="Open in WhatsApp" onPress={() => void Linking.openURL(link)} />
            </View>
          </View>
        ) : null}
      </Card>

      <Card title="If sending fails">
        <Chips value={String(bot.retry ?? 1)} options={[['0', 'Don’t retry'], ['1', 'Retry once'], ['2', '2 times'], ['3', '3 times'], ['5', '5 times']]} onChange={(v) => onRetry(Number(v))} />
        <Hint>Only temporary problems are retried (WhatsApp busy, slow network, another app not answering), after 2, 5, 15, 30 and 60 minutes. Every failure and its reason shows in the run history.</Hint>
      </Card>

      <Card title="Versions">
        {bot.versions.length ? (
          [...bot.versions].reverse().map((v, i) => (
            <View key={v.v} style={[styles.ver, { borderColor: colors.border }]}>
              <History size={14} color={colors.textMuted} />
              <View style={{ flex: 1 }}>
                <Text variant="caption" weight="600">Version {v.v}{i === 0 ? ' · published (the one that runs)' : ''}</Text>
                <Text variant="micro" tone="muted">{new Date(v.at).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })} · {v.steps} step{v.steps === 1 ? "" : "s"}</Text>
              </View>
              <Pill label="Restore to draft" onPress={() => onRevert(v.v)} />
            </View>
          ))
        ) : (
          <Hint>Each Publish saves a version you can go back to.</Hint>
        )}
      </Card>

      <Card title="Recent activity">
        <Pressable onPress={onHistory} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <History size={14} color={colors.primaryText} />
          <Text variant="caption" tone="primary" weight="700">Open the run history: every conversation, step by step</Text>
        </Pressable>
        {logs.length ? (
          recent.map((l, i) => (
            <View key={i} style={{ gap: 4 }}>
              {/* A day heading whenever the day changes, so times from different days are never mixed up. */}
              {i === 0 || dayLabel(l.t) !== dayLabel(recent[i - 1].t) ? <Text variant="micro" weight="700" tone="muted" style={{ marginTop: i ? 6 : 0 }}>{dayLabel(l.t)}</Text> : null}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Text variant="micro" tone="faint" style={{ width: 64 }}>{new Date(l.t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</Text>
              <Text variant="micro" style={{ flex: 1 }} tone={/fail|error|stopped/.test(l.ev) ? 'danger' : 'default'}>
                {l.n ? `…${l.n.slice(-4)} ` : ''}
                {EV[l.ev] ?? l.ev.replace(/_/g, ' ')}
                {l.step ? ` · ${stepName(l.step)}` : ''}
                {l.x ? ` · ${plainX(l.x)}` : ''}
                {l.v ? ` ${l.v}` : ''}
                {l.err ? ` · ${l.err}` : ''}
              </Text>
            </View>
            </View>
          ))
        ) : (
          <Hint>Nothing yet. Every start, tap, answer and error shows here.</Hint>
        )}
      </Card>
    </View>
  );
}

const EV: Record<string, string> = {
  start: 'started',
  end: 'finished',
  tap: 'tapped',
  answer: 'answered',
  human: 'handed to a human',
  expired: 'no reply, ended',
  send_failed: 'message failed',
  action_failed: 'action failed',
  loop_stopped: 'stopped a loop',
  published: 'published version',
  on_test: 'switched to Test',
  on_live: 'switched to Live',
  off: 'switched off',
  error: 'error',
  retry: 'retried',
  rerun: 're-ran',
  send_retried: 'a message hit a hiccup and was sent again',
  ai_fallback: "the AI didn't answer in time, so the customer got your hand-over message",
  bot_generated: 'bot made from a description',
  bot_edited_by_ai: 'bot changed with a prompt',
  generate_failed: "couldn't make a bot from the description",
  locked: 'locked', unlocked: 'unlocked', all_off: 'all bots paused', all_on: 'bots resumed',
  copied_in: 'copied from another number', schedule: 'scheduled start', agent_returned: 'back from the AI agent',
};
/** A start's reason in plain words: “keyword: hi” → “typed “hi””, “from_bot: …” → “from another bot”. */
const START_KIND: Record<string, string> = { keyword: 'typed', from_bot: 'from another bot', any: 'any message', default: 'nothing else matched', no_match: 'nothing else matched', new_contact: 'first message', first_daily: 'first message today', ctwa: 'came from an ad', template_button: 'tapped a broadcast button', media_received: 'sent a file', webhook: 'another app', order: 'store order', schedule: 'schedule', sla: 'no reply from the team', date_based: 'a date', tag_added: 'tag added', tag_removed: 'tag removed', field_changed: 'field changed', chat_closed: 'chat closed', chat_opened: 'chat reopened', agent_assigned: 'chat assigned', optout: 'sent STOP', incoming_call: 'WhatsApp call', missed_call: 'missed call', phone_received: 'sent a phone number', sheet_row: 'new sheet row', template_delivered: 'message delivered' };
function plainX(x: string) {
  const m = /^([a-z_]+): ([\s\S]*)$/.exec(x);
  if (!m || !START_KIND[m[1]]) return `“${x}”`;
  if (m[1] === 'from_bot') return START_KIND.from_bot;
  return `${START_KIND[m[1]]}${m[2] && m[2] !== '(webhook)' && m[2] !== '(schedule)' ? ` “${m[2]}”` : ''}`;
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Text variant="caption" weight="700" style={{ color: colors.textMuted }}>{title}</Text>
      {children}
    </View>
  );
}
function SmallAction({ icon, label, onPress }: { icon: ReactNode; label: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} style={[styles.act, { backgroundColor: colors.primarySoft }]}>
      {icon}
      <Text variant="micro" tone="primary" weight="700">{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 10 },
  seg: { flex: 1, borderWidth: 1.5, borderRadius: 12, paddingVertical: 8, alignItems: 'center', gap: 2 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  add: { width: 40, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  kw: { borderWidth: 1, borderRadius: 10, padding: 10, gap: 8 },
  ver: { flexDirection: 'row', alignItems: 'center', gap: 8, borderBottomWidth: StyleSheet.hairlineWidth, paddingBottom: 8 },
  sw: { width: 38, height: 22, borderRadius: 11, justifyContent: 'center' },
  knob: { width: 18, height: 18, borderRadius: 9, },
  act: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
});
