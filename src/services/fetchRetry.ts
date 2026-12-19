/**
 * Reads (GET) from the bots / AI agents server, with quick retries.
 * While the server restarts for an update (a few seconds), a request can hang until the host gives up
 * (about 15 s, then "502"). That showed as a 15-second spinner when opening a bot. Here each try has a
 * short time limit and a hiccup (no answer, 502/503/504) is retried after a moment, so the screen
 * appears as soon as the server is back. Only reads are retried: they are safe to repeat.
 */
const RETRY_STATUS = new Set([502, 503, 504]);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function fetchGetWithRetry(url: string, init: RequestInit, { perTryMs = 7000, totalMs = 30000, waitMs = 1200 } = {}): Promise<Response> {
  const started = Date.now();
  for (let attempt = 1; ; attempt++) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), perTryMs);
    const outer = init.signal;
    const onOuter = () => ctl.abort();
    outer?.addEventListener?.('abort', onOuter);
    try {
      const res = await fetch(url, { ...init, signal: ctl.signal });
      if (!RETRY_STATUS.has(res.status) || Date.now() - started + waitMs > totalMs) return res;
    } catch (e) {
      if (outer?.aborted || Date.now() - started + waitMs > totalMs) throw e;
    } finally {
      clearTimeout(timer);
      outer?.removeEventListener?.('abort', onOuter);
    }
    await sleep(Math.min(waitMs * attempt, 3000));
  }
}
