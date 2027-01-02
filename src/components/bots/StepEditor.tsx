/** Side panel: every setting of the selected step. Quick edits also work right on the card. */
import { ConnectNotice } from './ConnectDrawer';
import { PabblyAction } from './PabblySimple';
import { CalendlyStepEditor, WaSendEditor } from './ActionsExtra';
import { ArrowDown, ArrowUp, Braces, ChevronDown, ChevronRight, Copy, Flag, Plus, Trash2, X } from 'lucide-react-native';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Linking, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Text } from '@/components/ui';
import { DATE_OPS, DEFAULT_HOURS, FIELD_LABEL, OPS, describeGroup, outputsOf, STEP_META, actionStepTitle, actionSummary, availableData, fieldsIn, isAutoActionName, opLabel, stepDisplayName, stepPickLabel, uid, type DataItem } from '@/lib/botFlow';
import type { ActionItem, BizHours, CarouselCard, Choice, Cond, Flow, MessageItem, MsgHeader, QuestionKind, Step } from '@/services/bots';
import * as Clipboard from 'expo-clipboard';

import { useFields, useTags, useTeam, useTemplates } from '@/hooks/queries';
import { useBoards } from '@/hooks/boards';
import { crm } from '@/services/crm/client';
import { toast } from '@/lib/toast';
import { confirmAction } from '@/lib/dialog';
import { agentKeys, listAgents } from '@/services/agents';
import { botKeys, getBotMail, listBots, listKeys, listLists, catalogLogout, catalogOauth, catalogProducts, connectCatalog, getCatalog, googleStatus, listCarouselTemplates, listRuns, runKeys, sheetsTest, testStep, type SheetInfo } from '@/services/bots';
import { formKeys, formsEnabled, getForm, isInput, listForms, slugKey } from '@/services/forms';
import { facebookLoginUrl, oauthPopup, oauthRedirect } from '@/lib/oauthPopup';
import { BrandLogo } from './BrandLogo';
import { router } from 'expo-router';
import { SheetPicker } from './SheetPicker';
import { HOOK_APPS, hookAppOf, matchColumns, sampleFor } from '@/lib/integrations';
import { useQuery } from '@tanstack/react-query';
import { createField, fieldLabel, USER_FIELD_TYPES, type UserFieldType } from '@/services/crm/fields';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { TemplatePreview } from '@/components/whatsapp/TemplatePreview';
import { MAX_BYTES, pickForFormat } from '@/lib/pickFile';
import { parseTemplate, uploadSendMedia } from '@/services/crm/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';
import { STEP_ICON } from './Canvas';
import { onActionFocus, wantedAction } from './actionFocus';
import { DateChips, HoursChoice, LanguageVersions, RotateAssign, SharedHours, Variants } from './BestExtras';

type Props = { step: Step; flow: Flow; botId?: string; formTriggerIds?: string[]; onChange: (s: Step) => void; onDelete: () => void; onDuplicate: () => void; onMakeStart: () => void; onMakeError?: (on: boolean) => void; onClose: () => void };

export function StepEditor({ step, flow, botId, formTriggerIds, onChange, onDelete, onDuplicate, onMakeStart, onMakeError, onClose }: Props) {
  const { colors } = useTheme();
  const { channelId } = useWhatsAppConfig();
  const meta = STEP_META[step.type];
  const Icon = STEP_ICON[step.type];
  const data = useMemo(() => availableData(flow, step.id), [flow, step.id]);
  // Forms used in this bot (a "Send a form" step, or a form-submitted start): their answers become
  // {{form_<field>}} variables, so offer them in every picker (Sheets columns, webhook data, messages).
  const formIds = useMemo(() => {
    const ids = new Set<string>();
    for (const s of Object.values(flow.steps)) if (s.type === 'message') for (const it of s.items) if (it.kind === 'form' && it.formId) ids.add(it.formId);
    for (const t of flow.triggers ?? []) if (t.kind === 'form_submit' && t.formId) ids.add(t.formId);
    for (const fid of formTriggerIds ?? []) if (fid) ids.add(fid);
    return [...ids];
  }, [flow, formTriggerIds]);
  const formVarsQ = useQuery({
    queryKey: ['bots', 'formvars', channelId, ...formIds],
    queryFn: async () => {
      const out: string[] = [];
      for (const fid of formIds) {
        try {
          const f = await getForm(channelId!, fid);
          for (const sc of f.spec?.screens ?? []) for (const fld of (sc.fields ?? []) as { type: Parameters<typeof isInput>[0]; key?: string; label?: string }[]) if (isInput(fld.type) && (fld.key || fld.label)) out.push(`form_${slugKey(fld.key || fld.label || '')}`);
        } catch { /* skip a form we can't load */ }
      }
      return [...new Set(out)];
    },
    enabled: formsEnabled() && !!channelId && formIds.length > 0,
    staleTime: 30000,
  });
  const fields = ['first_name', 'name', 'number', ...fieldsIn(flow), ...(formVarsQ.data ?? [])];
  const upstream = [...new Set(data.filter((d) => d.group !== 'contact' && d.field).map((d) => d.field))];
  return (
    <DataContext.Provider value={data}>
    <View style={{ gap: 16 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={[styles.icon, { backgroundColor: meta.color + '1A' }]}><Icon size={18} color={meta.color} /></View>
        <View style={{ flex: 1 }}>
          <Text variant="h3">{step.type === 'action' && isAutoActionName(step.name) && step.items.length ? stepDisplayName(step) : step.name || meta.label}</Text>
          <Text variant="caption" tone="muted">{meta.hint}</Text>
        </View>
        <Pressable onPress={onClose} hitSlop={8} accessibilityRole="button" accessibilityLabel="Close"><X size={20} color={colors.textMuted} /></Pressable>
      </View>

      {step.type === 'message' ? <MessageEditor step={step} fields={fields} onChange={onChange} /> : null}
      {step.type === 'question' ? <QuestionEditor step={step} fields={fields} onChange={onChange} /> : null}
      {step.type === 'condition' ? <ConditionEditor step={step} fields={upstream} onChange={onChange} /> : null}
      {step.type === 'action' ? <ActionEditor key={step.id} step={step} flow={flow} botId={botId ?? ''} fields={fields} onChange={onChange} /> : null}
      {step.type === 'delay' ? <DelayEditor step={step} fields={fields} onChange={onChange} /> : null}
      {step.type === 'split' ? (
        <Section title="Paths">
          <Hint>Each person goes down one path at random, by these weights (they don’t have to add up to 100). Good for testing two messages against each other.</Hint>
          {step.branches.map((b, i) => (
            <Row key={b.id}>
              <Text variant="bodyStrong" style={{ width: 24 }}>{String.fromCharCode(65 + i)}</Text>
              <Box value={String(b.pct)} keyboard="numeric" style={{ width: 80 }} onChangeText={(v) => onChange({ ...step, branches: step.branches.map((x) => (x.id === b.id ? { ...x, pct: Math.max(0, Math.min(100, parseInt(v, 10) || 0)) } : x)) })} />
              <Text tone="muted">%</Text>
              {step.branches.length > 2 ? <IconBtn onPress={() => onChange({ ...step, branches: step.branches.filter((x) => x.id !== b.id) })}><Trash2 size={16} color={colors.danger} /></IconBtn> : null}
            </Row>
          ))}
          {step.branches.length < 5 ? <AddLink label="Add path" onPress={() => onChange({ ...step, branches: [...step.branches, { id: uid('b'), pct: 0, next: null }] })} /> : null}
        </Section>
      ) : null}
      {step.type === 'booking' ? (
        <Section title="Book a slot">
          <Box value={step.text} placeholder="Message above the free days, e.g. Pick a day for your visit 👇" onChangeText={(text) => onChange({ ...step, text })} />
          <Box value={step.service ?? ''} placeholder="Service (optional; empty = the customer picks if you have several)" onChangeText={(service) => onChange({ ...step, service: service || undefined })} />
          <Box value={step.noSlotsText ?? ''} placeholder="Message when nothing is free (optional)" onChangeText={(noSlotsText) => onChange({ ...step, noSlotsText: noSlotsText || undefined })} />
          <Hint>{'The customer sees your free days, then free times, as WhatsApp lists, and the booking is saved in Bookings with a confirmation message. Afterwards use {{booking_date}}, {{booking_time}} and {{booking_service}}. Connect “Booked”, “No free times” and “Didn’t book” on the card.'}</Hint>
          <Pressable onPress={() => router.push('/(app)/bots/bookings' as never)}><Text variant="caption" tone="primary" weight="700">Set your services, hours and reminders in Bookings →</Text></Pressable>
        </Section>
      ) : null}
      {step.type === 'foreach' ? (
        <Section title="Repeat for each item">
          <FieldInput value={step.list.replace(/[{}]/g, '')} fields={fields} placeholder="Field holding the list, e.g. order_items" onChange={(list) => onChange({ ...step, list })} />
          <Box value={step.path ?? ''} placeholder="Where the items are inside it (optional), e.g. items" onChangeText={(path) => onChange({ ...step, path: path || undefined })} />
          <Text variant="caption" tone="muted">At most</Text>
          <Chips value={String(step.max ?? 20)} options={[['5', '5 items'], ['10', '10'], ['20', '20'], ['50', '50']]} onChange={(v) => onChange({ ...step, max: Number(v) })} />
          <Hint>{'Connect “For each item” on the card to the steps to repeat. Inside them use {{item}} (or {{item.name}} for a part of it), {{item_index}} (1, 2, 3…) and {{item_count}}. When every item is done, the bot goes to “When all are done”. A list can be one item per line, or a list sent by another app.'}</Hint>
        </Section>
      ) : null}
      {step.type === 'goto' ? (
        <Section title="Jump to">
          <View style={{ gap: 6 }}>
            {Object.values(flow.steps).filter((s) => s.id !== step.id).map((s) => (
              <Pressable key={s.id} onPress={() => onChange({ ...step, target: s.id })} style={[styles.pick, { borderColor: step.target === s.id ? colors.primary : colors.border, backgroundColor: step.target === s.id ? colors.primarySoft : colors.surface }]}>
                <Text variant="caption">{s.name || STEP_META[s.type].label}</Text>
              </Pressable>
            ))}
          </View>
          <Text variant="caption" tone="muted">Stop jumping back after</Text>
          <Chips value={String(step.maxLoops ?? 3)} options={[['1', '1 time'], ['2', '2 times'], ['3', '3 times'], ['5', '5 times'], ['10', '10 times']]} onChange={(v) => onChange({ ...step, maxLoops: Number(v) })} />
          <Hint>Stops a customer going round in circles. After that many jumps the bot goes to the “After … jumps” path on the card (or stops if it leads nowhere).</Hint>
        </Section>
      ) : null}

      <NextPaths step={step} flow={flow} />

      {step.type === 'action' || step.type === 'message' ? (
        <Section title="If this step fails">
          <Hint>Temporary problems (no network, busy servers) are retried on their own. Set how many times and how long to wait, or leave it on the bot’s default.</Hint>
          <Chips value={step.failRetry?.times === undefined ? 'default' : String(step.failRetry.times)} options={[['default', 'Bot default'], ['0', 'Don’t retry'], ['1', 'Once'], ['3', '3 times'], ['5', '5 times']]} onChange={(v) => onChange({ ...step, failRetry: v === 'default' ? undefined : { ...step.failRetry, times: Number(v) } })} />
          {step.failRetry?.times ? (
            <>
              <Chips value={String(step.failRetry.wait ?? 0)} options={[['0', 'Wait 2, 5, 15… min'], ['1', 'Every 1 min'], ['10', 'Every 10 min'], ['60', 'Every hour']]} onChange={(v) => onChange({ ...step, failRetry: { ...step.failRetry, wait: Number(v) || undefined } })} />
              <Chips value={step.failRetry.all ? 'all' : 'temp'} options={[['temp', 'Only temporary errors'], ['all', 'Any error']]} onChange={(v) => onChange({ ...step, failRetry: { ...step.failRetry, all: v === 'all' } })} />
            </>
          ) : null}
          <Hint>When it still fails, the bot goes to this step’s “If it fails” path, or to the bot’s error step, or stops.</Hint>
          {onMakeError ? (flow.errorStep === step.id
            ? <FootBtn icon={<Flag size={15} color={colors.danger} />} label="Stop using this as the bot’s error step" onPress={() => onMakeError(false)} />
            : <FootBtn icon={<Flag size={15} color={colors.danger} />} label="Use this as the bot’s error step" onPress={() => onMakeError(true)} />) : null}
          {flow.errorStep === step.id ? <Hint>This step runs once when any other step fails for good. {'{{error_message}}'} and {'{{error_step}}'} hold what went wrong.</Hint> : null}
        </Section>
      ) : null}

      <Section title="Goal">
        <Chips value={step.goal ? 'yes' : 'no'} options={[['no', 'Not a goal'], ['yes', 'Count reaching this step as a goal']]} onChange={(v) => onChange({ ...step, goal: v === 'yes' || undefined })} />
        <Hint>Mark the step that means success (paid, booked, registered). Bot numbers then show how many people got there.</Hint>
      </Section>

      <Section title="Note">
        <Box value={step.note ?? ''} multiline placeholder="A note for your team about this step (never sent to customers)" onChangeText={(note) => onChange({ ...step, note })} />
      </Section>

      {botId ? <StepRuns botId={botId} stepId={step.id} /> : null}

      <View style={[styles.footer, { borderTopColor: colors.border }]}>
        {flow.start !== step.id ? <FootBtn icon={<Flag size={15} color={colors.success} />} label="Make this the first step" onPress={onMakeStart} /> : <Hint>This is the first step of the bot.</Hint>}
        <FootBtn icon={<Copy size={15} color={colors.textMuted} />} label="Duplicate step" onPress={onDuplicate} />
        <FootBtn icon={<Trash2 size={15} color={colors.danger} />} label="Delete step" onPress={onDelete} danger />
      </View>
    </View>
    </DataContext.Provider>
  );
}

function DelayEditor({ step, fields, onChange }: { step: Extract<Step, { type: 'delay' }>; fields: string[]; onChange: (s: Step) => void }) {
  const unit = step.minutes >= 1440 && step.minutes % 1440 === 0 ? 'd' : step.minutes >= 60 && step.minutes % 60 === 0 ? 'h' : 'm';
  const mult = unit === 'd' ? 1440 : unit === 'h' ? 60 : 1;
  const shown = step.minutes / mult;
  const put = (n: number, u: string) => onChange({ ...step, until: null, minutes: Math.max(1, Math.min(43200, n * (u === 'd' ? 1440 : u === 'h' ? 60 : 1))) });
  const u = step.until;
  const mode = step.untilOpen ? 'open' : u ? (u.field ? 'field' : 'date') : 'time';
  const own = fields.filter((f) => !['first_name', 'name', 'number'].includes(f));
  return (
    <Section title="Wait">
      <Chips value={mode} options={[['time', 'For a while'], ['open', 'Until we are open'], ['date', 'Until a date'], ['field', 'Until a date in a field']]} onChange={(m) => onChange(m === 'open' ? { ...step, until: null, untilOpen: true, hours: step.hours ?? { ...DEFAULT_HOURS } } : { ...step, untilOpen: undefined, until: m === 'time' ? null : m === 'date' ? { date: '', time: '10:00' } : { field: '', time: '10:00' } })} />
      {mode === 'open' ? (
        <>
          <Hint>If you are open right now the bot carries on at once; otherwise it waits until you next open.</Hint>
          <HoursEditor hours={step.hours ?? DEFAULT_HOURS} onChange={(hours) => onChange({ ...step, hours })} />
        </>
      ) : null}
      {mode === 'time' ? (
        <Row>
          <Box value={String(shown)} keyboard="numeric" style={{ width: 80 }} onChangeText={(v) => put(parseInt(v, 10) || 1, unit)} />
          <Chips value={unit} options={[['m', 'minutes'], ['h', 'hours'], ['d', 'days']]} onChange={(x) => put(shown, x)} />
        </Row>
      ) : null}
      {mode === 'date' && u ? <Box value={u.date ?? ''} placeholder="Date, e.g. 2026-12-20 or 20/12/2026" onChangeText={(date) => onChange({ ...step, until: { ...u, date } })} /> : null}
      {mode === 'field' && u ? <FieldInput value={u.field ?? ''} fields={own} placeholder="Field holding the date, e.g. appointment_date" onChange={(field) => onChange({ ...step, until: { ...u, field } })} /> : null}
      {mode !== 'time' && mode !== 'open' && u ? (
        <>
          <Row>
            <Text variant="caption" tone="muted">At (India time)</Text>
            <Box value={u.time ?? ''} placeholder="10:00" style={{ width: 90 }} onChangeText={(time) => onChange({ ...step, until: { ...u, time } })} />
          </Row>
          <Row>
            <Text variant="caption" tone="muted">Shift</Text>
            <Chips value={String(u.offsetMin ?? 0)} options={[['-1440', '1 day before'], ['-60', '1 hour before'], ['0', 'Exactly'], ['1440', '1 day after']]} onChange={(v) => onChange({ ...step, until: { ...u, offsetMin: Number(v) } })} />
          </Row>
          <Hint>Good for reminders before a webinar or appointment. If the time has passed, the bot continues at once.</Hint>
        </>
      ) : null}
      <Hint>Free-form messages can only go out within 24 hours of the customer’s last message. After a long wait, send an approved template.</Hint>
    </Section>
  );
}

// ---------- message ----------
function MessageEditor({ step, fields, onChange }: { step: Extract<Step, { type: 'message' }>; fields: string[]; onChange: (s: Step) => void }) {
  const { colors } = useTheme();
  const set = (i: number, it: MessageItem) => onChange({ ...step, items: step.items.map((x, k) => (k === i ? it : x)) });
  const move = (i: number, d: number) => { const a = [...step.items]; const j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; onChange({ ...step, items: a }); };
  const add = (it: MessageItem) => onChange({ ...step, items: [...step.items, it] });
  return (
    <>
      {step.items.map((it, i) => (
        <Section
          key={it.id}
          title={it.kind === 'text' ? 'Text' : it.kind === 'list' ? 'List of options' : it.kind === 'cta' ? 'Link button' : it.kind === 'template' ? 'Approved template' : it.kind === 'location' ? 'Location pin' : it.kind === 'contact' ? 'Contact card' : it.kind === 'product' ? 'Single product' : it.kind === 'products' ? 'Several products' : it.kind === 'catalog' ? 'Catalogue' : it.kind === 'carousel' ? 'Carousel' : it.kind === 'address_request' ? 'Address form' : it.kind === 'location_request' ? 'Ask for location' : it.kind === 'form' ? 'WhatsApp form' : it.media[0].toUpperCase() + it.media.slice(1)}
          right={
            <Row>
              {step.items.length > 1 ? <IconBtn onPress={() => move(i, -1)}><ArrowUp size={15} color={colors.textMuted} /></IconBtn> : null}
              {step.items.length > 1 ? <IconBtn onPress={() => move(i, 1)}><ArrowDown size={15} color={colors.textMuted} /></IconBtn> : null}
              <IconBtn onPress={() => onChange({ ...step, items: step.items.filter((x) => x.id !== it.id) })}><Trash2 size={15} color={colors.danger} /></IconBtn>
            </Row>
          }
        >
          {it.kind === 'media' ? (
            <>
              <Chips value={it.media} options={[['image', 'Image'], ['video', 'Video'], ['document', 'File'], ['audio', 'Audio']]} onChange={(media) => set(i, { ...it, media: media as typeof it.media })} />
              <MediaUpload key={it.media} format={it.media === 'image' ? 'IMAGE' : it.media === 'video' ? 'VIDEO' : it.media === 'audio' ? 'AUDIO' : 'DOCUMENT'} url={it.url} onChange={(url) => set(i, { ...it, url })} />
              {it.media !== 'audio' ? <TextWithFields value={it.caption ?? ''} placeholder="Caption (optional)" fields={fields} onChange={(caption) => set(i, { ...it, caption })} /> : null}
              {it.media === 'document' ? <Box value={it.filename ?? ''} placeholder="File name shown, e.g. Brochure.pdf" onChangeText={(filename) => set(i, { ...it, filename })} /> : null}
            </>
          ) : it.kind === 'carousel' ? (
            <CarouselItemEditor item={it} fields={fields} onChange={(t) => set(i, t)} />
          ) : it.kind === 'template' ? (
            <TemplateItemEditor item={it} fields={fields} onChange={(t) => set(i, t)} />
          ) : it.kind === 'location' ? (
            <>
              <Row>
                <Box value={it.lat} placeholder="Latitude, e.g. 19.8762" style={{ flex: 1 }} onChangeText={(lat) => set(i, { ...it, lat })} />
                <Box value={it.lng} placeholder="Longitude, e.g. 75.3433" style={{ flex: 1 }} onChangeText={(lng) => set(i, { ...it, lng })} />
              </Row>
              <Box value={it.name ?? ''} placeholder="Place name (optional)" onChangeText={(name) => set(i, { ...it, name })} />
              <Box value={it.address ?? ''} placeholder="Address (optional)" onChangeText={(address) => set(i, { ...it, address })} />
              <Hint>Tip: in Google Maps, long-press the place and copy the two numbers shown.</Hint>
            </>
          ) : it.kind === 'product' || it.kind === 'products' || it.kind === 'catalog' ? (
            <>
              <CatalogPanel catalogId={it.kind === 'catalog' ? '' : it.catalogId} multi={it.kind === 'products'} selected={it.kind === 'product' ? [it.productId] : it.kind === 'products' ? it.productIds.split(',').map((x) => x.trim()).filter(Boolean) : it.thumbnailId ? [it.thumbnailId] : []} onCatalog={(catalogId) => it.kind !== 'catalog' && set(i, { ...it, catalogId } as MessageItem)} onProducts={(ids) => set(i, it.kind === 'product' ? { ...it, productId: ids[0] ?? '' } : it.kind === 'products' ? { ...it, productIds: ids.join(', ') } : { ...it, thumbnailId: ids[0] ?? '' })} />
              {it.kind !== 'catalog' ? <Box value={it.catalogId} placeholder="Catalogue number (from WhatsApp Manager → Catalogue)" onChangeText={(catalogId) => set(i, { ...it, catalogId } as MessageItem)} /> : null}
              {it.kind === 'product' ? <Box value={it.productId} placeholder="Product code (called “Content ID” in your catalogue)" onChangeText={(productId) => set(i, { ...it, productId })} /> : null}
              {it.kind === 'products' ? <Box value={it.productIds} placeholder="Product ids, separated by commas" onChangeText={(productIds) => set(i, { ...it, productIds })} /> : null}
              {it.kind === 'products' ? <Box value={it.title ?? ''} placeholder="Heading shown on top, e.g. Our best sellers" maxLength={60} onChangeText={(title) => set(i, { ...it, title })} /> : null}
              {it.kind === 'catalog' ? <Box value={it.thumbnailId ?? ''} placeholder="Product id shown as the picture (optional)" onChangeText={(thumbnailId) => set(i, { ...it, thumbnailId })} /> : null}
              <TextWithFields value={it.text} placeholder="Message text" fields={fields} onChange={(text) => set(i, { ...it, text })} />
              <Hint>Needs a catalogue connected to this WhatsApp number in Meta Commerce Manager. The ids come from that catalogue. Customers see the products inside WhatsApp.</Hint>
            </>
          ) : it.kind === 'address_request' || it.kind === 'location_request' ? (
            <>
              <TextWithFields value={it.text} placeholder={it.kind === 'address_request' ? 'e.g. Please share your delivery address' : 'e.g. Please share your location'} fields={fields} onChange={(text) => set(i, { ...it, text })} />
              <Hint>{it.kind === 'address_request' ? 'Shows WhatsApp’s address form (Indian numbers). To save what they fill in, use a question with the answer type “Delivery address” instead.' : 'Shows a “Send location” button. To save the pin, use a question with the answer type “Location” instead.'}</Hint>
            </>
          ) : it.kind === 'contact' ? (
            <>
              <TextWithFields value={it.name} placeholder="Name on the card" fields={fields} onChange={(name) => set(i, { ...it, name })} />
              <Box value={it.phone} placeholder="Phone with country code, e.g. 919876543210" onChangeText={(phone) => set(i, { ...it, phone })} />
              <Box value={it.email ?? ''} placeholder="Email (optional)" onChangeText={(email) => set(i, { ...it, email })} />
            </>
          ) : it.kind === 'form' ? (
            <FormItemEditor item={it} fields={fields} onChange={(t) => set(i, t)} />
          ) : (
            <>
              <TextWithFields value={it.text} placeholder="Message text" fields={fields} onChange={(text) => set(i, { ...it, text })} />
              {it.kind === 'text' ? <Variants value={it.variants} onChange={(variants) => set(i, { ...it, variants })} /> : null}
            </>
          )}
          {it.kind === 'cta' ? (
            <>
              <Box value={it.title} placeholder="Button text (max 20)" maxLength={20} onChangeText={(title) => set(i, { ...it, title })} />
              <Box value={it.url} placeholder="https://… where it opens" onChangeText={(url) => set(i, { ...it, url })} />
            </>
          ) : null}
          {it.kind === 'text' || it.kind === 'list' || it.kind === 'cta' ? <HeaderFooter value={it} allowMedia={it.kind !== 'list'} fields={fields} onChange={(x) => set(i, { ...it, ...x } as MessageItem)} /> : null}
          {it.kind === 'list' ? <Box value={it.button ?? ''} placeholder="List button text, e.g. View options" maxLength={20} onChangeText={(button) => set(i, { ...it, button })} /> : null}
          {it.kind === 'text' || it.kind === 'list' ? (
            <ChoicesEditor
              label={it.kind === 'list' ? 'Options' : 'Buttons'}
              choices={it.kind === 'list' ? it.rows : it.buttons ?? []}
              max={10}
              hint={it.kind === 'text' ? 'Up to 3 show as buttons; 4 or more become a list.' : undefined}
              withDesc={it.kind === 'list'}
              onChange={(c) => set(i, it.kind === 'list' ? { ...it, rows: c } : { ...it, buttons: c })}
            />
          ) : null}
          {it.kind === 'text' || it.kind === 'list' ? <LanguageVersions value={it.langs} choices={it.kind === 'list' ? it.rows : it.buttons ?? []} titleMax={it.kind === 'list' || (it.buttons ?? []).length > 3 ? 24 : 20} onChange={(langs) => set(i, { ...it, langs } as MessageItem)} /> : null}
        </Section>
      ))}
      <View>
        <Text variant="caption" tone="muted" style={{ marginBottom: 6 }}>Add to this message</Text>
        <View style={styles.wrap}>
          <SmallBtn label="+ Text" onPress={() => add({ id: uid('i'), kind: 'text', text: '', buttons: [] })} />
          <SmallBtn label="+ Image" onPress={() => add({ id: uid('i'), kind: 'media', media: 'image', url: '' })} />
          <SmallBtn label="+ Video" onPress={() => add({ id: uid('i'), kind: 'media', media: 'video', url: '' })} />
          <SmallBtn label="+ File" onPress={() => add({ id: uid('i'), kind: 'media', media: 'document', url: '' })} />
          <SmallBtn label="+ Audio" onPress={() => add({ id: uid('i'), kind: 'media', media: 'audio', url: '' })} />
          <SmallBtn label="+ Template" onPress={() => add({ id: uid('i'), kind: 'template', name: '', language: 'en', params: [] })} />
          <SmallBtn label="+ Carousel" onPress={() => add({ id: uid('i'), kind: 'carousel', name: '', language: 'en', params: [], cards: [] })} />
          <SmallBtn label="+ Location" onPress={() => add({ id: uid('i'), kind: 'location', lat: '', lng: '' })} />
          <SmallBtn label="+ Contact" onPress={() => add({ id: uid('i'), kind: 'contact', name: '', phone: '' })} />
          <SmallBtn label="+ List" onPress={() => add({ id: uid('i'), kind: 'list', text: '', button: 'View options', rows: [{ id: uid('c'), title: '', next: null }] })} />
          <SmallBtn label="+ Link button" onPress={() => add({ id: uid('i'), kind: 'cta', text: '', title: '', url: '' })} />
          <SmallBtn label="+ Product" onPress={() => add({ id: uid('i'), kind: 'product', catalogId: '', productId: '', text: '' })} />
          <SmallBtn label="+ Products" onPress={() => add({ id: uid('i'), kind: 'products', catalogId: '', productIds: '', text: '' })} />
          <SmallBtn label="+ Catalogue" onPress={() => add({ id: uid('i'), kind: 'catalog', text: '' })} />
        </View>
      </View>
      {(step.items.some((it) => (it.kind === 'text' && (it.buttons ?? []).length) || it.kind === 'list')) ? <Hint>The bot waits for a tap. “Typed something else” lets you handle people who type instead.</Hint> : null}
    </>
  );
}

function ChoicesEditor({ label, choices, max, hint, withDesc, onChange }: { label: string; choices: Choice[]; max: number; hint?: string; withDesc?: boolean; onChange: (c: Choice[]) => void }) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <Text variant="caption" tone="muted">{label}</Text>
      {choices.map((c) => (
        <View key={c.id} style={{ gap: 4 }}>
          <Row>
            <Box style={{ flex: 1 }} value={c.title} placeholder="Title" maxLength={24} onChangeText={(title) => onChange(choices.map((x) => (x.id === c.id ? { ...x, title } : x)))} />
            <IconBtn onPress={() => onChange(choices.filter((x) => x.id !== c.id))}><Trash2 size={15} color={colors.danger} /></IconBtn>
          </Row>
          {withDesc ? <Box value={c.desc ?? ''} placeholder="Description (optional)" maxLength={72} onChangeText={(desc) => onChange(choices.map((x) => (x.id === c.id ? { ...x, desc } : x)))} /> : null}
        </View>
      ))}
      {choices.length < max ? <AddLink label={`Add ${label === 'Buttons' ? 'button' : label === 'Options' ? 'option' : 'choice'}`} onPress={() => onChange([...choices, { id: uid('c'), title: '', next: null }])} /> : null}
      {hint ? <Hint>{hint}</Hint> : null}
    </View>
  );
}

// ---------- question ----------
const KINDS: [QuestionKind, string][] = [['collect', 'AI collects details'], ['text', 'Text'], ['number', 'Number'], ['email', 'Email'], ['phone', 'Phone'], ['date', 'Date'], ['choice', 'Choice'], ['location', 'Location'], ['media', 'Photo / file'], ['regex', 'Code or ID'], ['address', 'Delivery address']];
const RETRY_BY: Partial<Record<QuestionKind, string>> = {
  text: "Sorry, I didn't get that. Please try again.",
  number: 'Please reply with a number only.',
  email: 'That doesn’t look like an email. Please try again.',
  phone: 'That doesn’t look like a phone number. Please send it with the country code, e.g. 919876543210.',
  date: 'Please send a valid date, e.g. 25/12/2026.',
  choice: 'Please tap one of the options.',
  location: 'Please share your location using the button.',
  media: 'Please send a photo or a file.',
  address: 'Please fill in the address form.',
};
const isDefaultRetry = (r?: string) => !r || Object.values(RETRY_BY).includes(r) || /^Please type your /.test(r);
function QuestionEditor({ step, fields, onChange }: { step: Extract<Step, { type: 'question' }>; fields: string[]; onChange: (s: Step) => void }) {
  return (
    <>
      <Section title="Question">
        <TextWithFields value={step.text} placeholder="What do you want to ask?" fields={fields} onChange={(text) => onChange({ ...step, text })} />
        {step.kind !== 'collect' && !step.dynamic ? <LanguageVersions value={step.langs} choices={step.kind === 'choice' ? step.choices ?? [] : []} titleMax={step.display === 'list' || (step.choices ?? []).length > 3 ? 24 : 20} onChange={(langs) => onChange({ ...step, langs })} /> : null}
      </Section>
      <Section title="Answer type">
        <Chips value={step.kind} options={KINDS} onChange={(kind) => onChange({ ...step, kind: kind as QuestionKind, ...(isDefaultRetry(step.retry) && RETRY_BY[kind as QuestionKind] ? { retry: RETRY_BY[kind as QuestionKind] } : {}), choices: kind === 'choice' ? step.choices?.length ? step.choices : [{ id: uid('c'), title: '', next: null }, { id: uid('c'), title: '', next: null }] : step.choices })} />
        {step.kind === 'collect' ? (
          <CollectEditor step={step} fields={fields} onChange={onChange} />
        ) : step.kind === 'choice' ? (
          <>
            <Chips value={step.dynamic ? 'dynamic' : step.display ?? 'buttons'} options={[['buttons', 'Buttons'], ['list', 'List'], ['dynamic', 'From a field']]} onChange={(d) => onChange(d === 'dynamic' ? { ...step, dynamic: { field: step.dynamic?.field ?? '' } } : { ...step, dynamic: null, display: d as 'buttons' | 'list' })} />
            {step.dynamic ? (
              <>
                <FieldInput value={step.dynamic.field} fields={fields.filter((f) => !['first_name', 'name', 'number'].includes(f))} placeholder="Field holding the options, e.g. slots" onChange={(field) => onChange({ ...step, dynamic: { ...step.dynamic!, field } })} />
                <Box value={step.dynamic.path ?? ''} placeholder="Inside the field (optional), e.g. data.items" onChangeText={(path) => onChange({ ...step, dynamic: { ...step.dynamic!, field: step.dynamic!.field, path } })} />
                <Hint>Use a list saved by another app or a sheet (one option per line, or separated by commas). Up to 10 options show as a list; the picked one is saved and the “Answered” path runs.</Hint>
              </>
            ) : <ChoicesEditor label="Choices" choices={step.choices ?? []} max={10} onChange={(choices) => onChange({ ...step, choices })} />}
          </>
        ) : step.kind === 'location' ? (
          <Hint>Shows a “Send location” button. The pin is saved as “lat,long” and the address to {'{{field_address}}'}.</Hint>
        ) : step.kind === 'address' ? (
          <>
            <Hint>{'Opens WhatsApp’s address form (works for Indian numbers). The full address is saved, and its parts as {{…_pincode}}, {{…_city}}, {{…_state}}, {{…_house}}, {{…_area}} and more.'}</Hint>
            <Chips value={step.prefill ? 'yes' : 'no'} options={[['yes', 'Fill in their name and phone'], ['no', 'Leave the form empty']]} onChange={(v) => onChange({ ...step, prefill: v === 'yes' ? { name: '{{name}}', phone_number: '{{phone}}' } : undefined })} />
          </>
        ) : step.kind === 'media' ? (
          <>
            <Chips value={step.media ?? 'any'} options={[['any', 'Any file'], ['image', 'Photo'], ['document', 'Document'], ['video', 'Video'], ['audio', 'Voice / audio']]} onChange={(m) => onChange({ ...step, media: m as 'any' })} />
            <Hint>The file they send is saved with the chat, and opens in the inbox.</Hint>
          </>
        ) : step.kind === 'regex' ? (
          <>
            <Text variant="caption" tone="muted">What should the answer look like?</Text>
            <Chips value={step.pattern ?? ''} options={[['^[0-9]{6}$', 'PIN code (6 digits)'], ['^[A-Z]{5}[0-9]{4}[A-Z]$', 'PAN number'], ['^[0-9]{12}$', '12 digits'], ['^.{10,}$', 'At least 10 letters']]} onChange={(pattern) => onChange({ ...step, pattern })} />
            <Hint>Only an answer of this shape is accepted; otherwise the “try again” message is sent.</Hint>
            <Advanced label="Advanced: write my own rule" startOpen={!!step.pattern && !['^[0-9]{6}$', '^[A-Z]{5}[0-9]{4}[A-Z]$', '^[0-9]{12}$', '^.{10,}$'].includes(step.pattern)}>
              <Box value={step.pattern ?? ''} placeholder="Your own rule" onChangeText={(pattern) => onChange({ ...step, pattern })} />
              <Hint>For technical users (a “regular expression”). Example: ^[0-9]{'{6}'}$ accepts exactly six digits.</Hint>
            </Advanced>
          </>
        ) : (
          <Hint>{step.kind === 'text' ? 'Any reply is accepted.' : `Only a valid ${step.kind} is accepted; otherwise the retry message is sent.`}</Hint>
        )}
        {step.kind !== 'location' ? <HeaderFooter value={step} allowMedia fields={fields} onChange={(x) => onChange({ ...step, ...x })} /> : null}
      </Section>
      {step.kind !== 'collect' ? <Section title="Save the answer to">
        <FieldInput value={step.saveTo ?? ''} fields={fields.filter((f) => !['first_name', 'name', 'number'].includes(f))} onChange={(saveTo) => onChange({ ...step, saveTo })} />
        <Text variant="caption" tone="muted">Also save it on the contact (optional)</Text>
        <CrmFieldPicker value={step.crmField ?? ''} onChange={(crmField) => onChange({ ...step, crmField })} />
      </Section> : null}
      <Section title="If the answer is wrong">
        {step.kind !== 'collect' ? <Box value={step.retry ?? ''} placeholder="Retry message" multiline onChangeText={(retry) => onChange({ ...step, retry })} /> : <Hint>If someone replies without giving any new detail this many times in a row, the “Wrong answer” path runs (or the chat ends).</Hint>}
        <Row>
          <Text variant="caption" tone="muted">Attempts before “Wrong answer” path</Text>
          <Chips value={String(step.attempts ?? (step.kind === 'collect' ? 4 : 2))} options={[['1', '1'], ['2', '2'], ['3', '3'], ['4', '4'], ['5', '5']]} onChange={(v) => onChange({ ...step, attempts: Number(v) })} />
        </Row>
      </Section>
      {step.kind !== 'choice' && step.kind !== 'collect' ? (
        <Section title="Several messages (optional)">
          <Chips value={step.multi ? 'on' : 'off'} options={[['off', 'One answer'], ['on', 'Several messages']]} onChange={(v) => onChange({ ...step, multi: v === 'on' ? { doneWord: 'done', max: 10 } : null })} />
          {step.multi ? (
            <>
              <Row>
                <Text variant="caption" tone="muted" style={{ flex: 1 }}>They finish by sending</Text>
                <Box value={step.multi.doneWord ?? 'done'} maxLength={20} style={{ width: 120 }} onChangeText={(doneWord) => onChange({ ...step, multi: { ...step.multi, doneWord } })} />
              </Row>
              <Row>
                <Text variant="caption" tone="muted" style={{ flex: 1 }}>Or after this many</Text>
                <Chips value={String(step.multi.max ?? 10)} options={[['3', '3'], ['5', '5'], ['10', '10'], ['20', '20']]} onChange={(v) => onChange({ ...step, multi: { ...step.multi, max: Number(v) } })} />
              </Row>
              <Hint>{`Good for “Send all your photos, then type ${(step.multi.doneWord || 'done').toUpperCase()}”. Everything they send is saved together${step.saveTo ? ` in {{${step.saveTo}}}, and the number of messages in {{${step.saveTo}_count}}` : ''}. Tell them the finishing word in the question.`}</Hint>
            </>
          ) : null}
        </Section>
      ) : null}
      <Section title="Reminder (optional)">
        <Chips value={step.remind ? String(step.remind.afterMin) : 'off'} options={[['off', 'No reminder'], ['30', 'After 30 min'], ['60', 'After 1 hour'], ['240', 'After 4 hours'], ['720', 'After 12 hours']]} onChange={(v) => onChange({ ...step, remind: v === 'off' ? null : { afterMin: Number(v), text: step.remind?.text || 'Just checking in {{first_name}} 🙂 Could you reply to the question above?' } })} />
        {step.remind ? <Box value={step.remind.text} multiline placeholder="Reminder message" onChangeText={(text) => onChange({ ...step, remind: { ...step.remind!, text } })} /> : null}
        <Hint>Sent once if they haven’t answered yet, only within 24 hours of their last message. The question keeps waiting afterwards.</Hint>
      </Section>
      <Section title="If no reply">
        <Chips value={String(step.expiry ?? 1440)} options={[['15', '15 min'], ['60', '1 hour'], ['360', '6 hours'], ['1440', '24 hours']]} onChange={(v) => onChange({ ...step, expiry: Number(v) })} />
        <Hint>After this time the “No reply in time” path runs (if connected).{step.remind && step.remind.afterMin >= (step.expiry ?? 1440) ? ' The reminder time is after this, so it will never be sent: pick a shorter reminder.' : ''}</Hint>
      </Section>
      {step.kind !== 'choice' ? (
        <Section title="Skip button (optional)">
          <Box value={step.skip ?? ''} placeholder="e.g. Skip" maxLength={20} onChangeText={(skip) => onChange({ ...step, skip })} />
        </Section>
      ) : null}
    </>
  );
}

// ---------- condition ----------
const BASE_FIELDS: [string, string][] = [['business_hours', 'Business hours'], ['contact.name', 'Name'], ['contact.number', 'Number'], ['last_message', 'Their last message'], ['time.hour', 'Hour (IST)'], ['time.weekday', 'Weekday'], ['time.date', 'Today’s date']];
const NO_VALUE: Cond['op'][] = ['is_set', 'is_not_set', 'is_open', 'is_closed'];
const DAY_LABELS: [keyof BizHours, string][] = [['mon', 'Mon'], ['tue', 'Tue'], ['wed', 'Wed'], ['thu', 'Thu'], ['fri', 'Fri'], ['sat', 'Sat'], ['sun', 'Sun']];
/** Opening hours for each day, India time. Each day: "09:00-18:00", two shifts "10:00-14:00, 15:00-19:00", or closed. */
function HoursEditor({ hours, onChange }: { hours: BizHours; onChange: (h: BizHours) => void }) {
  const { colors } = useTheme();
  const choice = <HoursChoice shared={hours.shared} onChange={(shared) => onChange({ ...hours, shared })} />;
  if (hours.shared) return <View style={{ gap: 6 }}>{choice}<SharedHours /></View>;
  return (
    <View style={{ gap: 6 }}>
      {choice}
      {DAY_LABELS.map(([d, l]) => {
        const v = String(hours[d] ?? 'closed');
        const closed = v === 'closed' || !v;
        return (
          <Row key={d}>
            <Text variant="caption" style={{ width: 36 }}>{l}</Text>
            <Pill on={!closed} label={closed ? 'Closed' : 'Open'} onPress={() => onChange({ ...hours, [d]: closed ? '10:00-19:00' : 'closed' })} />
            {!closed ? <Box value={v} placeholder="10:00-19:00" style={{ flex: 1 }} onChangeText={(t) => onChange({ ...hours, [d]: t })} /> : null}
          </Row>
        );
      })}
      <Box value={(hours.holidays ?? []).join(', ')} placeholder="Holidays (closed all day), e.g. 2026-12-25, 2027-01-26" onChangeText={(t) => onChange({ ...hours, holidays: t.split(/[,\s]+/).map((x) => x.trim()).filter(Boolean) })} />
      <Text variant="micro" tone="muted" style={{ color: colors.textMuted }}>India time. For a lunch break write two shifts: 10:00-14:00, 15:00-19:00</Text>
    </View>
  );
}
const condPlaceholder = (c: Cond) =>
  c.op === 'between' ? (c.field === 'time.hour' ? 'Hours, e.g. 10, 18 (10 am to 6:59 pm)' : 'e.g. 9-18')
  : c.op === 'in_list' ? 'Comma separated, e.g. Pune, Mumbai, Nashik'
  : c.op === 'within_days' || c.op === 'ago_days' ? 'Number of days, e.g. 3'
  : DATE_OPS.includes(c.op) ? 'Date, e.g. 2026-12-25 or {{today}}'
  : c.field === 'time.hour' ? 'Hour 0–23, e.g. 18 for 6 pm' : 'Value';
const COMMON_OPS: Cond['op'][] = ['is', 'is_not', 'contains', 'is_set', 'is_not_set'];
function ConditionEditor({ step, fields, onChange }: { step: Extract<Step, { type: 'condition' }>; fields: string[]; onChange: (s: Step) => void }) {
  // Five everyday checks first; the rest behind “More checks” (a chosen one always stays visible).
  const [allOps, setAllOps] = useState(false);
  const { colors } = useTheme();
  const setG = (gid: string, f: (g: (typeof step.groups)[number]) => (typeof step.groups)[number]) => onChange({ ...step, groups: step.groups.map((g) => (g.id === gid ? f(g) : g)) });
  const PRESETS: [string, Cond[], 'all' | 'any'][] = [
    ['We are open (your business hours)', [{ field: 'business_hours', op: 'is_open', hours: { ...DEFAULT_HOURS } }], 'all'],
    ['We are closed', [{ field: 'business_hours', op: 'is_closed', hours: { ...DEFAULT_HOURS } }], 'all'],
    ['Weekend', [{ field: 'time.weekday', op: 'is', value: 'sat' }, { field: 'time.weekday', op: 'is', value: 'sun' }], 'any'],
    ['Morning (before 12 noon)', [{ field: 'time.hour', op: 'lt', value: '12' }], 'all'],
    ['We know their name', [{ field: 'contact.name', op: 'is_set' }], 'all'],
  ];
  const addPreset = (conds: Cond[], match: 'all' | 'any', label: string) => {
    const blank = step.groups.length === 1 && step.groups[0].conds.every((c) => !c.field || c.field === 'var:');
    const g = { id: uid('g'), match, conds, next: blank ? step.groups[0].next ?? null : null };
    onChange({ ...step, name: blank && (!step.name || /^Condition \d+$/.test(step.name)) ? label.replace(/ \(.*\)$/, '') + '?' : step.name, groups: blank ? [g] : [...step.groups, g] });
  };
  return (
    <>
      <Section title="Quick rules">
        <View style={styles.wrap}>
          {PRESETS.map(([label, conds, match]) => <Pill key={label} label={label} onPress={() => addPreset(conds, match, label)} />)}
        </View>
        <Hint>Tap one to add it as a rule. Times are India time.</Hint>
      </Section>
      {step.groups.map((g, gi) => (
        <Section key={g.id} title={`Rule ${gi + 1}`} right={step.groups.length > 1 ? <IconBtn onPress={() => onChange({ ...step, groups: step.groups.filter((x) => x.id !== g.id) })}><Trash2 size={15} color={colors.danger} /></IconBtn> : undefined}>
          {g.conds.length > 1 ? <Chips value={g.match} options={[['all', 'All must match'], ['any', 'Any can match']]} onChange={(m) => setG(g.id, (x) => ({ ...x, match: m as 'all' | 'any' }))} /> : null}
          {g.conds.map((c, ci) => {
            const setC = (p: Partial<Cond>) => setG(g.id, (x) => ({ ...x, conds: x.conds.map((y, k) => (k === ci ? { ...y, ...p } : y)) }));
            return (
              <View key={ci} style={[styles.cond, { borderColor: colors.border }]}>
                <Text variant="micro" tone="muted">If</Text>
                <View style={styles.wrap}>
                  {[...BASE_FIELDS, ...fields.map((f) => [`var:${f}`, f] as [string, string])].map(([v, l]) => (
                    <Pill key={v} on={c.field === v} label={l} onPress={() => setC(v === 'business_hours' ? { field: v, op: 'is_open', value: undefined, hours: c.hours ?? { ...DEFAULT_HOURS } } : { field: v, op: c.op === 'is_open' || c.op === 'is_closed' ? 'is' : c.op })} />
                  ))}
                </View>
                <FieldInput value={c.field.startsWith('var:') ? c.field.slice(4) : ''} placeholder="…or type a field name" fields={[]} onChange={(f) => setC({ field: `var:${f}` })} />
                {c.field === 'business_hours' ? (
                  <>
                    <Chips value={c.op === 'is_closed' ? 'is_closed' : 'is_open'} options={[['is_open', 'We are open now'], ['is_closed', 'We are closed now']]} onChange={(op) => setC({ op: op as Cond['op'] })} />
                    <HoursEditor hours={c.hours ?? DEFAULT_HOURS} onChange={(hours) => setC({ hours })} />
                  </>
                ) : (
                  <View style={styles.wrap}>
                    {OPS.filter((o) => (DATE_OPS.includes(o) ? c.field.startsWith('var:') || c.field === 'time.date' : true)).filter((o) => allOps || COMMON_OPS.includes(o) || c.op === o).map((o) => <Pill key={o} on={c.op === o} label={opLabel(o)} onPress={() => setC({ op: o })} />)}
                    <Pill label={allOps ? 'Fewer checks' : 'More checks…'} onPress={() => setAllOps((x) => !x)} />
                  </View>
                )}
                {c.field === 'business_hours' || NO_VALUE.includes(c.op) ? null : c.field === 'time.weekday' ? (
                  <View style={styles.wrap}>
                    {[['mon', 'Mon'], ['tue', 'Tue'], ['wed', 'Wed'], ['thu', 'Thu'], ['fri', 'Fri'], ['sat', 'Sat'], ['sun', 'Sun']].map(([v, l]) => <Pill key={v} on={c.value === v} label={l} onPress={() => setC({ value: v })} />)}
                  </View>
                ) : <Box value={c.value ?? ''} placeholder={condPlaceholder(c)} onChangeText={(value) => setC({ value })} />}
                <Row>
                  <Text variant="micro" tone="muted" style={{ flex: 1 }}>{describeGroup([c], 'all')}</Text>
                  {g.conds.length > 1 ? <IconBtn onPress={() => setG(g.id, (x) => ({ ...x, conds: x.conds.filter((_, k) => k !== ci) }))}><Trash2 size={14} color={colors.danger} /></IconBtn> : null}
                </Row>
              </View>
            );
          })}
          <AddLink label="Add condition" onPress={() => setG(g.id, (x) => ({ ...x, conds: [...x.conds, { field: 'var:', op: 'is', value: '' }] }))} />
        </Section>
      ))}
      <AddLink label="Add another rule (another path)" onPress={() => onChange({ ...step, groups: [...step.groups, { id: uid('g'), match: 'all', conds: [{ field: 'var:', op: 'is', value: '' }], next: null }] })} />
      <Hint>Rules are checked in order. When none match, the “Otherwise” path runs.</Hint>
    </>
  );
}

// ---------- action ----------
const ACTIONS: [ActionItem['kind'], string][] = [
  ['set_field', 'Remember for this chat'], ['clear_field', 'Clear a field'], ['tag', 'Add or remove tags'], ['crm_field', 'Save to contact'], ['crm_form', 'Save answers as a form'],
  ['assign', 'Assign to teammate'], ['close', 'Close the chat'], ['board', 'Move on the board'], ['notify', 'Alert the team'], ['wa_send', 'Send WhatsApp to another number'], ['calendly_link', 'Send a Calendly booking link'], ['optout', 'Opt the contact out'],
  ['human', 'Talk to a human'], ['webhook', 'Send to another app'], ['sheets', 'Google Sheet'], ['format', 'Format text / date'], ['typing', 'Typing…'], ['meta_event', 'Tell Meta (ads)'], ['ai_reply', 'AI reply'],
  ['rzp_link', 'Razorpay: payment link'], ['rzp_order', 'Razorpay: create order'], ['rzp_refund', 'Razorpay: refund'], ['rzp_payment', 'Razorpay: get payment'],
  ['ai_intent', 'AI: what do they want?'], ['ai_language', 'AI: their language'], ['ai_extract', 'AI: fill details from message'], ['stay', 'Stay in this bot'],
  ['start_bot', 'Start another bot'], ['math', 'Number maths'],
  ['email', 'Send an email'], ['ticket', 'Ticket number'], ['agent', 'Hand over to an AI agent'],
  ['list_take', 'Give the next item (coupon, slot…)'], ['list_find', 'Look up in a list'], ['list_add', 'Add a row to a list'],
];
/** The "add an action" buttons, grouped by what they are about. */
const ACTION_SETS: [string, ActionItem['kind'][]][] = [
  ['Contact and CRM', ['tag', 'crm_field', 'crm_form', 'set_field', 'clear_field', 'assign', 'close', 'human', 'optout']],
  ['Team and other apps', ['wa_send', 'notify', 'email', 'sheets', 'webhook', 'meta_event']],
  ['Bookings', ['calendly_link']],
  ['Timing, text and numbers', ['typing', 'stay', 'format', 'math', 'ticket', 'start_bot']],
  ['Your lists', ['list_take', 'list_find', 'list_add']],
  ['AI', ['agent', 'ai_reply', 'ai_intent', 'ai_language', 'ai_extract']],
  ['Payments', ['rzp_link', 'rzp_order', 'rzp_payment', 'rzp_refund']],
];
export const newActionItem = (k: ActionItem['kind']): ActionItem => {
  const id = uid('a');
  switch (k) {
    case 'set_field': return { id, kind: k, key: '', value: '' };
    case 'clear_field': return { id, kind: k, key: '' };
    case 'human': return { id, kind: k, hours: 12 };
    case 'tag': return { id, kind: k, op: 'add', tags: [] };
    case 'crm_field': return { id, kind: k, key: '', value: '' };
    case 'crm_form': return { id, kind: k, formName: '', fields: [{ label: '', value: '' }] };
    case 'assign': return { id, kind: k, member: '' };
    case 'close': return { id, kind: k };
    case 'board': return { id, kind: k, field: '', column: '' };
    case 'notify': return { id, kind: k, to: [], text: 'New lead: {{name}} (+{{number}})' };
    case 'wa_send': return { id, kind: k, toMode: 'number', to: '', template: null, maxPerHour: 20 };
    case 'calendly_link': return { id, kind: k, waitHours: 24, text: 'Please pick a time that suits you here: {{calendly_link}}', notBookedNext: null };
    case 'optout': return { id, kind: k };
    case 'sheets': return { id, kind: k, url: '', op: 'append', columns: [{ col: 'Name', value: '{{name}}' }, { col: 'Phone', value: '{{number}}' }, { col: 'Time', value: '{{now}}' }] };
    case 'format': return { id, kind: k, input: '', op: 'title', saveTo: '' };
    case 'typing': return { id, kind: k, seconds: 2 };
    case 'meta_event': return { id, kind: k, event: 'LeadSubmitted' };
    case 'ai_reply': return { id, kind: k, prompt: '' };
    case 'ai_intent': return { id, kind: k, intents: [], saveTo: 'intent' };
    case 'ai_language': return { id, kind: k, saveTo: 'language' };
    case 'ai_extract': return { id, kind: k, fields: [] };
    case 'stay': return { id, kind: k, minutes: 30 };
    case 'rzp_link': return { id, kind: k, amount: '', description: 'Payment' };
    case 'rzp_order': return { id, kind: k, amount: '' };
    case 'rzp_refund': return { id, kind: k, paymentId: '{{ref}}' };
    case 'rzp_payment': return { id, kind: k, paymentId: '{{ref}}' };
    case 'start_bot': return { id, kind: k, bot: '' };
    case 'math': return { id, kind: k, key: '', op: 'add', value: '1' };
    case 'email': return { id, kind: k, to: '', subject: 'New lead: {{name}}', body: 'Name: {{name}}\nPhone: +{{number}}', html: true };
    case 'agent': return { id, kind: k, agentId: '' };
    case 'ticket': return { id, kind: k, prefix: 'T-', pad: 4, start: 1, counter: 'ticket', saveTo: 'ticket' };
    case 'list_take': return { id, kind: k, list: '', oncePerContact: true };
    case 'list_find': return { id, kind: k, list: '', col: '', value: '' };
    case 'list_add': return { id, kind: k, list: '', values: {} };
    default: return { id, kind: 'webhook', url: '', method: 'POST' };
  }
};
function ActionEditor({ step, flow, botId, fields, onChange }: { step: Extract<Step, { type: 'action' }>; flow: Flow; botId: string; fields: string[]; onChange: (s: Step) => void }) {
  const { colors } = useTheme();
  const set = (id: string, a: ActionItem) => onChange({ ...step, items: step.items.map((x) => (x.id === id ? a : x)) });
  const own = fields.filter((f) => !['first_name', 'name', 'number'].includes(f));
  // With several actions, only one is open at a time so the panel stays short; a new one opens by itself.
  const [open, setOpen] = useState<string | null>(() => step.items.find((a) => a.id === wantedAction())?.id ?? step.items.find((a) => (a.kind === 'wa_send' && !a.useText && !a.template?.name) || (a.kind === 'calendly_link' && !a.eventType))?.id ?? step.items.at(-1)?.id ?? null);
  useEffect(() => onActionFocus((aid) => { if (step.items.some((a) => a.id === aid)) setOpen(aid); }), [step.items]);
  const add = (k: ActionItem['kind']) => { const it = newActionItem(k); onChange({ ...step, items: [...step.items, it] }); setOpen(it.id); };
  const many = step.items.length > 1;
  return (
    <>
      {many ? <Hint>{step.items.length} actions run one after another, top to bottom. Tap one to change it.</Hint> : null}
      {step.items.map((a, idx) => (
        <Section
          key={a.id}
          title={`${many ? `${idx + 1}. ` : ''}${ACTIONS.find((x) => x[0] === a.kind)?.[1] ?? a.kind}`}
          subtitle={many && open !== a.id ? actionSummary(a) : undefined}
          collapsed={many && open !== a.id}
          onToggle={many ? () => setOpen((o) => (o === a.id ? null : a.id)) : undefined}
          right={<IconBtn label="Remove this action" onPress={() => onChange({ ...step, items: step.items.filter((x) => x.id !== a.id) })}><Trash2 size={15} color={colors.danger} /></IconBtn>}
        >
          {a.kind === 'set_field' ? (
            <>
              <FieldInput value={a.key} fields={own} onChange={(key) => set(a.id, { ...a, key })} />
              <TextWithFields value={a.value} placeholder="Value (can use {{fields}})" fields={fields} onChange={(value) => set(a.id, { ...a, value })} />
            </>
          ) : null}
          {a.kind === 'clear_field' ? <><FieldInput value={a.key} fields={own} placeholder="Field to empty, e.g. coupon" onChange={(key) => set(a.id, { ...a, key })} /><Hint>Empties a saved answer so the bot can ask again or hand out something new.</Hint></> : null}
          {a.kind === 'human' ? (
            <>
              <Hint>The bot stops and stays quiet for this contact, so your team can reply in the inbox.</Hint>
              <Chips value={String(a.hours ?? 12)} options={[['1', '1 hour'], ['12', '12 hours'], ['24', '24 hours'], ['72', '3 days']]} onChange={(v) => set(a.id, { ...a, hours: Number(v) })} />
              <Text variant="caption" tone="muted">If nobody from the team replies…</Text>
              <Chips value={a.timeoutMin ? String(a.timeoutMin) : 'off'} options={[['off', 'Just wait'], ['15', 'in 15 min'], ['30', 'in 30 min'], ['60', 'in 1 hour'], ['240', 'in 4 hours']]} onChange={(v) => set(a.id, { ...a, timeoutMin: v === 'off' ? undefined : Number(v), timeoutNext: v === 'off' ? null : a.timeoutNext ?? null })} />
              {a.timeoutMin ? (
                <>
                  <Text variant="caption" tone="muted">…the bot continues at</Text>
                  <View style={styles.wrap}>
                    {Object.values(flow.steps).filter((x) => x.id !== step.id).map((x) => <Pill key={x.id} on={a.timeoutNext === x.id} label={stepPickLabel(x)} onPress={() => set(a.id, { ...a, timeoutNext: x.id })} />)}
                  </View>
                  <Hint>{a.timeoutNext ? 'For example a “Sorry for the wait” message and an alert to your team.' : 'Pick the step to run (add it first, e.g. a “Sorry for the wait” message), or nothing happens.'} Your team counts as having replied when they send this person any message.</Hint>
                </>
              ) : null}
            </>
          ) : null}
          {a.kind === 'rzp_link' || a.kind === 'rzp_order' ? (
            <>
              <ConnectNotice app="razorpay" text="Paste your Razorpay Key Id and Secret once so bots can create links and orders." />
              <TextWithFields value={a.amount} placeholder="Amount in ₹, e.g. 499 or {{amount}}" fields={fields} onChange={(amount) => set(a.id, { ...a, amount })} />
              {a.kind === 'rzp_link' ? (
                <>
                  <TextWithFields value={a.description ?? ''} placeholder="What the payment is for" fields={fields} onChange={(description) => set(a.id, { ...a, description })} />
                  <Chips value={String(a.expiryMin ?? 1440)} options={[['60', '1 hour'], ['1440', '1 day'], ['10080', '7 days'], ['43200', '30 days']]} onChange={(v) => set(a.id, { ...a, expiryMin: Number(v) })} />
                </>
              ) : null}
              <Hint>{a.kind === 'rzp_link' ? 'The link is saved as {{payment_link}}; put it in your next message. It expires after the time you pick. To carry on once they pay, connect “When paid” on the card (set up Bookings → Payments once).' : 'The order id is saved as {{order_id}}.'}</Hint>
            </>
          ) : null}
          {a.kind === 'rzp_refund' || a.kind === 'rzp_payment' ? (
            <>
              <ConnectNotice app="razorpay" text="Paste your Razorpay Key Id and Secret once so bots can look up and refund payments." />
              <TextWithFields value={a.paymentId ?? ''} placeholder="Which payment (use Insert data → Payment id)" fields={fields} onChange={(paymentId) => set(a.id, { ...a, paymentId })} />
              {a.kind === 'rzp_refund' ? <TextWithFields value={a.amount ?? ''} placeholder="Amount in ₹ (leave empty to refund everything)" fields={fields} onChange={(amount) => set(a.id, { ...a, amount })} /> : null}
              <Hint>{a.kind === 'rzp_refund' ? 'A refund moves real money back. Keep this behind a condition or an agent approval.' : 'Saves {{pay_status}}, {{pay_amount}}, {{pay_method}} and {{pay_email}}.'}</Hint>
            </>
          ) : null}
          {a.kind === 'wa_send' ? <WaSendEditor a={a} fields={fields} own={own} onChange={(x) => set(a.id, x)} /> : null}
          {a.kind === 'calendly_link' ? <CalendlyStepEditor a={a} flow={flow} stepId={step.id} fields={fields} onChange={(x) => set(a.id, x)} /> : null}
          <CrmActionEditor a={a} fields={fields} onChange={(x) => set(a.id, x)} />
          <DataActionEditor a={a} fields={fields} own={own} onChange={(x) => set(a.id, x)} />
          <FlowActionEditor a={a} flow={flow} botId={botId} stepId={step.id} fields={fields} own={own} onChange={(x) => set(a.id, x)} />
        </Section>
      ))}
      <Section title={step.items.length ? 'Add another action' : 'Add an action'}>
        {ACTION_SETS.map(([title, kinds]) => (
          <View key={title} style={{ gap: 6 }}>
            <Text variant="micro" weight="600" tone="muted">{title}</Text>
            <View style={styles.wrap}>
              {kinds.map((k) => (
                <SmallBtn key={k} label={`+ ${ACTIONS.find((x) => x[0] === k)?.[1] ?? k}`} onPress={() => add(k)} />
              ))}
            </View>
          </View>
        ))}
      </Section>
    </>
  );
}

/** Steps that change the flow itself: start another bot, number maths. */
function FlowActionEditor({ a, botId, fields, own, onChange }: { a: ActionItem; flow: Flow; botId: string; stepId: string; fields: string[]; own: string[]; onChange: (a: ActionItem) => void }) {
  const { channelId } = useWhatsAppConfig();
  const bots = useQuery({ queryKey: botKeys.list(channelId), queryFn: () => listBots(channelId!), enabled: a.kind === 'start_bot' && !!channelId, staleTime: 60000 });
  if (a.kind === 'start_bot') {
    const others = (bots.data?.rows ?? []).filter((b) => b.id !== botId);
    const picked = others.find((b) => b.id === a.bot);
    return (
      <>
        <View style={styles.wrap}>
          {others.map((b) => <Pill key={b.id} on={a.bot === b.id} label={`${b.name}${b.enabled ? '' : ' (Off)'}`} onPress={() => onChange({ ...a, bot: b.id, botName: b.name })} />)}
          {bots.isLoading ? <Hint>Loading your bots…</Hint> : !others.length ? <Hint>You have no other bot on this number yet.</Hint> : null}
        </View>
        <Hint>{picked && !picked.enabled ? 'That bot is Off, so nothing will happen until you switch it to Test or Live. ' : ''}This bot ends here and the chosen bot starts from its first step. Good for keeping one bot per topic (menu, payments, support). Bots passing a person back and forth too quickly are stopped.</Hint>
      </>
    );
  }
  if (a.kind === 'math') {
    return (
      <>
        <FieldInput value={a.key} fields={own} placeholder="Field to change, e.g. points" onChange={(key) => onChange({ ...a, key })} />
        <Chips value={a.op} options={[['add', 'Add'], ['subtract', 'Subtract'], ['multiply', 'Multiply by'], ['divide', 'Divide by'], ['set', 'Set to']]} onChange={(op) => onChange({ ...a, op: op as typeof a.op })} />
        <TextWithFields value={a.value} placeholder="Number, e.g. 10 or {{order_total}}" fields={fields} onChange={(value) => onChange({ ...a, value })} />
        <Hint>{`Example: Add 10 to {{points}} each time they buy. An empty field counts as 0; the result keeps 2 decimals.`}</Hint>
      </>
    );
  }
  if (a.kind === 'email') {
    return (
      <>
        <EmailReady />
        <TextWithFields value={a.to} placeholder="To: team@yourshop.com, {{email}}" fields={fields} onChange={(to) => onChange({ ...a, to })} />
        <TextWithFields value={a.subject} placeholder="Subject" fields={fields} onChange={(subject) => onChange({ ...a, subject })} />
        <TextWithFields value={a.body} placeholder="Message" fields={fields} onChange={(body) => onChange({ ...a, body })} />
        <Chips value={a.html === false ? 'plain' : 'nice'} options={[['nice', 'Neat (bold and line breaks)'], ['plain', 'Plain text']]} onChange={(v) => onChange({ ...a, html: v === 'nice' })} />
        <Hint>Up to 10 addresses, separated by commas. Write **word** for bold. Up to 500 bot emails a day per number.</Hint>
      </>
    );
  }
  if (a.kind === 'agent') return <AgentPicker a={a} onChange={onChange} />;
  if (a.kind === 'ticket') {
    const sample = `${a.prefix ?? ''}${String(a.start ?? 1).padStart(a.pad ?? 0, '0')}`;
    return (
      <>
        <Row>
          <Box value={a.prefix ?? ''} placeholder="Starts with, e.g. NG-" style={{ flex: 1 }} onChangeText={(prefix) => onChange({ ...a, prefix })} />
          <Box value={String(a.start ?? 1)} keyboard="numeric" placeholder="First number" style={{ width: 110 }} onChangeText={(v) => onChange({ ...a, start: parseInt(v, 10) || 1 })} />
        </Row>
        <Chips value={String(a.pad ?? 4)} options={[['0', '1, 2, 3'], ['3', '001'], ['4', '0001'], ['6', '000001']]} onChange={(v) => onChange({ ...a, pad: Number(v) })} />
        <FieldInput value={a.saveTo ?? 'ticket'} fields={[]} placeholder="Save as, e.g. ticket" onChange={(saveTo) => onChange({ ...a, saveTo })} />
        <Hint>{`Each time this runs the number goes up by one: ${sample}, then the next. Use it as {{${a.saveTo || 'ticket'}}} in messages and sheets.`}</Hint>
      </>
    );
  }
  if (a.kind === 'list_take' || a.kind === 'list_find' || a.kind === 'list_add') return <ListActionEditor a={a} fields={fields} onChange={onChange} />;
  return null;
}

/** Turn on once the AI agents page (src/app/(app)/agents) is in the app. */
const AGENTS_PAGE = true;
function AgentPicker({ a, onChange }: { a: Extract<ActionItem, { kind: 'agent' }>; onChange: (a: ActionItem) => void }) {
  const { channelId } = useWhatsAppConfig();
  const q = useQuery({ queryKey: agentKeys.list(channelId), queryFn: () => listAgents(channelId!), enabled: !!channelId, staleTime: 30000 });
  const agents = q.data?.agents ?? [];
  const picked = agents.find((x) => x.id === a.agentId);
  return (
    <>
      <Text variant="caption" weight="700">Which AI agent should take over here?</Text>
      <View style={styles.wrap}>
        {agents.map((g) => <Pill key={g.id} on={a.agentId === g.id} label={`${g.name}${g.mode === 'off' ? ' (Off)' : ''}`} onPress={() => onChange({ ...a, agentId: g.id, agentName: g.name })} />)}
        {q.isLoading ? <Hint>Loading your AI agents…</Hint> : null}
        {AGENTS_PAGE ? <Pill label={agents.length ? '+ Make or edit agents' : '+ Make an AI agent'} onPress={() => router.push('/(app)/agents' as never)} /> : null}
      </View>
      {!q.isLoading && !agents.length ? <Hint>{`You have no AI agent on this number yet. An agent chats on its own using your business knowledge, then hands back.${AGENTS_PAGE ? '' : ' The page to make agents is coming soon.'}`}</Hint> : null}
      {q.data && !q.data.aiReady ? <ConnectNotice app="ai" text="AI agents need your AI key. Connect it once." /> : null}
      {picked && picked.mode === 'off' ? <Hint>That agent is Off, so it won’t answer until you switch it on.</Hint> : null}
      <Text variant="caption" tone="muted">What should the agent do here? (optional)</Text>
      <Box value={a.task ?? ''} multiline placeholder="e.g. Answer their questions about our courses and help them pick one" onChangeText={(task) => onChange({ ...a, task: task || undefined })} />
      <Text variant="caption" tone="muted">Hand back to this bot when… (optional)</Text>
      <Box value={a.backWhen ?? ''} placeholder="e.g. they have picked a course, or ask for the menu" onChangeText={(backWhen) => onChange({ ...a, backWhen: backWhen || undefined })} />
      <Hint>The agent takes over the chat here. When its job is done it hands the chat back on its own, and the bot carries on from the next step. If nothing comes next, the bot ends. If the customer asks for a person, the agent hands over to your team instead. Keep this as the last action of the step.</Hint>
    </>
  );
}

/** Tells whether email is set up for this number, with a link to set it up. */
function EmailReady() {
  const { channelId } = useWhatsAppConfig();
  const q = useQuery({ queryKey: ['botmail', channelId], queryFn: () => getBotMail(channelId!), enabled: !!channelId, staleTime: 60000 });
  if (!q.data) return null;
  return q.data.ready
    ? <Hint>{`Sent from ${q.data.fromName ? `${q.data.fromName} ` : ''}<${q.data.fromEmail || q.data.user}>.`}</Hint>
    : <Pill label="Email isn’t set up yet: set it up" onPress={() => router.push('/(app)/bots/email' as never)} />;
}

function ListActionEditor({ a, fields, onChange }: { a: Extract<ActionItem, { kind: 'list_take' | 'list_find' | 'list_add' }>; fields: string[]; onChange: (a: ActionItem) => void }) {
  const { channelId } = useWhatsAppConfig();
  const lists = useQuery({ queryKey: listKeys.all(channelId), queryFn: () => listLists(channelId!), enabled: !!channelId, staleTime: 30000 });
  const picked = lists.data?.find((l) => l.name === a.list);
  const cols = picked?.cols ?? a.cols ?? [];
  const pick = (name: string) => { const l = lists.data?.find((x) => x.name === name); onChange({ ...a, list: name, cols: l?.cols ?? [] } as ActionItem); };
  const pre = a.kind !== 'list_add' && a.saveTo ? `${a.saveTo}_` : '';
  return (
    <>
      <Text variant="caption" tone="muted">Which list</Text>
      <View style={styles.wrap}>
        {(lists.data ?? []).map((l) => <Pill key={l.name} on={a.list === l.name} label={`${l.name} · ${l.unused}/${l.count} left`} onPress={() => pick(l.name)} />)}
        {lists.isLoading ? <Hint>Loading your lists…</Hint> : null}
        <Pill label="+ Make or edit lists" onPress={() => router.push('/(app)/bots/lists' as never)} />
      </View>
      {!lists.isLoading && !(lists.data ?? []).length ? <Hint>You have no lists yet. A list is a small table you keep here, like coupon codes or appointment slots.</Hint> : null}
      {a.kind === 'list_take' ? (
        <>
          <Chips value={a.col ? 'where' : 'any'} options={[['any', 'Next unused row'], ['where', 'Next unused row where…']]} onChange={(m) => onChange({ ...a, col: m === 'any' ? undefined : cols[0] ?? '', value: m === 'any' ? undefined : a.value ?? '' })} />
          {a.col !== undefined ? (
            <>
              <View style={styles.wrap}>{cols.map((c) => <Pill key={c} on={a.col === c} label={c} onPress={() => onChange({ ...a, col: c })} />)}</View>
              <TextWithFields value={a.value ?? ''} placeholder="equals, e.g. Pune or {{city}}" fields={fields} onChange={(value) => onChange({ ...a, value })} />
            </>
          ) : null}
          <Chips value={a.oncePerContact ? 'once' : 'many'} options={[['once', 'One per customer'], ['many', 'A new one every time']]} onChange={(v) => onChange({ ...a, oncePerContact: v === 'once' })} />
          <Hint>The row is marked as used by this customer so nobody else gets it. When the list runs out, the step takes its “If it failed” path.</Hint>
        </>
      ) : null}
      {a.kind === 'list_find' ? (
        <>
          <Text variant="caption" tone="muted">Find the row where</Text>
          <View style={styles.wrap}>{cols.map((c) => <Pill key={c} on={a.col === c} label={c} onPress={() => onChange({ ...a, col: c })} />)}</View>
          <TextWithFields value={a.value} placeholder="equals, e.g. {{pin_code}}" fields={fields} onChange={(value) => onChange({ ...a, value })} />
        </>
      ) : null}
      {a.kind !== 'list_add' ? (
        <>
          <FieldInput value={a.saveTo ?? ''} fields={[]} placeholder="Name to save under (optional), e.g. coupon" onChange={(saveTo) => onChange({ ...a, saveTo })} />
          {cols.length ? <Hint>{`Saved for the next steps: ${cols.map((c) => `{{${pre}${c}}}`).join(', ')}${a.kind === 'list_find' ? `, and {{${pre || ''}found}} = yes or no` : ''}`}</Hint> : null}
        </>
      ) : (
        <>
          {cols.map((c) => (
            <Row key={c}>
              <Text variant="caption" style={{ width: 90 }}>{c}</Text>
              <View style={{ flex: 1 }}><TextWithFields value={a.values[c] ?? ''} placeholder={`e.g. {{${c}}}`} fields={fields} onChange={(v) => onChange({ ...a, values: { ...a.values, [c]: v } })} /></View>
            </Row>
          ))}
          {!cols.length && a.list ? <Hint>That list has no columns yet.</Hint> : null}
          <Hint>Adds one row each time, e.g. to keep a list of booked slots or referrals.</Hint>
        </>
      )}
    </>
  );
}

// ---------- template message ----------
type Comp = { type?: string; format?: string; text?: string; buttons?: { type?: string; text?: string; url?: string }[] };
const nice = (n?: string) => (n ?? '').replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
const blanks = (t?: string) => Math.max(0, ...Array.from((t ?? '').matchAll(/\{\{\s*(\d+)\s*\}\}/g)).map((m) => Number(m[1])));
// Upload a picture, video or file from the phone or computer (or paste a link): used for template and carousel media.
function MediaUpload({ format, url, onChange }: { format: 'IMAGE' | 'VIDEO' | 'DOCUMENT' | 'AUDIO'; url: string; onChange: (url: string) => void }) {
  const { colors } = useTheme();
  const [busy, setBusy] = useState(false);
  const kind = format === 'IMAGE' ? 'picture' : format === 'VIDEO' ? 'video' : format === 'AUDIO' ? 'audio clip' : 'file';
  const limitMb = Math.round(MAX_BYTES[format] / 1048576);
  const hint = format === 'VIDEO' ? `MP4 video, up to ${limitMb} MB` : format === 'AUDIO' ? `Audio clip, up to ${limitMb} MB` : format === 'IMAGE' ? `JPG or PNG picture, up to ${limitMb} MB` : `File up to ${limitMb} MB`;
  const choose = async () => {
    const f = await pickForFormat(format);
    if (!f) return;
    if (f.size && f.size > MAX_BYTES[format]) { toast(`That ${kind} is ${(f.size / 1048576).toFixed(1)} MB. WhatsApp only accepts up to ${limitMb} MB, so it was not added. Please pick a smaller one.`); return; }
    setBusy(true);
    try { onChange(await uploadSendMedia(format, f)); toast(`Your ${kind} is uploaded.`); } catch { toast(`Could not upload that ${kind}. Please try again.`); }
    setBusy(false);
  };
  return (
    <View style={{ gap: 6 }}>
      <SmallBtn label={busy ? 'Uploading…' : url ? `Change the ${kind}` : `Upload a ${kind}`} onPress={() => { if (!busy) void choose(); }} />
      <Text style={{ fontSize: 11, color: colors.textMuted }}>{hint}. WhatsApp will not deliver anything bigger.</Text>
      <Box value={url} placeholder={`…or paste a link to the ${kind} (https)`} onChangeText={onChange} />
    </View>
  );
}

function FormItemEditor({ item, fields, onChange }: { item: Extract<MessageItem, { kind: 'form' }>; fields: string[]; onChange: (t: MessageItem) => void }) {
  const { channelId } = useWhatsAppConfig();
  const q = useQuery({ queryKey: formKeys.list(channelId), queryFn: () => listForms(channelId!), enabled: !!channelId && formsEnabled(), staleTime: 30000 });
  const forms = q.data ?? [];
  const picked = forms.find((f) => f.id === item.formId);
  const isDraft = (s?: string) => (s ?? '').toUpperCase() !== 'PUBLISHED';
  const wait = item.waitForReply !== false;
  const prefix = (item.saveTo || 'form').trim() || 'form';
  // When waiting for the reply, fetch the chosen form's fields so we can show the exact {{variables}}.
  const detail = useQuery({ queryKey: formKeys.one(channelId, item.formId), queryFn: () => getForm(channelId!, item.formId), enabled: !!channelId && !!item.formId && wait, staleTime: 30000 });
  const answerVars = useMemo(() => {
    const out: string[] = [];
    for (const sc of detail.data?.spec?.screens ?? []) {
      for (const f of sc.fields ?? []) {
        if (!f || !isInput(f.type) || !f.label) continue;
        out.push(`${prefix}_${slugKey(f.key || f.label)}`);
      }
    }
    return out.slice(0, 20);
  }, [detail.data, prefix]);
  return (
    <>
      <Text variant="caption" weight="700">Which form should we send?</Text>
      <View style={styles.wrap}>
        {forms.map((f) => <Pill key={f.id} on={item.formId === f.id} label={`${f.name || 'Untitled'}${isDraft(f.status) ? ' (Draft)' : ''}`} onPress={() => onChange({ ...item, formId: f.id, formName: f.name })} />)}
        {q.isLoading ? <Hint>Loading your forms…</Hint> : !forms.length ? <Hint>You have no forms yet. Make one in Forms, then pick it here.</Hint> : null}
      </View>
      <TextWithFields value={item.text ?? ''} placeholder="Message shown above the form (optional)" fields={fields} onChange={(text) => onChange({ ...item, text })} />
      <Box value={item.cta} placeholder="Button text, e.g. Open form (max 30)" maxLength={30} onChangeText={(cta) => onChange({ ...item, cta })} />
      {picked && isDraft(picked.status) ? <Hint>This form is a draft — publish it in Forms so customers can open it.</Hint> : null}

      <Chips
        value={wait ? 'save' : 'send'}
        options={[['save', 'Wait & save answers'], ['send', 'Just send it']]}
        onChange={(v) => onChange({ ...item, waitForReply: v === 'save' })}
      />
      {wait ? (
        <>
          <Box value={item.saveTo ?? ''} placeholder="Save answers under, e.g. form" onChangeText={(saveTo) => onChange({ ...item, saveTo })} />
          {answerVars.length
            ? <Hint>{`The bot waits for the reply, then the next steps can use the answers: ${answerVars.map((v) => `{{${v}}}`).join(', ')}. Answers are also saved to the contact’s CRM.`}</Hint>
            : <Hint>{`The bot waits for the reply, then you can use each answer as {{${prefix}_<field>}} in later steps and checks. Answers are also saved to the contact’s CRM.`}</Hint>}
        </>
      ) : (
        <Hint>The form is sent and the bot carries straight on without waiting. Answers still save to the contact’s CRM and Form submissions.</Hint>
      )}
    </>
  );
}
export function TemplateItemEditor({ item, fields, onChange }: { item: Extract<MessageItem, { kind: 'template' }>; fields: string[]; onChange: (t: MessageItem) => void }) {
  const { colors } = useTheme();
  const { channelId } = useWhatsAppConfig();
  const tq = useTemplates(channelId, 'approved');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(!item.name);
  const list = useMemo(() => (tq.data ?? []).filter((t) => !q || t.name.toLowerCase().includes(q.toLowerCase())).slice(0, 30), [tq.data, q]);
  const pick = (t: NonNullable<typeof tq.data>[number]) => {
    const comps = (t.components ?? []) as Comp[];
    const body = comps.find((c) => c.type === 'BODY');
    const head = comps.find((c) => c.type === 'HEADER');
    const btns = comps.find((c) => c.type === 'BUTTONS')?.buttons ?? [];
    const mediaType = head?.format === 'IMAGE' ? 'image' : head?.format === 'VIDEO' ? 'video' : head?.format === 'DOCUMENT' ? 'document' : null;
    onChange({
      id: item.id, kind: 'template', name: t.name, language: t.language,
      params: Array.from({ length: blanks(body?.text) }, (_, k) => item.params[k] ?? (k === 0 ? '{{first_name}}' : '')),
      header: mediaType ? { type: mediaType, url: item.header?.url ?? '' } : null,
      headerText: head?.format === 'TEXT' && blanks(head.text) ? item.headerText ?? '' : undefined,
      buttonParams: btns.map((b) => (b.type === 'URL' && blanks(b.url) ? '' : '')),
      buttons: btns.map((b, k) => ({ b, k })).filter(({ b }) => b.type === 'QUICK_REPLY').map(({ b, k }) => ({ id: uid('c'), title: b.text ?? '', next: null, index: k })),
      preview: body?.text ?? '',
    });
    setOpen(false);
  };
  const tpl = (tq.data ?? []).find((t) => t.name === item.name && t.language === item.language);
  const urlBtns = ((tpl?.components ?? []) as Comp[]).find((c) => c.type === 'BUTTONS')?.buttons ?? [];
  return (
    <View style={{ gap: 8 }}>
      {item.name && !open ? (
        <Pressable onPress={() => setOpen(true)} style={[styles.pick, { borderColor: colors.primary, backgroundColor: colors.primarySoft }]}>
          <Text variant="bodyStrong">{nice(item.name)}</Text>
          <Text variant="micro" tone="muted">{item.language} · tap to change</Text>
        </Pressable>
      ) : (
        <>
          <Box value={q} placeholder={tq.isLoading ? 'Loading templates…' : 'Search approved templates'} onChangeText={setQ} />
          <ScrollView style={{ maxHeight: 260 }} contentContainerStyle={{ gap: 6 }} nestedScrollEnabled>
            {list.map((t) => (
              <Pressable key={t.id} onPress={() => pick(t)} style={[styles.pick, { borderColor: colors.border, backgroundColor: colors.surface }]}>
                <Text variant="caption" weight="600">{nice(t.name)}</Text>
                <Text variant="micro" tone="muted">{t.category.toLowerCase()} · {t.language}</Text>
              </Pressable>
            ))}
            {!tq.isLoading && !list.length ? <Hint>No approved templates match.</Hint> : null}
          </ScrollView>
        </>
      )}
      {tpl ? (
        <TemplatePreview
          template={parseTemplate(tpl.components as never)}
          values={(n) => { const v = item.params[Number(n) - 1]; return v ? v.replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi, (_, f: string) => (/first_name|name/i.test(f) ? 'Priya' : `[${f}]`)) : undefined; }}
          headerValues={(n) => (item.headerText ? item.headerText.replace(/\{\{\s*([a-z0-9_]+)\s*\}\}/gi, (_, f: string) => (/first_name|name/i.test(f) ? 'Priya' : `[${f}]`)) : n && undefined)}
          mediaUri={item.header?.url || undefined}
        />
      ) : item.preview ? <Text variant="caption" tone="muted" numberOfLines={6}>{item.preview}</Text> : null}
      {item.header ? <MediaUpload format={item.header.type === 'image' ? 'IMAGE' : item.header.type === 'video' ? 'VIDEO' : 'DOCUMENT'} url={item.header.url} onChange={(url) => onChange({ ...item, header: { ...item.header!, url } })} /> : null}
      {item.headerText != null ? <TextWithFields value={item.headerText} placeholder="Header blank {{1}}" fields={fields} onChange={(headerText) => onChange({ ...item, headerText })} /> : null}
      {item.params.map((p, k) => (
        <TextWithFields key={k} value={p} placeholder={`Blank {{${k + 1}}}`} fields={fields} onChange={(v) => onChange({ ...item, params: item.params.map((x, j) => (j === k ? v : x)) })} />
      ))}
      {urlBtns.map((b, k) => (b.type === 'URL' && blanks(b.url) ? (
        <TextWithFields key={`u${k}`} value={item.buttonParams?.[k] ?? ''} placeholder={`End of link for “${b.text}”`} fields={fields} onChange={(v) => onChange({ ...item, buttonParams: urlBtns.map((_, j) => (j === k ? v : item.buttonParams?.[j] ?? '')) })} />
      ) : null))}
      {item.buttons?.length ? <Hint>Each quick-reply button gets its own path on the card, like normal buttons.</Hint> : null}
      {(() => {
        const others = (tq.data ?? []).filter((t) => t.name === item.name && t.language !== item.language).map((t) => t.language);
        if (!others.length) return null;
        const on = item.otherLangs ?? [];
        return (
          <View style={{ gap: 6 }}>
            <Text variant="caption" weight="600">Also approved in other languages</Text>
            <View style={styles.wrap}>{others.map((l) => <Pill key={l} label={l} on={on.includes(l)} onPress={() => onChange({ ...item, otherLangs: on.includes(l) ? on.filter((x) => x !== l) : [...on, l] })} />)}</View>
            <Hint>Tap a language to send that version to contacts who use it (from their saved language or what they type in). Everyone else gets {item.language}.</Hint>
          </View>
        );
      })()}
      <Hint>Templates can be sent any time, even outside the 24-hour window. Normal template charges apply.</Hint>
    </View>
  );
}

// ---------- CRM, team and opt-out actions ----------
function CrmActionEditor({ a, fields, onChange }: { a: ActionItem; fields: string[]; onChange: (a: ActionItem) => void }) {
  const tags = useTags();
  const team = useTeam();
  const [tagText, setTagText] = useState('');
  const [nums, setNums] = useState(a.kind === 'notify' ? a.to.join(', ') : '');
  if (a.kind === 'tag') {
    const known = (tags.data ?? []).map((t) => t.name).filter((n) => !a.tags.includes(n));
    // Keep each tag's id next to its name, so the bot changes exactly this tag (no look-alike duplicates).
    const idsFor = (names: string[], extra?: Record<string, string>) => {
      const out: Record<string, string> = {};
      for (const n of names) {
        const hit = (tags.data ?? []).find((t) => t.name.trim().toLowerCase() === n.trim().toLowerCase());
        const id = extra?.[n] ?? hit?.id ?? a.tagIds?.[n];
        if (id) out[n] = id;
      }
      return out;
    };
    const setTags = (names: string[], extra?: Record<string, string>) => onChange({ ...a, tags: names, tagIds: idsFor(names, extra) });
    const addTyped = async () => {
      const t = tagText.trim();
      setTagText('');
      if (!t || a.tags.includes(t)) return;
      const hit = (tags.data ?? []).find((x) => x.name.trim().toLowerCase() === t.toLowerCase());
      if (hit || a.op === 'remove') return setTags([...a.tags, hit?.name ?? t]);
      try {
        const made = (await crm().contactTags.create({ name: t, color: '#16A34A' })) as { id?: string; _id?: string };
        void tags.refetch();
        const id = made.id ?? made._id;
        setTags([...a.tags, t], id ? { [t]: id } : undefined);
      } catch {
        setTags([...a.tags, t]);
      }
    };
    return (
      <>
        <Chips value={a.op} options={[['add', 'Add'], ['remove', 'Remove']]} onChange={(op) => onChange({ ...a, op: op as 'add' | 'remove' })} />
        <View style={styles.wrap}>{a.tags.map((t) => <Pill key={t} on label={`${t} ✕`} onPress={() => setTags(a.tags.filter((x) => x !== t))} />)}</View>
        <Row>
          <Box value={tagText} placeholder={a.op === 'add' ? 'Tag name (new or existing)' : 'Tag name'} style={{ flex: 1 }} onChangeText={setTagText} />
          <SmallBtn label="Add" onPress={() => void addTyped()} />
        </Row>
        {known.length ? <View style={styles.wrap}>{known.slice(0, 15).map((t) => <Pill key={t} label={t} onPress={() => setTags([...a.tags, t])} />)}</View> : null}
        <Hint>{a.op === 'add' ? 'Adds these tags to the contact. A new name is created as a tag right away.' : 'Takes these tags off the contact.'} Saved to the CRM straight away.</Hint>
      </>
    );
  }
  if (a.kind === 'crm_field') {
    return (
      <>
        <CrmFieldPicker value={a.key} onChange={(key) => onChange({ ...a, key })} />
        <TextWithFields value={a.value} placeholder="Value (can use {{fields}})" fields={fields} onChange={(value) => onChange({ ...a, value })} />
        <Hint>Saves to the contact in the CRM, so it shows in Contacts, filters and broadcasts. Pick one of your CRM fields, or create a new one with the button.</Hint>
      </>
    );
  }
  if (a.kind === 'crm_form') {
    const rows = a.fields ?? [];
    const setRow = (i: number, patch: Partial<{ label: string; value: string }>) => onChange({ ...a, fields: rows.map((r, k) => (k === i ? { ...r, ...patch } : r)) });
    const addRow = () => onChange({ ...a, fields: [...rows, { label: '', value: '' }] });
    const delRow = (i: number) => onChange({ ...a, fields: rows.filter((_, k) => k !== i) });
    return (
      <>
        <Box value={a.formName ?? ''} placeholder="Form name (e.g. Lead intake) — defaults to the bot's name" onChangeText={(formName) => onChange({ ...a, formName })} />
        {rows.map((r, i) => (
          <Row key={i} style={{ alignItems: 'flex-start' }}>
            <View style={{ flex: 1, gap: 6 }}>
              <Box value={r.label} placeholder="Answer name (e.g. City)" onChangeText={(label) => setRow(i, { label })} />
              <TextWithFields value={r.value} placeholder="Value (usually a {{field}} you collected)" fields={fields} onChange={(value) => setRow(i, { value })} />
            </View>
            {rows.length > 1 ? <SmallBtn label="✕" onPress={() => delRow(i)} /> : null}
          </Row>
        ))}
        <SmallBtn label="+ Add answer" onPress={addRow} />
        <Hint>Saves these answers together as one form on the contact, shown in their “Forms filled” section — not as separate flat fields. Keep “Save to contact” for a single value you want as a standalone field (e.g. for segments).</Hint>
      </>
    );
  }
  if (a.kind === 'board') return <BoardMove a={a} onChange={onChange} />;
  if (a.kind === 'assign') {
    return (
      <>
        <RotateAssign rotate={a.rotate} members={a.members} team={team.data ?? []} onChange={(x) => onChange({ ...a, ...x })} />
        {!a.rotate ? (
          <>
            <View style={{ gap: 6 }}>
              {(team.data ?? []).map((m) => <Pill key={m.userId} on={a.member === m.userId} label={m.name || m.email} onPress={() => onChange({ ...a, member: m.userId, memberName: m.name || m.email, memberEmail: m.email })} />)}
            </View>
            <Hint>Hands the chat to this teammate in the inbox.</Hint>
          </>
        ) : null}
        {team.isLoading ? <Hint>Loading your team…</Hint> : null}
      </>
    );
  }
  if (a.kind === 'close') return <Hint>Marks the chat as done in the inbox.</Hint>;
  if (a.kind === 'optout') return <Hint>Adds the contact to the opt-out list, so broadcasts skip them. Use it when they ask to stop.</Hint>;
  if (a.kind === 'notify') {
    return (
      <>
        <Box value={nums} placeholder="Team WhatsApp numbers, comma separated" onChangeText={(v) => { setNums(v); onChange({ ...a, to: v.split(/[,\s]+/).map((x) => x.replace(/\D/g, '')).filter(Boolean) }); }} />
        <TextWithFields value={a.text} placeholder="Alert text" fields={fields} onChange={(text) => onChange({ ...a, text })} />
        <Hint>Sent from this number as a normal message, so it reaches a teammate only if they messaged this number in the last 24 hours.</Hint>
      </>
    );
  }
  return null;
}

// ---------- header / footer (button & list messages, questions) ----------
function HeaderFooter({ value, allowMedia, fields, onChange }: { value: { header?: MsgHeader; footer?: string }; allowMedia: boolean; fields: string[]; onChange: (x: { header?: MsgHeader; footer?: string }) => void }) {
  const [open, setOpen] = useState(!!(value.header?.type && value.header.type !== 'none') || !!value.footer);
  const h = value.header ?? { type: 'none' as const };
  if (!open) return <AddLink label="Add a header or footer" onPress={() => setOpen(true)} />;
  const kinds: [string, string][] = allowMedia ? [['none', 'No header'], ['text', 'Text'], ['image', 'Image'], ['video', 'Video'], ['document', 'Document']] : [['none', 'No header'], ['text', 'Text']];
  return (
    <View style={{ gap: 6 }}>
      <Chips value={h.type} options={kinds} onChange={(type) => onChange({ header: { ...h, type: type as MsgHeader['type'] } })} />
      {h.type === 'text' ? <TextWithFields value={h.text ?? ''} placeholder="Header text (max 60)" fields={fields} onChange={(text) => onChange({ header: { ...h, text } })} /> : null}
      {h.type !== 'none' && h.type !== 'text' ? <Box value={h.url ?? ''} placeholder={`https://… ${h.type} link`} onChangeText={(url) => onChange({ header: { ...h, url } })} /> : null}
      <Box value={value.footer ?? ''} placeholder="Footer (small grey text, optional)" maxLength={60} onChangeText={(footer) => onChange({ footer })} />
      <Hint>Header and footer show only with buttons or a list.</Hint>
    </View>
  );
}

// ---------- CRM field picker (choose an existing field, or create one) ----------
function CrmFieldPicker({ value, onChange }: { value: string; onChange: (slug: string) => void }) {
  const fq = useFields();
  const { channelId } = useWhatsAppConfig();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [making, setMaking] = useState(false);
  const [type, setType] = useState<UserFieldType>('text');
  const all = fq.data ?? [];
  const cur = all.find((f) => f.slug === value);
  const list = all.filter((f) => !q || fieldLabel(f).toLowerCase().includes(q.toLowerCase()) || f.slug.includes(q.toLowerCase())).slice(0, 12);
  const gone = !!value && !fq.isLoading && !cur;
  const make = async () => {
    const nm = name.trim();
    if (!nm) return;
    if (all.some((x) => fieldLabel(x).toLowerCase() === nm.toLowerCase())) return toast('You already have a field with that name. Pick it from the list.');
    setMaking(true);
    try {
      const f = (await createField({ name: nm, type, taken: all.map((x) => x.slug) })) as { slug?: string };
      await fq.refetch();
      onChange(f.slug ?? nm.toLowerCase().replace(/[^a-z0-9]+/g, '_'));
      setName('');
      setOpen(false);
      toast(`Custom field “${nm}” created and selected`);
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not create the field'); }
    finally { setMaking(false); }
  };
  return (
    <View style={{ gap: 6 }}>
      {value ? <Pill on label={`${cur ? fieldLabel(cur) : value} ✕`} onPress={() => onChange('')} /> : null}
      {gone ? <Hint>Your CRM has no field called “{value}”. Pick another one below, create it, or tap × to keep the answer in the bot only.</Hint> : null}
      <Box value={q} placeholder={fq.isLoading ? 'Loading your CRM fields…' : 'Search your CRM fields'} onChangeText={setQ} />
      <View style={styles.wrap}>{list.filter((f) => f.slug !== value).map((f) => <Pill key={f.slug} label={fieldLabel(f)} onPress={() => { onChange(f.slug); setQ(''); }} />)}</View>
      {!fq.isLoading && !list.length ? <Hint>No field matches. Create it with the button below.</Hint> : null}
      <Row>
        <SmallBtn label={open ? 'Cancel' : '+ Create a new custom field'} onPress={() => setOpen((x) => !x)} />
        <SmallBtn label={fq.isFetching ? 'Refreshing…' : 'Refresh list'} onPress={() => void fq.refetch()} />
      </Row>
      {open ? (
        <View style={{ gap: 6 }}>
          <Box value={name} placeholder="Name of the new field, for example Lead status" onChangeText={setName} />
          <Chips value={type} options={USER_FIELD_TYPES.filter((t) => !['dropdown', 'multi_select', 'checkbox'].includes(t)).map((t) => [t, t.replace('_', ' ')] as [string, string])} onChange={(t) => setType(t as UserFieldType)} />
          <SmallBtn label={making ? 'Creating…' : 'Create and use this field'} onPress={() => void make()} />
          <Hint>The new field is saved here and appears in Contacts and filters. It will also show in the older panel once that link is switched on.</Hint>
        </View>
      ) : null}
    </View>
  );
}

// ---------- data out: webhook / API, Google Sheets, formatter, typing, Meta ----------
export const SHEET_SCRIPT = `// WA Starbuz → Google Sheet. Paste in Extensions → Apps Script, then Deploy → New deployment → Web app (Execute as: Me, Who has access: Anyone).
const SECRET = ""; // optional: the same word you type in the bot step

function doPost(e) {
  const b = JSON.parse((e.postData && e.postData.contents) || "{}");
  if (SECRET && b.secret !== SECRET) return out({ ok: false, error: "wrong secret" });
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sh = b.sheet ? (ss.getSheetByName(b.sheet) || ss.insertSheet(b.sheet)) : ss.getSheets()[0];
  let cols = head(sh);
  if (b.op === "ping") return out({ ok: true, sheet: sh.getName(), columns: cols.filter(String) });
  const row = b.row || {};
  Object.keys(row).forEach(function (k) { if (cols.indexOf(k) < 0) { cols.push(k); sh.getRange(1, cols.length).setValue(k); } });
  if (b.op === "lookup" || b.op === "update") {
    const ki = cols.indexOf(b.key);
    const data = sh.getDataRange().getValues();
    for (let r = data.length - 1; ki >= 0 && r >= 1; r--) {
      if (String(data[r][ki]).trim() === String(b.keyValue).trim()) {
        if (b.op === "lookup") { const o = {}; cols.forEach(function (c, i) { if (c) o[c] = data[r][i]; }); return out({ ok: true, row: o }); }
        Object.keys(row).forEach(function (k) { sh.getRange(r + 1, cols.indexOf(k) + 1).setValue(row[k]); });
        return out({ ok: true, updated: r + 1 });
      }
    }
    if (b.op === "lookup") return out({ ok: true, row: null });
  }
  sh.appendRow(cols.map(function (c) { return row[c] !== undefined ? row[c] : ""; }));
  return out({ ok: true, added: sh.getLastRow() });
}
function head(sh) { const n = sh.getLastColumn(); return n ? sh.getRange(1, 1, 1, n).getValues()[0].map(String) : []; }
function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }`;

const META_EVENTS: [string, string][] = [['LeadSubmitted', 'Lead'], ['QualifiedLead', 'Qualified lead'], ['Purchase', 'Purchase'], ['AddToCart', 'Add to cart'], ['InitiateCheckout', 'Checkout'], ['ViewContent', 'Viewed']];
function DataActionEditor({ a, fields, own, onChange }: { a: ActionItem; fields: string[]; own: string[]; onChange: (a: ActionItem) => void }) {
  const { colors } = useTheme();
  const { channelId } = useWhatsAppConfig();
  const [testing, setTesting] = useState(false);
  const [cols, setCols] = useState<string[]>([]);
  const gq = useQuery({ queryKey: ['bots', 'google', channelId], queryFn: () => googleStatus(channelId!), enabled: a.kind === 'sheets' && !!channelId });
  const [info, setInfo] = useState<SheetInfo | null>(null);
  // A picked sheet: our columns follow its row 1 ("Phone" → "Mobile Number"), so rows land under the right headings.
  useEffect(() => {
    if (a.kind !== 'sheets' || a.op === 'lookup' || !info?.columns.length) return;
    const next = matchColumns(a.columns, info.columns);
    if (next.some((c, i) => c.col !== a.columns[i]?.col)) { onChange({ ...a, columns: next }); toast('Matched the columns to your sheet'); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [info?.id, info?.tab]);
  const [wtest, setWtest] = useState<{ ok: boolean; status?: number; response?: string; raw?: string; saved?: Record<string, string> | null; error?: string } | null>(null);
  const runWebhookTest = async (override?: ActionItem) => {
    const act0 = override ?? a;
    if (!channelId || act0.kind !== 'webhook') return;
    const act = act0;
    setTesting(true);
    setWtest(null);
    try {
      const res = await testStep(channelId, act, sampleFor(fields));
      setWtest(res);
      // Keep the examples of already-saved values up to date with the real reply.
      if (res.ok && res.raw) {
        try {
          const rows = flattenJson(JSON.parse(res.raw));
          const samples = { ...(act.samples ?? {}) };
          for (const m of act.responseMap ?? []) { const hit = rows.find((r) => r.path === m.path); if (hit && m.field) samples[m.field] = hit.value.slice(0, 200); }
          onChange({ ...act, samples });
        } catch { /* not JSON */ }
      }
    } catch (e) { setWtest({ ok: false, error: e instanceof Error ? e.message : 'Could not run the test.' }); }
    setTesting(false);
  };
  const [stest, setStest] = useState<{ ok: boolean; found?: boolean; saved?: Record<string, string> | null; error?: string } | null>(null);
  const [sampleNum, setSampleNum] = useState('');
  const runSheetWrite = async () => {
    if (a.kind !== 'sheets') return;
    const ok = await confirmAction({ title: 'Add a real test row?', message: a.op === 'update' ? 'This updates the first row where the match column equals the sample number, in your real sheet, using sample values for the contact details.' : 'This adds one real row to your Google Sheet, filled with sample contact details (name “Sample Contact”). You can delete it afterwards.', confirmText: 'Run it', cancelText: 'Cancel' });
    if (ok) await runSheetTest(true);
  };
  const runSheetTest = async (writeOk?: boolean) => {
    if (!channelId || a.kind !== 'sheets') return;
    setTesting(true);
    setStest(null);
    try {
      const res = await testStep(channelId, a, sampleNum.trim() ? { number: sampleNum.trim().replace(/\D/g, '') } : undefined, writeOk);
      setStest(res);
      if (res.ok && res.saved) onChange({ ...a, saveRow: true, samples: res.saved });
    } catch (e) { setStest({ ok: false, error: e instanceof Error ? e.message : 'Could not run the test.' }); }
    setTesting(false);
  };
  const [more, setMore] = useState(a.kind === 'webhook' && (!!a.headers?.length || a.bodyMode === 'custom' || !!a.responseMap?.length));
  const hookApp = a.kind === 'webhook' ? (a.provider && a.provider !== 'custom' ? a.provider : !a.provider ? (a.url ? hookAppOf(a.url) : 'pabbly') : '') : '';
  if (a.kind === 'webhook' && hookApp) {
    return (
      <>
        <PabblyAction app={hookApp} a={a.provider ? a : { ...a, provider: hookApp, method: 'POST' }} fields={fields} onChange={onChange} testing={testing} onTest={(x) => void runWebhookTest(x)} result={wtest} />
        <View style={styles.wrap}>
          {(['pabbly', 'zapier', 'make'] as const).filter((x) => x !== hookApp).map((x) => <Pill key={x} label={`Use ${HOOK_APPS[x].name} instead`} onPress={() => { setWtest(null); onChange({ ...a, provider: x }); }} />)}
          <Pill label="My own link (CRM, server)" onPress={() => { setWtest(null); onChange({ ...a, provider: 'custom' }); }} />
        </View>
      </>
    );
  }
  if (a.kind === 'webhook') {
    return (
      <>
        {!a.url || hookAppOf(a.url) ? <View style={styles.wrap}>{(['pabbly', 'zapier', 'make'] as const).map((x) => <Pill key={x} label={`Simple ${HOOK_APPS[x].name} setup`} onPress={() => onChange({ ...a, provider: x, method: 'POST' })} />)}</View> : null}
        <Box value={a.url} placeholder="https://… (Pabbly, Zapier, Make, your CRM or server)" onChangeText={(url) => onChange({ ...a, url })} />
        <Chips value={a.method ?? 'POST'} options={[['POST', 'POST'], ['GET', 'GET'], ['PUT', 'PUT']]} onChange={(m) => onChange({ ...a, method: m as 'POST' })} />
        <Pressable onPress={() => void runWebhookTest()} disabled={testing || !a.url} style={[styles.testBtn, { opacity: testing || !a.url ? 0.5 : 1 }]}>
          <Text variant="caption" weight="700" style={{ color: '#fff' }}>{testing ? 'Sending…' : 'Send a test'}</Text>
        </Pressable>
        {wtest ? (
          <View style={[styles.dataBox, { borderColor: wtest.ok ? colors.success + '55' : colors.danger + '55', backgroundColor: wtest.ok ? colors.successSoft : colors.dangerSoft }]}>
            <Text variant="caption" weight="700">{wtest.ok ? '✓ The other app received it' : 'The other app didn’t get it'}</Text>
            {wtest.error ? <Text variant="micro">{wtest.error}</Text> : null}
            {wtest.ok && wtest.raw && a.kind === 'webhook' ? (() => {
              let rows: { path: string; value: string }[] = [];
              try { rows = flattenJson(JSON.parse(wtest.raw)); } catch { /* not JSON */ }
              if (!rows.length) return <Text variant="micro" tone="muted" numberOfLines={8}>{wtest.response}</Text>;
              return (
                <View style={{ gap: 4 }}>
                  <Text variant="micro" weight="700" tone="muted">Tap a value to save it as a field</Text>
                  {rows.map((r) => {
                    const mapped = (a.responseMap ?? []).find((m) => m.path === r.path);
                    return (
                      <Pressable key={r.path} disabled={!!mapped} onPress={() => { const field = fieldFromPath(r.path); onChange({ ...a, responseMap: [...(a.responseMap ?? []), { path: r.path, field }], samples: { ...(a.samples ?? {}), [field]: r.value.slice(0, 200) } }); setMore(true); }} style={[styles.dataRow, { borderColor: colors.border, backgroundColor: colors.surface }]}>
                        <View style={{ flex: 1 }}>
                          <Text variant="caption" weight="700" numberOfLines={1}>{r.path}</Text>
                          <Text variant="micro" tone="muted" numberOfLines={1}>{r.value}</Text>
                        </View>
                        <Text variant="micro" weight="700" tone={mapped ? 'faint' : 'primary'}>{mapped ? `{{${mapped.field}}}` : 'Save'}</Text>
                      </Pressable>
                    );
                  })}
                </View>
              );
            })() : wtest.response ? <Text variant="micro" tone="muted" numberOfLines={8}>{wtest.response}</Text> : null}
            {wtest.saved ? <Text variant="micro" tone="muted">{`Saved: ${Object.entries(wtest.saved).map(([k, v]) => `${k} = ${v}`).join(', ')}`}</Text> : null}
            <Text variant="micro" tone="faint">Sent with sample contact data (Sample Contact, 919999999999). Nothing was sent to any customer.</Text>
          </View>
        ) : null}
        {!more ? <><Hint>Sends the contact’s number, name and every saved field. Connect “If it failed” to handle errors.</Hint><AddLink label="Advanced: extra settings and saving the reply" onPress={() => setMore(true)} /></> : (
          <>
            <Text variant="caption" weight="700" tone="muted">Extra details the other app asks for (headers)</Text>
            {(a.headers ?? []).map((h, i) => (
              <Row key={i}>
                <Box value={h.k} placeholder="Name, e.g. Authorization" style={{ flex: 1 }} onChangeText={(k) => onChange({ ...a, headers: (a.headers ?? []).map((x, j) => (j === i ? { ...x, k } : x)) })} />
                <Box value={h.v} placeholder="Value" style={{ flex: 1 }} onChangeText={(v) => onChange({ ...a, headers: (a.headers ?? []).map((x, j) => (j === i ? { ...x, v } : x)) })} />
                <IconBtn onPress={() => onChange({ ...a, headers: (a.headers ?? []).filter((_, j) => j !== i) })}><X size={15} color={colors.textFaint} /></IconBtn>
              </Row>
            ))}
            <AddLink label="Add a detail" onPress={() => onChange({ ...a, headers: [...(a.headers ?? []), { k: '', v: '' }] })} />
            <Text variant="caption" weight="700" tone="muted">What to send</Text>
            <Chips value={a.bodyMode ?? 'all'} options={[['all', 'All fields (automatic)'], ['custom', 'My own layout (technical)']]} onChange={(m) => onChange({ ...a, bodyMode: m as 'all', body: a.body ?? '{\n  "phone": "{{number}}",\n  "name": "{{name}}"\n}' })} />
            {a.bodyMode === 'custom' ? <TextWithFields value={a.body ?? ''} placeholder='{"phone": "{{number}}"}' fields={fields} onChange={(body) => onChange({ ...a, body })} /> : null}
            <Text variant="caption" weight="700" tone="muted">Save from the reply</Text>
            {(a.responseMap ?? []).map((m, i) => (
              <Row key={i}>
                <Box value={m.path} placeholder="Where in the reply, e.g. data.id" style={{ flex: 1 }} onChangeText={(path) => onChange({ ...a, responseMap: (a.responseMap ?? []).map((x, j) => (j === i ? { ...x, path } : x)) })} />
                <Box value={m.field} placeholder="Save as, e.g. order_number" style={{ flex: 1 }} onChangeText={(field) => onChange({ ...a, responseMap: (a.responseMap ?? []).map((x, j) => (j === i ? { ...x, field: field.toLowerCase().replace(/[^a-z0-9_]+/g, '_') } : x)) })} />
                <IconBtn onPress={() => onChange({ ...a, responseMap: (a.responseMap ?? []).filter((_, j) => j !== i) })}><X size={15} color={colors.textFaint} /></IconBtn>
              </Row>
            ))}
            <AddLink label="Save a value from the reply" onPress={() => onChange({ ...a, responseMap: [...(a.responseMap ?? []), { path: '', field: '' }] })} />
            <FieldInput value={a.saveTo ?? ''} placeholder="Save the whole reply to a field (optional)" fields={own} onChange={(saveTo) => onChange({ ...a, saveTo })} />
            <Hint>A saved list (e.g. slots) can feed a “Choice → From a field” question.</Hint>
          </>
        )}
      </>
    );
  }
  if (a.kind === 'sheets') {
    const google = a.mode === 'google' || (a.mode !== 'script' && !a.url && !!gq.data?.clientId);
    const test = async () => {
      if (!channelId) return;
      setTesting(true);
      try {
        const r = await sheetsTest(channelId, a.url, a.sheet, a.secret);
        if (r.ok) { setCols(r.columns ?? []); toast(`Connected to “${r.sheet}”${r.columns?.length ? ` · ${r.columns.length} columns` : ''}`); }
        else toast(r.error ?? 'The sheet refused the request');
      } catch (e) { toast(e instanceof Error ? e.message : 'Could not reach the sheet'); }
      finally { setTesting(false); }
    };
    return (
      <>
        {google ? <ConnectNotice app="google" text="Sign in with Google once; then pick any of your sheets right here." /> : null}
        <Chips value={a.op} options={[['append', 'Add a row'], ['update', 'Update row (or add)'], ['lookup', 'Find a row']]} onChange={(op) => onChange({ ...a, op: op as 'append' })} />
        {google ? (
          <>
            <SheetPicker channelId={channelId} value={{ spreadsheetId: a.spreadsheetId, sheetTitle: a.sheetTitle, sheet: a.sheet }} onChange={(v) => onChange({ ...a, mode: 'google', ...v })} onInfo={setInfo} columns={a.op === 'lookup' ? [] : a.columns.map((c) => c.col)} newTitle={a.newTitle} />
            {info?.columns.length ? (
              <>
                <Text variant="caption" tone="muted">Columns in this tab (tap to map):</Text>
                <View style={styles.wrap}>{info.columns.filter((c) => c && !a.columns.some((x) => x.col === c)).map((c) => <Pill key={c} label={`+ ${c}`} onPress={() => onChange({ ...a, columns: [...a.columns.filter((x) => x.col || x.value), { col: c, value: '' }] })} />)}</View>
              </>
            ) : null}
            <AddLink label="Use a script link instead" onPress={() => onChange({ ...a, mode: 'script' })} />
          </>
        ) : (
          <>
            {gq.data?.clientId ? (
              <View style={{ gap: 6 }}>
                <SmallBtn label="Sign in with Google (recommended)" onPress={() => onChange({ ...a, mode: 'google', url: '' })} />
                <Hint>Pick your spreadsheet from Google directly. Or use a script link below.</Hint>
              </View>
            ) : null}
            <Box value={a.url} placeholder="Paste the link from your Sheet’s script (starts with https://script.google.com/)" onChangeText={(url) => onChange({ ...a, url: url.trim(), mode: 'script' })} />
            <Row>
              <Box value={a.sheet ?? ''} placeholder="Tab name (default: first tab)" style={{ flex: 1 }} onChangeText={(sheet) => onChange({ ...a, sheet })} />
              <SmallBtn label={testing ? 'Testing…' : 'Test'} onPress={() => void test()} />
            </Row>
            {cols.length ? <Hint>{`Columns found: ${cols.join(', ')}`}</Hint> : null}
          </>
        )}
        {a.op !== 'append' ? (
          <Row>
            <Box value={a.key ?? ''} placeholder="Match column, e.g. Phone" style={{ flex: 1 }} onChangeText={(key) => onChange({ ...a, key })} />
            <Box value={a.keyValue ?? ''} placeholder="equals, e.g. {{number}}" style={{ flex: 1 }} onChangeText={(keyValue) => onChange({ ...a, keyValue })} />
          </Row>
        ) : null}
        {a.op === 'lookup' ? (
          <>
            <Chips value={a.saveRow ? 'y' : 'n'} options={[['y', 'Save every column to fields'], ['n', 'Only check it exists']]} onChange={(v) => onChange({ ...a, saveRow: v === 'y' })} />
            <Hint>Columns are saved as fields named like the column (“Full Name” → {'{{full_name}}'}). Use a Condition on them next.</Hint>
            <Box value={sampleNum} placeholder="Try with a phone number from your sheet (optional)" onChangeText={setSampleNum} />
            <Pressable onPress={() => void runSheetTest()} disabled={testing} style={[styles.testBtn, { opacity: testing ? 0.5 : 1 }]}>
              <Text variant="caption" weight="700" style={{ color: '#fff' }}>{testing ? 'Testing…' : 'Test this step'}</Text>
            </Pressable>
            {stest ? (
              <View style={[styles.dataBox, { borderColor: stest.ok && stest.found !== false ? colors.success + '55' : colors.danger + '55', backgroundColor: stest.ok && stest.found !== false ? colors.successSoft : colors.dangerSoft }]}>
                <Text variant="caption" weight="700">{!stest.ok ? 'It did not work' : stest.found === false ? 'No row matched' : 'Row found'}</Text>
                {stest.error ? <Text variant="micro">{stest.error}</Text> : null}
                {stest.saved ? Object.entries(stest.saved).slice(0, 12).map(([k, v]) => <Text key={k} variant="micro" tone="muted" numberOfLines={1}>{`${k} = ${v}`}</Text>) : null}
                {stest.ok && stest.saved ? <Text variant="micro" tone="faint">These columns now show up, with these examples, in the “Insert data” list of later steps. Nothing in your sheet was changed.</Text> : null}
              </View>
            ) : null}
          </>
        ) : (
          <>
            <Text variant="caption" weight="700" tone="muted">Columns</Text>
            {a.columns.map((c, i) => (
              <Row key={i}>
                <Box value={c.col} placeholder="Column" style={{ width: 110 }} onChangeText={(col) => onChange({ ...a, columns: a.columns.map((x, j) => (j === i ? { ...x, col } : x)) })} />
                <View style={{ flex: 1 }}><TextWithFields value={c.value} placeholder="Value, e.g. {{email}}" fields={[...fields, 'now', 'today']} onChange={(value) => onChange({ ...a, columns: a.columns.map((x, j) => (j === i ? { ...x, value } : x)) })} /></View>
                <IconBtn onPress={() => onChange({ ...a, columns: a.columns.filter((_, j) => j !== i) })}><X size={15} color={colors.textFaint} /></IconBtn>
              </Row>
            ))}
            <AddLink label="Add column" onPress={() => onChange({ ...a, columns: [...a.columns, { col: '', value: '' }] })} />
            <Hint>Missing columns are added to the sheet’s first row automatically.</Hint>
            <Pressable onPress={() => void runSheetWrite()} disabled={testing} style={[styles.testBtn, { opacity: testing ? 0.5 : 1, backgroundColor: '#B45309' }]}>
              <Text variant="caption" weight="700" style={{ color: '#fff' }}>{testing ? 'Testing…' : a.op === 'update' ? 'Update a real test row (asks first)' : 'Add a real test row (asks first)'}</Text>
            </Pressable>
            {stest ? (
              <View style={[styles.dataBox, { borderColor: stest.ok ? colors.success + '55' : colors.danger + '55', backgroundColor: stest.ok ? colors.successSoft : colors.dangerSoft }]}>
                <Text variant="caption" weight="700">{stest.ok ? 'It worked. Check your sheet.' : 'It did not work'}</Text>
                {stest.error ? <Text variant="micro">{stest.error}</Text> : null}
              </View>
            ) : null}
          </>
        )}
        {google ? null : <>
        <Box value={a.secret ?? ''} placeholder="Secret word (optional, same as in the script)" onChangeText={(secret) => onChange({ ...a, secret })} />
        <View style={{ gap: 4 }}>
          <Text variant="caption" weight="700" tone="muted">ONE-TIME SETUP (2 MINUTES)</Text>
          <Hint>1. Open the sheet → Extensions → Apps Script. 2. Paste the script and save. 3. Deploy → New deployment → Web app, “Execute as: Me”, “Who has access: Anyone” → Deploy, allow access. 4. Copy the web app link here and press Test.</Hint>
          <SmallBtn label="Copy the script" onPress={() => void Clipboard.setStringAsync(SHEET_SCRIPT).then(() => toast('Script copied'))} />
        </View>
        </>}
      </>
    );
  }
  if (a.kind === 'format') {
    return (
      <>
        <TextWithFields value={a.input} placeholder="Text to format, e.g. {{city}} or {{appointment_date}}" fields={fields} onChange={(input) => onChange({ ...a, input })} />
        <Chips value={a.op} options={[['title', 'Title Case'], ['upper', 'UPPER'], ['lower', 'lower'], ['trim', 'Clean spaces'], ['first_word', 'First word'], ['digits', 'Digits only'], ['number', '1,00,000'], ['replace', 'Replace'], ['date', 'Date']]} onChange={(op) => onChange({ ...a, op: op as 'title' })} />
        {a.op === 'replace' ? <Row><Box value={a.from ?? ''} placeholder="Find" style={{ flex: 1 }} onChangeText={(from) => onChange({ ...a, from })} /><Box value={a.to ?? ''} placeholder="Replace with" style={{ flex: 1 }} onChangeText={(to) => onChange({ ...a, to })} /></Row> : null}
        {a.op === 'date' ? (
          <>
            <Chips value={a.pattern ?? 'DD MMM YYYY'} options={[['DD MMM YYYY', '20 Dec 2026'], ['DD/MM/YYYY', '20/12/2026'], ['dddd, DD MMM', 'Sunday, 20 Dec'], ['hh:mm A', '06:30 PM'], ['YYYY-MM-DD', '2026-12-20']]} onChange={(pattern) => onChange({ ...a, pattern })} />
            <Row><Text variant="caption" tone="muted">Add days</Text><Box value={String(a.addDays ?? 0)} keyboard="numeric" style={{ width: 70 }} onChangeText={(v) => onChange({ ...a, addDays: parseInt(v, 10) || 0 })} /></Row>
            <Hint>Empty text = today. Accepts 2026-12-20, 20/12/2026 and dates with times.</Hint>
          </>
        ) : null}
        <FieldInput value={a.saveTo} placeholder="Save the result to a field" fields={own} onChange={(saveTo) => onChange({ ...a, saveTo })} />
      </>
    );
  }
  if (a.kind === 'typing') {
    return (
      <>
        <Chips value={String(a.seconds ?? 2)} options={[['1', '1 s'], ['2', '2 s'], ['3', '3 s'], ['5', '5 s']]} onChange={(v) => onChange({ ...a, seconds: Number(v) })} />
        <Hint>Marks their message as read and shows “typing…” before the next message, so the bot feels human.</Hint>
      </>
    );
  }
  if (a.kind === 'ai_intent') {
    return (
      <>
        <ConnectNotice app="ai" text="Choose a provider and paste your key once in Connections." />
        <Box value={(a.intents ?? []).join(', ')} placeholder="What could they want? e.g. pricing, demo, complaint, other" onChangeText={(v) => onChange({ ...a, intents: v.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 12) })} />
        <FieldInput value={a.saveTo ?? 'intent'} fields={own} placeholder="Save the intent to field (default: intent)" onChange={(saveTo) => onChange({ ...a, saveTo })} />
        <Hint>The AI reads their last message and saves the closest intent (or “other”). Then add a Condition or Router on that field to send each intent down its own path. It does not send anything.</Hint>
      </>
    );
  }
  if (a.kind === 'ai_language') {
    return (
      <>
        <ConnectNotice app="ai" text="Choose a provider and paste your key once in Connections." />
        <FieldInput value={a.saveTo ?? 'language'} fields={own} placeholder="Save the language to field (default: language)" onChange={(saveTo) => onChange({ ...a, saveTo })} />
        <Hint>Saves the language of their last message (English, Hindi, Marathi, Hinglish…). Use it in a Condition to reply in the right language.</Hint>
      </>
    );
  }
  if (a.kind === 'ai_extract') {
    return (
      <>
        <ConnectNotice app="ai" text="Choose a provider and paste your key once in Connections." />
        <Box value={(a.fields ?? []).join(', ')} placeholder="Details to find, e.g. name, city, budget" onChangeText={(v) => onChange({ ...a, fields: v.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 12) })} />
        <Hint>The AI reads their last message (“I’m Priya from Pune, budget 5000”) and fills only the details it finds, as fields you can use later. Use Ask steps for anything it missed.</Hint>
      </>
    );
  }
  if (a.kind === 'stay') {
    return (
      <>
        <Chips value={String(a.minutes ?? 30)} options={[['15', '15 min'], ['30', '30 min'], ['60', '1 hour'], ['240', '4 hours']]} onChange={(v) => onChange({ ...a, minutes: Number(v) })} />
        <Hint>For this long, keywords of other bots will not take this contact away from this bot. Keywords of this same bot still work.</Hint>
      </>
    );
  }
  if (a.kind === 'ai_reply') {
    return (
      <>
        <ConnectNotice app="ai" text="Choose your AI provider and paste your key once. Then add your business knowledge." />
        <Hint>Answers the customer’s last message using your AI settings and business knowledge (Bots › Connections › AI assistant). If it is not sure, or they ask for a person, it tells them a teammate will reply and pauses the bot.</Hint>
        <TextWithFields value={a.prompt} placeholder="Extra instructions for this step (optional), e.g. Only talk about the Genius Baby Masterclass" fields={fields} onChange={(prompt) => onChange({ ...a, prompt })} />
        <Box value={a.saveTo ?? ''} placeholder="Save the answer to a field (optional)" onChangeText={(saveTo) => onChange({ ...a, saveTo })} />
      </>
    );
  }
  if (a.kind === 'meta_event') {
    return (
      <>
        <ConnectNotice app="meta" text="Connect your ad account so leads and sales can be reported back to Meta." />
        <Chips value={a.event} options={META_EVENTS} onChange={(event) => onChange({ ...a, event })} />
        {a.event === 'Purchase' ? <Row><Box value={a.value ?? ''} placeholder="Value, e.g. 999 or {{amount}}" style={{ flex: 1 }} onChangeText={(value) => onChange({ ...a, value })} /><Box value={a.currency ?? 'INR'} placeholder="INR" style={{ width: 70 }} onChangeText={(currency) => onChange({ ...a, currency: currency.toUpperCase().slice(0, 3) })} /></Row> : null}
        <Hint>Reports this to Meta for people who came from a Click-to-WhatsApp ad, so your ads learn who becomes a real lead. Needs Meta Ads connected (Bots → Meta Ads). People who did not come from an ad are skipped.</Hint>
      </>
    );
  }
  return null;
}

/** Where each way out of this step leads, so nothing ends by accident. */
function NextPaths({ step, flow }: { step: Step; flow: Flow }) {
  const { colors } = useTheme();
  const outs = outputsOf(step);
  if (!outs.length) return null;
  const loose = outs.filter((o) => !o.next || !flow.steps[o.next]);
  return (
    <Section title="Where it goes next" subtitle={loose.length ? `${loose.length} not connected` : 'All connected'}>
      {outs.map((o) => {
        const to = o.next ? flow.steps[o.next] : null;
        return (
          <Row key={o.key}>
            <Text variant="caption" weight="600" style={{ flex: 1 }} numberOfLines={2}>{o.label}</Text>
            <Text variant="caption" style={{ flex: 1, color: to ? colors.text : o.tone === 'main' ? colors.warning : colors.textMuted }} numberOfLines={2}>
              {to ? `→ ${to.name || STEP_META[to.type].label}` : o.tone === 'main' ? 'Nothing yet: the bot ends here' : 'Not used: the bot ends here'}
            </Text>
          </Row>
        );
      })}
      {loose.length ? <Hint>To connect a path, drag from its dot on the card to another step, or tap the “+” next to it.</Hint> : null}
    </Section>
  );
}

// ---------- small parts ----------
function Section({ title, subtitle, right, collapsed, onToggle, children }: { title: string; subtitle?: string; right?: ReactNode; collapsed?: boolean; onToggle?: () => void; children: ReactNode }) {
  const { colors } = useTheme();
  const head = (
    <>
      {onToggle ? (collapsed ? <ChevronRight size={16} color={colors.textMuted} /> : <ChevronDown size={16} color={colors.textMuted} />) : null}
      <View style={{ flex: 1, gap: 2 }}>
        <Text variant="bodyStrong" accessibilityRole="header" style={{ color: colors.text, fontSize: 14 }}>{title}</Text>
        {subtitle ? <Text variant="caption" tone="muted" numberOfLines={1} style={{ fontSize: 12 }}>{subtitle}</Text> : null}
      </View>
    </>
  );
  return (
    <View style={[styles.section, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {onToggle ? (
          <Pressable onPress={onToggle} accessibilityRole="button" accessibilityState={{ expanded: !collapsed }} style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40 }}>
            {head}
          </Pressable>
        ) : head}
        {right}
      </View>
      {collapsed ? null : children}
    </View>
  );
}
const Row = ({ children, style }: { children: ReactNode; style?: object }) => <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' }, style]}>{children}</View>;
export function Hint({ children }: { children: ReactNode }) {
  // Helper text is read by owners on phones, often in Hindi or Marathi: a readable size, not the tiny label size.
  return <Text variant="caption" tone="muted" style={{ fontSize: 12.5, lineHeight: 18, fontWeight: '400' }}>{children}</Text>;
}
export function Box({ value, onChangeText, placeholder, multiline, keyboard, maxLength, style }: { value: string; onChangeText: (v: string) => void; placeholder?: string; multiline?: boolean; keyboard?: 'numeric'; maxLength?: number; style?: object }) {
  const { colors } = useTheme();
  return (
    <TextInput
      value={value}
      onChangeText={onChangeText}
      placeholder={placeholder}
      placeholderTextColor={colors.textFaint}
      multiline={multiline}
      keyboardType={keyboard === 'numeric' ? 'number-pad' : 'default'}
      maxLength={maxLength}
      accessibilityLabel={placeholder}
      style={[styles.box, { borderColor: colors.border, color: colors.text, backgroundColor: colors.surfaceAlt, minHeight: multiline ? 76 : 44 }, style]}
    />
  );
}
/** What the step being edited can use: set by StepEditor from the steps that come before it. */
const DataContext = createContext<DataItem[] | null>(null);
export const useDataItems = (): DataItem[] => useContext(DataContext) ?? [];
/** A text box with an "Insert data" picker: only data that exists at this point, grouped by where it comes from, with examples. */
export function TextWithFields({ value, placeholder, fields, onChange }: { value: string; placeholder: string; fields: string[]; onChange: (v: string) => void }) {
  const { colors } = useTheme();
  const ctx = useContext(DataContext);
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const items: DataItem[] = ctx ?? fields.map((f) => ({ field: f, label: f, group: 'step' as const, source: 'This bot' }));
  const needle = q.trim().toLowerCase();
  const shown = items.filter((d) => !needle || `${d.field} ${d.label} ${d.source}`.toLowerCase().includes(needle));
  const groups: { title: string; rows: DataItem[] }[] = [];
  for (const d of shown) {
    const title = d.group === 'contact' ? 'About the contact' : d.group === 'trigger' ? `From the trigger: ${d.source}` : `From step: ${d.source}`;
    const g = groups.find((x) => x.title === title);
    if (g) g.rows.push(d); else groups.push({ title, rows: [d] });
  }
  const insert = (f: string) => { if (!f) return; onChange(`${value}${value && !value.endsWith(' ') && !value.endsWith('\n') ? ' ' : ''}{{${f}}}`); setOpen(false); setQ(''); };
  const hasSteps = items.some((d) => d.group !== 'contact');
  return (
    <View style={{ gap: 6 }}>
      <Box value={value} placeholder={placeholder} multiline onChangeText={onChange} />
      <Pressable onPress={() => setOpen((o) => !o)} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' }}>
        <Braces size={13} color={colors.primaryText} />
        <Text variant="micro" tone="primary" weight="600">{open ? 'Close' : 'Insert data'}</Text>
      </Pressable>
      {open ? (
        <View style={[styles.dataBox, { borderColor: colors.border, backgroundColor: colors.surfaceAlt }]}>
          {items.length > 8 ? <Box value={q} placeholder="Search data" onChangeText={setQ} /> : null}
          {groups.map((g) => (
            <View key={g.title} style={{ gap: 4 }}>
              <Text variant="micro" weight="700" tone="muted">{g.title}</Text>
              {g.rows.map((d) => (
                <Pressable key={`${d.stepId ?? 'c'}:${d.field}:${d.label}`} onPress={() => insert(d.field)} disabled={!d.field} style={[styles.dataRow, { borderColor: colors.border, backgroundColor: colors.surface, opacity: d.field ? 1 : 0.6 }]}>
                  <View style={{ flex: 1 }}>
                    <Text variant="caption" weight="700">{d.label}</Text>
                    <Text variant="micro" tone="muted" numberOfLines={1}>{d.sample ? `e.g. ${d.sample}` : d.field ? 'Saved by an earlier step' : 'Run a test on that step'}</Text>
                  </View>
                </Pressable>
              ))}
            </View>
          ))}
          {!needle ? <DateChips onInsert={(v) => { onChange(`${value}${value && !value.endsWith(' ') && !value.endsWith('\n') ? ' ' : ''}${v}`); setOpen(false); }} /> : null}
          {!hasSteps && !needle ? <Text variant="micro" tone="faint">Answers from earlier steps appear here. Connect this step after an “Ask” step, another app or a Sheet lookup to use their values.</Text> : null}
          <Text variant="micro" tone="faint">Only data that exists at this point is listed. Values saved by steps that come after this one can’t be used here.</Text>
        </View>
      ) : null}
    </View>
  );
}
function FieldInput({ value, fields, placeholder, onChange }: { value: string; fields: string[]; placeholder?: string; onChange: (v: string) => void }) {
  return (
    <View style={{ gap: 6 }}>
      <Box value={value} placeholder={placeholder ?? 'Field name, e.g. email, city, lead_status'} onChangeText={(v) => onChange(v.toLowerCase().replace(/[^a-z0-9_]+/g, '_').slice(0, 40))} />
      {fields.length ? <View style={styles.wrap}>{fields.filter((f) => f !== value).slice(0, 12).map((f) => <Pill key={f} label={f} onPress={() => onChange(f)} />)}</View> : null}
    </View>
  );
}
export function Chips({ value, options, onChange }: { value: string; options: [string, string][]; onChange: (v: string) => void }) {
  return <View style={styles.wrap}>{options.map(([v, l]) => <Pill key={v} on={value === v} label={l} onPress={() => onChange(v)} />)}</View>;
}
export function Pill({ label, on, onPress }: { label: string; on?: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: !!on }} style={[styles.pill, { borderColor: on ? colors.primary : colors.border, backgroundColor: on ? colors.primary : colors.surface }]}>
      <Text variant="caption" weight="600" style={{ color: on ? colors.onPrimary : colors.text }}>{label}</Text>
    </Pressable>
  );
}
/** A closed-by-default fold for the technical part of a step, so the plain choices come first. */
export function Advanced({ label = 'Advanced', startOpen, children }: { label?: string; startOpen?: boolean; children: ReactNode }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(!!startOpen);
  return (
    <View style={{ gap: 6 }}>
      <Pressable onPress={() => setOpen((o) => !o)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start', paddingVertical: 4 }}>
        {open ? <ChevronDown size={14} color={colors.textMuted} /> : <ChevronRight size={14} color={colors.textMuted} />}
        <Text variant="caption" weight="600" tone="muted">{label}</Text>
      </Pressable>
      {open ? children : null}
    </View>
  );
}
function SmallBtn({ label, onPress }: { label: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={[styles.small, { backgroundColor: colors.primarySoft }]}>
      <Text variant="micro" weight="700" tone="primary">{label}</Text>
    </Pressable>
  );
}
function AddLink({ label, onPress }: { label: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4 }}>
      <Plus size={14} color={colors.primaryText} />
      <Text variant="caption" tone="primary" weight="600">{label}</Text>
    </Pressable>
  );
}
const IconBtn = ({ onPress, label, children }: { onPress: () => void; label?: string; children: ReactNode }) => <Pressable onPress={onPress} hitSlop={6} accessibilityRole="button" accessibilityLabel={label} {...(label && Platform.OS === 'web' ? ({ title: label } as object) : {})} style={{ padding: 4 }}>{children}</Pressable>;
function FootBtn({ icon, label, onPress, danger }: { icon: ReactNode; label: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 }}>
      {icon}
      <Text variant="caption" weight="600" tone={danger ? 'danger' : 'default'}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  testBtn: { alignSelf: 'flex-start', backgroundColor: '#0891B2', borderRadius: 9, paddingHorizontal: 14, paddingVertical: 8 },
  dataBox: { borderWidth: 1, borderRadius: 12, padding: 8, gap: 8 },
  dataRow: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 9, paddingHorizontal: 10, paddingVertical: 7 },
  icon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  section: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 10 },
  box: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15, textAlignVertical: 'top' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  pill: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, minHeight: 34, justifyContent: 'center' },
  small: { borderRadius: 8, paddingHorizontal: 12, paddingVertical: 8, minHeight: 34, justifyContent: 'center' },
  pick: { borderWidth: 1, borderRadius: 10, padding: 10 },
  cond: { borderWidth: 1, borderRadius: 10, padding: 10, gap: 8 },
  footer: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 10, gap: 2 },
});

/** Flatten a JSON reply into pickable `path = value` rows (first 40, arrays: first 3 items). */
function flattenJson(v: unknown, prefix = '', out: { path: string; value: string }[] = [], depth = 0): { path: string; value: string }[] {
  if (out.length >= 40 || depth > 4) return out;
  if (Array.isArray(v)) v.slice(0, 3).forEach((x, i) => flattenJson(x, prefix ? `${prefix}.${i}` : String(i), out, depth + 1));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v as Record<string, unknown>)) flattenJson(x, prefix ? `${prefix}.${k}` : k, out, depth + 1);
  else if (prefix) out.push({ path: prefix, value: String(v ?? '') });
  return out;
}
const RESERVED = new Set(['name', 'first_name', 'number', 'phone', 'now', 'today', 'last_message']);
const fieldFromPath = (path: string) => {
  const f = path.split('.').filter((x) => !/^\d+$/.test(x)).slice(-2).join('_').toLowerCase().replace(/[^a-z0-9_]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'value';
  return RESERVED.has(f) ? `reply_${f}` : f;
};

/** What happened the last times this step ran, so an empty value can be traced. */
function StepRuns({ botId, stepId }: { botId: string; stepId: string }) {
  const { colors } = useTheme();
  const { channelId } = useWhatsAppConfig();
  const f = { bot: botId, step: stepId, limit: 5 };
  const q = useQuery({ queryKey: runKeys.list(channelId, f), queryFn: () => listRuns(channelId!, f), enabled: !!channelId, staleTime: 15000 });
  const rows = q.data?.rows ?? [];
  const tone = (s: string) => (s === 'success' ? colors.success : s === 'failed' ? colors.danger : s === 'partial' ? colors.warning : colors.textMuted);
  return (
    <Section title="Recent runs of this step" right={<Pressable onPress={() => router.push(`/(app)/bots/runs?bot=${botId}&step=${stepId}`)}><Text variant="micro" tone="primary" weight="700">See all</Text></Pressable>}>
      {q.isLoading ? <Text variant="micro" tone="muted">Loading…</Text> : rows.length ? rows.map((r) => (
        <View key={r.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: tone(r.status) }} />
          <Text variant="caption" weight="600" style={{ flex: 1 }} numberOfLines={1}>{r.name || `+${r.n}`}</Text>
          <Text variant="micro" tone="muted">{new Date(r.at).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</Text>
        </View>
      )) : <Text variant="micro" tone="muted">This step hasn’t run yet. Once it has, its latest runs show here, and “See all” opens exactly what it sent and received for each contact.</Text>}
      {rows.find((r) => r.error) ? <Text variant="micro" style={{ color: colors.danger }}>{rows.find((r) => r.error)?.error}</Text> : null}
    </Section>
  );
}


// ---------- Meta catalogue: connect it and pick products by tapping ----------
function CatalogPanel({ catalogId, multi, selected, onCatalog, onProducts }: { catalogId: string; multi: boolean; selected: string[]; onCatalog: (id: string) => void; onProducts: (ids: string[]) => void }) {
  const { colors } = useTheme();
  const { channelId } = useWhatsAppConfig();
  const [busy, setBusy] = useState(false);
  const cq = useQuery({ queryKey: ['bots', 'catalog', channelId], queryFn: () => getCatalog(channelId!), enabled: !!channelId });
  const activeId = catalogId || cq.data?.connected?.id || '';
  const pq = useQuery({ queryKey: ['bots', 'catalog', channelId, activeId, 'products'], queryFn: () => catalogProducts(channelId!, activeId), enabled: !!channelId && !!activeId });
  const connected = cq.data?.connected?.id;
  const login = cq.data?.login;
  const fbLogin = async () => {
    if (!channelId || !login?.appId) { toast('Facebook login is not set up on the server yet'); return; }
    setBusy(true);
    try {
      const state = `meta:${Math.random().toString(36).slice(2, 10)}`;
      const code = await oauthPopup(facebookLoginUrl(login.appId, state, login.configId), state);
      await catalogOauth(channelId, code, oauthRedirect());
      await cq.refetch();
      toast('Facebook connected for catalogues');
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not connect Facebook'); }
    setBusy(false);
  };
  const use = async (id: string) => {
    if (!channelId) return;
    setBusy(true);
    try {
      const r = connected !== id ? await connectCatalog(channelId, id) : { ok: true, manual: false };
      onCatalog(id);
      await cq.refetch();
      toast(r.manual ? 'Catalogue chosen. Meta won’t let us attach it to this number from here: connect it once in WhatsApp Manager → Catalogue.' : 'Catalogue connected to this number');
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not connect the catalogue'); }
    setBusy(false);
  };
  return (
    <View style={[styles.pick, { borderColor: colors.border, backgroundColor: colors.surface, gap: 8 }]}>
      <Row><BrandLogo brand="meta" size={26} /><Text variant="caption" weight="700">Your Meta catalogue</Text></Row>
      {cq.isLoading ? <Hint>Looking for your catalogues…</Hint> : null}
      {cq.isSuccess && login?.connected && login.limited ? <Hint>Meta is limiting requests for this app right now, so your catalogues can’t load yet. Wait about 10 minutes, then tap Refresh.</Hint> : null}
      {cq.isSuccess ? (login?.connected ? (
        <Row><Text variant="micro" tone="muted" style={{ flex: 1 }}>{`Facebook connected${login.user ? ` as ${login.user}` : ''}`}</Text><SmallBtn label="Disconnect" onPress={() => { if (channelId) void catalogLogout(channelId).then(() => cq.refetch()); }} /></Row>
      ) : (
        <>
          <SmallBtn label="Connect with Facebook" onPress={() => void fbLogin()} />
          <Hint>{login?.error ? `${login.error} Connect again.` : login?.limited ? 'Meta is limiting requests for a few minutes. Your catalogues will load again shortly.' : 'Opens Facebook so you can share your catalogue. Until Meta approves the catalogue permission for this app, only people with a role on the app can use it.'}</Hint>
        </>
      )) : null}
      {cq.data?.available.length ? (
        <View style={{ gap: 6 }}>
          {cq.data.available.map((c) => (
            <Pressable key={c.id} onPress={() => void use(c.id)} disabled={busy} style={[styles.pick, { borderColor: activeId === c.id ? colors.primary : colors.border, backgroundColor: activeId === c.id ? colors.primarySoft : colors.surface }]}>
              <Text variant="caption" weight="600">{c.name}</Text>
              <Text variant="micro" tone="muted">{connected === c.id ? 'Connected to this number' : 'Tap to connect to this number'}{c.count != null ? ` · ${c.count} products` : ''}</Text>
            </Pressable>
          ))}
        </View>
      ) : cq.isSuccess ? (
        <View style={{ gap: 6 }}>
          <Hint>{cq.data?.note === 'gateway_limited' ? 'This number is connected through a partner panel that does not let us read or change its catalogue from here. Connect the catalogue once in Meta, then paste its id (and the product ids) below.' : cq.data?.note ? `Meta says: ${cq.data.note}` : 'No catalogue found for this number yet.'}</Hint>
          <Hint>{'1. Open Meta Commerce Manager and create a catalogue (or pick yours); add your products.\n2. In WhatsApp Manager → Catalogue (or Commerce Manager → Settings → WhatsApp), connect the catalogue to this number and switch on “Show catalogue”.\n3. Copy the catalogue id and each product’s “Content ID”, and paste them in the boxes below.'}</Hint>
          <SmallBtn label="Open Meta Commerce Manager" onPress={() => void Linking.openURL('https://business.facebook.com/commerce/')} />
        </View>
      ) : null}
      <SmallBtn label="Refresh" onPress={() => void cq.refetch()} />
      {pq.isLoading ? <Hint>Loading products…</Hint> : null}
      {pq.data?.products.length ? (
        <>
          <Text variant="micro" tone="muted">{multi ? 'Tap the products to show (up to 30)' : 'Tap the product to show'}</Text>
          <View style={styles.wrap}>
            {pq.data.products.map((p) => {
              const on = selected.includes(p.id);
              return (
                <Pressable key={p.id} onPress={() => onProducts(multi ? (on ? selected.filter((x) => x !== p.id) : [...selected, p.id].slice(0, 30)) : on ? [] : [p.id])} style={[styles.pick, { borderColor: on ? colors.primary : colors.border, backgroundColor: on ? colors.primarySoft : colors.surface, minWidth: 120 }]}>
                  <Text variant="micro" weight="700" numberOfLines={1}>{p.name}</Text>
                  <Text variant="micro" tone="muted" numberOfLines={1}>{p.price ?? ''}</Text>
                </Pressable>
              );
            })}
          </View>
        </>
      ) : null}
    </View>
  );
}

// ---------- AI data collector ----------
function CollectEditor({ step, fields, onChange }: { step: Extract<Step, { type: 'question' }>; fields: string[]; onChange: (s: Step) => void }) {
  const { colors } = useTheme();
  const list = step.fields ?? [];
  const set = (n: typeof list) => onChange({ ...step, fields: n });
  return (
    <View style={{ gap: 8 }}>
      <Hint>The customer can answer in their own words, in one message or several. The AI picks out each detail and the bot keeps asking only for what is still missing. It moves on when everything is filled. Details you already know (from an earlier step) are not asked again.</Hint>
      {list.map((f, i) => (
        <View key={i} style={{ gap: 6 }}>
          <Row>
            <Box value={f.label} placeholder="What to ask for, e.g. City" style={{ flex: 1 }} onChangeText={(label) => set(list.map((x, k) => (k === i ? { ...x, label, key: x.key || label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') } : x)))} />
            <Box value={f.key} placeholder="field name" style={{ width: 120 }} onChangeText={(key) => set(list.map((x, k) => (k === i ? { ...x, key: key.toLowerCase().replace(/[^a-z0-9_]+/g, '_') } : x)))} />
            <Pressable onPress={() => set(list.filter((_, k) => k !== i))} hitSlop={8}><Trash2 size={15} color={colors.danger} /></Pressable>
          </Row>
        </View>
      ))}
      {list.length < 12 ? <AddLink label="Add a detail to collect" onPress={() => set([...list, { key: '', label: '' }])} /> : null}
      <Chips value="" options={[['name', 'Name'], ['city', 'City'], ['budget', 'Budget'], ['email', 'Email'], ['phone', 'Phone'], ['requirement', 'Requirement']]} onChange={(k) => !list.find((x) => x.key === k) && set([...list, { key: k, label: k[0].toUpperCase() + k.slice(1) }])} />
      <Box value={step.ask ?? ''} placeholder="When something is missing, say (use {missing}), e.g. Thanks! I still need your {missing}." multiline onChangeText={(ask) => onChange({ ...step, ask })} />
      <Hint>The collected details are saved as fields ({fields.length ? 'for example {{city}}' : '{{field}}'}) and usable in every later step. Needs the AI assistant set up in Connections; without it, each reply fills the next missing detail as typed.</Hint>
    </View>
  );
}

// ---------- Carousel message ----------
function CarouselItemEditor({ item, fields, onChange }: { item: Extract<MessageItem, { kind: 'carousel' }>; fields: string[]; onChange: (t: MessageItem) => void }) {
  const { colors } = useTheme();
  const { channelId } = useWhatsAppConfig();
  const tq = useTemplates(channelId, 'approved');
  const [open, setOpen] = useState(!item.name);
  const mq = useQuery({ queryKey: ['bots', 'carousel-templates', channelId], queryFn: () => listCarouselTemplates(channelId!), enabled: !!channelId, staleTime: 30000 });
  const list = useMemo(() => {
    const fromGateway = (tq.data ?? []).filter((t) => ((t.components ?? []) as Comp[]).some((c) => (c as { type: string }).type === 'CAROUSEL'));
    const seen = new Set(fromGateway.map((t) => `${t.name}|${t.language}`));
    const fromMeta = (mq.data?.templates ?? []).filter((t) => !seen.has(`${t.name}|${t.language}`)) as unknown as typeof fromGateway;
    return [...fromMeta, ...fromGateway];
  }, [tq.data, mq.data]);
  type CC = { type: string; text?: string; cards?: { components: Comp[] }[] };
  const pick = (t: NonNullable<typeof tq.data>[number]) => {
    const comps = (t.components ?? []) as unknown as CC[];
    const body = comps.find((c) => c.type === 'BODY');
    const cards = comps.find((c) => c.type === 'CAROUSEL')?.cards ?? [];
    onChange({
      ...item, name: t.name, language: t.language, preview: body?.text ?? '',
      params: Array.from({ length: blanks(body?.text) }, (_, k) => item.params?.[k] ?? (k === 0 ? '{{first_name}}' : '')),
      cards: cards.map((c, k) => {
        const cb = c.components.find((x) => x.type === 'BODY');
        const bt = c.components.find((x) => x.type === 'BUTTONS')?.buttons ?? [];
        const old = item.cards[k];
        return { id: old?.id ?? uid('k'), image: old?.image ?? '', video: c.components.some((x) => x.type === 'HEADER' && x.format === 'VIDEO'), params: Array.from({ length: blanks(cb?.text) }, (_, j) => old?.params?.[j] ?? ''), buttonParams: bt.map((b, j) => (b.type === 'URL' && blanks(b.url) ? old?.buttonParams?.[j] ?? '' : '')) };
      }),
    });
    setOpen(false);
  };
  const tpl = list.find((t) => t.name === item.name && t.language === item.language);
  const setCard = (i: number, p: Partial<CarouselCard>) => onChange({ ...item, cards: item.cards.map((c, k) => (k === i ? { ...c, ...p } : c)) });
  return (
    <View style={{ gap: 8 }}>
      {item.name && !open ? (
        <Pressable onPress={() => setOpen(true)} style={[styles.pick, { borderColor: colors.primary, backgroundColor: colors.primarySoft }]}>
          <Text variant="bodyStrong">{nice(item.name)}</Text>
          <Text variant="micro" tone="muted">{item.language} · {item.cards.length} cards · tap to change</Text>
        </Pressable>
      ) : (
        <>
          {list.length ? list.map((t) => (
            <Pressable key={t.id} onPress={() => pick(t)} style={[styles.pick, { borderColor: colors.border, backgroundColor: colors.surface }]}>
              <Text variant="caption" weight="600">{nice(t.name)}</Text>
              <Text variant="micro" tone="muted">carousel · {t.language}</Text>
            </Pressable>
          )) : <Hint>{tq.isLoading ? 'Loading templates…' : 'No approved carousel template yet. Create one (Meta reviews it, usually within minutes to a day), then it appears here.'}</Hint>}
          <SmallBtn label="Refresh the list" onPress={() => { void tq.refetch(); void mq.refetch(); }} />
          <SmallBtn label="Create a carousel template" onPress={() => router.push('/(app)/bots/carousel-template' as never)} />
        </>
      )}
      {tpl || item.cards.length ? (
        <>
          {item.preview ? <Text variant="micro" tone="muted" numberOfLines={3}>{item.preview}</Text> : null}
          {(item.params ?? []).map((p, k) => (
            <TextWithFields key={k} value={p} placeholder={`Text blank {{${k + 1}}}`} fields={fields} onChange={(v) => onChange({ ...item, params: (item.params ?? []).map((x, j) => (j === k ? v : x)) })} />
          ))}
          {item.cards.map((c, i) => (
            <View key={c.id} style={[styles.pick, { borderColor: colors.border, backgroundColor: colors.surface, gap: 6 }]}>
              <Text variant="caption" weight="700">Card {i + 1}</Text>
              <MediaUpload format={c.video ? 'VIDEO' : 'IMAGE'} url={c.image} onChange={(image) => setCard(i, { image })} />
              {(c.params ?? []).map((p, j) => <Box key={j} value={p} placeholder={`Card text blank {{${j + 1}}}`} onChangeText={(v) => setCard(i, { params: (c.params ?? []).map((x, k) => (k === j ? v : x)) })} />)}
              {(c.buttonParams ?? []).map((p, j) => (p !== undefined && tplBtnIsUrl(tpl, i, j) ? <Box key={`b${j}`} value={p} placeholder="Link ending for the button (the part after the fixed address)" onChangeText={(v) => setCard(i, { buttonParams: (c.buttonParams ?? []).map((x, k) => (k === j ? v : x)) })} /> : null))}
            </View>
          ))}
          <Hint>Each card needs its own picture or video link (https). Cards can be up to 10; WhatsApp shows them side by side.</Hint>
        </>
      ) : null}
    </View>
  );
}
function tplBtnIsUrl(tpl: { components?: unknown } | undefined, card: number, btn: number): boolean {
  const car = ((tpl?.components ?? []) as { type: string; cards?: { components: { type: string; buttons?: { type: string; url?: string }[] }[] }[] }[]).find((c) => c.type === 'CAROUSEL');
  const b = car?.cards?.[card]?.components.find((c) => c.type === 'BUTTONS')?.buttons?.[btn];
  return b?.type === 'URL' && blanks(b.url) > 0;
}

/** Move on the board: a board is a dropdown CRM field, its columns are the choices. */
function BoardMove({ a, onChange }: { a: Extract<ActionItem, { kind: 'board' }>; onChange: (a: ActionItem) => void }) {
  const { boards, isLoading } = useBoards();
  const board = boards.find((b) => b.slug === a.field);
  if (isLoading) return <Hint>Loading your boards…</Hint>;
  if (!boards.length) return <Hint>You have no board yet. Make one on the Board page (a board is a dropdown field with columns), then come back.</Hint>;
  return (
    <>
      <Hint>Which board</Hint>
      <View style={styles.wrap}>{boards.map((b) => <Pill key={b.slug} on={a.field === b.slug} label={b.label} onPress={() => onChange({ ...a, field: b.slug, boardLabel: b.label, column: '' })} />)}</View>
      {board ? (
        <>
          <Hint>Move the lead to this column</Hint>
          <View style={styles.wrap}>{board.options.map((c) => <Pill key={c} on={a.column === c} label={c} onPress={() => onChange({ ...a, column: c })} />)}</View>
        </>
      ) : null}
      <Hint>The contact’s card moves to this column on the board, the same as dragging it there yourself.</Hint>
    </>
  );
}
