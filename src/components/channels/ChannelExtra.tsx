/**
 * More of a channel's page: Billing (every billed conversation), QR codes,
 * the business's legal and customer-care details, the catalog switches, and
 * a few extra facts about the number.
 */
import { ListSkeleton } from '@/components/ListSkeleton';
import { toast } from '@/lib/toast';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Clipboard from 'expo-clipboard';
import * as WebBrowser from 'expo-web-browser';
import { Copy, ExternalLink, Pencil, Plus, QrCode as QrIcon } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Image, Pressable, View } from 'react-native';

import { Button, Card, Chip, Divider, EmptyState, Input, Row, Stack, Text } from '@/components/ui';
import { Switch } from '@/components/ui/kit';
import { channelKeys } from '@/hooks/channels';
import { showAlert } from '@/lib/dialog';
import { formatMoney } from '@/lib/money';
import { formatWhen } from '@/lib/time';
import {
  billingRows, costByBroadcast, ENTITY_TYPES, fromLedger, getCommerce, getCompliance, listQrCodes, messageTotals, metaLink, saveCommerce, saveCompliance, saveQrCode, spendByCategory,
  type Channel, type Compliance, type NumberHealth, type QrCode,
} from '@/services/crm/channels';
import { listBroadcasts } from '@/services/broadcasts';
import { listCampaigns } from '@/services/crm/campaigns';
import { describeCrmError } from '@/services/crm/client';
import { useTheme } from '@/theme/ThemeProvider';

const fail = (title: string) => (err: unknown) => showAlert(title, describeCrmError(err));
const nice = (s: string) => s.replace(/_/g, ' ').toLowerCase().replace(/^./, (c) => c.toUpperCase());
const copy = async (text: string, what: string) => { await Clipboard.setStringAsync(text); toast(`${what} copied`); };

/* --------------------------------- billing --------------------------------- */

const PERIODS = [{ d: 7, l: '7 days' }, { d: 30, l: '30 days' }, { d: 90, l: '90 days' }, { d: 0, l: 'All time' }];

export function BillingTab({ channel }: { channel: Channel }) {
  const { colors } = useTheme();
  const [days, setDays] = useState(30);
  const [typed, setTyped] = useState('');
  const [search, setSearch] = useState('');
  useEffect(() => { const t = setTimeout(() => setSearch(typed.trim()), 400); return () => clearTimeout(t); }, [typed]);
  const currency = channel.wallet?.currency || 'INR';
  const spend = useQuery({ queryKey: [...channelKeys.prop(channel.id, 'spend'), days], queryFn: () => spendByCategory(channel.id, days || 3650), staleTime: 5 * 60_000 });
  const log = useInfiniteQuery({
    queryKey: [...channelKeys.prop(channel.id, 'billing'), days, search],
    queryFn: ({ pageParam }) => billingRows(channel.id, pageParam, { days, search }),
    initialPageParam: 1,
    getNextPageParam: (last, all) => (all.length < last.pages ? all.length + 1 : undefined),
  });
  const casts = useQuery({ queryKey: [...channelKeys.prop(channel.id, 'broadcast-cost'), days], queryFn: async () => {
      // Broadcasts sent from this panel (carried by one or more campaigns), plus campaigns made directly.
      const [bc, cm] = await Promise.all([listBroadcasts(channel.id).catch(() => []), listCampaigns().then((r) => r.data ?? []).catch(() => [])]);
      const seen = new Set<string>();
      const casts = [
        ...bc.map((b) => ({ id: b.id, name: b.name, when: b.triggeredAt ?? b.scheduledAt ?? b.createdAt ?? 0, ids: [...(b.oldIds ?? []), b.id] })),
        ...cm.map((c) => ({ id: c.id, name: c.name, when: Date.parse(String(c.processedAt ?? c.scheduledAt ?? c.completedAt ?? '')) || 0, ids: [c.id] })),
      ].filter((c) => (seen.has(c.id) ? false : (seen.add(c.id), true)));
      return costByBroadcast(channel.id, casts, days);
    }, staleTime: 5 * 60_000, retry: false });
  const rows = log.data?.pages.flatMap((p) => p.rows) ?? [];
  const cats = spend.data ?? [];
  const total = cats.reduce((n, r) => n + (Number(r.totalDeductionAmount) || 0), 0);
  const count = cats.reduce((n, r) => n + (r.totalRecords || 0), 0);
  return (
    <Stack>
      <Row gap={8} style={{ flexWrap: 'wrap' }}>
        {PERIODS.map((p) => <Chip key={p.d} label={p.l} selected={days === p.d} onPress={() => setDays(p.d)} small />)}
      </Row>
      <Card style={{ gap: 12 }}>
        <Row gap={8} style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
          <Text variant="h3">What WhatsApp charged</Text>
          <Text variant="h3">{formatMoney(fromLedger(total), currency)} <Text variant="caption" tone="muted">· {count.toLocaleString()} conversations</Text></Text>
        </Row>
        <Row gap={10} style={{ flexWrap: 'wrap' }}>
          {cats.length ? cats.map((r) => (
            <View key={r.group} style={{ minWidth: 150, flexGrow: 1, borderWidth: 1, borderColor: colors.border, borderRadius: 12, padding: 12, gap: 2 }}>
              <Text variant="micro" tone="muted">{nice(r.group)}</Text>
              <Text variant="bodyStrong">{formatMoney(fromLedger(Number(r.totalDeductionAmount) || 0), currency)}</Text>
              <Text variant="micro" tone="faint">{(r.totalRecords || 0).toLocaleString()} conversations</Text>
            </View>
          )) : <Text variant="caption" tone="muted">{spend.isLoading ? 'Loading…' : 'Nothing was charged in this period.'}</Text>}
        </Row>
        <Text variant="micro" tone="faint">Meta's final monthly report can differ by up to about 15%. Any difference is adjusted in the channel balance within the next two months.</Text>
      </Card>
      <Card padded={false}>
        <View style={{ paddingHorizontal: 16, paddingTop: 14, paddingBottom: 8, gap: 2 }}>
          <Text variant="h3">Cost of each broadcast</Text>
          <Text variant="caption" tone="muted">Your recent broadcasts, and what WhatsApp charged for each in this period.</Text>
        </View>
        {casts.isLoading ? <View style={{ padding: 16 }}><Text variant="caption" tone="muted">Adding up each broadcast…</Text></View>
          : casts.isError ? <View style={{ padding: 16 }}><Text variant="caption" tone="muted">Could not load the broadcasts: {describeCrmError(casts.error)}</Text></View>
          : !(casts.data ?? []).length ? <View style={{ padding: 16 }}><Text variant="caption" tone="muted">No broadcast was charged in this period.</Text></View>
          : (casts.data ?? []).map((b, i, all) => (
            <View key={b.id}>
              <Row gap={12} style={{ paddingHorizontal: 16, paddingVertical: 11 }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="bodyStrong" numberOfLines={1}>{b.name}</Text>
                  <Text variant="micro" tone="faint">{[b.when ? formatWhen(new Date(b.when).toISOString()) : '', `${b.conversations.toLocaleString()} charged messages`, b.conversations ? `${formatMoney(b.amount / b.conversations, currency)} each` : ''].filter(Boolean).join(' · ')}</Text>
                </View>
                <Text variant="bodyStrong">{formatMoney(b.amount, currency)}</Text>
              </Row>
              {i < all.length - 1 ? <Divider /> : null}
            </View>
          ))}
      </Card>
      <Text variant="h3">Every charged conversation</Text>
      <Input value={typed} onChangeText={setTyped} placeholder="Search by number, country or category" />
      {log.isLoading ? <ListSkeleton rows={6} /> : log.isError ? (
        <EmptyState title="Could not load the billing list" body={describeCrmError(log.error)} action="Try again" onAction={() => void log.refetch()} />
      ) : !rows.length ? <EmptyState title="No billed conversations here" body="Try a longer period or clear the search." /> : (
        <Card padded={false}>
          {rows.map((r, i) => (
            <View key={r.id}>
              <Row gap={12} style={{ paddingHorizontal: 16, paddingVertical: 11 }}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Text variant="bodyStrong">{/^\+?\d{7,}$/.test(r.to) ? `+${r.to.replace(/^\+/, '')}` : r.to || 'Conversation'}</Text>
                  <Text variant="micro" tone="faint">{[formatWhen(r.at), r.category ? nice(r.category) : '', r.country, r.template].filter(Boolean).join(' · ')}</Text>
                </View>
                <Text variant="bodyStrong" style={{ color: r.billable ? colors.text : colors.textFaint }}>{r.billable ? formatMoney(r.amount, r.currency) : 'Free'}</Text>
              </Row>
              {i < rows.length - 1 ? <Divider /> : null}
            </View>
          ))}
          {log.hasNextPage ? <View style={{ padding: 12 }}><Button title="Load more" variant="ghost" onPress={() => void log.fetchNextPage()} loading={log.isFetchingNextPage} full /></View> : null}
        </Card>
      )}
    </Stack>
  );
}

/* -------------------------------- QR codes -------------------------------- */

export function QrTab({ channel }: { channel: Channel }) {
  const { colors } = useTheme();
  const qc = useQueryClient();
  const key = channelKeys.prop(channel.id, 'qr_code');
  const list = useQuery({ queryKey: key, queryFn: () => listQrCodes(channel.id), retry: false });
  const [editing, setEditing] = useState<QrCode | 'new' | null>(null);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const open = (q: QrCode | 'new') => { setEditing(q); setMsg(q === 'new' ? '' : q.prefilled_message); };
  const save = async () => {
    if (!msg.trim()) return showAlert('Type a message', 'This is the message that is already typed for the customer when they scan the code.');
    setBusy(true);
    try {
      await saveQrCode(channel.id, msg.trim(), editing && editing !== 'new' ? editing.code : undefined);
      await qc.invalidateQueries({ queryKey: key });
      toast(editing === 'new' ? 'QR code created' : 'QR code updated');
      setEditing(null);
    } catch (e) { fail('Could not save the QR code')(e); } finally { setBusy(false); }
  };
  const form = editing ? (
    <Card style={{ gap: 10 }}>
      <Text variant="h3">{editing === 'new' ? 'New QR code' : 'Change the message'}</Text>
      <Text variant="caption" tone="muted">When a customer scans the code, WhatsApp opens a chat with you with this message already typed. They only have to tap Send.</Text>
      <Input value={msg} onChangeText={setMsg} placeholder="Hi, I want to know more" multiline maxLength={140} />
      <Row gap={8}>
        <Button title={editing === 'new' ? 'Create QR code' : 'Save'} onPress={() => void save()} loading={busy} />
        <Button title="Cancel" variant="ghost" onPress={() => setEditing(null)} />
      </Row>
    </Card>
  ) : null;
  const rows = list.data ?? [];
  return (
    <Stack>
      <Row gap={8} style={{ justifyContent: 'space-between', flexWrap: 'wrap' }}>
        <View style={{ flex: 1, minWidth: 220 }}>
          <Text variant="h3">QR codes</Text>
          <Text variant="caption" tone="muted">Print one on a bill, a poster or a visiting card. A scan starts a WhatsApp chat with this number.</Text>
        </View>
        {editing ? null : <Button title="Create QR code" icon={<Plus size={16} color="#fff" />} onPress={() => open('new')} />}
      </Row>
      {form}
      {list.isLoading ? <ListSkeleton rows={3} /> : list.isError ? (
        <EmptyState title="Could not load the QR codes" body={describeCrmError(list.error)} action="Try again" onAction={() => void list.refetch()} />
      ) : !rows.length ? (editing ? null : <EmptyState icon={<QrIcon size={26} color={colors.textMuted} />} title="No QR code yet" body="Create one and customers can start a chat by scanning it." action="Create QR code" onAction={() => open('new')} />) : (
        rows.map((q) => (
          <Card key={q.code} style={{ gap: 12 }}>
            <Row gap={14} style={{ alignItems: 'flex-start', flexWrap: 'wrap' }}>
              {q.qr_image_url ? <Image source={{ uri: q.qr_image_url }} style={{ width: 132, height: 132, borderRadius: 10, backgroundColor: '#fff' }} accessibilityLabel="QR code" /> : null}
              <View style={{ flex: 1, minWidth: 220, gap: 6 }}>
                <Text variant="micro" tone="muted">Message already typed for the customer</Text>
                <Text variant="bodyStrong">{q.prefilled_message}</Text>
                <Pressable onPress={() => void copy(q.deep_link_url, 'Link')} accessibilityRole="button" accessibilityLabel="Copy the link">
                  <Text variant="caption" tone="primary" numberOfLines={1}>{q.deep_link_url}</Text>
                </Pressable>
                <Row gap={8} style={{ flexWrap: 'wrap', marginTop: 4 }}>
                  <Button title="Copy link" variant="secondary" icon={<Copy size={14} color={colors.text} />} onPress={() => void copy(q.deep_link_url, 'Link')} />
                  {q.qr_image_url ? <Button title="Open picture" variant="secondary" icon={<ExternalLink size={14} color={colors.text} />} onPress={() => void WebBrowser.openBrowserAsync(q.qr_image_url!)} /> : null}
                  <Button title="Change message" variant="ghost" icon={<Pencil size={14} color={colors.text} />} onPress={() => open(q)} />
                </Row>
              </View>
            </Row>
          </Card>
        ))
      )}
    </Stack>
  );
}

/* ---------------------- legal details and catalog switches ---------------------- */

export function ProfileExtras({ channel }: { channel: Channel }) {
  const qc = useQueryClient();
  const cKey = channelKeys.prop(channel.id, 'business_compliance');
  const mKey = channelKeys.prop(channel.id, 'business_commerce');
  const comp = useQuery({ queryKey: cKey, queryFn: () => getCompliance(channel.id), retry: false });
  const shop = useQuery({ queryKey: mKey, queryFn: () => getCommerce(channel.id), retry: false });
  const [f, setF] = useState<Compliance>({});
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (comp.data) setF(comp.data); }, [comp.data]);
  const care = f.customer_care_details ?? {};
  const officer = f.grievance_officer_details ?? {};
  const save = async () => {
    setBusy(true);
    try { await saveCompliance(channel.id, { entity_name: f.entity_name, entity_type: f.entity_type, ...(f.entity_type === 'OTHER' ? { entity_type_custom: f.entity_type_custom } : {}), customer_care_details: care, grievance_officer_details: officer }); await qc.invalidateQueries({ queryKey: cKey }); toast('Saved'); }
    catch (e) { fail('Could not save')(e); } finally { setBusy(false); }
  };
  const flip = async (k: 'is_cart_enabled' | 'is_catalog_visible', v: boolean) => {
    try { await saveCommerce(channel.id, { [k]: v }); await qc.invalidateQueries({ queryKey: mKey }); toast('Saved'); } catch (e) { fail('Could not change it')(e); }
  };
  const openMeta = async (target: 'meta_catalog_manager' | 'link_whatsApp_catalog') => {
    try { const u = await metaLink(channel.id, target); if (u) await WebBrowser.openBrowserAsync(u); else showAlert('No link', 'Meta did not give a link for this number.'); } catch (e) { fail('Could not open it')(e); }
  };
  return (
    <Stack>
      <Card style={{ gap: 12 }}>
        <Text variant="h3">Catalog and cart</Text>
        <Row gap={12} style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}><Text variant="bodyStrong">Show my catalog</Text><Text variant="caption" tone="muted">Customers see a shop button in the chat.</Text></View>
          <Switch value={!!shop.data?.is_catalog_visible} onChange={(v) => void flip('is_catalog_visible', v)} />
        </Row>
        <Row gap={12} style={{ justifyContent: 'space-between' }}>
          <View style={{ flex: 1 }}><Text variant="bodyStrong">Allow a cart</Text><Text variant="caption" tone="muted">Customers can add products and send you the cart.</Text></View>
          <Switch value={!!shop.data?.is_cart_enabled} onChange={(v) => void flip('is_cart_enabled', v)} />
        </Row>
        <Row gap={8} style={{ flexWrap: 'wrap' }}>
          <Button title="Link a catalog" variant="secondary" onPress={() => void openMeta('link_whatsApp_catalog')} />
          <Button title="Open Meta catalog manager" variant="ghost" onPress={() => void openMeta('meta_catalog_manager')} />
        </Row>
      </Card>
      <Card style={{ gap: 12 }}>
        <Text variant="h3">Legal and customer-care details</Text>
        <Text variant="caption" tone="muted">Shown to customers in India on your WhatsApp business page.</Text>
        <Input label="Legal name of the business" value={f.entity_name ?? ''} onChangeText={(v) => setF({ ...f, entity_name: v })} />
        <View style={{ gap: 6 }}>
          <Text variant="caption" tone="muted">Type of business</Text>
          <Row gap={6} style={{ flexWrap: 'wrap' }}>
            {ENTITY_TYPES.map((e) => <Chip key={e} label={nice(e)} selected={f.entity_type === e} onPress={() => setF({ ...f, entity_type: e })} small />)}
          </Row>
        </View>
        {f.entity_type === 'OTHER' ? <Input label="Which type?" value={f.entity_type_custom ?? ''} onChangeText={(v) => setF({ ...f, entity_type_custom: v })} /> : null}
        <Text variant="bodyStrong">Customer care</Text>
        <Input label="Email" value={care.email ?? ''} onChangeText={(v) => setF({ ...f, customer_care_details: { ...care, email: v } })} keyboardType="email-address" autoCapitalize="none" />
        <Input label="Mobile number" value={care.mobile_number ?? ''} onChangeText={(v) => setF({ ...f, customer_care_details: { ...care, mobile_number: v } })} keyboardType="phone-pad" />
        <Input label="Landline number" value={care.landline_number ?? ''} onChangeText={(v) => setF({ ...f, customer_care_details: { ...care, landline_number: v } })} keyboardType="phone-pad" />
        <Text variant="bodyStrong">Grievance officer</Text>
        <Input label="Name" value={officer.name ?? ''} onChangeText={(v) => setF({ ...f, grievance_officer_details: { ...officer, name: v } })} />
        <Input label="Email" value={officer.email ?? ''} onChangeText={(v) => setF({ ...f, grievance_officer_details: { ...officer, email: v } })} keyboardType="email-address" autoCapitalize="none" />
        <Input label="Mobile number" value={officer.mobile_number ?? ''} onChangeText={(v) => setF({ ...f, grievance_officer_details: { ...officer, mobile_number: v } })} keyboardType="phone-pad" />
        <Input label="Landline number" value={officer.landline_number ?? ''} onChangeText={(v) => setF({ ...f, grievance_officer_details: { ...officer, landline_number: v } })} keyboardType="phone-pad" />
        <Row><Button title="Save details" onPress={() => void save()} loading={busy} /></Row>
      </Card>
    </Stack>
  );
}

/* ------------------------ extra facts about the number ------------------------ */

export function NumberExtras({ channel, health }: { channel: Channel; health?: NumberHealth | null }) {
  const totals = useQuery({ queryKey: channelKeys.prop(channel.id, 'message_analytics'), queryFn: () => messageTotals(channel.id, 30), retry: false, staleTime: 30 * 60_000 });
  const h = (health ?? {}) as Record<string, unknown>;
  const yes = (v: unknown) => (v === true ? 'Yes' : v === false ? 'No' : typeof v === 'string' && v ? nice(v) : '');
  const facts: [string, string][] = ([
    ['Display name', typeof h.verified_name === 'string' ? h.verified_name : ''],
    ['Display name status', yes(h.name_status)],
    ['Two-step PIN set', yes(h.is_pin_enabled)],
    ['Number verification', yes(h.code_verification_status)],
    ['Official business account (blue tick)', yes(h.is_official_business_account)],
    ['Shows in WhatsApp search', yes(h.search_visibility ?? h.eligibility_for_api_business_global_search)],
    ['Messages sent (30 days)', totals.data ? totals.data.sent.toLocaleString() : ''],
    ['Messages delivered (30 days)', totals.data ? totals.data.delivered.toLocaleString() : ''],
  ] as [string, string][]).filter(([, v]) => v);
  if (!facts.length) return null;
  return (
    <Card padded={false}>
      <Text variant="bodyStrong" style={{ paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6 }}>More about this number</Text>
      {facts.map(([l, v], i) => (
        <View key={l}>
          <Row gap={12} style={{ paddingHorizontal: 16, paddingVertical: 11 }}>
            <Text variant="caption" tone="muted" style={{ flex: 1 }}>{l}</Text>
            <Text variant="bodyStrong" style={{ flexShrink: 1, textAlign: 'right' }}>{v}</Text>
          </Row>
          {i < facts.length - 1 ? <Divider /> : null}
        </View>
      ))}
    </Card>
  );
}
