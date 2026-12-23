/**
 * Connect apps the way Pabbly Connect does: Choose app → what it is used for → Connect.
 * One drawer used by the Connections page, the bot editor's "Apps" button and the
 * "Connect" notice inside any trigger or step that needs an app.
 */
import { useQuery } from '@tanstack/react-query';
import { CalendarCheck, Check, ChevronLeft, FileSpreadsheet, Megaphone, Plug, Search, Sparkles } from 'lucide-react-native';
import { useState, type ComponentType } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';

import { Button, Card, Sheet, Text } from '@/components/ui';
import type { Flow } from '@/services/bots';
import { aiGet, calendlyGet, googleStatus, metaStatus, razorpayGet } from '@/services/bots';
import { CalendlyPanel, calendlyKey } from './ActionsExtra';
import { RazorpayPanel, razorpayKey } from './RazorpayPanel';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';
import { AiSettingsCard } from './AiSettingsCard';
import { BrandLogo } from './BrandLogo';
import { GooglePanel, MetaPanel, metaKeys } from './ConnectPanels';

export type AppKey = 'meta' | 'google' | 'ai' | 'razorpay' | 'calendly';
type AppDef = { key: AppKey; brand?: string; name: string; sub: string; color: string; Icon: ComponentType<{ size?: number; color?: string }>; events: { label: string; where: string }[] };

export const CONNECT_APPS: AppDef[] = [
  { key: 'google', brand: 'sheets', name: 'Google Sheets', sub: 'Rows in, rows out', color: '#16A34A', Icon: FileSpreadsheet, events: [
    { label: 'New row in a sheet', where: 'Starts a bot when a row is added (trigger “New Google Sheet row”)' },
    { label: 'Add / update / find a row', where: 'Step “Google Sheets” (add the action to any step)' },
  ] },
  { key: 'meta', brand: 'meta', name: 'Meta Ads', sub: 'Click-to-WhatsApp ads', color: '#2563EB', Icon: Megaphone, events: [
    { label: 'Pick campaigns, ad sets or ads', where: 'Trigger “Click-to-WhatsApp ad”' },
    { label: 'Tell Meta about a lead or a sale', where: 'Action “Tell Meta (ads)”' },
  ] },
  { key: 'razorpay', brand: 'razorpay', name: 'Razorpay', sub: 'Payment links, orders, refunds', color: '#0C2451', Icon: Sparkles, events: [
    { label: 'Create a payment link, order or refund', where: 'Razorpay actions (add the action to any step)' },
    { label: 'Payment received or failed', where: 'Razorpay triggers (these use the webhook link, not the keys)' },
  ] },
  { key: 'calendly', name: 'Calendly', sub: 'Booking links that know when they book', color: '#006BFF', Icon: CalendarCheck, events: [
    { label: 'Send a one-time booking link', where: 'Action “Send a Calendly booking link” (Booked / Not booked paths)' },
    { label: 'Book with Calendly', where: 'AI agent skill (Skills tab)' },
  ] },
  { key: 'ai', name: 'AI assistant', sub: 'Your own AI key: replies, intent, details, bots from a description', color: '#7C3AED', Icon: Sparkles, events: [
    { label: 'Answer from your business knowledge', where: 'Action “AI reply”' },
  ] },
];

/** Which apps are connected (and a short detail line) for this WhatsApp number. */
export function useConnections() {
  const { channelId } = useWhatsAppConfig();
  const on = !!channelId;
  const g = useQuery({ queryKey: metaKeys.google(channelId), queryFn: () => googleStatus(channelId!), enabled: on });
  const m = useQuery({ queryKey: metaKeys.status(channelId), queryFn: () => metaStatus(channelId!), enabled: on });
  const rz = useQuery({ queryKey: razorpayKey(channelId), queryFn: () => razorpayGet(channelId!), enabled: on });
  const a = useQuery({ queryKey: ['bots', 'ai', channelId], queryFn: () => aiGet(channelId!), enabled: on });
  const cl = useQuery({ queryKey: calendlyKey(channelId), queryFn: () => calendlyGet(channelId!), enabled: on, staleTime: 30000 });
  const state: Record<AppKey, { connected: boolean; detail: string }> = {
    google: { connected: !!g.data?.connected, detail: g.data?.connected ? g.data.email || 'Google account' : 'Not connected' },
    meta: { connected: !!m.data?.connected, detail: m.data?.connected ? m.data.accountName || 'Ad account' : 'Not connected' },
    razorpay: { connected: !!rz.data?.connected, detail: rz.data?.connected ? `${rz.data.mode === 'live' ? 'Live' : 'Test'} keys saved` : 'Not connected' },
    calendly: { connected: !!cl.data?.connected, detail: cl.data?.connected ? cl.data.name || 'Calendly account' : 'Not connected' },
    ai: { connected: !!(a.data?.provider && a.data.hasKey), detail: a.data?.provider && a.data.hasKey ? 'AI replies: On' : 'Not connected' },
  };
  return { state, count: Object.values(state).filter((x) => x.connected).length };
}

export function ConnectDrawer({ open, onClose, initial }: { open: boolean; onClose: () => void; initial?: AppKey | null }) {
  const { colors } = useTheme();
  const { state } = useConnections();
  const [pick, setPick] = useState<AppKey | null>(initial ?? null);
  const [q, setQ] = useState('');
  const app = CONNECT_APPS.find((x) => x.key === pick);
  const close = () => { setPick(null); setQ(''); onClose(); };
  const shown = CONNECT_APPS.filter((x) => x.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <Sheet open={open} onClose={close} title={app ? app.name : 'Add connection'} subtitle={app ? undefined : 'Choose the app you want your bots to use'} width={640}>
      {app ? (
        <View style={{ gap: 14 }}>
          <Pressable onPress={() => setPick(null)} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
            <ChevronLeft size={16} color={colors.primaryText} /><Text variant="caption" tone="primary" weight="700">All apps</Text>
          </Pressable>
          <View style={[styles.box, { borderColor: colors.border, backgroundColor: colors.surface }]}>
            <Text variant="micro" weight="700" tone="muted">What you can do with it</Text>
            {app.events.map((e) => (
              <View key={e.label} style={{ gap: 1 }}>
                <Text variant="caption" weight="700">{e.label}</Text>
                <Text variant="micro" tone="muted">{e.where}</Text>
              </View>
            ))}
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <View style={[styles.dot, { backgroundColor: state[app.key].connected ? colors.success : colors.textFaint }]} />
            <Text variant="caption" weight="700">{state[app.key].connected ? `Connected · ${state[app.key].detail}` : 'Not connected yet'}</Text>
          </View>
          {app.key === 'google' ? <GooglePanel /> : app.key === 'meta' ? <MetaPanel /> : app.key === 'razorpay' ? <RazorpayPanel /> : app.key === 'calendly' ? <CalendlyPanel /> : <AiPanel />}
        </View>
      ) : (
        <View style={{ gap: 12 }}>
          <View style={[styles.search, { borderColor: colors.border, backgroundColor: colors.surface }]}>
            <Search size={15} color={colors.textMuted} />
            <TextInput value={q} onChangeText={setQ} placeholder="Search app name" placeholderTextColor={colors.textFaint} style={{ flex: 1, color: colors.text, paddingVertical: 9, fontSize: 14 }} />
          </View>
          <View style={styles.grid}>
            {shown.map((x) => (
              <Pressable key={x.key} onPress={() => setPick(x.key)} style={[styles.tile, { borderColor: colors.border, backgroundColor: colors.surface }]}>
                {x.brand ? <BrandLogo brand={x.brand} size={44} /> : <View style={[styles.icon, { backgroundColor: x.color + '1A' }]}><x.Icon size={22} color={x.color} /></View>}
                <Text variant="caption" weight="700" style={{ textAlign: 'center' }}>{x.name}</Text>
                <Text variant="micro" tone="muted" style={{ textAlign: 'center' }}>{x.sub}</Text>
                {state[x.key].connected ? <View style={styles.badge}><Check size={11} color="#fff" /></View> : null}
              </Pressable>
            ))}
          </View>
          <Text variant="micro" tone="faint">More apps (TagMango, Shopify…) are added here as they are built. TagMango connects from its own page under All products.</Text>
        </View>
      )}
    </Sheet>
  );
}

function AiPanel() {
  const { channelId } = useWhatsAppConfig();
  return channelId ? <AiSettingsCard channelId={channelId} /> : null;
}

/** Shown inside a trigger or step that needs an app which is not connected yet. */
export function ConnectNotice({ app, text }: { app: AppKey; text: string }) {
  const { colors } = useTheme();
  const { state } = useConnections();
  const [open, setOpen] = useState(false);
  const def = CONNECT_APPS.find((x) => x.key === app)!;
  if (state[app].connected) {
    return (
      <>
        <View style={[styles.notice, { borderColor: colors.border, backgroundColor: colors.surfaceAlt, paddingVertical: 7 }]}>
          <View style={[styles.dot, { backgroundColor: colors.success }]} />
          <Text variant="caption" style={{ flex: 1 }} numberOfLines={1}>{`Using ${def.name}${state[app].detail ? ` · ${state[app].detail}` : ''}`}</Text>
          <Pressable onPress={() => setOpen(true)} hitSlop={6}><Text variant="caption" tone="primary" weight="700">Change</Text></Pressable>
        </View>
        <ConnectDrawer open={open} onClose={() => setOpen(false)} initial={app} />
      </>
    );
  }
  return (
    <>
      <View style={[styles.notice, { borderColor: def.color + '55', backgroundColor: def.color + '10' }]}>
        <def.Icon size={18} color={def.color} />
        <View style={{ flex: 1 }}>
          <Text variant="caption" weight="700">{`Connect ${def.name} first`}</Text>
          <Text variant="micro" tone="muted">{text}</Text>
        </View>
        <Pressable onPress={() => setOpen(true)} style={[styles.btn, { backgroundColor: def.color }]}><Text variant="caption" weight="700" style={{ color: '#fff' }}>Connect</Text></Pressable>
      </View>
      <ConnectDrawer open={open} onClose={() => setOpen(false)} initial={app} />
    </>
  );
}

/** The "Apps" button of the bot editor's top bar. */
export function AppsButton() {
  const { colors } = useTheme();
  const { count } = useConnections();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Pressable onPress={() => setOpen(true)} style={[styles.apps, { borderColor: colors.border }]}>
        <Plug size={15} color={colors.text} />
        <Text variant="caption" weight="700">Apps</Text>
        {count ? <View style={styles.count}><Text variant="micro" weight="700" style={{ color: '#fff' }}>{count}</Text></View> : null}
      </Pressable>
      <ConnectDrawer open={open} onClose={() => setOpen(false)} />
    </>
  );
}

/** The external apps a flow's triggers and steps use, in CONNECT_APPS order. */
export function appsUsedInFlow(flow: Flow): AppKey[] {
  const used = new Set<AppKey>();
  for (const t of flow.triggers ?? []) {
    const k = String(t.kind ?? '');
    if (k === 'sheet_row') used.add('google');
    if (/ctwa|meta|ad/i.test(k)) used.add('meta');
  }
  for (const s of Object.values(flow.steps)) {
    if (s.type !== 'action') continue;
    for (const a of s.items) {
      const k = a.kind;
      if (k === 'sheets') used.add('google');
      else if (k === 'meta_event') used.add('meta');
      else if (k === 'calendly_link') used.add('calendly');
      else if (k.startsWith('rzp_')) used.add('razorpay');
      else if (k === 'agent' || k.startsWith('ai_')) used.add('ai');
    }
  }
  return CONNECT_APPS.map((d) => d.key).filter((x) => used.has(x));
}

/**
 * A compact "what this bot needs connected" panel for the builder. Lists only
 * the apps this flow actually uses, each with its one connected account and a
 * Connect / Switch button — so an AI-built bot is wired by picking the account
 * in one place; the AI already set up every step that uses it.
 */
export function FlowConnections({ flow }: { flow: Flow }) {
  const { state } = useConnections();
  const apps = appsUsedInFlow(flow);
  const [open, setOpen] = useState<AppKey | null>(null);
  if (!apps.length) return null;
  const defs = CONNECT_APPS.filter((d) => apps.includes(d.key));
  const needed = defs.filter((d) => !state[d.key].connected);
  // Only surface this when something actually needs connecting. When every app
  // the bot uses is already connected there's nothing to do, so it stays hidden.
  if (!needed.length) return null;
  return (
    <View style={{ paddingHorizontal: 12, paddingTop: 10 }}>
    <Card>
      <View style={{ gap: 10 }}>
        <Text variant="micro" weight="700" tone="muted">
          {`CONNECT ${needed.length} APP${needed.length === 1 ? '' : 'S'} THIS BOT USES`}
        </Text>
        {needed.map((d) => {
          const st = state[d.key];
          return (
            <View key={d.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <View style={[styles.rowIcon, { backgroundColor: d.color + '1A' }]}>
                <d.Icon size={16} color={d.color} />
              </View>
              <View style={{ flex: 1 }}>
                <Text variant="bodyStrong" numberOfLines={1}>{d.name}</Text>
                <Text variant="caption" tone={st.connected ? 'muted' : 'danger'} numberOfLines={1}>{st.detail}</Text>
              </View>
              <Button size="sm" variant={st.connected ? 'ghost' : 'primary'} title={st.connected ? 'Switch' : 'Connect'} onPress={() => setOpen(d.key)} />
            </View>
          );
        })}
      </View>
      <ConnectDrawer open={!!open} onClose={() => setOpen(null)} initial={open} />
    </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: 12, padding: 12, gap: 8 },
  rowIcon: { width: 32, height: 32, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 9, height: 9, borderRadius: 5 },
  search: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 10, paddingHorizontal: 10 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { width: 150, alignItems: 'center', gap: 4, borderWidth: 1, borderRadius: 14, padding: 14 },
  icon: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginBottom: 2 },
  badge: { position: 'absolute', top: 8, right: 8, width: 18, height: 18, borderRadius: 9, backgroundColor: '#059669', alignItems: 'center', justifyContent: 'center' },
  notice: { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderRadius: 12, padding: 10 },
  btn: { borderRadius: 8, paddingHorizontal: 12, paddingVertical: 7 },
  apps: { flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, height: 34 },
  count: { minWidth: 16, height: 16, borderRadius: 8, backgroundColor: '#059669', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
});
