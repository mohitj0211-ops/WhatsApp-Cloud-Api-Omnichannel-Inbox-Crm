/**
 * In a chat: a small window to pick an approved template and send it to this person,
 * without leaving the conversation. Step 1 lists templates (search, category, a
 * readable preview); step 2 shows the message, asks only for what it needs (blanks,
 * a header file) and sends.
 */
import type { Template } from '@ab-ecosystem/cpaas';
import { ChevronLeft, Paperclip, Send } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { FlatList, Platform, Pressable, StyleSheet, View } from 'react-native';

import { Button, Chip, EmptyState, Row, SearchField, Sheet, Text } from '@/components/ui';
import { ListSkeleton } from '@/components/leads/ListSkeleton';
import { CategoryBadge, ReadableBody, useCategoryColor } from '@/components/whatsapp/TemplatePicker';
import { TemplatePreview } from '@/components/whatsapp/TemplatePreview';
import { VariableMapper } from '@/components/whatsapp/VariableMapper';
import { useLead, useTemplates } from '@/hooks/queries';
import { templateLabel } from '@/lib/display';
import { showAlert } from '@/lib/dialog';
import { MAX_BYTES, pickForFormat } from '@/lib/pickFile';
import { rtlFlip } from '@/lib/rtl';
import { describeCrmError } from '@/services/crm/client';
import {
  parseTemplate,
  parseTemplateForSend,
  resolveValues,
  reusableHeaderUrl,
  senderContext,
  sendTemplate,
  slotSamples,
  slotsOf,
  uploadSendMedia,
  type MediaFormat,
  type PickedFile,
  type Slot,
} from '@/services/crm/whatsapp';
import { toast } from '@/lib/toast';
import { useAccountsStore } from '@/stores/accounts';
import { useWhatsAppStore, type VariableSource } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';

export function QuickTemplateSheet({ contactId, channelId, onClose }: { contactId: string; channelId: string; onClose: () => void }) {
  const { t } = useTranslation();
  const [picked, setPicked] = useState<Template | null>(null);
  return picked ? (
    <SendStep template={picked} contactId={contactId} channelId={channelId} onBack={() => setPicked(null)} onClose={onClose} />
  ) : (
    <Sheet open onClose={onClose} title={t('inbox.sendTemplate')} subtitle={t('qt.pickHint')}>
      <PickStep channelId={channelId} onPick={setPicked} />
    </Sheet>
  );
}

function PickStep({ channelId, onPick }: { channelId: string; onPick: (t: Template) => void }) {
  const { t } = useTranslation();
  const { colors, radius } = useTheme();
  const tone = useCategoryColor();
  const templates = useTemplates(channelId, 'approved');
  const [q, setQ] = useState('');
  const [cat, setCat] = useState<string>('');
  const all = useMemo(() => templates.data ?? [], [templates.data]);
  // Only the categories this number actually has, each with its count.
  const cats = useMemo(() => {
    const m = new Map<string, number>();
    for (const x of all) if (x.category) m.set(x.category, (m.get(x.category) ?? 0) + 1);
    return [...m.entries()];
  }, [all]);
  const list = useMemo(() => {
    const s = q.trim().toLowerCase();
    return all.filter(
      (x) => (!cat || x.category === cat) && (!s || x.name.replace(/_/g, ' ').toLowerCase().includes(s) || parseTemplate(x.components).body.toLowerCase().includes(s)),
    );
  }, [all, q, cat]);

  return (
    <View style={{ gap: 10 }}>
      <SearchField value={q} onChangeText={setQ} placeholder={t('qt.search')} autoFocus={Platform.OS === 'web'} />
      {cats.length > 1 ? (
        <Row gap={6} style={{ flexWrap: 'wrap' }}>
          <Chip small label={`${t('qt.allCats', { defaultValue: 'All' })} (${all.length})`} selected={!cat} onPress={() => setCat('')} />
          {cats.map(([c, n]) => (
            <Chip key={c} small label={`${t(`whatsapp.category.${c}`, { defaultValue: c })} (${n})`} selected={cat === c} onPress={() => setCat(cat === c ? '' : c)} />
          ))}
        </Row>
      ) : null}
      {templates.isLoading ? <ListSkeleton rows={4} label="Loading templates" /> : null}
      {templates.isError && !all.length ? (
        <EmptyState
          title={t('qt.loadFailed', { defaultValue: 'Templates could not be loaded' })}
          body={describeCrmError(templates.error)}
          action={t('common.retry')}
          onAction={() => void templates.refetch()}
        />
      ) : null}
      {!templates.isLoading && !templates.isError && !all.length ? (
        <Text tone="muted" center style={{ padding: 16 }}>
          {t('qt.noneApproved', { defaultValue: 'This number has no approved templates yet. Create one under Templates; WhatsApp usually approves it within minutes.' })}
        </Text>
      ) : null}
      {all.length && !list.length ? (
        <Text tone="muted" center style={{ padding: 16 }}>
          {t('qt.none')}
        </Text>
      ) : null}
      <FlatList
        data={list}
        keyExtractor={(x) => x.id}
        style={{ maxHeight: 460 }}
        keyboardShouldPersistTaps="handled"
        initialNumToRender={12}
        renderItem={({ item }) => {
          const parsed = parseTemplate(item.components);
          return (
            <Pressable
              onPress={() => onPick(item)}
              accessibilityRole="button"
              accessibilityLabel={templateLabel(item.name)}
              style={({ pressed }) => [
                styles.card,
                { borderRadius: radius.md, borderColor: colors.border, borderStartColor: tone(item.category), backgroundColor: pressed ? colors.surfaceAlt : colors.surface },
              ]}
            >
              <Row gap={8} style={{ justifyContent: 'space-between' }}>
                <Text variant="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>
                  {templateLabel(item.name)}
                </Text>
                <CategoryBadge category={item.category} />
              </Row>
              <ReadableBody tpl={item} parsed={parsed} lines={2} blanksOnly />
            </Pressable>
          );
        }}
      />
    </View>
  );
}

function SendStep({
  template,
  contactId,
  channelId,
  onBack,
  onClose,
}: {
  template: Template;
  contactId: string;
  channelId: string;
  onBack: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { colors, radius } = useTheme();
  const lead = useLead(contactId);
  const accountId = useAccountsStore((s) => s.activeId);
  const remembered = useWhatsAppStore((s) => (accountId ? s.mappings[`${accountId}|${template.id}`] : undefined));
  const setMapping = useWhatsAppStore((s) => s.setMapping);
  const parsed = useMemo(() => parseTemplateForSend(template), [template]);
  const slots = useMemo(() => slotsOf(parsed), [parsed]);
  const ctx = useMemo(() => senderContext(), []);
  // Last time's choices for this template come back, so a repeat send is one tap.
  const [mapping, setLocal] = useState<Record<string, VariableSource>>(() => remembered ?? {});
  const mediaFormat =
    parsed.header.format === 'IMAGE' || parsed.header.format === 'VIDEO' || parsed.header.format === 'DOCUMENT' ? (parsed.header.format as MediaFormat) : null;
  const [file, setFile] = useState<PickedFile | null>(null);
  const [sending, setSending] = useState(false);

  const values = resolveValues(slots, mapping, lead.data ?? null, ctx);
  const byName = (part: Slot['part']) => (name: string) => values[`${part}:${name}`] || undefined;
  const missing = slots.filter((s) => !values[s.key]?.trim());
  const needsFile = !!mediaFormat && !file && !reusableHeaderUrl(parsed);

  const pick = async () => {
    if (!mediaFormat) return;
    const f = await pickForFormat(mediaFormat);
    if (!f) return;
    if (f.size && f.size > MAX_BYTES[mediaFormat]) return showAlert(t('wa.tooLarge'), t('wa.tooLargeBody', { mb: Math.round(MAX_BYTES[mediaFormat] / 1048576) }));
    setFile(f);
  };

  const send = async () => {
    if (!lead.data) return;
    if (missing.length) return showAlert(t('wa.fillVariables'), missing.map((s) => t('wa.blankN', { n: s.name })).join(', '));
    if (needsFile) return showAlert(t('wa.needMedia'));
    setSending(true);
    try {
      if (accountId) setMapping(accountId, template.id, mapping);
      const link = mediaFormat ? (file ? await uploadSendMedia(mediaFormat, file) : reusableHeaderUrl(parsed)) : undefined;
      await sendTemplate({
        channelId,
        contactId: lead.data.id,
        template,
        values,
        headerMedia: mediaFormat && link ? { format: mediaFormat, link, filename: file?.name } : undefined,
      });
      toast(t('qt.sent'));
      onClose();
    } catch (err) {
      showAlert(t('wa.sendFailed'), describeCrmError(err));
    } finally {
      setSending(false);
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      locked={sending}
      title={templateLabel(template.name)}
      subtitle={lead.data ? t('wa.toLead', { name: lead.data.name }) : undefined}
      footer={
        <Button
          title={missing.length ? t('qt.fillN', { count: missing.length }) : needsFile ? t('qt.addFile') : t('wa.sendNow')}
          icon={<Send size={18} color={colors.onPrimary} />}
          loading={sending}
          disabled={!lead.data || !!missing.length || needsFile}
          onPress={() => void send()}
        />
      }
    >
      <View style={{ gap: 12 }}>
        <Pressable onPress={onBack} style={styles.back} hitSlop={8} accessibilityRole="button">
          <ChevronLeft size={16} color={colors.primaryText} style={rtlFlip()} />
          <Text variant="caption" tone="primary" style={{ fontWeight: '700' }}>
            {t('qt.other')}
          </Text>
        </Pressable>
        <Text variant="caption" weight="600" tone="muted">
          {t('qt.previewLabel', { defaultValue: 'What they will see' })}
        </Text>
        <TemplatePreview template={parsed} values={byName('body')} headerValues={byName('header')} mediaUri={file?.uri} mediaName={file?.name} />
        {mediaFormat ? (
          <Pressable onPress={() => void pick()} accessibilityRole="button" style={[styles.drop, { borderColor: file ? colors.success : colors.borderStrong, borderRadius: radius.md }]}>
            <Paperclip size={18} color={file ? colors.success : colors.primaryText} />
            <Text variant="bodyStrong" numberOfLines={1} style={{ flex: 1 }}>
              {file
                ? file.name
                : reusableHeaderUrl(parsed)
                  ? t('qt.defaultMedia', { kind: t(`wa.headerType.${mediaFormat}`).toLowerCase() })
                  : t('wa.pickMedia', { kind: t(`wa.headerType.${mediaFormat}`).toLowerCase() })}
            </Text>
          </Pressable>
        ) : null}
        {slots.length ? (
          <Text variant="caption" weight="600" tone="muted">
            {missing.length
              ? t('qt.fillBlanks', { count: missing.length, defaultValue: 'Fill in the blanks ({{count}} left). Each one can come from the contact or be typed in.' })
              : t('qt.blanksDone', { defaultValue: 'All blanks filled. Check the preview above, then send.' })}
          </Text>
        ) : null}
        {slots.length ? (
          <VariableMapper slots={slots} mapping={mapping} onChange={setLocal} resolve={(s) => values[s.key] ?? ''} samples={slotSamples(template)} />
        ) : null}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  card: { padding: 12, gap: 6, borderWidth: 1, borderStartWidth: 4, marginBottom: 8 },
  back: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  drop: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderWidth: 1.5, borderStyle: 'dashed' },
});
