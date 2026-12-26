import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { stripTypeScriptTypes } from 'node:module';
import { join } from 'node:path';
import test from 'node:test';
import { completePlugin, src } from '../scripts/complete-transform.mjs';
import { transformMetadata } from '../scripts/metadata-transform.mjs';

async function loader(path, names, dependencies) {
  const id = join(src, path);
  const original = await readFile(id, 'utf8');
  const result = await completePlugin.transform(original, id);
  const javascript = stripTypeScriptTypes(result?.code ?? original, { mode: 'transform' })
    .replace(/^import[\s\S]*?;\n/gm, '')
    .replace(/^export /gm, '');
  return new Function(...Object.keys(dependencies), javascript + '\nreturn {' + names.join(',') + '};')(...Object.values(dependencies));
}

async function tileLoader(data) {
  return (await loader('source/load_tilejson.ts', ['loadTileJson'], {
    pick: (value, keys) => Object.fromEntries(keys.filter(key => key in value).map(key => [key, value[key]])),
    extend: Object.assign,
    getJSON: async () => ({ data: structuredClone(data) }),
    ResourceType: { Source: 'Source' },
    browser: { frameAsync: async () => {} }
  })).loadTileJson;
}
const requests = { transformRequest: url => ({ url }) };
const tile = () => ({ tiles: ['custom://tiles/{z}/{x}/{y}'], minzoom: 0, maxzoom: 22 });
const tileCases = [
  ['null root', () => null],
  ['array root', () => []],
  ['scalar root', () => 'tiles'],
  ['empty tiles', () => ({ ...tile(), tiles: [] })],
  ['nonarray tiles', () => ({ ...tile(), tiles: 'custom://tile' })],
  ['nonstrings in tiles', () => ({ ...tile(), tiles: [3] })],
  ['sparse templates', () => ({ ...tile(), tiles: new Array(1) })],
  ['blank template', () => ({ ...tile(), tiles: ['  '] })],
  ['zoom type', () => ({ ...tile(), maxzoom: '22' })],
  ['nonfinite zoom', () => ({ ...tile(), minzoom: Infinity })],
  ['reversed zoom range', () => ({ ...tile(), minzoom: 10, maxzoom: 2 })],
  ['range with default minimum', () => ({ tiles: tile().tiles, maxzoom: -1 })],
  ['range with default maximum', () => ({ tiles: tile().tiles, minzoom: 23 })],
  ['negative minimum zoom', () => ({ ...tile(), minzoom: -1 })],
  ['negative zoom range', () => ({ tiles: tile().tiles, minzoom: -3, maxzoom: -1 })],
  ['scheme enum', () => ({ ...tile(), scheme: 'other' })],
  ['encoding enum', () => ({ ...tile(), encoding: 'other' })],
  ['tileSize nonfinite', () => ({ ...tile(), tileSize: Infinity })],
  ['vector tileSize', () => ({ ...tile(), tileSize: 256 })],
  ['bounds shape', () => ({ ...tile(), bounds: [1, 2] })],
  ['sparse bounds', () => ({ ...tile(), bounds: new Array(4) })],
  ['bounds nonfinite', () => ({ ...tile(), bounds: [0, NaN, 10, 20] })],
  ['reversed latitude bounds', () => ({ ...tile(), bounds: [-180, 40, 180, -40] })],
  ['attribution type', () => ({ ...tile(), attribution: {} })],
  ['vector_layers shape', () => ({ ...tile(), vector_layers: {} })],
  ['vector_layers id', () => ({ ...tile(), vector_layers: [{ id: 7 }] })],
  ['javascript tile URL', () => ({ ...tile(), tiles: ['javascript:alert(1)'] })],
  ['vbscript tile URL', () => ({ ...tile(), tiles: ['vbscript:msgbox(1)'] })],
  ['file tile URL', () => ({ ...tile(), tiles: ['file:///etc/passwd'] })],
  ['data tile URL', () => ({ ...tile(), tiles: ['data:text/plain,evil'] })],
  ['control char in tile URL', () => ({ ...tile(), tiles: ['java\tscript:alert(1)'] })],
  ['credentials in unknown braces', () => ({ ...tile(), tiles: ['https://user:1234{@evil.example/p}/{z}/{x}/{y}.pbf'] })],
  ['user name in unknown braces', () => ({ ...tile(), tiles: ['https://user{@evil.example/p}/{z}/{x}/{y}.pbf'] })],
  ['relative credentials in unknown braces', () => ({ ...tile(), tiles: ['//user:1234{@evil.example/p}/{z}/{x}/{y}.pbf'] })],
  ['excessive tiles array', () => ({ ...tile(), tiles: Array.from({ length: 65 }, (_, i) => `https://tiles.example.com/${i}/{z}/{x}/{y}.pbf`) })],
  ['excessive vector_layers array', () => ({ ...tile(), vector_layers: Array.from({ length: 2049 }, (_, i) => ({ id: `l${i}` })) })],
  ['maxzoom above 30', () => ({ ...tile(), maxzoom: 1e300 })],
  ['minzoom above 30', () => ({ ...tile(), minzoom: 31, maxzoom: 31 })],
  ['out-of-range longitude bounds', () => ({ ...tile(), bounds: [-1e9, -10, 1e9, 10] })],
  ['out-of-range latitude bounds', () => ({ ...tile(), bounds: [-10, -91, 10, 91] })]
];
for (const [name, value] of tileCases) {
  test('rejects TileJSON ' + name + ' before returning source metadata', async () => {
    const load = await tileLoader(value());
    await assert.rejects(load({ type: 'vector', url: 'custom://metadata' }, requests, new AbortController()), /Invalid TileJSON/);
  });
}

test('keeps custom tile protocols, antimeridian bounds, finite fractional zooms and explicit overrides', async () => {
  const load = await tileLoader({
    ...tile(), bounds: [170, -20, -170, 20], minzoom: 1.5, maxzoom: 23.5,
    encoding: 'mlt', vector_layers: [{ id: 'points' }], attribution: '<b>Data</b>'
  });
  const result = await load({ type: 'vector', url: 'custom://metadata', maxzoom: 24 }, requests, new AbortController());
  assert.deepEqual(result.tiles, tile().tiles);
  assert.deepEqual(result.bounds, [170, -20, -170, 20]);
  assert.equal(result.minzoom, 1.5);
  assert.equal(result.maxzoom, 24);
  assert.equal(result.encoding, 'mlt');
  assert.deepEqual(result.vectorLayerIds, ['points']);
});

test('keeps a private tile scheme for transformRequest or a protocol added later', async () => {
  const tiles = ['mapbox://tiles/{z}/{x}/{y}', 'MyScheme://tiles/{z}/{x}/{y}'];
  const load = await tileLoader({ ...tile(), tiles });
  assert.deepEqual((await load({ type: 'vector', url: 'custom://metadata' }, requests, new AbortController())).tiles, tiles);
});

test('accepts bounds that pass the world edge by rounding or across the antimeridian', async () => {
  for (const bounds of [[-180.0001, -85, 180.0001, 85], [-180, -90.0001, 180, 90.0001], [170, -20, 190, 20]]) {
    const load = await tileLoader({ ...tile(), bounds });
    assert.deepEqual((await load({ type: 'vector', url: 'custom://metadata' }, requests, new AbortController())).bounds, bounds);
  }
});

test('keeps raster and DEM encoding contracts distinct from vector metadata', async () => {
  const raster = await tileLoader({ ...tile(), tileSize: 256, scheme: 'tms' });
  assert.equal((await raster({ type: 'raster', url: 'custom://metadata' }, requests, new AbortController())).tileSize, 256);
  for (const encoding of ['mapbox', 'terrarium', 'custom']) {
    const dem = await tileLoader({ ...tile(), tileSize: 256, encoding });
    assert.equal((await dem({ type: 'raster-dem', url: 'custom://metadata' }, requests, new AbortController())).encoding, encoding);
  }
  const dem = await tileLoader({ ...tile(), encoding: 'mlt' });
  await assert.rejects(dem({ type: 'raster-dem', url: 'custom://metadata' }, requests, new AbortController()), /Invalid TileJSON encoding/);
});

test('allows inline base64 raster image data URLs on caller-supplied raster/DEM tiles while rejecting remote and SVG data URLs', async () => {
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  const loadInline = await tileLoader({});
  const demResult = await loadInline({ type: 'raster-dem', tiles: [png], tileSize: 128, maxzoom: 0 }, requests, new AbortController());
  assert.deepEqual(demResult.tiles, [png]);
  await assert.rejects(
    loadInline({ type: 'vector', tiles: [png] }, requests, new AbortController()),
    /Invalid TileJSON tiles/
  );
  await assert.rejects(
    loadInline({ type: 'raster-dem', tiles: ['data:image/svg+xml;base64,PHN2Zy8+'] }, requests, new AbortController()),
    /Invalid TileJSON tiles/
  );
  const loadRemote = await tileLoader({ ...tile(), tiles: [png] });
  await assert.rejects(
    loadRemote({ type: 'raster-dem', url: 'custom://metadata' }, requests, new AbortController()),
    /Invalid TileJSON tiles/
  );
});

const icon = () => ({ x: 0, y: 0, width: 16, height: 16, pixelRatio: 1, sdf: false });
async function spriteLoader(data) {
  const urls = [];
  const image = { width: 64, height: 32 };
  const context = { canvas: image, getImageData() { throw new Error('sprite extraction is lazy'); } };
  const result = await loader('style/load_sprite.ts', ['loadSprite'], {
    getJSON: async request => { urls.push(request.url); return { data }; },
    ImageRequest: { getImage: async request => { urls.push(request.url); return { data: image }; } },
    ResourceType: { SpriteJSON: 'SpriteJSON', SpriteImage: 'SpriteImage' },
    browser: { getImageCanvasContext: () => context },
    coerceSpriteToArray: value => [{ id: 'default', url: value }]
  });
  return { load: () => result.loadSprite('custom://sprites/sheet', requests, 2, new AbortController()), urls };
}
const spriteCases = [
  ['null root', () => null],
  ['array root', () => []],
  ['null entry', () => ({ item: null })],
  ['array entry', () => ({ item: [] })],
  ['width type', () => ({ item: { ...icon(), width: '16' } })],
  ['nonfinite width', () => ({ item: { ...icon(), width: Infinity } })],
  ['fractional width', () => ({ item: { ...icon(), width: 1.5 } })],
  ['zero height', () => ({ item: { ...icon(), height: 0 } })],
  ['negative x', () => ({ item: { ...icon(), x: -1 } })],
  ['nonfinite y', () => ({ item: { ...icon(), y: NaN } })],
  ['sheet overflow', () => ({ item: { ...icon(), x: 60 } })],
  ['pixelRatio zero', () => ({ item: { ...icon(), pixelRatio: 0 } })],
  ['pixelRatio nonfinite', () => ({ item: { ...icon(), pixelRatio: Infinity } })],
  ['sdf type', () => ({ item: { ...icon(), sdf: 'yes' } })],
  ['stretch pair shape', () => ({ item: { ...icon(), stretchX: [[0, 1, 2]] } })],
  ['sparse stretch pair', () => ({ item: { ...icon(), stretchX: [new Array(2)] } })],
  ['stretch nonfinite', () => ({ item: { ...icon(), stretchX: [[0, NaN]] } })],
  ['stretch overlap', () => ({ item: { ...icon(), stretchY: [[2, 6], [5, 8]] } })],
  ['content shape', () => ({ item: { ...icon(), content: [0, 1, 2] } })],
  ['sparse content', () => ({ item: { ...icon(), content: new Array(4) } })],
  ['content nonfinite', () => ({ item: { ...icon(), content: [0, 0, Infinity, 2] } })],
  ['content bounds', () => ({ item: { ...icon(), content: [10, 0, 5, 10] } })],
  ['textFit enum', () => ({ item: { ...icon(), textFitWidth: 'other' } })]
];
for (const [name, value] of spriteCases) {
  test('rejects sprite ' + name + ' before returning metadata for extraction', async () => {
    const { load } = await spriteLoader(value());
    await assert.rejects(load(), /Invalid sprite metadata/);
  });
}

test('keeps high-DPR and stretched sprites in sheet bounds with supported text-fit modes', async () => {
  const metadata = { item: { ...icon(), x: 32, y: 16, pixelRatio: 2, sdf: true,
    stretchX: [[0, 4], [8, 16]], stretchY: [[2, 14]], content: [1, 1, 15, 15],
    textFitWidth: 'stretchOnly', textFitHeight: 'proportional' } };
  const { load, urls } = await spriteLoader(metadata);
  const result = await load();
  assert.equal(result.default.item.pixelRatio, 2);
  assert.equal(result.default.item.sdf, true);
  assert.deepEqual(result.default.item.content, metadata.item.content);
  assert.equal(result.default.item.spriteData.x, 32);
  assert.equal(result.default.item.spriteData.y, 16);
  assert.equal(result.default.item.data, null, 'icon pixels remain lazy');
  assert.deepEqual(urls, ['custom://sprites/sheet@2x.json', 'custom://sprites/sheet@2x.png']);
});

test('keeps an empty but valid sprite metadata object', async () => {
  const { load } = await spriteLoader({});
  assert.deepEqual(Object.keys((await load()).default), []);
});

test('uses optional sprite metadata defaults and ignores inherited icon entries', async () => {
  const metadata = Object.create({ inherited: icon() });
  metadata.item = { x: 0, y: 0, width: 16, height: 16, textFitWidth: 'stretchOrShrink' };
  const { load } = await spriteLoader(metadata);
  const result = await load();
  assert.deepEqual(Object.keys(result.default), ['item']);
  assert.equal(result.default.item.pixelRatio, 1);
  assert.equal(result.default.item.sdf, false);
});

test('metadata transforms reject missing or duplicate pinned source anchors', async () => {
  for (const path of ['source/load_tilejson.ts', 'style/load_sprite.ts']) {
    const original = await readFile(join(src, path), 'utf8');
    assert.throws(() => transformMetadata('', path), error => {
      assert.ok(error.message.includes(`Metadata transform anchor in ${path} (anchor changed:`));
      return true;
    });
    assert.throws(() => transformMetadata(original + original, path), /anchor changed/);
  }
  assert.equal(transformMetadata('unrelated', 'source/unrelated.ts'), undefined);
});

test('rejects oversized sprite metadata maps and stretch lists', async () => {
  const manySprites = Object.fromEntries(Array.from({ length: 16385 }, (_, i) => [`s${i}`, icon()]));
  await assert.rejects((await spriteLoader(manySprites)).load(), /Invalid sprite metadata/);
  const manyStretch = { item: { ...icon(), width: 1024, stretchX: Array.from({ length: 65 }, (_, i) => [i * 2, i * 2 + 1]) } };
  await assert.rejects((await spriteLoader(manyStretch)).load(), /Invalid sprite metadata/);
});

test('closes decoded sprite ImageBitmap on both success and validation failure', async () => {
  const OriginalImageBitmap = globalThis.ImageBitmap;
  class FakeImageBitmap {
    constructor() { this.width = 64; this.height = 32; this.closed = 0; }
    close() { this.closed++; }
  }
  globalThis.ImageBitmap = FakeImageBitmap;
  try {
    for (const [label, data, shouldFail] of [
      ['valid sprite', { item: icon() }, false],
      ['invalid sprite', { item: { ...icon(), width: 0 } }, true]
    ]) {
      const bitmap = new FakeImageBitmap();
      const context = { canvas: { width: 64, height: 32 }, getImageData() { throw new Error('lazy'); } };
      const result = await loader('style/load_sprite.ts', ['loadSprite'], {
        getJSON: async () => ({ data }),
        ImageRequest: { getImage: async () => ({ data: bitmap }) },
        ResourceType: { SpriteJSON: 'SpriteJSON', SpriteImage: 'SpriteImage' },
        browser: { getImageCanvasContext: () => context },
        coerceSpriteToArray: value => [{ id: 'default', url: value }]
      });
      const pending = result.loadSprite('custom://sprites/sheet', requests, 1, new AbortController());
      if (shouldFail) await assert.rejects(pending, /Invalid sprite metadata/);
      else await pending;
      assert.equal(bitmap.closed, 1, `ImageBitmap.close() must run on ${label}`);
    }
  } finally {
    if (OriginalImageBitmap === undefined) delete globalThis.ImageBitmap;
    else globalThis.ImageBitmap = OriginalImageBitmap;
  }
});
