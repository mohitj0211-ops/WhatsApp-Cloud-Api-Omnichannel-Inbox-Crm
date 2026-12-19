/** New AI agent: the owner describes the business and we write the whole agent from it. */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Sparkles } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Button, Card, EmptyState, Row, Screen, Text } from '@/components/ui';
import { Field, NoAiCard, Pills, useIsClient } from '@/components/agents/parts';
import { showAlert } from '@/lib/dialog';
import { agentKeys, agentsEnabled, createAgent, generateAgent, getAgent, listAgents, type Industry } from '@/services/agents';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';

const INDUSTRIES: { value: Industry; label: string; hints: string[] }[] = [
  { value: 'clinic', label: 'Clinic / Doctor', hints: ['Doctors and what you treat', 'Clinic days and timings', 'Consultation fees', 'Address and landmark', 'How to book an appointment', 'What to do in an emergency'] },
  { value: 'coaching', label: 'Coaching / Classes', hints: ['Courses, classes and age groups', 'Fees and how long each course runs', 'Batch timings', 'Online or at a centre (address)', 'Demo or trial class', 'How to join and pay'] },
  { value: 'salon', label: 'Salon / Spa', hints: ['Services you offer', 'Prices', 'Open days and timings', 'Address', 'How to book', 'Late or cancellation rule'] },
  { value: 'shop', label: 'Shop / E-commerce', hints: ['What you sell, with prices', 'Delivery areas and charges', 'How long delivery takes', 'Payment options (UPI, cash on delivery)', 'Return and exchange rules', 'How to order'] },
  { value: 'realestate', label: 'Real estate', hints: ['Projects and locations', 'Sizes and price ranges', 'Ready to move or possession date', 'Site visit timings', 'Home loan help', 'Who customers will speak to'] },
  { value: 'restaurant', label: 'Restaurant', hints: ['Menu favourites with prices', 'Open timings', 'Dine-in, takeaway or delivery', 'Delivery areas', 'Table booking', 'Veg or Jain options'] },
  { value: 'services', label: 'Services', hints: ['Services you offer', 'Prices or how you give a quote', 'Areas you cover', 'Working days and timings', 'How to book', 'Payment terms'] },
  { value: 'other', label: 'Other', hints: ['What you sell', 'Prices', 'Timings', 'Where you are', 'How customers buy from you', 'Questions customers ask most'] },
];
const STEPS = ['Reading what you wrote…', 'Reading your website…', 'Writing your agent…', 'Adding questions and answers…', 'Making your to-do list…', 'Almost done…'];

export default function NewAgentScreen() {
  const { colors } = useTheme();
  const { channelId } = useWhatsAppConfig();
  const qc = useQueryClient();
  const list = useQuery({ queryKey: agentKeys.list(channelId), queryFn: () => listAgents(channelId!), enabled: !!channelId && agentsEnabled() });
  const [industry, setIndustry] = useState<Industry | null>(null);
  const [desc, setDesc] = useState('');
  const [site, setSite] = useState('');
  const [step, setStep] = useState(0);
  const ind = INDUSTRIES.find((i) => i.value === industry);

  const open = (id: string, tab?: string) => {
    void qc.invalidateQueries({ queryKey: agentKeys.list(channelId) });
    router.replace({ pathname: '/(app)/agents/[id]', params: tab ? { id, tab } : { id } });
  };
  const make = useMutation({
    mutationFn: () => { setStep(0); return generateAgent(channelId!, { description: desc.trim(), website: site.trim() || undefined, industry: ind?.label }); },
    // The server may restart in the middle: only open the agent once it's really there.
    onSuccess: async (a) => {
      const there = await getAgent(channelId!, a.id).then(() => true, () => false);
      if (there) open(a.id, 'setup');
      else showAlert('Couldn’t finish creating your agent', 'Please try again. Nothing was lost from what you wrote.');
    },
    onError: (e: Error) => showAlert('Couldn’t finish creating your agent', `${e.message} Please try again; what you wrote is still here.`),
  });
  const blank = useMutation({
    mutationFn: () => createAgent(channelId!, { name: 'New agent' }),
    onSuccess: (a) => open(a.id, 'setup'),
    onError: (e: Error) => showAlert('Could not create the agent', e.message),
  });

  // The AI writes everything in one go: show what it's doing meanwhile.
  useEffect(() => {
    if (!make.isPending) return;
    const t = setInterval(() => setStep((s) => {
      let n = Math.min(s + 1, STEPS.length - 1);
      if (n === 1 && !site.trim()) n = 2;
      return n;
    }), 6000);
    return () => clearInterval(t);
  }, [make.isPending, site]);

  const isClient = useIsClient();
  const aiReady = !isClient || list.data?.aiReady !== false;
  const enough = desc.trim().length >= 30;
  if (isClient && !channelId) {
    return (
      <Screen title="New AI agent" back>
        <EmptyState icon={<Sparkles />} title="Connect your WhatsApp number first" body="AI agents answer customers on your WhatsApp number. Connect it, then come back here." action="Connect my number" onAction={() => router.push('/(app)/channels')} />
      </Screen>
    );
  }
  return (
    <Screen
      title="New AI agent"
      back
      scroll
      footer={
        <Row style={{ justifyContent: 'flex-end' }}>
          <Button title={make.isPending ? STEPS[step] : 'Create my agent'} icon={<Sparkles size={18} color={colors.onPrimary} />} loading={make.isPending} disabled={!enough || !aiReady || make.isPending} onPress={() => make.mutate()} />
        </Row>
      }
    >
      <View style={{ gap: 12 }}>
        {!aiReady ? <NoAiCard /> : null}
        <Card style={{ gap: 12 }}>
          <View style={{ gap: 4 }}>
            <Text variant="h2">Tell us about your business</Text>
            <Text variant="caption" tone="muted">
              Write it the way you’d explain it to a new staff member. We’ll set up your agent from this: who it is, what it knows, the questions it can answer and when it brings in your team. We never make up prices or timings; anything missing goes on a short to-do list for you.
            </Text>
          </View>
          <Text variant="bodyStrong">What kind of business is it?</Text>
          <Pills options={INDUSTRIES.map((i) => ({ value: i.value, label: i.label }))} value={industry ? [industry] : []} onChange={([v]) => setIndustry(v ?? null)} />
          {ind ? (
            <View style={{ gap: 2, padding: 10, borderRadius: 10, backgroundColor: colors.surfaceAlt }}>
              <Text variant="caption" style={{ fontWeight: '700' }}>Good to include</Text>
              {ind.hints.map((h) => <Text key={h} variant="caption" tone="muted">• {h}</Text>)}
            </View>
          ) : null}
          <Field
            label="About your business"
            value={desc}
            onChange={setDesc}
            lines={10}
            placeholder={ind ? `For example: ${ind.hints.slice(0, 3).join(', ').toLowerCase()}…` : 'What you sell, for whom, where you are, prices, timings, how people buy…'}
          />
          {desc.trim() && !enough ? <Text variant="caption" tone="muted">A few more words please: at least a couple of lines.</Text> : null}
          <Field label="Your website (optional)" hint="We read the page and add it to what your agent knows." value={site} onChange={setSite} placeholder="www.yourbusiness.com" keyboard="url" />
        </Card>
        {make.isPending ? <Text variant="caption" tone="muted">This takes up to a minute. Please keep this page open.</Text> : null}
        <Button variant="ghost" title="Or start with a blank agent and fill it in yourself" loading={blank.isPending} disabled={make.isPending} onPress={() => blank.mutate()} style={{ alignSelf: 'flex-start' }} />
      </View>
    </Screen>
  );
}

/** Any error on this screen shows "Something went wrong / Try again" here, and the rest of the app keeps working. */
export { ScreenErrorBoundary as ErrorBoundary } from '@/components/ScreenErrorBoundary';
