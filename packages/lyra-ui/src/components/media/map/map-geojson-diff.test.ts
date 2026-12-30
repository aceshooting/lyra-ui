import { expect } from '@open-wc/testing';
import {
  buildGeoJsonUpdateDiff,
  buildProjectedGeoJsonPropertyDiff,
  createGeoJsonProjectionCache,
  projectAdmittedGeoJson,
  projectGeoJson,
  resetGeoJsonProjectionCache,
} from './map-geojson-diff.js';

type Id = string | number;
const point = (x: number, y = 0) => ({ type: 'Point', coordinates: [x, y] });
const feature = (id: Id | undefined, geometry: unknown, properties: Record<string, unknown> = {}) =>
  id === undefined ? { type: 'Feature', geometry, properties } : { type: 'Feature', id, geometry, properties };
const collection = (...features: unknown[]) => ({ type: 'FeatureCollection', features });

describe('GeoJSON geometry diffs by stable feature id', () => {
  it('moves a point coordinate with newGeometry carrying the caller geometry identity', () => {
    const moved = point(5, 6);
    const before = collection(feature('a', point(1, 2), { v: 1 }), feature('b', point(3, 4), { v: 2 }));
    const after = collection(feature('a', moved, { v: 1 }), feature('b', point(3, 4), { v: 2 }));
    const snapshot = structuredClone(after);
    const diff = buildGeoJsonUpdateDiff(before, after);
    expect(diff).to.deep.equal({
      update: [{ id: 'a', newGeometry: { type: 'Point', coordinates: [5, 6] }, addOrUpdateProperties: [], removeProperties: [] }],
    });
    expect(diff!.update[0]!.newGeometry === moved).to.equal(true);
    expect(after).to.deep.equal(snapshot);
  });

  it('combines a geometry type change with property additions and removals in one update', () => {
    const line = { type: 'LineString', coordinates: [[0, 0], [1, 1]] };
    const diff = buildGeoJsonUpdateDiff(
      collection(feature(7, point(0), { keep: 1, drop: 2 })),
      collection(feature(7, line, { keep: 3, add: 4 })),
    );
    expect(diff).to.deep.equal({
      update: [{
        id: 7, newGeometry: line,
        addOrUpdateProperties: [{ key: 'keep', value: 3 }, { key: 'add', value: 4 }], removeProperties: ['drop'],
      }],
    });
  });

  it('removes and adds features while updating a retained geometry', () => {
    const diff = buildGeoJsonUpdateDiff(
      collection(feature('a', point(0)), feature('gone', point(9))),
      collection(feature('a', point(1)), feature('new', point(2))),
    );
    expect(diff?.remove).to.deep.equal(['gone']);
    expect(diff?.add?.map((entry) => entry.id)).to.deep.equal(['new']);
    expect(diff?.update.map((entry) => [entry.id, entry.newGeometry])).to.deep.equal([['a', point(1)]]);
  });

  it('treats numeric and string ids as different features', () => {
    const diff = buildGeoJsonUpdateDiff(collection(feature(1, point(0))), collection(feature('1', point(1))));
    expect(diff?.remove).to.deep.equal([1]);
    expect(diff?.add?.map((entry) => entry.id)).to.deep.equal(['1']);
    expect(diff?.update).to.deep.equal([]);
  });

  it('falls back for duplicate or missing ids on either side', () => {
    const safe = collection(feature('a', point(0)), feature('b', point(1)));
    const duplicate = collection(feature('a', point(0)), feature('a', point(1)));
    const missing = collection(feature('a', point(0)), feature(undefined, point(1)));
    for (const unsafe of [duplicate, missing]) {
      expect(buildGeoJsonUpdateDiff(safe, unsafe)).to.equal(null);
      expect(buildGeoJsonUpdateDiff(unsafe, safe)).to.equal(null);
    }
  });

  it('falls back when a changed geometry has no newGeometry form or a bbox changes', () => {
    expect(buildGeoJsonUpdateDiff(collection(feature('a', point(0))), collection(feature('a', null)))).to.equal(null);
    expect(buildGeoJsonUpdateDiff(collection(feature('a', point(0))), collection({ type: 'Feature', id: 'a', properties: {} }))).to.equal(null);
    const boxed = (bbox: number[]) => collection({ type: 'Feature', id: 'a', bbox, geometry: point(0), properties: {} });
    expect(buildGeoJsonUpdateDiff(boxed([0, 0, 1, 1]), boxed([0, 0, 2, 2]))).to.equal(null);
  });

  it('accepts a geometry added to a feature that had none', () => {
    const diff = buildGeoJsonUpdateDiff(collection(feature('a', null)), collection(feature('a', point(3))));
    expect(diff?.update).to.deep.equal([{ id: 'a', newGeometry: point(3), addOrUpdateProperties: [], removeProperties: [] }]);
  });

  it('keeps the whole replacement for a geometry changed in place or after an explicit refresh', () => {
    const shared = point(0);
    const sharedFeature = feature('a', shared);
    const beforeProjection = projectGeoJson(collection(sharedFeature));
    shared.coordinates[0] = 4;
    // The engine already holds the mutated object, so it could not invalidate the old position.
    expect(buildProjectedGeoJsonPropertyDiff(beforeProjection, projectGeoJson(collection(feature('a', shared))))).to.equal(null);
    expect(buildProjectedGeoJsonPropertyDiff(beforeProjection, projectGeoJson(collection(sharedFeature)))).to.equal(null);
    expect(buildProjectedGeoJsonPropertyDiff(beforeProjection, projectAdmittedGeoJson(collection(feature('a', point(4))), true))).to.equal(null);
    const replaced = buildProjectedGeoJsonPropertyDiff(beforeProjection, projectAdmittedGeoJson(collection(feature('a', point(4)))));
    expect(replaced?.update.map((entry) => entry.id)).to.deep.equal(['a']);
  });

  it('preserves incremental GeoJSON diffing for 20,000 point features', () => {
    const features = Array.from({ length: 20_000 }, (_, id) => feature(id, point(id * 0.001), { score: 1 }));
    const before = collection(...features);
    const updated = features.slice();
    updated[15_000] = feature(15_000, point(99), { score: 2 });
    const after = collection(...updated);
    const cache = createGeoJsonProjectionCache();
    const prev = projectAdmittedGeoJson(before, false, cache);
    const next = projectAdmittedGeoJson(after, false, cache);
    const diff = buildProjectedGeoJsonPropertyDiff(prev, next);
    expect(diff).not.to.equal(null);
    expect(diff!.update).to.have.length(1);
    expect(diff!.update[0]).to.deep.equal({
      id: 15_000,
      newGeometry: point(99),
      addOrUpdateProperties: [{ key: 'score', value: 2 }],
      removeProperties: [],
    });
  });

  it('replaces a large source once the changes outweigh it, without comparing the rest', () => {
    const points = (score: number, changed = 20_000) => collection(...Array.from({ length: 20_000 }, (_, id) =>
      feature(id, point(id * 0.001), { score: id < changed ? score : 0 })));
    const previous = projectGeoJson(points(1));
    const all = projectGeoJson(points(2));
    let compared = 0;
    const ordered = all.collection!.ordered.map((entry) => ({ ...entry, get bbox() { compared += 1; return entry.bbox; } }));
    expect(buildProjectedGeoJsonPropertyDiff(previous, { ...all, collection: { ...all.collection!, ordered } })).to.equal(null);
    expect(compared, 'features compared before it stops').to.be.within(1_000, 12_000);

    const few = buildProjectedGeoJsonPropertyDiff(projectGeoJson(points(1, 6_000)), projectGeoJson(points(2, 6_000)));
    expect(few?.update.length, 'a smaller share stays incremental').to.equal(6_000);
    const added = collection(...Array.from({ length: 20_000 }, (_, id) => feature(`new-${id}`, point(id * 0.001))));
    expect(buildProjectedGeoJsonPropertyDiff(previous, projectGeoJson(added)), 'every feature replaced').to.equal(null);
  });

  it('replaces a shrinking source when even the removal ids outweigh the remaining data', () => {
    const rows = Array.from({ length: 1_002 }, (_, id) => feature(id, point(0)));
    const previous = projectGeoJson(collection(...rows));
    const shrink = (count: number) =>
      buildProjectedGeoJsonPropertyDiff(previous, projectGeoJson(collection(...rows.slice(0, count))));
    expect(shrink(0)).to.equal(null);
    expect(shrink(1)).to.equal(null);
    expect(shrink(2)?.remove).to.have.length(1_000);
  });

  it('copies a large collection for the comparison only when it reuses most of its features', () => {
    const cache = createGeoJsonProjectionCache();
    let reads = 0;
    const row = (id: number, score = 0) => {
      const value = feature(id, point(id * 0.001), { score });
      return new Proxy(value, { getOwnPropertyDescriptor(target, key) { reads += 1; return Reflect.getOwnPropertyDescriptor(target, key); } });
    };
    const rows = Array.from({ length: 12_000 }, (_, id) => row(id));
    const admit = (list: unknown[]) => projectAdmittedGeoJson(collection(...list), false, cache);
    const loaded = admit(rows);
    reads = 0;
    expect(buildProjectedGeoJsonPropertyDiff(loaded, admit(rows.map((_, id) => row(id, 1)))), 'a full rebuild').to.equal(null);
    expect(reads, 'features read for a full rebuild').to.equal(0);

    const change = (id: number, score: number) => rows.map((entry, index) => (index === id ? row(id, score) : entry));
    const first = admit(change(1, 1));
    expect(buildProjectedGeoJsonPropertyDiff(first, admit(change(2, 5)))?.update.map((entry) => entry.id)).to.deep.equal([1, 2]);

    rows[3]!.properties!['score'] = 9;
    expect(buildProjectedGeoJsonPropertyDiff(first, admit([...rows]))?.update.map((entry) => entry.id), 'edited in place').to.deep.equal([1, 3]);
  });

  it('keeps full property changes incremental for small sources and detailed shapes', () => {
    const ring = Array.from({ length: 200 }, (_, index) => [Math.cos(index), Math.sin(index)]);
    const shapes = (count: number, geometry: unknown, score: number) =>
      projectGeoJson(collection(...Array.from({ length: count }, (_, id) => feature(id, geometry, { score }))));
    for (const [count, geometry] of [[1_000, point(1)], [3_000, { type: 'Polygon', coordinates: [ring] }]] as const) {
      const diff = buildProjectedGeoJsonPropertyDiff(shapes(count, geometry, 1), shapes(count, geometry, 2));
      expect(diff?.update.length).to.equal(count);
    }
  });

  it('reuses unchanged geometries, reads edited feature fields again and isolates per-instance cache refresh', () => {
    let reads = 0;
    const stableGeometry = new Proxy(point(1), {
      getOwnPropertyDescriptor(target, key) {
        reads++;
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    const stableFeature = feature('stable', stableGeometry, { score: 10 });
    const cacheA = createGeoJsonProjectionCache();
    const cacheB = createGeoJsonProjectionCache();
    const projA1 = projectAdmittedGeoJson(collection(stableFeature, feature('a', point(2), { score: 1 })), false, cacheA);
    projectAdmittedGeoJson(collection(stableFeature, feature('b', point(3), { score: 2 })), false, cacheB);
    reads = 0;

    // The same feature objects in a new collection: their geometry is not walked again, while an
    // in-place property edit and a replaced properties object both reach the diff.
    stableFeature.properties['score'] = 11;
    const colA2 = collection(stableFeature, feature('a', point(2), { score: 9 }));
    const projA2 = projectAdmittedGeoJson(colA2, false, cacheA);
    expect(buildProjectedGeoJsonPropertyDiff(projA1, projA2)?.update).to.deep.equal([
      { id: 'stable', addOrUpdateProperties: [{ key: 'score', value: 11 }], removeProperties: [] },
      { id: 'a', addOrUpdateProperties: [{ key: 'score', value: 9 }], removeProperties: [] },
    ]);
    stableFeature.properties = { speed: 5 };
    const projA3 = projectAdmittedGeoJson(collection(...colA2.features), false, cacheA);
    expect(buildProjectedGeoJsonPropertyDiff(projA2, projA3)?.update).to.deep.equal([
      { id: 'stable', addOrUpdateProperties: [{ key: 'speed', value: 5 }], removeProperties: ['score'] },
    ]);
    expect(reads, 'unchanged geometry is not re-reflected').to.equal(0);

    // Refreshing cacheA must not evict cacheB's geometry snapshots.
    resetGeoJsonProjectionCache(cacheA);
    projectAdmittedGeoJson(colA2, true, cacheA);
    reads = 0;
    const projB2 = projectAdmittedGeoJson(collection(stableFeature, feature('b', point(4), { score: 3 })), false, cacheB);
    expect(projB2.collection?.ordered.length).to.equal(2);
    expect(reads, 'refreshing Map A does not evict Map B cache').to.equal(0);
  });
});
