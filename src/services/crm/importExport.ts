/**
 * Contacts in and out as spreadsheets.
 *
 * Export: the contacts on screen (with the current search, filters, segment or
 * tags) as a CSV: name, WhatsApp number, tags and every custom field.
 *
 * Import: a CSV or Excel file. The number column is found by its header
 * (phone, mobile, WhatsApp…), the name by "name" / "first name" / "last name",
 * and any other column whose header matches a custom field's name or slug fills
 * that field. A number that already has a contact updates it (only the columns
 * with a value); a new number creates one.
 */
import type { CustomField } from '@ab-ecosystem/cpaas';
import { Platform } from 'react-native';

import type { LeadFilter } from '@/lib/filters';
import { normalizePhone } from '@/lib/phone';
import { allLeadsFor } from '@/services/crm/campaigns';
import { createLead, findLeadByPhone, updateLead } from '@/services/crm/leads';
import type { ParsedSheet } from '@/services/crm/sheets';

const csvCell = (v: unknown) => {
  const s = v == null ? '' : Array.isArray(v) ? v.join('; ') : typeof v === 'object' ? JSON.stringify(v) : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

/** Builds the CSV text (UTF-8 with a BOM, so Excel shows Hindi/Marathi names correctly). */
export const contactsCsv = async (filter: LeadFilter, fields: CustomField[], onProgress?: (n: number) => void): Promise<{ csv: string; count: number }> => {
  const leads = await allLeadsFor(filter, onProgress);
  const head = ['Name', 'WhatsApp number', 'Tags', ...fields.map((f) => f.name ?? f.slug)];
  const lines = [head.map(csvCell).join(',')];
  for (const l of leads) {
    lines.push(
      [l.name, l.phone ? `+${l.phone}` : '', l.tags.map((t) => t.name).join('; '), ...fields.map((f) => l.fields?.[f.slug])].map(csvCell).join(','),
    );
  }
  return { csv: `﻿${lines.join('\r\n')}`, count: leads.length };
};

/** Web: saves the text as a file. Elsewhere returns false (the caller offers sharing instead). */
export const downloadText = (fileName: string, text: string, type = 'text/csv;charset=utf-8') => {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return false;
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  return true;
};

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');

export type ImportPlan = {
  phone: string;
  name?: string;
  firstName?: string;
  lastName?: string;
  /** Column header → custom field slug. */
  fields: Record<string, string>;
  /** Columns that match nothing (left out). */
  ignored: string[];
};

/** Works out which column is which. */
export const planImport = (sheet: ParsedSheet, fields: CustomField[]): ImportPlan | null => {
  const h = sheet.headers;
  const phone = h.find((x) => /phone|mobile|whats ?app|number|contact ?no|cell/i.test(x));
  if (!phone) return null;
  const first = h.find((x) => /^first[\s_]*name$/i.test(x.trim()));
  const last = h.find((x) => /^(last|sur)[\s_]*name$/i.test(x.trim()));
  const name = first ? undefined : h.find((x) => /^(full[\s_]*)?name$/i.test(x.trim()) || /^contact[\s_]*name$/i.test(x.trim()));
  const used = new Set([phone, first, last, name].filter((x): x is string => !!x));
  const map: Record<string, string> = {};
  const ignored: string[] = [];
  for (const col of h) {
    if (used.has(col) || /^tags?$/i.test(col.trim())) continue;
    const f = fields.find((x) => norm(x.name ?? '') === norm(col) || norm(x.slug) === norm(col));
    if (f) map[col] = f.slug;
    else ignored.push(col);
  }
  return { phone, name, firstName: first, lastName: last, fields: map, ignored };
};

export type ImportResult = { created: number; updated: number; skipped: number; failed: number };

/** Imports the rows, a few at a time, reporting progress. */
export const runImport = async (sheet: ParsedSheet, plan: ImportPlan, onProgress: (done: number) => void): Promise<ImportResult> => {
  const out: ImportResult = { created: 0, updated: 0, skipped: 0, failed: 0 };
  const seen = new Set<string>();
  let done = 0;
  const rows = sheet.rows;
  const work = async (row: Record<string, string>) => {
    const phone = normalizePhone(row[plan.phone] ?? '');
    if (!phone || phone.length < 8 || seen.has(phone)) {
      out.skipped += 1;
      return;
    }
    seen.add(phone);
    let firstName = plan.firstName ? (row[plan.firstName] ?? '').trim() : '';
    let lastName = plan.lastName ? (row[plan.lastName] ?? '').trim() : '';
    if (plan.name) {
      const [f, ...rest] = (row[plan.name] ?? '').trim().split(/\s+/);
      firstName = f ?? '';
      lastName = rest.join(' ');
    }
    const values: Record<string, unknown> = {};
    for (const [col, slug] of Object.entries(plan.fields)) {
      const v = (row[col] ?? '').trim();
      if (v) values[slug] = v;
    }
    try {
      const existing = await findLeadByPhone(phone).catch(() => null);
      if (existing) {
        await updateLead(existing, { ...(firstName || lastName ? { firstName: firstName || existing.firstName, lastName } : {}), fields: values });
        out.updated += 1;
      } else {
        await createLead({ phone, firstName, lastName, fields: values, source: 'import' });
        out.created += 1;
      }
    } catch {
      out.failed += 1;
    }
  };
  // Four at a time: quick, without flooding the server.
  let i = 0;
  const lanes = Array.from({ length: 4 }, async () => {
    while (i < rows.length) {
      const row = rows[i++];
      await work(row);
      done += 1;
      if (done % 5 === 0 || done === rows.length) onProgress(done);
    }
  });
  await Promise.all(lanes);
  return out;
};
