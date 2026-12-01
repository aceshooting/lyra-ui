import { expect } from '@open-wc/testing';
import {
  buildGeoJsonPropertyDiff,
  buildProjectedGeoJsonPropertyDiff,
  projectAdmittedGeoJson,
  projectGeoJson,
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
    const diff = buildGeoJsonPropertyDiff(before, after);
    expect(diff).to.deep.equal({
      update: [{ id: 'a', newGeometry: { type: 'Point', coordinates: [5, 6] }, addOrUpdateProperties: [], removeProperties: [] }],
    });
    expect(diff!.update[0]!.newGeometry === moved).to.equal(true);
    expect(after).to.deep.equal(snapshot);
  });

  it('combines a geometry type change with property additions and removals in one update', () => {
    const line = { type: 'LineString', coordinates: [[0, 0], [1, 1]] };
    const diff = buildGeoJsonPropertyDiff(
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
    const diff = buildGeoJsonPropertyDiff(
      collection(feature('a', point(0)), feature('gone', point(9))),
      collection(feature('a', point(1)), feature('new', point(2))),
    );
    expect(diff?.remove).to.deep.equal(['gone']);
    expect(diff?.add?.map((entry) => entry.id)).to.deep.equal(['new']);
    expect(diff?.update.map((entry) => [entry.id, entry.newGeometry])).to.deep.equal([['a', point(1)]]);
  });

  it('treats numeric and string ids as different features', () => {
    const diff = buildGeoJsonPropertyDiff(collection(feature(1, point(0))), collection(feature('1', point(1))));
    expect(diff?.remove).to.deep.equal([1]);
    expect(diff?.add?.map((entry) => entry.id)).to.deep.equal(['1']);
    expect(diff?.update).to.deep.equal([]);
  });

  it('falls back for duplicate or missing ids on either side', () => {
    const safe = collection(feature('a', point(0)), feature('b', point(1)));
    const duplicate = collection(feature('a', point(0)), feature('a', point(1)));
    const missing = collection(feature('a', point(0)), feature(undefined, point(1)));
    for (const unsafe of [duplicate, missing]) {
      expect(buildGeoJsonPropertyDiff(safe, unsafe)).to.equal(null);
      expect(buildGeoJsonPropertyDiff(unsafe, safe)).to.equal(null);
    }
  });

  it('falls back when a changed geometry has no newGeometry form or a bbox changes', () => {
    expect(buildGeoJsonPropertyDiff(collection(feature('a', point(0))), collection(feature('a', null)))).to.equal(null);
    expect(buildGeoJsonPropertyDiff(collection(feature('a', point(0))), collection({ type: 'Feature', id: 'a', properties: {} }))).to.equal(null);
    const boxed = (bbox: number[]) => collection({ type: 'Feature', id: 'a', bbox, geometry: point(0), properties: {} });
    expect(buildGeoJsonPropertyDiff(boxed([0, 0, 1, 1]), boxed([0, 0, 2, 2]))).to.equal(null);
  });

  it('accepts a geometry added to a feature that had none', () => {
    const diff = buildGeoJsonPropertyDiff(collection(feature('a', null)), collection(feature('a', point(3))));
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
});
