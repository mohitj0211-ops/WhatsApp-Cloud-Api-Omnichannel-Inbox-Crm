/**
 * Choosing an approved template, made easy to scan.
 *
 * The field shows the chosen template; tapping it opens the chooser:
 * - every template as a readable card: its message with Meta's sample values
 *   filled in (blanks marked), a coloured type badge, what it needs (image,
 *   blanks, buttons), its folder and date;
 * - search, folders, type and sort;
 * - a big WhatsApp preview before choosing: beside the list on wide screens
 *   (click a card to preview, "Use this template" to choose, or double-click),
 *   or as its own page on phones (tap a card, then "Use this template").
 */
import type { Template, TemplateCategory } from '@ab-ecosystem/cpaas';
import {
  ArrowLeft,
  ArrowUpDown,
  Check,
  ChevronDown,
  FileText,
  Folder,
  FolderOpen,
  Image as ImageIcon,
  Inbox,
  LayoutGrid,
  ListChecks,
  MessageSquareText,
  MousePointerClick,
  Video,
  ArrowRight,
} from 'lucide-react-native';
import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from 'react-native';

import { Button, Row, SearchField, Sheet, Text } from '@/components/ui';
import { TemplatePreview } from '@/components/whatsapp/TemplatePreview';
import { useTemplates } from '@/hooks/queries';
import { useDesktop } from '@/hooks/useDesktop';
import { allFolders, parseTemplate, slotsOf, templateDefaultMedia, templateFolder, templateSamples, type ParsedTemplate } from '@/services/crm/whatsapp';
import { formatDay, languageName, plainWord, templateLabel } from '@/lib/display';
import { useTheme } from '@/theme/ThemeProvider';

type SortBy = 'newest' | 'oldest' | 'name';
type FolderFilter = { kind: 'all' } | { kind: 'unfiled' } | { kind: 'folder'; name: string };
const CATEGORIES: TemplateCategory[] = ['MARKETING', 'UTILITY', 'AUTHENTICATION'];
const SORTS: SortBy[] = ['newest', 'oldest', 'name'];
const time = (iso: string | undefined) => (iso ? new Date(iso).getTime() || 0 : 0);
const isHovered = (state: object) => !!(state as { hovered?: boolean }).hovered;

/** Each template type gets its own colour, everywhere templates are shown. */
export function useCategoryColor() {
  const { colors } = useTheme();
  return (c: string | undefined) => (c === 'MARKETING' ? colors.accent : c === 'UTILITY' ? colors.primary : c === 'AUTHENTICATION' ? colors.warning : colors.textMuted);
}

export function CategoryBadge({ category }: { category: string | undefined }) {
  const { t } = useTranslation();
  const color = useCategoryColor()(category);
  return (
    <View style={[styles.badge, { backgroundColor: `${color}22` }]}>
      <View style={[styles.dot, { backgroundColor: color }]} />
      <Text variant="micro" style={{ color, fontWeight: '700' }}>
        {t(`whatsapp.category.${category}`, { defaultValue: category ?? '' })}
      </Text>
    </View>
  );
}

function Tag({ icon, label, tone }: { icon: ReactNode; label: string; tone?: 'warn' | 'ok' }) {
  const { colors } = useTheme();
  const fg = tone === 'warn' ? colors.warning : tone === 'ok' ? colors.success : colors.textMuted;
  const bg = tone === 'warn' ? colors.warningSoft : tone === 'ok' ? colors.successSoft : colors.surfaceAlt;
  return (
    <View style={[styles.tag, { backgroundColor: bg }]}>
      {icon}
      <Text variant="micro" style={{ color: fg, letterSpacing: 0, fontWeight: '600' }}>
        {label}
      </Text>
    </View>
  );
}

/** A blank as people read it: "blank 1" for a numbered one, the field's own words for a named one. */
export const blankWords = (name: string, t: (k: string, o?: Record<string, unknown>) => unknown): string =>
  /^\d+$/.test(name) ? String(t('tplCard.blank', { n: name })) : plainWord(name).toLowerCase();

/**
 * The message as people read it. Every blank is a soft chip: with the template's example inside it (never bold,
 * so it does not read as a real customer's name), or as "blank 1" when `blanksOnly` (sending to one known person)
 * or when the template has no example.
 */
export function ReadableBody({ tpl, parsed, lines = 3, blanksOnly }: { tpl: Template; parsed: ParsedTemplate; lines?: number; blanksOnly?: boolean }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const samples = blanksOnly ? {} : templateSamples(tpl).body;
  const parts = (parsed.body || '—').replace(/\*([^*\n]+)\*/g, '$1').replace(/\s*\n+\s*/g, ' ').split(/(\{\{\s*[a-zA-Z0-9_]+\s*\}\})/g);
  return (
    <Text numberOfLines={lines} style={{ color: colors.textMuted, fontSize: 14, lineHeight: 20 }}>
      {parts.map((p, i) => {
        const m = /^\{\{\s*([a-zA-Z0-9_]+)\s*\}\}$/.exec(p);
        if (!m) return <Fragment key={i}>{p}</Fragment>;
        const v = samples[m[1]];
        return (
          <Text key={i} style={{ color: colors.primaryText, fontWeight: v ? '500' : '700', fontStyle: v ? 'italic' : 'normal', backgroundColor: colors.primarySoft }}>
            {` ${v || blankWords(m[1], t)} `}
          </Text>
        );
      })}
    </Text>
  );
}

/** What a template needs and has, as small tags. */
function Needs({ tpl, parsed }: { tpl: Template; parsed: ParsedTemplate }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const vars = slotsOf(parsed).length;
  const fmt = parsed.header.format;
  const media = fmt === 'IMAGE' || fmt === 'VIDEO' || fmt === 'DOCUMENT';
  const hasDefault = !!templateDefaultMedia(tpl);
  const MediaIcon = fmt === 'VIDEO' ? Video : fmt === 'DOCUMENT' ? FileText : ImageIcon;
  const kind = media ? t(`tplDetail.header.${fmt}`).toLowerCase() : '';
  return (
    <Row gap={6} style={{ flexWrap: 'wrap' }}>
      {media ? (
        <Tag
          icon={<MediaIcon size={12} color={hasDefault ? colors.success : colors.warning} />}
          label={hasDefault ? t('tplCard.hasMedia', { kind }) : t('tplCard.needsMedia', { kind })}
          tone={hasDefault ? 'ok' : 'warn'}
        />
      ) : null}
      {vars ? <Tag icon={<ListChecks size={12} color={colors.textMuted} />} label={t('tplCard.blanks', { count: vars })} /> : null}
      {parsed.buttons.length ? <Tag icon={<MousePointerClick size={12} color={colors.textMuted} />} label={t('tplPicker.buttons', { count: parsed.buttons.length })} /> : null}
    </Row>
  );
}

function SideItem({ icon, label, count, selected, onPress }: { icon: ReactNode; label: string; count: number; selected: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} style={(state) => [styles.side, { backgroundColor: selected ? colors.primarySoft : isHovered(state) ? colors.surfaceAlt : 'transparent' }]}>
      {icon}
      <Text variant="caption" numberOfLines={1} style={{ flex: 1, fontWeight: selected ? '700' : '500', color: selected ? colors.primary : colors.text }}>
        {label}
      </Text>
      <Text variant="micro" style={{ color: selected ? colors.primary : colors.textFaint, letterSpacing: 0 }}>
        {count}
      </Text>
    </Pressable>
  );
}

function Pill({ label, on, onPress, color, icon }: { label: string; on: boolean; onPress: () => void; color?: string; icon?: ReactNode }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={[styles.pill, { borderColor: on ? colors.primary : colors.border, backgroundColor: on ? colors.primarySoft : colors.surface }]}
    >
      {icon ?? (color ? <View style={[styles.dot, { backgroundColor: color }]} /> : null)}
      <Text variant="caption" style={{ color: on ? colors.primary : colors.text, fontWeight: on ? '700' : '500' }} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

/** The big preview of one template, with its facts and the choose button. */
function TemplateFocus({ tpl, chosen, onUse, onBack }: { tpl: Template; chosen: boolean; onUse?: () => void; onBack?: () => void }) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const parsed = parseTemplate(tpl.components);
  const samples = templateSamples(tpl);
  const f = templateFolder(tpl);
  return (
    <View style={{ gap: 12, flex: 1 }}>
      {onBack ? (
        <Pressable onPress={onBack} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start' }}>
          <ArrowLeft size={18} color={colors.primary} />
          <Text variant="bodyStrong" tone="primary">
            {t('tplCard.allTemplates')}
          </Text>
        </Pressable>
      ) : null}
      <View style={{ gap: 6 }}>
        <Row gap={8} style={{ flexWrap: 'wrap', alignItems: 'center' }}>
          <CategoryBadge category={tpl.category} />
          {f ? <Tag icon={<Folder size={12} color={colors.textMuted} />} label={f} /> : null}
          <Text variant="micro" tone="faint" style={{ letterSpacing: 0 }}>
            {[languageName(tpl.language), tpl.createdAt ? formatDay(tpl.createdAt) : ''].filter(Boolean).join(' · ')}
          </Text>
        </Row>
        <Text variant="h3">{templateLabel(tpl.name)}</Text>
        <Text variant="micro" tone="faint" selectable style={{ letterSpacing: 0 }}>
          {tpl.name}
        </Text>
        <Needs tpl={tpl} parsed={parsed} />
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 4 }} showsVerticalScrollIndicator={false}>
        <TemplatePreview sampleValues template={parsed} values={(n) => samples.body[n] || undefined} headerValues={(n) => samples.header[n] || undefined} />
        <Text variant="micro" tone="faint" style={{ marginTop: 8, letterSpacing: 0 }}>
          {t('tplCard.sampleNote')}
        </Text>
      </ScrollView>
      {onUse ? <Button title={chosen ? t('tplCard.chosen') : t('tplCard.use')} icon={chosen ? <Check size={18} color="#fff" /> : undefined} onPress={onUse} /> : null}
    </View>
  );
}

export function TemplatePicker({ channelId, value, onPick, label }: { channelId: string | null; value: string; onPick: (t: Template) => void; label?: string }) {
  const { t } = useTranslation();
  const { colors, radius } = useTheme();
  const desktop = useDesktop();
  const catColor = useCategoryColor();
  const templates = useTemplates(channelId, 'approved');
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [category, setCategory] = useState<'all' | TemplateCategory>('all');
  const [sortBy, setSortBy] = useState<SortBy>('newest');
  const [folder, setFolder] = useState<FolderFilter>({ kind: 'all' });
  const [focusId, setFocusId] = useState<string | null>(null);

  const data = useMemo(() => templates.data ?? [], [templates.data]);
  const current = data.find((x) => x.id === value);
  const folders = useMemo(() => (channelId ? allFolders(channelId, data).filter((f) => data.some((x) => templateFolder(x) === f)) : []), [channelId, data]);
  const countIn = (f: FolderFilter) =>
    data.filter((x) => {
      const tf = templateFolder(x);
      return f.kind === 'all' || (f.kind === 'unfiled' ? !tf : tf === f.name);
    }).length;

  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    const out = data.filter((x) => {
      const tf = templateFolder(x);
      if (folder.kind === 'unfiled' && tf) return false;
      if (folder.kind === 'folder' && tf !== folder.name) return false;
      if (category !== 'all' && x.category !== category) return false;
      return !s || x.name.toLowerCase().replace(/_/g, ' ').includes(s.replace(/_/g, ' ')) || parseTemplate(x.components).body.toLowerCase().includes(s);
    });
    const by: Record<SortBy, (a: Template, b: Template) => number> = {
      newest: (a, b) => time(b.createdAt) - time(a.createdAt),
      oldest: (a, b) => time(a.createdAt) - time(b.createdAt),
      name: (a, b) => a.name.localeCompare(b.name),
    };
    return out.sort(by[sortBy]);
  }, [data, q, category, folder, sortBy]);

  const focus = data.find((x) => x.id === focusId) ?? (desktop ? (current ?? list[0]) : undefined);
  const pick = (x: Template) => {
    onPick(x);
    setOpen(false);
    setFocusId(null);
  };
  const isFolder = (name: string) => folder.kind === 'folder' && folder.name === name;

  const sidebar = (
    <View style={{ width: 200, gap: 2 }}>
      <Text variant="micro" tone="faint" style={{ paddingHorizontal: 10, paddingBottom: 6 }}>
        {t('templateFolders.title')}
      </Text>
      <SideItem
        icon={<LayoutGrid size={15} color={folder.kind === 'all' ? colors.primary : colors.textMuted} />}
        label={t('templateFolders.allTemplates')}
        count={data.length}
        selected={folder.kind === 'all'}
        onPress={() => setFolder({ kind: 'all' })}
      />
      <SideItem
        icon={<Inbox size={15} color={folder.kind === 'unfiled' ? colors.primary : colors.textMuted} />}
        label={t('templateFolders.unfiled')}
        count={countIn({ kind: 'unfiled' })}
        selected={folder.kind === 'unfiled'}
        onPress={() => setFolder({ kind: 'unfiled' })}
      />
      {folders.map((f) => (
        <SideItem
          key={f}
          icon={isFolder(f) ? <FolderOpen size={15} color={colors.primaryText} /> : <Folder size={15} color={colors.textMuted} />}
          label={f}
          count={countIn({ kind: 'folder', name: f })}
          selected={isFolder(f)}
          onPress={() => setFolder({ kind: 'folder', name: f })}
        />
      ))}
    </View>
  );

  const card = ({ item }: { item: Template }) => {
    const parsed = parseTemplate(item.components);
    const chosen = item.id === value;
    const focused = desktop && focus?.id === item.id;
    const f = templateFolder(item);
    return (
      <Pressable
        onPress={() => (focusId === item.id ? pick(item) : setFocusId(item.id))}
        // Double-click chooses straight away on wide screens.
        {...(desktop ? ({ onDoubleClick: () => pick(item) } as object) : {})}
        style={(state) => [
          styles.card,
          {
            borderRadius: radius.lg,
            borderColor: focused ? colors.primary : chosen ? colors.success : colors.border,
            borderLeftColor: catColor(item.category),
            backgroundColor: focused ? colors.primarySoft : isHovered(state) || state.pressed ? colors.surfaceAlt : colors.surface,
          },
        ]}
      >
        <Row gap={8} style={{ alignItems: 'center' }}>
          <CategoryBadge category={item.category} />
          {f ? (
            <Row gap={4} style={{ alignItems: 'center', flexShrink: 1 }}>
              <Folder size={12} color={colors.textFaint} />
              <Text variant="micro" tone="faint" numberOfLines={1} style={{ letterSpacing: 0, flexShrink: 1 }}>
                {f}
              </Text>
            </Row>
          ) : null}
          <View style={{ flex: 1 }} />
          {chosen ? (
            <Row gap={4} style={{ alignItems: 'center' }}>
              <Check size={14} color={colors.success} strokeWidth={3} />
              <Text variant="micro" style={{ color: colors.success, letterSpacing: 0, fontWeight: '700' }}>
                {t('tplCard.inUse')}
              </Text>
            </Row>
          ) : (
            <Text variant="micro" tone="faint" style={{ letterSpacing: 0 }}>
              {item.createdAt ? formatDay(item.createdAt) : ''}
            </Text>
          )}
        </Row>
        <Text variant="bodyStrong" numberOfLines={1}>
          {templateLabel(item.name)}
        </Text>
        <ReadableBody tpl={item} parsed={parsed} lines={desktop ? 2 : 3} />
        <Needs tpl={item} parsed={parsed} />
      </Pressable>
    );
  };

  const filters = (
    <View style={{ gap: 10 }}>
      <SearchField value={q} onChangeText={setQ} placeholder={t('whatsapp.searchTemplates')} autoFocus={desktop} />
      {!desktop ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          <Pill label={`${t('templateFolders.all')} · ${data.length}`} on={folder.kind === 'all'} onPress={() => setFolder({ kind: 'all' })} />
          <Pill label={`${t('templateFolders.unfiled')} · ${countIn({ kind: 'unfiled' })}`} on={folder.kind === 'unfiled'} onPress={() => setFolder({ kind: 'unfiled' })} />
          {folders.map((f) => (
            <Pill
              key={f}
              icon={<Folder size={13} color={isFolder(f) ? colors.primary : colors.textMuted} />}
              label={`${f} · ${countIn({ kind: 'folder', name: f })}`}
              on={isFolder(f)}
              onPress={() => setFolder({ kind: 'folder', name: f })}
            />
          ))}
        </ScrollView>
      ) : null}
      <Row gap={8} style={{ alignItems: 'center' }}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }} style={{ flex: 1 }}>
          <Pill label={t('templateFolders.allCategories')} on={category === 'all'} onPress={() => setCategory('all')} />
          {CATEGORIES.map((c) => (
            <Pill key={c} label={t(`whatsapp.category.${c}`)} color={catColor(c)} on={category === c} onPress={() => setCategory(c)} />
          ))}
        </ScrollView>
        <Pressable
          onPress={() => setSortBy(SORTS[(SORTS.indexOf(sortBy) + 1) % SORTS.length])}
          style={[styles.pill, { borderColor: colors.border, backgroundColor: colors.surface }]}
          accessibilityLabel={t('tplCard.sort')}
        >
          <ArrowUpDown size={13} color={colors.textMuted} />
          <Text variant="caption" style={{ fontWeight: '600' }}>
            {t(`templateFolders.sort.${sortBy}`)}
          </Text>
        </Pressable>
      </Row>
      <Text variant="micro" tone="faint" style={{ letterSpacing: 0 }}>
        {t('templateFolders.showing', { count: list.length, total: data.length })}
      </Text>
    </View>
  );

  // The picker fits the window, so its "Use this template" bar is always on screen.
  const { height: winH } = useWindowDimensions();
  // The dialog is at most 88% of the window; its title and button bar take about 250px. On a short window the
  // list gets shorter (it scrolls) rather than pushing the button bar past the dialog's bottom edge.
  const paneH = Math.max(180, Math.min(640, Math.floor(winH * 0.88) - 270));

  const listView = (
    <FlatList
      data={list}
      keyExtractor={(x) => x.id}
      style={{ flex: 1 }}
      contentContainerStyle={{ paddingBottom: 8 }}
      ListEmptyComponent={templates.isLoading ? <ActivityIndicator color={colors.primary} style={{ margin: 16 }} /> : <Text tone="muted">{t('wa.noApproved')}</Text>}
      renderItem={card}
      ItemSeparatorComponent={() => <View style={{ height: 10 }} />}
    />
  );

  const field = (
    <Pressable
      onPress={() => setOpen(true)}
      disabled={!channelId}
      style={(state) => [
        styles.select,
        {
          borderRadius: radius.lg,
          borderColor: current ? catColor(current.category) : colors.border,
          backgroundColor: isHovered(state) ? colors.surfaceAlt : colors.surface,
          opacity: channelId ? 1 : 0.5,
        },
      ]}
    >
      <View style={[styles.fieldIcon, { backgroundColor: current ? `${catColor(current.category)}22` : colors.surfaceAlt }]}>
        <MessageSquareText size={18} color={current ? catColor(current.category) : colors.textMuted} />
      </View>
      <View style={{ flex: 1, gap: 4 }}>
        {current ? (
          <>
            {/* Phones: the name gets its own line (it wraps rather than being cut). */}
            <Row gap={8} style={{ alignItems: 'center', flexWrap: desktop ? 'nowrap' : 'wrap' }}>
              <Text variant="bodyStrong" numberOfLines={desktop ? 1 : 2} style={{ flexShrink: 1 }}>
                {templateLabel(current.name)}
              </Text>
              <CategoryBadge category={current.category} />
            </Row>
            <ReadableBody tpl={current} parsed={parseTemplate(current.components)} lines={2} />
          </>
        ) : (
          <>
            <Text variant="bodyStrong">{t('followup.pickTemplate')}</Text>
            <Text variant="caption" tone="muted">
              {t('tplCard.fieldHint', { count: data.length })}
            </Text>
          </>
        )}
      </View>
      <View style={[styles.change, { backgroundColor: colors.primarySoft }]}>
        {desktop || !current ? (
          <Text variant="caption" tone="primary" style={{ fontWeight: '700' }}>
            {current ? t('tplCard.change') : t('tplCard.browse')}
          </Text>
        ) : null}
        <ChevronDown size={14} color={colors.primaryText} />
      </View>
    </Pressable>
  );

  return (
    <View style={{ gap: 6 }}>
      {label ? (
        <Text variant="caption" tone="muted" style={{ fontWeight: '500' }}>
          {label}
        </Text>
      ) : null}
      {field}
      {open ? (
        <Sheet
          open
          onClose={() => {
            setOpen(false);
            setFocusId(null);
          }}
          title={t('followup.pickTemplate')}
          subtitle={t('followup.approvedOnly')}
          scroll={false}
          width={desktop ? 1180 : undefined}
          footer={
            focus ? (
              <Row gap={12} style={{ alignItems: 'center' }}>
                <Text variant="caption" tone="muted" numberOfLines={1} style={{ flex: 1 }}>
                  {t('tplCard.selected', { name: templateLabel(focus.name) })}
                </Text>
                <Button
                  title={focus.id === value ? t('tplCard.chosen') : t('tplCard.useNext')}
                  icon={focus.id === value ? <Check size={18} color="#fff" /> : <ArrowRight size={18} color="#fff" />}
                  onPress={() => pick(focus)}
                />
              </Row>
            ) : (
              <Text variant="caption" tone="muted" center>
                {t('tplCard.clickToPreview')}
              </Text>
            )
          }
        >
          {desktop ? (
            <Row gap={18} style={{ alignItems: 'stretch', height: paneH }}>
              {sidebar}
              <View style={{ flex: 1, minWidth: 0, gap: 12 }}>
                {filters}
                {listView}
              </View>
              <View style={[styles.focusPane, { borderColor: colors.border, backgroundColor: colors.surfaceAlt, borderRadius: radius.lg }]}>
                {focus ? (
                  <TemplateFocus tpl={focus} chosen={focus.id === value} />
                ) : (
                  <Text tone="muted" center style={{ marginTop: 40 }}>
                    {t('tplCard.clickToPreview')}
                  </Text>
                )}
              </View>
            </Row>
          ) : focus ? (
            <View style={{ height: paneH }}>
              <TemplateFocus tpl={focus} chosen={focus.id === value} onBack={() => setFocusId(null)} />
            </View>
          ) : (
            <View style={{ gap: 12, height: paneH }}>
              {filters}
              {listView}
            </View>
          )}
        </Sheet>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  select: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, minHeight: 64, borderWidth: 1.5 },
  fieldIcon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  change: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999 },
  card: { padding: 14, gap: 8, borderWidth: 1, borderLeftWidth: 4 },
  badge: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 8, paddingVertical: 3, borderRadius: 999 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 999, borderWidth: 1 },
  side: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10 },
  focusPane: { width: 380, padding: 16, borderWidth: StyleSheet.hairlineWidth },
});
