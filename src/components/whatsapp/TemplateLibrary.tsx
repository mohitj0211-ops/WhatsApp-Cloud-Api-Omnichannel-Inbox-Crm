/**
 * A channel's templates: folders, search, status and category filters, sort
 * by date or name, sync from Meta, preview, move to a folder, delete, create.
 *
 * Folders live on each template (`extra.folder`, see services/crm/whatsapp),
 * so every device and team member sees the same ones.
 */
import type { Template, TemplateCategory } from '@ab-ecosystem/cpaas';
import { useQueryClient } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { router } from 'expo-router';
import { Folder, FolderInput, FolderPlus, MessageCircle, Pencil, Plus, RefreshCw, Trash2 } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { Button, Card, Chip, ChipRow, EmptyState, Input, Row, SearchField, SegmentedControl, Sheet, StatusPill, Text } from '@/components/ui';
import { templatesUpdatedAt, useTemplates } from '@/hooks/queries';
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
  templateFolder,
} from '@/services/crm/whatsapp';
import { useCan } from '@/stores/auth';
import { P } from '@/lib/permissions';
import { useTheme } from '@/theme/ThemeProvider';
import { TemplatePreview } from './TemplatePreview';

type StatusFilter = 'all' | Template['status'];
type CategoryFilter = 'all' | TemplateCategory;
type SortBy = 'newest' | 'oldest' | 'name' | 'updated';
/** 'all', 'unfiled', or a folder name. */
type FolderFilter = { kind: 'all' } | { kind: 'unfiled' } | { kind: 'folder'; name: string };

/** The folder name sheet: a new folder (optionally filing a template in it) or a rename. */
type NameSheet = { mode: 'create'; file?: Template } | { mode: 'rename'; from: string };

const CATEGORIES: TemplateCategory[] = ['MARKETING', 'UTILITY', 'AUTHENTICATION'];
const time = (iso: string | undefined) => (iso ? new Date(iso).getTime() || 0 : 0);

export const useTemplateStatusColor = () => {
  const { colors } = useTheme();
  return (s: Template['status']) =>
    s === 'approved' ? colors.success : s === 'pending' ? colors.warning : s === 'rejected' ? colors.danger : colors.textMuted;
};

export function TemplateLibrary({ channelId }: { channelId: string }) {
  // What the role allows with templates (owners: everything).
  const can = { create: useCan(P.templates.create), update: useCan(P.templates.update), delete: useCan(P.templates.delete) };
  const { t } = useTranslation();
  const { colors } = useTheme();
  const qc = useQueryClient();
  const templates = useTemplates(channelId);
  const statusColor = useTemplateStatusColor();
  const [filter, setFilter] = useState<StatusFilter>('all');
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
  // Re-read after every fetch: the query's data changes when the saved copy is replaced.
  const updatedAt = templates.dataUpdatedAt || templatesUpdatedAt(channelId);
  const [preview, setPreview] = useState<Template | null>(null);

  const data = useMemo(() => templates.data ?? [], [templates.data]);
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

  const list = useMemo(() => {
    const q = search.trim().toLowerCase();
    const out = data.filter((x) => {
      if (filter !== 'all' && x.status !== filter) return false;
      if (category !== 'all' && x.category !== category) return false;
      const f = templateFolder(x);
      if (folder.kind === 'unfiled' && f) return false;
      if (folder.kind === 'folder' && f !== folder.name) return false;
      return !q || x.name.toLowerCase().includes(q) || parseTemplate(x.components).body.toLowerCase().includes(q);
    });
    const by: Record<SortBy, (a: Template, b: Template) => number> = {
      newest: (a, b) => time(b.createdAt) - time(a.createdAt),
      oldest: (a, b) => time(a.createdAt) - time(b.createdAt),
      updated: (a, b) => time(b.updatedAt) - time(a.updatedAt),
      name: (a, b) => a.name.localeCompare(b.name),
    };
    return out.sort(by[sortBy]);
  }, [data, filter, category, folder, search, sortBy]);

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
      setPreview(null);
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
      const updated = await setTemplateFolder(channelId, tpl, to);
      replaceInList([updated]);
      setPreview(updated);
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
        else saveFolders(channelId, [...savedFolders(channelId), name]);
        if (!sheet.file) setFolder({ kind: 'folder', name });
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
  const sortOptions: { value: SortBy; label: string }[] = [
    { value: 'newest', label: t('templateFolders.sort.newest') },
    { value: 'oldest', label: t('templateFolders.sort.oldest') },
    { value: 'updated', label: t('templateFolders.sort.updated') },
    { value: 'name', label: t('templateFolders.sort.name') },
  ];

  return (
    <View style={{ gap: 10 }}>
      <Row style={{ justifyContent: 'space-between', marginStart: 4, marginTop: 6 }}>
        <Text variant="micro" tone="faint">
          {t('whatsapp.templates').toUpperCase()}
        </Text>
        {can.update ? (
          <Pressable onPress={() => void sync()} hitSlop={8} disabled={syncing} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {syncing ? <ActivityIndicator size="small" color={colors.primary} /> : <RefreshCw size={16} color={colors.primary} />}
            <Text variant="caption" tone="primary" style={{ fontWeight: '600' }}>
              {t('whatsapp.resync')}
            </Text>
          </Pressable>
        ) : null}
      </Row>
      <Text variant="micro" tone="faint" style={{ marginStart: 4, letterSpacing: 0 }}>
        {updatedAt ? t('whatsapp.updatedAgo', { when: formatWhen(new Date(updatedAt)) }) : t('whatsapp.neverDownloaded')}
      </Text>
      {can.create ? (
        <Button
          title={t('whatsapp.newTemplate')}
          icon={<Plus size={18} color="#fff" />}
          onPress={() => router.push({ pathname: '/(app)/whatsapp/template-new', params: { channelId } })}
        />
      ) : null}

      {/* Folders */}
      <Row style={{ justifyContent: 'space-between', marginStart: 4, marginTop: 4 }}>
        <Text variant="micro" tone="faint">
          {t('templateFolders.title').toUpperCase()}
        </Text>
        {busy ? <ActivityIndicator size="small" color={colors.primary} /> : null}
      </Row>
      <ChipRow bleed={0}>
        <Chip
          small
          label={`${t('templateFolders.all')} · ${data.length}`}
          selected={folder.kind === 'all'}
          onPress={() => setFolder({ kind: 'all' })}
        />
        <Chip
          small
          label={`${t('templateFolders.unfiled')} · ${unfiledCount}`}
          selected={folder.kind === 'unfiled'}
          onPress={() => setFolder({ kind: 'unfiled' })}
        />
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
        {can.update ? (
          <Chip small tone="primary" icon={<FolderPlus size={14} color={colors.primary} />} label={t('templateFolders.new')} onPress={() => openCreate()} />
        ) : null}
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

      <SearchField value={search} onChangeText={setSearch} placeholder={t('whatsapp.searchTemplates')} />

      {/* Status, category, sort */}
      <ChipRow bleed={0}>
        {(['all', 'approved', 'pending', 'rejected', 'draft'] as StatusFilter[]).map((f) => (
          <Chip key={f} small label={t(`whatsapp.status.${f}`)} selected={filter === f} onPress={() => setFilter(f)} />
        ))}
      </ChipRow>
      <ChipRow bleed={0}>
        <Chip small label={t('templateFolders.allCategories')} selected={category === 'all'} onPress={() => setCategory('all')} />
        {CATEGORIES.map((c) => (
          <Chip key={c} small label={t(`whatsapp.category.${c}`)} selected={category === c} onPress={() => setCategory(c)} />
        ))}
      </ChipRow>
      <SegmentedControl value={sortBy} options={sortOptions} onChange={setSortBy} />
      <Text variant="micro" tone="faint" style={{ marginStart: 4, letterSpacing: 0 }}>
        {t('templateFolders.showing', { count: list.length, total: data.length })}
      </Text>

      <Card padded={false}>
        {templates.isLoading ? <ActivityIndicator style={{ padding: 20 }} color={colors.primary} /> : null}
        {templates.error ? (
          <Text tone="danger" style={{ padding: 14 }}>
            {describeCrmError(templates.error)}
          </Text>
        ) : null}
        {!templates.isLoading && !list.length ? (
          <EmptyState
            icon={<MessageCircle size={26} color="#fff" />}
            title={folder.kind === 'folder' && !(folderCount.get(folder.name) ?? 0) ? t('templateFolders.emptyFolder') : t('whatsapp.noTemplates')}
            body={folder.kind === 'folder' && !(folderCount.get(folder.name) ?? 0) ? t('templateFolders.emptyFolderBody') : t('whatsapp.noTemplatesBody')}
          />
        ) : null}
        {list.map((tpl, i) => {
          const parsed = parseTemplate(tpl.components);
          const f = templateFolder(tpl);
          const dateIso = sortBy === 'updated' ? tpl.updatedAt : tpl.createdAt;
          return (
            <Pressable
              key={tpl.id}
              onPress={() => setPreview(tpl)}
              style={[styles.tpl, i < list.length - 1 && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border }]}
            >
              <View style={{ flex: 1, gap: 3 }}>
                <Text variant="bodyStrong" numberOfLines={1}>
                  {tpl.name}
                </Text>
                <Text variant="caption" tone="muted" numberOfLines={2}>
                  {parsed.body || '—'}
                </Text>
                <Text variant="micro" tone="faint" style={{ letterSpacing: 0 }}>
                  {tpl.language} · {t(`whatsapp.category.${tpl.category}`, { defaultValue: tpl.category })}
                  {parsed.header.format !== 'NONE' && parsed.header.format !== 'TEXT' ? ` · ${parsed.header.format.toLowerCase()}` : ''}
                  {dateIso
                    ? ` · ${t(sortBy === 'updated' ? 'templateFolders.updatedOn' : 'templateFolders.createdOn', { date: dayjs(dateIso).format('D MMM YYYY') })}`
                    : ''}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 6 }}>
                <StatusPill label={t(`whatsapp.status.${tpl.status}`)} color={statusColor(tpl.status)} />
                {f && folder.kind !== 'folder' ? (
                  <Row gap={4}>
                    <Folder size={12} color={colors.textMuted} />
                    <Text variant="micro" tone="muted" numberOfLines={1} style={{ maxWidth: 140, letterSpacing: 0 }}>
                      {f}
                    </Text>
                  </Row>
                ) : null}
              </View>
            </Pressable>
          );
        })}
      </Card>

      {preview ? (
        <Sheet open onClose={() => setPreview(null)} title={preview.name} subtitle={`${preview.language} · ${t(`whatsapp.status.${preview.status}`)}`}>
          <View style={{ gap: 12 }}>
            <TemplatePreview template={parseTemplate(preview.components)} />
            <Text variant="micro" tone="faint" style={{ letterSpacing: 0 }}>
              {t('templateFolders.createdOn', { date: dayjs(preview.createdAt).format('D MMM YYYY, h:mm A') })}
              {preview.updatedAt ? ` · ${t('templateFolders.updatedOn', { date: dayjs(preview.updatedAt).format('D MMM YYYY') })}` : ''}
            </Text>
            {can.update ? (
              <View style={{ gap: 8 }}>
                <Row gap={6}>
                  <FolderInput size={16} color={colors.textMuted} />
                  <Text variant="caption" tone="muted" style={{ fontWeight: '600' }}>
                    {t('templateFolders.moveTo')}
                  </Text>
                </Row>
                <Row gap={6} style={{ flexWrap: 'wrap' }}>
                  <Chip small label={t('templateFolders.unfiled')} selected={!templateFolder(preview)} onPress={() => void moveTo(preview, null)} />
                  {folders.map((f) => (
                    <Chip
                      key={f}
                      small
                      icon={<Folder size={14} color={templateFolder(preview) === f ? colors.primary : colors.textMuted} />}
                      label={f}
                      selected={templateFolder(preview) === f}
                      onPress={() => void moveTo(preview, f)}
                    />
                  ))}
                  <Chip
                    small
                    tone="primary"
                    icon={<FolderPlus size={14} color={colors.primary} />}
                    label={t('templateFolders.new')}
                    onPress={() => openCreate(preview)}
                  />
                </Row>
              </View>
            ) : null}
            {can.delete ? (
              <Button title={t('common.delete')} variant="ghost" icon={<Trash2 size={16} color={colors.danger} />} onPress={() => void remove(preview)} />
            ) : null}
          </View>
        </Sheet>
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
  tpl: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  linkBtn: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
