import assert from 'node:assert/strict';
import test from 'node:test';
import { join } from 'node:path';
import { getEventListeners } from 'node:events';
import { derefLayers } from '@maplibre/maplibre-gl-style-spec';
import { addPreparedFeatures } from '../scripts/prepared-mutations.mjs';
import { createPreparationRuntime } from '../scripts/preparation-runtime.mjs';
import { snapshotFeatureRequirements } from '../scripts/feature-requirements.mjs';
import { src, virtual } from '../scripts/complete-transform.mjs';
import { createPreparationWiring } from './preparation-wiring.mjs';

function deferred() { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; }
function harness(generated, settings = {}) {
  const trace = [], sent = deferred(), actorsRead = deferred(), importing = deferred();
  const dependencies = { derefLayers: settings.derefLayers ?? derefLayers, MessageType: { prepareFeatures: 'prepareFeatures' }, snapshotFeatureRequirements,
    validateStyleAndEmit(_style, input) { trace.push(['validate', input.version]); return Boolean(settings.invalid); } };
  for (const name of ['prepareStyleLayers', 'prepareSources', 'prepareDraws', 'prepareShaders', 'prepareUniforms',
    'prepareProjection', 'prepareSymbols', 'prepareTerrain']) dependencies[name] = async value => {
    trace.push([name, value]);
    if (name === 'prepareSources') {
      importing.resolve();
      await settings.importing;
      if (Object.hasOwn(settings, 'failure')) throw settings.failure;
      if (settings.failImport) throw new Error('Import refused');
    }
  };
  const operations = generated ? createPreparationWiring(dependencies) : createPreparationRuntime(dependencies);
  const style = { _modularReady: settings.ready ?? Promise.resolve(), serialize() { return { old: true }; },
    dispatcher: { get actorsPromise() { actorsRead.resolve(); return settings.actors ?? Promise.resolve([{ async sendAsync(message) {
      trace.push(['worker', message]); sent.resolve(); await settings.worker;
    } }]); } } };
  const map = { style, _lazyInitEmptyStyle() {} };
  return { operations, trace, sent, actorsRead, importing, map, style };
}
const input = () => ({ sources: { source: { type: 'geojson', data: { coordinates: [1, 2] } } },
  layers: [{ id: 'points', type: 'circle' }], projection: { type: 'mercator' } });
async function both(run) {
  const direct = await run(false), generated = await run(true);
  assert.deepEqual(generated, direct, 'direct factory and emitted wiring with live authored functions agree');
  return direct;
}

test('direct preparation and emitted wiring retain metadata plans, worker messages and cleanup', async () => {
  const trace = await both(async generated => {
    const h = harness(generated); await h.operations.prepareMapFeatures(h.map, input());
    assert.equal(h.style._modularFeaturePreparations.size, 0); return h.trace;
  });
  assert.equal(trace.filter(([name]) => name === 'worker').length, 1);
  assert.deepEqual(trace.find(([name]) => name === 'worker')[1].data, { layers: [{ type: 'circle' }], sources: ['geojson'] });
});

test('each preparation resolves layer references once across the renderer and all workers', async () => {
  await both(async generated => {
    const messages = [];
    let passes = 0;
    const h = harness(generated, {
      actors: Promise.resolve(Array.from({ length: 3 }, () => ({ async sendAsync(message) { messages.push(message); } }))),
      derefLayers(layers) { passes++; return derefLayers(layers); }
    });
    const state = input();
    state.layers.push({ id: 'more', ref: 'points' });
    await h.operations.prepareMapFeatures(h.map, state);
    assert.equal(passes, 1);
    assert.equal(messages.length, 3);
    for (const { data } of messages) {
      assert.deepEqual(data, { layers: [{ type: 'circle' }, { type: 'circle' }], sources: ['geojson'] });
    }
    return messages;
  });
});

test('preparation wiring refuses missing, duplicated or relocated authored declarations', () => {
  const code = virtual.get(join(src, 'modular', 'prepare.ts'));
  for (const implementation of [addPreparedFeatures, snapshotFeatureRequirements, createPreparationRuntime]) {
    const name = implementation.name;
    const declaration = `\n${name === 'addPreparedFeatures' ? 'export ' : ''}${implementation.toString()}\n`;
    const missing = code.replace(declaration, '\n');
    const duplicated = code + declaration;
    const relocated = `${missing}\nconst relocated = ${implementation.toString()};\n`;
    for (const malformed of [missing, duplicated, relocated])
      assert.throws(() => createPreparationWiring({}, malformed), { message: new RegExp(`^Expected one emitted ${name} declaration(?:\\n|$)`) });
  }
});

test('settled preparation releases internal and caller abort listeners without needing cancellation', async () => {
  for (const failImport of [false, true]) await both(async generated => {
    const caller = new AbortController(), h = harness(generated, { failImport });
    const pending = h.operations.prepareMapFeatures(h.map, input(), { signal: caller.signal });
    const [internal] = h.style._modularFeaturePreparations;
    assert.ok(internal);
    if (failImport) await assert.rejects(pending, { message: 'Import refused' });
    else await pending;
    assert.equal(internal.signal.aborted, false, 'cleanup does not depend on one-shot abort delivery');
    assert.equal(getEventListeners(internal.signal, 'abort').length, 0);
    assert.equal(getEventListeners(caller.signal, 'abort').length, 0);
    assert.equal(h.style._modularFeaturePreparations.size, 0);
    return h.trace;
  });
});

test('feature preparation initializes an empty style before taking ownership of it', async () => {
  await both(async generated => {
    const h = harness(generated);
    h.map.style = undefined;
    let initializations = 0;
    h.map._lazyInitEmptyStyle = () => { initializations++; h.map.style = h.style; };
    await h.operations.prepareMapFeatures(h.map, input());
    assert.equal(initializations, 1);
    assert.equal(h.map.style, h.style);
    assert.equal(h.style._modularFeaturePreparations.size, 0);
    assert.equal(h.trace.filter(([name]) => name === 'worker').length, 1);
    return h.trace;
  });
});

test('source preparation receives source family names in descriptor order', async () => {
  await both(async generated => {
    const h = harness(generated);
    await h.operations.prepareStyle({ sources: {
      points: { type: 'geojson' }, pixels: { type: 'raster' }, morePoints: { type: 'geojson' }
    } });
    assert.deepEqual(h.trace.find(([name]) => name === 'prepareSources')[1], ['geojson', 'raster', 'geojson']);
    return h.trace;
  });
});

test('abort before start or during style/actor readiness cleans listeners and controller ownership', async () => {
  for (const stage of ['before', 'style', 'actors']) await both(async generated => {
    const held = deferred(), controller = new AbortController();
    const h = harness(generated, stage === 'style' ? { ready: held.promise } : stage === 'actors' ? { actors: held.promise } : {});
    if (stage === 'before') controller.abort();
    const pending = h.operations.prepareMapFeatures(h.map, input(), { signal: controller.signal });
    if (stage === 'actors') await h.actorsRead.promise;
    if (stage !== 'before') controller.abort();
    await assert.rejects(pending, stage === 'before'
      ? { name: 'AbortError' }
      : { name: 'AbortError', message: /Style preparation aborted/ });
    held.resolve([]);
    assert.equal(getEventListeners(controller.signal, 'abort').length, 0);
    assert.equal(h.style._modularFeaturePreparations?.size ?? 0, 0);
    return { workers: h.trace.filter(([name]) => name === 'worker').length };
  });
});

test('worker cancellation and style replacement cannot resolve as current preparation', async () => {
  for (const cause of ['abort', 'replacement', 'remove']) await both(async generated => {
    const worker = deferred(), controller = new AbortController(), h = harness(generated, { worker: worker.promise });
    const pending = h.operations.prepareMapFeatures(h.map, input(), { signal: controller.signal });
    await h.sent.promise;
    if (cause === 'abort') controller.abort();
    else if (cause === 'replacement') h.map.style = {};
    else h.map._removed = true;
    worker.resolve();
    await assert.rejects(pending, cause === 'abort'
      ? { name: 'AbortError' }
      : { name: 'AbortError', message: /Map removed or style replaced/ });
    assert.equal(getEventListeners(controller.signal, 'abort').length, 0);
    assert.equal(h.style._modularFeaturePreparations.size, 0);
    return h.trace;
  });
});

test('replacement retains full snapshot isolation, transform receiver inputs and validation refusal', async () => {
  await both(async generated => {
    const h = harness(generated), original = { version: 8, ...input() };
    const pending = h.operations.prepareReplacement(h.style, original, { transformStyle(previous, incoming) {
      assert.deepEqual(previous, { old: true }); assert.equal(incoming, original); return incoming;
    } }, new AbortController());
    original.sources.source.data.coordinates[0] = 99;
    const replacement = await pending; assert.equal(replacement.sources.source.data.coordinates[0], 1);
    const rejected = harness(generated, { invalid: true });
    assert.equal(await rejected.operations.prepareReplacement(rejected.style, { version: 8, ...input() }, {}, new AbortController()), undefined);
    assert.deepEqual(rejected.trace, [['validate', 8]]);
    return { replacement, trace: h.trace };
  });
});

test('a replacement that its own transform supersedes is neither validated nor prepared', async () => {
  await both(async generated => {
    const h = harness(generated, { invalid: true }), controller = new AbortController();
    await assert.rejects(h.operations.prepareReplacement(h.style, { version: 8, ...input() }, {
      transformStyle(_previous, next) { controller.abort(); return next; }
    }, controller), { name: 'AbortError' });
    assert.deepEqual(h.trace.filter(([step]) => step === 'validate'), []);
    return h.trace;
  });
});

test('beginPreparation cancels previous owner and import errors retain preparation failure marking', async () => {
  await both(async generated => {
    const h = harness(generated, { failImport: true });
    const first = h.operations.beginPreparation(h.style), second = h.operations.beginPreparation(h.style);
    assert.equal(first.signal.aborted, true); assert.equal(second.signal.aborted, false);
    await assert.rejects(h.operations.prepareMapFeatures(h.map, input()), error => {
      assert.equal(error.message, 'Import refused'); assert.equal(error.modularPreparationFailure, true); return true;
    });
    assert.equal(h.style._modularFeaturePreparations.size, 0);
    return h.trace;
  });
});

test('family selection preserves defaults, deduplication, opacity, symbols, terrain and projections', async () => {
  for (const [state, expected] of [
    [{}, { types: [], programs: ['debug', 'sky'], projection: 'mercator' }],
    [{ sources: null, layers: null, projection: { type: null } }, { types: [], programs: ['debug', 'sky'], projection: 'mercator' }],
    [{ layers: [{ id: 'one', type: 'line' }, { id: 'two', type: 'line' }] },
      { types: ['line'], programs: ['line', 'debug', 'sky', 'layer-composite'], projection: 'mercator' }],
    [{ layers: [{ id: 'image', type: 'raster' }] },
      { types: ['raster'], programs: ['raster', 'debug', 'sky', 'layer-composite'], projection: 'mercator' }],
    [{ layers: [{ id: 'areas', type: 'fill' }] },
      { types: ['fill'], programs: ['fill', 'debug', 'sky', 'layer-composite'], projection: 'mercator' }],
    [{ layers: [{ id: 'points', type: 'circle' }] },
      { types: ['circle'], programs: ['circle', 'debug', 'sky'], projection: 'mercator' }],
    [{ layers: [{ id: 'one', type: 'fill' }, { id: 'two', type: 'symbol' }], projection: { type: 'globe' }, terrain: {} },
      { types: ['fill', 'symbol'], programs: ['fill', 'symbol', 'debug', 'sky', 'layer-composite', 'globe', 'terrain'], projection: 'globe' }],
    [{ projection: { type: 'vertical-perspective' } },
      { types: [], programs: ['debug', 'sky', 'globe'], projection: 'vertical-perspective' }],
  ]) await both(async generated => {
    const h = harness(generated);
    assert.equal(await h.operations.prepareStyle(state), undefined);
    for (const name of ['prepareShaders', 'prepareUniforms']) assert.deepEqual(h.trace.find(([key]) => key === name)[1], expected.programs);
    assert.deepEqual(h.trace.find(([key]) => key === 'prepareDraws')[1], expected.types);
    assert.equal(h.trace.find(([key]) => key === 'prepareProjection')[1], expected.projection);
    assert.equal(h.trace.some(([key]) => key === 'prepareSymbols'), expected.types.includes('symbol'));
    assert.equal(h.trace.some(([key]) => key === 'prepareTerrain'), Boolean(state.terrain));
    return h.trace;
  });
});

test('full snapshots copy plain and null-prototype records while preserving opaque identities', async () => {
  await both(async generated => {
    const h = harness(generated);
    class Custom { constructor() { this.value = { nested: true }; } }
    const custom = new Custom(), date = new Date(0), callback = () => undefined;
    const data = Object.assign(Object.create(null), { list: [null, false, 0, 'value', { nested: true }] });
    Object.defineProperties(data, {
      ['__proto__']: { value: { safe: true }, enumerable: true },
      hidden: { get: () => assert.fail('Non-enumerable metadata was read') },
      [Symbol('metadata')]: { get: () => assert.fail('Symbol metadata was read'), enumerable: true }
    });
    const state = h.operations.snapshotStyle({ data, custom, date, callback });
    assert.notEqual(state.data, data); assert.notEqual(state.data.list, data.list);
    assert.notEqual(state.data.list[4], data.list[4]);
    assert.equal(state.custom, custom); assert.equal(state.date, date); assert.equal(state.callback, callback);
    assert.equal(Object.getPrototypeOf(state.data), Object.prototype);
    assert.deepEqual(Reflect.ownKeys(state.data), ['list', '__proto__']);
    assert.equal(Object.hasOwn(state.data, '__proto__'), true);
    assert.deepEqual(state.data.__proto__, { safe: true });
    assert.equal(Object.prototype.safe, undefined);
    return state.data;
  });
});

test('replacement without transform skips serialization and explicit validation false skips validator', async () => {
  await both(async generated => {
    const h = harness(generated, { invalid: true });
    h.style.serialize = () => { throw new Error('Unexpected serialization'); };
    const state = await h.operations.prepareReplacement(h.style, { version: 8, ...input() }, { validate: false }, new AbortController());
    assert.equal(state.version, 8);
    assert.equal(h.trace.some(([name]) => name === 'validate'), false);
    return h.trace;
  });
});

test('import cancellation clears caller and internal listeners before imports settle', async () => {
  await both(async generated => {
    const held = deferred(), caller = new AbortController(), h = harness(generated, { importing: held.promise });
    const pending = h.operations.prepareMapFeatures(h.map, input(), { signal: caller.signal });
    await h.importing.promise;
    const [internal] = h.style._modularFeaturePreparations;
    caller.abort();
    await assert.rejects(pending, { name: 'AbortError' });
    assert.equal(internal.signal.aborted, true);
    assert.equal(getEventListeners(internal.signal, 'abort').length, 0);
    assert.equal(getEventListeners(caller.signal, 'abort').length, 0);
    assert.equal(h.style._modularFeaturePreparations.size, 0);
    held.resolve();
    return h.trace;
  });
});

test('signal abortion during listener registration is observed before readiness', async () => {
  await both(async generated => {
    const caller = new AbortController(), h = harness(generated);
    let removals = 0;
    const signal = {
      throwIfAborted() { caller.signal.throwIfAborted(); },
      addEventListener(type, listener, options) { caller.abort(); caller.signal.addEventListener(type, listener, options); },
      removeEventListener(type, listener) { removals++; caller.signal.removeEventListener(type, listener); },
      get aborted() { return caller.signal.aborted; }
    };
    await assert.rejects(h.operations.prepareMapFeatures(h.map, input(), { signal }), { name: 'AbortError' });
    assert.equal(removals, 1);
    assert.equal(h.style._modularFeaturePreparations.size, 0);
    assert.equal(getEventListeners(caller.signal, 'abort').length, 0);
    return h.trace;
  });
});

test('the abort listener leaves the signal it was added to when the options change', async () => {
  await both(async generated => {
    const caller = new AbortController(), h = harness(generated), options = { signal: caller.signal };
    const prepared = h.operations.prepareMapFeatures(h.map, input(), options);
    options.signal = new AbortController().signal;
    await prepared;
    assert.equal(getEventListeners(caller.signal, 'abort').length, 0);
    return h.trace;
  });
});

test('transactions preserve thrown values and mark only non-abort Error instances', async () => {
  for (const makeFailure of [() => new Error('failed'), () => new DOMException('cancelled', 'AbortError'),
    () => ({ name: 'Error', message: 'plain' }), () => 'failed', () => null, () => undefined]) {
    await both(async generated => {
      const failure = makeFailure(), h = harness(generated, { failure });
      const caller = new AbortController();
      let rejected = false;
      try { await h.operations.prepareMapFeatures(h.map, input(), { signal: caller.signal }); }
      catch (error) { rejected = true; assert.equal(error, failure); }
      assert.equal(rejected, true);
      assert.equal(failure?.modularPreparationFailure, failure instanceof Error && failure.name !== 'AbortError' ? true : undefined);
      assert.equal(h.style._modularFeaturePreparations.size, 0);
      assert.equal(getEventListeners(caller.signal, 'abort').length, 0);
      assert.equal(h.trace.some(([name]) => name === 'worker'), false);
      return h.trace;
    });
  }
});

test('style snapshots retain callable hooks even when their function prototype is customized', () => {
  const { snapshotStyle } = createPreparationRuntime({});
  for (const prototype of [null, Object.prototype]) {
    const render = value => value + 1;
    Object.setPrototypeOf(render, prototype);
    render.metadata = { label: 'caller-owned hook' };
    const input = { layers: [{ id: 'custom', type: 'custom', render }] };
    const snapshot = snapshotStyle(input);
    assert.notEqual(snapshot, input);
    assert.notEqual(snapshot.layers[0], input.layers[0]);
    assert.equal(snapshot.layers[0].render, render);
    assert.equal(snapshot.layers[0].render(2), 3);
    assert.equal(render.metadata.label, 'caller-owned hook');
  }
});

test('a synchronous loader abort settles preparation even when its returned work never settles', async () => {
  const controller = new AbortController(), blocked = deferred();
  let workers = 0, outcome;
  const dependencies = { derefLayers, MessageType: { prepareFeatures: 'prepareFeatures' } };
  for (const name of ['prepareStyleLayers', 'prepareDraws', 'prepareShaders', 'prepareUniforms', 'prepareProjection', 'prepareSymbols', 'prepareTerrain']) {
    dependencies[name] = async () => {};
  }
  dependencies.prepareSources = () => { controller.abort(); return blocked.promise; };
  const operations = createPreparationRuntime(dependencies);
  const style = { dispatcher: { actorsPromise: Promise.resolve([{ async sendAsync() { workers++; } }]) } };
  const pending = operations.prepareTransaction(style, input(), controller);
  void pending.then(() => { outcome = 'fulfilled'; }, error => { outcome = error.name; });
  try {
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(outcome, 'AbortError', 'cancellation must settle without waiting for the loader');
    assert.equal(workers, 0);
    assert.equal(getEventListeners(controller.signal, 'abort').length, 0);
  } finally {
    blocked.resolve();
    await pending.catch(() => undefined);
  }
});

test('cancellation during actor readiness settlement prevents worker preparation from starting', async () => {
  await both(async generated => {
    const actors = deferred(), controller = new AbortController();
    const h = harness(generated, { actors: actors.promise });
    let workers = 0;
    const pending = h.operations.prepareMapFeatures(h.map, input(), { signal: controller.signal });
    await h.actorsRead.promise;
    const cancelOnReady = actors.promise.then(() => controller.abort());
    actors.resolve([{ async sendAsync() { workers++; } }]);
    await assert.rejects(pending, { name: 'AbortError' });
    await cancelOnReady;
    assert.equal(workers, 0, 'ready actors must not receive work after cancellation');
    assert.equal(h.style._modularFeaturePreparations.size, 0);
    assert.equal(getEventListeners(controller.signal, 'abort').length, 0);
    return { workers };
  });
});

test('a frozen preparation failure is wrapped with its marker instead of a tagging TypeError', async () => {
  await both(async generated => {
    const failure = Object.freeze(new Error('frozen')), h = harness(generated, { failure });
    let observed;
    try { await h.operations.prepareMapFeatures(h.map, input()); } catch (error) { observed = error; }
    assert.equal(observed.cause, failure); assert.equal(observed.message, 'frozen');
    assert.equal(observed.modularPreparationFailure, true);
    assert.equal(h.style._modularFeaturePreparations.size, 0);
    return h.trace;
  });
});

test('explicit undefined requirement fields prepare like omitted ones, and invalid input creates no style', async () => {
  for (const requirements of [{ sources: undefined, layers: [{ id: 'a', type: 'circle' }] }, { sources: { s: { type: 'geojson' } }, layers: undefined }, { sources: undefined, layers: undefined }]) {
    await both(async generated => {
      const h = harness(generated); await h.operations.prepareMapFeatures(h.map, requirements);
      return h.trace.find(([name]) => name === 'worker')[1].data;
    });
  }
  await both(async generated => {
    const h = harness(generated); let created = 0;
    h.map._lazyInitEmptyStyle = () => { created++; };
    await assert.rejects(h.operations.prepareMapFeatures(h.map, { layers: 'bad' }), TypeError);
    assert.equal(created, 0); return created;
  });
});

test('style snapshots refuse cycles, excessive depth and accessors without running them', () => {
  const { snapshotStyle } = createPreparationRuntime({}); let reads = 0;
  const cyclic = { metadata: {} }; cyclic.metadata.self = [cyclic];
  let deep = {}, nestedArray = [];
  for (let index = 0; index < 256; index++) deep = { nested: deep };
  for (let index = 0; index < 100000; index++) nestedArray = [nestedArray];
  for (const value of [cyclic, deep, nestedArray]) {
    assert.throws(() => snapshotStyle(value), { name: 'TypeError', message: /cyclic or too deeply nested/ });
  }
  assert.deepEqual(snapshotStyle(deep.nested), deep.nested);
  const accessor = { get sources() { reads++; return {}; } }, entry = [];
  const nestedFirst = { metadata: { nested: {} }, get sources() { reads++; return {}; } };
  Object.defineProperty(entry, 0, { get() { reads++; return {}; }, enumerable: true, configurable: true });
  for (const value of [accessor, nestedFirst, { layers: entry }, { layers: new Array(2 ** 32 - 1) }]) {
    assert.throws(() => snapshotStyle(value), { name: 'TypeError', message: /only data properties/ });
  }
  assert.equal(reads, 0);
  const shared = { type: 'geojson' }; assert.deepEqual(snapshotStyle({ a: shared, b: shared }), { a: shared, b: shared });
  let supported = 1; for (let index = 0; index < 128; index++) supported = ['case', supported];
  assert.deepEqual(snapshotStyle(supported), supported);
  // A 30-level shared-reference diamond DAG has depth 30 (< 256) but 2^30 expanded nodes.
  let diamond = {};
  for (let index = 0; index < 30; index++) diamond = [diamond, diamond];
  assert.throws(() => snapshotStyle(diamond), { name: 'TypeError', message: /size limit|node limit/ });
});

test('inline GeoJSON does not count against the style limit but stays bounded', () => {
  const { snapshotStyle } = createPreparationRuntime({});
  const coordinates = Array.from({ length: 30_000 }, (_, index) => [index % 180, index % 90]);
  const data = { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates } };
  const style = { version: 8, sources: { areas: { type: 'geojson', data } }, layers: [] };
  const snapshot = snapshotStyle(style);
  assert.equal(snapshot.sources.areas.data.geometry.coordinates.length, 30_000);
  assert.notEqual(snapshot.sources.areas.data, data);
  // The same amount anywhere else in the style is still refused.
  for (const value of [{ metadata: { areas: { data } } }, { sources: { areas: { type: 'geojson', other: data } } }]) {
    assert.throws(() => snapshotStyle(value), { name: 'TypeError', message: /size limit/ });
  }
  let diamond = {};
  for (let index = 0; index < 30; index++) diamond = [diamond, diamond];
  assert.throws(() => snapshotStyle({ sources: { areas: { type: 'geojson', data: diamond } } }), { name: 'TypeError', message: /size limit/ });
});

test('preparation skips missing sparse layer entries and strips explicit undefined refs before deref', async () => {
  const sparse = new Array(3);
  sparse[1] = { id: 'dots', type: 'circle' };
  const undefinedRef = [{ id: 'dots', ref: undefined, type: 'circle' }];
  const mixedRef = new Array(4);
  mixedRef[1] = { id: 'base', type: 'line' };
  mixedRef[3] = { id: 'derived', ref: 'base' };
  const hugeSparse = new Array(2 ** 32 - 1);
  hugeSparse[1_000_000] = { id: 'dots', type: 'circle' };
  for (const [layers, expectedTypes] of [
    [sparse, ['circle']],
    [undefinedRef, ['circle']],
    [mixedRef, ['line']],
    [hugeSparse, ['circle']],
  ]) {
    await both(async generated => {
      const h = harness(generated);
      await h.operations.prepareMapFeatures(h.map, { layers });
      assert.deepEqual(h.trace.find(([name]) => name === 'prepareDraws')[1], expectedTypes);
      const worker = h.trace.find(([name]) => name === 'worker')[1].data;
      assert.deepEqual(worker.layers.map(layer => layer.type), expectedTypes.length === 1 && layers === mixedRef ? ['line', 'line'] : expectedTypes);
      return h.trace;
    });
  }
  await both(async generated => {
    const h = harness(generated);
    const direct = [undefined, { id: 'dots', ref: undefined, type: 'circle' }];
    direct.extra = { id: 'ignored', type: 'fill' };
    await h.operations.prepareStyle({ layers: direct });
    assert.deepEqual(h.trace.find(([name]) => name === 'prepareDraws')[1], ['circle']);
    return h.trace;
  });
});
