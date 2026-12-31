/**
 * A compact bar shown in a conversation when the contact has submitted one of our WhatsApp forms.
 * Agents can see each submission's answers inline and open the full viewer (with Save image/PDF and
 * one-click Add to contact CRM). Uses the all-submissions endpoint, filtered to this contact's number.
 */
import { useQuery } from '@tanstack/react-query';
import { ClipboardList, ChevronDown, ChevronUp } from 'lucide-react-native';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { Text } from '@/components/ui';
import { SubmissionDetailModal } from '@/components/forms/SubmissionDetailModal';
import { formsEnabled, listSubmissions, type FormSubmission } from '@/services/forms';
import { useWhatsAppConfig } from '@/stores/whatsapp';
import { useTheme } from '@/theme/ThemeProvider';

const last10 = (n: string) => String(n || '').replace(/\D/g, '').slice(-10);
const fmtDate = (ms: number) => { try { return new Date(ms).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };

export function FormSubmissionsBar({ phone }: { phone: string }) {
  const { colors, radius } = useTheme();
  const { channelId } = useWhatsAppConfig();
  const [expanded, setExpanded] = useState(false);
  const [detail, setDetail] = useState<FormSubmission | null>(null);

  const q = useQuery({
    queryKey: ['forms', 'subs', channelId, 'all'],
    queryFn: () => listSubmissions(channelId!, 'all'),
    enabled: !!channelId && !!phone && formsEnabled(),
    refetchInterval: 30_000,
    staleTime: 15_000,
  });

  const mine = useMemo(() => {
    const target = last10(phone);
    if (!target) return [];
    return (q.data?.submissions ?? []).filter((s) => last10(s.from) === target);
  }, [q.data, phone]);

  if (!formsEnabled() || !mine.length) return null;

  return (
    <View style={{ borderBottomWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceAlt + '66' }}>
      <Pressable onPress={() => setExpanded((v) => !v)} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14, paddingVertical: 9 }}>
        <ClipboardList size={16} color={colors.primary} />
        <Text variant="caption" weight="700" style={{ flex: 1 }}>{mine.length} form submission{mine.length === 1 ? '' : 's'}</Text>
        {expanded ? <ChevronUp size={16} color={colors.textMuted} /> : <ChevronDown size={16} color={colors.textMuted} />}
      </Pressable>
      {expanded ? (
        <View style={{ paddingHorizontal: 10, paddingBottom: 8, gap: 6 }}>
          {mine.map((s) => (
            <Pressable key={s.id} onPress={() => setDetail(s)} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: pressed ? colors.surfaceAlt : colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: 11, paddingVertical: 8 }]}>
              <View style={{ flex: 1 }}>
                <Text variant="caption" weight="600" numberOfLines={1}>{s.formName || 'Form submission'}</Text>
                <Text variant="micro" tone="muted" numberOfLines={1}>{Object.entries(s.answers).slice(0, 2).map(([k, v]) => `${k}: ${v}`).join(' · ')}</Text>
              </View>
              <Text variant="micro" tone="muted">{fmtDate(s.at)}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
      <SubmissionDetailModal submission={detail} onClose={() => setDetail(null)} />
    </View>
  );
}
