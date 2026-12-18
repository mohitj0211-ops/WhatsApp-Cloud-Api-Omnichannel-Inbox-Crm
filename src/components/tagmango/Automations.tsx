/** "When this happens in TagMango, send this WhatsApp template." Plus the log of what went out. */
import { ListSkeleton } from '@/components/ListSkeleton';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Card, Input, Text } from '@/components/ui';
import { TM, TmButton as Button, TmChip as Chip, TmLoading as Loading, TmDrawer as Sheet } from './tm';
import { confirmAction, showAlert } from '@/lib/dialog';
import { toast } from '@/lib/toast';
import {
  TM_EVENT_LABEL, tmCancelJob, tmJobs, tmKeys, tmRemoveRule, tmRetryJobs, tmRules, tmSaveRule, tmTestRule, tmToggleRule, tmWebinars,
  type TmRule, type TmTemplateRef,
} from '@/services/tagmango';
import { TemplateBlock } from './Template';
import { ago, PickField, Section, useTmChannel } from './ui';

const RECIPES = [
  { name: 'Confirmation on purchase', event: 'order.created.completed', delayMin: 0, hint: 'Thank new customers and tell them what happens next.' },
  { name: 'Reminder one day before expiry', event: 'subscription.expiring.1day', delayMin: 0, hint: 'A day before a paid service ends, invite them to renew.' },
  { name: 'Incomplete order', event: 'order.created.initiated', delayMin: 30, hint: 'They started checkout but did not pay: send the link again.' },
  { name: 'Failed order', event: 'order.created.failed', delayMin: 60, hint: 'An hour after a payment fails, help them try again.' },
  { name: 'Zoom session created', event: 'webinar.created.all', delayMin: 0, hint: 'Send the joining link when someone is added to a session.' },
  { name: 'Zoom joining link on registration', event: 'webinar.registered', delayMin: 0, hint: 'Someone registers for a session: send the joining link at once.' },
  { name: 'Zoom reminder: 24 hours before', event: 'webinar.reminder.1day', delayMin: 0, hint: 'A day-before reminder for registrants.' },
  { name: 'Zoom reminder: 30 minutes before', event: 'webinar.reminder.30min', delayMin: 0, hint: 'Nudge registrants shortly before the session starts.' },
  { name: 'Zoom reminder: 15 minutes before', event: 'webinar.reminder.15min', delayMin: 0, hint: 'Last call just before the session.' },
  { name: 'Zoom follow-up: 15 minutes after', event: 'webinar.completed.all', delayMin: 15, hint: 'After the session ends, share the replay or next step.' },
  { name: 'Win-back: 24 hours after expiry', event: 'subscription.expired', delayMin: 1440, hint: 'A day after a subscription ends, invite them back.' },
  { name: 'Course 10% done', event: 'course.completed.10', delayMin: 0, hint: 'Encourage them after a first start.' },
  { name: 'Course 50% done', event: 'course.completed.50', delayMin: 0, hint: 'Halfway there: keep them going.' },
  { name: 'Course finished', event: 'course.completed.100', delayMin: 0, hint: 'Congratulate and offer the next course.' },
  { name: 'Welcome new sign-up', event: 'user.signup', delayMin: 0, hint: 'Greet anyone who signs up, even before they buy.' },
  { name: 'Refund started', event: 'order.refund.initiated', delayMin: 0, hint: 'Let them know the refund is on its way.' },
];
const DELAYS = [{ v: 0, l: 'Right away' }, { v: 5, l: '5 min' }, { v: 60, l: '1 hour' }, { v: 1440, l: '1 day' }];
const NEEDS_SERVICE = (e: string) => e.startsWith('order.') || e === 'subscription.expired' || e === 'account.free-mango-subscribed';
const NEEDS_WEBINAR = (e: string) => e.startsWith('webinar.');
const NEEDS_COURSE = (e: string) => e.startsWith('course.');
type Draft = { id?: string; name: string; event: string; service: string; webinar: string; course: string; delayMin: number; template: TmTemplateRef | null };
const blank = (): Draft => ({ name: '', event: 'order.created.completed', service: '', webinar: '', course: '', delayMin: 0, template: null });

export function AdvancedAutomations({ seed }: { seed: Partial<Draft> | null }) {
  const channelId = useTmChannel();
  const qc = useQueryClient();
  const rules = useQuery({ queryKey: tmKeys.rules(channelId), queryFn: () => tmRules(channelId!), enabled: !!channelId, refetchInterval: 20000 });
  const jobs = useQuery({ queryKey: tmKeys.jobs(channelId), queryFn: () => tmJobs(channelId!), enabled: !!channelId, refetchInterval: 8000 });
  const webs = useQuery({ queryKey: tmKeys.webinars(channelId), queryFn: () => tmWebinars(channelId!), enabled: !!channelId });
  const [draft, setDraft] = useState<Draft | null>(() => (seed ? { ...blank(), ...seed } : null));
  const [test, setTest] = useState<{ rule: TmRule; number: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const reload = () => void qc.invalidateQueries({ queryKey: ['tm', channelId] });

  const edit = (r: TmRule) => setDraft({ id: r.id, name: r.name, event: r.event, service: r.match.service, webinar: r.match.webinar, course: r.match.course, delayMin: r.delayMin, template: r.template });
  const save = async () => {
    if (!draft?.template || !channelId) return;
    setBusy(true);
    try {
      await tmSaveRule(channelId, { id: draft.id, name: draft.name.trim() || TM_EVENT_LABEL[draft.event] || draft.event, event: draft.event, match: { service: draft.service, webinar: draft.webinar, course: draft.course }, delayMin: draft.delayMin, template: draft.template });
      toast('Automation saved. It is OFF until you switch it on.'); setDraft(null); reload();
    } catch (e) { void showAlert('Not saved', e instanceof Error ? e.message : 'Try again'); }
    setBusy(false);
  };
  const sendTest = async () => {
    if (!test || !channelId) return;
    setBusy(true);
    try { await tmTestRule(channelId, test.rule.id, test.number.trim()); toast('Test message sent'); setTest(null); reload(); }
    catch (e) { void showAlert('Test not sent', e instanceof Error ? e.message : 'Try again'); }
    setBusy(false);
  };

  const list = rules.data?.rows ?? [];
  const jl = jobs.data?.rows ?? [];
  const failed = jl.filter((j) => j.status === 'failed').length;
  return (
    <View style={{ gap: 16 }}>
      <Section title="Automations" right={list.length ? <Button size="sm" title="New automation" onPress={() => setDraft(blank())} /> : undefined}>
        {rules.isLoading ? <ListSkeleton /> : list.length === 0 ? (
          <Text tone="muted">Nothing set up yet. Pick a ready-made automation below, choose an approved template and turn it ON yourself. Nothing is sent until you do.</Text>
        ) : list.map((r) => (
          <Card key={r.id} style={{ gap: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <View style={{ flex: 1 }}>
                <Text weight="700">{r.name}</Text>
                <Text variant="caption" tone="muted">When: {TM_EVENT_LABEL[r.event] ?? r.event}{r.match.service ? ` · ${r.match.service}` : ''}{r.match.webinar ? ' · one session' : ''}{r.match.course ? ` · ${r.match.course}` : ''}</Text>
                <Text variant="caption" tone="muted">Send: {r.template.name}{r.delayMin ? ` · after ${r.delayMin >= 1440 ? `${r.delayMin / 1440} day` : r.delayMin >= 60 ? `${r.delayMin / 60} h` : `${r.delayMin} min`}` : ''}</Text>
              </View>
              <Chip label={r.on ? 'ON' : 'OFF'} tone={r.on ? 'success' : 'neutral'} onPress={async () => { await tmToggleRule(channelId!, r.id, !r.on); reload(); }} />
            </View>
            {r.stats ? <Text variant="caption" tone="faint">{r.stats.sent} sent · {r.stats.queued} waiting · {r.stats.failed} failed · {r.stats.skipped} skipped</Text> : null}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button size="sm" variant="secondary" title="Edit" onPress={() => edit(r)} />
              <Button size="sm" variant="secondary" title="Send a test" onPress={() => setTest({ rule: r, number: '' })} />
              <Button size="sm" variant="ghost" title="Delete" onPress={async () => {
                if (!(await confirmAction({ title: `Delete “${r.name}”?`, message: 'It stops sending. Messages already sent stay in the log.', confirmText: 'Delete', cancelText: 'Cancel', destructive: true }))) return;
                await tmRemoveRule(channelId!, r.id); reload();
              }} />
            </View>
          </Card>
        ))}
      </Section>
      <Section title="Ready-made automations">
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
          {RECIPES.map((r) => {
            const have = list.filter((x) => x.event === r.event).length;
            return (
              <Pressable key={r.name} onPress={() => setDraft({ ...blank(), name: r.name, event: r.event, delayMin: r.delayMin })} style={{ flexGrow: 1, flexBasis: 260, padding: 14, gap: 6, borderRadius: 16, borderWidth: 1, borderColor: 'rgba(128,128,128,0.25)' }}>
                <Text weight="700">{r.name}</Text>
                <Text variant="caption" tone="muted">{r.hint}</Text>
                <Text variant="caption" weight="700" style={{ color: TM.orangeDark }}>{have ? `${have} set up · add another →` : 'Set this up →'}</Text>
              </Pressable>
            );
          })}
        </View>
      </Section>

      <Section title="What went out" right={failed ? <Button size="sm" variant="secondary" title={`Retry ${failed} failed`} onPress={async () => { const r = await tmRetryJobs(channelId!); toast(`${r.retried} queued again`); reload(); }} /> : undefined}>
        {jl.length === 0 ? <Text tone="muted">Nothing sent yet.</Text> : (
          <Card padded={false}>
            {jl.slice(0, 40).map((j) => (
              <View key={j.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 12 }}>
                <View style={{ flex: 1 }}>
                  <Text weight="600" numberOfLines={1}>{j.name || `+${j.n}`}</Text>
                  <Text variant="caption" tone="muted" numberOfLines={1}>{j.by} · {j.err ? j.err : ago(j.at ?? j.due)}</Text>
                </View>
                <Chip label={j.status} tone={j.status === 'sent' ? 'success' : j.status === 'failed' ? 'danger' : j.status === 'queued' ? 'warning' : 'neutral'} small />
                {j.status === 'queued' ? <Button size="sm" variant="ghost" title="Cancel" onPress={async () => { await tmCancelJob(channelId!, j.id); reload(); }} /> : null}
              </View>
            ))}
          </Card>
        )}
      </Section>

      <Sheet open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? 'Edit automation' : 'New automation'}
        footer={<Button title="Save" onPress={save} loading={busy} disabled={!draft?.template} />}>
        {draft ? (
          <View style={{ gap: 14 }}>
            <Input label="Name (optional)" value={draft.name} onChangeText={(name) => setDraft({ ...draft, name })} placeholder="e.g. Zoom joining link" />
            <PickField label="When this happens" value={draft.event} placeholder="Choose" clearLabel=""
              options={Object.entries(TM_EVENT_LABEL).filter(([k]) => k !== 'user.deleted').map(([value, label]) => ({ value, label }))}
              onPick={(event) => setDraft({ ...draft, event: event || draft.event })} />
            {NEEDS_SERVICE(draft.event) ? <Input label="Only for this service (optional)" value={draft.service} onChangeText={(service) => setDraft({ ...draft, service })} placeholder="Exact service name, empty = any" /> : null}
            {NEEDS_COURSE(draft.event) ? <Input label="Only for this course (optional)" value={draft.course} onChangeText={(course) => setDraft({ ...draft, course })} placeholder="Course name, empty = any" /> : null}
            {NEEDS_WEBINAR(draft.event) ? (
              <PickField label="Only for this Zoom session (optional)" value={draft.webinar} placeholder="Any session" clearLabel="Any session"
                options={(webs.data?.rows ?? []).map((w) => ({ value: w.id, label: w.title || w.id }))} onPick={(webinar) => setDraft({ ...draft, webinar })} />
            ) : null}
            <View style={{ gap: 6 }}>
              <Text variant="caption" weight="700">Send after</Text>
              <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
                {DELAYS.map((d) => <Chip key={d.v} label={d.l} selected={draft.delayMin === d.v} onPress={() => setDraft({ ...draft, delayMin: d.v })} small />)}
              </View>
            </View>
            <TemplateBlock channelId={channelId} value={draft.template} onChange={(template) => setDraft({ ...draft, template })} />
          </View>
        ) : null}
      </Sheet>

      <Sheet open={!!test} onClose={() => setTest(null)} title="Send a test" subtitle="Goes to one number you choose, with sample values filled in."
        footer={<Button title="Send test" onPress={sendTest} loading={busy} disabled={(test?.number.replace(/\D/g, '').length ?? 0) < 8} />}>
        <Input label="WhatsApp number with country code" value={test?.number ?? ''} onChangeText={(number) => test && setTest({ ...test, number })} keyboardType="phone-pad" placeholder="919876543210" />
      </Sheet>
    </View>
  );
}
