/** Choose an approved template and say what goes into each blank, using TagMango words like {{first_name}}. */
import type { Template } from '@ab-ecosystem/cpaas';
import { useState } from 'react';
import { View } from 'react-native';

import { ChipRow, Input, Text } from '@/components/ui';
import { TmChip as Chip } from './tm';
import { TemplatePicker } from '@/components/whatsapp/TemplatePicker';
import { parseTemplate, slotsOf, templateDefaultMedia } from '@/services/crm/whatsapp';
import { TM_VARS, type TmTemplateRef } from '@/services/tagmango';

const GUESS: Record<string, string> = { name: '{{first_name}}', first_name: '{{first_name}}', customer: '{{first_name}}', service: '{{service}}', mango: '{{service}}', product: '{{service}}', course: '{{course}}', webinar: '{{webinar}}', link: '{{link}}', url: '{{link}}', date: '{{webinar_date}}', time: '{{webinar_time}}', amount: '{{amount}}' };
const guess = (name: string, i: number) => GUESS[name.toLowerCase()] ?? (/^\d+$/.test(name) ? (['{{first_name}}', '{{service}}', '{{webinar_datetime}}', '{{link}}'][i] ?? '') : '');

export function refFrom(tpl: Template): TmTemplateRef {
  const parsed = parseTemplate(tpl.components as never);
  const slots = slotsOf(parsed);
  const body = slots.filter((s) => s.part === 'body');
  const buttons = slots.filter((s) => s.part === 'button');
  const media = templateDefaultMedia(tpl);
  const hf = parsed.header.format;
  return {
    name: tpl.name,
    language: tpl.language ?? 'en',
    params: body.map((s, i) => guess(s.name, i)),
    paramNames: body.map((s) => (/^\d+$/.test(s.name) ? '' : s.name)),
    buttonParams: buttons.map((s) => (s.tracked ? '' : '{{link}}')),
    header: hf === 'IMAGE' || hf === 'VIDEO' || hf === 'DOCUMENT' ? { type: hf.toLowerCase() as 'image', url: media?.link ?? (parsed.header.mediaUrl?.startsWith('https://') ? parsed.header.mediaUrl : '') } : null,
    preview: parsed.body,
    category: String(tpl.category ?? ''),
  };
}

export function TemplateBlock({ channelId, value, onChange }: { channelId: string | null; value: TmTemplateRef | null; onChange: (t: TmTemplateRef | null) => void }) {
  const [focusRaw, setFocus] = useState(0);
  const focus = Math.min(focusRaw, Math.max(0, (value?.params.length ?? 1) - 1));
  const setParam = (i: number, v: string) => value && onChange({ ...value, params: value.params.map((p, j) => (j === i ? v : p)) });
  const addVar = (k: string) => value && value.params.length && setParam(focus, `${value.params[focus] ?? ''}{{${k}}}`);
  return (
    <View style={{ gap: 10 }}>
      <TemplatePicker channelId={channelId} value={value?.name ?? ''} onPick={(t) => onChange(refFrom(t))} label="Approved template" />
      {value ? (
        <View style={{ gap: 10 }}>
          {value.preview ? <Text variant="caption" tone="muted">{value.preview}</Text> : null}
          {value.category ? <Chip label={`${value.category.toLowerCase()} message`} tone={value.category === 'MARKETING' ? 'accent' : 'primary'} small /> : null}
          {value.header ? <Input label={`Header ${value.header.type} link (https)`} value={value.header.url} onChangeText={(url) => onChange({ ...value, header: { type: value.header!.type, url } })} autoCapitalize="none" /> : null}
          {value.params.map((p, i) => (
            <Input key={i} label={`Blank ${value.paramNames?.[i] || i + 1}`} value={p} onChangeText={(v) => setParam(i, v)} onFocus={() => setFocus(i)} placeholder="Type text or add a TagMango word below" />
          ))}
          {value.params.length ? (
            <View style={{ gap: 4 }}>
              <Text variant="caption" tone="muted">Tap a word to add it to blank {value.paramNames?.[focus] || focus + 1}</Text>
              <ChipRow>{TM_VARS.map((v) => <Chip key={v.key} label={v.label} small onPress={() => addVar(v.key)} />)}</ChipRow>
            </View>
          ) : null}
          {(value.buttonParams ?? []).map((p, i) => (
            <Input key={`b${i}`} label={`Button link blank ${i + 1}`} value={p} onChangeText={(v) => onChange({ ...value, buttonParams: (value.buttonParams ?? []).map((x, j) => (j === i ? v : x)) })} autoCapitalize="none" />
          ))}
        </View>
      ) : null}
    </View>
  );
}
