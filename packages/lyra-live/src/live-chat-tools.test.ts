import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runLiveTool } from './live-chat-tools.js';

/** A `/tools` route that never answers, as a fetch that only its signal ends. */
function silentServer() {
  const seen: { signal: AbortSignal | undefined } = { signal: undefined };
  let called = (): void => {};
  const asked = new Promise<void>(resolve => { called = resolve; });
  const fetchFn = ((_url: string | URL | Request, init?: RequestInit) => {
    seen.signal = init?.signal ?? undefined;
    called();
    return new Promise<Response>((_, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')), { once: true }));
  }) as typeof fetch;
  return { seen, asked, fetchFn };
}

test('a server tool that never answers ends with timeout and its request is aborted', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const { seen, asked, fetchFn } = silentServer();
  const run = runLiveTool('lookup', {}, { endpoint: '/api/live', fetch: fetchFn, tools: [], conversation: [], signal: new AbortController().signal });
  await asked;
  assert.equal(seen.signal?.aborted, false);
  // The server may run a tool for up to 60 seconds before it answers.
  t.mock.timers.tick(60_000);
  assert.equal(seen.signal?.aborted, false);
  t.mock.timers.tick(5000);
  assert.deepEqual(await run, { output: 'timeout', isError: true });
  assert.equal(seen.signal?.aborted, true);
});

test('a server tool ends with aborted when its conversation does', async () => {
  const { seen, asked, fetchFn } = silentServer();
  const controller = new AbortController();
  const run = runLiveTool('lookup', {}, { endpoint: '/api/live', fetch: fetchFn, tools: [], conversation: [], signal: controller.signal });
  await asked;
  controller.abort();
  assert.deepEqual(await run, { output: 'aborted', isError: true });
  assert.equal(seen.signal?.aborted, true);
});

test('postTool bounds response size, validates error codes and uses own-property output check', async () => {
  const oversized = (async () => new Response(' '.repeat(1_200_000), { status: 200, headers: { 'content-type': 'application/json' } })) as typeof fetch;
  assert.deepEqual(
    await runLiveTool('lookup', {}, { endpoint: '/api/live', fetch: oversized, tools: [], conversation: [], signal: new AbortController().signal }),
    { output: 'too-large', isError: true },
  );

  const invalidCode = (async () => Response.json({ error: 'x'.repeat(200) }, { status: 500 })) as typeof fetch;
  assert.deepEqual(
    await runLiveTool('lookup', {}, { endpoint: '/api/live', fetch: invalidCode, tools: [], conversation: [], signal: new AbortController().signal }),
    { output: 'failed', isError: true },
  );

  const timeout504 = (async () => Response.json({ error: 'timeout' }, { status: 504 })) as typeof fetch;
  assert.deepEqual(
    await runLiveTool('lookup', {}, { endpoint: '/api/live', fetch: timeout504, tools: [], conversation: [], signal: new AbortController().signal }),
    { output: 'timeout', isError: true },
  );
});
