/**
 * Shared "View submitted form" modal: shows a form submission's answers and the three actions —
 * Save as image, Save as PDF, and one-click Add to contact CRM. Used by the Form CRM screen and by
 * the inbox conversation, so an agent gets the same actions wherever they see a submission.
 */
import { FileText, Image as ImageIcon, UserPlus, X } from 'lucide-react-native';
import { useState } from 'react';
import { Modal, Pressable, ScrollView, View } from 'react-native';

import { Text } from '@/components/ui';
import { canExport, saveSubmissionImage, saveSubmissionPdf } from '@/lib/submissionExport';
import { toast } from '@/lib/toast';
import { describeCrmError } from '@/services/crm/client';
import { addSubmissionToContactCrm } from '@/services/crm/formSubmissions';
import type { FormSubmission } from '@/services/forms';
import { useTheme } from '@/theme/ThemeProvider';

const fmtDate = (ms: number) => { try { return new Date(ms).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }); } catch { return ''; } };
const fmtPhone = (n: string) => (n ? `+${n}` : '—');

export function SubmissionDetailModal({ submission, onClose }: { submission: FormSubmission | null; onClose: () => void }) {
  const { colors, radius } = useTheme();
  const [busy, setBusy] = useState<'' | 'img' | 'pdf' | 'crm'>('');

  const runExport = async (kind: 'img' | 'pdf') => {
    if (!submission) return;
    setBusy(kind);
    try { await (kind === 'img' ? saveSubmissionImage(submission) : saveSubmissionPdf(submission)); }
    catch (e) { toast((e as Error).message || "Couldn't generate the file", { tone: 'danger' }); }
    finally { setBusy(''); }
  };

  const addToCrm = async () => {
    if (!submission) return;
    setBusy('crm');
    try {
      const r = await addSubmissionToContactCrm(submission);
      toast(r.fieldsSet ? `Saved to ${r.contactName}'s CRM — ${r.fieldsSet} field${r.fieldsSet === 1 ? '' : 's'}${r.contactCreated ? ' (new contact)' : ''}` : 'Nothing to save', { tone: 'success' });
    } catch (e) { toast(describeCrmError(e), { tone: 'danger' }); }
    finally { setBusy(''); }
  };

  return (
    <Modal visible={!!submission} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable onPress={onClose} style={{ flex: 1, backgroundColor: '#00000088', alignItems: 'center', justifyContent: 'center', padding: 18 }}>
        <Pressable onPress={(e) => e.stopPropagation?.()} style={{ width: '100%', maxWidth: 560, maxHeight: '90%', backgroundColor: colors.surface, borderRadius: radius.xl, overflow: 'hidden' }}>
          {submission ? (
            <>
              <View style={{ backgroundColor: colors.primary, padding: 18, flexDirection: 'row', alignItems: 'flex-start', gap: 10 }}>
                <View style={{ flex: 1 }}>
                  <Text variant="bodyStrong" style={{ color: '#fff' }}>{submission.formName || 'Form submission'}</Text>
                  <Text variant="micro" style={{ color: '#ffffffcc', marginTop: 2 }}>Submitted via WhatsApp</Text>
                </View>
                <Pressable onPress={onClose} hitSlop={10}><X size={20} color="#fff" /></Pressable>
              </View>
              <ScrollView style={{ maxHeight: 420 }} contentContainerStyle={{ padding: 18, gap: 2 }}>
                <View style={{ flexDirection: 'row', gap: 24, marginBottom: 10 }}>
                  <View><Text variant="micro" tone="muted">FROM</Text><Text variant="caption" weight="700">{fmtPhone(submission.from)}</Text></View>
                  <View><Text variant="micro" tone="muted">RECEIVED</Text><Text variant="caption" weight="700">{fmtDate(submission.at)}</Text></View>
                </View>
                {Object.entries(submission.answers).map(([k, v]) => (
                  <View key={k} style={{ flexDirection: 'row', gap: 12, paddingVertical: 9, borderTopWidth: 1, borderColor: colors.border }}>
                    <Text variant="caption" tone="muted" weight="600" style={{ width: '42%' }}>{k}</Text>
                    <Text variant="caption" style={{ flex: 1 }}>{String(v) || '—'}</Text>
                  </View>
                ))}
                <Text variant="micro" tone="muted" style={{ marginTop: 10 }}>Reference: {submission.id}</Text>
              </ScrollView>
              <View style={{ gap: 10, padding: 14, borderTopWidth: 1, borderColor: colors.border }}>
                <Pressable onPress={addToCrm} disabled={!!busy} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: colors.primary, borderRadius: radius.lg, paddingVertical: 12, opacity: pressed || busy ? 0.85 : 1 }]}>
                  <UserPlus size={17} color="#fff" /><Text variant="bodyStrong" style={{ color: '#fff' }}>{busy === 'crm' ? 'Saving to CRM…' : 'Add to contact CRM'}</Text>
                </Pressable>
                <View style={{ flexDirection: 'row', gap: 10 }}>
                  {canExport() ? (
                    <>
                      <Pressable onPress={() => runExport('img')} disabled={!!busy} style={({ pressed }) => [{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: pressed ? colors.surfaceAlt : colors.surface, borderRadius: radius.lg, paddingVertical: 11, opacity: busy ? 0.6 : 1 }]}>
                        <ImageIcon size={17} color={colors.primary} /><Text variant="bodyStrong">{busy === 'img' ? 'Saving…' : 'Save as image'}</Text>
                      </Pressable>
                      <Pressable onPress={() => runExport('pdf')} disabled={!!busy} style={({ pressed }) => [{ flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, borderWidth: 1, borderColor: colors.border, backgroundColor: pressed ? colors.surfaceAlt : colors.surface, borderRadius: radius.lg, paddingVertical: 11, opacity: busy ? 0.6 : 1 }]}>
                        <FileText size={17} color={colors.primary} /><Text variant="bodyStrong">{busy === 'pdf' ? 'Saving…' : 'Save as PDF'}</Text>
                      </Pressable>
                    </>
                  ) : (
                    <Text variant="caption" tone="muted" center style={{ flex: 1 }}>Open this on the web dashboard to download as image or PDF.</Text>
                  )}
                </View>
              </View>
            </>
          ) : null}
        </Pressable>
      </Pressable>
    </Modal>
  );
}
