/**
 * "Save reply as" for templates with reply buttons: pick a contact field, and
 * whoever taps a button gets that button's value stored in it (the button's own
 * text unless another value is typed). Optional; off until a field is picked.
 */
import { ChevronDown, Reply, Search, X } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Row, Sheet, Text } from '@/components/ui';
import { useFields } from '@/hooks/queries';
import { fieldLabel } from '@/services/crm/fields';
import { useTheme } from '@/theme/ThemeProvider';
import { fonts } from '@/theme/tokens';

const isHovered = (state: object) => !!(state as { hovered?: boolean }).hovered;

export function SaveReplyCard({
  buttons,
  field,
  map,
  onChange,
}: {
  /** The template's reply buttons, by their text. */
  buttons: string[];
  field: string;
  map: Record<string, string>;
  onChange: (field: string, map: Record<string, string>) => void;
}) {
  const { t } = useTranslation();
  const { colors, radius } = useTheme();
  const fields = useFields();
  const [picking, setPicking] = useState(false);
  const [q, setQ] = useState('');
  const all = fields.data ?? [];
  const current = all.find((f) => f.slug === field);
  const term = q.trim().toLowerCase();
  const shown = term ? all.filter((f) => fieldLabel(f).toLowerCase().includes(term) || f.slug.includes(term)) : all;

  return (
    <View style={[styles.card, { borderColor: field ? colors.success : colors.border, backgroundColor: colors.surfaceAlt, borderRadius: radius.md }]}>
      <Row gap={10} style={{ alignItems: 'center' }}>
        <Reply size={18} color={field ? colors.success : colors.textMuted} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="bodyStrong">{t('saveReply.title')}</Text>
          <Text variant="caption" tone="muted">
            {field ? t('saveReply.on', { field: current ? fieldLabel(current) : field }) : t('saveReply.hint')}
          </Text>
        </View>
      </Row>
      <Row gap={8} style={{ alignItems: 'center' }}>
        <Pressable
          onPress={() => setPicking(true)}
          style={(st) => [styles.select, { borderColor: colors.border, borderRadius: radius.sm, backgroundColor: isHovered(st) ? colors.surfaceAlt : colors.surface }]}
        >
          <Text variant="caption" numberOfLines={1} style={{ flex: 1, fontWeight: '600', color: field ? colors.text : colors.textFaint }}>
            {current ? fieldLabel(current) : field || t('saveReply.pick')}
          </Text>
          <ChevronDown size={14} color={colors.textMuted} />
        </Pressable>
        {field ? (
          <Pressable onPress={() => onChange('', {})} hitSlop={8} accessibilityLabel={t('saveReply.off')}>
            <X size={16} color={colors.textMuted} />
          </Pressable>
        ) : null}
      </Row>
      {field
        ? buttons.map((b) => (
            <Row key={b} gap={8} style={{ alignItems: 'center' }}>
              <Text variant="caption" numberOfLines={1} style={{ width: 130, fontWeight: '700' }}>
                {b}
              </Text>
              <Text variant="caption" tone="muted">
                →
              </Text>
              <TextInput
                value={map[b] ?? ''}
                onChangeText={(v) => onChange(field, { ...map, [b]: v })}
                placeholder={b}
                placeholderTextColor={colors.textFaint}
                style={[styles.input, { borderColor: colors.border, borderRadius: radius.sm, color: colors.text, backgroundColor: colors.surface, fontFamily: fonts.regular }]}
              />
            </Row>
          ))
        : null}
      {field ? (
        <Text variant="micro" tone="faint">
          {t('saveReply.valuesHint')}
        </Text>
      ) : null}

      {picking ? (
        <Sheet open onClose={() => setPicking(false)} title={t('saveReply.pickTitle')} scroll={false}>
          <Row gap={8} style={[styles.search, { backgroundColor: colors.surfaceAlt, borderRadius: radius.md }]}>
            <Search size={16} color={colors.textMuted} />
            <TextInput
              value={q}
              onChangeText={setQ}
              placeholder={t('wa.searchFields')}
              placeholderTextColor={colors.textFaint}
              autoFocus
              style={{ flex: 1, color: colors.text, fontFamily: fonts.regular, fontSize: 15, paddingVertical: 8 }}
            />
          </Row>
          <ScrollView style={{ maxHeight: 420, marginTop: 8 }} keyboardShouldPersistTaps="handled">
            {shown.map((f) => (
              <Pressable
                key={f.slug}
                onPress={() => {
                  onChange(f.slug, Object.fromEntries(buttons.map((b) => [b, map[b] ?? ''])));
                  setPicking(false);
                  setQ('');
                }}
                style={(st) => [styles.option, { backgroundColor: f.slug === field ? colors.primarySoft : isHovered(st) || st.pressed ? colors.surfaceAlt : 'transparent', borderRadius: radius.sm }]}
              >
                <Text style={{ fontWeight: '600', color: f.slug === field ? colors.primary : colors.text }}>{fieldLabel(f)}</Text>
              </Pressable>
            ))}
            {!shown.length ? (
              <Text variant="caption" tone="muted" style={{ padding: 12 }}>
                {t('wa.noFieldMatch')}
              </Text>
            ) : null}
          </ScrollView>
        </Sheet>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 14, gap: 10, borderWidth: 1 },
  select: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 10, minHeight: 38, borderWidth: 1 },
  input: { flex: 1, minHeight: 36, paddingHorizontal: 10, borderWidth: 1, fontSize: 14 },
  search: { alignItems: 'center', paddingHorizontal: 12 },
  option: { paddingHorizontal: 12, paddingVertical: 11 },
});
