/** Bot settings panel: what starts it, who it answers (Off / Test / Live), test link, versions and recent activity. */
import * as Clipboard from 'expo-clipboard';
import { Copy, ExternalLink, History, Plus, Trash2 } from 'lucide-react-native';
import { useState, type ReactNode } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui';
import { toast } from '@/lib/toast';
import { uid } from '@/lib/botFlow';
import type { Bot, BotLog, Keyword, Triggers } from '@/services/bots';
import { useTheme } from '@/theme/ThemeProvider';
import { Box, Chips, Hint, Pill } from './StepEditor';

type Props = {
  bot: Bot;
  triggers: Triggers;
  testNumbers: string[];
  channelNumber: string;
  logs: BotLog[];
  stepName: (id?: string) => string;
  onTriggers: (t: Triggers) => void;
  onTestNumbers: (n: string[]) => void;
  onStatus: (s: 'off' | 'test' | 'live') => void;
  onRevert: (v: number) => void;
  onRetry: (n: number) => void;
  onHistory: () => void;
};

export function BotSettings({ bot, triggers, testNumbers, channelNumber, logs, stepName, onTriggers, onTestNumbers, onStatus, onRevert, onRetry, onHistory }: Props) {
  const { colors } = useTheme();
  const [num, setNum] = useState('');
  const status = !bot.enabled ? 'off' : bot.mode;
  const setKw = (id: string, p: Partial<Keyword>) => onTriggers({ ...triggers, keywords: triggers.keywords.map((k) => (k.id === id ? { ...k, ...p } : k)) });
  const firstWord = triggers.keywords.find((k) => k.words.length)?.words[0] ?? '';
  const link = channelNumber ? `https://wa.me/${channelNumber.replace(/\D/g, '')}${firstWord ? `?text=${encodeURIComponent(firstWord)}` : ''}` : '';

  return (
    <View style={{ gap: 14 }}>
      <Card title="Who it answers">
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {(['off', 'test', 'live'] as const).map((s) => (
            <Pressable
              key={s}
              onPress={() => onStatus(s)}
              style={[styles.seg, { borderColor: status === s ? (s === 'live' ? colors.success : s === 'test' ? colors.warning : colors.textMuted) : colors.border, backgroundColor: status === s ? (s === 'live' ? colors.successSoft : s === 'test' ? colors.warningSoft : colors.surfaceAlt) : colors.surface }]}
            >
              <Text variant="caption" weight="700">{s === 'off' ? 'Off' : s === 'test' ? 'Test' : 'Live'}</Text>
              <Text variant="micro" tone="muted" center>{s === 'off' ? 'Not answering' : s === 'test' ? 'Test numbers only' : 'Everyone'}</Text>
            </Pressable>
          ))}
        </View>
        {!bot.publishedAt ? <Hint>Publish the bot first; it then runs the published version, never the draft.</Hint> : bot.hasChanges ? <Hint>You have changes that are not published yet. The bot keeps running the last published version.</Hint> : null}
      </Card>

      <Card title="Test numbers">
        <View style={styles.wrap}>
          {testNumbers.map((n) => (
            <View key={n} style={[styles.chip, { backgroundColor: colors.surfaceAlt }]}>
              <Text variant="caption">+{n}</Text>
              <Pressable onPress={() => onTestNumbers(testNumbers.filter((x) => x !== n))} hitSlop={6}><Trash2 size={13} color={colors.danger} /></Pressable>
            </View>
          ))}
        </View>
        <View style={{ flexDirection: 'row', gap: 6 }}>
          <Box style={{ flex: 1 }} value={num} placeholder="e.g. 919876543210" keyboard="numeric" onChangeText={(v) => setNum(v.replace(/\D/g, ''))} />
          <Pressable
            onPress={() => { const d = num.length === 10 ? `91${num}` : num; if (d.length >= 11 && !testNumbers.includes(d)) onTestNumbers([...testNumbers, d].slice(0, 10)); setNum(''); }}
            style={[styles.add, { backgroundColor: colors.primary }]}
          >
            <Plus size={16} color="#fff" />
          </Pressable>
        </View>
        {link ? (
          <View style={{ gap: 6 }}>
            <Hint>To test: switch to Test, then from a test number open this link (or send “{firstWord || 'your keyword'}” to {channelNumber}).</Hint>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <SmallAction icon={<Copy size={13} color={colors.primary} />} label="Copy test link" onPress={() => { void Clipboard.setStringAsync(link); toast('Test link copied'); }} />
              <SmallAction icon={<ExternalLink size={13} color={colors.primary} />} label="Open in WhatsApp" onPress={() => void Linking.openURL(link)} />
            </View>
          </View>
        ) : null}
      </Card>

      <Card title="Starts when someone sends">
        {triggers.keywords.map((k) => (
          <View key={k.id} style={[styles.kw, { borderColor: colors.border }]}>
            <Chips value={k.match} options={[['is', 'Exactly'], ['contains', 'Contains'], ['starts', 'Starts with']]} onChange={(m) => setKw(k.id, { match: m as Keyword['match'] })} />
            <WordsBox words={k.words} onChange={(words) => setKw(k.id, { words })} />
            {triggers.keywords.length > 1 ? (
              <Pressable onPress={() => onTriggers({ ...triggers, keywords: triggers.keywords.filter((x) => x.id !== k.id) })} style={{ alignSelf: 'flex-end' }}>
                <Text variant="micro" tone="danger" weight="600">Remove</Text>
              </Pressable>
            ) : null}
          </View>
        ))}
        <Pressable onPress={() => onTriggers({ ...triggers, keywords: [...triggers.keywords, { id: uid('k'), match: 'contains', words: [] }] })} style={{ flexDirection: 'row', gap: 4, alignItems: 'center' }}>
          <Plus size={14} color={colors.primary} />
          <Text variant="caption" tone="primary" weight="600">Add keyword rule</Text>
        </Pressable>
        <Hint>Capital letters and punctuation are ignored. A keyword always starts the bot again from the first step.</Hint>
        <Toggle on={triggers.fallback} label="Default reply" sub="Runs when a message matches no keyword and no bot is waiting for an answer" onPress={() => onTriggers({ ...triggers, fallback: !triggers.fallback, anyMessage: false })} />
        {triggers.fallback ? (
          <Chips value={String(triggers.fallbackEvery)} options={[['0', 'Every time'], ['60', 'Once an hour'], ['1440', 'Once a day'], ['10080', 'Once a week']]} onChange={(v) => onTriggers({ ...triggers, fallbackEvery: Number(v) })} />
        ) : null}
        <Toggle on={triggers.anyMessage} label="Any message" sub="Every message that isn't an answer starts this bot (use with care)" onPress={() => onTriggers({ ...triggers, anyMessage: !triggers.anyMessage, fallback: false })} />
      </Card>

      <Card title="If sending fails">
        <Chips value={String(bot.retry ?? 1)} options={[['0', 'Don’t retry'], ['1', 'Retry once'], ['2', '2 times'], ['3', '3 times'], ['5', '5 times']]} onChange={(v) => onRetry(Number(v))} />
        <Hint>Only temporary problems are retried (WhatsApp busy, timeouts, webhook down), after 2, 5, 15, 30 and 60 minutes. Every failure and its reason shows in the run history.</Hint>
      </Card>

      <Card title="Versions">
        {bot.versions.length ? (
          [...bot.versions].reverse().map((v, i) => (
            <View key={v.v} style={[styles.ver, { borderColor: colors.border }]}>
              <History size={14} color={colors.textMuted} />
              <View style={{ flex: 1 }}>
                <Text variant="caption" weight="600">Version {v.v}{i === 0 ? ' · live' : ''}</Text>
                <Text variant="micro" tone="muted">{new Date(v.at).toLocaleString([], { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })} · {v.steps} steps</Text>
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
          <History size={14} color={colors.primary} />
          <Text variant="caption" tone="primary" weight="700">Open the run history: every conversation, step by step</Text>
        </Pressable>
        {logs.length ? (
          logs.slice(0, 25).map((l, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: 8 }}>
              <Text variant="micro" tone="faint" style={{ width: 64 }}>{new Date(l.t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</Text>
              <Text variant="micro" style={{ flex: 1 }} tone={/fail|error|stopped/.test(l.ev) ? 'danger' : 'default'}>
                {l.n ? `…${l.n.slice(-4)} ` : ''}
                {EV[l.ev] ?? l.ev}
                {l.step ? ` · ${stepName(l.step)}` : ''}
                {l.x ? ` · “${l.x}”` : ''}
                {l.v ? ` ${l.v}` : ''}
                {l.err ? ` · ${l.err}` : ''}
              </Text>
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
};

/** Keeps the text exactly as typed; the words are what's between the commas. */
function WordsBox({ words, onChange }: { words: string[]; onChange: (w: string[]) => void }) {
  const [raw, setRaw] = useState(words.join(', '));
  return (
    <Box
      value={raw}
      placeholder="Words, separated by commas: hi, hello, menu"
      onChangeText={(v) => { setRaw(v); onChange(v.split(',').map((w) => w.trim()).filter(Boolean)); }}
    />
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Text variant="caption" weight="700" style={{ textTransform: 'uppercase', letterSpacing: 0.4, color: colors.textMuted }}>{title}</Text>
      {children}
    </View>
  );
}
function Toggle({ on, label, sub, onPress }: { on: boolean; label: string; sub: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 }}>
      <View style={[styles.sw, { backgroundColor: on ? colors.primary : colors.borderStrong }]}>
        <View style={[styles.knob, { marginLeft: on ? 18 : 2 }]} />
      </View>
      <View style={{ flex: 1 }}>
        <Text variant="caption" weight="600">{label}</Text>
        <Text variant="micro" tone="muted">{sub}</Text>
      </View>
    </Pressable>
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
  knob: { width: 18, height: 18, borderRadius: 9, backgroundColor: '#fff' },
  act: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
});
