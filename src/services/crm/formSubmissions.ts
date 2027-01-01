/**
 * Push a WhatsApp form submission into the contact's CRM record, on demand (one click from the
 * Form CRM viewer or the inbox). This writes to OUR OWN durable store (wacrm, on the engine) — not
 * CpaaS — so it's never blocked by the CpaaS "Super Field" plan gate. Field definitions are created
 * from the answer labels automatically, and the engine's background flush still mirrors the contact
 * into CpaaS when a live session is available.
 */
import { saveContactFields, type FormSubmission } from '@/services/forms';
import { whatsAppConfig } from '@/stores/whatsapp';

const looksLikeName = (label: string) => /\bname\b/i.test(label) && !/company|business|user ?name|nickname/i.test(label);
const isEmail = (label: string, value: string) => /e-?mail/i.test(label) || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value);

export type AddToCrmResult = { contactCreated: boolean; fieldsSet: number; fieldsCreated: number; contactName: string };

export async function addSubmissionToContactCrm(s: FormSubmission): Promise<AddToCrmResult> {
  const channelId = whatsAppConfig().channelId;
  if (!channelId) throw new Error('Connect a WhatsApp number first.');
  const digits = String(s.from || '').replace(/\D/g, '');
  if (!digits) throw new Error('This submission has no contact number.');

  const entries = Object.entries(s.answers || {}).filter(([, v]) => v != null && String(v).trim() !== '');
  if (!entries.length) return { contactCreated: false, fieldsSet: 0, fieldsCreated: 0, contactName: '' };
  const answers = entries.map(([label, value]) => ({ label, value: String(value) }));

  // Seed the contact's name / email from the answers so the record is readable.
  const nameVal = String(entries.find(([k]) => looksLikeName(k))?.[1] || '').trim();
  const [firstName, ...rest] = nameVal.split(/\s+/).filter(Boolean);
  const emailVal = String(entries.find(([k, v]) => isEmail(k, String(v)))?.[1] || '').trim();

  const r = await saveContactFields(channelId, digits, {
    answers,
    firstName: firstName || undefined,
    lastName: rest.join(' ') || undefined,
    email: emailVal || undefined,
    source: s.formId ? `form:${s.formId}` : 'form',
  });

  return {
    contactCreated: false,
    fieldsSet: r.fieldsSet ?? answers.length,
    fieldsCreated: 0,
    contactName: nameVal || `+${digits}`,
  };
}
