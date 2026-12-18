/**
 * One template, in full: the WhatsApp preview (with Meta's sample values or the
 * raw variables), what each variable and button carries, the default header
 * media, its folder, and delete.
 *
 * Desktop: a wide dialog, preview on the left and details on the right.
 * Phones: the same sections stacked in a bottom sheet.
 */
import type { Template } from '@ab-ecosystem/cpaas';
import { useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { ExternalLink, FileText, Folder, FolderPlus, ImagePlus, MousePointerClick, Phone, Reply, Trash2, Video } from 'lucide-react-native';
import { router } from 'expo-router';
import { useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import dayjs from 'dayjs';

import { Button, Chip, Columns, Input, Row, SegmentedControl, Sheet, StatusPill, Text } from '@/components/ui';
import { stashIds } from '@/lib/handoff';
import { normalizePhone } from '@/lib/phone';
import { createLead, findLeadByPhone } from '@/services/crm/leads';
import { useDesktop } from '@/hooks/useDesktop';
import { MAX_BYTES, pickForFormat } from '@/lib/pickFile';
import { showAlert } from '@/lib/dialog';
import { describeCrmError } from '@/services/crm/client';
import {
  parseTemplateForSend,
  setTemplateDefaultMedia,
  templateDefaultMedia,
  templateFolder,
  templateSamples,
  uploadSendMedia,
  variablesIn,
  type MediaFormat,
} from '@/services/crm/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';
import { useCan } from '@/stores/auth';
import { P } from '@/lib/permissions';
import { makeTrackableCopy, untrackedLinks } from '@/services/crm/whatsapp';
import { TemplatePreview } from './TemplatePreview';

type Props = {
  channelId: string;
  template: Template;
  folders: string[];
  statusColor: (s: Template['status']) => string;
  canUpdate: boolean;
  canDelete: boolean;
  onClose: () => void;
  onChanged: (t: Template) => void;
  onMove: (t: Template, folder: string | null) => void;
  onNewFolder: (t: Template) => void;
  onDelete: (t: Template) => void;
};

/** Highlights `{{var}}` tokens inside a line of text. */
function WithTokens({ text, tone = 'default' }: { text: string; tone?: 'default' | 'muted' }) {
  const { colors } = useTheme();
  return (
    <Text variant="caption" tone={tone} selectable>
      {text.split(/(\{\{\s*[a-zA-Z0-9_]+\s*\}\})/g).map((p, i) =>
        /^\{\{/.test(p) ? (
          <Text key={i} variant="caption" style={{ color: colors.primaryText, fontWeight: '700' }}>
            {p}
          </Text>
        ) : (
          p
        ),
      )}
    </Text>
  );
}

function Section({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.section, { borderColor: colors.border, backgroundColor: colors.surface }]}>
      <Row style={{ justifyContent: 'space-between' }}>
        <Text variant="micro" tone="faint">
          {title}
        </Text>
        {right}
      </Row>
      {children}
    </View>
  );
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={{ gap: 4, minWidth: 110, flexGrow: 1, flexBasis: 110 }}>
      <Text variant="micro" tone="faint" style={{ letterSpacing: 0.2 }}>
        {label}
      </Text>
      {typeof children === 'string' ? <Text variant="bodyStrong">{children}</Text> : children}
    </View>
  );
}

export function TemplateDetail(props: Props) {
  const { channelId, template: tpl, folders, statusColor, canUpdate, canDelete, onClose, onChanged, onMove, onNewFolder, onDelete } = props;
  const { t } = useTranslation();
  const { colors } = useTheme();
  const desktop = useDesktop();
  const [mode, setMode] = useState<'sample' | 'raw'>('sample');
  const [uploading, setUploading] = useState(false);
  const [copying, setCopying] = useState(false);
  const qc = useQueryClient();
  // "Use this template": to one person, or a broadcast.
  const [useOpen, setUseOpen] = useState(false);
  const [one, setOne] = useState(false);
  const [phone, setPhone] = useState('');
  const [who, setWho] = useState('');
  const [going, setGoing] = useState(false);
  const isTm = tpl.name.startsWith('sb_tm_');
  const approvedTpl = String(tpl.status).toLowerCase() === 'approved';
  const startBroadcast = (leadIds?: string[]) => {
    setUseOpen(false);
    onClose();
    router.push({ pathname: '/(app)/campaigns/new', params: { tpl: tpl.name, ch: channelId, ...(leadIds?.length ? { leadIds: stashIds(leadIds), name: `${tpl.name} · ${who.trim() || phone}` } : {}) } });
  };
  const toOne = async () => {
    const n = normalizePhone(phone);
    if (n.length < 8) return showAlert('Check the number', 'Type the full number with the country code, e.g. 91 98765 43210.');
    setGoing(true);
    try {
      let lead = await findLeadByPhone(n);
      if (!lead) lead = await createLead({ firstName: who.trim() || n, phone: n, source: 'template_send' });
      startBroadcast([lead.id]);
    } catch (e) {
      showAlert('Could not start', describeCrmError(e));
    } finally {
      setGoing(false);
    }
  };
  const canCreate = useCan(P.templates.create);
  const trackableCopy = async () => {
    setCopying(true);
    try {
      const copy = await makeTrackableCopy(channelId, tpl);
      void qc.invalidateQueries({ queryKey: ['wa', 'templates', channelId] });
      showAlert(t('track.copyDone'), t('track.copyDoneBody', { name: copy.name }), 'success');
    } catch (e) {
      const code = (e as Error).message;
      showAlert(t('track.copyFailed'), code === 'noHeaderSample' ? t('track.noHeaderSample') : describeCrmError(e));
    } finally {
      setCopying(false);
    }
  };

  const parsed = useMemo(() => parseTemplateForSend(tpl), [tpl]);
  const samples = useMemo(() => templateSamples(tpl), [tpl]);
  const media = templateDefaultMedia(tpl);
  const mediaFormat: MediaFormat | null =
    parsed.header.format === 'IMAGE' || parsed.header.format === 'VIDEO' || parsed.header.format === 'DOCUMENT' ? parsed.header.format : null;
  const folder = templateFolder(tpl);

  // Every variable, where it sits and the sample Meta approved for it.
  const variables = useMemo(
    () => [
      ...(parsed.header.format === 'TEXT' ? variablesIn(parsed.header.text).map((n) => ({ name: n, where: t('tplDetail.inHeader'), sample: samples.header[n] })) : []),
      ...variablesIn(parsed.body).map((n) => ({ name: n, where: t('tplDetail.inBody'), sample: samples.body[n] })),
      ...parsed.buttons.flatMap((b, i) =>
        b.type === 'URL'
          ? variablesIn(b.url).map((n) => ({ name: n, where: t('tplDetail.inButton', { label: b.text }), sample: samples.buttons[i] }))
          : [],
      ),
    ],
    [parsed, samples, t],
  );

  const pickDefaultMedia = async () => {
    if (!mediaFormat) return;
    const f = await pickForFormat(mediaFormat);
    if (!f) return;
    if (f.size && f.size > MAX_BYTES[mediaFormat])
      return showAlert(t('wa.tooLarge'), t('wa.tooLargeBody', { mb: Math.round(MAX_BYTES[mediaFormat] / 1048576) }));
    setUploading(true);
    try {
      const link = await uploadSendMedia(mediaFormat, f);
      onChanged(await setTemplateDefaultMedia(channelId, tpl, { format: mediaFormat, link, filename: f.name }));
    } catch (err) {
      showAlert(t('tplDetail.mediaFailed'), describeCrmError(err));
    } finally {
      setUploading(false);
    }
  };

  const removeDefaultMedia = async () => {
    setUploading(true);
    try {
      onChanged(await setTemplateDefaultMedia(channelId, tpl, null));
    } catch (err) {
      showAlert(t('tplDetail.mediaFailed'), describeCrmError(err));
    } finally {
      setUploading(false);
    }
  };

  const headerLabel = t(`tplDetail.header.${parsed.header.format}`);

  const previewColumn = (
    <View style={{ gap: 10 }}>
      <SegmentedControl
        value={mode}
        onChange={setMode}
        options={[
          { value: 'sample', label: t('tplDetail.withSamples') },
          { value: 'raw', label: t('tplDetail.withVariables') },
        ]}
      />
      <TemplatePreview
        template={parsed}
        values={mode === 'sample' ? (n) => samples.body[n] || undefined : undefined}
        headerValues={mode === 'sample' ? (n) => samples.header[n] || undefined : undefined}
      />
      <Text variant="micro" tone="faint" center style={{ letterSpacing: 0 }}>
        {mode === 'sample' ? t('tplDetail.samplesNote') : t('tplDetail.variablesNote')}
      </Text>
    </View>
  );

  const details = (
    <View style={{ gap: 12 }}>
      <Section title={t('tplDetail.overview')}>
        <Row gap={12} style={{ flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <Fact label={t('tplDetail.status')}>
            <View style={{ alignSelf: 'flex-start' }}>
              <StatusPill label={t(`whatsapp.status.${tpl.status}`)} color={statusColor(tpl.status)} />
            </View>
          </Fact>
          <Fact label={t('tplDetail.category')}>{t(`whatsapp.category.${tpl.category}`, { defaultValue: tpl.category })}</Fact>
          <Fact label={t('tplDetail.language')}>{tpl.language}</Fact>
          <Fact label={t('tplDetail.headerType')}>{headerLabel}</Fact>
        </Row>
        <Text variant="micro" tone="faint" style={{ letterSpacing: 0 }}>
          {t('templateFolders.createdOn', { date: dayjs(tpl.createdAt).format('D MMM YYYY, h:mm A') })}
          {tpl.updatedAt ? ` · ${t('templateFolders.updatedOn', { date: dayjs(tpl.updatedAt).format('D MMM YYYY, h:mm A') })}` : ''}
        </Text>
      </Section>

      {mediaFormat ? (
        <Section title={t('tplDetail.headerMedia')} right={uploading ? <ActivityIndicator size="small" color={colors.primary} /> : null}>
          {media ? (
            <Row gap={12}>
              {mediaFormat === 'IMAGE' ? (
                <Image source={{ uri: media.link }} style={[styles.thumb, { backgroundColor: colors.surfaceAlt }]} contentFit="cover" />
              ) : (
                <View style={[styles.thumb, styles.thumbIcon, { backgroundColor: colors.surfaceAlt }]}>
                  {mediaFormat === 'VIDEO' ? <Video size={22} color={colors.textMuted} /> : <FileText size={22} color={colors.textMuted} />}
                </View>
              )}
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="bodyStrong" numberOfLines={1}>
                  {media.filename || t('tplDetail.defaultSet')}
                </Text>
                <Text variant="caption" tone="muted">
                  {t('tplDetail.defaultUsed')}
                </Text>
              </View>
            </Row>
          ) : (
            <Text variant="caption" tone="muted">
              {t('tplDetail.noDefault', { kind: headerLabel.toLowerCase() })}
            </Text>
          )}
          {canUpdate ? (
            <Row gap={8} style={{ flexWrap: 'wrap' }}>
              <Button
                size="sm"
                variant="secondary"
                title={media ? t('tplDetail.changeDefault') : t('tplDetail.setDefault', { kind: headerLabel.toLowerCase() })}
                icon={<ImagePlus size={15} color={colors.text} />}
                disabled={uploading}
                onPress={() => void pickDefaultMedia()}
              />
              {media ? <Button size="sm" variant="ghost" title={t('tplDetail.removeDefault')} disabled={uploading} onPress={() => void removeDefaultMedia()} /> : null}
            </Row>
          ) : null}
        </Section>
      ) : null}

      <Section title={t('tplDetail.variables', { count: variables.length })}>
        {variables.length ? (
          <View style={[styles.table, { borderColor: colors.border }]}>
            <Row style={[styles.tr, { backgroundColor: colors.surfaceAlt }]}>
              <Text variant="micro" tone="faint" style={styles.colVar}>
                {t('tplDetail.colVariable')}
              </Text>
              <Text variant="micro" tone="faint" style={styles.colWhere}>
                {t('tplDetail.colWhere')}
              </Text>
              <Text variant="micro" tone="faint" style={styles.colSample}>
                {t('tplDetail.colSample')}
              </Text>
            </Row>
            {variables.map((v, i) => (
              <Row key={`${v.where}-${v.name}-${i}`} style={[styles.tr, { borderTopColor: colors.border, borderTopWidth: StyleSheet.hairlineWidth }]}>
                <View style={styles.colVar}>
                  <View style={[styles.token, { backgroundColor: colors.primarySoft }]}>
                    <Text variant="caption" style={{ color: colors.primaryText, fontWeight: '700' }}>{`{{${v.name}}}`}</Text>
                  </View>
                </View>
                <Text variant="caption" tone="muted" style={styles.colWhere} numberOfLines={1}>
                  {v.where}
                </Text>
                <Text variant="caption" style={styles.colSample} selectable numberOfLines={3}>
                  {v.sample || '—'}
                </Text>
              </Row>
            ))}
          </View>
        ) : (
          <Text variant="caption" tone="muted">
            {t('tplDetail.noVariables')}
          </Text>
        )}
      </Section>

      {parsed.buttons.length ? (
        <Section title={t('tplDetail.buttons', { count: parsed.buttons.length })}>
          {parsed.buttons.map((b, i) => (
            <View key={i} style={[styles.buttonRow, { borderColor: colors.border }]}>
              <Row gap={8}>
                <View style={[styles.btnIcon, { backgroundColor: colors.primarySoft }]}>
                  {b.type === 'URL' ? (
                    <ExternalLink size={14} color={colors.primaryText} />
                  ) : b.type === 'PHONE_NUMBER' ? (
                    <Phone size={14} color={colors.primaryText} />
                  ) : (
                    <Reply size={14} color={colors.primaryText} />
                  )}
                </View>
                <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>
                  {b.text}
                </Text>
                <Text variant="micro" tone="faint">
                  {t(`tplDetail.btn.${b.type}`)}
                </Text>
              </Row>
              {b.type === 'URL' ? (
                <View style={{ gap: 2, paddingStart: 36 }}>
                  <WithTokens text={b.url} />
                  {samples.buttons[i] && variablesIn(b.url).length ? (
                    <Text variant="caption" tone="muted" selectable numberOfLines={2}>
                      {t('tplDetail.example', { value: samples.buttons[i] })}
                    </Text>
                  ) : null}
                </View>
              ) : b.type === 'PHONE_NUMBER' ? (
                <Text variant="caption" tone="muted" selectable style={{ paddingStart: 36 }}>
                  {b.phone}
                </Text>
              ) : (
                <Text variant="caption" tone="muted" style={{ paddingStart: 36 }}>
                  {t('tplDetail.quickReply', { text: b.text })}
                </Text>
              )}
            </View>
          ))}
        </Section>
      ) : null}

      <Section title={t('templateFolders.moveTo')}>
        {canUpdate ? (
          <Row gap={6} style={{ flexWrap: 'wrap' }}>
            <Chip small label={t('templateFolders.unfiled')} selected={!folder} onPress={() => onMove(tpl, null)} />
            {folders.map((f) => (
              <Chip
                key={f}
                small
                icon={<Folder size={14} color={folder === f ? colors.primary : colors.textMuted} />}
                label={f}
                selected={folder === f}
                onPress={() => onMove(tpl, f)}
              />
            ))}
            <Chip small tone="primary" icon={<FolderPlus size={14} color={colors.primaryText} />} label={t('templateFolders.new')} onPress={() => onNewFolder(tpl)} />
          </Row>
        ) : (
          <Text variant="caption">{folder ?? t('templateFolders.unfiled')}</Text>
        )}
      </Section>
    </View>
  );

  return (
    <Sheet
      open
      onClose={onClose}
      width={desktop ? 980 : undefined}
      title={tpl.name}
      subtitle={`${t(`whatsapp.category.${tpl.category}`, { defaultValue: tpl.category })} · ${tpl.language} · ${t(`whatsapp.status.${tpl.status}`)}`}
      footer={
        <Row style={{ justifyContent: 'space-between' }}>
          {canDelete ? (
            <Pressable onPress={() => onDelete(tpl)} hitSlop={6} style={styles.deleteBtn}>
              <Trash2 size={16} color={colors.danger} />
              <Text variant="caption" tone="danger" style={{ fontWeight: '600' }}>
                {t('tplDetail.delete')}
              </Text>
            </Pressable>
          ) : (
            <View />
          )}
          <Row gap={8}>
            {canCreate && Object.keys(untrackedLinks(tpl)).length ? (
              <Button
                size="sm"
                variant="secondary"
                icon={<MousePointerClick size={14} color={colors.primaryText} />}
                title={t('track.copy')}
                loading={copying}
                onPress={() => void trackableCopy()}
              />
            ) : null}
            {approvedTpl ? <Button size="sm" title="Use this template" onPress={() => { setOne(false); setUseOpen(true); }} /> : null}
            <Button size="sm" variant="secondary" title={t('common.close')} onPress={onClose} />
          </Row>
        </Row>
      }
    >
      {desktop ? (
        <Columns widths={[360, undefined]} gap={20}>
          {previewColumn}
          {details}
        </Columns>
      ) : (
        <View style={{ gap: 14 }}>
          {previewColumn}
          {details}
        </View>
      )}
      {useOpen ? (
        <Sheet open onClose={() => setUseOpen(false)} title="Use this template" subtitle={tpl.name}>
          <View style={{ gap: 12 }}>
            {one ? (
              <>
                <Input label="WhatsApp number (with country code)" value={phone} onChangeText={setPhone} placeholder="91 98765 43210" keyboardType="phone-pad" />
                <Input label="Name (optional)" value={who} onChangeText={setWho} placeholder="e.g. Riya" />
                <Button title="Continue" loading={going} disabled={!phone.trim()} onPress={() => void toOne()} />
                <Button variant="secondary" title="Back" onPress={() => setOne(false)} />
              </>
            ) : (
              <>
                <Text variant="caption" tone="muted">Pick how to send it. The template is already chosen on the next screen.</Text>
                <Button title="Send to one person" onPress={() => setOne(true)} />
                <Button variant="secondary" title="Broadcast to segments or contacts" onPress={() => startBroadcast()} />
                {isTm ? <Button variant="secondary" title="Broadcast to TagMango people" onPress={() => { setUseOpen(false); onClose(); router.push('/tagmango?tab=send'); }} /> : null}
              </>
            )}
          </View>
        </Sheet>
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  section: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 14, padding: 14, gap: 10 },
  table: { borderWidth: StyleSheet.hairlineWidth, borderRadius: 10, overflow: 'hidden' },
  tr: { paddingHorizontal: 10, paddingVertical: 8, gap: 10, alignItems: 'center' },
  colVar: { width: 76 },
  colWhere: { width: 120 },
  colSample: { flex: 1 },
  token: { alignSelf: 'flex-start', paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6 },
  thumb: { width: 64, height: 64, borderRadius: 10 },
  thumbIcon: { alignItems: 'center', justifyContent: 'center' },
  buttonRow: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 10, gap: 6 },
  btnIcon: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  deleteBtn: { flexDirection: 'row', alignItems: 'center', gap: 6 },
});
