import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as fc from 'fast-check';
import { propertyRuns } from '../test/property-options.js';
import { newCallIds, SentCallIds } from './call-ids.js';
import type { LiveMessage } from './types.js';

/** Few distinct ids, so repeats are common, among them the names both helpers make up. */
const id = fc.oneof(fc.constantFrom('call_0', 'call_1', 'call_2', 'c00000001', 'c00000002', 'D681PevKs', 'toolu_01', '', 'a b', 'é'), fc.string({ maxLength: 70 }));

test('sent ids are accepted, distinct per call, and followed by the results that come after', async () => {
  await fc.assert(fc.property(fc.array(id, { maxLength: 40 }), fc.constantFrom(/^[A-Za-z0-9]{9}$/u, /^[!-~]{1,40}$/u, /^[\w-]{1,64}$/u), (ids, accepted) => {
    const sent = new SentCallIds(accepted);
    const seen = new Set<string>();
    for (const own of ids) {
      const out = sent.call(own);
      assert.match(out, accepted);
      assert.ok(!seen.has(out), 'no two calls share an id');
      if (accepted.test(own) && !seen.has(own)) assert.equal(out, own, 'an id that can be kept is kept');
      seen.add(out);
      assert.equal(sent.result(own), out);
    }
    assert.equal(sent.result('unknown to this request'), 'unknown to this request');
  }), propertyRuns());
});

test('new calls never take the id of an earlier call or of each other', async () => {
  await fc.assert(fc.property(fc.array(id, { maxLength: 12 }), fc.array(fc.option(id, { nil: undefined }), { maxLength: 12 }), (earlier, calls) => {
    const messages: LiveMessage[] = earlier.map(own => ({ role: 'assistant', parts: [{ type: 'tool-call', id: own, name: 'x', input: {} }] }));
    const next = newCallIds(messages);
    const seen = new Set(earlier);
    for (const own of calls) {
      const out = next(own);
      assert.ok(out && !seen.has(out));
      if (own && !seen.has(own)) assert.equal(out, own);
      seen.add(out);
    }
  }), propertyRuns());
});
