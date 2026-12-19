/** "Test my bot" without any screen: start a test of a draft, wait for it, and say the result in one line. */
import { getSelfTest, startSelfTest, type Flow, type SelfTestResult, type SelfTestView } from '@/services/bots';

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export const keyOf = (flow: Flow) => JSON.stringify(flow.steps ?? {}) + JSON.stringify(flow.triggers ?? []) + String(flow.start ?? '');

/** One line for a chat or a toast: "12 of 13 customer journeys worked" (+ how many got stuck). */
export function selfTestLine(r: SelfTestResult): string {
  return r.stuck ? `${r.summary}. ${r.stuck} got stuck: customers would get no reply.` : `${r.summary}.`;
}

/** Starts a test of this draft and waits for the result (about a few seconds; longer with AI customers). */
export async function runSelfTestOnce(channelId: string, botId: string, draft?: Flow, opts: { ai?: boolean; onProgress?: (v: SelfTestView) => void } = {}): Promise<SelfTestResult> {
  let v = await startSelfTest(channelId, botId, draft, opts.ai ?? true);
  opts.onProgress?.(v);
  for (let i = 0; v.running && i < 120; i++) {
    await sleep(i < 4 ? 700 : 1500);
    v = await getSelfTest(channelId, botId);
    opts.onProgress?.(v);
  }
  if (v.error) throw new Error(v.error);
  if (!v.result) throw new Error('The test took too long. Please try again.');
  return v.result;
}

