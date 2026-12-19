/**
 * "Test my bot": the server plays the bot's draft like real customers would (every button,
 * right and wrong answers, no reply, plus AI-written customers when AI is connected).
 * Nothing is sent on WhatsApp and no other app is called.
 *
 * For other screens (e.g. Build with AI): `useSelfTest`, `runSelfTestOnce`, `selfTestLine`
 * and `<SelfTestPanel>` can be used on their own.
 */
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronRight, ClipboardCheck, LocateFixed, RotateCcw, XCircle } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, View } from 'react-native';

import { Button, Sheet, Text } from '@/components/ui';
import type { Flow, SelfTestJourney, SelfTestView } from '@/services/bots';
import { keyOf, runSelfTestOnce } from './SelfTestRun';

export { runSelfTestOnce, selfTestLine } from './SelfTestRun';
import { useTheme } from '@/theme/ThemeProvider';

/** Test state for one bot. `current(flow)` says whether the last result is for this exact draft. */
export function useSelfTest(channelId: string | null | undefined, botId: string) {
  const [view, setView] = useState<SelfTestView | null>(null);
  const [error, setError] = useState('');
  const [tested, setTested] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  const run = useCallback(async (flow: Flow, ai = true) => {
    if (!channelId) return null;
    setError('');
    setView((v) => ({ running: true, stage: 'paths', error: '', result: v?.result ?? null }));
    const k = keyOf(flow);
    try {
      const r = await runSelfTestOnce(channelId, botId, flow, { ai, onProgress: (v) => { if (alive.current) setView(v); } });
      if (alive.current) setTested(k);
      return r;
    } catch (e) {
      if (alive.current) { setError((e as Error).message || 'The test could not run. Please try again.'); setView((v) => (v ? { ...v, running: false } : v)); }
      return null;
    }
  }, [channelId, botId]);
  const result = view?.result ?? null;
  const current = useCallback((flow: Flow) => !!result && !view?.running && tested === keyOf(flow), [result, view?.running, tested]);
  return { view, result, running: !!view?.running, stage: view?.stage ?? '', error, run, current };
}
export type SelfTestState = ReturnType<typeof useSelfTest>;

/** The small "Test my bot" button for a header. Shows the last result for this draft. */
export function SelfTestButton({ test, flow, onPress }: { test: SelfTestState; flow: Flow; onPress: () => void }) {
  const { colors } = useTheme();
  const cur = test.current(flow) ? test.result : null;
  const tone = test.running ? colors.primary : cur ? (cur.stuck ? colors.danger : colors.success) : colors.text;
  const label = test.running ? 'Testing…' : cur ? (cur.stuck ? `${cur.stuck} stuck` : `${cur.worked}/${cur.total} worked`) : 'Test my bot';
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel="Test my bot like a real customer" {...(Platform.OS === 'web' ? ({ title: 'Play your bot like real customers would (nothing is sent)' } as object) : {})} style={[styles.pill, { borderColor: cur?.stuck ? colors.danger : colors.border, backgroundColor: cur ? tone + '14' : 'transparent' }]}>
      {test.running ? <ActivityIndicator size="small" color={colors.primary} /> : cur ? (cur.stuck ? <XCircle size={15} color={tone} /> : <CheckCircle2 size={15} color={tone} />) : <ClipboardCheck size={15} color={tone} />}
      <Text variant="caption" weight="700" style={{ color: tone }}>{label}</Text>
    </Pressable>
  );
}

/**
 * The results: every customer journey with ✓ or ✗, the chat, and how to fix it.
 * With `onPublish` it is the publish dialog: it recommends testing first and warns
 * strongly when a journey got stuck, but never blocks publishing.
 */
export function SelfTestPanel({ open, onClose, test, flow, onOpenStep, onPublish }: { open: boolean; onClose: () => void; test: SelfTestState; flow: Flow; onOpenStep?: (stepId: string) => void; onPublish?: () => void }) {
  const { colors } = useTheme();
  const [openId, setOpenId] = useState<string | null>(null);
  const cur = test.current(flow);
  const r = test.result;
  const shown = r;
  const stale = !!r && !cur && !test.running;
  const list = shown ? [...shown.journeys].sort((a, b) => Number(a.ok) - Number(b.ok)) : [];
  const again = () => { void test.run(flow); };

  const footer = (
    <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
      <View style={{ flex: 1, minWidth: 140 }}>
        <Button variant={onPublish && cur ? 'outline' : 'primary'} icon={<RotateCcw size={16} color={onPublish && cur ? colors.text : colors.onPrimary} />} loading={test.running} disabled={test.running} onPress={again}>
          {r ? 'Run again' : 'Test my bot'}
        </Button>
      </View>
      {onPublish ? (
        <View style={{ flex: 1, minWidth: 140 }}>
          <Button variant={cur && r?.stuck ? 'danger' : cur ? 'primary' : 'ghost'} disabled={test.running} onPress={onPublish}>
            {cur && r?.stuck ? 'Publish anyway' : cur ? 'Publish' : 'Publish without testing'}
          </Button>
        </View>
      ) : null}
    </View>
  );

  return (
    <Sheet open={open} onClose={() => { setOpenId(null); onClose(); }} title={onPublish ? 'Before you publish' : 'Test my bot'} subtitle="Pretend customers try every button and answer. Nothing is sent on WhatsApp and no other app is used." footer={footer} width={640}>
      <View style={{ gap: 10 }}>
        {onPublish && !r && !test.running ? (
          <View style={[styles.banner, { backgroundColor: colors.primarySoft }]}>
            <ClipboardCheck size={18} color={colors.primaryText} />
            <Text variant="caption" style={{ flex: 1 }}>We recommend a quick test first: it finds buttons that lead nowhere, questions that never move on and loops, before your customers do. It takes a few seconds.</Text>
          </View>
        ) : null}
        {test.running ? (
          <View style={[styles.banner, { backgroundColor: colors.surfaceAlt }]}>
            <ActivityIndicator color={colors.primary} />
            <Text variant="caption" style={{ flex: 1 }}>{test.stage === 'ai' ? 'Now pretend customers are chatting in their own words (Hinglish too)…' : 'Tapping every button and answering every question…'}</Text>
          </View>
        ) : null}
        {test.error ? (
          <View style={[styles.banner, { backgroundColor: colors.danger + '14' }]}>
            <AlertTriangle size={18} color={colors.danger} />
            <Text variant="caption" style={{ flex: 1, color: colors.danger }}>{test.error}</Text>
          </View>
        ) : null}
        {shown && !test.running ? (
          <View style={[styles.banner, { backgroundColor: (shown.stuck ? colors.danger : colors.success) + '14' }]}>
            {shown.stuck ? <XCircle size={20} color={colors.danger} /> : <CheckCircle2 size={20} color={colors.success} />}
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="bodyStrong" style={{ color: shown.stuck ? colors.danger : colors.success }}>{shown.summary}</Text>
              {shown.stuck ? <Text variant="caption">{shown.stuck === 1 ? '1 customer got stuck' : `${shown.stuck} customers got stuck`}: they would get no reply or go round in circles. {onPublish ? 'We strongly suggest fixing this before you publish.' : 'See how to fix it below.'}</Text> : <Text variant="caption" tone="muted">Every customer got an answer.</Text>}
              {stale ? <Text variant="micro" tone="warning">You changed the bot after this test. Run it again to check the changes.</Text> : null}
              {shown.aiNote ? <Text variant="micro" tone="muted">{shown.aiNote}</Text> : null}
              {shown.skipped ? <Text variant="micro" tone="muted">Your bot has many paths: the first {shown.total} were tested.</Text> : null}
            </View>
          </View>
        ) : null}
        {list.map((j) => (
          <Journey key={j.id} j={j} open={openId === j.id} onToggle={() => setOpenId((x) => (x === j.id ? null : j.id))} onOpenStep={onOpenStep ? (sid) => { onClose(); onOpenStep(sid); } : undefined} />
        ))}
      </View>
    </Sheet>
  );
}

function Journey({ j, open, onToggle, onOpenStep }: { j: SelfTestJourney; open: boolean; onToggle: () => void; onOpenStep?: (sid: string) => void }) {
  const { colors, scheme } = useTheme();
  const c = j.ok ? (j.tip ? colors.warning : colors.success) : colors.danger;
  const step = j.problem?.step ?? j.tip?.step;
  return (
    <View style={[styles.row, { borderColor: j.ok ? colors.border : colors.danger + '66' }]}>
      <Pressable onPress={onToggle} accessibilityRole="button" accessibilityLabel={`${j.ok ? 'Worked' : 'Stuck'}: ${j.title}. ${open ? 'Hide' : 'Show'} the chat`} style={styles.head}>
        {j.ok ? (j.tip ? <AlertTriangle size={17} color={c} /> : <CheckCircle2 size={17} color={c} />) : <XCircle size={17} color={c} />}
        <View style={{ flex: 1 }}>
          <Text variant="caption" weight="700" numberOfLines={2}>{j.kind === 'ai' ? `Pretend customer: ${j.title}` : j.title}</Text>
          {j.problem ? <Text variant="micro" style={{ color: colors.danger }}>{j.problem.text}</Text> : j.tip ? <Text variant="micro" style={{ color: colors.warning }}>Could be better: {j.tip.text}</Text> : <Text variant="micro" tone="muted">{OUTCOME[j.outcome] ?? 'Worked'}</Text>}
        </View>
        {open ? <ChevronDown size={16} color={colors.textMuted} /> : <ChevronRight size={16} color={colors.textMuted} />}
      </Pressable>
      {j.problem?.fix || j.tip?.fix ? (
        <View style={styles.fix}>
          <Text variant="micro" style={{ flex: 1 }}><Text variant="micro" weight="700">How to fix: </Text>{j.problem?.fix || j.tip?.fix}</Text>
          {step && onOpenStep ? (
            <Pressable onPress={() => onOpenStep(step)} accessibilityRole="button" style={[styles.go, { backgroundColor: colors.primarySoft }]}>
              <LocateFixed size={13} color={colors.primaryText} />
              <Text variant="micro" weight="700" style={{ color: colors.primaryText }}>Go to step</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
      {open ? (
        <View style={[styles.chat, { backgroundColor: scheme === 'dark' ? '#0B141A' : '#EFE7DD' }]}>
          {j.chat.map((m, i) =>
            m.from === 'note' ? (
              <Pressable key={i} disabled={!m.step || !onOpenStep} onPress={() => m.step && onOpenStep?.(m.step)} style={[styles.note, { backgroundColor: scheme === 'dark' ? '#1f2c34' : '#FFF5C4' }]}>
                <Text variant="micro" style={{ color: scheme === 'dark' ? '#e9edef' : '#54400b' }}>{m.text}</Text>
              </Pressable>
            ) : (
              <Pressable key={i} disabled={!m.step || !onOpenStep} onPress={() => m.step && onOpenStep?.(m.step)} style={{ alignSelf: m.from === 'customer' ? 'flex-end' : 'flex-start', maxWidth: '86%', gap: 3 }}>
                <View style={[styles.bub, { backgroundColor: m.from === 'customer' ? (scheme === 'dark' ? '#005C4B' : '#D9FDD3') : scheme === 'dark' ? '#202C33' : '#FFFFFF', opacity: m.silent ? 0.6 : 1 }]}>
                  <Text variant="caption" style={{ fontStyle: m.silent ? 'italic' : 'normal' }}>{m.tap ? `👆 ${m.text}` : m.text}</Text>
                </View>
                {m.buttons?.length ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4 }}>
                    {m.buttons.map((b, k) => (
                      <View key={k} style={[styles.btn, { backgroundColor: scheme === 'dark' ? '#202C33' : '#FFFFFF' }]}>
                        <Text variant="micro" weight="600" style={{ color: '#00A884' }}>{b}</Text>
                      </View>
                    ))}
                  </View>
                ) : null}
              </Pressable>
            ),
          )}
        </View>
      ) : null}
    </View>
  );
}

const OUTCOME: Record<string, string> = {
  finished: 'Worked: the bot answered every message',
  handed_over: 'Worked: handed over to your team',
  agent: 'Worked: your AI agent takes over',
  other_bot: 'Worked: another bot takes over',
  customer_left: 'Worked: the customer stopped replying and the bot closed the chat',
  waiting: 'Worked: the bot is waiting for the customer',
  gave_up: 'The bot stopped after wrong answers',
};

const styles = StyleSheet.create({
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 999, paddingHorizontal: 10, height: 32 },
  banner: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, borderRadius: 12, padding: 12 },
  row: { borderWidth: 1, borderRadius: 12, overflow: 'hidden' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10 },
  fix: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 10, paddingBottom: 10, paddingLeft: 37 },
  go: { flexDirection: 'row', alignItems: 'center', gap: 4, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 5 },
  chat: { padding: 10, gap: 6 },
  note: { alignSelf: 'center', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 4, maxWidth: '92%' },
  bub: { borderRadius: 10, paddingHorizontal: 10, paddingVertical: 6 },
  btn: { borderRadius: 8, paddingHorizontal: 10, paddingVertical: 5 },
});
