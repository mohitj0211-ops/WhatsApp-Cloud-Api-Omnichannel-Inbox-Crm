jest.mock('@/services/bots', () => {
  const views = [
    { running: true, stage: 'paths', error: '', result: null },
    { running: false, stage: 'done', error: '', result: { at: 1, total: 3, worked: 2, stuck: 1, summary: '2 of 3 customer journeys worked', journeys: [] } },
  ];
  return { startSelfTest: jest.fn(async () => views[0]), getSelfTest: jest.fn(async () => views[1]) };
});

// eslint-disable-next-line import/first
import { runSelfTestOnce, selfTestLine } from '@/components/bots/SelfTestRun';
// eslint-disable-next-line import/first
import { startSelfTest } from '@/services/bots';

test('runs the draft test, waits for the result and says it plainly', async () => {
  const seen: boolean[] = [];
  const r = await runSelfTestOnce('c1', 'b1', { start: 'a', steps: {} } as never, { onProgress: (v) => seen.push(v.running) });
  expect(startSelfTest).toHaveBeenCalledWith('c1', 'b1', { start: 'a', steps: {} }, true);
  expect(seen).toEqual([true, false]);
  expect(selfTestLine(r)).toBe('2 of 3 customer journeys worked. 1 got stuck: customers would get no reply.');
  expect(selfTestLine({ ...r, stuck: 0, worked: 3, summary: '3 of 3 customer journeys worked' })).toBe('3 of 3 customer journeys worked.');
});
