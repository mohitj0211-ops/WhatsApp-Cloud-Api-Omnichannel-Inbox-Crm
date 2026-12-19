/** Bots › Connections › AI assistant: provider, write-only key, business knowledge, limits, and a test box. */
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet, TextInput, View } from 'react-native';

import { Button, Card, Text } from '@/components/ui';
import { showAlert } from '@/lib/dialog';
import { toast } from '@/lib/toast';
import { aiGet, aiSave, aiTest, type AiSettings } from '@/services/bots';
import { useTheme } from '@/theme/ThemeProvider';
import { Chips } from './StepEditor';

const PROVIDERS: [string, string][] = [['anthropic', 'Anthropic'], ['openai', 'OpenAI'], ['gemini', 'Gemini']];

export function AiSettingsCard({ channelId }: { channelId: string }) {
  const { colors } = useTheme();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['bots', 'ai', channelId], queryFn: () => aiGet(channelId) });
  const [edits, setF] = useState<Partial<AiSettings>>({});
  const [key, setKey] = useState('');
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  // What is on screen: the saved settings with the person's unsaved edits on top.
  const f: Partial<AiSettings> = { provider: q.data?.provider, model: q.data?.model, system: q.data?.system, knowledge: q.data?.knowledge, fallback: q.data?.fallback, maxPerDay: q.data?.maxPerDay, ...edits };
  const style = [styles.input, { borderColor: colors.border, color: colors.text, backgroundColor: colors.surface }];

  const save = async (extra: { key?: string; clearKey?: boolean } = {}) => {
    setBusy(true);
    try {
      qc.setQueryData(['bots', 'ai', channelId], await aiSave(channelId, { provider: f.provider, model: f.model, system: f.system, knowledge: f.knowledge, fallback: f.fallback, maxPerDay: f.maxPerDay, ...extra }));
      setKey('');
      setF({});
      toast('AI settings saved');
    } catch (e) { showAlert('Could not save', e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  const test = async () => {
    setBusy(true); setAnswer('');
    try { setAnswer((await aiTest(channelId, question)).reply); } catch (e) { showAlert('Test failed', e instanceof Error ? e.message : String(e)); } finally { setBusy(false); }
  };
  const d = q.data;
  return (
    <Card>
      <View style={{ gap: 8 }}>
        <Text variant="micro" weight="700" tone="muted">AI assistant</Text>
        <Text variant="caption" tone="muted">Used by the “AI reply” step in a bot. Pick a provider and paste its API key once. The key is stored on the server and is never shown again.</Text>
        <Chips value={f.provider ?? ''} options={PROVIDERS} onChange={(provider) => setF({ ...f, provider: provider as AiSettings['provider'] })} />
        {f.provider === 'anthropic' ? <Text variant="caption" tone="muted">To understand voice notes, use an OpenAI or Gemini AI connection. (Anthropic can see photos, but can’t listen to voice notes.)</Text> : null}
        <TextInput value={f.model ?? ''} onChangeText={(model) => setF({ ...f, model })} placeholder={`Model (leave empty for ${d?.defaults?.[f.provider ?? ''] ?? 'the default'})`} placeholderTextColor={colors.textFaint} style={style} autoCapitalize="none" autoComplete="off" textContentType="none" {...({ "data-lpignore": "true", "data-1p-ignore": "true" } as object)} />
        <TextInput value={key} onChangeText={setKey} placeholder={d?.hasKey ? 'A key is saved. Paste a new one to replace it.' : 'Paste the API key'} placeholderTextColor={colors.textFaint} style={style} autoCapitalize="none" autoCorrect={false} autoComplete="new-password" textContentType="none" secureTextEntry />
        <TextInput value={f.system ?? ''} onChangeText={(system) => setF({ ...f, system })} placeholder="Who is the assistant? e.g. You are the friendly assistant of Sunrise Dental Clinic in Pune." placeholderTextColor={colors.textFaint} style={[...style, { minHeight: 64 }]} multiline />
        <TextInput value={f.knowledge ?? ''} onChangeText={(knowledge) => setF({ ...f, knowledge })} placeholder="Business knowledge: courses, prices, timings, policies, FAQs. The assistant answers only from this." placeholderTextColor={colors.textFaint} style={[...style, { minHeight: 140 }]} multiline />
        <TextInput value={f.fallback ?? ''} onChangeText={(fallback) => setF({ ...f, fallback })} placeholder="Message when it hands over to a person (optional)" placeholderTextColor={colors.textFaint} style={style} />
        <TextInput value={String(f.maxPerDay ?? 20)} onChangeText={(v) => setF({ ...f, maxPerDay: parseInt(v.replace(/\D/g, ''), 10) || 0 })} placeholder="AI replies per contact per day" placeholderTextColor={colors.textFaint} style={style} keyboardType="number-pad" />
        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button title="Save" loading={busy} disabled={!f.provider} onPress={() => void save(key.trim() ? { key } : {})} />
          {d?.hasKey ? <Button variant="secondary" title="Remove key" onPress={() => void save({ clearKey: true })} /> : null}
        </View>
        {d?.hasKey && d.provider ? (
          <View style={{ gap: 6, marginTop: 6 }}>
            <Text variant="caption" weight="700">Try it (nothing is sent on WhatsApp)</Text>
            <TextInput value={question} onChangeText={setQuestion} placeholder="Type a customer question" placeholderTextColor={colors.textFaint} style={style} />
            <Button variant="secondary" title="Ask" loading={busy} onPress={() => void test()} />
            {answer ? <Text variant="caption">{answer}</Text> : null}
          </View>
        ) : null}
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({ input: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10, fontSize: 14 } });
