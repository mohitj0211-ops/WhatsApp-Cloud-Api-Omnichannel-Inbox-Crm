/** Bots: every bot on the channel with its status and numbers; start a new one from a template. */
import { hoverTitle } from '@/lib/hoverTitle';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { CalendarDays, FolderInput, BarChart3, Mail, BookmarkPlus, List as ListIcon, ArrowRightLeft, Bot as BotIcon, Copy, Download, History, Lock, Upload, LockOpen, MoreHorizontal, Plug, Plus, Power, Search, Sparkles, Trash2, X } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Button, Screen, Skeleton, Switch, Text } from '@/components/ui';
import { TRIGGER_DEF } from '@/components/bots/catalog';
import { STARTERS } from '@/lib/botFlow';
import { BuildChat } from '@/components/bots/BuildChat';
import { PlanBanner } from '@/components/plan/PlanBanner';
import { useFeatures } from '@/services/entitlement';
import { UsageMeterMini } from '@/components/plan/UsageMeterMini';
import { confirmAction, showAlert } from '@/lib/dialog';
import { toast } from '@/lib/toast';
import { saveBot, getTemplate, listTemplates, removeTemplate, saveAsTemplate, tplKeys, botKeys, botsEnabled, copyBotTo, createBot, enableBot, duplicateBot, exportBot, importBot, listBots, lockBot, removeBot, setAllBotsOff, type BotSummary, type Flow } from '@/services/bots';
import { keys, useFields, useWaChannels } from '@/hooks/queries';
import { ensureCrmSetup } from '@/services/botChat';
import { ChannelSwitcher } from '@/components/channels/ChannelSwitcher';
import { useDesktop } from '@/hooks/useDesktop';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { useAuthStore } from '@/stores/auth';
import { useTheme } from '@/theme/ThemeProvider';
import { canUseFiles, downloadJson, pickJson } from '@/lib/botFile';
import { AutoLimit } from '@/components/bots/BestExtras';


export default function BotsScreen() {
  const { colors } = useTheme();
  const desktop = useDesktop();
  const { channelId, channelName } = useWhatsAppConfig();
  const canAi = useFeatures(channelId).features.aiBotBuilder;
  const qc = useQueryClient();
  const q = useQuery({ queryKey: botKeys.list(channelId), queryFn: () => listBots(channelId!), enabled: !!channelId && botsEnabled(), refetchInterval: 30000 });
  // Two separate ways in: 'describe' = Build with AI, 'template' = Build it myself (template or blank).
  const [newOpen, setNewOpen] = useState<null | 'describe' | 'template'>(null);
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
    { label: 'Bookings', icon: (c) => <CalendarDays size={18} color={c} />, go: () => router.push('/(app)/bots/bookings' as never) },
    { label: 'Bot numbers', icon: (c) => <BarChart3 size={18} color={c} />, go: () => router.push('/(app)/bots/usage' as never) },
    { label: 'Results (bots and AI agents)', icon: (c) => <BarChart3 size={18} color={c} />, go: () => router.push('/(app)/agents/results' as never) },
    { label: 'Email for bots', icon: (c) => <Mail size={18} color={c} />, go: () => router.push('/(app)/bots/email' as never) },
    { label: 'Lists (coupons, slots)', icon: (c) => <ListIcon size={18} color={c} />, go: () => router.push('/(app)/bots/lists' as never) },
    { label: 'Connections', icon: (c) => <Plug size={18} color={c} />, go: () => router.push('/(app)/bots/meta') },
  ];
  const [organise, setOrganise] = useState<BotSummary | null>(null);
  const refresh = () => void qc.invalidateQueries({ queryKey: botKeys.list(channelId) });
  /** The on/off switch on each bot's row. A bot that was never published is opened instead, so it can be checked first. */
  const toggleBot = async (b: { id: string; name: string; enabled?: boolean; mode?: 'test' | 'live'; publishedAt?: unknown }, on: boolean) => {
    if (on && !b.publishedAt) { toast('Publish this bot first, then switch it on.'); router.push(`/(app)/bots/${b.id}`); return; }
    if (on && b.mode !== 'test') {
      const ok = await confirmAction({ title: `Switch “${b.name}” on?`, message: 'It will answer every customer who starts it on this WhatsApp number.', confirmText: 'Switch on', cancelText: 'Cancel' });
      if (!ok) return;
    }
    try { await enableBot(channelId!, b.id, on, on ? (b.mode === 'test' ? 'test' : 'live') : undefined); refresh(); toast(on ? `“${b.name}” is on` : `“${b.name}” is off`); }
    catch (e) { showAlert('Could not change it', (e as Error).message); }
  };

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
      action={desktop && canAi ? { label: '✨ Build with AI', onPress: () => setNewOpen('describe') } : undefined}
      actions={desktop ? [{ label: 'Run history', onPress: pageLinks[0].go }, { label: 'More tools', onPress: () => setMoreOpen(true) }, { label: 'Build it myself', onPress: () => setNewOpen('template') }] : [{ label: 'More tools', icon: <MoreHorizontal size={18} color={colors.onHero} />, onPress: () => setMoreOpen(true) }]}>
      <View style={{ gap: 14, marginTop: 8 }}>
        <PlanBanner channelId={channelId} />
        <UsageMeterMini channelId={channelId} kind="builds" />
        {!desktop && all.length ? <NewButtons ai={canAi} onAi={() => setNewOpen('describe')} onManual={() => setNewOpen('template')} /> : null}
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
        {all.length && !rows.length ? <Text tone="muted">No bot matches. Try another word or show All.</Text> : null}
        {q.data && !all.length ? (
          <View style={[styles.welcome, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <View style={[styles.ic, { width: 52, height: 52, borderRadius: 16, backgroundColor: colors.primarySoft }]}><Sparkles size={24} color={colors.primaryText} /></View>
            <Text variant="h2" center>Make your first bot</Text>
            <Text tone="muted" center style={{ maxWidth: 440 }}>Write in your own words what the bot should do, for example “Greet people who say hi, ask their name and city, and book a call”. We build it for you, and it stays off until you test it. Or build it yourself, step by step.</Text>
            <NewButtons ai={canAi} onAi={() => setNewOpen('describe')} onManual={() => setNewOpen('template')} />
          </View>
        ) : null}
        <View style={styles.grid}>
          {all.length && desktop ? (
          <View style={[styles.card, styles.newCard, { borderColor: colors.primary + '66', backgroundColor: colors.primarySoft, gap: 10 }]}>
            <Text variant="h3" tone="primary">New bot</Text>
            {canAi ? (
            <Pressable onPress={() => setNewOpen('describe')} accessibilityRole="button" accessibilityLabel="Build with AI" style={({ pressed }) => [styles.bigBtn, { backgroundColor: pressed ? colors.primaryStrong : colors.primary }]}>
              <Sparkles size={18} color={colors.onPrimary} />
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong" style={{ color: colors.onPrimary }}>Build with AI</Text>
                <Text variant="micro" style={{ color: colors.onPrimary, opacity: 0.85 }}>Describe it in your words, we build it</Text>
              </View>
            </Pressable>
            ) : null}
            <Pressable onPress={() => setNewOpen('template')} accessibilityRole="button" accessibilityLabel="Build it myself" style={({ pressed }) => [styles.bigBtn, { borderWidth: 1, borderColor: colors.borderStrong, backgroundColor: pressed ? colors.surfaceAlt : colors.surface }]}>
              <Plus size={18} color={colors.text} />
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong">Build it myself</Text>
                <Text variant="micro" tone="muted">Start from a template or a blank bot</Text>
              </View>
            </Pressable>
          </View>
          ) : null}
          {rows.map((b) => {
            const st = !b.enabled ? { l: 'Off', c: colors.textFaint, d: 'Not answering anyone' } : b.mode === 'live' ? { l: 'Live', c: colors.success, d: 'Answering your customers' } : { l: 'Test', c: colors.warning, d: 'Answering only your test numbers' };
            const words = b.triggers.keywords.flatMap((k) => k.words).filter(Boolean);
            return (
              <Pressable key={b.id} onPress={() => router.push(`/(app)/bots/${b.id}`)} accessibilityRole="button" accessibilityLabel={`${b.name}, ${st.l}: ${st.d}`} style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => [styles.card, { backgroundColor: colors.surface, borderColor: hovered || pressed ? colors.borderStrong : colors.border }]}>
                {/* The name has its own line (two if it is long) so bots can be told apart; the status, its words and the switch sit on the line below. */}
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <View style={[styles.ic, { backgroundColor: colors.primarySoft }]}><BotIcon size={19} color={colors.primary} /></View>
                  <Text variant="h3" numberOfLines={2} style={{ flex: 1 }} {...hoverTitle(b.name)}>{b.name}</Text>
                  {b.locked ? <Lock size={14} color={colors.textMuted} accessibilityLabel="Locked" /> : null}
                  <Pressable onPress={() => setMenu(b)} accessibilityRole="button" accessibilityLabel={`More for ${b.name}`} {...hoverTitle('Duplicate, lock, folder, delete…')} style={styles.more}><MoreHorizontal size={20} color={colors.textMuted} /></Pressable>
                </View>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <View style={[styles.pill, { backgroundColor: st.c + '22' }]}>
                    <View style={[styles.dot, { backgroundColor: st.c }]} />
                    <Text variant="micro" weight="700" style={{ color: st.c }}>{st.l}</Text>
                  </View>
                  <Text variant="micro" tone="muted" numberOfLines={2} style={{ flex: 1 }}>{st.d}</Text>
                  <Pressable onPress={(e) => { e.stopPropagation?.(); }} accessibilityLabel={b.enabled ? `Switch ${b.name} off` : `Switch ${b.name} on`} {...hoverTitle(b.enabled ? 'On. Tap to switch this bot off' : 'Off. Tap to switch this bot on')}>
                    <Switch value={!!b.enabled} onChange={(v) => void toggleBot(b, v)} />
                  </Pressable>
                </View>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                  <Text variant="micro" tone="muted">{b.steps} step{b.steps === 1 ? '' : 's'}</Text>
                  {!b.publishedAt ? (
                    <View style={[styles.word, { backgroundColor: colors.surfaceAlt }]}><Text variant="micro" weight="700" tone="muted">Draft: not published yet</Text></View>
                  ) : b.hasChanges ? (
                    <View style={[styles.word, { backgroundColor: colors.warningSoft }]}><Text variant="micro" weight="700" tone="warning">Changes not live yet</Text></View>
                  ) : (
                    <Text variant="micro" tone="muted">· version {b.version}</Text>
                  )}
                </View>
                {(b.labels ?? []).length ? (
                  <View style={styles.words}>
                    {(b.labels ?? []).map((l) => <View key={l} style={[styles.word, { backgroundColor: colors.primarySoft }]}><Text variant="micro" weight="700" tone="primary">{l}</Text></View>)}
                  </View>
                ) : null}
                <View style={[styles.words, { alignItems: 'center' }]}>
                  {words.length ? <Text variant="micro" tone="muted">Starts when someone sends</Text> : null}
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
            <Text variant="caption" weight="600" tone="danger" style={{ flex: 1 }}>{`Your bots couldn't be loaded (${(q.error as Error)?.message || 'no connection'}). Check your internet and try again.`}</Text>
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
      <NewBot open={!!newOpen} mode={newOpen ?? 'describe'} onClose={() => setNewOpen(null)} channelId={channelId} onCreated={(id) => { refresh(); router.push(`/(app)/bots/${id}`); }} />

      <Modal visible={moreOpen} transparent animationType="fade" onRequestClose={() => setMoreOpen(false)}>
        <Pressable style={[styles.overlay, { backgroundColor: colors.overlay }]} onPress={() => setMoreOpen(false)}>
          <View style={[styles.sheet, { backgroundColor: colors.surface }]}>
            <Text variant="h3" style={{ marginBottom: 4 }}>More tools</Text>
            {pageLinks.map((l) => <MenuRow key={l.label} icon={l.icon(colors.text)} label={l.label} onPress={() => { setMoreOpen(false); l.go(); }} />)}
            {channelId ? <View style={{ paddingVertical: 8 }}><AutoLimit channelId={channelId} /></View> : null}
            {canUseFiles && channelId ? (
              <MenuRow icon={<Upload size={18} color={colors.text} />} label="Upload a bot file" onPress={async () => {
                setMoreOpen(false);
                try { const f = await pickJson(); if (!f) return; const b = await importBot(channelId, f); refresh(); toast(`Added “${b.name}”. It is switched off: check it, connect your apps and test it before going live.`); } catch (e) { showAlert('Could not add the bot', (e as Error).message); }
              }} />
            ) : null}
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
            {canUseFiles ? (
              <MenuRow icon={<Download size={16} color={colors.text} />} label="Download as a file" onPress={async () => {
                const b = menu!; setMenu(null);
                try { const f = await exportBot(channelId!, b.id); downloadJson(b.name, f); toast('Downloaded. Links to your apps, sheets, teammates and alert numbers are left out of the file.'); } catch (e) { showAlert('Failed', (e as Error).message); }
              }} />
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

function NewBot({ open, mode, onClose, channelId, onCreated }: { open: boolean; mode: 'describe' | 'template'; onClose: () => void; channelId: string | null; onCreated: (id: string) => void }) {
  const { colors } = useTheme();
  const [pick, setPick] = useState('');
  const [group, setGroup] = useState<'All' | 'Start' | 'Sales' | 'Support' | 'Engage' | 'Mine'>('All');
  const mine = useQuery({ queryKey: tplKeys.all(channelId), queryFn: () => listTemplates(channelId!), enabled: open && !!channelId });
  const qcl = useQueryClient();
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [how, setHow] = useState<'describe' | 'template'>(mode);
  // Each button opens its own way in.
  useEffect(() => { if (open) setHow(mode); }, [open, mode]);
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
        // Make the contact fields and tags the template uses (e.g. "Appointment", "Lead status"), so it can be published straight away.
        const setup = pick === 'blank' ? undefined : await ensureCrmSetup(flow).catch(() => undefined);
        if (setup?.fields.length) await qcl.invalidateQueries({ queryKey: keys.fields });
        b = await createBot(channelId, { name: name.trim() || (pick === 'blank' ? 'New bot' : st.name), draft: setup && !setup.failed.length ? flow : fitToCrm(flow), triggers, testNumbers: TEST_DEFAULT });
      }
      setName('');
      setPick('');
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
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
            <View style={[styles.ic, { backgroundColor: how === 'describe' ? colors.primary : colors.primarySoft }]}>
              {how === 'describe' ? <Sparkles size={20} color={colors.onPrimary} /> : <BookmarkPlus size={20} color={colors.primaryText} />}
            </View>
            <View style={{ flex: 1, gap: 2 }}>
              <Text variant="h2">{how === 'describe' ? 'Build with AI' : 'Build it myself'}</Text>
              <Text variant="caption" tone="muted">{how === 'describe' ? 'Tell us in your own words what the bot should do. We show you the plan step by step first; once you approve it, we build the bot.' : 'Pick a ready-made template to change, or start blank and add each step yourself.'}</Text>
            </View>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" style={styles.more}><X size={20} color={colors.textMuted} /></Pressable>
          </View>
          <View style={{ gap: 4 }}>
            <Text variant="caption" weight="700" tone="muted">Bot name (optional)</Text>
            <TextInput value={name} onChangeText={setName} accessibilityLabel="Bot name (optional)" placeholder="e.g. Masterclass registration" placeholderTextColor={colors.textFaint} style={[styles.input, { borderColor: colors.border, color: colors.text, backgroundColor: colors.surface }]} />
          </View>
          {how === 'describe' && channelId ? (
            // On a short window the chat gives up height (its messages scroll inside), so the typing box, Send and the link below always stay in view.
            <View style={{ height: 470, flexShrink: 1, minHeight: 200 }}>
              <BuildChat channelId={channelId} name={name} testNumbers={TEST_DEFAULT} onCreated={(id) => { setName(''); onClose(); onCreated(id); }} />
            </View>
          ) : null}
          {how === 'describe' ? (
            <Pressable onPress={() => setHow('template')} accessibilityRole="button" style={[styles.altRow, { borderTopColor: colors.border }]}>
              <Text variant="caption" tone="muted" style={{ flex: 1 }}>Prefer to build it step by step?</Text>
              <Text variant="caption" weight="700" tone="primary">Build it myself</Text>
            </Pressable>
          ) : (
            <Pressable onPress={() => setHow('describe')} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 36, alignSelf: 'flex-start' }}>
              <Sparkles size={14} color={colors.primaryText} />
              <Text variant="caption" weight="700" tone="primary">Build with AI instead</Text>
            </Pressable>
          )}
          {how === 'template' ? (<>
          <Pressable onPress={() => setPick('blank')} accessibilityRole="radio" accessibilityState={{ selected: pick === 'blank' }} style={[styles.starter, { flexGrow: 0, flexBasis: 'auto', flexDirection: 'row', alignItems: 'center', gap: 10, borderColor: pick === 'blank' ? colors.primary : colors.border, backgroundColor: pick === 'blank' ? colors.primarySoft : colors.surface }]}>
            <Plus size={18} color={colors.primaryText} />
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong">Start blank</Text>
              <Text variant="micro" tone="muted">An empty bot with one message; you add each step</Text>
            </View>
          </Pressable>
          <Text variant="caption" weight="700" tone="muted">Or start from a template</Text>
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
                  try { await removeTemplate(channelId!, t.id); if (pick === t.id) setPick(''); void qcl.invalidateQueries({ queryKey: ['bot-templates'] }); } catch (e) { showAlert('Failed', (e as Error).message); }
                }}><Trash2 size={14} color={colors.textMuted} /></Pressable>
              </View>
            ))}
            {STARTERS.filter((s) => s.key !== 'blank' && group !== 'Mine' && (group === 'All' || s.group === group)).map((s) => (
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
          <Button title={busy ? 'Creating…' : pick ? 'Create and open' : 'Choose Start blank or a template'} onPress={() => void create()} disabled={busy || !pick} />
          </>) : null}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

/** The two separate ways to make a bot: with AI (main) or by hand (template or blank). */
function NewButtons({ onAi, onManual, ai = true }: { onAi: () => void; onManual: () => void; ai?: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap', justifyContent: 'center', alignSelf: 'stretch' }}>
      {ai ? <Button title="✨ Build with AI" onPress={onAi} style={{ flexGrow: 1, flexBasis: 160, maxWidth: 260 }} /> : null}
      <Button title="Build it myself" variant="secondary" icon={<Plus size={16} color={colors.text} />} onPress={onManual} style={{ flexGrow: 1, flexBasis: 160, maxWidth: 260 }} />
    </View>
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
  const { colors } = useTheme();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed, hovered }: { pressed: boolean; hovered?: boolean }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 46, paddingHorizontal: 8, marginHorizontal: -8, borderRadius: 10, backgroundColor: hovered || pressed ? colors.surfaceAlt : 'transparent' })}>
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
  // If the window is shorter than even the smallest layout, the whole dialog scrolls instead of being cut off.
  newBox: { width: '100%', maxWidth: 620, maxHeight: '100%', borderRadius: 20, borderWidth: 1, padding: 20, gap: 12, ...(Platform.OS === 'web' ? ({ overflowY: 'auto' } as object) : {}) },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 10, fontSize: 15 },
  starters: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tools: { gap: 10 },
  findBox: { flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, maxWidth: 520 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 7, minHeight: 34, justifyContent: 'center' },
  more: { width: 44, height: 44, marginVertical: -10, marginRight: -10, alignItems: 'center', justifyContent: 'center', borderRadius: 22 },
  welcome: { alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 20, paddingVertical: 36, paddingHorizontal: 20 },
  bigBtn: { flexDirection: 'row', alignItems: 'center', gap: 10, alignSelf: 'stretch', borderRadius: 12, paddingHorizontal: 14, paddingVertical: 10, minHeight: 52 },
  altRow: { flexDirection: 'row', alignItems: 'center', gap: 10, borderTopWidth: 1, paddingTop: 12, minHeight: 44, flexWrap: 'wrap' },
  starter: { flexGrow: 1, flexBasis: 250, borderWidth: 1.5, borderRadius: 14, padding: 12, gap: 4 },
});

/** Any error on this screen shows "Something went wrong / Try again" here, and the rest of the app keeps working. */
export { ScreenErrorBoundary as ErrorBoundary } from '@/components/ScreenErrorBoundary';
