import { expect } from '@open-wc/testing';
import { buildGeoJsonUpdateDiff, projectGeoJson } from './map-geojson-diff.js';
import { overlayPaintText } from './map-owned-features.js';

const collection = (geometry: unknown) => ({ type: 'FeatureCollection', features: [{ type: 'Feature', id: 'a', geometry, properties: {} }] });
const line = (...coordinates: unknown[]) => ({ type: 'LineString', coordinates });

describe('GeoJSON diff values', () => {
  it('never diffs a geometry that holds a non-finite number', () => {
    expect(projectGeoJson(collection({ type: 'Point', coordinates: [Number.NaN, 0] })).collection).to.equal(undefined);
    expect(buildGeoJsonUpdateDiff(collection({ type: 'Point', coordinates: [1, 0] }), collection({ type: 'Point', coordinates: [Infinity, 0] }))).to.equal(null);
  });

  it('sends a geometry again when only the sharing between its positions changed', () => {
    const shared = [1, 2];
    const separate = () => collection(line([1, 2], [1, 2]));
    const aliased = () => collection(line(shared, shared));
    expect(buildGeoJsonUpdateDiff(separate(), separate())).to.deep.equal({ update: [] });
    expect(buildGeoJsonUpdateDiff(separate(), aliased())?.update?.length).to.equal(1);
    expect(buildGeoJsonUpdateDiff(aliased(), separate())?.update?.length).to.equal(1);
  });

  it('reads no paint from an overlay record that cannot be inspected', () => {
    const opaque = new Proxy({}, { getPrototypeOf() { throw new Error('opaque'); }, getOwnPropertyDescriptor() { throw new Error('opaque'); } });
    expect(overlayPaintText(opaque as never)).to.equal('');
    expect(overlayPaintText({ layers: opaque } as never)).to.equal('');
  });
});
