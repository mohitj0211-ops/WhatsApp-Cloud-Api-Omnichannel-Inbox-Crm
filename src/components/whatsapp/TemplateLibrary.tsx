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
import { ListSkeleton } from '@/components/ListSkeleton';
import type { Template, TemplateCategory } from '@ab-ecosystem/cpaas';
import { useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { router } from 'expo-router';
import { Check, FileText, Folder, FolderInput, FolderOpen, FolderPlus, Image as ImageIcon, Inbox, LayoutGrid, MessageSquareText, Minus, Pencil, Plus, RefreshCw, Trash2, Video, X } from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Platform, Pressable, StyleSheet, View, type GestureResponderEvent } from 'react-native';

import { Button, Card, Chip, ChipRow, EmptyState, Input, Row, SearchField, SegmentedControl, Sheet, StatusPill, Text } from '@/components/ui';
import { DragSource, DropTarget } from '@/components/ui/DragDrop';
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
import { CategoryBadge, ReadableBody } from '@/components/whatsapp/TemplatePicker';
import { useTheme } from '@/theme/ThemeProvider';
import { TemplateDetail } from './TemplateDetail';

type StatusFilter = 'all' | Template['status'];
type CategoryFilter = 'all' | TemplateCategory;
type SortBy = 'newest' | 'oldest' | 'name' | 'updated';
type FolderFilter = { kind: 'all' } | { kind: 'unfiled' } | { kind: 'folder'; name: string };
/** The folder name sheet: a new folder (optionally filing a template in it) or a rename. */
type NameSheet = { mode: 'create'; file?: Template; bulk?: boolean } | { mode: 'rename'; from: string };

const STATUSES: StatusFilter[] = ['all', 'approved', 'pending', 'rejected', 'draft'];
const CATEGORIES: TemplateCategory[] = ['MARKETING', 'UTILITY', 'AUTHENTICATION'];
/** Pressable's hover state, which react-native-web adds but the types leave out. */
const isHovered = (state: object) => !!(state as { hovered?: boolean }).hovered;
/** Shift / Cmd / Ctrl held during a click (web). */
const mods = (e?: GestureResponderEvent) => {
  const n = (e?.nativeEvent ?? {}) as { shiftKey?: boolean; metaKey?: boolean; ctrlKey?: boolean };
  return { shift: !!n.shiftKey, toggle: !!(n.metaKey || n.ctrlKey) };
};
/** Runs `fn` over `items`, a few at a time. */
const inBatches = async <T, R>(items: T[], size: number, fn: (x: T) => Promise<R>, onDone?: (n: number) => void) => {
  const out: PromiseSettledResult<R>[] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(...(await Promise.allSettled(items.slice(i, i + size).map(fn))));
    onDone?.(Math.min(i + size, items.length));
  }
  return out;
};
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

function Checkbox({ state, onPress, label }: { state: 'on' | 'off' | 'some'; onPress: (e: GestureResponderEvent) => void; label: string }) {
  const { colors } = useTheme();
  const on = state !== 'off';
  return (
    <Pressable onPress={onPress} hitSlop={8} accessibilityRole="checkbox" accessibilityState={{ checked: state === 'some' ? 'mixed' : on }} accessibilityLabel={label}>
      <View style={[styles.check, { borderColor: on ? colors.primary : colors.borderStrong, backgroundColor: on ? colors.primary : colors.surface }]}>
        {state === 'on' ? <Check size={13} color={colors.onPrimary} strokeWidth={3} /> : state === 'some' ? <Minus size={13} color={colors.onPrimary} strokeWidth={3} /> : null}
      </View>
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

/** `scope`: 'tm' = only the TagMango templates (sb_tm_…), 'wa' = everything else, undefined = all. */
export function TemplateLibrary({ channelId, scope }: { channelId: string; scope?: 'tm' | 'wa' }) {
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
  // List or card layout, remembered on this device (web).
  const [view, setViewState] = useState<'list' | 'cards'>(() => {
    try { return (globalThis as { localStorage?: Storage }).localStorage?.getItem('tpl.view') === 'cards' ? 'cards' : 'list'; } catch { return 'list'; }
  });
  const setView = (v: 'list' | 'cards') => { setViewState(v); try { (globalThis as { localStorage?: Storage }).localStorage?.setItem('tpl.view', v); } catch { /* ignore */ } };
  const [busy, setBusy] = useState(false);
  // Bumped when the empty-folder list on this device changes, to re-read it.
  const [foldersRev, setFoldersRev] = useState(0);
  const [nameSheet, setNameSheet] = useState<NameSheet | null>(null);
  const [nameDraft, setNameDraft] = useState('');
  const [openId, setOpenId] = useState<string | null>(null);
  // Multi-select: chosen template ids, the row Shift-click ranges from, and bulk progress.
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [anchor, setAnchor] = useState<string | null>(null);
  const [bulk, setBulk] = useState<{ label: string; done: number; total: number } | null>(null);
  const [moveSheet, setMoveSheet] = useState(false);
  const selecting = selected.size > 0;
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
  // What this page lists: with two sources (WA Starbuz / TagMango) only the chosen one.
  // Every number on the page (heading, folders, status chips, "Showing") counts this same set.
  const scoped = useMemo(() => (scope ? data.filter((x) => x.name.startsWith('sb_tm_') === (scope === 'tm')) : data), [data, scope]);
  const shownFolderCount = useMemo(() => {
    const m = new Map<string, number>();
    for (const x of scoped) {
      const f = templateFolder(x);
      if (f) m.set(f, (m.get(f) ?? 0) + 1);
    }
    return m;
  }, [scoped]);
  const unfiledCount = scoped.length - [...shownFolderCount.values()].reduce((a, b) => a + b, 0);
  const approvedCount = scoped.filter((x) => x.status === 'approved').length;
  const elsewhere = data.length - scoped.length;

  // Templates in the chosen folder (status counts are taken from these).
  const inFolder = useMemo(
    () =>
      scoped.filter((x) => {
        const f = templateFolder(x);
        return folder.kind === 'all' || (folder.kind === 'unfiled' ? !f : f === folder.name);
      }),
    [scoped, folder],
  );
  const statusCount = (s: StatusFilter) => (s === 'all' ? inFolder.length : inFolder.filter((x) => x.status === s).length);

  const list = useMemo(() => {
    const q = search.trim().toLowerCase();
    const out = inFolder.filter(
      (x) =>
        (status === 'all' || x.status === status) &&
        (category === 'all' || x.category === category) &&
        (!q || x.name.toLowerCase().replace(/_/g, ' ').includes(q.replace(/_/g, ' ')) || parseTemplate(x.components).body.toLowerCase().includes(q)),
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

  // The TagMango templates are submitted straight to Meta, so this device's copy may not have them yet: fetch once.
  const autoSynced = useRef(false);
  useEffect(() => {
    if (scope !== 'tm' || autoSynced.current || templates.isLoading || !templates.data) return;
    if (templates.data.some((x) => x.name.startsWith('sb_tm_'))) return;
    autoSynced.current = true;
    syncTemplates(channelId)
      .then(() => qc.invalidateQueries({ queryKey: ['wa', 'templates', channelId] }))
      .catch(() => undefined);
  }, [scope, templates.isLoading, templates.data, channelId, qc]);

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
        else if (sheet.bulk) {
          await bulkMove(chosen(), name);
          clearSelection();
          setFolder({ kind: 'folder', name });
        } else {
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

  /* ------------------------------ selection ------------------------------ */

  const clearSelection = () => {
    setSelected(new Set());
    setAnchor(null);
  };
  /** Checkbox or row tap: Shift selects the range from the last one, otherwise toggles this one. */
  const toggle = (id: string, e?: GestureResponderEvent) => {
    const { shift } = mods(e);
    setSelected((prev) => {
      const next = new Set(prev);
      if (shift && anchor) {
        const a = list.findIndex((x) => x.id === anchor);
        const b = list.findIndex((x) => x.id === id);
        if (a >= 0 && b >= 0) {
          for (let i = Math.min(a, b); i <= Math.max(a, b); i++) next.add(list[i].id);
          return next;
        }
      }
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
    setAnchor(id);
  };
  const visibleSelected = list.filter((x) => selected.has(x.id)).length;
  const headerState: 'on' | 'off' | 'some' = !visibleSelected ? 'off' : visibleSelected === list.length ? 'on' : 'some';
  const toggleAllVisible = () =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (headerState === 'on') list.forEach((x) => next.delete(x.id));
      else list.forEach((x) => next.add(x.id));
      return next;
    });
  const chosen = () => data.filter((x) => selected.has(x.id));

  /** Files several templates in a folder (null = unfiled), a few at a time. */
  const bulkMove = async (items: Template[], to: string | null) => {
    const todo = items.filter((x) => templateFolder(x) !== to);
    if (!todo.length) return;
    setBulk({ label: to ? t('bulkTpl.moving', { folder: to }) : t('bulkTpl.unfiling'), done: 0, total: todo.length });
    const res = await inBatches(todo, 4, (x) => setTemplateFolder(channelId, x, to), (done) => setBulk((b) => (b ? { ...b, done } : b)));
    replaceInList(res.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : [])));
    const failed = res.filter((r) => r.status === 'rejected').length;
    if (to) {
      saveFolders(
        channelId,
        savedFolders(channelId).filter((f) => f !== to),
      );
      setFoldersRev((n) => n + 1);
    }
    setBulk(null);
    if (failed) showAlert(t('templateFolders.moveFailed'), t('templateFolders.someFailed', { count: failed }));
  };

  /** A drop on a folder: the dragged row, or the whole selection when the dragged row is part of it. */
  const dropOn = (to: string | null) => (payload: string) => {
    const ids = selected.has(payload) ? [...selected] : [payload];
    void bulkMove(
      data.filter((x) => ids.includes(x.id)),
      to,
    ).then(() => {
      if (selected.has(payload)) clearSelection();
    });
  };

  const bulkDelete = async () => {
    const items = chosen();
    const ok = await confirmAction({
      title: t('bulkTpl.deleteTitle', { count: items.length }),
      message: t('bulkTpl.deleteBody', { count: items.length }),
      confirmText: t('bulkTpl.deleteConfirm', { count: items.length }),
      cancelText: t('common.cancel'),
      destructive: true,
    });
    if (!ok) return;
    setBulk({ label: t('bulkTpl.deleting'), done: 0, total: items.length });
    const res = await inBatches(items, 3, (x) => deleteTemplate(channelId, x.id), (done) => setBulk((b) => (b ? { ...b, done } : b)));
    const failed = res.filter((r) => r.status === 'rejected').length;
    setBulk(null);
    clearSelection();
    void qc.invalidateQueries({ queryKey: ['wa', 'templates', channelId] });
    if (failed) showAlert(t('bulkTpl.deleteFailed'), t('bulkTpl.deleteSomeFailed', { count: failed }));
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
          {t('templateFolders.summary', { count: scoped.length })} · {t('templateFolders.approvedCount', { count: approvedCount })}
          {scope && elsewhere ? ` · ${t('templateFolders.plusOther', { count: elsewhere, source: scope === 'tm' ? 'WA Starbuz templates' : 'TagMango templates' })}` : ''} ·{' '}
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
          <Pencil size={14} color={colors.primaryText} />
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
          {t('templateFolders.title')}
        </Text>
        {busy ? <ActivityIndicator size="small" color={colors.primary} /> : null}
      </Row>
      <FolderItem
        icon={<LayoutGrid size={16} color={folder.kind === 'all' ? colors.primary : colors.textMuted} />}
        label={t('templateFolders.allTemplates')}
        count={scoped.length}
        selected={folder.kind === 'all'}
        onPress={() => setFolder({ kind: 'all' })}
      />
      <DropTarget onDrop={dropOn(null)}>
        {(over) => (
          <FolderItem
            icon={<Inbox size={16} color={folder.kind === 'unfiled' || over ? colors.primary : colors.textMuted} />}
            label={t('templateFolders.unfiled')}
            count={unfiledCount}
            selected={folder.kind === 'unfiled' || over}
            onPress={() => setFolder({ kind: 'unfiled' })}
          />
        )}
      </DropTarget>
      {folders.length ? <View style={[styles.divider, { backgroundColor: colors.border }]} /> : null}
      {folders.map((f) => (
        <DropTarget key={f} onDrop={dropOn(f)}>
          {(over) => (
            <FolderItem
              icon={isFolder(f) || over ? <FolderOpen size={16} color={colors.primaryText} /> : <Folder size={16} color={colors.textMuted} />}
              label={f}
              count={shownFolderCount.get(f) ?? 0}
              selected={isFolder(f) || over}
              onPress={() => setFolder({ kind: 'folder', name: f })}
              actions={isFolder(f) && !over ? folderActions(f) : undefined}
            />
          )}
        </DropTarget>
      ))}
      {Platform.OS === 'web' && folders.length ? (
        <Text variant="micro" tone="faint" style={{ paddingHorizontal: 10, paddingTop: 8, letterSpacing: 0 }}>
          {t('bulkTpl.dragHint')}
        </Text>
      ) : null}
      {can.update ? (
        <Pressable onPress={() => openCreate()} style={[styles.folderItem, { marginTop: 4 }]}>
          <FolderPlus size={16} color={colors.primaryText} />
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
        <Chip small label={`${t('templateFolders.all')} · ${scoped.length}`} selected={folder.kind === 'all'} onPress={() => setFolder({ kind: 'all' })} />
        <Chip small label={`${t('templateFolders.unfiled')} · ${unfiledCount}`} selected={folder.kind === 'unfiled'} onPress={() => setFolder({ kind: 'unfiled' })} />
        {folders.map((f) => (
          <Chip
            key={f}
            small
            icon={<Folder size={14} color={isFolder(f) ? colors.primary : colors.textMuted} />}
            label={`${f} · ${shownFolderCount.get(f) ?? 0}`}
            selected={isFolder(f)}
            onPress={() => setFolder({ kind: 'folder', name: f })}
          />
        ))}
        {can.update ? <Chip small tone="primary" icon={<FolderPlus size={14} color={colors.primaryText} />} label={t('templateFolders.new')} onPress={() => openCreate()} /> : null}
      </ChipRow>
      {folder.kind === 'folder' && can.update ? (
        <Row gap={16} style={{ marginStart: 4 }}>
          <Pressable onPress={() => openRename(folder.name)} hitSlop={6} style={styles.linkBtn}>
            <Pencil size={14} color={colors.primaryText} />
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

  const bulkBar =
    selecting || bulk ? (
      <View style={[styles.bulkBar, { backgroundColor: colors.heroTo }]}>
        {bulk ? (
          <Row gap={10} style={{ flex: 1 }}>
            <ActivityIndicator size="small" color={colors.onHero} />
            <Text variant="caption" style={{ color: colors.onHero, fontWeight: '600' }}>
              {bulk.label} · {bulk.done}/{bulk.total}
            </Text>
          </Row>
        ) : (
          <>
            <Row gap={10} style={{ flex: 1, minWidth: 0 }}>
              <Pressable onPress={clearSelection} hitSlop={8} accessibilityLabel={t('bulkTpl.clear')}>
                <X size={18} color={colors.onHero} />
              </Pressable>
              <Text variant="caption" style={{ color: colors.onHero, fontWeight: '700' }}>
                {t('bulkTpl.selected', { count: selected.size })}
              </Text>
              {headerState !== 'on' && list.length > visibleSelected ? (
                <Pressable onPress={toggleAllVisible} hitSlop={6}>
                  <Text variant="caption" style={{ color: 'rgba(255,255,255,0.8)', textDecorationLine: 'underline' }}>
                    {t('bulkTpl.selectAllN', { count: list.length })}
                  </Text>
                </Pressable>
              ) : null}
            </Row>
            <Row gap={8}>
              {can.update ? (
                <Button size="sm" variant="light" title={t('bulkTpl.moveTo')} icon={<FolderInput size={15} color={colors.text} />} onPress={() => setMoveSheet(true)} />
              ) : null}
              {can.delete ? (
                <Button size="sm" variant="danger" title={t('common.delete')} icon={<Trash2 size={15} color={colors.onStatus} />} onPress={() => void bulkDelete()} />
              ) : null}
            </Row>
          </>
        )}
      </View>
    ) : null;

  const dateOf = (tpl: Template) => dayjs(sortBy === 'updated' ? tpl.updatedAt : tpl.createdAt).format('D MMM YYYY');

  // An empty list's one obvious next step: make the first template (not for synced TagMango ones).
  const newAction =
    can.create && scope !== 'tm'
      ? { label: t('whatsapp.newTemplate'), go: () => router.push({ pathname: '/(app)/whatsapp/template-new', params: { channelId } }) }
      : undefined;

  const table = (
    <Card padded={false} style={{ overflow: 'hidden' }}>
      {desktop && list.length ? (
        <Row style={[styles.th, { backgroundColor: colors.surfaceAlt, borderBottomColor: colors.border }]}>
          <Checkbox state={headerState} onPress={toggleAllVisible} label={t('bulkTpl.selectAll')} />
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
      {templates.isLoading ? <ListSkeleton /> : null}
      {templates.error ? (
        <Text tone="danger" style={{ padding: 14 }}>
          {describeCrmError(templates.error)}
        </Text>
      ) : null}
      {!templates.isLoading && !templates.error && !list.length ? (
        <EmptyState
          icon={<MessageSquareText size={26} color={colors.onPrimary} />}
          title={emptyFolder ? t('templateFolders.emptyFolder') : t('whatsapp.noTemplates')}
          body={emptyFolder ? t('templateFolders.emptyFolderBody') : t('whatsapp.noTemplatesBody')}
          action={emptyFolder ? undefined : newAction?.label}
          onAction={emptyFolder ? undefined : newAction?.go}
        />
      ) : null}
      {list.map((tpl, i) => {
        const parsedTpl = parseTemplate(tpl.components);
        const f = templateFolder(tpl);
        const border = i < list.length - 1 ? { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border } : null;
        const isSel = selected.has(tpl.id);
        return desktop ? (
          <DragSource key={tpl.id} payload={tpl.id}>
          <Pressable
            onPress={(e) => {
              const m = mods(e);
              if (m.shift || m.toggle || selecting) toggle(tpl.id, e);
              else setOpenId(tpl.id);
            }}
            style={(state) => [styles.tr, border, { backgroundColor: isSel ? colors.primarySoft : isHovered(state) ? colors.surfaceAlt : 'transparent' }]}
          >
            <Checkbox state={isSel ? 'on' : 'off'} onPress={(e) => toggle(tpl.id, e)} label={t('bulkTpl.select', { name: tpl.name })} />
            <Row gap={12} style={{ flex: 1, minWidth: 0 }}>
              <KindIcon tpl={tpl} />
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <Text variant="bodyStrong" numberOfLines={1}>
                  {tpl.name}
                </Text>
                <ReadableBody tpl={tpl} parsed={parsedTpl} lines={1} />
              </View>
            </Row>
            <View style={styles.cCat}>
              <CategoryBadge category={tpl.category} />
            </View>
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
          </DragSource>
        ) : (
          <Pressable
            key={tpl.id}
            onPress={() => (selecting ? toggle(tpl.id) : setOpenId(tpl.id))}
            onLongPress={() => toggle(tpl.id)}
            delayLongPress={300}
            style={[styles.mRow, border, isSel && { backgroundColor: colors.primarySoft }]}
          >
            {selecting ? <Checkbox state={isSel ? 'on' : 'off'} onPress={() => toggle(tpl.id)} label={t('bulkTpl.select', { name: tpl.name })} /> : <KindIcon tpl={tpl} />}
            <View style={{ flex: 1, gap: 3 }}>
              <Text variant="bodyStrong" numberOfLines={1}>
                {tpl.name}
              </Text>
              <ReadableBody tpl={tpl} parsed={parsedTpl} lines={2} />
              <Row gap={8} style={{ alignItems: 'center', flexWrap: 'wrap' }}>
                <CategoryBadge category={tpl.category} />
                <Text variant="micro" tone="faint" style={{ letterSpacing: 0 }} numberOfLines={1}>
                  {dateOf(tpl)}
                  {f ? ` · ${f}` : ''}
                </Text>
              </Row>
            </View>
            <StatusPill label={t(`whatsapp.status.${tpl.status}`)} color={statusColor(tpl.status)} />
          </Pressable>
        );
      })}
    </Card>
  );

  const cards = (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 12 }}>
      {templates.isLoading ? <ListSkeleton /> : null}
      {templates.error ? (
        <Card style={{ flex: 1 }}>
          <Text tone="danger">{describeCrmError(templates.error)}</Text>
        </Card>
      ) : null}
      {!templates.isLoading && !templates.error && !list.length ? (
        <Card style={{ flex: 1 }}>
          <EmptyState icon={<MessageSquareText size={26} color={colors.onPrimary} />} title={t('whatsapp.noTemplates')} body={scope === 'tm' ? 'Your TagMango templates appear here once they are synced. Tap Resync.' : t('whatsapp.noTemplatesBody')} action={newAction?.label} onAction={newAction?.go} />
        </Card>
      ) : null}
      {list.map((tpl) => {
        const parsedTpl = parseTemplate(tpl.components);
        return (
          <Pressable key={tpl.id} onPress={() => setOpenId(tpl.id)} style={{ flexGrow: 1, flexBasis: desktop ? 300 : '100%', maxWidth: desktop ? 420 : undefined }}>
            <Card style={{ gap: 8, minHeight: 150 }}>
              <Row gap={8} style={{ justifyContent: 'space-between', alignItems: 'flex-start' }}>
                <Text variant="bodyStrong" numberOfLines={2} style={{ flex: 1 }}>{tpl.name}</Text>
                <StatusPill label={t(`whatsapp.status.${tpl.status}`)} color={statusColor(tpl.status)} />
              </Row>
              <ReadableBody tpl={tpl} parsed={parsedTpl} lines={5} />
              <Row gap={8} style={{ alignItems: 'center', marginTop: 'auto' }}>
                <CategoryBadge category={tpl.category} />
                <Text variant="micro" tone="faint">{dateOf(tpl)}</Text>
              </Row>
            </Card>
          </Pressable>
        );
      })}
    </View>
  );
  const viewToggle = (
    <Row gap={6} style={{ alignSelf: 'flex-end' }}>
      {(['list', 'cards'] as const).map((v) => (
        <Pressable key={v} onPress={() => setView(v)} style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 10, backgroundColor: view === v ? colors.primary : colors.surfaceAlt }}>
          <Text variant="caption" weight="700" style={{ color: view === v ? colors.onPrimary : colors.textMuted }}>{v === 'list' ? 'List view' : 'Card view'}</Text>
        </Pressable>
      ))}
    </Row>
  );

  return (
    <View style={{ gap: 14, marginTop: 6 }}>
      {header}
      {desktop ? (
        <Row gap={16} style={{ alignItems: 'flex-start' }}>
          <View style={{ width: 240, flexShrink: 0 }}>{sidebar}</View>
          <View style={{ flex: 1, minWidth: 0, gap: 12 }}>
            {toolbar}
            {bulkBar}
            {viewToggle}
            {view === 'cards' ? cards : table}
          </View>
        </Row>
      ) : (
        <>
          {folderChips}
          {toolbar}
          {bulkBar}
          {viewToggle}
          {view === 'cards' ? cards : table}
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

      {moveSheet ? (
        <Sheet open onClose={() => setMoveSheet(false)} title={t('bulkTpl.moveTitle', { count: selected.size })} subtitle={t('bulkTpl.moveSub')}>
          <View style={{ gap: 6 }}>
            {[null, ...folders].map((f) => (
              <Pressable
                key={f ?? '__unfiled'}
                onPress={() => {
                  setMoveSheet(false);
                  void bulkMove(chosen(), f).then(clearSelection);
                }}
                style={(state) => [styles.moveRow, { borderColor: colors.border, backgroundColor: isHovered(state) ? colors.surfaceAlt : colors.surface }]}
              >
                {f ? <Folder size={16} color={colors.textMuted} /> : <Inbox size={16} color={colors.textMuted} />}
                <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>
                  {f ?? t('bulkTpl.removeFromFolder')}
                </Text>
                <Text variant="micro" tone="faint" style={{ letterSpacing: 0 }}>
                  {f ? (shownFolderCount.get(f) ?? 0) : unfiledCount}
                </Text>
              </Pressable>
            ))}
            <Pressable
              onPress={() => {
                setMoveSheet(false);
                setNameDraft('');
                setNameSheet({ mode: 'create', bulk: true });
              }}
              style={[styles.moveRow, { borderColor: colors.border }]}
            >
              <FolderPlus size={16} color={colors.primaryText} />
              <Text variant="bodyStrong" tone="primary">
                {t('bulkTpl.newFolderWith', { count: selected.size })}
              </Text>
            </Pressable>
          </View>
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
  check: { width: 18, height: 18, borderRadius: 5, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
  bulkBar: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 10, borderRadius: 14 },
  moveRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 12, borderRadius: 12, borderWidth: StyleSheet.hairlineWidth },
  cCat: { width: 110 },
  cFolder: { width: 160 },
  cDate: { width: 104 },
  cStatus: { width: 104, alignItems: 'flex-start' },
});
