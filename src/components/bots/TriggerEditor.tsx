/** Side panel for a trigger card: how it starts the bot, and its settings. */
import * as Clipboard from 'expo-clipboard';
import { Copy, Trash2, X } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { Text } from '@/components/ui';
import { env } from '@/config/env';
import { toast } from '@/lib/toast';
import type { Flow, Trigger } from '@/services/bots';
import { useTheme } from '@/theme/ThemeProvider';
import { TRIGGER_DEF } from './catalog';
import { Box, Chips, Hint } from './StepEditor';

type Props = { trigger: Trigger; flow: Flow; channelId: string; botId: string; published: boolean; onChange: (t: Trigger) => void; onDelete: () => void; onClose: () => void };

const EXPLAIN: Partial<Record<Trigger['kind'], string>> = {
  any: 'Every message that isn’t an answer to a bot starts this bot. Keyword triggers still win. Use it for one main bot only.',
  no_match: 'Runs when a message matches no keyword and no bot is waiting for an answer: your default reply.',
  first_daily: 'Runs on the contact’s first message of the day (India time), unless a keyword or another bot catches it first.',
  new_contact: 'Runs when someone writes for the very first time since bots were switched on for this number.',
  optout: 'Runs when the contact sends STOP or unsubscribe, e.g. to confirm they won’t get more messages. Broadcasts already skip opted-out contacts.',
  ctwa: 'Runs when someone writes to you by tapping a Click-to-WhatsApp ad on Facebook or Instagram. The ad’s id and headline are saved to {{ad_id}} and {{ad_headline}}.',
  template_button: 'Runs when someone taps a quick-reply button on a template you sent (a broadcast). Leave it empty for any button, or list the button titles.',
};

export function TriggerEditor({ trigger: t, flow, channelId, botId, published, onChange, onDelete, onClose }: Props) {
  const { colors } = useTheme();
  const def = TRIGGER_DEF[t.kind];
  const [raw, setRaw] = useState((t.kind === 'template_button' ? t.buttons : t.kind === 'ctwa' ? t.adIds : t.words)?.join(', ') ?? '');
  const list = (v: string) => v.split(',').map((w) => w.trim()).filter(Boolean);
  const link = `${env.legacyUrl}/bothook/${channelId}/${botId}/${t.secret ?? ''}`;
  const to = t.next ? flow.steps[t.next]?.name : null;
  const Icon = def?.Icon;
  return (
    <View style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={[styles.icon, { backgroundColor: '#0596691A' }]}>{Icon ? <Icon size={18} color="#059669" /> : null}</View>
        <View style={{ flex: 1 }}>
          <Text variant="micro" weight="700" style={{ color: '#059669' }}>STARTS WHEN</Text>
          <Text variant="h3">{def?.label ?? t.kind}</Text>
        </View>
        <Pressable onPress={onClose} hitSlop={8}><X size={20} color={colors.textMuted} /></Pressable>
      </View>
      {EXPLAIN[t.kind] ? <Hint>{EXPLAIN[t.kind]}</Hint> : null}

      {t.kind === 'keyword' ? (
        <Section title="Match">
          <Chips value={t.match ?? 'is'} options={[['is', 'Exactly'], ['contains', 'Contains'], ['starts', 'Starts with']]} onChange={(m) => onChange({ ...t, match: m as Trigger['match'] })} />
          <Box value={raw} placeholder="Words, separated by commas: hi, hello, menu" onChangeText={(v) => { setRaw(v); onChange({ ...t, words: list(v) }); }} />
          <Hint>Capital letters and punctuation are ignored. A keyword always starts the bot again from its step, even mid-conversation.</Hint>
        </Section>
      ) : null}
      {t.kind === 'no_match' ? (
        <Section title="How often per contact">
          <Chips value={String(t.every ?? 0)} options={[['0', 'Every time'], ['60', 'Once an hour'], ['1440', 'Once a day'], ['10080', 'Once a week']]} onChange={(v) => onChange({ ...t, every: Number(v) })} />
        </Section>
      ) : null}
      {t.kind === 'ctwa' ? (
        <Section title="Which ads">
          <Box value={raw} placeholder="Any ad (or ad ids, separated by commas)" onChangeText={(v) => { setRaw(v); onChange({ ...t, adIds: list(v) }); }} />
          <Hint>Leave empty to run for every ad. To send different ads to different flows, add one trigger per ad with its ad id.</Hint>
        </Section>
      ) : null}
      {t.kind === 'template_button' ? (
        <Section title="Which buttons">
          <Box value={raw} placeholder="Any button (or titles: Yes I'm in, Interested)" onChangeText={(v) => { setRaw(v); onChange({ ...t, buttons: list(v) }); }} />
        </Section>
      ) : null}
      {t.kind === 'webhook' ? (
        <Section title="Webhook link">
          <View style={[styles.code, { backgroundColor: colors.surfaceAlt }]}>
            <Text variant="micro" selectable style={{ fontFamily: 'monospace', color: colors.text }}>{link}</Text>
          </View>
          <Pressable onPress={() => { void Clipboard.setStringAsync(link); toast('Webhook link copied'); }} style={[styles.copy, { backgroundColor: colors.primarySoft }]}>
            <Copy size={13} color={colors.primary} />
            <Text variant="micro" weight="700" tone="primary">Copy link</Text>
          </Pressable>
          <Hint>Send a POST with JSON from Pabbly, a website form or your server:</Hint>
          <View style={[styles.code, { backgroundColor: colors.surfaceAlt }]}>
            <Text variant="micro" selectable style={{ fontFamily: 'monospace', color: colors.text }}>{'{\n  "number": "919876543210",\n  "name": "Priya",\n  "fields": { "course": "Parenting 101" }\n}'}</Text>
          </View>
          <Hint>The fields are saved on the contact and can be used as {'{{course}}'} in messages. It works once the bot is published{published ? '' : ' (publish to activate this link)'}, and only for test numbers while the bot is in Test. WhatsApp allows free messages only within 24 hours of the customer’s last message.</Hint>
        </Section>
      ) : null}

      <Section title="Then">
        <Text variant="caption">{to ? `Goes to “${to}”` : 'Not connected yet: tap the “+” on the card to add the first step.'}</Text>
        {def?.from ? <Hint>Inspired by: {def.from}</Hint> : null}
      </Section>

      <Pressable onPress={onDelete} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 6 }}>
        <Trash2 size={15} color={colors.danger} />
        <Text variant="caption" weight="600" tone="danger">Remove this trigger</Text>
      </Pressable>
    </View>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.section, { backgroundColor: colors.surface, borderColor: colors.border }]}>
      <Text variant="caption" weight="700" style={{ textTransform: 'uppercase', letterSpacing: 0.4, color: colors.textMuted }}>{title}</Text>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  icon: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  section: { borderWidth: 1, borderRadius: 14, padding: 12, gap: 10 },
  code: { borderRadius: 8, padding: 10 },
  copy: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
});
