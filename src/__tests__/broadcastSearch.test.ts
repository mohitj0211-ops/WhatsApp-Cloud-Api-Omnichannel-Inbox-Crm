import { matchesBroadcast } from '@/components/inbox/broadcastSearch';

const words = (q: string) => q.toLowerCase().split(/\s+/).filter(Boolean);
const thread = [
  { name: 'Diwali offer', template: 'festive_sale_reminder', audience: 'Hot leads' },
  { name: 'Diwali offer follow-up', template: 'last_day_nudge', audience: 'Hot leads' },
];

describe('searching the inbox Broadcasts view', () => {
  it('finds a broadcast by its name, in any letter case', () => {
    expect(matchesBroadcast(thread, words('diwali'))).toBe(true);
    expect(matchesBroadcast(thread, words('DIWALI Offer'))).toBe(true);
  });
  it('finds it by the message template, typed with spaces or underscores', () => {
    expect(matchesBroadcast(thread, words('festive sale'))).toBe(true);
    expect(matchesBroadcast(thread, words('festive_sale'))).toBe(true);
  });
  it('finds it by who it went to, and by a follow-up in the same thread', () => {
    expect(matchesBroadcast(thread, words('hot leads'))).toBe(true);
    expect(matchesBroadcast(thread, words('last day'))).toBe(true);
  });
  it('leaves out a broadcast with none of the words', () => {
    expect(matchesBroadcast(thread, words('zzzz'))).toBe(false);
    expect(matchesBroadcast(thread, words('diwali zzzz'))).toBe(false);
  });
});
