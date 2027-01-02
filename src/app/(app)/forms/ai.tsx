/**
 * Build a form with AI. The client describes the form in plain words; we ask the engine to
 * plan it and show the plan as numbered steps. Nothing is built until they approve — then the
 * plan loads into the visual builder where they can still tweak everything (our "plan first,
 * build after approval" rule, same as the bot builder).
 */
import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Check, Sparkles } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Button, Input, Screen, Text } from '@/components/ui';
import { showAlert } from '@/lib/dialog';
import { aiPlanForm, setPendingAiSpec, type AiPlan } from '@/services/forms';
import { useFeatures } from '@/services/entitlement';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';

// One-tap starting points. Tapping fills the box; the owner then tweaks the words before planning.
const STARTERS: { label: string; prompt: string }[] = [
  { label: 'Enquiry / lead', prompt: 'A lead enquiry form: full name, phone number, email, and which service they\'re interested in (pick from a list), plus a short message box.' },
  { label: 'Appointment booking', prompt: 'A booking form for my clinic: name, phone, which service (dropdown), and a preferred date. Add a second screen where they can upload a photo.' },
  { label: 'Job application', prompt: 'A job application: name, phone, email, position applying for (dropdown), years of experience (number), and a screen to upload their CV/resume.' },
  { label: 'Event RSVP', prompt: 'An event RSVP: name, phone, will they attend (Yes / No), number of guests, and any dietary notes.' },
  { label: 'Feedback', prompt: 'A customer feedback form: name (optional), how would they rate us 1–5, what did they like, and what can we improve.' },
];

export default function AiFormBuilder() {
  const { colors, radius } = useTheme();
  const { channelId } = useWhatsAppConfig();
  const e = useFeatures(channelId);
  const [prompt, setPrompt] = useState('');
  const [plan, setPlan] = useState<AiPlan | null>(null);
  const [inputH, setInputH] = useState(140); // grows with the text so long pasted prompts are readable

  const planMut = useMutation({
    mutationFn: () => aiPlanForm(channelId!, prompt.trim()),
    onSuccess: (p) => setPlan(p),
    onError: (err) => showAlert("Couldn't draft that", (err as Error).message),
  });

  const build = () => { if (plan) { setPendingAiSpec(plan.spec); router.replace('/(app)/forms/new?ai=1'); } };

  if (!channelId) return <Screen title="Build with AI" back scroll><Text tone="muted">Connect a WhatsApp number first.</Text></Screen>;
  if (!e.features.aiBotBuilder) return <Screen title="Build with AI" back scroll><Text tone="muted">Build with AI isn’t part of this plan — but you can still build a form yourself from the Forms screen.</Text></Screen>;

  const tips = [
    'List what you want to collect — name, phone, which service, a date, a photo, anything.',
    'Say “put the uploads on their own screen” to split a long form into steps.',
    'Want a question to appear only for a certain answer? Just say so — e.g. “ask for company name only if they pick Business”.',
  ];

  return (
    <Screen title="Build a form with AI" back scroll maxWidth={760}>
      <View style={{ gap: 14, marginTop: 8 }}>
        <View style={{ backgroundColor: colors.primarySoft, borderRadius: radius.lg, padding: 14, gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Sparkles size={18} color={colors.primaryText} /><Text variant="bodyStrong" style={{ color: colors.primaryText }}>Describe your form in plain words</Text></View>
          <Text variant="caption" style={{ color: colors.primaryText }}>Tell us what you want to collect. We’ll plan the screens and questions, show you the plan, and nothing is built until you approve.</Text>
        </View>

        {/* Starting points — tap one to fill the box, then edit it. */}
        {!plan ? (
          <View style={{ gap: 8 }}>
            <Text variant="micro" tone="muted" weight="700" style={{ letterSpacing: 0.6 }}>START FROM AN EXAMPLE</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {STARTERS.map((s) => (
                <Pressable key={s.label} onPress={() => setPrompt(s.prompt)} accessibilityRole="button" style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderColor: colors.border, backgroundColor: pressed ? colors.surfaceAlt : colors.surface, borderRadius: 999, paddingVertical: 8, paddingHorizontal: 13 }]}>
                  <Sparkles size={13} color={colors.primary} /><Text variant="caption" weight="600">{s.label}</Text>
                </Pressable>
              ))}
            </View>
          </View>
        ) : null}

        <Input
          value={prompt}
          onChangeText={setPrompt}
          placeholder={'e.g. "A booking form for my dental clinic — name, phone, which service, and a preferred date. Add a second screen to upload an X-ray photo."'}
          multiline
          maxLength={100000}
          onContentSizeChange={(ev) => setInputH(Math.min(Math.max(140, ev.nativeEvent.contentSize.height + 24), 640))}
          style={{ height: Math.min(Math.max(140, inputH), 640), textAlignVertical: 'top' }}
        />

        {!plan ? (
          <View style={{ backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: radius.lg, padding: 14, gap: 7 }}>
            <Text variant="micro" tone="muted" weight="700" style={{ letterSpacing: 0.6 }}>TIPS FOR A GREAT FORM</Text>
            {tips.map((t, i) => (
              <View key={i} style={{ flexDirection: 'row', gap: 8, alignItems: 'flex-start' }}>
                <Check size={14} color={colors.primary} style={{ marginTop: 2 }} />
                <Text variant="caption" tone="muted" style={{ flex: 1 }}>{t}</Text>
              </View>
            ))}
          </View>
        ) : null}

        <Button title={plan ? 'Re-plan' : 'Plan my form'} loading={planMut.isPending} disabled={prompt.trim().length < 5} onPress={() => { setPlan(null); planMut.mutate(); }} />

        {plan ? (
          <View style={{ backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: radius.lg, padding: 16, gap: 10 }}>
            <Text variant="bodyStrong">Here’s the plan</Text>
            <View style={{ gap: 3 }}>
              {plan.steps.map((s, i) => {
                const header = /^screen\s*\d/i.test(s.trim());
                return <Text key={i} variant={header ? 'bodyStrong' : 'caption'} style={{ color: header ? colors.text : colors.textMuted, marginTop: header && i ? 6 : 0 }}>{s}</Text>;
              })}
            </View>
            <Text variant="micro" tone="muted">{plan.spec.screens.length} screen{plan.spec.screens.length > 1 ? 's' : ''} · {plan.spec.screens.reduce((n, s) => n + s.fields.length, 0)} questions</Text>
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 4, flexWrap: 'wrap' }}>
              <Button title="Build this form" onPress={build} />
              <Button title="Change the prompt" variant="ghost" onPress={() => setPlan(null)} />
            </View>
            <Text variant="micro" tone="muted">You can tweak every screen and question in the builder before publishing — including sending people to different screens based on their answers.</Text>
          </View>
        ) : null}
      </View>
    </Screen>
  );
}
