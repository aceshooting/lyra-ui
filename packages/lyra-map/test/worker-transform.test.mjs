import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createRequire, stripTypeScriptTypes } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import test from 'node:test';
import { completePlugin } from '../scripts/complete-transform.mjs';
import { transformWorker } from '../scripts/worker-transform.mjs';

const require = createRequire(import.meta.url);
const upstream = dirname(require.resolve('maplibre-gl/package.json'));
const paths = [
  'source/worker.ts',
  'util/actor_messages.ts',
  'render/subdivision.ts',
  'render/subdivision_granularity_settings.ts'
];
const sources = new Map(
  await Promise.all(paths.map(async (path) => [path, await readFile(join(upstream, 'src', path), 'utf8')]))
);
const transformed = new Map(paths.map((path) => [path, transformWorker(sources.get(path), path)]));
const javascript = (source) => stripTypeScriptTypes(source, { mode: 'transform' });

function deferred() {
  let resolve;
  let reject;
  const promise = new Promise((accept, fail) => {
    resolve = accept;
    reject = fail;
  });
  return { promise, resolve, reject };
}

function workerHarness(prepareStyleLayers) {
  const names = [
    'importScript',
    'setReferrer',
    'syncRTLPluginState',
    'ping',
    'setLayers',
    'updateLayers',
    'removeMap',
    'removeSource',
    'loadDEMTile',
    'removeDEMTile',
    'loadTile',
    'reloadTile',
    'abortTile',
    'removeTile',
    'loadData',
    'getClusterExpansionZoom',
    'getClusterChildren',
    'getClusterLeaves'
  ];
  const messageTypes = Object.fromEntries(names.map((name) => [name, name]));
  // Execute the transformed admission code with an in-memory Actor; no worker or network is started.
  const source = javascript(transformed.get('source/worker.ts'))
    .replace(/^import[\s\S]*?;\n/gm, '')
    .replace('export default class Worker', 'class Worker');
  const Worker = new Function('prepareStyleLayers', 'MessageType', 'isWorker', 'self', `${source}\nreturn Worker;`)(
    prepareStyleLayers,
    messageTypes,
    () => false,
    {}
  );
  const handlers = new Map();
  const worker = Object.assign(Object.create(Worker.prototype), {
    featureAdmissions: new Map(),
    actor: {
      registerMessageHandler(type, handler) {
        handlers.set(type, handler);
      }
    }
  });
  return {
    register(type, handler) {
      worker._registerFeatureHandler(type, handler);
    },
    send(type, params, controller = new AbortController()) {
      return handlers.get(type)('map', params, controller);
    }
  };
}

test('transforms and parses all four files from the pinned source', async () => {
  const manifest = JSON.parse(await readFile(join(upstream, 'package.json'), 'utf8'));
  assert.equal(manifest.version, '6.22.0');
  for (const path of paths) {
    assert.notEqual(transformed.get(path), sources.get(path), path);
    assert.doesNotThrow(() => javascript(transformed.get(path)), path);
  }
  assert.equal(transformWorker('unchanged', 'unrelated.ts'), undefined);
});

test('rejects missing and duplicated source anchors', () => {
  for (const path of paths) {
    assert.throws(() => transformWorker('', path), /match count/);
    assert.throws(() => transformWorker(sources.get(path) + sources.get(path), path), /match count/);
  }
});

test('registers subdivision constructors once in their defining module', () => {
  const registrations = new Map();
  const register = (name, constructor) => {
    assert.equal(registrations.has(name), false);
    registrations.set(name, constructor);
  };
  const source = javascript(transformed.get('render/subdivision_granularity_settings.ts'))
    .replace(/^import[\s\S]*?;\n/gm, '')
    .replaceAll('export class ', 'class ');
  const constructors = new Function(
    'register',
    `${source}\nreturn {SubdivisionGranularityExpression, SubdivisionGranularitySetting};`
  )(register);
  assert.equal(registrations.size, 2);
  for (const [name, constructor] of Object.entries(constructors)) assert.equal(registrations.get(name), constructor);
  assert.equal(
    constructors.SubdivisionGranularitySetting.noSubdivision.fill instanceof
      constructors.SubdivisionGranularityExpression,
    true
  );
  assert.doesNotMatch(transformed.get('render/subdivision.ts'), /register\('SubdivisionGranularity/);
  assert.match(transformed.get('source/worker.ts'), /import '\.\.\/render\/subdivision_granularity_settings\.ts';/);
});

test('orders layer admission while allowing aborts during unfinished tile work', async () => {
  const preparation = deferred();
  const tileCompletion = deferred();
  const calls = [];
  const worker = workerHarness(() => preparation.promise);
  worker.register('setLayers', async () => {
    calls.push('layers');
  });
  worker.register('loadTile', () => {
    calls.push('tile');
    return tileCompletion.promise;
  });
  worker.register('abortTile', async () => {
    calls.push('abort');
  });
  const layers = worker.send('setLayers', []);
  const tile = worker.send('loadTile', { type: 'external' });
  const abort = worker.send('abortTile', { type: 'external' });
  assert.deepEqual(calls, []);
  preparation.resolve();
  await layers;
  await abort;
  assert.deepEqual(calls, ['layers', 'tile', 'abort']);
  tileCompletion.resolve('complete');
  assert.equal(await tile, 'complete');
});

test('fails dependent admissions until a successful full replacement', async () => {
  let failure = true;
  const worker = workerHarness(async () => {
    if (failure) throw new Error('feature unavailable');
  });
  let calls = 0;
  worker.register('setLayers', async () => {});
  worker.register('loadTile', async () => {
    calls++;
  });
  await assert.rejects(worker.send('setLayers', []), /feature unavailable/);
  await assert.rejects(worker.send('loadTile', { type: 'external' }), /feature unavailable/);
  assert.equal(calls, 0);
  failure = false;
  await worker.send('setLayers', []);
  await worker.send('loadTile', { type: 'external' });
  assert.equal(calls, 1);
});

test('canceled preparation does not mutate layers or poison later admission', async () => {
  const preparation = deferred();
  const worker = workerHarness(() => preparation.promise);
  let mutations = 0;
  worker.register('setLayers', async () => {
    mutations++;
  });
  worker.register('loadTile', async () => 'tile');
  const controller = new AbortController();
  const pending = worker.send('setLayers', [], controller);
  controller.abort();
  preparation.resolve();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(await worker.send('loadTile', { type: 'external' }), 'tile');
  assert.equal(mutations, 0);
});

test('answers global and liveness messages while a map admission is pending', async () => {
  const preparation = deferred();
  const worker = workerHarness(() => preparation.promise);
  const calls = [];
  worker.register('setLayers', async () => {
    calls.push('layers');
  });
  for (const type of ['importScript', 'setReferrer', 'syncRTLPluginState', 'ping']) {
    worker.register(type, async () => {
      calls.push(type);
      return type;
    });
  }
  const layers = worker.send('setLayers', []);
  for (const type of ['importScript', 'setReferrer', 'syncRTLPluginState', 'ping'])
    assert.equal(await worker.send(type, undefined), type);
  assert.deepEqual(calls, ['importScript', 'setReferrer', 'syncRTLPluginState', 'ping']);
  preparation.resolve();
  await layers;
  assert.deepEqual(calls.at(-1), 'layers');
});

test('an opaque-origin module worker resolves child imports beside its configured entry', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'lyra-worker-base-'));
  try {
    await writeFile(join(dir, 'signal.mjs'), 'export const signal = {};');
    await writeFile(join(dir, 'worker entry.mjs'), [
      "import { answer } from './child.mjs';",
      "import { signal } from './signal.mjs';",
      'signal.answer = answer;'
    ].join('\n'));
    const { signal } = await import(pathToFileURL(join(dir, 'signal.mjs')).href);
    await writeFile(join(dir, 'child.mjs'), 'export const answer = 42;');
    const id = join(upstream, 'src/util/web_worker.ts');
    const source = await readFile(id, 'utf8');
    const { code } = await completePlugin.transform(source, id);
    const emitted = javascript(code);
    const body = emitted.slice(emitted.indexOf('function isCrossOrigin('))
      .replace('export async function workerFactory', 'async function workerFactory')
      .replaceAll('import.meta.url', 'base');
    const base = pathToFileURL(join(dir, 'frame.html')).href;
    const urls = [];
    class ModuleWorker {
      constructor(url, options) {
        assert.equal(options.type, 'module');
        assert.equal(url, urls[0]);
        this.module = import(url);
      }
    }
    function createTrustedScriptURL(url) {
      urls.push(url);
      return url;
    }
    const factory = new Function(
      'globalThis', 'config', 'base', 'createTrustedScriptURL', 'Worker', 'fetch', body + '\nreturn workerFactory;'
    )(
      { origin: 'null', document: { baseURI: base } },
      { WORKER_URL: './worker entry.mjs' },
      base,
      createTrustedScriptURL,
      ModuleWorker,
      async (url) => new Response(await readFile(new URL(url, base)))
    );
    const worker = await factory();
    assert.match(urls[0], /^data:text\/javascript/);
    await worker.module;
    assert.equal(signal.answer, 42);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('the worker source gains no import of the build tooling', () => {
  for (const [path, code] of transformed) if (code) assert.doesNotMatch(code, /transform-utils|replaceExact/u, path);
});

test('synchronous throws in non-layer worker handlers reject their caller without poisoning map admission', async () => {
  const unhandled = [];
  const onUnhandled = reason => unhandled.push(reason);
  process.on('unhandledRejection', onUnhandled);
  try {
    const worker = workerHarness(async () => {});
    let shouldThrow = true;
    worker.register('loadTile', (_mapId, params) => {
      if (shouldThrow) throw new Error('bad external source');
      return `loaded:${params.source}`;
    });
    worker.register('updateLayers', async () => 'updated');
    await assert.rejects(worker.send('loadTile', { type: 'external', source: 'broken' }), /bad external source/);
    shouldThrow = false;
    assert.equal(await worker.send('loadTile', { type: 'external', source: 'healthy' }), 'loaded:healthy');
    assert.equal(await worker.send('updateLayers', { layers: [] }), 'updated');
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(unhandled, []);
  } finally {
    process.off('unhandledRejection', onUnhandled);
  }
});

test('synchronous throws in layer-index handlers still fail dependent admissions until recovery', async () => {
  const worker = workerHarness(async () => {});
  let failSet = true;
  worker.register('setLayers', () => {
    if (failSet) throw new Error('layer index failed');
  });
  worker.register('loadTile', () => 'tile');
  await assert.rejects(worker.send('setLayers', []), /layer index failed/);
  await assert.rejects(worker.send('loadTile', { type: 'external' }), /layer index failed/);
  failSet = false;
  await worker.send('setLayers', []);
  assert.equal(await worker.send('loadTile', { type: 'external' }), 'tile');
});

test('transient worker-source import failure does not poison unrelated sources or cleanup messages on the map', async () => {
  const source = javascript(transformed.get('source/worker.ts'))
    .replace(/^import[\s\S]*?;\n/gm, '')
    .replace('export default class Worker', 'class Worker')
    .replace(
      /import\(['"]\.\/geojson_worker_source\.ts['"]\)\.then\([\s\S]*?GeoJSONWorkerSource\)/,
      'loadGeojson()'
    )
    .replace(
      /import\(['"]\.\/vector_tile_worker_source\.ts['"]\)\.then\([\s\S]*?VectorTileWorkerSource\)/,
      'loadVector()'
    );
  assert.equal(source.includes('geojson_worker_source'), false);
  assert.equal(source.includes('vector_tile_worker_source'), false);
  const names = [
    'importScript', 'setReferrer', 'syncRTLPluginState', 'ping',
    'setLayers', 'updateLayers', 'removeMap', 'removeSource', 'setImages',
    'loadDEMTile', 'removeDEMTile', 'loadTile', 'reloadTile', 'abortTile', 'removeTile',
    'loadData', 'getClusterExpansionZoom', 'getClusterChildren', 'getClusterLeaves'
  ];
  const messageTypes = Object.fromEntries(names.map((name) => [name, name]));
  let failGeojson = true;
  const Worker = new Function('prepareStyleLayers', 'MessageType', 'isWorker', 'self', 'loadGeojson', 'loadVector', `${source}\nreturn Worker;`)(
    async () => {},
    messageTypes,
    () => false,
    {},
    async () => {
      if (failGeojson) throw new Error('transient geojson chunk failure');
      return class GeoJSONStub {};
    },
    async () => class VectorStub {}
  );
  const handlers = new Map();
  const worker = Object.assign(Object.create(Worker.prototype), {
    featureAdmissions: new Map(),
    actor: { registerMessageHandler(type, handler) { handlers.set(type, handler); } }
  });
  worker.register = (type, handler) => worker._registerFeatureHandler(type, handler);
  worker.send = (type, params, controller = new AbortController()) => handlers.get(type)('map', params, controller);
  worker.register('loadTile', (_mapId, params) => `tile:${params.type}`);
  worker.register('abortTile', (_mapId, params) => `abort:${params.type}`);
  worker.register('removeSource', (_mapId, params) => `removed:${params.source}`);
  worker.register('setImages', () => 'images-ok');

  await assert.rejects(worker.send('loadTile', { type: 'geojson' }), /transient geojson chunk failure/);
  // Cleanup and unrelated healthy sources must NOT be poisoned by the transient geojson failure.
  assert.equal(await worker.send('abortTile', { type: 'vector' }), 'abort:vector');
  assert.equal(await worker.send('removeSource', { source: 'geo' }), 'removed:geo');
  assert.equal(await worker.send('setImages', []), 'images-ok');
  assert.equal(await worker.send('loadTile', { type: 'vector' }), 'tile:vector');
  // Once the transient import recovers, retrying geojson succeeds too.
  failGeojson = false;
  assert.equal(await worker.send('loadTile', { type: 'geojson' }), 'tile:geojson');
});

test('cleanup messages still execute when a prior setLayers failed', async () => {
  const worker = workerHarness(async () => { throw new Error('layers broken'); });
  worker.register('setLayers', async () => {});
  worker.register('abortTile', async () => 'aborted');
  worker.register('removeTile', async () => 'removed-tile');
  worker.register('removeSource', async () => 'removed-source');
  await assert.rejects(worker.send('setLayers', []), /layers broken/);
  assert.equal(await worker.send('abortTile', { type: 'external' }), 'aborted');
  assert.equal(await worker.send('removeTile', { type: 'external' }), 'removed-tile');
  assert.equal(await worker.send('removeSource', { source: 's' }), 'removed-source');
});

test('worker maps use null prototypes to avoid Object.prototype collisions and __proto__ mutation', () => {
  const source = javascript(transformed.get('source/worker.ts'))
    .replace(/^import[\s\S]*?;\n/gm, '')
    .replace('export default class Worker', 'class Worker');
  const names = [
    'prepareFeatures', 'importScript', 'setReferrer', 'syncRTLPluginState', 'ping',
    'setLayers', 'updateLayers', 'updateGlobalState', 'removeMap', 'removeSource', 'setImages',
    'loadDEMTile', 'removeDEMTile', 'loadTile', 'reloadTile', 'abortTile', 'removeTile',
    'loadData', 'getClusterExpansionZoom', 'getClusterChildren', 'getClusterLeaves'
  ];
  const messageTypes = Object.fromEntries(names.map((name) => [name, name]));
  const handlers = new Map();
  class FakeActor {
    registerMessageHandler(type, handler) { handlers.set(type, handler); }
    sendAsync() { return Promise.resolve(); }
  }
  const Worker = new Function(
    'Actor', 'StyleLayerIndex', 'setProjectionHandler', 'rtlWorkerPlugin', 'addProtocol', 'removeProtocol',
    'makeRequest', 'prepareStyleLayers', 'MessageType', 'isWorker', 'self',
    `${source}\nreturn Worker;`
  )(
    FakeActor, class { replace() {} update() {} }, () => {}, { setMethods() {} }, () => {}, () => {},
    () => {}, async () => {}, messageTypes, () => false, {}
  );
  const scope = {};
  const instance = new Worker(scope);
  for (const field of ['layerIndexes', 'availableImages', 'workerSources', 'demWorkerSources', 'externalWorkerSourceTypes']) {
    assert.equal(Object.getPrototypeOf(instance[field]), null, `${field} must have null prototype`);
  }
  const globalState = instance._getGlobalState('map-1');
  assert.equal(Object.getPrototypeOf(globalState), null, 'globalState must have null prototype');
  const hostile = JSON.parse('{"__proto__":{"polluted":1},"theme":"dark"}');
  return handlers.get('updateGlobalState')('map-1', hostile).then(() => {
    assert.equal(({}).polluted, undefined);
    assert.equal(Object.getPrototypeOf(globalState), null);
    assert.deepEqual(globalState.__proto__, { polluted: 1 });
    assert.equal(globalState.theme, 'dark');
    // Calling removeSource with 'toString' must not hit Object.prototype.toString.
    return handlers.get('removeSource')('map-1', { type: 'toString', source: 'valueOf' });
  });
});
