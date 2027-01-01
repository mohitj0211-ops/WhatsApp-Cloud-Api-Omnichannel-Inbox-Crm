/**
 * Build a form with AI. The client describes the form in plain words; we ask the engine to
 * plan it and show the plan as numbered steps. Nothing is built until they approve — then the
 * plan loads into the visual builder where they can still tweak everything (our "plan first,
 * build after approval" rule, same as the bot builder).
 */
import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Sparkles } from 'lucide-react-native';
import { useState } from 'react';
import { View } from 'react-native';

import { Button, Input, Screen, Text } from '@/components/ui';
import { showAlert } from '@/lib/dialog';
import { aiPlanForm, setPendingAiSpec, type AiPlan } from '@/services/forms';
import { useFeatures } from '@/services/entitlement';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';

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

  return (
    <Screen title="Build a form with AI" back scroll maxWidth={760}>
      <View style={{ gap: 14, marginTop: 8 }}>
        <View style={{ backgroundColor: colors.primarySoft, borderRadius: radius.lg, padding: 14, gap: 6 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Sparkles size={18} color={colors.primaryText} /><Text variant="bodyStrong" style={{ color: colors.primaryText }}>Describe your form</Text></View>
          <Text variant="caption" style={{ color: colors.primaryText }}>Write in plain words what you want to collect. We’ll plan the screens and questions, show you the plan, and you approve before anything is built.</Text>
        </View>

        <Input
          value={prompt}
          onChangeText={setPrompt}
          placeholder={'e.g. "A booking form for my dental clinic — name, phone, which service, and a preferred date. Add a second screen to upload an X-ray photo."'}
          multiline
          maxLength={100000}
          onContentSizeChange={(ev) => setInputH(Math.min(Math.max(140, ev.nativeEvent.contentSize.height + 24), 640))}
          style={{ height: Math.min(Math.max(140, inputH), 640), textAlignVertical: 'top' }}
        />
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
            <Text variant="micro" tone="muted">You can tweak every screen and question in the builder before publishing.</Text>
          </View>
        ) : null}
      </View>
    </Screen>
  );
}
