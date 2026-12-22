/** A scripted, network-free `LiveConnector` for the agent-loop suites: one event array per model call. */
import type { TestContext } from 'node:test';
import { LiveProviderError, type LiveConnector, type LiveModelRequest, type LiveStreamEvent } from '../src/connector.js';
import type { JsonValue, LiveUsage } from '../src/types.js';

/**
 * One scripted model call. A bare array streams those events. The object form streams `events`,
 * then throws `fail` when set, or, with `waitForAbort`, waits for the signal and throws `aborted`.
 */
export type FakeRound =
  | LiveStreamEvent[]
  | { events?: LiveStreamEvent[]; fail?: Error; waitForAbort?: boolean; onEvent?: (index: number) => void };

/** The fake connector plus what it observed: a deep copy of every request and the call count. */
export interface FakeConnector extends LiveConnector {
  readonly requests: LiveModelRequest[];
  readonly calls: number;
}

/** Answer call `n` with `rounds[n]`; a call past the script throws a plain error. */
export function fakeConnector(rounds: FakeRound[], provider = 'fake'): FakeConnector {
  const requests: LiveModelRequest[] = [];
  let calls = 0;
  return {
    provider,
    requests,
    get calls() {
      return calls;
    },
    async *stream(req: LiveModelRequest, signal: AbortSignal): AsyncIterable<LiveStreamEvent> {
      requests.push(structuredClone(req));
      const round = rounds[calls];
      calls += 1;
      if (!round) throw new Error('no scripted round');
      const script = Array.isArray(round) ? { events: round } : round;
      let index = 0;
      for (const event of script.events ?? []) {
        if (signal.aborted) throw new LiveProviderError('aborted');
        yield event;
        script.onEvent?.(index);
        index += 1;
      }
      if (script.fail) throw script.fail;
      if (script.waitForAbort) {
        await new Promise<void>(resolve => {
          if (signal.aborted) resolve();
          else signal.addEventListener('abort', () => resolve(), { once: true });
        });
        throw new LiveProviderError('aborted');
      }
    },
  };
}

const ONE: Partial<LiveUsage> = { input: 10, output: 5 };

/** A complete text-only call. */
export function textRound(text: string, usage: Partial<LiveUsage> = ONE): LiveStreamEvent[] {
  return [{ type: 'text-delta', text }, { type: 'usage', usage }, { type: 'stop', reason: 'end' }];
}

/** A complete call that asks for the given tool calls. */
export function toolRound(calls: { id: string; name: string; input: JsonValue | string }[], usage: Partial<LiveUsage> = ONE): LiveStreamEvent[] {
  return [...calls.map(call => ({ type: 'tool-call' as const, ...call })), { type: 'usage', usage }, { type: 'stop', reason: 'tool-use' }];
}

/** Resolve after `ms` real milliseconds. */
export function sleep(ms: number): Promise<void> {
  return new Promise(resolve => setTimeout(resolve, ms));
}

/** A call that never gets an answer, as over a lost connection. */
export function unanswered(): Promise<never> {
  return new Promise(() => undefined);
}

/** Let everything run that waits for no timer. */
export function settled(): Promise<void> {
  return new Promise(resolve => setImmediate(resolve));
}

/** Move the mocked clock of `t` on by `ms`, letting everything run that can before and after. */
export async function advance(t: TestContext, ms: number): Promise<void> {
  await settled();
  t.mock.timers.tick(ms);
  await settled();
}

/** What `work` has resolved with once the mocked clock of `t` moved on by `ms`; undefined while it still waits. */
export async function afterMs<T>(t: TestContext, ms: number, work: Promise<T>): Promise<T | undefined> {
  let result: T | undefined;
  void work.then(value => { result = value; });
  await advance(t, ms);
  return result;
}
