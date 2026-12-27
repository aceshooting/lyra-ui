import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../test/property-options.js';
import { layeredLayout } from './layered-layout.js';

const identifier = fc.oneof(
  fc.constantFrom('__waypoint_0__', '__waypoint_1__', 'a\u0000b', 'b\u0000c', 'a', 'c'),
  fc.array(fc.constantFrom('a', 'b', 'c', '_', '\u0000', '0'), { minLength: 1, maxLength: 12 })
    .map(characters => characters.join('')),
);

describe('layered layout identity properties', () => {
  it('preserves graph geometry when unique caller IDs are renamed', async () => {
    await fc.assert(fc.property(
      fc.uniqueArray(identifier, { minLength: 3, maxLength: 8 }),
      fc.array(fc.tuple(fc.nat(7), fc.nat(7)), { maxLength: 24 }),
      (names, pairs) => {
        const nodes = names.map((_, index) => ({ id: `node-${index}`, width: 20 + index, height: 10 + index }));
        const indices = pairs.map(([a, b]) => [a % names.length, b % names.length] as const)
          .filter(([a, b]) => a !== b).map(([a, b]) => [Math.min(a, b), Math.max(a, b)] as const);
        const edges = indices.map(([source, target]) => ({ source: nodes[source]!.id, target: nodes[target]!.id }));
        const original = layeredLayout({ nodes, edges });
        const renamed = layeredLayout({
          nodes: nodes.map((node, index) => ({ ...node, id: names[index]! })),
          edges: indices.map(([source, target]) => ({ source: names[source]!, target: names[target]! })),
        });
        expect(renamed.positions.size).to.equal(nodes.length);
        expect(renamed.virtualWaypointCount).to.equal(original.virtualWaypointCount);
        expect(renamed.truncated).to.equal(original.truncated);
        expect(names.map(name => renamed.positions.get(name)))
          .to.deep.equal(nodes.map(node => original.positions.get(node.id)));
        for (const [source, target] of indices) {
          expect(renamed.positions.get(names[target]!)!.y).to.be.greaterThan(renamed.positions.get(names[source]!)!.y);
        }
      },
    ), propertyRuns());
  });

  it('keeps every requested gap exactly, or refuses, at coordinates where halves are rounded', async () => {
    const eighths = fc.nat(24).map((count) => count / 8);
    // Every value here is a multiple of 1/16, so the scaled integers are exact.
    const exact = (value: number): bigint => BigInt(value * 16);
    await fc.assert(fc.property(
      fc.constantFrom<'x' | 'y'>('x', 'y'),
      fc.constantFrom(1e15, 2 ** 51, 2 ** 52, Number.MAX_SAFE_INTEGER - 64, Number.MAX_SAFE_INTEGER - 8), fc.nat(8),
      fc.tuple(eighths, eighths, eighths), eighths,
      (axis, base, offset, sizes, gap) => {
        const at = base + offset;
        const nodes = sizes.map((size, index) => ({ id: String(index), width: axis === 'x' ? size : 0, height: axis === 'y' ? size : 0 }));
        let placed: number[];
        try {
          const { positions } = layeredLayout({
            nodes,
            edges: axis === 'y' ? [{ source: '0', target: '1' }, { source: '1', target: '2' }] : [],
            options: { gapX: gap, gapY: gap, fixedPositions: new Map([['0', { x: 0, y: 0, [axis]: at }]]) },
          });
          placed = nodes.map(({ id }) => positions.get(id)![axis]);
        } catch (error) {
          expect(error).to.be.instanceOf(RangeError);
          expect(at + sizes[0] / 2 + sizes[1] + sizes[2] + 2 * gap + 8, 'refused far from the limit').to.be.above(Number.MAX_SAFE_INTEGER);
          return;
        }
        expect(placed[0]).to.equal(at);
        for (const index of [1, 2]) {
          const needed = exact(sizes[index - 1]! / 2) + exact(gap) + exact(sizes[index]! / 2);
          expect(exact(placed[index]!) - exact(placed[index - 1]!) >= needed, `box ${index} of ${placed.join()}`).to.equal(true);
        }
      },
    ), propertyRuns());
  });
});
