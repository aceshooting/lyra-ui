import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseSse, SseLimitError } from './sse.js';
import type { SseEvent } from './sse.js';

const encoder = new TextEncoder();

function streamOf(chunks: Array<string | Uint8Array>, onCancel?: () => void): ReadableStream<Uint8Array> {
  let index = 0;
  return new ReadableStream<Uint8Array>({
    pull(controller) {
      const chunk = chunks[index++];
      if (chunk === undefined) controller.close();
      else controller.enqueue(typeof chunk === 'string' ? encoder.encode(chunk) : chunk);
    },
    cancel() {
      onCancel?.();
    },
  });
}

async function collect(iterable: AsyncIterable<SseEvent>): Promise<SseEvent[]> {
  const events: SseEvent[] = [];
  for await (const event of iterable) events.push(event);
  return events;
}

test('an event split across three chunks, including inside a multibyte character, yields one event', async () => {
  const bytes = encoder.encode('event: note\ndata: h\u00e9llo \u20ac\n\n');
  const cutInsideEuro = bytes.length - 4;
  const events = await collect(parseSse(streamOf([bytes.slice(0, 7), bytes.slice(7, cutInsideEuro), bytes.slice(cutInsideEuro)])));
  assert.deepEqual(events, [{ event: 'note', data: 'h\u00e9llo \u20ac' }]);
});

test('CRLF, CR and LF line endings are all accepted, even when CRLF is split across chunks', async () => {
  const events = await collect(parseSse(streamOf(['data: a\r\n\r\ndata: b\r\r', 'data: c\r', '\ndata: d\n\n'])));
  assert.deepEqual(events, [
    { event: 'message', data: 'a' },
    { event: 'message', data: 'b' },
    { event: 'message', data: 'c\nd' },
  ]);
});

test('comment lines are ignored and multi-line data is joined with newlines', async () => {
  const events = await collect(parseSse(streamOf([': keep-alive\ndata: one\n: note\ndata: two\ndata:\nid: 7\n\n'])));
  assert.deepEqual(events, [{ event: 'message', data: 'one\ntwo\n', id: '7' }]);
});

test('a single leading space after the colon is stripped and a missing colon means an empty value', async () => {
  const events = await collect(parseSse(streamOf(['data:  two spaces\n\ndata\n\n'])));
  assert.deepEqual(events, [
    { event: 'message', data: ' two spaces' },
    { event: 'message', data: '' },
  ]);
});

test('an event with no data lines is dispatched only when it has fields worth keeping', async () => {
  assert.deepEqual(await collect(parseSse(streamOf([': only a comment\n\n\n\n']))), []);
});

test('a trailing event without the final blank line is emitted at end of stream', async () => {
  const events = await collect(parseSse(streamOf(['data: first\n\ndata: last'])));
  assert.deepEqual(events, [
    { event: 'message', data: 'first' },
    { event: 'message', data: 'last' },
  ]);
});

test('an event larger than maxEventBytes throws SseLimitError', async () => {
  const big = `data: ${'x'.repeat(200)}\n\n`;
  await assert.rejects(collect(parseSse(streamOf([big]), { maxEventBytes: 64 })), SseLimitError);
});

test('a never-ending line without a newline is bounded too', async () => {
  const chunks = Array.from({ length: 20 }, () => 'x'.repeat(10));
  await assert.rejects(collect(parseSse(streamOf(chunks), { maxEventBytes: 64 })), SseLimitError);
});

test('events under the limit still pass when the limit is small', async () => {
  const events = await collect(parseSse(streamOf(['data: ok\n\ndata: ok\n\n']), { maxEventBytes: 32 }));
  assert.equal(events.length, 2);
});

test('an aborted signal ends iteration and cancels the reader', async () => {
  let cancelled = false;
  const controller = new AbortController();
  const body = new ReadableStream<Uint8Array>({
    pull(c) {
      c.enqueue(encoder.encode('data: tick\n\n'));
    },
    cancel() {
      cancelled = true;
    },
  });
  const seen: SseEvent[] = [];
  for await (const event of parseSse(body, { signal: controller.signal })) {
    seen.push(event);
    controller.abort();
  }
  assert.equal(seen.length, 1);
  assert.equal(cancelled, true);
});

test('an already aborted signal yields nothing and cancels the stream', async () => {
  let cancelled = false;
  const controller = new AbortController();
  controller.abort();
  const events = await collect(parseSse(streamOf(['data: x\n\n'], () => { cancelled = true; }), { signal: controller.signal }));
  assert.deepEqual(events, []);
  assert.equal(cancelled, true);
});

test('breaking out of the loop cancels the reader', async () => {
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({
    pull(c) {
      c.enqueue(encoder.encode('data: a\n\ndata: b\n\n'));
    },
    cancel() {
      cancelled = true;
    },
  });
  for await (const _event of parseSse(body)) break;
  assert.equal(cancelled, true);
});

test('multibyte UTF-8 unterminated and comment lines are measured in bytes, not UTF-16 code units', async () => {
  // 30 '€' chars = 30 UTF-16 units (< 64) but 90 UTF-8 bytes (> 64).
  const euros = '€'.repeat(30);
  await assert.rejects(collect(parseSse(streamOf([euros]), { maxEventBytes: 64 })), SseLimitError);
  await assert.rejects(collect(parseSse(streamOf([`: ${euros}\n\n`]), { maxEventBytes: 64 })), SseLimitError);
});
