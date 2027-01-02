/**
 * Rich contact profile — opened from the Form CRM contacts list. Shows who the person is,
 * their pipeline stage and tags (editable inline), every captured field, and the history of
 * forms they've submitted. All writes go to our own CRM store (wacrm) via the forms service.
 */
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, Eye, MessageCircle, Plus, Tag as TagIcon, X } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Platform, Pressable, TextInput, View } from 'react-native';

import { Avatar, Sheet, Text } from '@/components/ui';
import {
  CRM_RESERVED_SLUGS, contactName, crmKeys, setContactStage, setContactTags,
  tagsOf, type CrmContact, type FormSubmission,
} from '@/services/forms';
import { resolveStage, type Stage } from '@/services/crm/stages';
import { useTheme } from '@/theme/ThemeProvider';

const fmtDate = (ms: number) => { try { return new Date(ms).toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };
const fmtDay = (iso?: string | null) => { if (!iso) return ''; try { return new Date(iso).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }); } catch { return ''; } };

export function ContactProfileSheet({
  channelId, contact, history, sourceLabel, stages, onClose, onViewSubmission, onManageStages,
}: {
  channelId: string | null;
  contact: CrmContact | null;
  history: FormSubmission[];
  sourceLabel: (source?: string | null) => string;
  stages: Stage[];
  onClose: () => void;
  onViewSubmission: (s: FormSubmission) => void;
  onManageStages?: () => void;
}) {
  const { colors, radius } = useTheme();
  const qc = useQueryClient();
  const [stage, setStage] = useState<string>('New');
  const [tags, setTags] = useState<string[]>([]);
  const [addingTag, setAddingTag] = useState(false);
  const [newTag, setNewTag] = useState('');
  const [copied, setCopied] = useState(false);

  // Re-seed the editable stage/tags whenever a different contact is opened. Setting state during
  // render (the prev-prop pattern) is React's recommended alternative to a syncing effect.
  const [seededId, setSeededId] = useState<string | null>(null);
  if (contact && contact.id !== seededId) {
    setSeededId(contact.id);
    setStage(resolveStage(contact, stages).key);
    setTags(tagsOf(contact));
    setAddingTag(false);
    setNewTag('');
  }

  const invalidate = () => { if (channelId) { qc.invalidateQueries({ queryKey: crmKeys.contacts(channelId) }); if (contact) qc.invalidateQueries({ queryKey: crmKeys.contact(channelId, contact.phone) }); } };
  const stageMut = useMutation({ mutationFn: (label: string) => setContactStage(channelId!, contact!.phone, label), onSuccess: invalidate });
  const tagsMut = useMutation({ mutationFn: (next: string[]) => setContactTags(channelId!, contact!.phone, next), onSuccess: invalidate });

  const pickStage = (s: Stage) => { setStage(s.key); stageMut.mutate(s.label); };
  const commitTags = (next: string[]) => { setTags(next); tagsMut.mutate(next); };
  const addTag = () => { const t = newTag.trim(); if (t && !tags.some((x) => x.toLowerCase() === t.toLowerCase())) commitTags([...tags, t]); setNewTag(''); setAddingTag(false); };
  const removeTag = (t: string) => commitTags(tags.filter((x) => x !== t));

  const details = useMemo(() => {
    if (!contact) return [] as { label: string; value: string }[];
    const out: { label: string; value: string }[] = [];
    const seen = new Set<string>();           // collapse exact duplicate rows (same label + value)
    const push = (label: string, value: string) => {
      const v = String(value).trim(); if (!v) return;
      const k = `${label.toLowerCase()}|${v.toLowerCase()}`;
      if (seen.has(k)) return;
      seen.add(k); out.push({ label, value: v });
    };
    if (contact.email) push('Email', contact.email);
    for (const [slug, f] of Object.entries(contact.fields || {})) {
      if (CRM_RESERVED_SLUGS.has(slug)) continue;
      if (f && f.value != null) push(f.label || slug, String(f.value));
    }
    return out;
  }, [contact]);

  const copyNumber = async () => {
    if (!contact) return;
    try { if (Platform.OS === 'web' && navigator?.clipboard) { await navigator.clipboard.writeText(`+${contact.phone}`); setCopied(true); setTimeout(() => setCopied(false), 1400); } } catch { /* ignore */ }
  };
  const openWhatsApp = () => {
    if (!contact || Platform.OS !== 'web' || typeof window === 'undefined') return;
    window.open(`https://wa.me/${contact.phone}`, '_blank', 'noopener');
  };

  if (!contact) return null;
  const name = contactName(contact);
  const src = sourceLabel(contact.source);

  return (
    <Sheet open={!!contact} onClose={onClose} width={640} scroll>
      {/* Header */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, paddingBottom: 4 }}>
        <Avatar name={name} size={56} />
        <View style={{ flex: 1, gap: 3 }}>
          <Text variant="h1" numberOfLines={1}>{name}</Text>
          <Text variant="caption" tone="muted">+{contact.phone}{src ? `  ·  ${src}` : ''}</Text>
        </View>
      </View>

      {/* Quick actions */}
      <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
        <ActionBtn icon={<MessageCircle size={16} color={colors.onPrimary} />} label="Message" filled onPress={openWhatsApp} />
        <ActionBtn icon={copied ? <Check size={16} color={colors.success} /> : <Copy size={16} color={colors.text} />} label={copied ? 'Copied' : 'Copy number'} onPress={copyNumber} />
      </View>

      {/* Stage */}
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <SectionLabel>Stage</SectionLabel>
        {onManageStages ? (
          <Pressable onPress={onManageStages} hitSlop={8}>
            <Text variant="micro" weight="700" style={{ color: colors.primary }}>Manage</Text>
          </Pressable>
        ) : null}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {stages.map((s) => {
          const active = s.key === stage;
          const c = s.color;
          return (
            <Pressable key={s.key} onPress={() => pickStage(s)} style={({ pressed }) => [{
              flexDirection: 'row', alignItems: 'center', gap: 6, paddingVertical: 7, paddingHorizontal: 12, borderRadius: 999,
              borderWidth: 1.5, borderColor: active ? c : colors.border,
              backgroundColor: active ? `${c}1A` : pressed ? colors.surfaceAlt : colors.surface,
            }]}>
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c }} />
              <Text variant="caption" weight={active ? '700' : '500'} style={{ color: active ? c : colors.textMuted }}>{s.label}</Text>
            </Pressable>
          );
        })}
      </View>

      {/* Tags */}
      <SectionLabel>Tags</SectionLabel>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        {tags.map((t) => (
          <Pressable key={t} onPress={() => removeTag(t)} style={{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 6, paddingHorizontal: 11, borderRadius: 999, backgroundColor: colors.accentSoft }}>
            <TagIcon size={12} color={colors.accent} />
            <Text variant="caption" weight="600" style={{ color: colors.accent }}>{t}</Text>
            <X size={12} color={colors.accent} />
          </Pressable>
        ))}
        {addingTag ? (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, borderWidth: 1, borderColor: colors.primary, borderRadius: 999, paddingLeft: 12, paddingRight: 4, height: 34 }}>
            <TextInputTag value={newTag} onChangeText={setNewTag} onSubmit={addTag} />
            <Pressable onPress={addTag} hitSlop={8} style={{ width: 26, height: 26, borderRadius: 13, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}><Check size={14} color={colors.onPrimary} /></Pressable>
          </View>
        ) : (
          <Pressable onPress={() => setAddingTag(true)} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 5, paddingVertical: 6, paddingHorizontal: 11, borderRadius: 999, borderWidth: 1, borderStyle: 'dashed', borderColor: colors.borderStrong, backgroundColor: pressed ? colors.surfaceAlt : 'transparent' }]}>
            <Plus size={13} color={colors.textMuted} /><Text variant="caption" tone="muted" weight="600">Add tag</Text>
          </Pressable>
        )}
      </View>

      {/* Details */}
      <SectionLabel>Details{details.length ? ` · ${details.length}` : ''}</SectionLabel>
      {details.length ? (
        <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: radius.lg, overflow: 'hidden' }}>
          {details.map((d, i) => (
            <View key={d.label + i} style={{ flexDirection: 'row', gap: 12, padding: 12, borderTopWidth: i ? 1 : 0, borderColor: colors.border, backgroundColor: i % 2 ? colors.surface : colors.surfaceAlt + '44' }}>
              <Text variant="caption" tone="muted" style={{ width: 150 }} numberOfLines={2}>{d.label}</Text>
              <Text variant="caption" style={{ flex: 1 }} selectable>{d.value}</Text>
            </View>
          ))}
        </View>
      ) : <Text variant="caption" tone="muted">No details captured yet.</Text>}

      {/* Form history */}
      <SectionLabel>Form history{history.length ? ` · ${history.length}` : ''}</SectionLabel>
      {history.length ? (
        <View style={{ gap: 8 }}>
          {history.map((s) => (
            <Pressable key={s.id} onPress={() => onViewSubmission(s)} style={({ pressed }) => [{
              flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: radius.lg,
              borderWidth: 1, borderColor: colors.border, backgroundColor: pressed ? colors.surfaceAlt : colors.surface,
            }]}>
              <View style={{ width: 34, height: 34, borderRadius: 10, backgroundColor: colors.primarySoft, alignItems: 'center', justifyContent: 'center' }}>
                <Eye size={16} color={colors.primary} />
              </View>
              <View style={{ flex: 1, gap: 2 }}>
                <Text variant="caption" weight="700" numberOfLines={1}>{s.formName || 'Form submission'}</Text>
                <Text variant="micro" tone="muted">{fmtDate(s.at)} · {Object.keys(s.answers || {}).length} answers</Text>
              </View>
              <Text variant="micro" weight="700" style={{ color: colors.primary }}>View</Text>
            </Pressable>
          ))}
        </View>
      ) : (
        <Text variant="caption" tone="muted">
          {contact.createdAt ? `Added ${fmtDay(contact.createdAt)}.` : ''} No individual submissions on record for this number.
        </Text>
      )}
      <View style={{ height: 8 }} />
    </Sheet>
  );
}

/* ---- small building blocks (module scope to satisfy the no-inline-component rule) ---- */
function SectionLabel({ children }: { children: React.ReactNode }) {
  const { colors } = useTheme();
  return <Text variant="micro" style={{ color: colors.textMuted, letterSpacing: 0.8, textTransform: 'uppercase', marginTop: 20, marginBottom: 10 }}>{children}</Text>;
}
function ActionBtn({ icon, label, onPress, filled }: { icon: React.ReactNode; label: string; onPress: () => void; filled?: boolean }) {
  const { colors, radius } = useTheme();
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [{
      flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 11, borderRadius: radius.md,
      borderWidth: filled ? 0 : 1, borderColor: colors.border,
      backgroundColor: filled ? colors.primary : pressed ? colors.surfaceAlt : colors.surface, opacity: pressed ? 0.9 : 1,
    }]}>
      {icon}
      <Text variant="caption" weight="700" style={{ color: filled ? colors.onPrimary : colors.text }}>{label}</Text>
    </Pressable>
  );
}
// Tiny controlled text input for a new tag (avoids pulling the full Input chrome into a pill).
function TextInputTag({ value, onChangeText, onSubmit }: { value: string; onChangeText: (v: string) => void; onSubmit: () => void }) {
  const { colors } = useTheme();
  return (
    <TextInput
      value={value}
      onChangeText={onChangeText}
      onSubmitEditing={onSubmit}
      placeholder="New tag"
      placeholderTextColor={colors.textFaint}
      autoFocus
      autoCapitalize="none"
      returnKeyType="done"
      style={{ minWidth: 80, maxWidth: 160, color: colors.text, fontSize: 13, paddingVertical: 4 }}
    />
  );
}
