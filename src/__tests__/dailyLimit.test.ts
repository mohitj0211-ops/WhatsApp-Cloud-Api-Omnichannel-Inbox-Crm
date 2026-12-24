import { dailyLimitLabel } from '@/services/legacy';

describe('daily limit label', () => {
  it('shows the number in full', () => {
    expect(dailyLimitLabel({ tier: 'TIER_2K', limit: 2000 })).toBe('2,000');
    expect(dailyLimitLabel({ tier: 'TIER_100K', limit: 100000 })).toBe('1,00,000');
  });
  it('says Unlimited, and nothing when Meta gave no limit', () => {
    expect(dailyLimitLabel({ tier: 'TIER_UNLIMITED', limit: null })).toBe('Unlimited');
    expect(dailyLimitLabel({ tier: null, limit: null })).toBeUndefined();
    expect(dailyLimitLabel(null)).toBeUndefined();
  });
});
