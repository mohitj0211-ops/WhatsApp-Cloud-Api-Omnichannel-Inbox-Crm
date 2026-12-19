import { previewExtra } from '@/lib/dateVars';
import { fillVars, plainVars } from '@/lib/botFlow';

const NOW = Date.UTC(2026, 11, 19, 6, 30); // 19 Dec 2026, 12:00 IST
const none = () => '';

describe('date maths and defaults in {{fields}} (previews)', () => {
  it('works out dates in India time', () => {
    expect(previewExtra('today', '+', '3', undefined, undefined, none, NOW)).toBe('2026-12-22');
    expect(previewExtra('today', '+', '13', undefined, 'DD MMM YYYY', none, NOW)).toBe('01 Jan 2027');
    expect(previewExtra('now', '+', '2', 'h', 'hh:mm A', none, NOW)).toBe('02:00 PM');
    expect(previewExtra('today', undefined, undefined, undefined, 'dddd', none, NOW)).toBe('Saturday');
    expect(previewExtra('today', undefined, undefined, undefined, undefined, none, NOW)).toBeNull();
  });
  it('shows the default when the field is empty', () => {
    expect(previewExtra('name', undefined, undefined, undefined, 'there', none, NOW)).toBe('there');
    expect(previewExtra('name', undefined, undefined, undefined, 'there', () => 'Asha', NOW)).toBeNull();
  });
  it('fillVars and plainVars understand the new forms', () => {
    expect(fillVars('Hi {{name|there}}', {})).toBe('Hi there');
    expect(fillVars('Hi {{name|there}}', { _name: 'Asha' })).toBe('Hi Asha');
    expect(plainVars('See you {{appointment_date-1|DD MMM}}')).toBe('See you [Appointment date]');
  });
});

describe('dates as customers type them', () => {
  it('reads Indian date styles in India time', () => {
    const { readDate } = jest.requireActual('@/lib/dateVars') as typeof import('@/lib/dateVars');
    const N = Date.UTC(2026, 11, 19, 6, 30);
    expect(readDate('24/12', N)).toBe('2026-12-24');
    expect(readDate('kal', N)).toBe('2026-12-20');
    expect(readDate('25 Dec', N)).toBe('2026-12-25');
    expect(readDate('31/02', N)).toBeNull();
  });
});

describe('publish checks for the new options', () => {
  it('asks for two teammates and for the words of an added language', () => {
    const { checkFlow } = jest.requireActual('@/lib/botFlow') as typeof import('@/lib/botFlow');
    const flow = { start: 'a', triggers: [{ id: 't', kind: 'keyword', match: 'is', words: ['hi'], next: 'a' }], steps: {
      a: { id: 'a', type: 'message', name: 'Hello', items: [{ id: 'i', kind: 'text', text: 'Hi', langs: { hi: { text: '' } } }], next: 'b' },
      b: { id: 'b', type: 'action', name: 'Assign', items: [{ id: 'x', kind: 'assign', member: '', rotate: true, members: [{ member: 'u', memberEmail: 'a@x' }] }], next: null },
    } } as never;
    const issues = checkFlow(flow, { keywords: [], fallback: false } as never).map((x: { text: string }) => x.text).join(' | ');
    expect(issues).toMatch(/two or more teammates/);
    expect(issues).toMatch(/Hindi message/);
  });
});
