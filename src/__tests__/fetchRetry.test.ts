import { fetchGetWithRetry } from '@/services/fetchRetry';

describe('fetchGetWithRetry (server restarting for an update)', () => {
  const realFetch = global.fetch;
  afterEach(() => { global.fetch = realFetch; });

  it('retries a 502 and returns the answer once the server is back', async () => {
    const seq = [502, 503, 200];
    const f = jest.fn(async () => new Response('{}', { status: seq.shift() ?? 200 }));
    global.fetch = f as unknown as typeof fetch;
    const res = await fetchGetWithRetry('https://x/y', {}, { waitMs: 1 });
    expect(res.status).toBe(200);
    expect(f).toHaveBeenCalledTimes(3);
  });

  it('retries a dropped connection, then gives up after the total time', async () => {
    const f = jest.fn(async () => { throw new TypeError('Failed to fetch'); });
    global.fetch = f as unknown as typeof fetch;
    await expect(fetchGetWithRetry('https://x/y', {}, { waitMs: 5, totalMs: 40 })).rejects.toThrow('Failed to fetch');
    expect(f.mock.calls.length).toBeGreaterThan(1);
  });

  it('does not retry an ordinary answer (404)', async () => {
    const f = jest.fn(async () => new Response('{}', { status: 404 }));
    global.fetch = f as unknown as typeof fetch;
    expect((await fetchGetWithRetry('https://x/y', {}, { waitMs: 1 })).status).toBe(404);
    expect(f).toHaveBeenCalledTimes(1);
  });
});
