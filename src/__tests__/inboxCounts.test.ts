import { countInSentence, countState, countText } from '@/components/inbox/counts';

describe('inbox counts are never shown as final while only part of the chats is loaded', () => {
  it('shows a loading mark until the server has answered (saved chats are not counted)', () => {
    const s = countState({ fresh: false, loaded: true, nextPage: null, state: 'connecting' });
    expect(countText(199, s)).toBe('…');
    expect(countText(0, s, 99)).toBe('…');
  });

  it('shows "at least" while older chats are not loaded yet', () => {
    const s = countState({ fresh: true, loaded: true, nextPage: 1700000000, state: 'connected' });
    expect(countText(29, s)).toBe('29+');
    expect(countText(629, s, 99)).toBe('99+');
    expect(countText(0, s)).toBe('0');
    expect(countInSentence('24 chats need a reply', 24, s)).toBe('24+ chats need a reply');
  });

  it('shows the plain number once every chat is loaded', () => {
    const s = countState({ fresh: true, loaded: true, nextPage: null, state: 'connected' });
    expect(countText(29, s)).toBe('29');
    expect(countText(1234, s)).toBe('1,234');
    expect(countText(120, s, 99)).toBe('99+');
    expect(countInSentence('24 chats need a reply', 24, s)).toBe('24 chats need a reply');
  });

  it('counts the saved chats when there is no connection at all', () => {
    const s = countState({ fresh: false, loaded: true, nextPage: null, state: 'error' });
    expect(countText(12, s)).toBe('12+');
  });
});
