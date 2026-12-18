/**
 * Sends another template from a broadcast's thread, to the same people: pick an approved template,
 * fill its blanks, send now or schedule it. Anything more (a new header file, a different audience)
 * goes through the full setup, which this links to.
 */
import type { Template } from '@ab-ecosystem/cpaas';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { ArrowLeft, CalendarClock, Send, Users } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Button, Chip, Row, Sheet, Text } from '@/components/ui';
import { DateTimeField } from '@/components/ui/DateTimeField';
import { VariableMapper } from '@/components/whatsapp/VariableMapper';
import { TemplatePreview } from '@/components/whatsapp/TemplatePreview';
import { useTemplates } from '@/hooks/queries';
import { confirmAction, showAlert } from '@/lib/dialog';
import { copyIdOf } from '@/services/broadcasts';
import { mappingComplete } from '@/services/crm/campaigns';
import { describeCrmError } from '@/services/crm/client';
import { parseTemplateForSend, slotsOf, slotSamples } from '@/services/crm/whatsapp';
import { audienceOf, headerLinkOf, sendInThread, templateMediaLink, type ThreadSnap } from '@/services/threadSend';
import type { VariableSource } from '@/stores/whatsapp';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';

export function ThreadComposer({
  rootId,
  lastId,
  rootName,
  snap,
  audienceLabel,
  receivers,
  initialWhen,
  onEditAudience,
  onClose,
}: {
  rootId: string;
  lastId: string;
  rootName: string;
  snap: ThreadSnap | null;
  audienceLabel: string;
  receivers: number;
  initialWhen: 'now' | 'later';
  onEditAudience: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { colors, radius } = useTheme();
  const qc = useQueryClient();
  const { channelId } = useWhatsAppConfig();
  const approved = useTemplates(channelId, 'approved');
  const [q, setQ] = useState('');
  const [tpl, setTpl] = useState<Template | null>(null);
  const [mapping, setMapping] = useState<Record<string, VariableSource>>({});
  const [when, setWhen] = useState<'now' | 'later'>(initialWhen);
  const [at, setAt] = useState(() => new Date(Date.now() + 3600_000));
  const [busy, setBusy] = useState(false);
  // A media template's header file (its approved one, prepared when the template is picked).
  const [media, setMedia] = useState<{ link: string | null; busy: boolean; failed: boolean }>({ link: null, busy: false, failed: false });

  const parsed = useMemo(() => (tpl ? parseTemplateForSend(tpl) : null), [tpl]);
  const slots = useMemo(() => (parsed ? slotsOf(parsed) : []), [parsed]);
  const samples = useMemo(() => (tpl ? slotSamples(tpl) : {}), [tpl]);
  const head = tpl ? headerLinkOf(tpl) : null;
  const canAudience = !!snap && !!audienceOf(snap);
  const list = (approved.data ?? []).filter((x) => !q.trim() || x.name.toLowerCase().includes(q.trim().toLowerCase()));

  // The full setup, for what this can't do here (a new header file, another audience).
  const fullSetup = () => {
    onClose();
    router.push({ pathname: '/(app)/campaigns/new', params: { draft: copyIdOf(lastId), copy: '1', thread: rootId } });
  };

  const problem = (): string | null => {
    if (!tpl) return t('camp.needTemplate');
    if (!canAudience) return t('bthread.noSetup');
    if (head?.media && media.busy) return t('bthread.preparingMedia');
    if (head?.media && !media.link) return t('bthread.needsMedia');
    if (!mappingComplete(tpl, mapping)) return t('wa.fillVariables');
    if (when === 'later' && at.getTime() < Date.now() + 60_000) return t('camp.pastTime');
    return null;
  };

  const go = async () => {
    const p = problem();
    if (p) return showAlert(p);
    const whenText = at.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' });
    const ok = await confirmAction({
      title: when === 'later' ? t('bthread.scheduleQ') : t('bthread.sendQ'),
      message:
        when === 'later'
          ? t('bthread.scheduleBody', { count: receivers, when: whenText, name: tpl!.name })
          : t('bthread.sendBody', { count: receivers, name: tpl!.name }),
      confirmText: when === 'later' ? t('bthread.schedule') : t('bthread.sendNow'),
      cancelText: t('common.back'),
    });
    if (!ok) return;
    setBusy(true);
    try {
      const out = await sendInThread({
        channelId: channelId!,
        rootId,
        snap: snap!,
        template: tpl!,
        mapping,
        name: `${rootName} · ${tpl!.name}`,
        audienceLabel,
        at: when === 'later' ? at : null,
        headerLink: media.link,
      });
      void qc.invalidateQueries({ queryKey: ['broadcasts'] });
      showAlert(
        when === 'later' ? t('bthread.scheduledDone', { when: whenText }) : t('bthread.sentDone'),
        t('bthread.doneBody', { count: out.receivers }) + (out.optedOut ? `\n${t('optout.skipped', { count: out.optedOut })}` : ''),
        'success',
      );
      onClose();
    } catch (e) {
      const m = (e as Error).message;
      showAlert(t('camp.actionFailed'), m === 'needsMedia' ? t('bthread.needsMedia') : m === 'noAudience' ? t('bthread.noSetup') : describeCrmError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Sheet
      open
      onClose={onClose}
      title={tpl ? tpl.name : when === 'later' ? t('bthread.scheduleTitle') : t('bthread.sendTitle')}
      subtitle={t('bthread.toPeople', { count: receivers })}
      footer={
        tpl ? (
          <Row gap={10}>
            <Button title={t('bthread.fullSetup')} variant="secondary" onPress={fullSetup} style={{ flex: 1 }} />
            <Button
              title={when === 'later' ? t('bthread.schedule') : t('bthread.sendNow')}
              icon={when === 'later' ? <CalendarClock size={15} color={colors.onPrimary} /> : <Send size={15} color={colors.onPrimary} />}
              loading={busy}
              onPress={() => void go()}
              style={{ flex: 1 }}
            />
          </Row>
        ) : undefined
      }
    >
      <View style={{ gap: 14 }}>
        {/* Who it goes to. */}
        <Row gap={8} style={[styles.box, { borderColor: colors.border, borderRadius: radius.md }]}>
          <Users size={15} color={colors.primary} />
          <Text variant="caption" style={{ flex: 1 }} numberOfLines={2}>
            {audienceLabel || t('bthread.toPeople', { count: receivers })}
          </Text>
          <Pressable
            onPress={() => {
              onClose();
              onEditAudience();
            }}
            hitSlop={6}
          >
            <Text variant="caption" style={{ color: colors.primaryText, fontWeight: '700' }}>
              {t('bthread.editAudience')}
            </Text>
          </Pressable>
        </Row>
        {!canAudience ? (
          <Text variant="caption" tone="warning">
            {t('bthread.noSetup')}
          </Text>
        ) : null}

        {!tpl ? (
          <>
            <TextInput
              value={q}
              onChangeText={setQ}
              placeholder={t('bthread.searchTemplates')}
              placeholderTextColor={colors.textFaint}
              style={[styles.search, { borderColor: colors.border, color: colors.text, borderRadius: radius.md }]}
            />
            {approved.isLoading ? <ActivityIndicator color={colors.primary} /> : null}
            {list.map((x) => (
              <Pressable
                key={`${x.name}:${x.language}`}
                onPress={() => {
                  setTpl(x);
                  setMapping({});
                  const h = headerLinkOf(x);
                  setMedia({ link: h.link, busy: h.media && !h.link, failed: false });
                  if (h.media && !h.link && channelId)
                    void templateMediaLink(channelId, x)
                      .then((link) => setMedia({ link, busy: false, failed: false }))
                      .catch(() => setMedia({ link: null, busy: false, failed: true }));
                }}
                style={(st) => [
                  styles.tplRow,
                  {
                    borderColor: colors.border,
                    borderRadius: radius.md,
                    backgroundColor: (st as { hovered?: boolean }).hovered ? colors.surfaceAlt : colors.surface,
                  },
                ]}
              >
                <Row gap={6}>
                  <Text variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>
                    {x.name}
                  </Text>
                  <Text variant="micro" tone="faint" style={{ letterSpacing: 0 }}>
                    {x.category} · {x.language}
                  </Text>
                </Row>
                <Text variant="caption" tone="muted" numberOfLines={2}>
                  {parseTemplateForSend(x).body}
                </Text>
              </Pressable>
            ))}
          </>
        ) : (
          <>
            <Pressable onPress={() => setTpl(null)} hitSlop={6} style={{ alignSelf: 'flex-start' }}>
              <Row gap={4}>
                <ArrowLeft size={14} color={colors.primary} />
                <Text variant="caption" style={{ color: colors.primaryText, fontWeight: '700' }}>
                  {t('bthread.otherTemplate')}
                </Text>
              </Row>
            </Pressable>
            {parsed ? (
              <TemplatePreview
                template={parsed}
                values={(n) => {
                  const m = mapping[`body:${n}`];
                  return m?.kind === 'text' ? m.value : samples[`body:${n}`];
                }}
                mediaUri={media.link ?? undefined}
              />
            ) : null}
            {head?.media && media.busy ? (
              <Row gap={8}>
                <ActivityIndicator size="small" color={colors.primary} />
                <Text variant="caption" tone="muted">
                  {t('bthread.preparingMedia')}
                </Text>
              </Row>
            ) : head?.media && media.failed ? (
              <Text variant="caption" tone="warning">
                {t('bthread.needsMedia')}
              </Text>
            ) : null}
            {slots.length ? <VariableMapper slots={slots} mapping={mapping} onChange={setMapping} samples={samples} /> : null}
            <Row gap={6}>
              <Chip label={t('bthread.sendNow')} selected={when === 'now'} onPress={() => setWhen('now')} />
              <Chip label={t('bthread.schedule')} selected={when === 'later'} onPress={() => setWhen('later')} />
            </Row>
            {when === 'later' ? <DateTimeField value={at} onChange={setAt} minimumDate={new Date()} label={t('bthread.when')} selected /> : null}
          </>
        )}
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 12, paddingVertical: 10 },
  search: { borderWidth: 1, paddingHorizontal: 12, height: 40, fontSize: 14 },
  tplRow: { borderWidth: StyleSheet.hairlineWidth, padding: 10, gap: 3 },
});
