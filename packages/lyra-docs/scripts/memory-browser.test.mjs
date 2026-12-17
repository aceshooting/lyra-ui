import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import test from 'node:test';
import { assertControl, heapBreakdown, observerCounts, readCounters, retainedTrend } from './memory-browser.mjs';

const heap = { usedSize: 123, totalSize: 456, embedderHeapUsedSize: 78, backingStorageSize: 9 };
const dom = { documents: 1, nodes: 3, jsEventListeners: 2 };
const idle = { jsHeapBytes: 123, embedderHeapBytes: 78, backingStorageBytes: 9, ...dom };

test('keeps CDP memory domains separate and rejects unavailable counters', () => {
  assert.deepEqual(readCounters(heap, dom), idle);
  for (const bad of [undefined, null, NaN, -1, Infinity]) {
    assert.throws(() => readCounters({ ...heap, backingStorageSize: bad }, dom), /backingStorageBytes/);
    assert.throws(() => readCounters(heap, { ...dom, nodes: bad }), /nodes/);
  }
  assert.throws(() => readCounters({ usedSize: 1 }, dom), /embedderHeapBytes/);
});

test('the deliberate hold and release must both be visible in each calibrated domain', () => {
  const held = { ...idle, jsHeapBytes: 4_000_000, backingStorageBytes: 8_000_000, nodes: 512, jsEventListeners: 512 };
  assertControl(idle, held, idle);
  for (const name of ['jsHeapBytes', 'backingStorageBytes', 'nodes', 'jsEventListeners']) {
    assert.throws(() => assertControl(idle, { ...held, [name]: idle[name] + 1 }, idle), /hold/);
    assert.throws(() => assertControl(idle, held, { ...idle, [name]: held[name] }), /release/);
  }
});

test('heap diagnostics respect the snapshot schema and discard names and raw chunks', async () => {
  const session = new EventEmitter();
  const event = 'HeapProfiler.addHeapSnapshotChunk';
  const snapshot = { meta: { node_fields: ['self_size', 'type'], node_types: ['number', ['object', 'code']] } };
  const nodes = [4, 1, 21, 0, 7, 1];
  session.send = async method => {
    assert.equal(method, 'HeapProfiler.takeHeapSnapshot');
    const raw = JSON.stringify({ snapshot, nodes, strings: ['document content'] });
    for (let i = 0; i < raw.length; i += 17) session.emit(event, { chunk: raw.slice(i, i + 17) });
  };
  assert.deepEqual(await heapBreakdown(session), { object: 21, code: 11 });
  assert.equal(session.listenerCount(event), 0);
  nodes.pop();
  await assert.rejects(heapBreakdown(session), /Unknown heap snapshot format/);
  session.send = async () => { throw new Error('Disconnected'); };
  await assert.rejects(heapBreakdown(session), /Disconnected/);
  assert.equal(session.listenerCount(event), 0);
});

test('observer queries release their remote references on both success and failure', async () => {
  const active = new Set();
  let count = 0;
  const session = {
    async send(method, params) {
      if (method === 'Runtime.evaluate') {
        assert.equal(active.size, 0);
        active.add(params.objectGroup);
        return { result: { objectId: params.expression } };
      }
      if (method === 'Runtime.queryObjects') {
        assert.ok(active.has(params.objectGroup));
        assert.match(params.prototypeObjectId, /Observer\.prototype$/u);
        return { objects: { objectId: 'instances' } };
      }
      if (method === 'Runtime.callFunctionOn') {
        assert.equal(params.objectId, 'instances');
        return { result: { value: ++count } };
      }
      assert.equal(method, 'Runtime.releaseObjectGroup');
      assert.ok(active.delete(params.objectGroup));
    },
  };
  assert.deepEqual(await observerCounts(session), { MutationObserver: 1, ResizeObserver: 2, IntersectionObserver: 3 });
  assert.equal(active.size, 0);
  count = NaN;
  await assert.rejects(observerCounts(session), /Invalid observer count/);
  assert.equal(active.size, 0);
});

test('post-disconnect trends ignore live peaks and resist a single noisy endpoint', () => {
  const cycles = Array.from({ length: 12 }, (_, i) => ({
    live: { nodes: i * 10_000 },
    disposed: { nodes: i === 11 ? 900 : 100 - 2 * i, jsHeapBytes: 10 * i, documents: 1 },
  }));
  assert.deepEqual(retainedTrend(cycles), {
    nodes: { medianPairwiseSlope: -2, lastMinusFirstThreeMedian: -16 },
    jsHeapBytes: { medianPairwiseSlope: 10, lastMinusFirstThreeMedian: 90 },
    documents: { medianPairwiseSlope: 0, lastMinusFirstThreeMedian: 0 },
  });
  assert.throws(() => retainedTrend(cycles.slice(0, 5)), /six/);
});
