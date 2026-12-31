/**
 * Push a WhatsApp form submission into the contact's CRM record, on demand (one click from the
 * Form CRM viewer or the inbox). This runs with the signed-in agent's CRM session — the reliable
 * way to write the new CRM, versus the background engine which has no agent token. For each answer
 * it reuses a matching existing custom field (by name or slug) or creates a text field, then sets
 * the values on the contact (creating the contact by phone if it doesn't exist yet).
 */
import { createField, fieldSlug, listAllCustomFields } from '@/services/crm/fields';
import { createLead, findLeadByPhone, updateLead } from '@/services/crm/leads';
import type { FormSubmission } from '@/services/forms';

const norm = (s: string) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').trim();
const looksLikeName = (label: string) => /\bname\b/i.test(label) && !/company|business|user ?name|nickname/i.test(label);

export type AddToCrmResult = { contactCreated: boolean; fieldsSet: number; fieldsCreated: number; contactName: string };

export async function addSubmissionToContactCrm(s: FormSubmission): Promise<AddToCrmResult> {
  const answers = Object.entries(s.answers || {}).filter(([, v]) => v != null && String(v).trim() !== '');
  if (!answers.length) return { contactCreated: false, fieldsSet: 0, fieldsCreated: 0, contactName: '' };

  // 1. Find the contact by phone, or create it (seed the name from a "name" answer if there is one).
  let lead = await findLeadByPhone(s.from);
  let contactCreated = false;
  if (!lead) {
    const nameVal = String(answers.find(([k]) => looksLikeName(k))?.[1] || '').trim();
    const [firstName, ...rest] = nameVal.split(/\s+/);
    lead = await createLead({ phone: s.from, firstName: firstName || '', lastName: rest.join(' '), source: 'whatsapp_form' });
    contactCreated = true;
  }

  // 2. Map each answer to a CRM field — reuse an existing one by name/slug, else create a text field.
  const existing = (await listAllCustomFields()).filter((f): f is typeof f & { slug: string } => !!f.slug);
  const taken = new Set<string>(existing.map((f) => f.slug));
  const byKey = new Map<string, string>();
  for (const f of existing) { if (f.name) byKey.set(norm(f.name), f.slug); byKey.set(f.slug, f.slug); }

  const fields: Record<string, unknown> = {};
  let fieldsCreated = 0;
  for (const [label, value] of answers) {
    const key = norm(label);
    let slug = byKey.get(key);
    if (!slug) {
      const name = label.slice(0, 60) || 'Field';
      slug = fieldSlug(name, taken); // createField derives the same slug from (name, taken)
      await createField({ name, type: 'text', taken });
      taken.add(slug); byKey.set(key, slug); fieldsCreated += 1;
    }
    fields[slug] = String(value);
  }

  // 3. Write the values onto the contact.
  if (Object.keys(fields).length) await updateLead(lead, { fields });
  return { contactCreated, fieldsSet: Object.keys(fields).length, fieldsCreated, contactName: lead.name || s.from };
}
