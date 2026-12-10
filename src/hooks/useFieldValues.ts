/**
 * The values stored in a custom field with how many contacts have each. Kept on
 * the device (the 'fields' query family is persisted), so they show at once and
 * refresh quietly in the background when older than FRESH.
 */
import type { CustomField } from '@ab-ecosystem/cpaas';
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';

import { fieldBreakdown, type FieldBreakdown } from '@/services/crm/fields';

export const fieldValuesKey = (slug: string) => ['fields', 'values3', slug] as const;

/** Saved counts are shown at once and refreshed in the background when older than this. */
export const FRESH = 10 * 60_000;

/** Opening a value list re-counts when the saved copy is older than this. */
export const ON_OPEN = 60_000;

const asValues = (v: unknown): string[] =>
  (Array.isArray(v) ? v : [v]).filter((x) => x !== '' && x != null).map((x) => String(x).trim()).filter(Boolean);

/**
 * After contacts were saved: the values they now have join the saved lists at
 * once, and those lists are marked old so the next look re-counts them exactly.
 */
export function noteFieldValues(qc: QueryClient, fields: Record<string, unknown> | undefined) {
  for (const [slug, raw] of Object.entries(fields ?? {})) {
    const key = fieldValuesKey(slug);
    const add = asValues(raw);
    qc.setQueryData<FieldBreakdown>(key, (d) => {
      if (!d) return d;
      const values = [...d.values];
      for (const v of add) if (!values.some((x) => x.value === v)) values.push({ value: v, count: 1 });
      return { ...d, values };
    });
    void qc.invalidateQueries({ queryKey: key, refetchType: 'none' });
  }
}

export function useFieldValues(field: CustomField | undefined) {
  const qc = useQueryClient();
  const slug = field?.slug ?? '';
  return useQuery({
    queryKey: fieldValuesKey(slug),
    queryFn: () => fieldBreakdown(field!, qc.getQueryData<FieldBreakdown>(fieldValuesKey(slug))?.values.map((v) => v.value)),
    staleTime: FRESH,
    enabled: !!field,
  });
}

/** Loads every field's values one after another in the background, skipping fresh ones. */
export function useWarmFieldValues(fields: CustomField[]) {
  const qc = useQueryClient();
  const slugs = fields.map((f) => f.slug).join(',');
  useEffect(() => {
    let live = true;
    void (async () => {
      for (const f of fields) {
        if (!live) return;
        const key = fieldValuesKey(f.slug);
        const st = qc.getQueryState(key);
        if (st?.dataUpdatedAt && Date.now() - st.dataUpdatedAt < FRESH) continue;
        await qc
          .prefetchQuery({
            queryKey: key,
            queryFn: () => fieldBreakdown(f, qc.getQueryData<FieldBreakdown>(key)?.values.map((v) => v.value)),
            staleTime: FRESH,
          })
          .catch(() => undefined);
      }
    })();
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- slugs stands for the field list
  }, [slugs, qc]);
}
