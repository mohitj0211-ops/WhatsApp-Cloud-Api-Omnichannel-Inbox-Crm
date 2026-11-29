/**
 * A channel's templates: folders, search, status and category filters, sort
 * by date or name, sync from Meta, and a detail view per template (see
 * TemplateDetail) with samples, buttons, default media and folder.
 *
 * Desktop: folders in a sidebar beside a toolbar and a table. Phones: folder
 * chips above a stacked list.
 *
 * Folders live on each template (`extra.folder`, see services/crm/whatsapp),
 * so every device and team member sees the same ones.
 */
import type { Template, TemplateCategory } from '@ab-ecosystem/cpaas';
import { useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { router } from 'expo-router';
import { FileText, Folder, FolderOpen, FolderPlus, Image as ImageIcon, Inbox, LayoutGrid, MessageSquareText, Pencil, Plus, RefreshCw, Trash2, Video } from 'lucide-react-native';
import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { Button, Card, Chip, ChipRow, EmptyState, Input, Row, SearchField, SegmentedControl, Sheet, StatusPill, Text } from '@/components/ui';
import { templatesUpdatedAt, useTemplates } from '@/hooks/queries';
import { useDesktop } from '@/hooks/useDesktop';
import { formatWhen } from '@/lib/time';
import { confirmAction, showAlert } from '@/lib/dialog';
import { describeCrmError } from '@/services/crm/client';
import {
  allFolders,
  deleteTemplate,
  parseTemplate,
  savedFolders,
  saveFolders,
  setTemplateFolder,
  syncTemplates,
  templateDefaultMedia,
  templateFolder,
} from '@/services/crm/whatsapp';
import { useCan } from '@/stores/auth';
import { P } from '@/lib/permissions';
import { useTheme } from '@/theme/ThemeProvider';
import { TemplateDetail } from './TemplateDetail';

type StatusFilter = 'all' | Template['status'];
type CategoryFilter = 'all' | TemplateCategory;
type SortBy = 'newest' | 'oldest' | 'name' | 'updated';
type FolderFilter = { kind: 'all' } | { kind: 'unfiled' } | { kind: 'folder'; name: string };
/** The folder name sheet: a new folder (optionally filing a template in it) or a rename. */
type NameSheet = { mode: 'create'; file?: Template } | { mode: 'rename'; from: string };

const STATUSES: StatusFilter[] = ['all', 'approved', 'pending', 'rejected', 'draft'];
const CATEGORIES: TemplateCategory[] = ['MARKETING', 'UTILITY', 'AUTHENTICATION'];
/** Pressable's hover state, which react-native-web adds but the types leave out. */
const isHovered = (state: object) => !!(state as { hovered?: boolean }).hovered;
const time = (iso: string | undefined) => (iso ? new Date(iso).getTime() || 0 : 0);

export const useTemplateStatusColor = () => {
  const { colors } = useTheme();
  return (s: Template['status']) =>
    s === 'approved' ? colors.success : s === 'pending' ? colors.warning : s === 'rejected' ? colors.danger : colors.textMuted;
};

/** One row of the folder sidebar. */
function FolderItem({
  icon,
  label,
  count,
  selected,
  onPress,
  actions,
}: {
  icon: ReactNode;
  label: string;
  count?: number;
  selected?: boolean;
  onPress: () => void;
  actions?: ReactNode;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      style={(state) => [
        styles.folderItem,
        { backgroundColor: selected ? colors.primarySoft : isHovered(state) ? colors.surfaceAlt : 'transparent' },
      ]}
    >
      {icon}
      <Text variant="caption" numberOfLines={1} style={{ flex: 1, fontWeight: selected ? '700' : '500', color: selected ? colors.primary : colors.text }}>
        {label}
      </Text>
      {actions ?? (
        <Text variant="micro" style={{ color: selected ? colors.primary : colors.textFaint, letterSpacing: 0 }}>
          {count ?? ''}
        </Text>
      )}
    </Pressable>
  );
}

/** The small square showing what a template's header holds. */
function KindIcon({ tpl }: { tpl: Template }) {
  const { colors } = useTheme();
  const f = parseTemplate(tpl.components).header.format;
  const hasDefault = !!templateDefaultMedia(tpl);
  const Icon = f === 'IMAGE' ? ImageIcon : f === 'VIDEO' ? Video : f === 'DOCUMENT' ? FileText : MessageSquareText;
  return (
    <View style={[styles.kind, { backgroundColor: hasDefault ? colors.successSoft : colors.surfaceAlt }]}>
      <Icon size={16} color={hasDefault ? colors.success : colors.textMuted} />
    </View>
  );
}

export function TemplateLibrary({ channelId }: { channelId: string }) {
  // What the role allows with templates (owners: everything).
  const can = { create: useCan(P.templates.create), update: useCan(P.templates.update), delete: useCan(P.templates.delete) };
  const { t } = useTranslation();
  const { colors } = useTheme();
  const desktop = useDesktop();
  const qc = useQueryClient();
  const templates = useTemplates(channelId);
  const statusColor = useTemplateStatusColor();
  const [status, setStatus] = useState<StatusFilter>('all');
  const [category, setCategory] = useState<CategoryFilter>('all');
  const [sortBy, setSortBy] = useState<SortBy>('newest');
  const [folder, setFolder] = useState<FolderFilter>({ kind: 'all' });
  const [search, setSearch] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [busy, setBusy] = useState(false);
  // Bumped when the empty-folder list on this device changes, to re-read it.
  const [foldersRev, setFoldersRev] = useState(0);
  const [nameSheet, setNameSheet] = useState<NameSheet | null>(null);
  const [nameDraft, setNameDraft] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  // Re-read after every fetch: the query's data changes when the saved copy is replaced.
  const updatedAt = templates.dataUpdatedAt || templatesUpdatedAt(channelId);

  const data = useMemo(() => templates.data ?? [], [templates.data]);
  const open = openId ? (data.find((x) => x.id === openId) ?? null) : null;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- foldersRev re-reads the device list
  const folders = useMemo(() => allFolders(channelId, data), [channelId, data, foldersRev]);
  const folderCount = useMemo(() => {
    const m = new Map<string, number>();
    for (const x of data) {
      const f = templateFolder(x);
      if (f) m.set(f, (m.get(f) ?? 0) + 1);
    }
    return m;
  }, [data]);
  const unfiledCount = data.length - [...folderCount.values()].reduce((a, b) => a + b, 0);

  // Templates in the chosen folder (status counts are taken from these).
  const inFolder = useMemo(
    () =>
      data.filter((x) => {
        const f = templateFolder(x);
        return folder.kind === 'all' || (folder.kind === 'unfiled' ? !f : f === folder.name);
      }),
    [data, folder],
  );
  const statusCount = (s: StatusFilter) => (s === 'all' ? inFolder.length : inFolder.filter((x) => x.status === s).length);

  const list = useMemo(() => {
    const q = search.trim().toLowerCase();
    const out = inFolder.filter(
      (x) =>
        (status === 'all' || x.status === status) &&
        (category === 'all' || x.category === category) &&
        (!q || x.name.toLowerCase().includes(q) || parseTemplate(x.components).body.toLowerCase().includes(q)),
    );
    const by: Record<SortBy, (a: Template, b: Template) => number> = {
      newest: (a, b) => time(b.createdAt) - time(a.createdAt),
      oldest: (a, b) => time(a.createdAt) - time(b.createdAt),
      updated: (a, b) => time(b.updatedAt) - time(a.updatedAt),
      name: (a, b) => a.name.localeCompare(b.name),
    };
    return out.sort(by[sortBy]);
  }, [inFolder, status, category, search, sortBy]);

  /** Puts updated templates into the screen's list (the on-device copy is updated by the service). */
  const replaceInList = (changed: Template[]) => {
    const byId = new Map(changed.map((x) => [x.id, x]));
    qc.setQueryData<Template[]>(['wa', 'templates', channelId], (old) => old?.map((x) => byId.get(x.id) ?? x));
  };

  const sync = async () => {
    setSyncing(true);
    try {
      const r = await syncTemplates(channelId);
      await qc.invalidateQueries({ queryKey: ['wa', 'templates', channelId] });
      showAlert(t('whatsapp.synced'), t('whatsapp.syncedBody', { fetched: r.fetched, updated: r.updated + r.created }));
    } catch (err) {
      showAlert(t('whatsapp.syncFailed'), describeCrmError(err));
    } finally {
      setSyncing(false);
    }
  };

  const remove = async (tpl: Template) => {
    const ok = await confirmAction({
      title: t('whatsapp.deleteTitle', { name: tpl.name }),
      message: tpl.status === 'draft' ? t('whatsapp.deleteDraft') : t('whatsapp.deleteMeta'),
      confirmText: t('common.delete'),
      cancelText: t('common.cancel'),
      destructive: true,
    });
    if (!ok) return;
    try {
      await deleteTemplate(channelId, tpl.id);
      setOpenId(null);
      void qc.invalidateQueries({ queryKey: ['wa', 'templates', channelId] });
    } catch (err) {
      showAlert(t('common.errorTitle'), describeCrmError(err));
    }
  };

  /** Files one template in a folder (null = unfiled). */
  const moveTo = async (tpl: Template, to: string | null) => {
    if (templateFolder(tpl) === to) return;
    setBusy(true);
    try {
      replaceInList([await setTemplateFolder(channelId, tpl, to)]);
      // A folder with a template in it no longer needs remembering on the device.
      if (to) {
        saveFolders(
          channelId,
          savedFolders(channelId).filter((f) => f !== to),
        );
        setFoldersRev((n) => n + 1);
      }
    } catch (err) {
      showAlert(t('templateFolders.moveFailed'), describeCrmError(err));
    } finally {
      setBusy(false);
    }
  };

  /** Moves every template of a folder to `to` (null = unfiled), one by one. */
  const moveAll = async (from: string, to: string | null) => {
    const members = data.filter((x) => templateFolder(x) === from);
    const done: Template[] = [];
    let failed = 0;
    for (const tpl of members) {
      try {
        done.push(await setTemplateFolder(channelId, tpl, to));
      } catch {
        failed += 1;
      }
    }
    replaceInList(done);
    if (failed) showAlert(t('templateFolders.moveFailed'), t('templateFolders.someFailed', { count: failed }));
  };

  const openCreate = (file?: Template) => {
    setNameDraft('');
    setNameSheet({ mode: 'create', file });
  };
  const openRename = (from: string) => {
    setNameDraft(from);
    setNameSheet({ mode: 'rename', from });
  };

  const submitName = async () => {
    const sheet = nameSheet;
    const name = nameDraft.trim();
    if (!sheet || !name) return;
    const clash = folders.some((f) => f.toLowerCase() === name.toLowerCase() && (sheet.mode === 'create' || f !== sheet.from));
    if (clash) {
      showAlert(t('templateFolders.exists', { name }));
      return;
    }
    setBusy(true);
    try {
      if (sheet.mode === 'create') {
        if (sheet.file) await moveTo(sheet.file, name);
        else {
          saveFolders(channelId, [...savedFolders(channelId), name]);
          setFolder({ kind: 'folder', name });
        }
      } else {
        await moveAll(sheet.from, name);
        saveFolders(
          channelId,
          savedFolders(channelId).map((f) => (f === sheet.from ? name : f)),
        );
        setFolder({ kind: 'folder', name });
      }
      setFoldersRev((n) => n + 1);
      setNameSheet(null);
    } finally {
      setBusy(false);
    }
  };

  const deleteFolder = async (name: string) => {
    const count = folderCount.get(name) ?? 0;
    const ok = await confirmAction({
      title: t('templateFolders.deleteTitle', { name }),
      message: count ? t('templateFolders.deleteBody', { count }) : t('templateFolders.deleteEmpty'),
      confirmText: t('templateFolders.deleteFolder'),
      cancelText: t('common.cancel'),
      destructive: true,
    });
    if (!ok) return;
    setBusy(true);
    try {
      if (count) await moveAll(name, null);
      saveFolders(
        channelId,
        savedFolders(channelId).filter((f) => f !== name),
      );
      setFoldersRev((n) => n + 1);
      setFolder({ kind: 'all' });
    } finally {
      setBusy(false);
    }
  };

  const isFolder = (name: string) => folder.kind === 'folder' && folder.name === name;
  const folderTitle = folder.kind === 'all' ? t('templateFolders.allTemplates') : folder.kind === 'unfiled' ? t('templateFolders.unfiled') : folder.name;
  const emptyFolder = folder.kind === 'folder' && !(folderCount.get(folder.name) ?? 0);

  /* ------------------------------- pieces -------------------------------- */

  const header = (
    <Row style={{ justifyContent: 'space-between', flexWrap: 'wrap', rowGap: 10 }}>
      <View style={{ gap: 2, flexShrink: 1 }}>
        <Text variant="h3">{t('templateFolders.heading')}</Text>
        <Text variant="caption" tone="muted">
          {t('templateFolders.summary', { count: data.length })} ·{' '}
          {updatedAt ? t('whatsapp.updatedAgo', { when: formatWhen(new Date(updatedAt)) }) : t('whatsapp.neverDownloaded')}
        </Text>
      </View>
      <Row gap={8}>
        {can.update ? (
          <Button
            size="sm"
            variant="secondary"
            title={t('whatsapp.resync')}
            icon={syncing ? <ActivityIndicator size="small" color={colors.text} /> : <RefreshCw size={15} color={colors.text} />}
            disabled={syncing}
            onPress={() => void sync()}
          />
        ) : null}
        {can.create ? (
          <Button
            size="sm"
            title={t('whatsapp.newTemplate')}
            icon={<Plus size={16} color={colors.onPrimary} />}
            onPress={() => router.push({ pathname: '/(app)/whatsapp/template-new', params: { channelId } })}
          />
        ) : null}
      </Row>
    </Row>
  );

  const folderActions = (name: string) =>
    can.update ? (
      <Row gap={2}>
        <Pressable onPress={() => openRename(name)} hitSlop={6} style={styles.iconBtn} accessibilityLabel={t('templateFolders.rename')}>
          <Pencil size={14} color={colors.primary} />
        </Pressable>
        <Pressable onPress={() => void deleteFolder(name)} hitSlop={6} style={styles.iconBtn} accessibilityLabel={t('templateFolders.deleteFolder')}>
          <Trash2 size={14} color={colors.danger} />
        </Pressable>
      </Row>
    ) : undefined;

  const sidebar = (
    <Card padded={false} style={{ padding: 8 }}>
      <Row style={{ justifyContent: 'space-between', paddingHorizontal: 8, paddingTop: 6, paddingBottom: 8 }}>
        <Text variant="micro" tone="faint">
          {t('templateFolders.title').toUpperCase()}
        </Text>
        {busy ? <ActivityIndicator size="small" color={colors.primary} /> : null}
      </Row>
      <FolderItem
        icon={<LayoutGrid size={16} color={folder.kind === 'all' ? colors.primary : colors.textMuted} />}
        label={t('templateFolders.allTemplates')}
        count={data.length}
        selected={folder.kind === 'all'}
        onPress={() => setFolder({ kind: 'all' })}
      />
      <FolderItem
        icon={<Inbox size={16} color={folder.kind === 'unfiled' ? colors.primary : colors.textMuted} />}
        label={t('templateFolders.unfiled')}
        count={unfiledCount}
        selected={folder.kind === 'unfiled'}
        onPress={() => setFolder({ kind: 'unfiled' })}
      />
      {folders.length ? <View style={[styles.divider, { backgroundColor: colors.border }]} /> : null}
      {folders.map((f) => (
        <FolderItem
          key={f}
          icon={isFolder(f) ? <FolderOpen size={16} color={colors.primary} /> : <Folder size={16} color={colors.textMuted} />}
          label={f}
          count={folderCount.get(f) ?? 0}
          selected={isFolder(f)}
          onPress={() => setFolder({ kind: 'folder', name: f })}
          actions={isFolder(f) ? folderActions(f) : undefined}
        />
      ))}
      {can.update ? (
        <Pressable onPress={() => openCreate()} style={[styles.folderItem, { marginTop: 4 }]}>
          <FolderPlus size={16} color={colors.primary} />
          <Text variant="caption" tone="primary" style={{ fontWeight: '600' }}>
            {t('templateFolders.new')}
          </Text>
        </Pressable>
      ) : null}
    </Card>
  );

  const folderChips = (
    <View style={{ gap: 8 }}>
      <ChipRow bleed={0}>
        <Chip small label={`${t('templateFolders.all')} · ${data.length}`} selected={folder.kind === 'all'} onPress={() => setFolder({ kind: 'all' })} />
        <Chip small label={`${t('templateFolders.unfiled')} · ${unfiledCount}`} selected={folder.kind === 'unfiled'} onPress={() => setFolder({ kind: 'unfiled' })} />
        {folders.map((f) => (
          <Chip
            key={f}
            small
            icon={<Folder size={14} color={isFolder(f) ? colors.primary : colors.textMuted} />}
            label={`${f} · ${folderCount.get(f) ?? 0}`}
            selected={isFolder(f)}
            onPress={() => setFolder({ kind: 'folder', name: f })}
          />
        ))}
        {can.update ? <Chip small tone="primary" icon={<FolderPlus size={14} color={colors.primary} />} label={t('templateFolders.new')} onPress={() => openCreate()} /> : null}
      </ChipRow>
      {folder.kind === 'folder' && can.update ? (
        <Row gap={16} style={{ marginStart: 4 }}>
          <Pressable onPress={() => openRename(folder.name)} hitSlop={6} style={styles.linkBtn}>
            <Pencil size={14} color={colors.primary} />
            <Text variant="caption" tone="primary" style={{ fontWeight: '600' }}>
              {t('templateFolders.rename')}
            </Text>
          </Pressable>
          <Pressable onPress={() => void deleteFolder(folder.name)} hitSlop={6} style={styles.linkBtn}>
            <Trash2 size={14} color={colors.danger} />
            <Text variant="caption" tone="danger" style={{ fontWeight: '600' }}>
              {t('templateFolders.deleteFolder')}
            </Text>
          </Pressable>
        </Row>
      ) : null}
    </View>
  );

  const toolbar = (
    <Card style={{ gap: 12 }}>
      <Row style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <Text variant="bodyStrong" numberOfLines={1} style={{ flexShrink: 1 }}>
          {folderTitle}
        </Text>
        <Text variant="caption" tone="muted">
          {t('templateFolders.showing', { count: list.length, total: inFolder.length })}
        </Text>
      </Row>
      <SearchField value={search} onChangeText={setSearch} placeholder={t('whatsapp.searchTemplates')} />
      <ChipRow bleed={0}>
        {STATUSES.map((s) => (
          <Chip key={s} small label={`${t(`whatsapp.status.${s}`)} · ${statusCount(s)}`} selected={status === s} onPress={() => setStatus(s)} />
        ))}
      </ChipRow>
      <View style={desktop ? styles.toolbarRow : { gap: 10 }}>
        <ChipRow bleed={0}>
          <Chip small label={t('templateFolders.allCategories')} selected={category === 'all'} onPress={() => setCategory('all')} />
          {CATEGORIES.map((c) => (
            <Chip key={c} small label={t(`whatsapp.category.${c}`)} selected={category === c} onPress={() => setCategory(c)} />
          ))}
        </ChipRow>
        <View style={desktop ? { width: 420 } : undefined}>
          <SegmentedControl
            value={sortBy}
            onChange={setSortBy}
            options={[
              { value: 'newest', label: t('templateFolders.sort.newest') },
              { value: 'oldest', label: t('templateFolders.sort.oldest') },
              { value: 'updated', label: t('templateFolders.sort.updated') },
              { value: 'name', label: t('templateFolders.sort.name') },
            ]}
          />
        </View>
      </View>
    </Card>
  );

  const dateOf = (tpl: Template) => dayjs(sortBy === 'updated' ? tpl.updatedAt : tpl.createdAt).format('D MMM YYYY');

  const table = (
    <Card padded={false} style={{ overflow: 'hidden' }}>
      {desktop && list.length ? (
        <Row style={[styles.th, { backgroundColor: colors.surfaceAlt, borderBottomColor: colors.border }]}>
          <Text variant="micro" tone="faint" style={{ flex: 1 }}>
            {t('templateFolders.col.template')}
          </Text>
          <Text variant="micro" tone="faint" style={styles.cCat}>
            {t('templateFolders.col.category')}
          </Text>
          <Text variant="micro" tone="faint" style={styles.cFolder}>
            {t('templateFolders.col.folder')}
          </Text>
          <Text variant="micro" tone="faint" style={styles.cDate}>
            {sortBy === 'updated' ? t('templateFolders.col.updated') : t('templateFolders.col.created')}
          </Text>
          <Text variant="micro" tone="faint" style={styles.cStatus}>
            {t('templateFolders.col.status')}
          </Text>
        </Row>
      ) : null}
      {templates.isLoading ? <ActivityIndicator style={{ padding: 24 }} color={colors.primary} /> : null}
      {templates.error ? (
        <Text tone="danger" style={{ padding: 14 }}>
          {describeCrmError(templates.error)}
        </Text>
      ) : null}
      {!templates.isLoading && !list.length ? (
        <EmptyState
          icon={<MessageSquareText size={26} color="#fff" />}
          title={emptyFolder ? t('templateFolders.emptyFolder') : t('whatsapp.noTemplates')}
          body={emptyFolder ? t('templateFolders.emptyFolderBody') : t('whatsapp.noTemplatesBody')}
        />
      ) : null}
      {list.map((tpl, i) => {
        const body = parseTemplate(tpl.components).body;
        const f = templateFolder(tpl);
        const border = i < list.length - 1 ? { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border } : null;
        return desktop ? (
          <Pressable
            key={tpl.id}
            onPress={() => setOpenId(tpl.id)}
            style={(state) => [styles.tr, border, isHovered(state) && { backgroundColor: colors.surfaceAlt }]}
          >
            <Row gap={12} style={{ flex: 1, minWidth: 0 }}>
              <KindIcon tpl={tpl} />
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <Text variant="bodyStrong" numberOfLines={1}>
                  {tpl.name}
                </Text>
                <Text variant="caption" tone="muted" numberOfLines={1}>
                  {body.replace(/\s+/g, ' ') || '—'}
                </Text>
              </View>
            </Row>
            <Text variant="caption" tone="muted" style={styles.cCat} numberOfLines={1}>
              {t(`whatsapp.category.${tpl.category}`, { defaultValue: tpl.category })}
            </Text>
            <View style={styles.cFolder}>
              {f ? (
                <Row gap={6}>
                  <Folder size={13} color={colors.textMuted} />
                  <Text variant="caption" tone="muted" numberOfLines={1} style={{ flexShrink: 1 }}>
                    {f}
                  </Text>
                </Row>
              ) : (
                <Text variant="caption" tone="faint">
                  —
                </Text>
              )}
            </View>
            <Text variant="caption" tone="muted" style={styles.cDate}>
              {dateOf(tpl)}
            </Text>
            <View style={styles.cStatus}>
              <StatusPill label={t(`whatsapp.status.${tpl.status}`)} color={statusColor(tpl.status)} />
            </View>
          </Pressable>
        ) : (
          <Pressable key={tpl.id} onPress={() => setOpenId(tpl.id)} style={[styles.mRow, border]}>
            <KindIcon tpl={tpl} />
            <View style={{ flex: 1, gap: 3 }}>
              <Text variant="bodyStrong" numberOfLines={1}>
                {tpl.name}
              </Text>
              <Text variant="caption" tone="muted" numberOfLines={2}>
                {body || '—'}
              </Text>
              <Text variant="micro" tone="faint" style={{ letterSpacing: 0 }} numberOfLines={1}>
                {t(`whatsapp.category.${tpl.category}`, { defaultValue: tpl.category })} · {dateOf(tpl)}
                {f ? ` · ${f}` : ''}
              </Text>
            </View>
            <StatusPill label={t(`whatsapp.status.${tpl.status}`)} color={statusColor(tpl.status)} />
          </Pressable>
        );
      })}
    </Card>
  );

  return (
    <View style={{ gap: 14, marginTop: 6 }}>
      {header}
      {desktop ? (
        <Row gap={16} style={{ alignItems: 'flex-start' }}>
          <View style={{ width: 240, flexShrink: 0 }}>{sidebar}</View>
          <View style={{ flex: 1, minWidth: 0, gap: 12 }}>
            {toolbar}
            {table}
          </View>
        </Row>
      ) : (
        <>
          {folderChips}
          {toolbar}
          {table}
        </>
      )}

      {open ? (
        <TemplateDetail
          channelId={channelId}
          template={open}
          folders={folders}
          statusColor={statusColor}
          canUpdate={can.update}
          canDelete={can.delete}
          onClose={() => setOpenId(null)}
          onChanged={(x) => replaceInList([x])}
          onMove={(x, to) => void moveTo(x, to)}
          onNewFolder={(x) => openCreate(x)}
          onDelete={(x) => void remove(x)}
        />
      ) : null}

      {nameSheet ? (
        <Sheet
          open
          onClose={() => setNameSheet(null)}
          title={nameSheet.mode === 'create' ? t('templateFolders.newTitle') : t('templateFolders.renameTitle')}
          subtitle={nameSheet.mode === 'create' && nameSheet.file ? t('templateFolders.newFor', { name: nameSheet.file.name }) : undefined}
          footer={
            <Button
              title={nameSheet.mode === 'create' ? t('templateFolders.create') : t('templateFolders.save')}
              disabled={!nameDraft.trim() || busy}
              loading={busy}
              onPress={() => void submitName()}
            />
          }
        >
          <Input
            label={t('templateFolders.nameLabel')}
            value={nameDraft}
            onChangeText={setNameDraft}
            placeholder={t('templateFolders.namePlaceholder')}
            autoFocus
            maxLength={40}
            onSubmitEditing={() => void submitName()}
          />
        </Sheet>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  folderItem: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, paddingVertical: 9, borderRadius: 10 },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: 6, marginHorizontal: 8 },
  iconBtn: { width: 24, height: 24, borderRadius: 6, alignItems: 'center', justifyContent: 'center' },
  linkBtn: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  toolbarRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 16 },
  th: { paddingHorizontal: 16, paddingVertical: 10, gap: 12, borderBottomWidth: StyleSheet.hairlineWidth },
  tr: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingVertical: 12 },
  mRow: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  kind: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  cCat: { width: 110 },
  cFolder: { width: 160 },
  cDate: { width: 104 },
  cStatus: { width: 104, alignItems: 'flex-start' },
});
