jest.mock('react-native', () => ({ Platform: { OS: 'web' } }));

import { isChunkError } from '@/services/staleBundle';

describe('isChunkError (old page after a new website version)', () => {
  it('spots missing code files', () => {
    expect(isChunkError(Object.assign(new Error('Loading module /_expo/static/js/web/bots-abc.js failed.'), { name: 'AsyncRequireError' }))).toBe(true);
    expect(isChunkError(new Error('Loading chunk 12 failed.'))).toBe(true);
    expect(isChunkError(new TypeError('Failed to fetch dynamically imported module: https://x/_expo/a.js'))).toBe(true);
    expect(isChunkError('ChunkLoadError: Loading chunk 3 failed')).toBe(true);
  });
  it('leaves ordinary errors alone', () => {
    expect(isChunkError(new Error('Cannot read properties of undefined'))).toBe(false);
    expect(isChunkError(null)).toBe(false);
  });
});
