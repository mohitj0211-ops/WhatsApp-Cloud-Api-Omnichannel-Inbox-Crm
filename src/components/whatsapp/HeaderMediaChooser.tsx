/**
 * Choosing the header image / video / PDF of a template send: upload a new
 * file, reuse one uploaded before (the channel's library), or use the media the
 * template was approved with.
 */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, FileText, Film, FolderOpen, ImageIcon, Maximize2, Sparkles, Trash2, Upload } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Button, ImageViewer, Row, Sheet, Text } from '@/components/ui';
import { confirmAction, showAlert } from '@/lib/dialog';
import { libraryEnabled, listLibrary, removeFromLibrary, type LibraryFile, type MediaFormat } from '@/services/mediaLibrary';
import { useTheme } from '@/theme/ThemeProvider';

const isHovered = (state: object) => !!(state as { hovered?: boolean }).hovered;

/** What is chosen: a new file still to upload, or a link that is already hosted. */
export type MediaChoice =
  | { kind: 'file'; name: string; uri: string }
  | { kind: 'link'; name: string; link: string; source: 'library' | 'template' | 'default' };

const kb = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : n ? `${Math.max(1, Math.round(n / 1024))} KB` : '');

function Thumb({ format, link, size, onExpand }: { format: MediaFormat; link?: string; size: number; onExpand?: () => void }) {
  const { colors, radius } = useTheme();
  const Icon = format === 'VIDEO' ? Film : format === 'DOCUMENT' ? FileText : ImageIcon;
  return (
    <View style={{ width: size, height: size, borderRadius: radius.sm, backgroundColor: colors.surfaceAlt, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
      {format === 'IMAGE' && link ? <Image source={{ uri: link }} style={{ width: size, height: size }} resizeMode="contain" /> : <Icon size={size / 2.6} color={colors.textMuted} />}
      {onExpand && format === 'IMAGE' && link ? (
        <Pressable onPress={onExpand} hitSlop={6} accessibilityLabel="View full image" style={styles.expand}>
          <Maximize2 size={size > 80 ? 15 : 12} color="#fff" />
        </Pressable>
      ) : null}
    </View>
  );
}

export function HeaderMediaChooser({
  channelId,
  format,
  choice,
  templateSample,
  onUpload,
  onChoose,
  onUseTemplate,
  busy,
}: {
  channelId: string | null;
  format: MediaFormat;
  choice: MediaChoice | null;
  /** The media the template was approved with (Meta's sample link), if any. */
  templateSample?: string;
  onUpload: () => void;
  onChoose: (f: LibraryFile) => void;
  onUseTemplate: () => void;
  busy?: boolean;
}) {
  const { t } = useTranslation();
  const { colors, radius } = useTheme();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<{ uri: string; name: string; file?: LibraryFile } | null>(null);
  const kind = t(`wa.headerType.${format}`).toLowerCase();
  const lib = useQuery({
    queryKey: ['media-library', channelId, format],
    queryFn: () => listLibrary(channelId!, format),
    enabled: !!channelId && libraryEnabled(),
    staleTime: 30_000,
  });
  const files = lib.data ?? [];

  const remove = async (f: LibraryFile) => {
    if (!(await confirmAction({ title: t('media.removeTitle'), message: t('media.removeBody', { name: f.name }), confirmText: t('media.remove'), cancelText: t('common.cancel'), destructive: true }))) return;
    try {
      await removeFromLibrary(channelId!, f.link);
      void qc.invalidateQueries({ queryKey: ['media-library', channelId] });
    } catch {
      showAlert(t('media.failed'), t('media.unavailable'));
    }
  };

  const chosenLink = choice?.kind === 'link' ? choice.link : undefined;
  return (
    <View style={{ gap: 10 }}>
      {/* What will be sent */}
      <View style={[styles.current, { borderColor: choice ? colors.success : colors.borderStrong, borderRadius: radius.md }]}>
        {choice ? (
          <Thumb
            format={format}
            link={choice.kind === 'link' ? choice.link : choice.uri}
            size={52}
            onExpand={() => setView({ uri: choice.kind === 'link' ? choice.link : choice.uri, name: choice.name })}
          />
        ) : (
          <View style={[styles.empty, { backgroundColor: colors.warningSoft, borderRadius: radius.sm }]}>
            <ImageIcon size={20} color={colors.warning} />
          </View>
        )}
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="bodyStrong" numberOfLines={1}>
            {choice ? choice.name : t('media.noneYet', { kind })}
          </Text>
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {choice
              ? choice.kind === 'file'
                ? t('media.newUpload')
                : t(`media.from.${choice.source}`)
              : t('media.needOne', { kind })}
          </Text>
        </View>
        {busy ? <ActivityIndicator color={colors.primary} /> : choice ? <Check size={18} color={colors.success} /> : null}
      </View>

      {/* Three ways to pick */}
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        <Button size="sm" variant="secondary" title={t('media.upload')} icon={<Upload size={15} color={colors.primaryText} />} onPress={onUpload} disabled={busy} />
        {libraryEnabled() ? (
          <Button
            size="sm"
            variant="secondary"
            title={files.length ? t('media.libraryCount', { count: files.length }) : t('media.library')}
            icon={<FolderOpen size={15} color={colors.primaryText} />}
            onPress={() => setOpen(true)}
            disabled={busy || !channelId}
          />
        ) : null}
        {templateSample ? (
          <Button size="sm" variant="secondary" title={t('media.useTemplate', { kind })} icon={<Sparkles size={15} color={colors.primaryText} />} onPress={onUseTemplate} disabled={busy} />
        ) : null}
      </Row>

      {/* Recent files right here, so the usual pick is one tap */}
      {files.length ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {files.slice(0, 8).map((f) => (
            <Pressable
              key={f.link}
              onPress={() => onChoose(f)}
              disabled={busy}
              accessibilityLabel={f.name}
              style={(s) => [styles.recent, { borderRadius: radius.sm, borderColor: chosenLink === f.link ? colors.success : isHovered(s) ? colors.primary : colors.border }]}
            >
              <Thumb format={format} link={f.link} size={64} onExpand={() => setView({ uri: f.link, name: f.name, file: f })} />
            </Pressable>
          ))}
        </ScrollView>
      ) : null}

      {open ? (
        <Sheet open onClose={() => setOpen(false)} title={t('media.libraryTitle', { kind })} subtitle={t('media.libraryHint')}>
          {lib.isLoading ? (
            <ActivityIndicator color={colors.primary} style={{ margin: 24 }} />
          ) : lib.isError ? (
            <Text tone="muted">{t('media.unavailable')}</Text>
          ) : !files.length ? (
            <Text tone="muted">{t('media.libraryEmpty', { kind })}</Text>
          ) : (
            <View style={styles.grid}>
              {files.map((f) => (
                <Pressable
                  key={f.link}
                  onPress={() => {
                    onChoose(f);
                    setOpen(false);
                  }}
                  style={(s) => [styles.tile, { borderRadius: radius.md, borderColor: chosenLink === f.link ? colors.success : isHovered(s) ? colors.primary : colors.border, backgroundColor: colors.surface }]}
                >
                  <Thumb format={format} link={f.link} size={120} onExpand={() => setView({ uri: f.link, name: f.name, file: f })} />
                  <Text variant="caption" numberOfLines={1} style={{ width: 120 }}>
                    {f.name}
                  </Text>
                  <Row gap={6} style={{ alignItems: 'center', width: 120 }}>
                    <Text variant="micro" tone="faint" style={{ flex: 1 }}>
                      {[kb(f.size), new Date(f.at).toLocaleDateString()].filter(Boolean).join(' · ')}
                    </Text>
                    <Pressable onPress={() => void remove(f)} hitSlop={8} accessibilityLabel={t('media.remove')}>
                      <Trash2 size={14} color={colors.textMuted} />
                    </Pressable>
                  </Row>
                </Pressable>
              ))}
            </View>
          )}
        </Sheet>
      ) : null}
      {view ? (
        <ImageViewer
          uri={view.uri}
          title={view.name}
          onClose={() => setView(null)}
          action={
            view.file
              ? {
                  label: t('media.useThis'),
                  onPress: () => {
                    onChoose(view.file!);
                    setView(null);
                    setOpen(false);
                  },
                }
              : undefined
          }
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  current: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderWidth: 1.5, borderStyle: 'dashed' },
  empty: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center' },
  recent: { borderWidth: 2, padding: 2 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tile: { padding: 8, gap: 6, borderWidth: 1.5 },
  expand: { position: 'absolute', top: 4, right: 4, width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(15,18,40,0.62)' },
});
