import assert from 'node:assert/strict';
import { test } from 'node:test';
import { encodeNdjson, readNdjson } from './ndjson.js';
import type { LiveWireEvent } from './types.js';

const encoder = new TextEncoder();

function streamOf(chunks: (string | Uint8Array)[]): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(typeof chunk === 'string' ? encoder.encode(chunk) : chunk);
      controller.close();
    },
  });
}

async function collect(body: ReadableStream<Uint8Array>, maxLineBytes?: number): Promise<unknown[]> {
  const out: unknown[] = [];
  for await (const value of readNdjson(body, maxLineBytes === undefined ? {} : { maxLineBytes })) out.push(value);
  return out;
}

test('encodeNdjson writes one JSON line per event', () => {
  const event: LiveWireEvent = { type: 'text', text: 'a\nb' };
  const line = new TextDecoder().decode(encodeNdjson(event));
  assert.equal(line, '{"type":"text","text":"a\\nb"}\n');
  assert.equal(line.split('\n').length, 2);
});

test('lines split across chunks, CRLF endings and a final unterminated line are read', async () => {
  const values = await collect(streamOf(['{"a":', '1}\r\n{"b"', ':2}\n', '{"c":3}']));
  assert.deepEqual(values, [{ a: 1 }, { b: 2 }, { c: 3 }]);
});

test('a multi-byte character split across chunks decodes intact', async () => {
  const bytes = encoder.encode('{"t":"é€"}\n');
  const values = await collect(streamOf([bytes.slice(0, 7), bytes.slice(7)]));
  assert.deepEqual(values, [{ t: 'é€' }]);
});

test('malformed and blank lines are skipped', async () => {
  const values = await collect(streamOf(['{"a":1}\n', 'not json\n', '\n', '   \n', '{"b":2}\n']));
  assert.deepEqual(values, [{ a: 1 }, { b: 2 }]);
});

test('a line over maxLineBytes is dropped whole and reading continues', async () => {
  const long = `{"x":"${'y'.repeat(200)}"}`;
  const values = await collect(streamOf(['{"a":1}\n', long.slice(0, 50), long.slice(50), '\n{"b":2}\n']), 64);
  assert.deepEqual(values, [{ a: 1 }, { b: 2 }]);
  const atLimit = `{"x":"${'y'.repeat(56)}"}`;
  assert.equal(encoder.encode(atLimit).length, 64);
  assert.deepEqual(await collect(streamOf([`${atLimit}\n`]), 64), [{ x: 'y'.repeat(56) }]);
});

test('an oversized unterminated final line is dropped', async () => {
  assert.deepEqual(await collect(streamOf(['{"a":1}\n', `{"x":"${'y'.repeat(100)}"}`]), 64), [{ a: 1 }]);
});

test('breaking out of the loop cancels the body', async () => {
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      controller.enqueue(encoder.encode('{"a":1}\n'));
    },
    cancel() {
      cancelled = true;
    },
  });
  for await (const value of readNdjson(body)) {
    assert.deepEqual(value, { a: 1 });
    break;
  }
  assert.equal(cancelled, true);
});

test('encoded events read back unchanged', async () => {
  const events: LiveWireEvent[] = [
    { type: 'start', conversationId: 'conversation-1', turnId: 'turn-0001' },
    { type: 'text', text: 'hi' },
    { type: 'error', code: 'provider-stream' },
  ];
  assert.deepEqual(await collect(streamOf(events.map(encodeNdjson))), events);
});

test('a line that only its last chunk makes too long is dropped', async () => {
  assert.deepEqual(await collect(streamOf(['{"a":1}\n', '"1234567"\n', '"1234567']), 8), [{ a: 1 }]);
});
