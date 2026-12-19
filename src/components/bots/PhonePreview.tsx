/**
 * Live phone preview: plays the draft in the browser like a WhatsApp chat.
 * Nothing is sent; waits are skipped and webhooks are only noted.
 */
import { FileText, ExternalLink, List, RotateCcw, Send, Video } from 'lucide-react-native';
import { useRef, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Text } from '@/components/ui';
import { simAnswer, simRun, uid, type SimBubble, type SimState } from '@/lib/botFlow';
import type { Flow } from '@/services/bots';
import { TRIGGER_DEF } from './catalog';
import { useTheme } from '@/theme/ThemeProvider';

/** The customer's first message in the preview: the keyword that starts this bot, or what starts it. */
function opener(flow: Flow): string {
  const ts = flow.triggers ?? [];
  const t = ts.find((x) => x.next === flow.start) ?? ts[0];
  if (!t) return 'Hi';
  if (t.kind === 'keyword') return t.words?.find((w) => w.trim()) ?? 'Hi';
  return `(Starts when: ${TRIGGER_DEF[t.kind]?.label ?? t.kind.replace(/_/g, ' ')})`;
}
const fresh = (): SimState => ({ step: null, wait: null, vars: { _name: 'Priya Sharma', _number: '919876543210' }, ended: true });

export function PhonePreview({ flow, botName, onStep }: { flow: Flow; botName: string; onStep?: (id: string | null) => void }) {
  const { colors, scheme } = useTheme();
  const inputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const [first] = useState(() => simRun(flow, fresh(), flow.start));
  const [st, setSt] = useState<SimState>(first.st);
  const [chat, setChat] = useState<SimBubble[]>(() => [{ id: 'hello', from: 'me', text: opener(flow) }, ...first.out]);
  const [text, setText] = useState('');
  const [openList, setOpenList] = useState<string | null>(null);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const restart = () => {
    const r = simRun(flow, fresh(), flow.start);
    setSt(r.st);
    setChat([{ id: 'hello', from: 'me', text: opener(flow) }, ...r.out]);
    onStep?.(r.st.step);
  };

  const say = (t: string) => {
    if (!t.trim()) return;
    setText('');
    setOpenList(null);
    const me: SimBubble = { id: uid('me'), from: 'me', text: t };
    if (st.ended || !st.wait) {
      setChat((c) => [...c, me, { id: uid('n'), from: 'note', text: 'The bot has finished. Tap ↺ to start again.' }]);
      return;
    }
    const r = simAnswer(flow, st, t);
    setSt(r.st);
    setChat((c) => [...c, me, ...r.out]);
    onStep?.(r.st.step);
  };

  const wall = scheme === 'dark' ? '#0B141A' : '#EFE7DD';
  const inBub = scheme === 'dark' ? '#202C33' : '#FFFFFF';
  const outBub = scheme === 'dark' ? '#005C4B' : '#D9FDD3';
  const lastBot = [...chat].reverse().find((b) => b.from === 'bot' && (b.buttons?.length || b.list)) ?? [...chat].reverse().find((b) => b.from === 'bot');

  return (
    <View style={[styles.phone, { borderColor: scheme === 'dark' ? '#2a3942' : '#1f2937' }]}>
      <View style={[styles.top, { backgroundColor: '#075E54' }]}>
        <View style={styles.avatar}><Text style={{ color: '#fff', fontWeight: '700' }}>{botName.slice(0, 1).toUpperCase() || 'B'}</Text></View>
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong" style={{ color: '#fff' }} numberOfLines={1}>{botName || 'Your bot'}</Text>
          <Text variant="micro" style={{ color: '#d1fae5' }}>preview · nothing is sent</Text>
        </View>
        <Pressable onPress={restart} hitSlop={8} accessibilityRole="button" accessibilityLabel="Start the preview again"><RotateCcw size={18} color="#fff" /></Pressable>
      </View>
      <ScrollView ref={scroll} style={{ flex: 1, backgroundColor: wall }} contentContainerStyle={{ padding: 10, gap: 6 }} onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}>
        {chat.map((b) =>
          b.from === 'note' ? (
            <View key={b.id} style={[styles.note, { backgroundColor: scheme === 'dark' ? '#1f2c34' : '#FFF5C4' }]}>
              <Text variant="micro" style={{ color: scheme === 'dark' ? '#e9edef' : '#54400b' }}>{b.text}</Text>
            </View>
          ) : (
            <View key={b.id} style={{ alignSelf: b.from === 'me' ? 'flex-end' : 'flex-start', maxWidth: '86%', gap: 3 }}>
              <Pressable onPress={() => b.step && onStep?.(b.step)} style={[styles.bub, { backgroundColor: b.from === 'me' ? outBub : inBub }, b.from === 'me' ? { borderTopRightRadius: 2 } : { borderTopLeftRadius: 2 }]}>
                {b.media ? (
                  b.media.kind === 'image' && b.media.url ? (
                    <Image source={{ uri: b.media.url }} style={styles.img} resizeMode="cover" />
                  ) : (
                    <View style={[styles.file, { backgroundColor: colors.surfaceAlt }]}>
                      {b.media.kind === 'video' ? <Video size={16} color={colors.textMuted} /> : <FileText size={16} color={colors.textMuted} />}
                      <Text variant="micro" tone="muted" numberOfLines={1} style={{ flex: 1 }}>{b.media.url ? b.media.url.split('/').pop() : `${b.media.kind} (no link yet)`}</Text>
                    </View>
                  )
                ) : null}
                {b.text ? <Text style={{ fontSize: 14, lineHeight: 19, color: colors.text }}>{b.text}</Text> : !b.media ? <Text variant="micro" tone="faint">(empty message)</Text> : null}
                {b.cta ? (
                  <View style={[styles.btnRow, { borderTopColor: colors.border }]}>
                    <ExternalLink size={13} color="#0284C7" />
                    <Text variant="caption" style={{ color: '#0284C7', fontWeight: '600' }}>{b.cta.title || 'Open'}</Text>
                  </View>
                ) : null}
                {b.list ? (
                  <Pressable onPress={() => setOpenList(openList === b.id ? null : b.id)} style={[styles.btnRow, { borderTopColor: colors.border }]}>
                    <List size={13} color="#0284C7" />
                    <Text variant="caption" style={{ color: '#0284C7', fontWeight: '600' }}>{b.list.button}</Text>
                  </Pressable>
                ) : null}
              </Pressable>
              {b.buttons?.map((t, i) => (
                <Pressable key={i} disabled={b !== lastBot} onPress={() => say(t)} style={[styles.reply, { backgroundColor: inBub, opacity: b === lastBot ? 1 : 0.6 }]}>
                  <Text variant="caption" style={{ color: '#0284C7', fontWeight: '600' }}>{t || 'Button'}</Text>
                </Pressable>
              ))}
              {b.list && openList === b.id
                ? b.list.rows.map((t, i) => (
                    <Pressable key={i} onPress={() => say(t)} style={[styles.reply, { backgroundColor: inBub, alignItems: 'flex-start' }]}>
                      <Text variant="caption" style={{ color: colors.text }}>◯ {t || 'Option'}</Text>
                    </Pressable>
                  ))
                : null}
            </View>
          ),
        )}
      </ScrollView>
      <View style={[styles.bar, { backgroundColor: scheme === 'dark' ? '#1f2c34' : '#F0F2F5' }]}>
        <TextInput ref={inputRef} blurOnSubmit={false} value={text} onChangeText={setText} onSubmitEditing={() => say(text)} placeholder="Type a reply…" placeholderTextColor={colors.textFaint} style={[styles.input, { backgroundColor: inBub, color: colors.text }]} />
        <Pressable onPress={() => { say(text); inputRef.current?.focus(); }} style={styles.send}><Send size={16} color="#fff" /></Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  phone: { width: '100%', maxWidth: 340, alignSelf: 'center', height: 560, borderRadius: 28, borderWidth: 8, overflow: 'hidden' },
  top: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 10 },
  avatar: { width: 32, height: 32, borderRadius: 16, backgroundColor: '#25D366', alignItems: 'center', justifyContent: 'center' },
  note: { alignSelf: 'center', borderRadius: 8, paddingHorizontal: 8, paddingVertical: 3, maxWidth: '90%' },
  bub: { borderRadius: 10, paddingHorizontal: 9, paddingVertical: 6, gap: 4 },
  img: { width: 220, height: 140, borderRadius: 8, backgroundColor: '#ccc' },
  file: { flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 8, padding: 8, width: 200 },
  btnRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 6, marginTop: 2 },
  reply: { borderRadius: 10, paddingVertical: 8, paddingHorizontal: 10, alignItems: 'center' },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 6, padding: 8 },
  input: { flex: 1, borderRadius: 20, paddingHorizontal: 14, paddingVertical: 8, fontSize: 14 },
  send: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#00A884', alignItems: 'center', justifyContent: 'center' },
});
