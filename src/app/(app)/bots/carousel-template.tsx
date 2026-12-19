/**
 * Create a carousel template (swipeable picture cards, each with its own text and buttons) and send it to Meta
 * for review. Once approved it appears in the bot builder's Carousel message.
 */
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { ExternalLink, Plus, Reply, Trash2, Upload } from 'lucide-react-native';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Button, Card, Screen, Text } from '@/components/ui';
import { showAlert } from '@/lib/dialog';
import { MAX_BYTES, pickForFormat } from '@/lib/pickFile';
import { toast } from '@/lib/toast';
import { createCarouselTemplate, type CarouselDraftCard } from '@/services/bots';
import { fetchAndCacheTemplates, templateName, uploadSendMedia } from '@/services/crm/whatsapp';
import { waKeys } from '@/hooks/queries';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';

const blank = (): CarouselDraftCard => ({ mediaUrl: '', format: 'IMAGE', body: '', buttons: [{ type: 'URL', text: '', url: '' }] });
const vars = (t: string) => [...t.matchAll(/\{\{(\d+)\}\}/g)].length;

export default function CarouselTemplate() {
  const { colors, scheme } = useTheme();
  const { channelId } = useWhatsAppConfig();
  const [name, setName] = useState('');
  const [language, setLanguage] = useState('en');
  const [body, setBody] = useState('');
  const [bodySample, setBodySample] = useState('');
  const [format, setFormat] = useState<'IMAGE' | 'VIDEO'>('IMAGE');
  const [cards, setCards] = useState<CarouselDraftCard[]>([blank(), blank()]);
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [uploading, setUploading] = useState<number | null>(null);
  const setCard = (i: number, p: Partial<CarouselDraftCard>) => setCards((c) => c.map((x, k) => (k === i ? { ...x, ...p } : x)));
  // Every card must have the same buttons: the first card's type and count decide for all.
  const setBtn = (i: number, j: number, p: Partial<CarouselDraftCard['buttons'][number]>) => setCards((c) => c.map((x, k) => (k === i ? { ...x, buttons: x.buttons.map((b, m) => (m === j ? { ...b, ...p } : b)) } : x)));
  const input = (value: string, set: (v: string) => void, placeholder: string, multiline?: boolean) => (
    <TextInput value={value} onChangeText={set} placeholder={placeholder} placeholderTextColor={colors.textFaint} multiline={multiline} style={[styles.input, { color: colors.text, borderColor: colors.border, backgroundColor: colors.surface, minHeight: multiline ? 70 : undefined }]} />
  );
  const kind = format === 'IMAGE' ? 'picture' : 'video';
  const upload = async (i: number) => {
    const f = await pickForFormat(format);
    if (!f) return;
    if (f.size && f.size > MAX_BYTES[format]) { toast(`That ${kind} is too big (up to ${Math.round(MAX_BYTES[format] / 1048576)} MB).`); return; }
    setUploading(i);
    try { setCard(i, { mediaUrl: await uploadSendMedia(format, f) }); toast(`Card ${i + 1}: ${kind} uploaded.`); } catch { toast(`Could not upload that ${kind}. Please try again.`); }
    setUploading(null);
  };
  const fill = (t: string) => t.replace(/\{\{1\}\}/g, bodySample || 'Priya');
  const submit = async () => {
    if (!channelId) return;
    setBusy(true);
    try {
      const r = await createCarouselTemplate(channelId, {
        name: templateName(name), language, body, bodySamples: vars(body) ? [bodySample || 'Sample'] : undefined,
        cards: cards.map((c) => ({ ...c, format, bodySamples: vars(c.body) ? ['Sample'] : undefined })),
      });
      void fetchAndCacheTemplates(channelId).then((all) => qc.setQueryData(waKeys.templates(channelId), all)).catch(() => undefined);
      showAlert('Sent to Meta for review', `“${r.name}” is ${String(r.status ?? 'PENDING').toLowerCase()}. When Meta approves it (usually within minutes to a day) it appears in the Carousel message of the bot builder.`);
      router.back();
    } catch (e) { showAlert('Could not create the template', e instanceof Error ? e.message : 'Try again'); }
    setBusy(false);
  };
  return (
    <Screen title="Carousel template" subtitle="Swipeable cards with a picture, text and buttons" hero scroll maxWidth={760}>
      <View style={{ gap: 12 }}>
        <Card>
          <View style={{ gap: 8 }}>
            {input(name, setName, 'Template name, e.g. new_courses_carousel')}
            <Text variant="micro" tone="muted">{name ? `Saved as: ${templateName(name)}` : 'Lowercase letters, numbers and underscores.'}</Text>
            <Text variant="micro" tone="muted">Language of the message</Text>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {([['en', 'English'], ['hi', 'Hindi'], ['mr', 'Marathi']] as const).map(([code, label]) => (
                <Pressable key={code} onPress={() => setLanguage(code)} style={[styles.chip, { borderColor: language === code ? colors.primary : colors.border, backgroundColor: language === code ? colors.primarySoft : colors.surface }]}>
                  <Text variant="caption" weight="600">{label}</Text>
                </Pressable>
              ))}
            </View>
            {input(body, setBody, 'Message above the cards. Use {{1}} for the customer’s name.', true)}
            {vars(body) ? input(bodySample, setBodySample, 'Example for {{1}}, e.g. Priya') : null}
            <View style={{ flexDirection: 'row', gap: 8 }}>
              {(['IMAGE', 'VIDEO'] as const).map((f) => (
                <Pressable key={f} onPress={() => setFormat(f)} style={[styles.chip, { borderColor: format === f ? colors.primary : colors.border, backgroundColor: format === f ? colors.primarySoft : colors.surface }]}>
                  <Text variant="caption" weight="600">{f === 'IMAGE' ? 'Pictures' : 'Videos'}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        </Card>
        <Card>
          <View style={{ gap: 8 }}>
            <Text variant="bodyStrong">Preview</Text>
            <Text variant="micro" tone="muted">This is how your customer will see it. Swipe the cards sideways.</Text>
            <View style={[styles.wall, { backgroundColor: scheme === 'dark' ? '#0B141A' : '#EFE7DE' }]}>
              <View style={[styles.bubble, { backgroundColor: scheme === 'dark' ? '#202C33' : '#FFFFFF' }]}>
                <Text variant="body">{body ? fill(body) : 'Your message above the cards…'}</Text>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingTop: 6 }}>
                {cards.map((c, i) => (
                  <View key={i} style={[styles.pcard, { backgroundColor: scheme === 'dark' ? '#202C33' : '#FFFFFF' }]}>
                    {c.mediaUrl && format === 'IMAGE' ? <Image source={{ uri: c.mediaUrl }} style={styles.pimg} contentFit="cover" /> : <View style={[styles.pimg, styles.pempty, { backgroundColor: colors.surface }]}><Text variant="micro" tone="muted">{c.mediaUrl ? 'Video added' : `Card ${i + 1} ${kind}`}</Text></View>}
                    <Text variant="caption" style={{ padding: 8 }}>{c.body ? fill(c.body) : 'Card text…'}</Text>
                    {c.buttons.map((b, j) => (
                      <View key={j} style={[styles.pbtn, { borderTopColor: colors.border }]}>
                        {b.type === 'URL' ? <ExternalLink size={13} color="#027EB5" /> : <Reply size={13} color="#027EB5" />}
                        <Text variant="caption" weight="600" style={{ color: '#027EB5' }}>{b.text || 'Button'}</Text>
                      </View>
                    ))}
                  </View>
                ))}
              </ScrollView>
            </View>
          </View>
        </Card>
        {cards.map((c, i) => (
          <Card key={i}>
            <View style={{ gap: 8 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Text variant="bodyStrong" style={{ flex: 1 }}>{`Card ${i + 1}`}</Text>
                {cards.length > 2 ? <Pressable onPress={() => setCards((x) => x.filter((_, k) => k !== i))} hitSlop={8}><Trash2 size={16} color={colors.danger} /></Pressable> : null}
              </View>
              <Pressable onPress={() => { if (uploading === null) void upload(i); }} style={[styles.upload, { borderColor: c.mediaUrl ? colors.success : colors.primary }]}>
                <Upload size={16} color={c.mediaUrl ? colors.success : colors.primary} />
                <Text variant="caption" weight="700" style={{ color: c.mediaUrl ? colors.success : colors.primary }}>{uploading === i ? 'Uploading…' : c.mediaUrl ? `Change the ${kind}` : `Upload a ${kind}`}</Text>
              </Pressable>
              {input(c.mediaUrl, (v) => setCard(i, { mediaUrl: v }), `…or paste a link to the ${kind} (https)`)}
              {input(c.body, (v) => setCard(i, { body: v }), 'Card text (max 160). Use {{1}} for a variable.', true)}
              {c.buttons.map((b, j) => (
                <View key={j} style={{ gap: 6 }}>
                  <View style={{ flexDirection: 'row', gap: 6 }}>
                    {(['URL', 'QUICK_REPLY'] as const).map((t) => (
                      <Pressable key={t} disabled={i > 0} onPress={() => setBtn(i, j, { type: t })} style={[styles.chip, { opacity: i > 0 ? 0.6 : 1, borderColor: b.type === t ? colors.primary : colors.border, backgroundColor: b.type === t ? colors.primarySoft : colors.surface }]}>
                        <Text variant="micro" weight="600">{t === 'URL' ? 'Opens a link' : 'Quick reply'}</Text>
                      </Pressable>
                    ))}
                  </View>
                  {input(b.text, (v) => setBtn(i, j, { text: v }), 'Button text, e.g. View plan (max 25)')}
                  {b.type === 'URL' ? input(b.url ?? '', (v) => setBtn(i, j, { url: v }), 'https://… (end with {{1}} to change per contact)') : null}
                </View>
              ))}
            </View>
          </Card>
        ))}
        {cards.length < 10 ? (
          <Pressable onPress={() => setCards((c) => [...c, { ...blank(), buttons: c[0].buttons.map((b) => ({ ...b, text: b.text, url: b.type === 'URL' ? '' : undefined })) }])} style={styles.add}>
            <Plus size={15} color={colors.primaryText} /><Text variant="caption" tone="primary" weight="700">Add a card</Text>
          </Pressable>
        ) : null}
        <Text variant="micro" tone="muted">Rules from WhatsApp: 2 to 10 cards, all with a picture (or all with a video), the same buttons on every card (up to 2), and carousels are marketing messages. Meta reviews the template before you can send it.</Text>
        <Button title={busy ? 'Sending…' : 'Send to Meta for review'} onPress={() => void submit()} disabled={busy || !name.trim() || !body.trim()} />
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 9, fontSize: 14 },
  chip: { borderWidth: 1, borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6 },
  wall: { borderRadius: 12, padding: 10 },
  bubble: { borderRadius: 10, padding: 10, alignSelf: 'flex-start', maxWidth: '90%' },
  pcard: { width: 200, borderRadius: 10, overflow: 'hidden' },
  pimg: { width: 200, height: 120 },
  pempty: { alignItems: 'center', justifyContent: 'center' },
  pbtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingVertical: 9, borderTopWidth: StyleSheet.hairlineWidth },
  upload: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1.5, borderStyle: 'dashed', borderRadius: 10, paddingVertical: 12 },
  add: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 6 },
});

/** Any error on this screen shows "Something went wrong / Try again" here, and the rest of the app keeps working. */
export { ScreenErrorBoundary as ErrorBoundary } from '@/components/ScreenErrorBoundary';
