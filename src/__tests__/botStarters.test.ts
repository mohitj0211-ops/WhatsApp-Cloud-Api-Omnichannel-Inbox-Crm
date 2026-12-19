import { STARTERS, checkFlow, withTriggers } from '@/lib/botFlow';

// Every template in the "New bot" gallery must be publishable as it is (only "fill in" warnings allowed),
// and no question may expect a different kind of answer than its wording asks for.
describe('bot template gallery', () => {
  for (const s of STARTERS.filter((x) => x.key !== 'blank')) {
    it(`${s.name} is ready to publish`, () => {
      const { flow, triggers } = s.build();
      const issues = checkFlow(withTriggers(flow, triggers), triggers);
      expect(issues.filter((i) => i.level === 'error').map((i) => i.text)).toEqual([]);
      expect(issues.filter((i) => i.fix).map((i) => i.text)).toEqual([]);
    });
  }
});
