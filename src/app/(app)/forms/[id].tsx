/**
 * Forms builder — a simple, visual, no-JSON editor for a multi-screen WhatsApp in-chat form
 * (Meta Flow). Screen tabs show Screen 1 / 2 / 3 so the client sees the whole journey. Each
 * screen has its own fields; the right pane is a live WhatsApp-style preview of the active
 * screen. Publish compiles it to Flow JSON 7.3 on the engine. Supports photo / file / video
 * uploads (one media picker per screen, per Meta's rule).
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { Check, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Copy, CopyPlus, Database, GripVertical, List, Plus, Route, Trash2, X, Zap } from 'lucide-react-native';
import { createElement, useEffect, useMemo, useState } from 'react';
import { Image, Platform, Pressable, ScrollView, View } from 'react-native';

import { Button, Input, Screen, Skeleton, Text } from '@/components/ui';
import { DropTarget } from '@/components/ui/DragDrop';
import { confirmAction, showAlert } from '@/lib/dialog';
import { useDesktop } from '@/hooks/useDesktop';
import { toast } from '@/lib/toast';
import {
  blankSpec, canControlShowIf, CATEGORY_LABELS, createForm, createFormTemplate, deprecateForm, FIELD_TYPES, FORM_PRESETS, formKeys,
  formsEnabled, getForm, isInput, isMedia, listFormLists, normalizeSpec, removeForm, removeFormList, saveFormList, slugKey, SMART_MODE_ENABLED, specInputFields, peekPendingAiSpec, clearPendingAiSpec, testForm, updateForm,
  type FormCategory, type FormField, type FormFieldType, type FormList, type FormOption, type FormScreen, type FormSpec,
  type NavRule, type ShowIf, type ShowIfOp, type ShowIfRule,
} from '@/services/forms';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';

const hasOptions = (t: FormFieldType) => t === 'dropdown' || t === 'radio' || t === 'checkbox';
const typeLabel = (t: FormFieldType) => FIELD_TYPES.find((x) => x.type === t)?.label ?? t;

// One place that groups the field types, used by both the "add a question" section and the in-card
// "change type" picker, so the two always read the same and stay easy to scan.
const TYPE_GROUPS: [string, FormFieldType[]][] = [
  ['Questions', ['text', 'longtext', 'email', 'phone', 'number', 'password', 'passcode', 'date']],
  ['Choice', ['dropdown', 'radio', 'checkbox', 'optin']],
  ['Upload', ['photo', 'file', 'video']],
  ['Content', ['heading', 'subheading', 'paragraph', 'caption', 'image', 'link']],
];

// Web only: let the builder choose an image file and return it as a downscaled JPEG data URL.
// WhatsApp Flows embed static images as base64, so we keep them small (max ~900px, quality 0.82).
function pickImageDataUrl(): Promise<string | null> {
  const g: any = globalThis;
  if (Platform.OS !== 'web' || !g.document) return Promise.resolve(null);
  return new Promise((resolve) => {
    const input = g.document.createElement('input');
    input.type = 'file'; input.accept = 'image/*';
    input.onchange = () => {
      const file = input.files?.[0];
      if (!file) { resolve(null); return; }
      const reader = new g.FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result || '');
        try {
          const img = new g.Image();
          img.onload = () => {
            try {
              const maxW = 900; const scale = Math.min(1, maxW / img.width);
              const w = Math.max(1, Math.round(img.width * scale)); const h = Math.max(1, Math.round(img.height * scale));
              const canvas = g.document.createElement('canvas'); canvas.width = w; canvas.height = h;
              const ctx = canvas.getContext('2d');
              if (!ctx) { resolve(dataUrl); return; }
              ctx.drawImage(img, 0, 0, w, h);
              resolve(canvas.toDataURL('image/jpeg', 0.82));
            } catch { resolve(dataUrl); }
          };
          img.onerror = () => resolve(dataUrl);
          img.src = dataUrl;
        } catch { resolve(dataUrl); }
      };
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(file);
    };
    input.click();
  });
}
const mediaEmoji = (t: FormFieldType) => (t === 'photo' ? '📷' : t === 'video' ? '🎥' : '📎');

// A field that can control another field's visibility (appears earlier on the same screen).
type ShowIfSource = { idx: number; key?: string; label: string; type: FormFieldType; options?: FormOption[] };
const opsForType = (t: FormFieldType): { op: ShowIfOp; label: string }[] =>
  t === 'optin' ? [{ op: 'checked', label: 'is ticked' }, { op: 'unchecked', label: 'is not ticked' }]
    : t === 'number' ? [{ op: 'is', label: '=' }, { op: 'isnot', label: '≠' }, { op: 'gt', label: '>' }, { op: 'lt', label: '<' }]
      : [{ op: 'is', label: 'is' }, { op: 'isnot', label: 'is not' }];
const sourceLabel = (s: ShowIfSource) => (s.label.trim() || `Question ${s.idx + 1}`);

// ---- conditional "show only if…" editor for one field ----------------------
function ShowIfEditor({ showIf, sources, onChange, ensureKey }: {
  showIf?: ShowIf; sources: ShowIfSource[];
  onChange: (s: ShowIf | undefined) => void;
  ensureKey: (srcIdx: number) => string; // assign+return a stable key for the controlling field
}) {
  const { colors } = useTheme();
  const rules = showIf?.rules ?? [];
  const match = showIf?.match ?? 'all';
  const pill = (active: boolean) => ({ borderWidth: 1, borderColor: active ? colors.primary : colors.border, backgroundColor: active ? colors.primarySoft : colors.surface, borderRadius: 999, paddingVertical: 5, paddingHorizontal: 10 });
  const srcByKey = (k: string) => sources.find((s) => s.key && s.key === k);
  const setRules = (next: ShowIfRule[]) => onChange(next.length ? { match, rules: next } : undefined);
  const addRule = () => {
    const s = sources[0]; if (!s) return;
    const key = ensureKey(s.idx);
    const op = opsForType(s.type)[0].op;
    setRules([...rules, { key, op, valueType: s.type === 'number' ? 'number' : 'string' }]);
  };
  const patchRule = (i: number, patch: Partial<ShowIfRule>) => setRules(rules.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const pickSource = (i: number, s: ShowIfSource) => {
    const key = ensureKey(s.idx);
    patchRule(i, { key, op: opsForType(s.type)[0].op, value: undefined, valueType: s.type === 'number' ? 'number' : 'string' });
  };

  if (!rules.length) {
    return (
      <View style={{ gap: 3 }}>
        <Pressable onPress={addRule} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 2 }}>
          <Plus size={15} color={colors.primary} /><Text variant="caption" style={{ color: colors.primary, fontWeight: '700' }}>Only show this if an earlier answer matches</Text>
        </Pressable>
        <Text variant="micro" tone="muted">e.g. ask “Company name” only when they pick “Business”. Otherwise this question always shows.</Text>
      </View>
    );
  }
  return (
    <View style={{ gap: 8, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Text variant="micro" tone="muted" weight="700" style={{ letterSpacing: 0.6 }}>SHOW ONLY IF</Text>
        {rules.length > 1 ? (
          <View style={{ flexDirection: 'row', gap: 4 }}>
            {(['all', 'any'] as const).map((m) => (
              <Pressable key={m} onPress={() => onChange({ match: m, rules })} style={pill(match === m)}>
                <Text variant="micro" weight="700" style={{ color: match === m ? colors.primaryText : colors.textMuted }}>{m === 'all' ? 'match ALL' : 'match ANY'}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>
      {rules.map((r, i) => {
        const src = srcByKey(r.key);
        const ops = opsForType(src?.type ?? 'text');
        const needsValue = r.op !== 'checked' && r.op !== 'unchecked';
        const isChoice = src?.type === 'radio' || src?.type === 'dropdown';
        return (
          <View key={i} style={{ gap: 6, backgroundColor: colors.surfaceAlt, borderRadius: 10, padding: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Text variant="micro" tone="muted">this field shows when…</Text>
              <View style={{ flex: 1 }} />
              <Pressable onPress={() => setRules(rules.filter((_, j) => j !== i))} accessibilityLabel="Remove condition" style={{ padding: 2 }}><X size={15} color={colors.danger} /></Pressable>
            </View>
            {/* controlling field */}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5 }}>
              {sources.map((s) => (
                <Pressable key={s.idx} onPress={() => pickSource(i, s)} style={pill(!!src && src.idx === s.idx)}>
                  <Text variant="micro" weight="600" style={{ color: !!src && src.idx === s.idx ? colors.primaryText : colors.text }}>{sourceLabel(s)}</Text>
                </Pressable>
              ))}
            </View>
            {!src ? <Text variant="micro" style={{ color: colors.danger }}>The question this depends on was removed — pick another or delete this condition.</Text> : (
              <>
                {/* operator */}
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5 }}>
                  {ops.map((o) => (
                    <Pressable key={o.op} onPress={() => patchRule(i, { op: o.op })} style={pill(r.op === o.op)}>
                      <Text variant="micro" weight="600" style={{ color: r.op === o.op ? colors.primaryText : colors.text }}>{o.label}</Text>
                    </Pressable>
                  ))}
                </View>
                {/* value */}
                {needsValue ? (
                  isChoice ? (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5 }}>
                      {(src.options ?? []).map((o, oi) => {
                        const id = slugKey(o.title, oi);
                        return (
                          <Pressable key={oi} onPress={() => patchRule(i, { value: id, valueType: 'string' })} style={pill(r.value === id)}>
                            <Text variant="micro" weight="600" style={{ color: r.value === id ? colors.primaryText : colors.text }}>{o.title || `Option ${oi + 1}`}</Text>
                          </Pressable>
                        );
                      })}
                    </View>
                  ) : (
                    <Input
                      value={r.value ?? ''}
                      onChangeText={(t) => patchRule(i, { value: src.type === 'number' ? t.replace(/[^0-9.-]/g, '') : t, valueType: src.type === 'number' ? 'number' : 'string' })}
                      placeholder={src.type === 'number' ? 'Enter a number' : 'Enter a value'}
                      keyboardType={src.type === 'number' ? 'numeric' : 'default'}
                      maxLength={60}
                    />
                  )
                ) : null}
              </>
            )}
          </View>
        );
      })}
      <Pressable onPress={addRule} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 2 }}>
        <Plus size={15} color={colors.primary} /><Text variant="caption" style={{ color: colors.primary, fontWeight: '700' }}>Add another condition</Text>
      </Pressable>
    </View>
  );
}

// ---- input-dependent navigation (endpoint mode): "if answer … go to screen" ----
function BranchEditor({ nav, sources, screens, screenIdx, onChange, ensureKey }: {
  nav?: { rules: NavRule[] }; sources: ShowIfSource[]; screens: FormScreen[]; screenIdx: number;
  onChange: (nav: { rules: NavRule[] } | undefined) => void; ensureKey: (srcIdx: number) => string;
}) {
  const { colors } = useTheme();
  const rules = nav?.rules ?? [];
  const pill = (active: boolean) => ({ borderWidth: 1, borderColor: active ? colors.primary : colors.border, backgroundColor: active ? colors.primarySoft : colors.surface, borderRadius: 999, paddingVertical: 5, paddingHorizontal: 10 });
  const targets = screens.map((s, i) => ({ i, label: i === screens.length - 1 ? `Submit (Step ${i + 1})` : (s.title?.trim() || `Step ${i + 1}`) })).filter((t) => t.i !== screenIdx);
  const srcByKey = (k: string) => sources.find((s) => s.key && s.key === k);
  const setRules = (next: NavRule[]) => onChange(next.length ? { rules: next } : undefined);
  const addRule = () => {
    const s = sources[0]; if (!s) return;
    const key = ensureKey(s.idx);
    const firstTarget = targets.find((t) => t.i > screenIdx)?.i ?? targets[0]?.i ?? screenIdx + 1;
    setRules([...rules, { key, op: opsForType(s.type)[0].op, valueType: s.type === 'number' ? 'number' : 'string', toIdx: firstTarget }]);
  };
  const patch = (i: number, p: Partial<NavRule>) => setRules(rules.map((r, j) => (j === i ? { ...r, ...p } : r)));
  const pickSource = (i: number, s: ShowIfSource) => { const key = ensureKey(s.idx); patch(i, { key, op: opsForType(s.type)[0].op, value: undefined, valueType: s.type === 'number' ? 'number' : 'string' }); };

  if (!sources.length) return <Text variant="micro" tone="muted">Add a question on this screen to branch on its answer.</Text>;
  return (
    <View style={{ gap: 8 }}>
      {rules.map((r, i) => {
        const src = srcByKey(r.key);
        const ops = opsForType(src?.type ?? 'text');
        const needsValue = r.op !== 'checked' && r.op !== 'unchecked';
        const isChoice = src?.type === 'radio' || src?.type === 'dropdown';
        return (
          <View key={i} style={{ gap: 6, backgroundColor: colors.surfaceAlt, borderRadius: 10, padding: 8 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <Text variant="micro" tone="muted" style={{ flex: 1 }}>if the answer to…</Text>
              <Pressable onPress={() => setRules(rules.filter((_, j) => j !== i))} style={{ padding: 2 }}><X size={15} color={colors.danger} /></Pressable>
            </View>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5 }}>
              {sources.map((s) => (
                <Pressable key={s.idx} onPress={() => pickSource(i, s)} style={pill(!!src && src.idx === s.idx)}><Text variant="micro" weight="600" style={{ color: !!src && src.idx === s.idx ? colors.primaryText : colors.text }}>{sourceLabel(s)}</Text></Pressable>
              ))}
            </View>
            {src ? (
              <>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5 }}>
                  {ops.map((o) => <Pressable key={o.op} onPress={() => patch(i, { op: o.op })} style={pill(r.op === o.op)}><Text variant="micro" weight="600" style={{ color: r.op === o.op ? colors.primaryText : colors.text }}>{o.label}</Text></Pressable>)}
                </View>
                {needsValue ? (isChoice ? (
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5 }}>
                    {(src.options ?? []).map((o, oi) => { const id = slugKey(o.title, oi); return <Pressable key={oi} onPress={() => patch(i, { value: id, valueType: 'string' })} style={pill(r.value === id)}><Text variant="micro" weight="600" style={{ color: r.value === id ? colors.primaryText : colors.text }}>{o.title || `Option ${oi + 1}`}</Text></Pressable>; })}
                  </View>
                ) : (
                  <Input value={r.value ?? ''} onChangeText={(t) => patch(i, { value: src.type === 'number' ? t.replace(/[^0-9.-]/g, '') : t, valueType: src.type === 'number' ? 'number' : 'string' })} placeholder={src.type === 'number' ? 'Enter a number' : 'Enter a value'} keyboardType={src.type === 'number' ? 'numeric' : 'default'} maxLength={60} />
                )) : null}
                <Text variant="micro" tone="muted">then go to…</Text>
                <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5 }}>
                  {targets.map((t) => <Pressable key={t.i} onPress={() => patch(i, { toIdx: t.i })} style={pill(r.toIdx === t.i)}><Text variant="micro" weight="600" style={{ color: r.toIdx === t.i ? colors.primaryText : colors.text }}>{t.label}</Text></Pressable>)}
                </View>
              </>
            ) : <Text variant="micro" style={{ color: colors.danger }}>That question was removed — pick another.</Text>}
          </View>
        );
      })}
      <Pressable onPress={addRule} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 2 }}><Plus size={15} color={colors.primary} /><Text variant="caption" weight="700" style={{ color: colors.primary }}>Add a branch</Text></Pressable>
    </View>
  );
}

// ---- one field's editor card -----------------------------------------------
function FieldCard({ field, index, total, mediaDisabled, sources, endpoint, lists, dragHandle, onManageLists, onChange, onMove, onDelete, onDuplicate, onEnsureSourceKey }: {
  field: FormField; index: number; total: number; mediaDisabled: boolean;
  sources: ShowIfSource[]; endpoint: boolean; lists: FormList[]; dragHandle?: React.ReactNode; onManageLists: () => void;
  onChange: (f: FormField) => void; onMove: (dir: -1 | 1) => void; onDelete: () => void; onDuplicate: () => void;
  onEnsureSourceKey: (srcIdx: number) => string;
}) {
  const { colors, radius } = useTheme();
  const [typeOpen, setTypeOpen] = useState(false);
  const [advOpen, setAdvOpen] = useState(false);
  const opts = field.options ?? [];
  const isImage = field.type === 'image';
  const isLink = field.type === 'link';
  const isNote = field.type === 'heading' || field.type === 'subheading' || field.type === 'paragraph' || field.type === 'caption';
  const isDisplay = isNote || isImage || isLink; // not a question — no Required / helper row
  const media = isMedia(field.type);
  const hasCharLimits = ['text', 'longtext', 'password', 'passcode', 'number'].includes(field.type);
  const chooseImage = () => { pickImageDataUrl().then((src) => { if (src) onChange({ ...field, src }); }).catch(() => {}); };
  const pill = (active: boolean) => ({ borderWidth: 1, borderColor: active ? colors.primary : colors.border, backgroundColor: active ? colors.primarySoft : colors.surface, borderRadius: 999, paddingVertical: 6, paddingHorizontal: 10 });
  const labelText = isDisplay ? 'Text to show' : media ? 'Upload prompt' : 'Question';
  const labelPh = isImage ? 'Caption / alt text (optional)' : isLink ? 'Link text (e.g. Read the terms)' : field.type === 'heading' ? 'Heading text' : field.type === 'subheading' ? 'Subheading text' : field.type === 'caption' ? 'Caption text' : field.type === 'paragraph' ? 'Note / paragraph text' : media ? 'What should they upload? (e.g. ID photo)' : 'e.g. Full name';
  // Anything tucked under "More options" — length limits and the show-only-if rule.
  const hasAdvanced = hasCharLimits || sources.length > 0;
  const advCount = (field.showIf?.rules?.length ? 1 : 0) + ((field.min != null || field.max != null) ? 1 : 0);

  return (
    <View style={{ backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: radius.lg, padding: 14, gap: 12 }}>
      {/* Header: question number + a clear "type" chip you tap to change, then the row actions. */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <View style={{ width: 22, height: 22, borderRadius: 11, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
          <Text variant="micro" weight="800" style={{ color: colors.primaryText }}>{index + 1}</Text>
        </View>
        <Pressable onPress={() => setTypeOpen((v) => !v)} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceAlt, borderRadius: 999, paddingVertical: 6, paddingHorizontal: 11 }}>
          <Text variant="caption" weight="700">{media ? `${mediaEmoji(field.type)} ` : ''}{typeLabel(field.type)}</Text>
          {typeOpen ? <ChevronUp size={14} color={colors.textMuted} /> : <ChevronDown size={14} color={colors.textMuted} />}
        </Pressable>
        <View style={{ flex: 1 }} />
        {dragHandle}
        <Pressable onPress={() => onMove(-1)} disabled={index === 0} accessibilityLabel="Move up" style={{ opacity: index === 0 ? 0.3 : 1, padding: 4 }}><ChevronUp size={18} color={colors.textMuted} /></Pressable>
        <Pressable onPress={() => onMove(1)} disabled={index === total - 1} accessibilityLabel="Move down" style={{ opacity: index === total - 1 ? 0.3 : 1, padding: 4 }}><ChevronDown size={18} color={colors.textMuted} /></Pressable>
        <Pressable onPress={onDuplicate} accessibilityLabel="Duplicate field" style={{ padding: 4 }}><Copy size={16} color={colors.textMuted} /></Pressable>
        <Pressable onPress={onDelete} accessibilityLabel="Delete field" style={{ padding: 4 }}><Trash2 size={17} color={colors.danger} /></Pressable>
      </View>

      {typeOpen ? (
        <View style={{ gap: 8, backgroundColor: colors.surfaceAlt, borderRadius: radius.md, padding: 10 }}>
          {TYPE_GROUPS.map(([group, groupTypes]) => (
            <View key={group} style={{ gap: 5 }}>
              <Text variant="micro" tone="muted" weight="700" style={{ letterSpacing: 0.6 }}>{group.toUpperCase()}</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                {groupTypes.map((t) => {
                  const ft = FIELD_TYPES.find((x) => x.type === t); if (!ft) return null;
                  const disabled = !!ft.media && mediaDisabled && ft.type !== field.type;
                  return (
                    <Pressable key={ft.type} disabled={disabled} onPress={() => { onChange({ ...field, type: ft.type, options: hasOptions(ft.type) ? (opts.length ? opts : [{ title: 'Option 1' }, { title: 'Option 2' }]) : undefined }); setTypeOpen(false); }} style={[pill(ft.type === field.type), disabled ? { opacity: 0.35 } : null]}>
                      <Text variant="caption" weight={ft.type === field.type ? '700' : '500'}>{ft.media ? `${mediaEmoji(ft.type)} ` : ''}{ft.label}</Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          ))}
        </View>
      ) : null}

      <Input
        label={labelText}
        value={field.label}
        onChangeText={(label) => onChange({ ...field, label })}
        placeholder={labelPh}
        maxLength={field.type === 'optin' ? 120 : (media || isNote || isImage || isLink) ? 160 : 30}
      />

      {isLink ? (
        <Input label="Link address" value={field.url ?? ''} onChangeText={(url) => onChange({ ...field, url })} placeholder="https://example.com/terms" autoCapitalize="none" />
      ) : null}

      {isImage ? (
        <View style={{ gap: 8 }}>
          {field.src ? <Image source={{ uri: field.src }} style={{ width: '100%', height: 160, borderRadius: radius.md, backgroundColor: colors.surfaceAlt }} resizeMode="contain" /> : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Pressable onPress={chooseImage} accessibilityRole="button" style={pill(false)}>
              <Text variant="caption" weight="700" style={{ color: colors.primaryText }}>{field.src ? 'Replace image' : 'Choose image'}</Text>
            </Pressable>
            {field.src ? <Pressable onPress={() => onChange({ ...field, src: undefined })}><Text variant="caption" style={{ color: colors.danger }}>Remove</Text></Pressable> : null}
          </View>
          {Platform.OS !== 'web' ? <Text variant="micro" tone="muted">Open the dashboard on a computer to add an image.</Text> : <Text variant="micro" tone="muted">Shown to the customer inside the form.</Text>}
        </View>
      ) : null}

      {hasOptions(field.type) ? (
        <View style={{ gap: 6 }}>
          <Text variant="micro" tone="muted" weight="700" style={{ letterSpacing: 0.6 }}>ANSWER OPTIONS</Text>
          {endpoint && (field.type === 'dropdown' || field.type === 'radio') ? (
            <View style={{ flexDirection: 'row', gap: 6 }}>
              <Pressable onPress={() => onChange({ ...field, dynamicList: undefined })} style={pill(field.dynamicList === undefined)}><Text variant="micro" weight="700" style={{ color: field.dynamicList === undefined ? colors.primaryText : colors.textMuted }}>Fixed options</Text></Pressable>
              <Pressable onPress={() => onChange({ ...field, dynamicList: field.dynamicList ?? (lists[0]?.id ?? '') })} style={pill(field.dynamicList !== undefined)}><Text variant="micro" weight="700" style={{ color: field.dynamicList !== undefined ? colors.primaryText : colors.textMuted }}>From a list</Text></Pressable>
            </View>
          ) : null}
          {endpoint && field.dynamicList !== undefined && (field.type === 'dropdown' || field.type === 'radio') ? (
            <View style={{ gap: 6 }}>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5 }}>
                {lists.map((l) => (
                  <Pressable key={l.id} onPress={() => onChange({ ...field, dynamicList: l.id })} style={pill(field.dynamicList === l.id)}><Text variant="micro" weight="600" style={{ color: field.dynamicList === l.id ? colors.primaryText : colors.text }}>{l.name} ({l.options.length})</Text></Pressable>
                ))}
              </View>
              <Pressable onPress={onManageLists} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 2 }}><Plus size={14} color={colors.primary} /><Text variant="micro" weight="700" style={{ color: colors.primary }}>Manage lists</Text></Pressable>
              {!lists.length ? <Text variant="micro" tone="muted">No lists yet — tap “Manage lists” to create one.</Text> : null}
            </View>
          ) : (
            <>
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
            </>
          )}
        </View>
      ) : null}

      {!isDisplay ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Pressable onPress={() => onChange({ ...field, required: !(field.required !== false) })} accessibilityRole="switch" accessibilityState={{ checked: field.required !== false }} style={[pill(field.required !== false), { flexDirection: 'row', alignItems: 'center', gap: 6 }]}>
            {field.required !== false ? <Check size={14} color={colors.primary} /> : null}
            <Text variant="caption" weight="700" style={{ color: field.required !== false ? colors.primaryText : colors.textMuted }}>Required</Text>
          </Pressable>
          {field.type !== 'optin' ? (
            <View style={{ flex: 1 }}>
              <Input value={field.helper ?? ''} onChangeText={(helper) => onChange({ ...field, helper })} placeholder={media ? 'Helper text (optional)' : 'Helper text (optional)'} maxLength={media ? 300 : 80} />
            </View>
          ) : null}
        </View>
      ) : null}

      {/* Everything optional lives behind one tap, so the card stays simple by default. */}
      {hasAdvanced ? (
        <View style={{ borderTopWidth: 1, borderColor: colors.border, paddingTop: 8 }}>
          <Pressable onPress={() => setAdvOpen((v) => !v)} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text variant="micro" weight="700" style={{ color: colors.primary }}>{advOpen ? 'Hide options' : 'More options'}</Text>
            {!advOpen && advCount ? <View style={{ minWidth: 16, height: 16, borderRadius: 8, paddingHorizontal: 4, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}><Text variant="micro" weight="800" style={{ color: colors.primaryText }}>{advCount}</Text></View> : null}
            {advOpen ? <ChevronUp size={14} color={colors.primary} /> : <ChevronDown size={14} color={colors.primary} />}
          </Pressable>
          {advOpen ? (
            <View style={{ gap: 10, marginTop: 10 }}>
              {hasCharLimits ? (
                <View style={{ gap: 5 }}>
                  <Text variant="micro" tone="muted" weight="700" style={{ letterSpacing: 0.6 }}>ANSWER LENGTH ({field.type === 'number' ? 'DIGITS' : 'CHARACTERS'})</Text>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <View style={{ flex: 1 }}><Input value={field.min != null ? String(field.min) : ''} onChangeText={(t) => { const n = t.replace(/\D/g, ''); onChange({ ...field, min: n === '' ? undefined : Number(n) }); }} placeholder="Shortest" keyboardType="numeric" maxLength={4} /></View>
                    <View style={{ flex: 1 }}><Input value={field.max != null ? String(field.max) : ''} onChangeText={(t) => { const n = t.replace(/\D/g, ''); onChange({ ...field, max: n === '' ? undefined : Number(n) }); }} placeholder="Longest" keyboardType="numeric" maxLength={4} /></View>
                  </View>
                </View>
              ) : null}
              {sources.length ? (
                <ShowIfEditor showIf={field.showIf} sources={sources} onChange={(showIf) => onChange({ ...field, showIf })} ensureKey={onEnsureSourceKey} />
              ) : null}
            </View>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

// ---- live WhatsApp-style preview (one screen) ------------------------------
// The device is a FIXED size: long screens scroll inside the phone, so the frame never resizes as
// questions are added/removed. Left/right arrows (and tappable dots) page through the form's screens.
const PHONE_H = 600;
function FormPreview({ spec, screenIndex, businessName, onNav }: { spec: FormSpec; screenIndex: number; businessName: string; onNav?: (i: number) => void }) {
  const { radius } = useTheme();
  const green = '#075E54';
  const bubble = '#DCF8C6';
  const total = spec.screens.length;
  const screen = spec.screens[screenIndex] ?? { fields: [] };
  const isLast = screenIndex === total - 1;
  const canPrev = screenIndex > 0;
  const canNext = screenIndex < total - 1;
  const btnLabel = (isLast ? spec.submitLabel : screen.continueLabel)?.trim() || (isLast ? 'Submit' : 'Continue');
  const navBtn = (dir: -1 | 1, enabled: boolean) => (
    <Pressable
      onPress={() => enabled && onNav?.(screenIndex + dir)}
      disabled={!enabled}
      accessibilityLabel={dir === -1 ? 'Previous screen' : 'Next screen'}
      style={{ width: 34, height: 34, borderRadius: 17, backgroundColor: '#111', alignItems: 'center', justifyContent: 'center', opacity: enabled ? 0.92 : 0.25, ...(Platform.OS === 'web' ? ({ boxShadow: '0 2px 8px rgba(0,0,0,0.25)' } as object) : { elevation: 3 }) }}
    >
      {dir === -1 ? <ChevronLeft size={20} color="#fff" /> : <ChevronRight size={20} color="#fff" />}
    </Pressable>
  );
  const box = (label: string, ph: string, required: boolean) => (
    <View style={{ gap: 4 }}>
      <Text variant="caption" style={{ color: '#111', fontWeight: '600' }}>{label}{required ? ' *' : ''}</Text>
      <View style={{ borderWidth: 1, borderColor: '#D5D5D5', borderRadius: 8, paddingVertical: 9, paddingHorizontal: 10, backgroundColor: '#fff' }}>
        <Text variant="caption" style={{ color: '#9AA0A6' }}>{ph}</Text>
      </View>
    </View>
  );
  return (
    <View style={{ width: '100%', maxWidth: 360, alignSelf: 'center' }}>
      <View style={{ height: PHONE_H, borderRadius: 26, overflow: 'hidden', borderWidth: 8, borderColor: '#111', backgroundColor: '#ECE5DD' }}>
        <View style={{ backgroundColor: green, paddingVertical: 12, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: '#ffffff33', alignItems: 'center', justifyContent: 'center' }}><Text style={{ color: '#fff', fontWeight: '800' }}>{(businessName || 'B').slice(0, 1).toUpperCase()}</Text></View>
          <Text style={{ color: '#fff', fontWeight: '700' }} numberOfLines={1}>{businessName || 'Your business'}</Text>
        </View>
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 12, gap: 10 }} showsVerticalScrollIndicator nestedScrollEnabled>
          {screenIndex === 0 ? (
            <View style={{ alignSelf: 'flex-start', backgroundColor: bubble, borderRadius: 10, paddingVertical: 8, paddingHorizontal: 11, maxWidth: '88%' }}>
              <Text variant="caption" style={{ color: '#111' }}>{spec.intro?.trim() || 'Tap below to fill in the form.'}</Text>
            </View>
          ) : null}
          <View style={{ backgroundColor: '#fff', borderRadius: radius.lg, padding: 14, gap: 12 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
            <Text style={{ color: '#111', fontWeight: '800', fontSize: 16 }}>{screen.title?.trim() || spec.name?.trim() || 'Form'}</Text>
            {total > 1 ? <Text variant="micro" style={{ color: '#888' }}>{`Step ${screenIndex + 1} of ${total}`}</Text> : null}
          </View>
          {screen.fields.map((f, i) => {
            const req = f.required !== false;
            if (f.type === 'heading') return <Text key={i} style={{ color: '#111', fontWeight: '800', fontSize: 15 }}>{f.label || 'Heading'}</Text>;
            if (f.type === 'subheading') return <Text key={i} style={{ color: '#111', fontWeight: '700', fontSize: 13 }}>{f.label || 'Subheading'}</Text>;
            if (f.type === 'paragraph') return <Text key={i} variant="caption" style={{ color: '#555' }}>{f.label || 'Note'}</Text>;
            if (f.type === 'caption') return <Text key={i} variant="micro" style={{ color: '#888' }}>{f.label || 'Caption'}</Text>;
            if (f.type === 'link') return <Text key={i} variant="caption" style={{ color: '#0A7CFF', textDecorationLine: 'underline' }}>{f.label || f.url || 'Link'}</Text>;
            if (f.type === 'image') return f.src
              ? <Image key={i} source={{ uri: f.src }} style={{ width: '100%', height: 150, borderRadius: 10, backgroundColor: '#F0F0F0' }} resizeMode="contain" />
              : <View key={i} style={{ height: 96, borderRadius: 10, borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#C7C7C7', backgroundColor: '#FAFAFA', alignItems: 'center', justifyContent: 'center' }}><Text variant="micro" style={{ color: '#9AA0A6' }}>Image to show</Text></View>;
            if (f.type === 'optin') return (
              <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={{ width: 18, height: 18, borderRadius: 4, borderWidth: 1.5, borderColor: '#888' }} />
                <Text variant="caption" style={{ color: '#111', flex: 1 }}>{f.label || 'I agree'}</Text>
              </View>
            );
            if (isMedia(f.type)) return (
              <View key={i} style={{ gap: 4 }}>
                <Text variant="caption" style={{ color: '#111', fontWeight: '600' }}>{(f.label || `Upload a ${f.type}`) + (req ? ' *' : '')}</Text>
                <View style={{ borderWidth: 1.5, borderStyle: 'dashed', borderColor: '#C7C7C7', borderRadius: 10, paddingVertical: 16, alignItems: 'center', gap: 4, backgroundColor: '#FAFAFA' }}>
                  <Text style={{ fontSize: 20 }}>{mediaEmoji(f.type)}</Text>
                  <Text variant="micro" style={{ color: '#9AA0A6' }}>{f.type === 'photo' ? 'Tap to add a photo' : f.type === 'video' ? 'Tap to add a video' : 'Tap to add a file'}</Text>
                </View>
              </View>
            );
            if (f.type === 'dropdown') return box(f.label || 'Dropdown', (f.options?.[0]?.title || 'Choose') + '  ▾', req);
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
            if (f.type === 'date') return box(f.label || 'Date', 'dd / mm / yyyy  📅', req);
            if (f.type === 'longtext') return box(f.label || 'Long text', 'Type here…', req);
            const ph = f.type === 'email' ? 'name@email.com' : f.type === 'phone' ? '+91…' : f.type === 'number' ? '0' : (f.type === 'password' || f.type === 'passcode') ? '••••••' : 'Type here…';
            return <View key={i}>{box(f.label || typeLabel(f.type), ph, req)}</View>;
          })}
          <View style={{ backgroundColor: green, borderRadius: 10, paddingVertical: 11, alignItems: 'center', marginTop: 2 }}>
            <Text style={{ color: '#fff', fontWeight: '700' }}>{btnLabel}</Text>
          </View>
          </View>
        </ScrollView>
        {/* Swipe arrows overlaid on the device edges, so you can page through screens in the preview. */}
        {total > 1 ? (
          <>
            <View pointerEvents="box-none" style={{ position: 'absolute', left: 6, top: 0, bottom: 0, justifyContent: 'center' }}>{navBtn(-1, canPrev)}</View>
            <View pointerEvents="box-none" style={{ position: 'absolute', right: 6, top: 0, bottom: 0, justifyContent: 'center' }}>{navBtn(1, canNext)}</View>
          </>
        ) : null}
      </View>
      {/* Tappable step dots under the phone. */}
      {total > 1 ? (
        <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 7, marginTop: 10 }}>
          {spec.screens.map((_, i) => (
            <Pressable key={i} onPress={() => onNav?.(i)} hitSlop={8} accessibilityLabel={`Go to screen ${i + 1}`}>
              <View style={{ width: i === screenIndex ? 20 : 7, height: 7, borderRadius: 4, backgroundColor: i === screenIndex ? green : '#CBD5D1' }} />
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

// Manage the channel's named option lists (the live source for dynamic dropdowns in endpoint mode).
function ListsManager({ channelId, lists, onChanged }: { channelId: string; lists: FormList[]; onChanged: () => void }) {
  const { colors, radius } = useTheme();
  const [editing, setEditing] = useState<string | null>(null);
  const [draftName, setDraftName] = useState('');
  const [draftOpts, setDraftOpts] = useState<string[]>(['']);
  const [busy, setBusy] = useState(false);
  const startEdit = (l?: FormList) => { setEditing(l ? l.id : 'new'); setDraftName(l ? l.name : ''); setDraftOpts(l && l.options.length ? l.options.map((o) => o.title) : ['', '']); };
  const cancel = () => { setEditing(null); setDraftName(''); setDraftOpts(['']); };
  const save = async () => {
    const name = draftName.trim();
    const options = draftOpts.map((t) => t.trim()).filter(Boolean).map((title) => ({ title }));
    if (!name || !options.length) { toast('Give the list a name and at least one option.', { tone: 'danger' }); return; }
    setBusy(true);
    try { await saveFormList(channelId, { ...(editing && editing !== 'new' ? { id: editing } : {}), name, options }); onChanged(); cancel(); toast('List saved', { tone: 'success' }); }
    catch (e) { toast((e as Error)?.message || 'Could not save the list.', { tone: 'danger' }); }
    finally { setBusy(false); }
  };
  const del = async (l: FormList) => {
    if (!(await confirmAction({ title: 'Delete this list?', message: `"${l.name}" will be removed. Forms using it will show no options until you point them elsewhere.`, confirmText: 'Delete', cancelText: 'Keep', destructive: true }))) return;
    setBusy(true);
    try { await removeFormList(channelId, l.id); onChanged(); } catch (e) { toast((e as Error)?.message || 'Could not delete.', { tone: 'danger' }); } finally { setBusy(false); }
  };
  return (
    <View style={{ gap: 10 }}>
      {lists.map((l) => editing === l.id ? (
        <View key={l.id} style={{ gap: 8, borderWidth: 1, borderColor: colors.primary, borderRadius: radius.md, padding: 10 }}>
          <Input value={draftName} onChangeText={setDraftName} placeholder="List name (e.g. Services)" maxLength={60} />
          {draftOpts.map((o, i) => (
            <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View style={{ flex: 1 }}><Input value={o} onChangeText={(t) => setDraftOpts((a) => a.map((x, j) => (j === i ? t : x)))} placeholder={`Option ${i + 1}`} maxLength={30} /></View>
              <Pressable onPress={() => setDraftOpts((a) => a.filter((_, j) => j !== i))} disabled={draftOpts.length <= 1} style={{ opacity: draftOpts.length <= 1 ? 0.3 : 1, padding: 6 }}><Trash2 size={15} color={colors.danger} /></Pressable>
            </View>
          ))}
          <Pressable onPress={() => setDraftOpts((a) => [...a, ''])} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 2 }}><Plus size={15} color={colors.primary} /><Text variant="caption" weight="700" style={{ color: colors.primary }}>Add option</Text></Pressable>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 2 }}>
            <Button title={busy ? 'Saving…' : 'Save list'} onPress={save} disabled={busy} />
            <Pressable onPress={cancel} style={{ justifyContent: 'center', paddingHorizontal: 10 }}><Text variant="caption" tone="muted">Cancel</Text></Pressable>
          </View>
        </View>
      ) : (
        <View key={l.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 10 }}>
          <List size={15} color={colors.primary} />
          <View style={{ flex: 1 }}><Text variant="caption" weight="700">{l.name}</Text><Text variant="micro" tone="muted">{l.options.length} option{l.options.length === 1 ? '' : 's'}</Text></View>
          <Pressable onPress={() => startEdit(l)} style={{ padding: 4 }}><Text variant="micro" weight="700" style={{ color: colors.primary }}>Edit</Text></Pressable>
          <Pressable onPress={() => del(l)} style={{ padding: 4 }}><Trash2 size={15} color={colors.danger} /></Pressable>
        </View>
      ))}
      {editing === 'new' ? (
        <View style={{ gap: 8, borderWidth: 1, borderColor: colors.primary, borderRadius: radius.md, padding: 10 }}>
          <Input value={draftName} onChangeText={setDraftName} placeholder="List name (e.g. Services)" maxLength={60} />
          {draftOpts.map((o, i) => (
            <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View style={{ flex: 1 }}><Input value={o} onChangeText={(t) => setDraftOpts((a) => a.map((x, j) => (j === i ? t : x)))} placeholder={`Option ${i + 1}`} maxLength={30} /></View>
              <Pressable onPress={() => setDraftOpts((a) => a.filter((_, j) => j !== i))} disabled={draftOpts.length <= 1} style={{ opacity: draftOpts.length <= 1 ? 0.3 : 1, padding: 6 }}><Trash2 size={15} color={colors.danger} /></Pressable>
            </View>
          ))}
          <Pressable onPress={() => setDraftOpts((a) => [...a, ''])} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 2 }}><Plus size={15} color={colors.primary} /><Text variant="caption" weight="700" style={{ color: colors.primary }}>Add option</Text></Pressable>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 2 }}>
            <Button title={busy ? 'Saving…' : 'Create list'} onPress={save} disabled={busy} />
            <Pressable onPress={cancel} style={{ justifyContent: 'center', paddingHorizontal: 10 }}><Text variant="caption" tone="muted">Cancel</Text></Pressable>
          </View>
        </View>
      ) : (
        <Pressable onPress={() => startEdit()} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 4 }}><Plus size={16} color={colors.primary} /><Text variant="caption" weight="700" style={{ color: colors.primary }}>New list</Text></Pressable>
      )}
      {!lists.length && editing !== 'new' ? <Text variant="micro" tone="muted">No lists yet. Create one, then point a dropdown at it.</Text> : null}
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
    // An AI-planned form is handed over via sessionStorage; peek (don't clear) here so a remount
    // still gets it — it's cleared once in the effect below.
    const ai = isNew ? peekPendingAiSpec() : null;
    if (ai) return normalizeSpec(ai);
    const preset = params.preset ? FORM_PRESETS.find((p) => p.id === params.preset) : null;
    return preset ? structuredClone(preset.spec) : blankSpec();
  });
  // Clear the handed-over AI spec once, after it has seeded the builder, so a later blank "New form"
  // doesn't reuse it.
  useEffect(() => { if (isNew) clearPendingAiSpec(); }, [isNew]);
  const [active, setActive] = useState(0);
  const [seededId, setSeededId] = useState<string | null>(isNew ? 'new' : null);
  const [testOpen, setTestOpen] = useState(false);
  const [testNum, setTestNum] = useState('');
  const [crmOpen, setCrmOpen] = useState(false);
  const [listsOpen, setListsOpen] = useState(false);
  const [flowOpen, setFlowOpen] = useState(false); // "Screen flow & logic" disclosure on the active screen
  const listsQ = useQuery({ queryKey: ['form-lists', channelId], queryFn: () => listFormLists(channelId!), enabled: !!channelId && formsEnabled() });
  const lists: FormList[] = listsQ.data ?? [];
  const [bcOpen, setBcOpen] = useState(false);
  const [bcBody, setBcBody] = useState('Tap below to fill our quick form 👇');
  const [bcBtn, setBcBtn] = useState('Open form');
  // Status shown right after a save/publish, before the detail query refetches (instant feedback).
  const [savedStatus, setSavedStatus] = useState<string | null>(null);

  const detailQ = useQuery({ queryKey: formKeys.one(channelId, id), queryFn: () => getForm(channelId!, id), enabled: !isNew && !!channelId });
  if (!isNew && detailQ.data && seededId !== detailQ.data.id) {
    const d = detailQ.data;
    setSpec(d.spec ? normalizeSpec({ ...d.spec, name: d.spec.name || d.name, category: (d.spec.category as FormCategory) || (d.categories?.[0] as FormCategory) }) : { ...blankSpec(), name: d.name, category: (d.categories?.[0] as FormCategory) || 'LEAD_GENERATION', screens: [{ title: '', fields: [{ type: 'paragraph', label: 'This form was created elsewhere — add questions below to rebuild and republish it here.' }] }] });
    setActive(0);
    setSeededId(d.id);
  }

  const screens = spec.screens;
  const activeIdx = Math.min(active, screens.length - 1);
  const screen = screens[activeIdx] ?? { fields: [] };
  const isLastScreen = activeIdx === screens.length - 1;
  const screenHasMedia = screen.fields.some((f) => isMedia(f.type));

  const update = (patch: Partial<FormSpec>) => setSpec((s) => ({ ...s, ...patch }));
  const setScreen = (i: number, patch: Partial<FormScreen>) => setSpec((s) => ({ ...s, screens: s.screens.map((sc, j) => (j === i ? { ...sc, ...patch } : sc)) }));
  // Functional field updates — composed correctly when two run in one handler (e.g. assigning a
  // show-if source's key AND writing the dependent field's rule), which a captured-snapshot update
  // would clobber.
  const updateScreenFields = (fn: (fields: FormField[]) => FormField[]) =>
    setSpec((s) => ({ ...s, screens: s.screens.map((sc, j) => (j === activeIdx ? { ...sc, fields: fn(sc.fields) } : sc)) }));
  const setField = (fi: number, f: FormField) => updateScreenFields((fields) => fields.map((x, j) => (j === fi ? f : x)));
  const addField = (type: FormFieldType) => updateScreenFields((fields) => [...fields, { type, label: '', required: type !== 'optin', ...(hasOptions(type) ? { options: [{ title: 'Option 1' }, { title: 'Option 2' }] } : {}) }]);
  const moveField = (fi: number, dir: -1 | 1) => updateScreenFields((fields) => { const j = fi + dir; if (j < 0 || j >= fields.length) return fields; const f = fields.slice(); [f[fi], f[j]] = [f[j], f[fi]]; return f; });
  // Drag-to-reorder (web): pull field `from` out and drop it at `to`.
  const moveFieldTo = (from: number, to: number) => updateScreenFields((fields) => {
    if (from === to || from < 0 || from >= fields.length || to < 0 || to >= fields.length) return fields;
    const f = fields.slice(); const [moved] = f.splice(from, 1); f.splice(to, 0, moved); return f;
  });
  const delField = (fi: number) => updateScreenFields((fields) => fields.filter((_, j) => j !== fi));
  // Duplicate a field right below itself. Drop the clone's key so it gets a fresh name at compile
  // (the original keeps its key, so any show-if rule pointing at it still resolves); the clone's own
  // showIf is kept — it references earlier fields, which still sit before the clone.
  const dupField = (fi: number) => updateScreenFields((fields) => {
    const f = fields[fi]; if (!f) return fields;
    const clone = { ...f }; delete clone.key;
    const next = fields.slice(); next.splice(fi + 1, 0, clone); return next;
  });
  // Give the controlling field a stable key (derived from its label, made unique) so a show-if rule
  // can reference it even after relabel/reorder. Returns the key; the assignment is a functional
  // update so it composes with the rule write that follows.
  const ensureSourceKey = (srcIdx: number): string => {
    const cur = screen.fields[srcIdx];
    if (cur?.key) return cur.key;
    const base = slugKey(cur?.label ?? '') || 'field';
    const used = new Set(screen.fields.map((f) => f.key).filter(Boolean) as string[]);
    let k = base, n = 2; while (used.has(k)) k = `${base}_${n++}`;
    updateScreenFields((fields) => fields.map((x, j) => (j === srcIdx ? { ...x, key: k } : x)));
    return k;
  };

  // A screen's goToIdx is an absolute screen index, so inserting / deleting / moving screens must
  // remap it. `map` takes an old index and returns its new index, or null to drop the target
  // (points at a deleted screen). The compiler also self-heals any stale goToIdx (≤ own index or
  // out of range) by falling back to linear, so best-effort here is safe.
  const remapGoToOn = (arr: FormScreen[], map: (i: number) => number | null): FormScreen[] =>
    arr.map((sc) => {
      if (sc.goToIdx == null) return sc;
      const t = map(sc.goToIdx);
      if (t == null) { const c = { ...sc }; delete c.goToIdx; return c; }
      return { ...sc, goToIdx: t };
    });

  const addScreen = () => setSpec((s) => { const next = [...s.screens, { title: '', fields: [] as FormField[] }]; setActive(next.length - 1); return { ...s, screens: next }; });
  const delScreen = (i: number) => setSpec((s) => { if (s.screens.length <= 1) return s; const arr = s.screens.filter((_, j) => j !== i); const next = remapGoToOn(arr, (x) => (x === i ? null : x > i ? x - 1 : x)); setActive((a) => Math.max(0, Math.min(a, next.length - 1))); return { ...s, screens: next }; });
  const moveScreen = (i: number, dir: -1 | 1) => setSpec((s) => { const j = i + dir; if (j < 0 || j >= s.screens.length) return s; const arr = s.screens.slice(); [arr[i], arr[j]] = [arr[j], arr[i]]; const next = remapGoToOn(arr, (x) => (x === i ? j : x === j ? i : x)); setActive(j); return { ...s, screens: next }; });
  // Drag a screen to any position (not just a neighbour). Rebuild the goTo index map so "skip to"
  // targets still point at the same screens after the reshuffle, then keep the dragged screen active.
  const moveScreenTo = (from: number, to: number) => setSpec((s) => {
    if (from === to || from < 0 || to < 0 || from >= s.screens.length || to >= s.screens.length) return s;
    const arr = s.screens.slice();
    const [moved] = arr.splice(from, 1);
    arr.splice(to, 0, moved);
    // old index -> new index after the splice
    const posOf = (old: number) => { const order = s.screens.map((_, k) => k); const [m] = order.splice(from, 1); order.splice(to, 0, m); return order.indexOf(old); };
    const next = remapGoToOn(arr, (x) => posOf(x));
    setActive(to);
    return { ...s, screens: next };
  });
  // Duplicate a whole screen after itself. Keyed fields get fresh keys and the screen's own show-if
  // rules are remapped to those new keys, so the copy's conditional logic points within the copy
  // (not back at the original). goToIdx is dropped on the copy (reset to linear).
  const dupScreen = (i: number) => setSpec((s) => {
    const src = s.screens[i]; if (!src) return s;
    const usedKeys = new Set(s.screens.flatMap((sc) => sc.fields.map((f) => f.key).filter(Boolean) as string[]));
    const freshKey = (base: string) => { const b = base || 'field'; let k = b, n = 2; while (usedKeys.has(k)) k = `${b}_${n++}`; usedKeys.add(k); return k; };
    const keyMap: Record<string, string> = {};
    for (const f of src.fields) if (f.key) keyMap[f.key] = freshKey(slugKey(f.key));
    const fields: FormField[] = src.fields.map((f) => {
      const nf: FormField = { ...f };
      if (f.key && keyMap[f.key]) nf.key = keyMap[f.key];
      if (f.showIf?.rules) nf.showIf = { ...f.showIf, rules: f.showIf.rules.map((r) => (keyMap[r.key] ? { ...r, key: keyMap[r.key] } : r)) };
      return nf;
    });
    const clone: FormScreen = { title: src.title ? `${src.title} (copy)` : '', continueLabel: src.continueLabel, fields };
    const arr = s.screens.slice(); arr.splice(i + 1, 0, clone);
    const next = remapGoToOn(arr, (x) => (x > i ? x + 1 : x));
    setActive(i + 1);
    return { ...s, screens: next };
  });

  const problems = useMemo(() => {
    const p: string[] = [];
    if (!spec.name.trim()) p.push('Give the form a name.');
    const allInputs = spec.screens.flatMap((s) => s.fields).filter((f) => isInput(f.type));
    if (!allInputs.length) p.push('Add at least one question.');
    spec.screens.forEach((s, i) => {
      if (s.fields.some((f) => isInput(f.type) && !f.label.trim())) p.push(`Screen ${i + 1}: every question needs a label.`);
      if (s.fields.some((f) => hasOptions(f.type) && !(f.options ?? []).some((o) => o.title.trim()))) p.push(`Screen ${i + 1}: choice questions need an option.`);
      if (s.fields.filter((f) => isMedia(f.type)).length > 1) p.push(`Screen ${i + 1}: only one upload per screen — move extra uploads to their own screen.`);
    });
    return [...new Set(p)];
  }, [spec]);

  const saveMut = useMutation({
    mutationFn: async () => {
      const payload: FormSpec = { ...spec, publish: true };
      return isNew ? createForm(channelId!, payload) : updateForm(channelId!, id, payload);
    },
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: formKeys.list(channelId) });
      if (!isNew) void qc.invalidateQueries({ queryKey: formKeys.one(channelId, id) });
      const errs = (res as { validationErrors?: unknown[] }).validationErrors ?? [];
      const msgs = (res as { validationMessages?: string[] }).validationMessages ?? [];
      // With warnings, the engine doesn't publish — it stays a draft until the details are fixed.
      if (errs.length) { setSavedStatus('DRAFT'); showAlert('Not live yet — needs a fix', `WhatsApp flagged some details, so the form is saved as a draft (not live).${msgs.length ? `\n\n• ${msgs.slice(0, 5).join('\n• ')}` : ''}\n\nFix these and publish again.`); }
      else { setSavedStatus('PUBLISHED'); toast('Your form is now live', { tone: 'success' }); }
      if (isNew && (res as { id?: string }).id) router.replace(`/(app)/forms/${(res as { id: string }).id}`);
    },
    onError: (e) => showAlert("Couldn't publish", (e as Error).message),
  });
  // Save as a draft — keeps all the work, but does NOT push the form live on WhatsApp, so the
  // person can come back and finish it later. It shows up as "Draft" in the forms list.
  const draftMut = useMutation({
    mutationFn: async () => {
      const payload: FormSpec = { ...spec, publish: false };
      return isNew ? createForm(channelId!, payload) : updateForm(channelId!, id, payload);
    },
    onSuccess: (res) => {
      void qc.invalidateQueries({ queryKey: formKeys.list(channelId) });
      if (!isNew) void qc.invalidateQueries({ queryKey: formKeys.one(channelId, id) });
      setSavedStatus('DRAFT');
      toast('Saved as draft — not live yet', { tone: 'success' });
      if (isNew && (res as { id?: string }).id) router.replace(`/(app)/forms/${(res as { id: string }).id}`);
    },
    onError: (e) => showAlert("Couldn't save draft", (e as Error).message),
  });
  const testMut = useMutation({
    mutationFn: () => testForm(channelId!, id, testNum.replace(/\D/g, '')),
    onSuccess: () => { setTestOpen(false); toast('Form sent — it only arrives if this number messaged you in the last 24 hours; otherwise broadcast it.', { tone: 'success' }); },
    onError: (e) => showAlert("Couldn't send test", (e as Error).message),
  });
  const bcMut = useMutation({
    mutationFn: () => createFormTemplate(channelId!, id, { bodyText: bcBody.trim() || 'Tap below to fill our quick form.', buttonText: bcBtn.trim() || 'Open form' }),
    onSuccess: (r) => { setBcOpen(false); showAlert('Broadcast template created', `“${r.name}” was sent to WhatsApp for review. Once approved, you can broadcast it to your contacts from Campaigns. Submissions still land in Form submissions and the CRM.`); },
    onError: (e) => showAlert("Couldn't create broadcast template", (e as Error).message),
  });
  const onDeprecate = async () => {
    if (!(await confirmAction({ title: 'Retire this form?', message: 'Customers will no longer be able to open it.', confirmText: 'Retire', cancelText: 'Keep', destructive: true }))) return;
    try { await deprecateForm(channelId!, id); void qc.invalidateQueries({ queryKey: formKeys.list(channelId) }); toast('Form retired'); router.back(); } catch (e) { showAlert("Couldn't retire", (e as Error).message); }
  };
  const onRemove = async () => {
    if (!(await confirmAction({ title: 'Delete this draft?', message: 'This removes the form for good.', confirmText: 'Delete', cancelText: 'Keep', destructive: true }))) return;
    try { await removeForm(channelId!, id); void qc.invalidateQueries({ queryKey: formKeys.list(channelId) }); toast('Form deleted'); router.back(); } catch (e) { showAlert("Couldn't delete", (e as Error).message); }
  };

  if (!channelId) return <Screen title="Form" back scroll><Text tone="muted">Connect a WhatsApp number first.</Text></Screen>;
  if (!isNew && seededId === null && detailQ.isLoading) return <Screen title="Form" back scroll><View style={{ gap: 12 }}><Skeleton h={48} r={12} /><Skeleton h={120} r={14} /><Skeleton h={300} r={16} /></View></Screen>;

  const tabPill = (activeTab: boolean) => ({ flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6, borderWidth: 1, borderColor: activeTab ? colors.primary : colors.border, backgroundColor: activeTab ? colors.primary : colors.surface, borderRadius: 999, paddingVertical: 7, paddingHorizontal: 12 });

  // What's the form's current state on WhatsApp? savedStatus (set the moment we save) wins so the
  // pill updates instantly; otherwise the live status from Meta. null = a brand-new, unsaved form.
  const liveStatus = savedStatus ?? detailQ.data?.status ?? null;
  const statusMeta = (st: string | null): { label: string; sub: string; fg: string; bg: string } | null => {
    switch ((st || '').toUpperCase()) {
      case 'PUBLISHED': return { label: 'Live', sub: 'Customers can open and fill this form now.', fg: colors.success, bg: colors.successSoft };
      case 'DRAFT': return { label: 'Draft — not live', sub: 'Saved, but not yet open to customers. Publish to make it live.', fg: colors.warning, bg: colors.warningSoft };
      case 'DEPRECATED': return { label: 'Retired', sub: 'This form is no longer open to customers.', fg: colors.textMuted, bg: colors.surfaceAlt };
      case 'THROTTLED': return { label: 'Live (throttled)', sub: 'Live, but WhatsApp is temporarily rate-limiting it.', fg: colors.warning, bg: colors.warningSoft };
      case 'BLOCKED': return { label: 'Blocked', sub: 'WhatsApp has blocked this form. Review and republish.', fg: colors.danger, bg: colors.warningSoft };
      default: return st ? { label: st, sub: '', fg: colors.textMuted, bg: colors.surfaceAlt } : null;
    }
  };
  const sm = statusMeta(liveStatus);

  const editor = (
    <View style={{ flex: 1, gap: 12 }}>
      {/* live / not-live status — so it's always clear whether the form is open to customers */}
      {sm ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: sm.bg, borderRadius: radius.md, paddingVertical: 10, paddingHorizontal: 12 }}>
          <View style={{ width: 9, height: 9, borderRadius: 999, backgroundColor: sm.fg }} />
          <View style={{ flex: 1 }}>
            <Text variant="caption" weight="700" style={{ color: sm.fg }}>{sm.label}</Text>
            {sm.sub ? <Text variant="micro" tone="muted">{sm.sub}</Text> : null}
          </View>
        </View>
      ) : !isNew ? null : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.surfaceAlt, borderRadius: radius.md, paddingVertical: 10, paddingHorizontal: 12 }}>
          <View style={{ width: 9, height: 9, borderRadius: 999, backgroundColor: colors.textMuted }} />
          <Text variant="caption" weight="700" tone="muted">Not saved yet</Text>
        </View>
      )}
      {/* form-level settings */}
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
        {SMART_MODE_ENABLED ? (
          <Pressable onPress={() => update({ endpoint: !spec.endpoint })} accessibilityRole="switch" accessibilityState={{ checked: !!spec.endpoint }} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: spec.endpoint ? colors.primary : colors.border, backgroundColor: spec.endpoint ? colors.primarySoft : colors.surface, borderRadius: radius.md, padding: 12 }}>
            <Zap size={18} color={spec.endpoint ? colors.primary : colors.textMuted} />
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong" style={{ color: spec.endpoint ? colors.primaryText : colors.text }}>Smart mode</Text>
              <Text variant="micro" tone="muted">Turn on to send people to different screens based on their answers, and to use dropdowns from a reusable list. Leave off for a simple form.</Text>
            </View>
            <View style={{ width: 20, height: 20, borderRadius: 6, borderWidth: 1.5, borderColor: spec.endpoint ? colors.primary : colors.border, backgroundColor: spec.endpoint ? colors.primary : 'transparent', alignItems: 'center', justifyContent: 'center' }}>
              {spec.endpoint ? <Check size={13} color={colors.onPrimary} /> : null}
            </View>
          </Pressable>
        ) : (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceAlt, borderRadius: radius.md, padding: 12 }}>
            <Zap size={18} color={colors.textMuted} />
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong" tone="muted">Advanced features — coming soon</Text>
              <Text variant="micro" tone="muted">Answer-based screen routing and live dropdown lists are being finalised. Show/hide questions, multi-screen forms and all field types work now and publish instantly.</Text>
            </View>
          </View>
        )}
      </View>

      {/* screen tabs — drag to reorder on web; arrows on the screen header do it on mobile */}
      <View style={{ gap: 6 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
          <Text variant="caption" style={{ color: colors.textMuted, fontWeight: '600', marginStart: 2 }}>Screens</Text>
          {screens.length > 1 ? <Text variant="micro" tone="muted">{Platform.OS === 'web' ? 'Drag to reorder' : 'Use ← → to reorder'}</Text> : null}
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8, paddingVertical: 2 }}>
          {screens.map((sc, i) => {
            const on = i === activeIdx;
            const tab = (
              <Pressable onPress={() => setActive(i)} style={tabPill(on)}>
                {screens.length > 1 && Platform.OS === 'web' ? <GripVertical size={13} color={on ? '#ffffffcc' : colors.textFaint} {...({ draggable: false } as object)} /> : null}
                <Text variant="caption" weight="700" style={{ color: on ? colors.onPrimary : colors.text }}>{`Screen ${i + 1}`}</Text>
                {sc.title?.trim() ? <Text variant="micro" style={{ color: on ? '#ffffffcc' : colors.textMuted }} numberOfLines={1}>{sc.title.trim().slice(0, 14)}</Text> : null}
              </Pressable>
            );
            if (Platform.OS !== 'web' || screens.length < 2) return <View key={i}>{tab}</View>;
            return createElement('div', {
              key: i,
              draggable: true,
              style: { cursor: 'grab', borderRadius: 999 },
              onDragStart: (e: { dataTransfer: { setData: (t: string, v: string) => void; effectAllowed: string } }) => { e.dataTransfer.setData('application/x-wapp-screen', String(i)); e.dataTransfer.effectAllowed = 'move'; },
              onDragOver: (e: { dataTransfer: { types: readonly string[]; dropEffect: string }; preventDefault: () => void }) => { if (Array.from(e.dataTransfer.types ?? []).includes('application/x-wapp-screen')) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; } },
              onDrop: (e: { dataTransfer: { types: readonly string[]; getData: (t: string) => string }; preventDefault: () => void }) => { const T = 'application/x-wapp-screen'; if (!Array.from(e.dataTransfer.types ?? []).includes(T)) return; e.preventDefault(); const from = Number(e.dataTransfer.getData(T)); if (!Number.isNaN(from)) moveScreenTo(from, i); },
            }, tab);
          })}
          <Pressable onPress={addScreen} disabled={screens.length >= 8} style={{ flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.borderStrong, borderRadius: 999, paddingVertical: 7, paddingHorizontal: 12, opacity: screens.length >= 8 ? 0.4 : 1 }}>
            <Plus size={14} color={colors.primary} /><Text variant="caption" weight="600">Add screen</Text>
          </Pressable>
        </ScrollView>
      </View>

      {/* active screen header */}
      <View style={{ backgroundColor: colors.surfaceAlt, borderRadius: radius.md, padding: 12, gap: 10 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <Text variant="bodyStrong">{`Screen ${activeIdx + 1}`}</Text>
          <View style={{ flex: 1 }} />
          <Pressable onPress={() => moveScreen(activeIdx, -1)} disabled={activeIdx === 0} accessibilityLabel="Move screen left" style={{ opacity: activeIdx === 0 ? 0.3 : 1, padding: 4 }}><ChevronLeft size={18} color={colors.textMuted} /></Pressable>
          <Pressable onPress={() => moveScreen(activeIdx, 1)} disabled={isLastScreen} accessibilityLabel="Move screen right" style={{ opacity: isLastScreen ? 0.3 : 1, padding: 4 }}><ChevronRight size={18} color={colors.textMuted} /></Pressable>
          <Pressable onPress={() => dupScreen(activeIdx)} disabled={screens.length >= 8} accessibilityLabel="Duplicate screen" style={{ opacity: screens.length >= 8 ? 0.3 : 1, padding: 4 }}><CopyPlus size={17} color={colors.textMuted} /></Pressable>
          {screens.length > 1 ? <Pressable onPress={() => delScreen(activeIdx)} accessibilityLabel="Delete screen" style={{ padding: 4 }}><X size={17} color={colors.danger} /></Pressable> : null}
        </View>
        <Input value={screen.title ?? ''} onChangeText={(title) => setScreen(activeIdx, { title })} placeholder="Screen title (e.g. Your details)" maxLength={30} />
        {!isLastScreen ? (
          <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, padding: 10, backgroundColor: colors.surface }}>
            <Pressable onPress={() => setFlowOpen((v) => !v)} accessibilityRole="button" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Route size={16} color={colors.primary} />
              <View style={{ flex: 1 }}>
                <Text variant="caption" weight="700">Screen flow &amp; logic</Text>
                {!flowOpen ? <Text variant="micro" tone="muted">Button text, and where this screen goes next.</Text> : null}
              </View>
              {(() => { const fc = (screen.goToIdx && screen.goToIdx > activeIdx + 1 ? 1 : 0) + (screen.nav?.rules?.length ? 1 : 0); return !flowOpen && fc ? <View style={{ minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 5, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}><Text variant="micro" weight="800" style={{ color: colors.primaryText }}>{fc}</Text></View> : null; })()}
              {flowOpen ? <ChevronUp size={16} color={colors.textMuted} /> : <ChevronDown size={16} color={colors.textMuted} />}
            </Pressable>
            {flowOpen ? (
            <View style={{ gap: 10, marginTop: 10 }}>
            <Input label="Continue button text" value={screen.continueLabel ?? ''} onChangeText={(continueLabel) => setScreen(activeIdx, { continueLabel })} placeholder="e.g. Continue" maxLength={30} />
            {screens.length > activeIdx + 2 ? (() => {
              const cur = screen.goToIdx && screen.goToIdx > activeIdx && screen.goToIdx < screens.length ? screen.goToIdx : activeIdx + 1;
              const targets = Array.from({ length: screens.length - activeIdx - 1 }, (_, k) => activeIdx + 1 + k);
              return (
                <View style={{ gap: 5 }}>
                  <Text variant="micro" tone="muted" weight="700" style={{ letterSpacing: 0.6 }}>WHEN CONTINUE IS TAPPED, GO TO</Text>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    {targets.map((t) => {
                      const on = cur === t;
                      const isNext = t === activeIdx + 1;
                      const isLastT = t === screens.length - 1;
                      const label = isNext ? 'Next screen' : isLastT ? `Submit (Step ${t + 1})` : (screens[t].title?.trim() || `Step ${t + 1}`);
                      return (
                        <Pressable key={t} onPress={() => setScreen(activeIdx, { goToIdx: isNext ? undefined : t })} style={{ borderWidth: 1, borderColor: on ? colors.primary : colors.borderStrong, backgroundColor: on ? colors.primarySoft : 'transparent', borderRadius: 999, paddingVertical: 6, paddingHorizontal: 11 }}>
                          <Text variant="caption" weight="600" style={{ color: on ? colors.primaryText : colors.text }}>{label}</Text>
                        </Pressable>
                      );
                    })}
                  </View>
                  {cur > activeIdx + 1 ? <Text variant="micro" tone="muted">Screens in between are skipped — they won&apos;t be part of this form.</Text> : null}
                </View>
              );
            })() : null}
            {spec.endpoint && screens.length > 1 ? (
              <View style={{ gap: 5 }}>
                <Text variant="micro" tone="muted" weight="700" style={{ letterSpacing: 0.6 }}>SEND TO A DIFFERENT SCREEN BY ANSWER (OPTIONAL)</Text>
                <Text variant="micro" tone="muted">Skip people ahead based on what they chose — e.g. “New customer” goes to one screen, “Existing” to another.</Text>
                <BranchEditor
                  nav={screen.nav}
                  sources={screen.fields.map((f, idx) => ({ idx, key: f.key, label: f.label, type: f.type, options: f.options })).filter((s) => canControlShowIf(s.type))}
                  screens={screens}
                  screenIdx={activeIdx}
                  onChange={(nav) => setScreen(activeIdx, { nav })}
                  ensureKey={ensureSourceKey}
                />
              </View>
            ) : null}
            </View>
            ) : null}
          </View>
        ) : (
          <Input label="Submit button (final screen)" value={spec.submitLabel ?? ''} onChangeText={(submitLabel) => update({ submitLabel })} placeholder="Submit" maxLength={30} />
        )}
      </View>

      {/* fields for active screen */}
      {screen.fields.map((f, i) => {
        const sources: ShowIfSource[] = screen.fields.slice(0, i)
          .map((sf, idx) => ({ idx, key: sf.key, label: sf.label, type: sf.type, options: sf.options }))
          .filter((s) => canControlShowIf(s.type));
        // Web drag handle: a real draggable <div> (not display:contents, which can't be a drag
        // source) holding a NON-draggable grip icon (an SVG would otherwise hijack the native drag
        // and the payload would never be set). Native keeps the up/down arrows.
        const grip = <View style={{ padding: 4 } as object}><GripVertical size={17} color={colors.textMuted} {...({ draggable: false } as object)} /></View>;
        const handle = Platform.OS === 'web'
          ? createElement('div', {
              draggable: true,
              style: { cursor: 'grab', display: 'flex', alignItems: 'center' },
              'aria-label': 'Drag to reorder',
              onDragStart: (e: { dataTransfer: { setData: (t: string, v: string) => void; effectAllowed: string } }) => {
                e.dataTransfer.setData('application/x-wapp-drag', String(i));
                e.dataTransfer.setData('text/plain', String(i));
                e.dataTransfer.effectAllowed = 'move';
              },
            }, grip)
          : null;
        return (
          <DropTarget key={i} onDrop={(p) => moveFieldTo(Number(p), i)}>
            {(over) => (
              <View style={{ borderRadius: radius.lg, borderWidth: 2, borderColor: over ? colors.primary : 'transparent' }}>
                <FieldCard field={f} index={i} total={screen.fields.length} dragHandle={handle} mediaDisabled={screenHasMedia && !isMedia(f.type)} sources={sources} endpoint={!!spec.endpoint} lists={lists} onManageLists={() => setListsOpen(true)} onChange={(nf) => setField(i, nf)} onMove={(d) => moveField(i, d)} onDelete={() => delField(i)} onDuplicate={() => dupField(i)} onEnsureSourceKey={ensureSourceKey} />
              </View>
            )}
          </DropTarget>
        );
      })}
      {!screen.fields.length ? <Text tone="muted" variant="caption" center style={{ paddingVertical: 8 }}>No questions on this screen yet — add one below.</Text> : null}

      <View style={{ gap: 10, backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: radius.lg, padding: 14 }}>
        <Text variant="bodyStrong">Add to this screen</Text>
        {TYPE_GROUPS.map(([group, groupTypes]) => (
          <View key={group} style={{ gap: 6 }}>
            <Text variant="micro" tone="muted" weight="700" style={{ letterSpacing: 0.6 }}>{group.toUpperCase()}</Text>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {groupTypes.map((t) => {
                const ft = FIELD_TYPES.find((x) => x.type === t);
                if (!ft) return null;
                const disabled = !!ft.media && screenHasMedia;
                return (
                  <Pressable key={t} disabled={disabled} onPress={() => addField(t)} style={{ flexDirection: 'row', alignItems: 'center', gap: 5, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.borderStrong, borderRadius: 999, paddingVertical: 7, paddingHorizontal: 11, opacity: disabled ? 0.35 : 1 }}>
                    <Plus size={14} color={colors.primary} /><Text variant="caption" weight="600">{ft.media ? `${mediaEmoji(ft.type)} ` : ''}{ft.label}</Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
        ))}
      </View>
      {screenHasMedia ? <Text variant="micro" tone="muted">WhatsApp allows one upload per screen. Add another screen for more uploads.</Text> : null}

      {/* CRM mapping — answers save to each contact's CRM automatically; this lets you rename or skip fields. */}
      <View style={{ backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: radius.lg, overflow: 'hidden' }}>
        <Pressable onPress={() => setCrmOpen((v) => !v)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 14 }}>
          <Database size={17} color={colors.primary} />
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong">Saved to your CRM</Text>
            <Text variant="micro" tone="muted">Every answer is saved to the contact automatically. Tap to rename or skip fields.</Text>
          </View>
          {crmOpen ? <ChevronUp size={18} color={colors.textMuted} /> : <ChevronDown size={18} color={colors.textMuted} />}
        </Pressable>
        {crmOpen ? (
          <View style={{ paddingHorizontal: 14, paddingBottom: 14, gap: 10 }}>
            {specInputFields(spec).map((f) => {
              const val = spec.crmMap?.[f.slug];
              const skip = val === 'none';
              return (
                <View key={f.slug} style={{ gap: 6 }}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                    <Text variant="caption" weight="600" style={{ flex: 1 }} numberOfLines={1}>{f.label || f.slug}</Text>
                    <Pressable onPress={() => update({ crmMap: { ...spec.crmMap, [f.slug]: skip ? '' : 'none' } })} style={{ borderWidth: 1, borderColor: skip ? colors.danger : colors.border, backgroundColor: skip ? colors.danger : colors.surface, borderRadius: 999, paddingVertical: 4, paddingHorizontal: 10 }}>
                      <Text variant="micro" weight="700" style={{ color: skip ? '#fff' : colors.textMuted }}>{skip ? "Not saved" : 'Save'}</Text>
                    </Pressable>
                  </View>
                  {!skip ? (
                    <Input value={val && val !== 'none' ? val : ''} onChangeText={(t) => update({ crmMap: { ...spec.crmMap, [f.slug]: t } })} placeholder={`CRM field name (default: ${f.slug})`} maxLength={60} />
                  ) : null}
                </View>
              );
            })}
            {!specInputFields(spec).length ? <Text variant="caption" tone="muted">Add some questions first.</Text> : null}
          </View>
        ) : null}
      </View>

      {spec.endpoint && channelId ? (
        <View style={{ backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: radius.lg, overflow: 'hidden' }}>
          <Pressable onPress={() => setListsOpen((v) => !v)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, padding: 14 }}>
            <List size={17} color={colors.primary} />
            <View style={{ flex: 1 }}>
              <Text variant="bodyStrong">Option lists</Text>
              <Text variant="micro" tone="muted">Reusable dropdown options. Edit a list here and every form using it updates — no republish.</Text>
            </View>
            {listsOpen ? <ChevronUp size={18} color={colors.textMuted} /> : <ChevronDown size={18} color={colors.textMuted} />}
          </Pressable>
          {listsOpen ? (
            <View style={{ paddingHorizontal: 14, paddingBottom: 14 }}>
              <ListsManager channelId={channelId} lists={lists} onChanged={() => listsQ.refetch()} />
            </View>
          ) : null}
        </View>
      ) : null}

      {problems.length ? (
        <View style={{ backgroundColor: colors.warningSoft ?? colors.surfaceAlt, borderRadius: radius.md, padding: 12, gap: 4 }}>
          {problems.map((p, i) => <Text key={i} variant="caption" tone="warning">• {p}</Text>)}
        </View>
      ) : null}

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 2 }}>
        <View style={{ flex: 1, minWidth: 160 }}>
          <Button title={isNew ? 'Publish form' : 'Save & publish'} loading={saveMut.isPending} disabled={problems.length > 0 || draftMut.isPending} onPress={() => saveMut.mutate()} />
        </View>
        <Button title="Save draft" variant="secondary" loading={draftMut.isPending} disabled={problems.length > 0 || saveMut.isPending} onPress={() => draftMut.mutate()} />
        {!isNew ? <Button title="Test on WhatsApp" variant="secondary" onPress={() => setTestOpen(true)} /> : null}
        {!isNew ? <Button title="Broadcast to a list" variant="secondary" onPress={() => setBcOpen(true)} /> : null}
      </View>
      <Text variant="micro" tone="muted" style={{ marginTop: -2 }}>Save draft keeps your work without going live — you can come back and finish it anytime.</Text>
      {!isNew ? (
        <View style={{ flexDirection: 'row', gap: 16, marginTop: 2 }}>
          <Pressable onPress={onDeprecate}><Text variant="caption" tone="muted">Retire form</Text></Pressable>
          <Pressable onPress={onRemove}><Text variant="caption" tone="danger">Delete draft</Text></Pressable>
        </View>
      ) : null}

      {testOpen ? (
        <View style={{ backgroundColor: colors.surface, borderColor: colors.primary, borderWidth: 1, borderRadius: radius.lg, padding: 14, gap: 10 }}>
          <Text variant="bodyStrong">Send a test</Text>
          <Text variant="caption" tone="muted">We’ll send the form to a WhatsApp number so you can open and fill it. It must be inside a 24-hour chat window.</Text>
          <Input label="WhatsApp number (with country code)" value={testNum} onChangeText={setTestNum} placeholder="91XXXXXXXXXX" keyboardType="phone-pad" />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button title="Send test" loading={testMut.isPending} disabled={testNum.replace(/\D/g, '').length < 8} onPress={() => testMut.mutate()} />
            <Button title="Cancel" variant="ghost" onPress={() => setTestOpen(false)} />
          </View>
        </View>
      ) : null}

      {bcOpen ? (
        <View style={{ backgroundColor: colors.surface, borderColor: colors.primary, borderWidth: 1, borderRadius: radius.lg, padding: 14, gap: 10 }}>
          <Text variant="bodyStrong">Broadcast this form to a list</Text>
          <Text variant="caption" tone="muted">We’ll create an approved WhatsApp template with a button that opens this form — so you can send it to contacts even outside the 24-hour window. It goes to WhatsApp for review first. Publish the form before broadcasting.</Text>
          <Input label="Message text" value={bcBody} onChangeText={setBcBody} placeholder="Tap below to fill our quick form 👇" multiline numberOfLines={3} style={{ minHeight: 70, textAlignVertical: 'top' }} maxLength={1024} />
          <Input label="Button text" value={bcBtn} onChangeText={setBcBtn} placeholder="Open form" maxLength={25} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Button title="Create template" loading={bcMut.isPending} disabled={!bcBody.trim()} onPress={() => bcMut.mutate()} />
            <Button title="Cancel" variant="ghost" onPress={() => setBcOpen(false)} />
          </View>
        </View>
      ) : null}
    </View>
  );

  const preview = (
    <View style={{ gap: 8 }}>
      <Text variant="caption" tone="muted" center>Live preview — exactly how it looks on WhatsApp{screens.length > 1 ? ' · use the arrows to see each screen' : ''}</Text>
      <FormPreview spec={spec} screenIndex={activeIdx} businessName={channelName || 'Your business'} onNav={(i) => setActive(Math.max(0, Math.min(i, screens.length - 1)))} />
    </View>
  );

  return (
    <Screen title={isNew ? 'New form' : spec.name || 'Form'} back scroll maxWidth={1180}>
      {desktop ? (
        <View style={{ flexDirection: 'row', gap: 20, marginTop: 8, alignItems: 'flex-start' }}>
          <ScrollView style={{ flex: 1.4 }} contentContainerStyle={{ paddingBottom: 40 }}>{editor}</ScrollView>
          <View style={{ flex: 1, position: 'sticky' as never, top: 16 }}>{preview}</View>
        </View>
      ) : (
        <View style={{ gap: 18, marginTop: 8, paddingBottom: 40 }}>{preview}{editor}</View>
      )}
    </Screen>
  );
}
