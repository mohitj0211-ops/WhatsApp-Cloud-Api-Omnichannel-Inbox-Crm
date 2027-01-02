/**
 * WhatsApp Forms (Meta Flows). Clients build a simple multi-screen in-chat form in the
 * dashboard; the engine compiles it to Flow JSON 7.3 and creates + publishes it via Meta.
 * No JSON is ever shown to the user. Calls hit /legacy/channels/:id/forms on the engine.
 */
import { env } from '@/config/env';
import { activeClientId } from '@/services/crm/client';
import { fetchGetWithRetry } from '@/services/fetchRetry';
import { originHeaders } from '@/services/sso/client';
import { activeAccountId, tokenFor } from '@/stores/accounts';

export type FormFieldType =
  | 'text' | 'longtext' | 'email' | 'phone' | 'number' | 'password' | 'passcode'
  | 'dropdown' | 'radio' | 'checkbox' | 'date' | 'optin'
  | 'photo' | 'file' | 'video'
  | 'heading' | 'subheading' | 'paragraph' | 'caption' | 'image' | 'link';

export type FormOption = { title: string };
// A show-if rule compares an EARLIER field (by its stable `key`) against a value.
// op: is/isnot (equality), gt/lt (numbers), checked/unchecked (opt-in booleans).
// For a choice field (radio/dropdown) `value` is the chosen option's id (slug of its title).
export type ShowIfOp = 'is' | 'isnot' | 'gt' | 'lt' | 'checked' | 'unchecked';
export type ShowIfRule = { key: string; op: ShowIfOp; value?: string; valueType?: 'string' | 'number' };
export type ShowIf = { match?: 'all' | 'any'; rules: ShowIfRule[] };
export type FormField = {
  key?: string;
  type: FormFieldType;
  label: string;
  required?: boolean;
  helper?: string;
  options?: FormOption[];
  maxFiles?: number; // media only
  src?: string; // 'image' display field only: the image as a data URL (data:image/…;base64,…)
  url?: string; // 'link' field only: the URL the embedded link opens
  min?: number; // validation: min characters (text/password/passcode) or earliest date (epoch ms)
  max?: number; // validation: max characters (text/password/passcode) or latest date (epoch ms)
  showIf?: ShowIf; // conditional visibility: show this field only when the rule(s) match
  dynamicList?: string; // dropdown/radio, endpoint mode: serve options live from this managed list id
};

// A branch rule (endpoint mode): if the named field's value matches, jump to screen toIdx.
export type NavRule = { key: string; op: ShowIfOp; value?: string; valueType?: 'string' | 'number'; toIdx: number };
// goToIdx: the screen index this screen's Continue button jumps to (a LATER screen). Omit for the
// next screen. Screens skipped by a Go-To are dropped on compile, so every Go-To is a fixed jump.
// nav (endpoint mode only): input-dependent branch rules evaluated on submit; first match wins,
// else goToIdx/next.
export type FormScreen = { title?: string; continueLabel?: string; fields: FormField[]; goToIdx?: number; nav?: { rules: NavRule[] } };

// A managed option list (per channel) — the live source for a dynamic dropdown in endpoint mode.
export type FormList = { id: string; name: string; options: { id?: string; title: string }[] };

export type FormCategory =
  | 'LEAD_GENERATION' | 'APPOINTMENT_BOOKING' | 'CONTACT_US'
  | 'CUSTOMER_SUPPORT' | 'SURVEY' | 'SIGN_UP' | 'OTHER';

export type FormSpec = {
  name: string;
  category: FormCategory;
  intro?: string;
  submitLabel?: string;
  screens: FormScreen[];
  crmMap?: Record<string, string>; // field slug → CRM field name ("none" to skip, else the key)
  autoCrm?: boolean; // when on, the dashboard auto-saves this form's submissions into the contact CRM
  publish?: boolean;
  endpoint?: boolean; // dynamic (endpoint) mode: live dropdowns + input-dependent navigation
  // legacy single-screen fields (old saved specs) — read-only, normalised on load
  fields?: FormField[];
  title?: string;
};

export type FormSubmission = { id: string; formId: string | null; formName: string; from: string; answers: Record<string, string>; at: number };
export type SubmissionsResp = { formId?: string; all?: boolean; name?: string; fields?: { label: string; type: string }[]; total: number; submissions: FormSubmission[] };

export type FormSummary = { id: string; name: string; status: string; categories: string[]; updated?: string; submissions?: number; autoCrm?: boolean; active?: boolean };
export type FormDetail = {
  id: string; name: string; status: string; categories: string[];
  validationErrors: unknown[]; preview: string | null;
  active?: boolean;
  spec: (Partial<FormSpec> & { at?: number }) | null;
};

export const formsEnabled = () => !!env.legacyUrl;

// Mirror of the engine's slugKey — turns a label/title into the id the compiled Flow uses.
// A choice field's option id is slugKey(title); a showIf rule against a choice stores that id.
export const slugKey = (s: string, i = 0): string => {
  const k = String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);
  return k || `field_${i + 1}`;
};
// A short stable key assigned to a field the first time it's referenced by a show-if rule, so the
// reference survives reorder/relabel. Prefixed to avoid clashing with label-derived names.
export const newFieldKey = () => `fk_${Math.random().toString(36).slice(2, 8)}`;
// Fields that can control a show-if rule (their value is usable in a condition). Checkbox is a
// multi-select array — left out of Stage 2 to keep conditions robust.
const SHOWIF_SOURCE_TYPES: FormFieldType[] = ['radio', 'dropdown', 'optin', 'text', 'email', 'phone', 'number', 'longtext'];
export const canControlShowIf = (t: FormFieldType) => SHOWIF_SOURCE_TYPES.includes(t);

const MEDIA_TYPES: FormFieldType[] = ['photo', 'file', 'video'];
export const isMedia = (t: FormFieldType) => MEDIA_TYPES.includes(t);
const INPUT_NON_MEDIA: FormFieldType[] = ['text', 'longtext', 'email', 'phone', 'number', 'password', 'passcode', 'dropdown', 'radio', 'checkbox', 'date', 'optin'];
export const isInput = (t: FormFieldType) => INPUT_NON_MEDIA.includes(t) || isMedia(t);

const call = async <T>(path: string, body?: unknown): Promise<T> => {
  if (!env.legacyUrl) throw new Error('Forms are not available here.');
  const init: RequestInit = {
    method: body === undefined ? 'GET' : 'POST',
    headers: {
      authorization: `Bearer ${tokenFor(activeAccountId())}`,
      'x-client-id': activeClientId(),
      ...originHeaders(),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  };
  const res = await (body === undefined
    ? fetchGetWithRetry(`${env.legacyUrl}${path}`, init)
    : fetch(`${env.legacyUrl}${path}`, init));
  const data = (await res.json().catch(() => ({}))) as { error?: string; message?: string } & Record<string, unknown>;
  if (!res.ok) {
    const said = [data.message, data.error].find((x) => typeof x === 'string' && x.length > 1 && x.length < 300);
    throw new Error((said as string) || `Something went wrong (${res.status}). Please try again.`);
  }
  return data as T;
};

const base = (channelId: string) => `/legacy/channels/${channelId}/forms`;
export const formKeys = {
  list: (c: string | null) => ['forms', c] as const,
  one: (c: string | null, id: string) => ['forms', c, id] as const,
};

export const listForms = (c: string) => call<{ forms: FormSummary[] }>(base(c)).then((r) => r.forms);
export const listSubmissions = (c: string, fid: string) => call<SubmissionsResp>(`${base(c)}/${fid}/submissions`);
export const getForm = (c: string, id: string) => call<FormDetail>(`${base(c)}/${id}`);

// One contact's form submissions, grouped by form (newest first) — each form's answers stay in their own block
// in the contact details instead of flattening into loose CRM fields.
export type ContactFormField = { label: string; value: string };
export type ContactFormSubmission = { id: string; at: number; fields: ContactFormField[] };
export type ContactFormGroup = { formId: string | null; formName: string; count: number; lastAt: number; submissions: ContactFormSubmission[] };
export type ContactFormsResp = { phone: string; forms_filled: number; forms: ContactFormGroup[] };
export const contactForms = (c: string, phone: string) =>
  call<ContactFormsResp>(`/legacy/channels/${c}/contacts/${encodeURIComponent(String(phone).replace(/\D/g, ''))}/forms`);
export const contactFormsKey = (c: string | null, phone: string) => ['contact-forms', c, phone] as const;
export const createForm = (c: string, spec: FormSpec) =>
  call<{ id: string; status: string; validationErrors: unknown[]; validationMessages?: string[] }>(base(c), spec);
export const updateForm = (c: string, id: string, spec: FormSpec) =>
  call<{ ok: true; validationErrors: unknown[]; validationMessages?: string[] }>(`${base(c)}/${id}`, spec);
export const publishForm = (c: string, id: string) => call<{ ok: true }>(`${base(c)}/${id}/publish`, {});
export const deprecateForm = (c: string, id: string) => call<{ ok: true }>(`${base(c)}/${id}/deprecate`, {});
// Reversible active/inactive we manage (WhatsApp can't un-deprecate). Inactive forms stay published
// on WhatsApp but can't be sent/broadcast — flip back anytime.
export const setFormActive = (c: string, id: string, active: boolean) => call<{ ok: true; active: boolean }>(`${base(c)}/${id}/active`, { active });
export const removeForm = (c: string, id: string) => call<{ ok: true }>(`${base(c)}/${id}/remove`, {});
export const testForm = (c: string, id: string, to?: string) =>
  call<{ ok: true; id: string | null }>(`${base(c)}/${id}/test`, to ? { to } : {});
// Create a FLOW-button broadcast template for a form (sent outside the 24h window via a campaign).
export const createFormTemplate = (c: string, id: string, body: { bodyText: string; buttonText: string; category?: string }) =>
  call<{ id: string; status: string; name: string; category: string }>(`${base(c)}/${id}/template`, body);

// AI-assisted draft: describe the form → get a planned spec + a numbered step summary. The
// user reviews the steps and builds in the editor (plan first, build after approval).
export type AiPlan = { steps: string[]; spec: FormSpec };
export const aiPlanForm = (c: string, prompt: string) => call<AiPlan>(`${base(c)}/ai-plan`, { prompt });

// Our own CRM store (wacrm) — plan-independent custom fields + contact values. Writing a form
// submission here never hits the CpaaS "Super Field" plan gate.
export type OwnCrmSaveResult = { ok: true; id: string | null; fieldsSet: number };
export const saveContactFields = (
  c: string,
  phoneDigits: string,
  body: { answers: { label: string; value: string }[]; firstName?: string; lastName?: string; email?: string; source?: string },
) => call<OwnCrmSaveResult>(`/legacy/channels/${c}/wacrm/contacts/${phoneDigits}`, body);

// ---- Own-CRM contacts (wacrm) — the contacts-first Form CRM reads/writes these --------------
// A contact captured from any form submission (or added by hand). `fields` is a bag of
// { slug: { label, value } }. Stage & tags are stored as the reserved fields below so no engine
// change is needed; the UI renders them specially and hides them from the general field list.
export type CrmFieldVal = { label: string; value: string };
export type CrmContact = {
  id: string;
  phone: string;
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
  fields: Record<string, CrmFieldVal>;
  source?: string | null;
  createdAt?: string | null;
  updatedAt?: string | null;
};
export const CRM_STAGE_LABEL = 'Stage';
export const CRM_TAGS_LABEL = 'Tags';
export const CRM_STAGE_SLUG = 'stage';
const CRM_TAGS_SLUG = 'tags';
const CRM_TAGS_EMPTY = '\u2014'; // sentinel written when all tags are cleared (engine skips truly-empty values)
// Reserved field slugs the profile hides from the "details" list (shown as the stage pill / tag chips instead).
export const CRM_RESERVED_SLUGS = new Set([CRM_STAGE_SLUG, CRM_TAGS_SLUG]);

// The pipeline stages, in order. `key` is stored; `label`/`tone` drive the pill colour.
export type CrmStageTone = 'neutral' | 'primary' | 'accent' | 'warning' | 'success' | 'danger';
export const CRM_STAGES: { key: string; label: string; tone: CrmStageTone }[] = [
  { key: 'new', label: 'New', tone: 'primary' },
  { key: 'contacted', label: 'Contacted', tone: 'accent' },
  { key: 'qualified', label: 'Qualified', tone: 'warning' },
  { key: 'won', label: 'Won', tone: 'success' },
  { key: 'lost', label: 'Lost', tone: 'danger' },
];
export const stageOf = (c: CrmContact): { key: string; label: string; tone: CrmStageTone } => {
  const raw = (c.fields?.[CRM_STAGE_SLUG]?.value || '').trim().toLowerCase();
  return CRM_STAGES.find((s) => s.key === raw || s.label.toLowerCase() === raw) || { key: '', label: 'New', tone: 'primary' };
};
export const tagsOf = (c: CrmContact): string[] => {
  const raw = (c.fields?.[CRM_TAGS_SLUG]?.value || '').trim();
  if (!raw || raw === CRM_TAGS_EMPTY) return [];
  return raw.split(',').map((t) => t.trim()).filter((t) => t && t !== CRM_TAGS_EMPTY);
};
export const contactName = (c: CrmContact): string => {
  const n = [c.firstName, c.lastName].filter(Boolean).join(' ').trim();
  return n || (c.phone ? `+${c.phone}` : 'Unknown');
};

export const crmKeys = {
  contacts: (c: string | null) => ['wacrm', 'contacts', c] as const,
  contact: (c: string | null, phone: string) => ['wacrm', 'contact', c, phone] as const,
  fields: (c: string | null) => ['wacrm', 'fields', c] as const,
};
const wacrmBase = (c: string) => `/legacy/channels/${c}/wacrm`;
// The engine returns raw DB rows (snake_case); normalise to our camelCase CrmContact shape.
type RawContact = { id?: string; phone?: string; first_name?: string | null; last_name?: string | null; email?: string | null; fields?: Record<string, CrmFieldVal> | null; source?: string | null; created_at?: string | null; updated_at?: string | null } & Partial<CrmContact>;
const normContact = (r: RawContact): CrmContact => ({
  id: String(r.id ?? r.phone ?? ''),
  phone: String(r.phone ?? ''),
  firstName: r.firstName ?? r.first_name ?? null,
  lastName: r.lastName ?? r.last_name ?? null,
  email: r.email ?? null,
  fields: (r.fields as Record<string, CrmFieldVal>) || {},
  source: r.source ?? null,
  createdAt: r.createdAt ?? r.created_at ?? null,
  updatedAt: r.updatedAt ?? r.updated_at ?? null,
});
export const listCrmContacts = (c: string, search?: string) =>
  call<{ contacts: RawContact[] }>(`${wacrmBase(c)}/contacts${search ? `?search=${encodeURIComponent(search)}&limit=500` : '?limit=500'}`).then((r) => (r.contacts || []).map(normContact));
export const getCrmContact = (c: string, phone: string) =>
  call<{ contact: RawContact | null }>(`${wacrmBase(c)}/contacts/${phone}`).then((r) => (r.contact ? normContact(r.contact) : null));
export const listCrmFields = (c: string) =>
  call<{ fields: { slug: string; name: string; type: string }[] }>(`${wacrmBase(c)}/fields`).then((r) => r.fields || []);
// Persist stage / tags (and any field edits) for a contact. Uses the existing save path.
export const setContactStage = (c: string, phone: string, stageLabel: string) =>
  saveContactFields(c, phone, { answers: [{ label: CRM_STAGE_LABEL, value: stageLabel }], source: 'dashboard' });
export const setContactTags = (c: string, phone: string, tags: string[]) =>
  saveContactFields(c, phone, { answers: [{ label: CRM_TAGS_LABEL, value: tags.length ? tags.join(', ') : CRM_TAGS_EMPTY }], source: 'dashboard' });

// Managed option lists (the live source for dynamic dropdowns in endpoint mode).
const listsBase = (c: string) => `/legacy/channels/${c}/form-lists`;
export const listFormLists = (c: string) => call<{ lists: FormList[] }>(listsBase(c)).then((r) => r.lists);
export const saveFormList = (c: string, list: { id?: string; name: string; options: { title: string }[] }) =>
  call<FormList>(listsBase(c), list);
export const removeFormList = (c: string, id: string) => call<{ ok: true }>(`${listsBase(c)}/${id}/remove`, {});

// Hand-off from the AI planner to the builder (so we don't pass a whole spec in the URL).
// Backed by sessionStorage on web so it survives the navigation to /forms/new (an in-memory var
// alone was being lost, which left the builder blank). The in-memory var is the fallback on native.
// peek (read without clearing) + clear are separate so the builder can seed in an effect without a
// double-mount eating the spec before it's applied.
const PENDING_AI_KEY = 'wa_pending_ai_form_spec';
let pendingAiSpec: FormSpec | null = null;
const ss = (): Storage | null => { try { return typeof sessionStorage !== 'undefined' ? sessionStorage : null; } catch { return null; } };
export const setPendingAiSpec = (s: FormSpec | null) => {
  pendingAiSpec = s;
  const store = ss();
  try { if (store) { if (s) store.setItem(PENDING_AI_KEY, JSON.stringify(s)); else store.removeItem(PENDING_AI_KEY); } } catch { /* sessionStorage best-effort */ }
};
export const peekPendingAiSpec = (): FormSpec | null => {
  if (pendingAiSpec) return pendingAiSpec;
  const store = ss();
  try { const raw = store?.getItem(PENDING_AI_KEY); if (raw) { pendingAiSpec = JSON.parse(raw) as FormSpec; return pendingAiSpec; } } catch { /* ignore */ }
  return null;
};
export const clearPendingAiSpec = () => { pendingAiSpec = null; const store = ss(); try { store?.removeItem(PENDING_AI_KEY); } catch { /* ignore */ } };
// Back-compat: read-and-clear in one call (still used where a one-shot read is fine).
export const takePendingAiSpec = (): FormSpec | null => { const s = peekPendingAiSpec(); clearPendingAiSpec(); return s; };

// Field-type catalogue for the builder's "add field" palette.
export const FIELD_TYPES: { type: FormFieldType; label: string; hint: string; hasOptions?: boolean; media?: boolean }[] = [
  { type: 'text', label: 'Short text', hint: 'A single line — name, company…' },
  { type: 'longtext', label: 'Long text', hint: 'A paragraph — message, address…' },
  { type: 'email', label: 'Email', hint: 'Validates an email address' },
  { type: 'phone', label: 'Phone', hint: 'Phone number' },
  { type: 'number', label: 'Number', hint: 'Quantity, age, pincode…' },
  { type: 'password', label: 'Password', hint: 'Hidden text entry' },
  { type: 'passcode', label: 'Passcode / OTP', hint: 'Hidden numeric code' },
  { type: 'dropdown', label: 'Dropdown', hint: 'Pick one from a list', hasOptions: true },
  { type: 'radio', label: 'Single choice', hint: 'Pick one (shown as buttons)', hasOptions: true },
  { type: 'checkbox', label: 'Multiple choice', hint: 'Pick many', hasOptions: true },
  { type: 'date', label: 'Date', hint: 'A date picker' },
  { type: 'photo', label: 'Photo upload', hint: 'Customer uploads a photo', media: true },
  { type: 'file', label: 'File upload', hint: 'Customer uploads a document (PDF, etc.)', media: true },
  { type: 'video', label: 'Video upload', hint: 'Customer uploads a video', media: true },
  { type: 'optin', label: 'Consent / opt-in', hint: 'A tick-to-agree checkbox' },
  { type: 'heading', label: 'Heading', hint: 'A bold label, not a question' },
  { type: 'subheading', label: 'Subheading', hint: 'A smaller bold label' },
  { type: 'paragraph', label: 'Note', hint: 'Helper text, not a question' },
  { type: 'caption', label: 'Caption', hint: 'Small, light caption text' },
  { type: 'image', label: 'Show image', hint: 'Display an image to the customer (not an upload)' },
  { type: 'link', label: 'Link', hint: 'A tappable link to a web page' },
];

export const CATEGORY_LABELS: Record<FormCategory, string> = {
  LEAD_GENERATION: 'Lead / enquiry',
  APPOINTMENT_BOOKING: 'Appointment booking',
  CONTACT_US: 'Contact us',
  CUSTOMER_SUPPORT: 'Support',
  SURVEY: 'Survey / feedback',
  SIGN_UP: 'Sign up',
  OTHER: 'Other',
};

// Ready-made starting points the client can rename and tweak.
export const FORM_PRESETS: { id: string; label: string; emoji: string; spec: FormSpec }[] = [
  {
    id: 'lead', label: 'Lead / enquiry', emoji: '📝',
    spec: {
      name: 'Enquiry form', category: 'LEAD_GENERATION', intro: 'Tell us a little about you and we’ll get back quickly.', submitLabel: 'Submit',
      screens: [{ title: 'Enquiry', fields: [
        { type: 'text', label: 'Full name', required: true },
        { type: 'phone', label: 'Phone', required: true },
        { type: 'email', label: 'Email', required: false },
        { type: 'dropdown', label: 'Interested in', required: true, options: [{ title: 'Product' }, { title: 'Service' }, { title: 'Just exploring' }] },
        { type: 'longtext', label: 'Message', required: false },
      ] }],
    },
  },
  {
    id: 'booking', label: 'Appointment', emoji: '📅',
    spec: {
      name: 'Book appointment', category: 'APPOINTMENT_BOOKING', intro: 'Pick a date and we’ll confirm your appointment.', submitLabel: 'Request booking',
      screens: [
        { title: 'Your details', continueLabel: 'Next', fields: [
          { type: 'text', label: 'Full name', required: true },
          { type: 'phone', label: 'Phone', required: true },
        ] },
        { title: 'Appointment', fields: [
          { type: 'dropdown', label: 'Service', required: true, options: [{ title: 'Consultation' }, { title: 'Follow-up' }, { title: 'Other' }] },
          { type: 'date', label: 'Preferred date', required: true },
        ] },
      ],
    },
  },
  {
    id: 'feedback', label: 'Feedback', emoji: '⭐',
    spec: {
      name: 'Feedback', category: 'SURVEY', intro: 'We’d love to hear how we did.', submitLabel: 'Send feedback',
      screens: [{ title: 'Your feedback', fields: [
        { type: 'radio', label: 'How was it?', required: true, options: [{ title: 'Excellent' }, { title: 'Good' }, { title: 'Okay' }, { title: 'Poor' }] },
        { type: 'longtext', label: 'What can we improve?', required: false },
      ] }],
    },
  },
  {
    id: 'event', label: 'Event sign-up', emoji: '🎟️',
    spec: {
      name: 'Event registration', category: 'SIGN_UP', intro: 'Reserve your spot in a few taps.', submitLabel: 'Register',
      screens: [{ title: 'Register', fields: [
        { type: 'text', label: 'Full name', required: true },
        { type: 'phone', label: 'Phone', required: true },
        { type: 'email', label: 'Email', required: false },
        { type: 'number', label: 'How many seats?', required: true },
        { type: 'optin', label: 'Send me event updates on WhatsApp', required: false },
      ] }],
    },
  },
  {
    id: 'claim', label: 'Claim + photo', emoji: '📸',
    spec: {
      name: 'Claim / complaint', category: 'CUSTOMER_SUPPORT', intro: 'Raise a claim in two quick steps.', submitLabel: 'Submit claim',
      screens: [
        { title: 'Your details', continueLabel: 'Next', fields: [
          { type: 'text', label: 'Full name', required: true },
          { type: 'phone', label: 'Phone', required: true },
          { type: 'text', label: 'Order / invoice no.', required: false },
        ] },
        { title: 'Add proof', fields: [
          { type: 'paragraph', label: 'Add a clear photo so we can help faster.' },
          { type: 'photo', label: 'Photo of the issue', required: true, maxFiles: 3 },
          { type: 'longtext', label: 'Describe the problem', required: true },
        ] },
      ],
    },
  },
  {
    id: 'kyc', label: 'KYC + document', emoji: '🪪',
    spec: {
      name: 'KYC / documents', category: 'OTHER', intro: 'Share your details and a document to verify.', submitLabel: 'Submit',
      screens: [
        { title: 'Your details', continueLabel: 'Next', fields: [
          { type: 'text', label: 'Full name', required: true },
          { type: 'phone', label: 'Phone', required: true },
        ] },
        { title: 'Upload document', fields: [
          { type: 'file', label: 'ID / document (PDF)', required: true, maxFiles: 2 },
          { type: 'optin', label: 'I confirm the details are correct', required: true },
        ] },
      ],
    },
  },
];

// Mirror the engine's slugKey so CRM-mapping keys line up with the field names it generates.
export const fieldSlug = (s: string, i: number) => {
  const k = String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);
  return k || `field_${i + 1}`;
};
// The input fields of a spec with their generated slugs, in order (matches the engine).
export const specInputFields = (spec: FormSpec): { slug: string; label: string; type: FormFieldType }[] => {
  const used = new Set<string>();
  const uniq = (k: string) => { let x = k, n = 2; while (used.has(x)) x = `${k}_${n++}`; used.add(x); return x; };
  const out: { slug: string; label: string; type: FormFieldType }[] = [];
  spec.screens.forEach((s) => {
    let media = 0;
    s.fields.forEach((f, i) => {
      if (f.type === 'heading' || f.type === 'paragraph') return;
      if (isMedia(f.type)) { if (media >= 1) return; media++; }
      out.push({ slug: uniq(fieldSlug(f.key || f.label, i)), label: f.label || 'Field', type: f.type });
    });
  });
  return out;
};

export const blankSpec = (): FormSpec => ({
  name: '', category: 'LEAD_GENERATION', intro: '', submitLabel: 'Submit',
  screens: [{ title: '', fields: [{ type: 'text', label: 'Full name', required: true }] }],
});

// Smart mode = endpoint-based Flows (answer-based screen routing + live dropdown lists). These need
// Meta's encrypted Flow endpoint, which our CPaaS provider hasn't enabled yet (the publish health
// check fails). Until they do, we keep Smart mode OFF so every form publishes cleanly in standard
// mode. Flip this to true the moment the provider enables bring-your-own-key / pass-through.
export const SMART_MODE_ENABLED = false;

// Old saved specs stored a flat `fields` list; normalise any spec to the multi-screen shape.
// While Smart mode is disabled, this also coerces any endpoint-only pieces (endpoint flag, per-screen
// nav rules, dynamic-list dropdowns) into their publishable standard-mode equivalents, so a form that
// was built (or AI-drafted) with those still opens and publishes without the endpoint/health error.
export const normalizeSpec = (raw?: Partial<FormSpec> | null): FormSpec => {
  const smart = SMART_MODE_ENABLED;
  const fixFields = (fields: FormField[]): FormField[] => fields.map((f) => {
    if (smart) return f;
    const { dynamicList, ...rest } = f; // drop the live-list reference; use inline options instead
    const cf = rest as FormField;
    if ((cf.type === 'dropdown' || cf.type === 'radio' || cf.type === 'checkbox') && (!Array.isArray(cf.options) || !cf.options.length)) {
      cf.options = [{ title: 'Option 1' }, { title: 'Option 2' }];
    }
    return cf;
  });
  const screens: FormScreen[] = Array.isArray(raw?.screens) && raw!.screens!.length
    ? raw!.screens!.map((s) => ({
        title: s?.title ?? '', continueLabel: s?.continueLabel ?? '',
        fields: fixFields(Array.isArray(s?.fields) ? s!.fields : []),
        ...(Number.isInteger(s?.goToIdx) ? { goToIdx: s!.goToIdx } : {}),
        ...(smart && s?.nav && Array.isArray(s.nav.rules) ? { nav: s.nav } : {}), // nav rules are endpoint-only
      }))
    : [{ title: raw?.title ?? '', fields: fixFields(Array.isArray(raw?.fields) ? raw!.fields! : []) }];
  return {
    name: raw?.name ?? '',
    category: (raw?.category as FormCategory) ?? 'LEAD_GENERATION',
    intro: raw?.intro ?? '',
    submitLabel: raw?.submitLabel ?? 'Submit',
    screens: screens.length ? screens : [{ title: '', fields: [] }],
    crmMap: raw?.crmMap ?? {},
    autoCrm: !!raw?.autoCrm,
    ...(smart && raw?.endpoint ? { endpoint: true } : {}),
  };
};
