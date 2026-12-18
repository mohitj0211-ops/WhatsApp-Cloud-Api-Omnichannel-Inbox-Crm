/**
 * "/" quick replies for any text box: type `/` (optionally followed by part of
 * a reply's name) and matching replies appear; picking one hands it back.
 * "New reply" at the bottom opens the editor, named after what was typed.
 */
import { router } from 'expo-router';
import { MessagesSquare, Plus, Zap } from 'lucide-react-native';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui';
import { useQuickReplies } from '@/hooks/queries';
import { P } from '@/lib/permissions';
import type { QuickReply } from '@/services/crm/quickReplies';
import { useCan } from '@/stores/auth';
import { useTheme } from '@/theme/ThemeProvider';

/** The `/word` being typed at the end of the text, if any. */
export const slashQuery = (text: string): string | null => {
  const m = /(?:^|\s)\/([\w-]*)$/.exec(text);
  return m ? m[1].toLowerCase() : null;
};

/** Replaces the trailing `/word` with the reply text. */
export const applySlash = (text: string, insert: string) => text.replace(/(^|\s)\/[\w-]*$/, (_, pre: string) => pre + insert);

export function QuickReplySuggest({ text, onPick, allowCanned = true }: { text: string; onPick: (r: QuickReply) => void; allowCanned?: boolean }) {
  const { t } = useTranslation();
  const { colors, radius, shadow } = useTheme();
  const replies = useQuickReplies();
  const canCreate = useCan(P.quickReplies.create);
  const q = slashQuery(text);
  const list =
    q === null
      ? []
      : (replies.data ?? [])
          .filter((r) => (r.name.toLowerCase().includes(q) || r.parts.some((p) => p.text?.toLowerCase().includes(q))) && (allowCanned || r.parts.some((p) => p.text)))
          // Names that start with what was typed come first.
          .sort((a, b) => Number(!a.name.toLowerCase().startsWith(q)) - Number(!b.name.toLowerCase().startsWith(q)))
          .slice(0, 8);
  // The highlight belongs to what was typed: a new letter starts again at the top.
  const [pick, setPick] = useState<{ q: string | null; i: number }>({ q, i: 0 });
  const active = pick.q === q ? pick.i : 0;
  const setActive = (f: number | ((i: number) => number)) => setPick((cur) => ({ q, i: typeof f === 'function' ? f(cur.q === q ? cur.i : 0) : f }));

  // Computer: arrow keys move through the list, Enter or Tab picks, Escape leaves it.
  const listRef = useRef(list);
  const activeRef = useRef(active);
  const setActiveRef = useRef(setActive);
  useEffect(() => {
    listRef.current = list;
    activeRef.current = active;
    setActiveRef.current = setActive;
  });
  const open = q !== null;
  useEffect(() => {
    if (Platform.OS !== 'web' || !open || typeof window === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      const n = listRef.current.length;
      if (!n) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        setActiveRef.current((i) => (e.key === 'ArrowDown' ? (i + 1) % n : (i - 1 + n) % n));
      } else if ((e.key === 'Enter' && !e.shiftKey) || e.key === 'Tab') {
        e.preventDefault();
        const r = listRef.current[Math.min(activeRef.current, n - 1)];
        if (r) onPick(r);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [open, onPick]);

  if (q === null) return null;
  const current = list[Math.min(active, list.length - 1)];
  const previewText = current ? current.parts.find((p) => p.text)?.text : undefined;

  return (
    <View style={[styles.box, shadow.floating, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.md }]}>
      <View style={[styles.head, { borderBottomColor: colors.border }]}>
        <Text variant="caption" weight="600" tone="muted" style={{ flex: 1 }}>
          {q ? t('quick.matching', { q, defaultValue: 'Quick replies matching "{{q}}"' }) : t('quick.title')}
        </Text>
        {Platform.OS === 'web' && list.length ? (
          <Text variant="caption" tone="faint">
            {t('quick.keysHint', { defaultValue: '↑ ↓ to move, Enter to insert' })}
          </Text>
        ) : null}
      </View>
      {!list.length ? (
        <Text variant="caption" tone="muted" style={{ padding: 12 }}>
          {replies.isLoading
            ? t('common.loading')
            : (replies.data?.length ?? 0) === 0
              ? t('quick.noneYetShort', { defaultValue: 'No quick replies saved yet. Save the answers you type every day and insert them here.' })
              : t('quick.noMatch')}
        </Text>
      ) : (
        <ScrollView keyboardShouldPersistTaps="always" style={{ maxHeight: 220 }} accessibilityRole="list">
          {list.map((r, i) => {
            const on = i === active;
            return (
              <Pressable
                key={r.id}
                onPress={() => onPick(r)}
                onHoverIn={() => setActive(i)}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`/${r.name}`}
                style={({ pressed }) => [styles.row, { backgroundColor: on || pressed ? colors.surfaceAlt : 'transparent' }]}
              >
                <View style={[styles.kind, { backgroundColor: r.kind === 'QUICK' ? colors.primarySoft : colors.accentSoft }]}>
                  {r.kind === 'QUICK' ? <Zap size={14} color={colors.primaryText} /> : <MessagesSquare size={14} color={colors.accent} />}
                </View>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text variant="bodyStrong" numberOfLines={1}>
                    /{r.name}
                  </Text>
                  <Text variant="caption" tone="muted" numberOfLines={1}>
                    {r.kind === 'CANNED' ? `${t('quick.messages', { count: r.parts.length })}: ` : ''}
                    {r.parts.find((p) => p.text)?.text ?? r.parts[0]?.type}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>
      )}
      {/* The highlighted reply in full, so the right one goes in without guessing from its name. */}
      {previewText ? (
        <View style={[styles.preview, { borderTopColor: colors.border, backgroundColor: colors.background }]}>
          <Text variant="caption" weight="600" tone="muted">
            {current?.kind === 'CANNED' ? t('quick.previewCanned', { count: current.parts.length, defaultValue: 'Sends {{count}} messages, starting with' }) : t('quick.preview', { defaultValue: 'Inserts' })}
          </Text>
          <Text numberOfLines={4}>{previewText}</Text>
        </View>
      ) : null}
      {canCreate ? (
        <Pressable
          onPress={() => router.push({ pathname: '/(app)/settings/quick-replies', params: { new: '1', name: q } })}
          style={({ pressed }) => [styles.row, styles.add, { borderTopColor: colors.border, backgroundColor: pressed ? colors.surfaceAlt : 'transparent' }]}
          accessibilityRole="button"
        >
          <Plus size={16} color={colors.primaryText} />
          <Text variant="bodyStrong" tone="primary">
            {q ? t('quick.newNamed', { name: q, defaultValue: 'Save a new reply called /{{name}}' }) : t('quick.new')}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, overflow: 'hidden' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 9, minHeight: 44 },
  kind: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  preview: { gap: 4, paddingHorizontal: 12, paddingVertical: 10, borderTopWidth: StyleSheet.hairlineWidth },
  add: { borderTopWidth: StyleSheet.hairlineWidth },
});
