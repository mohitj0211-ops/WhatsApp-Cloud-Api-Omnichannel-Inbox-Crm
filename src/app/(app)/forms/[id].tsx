/**
 * Forms builder — a simple, visual, no-JSON editor for a WhatsApp in-chat form (Meta Flow).
 * Left: the fields (add, label, type, required, options). Right: a live WhatsApp-style
 * preview of exactly what the customer sees. Publish compiles it to Flow JSON on the engine.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { Check, ChevronDown, ChevronUp, Plus, Trash2 } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { Button, Input, Screen, Skeleton, Text } from '@/components/ui';
import { confirmAction, showAlert } from '@/lib/dialog';
import { toast } from '@/lib/toast';
import { useDesktop } from '@/hooks/useDesktop';
import {
  blankSpec, CATEGORY_LABELS, createForm, deprecateForm, FIELD_TYPES, FORM_PRESETS, formKeys,
  getForm, removeForm, testForm, updateForm,
  type FormCategory, type FormField, type FormFieldType, type FormSpec,
} from '@/services/forms';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';

const INPUT_TYPES: FormFieldType[] = ['text', 'longtext', 'email', 'phone', 'number', 'dropdown', 'radio', 'checkbox', 'date', 'optin'];
const hasOptions = (t: FormFieldType) => t === 'dropdown' || t === 'radio' || t === 'checkbox';
const typeLabel = (t: FormFieldType) => FIELD_TYPES.find((x) => x.type === t)?.label ?? t;

// ---- one field's editor card -----------------------------------------------
function FieldCard({ field, index, total, onChange, onMove, onDelete }: {
  field: FormField; index: number; total: number;
  onChange: (f: FormField) => void; onMove: (dir: -1 | 1) => void; onDelete: () => void;
}) {
  const { colors, radius } = useTheme();
  const [typeOpen, setTypeOpen] = useState(false);
  const opts = field.options ?? [];
  const isNote = field.type === 'heading' || field.type === 'paragraph';
  const pill = (active: boolean) => ({ borderWidth: 1, borderColor: active ? colors.primary : colors.border, backgroundColor: active ? colors.primarySoft : colors.surface, borderRadius: 999, paddingVertical: 6, paddingHorizontal: 10 });

  return (
    <View style={{ backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: radius.lg, padding: 14, gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Pressable onPress={() => setTypeOpen((v) => !v)} accessibilityRole="button" style={pill(false)}>
          <Text variant="caption" weight="700">{typeLabel(field.type)} ▾</Text>
        </Pressable>
        <View style={{ flex: 1 }} />
        <Pressable onPress={() => onMove(-1)} disabled={index === 0} accessibilityLabel="Move up" style={{ opacity: index === 0 ? 0.3 : 1, padding: 4 }}><ChevronUp size={18} color={colors.textMuted} /></Pressable>
        <Pressable onPress={() => onMove(1)} disabled={index === total - 1} accessibilityLabel="Move down" style={{ opacity: index === total - 1 ? 0.3 : 1, padding: 4 }}><ChevronDown size={18} color={colors.textMuted} /></Pressable>
        <Pressable onPress={onDelete} accessibilityLabel="Delete field" style={{ padding: 4 }}><Trash2 size={17} color={colors.danger} /></Pressable>
      </View>

      {typeOpen ? (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
          {FIELD_TYPES.map((ft) => (
            <Pressable key={ft.type} onPress={() => { onChange({ ...field, type: ft.type, options: hasOptions(ft.type) ? (opts.length ? opts : [{ title: 'Option 1' }, { title: 'Option 2' }]) : undefined }); setTypeOpen(false); }} style={pill(ft.type === field.type)}>
              <Text variant="caption" weight={ft.type === field.type ? '700' : '500'}>{ft.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      <Input
        value={field.label}
        onChangeText={(label) => onChange({ ...field, label })}
        placeholder={isNote ? (field.type === 'heading' ? 'Heading text' : 'Note / helper text') : 'Question label (e.g. Full name)'}
        maxLength={field.type === 'optin' ? 120 : isNote ? 200 : 30}
      />

      {hasOptions(field.type) ? (
        <View style={{ gap: 6 }}>
          {opts.map((o, i) => (
            <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View style={{ flex: 1 }}>
                <Input value={o.title} onChangeText={(t) => { const next = opts.slice(); next[i] = { title: t }; onChange({ ...field, options: next }); }} placeholder={`Option ${i + 1}`} maxLength={30} />
              </View>
              <Pressable onPress={() => onChange({ ...field, options: opts.filter((_, j) => j !== i) })} disabled={opts.length <= 1} style={{ opacity: opts.length <= 1 ? 0.3 : 1, padding: 6 }}><Trash2 size={15} color={colors.danger} /></Pressable>
            </View>
          ))}
          <Pressable onPress={() => onChange({ ...field, options: [...opts, { title: `Option ${opts.length + 1}` }] })} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 }}>
            <Plus size={15} color={colors.primary} /><Text variant="caption" style={{ color: colors.primary, fontWeight: '700' }}>Add option</Text>
          </Pressable>
        </View>
      ) : null}

      {!isNote ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Pressable onPress={() => onChange({ ...field, required: !(field.required !== false) })} accessibilityRole="switch" accessibilityState={{ checked: field.required !== false }} style={[pill(field.required !== false), { flexDirection: 'row', alignItems: 'center', gap: 6 }]}>
            {field.required !== false ? <Check size={14} color={colors.primary} /> : null}
            <Text variant="caption" weight="700" style={{ color: field.required !== false ? colors.primaryText : colors.textMuted }}>Required</Text>
          </Pressable>
          {field.type !== 'optin' ? (
            <View style={{ flex: 1 }}>
              <Input value={field.helper ?? ''} onChangeText={(helper) => onChange({ ...field, helper })} placeholder="Helper text (optional)" maxLength={80} />
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

// ---- live WhatsApp-style preview -------------------------------------------
function FormPreview({ spec, businessName }: { spec: FormSpec; businessName: string }) {
  const { radius } = useTheme();
  const green = '#075E54';
  const bubble = '#DCF8C6';
  const fieldBox = (label: string, ph: string, required: boolean) => (
    <View style={{ gap: 4 }}>
      <Text variant="caption" style={{ color: '#111', fontWeight: '600' }}>{label}{required ? ' *' : ''}</Text>
      <View style={{ borderWidth: 1, borderColor: '#D5D5D5', borderRadius: 8, paddingVertical: 9, paddingHorizontal: 10, backgroundColor: '#fff' }}>
        <Text variant="caption" style={{ color: '#9AA0A6' }}>{ph}</Text>
      </View>
    </View>
  );
  return (
    <View style={{ width: '100%', maxWidth: 360, alignSelf: 'center', borderRadius: 22, overflow: 'hidden', borderWidth: 8, borderColor: '#111', backgroundColor: '#ECE5DD' }}>
      <View style={{ backgroundColor: green, paddingVertical: 12, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: '#ffffff33', alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#fff', fontWeight: '800' }}>{(businessName || 'B').slice(0, 1).toUpperCase()}</Text></View>
        <Text style={{ color: '#fff', fontWeight: '700' }} numberOfLines={1}>{businessName || 'Your business'}</Text>
      </View>
      <View style={{ padding: 12, gap: 10 }}>
        <View style={{ alignSelf: 'flex-start', backgroundColor: bubble, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 11, maxWidth: '88%' }}>
          <Text variant="caption" style={{ color: '#111' }}>{spec.intro?.trim() || 'Tap below to fill in the form.'}</Text>
        </View>
        <View style={{ backgroundColor: '#fff', borderRadius: radius.lg, padding: 14, gap: 12 }}>
          <Text style={{ color: '#111', fontWeight: '800', fontSize: 16 }}>{spec.title?.trim() || spec.name?.trim() || 'Form'}</Text>
          {spec.fields.map((f, i) => {
            const req = f.required !== false;
            if (f.type === 'heading') return <Text key={i} style={{ color: '#111', fontWeight: '800' }}>{f.label || 'Heading'}</Text>;
            if (f.type === 'paragraph') return <Text key={i} variant="caption" style={{ color: '#555' }}>{f.label || 'Note'}</Text>;
            if (f.type === 'optin') return (
              <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={{ width: 18, height: 18, borderRadius: 4, borderWidth: 1.5, borderColor: '#888' }} />
                <Text variant="caption" style={{ color: '#111', flex: 1 }}>{f.label || 'I agree'}</Text>
              </View>
            );
            if (f.type === 'dropdown') return fieldBox(f.label || 'Dropdown', (f.options?.[0]?.title || 'Choose') + '  ▾', req);
            if (f.type === 'radio' || f.type === 'checkbox') return (
              <View key={i} style={{ gap: 5 }}>
                <Text variant="caption" style={{ color: '#111', fontWeight: '600' }}>{(f.label || 'Choose') + (req ? ' *' : '')}</Text>
                {(f.options ?? [{ title: 'Option 1' }]).slice(0, 5).map((o, j) => (
                  <View key={j} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <View style={{ width: 16, height: 16, borderRadius: f.type === 'radio' ? 8 : 4, borderWidth: 1.5, borderColor: '#888' }} />
                    <Text variant="caption" style={{ color: '#111' }}>{o.title || `Option ${j + 1}`}</Text>
                  </View>
                ))}
              </View>
            );
            if (f.type === 'date') return fieldBox(f.label || 'Date', 'dd / mm / yyyy  📅', req);
            if (f.type === 'longtext') return fieldBox(f.label || 'Long text', 'Type here…', req);
            const ph = f.type === 'email' ? 'name@email.com' : f.type === 'phone' ? '+91…' : f.type === 'number' ? '0' : 'Type here…';
            return <View key={i}>{fieldBox(f.label || typeLabel(f.type), ph, req)}</View>;
          })}
          <View style={{ backgroundColor: green, borderRadius: 10, paddingVertical: 11, alignItems: 'center', marginTop: 2 }}>
            <Text style={{ color: '#fff', fontWeight: '700' }}>{spec.submitLabel?.trim() || 'Submit'}</Text>
          </View>
        </View>
      </View>
    </View>
  );
}

export default function FormBuilder() {
  const { colors, radius } = useTheme();
  const desktop = useDesktop();
  const qc = useQueryClient();
  const { channelId, channelName } = useWhatsAppConfig();
  const params = useLocalSearchParams<{ id: string; preset?: string }>();
  const id = String(params.id || 'new');
  const isNew = id === 'new';

  const [spec, setSpec] = useState<FormSpec>(() => {
    const preset = params.preset ? FORM_PRESETS.find((p) => p.id === params.preset) : null;
    return preset ? structuredClone(preset.spec) : blankSpec();
  });
  const [seededId, setSeededId] = useState<string | null>(isNew ? 'new' : null);
  const [testOpen, setTestOpen] = useState(false);
  const [testNum, setTestNum] = useState('');

  const detailQ = useQuery({ queryKey: formKeys.one(channelId, id), queryFn: () => getForm(channelId!, id), enabled: !isNew && !!channelId });
  // Seed the editor from the saved spec once the form loads (render-time sync, guarded by id so
  // it runs once and never overwrites in-progress edits — not a setState-in-effect).
  if (!isNew && detailQ.data && seededId !== detailQ.data.id) {
    const d = detailQ.data;
    setSpec(d.spec?.fields?.length
      ? { name: d.spec.name || d.name, category: (d.spec.category as FormCategory) || 'LEAD_GENERATION', title: d.spec.title, intro: d.spec.intro, submitLabel: d.spec.submitLabel || 'Submit', fields: d.spec.fields }
      : { ...blankSpec(), name: d.name, category: (d.categories?.[0] as FormCategory) || 'LEAD_GENERATION', fields: [{ type: 'paragraph', label: 'This form was created elsewhere — add questions below to rebuild and republish it here.' }] });
    setSeededId(d.id);
  }

  const update = (patch: Partial<FormSpec>) => setSpec((s) => ({ ...s, ...patch }));
  const setField = (i: number, f: FormField) => setSpec((s) => ({ ...s, fields: s.fields.map((x, j) => (j === i ? f : x)) }));
  const addField = (type: FormFieldType) => setSpec((s) => ({ ...s, fields: [...s.fields, { type, label: '', required: type !== 'optin', ...(hasOptions(type) ? { options: [{ title: 'Option 1' }, { title: 'Option 2' }] } : {}) }] }));
  const moveField = (i: number, dir: -1 | 1) => setSpec((s) => { const j = i + dir; if (j < 0 || j >= s.fields.length) return s; const f = s.fields.slice(); [f[i], f[j]] = [f[j], f[i]]; return { ...s, fields: f }; });
  const delField = (i: number) => setSpec((s) => ({ ...s, fields: s.fields.filter((_, j) => j !== i) }));

  const problems = useMemo(() => {
    const p: string[] = [];
    if (!spec.name.trim()) p.push('Give the form a name.');
    if (!spec.fields.some((f) => INPUT_TYPES.includes(f.type))) p.push('Add at least one question.');
    if (spec.fields.some((f) => INPUT_TYPES.includes(f.type) && !f.label.trim())) p.push('Every question needs a label.');
    if (spec.fields.some((f) => hasOptions(f.type) && !(f.options ?? []).some((o) => o.title.trim()))) p.push('Choice questions need at least one option.');
    return p;
  }, [spec]);

  const saveMut = useMutation({
    mutationFn: async () => {
      const payload: FormSpec = { ...spec, publish: true };
      return isNew ? createForm(channelId!, payload) : updateForm(channelId!, id, payload);
    },
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: formKeys.list(channelId) });
      const errs = (res as { validationErrors?: unknown[] }).validationErrors ?? [];
      if (errs.length) { showAlert('Published with warnings', 'WhatsApp flagged some details — the form is saved. You can refine and publish again.'); }
      else toast('Form published', { tone: 'success' });
      if (isNew && (res as { id?: string }).id) router.replace(`/(app)/forms/${(res as { id: string }).id}`);
    },
    onError: (e) => showAlert("Couldn't publish", (e as Error).message),
  });

  const testMut = useMutation({
    mutationFn: () => testForm(channelId!, id, testNum.replace(/\D/g, '')),
    onSuccess: () => { setTestOpen(false); toast('Test form sent to WhatsApp', { tone: 'success' }); },
    onError: (e) => showAlert("Couldn't send test", (e as Error).message),
  });

  const onDeprecate = async () => {
    if (!(await confirmAction({ title: 'Retire this form?', message: 'Customers will no longer be able to open it. You can build a new one any time.', confirmText: 'Retire', cancelText: 'Keep', destructive: true }))) return;
    try { await deprecateForm(channelId!, id); void qc.invalidateQueries({ queryKey: formKeys.list(channelId) }); toast('Form retired'); router.back(); }
    catch (e) { showAlert("Couldn't retire", (e as Error).message); }
  };
  const onRemove = async () => {
    if (!(await confirmAction({ title: 'Delete this draft?', message: 'This removes the form for good.', confirmText: 'Delete', cancelText: 'Keep', destructive: true }))) return;
    try { await removeForm(channelId!, id); void qc.invalidateQueries({ queryKey: formKeys.list(channelId) }); toast('Form deleted'); router.back(); }
    catch (e) { showAlert("Couldn't delete", (e as Error).message); }
  };

  if (!channelId) {
    return <Screen title="Form" back scroll><Text tone="muted">Connect a WhatsApp number first.</Text></Screen>;
  }
  if (!isNew && seededId === null && detailQ.isLoading) {
    return <Screen title="Form" back scroll><View style={{ gap: 12 }}><Skeleton h={48} r={12} /><Skeleton h={120} r={14} /><Skeleton h={300} r={16} /></View></Screen>;
  }

  const editor = (
    <View style={{ flex: 1, gap: 12 }}>
      <View style={{ backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: radius.lg, padding: 14, gap: 12 }}>
        <Input label="Form name" value={spec.name} onChangeText={(name) => update({ name })} placeholder="e.g. Enquiry form" maxLength={200} />
        <View style={{ gap: 6 }}>
          <Text variant="caption" style={{ color: colors.textMuted, fontWeight: '600', marginStart: 2 }}>What is it for?</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {(Object.keys(CATEGORY_LABELS) as FormCategory[]).map((c) => (
              <Pressable key={c} onPress={() => update({ category: c })} style={{ borderWidth: 1, borderColor: spec.category === c ? colors.primary : colors.border, backgroundColor: spec.category === c ? colors.primarySoft : colors.surface, borderRadius: 999, paddingVertical: 6, paddingHorizontal: 11 }}>
                <Text variant="caption" weight={spec.category === c ? '700' : '500'} style={{ color: spec.category === c ? colors.primaryText : colors.textMuted }}>{CATEGORY_LABELS[c]}</Text>
              </Pressable>
            ))}
          </View>
        </View>
        <Input label="Intro message (optional)" value={spec.intro ?? ''} onChangeText={(intro) => update({ intro })} placeholder="A short line shown before the form opens" maxLength={300} />
        <Input label="Submit button" value={spec.submitLabel ?? ''} onChangeText={(submitLabel) => update({ submitLabel })} placeholder="Submit" maxLength={30} />
      </View>

      <Text variant="bodyStrong" style={{ marginStart: 2 }}>Questions</Text>
      {spec.fields.map((f, i) => (
        <FieldCard key={i} field={f} index={i} total={spec.fields.length} onChange={(nf) => setField(i, nf)} onMove={(d) => moveField(i, d)} onDelete={() => delField(i)} />
      ))}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {FIELD_TYPES.map((ft) => (
          <Pressable key={ft.type} onPress={() => addField(ft.type)} style={{ flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.borderStrong, borderRadius: 999, paddingVertical: 7, paddingHorizontal: 11 }}>
            <Plus size={14} color={colors.primary} /><Text variant="caption" weight="600">{ft.label}</Text>
          </Pressable>
        ))}
      </View>

      {problems.length ? (
        <View style={{ backgroundColor: colors.warningSoft ?? colors.surfaceAlt, borderRadius: radius.md, padding: 12, gap: 4 }}>
          {problems.map((p, i) => <Text key={i} variant="caption" tone="warning">• {p}</Text>)}
        </View>
      ) : null}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 2 }}>
        <View style={{ flex: 1, minWidth: 160 }}>
          <Button title={isNew ? 'Publish form' : 'Save & publish'} loading={saveMut.isPending} disabled={problems.length > 0} onPress={() => saveMut.mutate()} />
        </View>
        {!isNew ? <Button title="Test on WhatsApp" variant="secondary" onPress={() => setTestOpen(true)} /> : null}
      </View>
      {!isNew ? (
        <View style={{ flexDirection: 'row', gap: 16, marginTop: 2 }}>
          <Pressable onPress={onDeprecate}><Text variant="caption" tone="muted">Retire form</Text></Pressable>
          <Pressable onPress={onRemove}><Text variant="caption" tone="danger">Delete draft</Text></Pressable>
        </View>
      ) : null}

      {testOpen ? (
        <View style={{ backgroundColor: colors.surface, borderColor: colors.primary, borderWidth: 1, borderRadius: radius.lg, padding: 14, gap: 10 }}>
          <Text variant="bodyStrong">Send a test</Text>
          <Text variant="caption" tone="muted">We’ll send the form to a WhatsApp number so you can open and fill it yourself. It must be inside a 24-hour chat window.</Text>
          <Input label="WhatsApp number (with country code)" value={testNum} onChangeText={setTestNum} placeholder="91XXXXXXXXXX" keyboardType="phone-pad" />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button title="Send test" loading={testMut.isPending} disabled={testNum.replace(/\D/g, '').length < 8} onPress={() => testMut.mutate()} />
            <Button title="Cancel" variant="ghost" onPress={() => setTestOpen(false)} />
          </View>
        </View>
      ) : null}
    </View>
  );

  const preview = (
    <View style={{ gap: 8 }}>
      <Text variant="caption" tone="muted" center>Live preview — what your customer sees</Text>
      <FormPreview spec={spec} businessName={channelName || 'Your business'} />
    </View>
  );

  return (
    <Screen title={isNew ? 'New form' : spec.name || 'Form'} back scroll maxWidth={1100}>
      {desktop ? (
        <View style={{ flexDirection: 'row', gap: 20, marginTop: 8, alignItems: 'flex-start' }}>
          <ScrollView style={{ flex: 1.3 }} contentContainerStyle={{ paddingBottom: 40 }}>{editor}</ScrollView>
          <View style={{ flex: 1, position: 'sticky' as never, top: 16 }}>{preview}</View>
        </View>
      ) : (
        <View style={{ gap: 18, marginTop: 8, paddingBottom: 40 }}>
          {preview}
          {editor}
        </View>
      )}
    </Screen>
  );
}
