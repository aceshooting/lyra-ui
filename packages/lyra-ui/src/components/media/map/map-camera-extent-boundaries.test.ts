import { expect } from '@open-wc/testing';
import { emptyExtent, extendExtent, extendExtentWithGeoJson, extentToBounds } from './map-camera.js';

describe('map camera extent extraction boundaries', () => {
  it('clamps longitudes below -180 and latitudes above 90 symmetrically', () => {
    const extent = emptyExtent();
    extendExtent(extent, -220, 120);
    extendExtent(extent, 240, -110);
    expect(extent.count).to.equal(2);
    expect(extentToBounds(extent)).to.deep.equal([[-180, -90], [180, 90]]);
  });

  it('skips throwing or non-integer feature array lengths and unreadable feature entries', () => {
    const throwingLength = new Proxy([], {
      get(target, key, receiver) {
        if (key === 'length') throw new Error('length unavailable');
        return Reflect.get(target, key, receiver);
      },
    });
    const badLength = new Proxy([], {
      get(target, key, receiver) {
        if (key === 'length') return 1.5;
        return Reflect.get(target, key, receiver);
      },
    });
    const featuresWithThrowingSlot: unknown[] = [
      undefined,
      { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [12, 34] } },
    ];
    Object.defineProperty(featuresWithThrowingSlot, 0, {
      enumerable: true,
      get() { throw new Error('feature slot unavailable'); },
    });

    const extent = emptyExtent();
    extendExtentWithGeoJson(extent, { type: 'FeatureCollection', features: throwingLength });
    extendExtentWithGeoJson(extent, { type: 'FeatureCollection', features: badLength });
    extendExtentWithGeoJson(extent, { type: 'FeatureCollection', features: featuresWithThrowingSlot });
    expect(extentToBounds(extent)).to.deep.equal([[12, 34], [12, 34]]);
  });

  it('skips unreadable coordinate containers, tuples, and entries without losing valid siblings', () => {
    const throwingCoordsLength = new Proxy([], {
      get(target, key, receiver) {
        if (key === 'length') throw new Error('coords length unavailable');
        return Reflect.get(target, key, receiver);
      },
    });

    const throwingFirstCoord: unknown[] = [undefined];
    Object.defineProperty(throwingFirstCoord, 0, {
      enumerable: true,
      get() { throw new Error('first coordinate unavailable'); },
    });

    const throwingSecondValue: unknown[] = [10, undefined];
    Object.defineProperty(throwingSecondValue, 1, {
      enumerable: true,
      get() { throw new Error('latitude unavailable'); },
    });

    const containerWithThrowingSlot: unknown[] = [[1, 2], undefined, [5, 6]];
    Object.defineProperty(containerWithThrowingSlot, 1, {
      enumerable: true,
      get() { throw new Error('middle entry unavailable'); },
    });

    const extent = emptyExtent();
    extendExtentWithGeoJson(extent, {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: throwingCoordsLength } },
        { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: throwingFirstCoord } },
        { type: 'Feature', properties: {}, geometry: { type: 'MultiPoint', coordinates: [throwingSecondValue, [3, 4]] } },
        { type: 'Feature', properties: {}, geometry: { type: 'MultiPoint', coordinates: containerWithThrowingSlot } },
      ],
    });
    expect(extentToBounds(extent)).to.deep.equal([[1, 2], [5, 6]]);
  });

  it('skips revoked coordinate arrays and retains neighboring positions', () => {
    const { proxy, revoke } = Proxy.revocable([], {});
    revoke();
    const extent = emptyExtent();
    extendExtentWithGeoJson(extent, { type: 'LineString', coordinates: proxy });
    extendExtentWithGeoJson(extent, { type: 'MultiPoint', coordinates: [[2, 3], proxy, [4, 5]] });
    expect(extentToBounds(extent)).to.deep.equal([[2, 3], [4, 5]]);
  });

  it('handles nested and throwing Point coordinate payloads', () => {
    const throwingPointCoords = new Proxy([10, 20], {
      get(target, key, receiver) {
        if (key === 'length' || key === '1') throw new Error('point coordinates unavailable');
        return Reflect.get(target, key, receiver);
      },
    });

    const extent = emptyExtent();
    extendExtentWithGeoJson(extent, {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: throwingPointCoords } },
        { type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [[7, 8], [9, 10]] } },
      ],
    });
    expect(extentToBounds(extent)).to.deep.equal([[7, 8], [9, 10]]);
  });

  it('walks deeply nested coordinate trees beyond standard MultiPolygon depth with cycle and error guards', () => {
    const cyclicContainer: unknown[] = [[20, 25]];
    cyclicContainer.push(cyclicContainer);

    const throwingDeepTuple: unknown[] = [undefined, 40];
    Object.defineProperty(throwingDeepTuple, 0, {
      enumerable: true,
      get() { throw new Error('deep tuple unreadable'); },
    });

    // Depth 5+ delegates from scanCoordinates() to the iterative extendExtentWithCoordinates() walker.
    const deepCoordinates = [[[[[
      [],
      cyclicContainer,
      throwingDeepTuple,
      [[30, 35]],
      [10, 15],
    ]]]]];

    const extent = emptyExtent();
    extendExtentWithGeoJson(extent, {
      type: 'Feature',
      properties: {},
      geometry: { type: 'MultiPolygon', coordinates: deepCoordinates },
    });
    expect(extentToBounds(extent)).to.deep.equal([[10, 15], [30, 35]]);
  });
});
