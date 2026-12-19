/** Bots: every bot on the channel with its status and numbers; start a new one from a template. */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { FolderInput, BarChart3, Mail, BookmarkPlus, List as ListIcon, ArrowRightLeft, Bot as BotIcon, Copy, History, Lock, LockOpen, MoreHorizontal, Plug, Plus, Power, Search, Sparkles, Trash2, X } from 'lucide-react-native';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Button, Screen, Skeleton, Text } from '@/components/ui';
import { TRIGGER_DEF } from '@/components/bots/catalog';
import { STARTERS } from '@/lib/botFlow';
import { DescribeBot } from '@/components/bots/PromptBot';
import { confirmAction, showAlert } from '@/lib/dialog';
import { toast } from '@/lib/toast';
import { saveBot, getTemplate, listTemplates, removeTemplate, saveAsTemplate, tplKeys, botKeys, botsEnabled, copyBotTo, createBot, duplicateBot, listBots, lockBot, removeBot, setAllBotsOff, type BotSummary, type Flow } from '@/services/bots';
import { useFields, useWaChannels } from '@/hooks/queries';
import { ChannelSwitcher } from '@/components/channels/ChannelSwitcher';
import { useDesktop } from '@/hooks/useDesktop';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { useAuthStore } from '@/stores/auth';
import { useTheme } from '@/theme/ThemeProvider';


export default function BotsScreen() {
  const { colors } = useTheme();
  const desktop = useDesktop();
  const { channelId, channelName } = useWhatsAppConfig();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: botKeys.list(channelId), queryFn: () => listBots(channelId!), enabled: !!channelId && botsEnabled(), refetchInterval: 30000 });
  const [newOpen, setNewOpen] = useState(false);
  const [menu, setMenu] = useState<BotSummary | null>(null);
  const [find, setFind] = useState('');
  const [copying, setCopying] = useState<BotSummary | null>(null);
  const channels = useWaChannels();
  const [show, setShow] = useState<'all' | 'live' | 'test' | 'off'>('all');
  const [sort, setSort] = useState<'recent' | 'name' | 'busy'>('recent');
  const [folder, setFolder] = useState<string | null>(null);
  const [moreOpen, setMoreOpen] = useState(false);
  const pageLinks: { label: string; icon: (c: string) => React.ReactNode; go: () => void }[] = [
    { label: 'Run history', icon: (c) => <History size={18} color={c} />, go: () => router.push('/(app)/bots/runs') },
    { label: 'Bot numbers', icon: (c) => <BarChart3 size={18} color={c} />, go: () => router.push('/(app)/bots/usage' as never) },
    { label: 'Results (bots and AI agents)', icon: (c) => <BarChart3 size={18} color={c} />, go: () => router.push('/(app)/agents/results' as never) },
    { label: 'Email for bots', icon: (c) => <Mail size={18} color={c} />, go: () => router.push('/(app)/bots/email' as never) },
    { label: 'Lists (coupons, slots)', icon: (c) => <ListIcon size={18} color={c} />, go: () => router.push('/(app)/bots/lists' as never) },
    { label: 'Connections', icon: (c) => <Plug size={18} color={c} />, go: () => router.push('/(app)/bots/meta') },
  ];
  const [organise, setOrganise] = useState<BotSummary | null>(null);
  const refresh = () => void qc.invalidateQueries({ queryKey: botKeys.list(channelId) });

  const allOff = async () => {
    const off = !q.data?.off;
    const ok = await confirmAction({
      title: off ? 'Pause every bot?' : 'Resume bots?',
      message: off ? 'No bot on this channel answers anyone until you resume. Their settings stay as they are.' : 'Bots that are switched on start answering again.',
      confirmText: off ? 'Pause all' : 'Resume',
      cancelText: 'Cancel',
      destructive: off,
    });
    if (!ok) return;
    await setAllBotsOff(channelId!, off).catch((e: Error) => showAlert('Failed', e.message));
    refresh();
  };

  const all = q.data?.rows ?? [];
  const fq = find.trim().toLowerCase();
  const folders = [...new Set(all.map((b) => b.folder ?? '').filter(Boolean))].sort();
  const rows = all
    .filter((b) => show === 'all' || (show === 'off' ? !b.enabled : b.enabled && b.mode === show))
    .filter((b) => folder === null || (b.folder ?? '') === folder)
    .filter((b) => !fq || `${b.name} ${(b.labels ?? []).join(' ')} ${b.triggers.keywords.flatMap((k) => k.words).join(' ')}`.toLowerCase().includes(fq))
    .sort((a, b) => (sort === 'name' ? a.name.localeCompare(b.name) : sort === 'busy' ? b.started - a.started : b.updatedAt - a.updatedAt));

  // No WhatsApp number yet: nothing can be built, so say what to do first instead of a "New bot" that can't work.
  if (!channelId) {
    return (
      <Screen title="Bots" subtitle="Automatic replies on WhatsApp" hero back={false} scroll maxWidth={1100}>
        <View style={{ gap: 14, marginTop: 8 }}>
          {(channels.data ?? []).length ? <ChannelSwitcher /> : null}
          <View style={[styles.card, { maxWidth: 560, alignSelf: 'center', alignItems: 'center', backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={[styles.ic, { backgroundColor: colors.primarySoft }]}><Plug size={20} color={colors.primary} /></View>
            <Text variant="h3" center>{(channels.data ?? []).length ? 'Choose your WhatsApp number' : 'Connect your WhatsApp number first'}</Text>
            <Text variant="caption" tone="muted" center>{(channels.data ?? []).length ? 'Pick the number above that your bots should answer on.' : 'Bots reply to your customers from your WhatsApp Business number. Connect it once, then come back here to make your first bot.'}</Text>
            {(channels.data ?? []).length ? null : <Button title="Connect WhatsApp number" icon={<Plug size={16} color={colors.onPrimary} />} onPress={() => router.push('/(app)/channels')} />}
          </View>
        </View>
      </Screen>
    );
  }

  return (
    <Screen title="Bots" subtitle={channelName ? `Automatic replies on ${channelName}` : 'Automatic replies on WhatsApp'} hero back={false} scroll maxWidth={1100} onRefresh={() => q.refetch()}
      action={{ label: 'New bot', icon: <Plus size={16} color={desktop ? colors.onPrimary : colors.primaryText} />, onPress: () => setNewOpen(true) }}
      actions={desktop ? pageLinks.map((l) => ({ label: l.label, icon: l.icon(colors.text), onPress: l.go })) : [{ label: 'More', icon: <MoreHorizontal size={18} color={colors.onHero} />, onPress: () => setMoreOpen(true) }]}>
      <View style={{ gap: 14, marginTop: 8 }}>
        <ChannelSwitcher />
        {q.data?.off ? (
          <Pressable onPress={allOff} style={[styles.banner, { backgroundColor: colors.dangerSoft }]}>
            <Power size={16} color={colors.danger} />
            <Text variant="caption" weight="600" tone="danger" style={{ flex: 1 }}>All bots are paused on this channel. Tap to resume.</Text>
          </Pressable>
        ) : null}
        {all.length >= 4 ? (
          <View style={styles.tools}>
            <View style={[styles.findBox, { borderColor: colors.border, backgroundColor: colors.surface }]}>
              <Search size={15} color={colors.textMuted} />
              <TextInput value={find} onChangeText={setFind} placeholder="Find a bot by name or keyword" placeholderTextColor={colors.textFaint} accessibilityLabel="Find a bot" style={{ flex: 1, color: colors.text, paddingVertical: 8, fontSize: 14 }} />
              {find ? <Pressable onPress={() => setFind('')} hitSlop={8} accessibilityLabel="Clear"><X size={15} color={colors.textMuted} /></Pressable> : null}
            </View>
            <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
              {([['all', 'All'], ['live', 'Live'], ['test', 'Test'], ['off', 'Off']] as const).map(([v, l]) => {
                const n = v === 'all' ? all.length : all.filter((b) => (v === 'off' ? !b.enabled : b.enabled && b.mode === v)).length;
                return (
                  <Pressable key={v} onPress={() => setShow(v)} accessibilityRole="button" accessibilityState={{ selected: show === v }} style={[styles.chip, { borderColor: show === v ? colors.primary : colors.border, backgroundColor: show === v ? colors.primarySoft : colors.surface }]}>
                    <Text variant="caption" weight="700" style={{ color: show === v ? colors.primaryText : colors.textMuted }}>{l} {n}</Text>
                  </Pressable>
                );
              })}
              <Pressable onPress={() => setSort((x) => (x === 'recent' ? 'name' : x === 'name' ? 'busy' : 'recent'))} accessibilityRole="button" style={[styles.chip, { borderColor: colors.border, backgroundColor: colors.surface }]}>
                <Text variant="caption" weight="700" tone="muted">Sort: {sort === 'recent' ? 'Recently edited' : sort === 'name' ? 'Name' : 'Most conversations'}</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
        {folders.length ? (
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
            {([[null, 'All folders'], ...folders.map((f) => [f, f]), ['', 'No folder']] as [string | null, string][]).map(([v, l]) => (
              <Pressable key={l} onPress={() => setFolder(v)} accessibilityRole="button" accessibilityState={{ selected: folder === v }} style={[styles.chip, { borderColor: folder === v ? colors.primary : colors.border, backgroundColor: folder === v ? colors.primarySoft : colors.surface }]}>
                <Text variant="caption" weight="700" style={{ color: folder === v ? colors.primaryText : colors.textMuted }}>{v ? `📁 ${l}` : l} {v === null ? all.length : all.filter((b) => (b.folder ?? '') === v).length}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        {q.isError ? (
          <Pressable onPress={() => void q.refetch()} style={[styles.banner, { backgroundColor: colors.dangerSoft }]}>
            <Text variant="caption" weight="600" tone="danger" style={{ flex: 1 }}>{`Your bots couldn't be loaded (${(q.error as Error)?.message || 'no connection'}). Tap to try again.`}</Text>
          </Pressable>
        ) : null}
        {all.length && !rows.length ? <Text tone="muted">No bot matches. Try another word or show All.</Text> : null}
        <View style={styles.grid}>
          <Pressable onPress={() => setNewOpen(true)} style={[styles.card, styles.newCard, { borderColor: colors.primary + '66', backgroundColor: colors.primarySoft }]}>
            <View style={[styles.ic, { backgroundColor: colors.primary }]}><Plus size={20} color={colors.onPrimary} /></View>
            <Text variant="h3" tone="primary">New bot</Text>
            <Text variant="caption" tone="muted" center>Start from a template or a blank canvas</Text>
          </Pressable>
          {rows.map((b) => {
            const st = !b.enabled ? { l: 'Off', c: colors.textFaint } : b.mode === 'live' ? { l: 'Live', c: colors.success } : { l: 'Test', c: colors.warning };
            const words = b.triggers.keywords.flatMap((k) => k.words).filter(Boolean);
            return (
              <Pressable key={b.id} onPress={() => router.push(`/(app)/bots/${b.id}`)} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <View style={[styles.ic, { backgroundColor: colors.primarySoft }]}><BotIcon size={19} color={colors.primary} /></View>
                  <View style={{ flex: 1 }}>
                    <Text variant="h3" numberOfLines={1}>{b.name}</Text>
                    <Text variant="micro" tone="muted">{b.steps} step{b.steps === 1 ? "" : "s"} · {b.publishedAt ? `v${b.version}${b.hasChanges ? ' + unpublished changes' : ''}` : 'never published'}</Text>
                  </View>
                  {b.locked ? <Lock size={14} color={colors.textMuted} accessibilityLabel="Locked" /> : null}
                  <View style={[styles.pill, { backgroundColor: st.c + '22' }]}>
                    <View style={[styles.dot, { backgroundColor: st.c }]} />
                    <Text variant="micro" weight="700" style={{ color: st.c }}>{st.l}</Text>
                  </View>
                  <Pressable onPress={() => setMenu(b)} hitSlop={8}><MoreHorizontal size={18} color={colors.textMuted} /></Pressable>
                </View>
                {(b.labels ?? []).length ? (
                  <View style={styles.words}>
                    {(b.labels ?? []).map((l) => <View key={l} style={[styles.word, { backgroundColor: colors.primarySoft }]}><Text variant="micro" weight="700" tone="primary">{l}</Text></View>)}
                  </View>
                ) : null}
                <View style={styles.words}>
                  {words.length ? words.slice(0, 6).map((w, i) => (
                    <View key={i} style={[styles.word, { backgroundColor: colors.surfaceAlt }]}><Text variant="micro" weight="600">{w}</Text></View>
                  )) : <Text variant="micro" tone="muted">{startsWith(b)}</Text>}
                </View>
                <Progress started={b.started} finished={b.finished} />
              </Pressable>
            );
          })}
        </View>
        {q.data?.rows.length ? (
          <Pressable onPress={allOff} style={{ alignSelf: 'flex-start', flexDirection: 'row', gap: 6, alignItems: 'center', paddingVertical: 6 }}>
            <Power size={14} color={q.data.off ? colors.success : colors.danger} />
            <Text variant="caption" weight="600" tone={q.data.off ? 'success' : 'danger'}>{q.data.off ? 'Resume all bots' : 'Pause all bots on this channel'}</Text>
          </Pressable>
        ) : null}
        {q.isLoading ? (
          <View style={styles.grid}>
            {[0, 1].map((k) => (
              <View key={k} style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border }]}>
                <View style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}><Skeleton h={40} w={40} r={12} /><View style={{ flex: 1, gap: 6 }}><Skeleton h={16} w="60%" /><Skeleton h={11} w="40%" /></View></View>
                <Skeleton h={22} w="50%" r={11} />
                <Skeleton h={8} r={4} />
              </View>
            ))}
          </View>
        ) : null}
        {q.error ? (
          <View style={[styles.banner, { backgroundColor: colors.dangerSoft }]}>
            <Text variant="caption" tone="danger" style={{ flex: 1 }}>Could not load your bots. {(q.error as Error).message}</Text>
            <Button size="sm" variant="secondary" title="Try again" onPress={() => void q.refetch()} />
          </View>
        ) : null}
      </View>

      <Modal visible={!!copying} transparent animationType="fade" onRequestClose={() => setCopying(null)}>
        <Pressable style={[styles.overlay, { backgroundColor: colors.overlay }]} onPress={() => setCopying(null)}>
          <Pressable onPress={() => {}} style={[styles.sheet, { backgroundColor: colors.surface, maxWidth: 420 }]}>
            <Text variant="h3">Copy “{copying?.name}” to…</Text>
            <Text variant="caption" tone="muted">The copy starts switched off. Connections to Google Sheets, Razorpay, Pabbly, ads and teammates are not copied: set them up on that number.</Text>
            {(channels.data ?? []).filter((c) => c.id !== channelId).map((c) => (
              <MenuRow key={c.id} icon={<View style={[styles.dot, { backgroundColor: c.color, width: 10, height: 10, borderRadius: 5 }]} />} label={`${c.name}${c.number ? ` · ${c.number}` : ''}`} onPress={async () => {
                const b = copying!; setCopying(null);
                try { await copyBotTo(channelId!, b.id, c.id); toast(`Copied to ${c.name}. Switch to that number to open it.`); } catch (e) { showAlert('Could not copy', (e as Error).message); }
              }} />
            ))}
          </Pressable>
        </Pressable>
      </Modal>

      {organise ? <Organise bot={organise} folders={folders} onClose={() => setOrganise(null)} onSave={async (f, labels) => {
        try { await saveBot(channelId!, organise.id, { folder: f, labels }); refresh(); setOrganise(null); toast('Saved'); } catch (e) { showAlert('Failed', (e as Error).message); }
      }} /> : null}
      <NewBot open={newOpen} onClose={() => setNewOpen(false)} channelId={channelId} onCreated={(id) => { refresh(); router.push(`/(app)/bots/${id}`); }} />

      <Modal visible={moreOpen} transparent animationType="fade" onRequestClose={() => setMoreOpen(false)}>
        <Pressable style={[styles.overlay, { backgroundColor: colors.overlay }]} onPress={() => setMoreOpen(false)}>
          <View style={[styles.sheet, { backgroundColor: colors.surface }]}>
            {pageLinks.map((l) => <MenuRow key={l.label} icon={l.icon(colors.text)} label={l.label} onPress={() => { setMoreOpen(false); l.go(); }} />)}
          </View>
        </Pressable>
      </Modal>
      <Modal visible={!!menu} transparent animationType="fade" onRequestClose={() => setMenu(null)}>
        <Pressable style={[styles.overlay, { backgroundColor: colors.overlay }]} onPress={() => setMenu(null)}>
          <View style={[styles.sheet, { backgroundColor: colors.surface }]}>
            <Text variant="h3">{menu?.name}</Text>
            <MenuRow icon={<Copy size={16} color={colors.text} />} label="Duplicate" onPress={async () => { const b = menu!; setMenu(null); try { await duplicateBot(channelId!, b.id); refresh(); toast('Duplicated'); } catch (e) { showAlert('Failed', (e as Error).message); } }} />
            <MenuRow icon={menu?.locked ? <LockOpen size={16} color={colors.text} /> : <Lock size={16} color={colors.text} />} label={menu?.locked ? 'Unlock (allow editing)' : 'Lock (stop edits by mistake)'} onPress={async () => {
              const b = menu!; setMenu(null);
              try { await lockBot(channelId!, b.id, !b.locked); refresh(); toast(b.locked ? 'Unlocked: the bot can be edited again' : 'Locked: no one can edit or publish it until it is unlocked'); } catch (e) { showAlert('Failed', (e as Error).message); }
            }} />
            <MenuRow icon={<FolderInput size={16} color={colors.text} />} label="Folder and labels" onPress={() => { const b = menu!; setMenu(null); setOrganise(b); }} />
            <MenuRow icon={<BookmarkPlus size={16} color={colors.text} />} label="Save as my template" onPress={async () => {
              const b = menu!; setMenu(null);
              try { await saveAsTemplate(channelId!, b.id, { name: b.name }); void qc.invalidateQueries({ queryKey: ['bot-templates'] }); toast('Saved. Find it under “My templates” when you make a new bot, on any of your numbers.'); } catch (e) { showAlert('Failed', (e as Error).message); }
            }} />
            {(channels.data ?? []).filter((c) => c.id !== channelId).length ? (
              <MenuRow icon={<ArrowRightLeft size={16} color={colors.text} />} label="Copy to another WhatsApp number" onPress={() => { const b = menu!; setMenu(null); setCopying(b); }} />
            ) : null}
            <MenuRow icon={<Trash2 size={16} color={colors.danger} />} label="Delete" danger onPress={async () => {
              const b = menu!; setMenu(null);
              const ok = await confirmAction({ title: `Delete “${b.name}”?`, message: 'The bot, its versions and numbers are removed. This cannot be undone.', confirmText: 'Delete', cancelText: 'Cancel', destructive: true });
              if (!ok) return;
              try { await removeBot(channelId!, b.id); refresh(); } catch (e) { showAlert('Failed', (e as Error).message); }
            }} />
          </View>
        </Pressable>
      </Modal>
    </Screen>
  );
}

function Organise({ bot, folders, onClose, onSave }: { bot: BotSummary; folders: string[]; onClose: () => void; onSave: (folder: string, labels: string[]) => void }) {
  const { colors } = useTheme();
  const [f, setF] = useState(bot.folder ?? '');
  const [labels, setLabels] = useState((bot.labels ?? []).join(', '));
  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={[styles.overlay, { backgroundColor: colors.overlay }]} onPress={onClose}>
        <Pressable onPress={() => {}} style={[styles.sheet, { backgroundColor: colors.surface, gap: 10 }]}>
          <Text variant="h3">{bot.name}</Text>
          <Text variant="caption" weight="700" tone="muted">Folder</Text>
          {folders.length ? (
            <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
              {['', ...folders].map((x) => (
                <Pressable key={x || 'none'} onPress={() => setF(x)} style={[styles.chip, { borderColor: f === x ? colors.primary : colors.border, backgroundColor: f === x ? colors.primarySoft : colors.surface }]}>
                  <Text variant="caption" weight="700" style={{ color: f === x ? colors.primaryText : colors.textMuted }}>{x || 'No folder'}</Text>
                </Pressable>
              ))}
            </View>
          ) : null}
          <TextInput value={f} onChangeText={(v) => setF(v.slice(0, 40))} placeholder="Folder name, e.g. Masterclass or Clinic" placeholderTextColor={colors.textFaint} style={[styles.input, { borderColor: colors.border, color: colors.text, backgroundColor: colors.surface }]} />
          <Text variant="caption" weight="700" tone="muted">Labels</Text>
          <TextInput value={labels} onChangeText={setLabels} placeholder="Comma separated, e.g. sales, Diwali" placeholderTextColor={colors.textFaint} style={[styles.input, { borderColor: colors.border, color: colors.text, backgroundColor: colors.surface }]} />
          <Button title="Save" onPress={() => onSave(f.trim(), labels.split(',').map((x) => x.trim().slice(0, 24)).filter(Boolean).slice(0, 8))} />
        </Pressable>
      </Pressable>
    </Modal>
  );
}

function NewBot({ open, onClose, channelId, onCreated }: { open: boolean; onClose: () => void; channelId: string | null; onCreated: (id: string) => void }) {
  const { colors } = useTheme();
  const [pick, setPick] = useState('blank');
  const [group, setGroup] = useState<'All' | 'Start' | 'Sales' | 'Support' | 'Engage' | 'Mine'>('All');
  const mine = useQuery({ queryKey: tplKeys.all(channelId), queryFn: () => listTemplates(channelId!), enabled: open && !!channelId });
  const qcl = useQueryClient();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [how, setHow] = useState<'describe' | 'template'>('describe');
  const crmFields = useFields();
  // New bots are tested from the signed-in person's own WhatsApp number (added on the bot's Settings if the profile has none).
  const myPhone = useAuthStore((s) => s.profile?.phone ?? '').replace(/\D/g, '');
  const TEST_DEFAULT = myPhone.length === 10 ? [`91${myPhone}`] : myPhone.length >= 11 ? [myPhone] : [];
  const testHint = TEST_DEFAULT.length ? `New bots start switched off, with your number +${TEST_DEFAULT[0]} as the test number.` : 'New bots start switched off. Add your own number as a test number on the bot’s Settings to try it.';
  // A template's question may also save to a CRM field this account doesn't have: keep the answer in the bot only,
  // so a new bot can be published straight away (the field can be linked later on the step).
  const fitToCrm = (flow: Flow): Flow => {
    if (!crmFields.data) return flow;
    const slug = (x: string) => x.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    const have = new Set(crmFields.data.flatMap((f) => [f.slug, f.name].filter(Boolean).map((x) => slug(String(x)))));
    const steps = Object.fromEntries(
      Object.entries(flow.steps).map(([id, st]) => {
        const s = st as { crmField?: string };
        return [id, s.crmField && !have.has(slug(s.crmField)) ? { ...(st as object), crmField: '' } : st];
      }),
    ) as Flow['steps'];
    return { ...flow, steps };
  };
  const create = async () => {
    if (!channelId) { showAlert('Connect your WhatsApp number first', 'Bots answer on your WhatsApp Business number. Connect it under Channels, then make the bot.'); return; }
    setBusy(true);
    try {
      let b;
      if (pick.startsWith('t_')) {
        const t = await getTemplate(channelId, pick);
        b = await createBot(channelId, { name: name.trim() || t.template.name, draft: t.draft, triggers: t.triggers, testNumbers: TEST_DEFAULT });
      } else {
        const st = STARTERS.find((s) => s.key === pick)!;
        const { flow, triggers } = st.build();
        b = await createBot(channelId, { name: name.trim() || (pick === 'blank' ? 'New bot' : st.name), draft: fitToCrm(flow), triggers, testNumbers: TEST_DEFAULT });
      }
      setName('');
      setPick('blank');
      onClose();
      onCreated(b.id);
    } catch (e) {
      showAlert('Could not create the bot', (e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={[styles.overlay, { backgroundColor: colors.overlay }]} onPress={onClose}>
        <Pressable onPress={() => {}} style={[styles.newBox, { backgroundColor: colors.background, borderColor: colors.border }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text variant="h2" style={{ flex: 1 }}>New bot</Text>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" hitSlop={8}><X size={20} color={colors.textMuted} /></Pressable>
          </View>
          <TextInput value={name} onChangeText={setName} placeholder="Bot name, e.g. Masterclass registration" placeholderTextColor={colors.textFaint} style={[styles.input, { borderColor: colors.border, color: colors.text, backgroundColor: colors.surface }]} />
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {([['describe', '✨ Describe your bot'], ['template', 'Start from a template']] as const).map(([v, l]) => (
              <Pressable key={v} onPress={() => setHow(v)} accessibilityRole="button" accessibilityState={{ selected: how === v }} style={[styles.chip, { flex: 1, alignItems: 'center', borderColor: how === v ? colors.primary : colors.border, backgroundColor: how === v ? colors.primarySoft : colors.surface }]}>
                <Text variant="caption" weight="700" style={{ color: how === v ? colors.primaryText : colors.textMuted }}>{l}</Text>
              </Pressable>
            ))}
          </View>
          {how === 'describe' && channelId ? (
            <DescribeBot channelId={channelId} name={name} testNumbers={TEST_DEFAULT} onCreated={(id) => { setName(''); onClose(); onCreated(id); }} />
          ) : null}
          {how === 'template' ? (<>
          <Text variant="caption" weight="700" tone="muted">Start from</Text>
          <View style={{ flexDirection: 'row', gap: 6, flexWrap: 'wrap' }}>
            {(['All', 'Start', 'Sales', 'Support', 'Engage', ...((mine.data ?? []).length ? ['Mine' as const] : [])] as const).map((g) => (
              <Pressable key={g} onPress={() => setGroup(g)} accessibilityRole="button" accessibilityState={{ selected: group === g }} style={[styles.chip, { borderColor: group === g ? colors.primary : colors.border, backgroundColor: group === g ? colors.primarySoft : colors.surface }]}>
                <Text variant="caption" weight="700" style={{ color: group === g ? colors.primaryText : colors.textMuted }}>{g === 'Start' ? 'Basics' : g === 'Mine' ? `My templates (${mine.data?.length ?? 0})` : g}</Text>
              </Pressable>
            ))}
          </View>
          <ScrollView style={{ maxHeight: 380, flexShrink: 1 }} contentContainerStyle={styles.starters}>
            {(group === 'All' || group === 'Mine' ? mine.data ?? [] : []).map((t) => (
              <View key={t.id} style={{ flexGrow: 1, flexBasis: 250 }}>
                <Pressable onPress={() => setPick(t.id)} accessibilityRole="radio" accessibilityState={{ selected: pick === t.id }} style={[styles.starter, { borderColor: pick === t.id ? colors.primary : colors.border, backgroundColor: pick === t.id ? colors.primarySoft : colors.surface }]}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingRight: 24 }}>
                    <Text style={{ fontSize: 18 }}>{t.emoji || '⭐'}</Text>
                    <Text variant="bodyStrong" style={{ flex: 1 }}>{t.name}</Text>
                  </View>
                  <Text variant="micro" tone="muted">{t.blurb || `Your template · ${t.steps} step${t.steps === 1 ? '' : 's'}`}</Text>
                </Pressable>
                <Pressable hitSlop={8} accessibilityLabel={`Remove the template ${t.name}`} style={{ position: 'absolute', top: 12, right: 12 }} onPress={async () => {
                  if (!(await confirmAction({ title: `Remove the template “${t.name}”?`, message: 'Bots made from it stay as they are.', confirmText: 'Remove', cancelText: 'Keep', destructive: true }))) return;
                  try { await removeTemplate(channelId!, t.id); if (pick === t.id) setPick('blank'); void qcl.invalidateQueries({ queryKey: ['bot-templates'] }); } catch (e) { showAlert('Failed', (e as Error).message); }
                }}><Trash2 size={14} color={colors.textMuted} /></Pressable>
              </View>
            ))}
            {STARTERS.filter((s) => group !== 'Mine' && (s.key === 'blank' || group === 'All' || s.group === group)).map((s) => (
              <Pressable key={s.key} onPress={() => setPick(s.key)} accessibilityRole="radio" accessibilityState={{ selected: pick === s.key }} style={[styles.starter, { borderColor: pick === s.key ? colors.primary : colors.border, backgroundColor: pick === s.key ? colors.primarySoft : colors.surface }]}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  {s.key === 'blank' ? <Plus size={18} color={colors.primaryText} /> : s.emoji ? <Text style={{ fontSize: 18 }}>{s.emoji}</Text> : <Sparkles size={18} color={colors.primaryText} />}
                  <Text variant="bodyStrong" style={{ flex: 1 }}>{s.name}</Text>
                </View>
                <Text variant="micro" tone="muted">{s.blurb}</Text>
              </Pressable>
            ))}
          </ScrollView>
          <Text variant="micro" tone="muted">{testHint}</Text>
          <Button title={busy ? 'Creating…' : 'Create and open'} onPress={() => void create()} disabled={busy} />
          </>) : null}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/** What starts a bot that has no keywords: its other triggers in plain words. */
function startsWith(b: BotSummary): string {
  if (b.triggers.fallback) return 'Starts when nothing else matches';
  if (b.triggers.anyMessage) return 'Starts on any message';
  const kinds = (b.triggers.kinds ?? []).filter((k) => k !== 'keyword');
  if (kinds.length) return `Starts when: ${kinds.map((k) => TRIGGER_DEF[k]?.label ?? k).join(', ')}`;
  return 'No trigger yet: open the bot to choose when it starts';
}

/** Started and finished, with a thin bar for how many finished. */
function Progress({ started, finished }: { started: number; finished: number }) {
  const { colors } = useTheme();
  const done = Math.min(finished, started);
  const pct = started ? Math.round((done / started) * 100) : 0;
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 6 }}>
        <Text variant="h3" style={{ fontVariant: ['tabular-nums'] }}>{started}</Text>
        <Text variant="caption" tone="muted" style={{ flex: 1 }}>{started === 1 ? 'conversation' : 'conversations'} so far (all time), {done} finished</Text>
        {started ? <Text variant="caption" weight="700" style={{ fontVariant: ['tabular-nums'] }}>{pct}%</Text> : null}
      </View>
      <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.surfaceAlt, overflow: 'hidden' }}>
        <View style={{ height: 6, width: `${pct}%`, backgroundColor: colors.primary, borderRadius: 3 }} />
      </View>
    </View>
  );
}
function MenuRow({ icon, label, onPress, danger }: { icon: React.ReactNode; label: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10 }}>
      {icon}
      <Text variant="bodyStrong" tone={danger ? 'danger' : 'default'}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  banner: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, padding: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14 },
  card: { flexGrow: 1, flexBasis: 320, maxWidth: 520, borderWidth: 1, borderRadius: 16, padding: 16, gap: 12 },
  newCard: { alignItems: 'center', justifyContent: 'center', borderStyle: 'dashed', borderWidth: 2, minHeight: 170 },
  ic: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 5, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  words: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, minHeight: 22 },
  word: { borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 16 },
  sheet: { width: '100%', maxWidth: 360, borderRadius: 16, padding: 16, gap: 4 },
  newBox: { width: '100%', maxWidth: 620, maxHeight: '100%', borderRadius: 20, borderWidth: 1, padding: 20, gap: 12 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 },
  starters: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tools: { gap: 10 },
  findBox: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, maxWidth: 520 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 5 },
  starter: { flexGrow: 1, flexBasis: 250, borderWidth: 1.5, borderRadius: 14, padding: 12, gap: 4 },
});

/** Any error on this screen shows "Something went wrong / Try again" here, and the rest of the app keeps working. */
export { ScreenErrorBoundary as ErrorBoundary } from '@/components/ScreenErrorBoundary';
