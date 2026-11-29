/**
 * A row showing the chosen approved template; tapping opens a browser of the
 * channel's approved templates (from the saved copy) with the same tools as
 * template management: folders, search, category filter and sort. Each row
 * says what the template needs: variables, buttons, and whether a default
 * header media is saved.
 *
 * Desktop: a wide dialog with folders on the left. Phones: folder chips above
 * the list.
 */
import type { Template, TemplateCategory } from '@ab-ecosystem/cpaas';
import dayjs from 'dayjs';
import { Check, ChevronDown, FileText, Folder, FolderOpen, Image as ImageIcon, Inbox, LayoutGrid, MessageSquareText, Video } from 'lucide-react-native';
import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View } from 'react-native';

import { Chip, ChipRow, Row, SearchField, SegmentedControl, Sheet, Text } from '@/components/ui';
import { useTemplates } from '@/hooks/queries';
import { useDesktop } from '@/hooks/useDesktop';
import { allFolders, parseTemplate, slotsOf, templateDefaultMedia, templateFolder } from '@/services/crm/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';

type SortBy = 'newest' | 'oldest' | 'name';
type FolderFilter = { kind: 'all' } | { kind: 'unfiled' } | { kind: 'folder'; name: string };
const CATEGORIES: TemplateCategory[] = ['MARKETING', 'UTILITY', 'AUTHENTICATION'];
const time = (iso: string | undefined) => (iso ? new Date(iso).getTime() || 0 : 0);
const isHovered = (state: object) => !!(state as { hovered?: boolean }).hovered;

function SideItem({ icon, label, count, selected, onPress }: { icon: ReactNode; label: string; count: number; selected: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={(state) => [styles.side, { backgroundColor: selected ? colors.primarySoft : isHovered(state) ? colors.surfaceAlt : 'transparent' }]}
    >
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

export function TemplatePicker({ channelId, value, onPick, label }: { channelId: string | null; value: string; onPick: (t: Template) => void; label?: string }) {
  const { t } = useTranslation();
  const { colors, radius } = useTheme();
  const desktop = useDesktop();
  const templates = useTemplates(channelId, 'approved');
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const [category, setCategory] = useState<'all' | TemplateCategory>('all');
  const [sortBy, setSortBy] = useState<SortBy>('newest');
  const [folder, setFolder] = useState<FolderFilter>({ kind: 'all' });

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
      return !s || x.name.toLowerCase().includes(s) || parseTemplate(x.components).body.toLowerCase().includes(s);
    });
    const by: Record<SortBy, (a: Template, b: Template) => number> = {
      newest: (a, b) => time(b.createdAt) - time(a.createdAt),
      oldest: (a, b) => time(a.createdAt) - time(b.createdAt),
      name: (a, b) => a.name.localeCompare(b.name),
    };
    return out.sort(by[sortBy]);
  }, [data, q, category, folder, sortBy]);

  const pick = (x: Template) => {
    onPick(x);
    setOpen(false);
  };
  const isFolder = (name: string) => folder.kind === 'folder' && folder.name === name;

  const sidebar = (
    <View style={{ width: 210, gap: 2 }}>
      <Text variant="micro" tone="faint" style={{ paddingHorizontal: 10, paddingBottom: 6 }}>
        {t('templateFolders.title').toUpperCase()}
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
          icon={isFolder(f) ? <FolderOpen size={15} color={colors.primary} /> : <Folder size={15} color={colors.textMuted} />}
          label={f}
          count={countIn({ kind: 'folder', name: f })}
          selected={isFolder(f)}
          onPress={() => setFolder({ kind: 'folder', name: f })}
        />
      ))}
    </View>
  );

  const folderChips = (
    <ChipRow bleed={0}>
      <Chip small label={`${t('templateFolders.all')} · ${data.length}`} selected={folder.kind === 'all'} onPress={() => setFolder({ kind: 'all' })} />
      <Chip
        small
        label={`${t('templateFolders.unfiled')} · ${countIn({ kind: 'unfiled' })}`}
        selected={folder.kind === 'unfiled'}
        onPress={() => setFolder({ kind: 'unfiled' })}
      />
      {folders.map((f) => (
        <Chip
          key={f}
          small
          icon={<Folder size={14} color={isFolder(f) ? colors.primary : colors.textMuted} />}
          label={`${f} · ${countIn({ kind: 'folder', name: f })}`}
          selected={isFolder(f)}
          onPress={() => setFolder({ kind: 'folder', name: f })}
        />
      ))}
    </ChipRow>
  );

  const renderItem = ({ item }: { item: Template }) => {
    const parsed = parseTemplate(item.components);
    const vars = slotsOf(parsed).length;
    const f = templateFolder(item);
    const hasDefault = !!templateDefaultMedia(item);
    const fmt = parsed.header.format;
    const Icon = fmt === 'IMAGE' ? ImageIcon : fmt === 'VIDEO' ? Video : fmt === 'DOCUMENT' ? FileText : MessageSquareText;
    const selected = item.id === value;
    return (
      <Pressable
        onPress={() => pick(item)}
        style={(state) => [
          styles.option,
          {
            borderRadius: radius.md,
            borderColor: selected ? colors.primary : colors.border,
            backgroundColor: selected ? colors.primarySoft : isHovered(state) || state.pressed ? colors.surfaceAlt : colors.surface,
          },
        ]}
      >
        <View style={[styles.kind, { backgroundColor: hasDefault ? colors.successSoft : colors.surfaceAlt }]}>
          <Icon size={16} color={hasDefault ? colors.success : colors.textMuted} />
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 3 }}>
          <Row gap={6}>
            <Text variant="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>
              {item.name}
            </Text>
            {selected ? <Check size={16} color={colors.primary} /> : null}
          </Row>
          <Text variant="caption" tone="muted" numberOfLines={2}>
            {parsed.body || '—'}
          </Text>
          <Text variant="micro" tone="faint" style={{ letterSpacing: 0 }} numberOfLines={1}>
            {[
              t(`whatsapp.category.${item.category}`, { defaultValue: item.category }),
              t('tplPicker.vars', { count: vars }),
              parsed.buttons.length ? t('tplPicker.buttons', { count: parsed.buttons.length }) : null,
              fmt === 'IMAGE' || fmt === 'VIDEO' || fmt === 'DOCUMENT'
                ? hasDefault
                  ? t('tplPicker.defaultMedia', { kind: t(`tplDetail.header.${fmt}`).toLowerCase() })
                  : t('tplPicker.needsMedia', { kind: t(`tplDetail.header.${fmt}`).toLowerCase() })
                : null,
              f,
              dayjs(item.createdAt).format('D MMM YYYY'),
            ]
              .filter(Boolean)
              .join(' · ')}
          </Text>
        </View>
      </Pressable>
    );
  };

  const browser = (
    <View style={{ flex: 1, minWidth: 0, gap: 10 }}>
      <SearchField value={q} onChangeText={setQ} placeholder={t('whatsapp.searchTemplates')} autoFocus={desktop} />
      {!desktop ? folderChips : null}
      <View style={desktop ? styles.toolbarRow : { gap: 8 }}>
        <ChipRow bleed={0}>
          <Chip small label={t('templateFolders.allCategories')} selected={category === 'all'} onPress={() => setCategory('all')} />
          {CATEGORIES.map((c) => (
            <Chip key={c} small label={t(`whatsapp.category.${c}`)} selected={category === c} onPress={() => setCategory(c)} />
          ))}
        </ChipRow>
        <View style={desktop ? { width: 270 } : undefined}>
          <SegmentedControl
            value={sortBy}
            onChange={setSortBy}
            options={[
              { value: 'newest', label: t('templateFolders.sort.newest') },
              { value: 'oldest', label: t('templateFolders.sort.oldest') },
              { value: 'name', label: t('templateFolders.sort.name') },
            ]}
          />
        </View>
      </View>
      <Text variant="micro" tone="faint" style={{ letterSpacing: 0 }}>
        {t('templateFolders.showing', { count: list.length, total: data.length })}
      </Text>
      {templates.isLoading ? <ActivityIndicator color={colors.primary} style={{ margin: 16 }} /> : null}
      <FlatList
        data={list}
        keyExtractor={(x) => x.id}
        style={{ maxHeight: desktop ? 460 : 420 }}
        ListEmptyComponent={templates.isLoading ? undefined : <Text tone="muted">{t('wa.noApproved')}</Text>}
        renderItem={renderItem}
        ItemSeparatorComponent={() => <View style={{ height: 8 }} />}
      />
    </View>
  );

  return (
    <View style={{ gap: 6 }}>
      {label ? (
        <Text variant="caption" tone="muted" style={{ fontWeight: '500' }}>
          {label}
        </Text>
      ) : null}
      <Pressable
        onPress={() => setOpen(true)}
        disabled={!channelId}
        style={[styles.select, { borderRadius: radius.md, borderColor: colors.border, backgroundColor: colors.surface, opacity: channelId ? 1 : 0.5 }]}
      >
        <View style={{ flex: 1 }}>
          <Text variant="bodyStrong" numberOfLines={1} tone={current ? 'default' : 'muted'}>
            {current?.name ?? t('followup.pickTemplate')}
          </Text>
          {current ? (
            <Text variant="caption" tone="muted" numberOfLines={1}>
              {[templateFolder(current), parseTemplate(current.components).body].filter(Boolean).join(' · ')}
            </Text>
          ) : null}
        </View>
        <ChevronDown size={18} color={colors.textMuted} />
      </Pressable>
      {open ? (
        <Sheet
          open
          onClose={() => setOpen(false)}
          title={t('followup.pickTemplate')}
          subtitle={t('followup.approvedOnly')}
          scroll={false}
          width={desktop ? 920 : undefined}
        >
          {desktop ? (
            <Row gap={16} style={{ alignItems: 'flex-start' }}>
              {sidebar}
              {browser}
            </Row>
          ) : (
            browser
          )}
        </Sheet>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  select: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, minHeight: 54, borderWidth: 1 },
  option: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 12, borderWidth: 1 },
  kind: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  side: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10 },
  toolbarRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
});
