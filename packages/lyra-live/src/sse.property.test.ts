import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as fc from 'fast-check';
import { propertyRuns } from '../test/property-options.js';
import { parseSse } from './sse.js';
import type { SseEvent } from './sse.js';

const eventNames = fc.constantFrom('message', 'delta', 'tool_use', 'ping');
const dataText = fc.string({ maxLength: 60 }).filter(text => !text.includes('\r'));
const eventsArbitrary = fc.array(fc.record({ event: eventNames, data: dataText }), { maxLength: 8 });

function serialize(events: ReadonlyArray<{ event: string; data: string }>): Uint8Array {
  const text = events.map(({ event, data }) => `event: ${event}\n${data.split('\n').map(line => `data: ${line}`).join('\n')}\n\n`).join('');
  return new TextEncoder().encode(text);
}

test('events survive serialization and chunking at any byte boundary', async () => {
  await fc.assert(
    fc.asyncProperty(eventsArbitrary, fc.array(fc.nat(), { maxLength: 12 }), async (events, cuts) => {
      const bytes = serialize(events);
      const points = [...new Set(cuts.map(cut => cut % (bytes.length + 1)))].sort((a, b) => a - b);
      const chunks: Uint8Array[] = [];
      let start = 0;
      for (const point of points) {
        chunks.push(bytes.slice(start, point));
        start = point;
      }
      chunks.push(bytes.slice(start));
      const body = new ReadableStream<Uint8Array>({
        start(controller) {
          for (const chunk of chunks) controller.enqueue(chunk);
          controller.close();
        },
      });
      const parsed: SseEvent[] = [];
      for await (const event of parseSse(body)) parsed.push(event);
      assert.deepEqual(parsed, events.map(({ event, data }) => ({ event, data })));
    }),
    propertyRuns(),
  );
});
