import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import { join } from 'node:path';
import test from 'node:test';
import { completePlugin, src, virtual } from '../scripts/complete-transform.mjs';

/**
 * Runs the generated lazy registry of a pinned upstream module with its dynamic imports served by
 * the test. `modules` maps a module suffix to what that import resolves to (or rejects with);
 * `loads` records every import in order. Default imports of generated shader text are stubbed.
 */
async function instantiate(relative, names, modules = {}, loads = [], globals = {}) {
  const id = join(src, relative);
  const original = await readFile(id, 'utf8');
  const generated = (await completePlugin.transform(original, id))?.code ?? original;
  const defaults = [...generated.matchAll(/^import (\w+) from "[^"]+";$/gmu)].map((match) => match[1]);
  const body = stripTypeScriptTypes(generated, { mode: 'transform' })
    .replace(/^import[\s\S]*?;\n/gmu, '')
    .replace(/\bexport\s+/gu, '')
    .replace(/\bimport\(/gu, 'loadModule(');
  const bindings = relative === 'style/create_style_layer.ts'
    ? { prepareBuckets: async () => {}, ...await instantiate('style/create_worker_style_layer.ts', ['workerLayerLoaders', 'createWorkerStyleLayer'], modules, loads), ...globals }
    : globals;
  const loadModule = async (path) => {
    loads.push(path);
    const key = Object.keys(modules).find((suffix) => path.endsWith(suffix));
    assert.ok(key, `unexpected import of ${path}`);
    const module = typeof modules[key] === 'function' ? modules[key]() : modules[key];
    if (module instanceof Error) throw module;
    return module;
  };
  const exports = new Function('loadModule', ...Object.keys(bindings), ...defaults, `${body}\nreturn {${names.join(',')}};`)(loadModule, ...Object.values(bindings), ...defaults);
  return { ...exports, loads };
}

/** A module whose named exports are classes, so that families can be told apart. */
const classes = (...names) => Object.fromEntries(names.map((name) => [name, { [name]: class { constructor(layer) { this.layer = layer; } } }[name]]));
const layerModules = {
  'circle_style_layer.ts': classes('CircleStyleLayer'),
  'fill_style_layer.ts': classes('FillStyleLayer'),
  'line_style_layer.ts': classes('LineStyleLayer'),
  'custom_style_layer.ts': classes('CustomStyleLayer'),
};
const inheritedNames = ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf'];

test('layer families load once, on request, and layers need their family prepared', async () => {
  const registry = await instantiate('style/create_style_layer.ts', ['prepareStyleLayers', 'createStyleLayer'], layerModules);
  assert.throws(() => registry.createStyleLayer({ type: 'circle', id: 'dots' }, {}), TypeError, 'native construction before preparation fails');
  await registry.prepareStyleLayers(['circle', 'circle']);
  assert.deepEqual(registry.loads, ['./style_layer/circle_style_layer.ts']);
  const layer = registry.createStyleLayer({ type: 'circle', id: 'dots' }, { theme: 'dark' });
  assert.equal(layer.constructor.name, 'CircleStyleLayer');
  assert.deepEqual(layer.layer, { type: 'circle', id: 'dots' });
  await registry.prepareStyleLayers(['circle']);
  assert.equal(registry.loads.length, 1, 'a prepared family is never imported again');
  assert.throws(() => registry.createStyleLayer({ type: 'fill', id: 'area' }, {}), TypeError, 'other families stay unloaded');
});

test('layer descriptors and type names prepare the same families, and concurrent requests share an import', async () => {
  const registry = await instantiate('style/create_style_layer.ts', ['prepareStyleLayers', 'createStyleLayer'], layerModules);
  await Promise.all([
    registry.prepareStyleLayers([{ type: 'fill', id: 'a' }, 'line', { type: 'fill', id: 'b' }]),
    registry.prepareStyleLayers(['fill']),
    registry.prepareStyleLayers([]),
  ]);
  assert.deepEqual(registry.loads.map((path) => path.split('/').at(-1)).sort(), ['fill_style_layer.ts', 'line_style_layer.ts']);
  assert.equal(registry.createStyleLayer({ type: 'line', id: 'path' }, {}).constructor.name, 'LineStyleLayer');
  await registry.prepareStyleLayers([{ type: 'custom', id: 'user', render() {} }]);
  assert.equal(registry.createStyleLayer({ type: 'custom', id: 'user' }, {}).constructor.name, 'CustomStyleLayer');
});

test('unknown layer types are refused, including names every object inherits', async () => {
  const registry = await instantiate('style/create_style_layer.ts', ['prepareStyleLayers'], layerModules);
  for (const name of ['bogus', ...inheritedNames]) {
    await assert.rejects(registry.prepareStyleLayers([name]), { message: `Unknown feature ${name}` });
    await assert.rejects(registry.prepareStyleLayers([{ type: name }]), { message: `Unknown feature ${name}` });
  }
  assert.deepEqual(registry.loads, [], 'nothing is imported for a refused type');
});

test('a failed layer import is reported, is not remembered, and leaves other families usable', async () => {
  let failing = true;
  const registry = await instantiate('style/create_style_layer.ts', ['prepareStyleLayers', 'createStyleLayer'], {
    ...layerModules,
    'line_style_layer.ts': () => (failing ? new Error('offline') : layerModules['line_style_layer.ts']),
  });
  await assert.rejects(registry.prepareStyleLayers(['line']), { message: 'offline' });
  await registry.prepareStyleLayers(['circle']);
  failing = false;
  await registry.prepareStyleLayers(['line']);
  assert.equal(registry.loads.filter((path) => path.endsWith('line_style_layer.ts')).length, 2, 'the failed import was retried');
  assert.equal(registry.createStyleLayer({ type: 'line', id: 'path' }, {}).constructor.name, 'LineStyleLayer');
});

const sourceModules = {
  'geojson_source.ts': classes('GeoJSONSource'),
  'vector_tile_source.ts': classes('VectorTileSource'),
  'raster_dem_tile_source.ts': classes('RasterDEMTileSource'),
};

test('source families load once, on request', async () => {
  const registry = await instantiate('source/source.ts', ['prepareSources', 'addSourceType'], sourceModules);
  await Promise.all([registry.prepareSources(['geojson', 'vector']), registry.prepareSources(['geojson'])]);
  await registry.prepareSources(['raster-dem', 'vector']);
  assert.deepEqual(registry.loads.map((path) => path.split('/').at(-1)).sort(),
    ['geojson_source.ts', 'raster_dem_tile_source.ts', 'vector_tile_source.ts']);
});

test('custom source types need no import, and inherited names never count as registered types', async () => {
  const registry = await instantiate('source/source.ts', ['prepareSources', 'addSourceType'], sourceModules);
  await assert.rejects(registry.prepareSources(['heatgrid']), { message: 'Unknown feature heatgrid' });
  await registry.addSourceType('heatgrid', class HeatGrid {});
  await registry.prepareSources(['heatgrid']);
  assert.deepEqual(registry.loads, [], 'a registered class is used as is');
  await assert.rejects(registry.addSourceType('heatgrid', class Duplicate {}), { message: 'A source type called "heatgrid" already exists.' });
  for (const name of ['bogus', ...inheritedNames]) {
    await assert.rejects(registry.prepareSources([name]), { message: `Unknown feature ${name}` });
  }
});

test('a failed source import is not remembered', async () => {
  let failing = true;
  const registry = await instantiate('source/source.ts', ['prepareSources'], {
    'geojson_source.ts': () => (failing ? new Error('offline') : sourceModules['geojson_source.ts']),
  });
  await assert.rejects(registry.prepareSources(['geojson']), { message: 'offline' });
  failing = false;
  await registry.prepareSources(['geojson']);
  await registry.prepareSources(['geojson']);
  assert.equal(registry.loads.length, 2);
});

test('drawing functions arrive with their layer type, after the always-needed debug, terrain, fog and sky modules', async () => {
  // Any named export exists as a function that knows its name; `then` must stay absent so the module is not a thenable.
  const drawing = new Proxy({}, { get: (_target, name) => (typeof name === 'string' && name !== 'then' ? Object.assign(() => name, { named: name }) : undefined) });
  const registry = await instantiate('webgl/draw/index.ts', ['prepareDraws', 'webglDrawFunctions'], {
    'draw_debug.ts': drawing, 'draw_terrain.ts': drawing, 'draw_sky.ts': drawing, 'draw_fog.ts': drawing, 'draw_circle.ts': drawing, 'draw_fill.ts': drawing,
  });
  assert.deepEqual(Object.keys(registry.webglDrawFunctions), []);
  await registry.prepareDraws([]);
  assert.deepEqual(registry.loads.map((path) => path.slice(2)).sort(), ['draw_debug.ts', 'draw_fog.ts', 'draw_sky.ts', 'draw_terrain.ts']);
  assert.deepEqual(Object.keys(registry.webglDrawFunctions).sort(), ['atmosphere', 'debug', 'debugPadding', 'fog', 'sky', 'terrainDepth']);
  await registry.prepareDraws(['circle', 'fill', 'circle', 'unknown-type']);
  assert.equal(registry.webglDrawFunctions.circle.named, 'drawCircles');
  assert.equal(registry.webglDrawFunctions.fill.named, 'drawFill');
  assert.equal(registry.loads.filter((path) => path === './draw_circle.ts').length, 1);
});

// Every type name the renderer accepts, with the upstream module and class that implement it. A
// wrong type name builds fine and only fails when that family is first used in a browser.
const layerFamilies = {
  circle: ['circle_style_layer.ts', 'CircleStyleLayer'],
  heatmap: ['heatmap_style_layer.ts', 'HeatmapStyleLayer'],
  hillshade: ['hillshade_style_layer.ts', 'HillshadeStyleLayer'],
  'color-relief': ['color_relief_style_layer.ts', 'ColorReliefStyleLayer'],
  fill: ['fill_style_layer.ts', 'FillStyleLayer'],
  'fill-extrusion': ['fill_extrusion_style_layer.ts', 'FillExtrusionStyleLayer'],
  line: ['line_style_layer.ts', 'LineStyleLayer'],
  symbol: ['symbol_style_layer.ts', 'SymbolStyleLayer'],
  background: ['background_style_layer.ts', 'BackgroundStyleLayer'],
  raster: ['raster_style_layer.ts', 'RasterStyleLayer'],
  custom: ['custom_style_layer.ts', 'CustomStyleLayer'],
};
const sourceFamilies = {
  vector: ['vector_tile_source.ts', 'VectorTileSource'],
  raster: ['raster_tile_source.ts', 'RasterTileSource'],
  'raster-dem': ['raster_dem_tile_source.ts', 'RasterDEMTileSource'],
  geojson: ['geojson_source.ts', 'GeoJSONSource'],
  video: ['video_source.ts', 'VideoSource'],
  image: ['image_source.ts', 'ImageSource'],
  canvas: ['canvas_source.ts', 'CanvasSource'],
};
const modulesOf = (families) => Object.fromEntries(Object.values(families).map(([file, name]) => [file, classes(name)]));

test('each layer type name loads exactly its own upstream module and builds its own class', async () => {
  for (const [type, [file, className]] of Object.entries(layerFamilies)) {
    const registry = await instantiate('style/create_style_layer.ts', ['prepareStyleLayers', 'createStyleLayer'], modulesOf(layerFamilies));
    await registry.prepareStyleLayers([type]);
    assert.deepEqual(registry.loads, [`./style_layer/${file}`], type);
    assert.equal(registry.createStyleLayer({ type, id: 'one' }, {}).constructor.name, className, type);
  }
});

test('each source type name loads exactly its own upstream module', async () => {
  for (const [type, [file]] of Object.entries(sourceFamilies)) {
    const registry = await instantiate('source/source.ts', ['prepareSources'], modulesOf(sourceFamilies));
    await registry.prepareSources([type]);
    assert.deepEqual(registry.loads.map((path) => path.split('/').at(-1)), [file], type);
  }
});

test('each drawing function is published under its renderer key once its layer type is prepared', async () => {
  const drawing = new Proxy({}, { get: (_target, name) => (typeof name === 'string' && name !== 'then' ? Object.assign(() => name, { named: name }) : undefined) });
  const draws = {
    symbol: ['draw_symbol.ts', 'drawSymbols', 'symbol'],
    circle: ['draw_circle.ts', 'drawCircles', 'circle'],
    heatmap: ['draw_heatmap.ts', 'drawHeatmap', 'heatmap'],
    line: ['draw_line.ts', 'drawLine', 'line'],
    fill: ['draw_fill.ts', 'drawFill', 'fill'],
    'fill-extrusion': ['draw_fill_extrusion.ts', 'drawFillExtrusion', 'fillExtrusion'],
    hillshade: ['draw_hillshade.ts', 'drawHillshade', 'hillshade'],
    'color-relief': ['draw_color_relief.ts', 'drawColorRelief', 'colorRelief'],
    raster: ['draw_raster.ts', 'drawRaster', 'raster'],
    background: ['draw_background.ts', 'drawBackground', 'background'],
    custom: ['draw_custom.ts', 'drawCustom', 'custom'],
  };
  const modules = Object.fromEntries(['draw_debug.ts', 'draw_terrain.ts', 'draw_sky.ts', 'draw_fog.ts', ...Object.values(draws).map(([file]) => file)].map((file) => [file, drawing]));
  for (const [type, [file, fn, key]] of Object.entries(draws)) {
    const registry = await instantiate('webgl/draw/index.ts', ['prepareDraws', 'webglDrawFunctions'], modules);
    await registry.prepareDraws([type]);
    assert.ok(registry.loads.includes(`./${file}`), `${type} loads ${file}`);
    assert.equal(registry.webglDrawFunctions[key]?.named, fn, `${type} publishes ${fn} as ${key}`);
  }
});

test('shader programs of a family join the shared table once, and unknown groups are ignored', async () => {
  const program = (name) => ({ default: { [name]: { fragmentSource: `${name} fragment` } } });
  const registry = await instantiate('shaders/shaders.ts', ['prepareShaders', 'shaders'], {
    'shader-symbol.ts': program('symbolIcon'), 'shader-sky.ts': program('sky'),
  });
  assert.deepEqual(Object.keys(registry.shaders).sort(), ['clippingMask', 'depth', 'prelude', 'projectionMercator'], 'core programs need no import');
  await Promise.all([registry.prepareShaders(['symbol', 'unknown']), registry.prepareShaders(['symbol'])]);
  assert.equal(registry.shaders.symbolIcon.fragmentSource, 'symbolIcon fragment');
  assert.equal(registry.shaders.sky, undefined, 'unrequested families stay unloaded');
  await registry.prepareShaders(['symbol', 'sky']);
  assert.equal(registry.shaders.sky.fragmentSource, 'sky fragment');
  assert.equal(registry.loads.length, 2);
});

test('uniform setters of a family join the shared table once, and a failed import can be retried', async () => {
  let failing = true;
  const family = () => (failing ? new Error('offline') : { default: { circle: () => ({ opacity: 1 }) } });
  const registry = await instantiate('webgl/program/program_uniforms.ts', ['prepareUniforms', 'programUniforms'], { 'uniform-circle.ts': family });
  assert.deepEqual(Object.keys(registry.programUniforms).sort(), ['clippingMask', 'depth']);
  await assert.rejects(registry.prepareUniforms(['circle']), { message: 'offline' });
  failing = false;
  await registry.prepareUniforms(['circle', 'circle', 'unknown']);
  await registry.prepareUniforms(['circle']);
  assert.deepEqual(registry.programUniforms.circle(), { opacity: 1 });
  assert.equal(registry.loads.length, 2);
});

test('globe and vertical perspective modules load together, once, and never for the mercator default', async () => {
  let cameraPreparations = 0;
  const registry = await instantiate('geo/projection/projection_factory.ts', ['prepareProjection'], {
    'globe_projection.ts': classes('GlobeProjection'),
    'vertical_perspective_projection.ts': classes('VerticalPerspectiveProjection'),
    'globe-camera.ts': { installGlobeCamera() { cameraPreparations++; } },
    'globe_camera_math.ts': {}, 'vertical_perspective_camera_math.ts': {},
    'vertical_perspective_camera_motions.ts': {}, 'vertical_perspective_camera_solver.ts': {},
  });
  await registry.prepareProjection('mercator');
  assert.deepEqual(registry.loads, []);
  await Promise.all([registry.prepareProjection('globe'), registry.prepareProjection('vertical-perspective')]);
  await registry.prepareProjection('globe');
  assert.equal(cameraPreparations, 1);
  assert.equal(registry.loads.length, 7);
});

test('loading Mercator camera math before preparation preserves live constructors for both globe projections', async () => {
  const sourceUrl = code => 'data:text/javascript,' + encodeURIComponent(code);
  const urlFor = (code, modules) => sourceUrl(code.replace(/(['"])([^'"]+\.ts)\1/gu, (_match, _quote, path) => {
    const name = path.split('/').at(-1);
    assert.ok(Object.hasOwn(modules, name), name);
    return JSON.stringify(modules[name]);
  }));
  const cameraModule = join(src, 'modular/globe-camera.ts');
  const cameraUrl = sourceUrl(virtual.get(cameraModule));
  const id = join(src, 'camera/camera_math_factory.ts');
  const { code } = await completePlugin.transform(await readFile(id, 'utf8'), id);
  const factoryUrl = urlFor(stripTypeScriptTypes(code, { mode: 'transform' }), {
    'globe-camera.ts': cameraUrl,
    'mercator_camera_math.ts': sourceUrl('export class MercatorCameraMath {}'),
  });
  const { getCameraMath } = await import(factoryUrl);
  const mercator = getCameraMath({ projection: 'mercator' });
  assert.equal(mercator.constructor.name, 'MercatorCameraMath');
  const camera = await import(cameraUrl);
  assert.equal(camera.GlobeCameraMath, undefined);
  const projection = await instantiate('geo/projection/projection_factory.ts', ['prepareProjection'], {
    'globe_projection.ts': classes('GlobeProjection'),
    'vertical_perspective_projection.ts': classes('VerticalPerspectiveProjection'),
    'globe-camera.ts': camera,
    'globe_camera_math.ts': { GlobeCameraMath: class {
      constructor(mercator, vertical) { Object.assign(this, { mercator, vertical }); }
    } },
    'vertical_perspective_camera_math.ts': classes('VerticalPerspectiveCameraMath'),
    'vertical_perspective_camera_motions.ts': classes('VerticalPerspectiveCameraMotions'),
    'vertical_perspective_camera_solver.ts': classes('VerticalPerspectiveCameraSolver'),
  });
  await projection.prepareProjection('globe');
  const vertical = getCameraMath({ projection: 'vertical-perspective' });
  const globe = getCameraMath({ projection: 'globe' });
  assert.ok(vertical instanceof camera.VerticalPerspectiveCameraMath);
  assert.ok(globe instanceof camera.GlobeCameraMath);
  assert.equal(globe.mercator, mercator);
  assert.equal(globe.vertical, vertical);
  assert.equal(getCameraMath({ projection: 'globe' }), globe);
});

// Bucket classes hold the geometry of a layer type; their builders lay it out and run in the worker only.
const bucketFamilies = {
  circle: ['circle_bucket', 'CircleBucket', 'CircleBucketBuilder'],
  fill: ['fill_bucket', 'FillBucket', 'FillBucketBuilder'],
  'fill-extrusion': ['fill_extrusion_bucket', 'FillExtrusionBucket', 'FillExtrusionBucketBuilder'],
  heatmap: ['heatmap_bucket', 'HeatmapBucket', 'CircleBucketBuilder'],
  line: ['line_bucket', 'LineBucket', 'LineBucketBuilder'],
  symbol: ['symbol_bucket', 'SymbolBucket', 'SymbolBucketBuilder'],
};

test('each layer type loads its own bucket class and makes it known to the worker transfer', async () => {
  for (const [type, [file, name]] of Object.entries(bucketFamilies)) {
    const registered = [];
    const module = classes(name);
    const registry = await instantiate('data/bucket.ts', ['prepareBuckets'], { [`${file}.ts`]: module }, [], {
      register: (...entry) => registered.push(entry),
    });
    assert.deepEqual(registered, [], 'nothing is registered before it is needed');
    await Promise.all([registry.prepareBuckets([type, { type, id: 'one' }]), registry.prepareBuckets([type])]);
    assert.deepEqual(registry.loads, [`./bucket/${file}.ts`], type);
    assert.equal(registered.length, 1, type);
    assert.equal(registered[0][0], name);
    assert.equal(registered[0][1], module[name]);
    assert.ok(registered[0][2].omit.includes('layers'), 'layers never travel with the geometry');
  }
});

test('layer types without geometry load no bucket, and a failed bucket import is retried', async () => {
  let failing = true;
  const registered = [];
  const registry = await instantiate('data/bucket.ts', ['prepareBuckets'], {
    'line_bucket.ts': () => (failing ? new Error('offline') : classes('LineBucket')),
  }, [], { register: (name) => registered.push(name) });
  await registry.prepareBuckets(['background', 'raster', 'custom', ...inheritedNames]);
  assert.deepEqual(registry.loads, []);
  await assert.rejects(registry.prepareBuckets(['line']), { message: 'offline' });
  failing = false;
  await registry.prepareBuckets(['line']);
  assert.deepEqual(registered, ['LineBucket']);
});

test('preparing a layer type waits for its bucket class', async () => {
  const order = [];
  const registry = await instantiate('style/create_style_layer.ts', ['prepareStyleLayers'], layerModules, [], {
    prepareBuckets: async (types) => { await new Promise((resolve) => setTimeout(resolve, 5)); order.push(types); },
  });
  await registry.prepareStyleLayers(['circle']);
  assert.deepEqual(order, [['circle']]);
});

test('a worker loads the builder of each layer type together with its layer class', async () => {
  for (const [type, [, bucketName, builderName]] of Object.entries(bucketFamilies)) {
    const prepared = [];
    const file = `${builderName.replace(/(?!^)[A-Z]/gu, '_$&').toLowerCase()}.ts`;
    const registry = await instantiate('data/bucket/create_bucket_builder.ts', ['prepareWorkerLayers', 'createBucketBuilder'], {
      [file]: classes(builderName),
    }, [], { prepareStyleLayers: async (layers) => { prepared.push(layers); }, ...classes(bucketName) });
    const layers = [{ type, id: 'one' }];
    await registry.prepareWorkerLayers(layers);
    await registry.prepareWorkerLayers(layers);
    assert.deepEqual(prepared, [layers, layers]);
    assert.deepEqual(registry.loads, [`./${file}`], type);
    const builder = registry.createBucketBuilder({ layers });
    assert.equal(builder.constructor.name, builderName);
    assert.equal(builder.layer.constructor.name, bucketName);
  }
});
