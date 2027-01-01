/**
 * A contact's label values and tags as small chips, for list rows, inbox rows
 * and the chat header. A field shows here when the workspace marks it "show
 * as label" in CPaaS. Shows a few and counts the rest.
 */
import type { ContactTag } from '@ab-ecosystem/cpaas';
import { ScrollView, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui';
import { useFields } from '@/hooks/queries';
import { formatFieldValue } from '@/services/crm/fields';
import { OPT_OUT_FIELD } from '@/services/optout';
import { useTheme } from '@/theme/ThemeProvider';

/**
 * A tag's chip text. Its `icon` is either an emoji or an icon-library name from the
 * CPaaS panel (`FaTag`, `fa-tag`); only an emoji can be drawn as text, so a name is dropped.
 */
export const tagLabel = (tg: Pick<ContactTag, 'icon' | 'name'>) => {
  const icon = tg.icon?.trim();
  return icon && !/[A-Za-z0-9]/.test(icon) ? `${icon} ${tg.name}` : tg.name;
};

/** Only a full #RRGGBB colour can be tinted by appending alpha; anything else uses the default chip colours. */
const hex = (c?: string) => !!c && /^#[0-9a-f]{6}$/i.test(c);

export function ContactChips({
  hash,
  tags,
  max = 4,
  scroll = false,
  allFields = false,
}: {
  hash?: Record<string, unknown> | null;
  tags?: ContactTag[] | null;
  max?: number;
  /** One scrollable line with everything (chat header) instead of a few + "+N". */
  scroll?: boolean;
  /** Show every captured field value, not only the ones flagged "show as label" (default list column). */
  allFields?: boolean;
}) {
  const { colors } = useTheme();
  const fields = useFields();

  const values: { key: string; label: string; color?: string; field?: boolean }[] = [];
  for (const f of fields.data ?? []) {
    if (!allFields && !f.showAsLabel) continue;
    if (allFields && f.slug === OPT_OUT_FIELD) continue; // internal flag, not a detail worth a chip
    const v = hash?.[f.slug];
    if (Array.isArray(v)) {
      for (const x of v) if (x && !blank(x)) values.push({ key: `${f.slug}:${String(x)}`, label: String(x), field: true });
      continue;
    }
    const label = formatFieldValue(f, v);
    // In the default "all fields" column, bare true/false are consent-box noise — skip them.
    if (allFields && /^(true|false)$/i.test(String(label).trim())) continue;
    if (label && !blank(label)) values.push({ key: f.slug, label, field: true });
  }
  for (const tg of tags ?? []) if (!blank(tagLabel(tg))) values.push({ key: tg.id, label: tagLabel(tg), color: tg.color || undefined });
  if (!values.length) return null;

  const shown = scroll ? values : values.slice(0, max);
  const rest = values.length - shown.length;
  const chips = (
    <>
      {shown.map((v) => (
        <View
          key={v.key}
          style={[
            styles.chip,
            // Tags look like field chips: the same filled pill, in the tag's own colour when it has one.
            { backgroundColor: v.field || !hex(v.color) ? colors.primarySoft : `${v.color}26` },
          ]}
        >
          {/* A tag's own colour can be light (amber, sky): it goes on a dot, and the words stay in body text so they always read. */}
          {!v.field && hex(v.color) ? <View style={[styles.dot, { backgroundColor: v.color }]} /> : null}
          <Text numberOfLines={1} style={[styles.text, { color: v.field || !hex(v.color) ? colors.primaryText : colors.text }]}>
            {v.label}
          </Text>
        </View>
      ))}
      {rest > 0 ? (
        <View style={[styles.chip, { backgroundColor: colors.surfaceAlt }]}>
          <Text style={[styles.text, { color: colors.textMuted }]}>+{rest}</Text>
        </View>
      ) : null}
    </>
  );
  return scroll ? (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
      {chips}
    </ScrollView>
  ) : (
    // Whole chips only: they wrap onto a second line rather than being cut off mid-word.
    <View style={[styles.row, { flexWrap: 'wrap', rowGap: 4 }]}>{chips}</View>
  );
}

/** "undefined" / "null" left over from the server are not shown as labels. */
const blank = (v: unknown) => /^\s*(undefined|null)?\s*$/i.test(String(v));

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 7, height: 18, borderRadius: 9, maxWidth: 120 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  text: { fontSize: 10.5, fontWeight: '600', flexShrink: 1 },
});
