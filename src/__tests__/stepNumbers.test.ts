import { stepNumbers } from '@/lib/botFlow';
import type { Flow } from '@/services/bots';

const msg = (id: string, next: string | null) => ({ id, type: 'message' as const, items: [{ id: `${id}i`, kind: 'text' as const, text: id }], next });

describe('stepNumbers', () => {
  it('numbers steps in run order from the trigger, then any unreachable last', () => {
    const flow: Flow = {
      start: null,
      triggers: [{ id: 't1', kind: 'keyword', words: ['hi'], next: 'a' } as never],
      steps: {
        a: msg('a', 'b') as never,
        b: msg('b', null) as never,
        orphan: msg('orphan', null) as never,
      },
    };
    const n = stepNumbers(flow);
    expect(n.a).toBe(1);
    expect(n.b).toBe(2);
    expect(n.orphan).toBe(3); // unreachable, numbered after the reachable ones
  });

  it('is empty for an empty flow', () => {
    expect(stepNumbers({ start: null, steps: {} })).toEqual({});
  });
});
