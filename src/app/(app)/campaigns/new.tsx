/**
 * New WhatsApp campaign, as a step-by-step wizard: Message → Personalise →
 * Audience → Schedule → Review & send. Each step says what is missing before
 * Next; on wide screens a live WhatsApp preview and a summary stay beside it.
 *
 * 1. Name, channel and an approved template; each variable maps to a lead
 *    field, a file column or fixed text (header media from the phone).
 * 2. Audience: CRM leads (all or filtered / a segment, or the ones picked on
 *    the leads list), pasted numbers, a CSV or Excel file, or a re-target of
 *    an earlier campaign.
 * 3. Send now, schedule (optionally repeating) or keep it as a draft.
 * A test send to one lead (picked by search) delivers the real message, with
 * that lead's values, before anything goes out; the preview shows it too.
 */
import type { Template } from '@ab-ecosystem/cpaas';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import * as DocumentPicker from 'expo-document-picker';
import { router, useLocalSearchParams } from 'expo-router';
import {
  AlertTriangle,
  CalendarClock,
  Check,
  ChevronLeft,
  FileSpreadsheet,
  FileText,
  FlaskConical,
  Hash,
  Layers,
  MessageSquareText,
  Send,
  Target,
  UserCheck,
  UserRound,
  Users,
  X,
  Zap,
  MousePointerClick,
  CheckCircle2,
  XCircle,
  Filter,
  Megaphone,
  MessagesSquare,
  Radio,
  Save,
  UserX,
} from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Platform, Pressable, StyleSheet, View } from 'react-native';

import { LeadPickerSheet } from '@/components/campaigns/LeadPickerSheet';
import { SaveReplyCard } from '@/components/campaigns/SaveReplyCard';
import { campaignKeys } from '@/components/campaigns/shared';
import { ContactsAudience } from '@/components/campaigns/ContactsAudience';
import { useDescribeConditions } from '@/components/leads/SegmentBuilder';
import { Button, Card, Chip, EmptyState, Input, Row, Screen, Switch, Text } from '@/components/ui';
import { DateTimeField } from '@/components/ui/DateTimeField';
import { ChannelSelect } from '@/components/whatsapp/ChannelSelect';
import { broadcastsEnabled, cancelBroadcast, getDraft, isBroadcastId, isDraftId, removeDraft, saveDraft, sendBroadcast } from '@/services/broadcasts';
import { addToLibrary, unwrapMultipart } from '@/services/mediaLibrary';
import { HeaderMediaChooser } from '@/components/whatsapp/HeaderMediaChooser';
import { TemplatePicker } from '@/components/whatsapp/TemplatePicker';
import { TemplatePreview } from '@/components/whatsapp/TemplatePreview';
import { useVariableFields, VariableMapper } from '@/components/whatsapp/VariableMapper';
import { useSegments, useTemplates, useWaChannels } from '@/hooks/queries';
import { useDesktop } from '@/hooks/useDesktop';
import { confirmAction, showAlert } from '@/lib/dialog';
import { readIds } from '@/lib/handoff';
import { type LeadFilter } from '@/lib/filters';
import { MAX_BYTES, pickForFormat } from '@/lib/pickFile';
import { formatPhone, normalizePhone } from '@/lib/phone';
import { isOverdue } from '@/lib/time';
import {
  columnKey,
  countLeads,
  createCampaignDraft,
  getCampaign,
  isWebhookUnset,
  listCampaigns,
  mappingComplete,
  previewAudience,
  sendTest,
  prepareCampaign,
  claimTracking,
  contactForNumber,
  testReport as fetchTestReport,
  type TestReport,
  triggerCampaign,
  fileRow,
  valuesFor,
  needsFixedValues,
  type CampaignAudience,
  type CampaignDraft,
  type RetargetGroup,
} from '@/services/crm/campaigns';
import { describeCrmError } from '@/services/crm/client';
import { countOptedOut } from '@/services/optout';
import type { Lead } from '@/services/crm/leads';
import { parseSheetFile } from '@/services/crm/sheets';
import {
  FIELD_TOKEN,
  pickChannel,
  parseTemplate,
  parseTemplateForSend,
  reusableHeaderUrl,
  senderContext,
  slotSamples,
  slotsOf,
  templateDefaultMedia,
  uploadSendMedia,
  type MediaFormat,
  type PickedFile,
} from '@/services/crm/whatsapp';
import { useWhatsAppConfig, type VariableSource } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';
import { RequireCan } from '@/components/RequireCan';
import { P } from '@/lib/permissions';

type AudienceKind = CampaignAudience['kind'];
type SheetData = { fileName: string; headers: string[]; rows: Record<string, string>[] };
type When = 'now' | 'later' | 'draft';
type RepeatKey = 'off' | 'days' | 'weeks' | 'months';


/** The contacts filter passed in the route, keeping only the keys (and shapes) a filter has. */
const parseFilter = (raw?: string): LeadFilter => {
  try {
    const f = (raw ? JSON.parse(raw) : {}) as Record<string, unknown>;
    const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : undefined);
    const fields =
      f.fields && typeof f.fields === 'object'
        ? Object.fromEntries(Object.entries(f.fields as Record<string, unknown>).map(([k, v]) => [k, strings(v) ?? []]))
        : undefined;
    return {
      segment: typeof f.segment === 'string' ? f.segment : undefined,
      tags: strings(f.tags),
      fields,
      createdWithinDays: typeof f.createdWithinDays === 'number' ? f.createdWithinDays : undefined,
      // Condition-builder rows from the contacts filter, passed through as they are.
      conditions: Array.isArray(f.conditions) ? (f.conditions as LeadFilter['conditions']) : undefined,
      search: typeof f.search === 'string' ? f.search : undefined,
    };
  } catch {
    return {};
  }
};

/** Drops variable sources that read spreadsheet columns the current audience doesn't have. */
const pruneColumns = (mapping: Record<string, VariableSource>, columnCount: number): Record<string, VariableSource> => {
  const ok = (k: string) => !/^col_\d+$/.test(k) || Number(k.slice(4)) < columnCount;
  return Object.fromEntries(
    Object.entries(mapping).filter(([, src]) => (src.kind === 'field' ? ok(src.key) : [...src.value.matchAll(FIELD_TOKEN)].every((m) => ok(m[1])))),
  );
};
const GROUPS: RetargetGroup[] = ['failed', 'unread', 'noReply', 'replied', 'all'];
const REPEATS: RepeatKey[] = ['off', 'days', 'weeks', 'months'];

function NewCampaign() {
  const { t } = useTranslation();
  const { colors, radius } = useTheme();
  const desktop = useDesktop();
  const qc = useQueryClient();
  const params = useLocalSearchParams<{ retarget?: string; group?: RetargetGroup; name?: string; filter?: string; leadIds?: string; draft?: string; copy?: string; edit?: string; thread?: string; tpl?: string; ch?: string }>();
  const [selectedIds, setSelectedIds] = useState<string[]>(() => readIds(params.leadIds));
  const config = useWhatsAppConfig();
  const channels = useWaChannels();
  const segments = useSegments();
  const leadFields = useVariableFields();
  const ctx = useMemo(() => senderContext(), []);

  const [name, setName] = useState(params.name ?? '');
  const [channelId, setChannelId] = useState<string | null>(params.ch || config.channelId);
  // The picked or default channel if it still exists and is active, else the first active one.
  const channel = pickChannel(channels.data, channelId);
  const [template, setTemplate] = useState<Template | null>(null);
  const [mapping, setMapping] = useState<Record<string, VariableSource>>({});
  const [media, setMedia] = useState<PickedFile | null>(null);
  // An already-hosted file: one from the channel's library, or the template's own sample re-hosted.
  const [linkPick, setLinkPick] = useState<{ link: string; name: string; source: 'library' | 'template' } | null>(null);
  const [mediaBusy, setMediaBusy] = useState(false);
  // A template belongs to its channel: if the channel changes under us (the picked one went inactive), start over.
  const [templateOn, setTemplateOn] = useState(channel);
  if (channel !== templateOn) {
    setTemplateOn(channel);
    if (template) {
      setTemplate(null);
      setMapping({});
      setMedia(null);
      setLinkPick(null);
    }
  }

  const [kind, setKind] = useState<AudienceKind>(selectedIds.length ? 'selected' : params.retarget ? 'retarget' : 'leads');
  // "Saved segment" is its own tile, though it sends to contacts like "Contacts" does.
  // A hand-off from a saved segment opens on the "Saved segment" tile with it picked.
  const [segTile, setSegTile] = useState(() => !!parseFilter(params.filter).segment);
  // Nobody gets a campaign by default: the audience must be picked (a hand-off from Contacts,
  // a selection or a re-target counts as picked).
  const [picked, setPicked] = useState(() => !!selectedIds.length || !!params.retarget || !!params.filter);
  const [filter, setFilter] = useState<LeadFilter>(() => parseFilter(params.filter));
  const describe = useDescribeConditions();
  const [numbers, setNumbers] = useState('');
  const [sheet, setSheet] = useState<SheetData | null>(null);
  const [column, setColumn] = useState('');
  const [retargetId, setRetargetId] = useState(params.retarget ?? '');
  const [group, setGroup] = useState<RetargetGroup>(params.group ?? 'failed');

  const [when, setWhen] = useState<When>('now');
  const [at, setAt] = useState(() => new Date(Date.now() + 3600_000));
  const [repeat, setRepeat] = useState<RepeatKey>('off');
  const [testLead, setTestLead] = useState<Lead | null>(null);
  const [pickingTest, setPickingTest] = useState(false);
  const [testing, setTesting] = useState(false);
  // A typed number (need not be a contact) or a picked contact; after sending, where the message got to.
  const [testPhone, setTestPhone] = useState('');
  const [report, setReport] = useState<(TestReport & { to: string }) | null>(null);
  const watch = useRef(0);
  useEffect(() => () => void (watch.current += 1), []);
  const [busy, setBusy] = useState<string | null>(null);
  const uploaded = useRef<{ uri: string; link: string } | null>(null);

  const parsed = useMemo(() => (template ? parseTemplateForSend(template) : null), [template]);
  const slots = useMemo(() => (parsed ? slotsOf(parsed) : []), [parsed]);
  const replyButtons = useMemo(() => (parsed?.buttons ?? []).filter((b) => b.type === 'QUICK_REPLY').map((b) => b.text), [parsed]);
  const samples = useMemo(() => (template ? slotSamples(template) : {}), [template]);
  const defaultMedia = template ? templateDefaultMedia(template) : null;
  /** The words around a blank in the message, e.g. "…Hi {{1}}, this is Pooja…". */
  const contextOf = (slot: { part: string; name: string; buttonIndex?: number }) => {
    if (!parsed) return undefined;
    const src = slot.part === 'header' ? parsed.header.text : slot.part === 'button' ? (parsed.buttons[slot.buttonIndex ?? 0] as { url?: string })?.url : parsed.body;
    if (!src) return undefined;
    const flat = src.replace(/\*([^*\n]+)\*/g, '$1').replace(/\s+/g, ' ');
    const m = new RegExp(`\\{\\{\\s*${slot.name}\\s*\\}\\}`).exec(flat);
    if (!m) return undefined;
    const a = Math.max(0, m.index - 40), b = Math.min(flat.length, m.index + m[0].length + 40);
    return `${a > 0 ? '…' : ''}${flat.slice(a, b).trim()}${b < flat.length ? '…' : ''}`;
  };
  const mediaFormat = parsed && ['IMAGE', 'VIDEO', 'DOCUMENT'].includes(parsed.header.format) ? (parsed.header.format as MediaFormat) : null;
  const columns = useMemo(() => (kind === 'file' && sheet ? sheet.headers.map((h, i) => ({ key: columnKey(i), label: h })) : []), [kind, sheet]);
  const labelOf = (k: string) => columns.find((c) => c.key === k)?.label ?? leadFields.find((f) => f.key === k)?.label ?? k;

  const leadCount = useQuery({ queryKey: ['campaigns', 'count', filter], queryFn: () => countLeads(filter), enabled: picked && kind === 'leads' });
  const [includeOptedOut, setIncludeOptedOut] = useState(false);
  const [trackLinks, setTrackLinks] = useState(true);
  // "Save reply as": the field a reply button's answer is kept in, and what each button stores.
  const [saveField, setSaveField] = useState('');
  const [replyMap, setReplyMap] = useState<Record<string, string>>({});
  const optedOut = useQuery({ queryKey: ['campaigns', 'optedOut', channel], queryFn: () => countOptedOut(channel!), enabled: !!channel, staleTime: 60_000 });
  const past = useQuery({ queryKey: ['campaigns', 'retargetable'], queryFn: () => listCampaigns({ status: 'completed' }), enabled: kind === 'retarget' });

  const audience: CampaignAudience | null = !picked
    ? null
    : kind === 'leads'
      ? segTile && !filter.segment && !filter.conditions?.length
        ? null
        : { kind, filter }
      : kind === 'selected'
        ? { kind, ids: selectedIds }
        : kind === 'numbers'
          ? numbers.trim()
            ? { kind, text: numbers }
            : null
          : kind === 'file'
            ? sheet && column
              ? { kind, ...sheet, column }
              : null
            : retargetId
              ? { kind, campaignId: retargetId, group }
              : null;
  const preview = audience ? previewAudience(audience) : null;
  const count = !picked ? undefined : kind === 'leads' ? leadCount.data : kind === 'selected' ? selectedIds.length : preview?.receivers;
  const sampleRow = kind === 'file' && sheet?.rows[0] ? fileRow(sheet.headers, sheet.rows[0]) : null;
  // With a test lead picked, the preview shows exactly what that lead gets.
  const testValues = template && testLead ? valuesFor(template, mapping, testLead, sampleRow, ctx) : null;

  const pickTemplate = (tpl: Template) => {
    setTemplate(tpl);
    // Every variable starts empty: nothing guessed.
    setMapping({});
    setMedia(null);
    setLinkPick(null);
    if (!name.trim()) setName(`${tpl.name} · ${new Date().toLocaleDateString()}`);
  };

  // A re-target starts from the original campaign's channel and template; any other can be picked.
  const source = useQuery({ queryKey: campaignKeys.one(params.retarget ?? ''), queryFn: () => getCampaign(params.retarget!), enabled: !!params.retarget });
  const sourceMsg = source.data?.messages[0];
  const sourceTpl = (sourceMsg?.message as { template?: { name?: string; language?: { code?: string } } } | undefined)?.template;
  const sourceChannel = sourceMsg?.channel.id;
  const approved = useTemplates(channel, 'approved');
  const [prefilled, setPrefilled] = useState(!params.retarget);
  // Only a channel that still exists and is active can be reused; otherwise start fresh (and never
  // keep forcing an unusable channel, which re-rendered without end).
  const sourceUsable = !!sourceChannel && !!channels.data && pickChannel(channels.data, sourceChannel) === sourceChannel;
  if (!prefilled && (source.isError || (source.data && (!sourceTpl?.name || (channels.data && !sourceUsable))))) setPrefilled(true);
  if (!prefilled && sourceUsable && channel !== sourceChannel) setChannelId(sourceChannel!);
  if (!prefilled && sourceUsable && channel === sourceChannel && approved.isError) setPrefilled(true);
  if (!prefilled && sourceTpl?.name && channel === sourceChannel && approved.data) {
    setPrefilled(true);
    const match = approved.data.find((x) => x.name === sourceTpl.name && (!sourceTpl.language?.code || x.language === sourceTpl.language.code));
    if (match) pickTemplate(match);
  }

  // Opened from a template's "Use this template": that template is chosen already.
  const [tplPreset, setTplPreset] = useState(!!params.tpl && !params.retarget);
  if (tplPreset && approved.data) {
    setTplPreset(false);
    const hit = approved.data.find((x) => x.name === params.tpl);
    if (hit) pickTemplate(hit);
  }

  /** What a slot shows in the preview: fixed text as-is, per-recipient values as `{Field}`. */
  const shown = (key: string) => {
    if (testValues) return testValues[key] || undefined;
    const m = mapping[key];
    if (!m) return undefined;
    return m.kind === 'field' ? `{${labelOf(m.key)}}` : m.value.replace(FIELD_TOKEN, (_: string, k: string) => `{${labelOf(k)}}`);
  };

  const pickMedia = async () => {
    if (!mediaFormat) return;
    const f = await pickForFormat(mediaFormat);
    if (!f) return;
    if (f.size && f.size > MAX_BYTES[mediaFormat])
      return showAlert(t('wa.tooLarge'), t('wa.tooLargeBody', { mb: Math.round(MAX_BYTES[mediaFormat] / 1048576) }));
    setLinkPick(null);
    setMedia(f);
  };

  /** The media the template was approved with: fetched once, hosted like an upload, then reusable. */
  const templateSample = template && mediaFormat ? parseTemplate(template.components).header.mediaUrl : undefined;
  const applyTemplateMedia = async () => {
    if (!templateSample || !mediaFormat || !channel) return;
    setMediaBusy(true);
    try {
      const blob = await unwrapMultipart(await (await fetch(templateSample)).blob());
      const ext = mediaFormat === 'IMAGE' ? 'jpg' : mediaFormat === 'VIDEO' ? 'mp4' : 'pdf';
      const fileName = `${template!.name}.${ext}`;
      const link = await uploadSendMedia(mediaFormat, { uri: templateSample, name: fileName, mimeType: blob.type || 'application/octet-stream', size: blob.size, file: blob });
      await addToLibrary(channel, { link, name: fileName, format: mediaFormat, size: blob.size, mime: blob.type });
      void qc.invalidateQueries({ queryKey: ['media-library', channel] });
      setMedia(null);
      setLinkPick({ link, name: fileName, source: 'template' });
    } catch {
      showAlert(t('media.failed'), t('media.templateFailed'));
    } finally {
      setMediaBusy(false);
    }
  };

  const pickFile = async () => {
    const res = await DocumentPicker.getDocumentAsync({
      type: [
        'text/csv',
        'text/comma-separated-values',
        'application/vnd.ms-excel',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        'text/plain',
      ],
      copyToCacheDirectory: true,
    });
    const a = res.canceled ? null : res.assets[0];
    if (!a) return;
    try {
      const s = await parseSheetFile(a.uri, a.name, a.mimeType);
      if (!s.rows.length) return showAlert(t('import.emptyFile'), t('import.noRows'));
      setSheet({ fileName: s.fileName, headers: s.headers, rows: s.rows });
      setMapping((m) => pruneColumns(m, s.headers.length));
      setColumn(s.headers.find((h) => /phone|mobile|number|whatsapp|contact/i.test(h)) ?? s.headers[0] ?? '');
    } catch (err) {
      showAlert(t('camp.fileFailed'), describeCrmError(err));
    }
  };

  // A test send leaves the audience out; the picked media is uploaded once.
  const draftOf = async (forTest = false): Promise<CampaignDraft | null> => {
    if (!channel || !template || (!audience && !forTest)) return null;
    let link = mediaFormat && parsed ? reusableHeaderUrl(parsed) : undefined;
    if (mediaFormat && linkPick) link = linkPick.link;
    else if (mediaFormat && media) {
      const fresh = uploaded.current?.uri !== media.uri;
      link = fresh ? await uploadSendMedia(mediaFormat, media) : uploaded.current!.link;
      uploaded.current = { uri: media.uri, link };
      // Kept in the channel's library so it can be picked next time without uploading again.
      if (fresh) void addToLibrary(channel, { link, name: media.name, format: mediaFormat, size: media.size, mime: media.mimeType }).then(() => qc.invalidateQueries({ queryKey: ['media-library', channel] }));
    }
    return {
      name: name.trim() || template.name,
      channelId: channel,
      template,
      mapping,
      headerMedia: mediaFormat && link ? { format: mediaFormat, link, filename: linkPick?.name ?? media?.name } : undefined,
      audience: audience ?? { kind: 'numbers', text: '' },
      repeat: when === 'later' && repeat !== 'off' ? { every: 1, unit: repeat } : undefined,
      includeOptedOut,
      trackLinks,
    };
  };

  const problem = (): string | null => {
    if (!template) return t('camp.needTemplate');
    if (!mappingComplete(template, mapping)) return t('wa.fillVariables');
    if (mediaFormat && !media && !linkPick && !(parsed && reusableHeaderUrl(parsed))) return t('wa.needMedia');
    if (!audience) return t('camp.needAudience');
    if (kind !== 'retarget' && count === 0) return t('camp.noRecipients');
    if (audience && needsFixedValues({ template, mapping, audience })) return t('camp.numbersNeedFixed');
    // A file has no contacts behind it: its variables come from its columns (or fixed text), not contact fields.
    if (kind === 'file' && Object.values(mapping).some((m) => m.kind === 'field' && !/^col_\d+$/.test(m.key) && m.key !== 'my_name' && m.key !== 'workspace'))
      return t('camp.fileNeedsColumns');
    if (when === 'later' && isOverdue(new Date(at.getTime() - 60_000))) return t('camp.pastTime');
    return null;
  };

  /** Polls the test message's chat until it is delivered, read or failed (about two minutes at most). */
  const follow = async (contactId: string, since: number, to: string) => {
    const run = (watch.current += 1);
    for (let i = 0; i < 40 && run === watch.current; i += 1) {
      await new Promise((r) => setTimeout(r, i < 5 ? 2000 : 4000));
      if (run !== watch.current) return;
      const r = await fetchTestReport(contactId, since).catch(() => null);
      if (r) setReport({ ...r, to });
      if (r && (r.stage === 'read' || r.stage === 'failed' || (r.stage === 'delivered' && i > 10))) return;
    }
  };

  const test = async () => {
    const p = problem();
    if (p && p !== t('camp.needAudience') && p !== t('camp.noRecipients')) return showAlert(p);
    const typed = testPhone.trim();
    if (!typed && !testLead) return showAlert(t('camp.testNeedTarget'));
    if (typed && !normalizePhone(typed)) return showAlert(t('camp.testBadNumber'));
    setTesting(true);
    watch.current += 1;
    setReport(null);
    try {
      const lead = typed ? (await contactForNumber(typed)).lead : testLead!;
      const to = lead.name || formatPhone(lead.phone);
      // WhatsApp refuses empty parameters: a picked contact must have its values; a typed number borrows the samples.
      const vals = template ? valuesFor(template, mapping, lead, sampleRow, ctx) : {};
      const blank = slots.filter((x) => !(vals[x.key] ?? '').trim() && !(typed && (samples[x.key] ?? '').trim()));
      if (blank.length) {
        setTesting(false);
        return showAlert(t('camp.testMissing'), blank.map((x) => `{{${x.name}}}`).join(', '));
      }
      const d = await draftOf(true);
      if (!d) return;
      const since = Math.floor(Date.now() / 1000);
      setReport({ stage: 'sending', to });
      const res = (await sendTest(d, lead, ctx, sampleRow, typed ? samples : undefined)) as { status?: string; result?: { reason?: string; error?: string } | null };
      if (res?.status === 'skipped' || res?.status === 'failed' || res?.status === 'cancelled') {
        setReport({ stage: 'failed', to, error: res.result?.error || (res.result?.reason ? t(`camp.skip.${res.result.reason}`, { defaultValue: res.result.reason }) : undefined) });
      } else void follow(lead.id, since, to);
    } catch (err) {
      setReport((r) => (r ? { ...r, stage: 'failed', error: describeCrmError(err) } : r));
      showAlert(t('camp.testFailed'), describeCrmError(err));
    } finally {
      setTesting(false);
    }
  };

  const submit = async () => {
    const p = problem();
    if (p) return showAlert(p);
    // Contacts are counted before numbers are checked: some are skipped (no number, repeats, missing values).
    const estimate = kind === 'leads' || kind === 'selected';
    const recipients =
      kind === 'retarget'
        ? t('camp.retargetCount', { group: t(`camp.group.${group}`) })
        : estimate
          ? `${t('camp.upTo', { count: count ?? 0 })}\n${t('camp.upToNote')}`
          : t('camp.recipients', { count: count ?? 0 });
    if (when === 'draft' && broadcastsEnabled()) return void saveAsDraft(true);
    const hold = broadcastsEnabled() && when !== 'draft' && repeat === 'off';
    // Setting up sends nothing, so it needs no "are you sure": the Send button asks that.
    const ok = hold || (await confirmAction({
      title: hold ? t('bc.setUpQ') : when === 'draft' ? t('camp.confirmDraft') : when === 'later' ? t('camp.confirmSchedule') : t('camp.confirmSend'),
      message: `${when === 'later' ? `${recipients} · ${at.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}` : recipients}${hold ? `\n\n${t('bc.setUpNote')}` : ''}`,
      confirmText: hold ? t('bc.setUp') : when === 'draft' ? t('camp.saveDraft') : when === 'later' ? t('camp.schedule') : t('camp.sendNow'),
      cancelText: t('common.cancel'),
    }));
    if (!ok) return;
    setBusy(t('camp.preparing'));
    try {
      const d = await draftOf();
      if (!d) return;
      const progress = (n: number) => setBusy(t('camp.loadingLeads', { count: n }));
      // Sending now or at a set time goes out as a broadcast (drafts and repeats stay campaigns until sent).
      if (hold) {
        const prep = await prepareCampaign(d, ctx, progress);
        if (!prep.receivers.length) throw new Error('noRecipients');
        setBusy(t('camp.arming'));
        const previewValues: Record<string, string> = {};
        for (const sl of slots) previewValues[sl.key] = shown(sl.key) ?? '';
        const out = await sendBroadcast(
          d.channelId,
          {
            name: d.name,
            values: previewValues,
            header: d.headerMedia?.link ?? null,
            audience: [audienceLabel, countLabel].filter(Boolean).join(' · '),
            skipped: prep.optedOut,
            saveReply: saveField && replyButtons.length ? { field: saveField, map: Object.fromEntries(replyButtons.map((b) => [b, (replyMap[b] ?? '').trim() || b])) } : null,
            // Sent from an inbox broadcast thread: it joins that thread.
            thread: isBroadcastId(params.thread) ? params.thread : null,
          },
          prep.legacy,
          when === 'later' ? at : undefined,
        );
        await claimTracking(d.channelId, prep.tags, out.id);
        // Its draft is done with once it is set up; its setup is kept for Duplicate.
        if (draftId) void removeDraft(d.channelId, draftId).catch(() => undefined);
        const lp = d.headerMedia?.link ? { link: d.headerMedia.link, name: d.headerMedia.filename ?? t(`wa.headerType.${d.headerMedia.format}`), source: 'library' as const } : null;
        void saveDraft(d.channelId, { relay: out.id, name: d.name, template: template?.name ?? '', audience: audienceLabel, state: { ...snapshot(lp), step: 0 } as unknown as Record<string, unknown> }).catch(() => undefined);
        void qc.invalidateQueries({ queryKey: ['broadcasts'] });
        const extra =
          (prep.skipped || prep.duplicates ? `\n${t('camp.dropped', { skipped: prep.skipped, duplicates: prep.duplicates })}` : '') +
          (prep.incomplete ? `\n${t('camp.incomplete', { count: prep.incomplete })}` : '') +
          (prep.optedOut ? `\n${t('optout.skipped', { count: prep.optedOut })}` : '');
        // Only what was left out needs saying here: the next screen shows the rest.
        // An edited broadcast replaces the one it was opened from.
        if (editing) await cancelBroadcast(d.channelId, editing, true).catch(() => undefined);
        void qc.invalidateQueries({ queryKey: ['broadcasts'] });
        // As in the old panel: saved, then back to the list, where it is sent with its Send button.
        showAlert(t('bc.readyAlert'), t('bc.savedToList', { count: out.receivers }) + extra, 'success');
        router.replace('/(app)/campaigns');
        return;
      }
      const res = await createCampaignDraft(d, ctx, progress);
      let warn: string | null = null;
      if (when !== 'draft') {
        setBusy(t('camp.arming'));
        try {
          await triggerCampaign(res.campaign.id, when === 'later' ? at : undefined);
        } catch (err) {
          warn = isWebhookUnset(err) ? t('camp.webhookUnset') : describeCrmError(err);
        }
      }
      void qc.invalidateQueries({ queryKey: campaignKeys.all });
      const extra =
        (res.skipped || res.duplicates ? `\n${t('camp.dropped', { skipped: res.skipped, duplicates: res.duplicates })}` : '') +
        (res.incomplete ? `\n${t('camp.incomplete', { count: res.incomplete })}` : '') +
        (res.optedOut ? `\n${t('optout.skipped', { count: res.optedOut })}` : '');
      if (warn) showAlert(t('camp.savedNotSent'), warn + extra);
      else
        showAlert(
          when === 'draft' ? t('camp.draftSaved') : when === 'later' ? t('camp.scheduled') : t('camp.sending'),
          (res.receivers ? t('camp.recipients', { count: res.receivers }) : '') + extra,
        );
      router.replace({ pathname: '/(app)/campaigns/[id]', params: { id: res.campaign.id } });
    } catch (err) {
      const code = (err as Error)?.message;
      showAlert(
        t('camp.createFailed'),
        code === 'noRecipients'
          ? t('camp.noRecipients')
          : code === 'allIncomplete'
            ? t('camp.allIncomplete')
            : code === 'allOptedOut'
              ? t('optout.allOptedOut')
            : code === 'numbersNeedFixed'
              ? t('camp.numbersNeedFixed')
              : code === 'fixedEmpty'
                ? t('camp.fixedEmpty')
                : describeCrmError(err),
      );
    } finally {
      setBusy(null);
    }
  };

  // Each step is complete on its own; Next names what is still missing.
  const step2 = !!template && mappingComplete(template, mapping) && !(mediaFormat && !media && !linkPick && !(parsed && reusableHeaderUrl(parsed)));
  const step3 = !!audience && (kind === 'retarget' || (count ?? 0) > 0);
  const step4 = !(when === 'later' && isOverdue(new Date(at.getTime() - 60_000)));
  const blocker = template ? problem() : null;
  // Same order as the old panel: details, audience, message, preview & save.
  const stepMsg = !!template && step2;
  const STEPS: { key: WizStep; label: string; ok: boolean; why: string | null }[] = [
    { key: 'details', label: t('wiz.details'), ok: step4, why: step4 ? null : t('camp.pastTime') },
    { key: 'audience', label: t('wiz.audience'), ok: step3, why: !audience ? (kind === 'leads' && segTile ? t('aud.needSegment') : t('camp.needAudience')) : step3 ? null : t('camp.noRecipients') },
    {
      key: 'message',
      label: t('wiz.message'),
      ok: stepMsg,
      why: !template ? t('camp.needTemplate') : !mappingComplete(template, mapping) ? t('wa.fillVariables') : stepMsg ? null : t('wa.needMedia'),
    },
    { key: 'review', label: t('wiz.previewSave'), ok: !blocker && step4, why: blocker ?? (step4 ? null : t('camp.pastTime')) },
  ];
  const [stepIdx, setStepIdx] = useState(0);
  const cur = STEPS[stepIdx];

  /* ---------- Drafts: the whole wizard saved, to carry on later where it was left ---------- */
  // A copy (Duplicate) starts from a broadcast's setup but is saved as a new draft.
  const copying = params.copy === '1';
  // Edit: a ready broadcast opened from its saved setup; saving replaces it.
  const editing = isBroadcastId(params.edit) ? params.edit : undefined;
  const [draftId, setDraftId] = useState<string | undefined>(isDraftId(params.draft) && !copying && !isBroadcastId(params.edit) ? params.draft : undefined);
  const [draftSavedAt, setDraftSavedAt] = useState<number | null>(null);
  const [savingDraft, setSavingDraft] = useState(false);
  const openDraft = useQuery({
    queryKey: ['broadcasts', channel, 'draft', params.draft],
    queryFn: () => getDraft(channel!, params.draft!),
    enabled: !!channel && isDraftId(params.draft),
    staleTime: Infinity,
    gcTime: 0,
  });
  type Snap = {
    v: 1; step: number; name: string; channel: string | null; template: { name: string; language: string } | null;
    mapping: Record<string, VariableSource>; linkPick: typeof linkPick; kind: AudienceKind; segTile: boolean; picked: boolean;
    filter: LeadFilter; selectedIds: string[]; numbers: string; sheet: SheetData | null; column: string; retargetId: string;
    group: RetargetGroup; when: When; at: number; repeat: RepeatKey; includeOptedOut: boolean; trackLinks: boolean; saveField?: string; replyMap?: Record<string, string>;
  };
  // Restoring happens in two goes: everything but the template, then the template once the channel's templates are in.
  const [restore, setRestore] = useState<{ snap: Snap; phase: 1 | 2 } | null>(null);
  if (openDraft.data && !restore && openDraft.data.state) {
    const snap = openDraft.data.state as unknown as Snap;
    setRestore({ snap, phase: 1 });
    setName(copying ? t('draft.copyName', { name: snap.name }) : snap.name);
    if (snap.channel) setChannelId(snap.channel);
    setKind(snap.kind);
    setSegTile(snap.segTile);
    setPicked(snap.picked);
    setFilter(snap.filter ?? {});
    setSelectedIds(snap.selectedIds ?? []);
    setNumbers(snap.numbers ?? '');
    setSheet(snap.sheet ?? null);
    setColumn(snap.column ?? '');
    setRetargetId(snap.retargetId ?? '');
    setGroup(snap.group ?? 'failed');
    setWhen(snap.when === 'draft' ? 'now' : snap.when);
    setAt(new Date(Math.max(snap.at || 0, Date.now() + 3600_000)));
    setRepeat(snap.repeat ?? 'off');
    setIncludeOptedOut(!!snap.includeOptedOut);
    setTrackLinks(snap.trackLinks !== false);
    setSaveField(snap.saveField ?? '');
    setReplyMap(snap.replyMap ?? {});
  }
  if (restore?.phase === 1 && channel === (restore.snap.channel ?? channel) && (approved.data || approved.isError)) {
    const snap = restore.snap;
    setRestore({ snap, phase: 2 });
    const tpl = snap.template ? approved.data?.find((x) => x.name === snap.template!.name && x.language === snap.template!.language) ?? approved.data?.find((x) => x.name === snap.template!.name) : undefined;
    if (tpl) {
      setTemplate(tpl);
      setTemplateOn(channel);
      setMapping(snap.mapping ?? {});
      setLinkPick(snap.linkPick ?? null);
      setStepIdx(copying ? 0 : Math.min(snap.step ?? 0, STEPS.length - 1));
    }
  }
  const restoring = isDraftId(params.draft) && (openDraft.isLoading || restore?.phase === 1);
  const [warnedMissing, setWarnedMissing] = useState(false);
  if (openDraft.isError && !warnedMissing) {
    setWarnedMissing(true);
    showAlert(t('draft.notFound'));
  }

  const snapshot = (lp: typeof linkPick): Snap => {
    const small = sheet && JSON.stringify(sheet).length < 1_000_000 ? sheet : null;
    return {
      v: 1, step: stepIdx, name, channel, template: template ? { name: template.name, language: template.language } : null,
      mapping, linkPick: lp, kind, segTile, picked, filter, selectedIds, numbers, sheet: small, column, retargetId, group,
      when, at: at.getTime(), repeat, includeOptedOut, trackLinks, saveField, replyMap,
    };
  };

  const saveAsDraft = async (leave = false) => {
    if (!channel) return;
    setSavingDraft(true);
    try {
      // A file picked on this device is uploaded once, so the draft can show it again anywhere.
      let lp = linkPick;
      if (mediaFormat && media && !lp) {
        const fresh = uploaded.current?.uri !== media.uri;
        const link = fresh ? await uploadSendMedia(mediaFormat, media) : uploaded.current!.link;
        uploaded.current = { uri: media.uri, link };
        if (fresh) void addToLibrary(channel, { link, name: media.name, format: mediaFormat, size: media.size, mime: media.mimeType }).then(() => qc.invalidateQueries({ queryKey: ['media-library', channel] }));
        lp = { link, name: media.name, source: 'library' };
        setLinkPick(lp);
        setMedia(null);
      }
      const snap = snapshot(lp);
      const r = await saveDraft(channel, {
        id: draftId,
        name: name.trim() || template?.name || '',
        template: template?.name ?? '',
        audience: picked ? [audienceLabel, countLabel].filter(Boolean).join(' · ') : '',
        state: snap as unknown as Record<string, unknown>,
      });
      setDraftId(r.id);
      setDraftSavedAt(r.updatedAt);
      void qc.invalidateQueries({ queryKey: ['broadcasts', channel, 'drafts'] });
      if (leave) {
        showAlert(t('draft.saved'), t('draft.savedBody'), 'success');
        router.replace('/(app)/campaigns');
      }
    } catch (err) {
      showAlert(t('camp.actionFailed'), describeCrmError(err));
    } finally {
      setSavingDraft(false);
    }
  };
  // A step can be opened once every step before it is complete.
  const reachable = (i: number) => STEPS.slice(0, i).every((x) => x.ok);
  const go = (i: number) => {
    if (i < 0 || i >= STEPS.length || !reachable(i)) return;
    setStepIdx(i);
  };
  const audienceLabel = !picked
    ? t('wiz.notChosen')
    : kind === 'leads'
      ? filter.segment
        ? (segments.data?.find((x) => x.id === filter.segment)?.name ?? t('wiz.segment'))
        : filter.conditions?.length
          ? describe(filter.conditions)
          : t('camp.allLeads')
      : kind === 'selected'
        ? t('camp.aud.selected')
        : kind === 'numbers'
          ? t('camp.aud.numbers')
          : kind === 'file'
            ? (sheet?.fileName ?? t('camp.aud.file'))
            : t('camp.retargetCount', { group: t(`camp.group.${group}`) });
  const countLabel =
    !picked || kind === 'retarget' ? null : count != null ? t(kind === 'leads' || kind === 'selected' ? 'camp.upTo' : 'camp.recipients', { count }) : null;
  const whenLabel =
    when === 'later'
      ? `${at.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}${repeat !== 'off' ? ` · ${t(`camp.rep.${repeat}`)}` : ''}`
      : t(`camp.when.${when}`);

  if (!channels.isLoading && !channel) {
    return (
      <Screen title={t('camp.new')} back>
        {channels.isError ? (
          <EmptyState
            title={t('common.errorTitle')}
            body={describeCrmError(channels.error)}
            action={t('common.retry')}
            onAction={() => void channels.refetch()}
          />
        ) : (
          <EmptyState
            icon={<Send size={26} color={colors.onPrimary} />}
            title={t('camp.needChannel')}
            body={t('camp.needChannelBody')}
            action={t('channels.title')}
            onAction={() => router.replace('/(app)/channels')}
          />
        )}
      </Screen>
    );
  }

  const previewCard = parsed ? (
    <TemplatePreview
      template={parsed}
      values={(n) => shown(`body:${n}`)}
      headerValues={(n) => shown(`header:${n}`)}
      mediaUri={media?.uri ?? linkPick?.link}
      mediaName={media?.name ?? linkPick?.name}
    />
  ) : (
    <View style={[styles.previewEmpty, { borderColor: colors.border, borderRadius: radius.lg }]}>
      <MessageSquareText size={28} color={colors.textFaint} />
      <Text variant="caption" tone="muted" center>
        {t('wiz.previewEmpty')}
      </Text>
    </View>
  );


  /** The last step's overview: one tile per fact, each opening the step that sets it. */
  const channelName = channels.data?.find((c) => c.id === channel)?.name ?? '—';
  const audienceType = !picked
    ? t('wiz.notChosen')
    : kind === 'leads'
      ? filter.segment
        ? t('wiz.tile.segmented')
        : filter.conditions?.length
          ? t('wiz.tile.filtered')
          : t('wiz.tile.allContacts')
      : t(`wiz.tile.kind.${kind}`);
  const tiles: { i: number; label: string; value: string; sub?: string; icon: React.ReactNode; tone?: string }[] = [
    { i: 0, label: t('wiz.tile.name'), value: name.trim() || template?.name || '—', icon: <Megaphone size={20} color={colors.primary} /> },
    { i: 0, label: t('wiz.tile.when'), value: whenLabel, icon: <CalendarClock size={20} color={colors.danger} /> },
    { i: 1, label: t('wiz.tile.type'), value: audienceType, sub: picked ? audienceLabel : undefined, icon: <Filter size={20} color={colors.primary} /> },
    {
      i: 1,
      label: t('wiz.tile.size'),
      value: count != null ? count.toLocaleString() : kind === 'retarget' && picked ? t('wiz.tile.atSend') : '—',
      sub: kind === 'leads' || kind === 'selected' ? t('wiz.tile.beforeChecks') : undefined,
      icon: <Users size={20} color={colors.primary} />,
    },
    { i: 2, label: t('wiz.tile.messages'), value: '1', sub: template?.name, icon: <MessagesSquare size={20} color={colors.success} /> },
    { i: 2, label: t('wiz.tile.channel'), value: channelName, icon: <Radio size={20} color={colors.primary} /> },
    ...(optedOut.data && !includeOptedOut
      ? [{ i: 1, label: t('wiz.tile.skipped'), value: optedOut.data.toLocaleString(), sub: t('wiz.tile.skippedSub'), icon: <UserX size={20} color={colors.warning} /> }]
      : []),
  ];
  // What the last button really does, so its words, icon and the note on the last step all agree:
  // save a draft, save as Ready to send (sent later from its row), schedule, or send now.
  const finish: 'draft' | 'save' | 'schedule' | 'send' = when === 'draft' ? 'draft' : broadcastsEnabled() && repeat === 'off' ? 'save' : when === 'later' ? 'schedule' : 'send';
  const finishTitle = finish === 'draft' ? t('camp.saveDraft') : finish === 'save' ? t('bc.setUp') : finish === 'schedule' ? t('camp.schedule') : t('camp.sendNow');
  const finishIcon =
    finish === 'send' ? <Send size={18} color={colors.onPrimary} /> : finish === 'schedule' ? <CalendarClock size={18} color={colors.onPrimary} /> : finish === 'draft' ? <FileText size={18} color={colors.onPrimary} /> : <Check size={18} color={colors.onPrimary} strokeWidth={3} />;
  const finishNote =
    finish === 'draft'
      ? t('wiz.note.draft', { button: finishTitle })
      : finish === 'save'
        ? t(when === 'later' ? 'wiz.note.saveLater' : 'wiz.note.save', { button: finishTitle, ready: t('bc.readyTitle'), send: t('ctable.a.send'), when: whenLabel })
        : finish === 'schedule'
          ? t('wiz.note.schedule', { button: finishTitle, when: whenLabel })
          : t('wiz.note.sendNow', { button: finishTitle });

  const overview = (
    <View style={[styles.tiles, !desktop && { gap: 8 }]}>
      {tiles.map((x) => (
        <Pressable
          key={x.label}
          onPress={() => go(x.i)}
          disabled={!reachable(x.i)}
          accessibilityRole="button"
          style={({ pressed }) => [styles.tile, !desktop && styles.tilePhone, { borderColor: colors.border, backgroundColor: pressed ? colors.surfaceAlt : colors.surface, borderRadius: radius.md }]}
        >
          <View style={{ flex: 1, gap: 4, minWidth: 0 }}>
            <Text variant="micro" tone="faint">
              {x.label}
            </Text>
            <Text variant="h3" numberOfLines={2}>
              {x.value}
            </Text>
            {x.sub ? (
              <Text variant="caption" tone="muted" numberOfLines={1}>
                {x.sub}
              </Text>
            ) : null}
          </View>
          {desktop ? <View style={[styles.tileIcon, { backgroundColor: colors.primarySoft, borderRadius: radius.sm }]}>{x.icon}</View> : null}
        </Pressable>
      ))}
    </View>
  );

  const summary = (
    <View style={{ gap: 2 }}>
      {[
        { i: 2, icon: <FileText size={16} color={colors.primaryText} />, label: t('wiz.template'), value: template?.name ?? '—' },
        { i: 1, icon: <Users size={16} color={colors.primaryText} />, label: t('wiz.who'), value: [audienceLabel, countLabel].filter(Boolean).join(' · ') },
        { i: 0, icon: <CalendarClock size={16} color={colors.primaryText} />, label: t('wiz.when'), value: whenLabel },
      ].map((r) => (
        <Pressable
          key={r.label}
          onPress={() => go(r.i)}
          disabled={!reachable(r.i)}
          style={({ pressed }) => [styles.sumRow, pressed && { backgroundColor: colors.surfaceAlt }]}
        >
          <View style={[styles.sumIcon, { backgroundColor: colors.primarySoft }]}>{r.icon}</View>
          <View style={{ flex: 1, gap: 1 }}>
            <Text variant="micro" tone="faint">
              {r.label}
            </Text>
            <Text variant="body" numberOfLines={2} style={{ fontWeight: '600' }}>
              {r.value}
            </Text>
          </View>
          {reachable(r.i) && stepIdx !== r.i ? (
            <Text variant="caption" tone="primary" style={{ fontWeight: '700' }}>
              {t('wiz.edit')}
            </Text>
          ) : null}
        </Pressable>
      ))}
    </View>
  );

  const whenPicker = (
        <View style={{ gap: 16 }}>
          <Text variant="bodyStrong">{t('wiz.whenTitle')}</Text>
          <View style={styles.audiences}>
            {((broadcastsEnabled() ? ['now', 'later'] : ['now', 'later', 'draft']) as When[]).map((w) => {
              const on = when === w;
              const Icon = w === 'now' ? Zap : w === 'later' ? CalendarClock : FileText;
              return (
                <Pressable
                  key={w}
                  onPress={() => setWhen(w)}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  style={[
                    styles.audience,
                    desktop && styles.whenWide,
                    { borderRadius: radius.md, borderColor: on ? colors.primary : colors.border, backgroundColor: on ? colors.primarySoft : colors.surface },
                  ]}
                >
                  <Row gap={8} style={{ alignItems: 'center' }}>
                    <Icon size={18} color={on ? colors.primary : colors.textMuted} />
                    <Text variant="bodyStrong" style={{ color: on ? colors.primary : colors.text, flex: 1 }}>
                      {t(`camp.when.${w}`)}
                    </Text>
                    {on ? <Check size={16} color={colors.primaryText} strokeWidth={3} /> : null}
                  </Row>
                  <Text variant="caption" tone="muted" numberOfLines={3}>
                    {t(w === 'now' ? (broadcastsEnabled() ? 'bc.nowHint' : 'camp.nowHint') : w === 'later' ? 'wiz.laterHint' : 'camp.draftHint')}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          {when === 'later' ? (
            <View style={{ gap: 10 }}>
              <DateTimeField
                label={at.toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}
                value={at}
                onChange={setAt}
                minimumDate={new Date()}
                selected
              />
              <Text variant="caption" tone="muted">
                {t('camp.repeat')}
              </Text>
              <Row gap={6} style={{ flexWrap: 'wrap' }}>
                {REPEATS.map((r) => (
                  <Chip key={r} small label={t(`camp.rep.${r}`)} selected={repeat === r} onPress={() => setRepeat(r)} />
                ))}
              </Row>
            </View>
          ) : null}
        </View>
  );

  const content = (
    <>
      {cur.key === 'details' ? (
        <View style={{ gap: 16 }}>
          <StepIntro title={t('wiz.detailsTitle')} hint={t('wiz.detailsHint')} />
          <Input label={t('camp.name')} value={name} onChangeText={setName} placeholder={t('wiz.namePhOptional')} />
          {whenPicker}
        </View>
      ) : null}

      {cur.key === 'audience' ? (
        <View style={{ gap: 16 }}>
          <StepIntro title={t('wiz.audienceTitle')} hint={t('wiz.audienceHint')} />
          <View style={styles.audiences}>
            {(selectedIds.length ? (['selected', ...TILES] as Tile[]) : TILES).map((a) => {
              const Icon = AUDIENCE_ICON[a];
              const on = picked && (a === 'segment' ? kind === 'leads' && segTile : kind === a && !(a === 'leads' && segTile));
              return (
                <Pressable
                  key={a}
                  onPress={() => {
                    setPicked(true);
                    if (on) return;
                    const next: AudienceKind = a === 'segment' ? 'leads' : a;
                    if (next === 'leads') setFilter({});
                    setSegTile(a === 'segment');
                    setKind(next);
                    setMapping((m) => pruneColumns(m, next === 'file' ? (sheet?.headers.length ?? 0) : 0));
                  }}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: on }}
                  style={[
                    styles.audience,
                    desktop ? styles.audienceWide : styles.audiencePhone,
                    { borderRadius: radius.md, borderColor: on ? colors.primary : colors.border, backgroundColor: on ? colors.primarySoft : colors.surface },
                  ]}
                >
                  <Row gap={8} style={{ alignItems: 'center' }}>
                    <Icon size={18} color={on ? colors.primary : colors.textMuted} />
                    <Text variant="bodyStrong" style={{ color: on ? colors.primary : colors.text, flex: 1, fontSize: desktop ? undefined : 14 }} numberOfLines={desktop ? 2 : 1}>
                      {t(`camp.aud.${a}`)}
                    </Text>
                    {on ? <Check size={16} color={colors.primaryText} strokeWidth={3} /> : null}
                  </Row>
                  {desktop ? (
                    <Text variant="caption" tone="muted" numberOfLines={2}>
                      {t(`camp.audHint.${a}`)}
                    </Text>
                  ) : null}
                </Pressable>
              );
            })}
          </View>

          {picked && kind === 'selected' ? (
            <Text tone="primary" variant="bodyStrong">
              {t('camp.recipients', { count: selectedIds.length })}
            </Text>
          ) : null}

          {picked && kind === 'leads' ? (
            <View style={{ gap: 8 }}>
              <ContactsAudience key={segTile ? 'segment' : 'contacts'} value={filter} onChange={setFilter} mode={segTile ? 'segment' : 'contacts'} />
              {!segTile && !filter.segment && !filter.conditions?.length ? (
                <View style={[styles.allWarn, { backgroundColor: colors.warningSoft, borderColor: colors.warning, borderRadius: radius.md }]}>
                  <Text variant="bodyStrong" style={{ color: colors.warning }}>
                    {t('wiz.allWarnTitle', { count: leadCount.data ?? 0 })}
                  </Text>
                  <Text variant="caption" tone="muted">
                    {t('wiz.allWarnHint')}
                  </Text>
                </View>
              ) : null}
              <Text variant="caption" tone="faint">
                {t('camp.leadsNote')}
              </Text>
            </View>
          ) : null}

          {picked && kind === 'numbers' ? (
            <View style={{ gap: 6 }}>
              <Input
                value={numbers}
                onChangeText={setNumbers}
                placeholder={t('camp.numbersPh')}
                multiline
                style={{ minHeight: 130, textAlignVertical: 'top' }}
                keyboardType="phone-pad"
              />
              {preview ? (
                <Text tone="primary" variant="bodyStrong">
                  {t('camp.recipients', { count: preview.receivers })}
                </Text>
              ) : null}
              {preview && (preview.skipped || preview.duplicates) ? (
                <Text variant="caption" tone="muted">
                  {t('camp.dropped', { skipped: preview.skipped, duplicates: preview.duplicates })}
                </Text>
              ) : null}
            </View>
          ) : null}

          {picked && kind === 'file' ? (
            <View style={{ gap: 10 }}>
              <Pressable
                onPress={() => void pickFile()}
                style={[styles.drop, { borderColor: sheet ? colors.success : colors.borderStrong, borderRadius: radius.md }]}
              >
                <FileSpreadsheet size={20} color={sheet ? colors.success : colors.primary} />
                <View style={{ flex: 1 }}>
                  <Text variant="bodyStrong" numberOfLines={1}>
                    {sheet ? sheet.fileName : t('camp.pickFile')}
                  </Text>
                  <Text variant="caption" tone="muted">
                    {sheet ? t('camp.fileRows', { count: sheet.rows.length, cols: sheet.headers.length }) : t('camp.fileHint')}
                  </Text>
                </View>
              </Pressable>
              {sheet ? (
                <>
                  <Text variant="caption" tone="muted">
                    {t('camp.numberColumn')}
                  </Text>
                  <Row gap={6} style={{ flexWrap: 'wrap' }}>
                    {sheet.headers.map((h) => (
                      <Chip key={h} small label={h} selected={column === h} onPress={() => setColumn(h)} />
                    ))}
                  </Row>
                  {preview ? (
                    <Text tone="primary" variant="bodyStrong">
                      {t('camp.recipients', { count: preview.receivers })}
                    </Text>
                  ) : null}
                  {preview && (preview.skipped || preview.duplicates) ? (
                    <Text variant="caption" tone="muted">
                      {t('camp.dropped', { skipped: preview.skipped, duplicates: preview.duplicates })}
                    </Text>
                  ) : null}
                </>
              ) : null}
            </View>
          ) : null}

          {picked && kind === 'retarget' ? (
            <View style={{ gap: 10 }}>
              <Text variant="caption" tone="muted">
                {t('camp.retargetFrom')}
              </Text>
              {past.isLoading ? <ActivityIndicator color={colors.primary} /> : null}
              {!past.isLoading && !past.data?.data.length ? (
                <Text variant="caption" tone="faint">
                  {t('camp.noPast')}
                </Text>
              ) : null}
              <Row gap={6} style={{ flexWrap: 'wrap' }}>
                {(past.data?.data ?? []).map((c) => (
                  <Chip key={c.id} small label={c.name} selected={retargetId === c.id} onPress={() => setRetargetId(c.id)} />
                ))}
                {retargetId && !past.data?.data.some((c) => c.id === retargetId) ? (
                  <Chip small label={t('camp.thisCampaign')} selected onPress={() => {}} />
                ) : null}
              </Row>
              <Text variant="caption" tone="muted">
                {t('camp.sendTo')}
              </Text>
              <Row gap={6} style={{ flexWrap: 'wrap' }}>
                {GROUPS.map((g) => (
                  <Chip key={g} small label={t(`camp.group.${g}`)} selected={group === g} onPress={() => setGroup(g)} />
                ))}
              </Row>
            </View>
          ) : null}

          {picked ? (
            <View style={[styles.optOut, { borderColor: includeOptedOut ? colors.warning : colors.border, backgroundColor: includeOptedOut ? colors.warningSoft : colors.surfaceAlt, borderRadius: radius.md }]}>
              {includeOptedOut ? <AlertTriangle size={18} color={colors.warning} /> : null}
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="bodyStrong">{t('optout.include')}</Text>
                {/* Off (the default) leaves them out; on really messages people who replied STOP, so it warns. */}
                <Text variant="caption" tone={includeOptedOut ? undefined : 'muted'}>
                  {includeOptedOut
                    ? t('optout.includeOn')
                    : optedOut.data
                      ? t('optout.skipHint', { count: optedOut.data })
                      : t('optout.skipHintNone')}
                </Text>
              </View>
              <Switch value={includeOptedOut} onChange={setIncludeOptedOut} />
            </View>
          ) : null}
        </View>
      ) : null}

      {cur.key === 'message' ? (
        <View style={{ gap: 16 }}>
          <StepIntro title={t('wiz.messageTitle')} hint={t('wiz.messageHint')} />
          {channels.data?.length ? (
            <ChannelSelect
              label={t('wa.sendFrom')}
              channels={channels.data!}
              value={channel}
              onChange={(id) => {
                setChannelId(id);
                setTemplate(null);
                setMapping({});
              }}
            />
          ) : null}
          <TemplatePicker label={t('camp.template')} channelId={channel} value={template?.id ?? ''} onPick={pickTemplate} />
          {params.retarget ? (
            <Text variant="caption" tone="muted">
              {t('camp.retargetMsgHint')}
            </Text>
          ) : null}
          {template ? (
            <>
          {mediaFormat ? (
            <View style={{ gap: 8 }}>
              <Text variant="bodyStrong">{t('wa.headerMedia')}</Text>
              <HeaderMediaChooser
                channelId={channel}
                format={mediaFormat}
                busy={mediaBusy}
                templateSample={templateSample}
                choice={
                  media
                    ? { kind: 'file', name: media.name, uri: media.uri }
                    : linkPick
                      ? { kind: 'link', ...linkPick }
                      : defaultMedia
                        ? { kind: 'link', name: defaultMedia.filename || t(`wa.headerType.${mediaFormat}`), link: defaultMedia.link, source: 'default' }
                        : null
                }
                onUpload={() => void pickMedia()}
                onChoose={(f) => {
                  setMedia(null);
                  setLinkPick({ link: f.link, name: f.name, source: 'library' });
                }}
                onUseTemplate={() => void applyTemplateMedia()}
              />
            </View>
          ) : null}
          {slots.length ? (
            <View style={{ gap: 8 }}>
              <Text variant="bodyStrong">{t('wa.variables')}</Text>
              <Text variant="caption" tone="muted">
                {kind === 'file' ? t('camp.varsFile') : kind === 'leads' || kind === 'selected' ? t('camp.varsLeads') : t('camp.varsFixed')}
              </Text>
              <VariableMapper slots={slots} mapping={mapping} onChange={setMapping} extraFields={columns} samples={samples} contextOf={contextOf} />
            </View>
          ) : null}
          {slots.length ? (
            <View style={[styles.optOut, { borderColor: trackLinks ? colors.success : colors.border, backgroundColor: colors.surfaceAlt, borderRadius: radius.md }]}>
              <MousePointerClick size={18} color={trackLinks ? colors.success : colors.textMuted} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="bodyStrong">{t('track.toggle')}</Text>
                <Text variant="caption" tone="muted">
                  {trackLinks ? t('track.campaignOn') : t('track.toggleOff')}
                </Text>
              </View>
              <Switch value={trackLinks} onChange={setTrackLinks} />
            </View>
          ) : null}
          {replyButtons.length && broadcastsEnabled() ? (
            <SaveReplyCard
              buttons={replyButtons}
              field={saveField}
              map={replyMap}
              onChange={(f, m) => {
                setSaveField(f);
                setReplyMap(m);
              }}
            />
          ) : null}
          {!desktop ? (
            <View style={{ gap: 8 }}>
              <Text variant="bodyStrong">{t('wiz.preview')}</Text>
              {previewCard}
            </View>
          ) : null}
            </>
          ) : null}
          {template ? (
          <Card style={{ gap: 10 }}>
            <Row gap={8} style={{ alignItems: 'center' }}>
              <FlaskConical size={16} color={colors.primaryText} />
              <Text variant="bodyStrong" style={{ flex: 1 }}>
                {t('camp.test')}
              </Text>
              <Text variant="micro" tone="faint">
                {t('camp.optional')}
              </Text>
            </Row>
            <Text variant="caption" tone="muted">
              {t('camp.testHint')}
            </Text>
            <Input
              label={t('camp.testNumber')}
              value={testPhone}
              onChangeText={(v) => {
                setTestPhone(v);
                if (v.trim()) setTestLead(null);
              }}
              placeholder={t('camp.testNumberPh')}
              keyboardType="phone-pad"
            />
            <View style={[styles.drop, { borderColor: testLead ? colors.success : colors.border, borderRadius: radius.md, borderStyle: 'solid' }]}>
              <Pressable
                onPress={() => setPickingTest(true)}
                accessibilityRole="button"
                accessibilityLabel={t('camp.orPickTestLead')}
                style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, alignSelf: 'stretch' }}
              >
                <UserRound size={18} color={testLead ? colors.success : colors.primaryText} />
                <View style={{ flex: 1 }}>
                  <Text variant="bodyStrong" numberOfLines={1}>
                    {testLead ? testLead.name || formatPhone(testLead.phone) : t('camp.orPickTestLead')}
                  </Text>
                  <Text variant="caption" tone="muted">
                    {testLead ? `${formatPhone(testLead.phone)} · ${t('camp.previewFor')}` : t('camp.pickTestLeadHint')}
                  </Text>
                </View>
              </Pressable>
              {testLead ? (
                <Pressable onPress={() => setTestLead(null)} hitSlop={10} accessibilityRole="button" accessibilityLabel={t('common.clear', { defaultValue: 'Clear' })}>
                  <X size={16} color={colors.textMuted} />
                </Pressable>
              ) : null}
            </View>
            <Button
              variant="secondary"
              size="sm"
              title={t('camp.sendTest')}
              disabled={!testLead && !testPhone.trim()}
              loading={testing}
              onPress={() => void test()}
            />
            {report ? <TestStatus report={report} /> : null}
          </Card>
          ) : null}
        </View>
      ) : null}

      {cur.key === 'review' ? (
        <View style={{ gap: 16 }}>
          <StepIntro title={t('wiz.reviewTitle')} hint={t('wiz.reviewHint')} />
          <View style={[styles.plain, { backgroundColor: colors.primarySoft, borderRadius: radius.lg }]}>
            <Text variant="bodyStrong" style={{ lineHeight: 22 }}>
              {t('wiz.plainSummary', {
                template: template?.name ?? t('wiz.template'),
                who: [audienceLabel, countLabel].filter(Boolean).join(', ') || t('wiz.who'),
                when: (whenLabel || '').charAt(0).toLowerCase() + (whenLabel || '').slice(1),
              })}
            </Text>
            <Text variant="caption" tone="muted">{t('wiz.plainSummaryHint')}</Text>
          </View>
          {overview}
          {/* Says plainly what the last button does: most of the time it saves, and nothing goes out yet. */}
          <Row gap={8} style={[styles.warn, { backgroundColor: finish === 'send' ? colors.warningSoft : colors.surfaceAlt, borderRadius: radius.md, alignItems: 'flex-start' }]}>
            {finish === 'send' ? <Send size={16} color={colors.warning} /> : finish === 'schedule' ? <CalendarClock size={16} color={colors.textMuted} /> : <Save size={16} color={colors.textMuted} />}
            <Text variant="caption" style={{ flex: 1 }}>
              {finishNote}
            </Text>
          </Row>
          {blocker ? (
            <Row gap={8} style={[styles.warn, { backgroundColor: colors.warningSoft, borderRadius: radius.md }]}>
              <AlertTriangle size={16} color={colors.warning} />
              <Text variant="caption" style={{ flex: 1 }}>
                {blocker}
              </Text>
            </Row>
          ) : null}
          {!desktop ? (
            <View style={{ gap: 8 }}>
              <Text variant="bodyStrong">{t('wiz.preview')}</Text>
              {previewCard}
            </View>
          ) : null}
        </View>
      ) : null}
    </>
  );

  const last = stepIdx === STEPS.length - 1;
  const footer = (
    <View style={{ gap: 8 }}>
      {!cur.ok && cur.why ? (
        <Text variant="caption" tone="warning" center numberOfLines={2}>
          {cur.why}
        </Text>
      ) : draftSavedAt ? (
        <Text variant="caption" tone="muted" center>
          {t('draft.savedAt', { time: new Date(draftSavedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) })}
        </Text>
      ) : null}
      <Row gap={desktop ? 10 : 8} style={{ alignItems: 'center' }}>
        {/* Phones: Back and Save draft as square icon buttons, so the main button keeps its words. */}
        {stepIdx > 0 ? (
          desktop ? (
            <Button variant="secondary" title={t('wiz.back')} icon={<ChevronLeft size={18} color={colors.text} />} onPress={() => go(stepIdx - 1)} style={{ minWidth: 110 }} />
          ) : (
            <Pressable onPress={() => go(stepIdx - 1)} accessibilityLabel={t('wiz.back')} style={[styles.iconBtn, { borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface }]}>
              <ChevronLeft size={20} color={colors.text} />
            </Pressable>
          )
        ) : null}
        {broadcastsEnabled() && channel ? (
          desktop ? (
            <Button
              variant="secondary"
              title={savingDraft ? t('common.saving', { defaultValue: 'Saving…' }) : t('draft.save')}
              icon={<Save size={17} color={colors.text} />}
              loading={savingDraft}
              disabled={savingDraft || !!busy || restoring}
              onPress={() => void saveAsDraft()}
              style={{ minWidth: 140 }}
            />
          ) : (
            <Pressable
              onPress={() => void saveAsDraft()}
              disabled={savingDraft || !!busy || restoring}
              accessibilityLabel={t('draft.save')}
              style={[styles.iconBtn, { borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surface, opacity: savingDraft ? 0.5 : 1 }]}
            >
              {savingDraft ? <ActivityIndicator size="small" color={colors.primary} /> : <Save size={19} color={colors.text} />}
            </Pressable>
          )
        ) : null}
        {last ? (
          <Button
            title={busy ?? finishTitle}
            icon={finishIcon}
            loading={!!busy}
            disabled={!!busy || !!blocker}
            onPress={() => void submit()}
            style={{ flex: 1 }}
          />
        ) : (
          <Button title={desktop ? t('wiz.next', { step: STEPS[stepIdx + 1].label }) : t('wiz.nextShort')} disabled={!cur.ok} onPress={() => go(stepIdx + 1)} style={{ flex: 1 }} />
        )}
      </Row>
    </View>
  );

  if (restoring)
    return (
      <Screen title={t('camp.new')} back>
        <Row gap={10} style={{ justifyContent: 'center', padding: 32 }}>
          <ActivityIndicator color={colors.primary} />
          <Text tone="muted">{t('draft.loading')}</Text>
        </Row>
      </Screen>
    );

  return (
    <Screen title={editing ? t('camp.edit') : t('camp.new')} back scroll scrollKey={stepIdx} footer={footer} footerWidth={broadcastsEnabled() ? 560 : undefined} maxWidth={desktop ? 1340 : undefined}>
      <View style={{ gap: 18, marginTop: 8, paddingBottom: 24 }}>
        {desktop ? null : (
          <Stepper
            steps={STEPS}
            current={stepIdx}
            reachable={reachable}
            onPick={go}
            compact
            audience={countLabel ?? (kind === 'retarget' ? t(`camp.group.${group}`) : null)}
          />
        )}
        {desktop ? (
          <Row gap={20} style={{ alignItems: 'flex-start' }}>
            <StepRail
              steps={STEPS}
              current={stepIdx}
              reachable={reachable}
              onPick={go}
              receivers={!picked ? null : kind === 'retarget' ? t(`camp.group.${group}`) : count != null ? count.toLocaleString() : null}
              sticky={Platform.OS === 'web'}
            />
            <Card style={{ flex: 1, minWidth: 0, gap: 16, padding: 24 }}>{content}</Card>
            {cur.key === 'message' || cur.key === 'review' ? (
              <View style={[styles.side, Platform.OS === 'web' ? ({ position: 'sticky', top: 12 } as object) : null]}>
                <Text variant="bodyStrong">{t('wiz.livePreview')}</Text>
                {previewCard}
                <Card style={{ gap: 4, paddingVertical: 8 }}>{summary}</Card>
              </View>
            ) : null}
          </Row>
        ) : (
          <Card style={{ gap: 16 }}>{content}</Card>
        )}
      </View>

      {pickingTest ? (
        <LeadPickerSheet
          title={t('camp.pickTestLead')}
          onClose={() => setPickingTest(false)}
          onPick={(l) => {
            setTestLead(l);
            setTestPhone('');
            setPickingTest(false);
          }}
        />
      ) : null}
    </Screen>
  );
}

/** Where the test message got to: sending → sent → delivered → read, or failed with WhatsApp's reason. */
function TestStatus({ report }: { report: TestReport & { to: string } }) {
  const { t } = useTranslation();
  const { colors, radius } = useTheme();
  const order = ['sending', 'sent', 'delivered', 'read'] as const;
  const failed = report.stage === 'failed';
  const reached = failed ? -1 : order.indexOf(report.stage as (typeof order)[number]);
  const tone = failed ? colors.danger : report.stage === 'read' || report.stage === 'delivered' ? colors.success : colors.primary;
  return (
    <View style={{ gap: 8, padding: 12, borderRadius: radius.md, borderWidth: 1, borderColor: tone }}>
      <Row gap={8} style={{ alignItems: 'center' }}>
        {failed ? <XCircle size={16} color={tone} /> : report.stage === 'sending' ? <ActivityIndicator size="small" color={tone} /> : <CheckCircle2 size={16} color={tone} />}
        <Text variant="bodyStrong" style={{ flex: 1, color: tone }}>
          {t(`camp.testStage.${report.stage}`)}
        </Text>
        {report.at ? (
          <Text variant="micro" tone="faint">
            {new Date(report.at * 1000).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
          </Text>
        ) : null}
      </Row>
      <Text variant="caption" tone="muted">
        {t('camp.testTo', { name: report.to })}
      </Text>
      {failed ? (
        <Text variant="caption" style={{ color: colors.danger }}>
          {report.error || t('camp.testNoReason')}
        </Text>
      ) : (
        <Row gap={6} style={{ flexWrap: 'wrap' }}>
          {order.map((st, i) => (
            <Text key={st} variant="micro" style={{ color: i <= reached ? tone : colors.textFaint }}>
              {i ? '→ ' : ''}
              {t(`camp.testStage.${st}`)}
            </Text>
          ))}
        </Row>
      )}
      {!failed && report.stage !== 'read' && report.stage !== 'sending' ? (
        <Text variant="micro" tone="faint">
          {t('camp.testWaiting')}
        </Text>
      ) : null}
    </View>
  );
}

/** A step's heading and one line saying what to do. */
function StepIntro({ title, hint }: { title: string; hint: string }) {
  const desktop = useDesktop();
  // Phones: the title alone; the step bar above already says where you are.
  return (
    <View style={{ gap: 4 }}>
      <Text variant={desktop ? 'h2' : 'h3'}>{title}</Text>
      {desktop ? (
        <Text tone="muted" style={{ fontSize: 15, lineHeight: 21 }}>
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

/** Desktop: the steps down the left, like the old panel, with the live receiver count under them. */
function StepRail({
  steps,
  current,
  reachable,
  onPick,
  receivers,
  sticky,
}: {
  steps: { key: string; label: string; ok: boolean }[];
  current: number;
  reachable: (i: number) => boolean;
  onPick: (i: number) => void;
  receivers: string | null;
  sticky: boolean;
}) {
  const { t } = useTranslation();
  const { colors, radius } = useTheme();
  return (
    <View style={[{ width: 230, gap: 10 }, sticky ? ({ position: 'sticky', top: 12 } as object) : null]}>
      <View style={{ gap: 4 }}>
        {steps.map((st, i) => {
          const on = i === current;
          const can = reachable(i);
          return (
            <Pressable
              key={st.key}
              onPress={() => onPick(i)}
              disabled={!can}
              style={(p) => [
                styles.railItem,
                { borderRadius: radius.md, backgroundColor: on ? colors.primarySoft : (p as { hovered?: boolean }).hovered && can ? colors.surfaceAlt : 'transparent', opacity: can || on ? 1 : 0.5 },
              ]}
            >
              <View style={[styles.railNum, { backgroundColor: st.ok && i < current ? colors.success : on ? colors.primary : colors.surfaceAlt }]}>
                {st.ok && i < current ? <Check size={14} color={colors.onPrimary} strokeWidth={3} /> : <Text variant="caption" weight="700" style={{ color: on ? colors.onPrimary : colors.textMuted }}>{i + 1}</Text>}
              </View>
              <Text variant="body" style={{ flex: 1, fontWeight: on ? '700' : '500', color: on ? colors.primaryText : colors.text }} numberOfLines={1}>
                {st.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
      <View style={[styles.receivers, { borderRadius: radius.lg, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border }]}>
        <Row gap={6}>
          <Users size={15} color={colors.textMuted} />
          <Text variant="caption" tone="muted">{t('wiz.totalReceivers')}</Text>
        </Row>
        <Text variant="h1" style={{ fontVariant: ['tabular-nums'] }}>{receivers ?? '—'}</Text>
        {receivers == null ? <Text variant="micro" tone="faint">{t('wiz.receiversHint')}</Text> : null}
      </View>
    </View>
  );
}

/** Progress across the steps: numbers (ticks once done) with labels; a bar and "Step 2 of 5" on phones. */
function Stepper({
  steps,
  current,
  reachable,
  onPick,
  compact,
  audience,
}: {
  steps: { key: string; label: string; ok: boolean }[];
  current: number;
  reachable: (i: number) => boolean;
  onPick: (i: number) => void;
  compact: boolean;
  /** Who it goes to, e.g. "Up to 299 recipients": always in view. */
  audience: string | null;
}) {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const reach = audience ? (
    <Pressable onPress={() => onPick(2)} disabled={!reachable(2)} style={[styles.reach, { backgroundColor: colors.primarySoft }]} accessibilityLabel={audience}>
      <Users size={14} color={colors.primaryText} />
      <Text variant="caption" tone="primary" style={{ fontWeight: '800' }} numberOfLines={1}>
        {audience}
      </Text>
    </Pressable>
  ) : null;
  if (compact) {
    return (
      <View style={{ gap: 8 }}>
        <Row style={{ justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
          <Text variant="caption" tone="muted">
            {t('wiz.stepOf', { n: current + 1, total: steps.length })}
          </Text>
          {reach}
        </Row>
        <Row gap={6}>
          {steps.map((s, i) => {
            const done = i < current && s.ok;
            const on = i === current;
            return (
              <Pressable key={s.key} onPress={() => onPick(i)} disabled={!reachable(i)} hitSlop={6} style={{ flex: 1, gap: 6 }}>
                <View style={{ height: 5, borderRadius: 3, backgroundColor: done ? colors.success : on ? colors.primary : colors.surfaceAlt }} />
                <Row gap={3} style={{ alignItems: 'center', justifyContent: 'center' }}>
                  {done ? <Check size={11} color={colors.success} strokeWidth={3} /> : null}
                  <Text
                    numberOfLines={1}
                    style={{
                      fontSize: 11,
                      textAlign: 'center',
                      fontWeight: on ? '800' : '600',
                      color: on ? colors.primary : done ? colors.success : colors.textFaint,
                    }}
                  >
                    {s.label}
                  </Text>
                </Row>
              </Pressable>
            );
          })}
        </Row>
      </View>
    );
  }
  return (
    <View style={{ gap: 10 }}>
      {reach ? <Row style={{ justifyContent: 'flex-end' }}>{reach}</Row> : null}
      <Row style={{ alignItems: 'center', width: '100%', overflow: 'hidden' }}>
        {steps.map((s, i) => {
          const done = i < current && s.ok;
          const on = i === current;
          const can = reachable(i);
          return (
            <Row key={s.key} style={i < steps.length - 1 ? { flex: 1, minWidth: 0, alignItems: 'center' } : { flexShrink: 0, alignItems: 'center' }}>
              <Pressable
                onPress={() => onPick(i)}
                disabled={!can}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flexShrink: 1, minWidth: 0, opacity: can || on ? 1 : 0.5 }}
              >
                <View
                  style={[
                    styles.dot,
                    { backgroundColor: done ? colors.success : on ? colors.primary : colors.surfaceAlt, borderColor: on ? colors.primary : 'transparent' },
                  ]}
                >
                  {done ? (
                    <Check size={14} color={colors.onStatus} strokeWidth={3} />
                  ) : (
                    <Text variant="caption" style={{ color: on ? colors.onPrimary : colors.textMuted, fontWeight: '800' }}>
                      {i + 1}
                    </Text>
                  )}
                </View>
                <Text variant="bodyStrong" numberOfLines={1} style={{ color: on ? colors.text : colors.textMuted, flexShrink: 1 }}>
                  {s.label}
                </Text>
              </Pressable>
              {i < steps.length - 1 ? (
                <View style={{ flex: 1, minWidth: 12, height: 2, marginHorizontal: 8, backgroundColor: done ? colors.success : colors.border }} />
              ) : null}
            </Row>
          );
        })}
      </Row>
    </View>
  );
}

type WizStep = 'details' | 'audience' | 'message' | 'review';

type Tile = AudienceKind | 'segment';
const TILES: Tile[] = ['leads', 'segment', 'numbers', 'file', 'retarget'];
const AUDIENCE_ICON: Record<Tile, typeof Users> = {
  segment: Layers,
  leads: Users,
  selected: UserCheck,
  numbers: Hash,
  file: FileSpreadsheet,
  retarget: Target,
};

const styles = StyleSheet.create({
  railItem: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 11 },
  receivers: { padding: 14, gap: 4 },
  railNum: { width: 26, height: 26, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  plain: { padding: 14, gap: 6 },
  allWarn: { padding: 12, gap: 4, borderWidth: 1 },
  optOut: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderWidth: 1 },
  drop: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderWidth: 1.5, borderStyle: 'dashed' },
  audiences: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  audience: { flexBasis: '47%', flexGrow: 1, gap: 6, padding: 14, borderWidth: 1.5 },
  audienceWide: { flexBasis: '47%' },
  audiencePhone: { paddingVertical: 11, paddingHorizontal: 12, gap: 0 },
  whenWide: { flexBasis: '30%' },
  side: { width: 380, gap: 12 },
  previewEmpty: { padding: 28, alignItems: 'center', gap: 8, borderWidth: 1.5, borderStyle: 'dashed' },
  iconBtn: { width: 50, height: 50, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  tile: { flexGrow: 1, flexBasis: 220, minHeight: 96, flexDirection: 'row', alignItems: 'flex-start', gap: 12, padding: 14, borderWidth: 1 },
  tilePhone: { flexBasis: '46%', minHeight: 0, padding: 11, gap: 6 },
  tileIcon: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  sumRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 6, paddingVertical: 10, borderRadius: 10 },
  sumIcon: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  warn: { padding: 12, alignItems: 'center' },
  reach: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, maxWidth: 260 },
  dot: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center', borderWidth: 2 },
});

/** Members whose role can't open this page get a short explanation instead. */
export default function NewCampaignGate() {
  return (
    <RequireCan any={[P.campaigns.create]}>
      <NewCampaign />
    </RequireCan>
  );
}
