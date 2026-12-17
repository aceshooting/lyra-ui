import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { realpathSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { strFromU8, unzipSync, zipSync } from 'fflate';
import { chromium } from 'playwright';
import { performanceDocxFixture, performanceFixtureParagraphs, performanceFixtureSentinel } from '../test/performance-fixture.mjs';
import { wordText } from '../test/xml.mjs';
import { runProbe } from './lib/browser-fixture.mjs';
import { paints } from './lib/harness.mjs';
import { environment } from './performance.mjs';

const protocol = {
  processes: 3, warmups: 3, measured: 36, windowSize: 12, finalIdleMs: 1_000,
  viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce',
  heapBreakdownAfter: process.argv.includes('--heap-breakdown') ? [3, 8, 9, 15, 27, 39] : [],
};

// Runtime.getHeapUsage is isolate-wide. Backing storage includes external strings as well as array buffers.
// The fields have different scopes and must not be summed or interpreted as renderer RSS.
export function readCounters(heap, dom) {
  const values = {
    jsHeapBytes: heap.usedSize, embedderHeapBytes: heap.embedderHeapUsedSize,
    backingStorageBytes: heap.backingStorageSize,
    documents: dom.documents, nodes: dom.nodes, jsEventListeners: dom.jsEventListeners,
  };
  for (const [name, value] of Object.entries(values)) {
    assert.ok(Number.isSafeInteger(value) && value >= 0, 'Invalid CDP counter: ' + name);
  }
  return values;
}

async function sample(page, session) {
  await paints(page);
  await session.send('HeapProfiler.collectGarbage');
  await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 0)));
  await session.send('HeapProfiler.collectGarbage');
  return readCounters(await session.send('Runtime.getHeapUsage'), await session.send('Memory.getDOMCounters'));
}

// Optional diagnostic on this disposable page only. Snapshot collection perturbs GC. Return
// shallow bytes by V8 node type, never names, document contents or the snapshot itself.
export async function heapBreakdown(session) {
  const chunks = [];
  const collect = ({ chunk }) => chunks.push(chunk);
  session.on('HeapProfiler.addHeapSnapshotChunk', collect);
  try {
    await session.send('HeapProfiler.takeHeapSnapshot', { reportProgress: false });
  } finally { session.off('HeapProfiler.addHeapSnapshotChunk', collect); }
  const { snapshot: { meta }, nodes } = JSON.parse(chunks.join(''));
  const width = meta.node_fields.length;
  const type = meta.node_fields.indexOf('type');
  const size = meta.node_fields.indexOf('self_size');
  assert.ok(type >= 0 && size >= 0 && nodes.length && nodes.length % width === 0, 'Unknown heap snapshot format');
  const totals = new Map();
  for (let i = 0; i < nodes.length; i += width) {
    const name = meta.node_types[type][nodes[i + type]];
    const bytes = nodes[i + size];
    assert.ok(typeof name === 'string' && Number.isSafeInteger(bytes) && bytes >= 0, 'Invalid heap node');
    totals.set(name, (totals.get(name) ?? 0) + bytes);
  }
  return Object.fromEntries(totals);
}

// Query wrapper counts only at boundaries. The heap walk can trigger GC, so take it after
// the corresponding sample. A live wrapper alone does not establish an active observation.
export async function observerCounts(session) {
  const counts = {};
  const objectGroup = 'observer-census';
  for (const name of ['MutationObserver', 'ResizeObserver', 'IntersectionObserver']) {
    try {
      const { result } = await session.send('Runtime.evaluate', { expression: name + '.prototype', objectGroup });
      const { objects } = await session.send('Runtime.queryObjects', { prototypeObjectId: result.objectId, objectGroup });
      const { result: length } = await session.send('Runtime.callFunctionOn', {
        functionDeclaration: 'function() { return this.length; }', objectId: objects.objectId, returnByValue: true,
      });
      assert.ok(Number.isSafeInteger(length.value) && length.value >= 0, 'Invalid observer count: ' + name);
      counts[name] = length.value;
    } finally { await session.send('Runtime.releaseObjectGroup', { objectGroup }); }
  }
  return counts;
}

// Only the deliberate allocations have sensitivity checks. Editor observations are descriptive.
export function assertControl(before, held, released) {
  const minimum = { jsHeapBytes: 2 ** 20, backingStorageBytes: 2 ** 22, nodes: 256, jsEventListeners: 256 };
  for (const [name, delta] of Object.entries(minimum)) {
    assert.ok(held[name] - before[name] >= delta, 'Control hold undetected: ' + name);
    assert.ok(held[name] - released[name] >= delta, 'Control release undetected: ' + name);
  }
}

// Run on about:blank before navigating to the editor so no calibration objects survive in the test realm.
async function control(page, session) {
  const before = await sample(page, session);
  await page.evaluate(() => {
    const tree = document.createElement('div');
    for (let i = 0; i < 512; i++) {
      const node = document.createElement('span');
      node.addEventListener('click', () => {});
      tree.append(node);
    }
    window.held = [
      new Array(2 ** 20).fill(42), new Uint8Array(2 ** 23).fill(42).buffer, tree,
      new MutationObserver(() => {}), new ResizeObserver(() => {}), new IntersectionObserver(() => {}),
    ];
    window.probes = window.held.map(value => new WeakRef(value));
  });
  const held = await sample(page, session);
  const reachable = () => page.evaluate(() => window.probes.filter(probe => probe.deref()).length);
  assert.equal(await reachable(), 6, 'Lost a strongly held control');
  const heldObservers = await observerCounts(session);
  await page.evaluate(() => { window.held = null; });
  const released = await sample(page, session);
  assert.equal(await reachable(), 0, 'Control objects still reachable after GC');
  assertControl(before, held, released);
  const releasedObservers = await observerCounts(session);
  for (const name of Object.keys(heldObservers)) {
    assert.ok(heldObservers[name] > releasedObservers[name], 'Control release undetected: ' + name);
  }
  return { before, held, released, heldObservers, releasedObservers };
}

function median(values) {
  const sorted = values.toSorted((a, b) => a - b);
  return (sorted[Math.floor((values.length - 1) / 2)] + sorted[Math.floor(values.length / 2)]) / 2;
}

/** Signed differences within a single run, in bytes or counts. Slopes are per measured cycle. */
export function retainedTrend(cycles) {
  assert.ok(cycles.length >= 6, 'Need at least six cycles for disjoint endpoint windows');
  return Object.fromEntries(Object.keys(cycles[0].disposed).map(name => {
    const series = cycles.map(cycle => cycle.disposed[name]);
    const slopes = series.flatMap((value, i) => series.slice(i + 1).map((next, j) => (next - value) / (j + 1)));
    return [name, {
      medianPairwiseSlope: median(slopes),
      lastMinusFirstThreeMedian: median(series.slice(-3)) - median(series.slice(0, 3)),
    }];
  }));
}

// No JSHandles or saved document objects cross the sampling boundary. Only weak references remain
// in the page for the reachability check, with a fixed number of slots from the start.
async function cycle(page, session, number) {
  const encoded = await page.evaluate(async index => {
    const editor = document.createElement('lr-docx-editor');
    document.querySelector('#fixture').append(editor);
    const input = Uint8Array.fromBase64(window.fixtureBytes);
    const opened = await editor.open(input);
    await editor.updateComplete;
    if (!opened.ok || editor.snapshot()?.status !== 'ready') throw new Error('Document did not open');
    const saved = await editor.save();
    if (!saved.ok || !saved.value.bytes.byteLength) throw new Error('Document did not save');
    const mount = editor.querySelector('[slot="document"]');
    const pages = mount?.querySelector('.docx-pages');
    if (!pages) throw new Error('Missing document surface');
    const targets = { editor, mount, pages, inputBuffer: input.buffer, savedBuffer: saved.value.bytes.buffer };
    for (const [name, target] of Object.entries(targets)) window.probes[name][index] = new WeakRef(target);
    return saved.value.bytes.toBase64();
  }, number - 1);
  const saved = Buffer.from(encoded, 'base64');
  const xml = strFromU8(unzipSync(saved)['word/document.xml']);
  assert.ok(wordText(xml).includes(performanceFixtureSentinel), 'Last fixture paragraph missing from save');
  const live = await sample(page, session);
  await page.evaluate(() => {
    const fixture = document.querySelector('#fixture');
    const editor = fixture.querySelector('lr-docx-editor');
    const mount = editor.querySelector('[slot="document"]');
    editor.remove(); // disconnectedCallback destroys the session and empties the mount.
    if (editor.snapshot() !== null || mount.parentNode || mount.hasChildNodes() || fixture.childElementCount) {
      throw new Error('Disconnect did not clear the session and mount');
    }
  });
  return { number, savedBytes: saved.byteLength, live, disposed: await sample(page, session) };
}

async function run(browser, url, bytes) {
  const { viewport, reducedMotion, warmups, measured, windowSize, finalIdleMs, heapBreakdownAfter } = protocol;
  const page = await browser.newPage({ viewport, reducedMotion });
  const session = await page.context().newCDPSession(page);
  const errors = [];
  const activity = { dedicatedWorkersStarted: 0, fontRequests: 0, wasmRequests: 0 };
  page.on('pageerror', error => errors.push(error.message));
  page.on('worker', () => activity.dedicatedWorkersStarted++);
  page.on('request', request => {
    if (request.resourceType() === 'font') activity.fontRequests++;
    if (new URL(request.url()).pathname.endsWith('.wasm')) activity.wasmRequests++;
  });
  const sensitivity = await control(page, session);
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.evaluate(async ({ encoded, count }) => {
    await window.__docxTest.loadEditor();
    window.fixtureBytes = encoded;
    window.probes = {};
    for (const name of ['editor', 'mount', 'pages', 'inputBuffer', 'savedBuffer']) {
      window.probes[name] = Array.from({ length: count }, () => new WeakRef({}));
    }
  }, { encoded: Buffer.from(bytes).toString('base64'), count: warmups + measured });

  const beforeOpen = await sample(page, session);
  const cycles = [];
  const observers = {};
  const windows = [];
  for (let number = 1; number <= warmups + measured; number++) {
    const record = await cycle(page, session, number);
    cycles.push(record);
    if (heapBreakdownAfter.includes(number)) record.snapshotSelfBytes = await heapBreakdown(session);
    if (number === warmups) observers.afterWarmup = await observerCounts(session);
    if (number > warmups && (number - warmups) % windowSize === 0) {
      windows.push({ first: number - windowSize + 1, last: number, trend: retainedTrend(cycles.slice(-windowSize)) });
    }
    assert.deepEqual(errors, [], 'Cycle ' + number + ' page errors');
  }
  await delay(finalIdleMs);
  const final = await sample(page, session);
  const reachableCycles = await page.evaluate(() => Object.fromEntries(
    Object.entries(window.probes).map(([name, probes]) => [name, probes.flatMap((probe, i) => probe.deref() ? [i + 1] : [])])
  ));
  activity.finalDedicatedWorkers = page.workers().length;
  activity.finalFontFaces = await page.evaluate(() => document.fonts.size);
  observers.final = await observerCounts(session);
  assert.deepEqual(errors, [], 'Final page errors');
  return { sensitivity, activity, beforeOpen, cycles, trend: retainedTrend(cycles.slice(warmups)), windows, final, reachableCycles, observers };
}

async function measure(url) {
  // Normalize ZIP timestamps so different invocations measure byte-identical input.
  const bytes = zipSync(unzipSync(performanceDocxFixture()), { level: 0, mtime: new Date(2020, 0, 1) });
  const fixture = { paragraphs: performanceFixtureParagraphs, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
  const runs = [];
  for (let i = 0; i < protocol.processes; i++) {
    const browser = await chromium.launch({ headless: true });
    try {
      runs.push({ environment: await environment(browser), ...await run(browser, url, bytes) });
    } finally { await browser.close(); }
  }
  return { protocol, fixture, runs };
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  console.log(JSON.stringify(await runProbe('memory', measure), null, 2));
}
