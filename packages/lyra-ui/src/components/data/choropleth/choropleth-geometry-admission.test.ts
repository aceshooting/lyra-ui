import { expect } from '@open-wc/testing';
import { decodeChoroplethGeometry } from './choropleth-geometry.js';

const ring = [[0, 0], [0, 10], [10, 10], [0, 0]];
const polygon = (coordinates: unknown = [ring]) => ({ type: 'Polygon', coordinates });
const collection = (feature: unknown) => ({ type: 'FeatureCollection', features: [feature] });
const topology = (arcs: unknown, ref: unknown, transform?: unknown) => ({
  type: 'Topology', arcs, ...(transform === undefined ? {} : { transform }),
  objects: { zone: { type: 'Polygon', id: 'z', arcs: [ref] } },
});
const transform = { scale: [1, 1], translate: [0, 0] };
const halves = [[[0, 0], [0, 10], [10, 10]], [[10, 10], [0, 0]]];

describe('choropleth geometry admission', () => {
  it('decodes valid GeoJSON, and TopoJSON whose arcs run in either direction', () => {
    const reversed = [halves[0], [[0, 0], [10, 10]]];
    for (const input of [
      collection({ type: 'Feature', geometry: polygon() }),
      topology(halves, [0, 1]),
      topology(reversed, [0, -2]),
      topology([[[0, 0], [0, 10], [10, 0], [-10, -10]]], [0], transform),
    ]) {
      const result = decodeChoroplethGeometry(input);
      expect(result.status).to.equal('ready');
      expect(result.regions[0]!.polygons[0]![0]!.map((point) => [...point])).to.deep.equal(ring);
    }
  });

  it('snaps a rounding error past the edge of the world, and still refuses a position outside it', () => {
    const min = -179.9999, steps = 1e5 - 1, scale = (180 - min) / steps;
    expect(steps * scale + min).to.be.greaterThan(180);
    const world = topology([[[0, 0], [0, 10], [steps, 0], [-steps, -10]]], [0], { scale: [scale, 1], translate: [min, 0] });
    const result = decodeChoroplethGeometry(world);
    expect(result.status).to.equal('ready');
    expect(result.regions[0]!.polygons[0]![0]![2]![0]).to.equal(180);
    const edge = (y: number) => collection({ type: 'Feature', geometry: polygon([[[0, 0], [0, y], [10, y], [0, 0]]]) });
    expect(decodeChoroplethGeometry(edge(-90.00000000000001)).status).to.equal('ready');
    expect(decodeChoroplethGeometry(edge(90.001)).status).to.equal('invalid');
  });

  it('refuses the whole input for any malformed part', () => {
    const unreadable = new Proxy([ring], {
      getOwnPropertyDescriptor(target, key) {
        if (key === 'length') throw new Error('Unreadable');
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    const invalid: ReadonlyArray<readonly [string, unknown]> = [
      ['an unreadable list', polygon(unreadable)],
      ['a one-number position', polygon([[[0], [0, 10], [10, 10], [0]]])],
      ['a polygon without rings', polygon([])],
      ['an unknown geometry', { type: 'Circle', coordinates: [ring] }],
      ['a collection member that is not a feature', collection(polygon())],
      ['a one-point arc', topology([[[0, 0]]], [0])],
      ['a fractional arc reference', topology(halves, [0.5, 1])],
      ['a textual arc reference', topology(halves, ['0', 1])],
      ['an absent arc', topology(halves, [0, 2])],
      ['arcs that do not meet', topology([halves[0], [[5, 5], [0, 0]]], [0, 1])],
      ['a fractional quantized position', topology([[[0, 0], [0.5, 1], [1, 1]]], [0], transform)],
      ['a quantized position out of range', topology([[[Number.MAX_SAFE_INTEGER, 0], [1, 0], [1, 1]]], [0],
        { scale: [1e-14, 1], translate: [0, 0] })],
    ];
    for (const [name, input] of invalid) {
      expect(decodeChoroplethGeometry(input), name).to.deep.equal({ status: 'invalid', regions: [] });
    }
    expect(decodeChoroplethGeometry(polygon(), 5 as unknown as string).status).to.equal('invalid');
  });
});
