import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import { buildGeoJsonUpdateDiff } from './map-geojson-diff.js';

it('emits exactly the changed score for stable ids and equivalent geometry without changing caller data', async () => {
  const inputs = fc.record({
    id: fc.oneof(fc.integer(), fc.string({ maxLength: 40 })),
    beforeScore: fc.integer(),
    candidateScore: fc.integer(),
    unchanged: fc.boolean(),
    longitude: fc.integer({ min: -180, max: 180 }),
    latitude: fc.integer({ min: -90, max: 90 }),
  });
  await fc.assert(fc.property(inputs, ({ id, beforeScore, candidateScore, unchanged, longitude, latitude }) => {
    const afterScore = unchanged ? beforeScore : candidateScore;
    const beforeGeometry = { type: 'Point', coordinates: [longitude, latitude] };
    const afterGeometry = { type: 'Point', coordinates: [longitude, latitude] };
    const beforeFeature = { type: 'Feature', id, geometry: beforeGeometry, properties: { score: beforeScore } };
    const afterFeature = { type: 'Feature', id, geometry: afterGeometry, properties: { score: afterScore } };
    const before = { type: 'FeatureCollection', features: [beforeFeature] };
    const after = { type: 'FeatureCollection', features: [afterFeature] };
    const beforeValue = structuredClone(before);
    const afterValue = structuredClone(after);

    const actual = buildGeoJsonUpdateDiff(before, after);
    const expected = {
      update: beforeScore === afterScore ? [] : [{
        id, addOrUpdateProperties: [{ key: 'score', value: afterScore }], removeProperties: [],
      }],
    };
    expect(actual).to.deep.equal(expected);
    expect(before).to.deep.equal(beforeValue);
    expect(after).to.deep.equal(afterValue);
    expect(before.features[0] === beforeFeature).to.equal(true);
    expect(after.features[0] === afterFeature).to.equal(true);
    expect(beforeFeature.geometry === beforeGeometry).to.equal(true);
    expect(afterFeature.geometry === afterGeometry).to.equal(true);
    expect(Object.isFrozen(beforeGeometry)).to.equal(false);
    expect(Object.isFrozen(afterGeometry)).to.equal(false);
  }), propertyRuns());
});

type DiffId = string | number;
interface DiffFeature { type: 'Feature'; id?: DiffId; geometry: unknown; properties: Record<string, unknown> }

/** Mirrors maplibre-gl's `applySourceDiff()` order: remove, add, then per-feature geometry and
 * property updates on a shallow copy, in a Map keyed by feature id. */
function applyDiff(previous: readonly DiffFeature[], diff: NonNullable<ReturnType<typeof buildGeoJsonUpdateDiff>>): DiffFeature[] {
  const features = new Map<DiffId, DiffFeature>(previous.map((entry) => [entry.id!, entry]));
  for (const id of diff.remove ?? []) features.delete(id);
  for (const entry of diff.add ?? []) features.set(entry.id!, entry as unknown as DiffFeature);
  for (const update of diff.update) {
    const existing = features.get(update.id);
    if (!existing) continue;
    const copy = { ...existing, properties: { ...existing.properties } };
    if (update.newGeometry) copy.geometry = update.newGeometry;
    for (const key of update.removeProperties) delete copy.properties[key];
    for (const { key, value } of update.addOrUpdateProperties) copy.properties[key] = value;
    features.set(update.id, copy);
  }
  return [...features.values()];
}

const normalized = (features: readonly DiffFeature[]) => features.map((entry) => ({
  id: entry.id, geometry: entry.geometry,
  properties: Object.fromEntries(Object.entries(entry.properties).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))),
}));

it('applies the diff to the previous collection to yield exactly the next one', async () => {
  const id = fc.constantFrom<DiffId>(0, 1, 2, 3, '1', 'a', 'b', 'c');
  const geometry = fc.oneof(
    fc.tuple(fc.integer({ min: -5, max: 5 }), fc.integer({ min: -5, max: 5 })).map(([x, y]) => ({ type: 'Point', coordinates: [x, y] })),
    fc.array(fc.tuple(fc.integer({ min: -5, max: 5 }), fc.integer({ min: -5, max: 5 })), { minLength: 2, maxLength: 4 })
      .map((coordinates) => ({ type: 'LineString', coordinates })),
  );
  const properties = fc.dictionary(fc.constantFrom('p', 'q', 'r'), fc.oneof(fc.integer({ min: 0, max: 3 }), fc.constant(null)));
  const entry = fc.record({ id: fc.option(id, { freq: 12, nil: undefined }), geometry, properties, reuse: fc.boolean() });
  const entries = fc.array(entry, { maxLength: 8 });
  await fc.assert(fc.property(entries, entries, (beforeEntries, afterEntries) => {
    const make = ({ id: featureId, geometry: shape, properties: values }: { id: DiffId | undefined; geometry: unknown; properties: Record<string, unknown> }): DiffFeature =>
      featureId === undefined ? { type: 'Feature', geometry: shape, properties: values } : { type: 'Feature', id: featureId, geometry: shape, properties: values };
    const previous = beforeEntries.map(make);
    const previousGeometry = new Map(previous.map((entry) => [entry.id, entry.geometry]));
    // Reusing the previous geometry identity models an immutable, unchanged geometry.
    const next = afterEntries.map(({ reuse, ...rest }) => make(
      reuse && previousGeometry.has(rest.id) ? { ...rest, geometry: previousGeometry.get(rest.id) } : rest,
    ));
    const before = { type: 'FeatureCollection', features: previous };
    const after = { type: 'FeatureCollection', features: next };
    const beforeValue = structuredClone(before);
    const afterValue = structuredClone(after);
    const addressable = (features: readonly DiffFeature[]) =>
      features.every((entry) => entry.id !== undefined) && new Set(features.map((entry) => entry.id)).size === features.length;

    const diff = buildGeoJsonUpdateDiff(before, after);
    expect(diff === null).to.equal(!addressable(previous) || !addressable(next));
    if (diff) {
      expect(normalized(applyDiff(previous, diff))).to.deep.equal(normalized(next));
      for (const update of diff.update) {
        if (update.newGeometry) expect(previousGeometry.get(update.id) === update.newGeometry).to.equal(false);
      }
    }
    expect(before).to.deep.equal(beforeValue);
    expect(after).to.deep.equal(afterValue);
  }), propertyRuns());
});
