import { actionSummary, normWaNumber, outputsOf, setOut, showWaNumber, waSendProblems } from '@/lib/botFlow';
import type { ActionItem, Step } from '@/services/bots';

describe('Send WhatsApp to another number', () => {
  it('reads numbers like the engine', () => {
    expect(normWaNumber('98765 43210')).toBe('919876543210');
    expect(normWaNumber('+91 98765-43210')).toBe('919876543210');
    expect(normWaNumber('12345')).toBe('');
    expect(showWaNumber('9876543210')).toBe('+91 98765 43210');
  });
  it('says what is missing in plain words', () => {
    const a = { id: 'a', kind: 'wa_send', toMode: 'number', to: '123' } as Extract<ActionItem, { kind: 'wa_send' }>;
    expect(waSendProblems(a).join(' ')).toMatch(/country code.*approved template/);
    expect(waSendProblems({ ...a, to: '9876543210', template: { id: 't', kind: 'template', name: 'lead_alert', language: 'en', params: [] } })).toEqual([]);
    expect(waSendProblems({ ...a, toMode: 'field', field: '', useText: true, text: 'hi' })).toEqual(['pick the saved field that holds the number.']);
    expect(actionSummary({ ...a, to: '9876543210', template: { id: 't', kind: 'template', name: 'lead_alert', language: 'en', params: [] } })).toBe('Send WhatsApp to +91 98765 43210: lead alert');
  });
});

describe('Calendly step', () => {
  it('has Booked and Not booked paths that can be connected', () => {
    const s = { id: 's', type: 'action', items: [{ id: 'c1', kind: 'calendly_link', eventType: 'u', waitHours: 24 }], next: null } as Step;
    const outs = outputsOf(s);
    expect(outs.map((o) => o.label)).toEqual(['Booked', 'Not booked in 1 day', 'If it failed']);
    const s2 = setOut(s, 'k:c1', 'm2') as Extract<Step, { type: 'action' }>;
    expect((s2.items[0] as { notBookedNext?: string }).notBookedNext).toBe('m2');
  });
});
