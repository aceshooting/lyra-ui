import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parseSse, SseLimitError } from './sse.js';
import type { SseEvent } from './sse.js';
import { cutText, readBoundedBytes } from './utf8.js';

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
  // Unknown fields (such as retry) and field names without colons are ignored cleanly.
  assert.deepEqual(await collect(parseSse(streamOf(['retry: 1000\nignored\nid: 7\ndata: hi\n\n']))), [{ event: 'message', data: 'hi', id: '7' }]);
  // Two short lines whose cumulative bytes exceed maxEventBytes fail inside applyLine.
  await assert.rejects(collect(parseSse(streamOf([`data: ${'a'.repeat(40)}\ndata: ${'b'.repeat(40)}\n\n`]), { maxEventBytes: 64 })), SseLimitError);
});

test('a stop ends iteration at every point of the read, a broken stream rejects', async () => {
  const stopped = new AbortController();
  stopped.abort();
  assert.deepEqual(await collect(parseSse(streamOf(['data: a\n\n']), { signal: stopped.signal })), []);

  const between = new AbortController();
  const seen: string[] = [];
  for await (const event of parseSse(streamOf(['data: a\n\ndata: b\n\n']), { signal: between.signal })) { seen.push(event.data); between.abort(); }
  assert.deepEqual(seen, ['a']);

  for (const abort of [true, false]) {
    const during = new AbortController();
    const body = new ReadableStream<Uint8Array>({ pull(controller) { controller.error(new Error('reset')); if (abort) during.abort(); } }, { highWaterMark: 0 });
    const read = collect(parseSse(body, { signal: during.signal }));
    if (abort) assert.deepEqual(await read, []);
    else await assert.rejects(read, /reset/u);
  }
});

test('an event that arrives a few bytes at a time is read in linear time', { timeout: 10_000 }, async () => {
  const bytes = new TextEncoder().encode(`data: ${'x'.repeat(1_000_000)}\r\n\r\n`);
  let at = 0;
  const body = new ReadableStream<Uint8Array>({ pull(controller) { if (at < bytes.length) controller.enqueue(bytes.slice(at, at += 13)); else controller.close(); } });
  assert.equal((await collect(parseSse(body)))[0]!.data.length, 1_000_000);
});

test('comment floods (with or without blank lines) are bounded by SseLimitError', async () => {
  const commentStream = new ReadableStream<Uint8Array>({
    pull(controller) {
      controller.enqueue(encoder.encode(': keepalive\n'));
    },
  });
  await assert.rejects(collect(parseSse(commentStream, { maxEventBytes: 64 })), SseLimitError);

  const blankCommentStream = new ReadableStream<Uint8Array>({
    pull(controller) {
      controller.enqueue(encoder.encode(': keepalive\n\n'));
    },
  });
  await assert.rejects(collect(parseSse(blankCommentStream, { maxEventBytes: 64 })), SseLimitError);
});

test('invalid maxEventBytes values fall back to the default byte ceiling and oversized raw chunks fail before decoding', async () => {
  const overDefault = new Uint8Array(1_100_000).fill(0x78); // 'x' with no newline
  for (const maxEventBytes of [Number.NaN, -1, 0, Number.POSITIVE_INFINITY]) {
    await assert.rejects(collect(parseSse(streamOf([overDefault]), { maxEventBytes })), SseLimitError, `maxEventBytes=${String(maxEventBytes)}`);
  }
  // A single huge chunk with no newlines fails immediately under a small limit.
  await assert.rejects(collect(parseSse(streamOf([new Uint8Array(100_000).fill(0x61)]), { maxEventBytes: 64 })), SseLimitError);
});

test('a stalling cancel() never blocks early exit or abort, and the reader lock is always released', async () => {
  let cancelCalled = false;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      controller.enqueue(encoder.encode('data: first\n\ndata: second\n\n'));
    },
    cancel() {
      cancelCalled = true;
      return new Promise(() => undefined);
    },
  });
  const seen: string[] = [];
  for await (const event of parseSse(body)) {
    seen.push(event.data);
    break;
  }
  assert.deepEqual(seen, ['first']);
  assert.equal(cancelCalled, true);
  assert.equal(body.locked, false, 'reader lock released even when cancel() stalls');
});

test('a line whose terminator lands right at maxEventBytes trips applyLine SseLimitError, and readBoundedBytes swallows rejecting cancel()', async () => {
  // 'data: 1234' is 10 bytes == limit; applyLine adds +1 for the newline and throws SseLimitError (sse.ts:46).
  await assert.rejects(collect(parseSse(streamOf(['data: 1234\n']), { maxEventBytes: 10 })), SseLimitError);

  // readBoundedBytes early overflow when reader.cancel() rejects still releases the lock cleanly.
  const body = new ReadableStream<Uint8Array>({
    pull(controller) { controller.enqueue(encoder.encode('0123456789')); },
    cancel() { return Promise.reject(new Error('cancel boom')); },
  });
  assert.deepEqual(await readBoundedBytes(body, 4), { ok: false, reason: 'too-large' });
  assert.equal(body.locked, false);
});

test('readBoundedBytes joins growing chunks up to the exact limit and reports a body that breaks off', async () => {
  const chunks = ['a'.repeat(3000), 'b'.repeat(3000), 'c'.repeat(6000)];
  const whole = await readBoundedBytes(streamOf(chunks), 12_000);
  assert.equal(whole.ok && new TextDecoder().decode(whole.bytes), chunks.join(''));
  assert.deepEqual(await readBoundedBytes(streamOf(chunks), 11_999), { ok: false, reason: 'too-large' });
  let sent = false;
  const broken = new ReadableStream<Uint8Array>({ pull(controller) {
    if (sent) controller.error(new Error('connection reset'));
    else controller.enqueue(encoder.encode('half'));
    sent = true;
  } });
  assert.deepEqual(await readBoundedBytes(broken, 100), { ok: false, reason: 'read-error' });
  assert.equal(broken.locked, false);
});

test('cutText keeps whole characters and nothing for a bound of 0 or less', () => {
  for (const [max, kept] of [[-1, ''], [0, ''], [1, 'a'], [2, 'a'], [3, 'a\u{1F600}'], [4, 'a\u{1F600}b'], [9, 'a\u{1F600}b']] as const) assert.equal(cutText('a\u{1F600}b', max), kept, String(max));
});

test('an event without a data line is not sent and leaves nothing for the next one', async () => {
  const events = await collect(parseSse(streamOf(['event: ping\n\nid: 7\n\ndata: a\n\ndata\n\nevent: end'])));
  assert.deepEqual(events, [{ event: 'message', data: 'a' }, { event: 'message', data: '' }]);
});
