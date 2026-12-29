import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import { join } from 'node:path';
import test from 'node:test';
import { basePlugin } from '../scripts/base-transform.mjs';
import { changed, completePlugin, src, virtual } from '../scripts/complete-transform.mjs';
import { createPreparationRuntime } from '../scripts/preparation-runtime.mjs';
import { relativeSourcePath } from '../scripts/transform-utils.mjs';
import { COMPLETE_TRANSFORM_SOURCE_FILES, upstreamModules } from './pinned-upstream.mjs';

const read = (relative) => readFile(join(src, relative), 'utf8');
const strip = (code) => stripTypeScriptTypes(code, { mode: 'transform' });
const shaderFamilies = ['globe', 'background', 'circle', 'heatmap', 'symbol', 'color-relief', 'debug', 'fill',
  'fill-extrusion', 'hillshade', 'line', 'layer-composite', 'raster', 'terrain', 'sky'];
const uniformFamilies = shaderFamilies.filter((name) => name !== 'globe');

// Drives the plugin over the whole pinned tree once; every test that needs its results awaits it.
let driven;
function drive() {
  driven ??= (async () => {
    const rewritten = new Map();
    const modules = await upstreamModules();
    assert.ok(modules.length > 600, 'the pinned tree has several hundred modules');
    for (const relative of modules) {
      const original = await read(relative);
      const result = await completePlugin.transform(original, join(src, relative));
      if (result === undefined) continue;
      assert.notEqual(result.code, original, `${relative} is reported only when it changes`);
      rewritten.set(relative, { original, code: result.code });
    }
    return rewritten;
  })();
  return driven;
}

test('rewrites exactly the reviewed set of upstream modules and leaves the rest untouched', async () => {
  const rewritten = await drive();
  assert.deepEqual([...rewritten.keys()].sort(), COMPLETE_TRANSFORM_SOURCE_FILES);
  assert.deepEqual([...changed.keys()].sort(), COMPLETE_TRANSFORM_SOURCE_FILES);
  for (const [relative, { original, code }] of rewritten) {
    assert.deepEqual(changed.get(relative), { original: Buffer.byteLength(original), transformed: Buffer.byteLength(code) });
  }
});

test('every rewritten module is valid once types are stripped', async () => {
  for (const [relative, { code }] of await drive()) {
    assert.doesNotThrow(() => strip(code), relative);
  }
});

test('generates one lazy module per runtime, preparation, shader and uniform family', async () => {
  await drive();
  const generated = [...virtual.keys()].map((id) => id.slice(join(src, 'modular').length + 1)).sort();
  const expected = ['globe-camera.ts', 'prepare.ts', 'runtime.ts',
    ...shaderFamilies.map((name) => `shader-${name}.ts`), ...uniformFamilies.map((name) => `uniform-${name}.ts`)].sort();
  assert.deepEqual(generated, expected);
  for (const [id, code] of virtual) {
    assert.doesNotThrow(() => strip(code), id);
    assert.doesNotMatch(code, /<\/script>/iu, 'generated text stays safe inside script elements');
  }
});

test('generated shader and uniform families carry only their own programs', async () => {
  await drive();
  const module = (name) => virtual.get(join(src, 'modular', `${name}.ts`));
  assert.match(module('shader-symbol'), /symbolIcon:prepare\(/u);
  assert.match(module('shader-symbol'), /collisionBox:prepare\(/u);
  assert.doesNotMatch(module('shader-symbol'), /circle:prepare\(/u);
  assert.match(module('shader-globe'), /projectionGlobe:prepare\(/u);
  assert.match(module('uniform-circle'), /circle:circleUniforms/u);
  assert.doesNotMatch(module('uniform-circle'), /symbolIcon:/u);
  assert.match(module('uniform-sky'), /sky:skyUniforms/u);
  assert.match(module('shader-sky'), /fog:prepare\(/u);
  assert.match(module('uniform-sky'), /fog:fogUniforms/u);
  assert.match(module('uniform-symbol'), /collisionBox:emptyUniforms/u);
  assert.match(module('uniform-symbol'), /const emptyUniforms=/u, 'a family module defines the empty uniform factory it uses');
});

test('lazy loaders mention only modules inside the pinned source tree', async () => {
  for (const [relative, { code }] of await drive()) {
    for (const [, path] of code.matchAll(/import\(("(?:[^"\\]|\\.)*")\)/gu)) {
      const target = JSON.parse(path);
      assert.ok(target.startsWith('./') || target.startsWith('../') || target.startsWith(src), `${relative} loads ${target}`);
    }
  }
});

test('virtual modules are resolved and loaded by identity and are never transformed', async () => {
  await drive();
  const [id] = virtual.keys();
  assert.equal(completePlugin.resolveId(id), id);
  assert.equal(completePlugin.resolveId('./unrelated.ts'), undefined);
  assert.equal(completePlugin.load(id), virtual.get(id));
  assert.equal(completePlugin.load(join(src, 'ui/map.ts')), undefined);
  assert.equal(await completePlugin.transform('export const value = 1;', id), undefined);
});

test('modules outside the pinned source tree are not transformed', async () => {
  assert.equal(await completePlugin.transform('export const value = 1;', '/elsewhere/ui/map.ts'), undefined);
  assert.equal(await basePlugin.transform('export const value = 1;', '/elsewhere/ui/map.ts'), undefined);
  assert.equal(await completePlugin.transform('export const value = 1;', join(src, 'util/unrelated.ts')), undefined);
});

// Each entry removes one reviewed anchor from a pinned module; the patch must refuse the result.
const anchors = [
  ['util/web_worker.ts', 'createWorker(await fetchAsDataUrl(url), asModule)'],
  ['util/config.ts', '    REGISTERED_PROTOCOLS: {},'],
  ['source/protocol_crud.ts', "    return config.REGISTERED_PROTOCOLS[url.substring(0, url.indexOf('://'))];"],
  ['data/bucket.ts', "import {SymbolBucket} from './bucket/symbol_bucket.ts';"],
  ['data/bucket.ts', "register('SymbolBucket', SymbolBucket, {"],
  ['data/bucket.ts', 'export {CircleBucket, FillBucket, FillExtrusionBucket, HeatmapBucket, LineBucket, SymbolBucket};'],
  ['data/bucket/create_bucket_builder.ts', "import {SymbolBucketBuilder} from './symbol_bucket_builder.ts';"],
  ['tile/tile.ts', 'bucket instanceof SymbolBucket'],
  ['style/style.ts', "import {PauseablePlacement} from './pauseable_placement.ts';"],
  ['style/style.ts', 'this.crossTileSymbolIndex = new CrossTileSymbolIndex();'],
  ['style/style.ts', 'private _detach(): void {'],
  ['ui/map.ts', 'remove(): void {'],
  ['ui/map.ts', '_contextLost = (event: WebGLContextEvent): void => {'],
  ['util/worker_pool.ts', 'const workersPromise = this.workersPromise = Promise.all(promises);'],
  ['util/actor.ts', 'this.target.postMessage(messageToPost, {transfer: buffers});'],
  ['source/geojson_source.ts', 'this.actorPromise.then(actor => actor.sendAsync({type: MessageType.removeSource, data: {type: this.type, source: this.id}}));'],
  ['tile/tile_manager.ts', '    _unloadTile(tile: Tile): void {\n        if (this._source.unloadTile)\n            this._source.unloadTile(tile);\n    }\n\n    _abortTile(tile: Tile): void {\n        if (this._source.abortTile)\n            this._source.abortTile(tile);'],
  ['ui/map.ts', "import {Terrain} from '../render/terrain.ts';"],
  ['ui/map.ts', 'new Terrain('],
  ['ui/map.ts', 'this.style.placement.variableOffsets'],
  ['ui/map.ts', 'if (this.style.setState(style, options)) {'],
];
for (const [relative, anchor] of anchors) {
  test(`refuses ${relative} when the reviewed anchor ${JSON.stringify(anchor.slice(0, 40))} is missing`, async () => {
    const original = await read(relative);
    assert.ok(original.includes(anchor), 'the anchor exists in the pinned source');
    const result = completePlugin.transform(original.replace(anchor, '/* anchor removed */'), join(src, relative));
    await assert.rejects(result, (error) => error.message.startsWith('Patch mismatch') && error.message.includes(anchor.slice(0, 40)));
  });
}

for (const relative of ['util/config.ts', 'source/protocol_crud.ts', 'tile/tile.ts', 'ui/map.ts']) {
  test(`refuses ${relative} when a reviewed anchor appears twice`, async () => {
    const original = await read(relative);
    await assert.rejects(completePlugin.transform(`${original}\n${original}`, join(src, relative)), /^Error: Patch mismatch/u);
  });
}

test('refuses source/source.ts when the custom-source preparation anchor appears more than once', async () => {
  const original = await read('source/source.ts');
  const duplicate = `${original}\n// if(!Object.hasOwn(loaders,t))throw new Error('Unknown feature '+t);\n`;
  await assert.rejects(completePlugin.transform(duplicate, join(src, 'source/source.ts')), /^Error: Patch mismatch/u);
});

test('refuses the shader table when its shape or classification drifts', async () => {
  const id = join(src, 'shaders/shaders.ts');
  const original = await read('shaders/shaders.ts');
  await assert.rejects(completePlugin.transform('', id), /^Error: Shader table drift$/u);
  const entry = /^ {4}projectionGlobe: prepare\(projectionGlobeFrag, projectionGlobeVert\),\n/mu;
  assert.match(original, entry);
  await assert.rejects(completePlugin.transform(original.replace(entry, ''), id), /^Error: Shader entries 37$/u);
  const renamed = original.replace('    circle: prepare(', '    mystery: prepare(');
  await assert.rejects(completePlugin.transform(renamed, id), /^Error: Unclassified program mystery$/u);
});

test('refuses the uniform table when its shape or classification drifts', async () => {
  const id = join(src, 'webgl/program/program_uniforms.ts');
  const original = await read('webgl/program/program_uniforms.ts');
  await assert.rejects(completePlugin.transform('', id), /^Error: Uniform table drift$/u);
  const entry = /^ {4}collisionBox: emptyUniforms,\n/mu;
  assert.match(original, entry);
  await assert.rejects(completePlugin.transform(original.replace(entry, ''), id), /^Error: Uniform entries 34$/u);
  const renamed = original.replace('    circle: circleUniforms,', '    mystery: circleUniforms,');
  await assert.rejects(completePlugin.transform(renamed, id), /^Error: Unclassified program mystery$/u);
});

test('refuses the projection factory when its lazy imports drift', async () => {
  const id = join(src, 'geo/projection/projection_factory.ts');
  const original = await read('geo/projection/projection_factory.ts');
  const loaded = /^import \{(?:GlobeProjection|VerticalPerspectiveProjection)\} from '[^']+';\n/gmu;
  assert.equal(original.match(loaded).length, 2);
  await assert.rejects(completePlugin.transform(original.replace(loaded, ''), id), /^Error: Projection imports drift$/u);
});

test('imports that are not lazily registered classes or layer predicates stay as written', async () => {
  const original = "import {Other} from './other.ts';\nimport type {Shape} from './shape.ts';\nimport {isMysteryStyleLayer} from '../style/style_layer/mystery_style_layer.ts';\nexport const kept = 1;\n";
  const registry = await basePlugin.transform(original, join(src, 'style/create_style_layer.ts'));
  assert.ok(registry.code.startsWith(original), 'unmapped imports are not rewritten');
  assert.doesNotMatch(registry.code, /let Other;|let Shape;/u);
  assert.match(registry.code, /export async function prepareStyleLayers\(types\)/u, 'the registry itself is still appended');
  assert.equal(await basePlugin.transform(original, join(src, 'render/painter.ts')), undefined, 'nothing else changes outside the registries');
  const predicate = "import {isSymbolStyleLayer} from '../style/style_layer/symbol_style_layer.ts';\nexport const used = isSymbolStyleLayer;\n";
  const rewritten = await basePlugin.transform(predicate, join(src, 'render/painter.ts'));
  assert.equal(rewritten.code, 'const isSymbolStyleLayer=(layer)=>layer.type==="symbol";\nexport const used = isSymbolStyleLayer;\n');
});

test('a uniform table without the always-loaded programs generates an empty core table', async () => {
  await drive();
  const saved = new Map(virtual);
  try {
    const original = await read('webgl/program/program_uniforms.ts');
    const renamed = original.replace('    depth: emptyUniforms,', '    collisionDepth: emptyUniforms,')
      .replace('    clippingMask: emptyUniforms,', '    collisionMask: emptyUniforms,');
    assert.notEqual(renamed, original);
    const result = await completePlugin.transform(renamed, join(src, 'webgl/program/program_uniforms.ts'));
    assert.match(result.code, /export const programUniforms=\{\};/u);
    assert.match(virtual.get(join(src, 'modular/uniform-symbol.ts')), /collisionDepth:emptyUniforms/u, 'the programs join their own family');
  } finally {
    virtual.clear();
    for (const [id, code] of saved) virtual.set(id, code);
  }
});

test('relativeSourcePath normalizes path separators and rejects sibling prefixes or non-strings', () => {
  assert.equal(relativeSourcePath(join(src, 'ui', 'map.ts'), src), 'ui/map.ts');
  assert.equal(relativeSourcePath(`${src}/ui\\map.ts`, src), 'ui/map.ts');
  assert.equal(relativeSourcePath(`${src}2/ui/map.ts`, src), undefined);
  assert.equal(relativeSourcePath(src, src), undefined);
  assert.equal(relativeSourcePath(null, src), undefined);
});

test('transformed style replacement defers metadata updates until commit and avoids redundant style cloning', async () => {
  const rewritten = await drive();
  const mapCode = rewritten.get('ui/map.ts').code;
  const styleCode = rewritten.get('style/style.ts').code;
  // Failed async replacement/diff restores prior _styleUrl and _localIdeographFontFamily until commit.
  assert.match(mapCode, /this\._modularPendingMeta=\{url:this\._styleUrl,font:this\._localIdeographFontFamily\};/u);
  assert.match(mapCode, /if\(prevMeta\)\{this\._styleUrl=prevMeta\.url;this\._localIdeographFontFamily=prevMeta\.font;\}/u);
  assert.match(mapCode, /if\(prevMeta\)\{this\._styleUrl=nextUrl;this\._localIdeographFontFamily=nextFont;\}\s*this\._commitStyle\(state,\{\.\.\.options,transformStyle:undefined,modularPrepared:true\}\);/u);
  assert.match(mapCode, /if\(diffMeta&&this\.style===targetStyle\)\{admitted=true;this\._styleUrl=diffMeta\.nextUrl;this\._localIdeographFontFamily=diffMeta\.nextFont;\}/u);
  // Style._load skips redundant cloning when prepareReplacement already produced a fresh snapshot.
  assert.match(styleCode, /if\(!options\.modularPrepared&&nextState!==this\._modularSnapshot\)nextState=snapshotStyle\(nextState\);/u);
  const setStateStart = styleCode.indexOf('async setState(');
  const setStateSnippet = styleCode.slice(setStateStart, setStateStart + 600);
  assert.doesNotMatch(setStateSnippet, /nextState = clone\(nextState\);/u);
  // Narrowed package.json#sideEffects excludes scene modules and root barrels.
  const manifest = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  assert.ok(Array.isArray(manifest.sideEffects));
  assert.equal(manifest.sideEffects.includes('./dist/modules/**/*.mjs'), false);
  assert.ok(manifest.sideEffects.some(entry => entry.includes('worker-')));
});

test('a style diff commits its URL only when that diff was admitted', async () => {
  const rewritten = await drive();
  const method = (file, name) => { const { code } = rewritten.get(file), start = code.indexOf(`async ${name}(`); return code.slice(start, code.indexOf('\n    }\n', start) + 6); };
  const build = (snippet, names) => new Function(...names, `return ${strip(`(class {${snippet}})`)}`);
  const gates = [];
  const Style = build(method('style/style.ts', 'setState'), ['snapshotStyle', 'validateStyleAndEmit', 'beginPreparation', 'prepareTransaction', 'derefLayers', 'diffStyles', 'MapStyleLoadEvent'])(
    value => structuredClone(value), (_style, next) => Boolean(next.invalid), () => ({}), () => new Promise(resolve => gates.push(resolve)), layers => layers, () => [], class {});
  const Target = build(method('ui/map.ts', '_updateDiff'), ['isAbortError', 'warnOnce', 'ErrorEvent', 'ensureError'])(() => false, message => assert.fail(message), class {}, error => error);
  const map = new Target(), style = Object.assign(new Style(), { map, _checkLoaded() {}, serialize: () => ({}), _getOperationsToPerform: () => ({ operations: [], unimplemented: [] }) });
  Object.assign(map, { style, _styleUrl: 'committed', _localIdeographFontFamily: 'serif' });
  const diff = (nextUrl, next = {}) => { map._modularDiffMeta = { prevMeta: {}, nextUrl, nextFont: nextUrl }; return map._updateDiff({ layers: [], ...next }); };
  await diff('invalid', { invalid: true }); assert.equal(map._styleUrl, 'committed'); assert.equal(map._localIdeographFontFamily, 'serif');
  const first = diff('superseded'), second = diff('latest'); await Promise.resolve();
  gates[0](); await first; assert.equal(map._styleUrl, 'committed');
  gates[1](); await second; assert.equal(map._styleUrl, 'latest', 'a diff without changes is still the current style');
  assert.equal(map._localIdeographFontFamily, 'latest');
});

test('a setStyle() call made inside transformStyle or a validation error wins over the call around it', async () => {
  const rewritten = await drive();
  const method = (file, head) => { const { code } = rewritten.get(file), start = code.indexOf(head); assert.ok(start > 0, head); return code.slice(start, code.indexOf('\n    }\n', start) + 6); };
  const isAbortError = (error) => error.name === 'AbortError';
  for (const from of ['transform', 'invalid transform', 'validation']) {
    const errors = [], prepared = [];
    const Style = new Function('snapshotStyle', 'validateStyleAndEmit', 'beginPreparation', 'prepareTransaction', 'derefLayers', 'diffStyles', 'MapStyleLoadEvent', `return ${strip(`(class {${method('style/style.ts', 'async setState(')}})`)}`)(
      (value) => structuredClone(value),
      (style, next) => { if (next.invalid) errors.push(next.name); if (next.nested) style.map.setStyle({ name: 'B', layers: [] }); return Boolean(next.invalid); },
      (style) => { style.preparation?.abort(); return style.preparation = new AbortController(); },
      async (_style, next, { signal }) => { prepared.push(next.name); await new Promise((resolve) => setImmediate(resolve)); signal.throwIfAborted(); },
      (layers) => layers, () => [], class {});
    const heads = ['    setStyle(style: ', '    async _diffStyle(style: ', '    async _updateDiff(style: '];
    const Target = new Function('isAbortError', 'warnOnce', 'ErrorEvent', 'ensureError', `return ${strip(`(class {${heads.map((head) => method('ui/map.ts', head)).join('\n')}})`)}`)(
      isAbortError, (message) => assert.fail(message), class { constructor(error) { this.error = error; } }, (error) => error);
    const style = Object.assign(new Style(), { _loaded: true, _checkLoaded() {}, fire() {}, serialize: () => ({}), _getOperationsToPerform: () => ({ operations: [() => {}], unimplemented: [] }) });
    const map = Object.assign(new Target(), { style, _styleUrl: 'start', _localIdeographFontFamily: 'serif', _update() {}, fire: (event) => errors.push(event.error), _updateStyle: () => assert.fail('rebuilt') });
    style.map = map;
    map.setStyle({ name: 'A', layers: [], nested: from === 'validation' }, from === 'validation' ? {} : { transformStyle: (_previous, next) => {
      map.setStyle({ name: 'B', layers: [] });
      return { ...next, invalid: from === 'invalid transform' };
    } });
    for (let turn = 0; turn < 5; turn++) await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(prepared, ['B'], from);
    assert.equal(style.stylesheet.name, 'B', from);
    assert.deepEqual(errors, [], from);
  }
});

test('a style assigned in the load event of another one returns to the address of that style when it fails', async () => {
  const rewritten = await drive();
  const method = (file, head) => { const { code } = rewritten.get(file), start = code.indexOf(head); assert.ok(start > 0, head); return code.slice(start, code.indexOf('\n    }\n', start) + 6); };
  const Style = new Function('snapshotStyle', 'validateStyleAndEmit', 'beginPreparation', 'prepareTransaction', 'derefLayers', 'diffStyles', 'MapStyleLoadEvent', `return ${strip(`(class {${method('style/style.ts', 'async setState(')}})`)}`)(
    (value) => structuredClone(value), () => false, () => new AbortController(), async () => {}, (layers) => layers, () => [], class {});
  const heads = ['    setStyle(style: ', '    async _diffStyle(style: ', '    async _updateDiff(style: '];
  const Target = new Function('getJSON', 'isAbortError', 'warnOnce', 'ErrorEvent', 'ensureError', `return ${strip(`(class {${heads.map((head) => method('ui/map.ts', head)).join('\n')}})`)}`)(
    async ({ url }) => ({ data: { name: url, layers: [] } }),
    (error) => error.name === 'AbortError', () => {}, class { constructor(error) { this.error = error; } }, (error) => error);
  const rebuilt = [];
  let loads = 0;
  const style = Object.assign(new Style(), { _checkLoaded() {}, serialize: () => ({}), fire() { if (loads++ === 0) map.setStyle('B.json'); }, _getOperationsToPerform: () => ({ operations: [() => {}], unimplemented: loads ? ['setGlyphs'] : [] }) });
  const map = Object.assign(new Target(), { style, _styleUrl: 'start.json', _localIdeographFontFamily: 'serif', _update() {}, fire: (event) => assert.fail(event.error),
    // The rebuild goes back to this address when the new style cannot be used.
    _updateStyle(next) { rebuilt.push([next.name, this._modularPendingMeta.url]); return this; }, _requestManager: { transformRequest: async (url) => ({ url }) } });
  style.map = map;
  map.setStyle('A.json');
  for (let turn = 0; turn < 8; turn++) await new Promise((resolve) => setImmediate(resolve));
  assert.deepEqual(rebuilt, [['B.json', 'A.json']]);
  assert.equal(style.stylesheet.name, 'A.json');
});

test('a style change that stops halfway keeps the address of the style before it', async () => {
  const rewritten = await drive();
  const method = (file, head) => { const { code } = rewritten.get(file), start = code.indexOf(head); assert.ok(start > 0, head); return code.slice(start, code.indexOf('\n    }\n', start) + 6); };
  const Style = new Function('snapshotStyle', 'validateStyleAndEmit', 'beginPreparation', 'prepareTransaction', 'derefLayers', 'diffStyles', 'MapStyleLoadEvent', `return ${strip(`(class {${method('style/style.ts', 'async setState(')}})`)}`)(
    (value) => structuredClone(value), () => false, () => new AbortController(), async () => {}, (layers) => layers, () => [], class {});
  const heads = ['    setStyle(style: ', '    async _diffStyle(style: ', '    async _updateDiff(style: '];
  const Target = new Function('getJSON', 'isAbortError', 'warnOnce', 'ErrorEvent', 'ensureError', `return ${strip(`(class {${heads.map((head) => method('ui/map.ts', head)).join('\n')}})`)}`)(
    async ({ url }) => { if (url === 'B.json') throw new Error('offline'); return { data: { name: url, layers: [] } }; },
    (error) => error.name === 'AbortError', () => {}, class { constructor(error) { this.error = error; } }, (error) => error);
  for (const how of ['aborted', 'another style']) {
    const style = Object.assign(new Style(), { stylesheet: { name: 'start.json' }, _checkLoaded() {}, serialize: () => ({}), fire() {}, _getOperationsToPerform: () => ({ unimplemented: [], operations: [() => {
      if (how === 'aborted') throw new DOMException('aborted', 'AbortError');
      map.setStyle('B.json');
      throw new Error('failed');
    }] }) });
    const map = Object.assign(new Target(), { style, _styleUrl: 'start.json', _localIdeographFontFamily: 'serif', _update() {}, fire() {},
      _updateStyle: () => assert.fail('rebuilt'), _requestManager: { transformRequest: async (url) => ({ url }) } });
    style.map = map;
    map.setStyle('A.json');
    for (let turn = 0; turn < 8; turn++) await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual([style.stylesheet.name, map._styleUrl], ['start.json', 'start.json'], how);
  }
});

test('a deferred style transform snapshots its input, preserves the loading style and yields to newer calls', async () => {
  const { code } = (await drive()).get('ui/map.ts');
  const method = (head) => { const start = code.indexOf(head); assert.ok(start > 0, head); return code.slice(start, code.indexOf('\n    }\n', start) + 6); };
  const heads = ['    setStyle(style: ', '    async _diffStyle(style: ', '    async _updateDiff(style: ', '    _updateStyle(style: ', '    _commitStyle(style: '];
  const settle = async () => { for (let turn = 0; turn < 6; turn++) await new Promise((resolve) => setImmediate(resolve)); };
  const transformStyle = (_previous, next) => next;
  for (const [how, shown, url] of [
    ['alone', 'second.json', 'second.json'], ['object', 'object', null], ['default diff', 'object', null],
    ['direct'], ['rejected'], ['newer call', 'third.json', 'first.json'], ['removal'],
  ]) {
    const errors = [], waiting = [];
    let open, shows = 'first.json';
    const gate = new Promise((resolve) => { open = resolve; });
    class Style {
      _loaded = false;
      once(_name, handler) { waiting.push(handler); }
      on() {} off() {} setEventedParent() {}
      serialize() { return {}; }
      _remove(released) { this.released = released; }
      loadURL(next) { shows = next; }
      loadJSON(next) { shows = next.name; }
      async setState(next) {
        if (!this._loaded) throw new Error('Style is not done loading.');
        shows = next.name;
        return true;
      }
    }
    const Target = new Function('Style', 'getJSON', 'isAbortError', 'warnOnce', 'ErrorEvent', 'ensureError', 'beginPreparation', 'prepareReplacement', 'snapshotStyle', `return ${strip(`(class {${heads.map(method).join('\n')}})`)}`)(
      Style, async ({ url: from }) => { if (from === 'third.json') await gate; return { data: { name: from, layers: [] } }; },
      (error) => error.name === 'AbortError', () => {}, class { constructor(error) { this.error = error; } }, (error) => error,
      () => new AbortController(), async (_style, next, options) => options.transformStyle({}, next), createPreparationRuntime({}).snapshotStyle);
    const first = new Style();
    const map = Object.assign(new Target(), { style: first, _styleUrl: 'first.json', _localIdeographFontFamily: 'serif', _update() {},
      fire: (event) => errors.push(event.error), _requestManager: { transformRequest: async (from) => ({ url: from }) } });
    const object = { name: 'object', layers: [] };
    if (how === 'direct') {
      map.setStyle(object);
      object.name = 'changed later';
      await settle();
      assert.deepEqual([shows, map._styleUrl, errors], ['object', null, []]);
      continue;
    }
    if (how === 'rejected') {
      object.metadata = object;
      map.setStyle(object, { diff: false, transformStyle, localIdeographFontFamily: 'monospace' });
      assert.match(errors[0].message, /cyclic/u);
      assert.deepEqual([map._styleUrl, map._localIdeographFontFamily], ['first.json', 'serif']);
      continue;
    }
    if (how === 'default diff') map.setStyle(object, { transformStyle });
    else map.setStyle(how === 'object' ? object : 'second.json', { diff: false, transformStyle });
    object.name = 'changed later';
    assert.equal(map._styleUrl, 'first.json', `${how}: the first style is still the one that loads`);
    if (how === 'newer call') map.setStyle('third.json');
    if (how === 'removal') {
      map.setStyle(null, { transformStyle });
      assert.deepEqual([map.style, first.released], [undefined, true], how);
      continue;
    }
    first._loaded = true;
    for (const handler of waiting) handler();
    await settle(); open(); await settle();
    assert.deepEqual([shows, map._styleUrl, errors], [shown, url, []], how);
  }
});

test('a style object is read when it is passed, not in the frame that loads it', async () => {
  const { code } = (await drive()).get('style/style.ts');
  const start = code.indexOf('    loadJSON(json: ');
  assert.ok(start > 0);
  const Style = new Function('snapshotStyle', 'MapStyleDataEvent', 'browser', 'isAbortError', 'ErrorEvent', 'ensureError', `return ${strip(`(class {${code.slice(start, code.indexOf('\n    }\n', start) + 6)}})`)}`)(
    createPreparationRuntime({}).snapshotStyle, class {}, { frameAsync: () => new Promise((resolve) => setImmediate(resolve)) },
    (error) => error.name === 'AbortError', class { constructor(error) { this.error = error; } }, (error) => error);
  const load = async (json) => {
    const seen = { errors: [] };
    const style = Object.assign(new Style(), { map: {}, fire(event) { if (event.error) seen.errors.push(event.error); },
      _setDefinition(definition) { seen.definition = definition; }, async _load(next) { seen.loaded = next; } });
    style.loadJSON(json);
    json.name = 'changed'; json.layers?.push({ id: 'late' });
    for (let turn = 0; turn < 4; turn++) await new Promise((resolve) => setImmediate(resolve));
    return seen;
  };
  const { loaded, definition, errors } = await load({ name: 'first', layers: [] });
  assert.deepEqual([loaded, definition, errors], [{ name: 'first', layers: [] }, { name: 'first', layers: [] }, []]);
  const refused = await load(Object.defineProperty({}, 'sources', { enumerable: true, get() { return {}; } }));
  assert.equal(refused.loaded, undefined);
  assert.match(refused.errors[0].message, /only data properties/u);
});

test('a first style that its own transform supersedes is neither validated nor loaded', async () => {
  const { code } = (await drive()).get('style/style.ts');
  const start = code.indexOf('async _load(json: ');
  assert.ok(start > 0);
  const prepared = code.indexOf('\n', code.indexOf('if(!options.modularPrepared)', start));
  const head = code.slice(start, code.indexOf('\n', prepared + 1));
  const validated = [];
  let later = false;
  const Style = new Function('snapshotStyle', 'validateStyleAndEmit', 'beginPreparation', 'prepareTransaction', `return ${strip(`(class {${head} this.loaded = nextState.name; }})`)}`)(
    (value) => structuredClone(value), (_style, next) => { validated.push(next.name); return false; }, () => ({}),
    // Another setStyle() from outside can still fail, so the first style goes on loading.
    async (style) => { if (later) style.map._modularStyleIntent = 1; });
  for (const change of ['none', 'style', 'generation', 'setStyle() with a URL', 'setStyle() later']) {
    const style = new Style(), map = { style };
    style.map = map;
    later = change === 'setStyle() later';
    validated.length = 0;
    await style._load({ name: 'A' }, { validate: true, transformStyle: (_previous, next) => {
      if (change === 'style') map.style = {};
      if (change === 'generation') style._modularGeneration++;
      if (change === 'setStyle() with a URL') map._modularStyleIntent = 1;
      return next;
    } });
    assert.deepEqual([validated, style.loaded], change === 'none' || change === 'setStyle() later' ? [['A'], 'A'] : [[], undefined], change);
  }
});

test('only the last setStyle() call wins when style URLs settle out of order', async () => {
  const { code } = (await drive()).get('ui/map.ts');
  const method = (head) => { const start = code.indexOf(head); assert.ok(start > 0, head); return code.slice(start, code.indexOf('\n    }\n', start) + 6); };
  const heads = ['    setStyle(style: ', '    async _diffStyle(style: ', '    async _updateDiff(style: '];
  const isAbortError = (error) => error.name === 'AbortError';
  const setup = () => {
    const errors = [], transforms = new Map(), fetches = new Map();
    const Target = new Function('getJSON', 'isAbortError', 'warnOnce', 'ErrorEvent', 'ensureError', `return ${strip(`(class {${heads.map(method).join('\n')}})`)}`)(
      (request, controller) => new Promise((resolve, reject) => {
        controller.signal.addEventListener('abort', () => reject(controller.signal.reason));
        fetches.set(request.url, () => resolve({ data: { name: request.url } }));
      }), isAbortError, () => {}, class { constructor(error) { this.error = error; } }, (error) => error);
    const style = { _loaded: true, applied: [], async setState(next) { if (next.gate) await next.gate; if (next.rebuild) throw new Error('unsupported diff'); this.applied.push(next.name); return true; } };
    const map = Object.assign(new Target(), {
      style, _styleUrl: 'start', _localIdeographFontFamily: 'serif', rebuilt: [], _update() {}, fire: (event) => errors.push(event.error),
      _updateStyle(next) { this._diffStyleRequest?.abort(); this.rebuilt.push(next.name); return this; },
      _requestManager: { transformRequest: (url) => new Promise((resolve, reject) => transforms.set(url, { resolve: () => resolve({ url }), reject })) },
    });
    return { map, style, errors, transforms, fetches };
  };
  const settle = () => new Promise((resolve) => setImmediate(resolve));

  for (const end of ['resolve', 'reject']) {
    const { map, style, errors, transforms, fetches } = setup();
    map.setStyle('a'); map.setStyle('b');
    transforms.get('a')[end](new Error('late')); await settle();
    map.setStyle({ name: 'c' }); await settle();
    transforms.get('b').resolve(); await settle();
    fetches.get('b')?.(); await settle();
    assert.deepEqual(style.applied, ['c'], `a cancelled request that ${end}s leaves the newer request cancellable`);
    assert.deepEqual(errors, [], 'a cancelled request reports nothing');
  }

  // A late response of B must not release the request of C, which a fourth call then cancels.
  const { map, style, transforms, fetches } = setup();
  map.setStyle('b'); transforms.get('b').resolve(); await settle();
  fetches.get('b')(); map.setStyle('c'); await settle();
  map.setStyle({ name: 'd' }); transforms.get('c').resolve(); await settle();
  fetches.get('c')?.(); await settle();
  assert.deepEqual(style.applied, ['d']);

  // A diff that has to rebuild the style after a newer call leaves the request of that call alone.
  const later = setup();
  let open; const gate = new Promise((resolve) => { open = resolve; });
  later.map.setStyle({ name: 'a', gate, rebuild: true });
  later.map.setStyle('b'); open(); await settle();
  later.transforms.get('b').resolve(); await settle(); later.fetches.get('b')(); await settle();
  assert.deepEqual(later.map.rebuilt, []);
  assert.deepEqual(later.style.applied, ['b']);
});

test('Style.destroy() and Map._contextLost abort in-flight modular preparations, mutations and replacements', async () => {
  const rewritten = await drive();
  const styleCode = rewritten.get('style/style.ts').code;
  const mapCode = rewritten.get('ui/map.ts').code;

  // Extract _detach() and destroy() from style.ts and run destroy() directly.
  const detachStart = styleCode.indexOf('private _detach(): void {');
  const detachEnd = styleCode.indexOf('\n    }\n', detachStart) + 6;
  const destroyStart = styleCode.indexOf('    destroy(): void {');
  const destroyEnd = styleCode.indexOf('\n    }\n', destroyStart) + 6;
  const StyleHarness = new Function(
    'rtlMainThreadPluginFactory', 'RTLPluginLoadedEventName', 'MessageType',
    `return ${strip(`(class { ${styleCode.slice(detachStart, detachEnd)} ${styleCode.slice(destroyStart, destroyEnd)} })`)}`
  )(() => ({ off() {} }), 'rtl', { getGlyphs: 'g', getImages: 'i', getDashes: 'd' });

  const prep = new AbortController();
  const featPrep = new AbortController();
  const style = Object.assign(new StyleHarness(), {
    _modularGeneration: 1,
    _modularPreparation: prep,
    _modularFeaturePreparations: new Set([featPrep]),
    _layers: Object.create(null),
    tileManagers: Object.create(null),
    imageManager: { setEventedParent() {}, destroy() {} },
    patternAtlas: { destroy() {} },
    lineAtlas: { destroy() {} },
    glyphManager: { destroy() {} },
    setEventedParent() {},
    _setInitialValues() {},
    dispatcher: { unregisterMessageHandler() {}, remove() {} }
  });
  style.destroy();
  assert.equal(prep.signal.aborted, true, 'Style.destroy() must abort _modularPreparation');
  assert.equal(featPrep.signal.aborted, true, 'Style.destroy() must abort all _modularFeaturePreparations');
  assert.equal(style._modularGeneration, 2, 'Style.destroy() must advance _modularGeneration');

  // Extract _contextLost from map.ts and verify _modularMutation and _modularReplacement abort.
  const lostStart = mapCode.indexOf('_contextLost = (event: WebGLContextEvent): void => {');
  const lostEnd = mapCode.indexOf('\n    };', lostStart) + 7;
  const MapHarness = new Function(
    'MapContextEvent',
    `return ${strip(`(class { ${mapCode.slice(lostStart, lostEnd)} })`)}`
  )(class { constructor(type, data) { this.type = type; this.data = data; } });
  const mutation = new AbortController();
  const replacement = new AbortController();
  const map = Object.assign(new MapHarness(), {
    _modularMutation: mutation,
    _modularReplacement: replacement,
    painter: { destroy() {} },
    style: null,
    fire() {}
  });
  map._contextLost({ preventDefault() {} });
  assert.equal(mutation.signal.aborted, true, 'Map._contextLost must abort _modularMutation');
  assert.equal(replacement.signal.aborted, true, 'Map._contextLost must abort _modularReplacement');
  assert.equal(map._modularMutation, undefined);
  assert.equal(map._modularReplacement, undefined);
});

test('Style internal layer and global-state dictionaries use null prototypes against Object.prototype collisions', async () => {
  const rewritten = await drive();
  const styleCode = rewritten.get('style/style.ts').code;
  const initStart = styleCode.indexOf('private _setInitialValues() {');
  const initEnd = styleCode.indexOf('\n    }\n', initStart) + 6;
  const moveStart = styleCode.indexOf('    moveLayer(id: string, before?: string): void {');
  const moveEnd = styleCode.indexOf('\n    }\n', moveStart) + 6;
  const StyleDicts = new Function(
    'ZoomHistory', 'ErrorEvent', 'runtimeFeatures',
    `return ${strip(`(class { ${styleCode.slice(initStart, initEnd)} ${styleCode.slice(moveStart, moveEnd)} })`)}`
  )(class {}, class { constructor(error) { this.error = error; } }, {});

  const errors = [];
  const style = Object.assign(new StyleDicts(), {
    _checkLoaded() {},
    fire(event) { errors.push(event); }
  });
  style._setInitialValues();
  assert.equal(Object.getPrototypeOf(style._layers), null, 'style._layers must have null prototype');
  assert.equal(Object.getPrototypeOf(style._globalState), null, 'style._globalState must have null prototype');
  assert.equal(style._layers['toString'], undefined);
  style._order = ['real-layer'];
  style._layers['real-layer'] = { id: 'real-layer' };
  style.moveLayer('toString', 'real-layer');
  assert.deepEqual(style._order, ['real-layer'], 'moveLayer("toString") must not splice an unrelated layer');
  assert.equal(errors.length, 1);
});
