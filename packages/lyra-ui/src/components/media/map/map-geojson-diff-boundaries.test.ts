import { expect } from '@open-wc/testing';
import { buildGeoJsonUpdateDiff, projectGeoJson } from './map-geojson-diff.js';

function collection(score: number, geometry: unknown = { type: 'Point', coordinates: [1, 2] }) {
  return { type: 'FeatureCollection', features: [{ type: 'Feature', id: 'point', geometry, properties: { score } }] };
}
const pointGeometry = () => ({ type: 'Point', coordinates: [1, 2] });
const lineGeometry = (points: number) => ({ type: 'LineString', coordinates: Array.from({ length: points }, (_, index) => [index / 1000, index / 2000]) });
const featureOf = (id: string, geometry: unknown, score = 1) => ({ type: 'Feature', id, geometry, properties: { score } });
const collectionOf = (...features: unknown[]) => ({ type: 'FeatureCollection', features });
const scoreUpdate = (id: string, value: number) => ({ id, addOrUpdateProperties: [{ key: 'score', value }], removeProperties: [] });

it('rejects revoked GeoJSON roots and feature arrays without poisoning later valid diffs', () => {
  const root = Proxy.revocable(collection(1), {});
  const features = Proxy.revocable(collection(1).features, {});
  root.revoke();
  features.revoke();
  for (const invalid of [root.proxy, { type: 'FeatureCollection', features: features.proxy }]) {
    const projection = projectGeoJson(invalid);
    expect(projection.collection).to.equal(undefined);
    expect(projection.diagnostics).to.deep.equal([]);
    expect(buildGeoJsonUpdateDiff(collection(1), invalid)).to.equal(null);
    expect(buildGeoJsonUpdateDiff(invalid, collection(2))).to.equal(null);
  }
  expect(buildGeoJsonUpdateDiff(collection(1), collection(2))).to.deep.equal({
    update: [{ id: 'point', addOrUpdateProperties: [{ key: 'score', value: 2 }], removeProperties: [] }],
  });
});

it('rejects geometry whose prototype cannot be inspected while retaining safe feature diagnostics', () => {
  let inspections = 0;
  const geometry = new Proxy({ type: 'Point', coordinates: [1, 2] }, {
    getPrototypeOf() { inspections += 1; throw new Error('prototype unavailable'); },
  });
  const invalid = collection(1, geometry);
  const projection = projectGeoJson(invalid);
  expect(inspections).to.equal(1);
  expect(projection.collection).to.equal(undefined);
  expect(projection.diagnostics.map(feature => ({ id: feature.id, index: feature.index, properties: [...feature.properties] }))).to.deep.equal([
    { id: 'point', index: 0, properties: [['score', 1]] },
  ]);
  expect(buildGeoJsonUpdateDiff(invalid, collection(2))).to.equal(null);
  expect(buildGeoJsonUpdateDiff(collection(1), collection(2))?.update).to.have.length(1);
});

it('stops projecting a geometry that exceeds the bounded work budget and keeps the property diagnostics', () => {
  const small = projectGeoJson(collection(1, lineGeometry(6_000)));
  const large = projectGeoJson(collection(1, lineGeometry(12_000)));
  expect(small.collection !== undefined).to.equal(true);
  expect(large.collection).to.equal(undefined);
  expect(large.diagnostics.map(feature => feature.id)).to.deep.equal(['point']);
  expect(buildGeoJsonUpdateDiff(collection(1, lineGeometry(6_000)), collection(2, lineGeometry(6_000)))?.update).to.deep.equal([scoreUpdate('point', 2)]);
  expect(buildGeoJsonUpdateDiff(collection(1, lineGeometry(12_000)), collection(2, lineGeometry(12_000)))).to.equal(null);
});

it('rejects geometry records whose prototype does not carry the native Object constructor', () => {
  const prototypes: Record<string, object> = {
    'a prototype without a constructor': Object.create(null) as object,
    'a non-function constructor': Object.create(null, { constructor: { value: 5 } }) as object,
    'an accessor constructor': Object.create(null, { constructor: { get() { return Object; } } }) as object,
  };
  for (const [name, prototype] of Object.entries(prototypes)) {
    const geometry = Object.assign(Object.create(prototype) as object, pointGeometry());
    const projection = projectGeoJson(collection(1, geometry));
    expect(projection.collection, name).to.equal(undefined);
    expect(projection.diagnostics.length, name).to.equal(1);
    expect(buildGeoJsonUpdateDiff(collection(1, geometry), collection(2)), name).to.equal(null);
  }
});

it('compares sparse coordinate arrays slot by slot', () => {
  const sparse = () => ({ type: 'MultiPoint', coordinates: [[1, 2], , [5, 6]] });
  const filled = { type: 'MultiPoint', coordinates: [[1, 2], [3, 4], [5, 6]] };
  expect(projectGeoJson(collection(1, sparse())).collection !== undefined).to.equal(true);
  expect(buildGeoJsonUpdateDiff(collection(1, sparse()), collection(2, sparse()))?.update).to.deep.equal([scoreUpdate('point', 2)]);
  const toFilled = buildGeoJsonUpdateDiff(collection(1, sparse()), collection(1, filled));
  expect(toFilled?.update.map(update => update.newGeometry === filled)).to.deep.equal([true]);
  const toSparse = sparse();
  const fromFilled = buildGeoJsonUpdateDiff(collection(1, filled), collection(1, toSparse));
  expect(fromFilled?.update.map(update => update.newGeometry === toSparse)).to.deep.equal([true]);
});

it('treats a missing geometry member as an absent geometry', () => {
  const bare = (score: number) => collectionOf({ type: 'Feature', id: 'point', properties: { score } });
  expect(buildGeoJsonUpdateDiff(bare(1), bare(2))?.update).to.deep.equal([scoreUpdate('point', 2)]);
  expect(buildGeoJsonUpdateDiff(bare(1), collection(1, pointGeometry()))?.update).to.deep.equal([
    { id: 'point', newGeometry: pointGeometry(), addOrUpdateProperties: [], removeProperties: [] },
  ]);
  // A geometry that becomes absent has no newGeometry form.
  expect(buildGeoJsonUpdateDiff(collection(1), bare(1))).to.equal(null);
});

it('compares each feature geometry on its own, so sharing one object across features is not a change', () => {
  const shared = pointGeometry();
  const copies = () => collectionOf(featureOf('a', pointGeometry()), featureOf('b', pointGeometry()));
  const aliased = () => collectionOf(featureOf('a', shared), featureOf('b', shared));
  expect(buildGeoJsonUpdateDiff(copies(), aliased())).to.deep.equal({ update: [] });
  expect(buildGeoJsonUpdateDiff(aliased(), copies())).to.deep.equal({ update: [] });
  const another = pointGeometry();
  expect(buildGeoJsonUpdateDiff(aliased(), collectionOf(featureOf('a', another, 2), featureOf('b', another)))).to.deep.equal({ update: [scoreUpdate('a', 2)] });
});

it('ignores enumerable members inherited from a foreign realm prototype', () => {
  const frame = document.createElement('iframe');
  document.body.append(frame);
  try {
    const realm = frame.contentWindow as unknown as typeof globalThis;
    Object.defineProperty(realm.Object.prototype, 'inheritedLabel', { value: 'x', enumerable: true, configurable: true });
    const foreign = Object.assign(new realm.Object(), pointGeometry());
    const enumerated: string[] = [];
    for (const key in foreign) enumerated.push(key);
    expect(enumerated).to.deep.equal(['type', 'coordinates', 'inheritedLabel']);
    expect(projectGeoJson(collection(1, foreign)).collection !== undefined).to.equal(true);
    expect(buildGeoJsonUpdateDiff(collection(1, foreign), collection(2))?.update).to.deep.equal([scoreUpdate('point', 2)]);
  } finally { frame.remove(); }
});

it('requests a full source update when comparing shared route geometry would exhaust the collection budget', () => {
  // Features can represent different services travelling the same detailed route.
  const routes = (count: number, score: number) => {
    const geometry = lineGeometry(2400);
    return collectionOf(...Array.from({ length: count }, (_, index) => featureOf(String(index), geometry, score)));
  };
  const before = routes(9, 10), after = routes(9, 20);
  expect(projectGeoJson(before).collection?.ordered.length).to.equal(9);
  expect(projectGeoJson(after).collection?.ordered.length).to.equal(9);
  expect(buildGeoJsonUpdateDiff(before, after)).to.equal(null);
  expect(buildGeoJsonUpdateDiff(routes(1, 10), routes(1, 20))?.update).to.deep.equal([scoreUpdate('0', 20)]);
});

it('projects non-numeric array primitives, numeric geometry fields, and top-level numeric geometry values cleanly', () => {
  const richBefore = { type: 'Point', coordinates: [1, 2], tags: ['a', true, null, undefined], precision: 3 };
  const richSame = { type: 'Point', coordinates: [1, 2], tags: ['a', true, null, undefined], precision: 3 };
  const richChangedTags = { type: 'Point', coordinates: [1, 2], tags: ['b', false, null, undefined], precision: 3 };
  const richChangedPrecision = { type: 'Point', coordinates: [1, 2], tags: ['a', true, null, undefined], precision: 4 };
  expect(buildGeoJsonUpdateDiff(collection(1, richBefore), collection(2, richSame))).to.deep.equal({
    update: [scoreUpdate('point', 2)],
  });
  expect(buildGeoJsonUpdateDiff(collection(1, richBefore), collection(1, richChangedTags))).to.deep.equal({
    update: [{ id: 'point', newGeometry: richChangedTags, addOrUpdateProperties: [], removeProperties: [] }],
  });
  expect(buildGeoJsonUpdateDiff(collection(1, richBefore), collection(1, richChangedPrecision))).to.deep.equal({
    update: [{ id: 'point', newGeometry: richChangedPrecision, addOrUpdateProperties: [], removeProperties: [] }],
  });

  // Non-finite numeric fields inside geometry objects and invalid bbox values reject incremental diffing.
  const nonFiniteField = collection(1, { type: 'Point', coordinates: [1, 2], precision: Number.NaN });
  expect(projectGeoJson(nonFiniteField).collection).to.equal(undefined);
  expect(projectGeoJson(nonFiniteField).diagnostics.map(f => f.id)).to.deep.equal(['point']);
  expect(buildGeoJsonUpdateDiff(collection(1), nonFiniteField)).to.equal(null);

  const badBbox = collectionOf({ type: 'Feature', id: 'point', properties: { score: 1 }, geometry: pointGeometry(), bbox: [0, 0, Number.NaN, 1] });
  expect(projectGeoJson(badBbox).collection).to.equal(undefined);
  expect(projectGeoJson(badBbox).diagnostics.map(f => f.id)).to.deep.equal(['point']);

  // Top-level numeric geometry/bbox values accept finite numbers and reject non-finite numbers.
  const finiteTop = collection(1, 42);
  expect(projectGeoJson(finiteTop).collection !== undefined).to.equal(true);
  expect(buildGeoJsonUpdateDiff(finiteTop, collection(2, 42))).to.deep.equal({ update: [scoreUpdate('point', 2)] });
  expect(projectGeoJson(collection(1, Number.NaN)).collection).to.equal(undefined);
  expect(projectGeoJson(collectionOf({ type: 'Feature', id: 'point', properties: { score: 1 }, geometry: pointGeometry(), bbox: Number.POSITIVE_INFINITY })).collection).to.equal(undefined);
});

it('rejects depth-limit containers, vanishing proxy descriptors, throwing ownKeys, and exact-budget bbox exhaustion', () => {
  // 101 nested containers reach projectGeoJsonComparableValue at depth 101 (> 100) without an earlier primitive.
  let deepArrays: unknown = [];
  for (let depth = 0; depth < 101; depth += 1) deepArrays = [deepArrays];
  expect(projectGeoJson(collection(1, deepArrays)).collection).to.equal(undefined);

  // Depth-100 containers holding string or numeric leaves fail the inline depth+1 check.
  let deepStringArray: unknown = ['leaf'];
  for (let depth = 0; depth < 100; depth += 1) deepStringArray = [deepStringArray];
  expect(projectGeoJson(collection(1, deepStringArray)).collection).to.equal(undefined);

  let deepNumericObject: unknown = { precision: 7 };
  for (let depth = 0; depth < 100; depth += 1) deepNumericObject = { nested: deepNumericObject };
  expect(projectGeoJson(collection(1, deepNumericObject)).collection).to.equal(undefined);

  // Proxy whose ownKeys throws fails plain-object geometry projection cleanly.
  const unlistableGeometry = new Proxy(pointGeometry(), {
    ownKeys() { throw new TypeError('keys unavailable'); },
  });
  expect(projectGeoJson(collection(1, unlistableGeometry)).collection).to.equal(undefined);
  expect(projectGeoJson(collection(1, unlistableGeometry)).diagnostics.length).to.equal(1);

  // Proxies whose keys vanish between Object.keys() and getOwnPropertyDescriptor() skip the vanished key cleanly.
  let geomDescriptorCalls = 0;
  const vanishingGeometry = new Proxy({ type: 'Point', coordinates: [1, 2], transient: 'gone' }, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'transient') {
        geomDescriptorCalls += 1;
        if (geomDescriptorCalls > 1) return undefined;
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  });
  expect(projectGeoJson(collection(1, vanishingGeometry)).collection !== undefined).to.equal(true);
  expect(geomDescriptorCalls).to.equal(2);

  let propDescriptorCalls = 0;
  const vanishingProps = new Proxy({ score: 1, transient: 'gone' }, {
    getOwnPropertyDescriptor(target, key) {
      if (key === 'transient') {
        propDescriptorCalls += 1;
        if (propDescriptorCalls > 1) return undefined;
      }
      return Reflect.getOwnPropertyDescriptor(target, key);
    },
  });
  const propProjection = projectGeoJson(collectionOf({ type: 'Feature', id: 'point', properties: vanishingProps, geometry: pointGeometry() }));
  expect(propProjection.collection !== undefined).to.equal(true);
  expect([...propProjection.diagnostics[0]!.properties]).to.deep.equal([['score', 1]]);
  expect(propDescriptorCalls).to.equal(2);

  // Spending the exact 50,000 projection work budget inside geometry leaves zero work for the absent bbox step.
  const exactBudgetFeature = (count: number) => collectionOf({
    type: 'Feature',
    id: 'point',
    properties: null,
    geometry: { type: 'Point', coordinates: Array.from({ length: count }, (_, index) => index) },
  });
  expect(projectGeoJson(exactBudgetFeature(24_993)).collection !== undefined).to.equal(true);
  const exhaustedAtBbox = projectGeoJson(exactBudgetFeature(24_994));
  expect(exhaustedAtBbox.collection).to.equal(undefined);
  expect(exhaustedAtBbox.diagnostics.map(f => f.id)).to.deep.equal(['point']);
});

it('handles shared inner coordinate references, aliased-geometry reuse, and budget exhaustion in nested and object comparisons', () => {
  // Different outer geometries sharing the exact same coordinates array hit the inner Object.is fast path.
  const sharedCoords = [[0, 0], [1, 1]];
  const sharedBefore = collection(1, { type: 'LineString', coordinates: sharedCoords });
  const sharedAfter = collection(2, { type: 'LineString', coordinates: sharedCoords });
  expect(buildGeoJsonUpdateDiff(sharedBefore, sharedAfter)).to.deep.equal({
    update: [scoreUpdate('point', 2)],
  });

  // Reusing an internally aliased geometry across features preserves aliasing awareness across diffs.
  const sharedRing = [[0, 0], [1, 0], [1, 1], [0, 0]];
  const aliasedPolygon = { type: 'Polygon', coordinates: [sharedRing, sharedRing] };
  const unaliasedPolygon = { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]], [[0, 0], [1, 0], [1, 1], [0, 0]]] };
  const aliasedTwo = collectionOf(featureOf('a', aliasedPolygon, 1), featureOf('b', aliasedPolygon, 1));
  const unaliasedTwo = collectionOf(featureOf('a', unaliasedPolygon, 2), featureOf('b', unaliasedPolygon, 2));
  const aliasDiff = buildGeoJsonUpdateDiff(aliasedTwo, unaliasedTwo);
  expect(aliasDiff?.update.map(entry => entry.id)).to.deep.equal(['a', 'b']);
  expect(aliasDiff?.update.every(entry => entry.newGeometry === unaliasedPolygon)).to.equal(true);

  // Exhausting comparison work at nested-container entry falls back to full source replacement.
  const nestedContainers = (score: number) => {
    const geometry = { type: 'MultiPoint', coordinates: Array.from({ length: 4_500 }, () => []) };
    return collectionOf(...Array.from({ length: 12 }, (_, index) => featureOf(String(index), geometry, score)));
  };
  expect(buildGeoJsonUpdateDiff(nestedContainers(1), nestedContainers(2))).to.equal(null);

  // Exhausting comparison work while checking plain-object primitive keys falls back to full replacement.
  const wideObject = (score: number) => {
    const geometry: Record<string, unknown> = { type: 'Point' };
    for (let index = 0; index < 4_500; index += 1) geometry[`k${index}`] = index;
    return collectionOf(...Array.from({ length: 12 }, (_, index) => featureOf(String(index), geometry, score)));
  };
  expect(buildGeoJsonUpdateDiff(wideObject(1), wideObject(2))).to.equal(null);
});
