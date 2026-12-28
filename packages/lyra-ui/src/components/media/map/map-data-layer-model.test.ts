import { expect } from '@open-wc/testing';
import { buildMapExternalLayers } from './map-external-layer-builder.js';
import { buildMapLabelLayer, projectMapDataLayerModel, projectMapLabelOptions } from './map-data-layer-model.js';

const baseUrl = 'https://example.test/maps/';
const coordinates = [[-10, 10], [10, 10], [10, -10], [-10, -10]];
const legacy = (value: unknown): { sourceId: string } | undefined => {
  const row = value as { sourceId?: string; geojson?: unknown };
  return row?.geojson && typeof row.sourceId === 'string' ? { sourceId: row.sourceId } : undefined;
};
const project = (rows: unknown) => projectMapDataLayerModel(rows, { baseUrl, ownerOrigin: new URL(baseUrl).origin, projectGeoJson: legacy });
const vector = { kind: 'vector', sourceId: 'roads', sourceLayer: 'transportation', render: 'line', source: { tiles: ['../tiles/{z}/{x}/{y}.pbf'] } };

describe('map data layer model', () => {
  it('keeps legacy rows and the first admitted identity across source families', () => {
    const result = project([{ sourceId: 'old' }, { sourceId: 'old', geojson: {} }, vector, { ...vector, sourceId: 'old' }]);
    expect(result.ok).to.equal(true);
    if (!result.ok) return;
    expect(result.geojson.map(row => row.sourceId)).to.deep.equal(['old']);
    expect(result.external.map(row => row.sourceId)).to.deep.equal(['roads']);
    expect(result.external[0]!.source['tiles']).to.deep.equal(['https://example.test/tiles/{z}/{x}/{y}.pbf']);
  });
  it('contains a throwing GeoJSON projector: no admitted rows, or a failed model once external rows were requested', () => {
    const throwing = () => { throw new Error('projector failure'); };
    const options = { baseUrl, ownerOrigin: new URL(baseUrl).origin, projectGeoJson: throwing };
    expect(projectMapDataLayerModel([{ sourceId: 'old', geojson: {} }], options)).to.deep.equal({ ok: true, geojson: [], external: [] });
    expect(projectMapDataLayerModel([vector, { sourceId: 'old', geojson: {} }], options)).to.deep.equal({ ok: false });
  });
  it('keeps the legacy first 100 input-row ceiling and unset no-op', () => {
    expect(project(undefined)).to.deep.equal({ ok: true, geojson: [], external: [] });
    const result = project([...Array.from({ length: 100 }, () => ({})), vector]);
    expect(result.ok && result.external.length).to.equal(0);
  });
  it('rejects requested invalid external records without invoking accessors', () => {
    let calls = 0;
    const row = { ...vector, source: { get tiles() { calls += 1; return []; } } };
    expect(project([row]).ok).to.equal(false);
    expect(calls).to.equal(0);
    expect(project([{ ...vector, source: Object.create({ tiles: ['https://example.test/a'] }) }]).ok).to.equal(false);
  });
  it('rejects credentialed, unsafe, unknown-template and oversized URLs', () => {
    for (const url of ['data:text/plain,a', 'blob:https://example.test/x', 'javascript:alert(1)', 'https://a:b@example.test/a', 'https://example.test/{unknown}', 'https://LYRATILEPLACEHOLDER0TOKEN.example/{z}/{x}/{y}', 'https://%6cyratileplaceholder0token.example/{z}', 'x'.repeat(4097)]) {
      expect(project([{ ...vector, source: { tiles: [url] } }]).ok, url.slice(0, 40)).to.equal(false);
    }
    expect(project([{ ...vector, source: { tiles: ['https://example.test/a'], url: 'https://example.test/b' } }]).ok).to.equal(false);
  });
  it('admits tile and image URLs on the document\'s own custom-scheme origin only', () => {
    const documentLocation = { protocol: 'app:', host: 'host', origin: 'app://host' };
    const appProject = (rows: unknown, place: typeof documentLocation | null | undefined = documentLocation) =>
      projectMapDataLayerModel(rows, { baseUrl: 'app://host/maps/', documentLocation: place, projectGeoJson: legacy });
    const result = appProject([vector, { kind: 'raster', sourceId: 'sat', source: { url: 'app://host/sat.json' } },
      { kind: 'image', sourceId: 'img', coordinates, url: 'overlay.png' }]);
    expect(result.ok).to.equal(true);
    if (!result.ok) return;
    expect(result.external[0]!.source['tiles']).to.deep.equal(['app://host/tiles/{z}/{x}/{y}.pbf']);
    expect(result.external[1]!.source['url']).to.equal('app://host/sat.json');
    expect(result.external[2]!.source['url']).to.equal('app://host/maps/overlay.png');
    for (const tile of ['app://other/{z}', 'app://user:pw@host/{z}', 'other://host/{z}']) {
      expect(appProject([{ ...vector, source: { tiles: [tile] } }]).ok, tile).to.equal(false);
    }
    expect(appProject([vector], null).ok).to.equal(false);
    expect(appProject([vector], { protocol: 'app:', host: 'host', origin: 'null' } as never).ok).to.equal(false);
  });
  it('rejects sparse tiles, nonfinite paint and reversed zoom ranges', () => {
    expect(project([{ ...vector, source: { tiles: new Array(1) } }]).ok).to.equal(false);
    expect(project([{ ...vector, width: Infinity }]).ok).to.equal(false);
    expect(project([{ ...vector, minZoom: 12, maxZoom: 3 }]).ok).to.equal(false);
    expect(project([{ ...vector, minZoom: 30, maxZoom: 25 }]).ok).to.equal(false);
    expect(project([{ ...vector, source: { tiles: ['./tile'], minZoom: -1, maxZoom: -2 } }]).ok).to.equal(false);
    expect(project([{ ...vector, source: { tiles: Array.from({ length: 17 }, () => 'https://example.test/a') } }]).ok).to.equal(false);
  });
  it('escapes attribution as text and clamps finite dimensions', () => {
    const result = project([{ ...vector, width: 999, source: { tiles: ['https://example.test/a'], attribution: '<img src=x onerror=x>' } }]);
    expect(result.ok).to.equal(true);
    if (!result.ok) return;
    expect(result.external[0]!.width).to.equal(100);
    expect(result.external[0]!.source['attribution']).to.equal('&lt;img src=x onerror=x&gt;');
  });
  it('accepts each coordinate source with a frozen snapshot and real canvas identity', () => {
    const canvas = document.createElement('canvas');
    const result = project([{ kind: 'image', sourceId: 'image', url: './a.png', coordinates }, { kind: 'canvas', sourceId: 'canvas', canvas, coordinates }]);
    expect(result.ok).to.equal(true);
    if (!result.ok) return;
    expect(result.external[0]!.source['url']).to.equal('https://example.test/maps/a.png');
    expect(result.external[1]!.source['canvas'] === canvas).to.equal(true);
    expect(result.external[1]!.source['animate']).to.equal(true);
    expect(Object.isFrozen(result.external[0]!.source['coordinates'])).to.equal(true);
    expect(project([{ kind: 'canvas', sourceId: 'bad', canvas: {}, coordinates }]).ok).to.equal(false);
  });
  it('rejects invalid coordinate shapes and geographic ranges', () => {
    for (const corners of [coordinates.slice(0, 3), [[181, 0], ...coordinates.slice(1)], [[0, NaN], ...coordinates.slice(1)], new Array(4)]) {
      expect(project([{ kind: 'image', sourceId: 'image', url: './a.png', coordinates: corners }]).ok).to.equal(false);
    }
  });
  it('limits external source count without silently truncating a request', () => {
    expect(project(Array.from({ length: 33 }, (_, index) => ({ ...vector, sourceId: String(index) }))).ok).to.equal(false);
  });
  it('projects actual vector source-layer, zoom, native order and category opacity', () => {
    const model = project([{ ...vector, before: 'labels', category: 'roads', minZoom: 2, maxZoom: 18 }]);
    if (!model.ok) throw new Error('Expected admitted model');
    const result = buildMapExternalLayers(model.external, { nativeId: () => 'private', color: value => value ?? '#000', hidden: new Set(['roads']), glyphs: true });
    expect(result.sources[0]!.source['type']).to.equal('vector');
    expect(result.layers[0]!.before).to.equal('labels');
    expect(result.layers[0]!.layer).to.include({ source: 'private', 'source-layer': 'transportation', minzoom: 2, maxzoom: 18 });
    expect((result.layers[0]!.layer['paint'] as Record<string, unknown>)['line-opacity']).to.equal(0.15);
    expect(result.hits.get('private-render')).to.deep.equal({ sourceId: 'roads', sourceLayer: 'transportation' });
  });
  it('preserves tiled raster paint and pairs finite image corners with an anonymous query footprint', () => {
    const model = project([{ kind: 'raster', sourceId: 'raster', source: { tiles: ['./{z}/{x}/{y}.png'], tileSize: 512 } }, { kind: 'image', sourceId: 'image', url: './a.png', coordinates }]);
    if (!model.ok) throw new Error('Expected admitted model');
    const result = buildMapExternalLayers(model.external, { nativeId: row => row.sourceId, color: value => value ?? '#000', hidden: new Set(), glyphs: false });
    expect(result.layers.map(row => row.layer.type)).to.deep.equal(['raster', 'raster', 'fill']);
    expect(result.layers[0]!.layer['paint']).to.deep.equal({ 'raster-opacity': 1 });
    expect(result.hits.get('image-hit')).to.deep.equal({ sourceId: 'image' });
    expect(result.hits.has('raster-render')).to.equal(false);
    expect(result.sources.map(row => row.id)).to.deep.equal(['raster', 'image', 'image-hit-source']);
    expect(result.sources[2]!.source).to.deep.equal({ type: 'geojson', data: {
      type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [[...coordinates, coordinates[0]]] },
    } });
    expect(result.layers[2]!.layer).to.include({ id: 'image-hit', type: 'fill', source: 'image-hit-source' });
    expect(result.layers[2]!.layer['paint']).to.deep.equal({ 'fill-opacity': 0, 'fill-antialias': false });
  });
  it('gives canvas the same detached footprint without inventing feature identity or source-layer', () => {
    const element = document.createElement('canvas');
    const model = project([{ kind: 'canvas', sourceId: 'paint', canvas: element, coordinates }]);
    if (!model.ok) throw new Error('Expected admitted model');
    const result = buildMapExternalLayers(model.external, { nativeId: () => 'native', color: value => value ?? '#000', hidden: new Set(), glyphs: false });
    expect(result.layers.map(row => row.layer.id)).to.deep.equal(['native-render', 'native-hit']);
    expect(result.hits.get('native-hit')).to.deep.equal({ sourceId: 'paint' });
    expect(Object.hasOwn(result.hits.get('native-hit')!, 'sourceLayer')).to.equal(false);
    expect(Object.hasOwn(result.layers[1]!.layer, 'source-layer')).to.equal(false);
    const feature = result.sources[1]!.source['data'] as Record<string, unknown>;
    expect(Object.hasOwn(feature, 'id')).to.equal(false); expect(feature['properties']).to.deep.equal({});
    expect(result.sources[0]!.source['canvas'] === element).to.equal(true);
  });
  it('keeps proxy insertion order, zoom admission and native before target paired at the full external cap', () => {
    const element = document.createElement('canvas');
    const model = project(Array.from({ length: 32 }, (_, index) => ({ sourceId: `footprint${index}`, coordinates,
      ...(index % 2 ? { kind: 'canvas', canvas: element } : { kind: 'image', url: './a.png' }), before: 'labels', minZoom: 2, maxZoom: 18 })));
    if (!model.ok) throw new Error('Expected admitted model');
    const result = buildMapExternalLayers(model.external, { nativeId: row => row.sourceId, color: value => value ?? '#000', hidden: new Set(), glyphs: false });
    expect(result.sources.length).to.equal(64); expect(result.layers.length).to.equal(64); expect(result.hits.size).to.equal(32);
    for (let index = 0; index < 32; index++) {
      const id = `footprint${index}`, render = result.layers[index * 2]!, proxy = result.layers[index * 2 + 1]!;
      expect([render.layer.id, proxy.layer.id]).to.deep.equal([`${id}-render`, `${id}-hit`]);
      expect([render.before, proxy.before]).to.deep.equal(['labels', 'labels']);
      expect(proxy.layer).to.include({ minzoom: 2, maxzoom: 18 });
      expect(result.sources[index * 2 + 1]!.id).to.equal(`${id}-hit-source`);
    }
  });
  it('omits disabled image/canvas proxies while leaving their native raster rendering intact', () => {
    const model = project([{ kind: 'image', sourceId: 'image', url: './a.png', coordinates, interactive: false },
      { kind: 'canvas', sourceId: 'canvas', canvas: document.createElement('canvas'), coordinates, interactive: false }]);
    if (!model.ok) throw new Error('Expected admitted model');
    const result = buildMapExternalLayers(model.external, { nativeId: row => row.sourceId, color: value => value ?? '#000', hidden: new Set(), glyphs: false });
    expect(result.sources.length).to.equal(2); expect(result.layers.map(row => row.layer.id)).to.deep.equal(['image-render', 'canvas-render']); expect(result.hits.size).to.equal(0);
  });
  it('clones closed footprint coordinates independently of caller input, admitted source and earlier builds', () => {
    const input = coordinates.map(point => [...point]);
    const make = () => project([{ kind: 'image', sourceId: 'image', url: './a.png', coordinates: input }]);
    const first = make(); if (!first.ok) throw new Error('Expected admitted model');
    const context = { nativeId: () => 'native', color: (value: string | undefined) => value ?? '#000', hidden: new Set<string>(), glyphs: false };
    const built = buildMapExternalLayers(first.external, context);
    const ring = (built.sources[1]!.source['data'] as { geometry: { coordinates: readonly (readonly (readonly number[])[])[] } }).geometry.coordinates[0]!;
    input[0]![0] = -20;
    expect(ring[0]).to.deep.equal([-10, 10]); expect(ring[4]).to.deep.equal([-10, 10]);
    expect(ring[0] === ring[4]).to.equal(false); expect(ring[0] === (first.external[0]!.source['coordinates'] as readonly unknown[])[0]).to.equal(false);
    expect(Object.isFrozen(ring) && ring.every(Object.isFrozen)).to.equal(true);
    const updated = make(); if (!updated.ok) throw new Error('Expected admitted update');
    const next = buildMapExternalLayers(updated.external, context), replay = buildMapExternalLayers(updated.external, context);
    expect(next.sources.map(row => row.id)).to.deep.equal(built.sources.map(row => row.id));
    expect(next.layers.map(row => row.layer.id)).to.deep.equal(built.layers.map(row => row.layer.id));
    expect(next.sources[1]!.source).to.deep.equal(replay.sources[1]!.source);
    expect((next.sources[1]!.source['data'] as { geometry: { coordinates: unknown } }).geometry.coordinates).to.deep.equal([[...input, input[0]]]);
    expect(ring[0]).to.deep.equal([-10, 10]);
  });

});

describe('map labels', () => {
  it('preserves bounded localized expressions and caps halo to a quarter of size', () => {
    const expression = ['coalesce', ['get', 'name:fr'], ['get', 'name']];
    const label = projectMapLabelOptions({ expression, size: 16, haloWidth: 90, font: ['Open Sans Regular'], placement: 'line' });
    expect(label?.haloWidth).to.equal(4);
    expect(label?.expression).to.deep.equal(expression);
    expect(Object.isFrozen(label?.expression)).to.equal(true);
    const layer = buildMapLabelLayer('labels', 'roads', label!, value => value ?? '#000');
    expect(layer['layout']).to.include({ 'symbol-placement': 'line', 'text-size': 16, 'text-allow-overlap': false });
  });
  it('rejects ambiguous, cyclic, accessor and unbounded expressions', () => {
    const cycle: unknown[] = ['literal']; cycle.push(cycle);
    expect(projectMapLabelOptions({ field: 'name', expression: ['get', 'name'] })).to.equal(undefined);
    expect(projectMapLabelOptions({ expression: cycle })).to.equal(undefined);
    expect(projectMapLabelOptions({ expression: ['literal', 'x'.repeat(65_537)] })).to.equal(undefined);
    expect(projectMapLabelOptions({ field: 'name', size: NaN })).to.equal(undefined);
    expect(projectMapLabelOptions({ field: 'name', placement: null })).to.equal(undefined);
    expect(projectMapLabelOptions({ expression: ['literal', { ['x'.repeat(65_537)]: true }] })).to.equal(undefined);
    let calls = 0;
    expect(projectMapLabelOptions({ get field() { calls += 1; return 'name'; } })).to.equal(undefined);
    expect(calls).to.equal(0);
  });
  it('admits plain nested expression records but rejects class instances and oversized key sets', () => {
    const label = projectMapLabelOptions({ expression: ['literal', { fr: 'Paris', en: null }] });
    expect(label?.expression).to.deep.equal(['literal', { fr: 'Paris', en: null }]);
    expect(projectMapLabelOptions({ expression: ['literal', new Date(0)] })).to.equal(undefined);
    expect(projectMapLabelOptions({ expression: ['literal', new Map([['fr', 'Paris']])] })).to.equal(undefined);
    const wide = Object.fromEntries(Array.from({ length: 4097 }, (_, index) => [`k${index}`, true]));
    expect(projectMapLabelOptions({ expression: ['literal', wide] })).to.equal(undefined);
  });
  it('rejects oversized expression text before allocating an encoded copy', () => {
    const original = TextEncoder.prototype.encode; let largest = 0;
    TextEncoder.prototype.encode = function (input?: string): Uint8Array<ArrayBuffer> {
      largest = Math.max(largest, input?.length ?? 0);
      return original.call(this, input);
    };
    try {
      expect(projectMapLabelOptions({ expression: ['literal', 'x'.repeat(65_537)] })).to.equal(undefined);
      expect(projectMapLabelOptions({ expression: ['literal', { ['x'.repeat(65_537)]: true }] })).to.equal(undefined);
      expect(largest).to.be.lessThan(65_537);
    } finally { TextEncoder.prototype.encode = original; }
  });

  it('fails explicitly when requested vector text has no glyph provider', () => {
    const model = project([{ ...vector, render: 'symbol', label: { field: 'name' } }]);
    if (!model.ok) throw new Error('Expected admitted model');
    expect(() => buildMapExternalLayers(model.external, { nativeId: () => 'private', color: value => value ?? '#000', hidden: new Set(), glyphs: false })).to.throw('Map labels require a glyph provider.');
  });
});

it('reuses the admitted kind descriptor for legacy and external rows', () => {
  let legacyReads = 0, externalReads = 0;
  const legacy = new Proxy({ sourceId: 'legacy', kind: 'heatmap' }, {
    getOwnPropertyDescriptor(target, key) { if (key === 'kind') legacyReads++; return Reflect.getOwnPropertyDescriptor(target, key); },
  });
  const external = new Proxy({ kind: 'vector', sourceId: 'tiles', source: { tiles: ['https://example.test/{z}/{x}/{y}.pbf'] }, sourceLayer: 'roads', render: 'line' }, {
    getOwnPropertyDescriptor(target, key) { if (key === 'kind' && ++externalReads > 1) throw new Error('Kind was inspected twice'); return Reflect.getOwnPropertyDescriptor(target, key); },
  });
  const result = projectMapDataLayerModel([legacy, external], { baseUrl: 'https://example.test/', projectGeoJson: (_row, descriptor) => {
    if (typeof descriptor === 'symbol') throw new Error('Expected data descriptor');
    expect(descriptor.value).to.equal('heatmap'); return { sourceId: 'legacy' };
  } });
  expect(result.ok).to.equal(true); expect(legacyReads).to.equal(1); expect(externalReads).to.equal(1);
  if (result.ok) { expect(result.geojson.length).to.equal(1); expect(result.external.length).to.equal(1); }
});


describe('canvas redraw revision admission', () => {
  it('defaults to zero, retains canvas identity and never forwards its revision to the native source', () => {
    const canvas = document.createElement('canvas');
    for (const fields of [{}, { redrawRevision: 3 }]) {
      const result = project([{ kind: 'canvas', sourceId: 'canvas', canvas, coordinates, ...fields }]);
      expect(result.ok).to.equal(true);
      if (!result.ok) return;
      expect(result.external[0]!.redrawRevision).to.equal('redrawRevision' in fields ? 3 : 0);
      expect(result.external[0]!.source['canvas'] === canvas).to.equal(true);
      expect(Object.hasOwn(result.external[0]!.source, 'redrawRevision')).to.equal(false);
    }
  });
  it('rejects fractional, unsafe and accessor revisions', () => {
    const row = { kind: 'canvas', sourceId: 'canvas', canvas: document.createElement('canvas'), coordinates };
    for (const redrawRevision of [-1, 0.5, Infinity, NaN, Number.MAX_SAFE_INTEGER + 1, '1', null, true]) {
      expect(project([{ ...row, redrawRevision }]).ok).to.equal(false);
    }
    let reads = 0;
    expect(project([{ ...row, get redrawRevision() { reads++; return 1; } }]).ok).to.equal(false);
    expect(reads).to.equal(0);
  });
  it('uses explicit owner origin for blobs independently of the HTTP resolution base', () => {
    const options = { baseUrl: 'https://cdn.test/maps/', ownerOrigin: 'https://owner.test', projectGeoJson: legacy };
    const row = { kind: 'image', sourceId: 'image', coordinates };
    expect(projectMapDataLayerModel([{ ...row, url: 'blob:https://owner.test/id' }], options).ok).to.equal(true);
    expect(projectMapDataLayerModel([{ ...row, url: 'blob:https://cdn.test/id' }], options).ok).to.equal(false);
    expect(projectMapDataLayerModel([{ ...row, url: 'blob:https://owner.test/id' }], { ...options, ownerOrigin: 'null' }).ok).to.equal(false);
    const remote = projectMapDataLayerModel([{ ...row, url: './image.png' }], options);
    expect(remote.ok && remote.external[0]!.source['url']).to.equal('https://cdn.test/maps/image.png');
  });

});


describe('map row bounds and physical label placement', () => {
  it('rejects invalid new GeoJSON bounds atomically without invoking descriptors', () => {
    let reads = 0;
    const rows = [
      { sourceId: 'geo', minZoom: 12, maxZoom: 3 },
      { sourceId: 'geo', minZoom: Infinity },
      { sourceId: 'geo', before: '' },
      { sourceId: 'geo', get maxZoom() { reads++; return 8; } },
    ];
    for (const row of rows) expect(project([row]).ok).to.equal(false);
    expect(reads).to.equal(0);
    expect(project([{ sourceId: 'geo', minZoom: 5, maxZoom: 5 }]).ok).to.equal(true);
  });
  it('projects frozen label placement and omits native defaults when not requested', () => {
    const offset = [0, 1.25];
    const label = projectMapLabelOptions({ field: 'name', anchor: 'top', offset });
    expect(label !== undefined).to.equal(true);
    if (!label) return;
    offset[1] = 9;
    const layer = buildMapLabelLayer('label', 'source', label, value => value ?? '#000');
    expect(layer['layout']).to.include({ 'text-anchor': 'top' });
    expect((layer['layout'] as Record<string, unknown>)['text-offset']).to.deep.equal([0, 1.25]);
    expect(Object.isFrozen((layer['layout'] as Record<string, unknown>)['text-offset'])).to.equal(true);
    const plain = projectMapLabelOptions({ field: 'name', anchor: undefined, offset: undefined });
    if (!plain) throw new Error('Expected label');
    const layout = buildMapLabelLayer('label', 'source', plain, value => value ?? '#000')['layout'] as object;
    expect(Object.hasOwn(layout, 'text-anchor')).to.equal(false);
    expect(Object.hasOwn(layout, 'text-offset')).to.equal(false);
  });
  it('rejects unsafe placement tuples and exact-token violations without reading getters', () => {
    let reads = 0;
    const getter = [0, 1]; Object.defineProperty(getter, '1', { get() { reads++; return 1; } });
    const extra = Object.assign([0, 1], { extra: true });
    for (const offset of [[], [0], [0, 1, 2], new Array(2), [NaN, 0], [0, Infinity], [17, 0], [0, -17], getter, extra]) {
      expect(projectMapLabelOptions({ field: 'name', offset }) === undefined).to.equal(true);
    }
    for (const anchor of ['TOP', ' top', 'top ', 'start', '', null]) {
      expect(projectMapLabelOptions({ field: 'name', anchor }) === undefined).to.equal(true);
    }
    expect(reads).to.equal(0);
    for (const anchor of ['center', 'left', 'right', 'top', 'bottom', 'top-left', 'top-right', 'bottom-left', 'bottom-right']) {
      expect(projectMapLabelOptions({ field: 'name', anchor, offset: [-16, 16], placement: 'line' }) !== undefined).to.equal(true);
    }
  });
});


describe('typed vector style integration', () => {
  it('caps generated layers when labels expand the admitted rows', () => {
    const model = project([{ ...vector, label: { field: 'name' } }]);
    if (!model.ok) throw new Error('Expected a vector layer with labels');
    const context = { nativeId: () => 'native', glyphs: true, hidden: new Set<string>(), color: () => '#000' };
    const rows = Array.from({ length: 64 }, () => model.external[0]!);
    expect(buildMapExternalLayers(rows, context).layers.length).to.equal(128);
    expect(() => buildMapExternalLayers([...rows, model.external[0]!], context)).to.throw('Map data layer limit exceeded.');
  });

  it('admits explicit vector paint and resolves only typed color outputs', () => {
    const model = project([{ ...vector, paint: {
      'line-color': ['match', ['get', 'var(--feature-key)'], 'var(--match-label)', 'var(--line-color)', '#0000ff'],
      'line-width': ['step', ['zoom'], 1, 4, 3],
    }, layout: { 'line-cap': 'round' }, filter: ['==', ['get', 'kind'], 'road'] }]);
    expect(model.ok).to.equal(true);
    if (!model.ok) return;
    const colors: string[] = [];
    const built = buildMapExternalLayers(model.external, { nativeId: () => 'native', glyphs: false, hidden: new Set(),
      color: value => value ?? '#000', styleColor: value => { colors.push(value); return value === 'var(--line-color)' ? '#ff0000' : value; } });
    expect(colors).to.deep.equal(['var(--line-color)', '#0000ff']);
    const layer = built.layers[0]!.layer;
    expect(JSON.stringify(layer['paint'])).to.include('var(--feature-key)').and.include('var(--match-label)').and.not.include('var(--line-color)');
    expect(layer['layout']).to.deep.equal({ 'line-cap': 'round' });
    expect(layer['filter']).to.deep.equal(['==', ['get', 'kind'], 'road']);
  });

  it('supports finite icon-only symbols without glyphs and retains category alpha', () => {
    const model = project([{ ...vector, render: 'symbol', category: 'quiet', opacity: 0.5,
      layout: { 'icon-image': ['match', ['get', 'kind'], 'road', 'road-icon', 'default-icon'], 'icon-size': 2 },
      paint: { 'icon-color': '#ff0000' } }]);
    expect(model.ok).to.equal(true);
    if (!model.ok) return;
    const built = buildMapExternalLayers(model.external, { nativeId: () => 'native', glyphs: false, hidden: new Set(['quiet']), color: value => value ?? '#000', styleColor: value => value });
    expect(built.layers.length).to.equal(1);
    const layer = built.layers[0]!.layer;
    expect(layer.type).to.equal('symbol');
    expect(layer['layout']).to.include({ 'icon-size': 2, 'icon-allow-overlap': false, 'icon-ignore-placement': false });
    expect(Object.hasOwn(layer['layout'] as object, 'text-field')).to.equal(false);
    expect((layer['paint'] as Record<string, unknown>)['icon-opacity']).to.equal(0.075);
  });

  it('applies the user filter to primary and secondary labels and restores flat defaults on omission', () => {
    const row = { ...vector, label: { field: 'name', anchor: 'top', offset: [0, 1.25] },
      paint: { 'line-width': 7 }, filter: ['==', ['get', 'kind'], 'road'] };
    const model = project([row]);
    expect(model.ok).to.equal(true);
    if (!model.ok) return;
    const context = { nativeId: () => 'native', glyphs: true, hidden: new Set<string>(), color: (value: string | undefined) => value ?? '#000' };
    const built = buildMapExternalLayers(model.external, context);
    expect(built.layers.length).to.equal(2);
    for (const entry of built.layers) expect(entry.layer['filter']).to.deep.equal(['==', ['get', 'kind'], 'road']);
    expect(built.layers[1]!.layer['layout']).to.include({ 'text-anchor': 'top' });
    expect(Object.hasOwn(built.layers[1]!.layer['paint'] as object, 'line-width')).to.equal(false);
    const plain = project([{ ...vector }]);
    if (!plain.ok) throw new Error('Expected default vector');
    const original = buildMapExternalLayers(plain.external, context).layers[0]!.layer;
    expect((original['paint'] as Record<string, unknown>)['line-width']).to.equal(2);
    expect(Object.hasOwn(original, 'filter')).to.equal(false);
    expect(Object.hasOwn(original, 'layout')).to.equal(false);
  });

  it('requires strict resolution for explicit colors without changing no-style compatibility', () => {
    const model = project([{ ...vector, paint: { 'line-color': 'not-a-color' } }]);
    if (!model.ok) throw new Error('Expected structural color admission');
    const context = { nativeId: () => 'native', glyphs: false, hidden: new Set<string>(), color: () => '#000' };
    expect(() => buildMapExternalLayers(model.external, context)).to.throw();
    expect(() => buildMapExternalLayers(model.external, { ...context, styleColor: () => { throw new Error('Invalid authored color'); } })).to.throw();
    const plain = project([vector]);
    if (!plain.ok) throw new Error('Expected default vector');
    expect(() => buildMapExternalLayers(plain.external, context)).not.to.throw();
  });

  it('rejects style keys, explicit undefined and malformed icon symbols before construction', () => {
    for (const extra of [{ paint: undefined }, { layout: undefined }, { filter: undefined },
      { paint: { 'line-opacity': 0.5 } }, { layout: { 'text-anchor': 'top' } },
      { paint: { 'line-width': ['+', 1, 2] } }, { render: 'symbol', layout: { 'icon-size': 2 } }]) {
      expect(project([{ ...vector, ...extra }]).ok).to.equal(false);
    }
  });
});

describe('map data layer model boundaries', () => {
  it('rejects an external row that is not a plain record and ignores a list whose length cannot be read', () => {
    class ExternalRow { kind = 'vector'; sourceId = 'roads'; }
    expect(project([new ExternalRow()]).ok).to.equal(false);
    const unreadable = new Proxy<unknown[]>([vector], { getOwnPropertyDescriptor() { throw new Error('hostile length'); } });
    expect(project(unreadable)).to.deep.equal({ ok: true, geojson: [], external: [] });
  });

  it('rejects a canvas data layer where canvas elements do not exist', () => {
    const canvas = document.createElement('canvas');
    const rows = [{ kind: 'canvas', sourceId: 'pixels', canvas, coordinates }];
    expect(project(rows).ok).to.equal(true);
    const saved = Object.getOwnPropertyDescriptor(window, 'HTMLCanvasElement')!;
    Object.defineProperty(window, 'HTMLCanvasElement', { configurable: true, writable: true, value: undefined });
    try { expect(project(rows).ok).to.equal(false); }
    finally { Object.defineProperty(window, 'HTMLCanvasElement', saved); }
    expect(project(rows).ok).to.equal(true);
  });
});
