/**
 * Contacts → Import (CSV or Excel) and Export (CSV of the list on screen).
 */
import { useQueryClient } from '@tanstack/react-query';
import * as DocumentPicker from 'expo-document-picker';
import { FileSpreadsheet } from 'lucide-react-native';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';

import { Button, Row, Sheet, Text } from '@/components/ui';
import { useFields } from '@/hooks/queries';
import { showAlert } from '@/lib/dialog';
import type { LeadFilter } from '@/lib/filters';
import { describeCrmError } from '@/services/crm/client';
import { contactsCsv, downloadText, planImport, runImport, type ImportPlan, type ImportResult } from '@/services/crm/importExport';
import { parseSheetFile, type ParsedSheet } from '@/services/crm/sheets';
import { useTheme } from '@/theme/ThemeProvider';

export function ImportSheet({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const { colors, radius } = useTheme();
  const fields = useFields();
  const qc = useQueryClient();
  const [sheet, setSheet] = useState<ParsedSheet | null>(null);
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [done, setDone] = useState<number | null>(null);
  const [result, setResult] = useState<ImportResult | null>(null);
  const running = done != null && !result;

  const pick = async () => {
    const res = await DocumentPicker.getDocumentAsync({
      type: ['text/csv', 'text/comma-separated-values', 'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'text/plain'],
      copyToCacheDirectory: true,
    });
    const a = res.canceled ? null : res.assets[0];
    if (!a) return;
    try {
      const s = await parseSheetFile(a.uri, a.name, a.mimeType);
      if (!s.rows.length) return showAlert(t('import.emptyFile'), t('import.noRows'));
      const p = planImport(s, fields.data ?? []);
      if (!p) return showAlert(t('io.noPhoneTitle'), t('io.noPhoneBody'));
      setSheet(s);
      setPlan(p);
      setResult(null);
      setDone(null);
    } catch (e) {
      showAlert(t('camp.fileFailed'), describeCrmError(e));
    }
  };

  const start = async () => {
    if (!sheet || !plan) return;
    setDone(0);
    const r = await runImport(sheet, plan, setDone);
    setResult(r);
    void qc.invalidateQueries({ queryKey: ['leads'] });
    void qc.invalidateQueries({ queryKey: ['leadsPage'] });
  };

  const fieldName = (slug: string) => fields.data?.find((f) => f.slug === slug)?.name ?? slug;

  return (
    <Sheet
      open
      onClose={onClose}
      locked={running}
      title={t('io.importTitle')}
      subtitle={t('io.importHint')}
      footer={
        result ? (
          <Button title={t('common.done')} onPress={onClose} />
        ) : sheet && plan ? (
          <Button title={running ? t('io.importing', { done: done ?? 0, total: sheet.rows.length }) : t('io.importN', { count: sheet.rows.length })} loading={running} onPress={() => void start()} />
        ) : undefined
      }
    >
      <View style={{ gap: 12 }}>
        <Pressable
          onPress={() => void pick()}
          disabled={running}
          style={[styles.drop, { borderColor: sheet ? colors.success : colors.borderStrong, borderRadius: radius.md }]}
        >
          <FileSpreadsheet size={20} color={sheet ? colors.success : colors.primary} />
          <View style={{ flex: 1 }}>
            <Text variant="bodyStrong" numberOfLines={1}>
              {sheet ? sheet.fileName : t('io.pickFile')}
            </Text>
            <Text variant="caption" tone="muted">
              {sheet ? t('camp.fileRows', { count: sheet.rows.length, cols: sheet.headers.length }) : t('io.pickHint')}
            </Text>
          </View>
        </Pressable>

        {plan && !result ? (
          <View style={{ gap: 6 }}>
            <Line label={t('io.numberFrom')} value={plan.phone} />
            <Line label={t('io.nameFrom')} value={plan.name ?? ([plan.firstName, plan.lastName].filter(Boolean).join(' + ') || '—')} />
            {Object.entries(plan.fields).map(([col, slug]) => (
              <Line key={col} label={col} value={`→ ${fieldName(slug)}`} />
            ))}
            {plan.ignored.length ? (
              <Text variant="caption" tone="faint">
                {t('io.ignored', { cols: plan.ignored.join(', ') })}
              </Text>
            ) : null}
            <Text variant="caption" tone="muted">
              {t('io.updateNote')}
            </Text>
          </View>
        ) : null}

        {running ? (
          <Row gap={8}>
            <ActivityIndicator color={colors.primary} />
            <Text variant="caption" tone="muted">
              {t('io.keepOpen')}
            </Text>
          </Row>
        ) : null}

        {result ? (
          <View style={{ gap: 4 }}>
            <Text variant="bodyStrong">{t('io.doneTitle')}</Text>
            <Text tone="muted">{t('io.doneBody', { created: result.created, updated: result.updated, skipped: result.skipped })}</Text>
            {result.failed ? <Text tone="danger">{t('io.failed', { count: result.failed })}</Text> : null}
          </View>
        ) : null}
      </View>
    </Sheet>
  );
}

function Line({ label, value }: { label: string; value: string }) {
  return (
    <Row gap={8}>
      <Text variant="caption" tone="muted" style={{ flex: 1 }} numberOfLines={1}>
        {label}
      </Text>
      <Text variant="caption" style={{ fontWeight: '700', flex: 1 }} numberOfLines={1}>
        {value}
      </Text>
    </Row>
  );
}

/** Exports the list on screen. Returns once the file is saved (or the user is told why not). */
export const useExportContacts = () => {
  const { t } = useTranslation();
  const fields = useFields();
  const [busy, setBusy] = useState<number | null>(null);
  const run = async (filter: LeadFilter) => {
    setBusy(0);
    try {
      const { csv, count } = await contactsCsv(filter, fields.data ?? [], setBusy);
      const name = `wa-starbuz-contacts-${new Date().toISOString().slice(0, 10)}.csv`;
      if (!downloadText(name, csv)) showAlert(t('io.exportWebOnly'));
      else if (!count) showAlert(t('io.exportEmpty'));
    } catch (e) {
      showAlert(t('io.exportFailed'), describeCrmError(e));
    } finally {
      setBusy(null);
    }
  };
  return { run, busy };
};

const styles = StyleSheet.create({
  drop: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderWidth: 1, borderStyle: 'dashed' },
});
