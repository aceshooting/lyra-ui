/** Network-free fetch doubles and stream helpers shared by the connector suites. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LiveProviderError, type LiveModelRequest, type LiveStreamEvent } from '../src/connector.js';
import type { JsonValue } from '../src/types.js';

const encoder = new TextEncoder();

/** A hand-written SSE transcript from test/fixtures/sse. */
export function fixture(name: string): string {
  return readFileSync(new URL(`../../test/fixtures/sse/${name}.txt`, import.meta.url), 'utf8');
}

/** Serve `body` in 37-byte chunks so events split across reads. */
export function sseResponse(body: string, status = 200): Response {
  const bytes = encoder.encode(body);
  let offset = 0;
  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (offset >= bytes.length) controller.close();
      else {
        controller.enqueue(bytes.slice(offset, offset + 37));
        offset += 37;
      }
    },
  });
  return new Response(stream, { status, headers: { 'content-type': 'text/event-stream' } });
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}

export interface Captured {
  url: string;
  init: RequestInit;
}

/** A `fetch` that records each call and answers with `respond(callIndex)`. */
export function fakeFetch(respond: (call: number) => Response | Promise<Response>, captured: Captured[] = []): typeof fetch {
  return (async (url: string | URL | Request, init?: RequestInit) => {
    captured.push({ url: String(url), init: init ?? {} });
    return respond(captured.length - 1);
  }) as typeof fetch;
}

export function request(extra: Partial<LiveModelRequest> = {}): LiveModelRequest {
  return { model: 'model-a', system: 'You build dashboards.', messages: [{ role: 'user', parts: [{ type: 'text', text: 'Hi' }] }], tools: [], maxTokens: 1000, ...extra };
}

export async function collect(iterable: AsyncIterable<LiveStreamEvent>): Promise<LiveStreamEvent[]> {
  const events: LiveStreamEvent[] = [];
  for await (const event of iterable) events.push(event);
  return events;
}

/** Run `run` and return the `LiveProviderError` it must reject with. */
export async function failure(run: () => Promise<unknown>): Promise<LiveProviderError> {
  try {
    await run();
  } catch (error) {
    assert.ok(error instanceof LiveProviderError, 'expected a LiveProviderError');
    return error;
  }
  assert.fail('expected a failure');
}

export function sentBody(captured: Captured[], call = 0): Record<string, JsonValue> {
  return JSON.parse(String(captured[call]?.init.body)) as Record<string, JsonValue>;
}

/** Lower-cased, sorted header names of one captured call. */
export function headerNames(captured: Captured[], call = 0): string[] {
  return Object.keys((captured[call]?.init.headers ?? {}) as Record<string, string>).map(name => name.toLowerCase()).sort();
}

export function header(captured: Captured[], name: string, call = 0): string | undefined {
  return ((captured[call]?.init.headers ?? {}) as Record<string, string>)[name];
}
