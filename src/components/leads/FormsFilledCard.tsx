/**
 * "Forms filled" — on a contact's details, every WhatsApp form this person submitted, grouped by form.
 * Each form is its own block (name, when, and the answers inside it), so different forms never mix into
 * one messy flat field list. Data comes from the engine's /contacts/:phone/forms endpoint.
 */
import { useQuery } from '@tanstack/react-query';
import { ClipboardList, ChevronDown, ChevronRight } from 'lucide-react-native';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { Card, Row, Text } from '@/components/ui';
import { contactForms, contactFormsKey, formsEnabled, type ContactFormGroup } from '@/services/forms';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';

const whenText = (ms: number) => {
  if (!ms) return '';
  try {
    return new Date(ms).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
  } catch {
    return '';
  }
};

function FormBlock({ group, defaultOpen }: { group: ContactFormGroup; defaultOpen: boolean }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(defaultOpen);
  const latest = group.submissions[0];
  return (
    <View style={{ borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8 }}>
      <Pressable
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}
      >
        {open ? <ChevronDown size={16} color={colors.textMuted} /> : <ChevronRight size={16} color={colors.textMuted} />}
        <Text variant="caption" weight="700" style={{ flex: 1 }} numberOfLines={1}>
          {group.formName}
          {group.count > 1 ? `  ·  ${group.count}×` : ''}
        </Text>
        {latest?.at ? (
          <Text variant="micro" tone="muted">{whenText(latest.at)}</Text>
        ) : null}
      </Pressable>
      {open ? (
        <View style={{ gap: 10, paddingTop: 8 }}>
          {group.submissions.map((s, si) => (
            <View
              key={s.id}
              style={si > 0 ? { borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8, gap: 6 } : { gap: 6 }}
            >
              {group.count > 1 && s.at ? (
                <Text variant="micro" tone="muted">{whenText(s.at)}</Text>
              ) : null}
              {s.fields.length ? (
                s.fields.map((f, fi) => (
                  <View key={`${s.id}-${fi}`} style={{ flexDirection: 'row', gap: 8 }}>
                    <Text variant="caption" tone="muted" style={{ flexShrink: 1, maxWidth: '45%' }}>{f.label}</Text>
                    <Text variant="caption" weight="600" style={{ flex: 1, textAlign: 'right' }} numberOfLines={4} selectable>
                      {f.value}
                    </Text>
                  </View>
                ))
              ) : (
                <Text variant="micro" tone="muted">No answers recorded.</Text>
              )}
            </View>
          ))}
        </View>
      ) : null}
    </View>
  );
}

export function FormsFilledCard({ phone }: { phone?: string | null }) {
  const { colors } = useTheme();
  const { channelId } = useWhatsAppConfig();
  const n = String(phone ?? '').replace(/\D/g, '');
  const q = useQuery({
    queryKey: contactFormsKey(channelId, n),
    queryFn: () => contactForms(channelId!, n),
    enabled: formsEnabled() && !!channelId && n.length >= 10,
    retry: false,
    staleTime: 60_000,
  });
  const forms = q.data?.forms ?? [];
  if (!channelId || !forms.length) return null;
  return (
    <Card style={{ gap: 8 }}>
      <Row gap={8}>
        <ClipboardList size={16} color={colors.primary} />
        <Text variant="bodyStrong" style={{ flex: 1 }}>Forms filled</Text>
        <Text variant="micro" tone="muted">{forms.length} {forms.length === 1 ? 'form' : 'forms'}</Text>
      </Row>
      <Text variant="micro" tone="muted">Every WhatsApp form this contact submitted, kept together by form.</Text>
      {forms.map((g, i) => (
        <FormBlock key={g.formId ?? g.formName ?? String(i)} group={g} defaultOpen={i === 0} />
      ))}
    </Card>
  );
}
