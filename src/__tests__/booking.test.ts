import { newStep, outputsOf, setOut } from '@/lib/botFlow';
import { hoursWords } from '@/services/booking';
import type { Flow, Step } from '@/services/bots';

const flow: Flow = { start: null, steps: {} } as unknown as Flow;

describe('Book a slot step', () => {
  it('has Booked / No free times / Didn’t book paths that can be connected', () => {
    const s = newStep('booking', flow);
    expect(outputsOf(s).map((o) => o.label)).toEqual(['Booked', 'No free times', 'Didn’t book']);
    const c = setOut(setOut(s, 'noSlots', 'x1'), 'cancelled', 'x2');
    expect(c.type === 'booking' && [c.noSlots, c.cancelled]).toEqual(['x1', 'x2']);
  });
  it('a payment link step gets a “When paid” path', () => {
    const s = { id: 'a', type: 'action', items: [{ id: 'p1', kind: 'rzp_link', amount: '499' }], next: null } as unknown as Step;
    expect(outputsOf(s).some((o) => o.key === 'p:p1' && o.label === 'When paid')).toBe(true);
    const c = setOut(s, 'p:p1', 'thanks');
    expect(c.type === 'action' && c.items[0].kind === 'rzp_link' && c.items[0].paidNext).toBe('thanks');
  });
  it('shows hours in plain words', () => {
    expect(hoursWords('10:00-13:00, 14:30-19:00')).toBe('10 am – 1 pm, 2:30 pm – 7 pm');
    expect(hoursWords('closed')).toBe('Closed');
  });
});

import { friendlyTemplateName, hashLike, langWord, templateFits } from '@/services/booking';
describe('templates for reminders', () => {
  const t = (o: object) => ({ name: 'appt_reminder', language: 'en_US', status: 'approved', category: 'UTILITY', parameterFormat: 'POSITIONAL', components: [{ type: 'BODY', text: 'Hi {{1}}, see you {{2}}' }], ...o });
  it('keeps simple approved ones and drops the rest', () => {
    expect(templateFits(t({}))).toBe(true);
    expect(templateFits(t({ category: 'AUTHENTICATION' }))).toBe(false);
    expect(templateFits(t({ parameterFormat: 'NAMED' }))).toBe(false);
    expect(templateFits(t({ components: [{ type: 'HEADER', format: 'IMAGE' }, { type: 'BODY', text: 'Hi' }] }))).toBe(false);
    expect(templateFits(t({ components: [{ type: 'BODY', text: '{{1}}{{2}}{{3}}{{4}}{{5}}' }] }))).toBe(false);
    expect(templateFits(t({ name: 'a8f3c9d2e1b04f7a9c3d' }))).toBe(false);
  });
  it('friendly names and languages', () => {
    expect(friendlyTemplateName('appt_reminder_v2')).toBe('Appt reminder v2');
    expect(langWord('en_US')).toBe('English (US)');
    expect(langWord('hi')).toBe('Hindi');
    expect(hashLike('welcome_message')).toBe(false);
  });
});
