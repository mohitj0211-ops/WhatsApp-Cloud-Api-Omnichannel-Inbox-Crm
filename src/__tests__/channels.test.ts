import { billingSearchTerm, channelState, complianceUpdate, looksLikeEmail, newestCasts, restOfCharges, type Channel } from '@/services/crm/channels';

const channel = (over: Partial<Channel> & { registration?: 'pending' | 'completed'; category?: string }): Channel =>
  ({
    id: 'c1',
    active: true,
    basic_details: { name: 'Sales', color_code: '#25D366', channel_identity: '919812345678' },
    meta: { category: over.category ?? 'whatsapp' },
    cloud: { wa_biz_registration: over.registration ?? 'completed' },
    wallet: { balance: 0, currency: 'INR' },
    ...over,
  }) as unknown as Channel;

describe('channel state', () => {
  it('flags a WhatsApp number that still needs registering', () => {
    expect(channelState(channel({ registration: 'pending', active: false }))).toBe('setup');
    expect(channelState(channel({}))).toBe('live');
    expect(channelState(channel({ active: false }))).toBe('off');
    expect(channelState(channel({ category: 'sms', registration: 'pending' }))).toBe('live');
  });
});

describe('billing', () => {
  it('searches a number the way the page shows it', () => {
    expect(billingSearchTerm('+919767610197')).toBe('919767610197');
    expect(billingSearchTerm(' +91 97676 10197 ')).toBe('919767610197');
    expect(billingSearchTerm('97676')).toBe('97676');
    expect(billingSearchTerm('(022) 555-0100')).toBe('0225550100');
  });

  it('searches a category the way the page shows it, and leaves other words alone', () => {
    expect(billingSearchTerm('marketing lite')).toBe('marketing_lite');
    expect(billingSearchTerm('Marketing  Lite')).toBe('marketing_lite');
    expect(billingSearchTerm('Marketing')).toBe('Marketing');
    expect(billingSearchTerm('South Africa')).toBe('South Africa');
    expect(billingSearchTerm('order_update 2')).toBe('order_update 2');
    expect(billingSearchTerm('   ')).toBe('');
  });

  it('keeps the newest broadcasts when there are more than the limit', () => {
    const casts = Array.from({ length: 50 }, (_, i) => ({ id: `b${i}`, when: i, ids: [`b${i}`] }));
    const kept = newestCasts(casts);
    expect(kept).toHaveLength(40);
    expect(kept[0].id).toBe('b49');
    expect(kept.at(-1)?.id).toBe('b10');
    expect(newestCasts([{ id: 'x', when: 9, ids: [] }])).toEqual([]);
  });

  it('adds up everything that is not a listed broadcast', () => {
    expect(restOfCharges({ amount: 5092.9, conversations: 19167 }, [{ amount: 93.74, conversations: 741 }, { amount: 187.26, conversations: 1480 }])).toEqual({ amount: 4811.9, conversations: 16946 });
    expect(restOfCharges({ amount: 10, conversations: 5 }, [{ amount: 10.2, conversations: 6 }])).toEqual({ amount: 0, conversations: 0 });
  });
});

describe('legal and customer-care details', () => {
  const saved = { entity_name: 'Acme Pvt Ltd', entity_type: 'PRIVATE_COMPANY', customer_care_details: { email: 'care@acme.in', mobile_number: '919812345678' }, grievance_officer_details: { name: 'Asha' } };

  it('has nothing to save when nothing was typed', () => {
    expect(complianceUpdate(saved, saved).changed).toBe(false);
    expect(complianceUpdate({}, {}).changed).toBe(false);
    expect(complianceUpdate({}, { entity_name: '   ' })).toEqual({ update: {}, changed: false });
  });

  it('never wipes a saved value with an empty box', () => {
    const { update, changed } = complianceUpdate(saved, { entity_name: '', entity_type: 'PRIVATE_COMPANY', customer_care_details: { email: '', mobile_number: '' }, grievance_officer_details: {} });
    expect(changed).toBe(false);
    expect(update).toEqual(saved);
  });

  it('sends what was typed on top of what was saved, and nothing empty', () => {
    const { update, changed } = complianceUpdate(saved, { ...saved, customer_care_details: { email: ' help@acme.in ', mobile_number: '919812345678', landline_number: '' } });
    expect(changed).toBe(true);
    expect(update.customer_care_details).toEqual({ email: 'help@acme.in', mobile_number: '919812345678' });
    expect(update.grievance_officer_details).toEqual({ name: 'Asha' });
    expect(update).not.toHaveProperty('entity_type_custom');
  });

  it('sends the custom type only for "Other"', () => {
    expect(complianceUpdate({}, { entity_type: 'OTHER', entity_type_custom: 'Trust' }).update).toEqual({ entity_type: 'OTHER', entity_type_custom: 'Trust' });
    expect(complianceUpdate({}, { entity_type: 'PARTNERSHIP', entity_type_custom: 'Trust' }).update).toEqual({ entity_type: 'PARTNERSHIP' });
  });

  it('checks that an email looks like one', () => {
    expect(looksLikeEmail('care@acme.in')).toBe(true);
    expect(looksLikeEmail('care@acme')).toBe(false);
    expect(looksLikeEmail('care acme.in')).toBe(false);
  });
});
