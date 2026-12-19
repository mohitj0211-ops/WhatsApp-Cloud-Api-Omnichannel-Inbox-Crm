/** Small building blocks shared by the AI agent pages. */
import { router } from 'expo-router';
import { Plug, Plus, X } from 'lucide-react-native';
import { createContext, useContext, useEffect, useId, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Button, Card, Row, Switch, Text } from '@/components/ui';
import { useTheme } from '@/theme/ThemeProvider';

/** A labelled text box; `lines` makes it a bigger box for longer text. */
export function Field({ label, hint, value, onChange, placeholder, lines = 1, keyboard }: {
  label: string; hint?: string; value: string; onChange: (v: string) => void; placeholder?: string; lines?: number; keyboard?: 'numeric' | 'url' | 'phone-pad';
}) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: 4 }}>
      <Text variant="bodyStrong">{label}</Text>
      {hint ? <Text variant="caption" tone="muted">{hint}</Text> : null}
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={colors.textFaint}
        multiline={lines > 1}
        keyboardType={keyboard === 'numeric' ? 'numeric' : keyboard === 'url' ? 'url' : keyboard === 'phone-pad' ? 'phone-pad' : 'default'}
        autoCapitalize={keyboard ? 'none' : 'sentences'}
        style={[s.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface, minHeight: lines > 1 ? 22 * lines + 16 : 44, textAlignVertical: lines > 1 ? 'top' : 'center' }]}
      />
    </View>
  );
}

/**
 * Text typed in a list box but not added yet. The page counts it as a change and adds it when
 * the owner presses Save, so one tap is enough.
 */
export const PendingLines = createContext<((key: string, commit: (() => void) | null) => void) | null>(null);

/** A list of short lines the user can add to and remove from (goals, rules, keywords…). */
export function Lines({ label, hint, items, onChange, placeholder, max = 20, check, keyboard }: {
  label: string; hint?: string; items: string[]; onChange: (v: string[]) => void; placeholder?: string; max?: number;
  /** Cleans a line before it's added, or says what's wrong with it. */
  check?: (t: string) => { value: string } | { error: string };
  keyboard?: 'phone-pad';
}) {
  const { colors } = useTheme();
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const box = useRef<React.ComponentRef<typeof TextInput>>(null);
  const commit = (refocus: boolean) => {
    let t = text.trim();
    if (!t) return;
    if (check) {
      const r = check(t);
      if ('error' in r) { setErr(r.error); return; }
      t = r.value;
    }
    setErr('');
    if (items.includes(t) || items.length >= max) { setText(''); return; }
    onChange([...items, t]);
    setText('');
    // Stay in the box so the next line can be typed straight away.
    if (refocus) setTimeout(() => box.current?.focus(), 0);
  };
  const add = () => commit(true);
  const report = useContext(PendingLines);
  const key = useId();
  const commitRef = useRef(commit);
  useEffect(() => { commitRef.current = commit; });
  const pending = !!text.trim();
  useEffect(() => {
    report?.(key, pending ? () => commitRef.current(false) : null);
    return () => report?.(key, null);
  }, [report, key, pending]);
  return (
    <View style={{ gap: 6 }}>
      <Text variant="bodyStrong">{label}</Text>
      {hint ? <Text variant="caption" tone="muted">{hint}</Text> : null}
      {items.map((it, i) => (
        <Row key={`${it}-${i}`} style={[s.line, { borderColor: colors.border, backgroundColor: colors.surfaceAlt }]}>
          <Text style={{ flex: 1 }}>{it}</Text>
          <Pressable hitSlop={8} onPress={() => onChange(items.filter((_, j) => j !== i))} accessibilityLabel={`Remove ${it}`}>
            <X size={16} color={colors.textMuted} />
          </Pressable>
        </Row>
      ))}
      {items.length < max ? (
        <Row>
          <TextInput
            ref={box}
            value={text}
            onChangeText={setText}
            onSubmitEditing={add}
            // Typed but not added: keep it when they move on (or press Save).
            onBlur={() => commit(false)}
            keyboardType={keyboard ?? 'default'}
            blurOnSubmit={false}
            placeholder={placeholder}
            placeholderTextColor={colors.textFaint}
            style={[s.input, { flex: 1, color: colors.text, borderColor: colors.border, backgroundColor: colors.surface }]}
          />
          <Button size="sm" variant="secondary" icon={<Plus size={16} color={colors.primaryText} />} title="Add" onPress={add} disabled={!text.trim()} />
        </Row>
      ) : null}
      {err ? <Text variant="caption" tone="danger">{err}</Text> : null}
    </View>
  );
}

/** An on/off row with a plain explanation, and its settings underneath when on. */
export function ToggleCard({ title, body, on, onChange, children, note }: { title: string; body: string; on: boolean; onChange: (v: boolean) => void; children?: ReactNode; note?: string }) {
  return (
    <Card>
      <Row style={{ alignItems: 'flex-start' }}>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="bodyStrong">{title}</Text>
          <Text variant="caption" tone="muted">{body}</Text>
          {note ? <Text variant="caption" tone="warning">{note}</Text> : null}
        </View>
        <Switch value={on} onChange={onChange} />
      </Row>
      {on && children ? <View style={{ gap: 12, marginTop: 12 }}>{children}</View> : null}
    </Card>
  );
}

/** Choose one or more from a list, shown as tappable pills. */
export function Pills<T extends string>({ options, value, onChange, multi }: { options: { value: T; label: string }[]; value: T[]; onChange: (v: T[]) => void; multi?: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={s.pills}>
      {options.map((o) => {
        const on = value.includes(o.value);
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(multi ? (on ? value.filter((v) => v !== o.value) : [...value, o.value]) : [o.value])}
            accessibilityRole={multi ? 'checkbox' : 'radio'}
            accessibilityState={multi ? { checked: on } : { selected: on }}
            style={[s.pill, { borderColor: on ? colors.primary : colors.border, backgroundColor: on ? colors.primarySoft : colors.surface }]}
          >
            <Text variant="caption" style={{ color: on ? colors.primaryText : colors.text, fontWeight: on ? '600' : '400' }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Shown when the channel has no AI provider connected yet. */
/** The AI provider refused (wrong or expired key, no credit…): one plain line and the way to fix it. */
export function AiProblemCard({ text }: { text: string }) {
  const { colors } = useTheme();
  return (
    <Card style={{ borderWidth: 1, borderColor: colors.danger }}>
      <Row style={{ alignItems: 'flex-start' }}>
        <Plug size={20} color={colors.danger} />
        <View style={{ flex: 1, gap: 4 }}>
          <Text variant="bodyStrong">{text}</Text>
          <Text variant="caption" tone="muted">Until it’s fixed, your agents pass chats to your team instead of answering.</Text>
          <Button size="sm" title="Open Connections" style={{ alignSelf: 'flex-start', marginTop: 6 }} onPress={() => router.push('/(app)/bots/meta')} />
        </View>
      </Row>
    </Card>
  );
}

export function NoAiCard() {
  const { colors } = useTheme();
  return (
    <Card style={{ borderWidth: 1, borderColor: colors.warning }}>
      <Row style={{ alignItems: 'flex-start' }}>
        <Plug size={20} color={colors.warning} />
        <View style={{ flex: 1, gap: 4 }}>
          <Text variant="bodyStrong">Connect an AI provider in Connections</Text>
          <Text variant="caption" tone="muted">
            Your agents need an AI provider to think and reply. Add your key once in Bots → Connections and every agent on this channel can use it. Until then you can still set agents up.
          </Text>
          <Button size="sm" title="Open Connections" style={{ alignSelf: 'flex-start', marginTop: 6 }} onPress={() => router.push('/(app)/bots/meta')} />
        </View>
      </Row>
    </Card>
  );
}

export const MODE_LABEL = { off: 'Off', test: 'Test', live: 'Live' } as const;
export const modeColor = (mode: string, c: { success: string; warning: string; textFaint: string }) => (mode === 'live' ? c.success : mode === 'test' ? c.warning : c.textFaint);

const s = StyleSheet.create({
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 },
  line: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 8 },
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  pill: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8, minHeight: 38, justifyContent: 'center' },
});

/** A WhatsApp number with country code: 10-digit Indian numbers get 91 in front. */
export const checkPhone = (t: string): { value: string } | { error: string } => {
  let d = t.replace(/[^0-9]/g, '').replace(/^00/, '');
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  if (d.length === 10) d = `91${d}`;
  if (d.length < 11 || d.length > 15) return { error: 'Enter the full WhatsApp number with country code, for example 919876543210.' };
  return { value: d };
};

const noSubscribe = () => () => {};
/**
 * False while the web page is being rendered on the server and while it hydrates, true after.
 * Pages that show saved data (from the phone's cache) render a placeholder first, so the first
 * render in the browser matches the server's HTML (no hydration mismatch).
 */
export const useIsClient = () => useSyncExternalStore(noSubscribe, () => true, () => false);
