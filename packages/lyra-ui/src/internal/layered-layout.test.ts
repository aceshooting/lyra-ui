import { expect } from '@open-wc/testing';
import { layeredLayout } from './layered-layout.js';

const box = (id: string) => ({ id, width: 20, height: 20 });

it('keeps distinct edges when node IDs contain null characters', () => {
  const nodes = [box('a'), box('b\u0000c'), box('a\u0000b'), box('c')];
  const edges = [
    { source: 'a', target: 'b\u0000c' },
    { source: 'a\u0000b', target: 'c' },
  ];
  const { positions } = layeredLayout({ nodes, edges });
  for (const edge of edges) {
    expect(positions.get(edge.target)!.y, 'each independent child follows its own parent')
      .to.be.greaterThan(positions.get(edge.source)!.y);
  }
  expect(positions.size).to.equal(nodes.length);
});

it('keeps caller IDs independent from synthetic waypoint identities', () => {
  const nodes = ['parent', 'middle', 'child', 'isolated', 'last'].map(box);
  const edges = [
    { source: 'parent', target: 'middle' },
    { source: 'parent', target: 'child' },
    { source: 'middle', target: 'child' },
  ];
  const ordinary = layeredLayout({ nodes, edges });
  for (const id of ['__waypoint_0__', '__waypoint_1__']) {
    const renamed = layeredLayout({
      nodes: nodes.map(node => node.id === 'isolated' ? { ...node, id } : node), edges,
    });
    expect(renamed.virtualWaypointCount).to.equal(1);
    expect(renamed.truncated).to.equal(false);
    expect(nodes.map(node => renamed.positions.get(node.id === 'isolated' ? id : node.id)))
      .to.deep.equal(nodes.map(node => ordinary.positions.get(node.id)));
  }
});

it('layers a simple chain by longest path from a source (a -> b -> c)', () => {
  const { positions } = layeredLayout({
    nodes: [box('a'), box('b'), box('c')],
    edges: [
      { source: 'a', target: 'b' },
      { source: 'b', target: 'c' },
    ],
  });
  expect(positions.get('a')!.y).to.be.lessThan(positions.get('b')!.y);
  expect(positions.get('b')!.y).to.be.lessThan(positions.get('c')!.y);
});

it('assigns a node the LONGEST distance from any source, not the shortest, when both paths exist', () => {
  // a -> c directly (span 1), and a -> b -> c (span 2) -- c must land in the layer implied by the
  // longer path (layer 2), not the shorter one (layer 1).
  const { positions } = layeredLayout({
    nodes: [box('a'), box('b'), box('c')],
    edges: [
      { source: 'a', target: 'c' },
      { source: 'a', target: 'b' },
      { source: 'b', target: 'c' },
    ],
  });
  expect(positions.get('c')!.y).to.be.greaterThan(positions.get('b')!.y);
});

it('terminates on a cyclic graph without throwing, and never mutates the caller\'s edge array', () => {
  const edges = [
    { source: 'a', target: 'b' },
    { source: 'b', target: 'c' },
    { source: 'c', target: 'a' }, // back edge -- would cycle without internal reversal
  ];
  const edgesSnapshot = JSON.parse(JSON.stringify(edges));
  const { positions } = layeredLayout({ nodes: [box('a'), box('b'), box('c')], edges });
  expect(positions.size).to.equal(3);
  expect(edges).to.deep.equal(edgesSnapshot);
});

it('an edge spanning more than one layer routes through virtual waypoints, absent from the returned map', () => {
  // a -> d spans layers 0 -> 3 once b, c are laid out in between via a -> b -> c -> d chain.
  const { positions } = layeredLayout({
    nodes: [box('a'), box('b'), box('c'), box('d')],
    edges: [
      { source: 'a', target: 'b' },
      { source: 'b', target: 'c' },
      { source: 'c', target: 'd' },
      { source: 'a', target: 'd' }, // spans layers 0 -> 3
    ],
  });
  expect(positions.size).to.equal(4); // exactly the 4 real nodes -- no synthetic waypoint entries
  expect([...positions.keys()].every((id) => ['a', 'b', 'c', 'd'].includes(id))).to.be.true;
});

it('fixedPositions entries end at exactly their given coordinates, excluded from computed assignment', () => {
  const { positions } = layeredLayout({
    nodes: [box('a'), box('b')],
    edges: [{ source: 'a', target: 'b' }],
    options: { fixedPositions: new Map([['b', { x: 999, y: 888 }]]) },
  });
  expect(positions.get('b')).to.deep.equal({ x: 999, y: 888 });
});

it('reserves the fixed-node inline extent before computed siblings regardless of input order', () => {
  const forty = (id: string) => ({ id, width: 40, height: 40 });
  for (const nodes of [
    [forty('fixed'), forty('computed')],
    [forty('computed'), forty('fixed')],
  ]) {
    const { positions } = layeredLayout({
      nodes,
      edges: [],
      options: { fixedPositions: new Map([['fixed', { x: 50, y: 20 }]]) },
    });

    const fixedRight = positions.get('fixed')!.x + 20;
    const computedLeft = positions.get('computed')!.x - 20;
    expect(computedLeft - fixedRight).to.be.at.least(24);
  }
});

it('preserves the requested fixed-to-computed gap near the supported numeric ceiling', () => {
  const fixedCoordinate = Number.MAX_SAFE_INTEGER - 1_000;
  const { positions } = layeredLayout({
    nodes: [
      { id: 'fixed', width: 0, height: 0 },
      { id: 'computed', width: 3, height: 0 },
    ],
    edges: [],
    options: { fixedPositions: new Map([['fixed', { x: fixedCoordinate, y: 0 }]]) },
  });
  const vertical = layeredLayout({
    nodes: [
      { id: 'fixed', width: 0, height: 0 },
      { id: 'child', width: 0, height: 3 },
    ],
    edges: [{ source: 'fixed', target: 'child' }],
    options: { fixedPositions: new Map([['fixed', { x: 0, y: fixedCoordinate }]]) },
  }).positions;

  const fixedRight = positions.get('fixed')!.x;
  const computedLeft = positions.get('computed')!.x - 1.5;
  const fixedBottom = vertical.get('fixed')!.y;
  const childTop = vertical.get('child')!.y - 1.5;
  expect(computedLeft - fixedRight).to.be.at.least(24);
  expect(childTop - fixedBottom).to.be.at.least(100);
});

it('rounds a fractional gap upward near the safe-integer ceiling', () => {
  const fixedX = Number.MAX_SAFE_INTEGER - 4;
  const { positions } = layeredLayout({
    nodes: [
      { id: 'fixed', width: 0, height: 0 },
      { id: 'computed', width: 0.5, height: 0 },
    ],
    edges: [],
    options: {
      fixedPositions: new Map([['fixed', { x: fixedX, y: 0 }]]),
      gapX: 0.25,
    },
  });

  const computed = positions.get('computed')!;
  expect(computed.x - 0.25 - fixedX).to.be.at.least(0.25);
  expect(Number.isFinite(computed.x)).to.equal(true);
});

it('rounds a sub-ULP half-width upward and rejects gap correction beyond the ceiling', () => {
  const nodes = [
    { id: 'fixed', width: 0, height: 0 },
    { id: 'computed', width: 0, height: 0 },
  ];
  const fixedPositions = new Map([['fixed', { x: Number.MAX_SAFE_INTEGER, y: 0 }]]);

  expect(() => layeredLayout({
    nodes,
    edges: [],
    options: { fixedPositions, gapX: 0.25 },
  })).to.throw(RangeError, 'inline gap');

  const corrected = layeredLayout({
    nodes: [nodes[0]!, { ...nodes[1]!, width: 1.1146639167236572e-16 }],
    edges: [],
    options: {
      fixedPositions: new Map([['fixed', { x: 1, y: 0 }]]),
      gapX: 0,
    },
  });
  expect(corrected.positions.get('computed')!.x).to.be.greaterThan(1);
});

it('never places a box on a fixed box whose edge is rounded away, on either axis', () => {
  const box = (id: string) => ({ id, width: 1, height: 1 });
  const place = (coordinate: number, axis: 'x' | 'y') => () => layeredLayout({
    nodes: [box('fixed'), box('free')],
    edges: axis === 'y' ? [{ source: 'fixed', target: 'free' }] : [],
    options: { gapX: 0, gapY: 0, fixedPositions: new Map([['fixed', { x: 0, y: 0, [axis]: coordinate }]]) },
  }).positions.get('free')![axis];

  for (const axis of ['x', 'y'] as const) {
    for (const distance of [2, 3, 4, 5]) {
      const fixed = Number.MAX_SAFE_INTEGER - distance;
      expect(place(fixed, axis)() - fixed, `${distance} from the limit on ${axis}`).to.be.at.least(1);
    }
    expect(place(Number.MAX_SAFE_INTEGER - 1, axis), axis).to.throw(RangeError);
  }
});

it('keeps boxes apart where half a box rounds away', () => {
  const MAX = Number.MAX_SAFE_INTEGER;
  const place = (at: number, fixedSize: number, axis: 'x' | 'y') => layeredLayout({
    nodes: [
      { id: 'fixed', width: 0, height: 0, [axis === 'x' ? 'width' : 'height']: fixedSize },
      { id: 'free', width: 0, height: 0, [axis === 'x' ? 'width' : 'height']: 1 },
    ],
    edges: axis === 'y' ? [{ source: 'fixed', target: 'free' }] : [],
    options: { gapX: 0, gapY: 0, fixedPositions: new Map([['fixed', { x: 0, y: 0, [axis]: at }]]) },
  }).positions.get('free')![axis];
  for (const axis of ['x', 'y'] as const) {
    expect(place(MAX - 200, 2, axis) - (MAX - 200), axis).to.be.at.least(2);
    expect(() => place(MAX - 1, 0, axis), axis).to.throw(RangeError);
  }
  const small = layeredLayout({
    nodes: [{ id: 'fixed', width: 0, height: 0 }, { id: 'free', width: 0, height: 0 }],
    edges: [],
    options: { gapX: 1e15, fixedPositions: new Map([['fixed', { x: 0.05, y: 0 }]]) },
  }).positions.get('free')!.x;
  expect(small - 1e15, 'a gap far larger than the coordinate').to.be.at.least(0.05);
});

it('rounds the place of a box once, however large the gap or the fixed box is', () => {
  const MAX = Number.MAX_SAFE_INTEGER;
  for (const [x, fixedWidth, gapX, width, expected] of [
    [0, 1, MAX - 2, 1, MAX - 1],
    [2 ** 52 - 1, MAX - 2, 0.25, 0.5, MAX - 1],
    [0.5, 0, MAX - 3, 1, MAX - 2],
  ] as const) {
    const { positions } = layeredLayout({
      nodes: [{ id: 'fixed', width: fixedWidth, height: 0 }, { id: 'free', width, height: 0 }],
      edges: [],
      options: { gapX, fixedPositions: new Map([['fixed', { x, y: 0 }]]) },
    });
    expect(positions.get('free')!.x, `gap ${gapX} after ${x}`).to.equal(expected);
  }
});

it('returns fixed boxes at the limit when nothing else has to be placed there', () => {
  const MAX = Number.MAX_SAFE_INTEGER;
  const dot = (id: string) => ({ id, width: 0, height: 0 });
  const run = (nodes: string[], edges: [string, string][], fixed: [string, number, number][]) => layeredLayout({
    nodes: nodes.map(dot),
    edges: edges.map(([source, target]) => ({ source, target })),
    options: { fixedPositions: new Map(fixed.map(([id, x, y]) => [id, { x, y }])) },
  }).positions;
  const long = run(['a', 'b', 'c'], [['a', 'b'], ['b', 'c'], ['a', 'c']], [['a', MAX, 0], ['b', MAX, 100], ['c', MAX, 200]]);
  expect([...long]).to.deep.equal([['a', { x: MAX, y: 0 }], ['b', { x: MAX, y: 100 }], ['c', { x: MAX, y: 200 }]]);
  const low = run(['a', 'b'], [['a', 'b']], [['a', 0, MAX], ['b', 0, 0]]);
  expect([...low]).to.deep.equal([['a', { x: 0, y: MAX }], ['b', { x: 0, y: 0 }]]);
  expect(() => run(['a', 'b'], [['a', 'b']], [['a', 0, MAX]]), 'a free box below').to.throw(RangeError);
});

it('keeps the lane of a layer that holds only fixed boxes', () => {
  const { positions } = layeredLayout({
    nodes: ['a', 'b', 'c'].map((id) => ({ id, width: 0, height: 0 })),
    edges: [{ source: 'a', target: 'b' }, { source: 'b', target: 'c' }],
    options: { fixedPositions: new Map([['a', { x: 0, y: 0 }], ['b', { x: 0, y: 5 }]]) },
  });
  expect(positions.get('c')!.y).to.equal(200);
});

it('advances later layer lanes past a fixed predecessor block extent', () => {
  const forty = (id: string) => ({ id, width: 40, height: 40 });
  const { positions } = layeredLayout({
    nodes: [forty('fixed'), forty('child')],
    edges: [{ source: 'fixed', target: 'child' }],
    options: { fixedPositions: new Map([['fixed', { x: 20, y: 300 }]]) },
  });

  const fixedBottom = positions.get('fixed')!.y + 20;
  const childTop = positions.get('child')!.y - 20;
  expect(childTop - fixedBottom).to.be.at.least(100);
});

it('is deterministic: byte-identical output across repeated runs on the same input', () => {
  const input = {
    nodes: [box('a'), box('b'), box('c'), box('d')],
    edges: [
      { source: 'a', target: 'b' },
      { source: 'a', target: 'c' },
      { source: 'b', target: 'd' },
      { source: 'c', target: 'd' },
    ],
  };
  const first = layeredLayout(input).positions;
  const second = layeredLayout(input).positions;
  expect([...first.entries()]).to.deep.equal([...second.entries()]);
});

it('breaks ties by stable input order (two nodes in the same layer, no distinguishing edges)', () => {
  const { positions } = layeredLayout({
    nodes: [box('z'), box('a')], // 'z' listed first in the input
    edges: [],
  });
  expect(positions.get('z')!.x).to.be.lessThan(positions.get('a')!.x);
});

it('respects custom gapX/gapY', () => {
  const tight = layeredLayout({
    nodes: [box('a'), box('b')],
    edges: [{ source: 'a', target: 'b' }],
    options: { gapX: 5, gapY: 5 },
  });
  const wide = layeredLayout({
    nodes: [box('a'), box('b')],
    edges: [{ source: 'a', target: 'b' }],
    options: { gapX: 5, gapY: 500 },
  });
  expect(wide.positions.get('b')!.y - wide.positions.get('a')!.y).to.be.greaterThan(
    tight.positions.get('b')!.y - tight.positions.get('a')!.y,
  );
});

it('rejects invalid node geometry, gaps, and fixed coordinates before layout', () => {
  const invalidCases: Array<{
    label: string;
    run: () => unknown;
  }> = [
    {
      label: 'nodes[0].width',
      run: () => layeredLayout({ nodes: [{ id: 'a', width: Number.NaN, height: 20 }], edges: [] }),
    },
    {
      label: 'nodes[0].height',
      run: () => layeredLayout({ nodes: [{ id: 'a', width: 20, height: Number.POSITIVE_INFINITY }], edges: [] }),
    },
    {
      label: 'nodes[0].width',
      run: () => layeredLayout({ nodes: [{ id: 'a', width: -1, height: 20 }], edges: [] }),
    },
    {
      label: 'nodes[0].width',
      run: () => layeredLayout({ nodes: [{ id: 'a', width: Number.MAX_VALUE, height: 20 }], edges: [] }),
    },
    {
      label: 'options.gapX',
      run: () => layeredLayout({ nodes: [box('a')], edges: [], options: { gapX: Number.NaN } }),
    },
    {
      label: 'options.gapY',
      run: () => layeredLayout({ nodes: [box('a')], edges: [], options: { gapY: -1 } }),
    },
    {
      label: 'options.fixedPositions["a"].x',
      run: () =>
        layeredLayout({
          nodes: [box('a')],
          edges: [],
          options: { fixedPositions: new Map([['a', { x: Number.NEGATIVE_INFINITY, y: 0 }]]) },
        }),
    },
    {
      label: 'options.fixedPositions["a"].y',
      run: () =>
        layeredLayout({
          nodes: [box('a')],
          edges: [],
          options: { fixedPositions: new Map([['a', { x: 0, y: -1 }]]) },
        }),
    },
  ];

  for (const { label, run } of invalidCases) {
    expect(run).to.throw(RangeError, label);
  }
});

it('rejects invalid numeric input before traversing graph edges', () => {
  const edges: Array<{ source: string; target: string }> = [];
  Object.defineProperty(edges, 'filter', {
    value: () => {
      throw new Error('graph traversal started');
    },
  });

  expect(() =>
    layeredLayout({
      nodes: [{ id: 'invalid', width: Number.NaN, height: 20 }],
      edges,
    }),
  ).to.throw(RangeError, 'nodes[0].width');
  expect(() =>
    layeredLayout({
      nodes: [{ id: 'fixed', width: 0, height: 1 }],
      edges,
      options: {
        fixedPositions: new Map([
          ['fixed', { x: 0, y: Number.MAX_SAFE_INTEGER }],
        ]),
      },
    }),
  ).to.throw(RangeError, 'fixed block extent for "fixed"');
  // The half height is lost in the sum, so only a rounded-up extent leaves the range.
  expect(() =>
    layeredLayout({
      nodes: [{ id: 'fixed', width: 0, height: 0.5 }],
      edges,
      options: { fixedPositions: new Map([['fixed', { x: 0, y: Number.MAX_SAFE_INTEGER }]]) },
    }),
  ).to.throw(RangeError, 'fixed block extent for "fixed"');
});

it('accepts zero-sized boxes, zero gaps, and origin-fixed coordinates with finite output', () => {
  const { positions } = layeredLayout({
    nodes: [
      { id: 'fixed', width: 0, height: 0 },
      { id: 'computed', width: 0, height: 0 },
    ],
    edges: [],
    options: {
      fixedPositions: new Map([['fixed', { x: 0, y: 0 }]]),
      gapX: 0,
      gapY: 0,
    },
  });

  for (const position of positions.values()) {
    expect(Number.isFinite(position.x)).to.be.true;
    expect(Number.isFinite(position.y)).to.be.true;
  }
});

it('does not add an unused trailing gap at the supported numeric ceiling', () => {
  const computed = layeredLayout({
    nodes: [{ id: 'computed', width: Number.MAX_SAFE_INTEGER, height: Number.MAX_SAFE_INTEGER }],
    edges: [],
  }).positions.get('computed')!;
  const fixed = layeredLayout({
    nodes: [{ id: 'fixed', width: 0, height: 0 }],
    edges: [],
    options: {
      fixedPositions: new Map([
        ['fixed', { x: Number.MAX_SAFE_INTEGER, y: Number.MAX_SAFE_INTEGER }],
      ]),
    },
  }).positions.get('fixed')!;

  expect(Number.isFinite(computed.x)).to.be.true;
  expect(Number.isFinite(computed.y)).to.be.true;
  expect(fixed).to.deep.equal({
    x: Number.MAX_SAFE_INTEGER,
    y: Number.MAX_SAFE_INTEGER,
  });
});

it('an empty node list returns an empty map', () => {
  const result = layeredLayout({ nodes: [], edges: [] });
  expect(result.positions.size).to.equal(0);
  expect(result.truncated).to.be.false;
  expect(result.virtualWaypointCount).to.equal(0);
});

it('lays out a 5,000-node chain without recursive-stack exhaustion', () => {
  const nodes = Array.from({ length: 5_000 }, (_, index) => box(String(index)));
  const edges = Array.from({ length: nodes.length - 1 }, (_, index) => ({
    source: String(index),
    target: String(index + 1),
  }));
  const { positions } = layeredLayout({ nodes, edges });
  expect(positions.size).to.equal(nodes.length);
  expect(positions.get('0')!.y).to.be.lessThan(positions.get('4999')!.y);
});

it('bounds virtual routing work for a dense layered DAG while retaining every real node', () => {
  const nodes = Array.from({ length: 150 }, (_, index) => box(String(index)));
  const edges = nodes.flatMap((source, sourceIndex) =>
    nodes.slice(sourceIndex + 1).map((target) => ({ source: source.id, target: target.id })),
  );
  const started = performance.now();
  const result = layeredLayout({ nodes, edges });
  const { positions } = result;
  const elapsed = performance.now() - started;
  expect(positions.size).to.equal(nodes.length);
  expect([...positions.keys()]).to.deep.equal(nodes.map(({ id }) => id));
  expect(result.truncated).to.be.true;
  expect(result.virtualWaypointCount).to.be.at.most(10_000);
  // The uncapped waypoint expansion takes several seconds on ordinary development hardware. This
  // 2-second ceiling retains generous cross-engine/CI headroom while detecting cubic regression.
  expect(elapsed).to.be.lessThan(2_000);
});

it('reports a caller-configured waypoint budget and truncation without dropping real nodes', () => {
  const result = layeredLayout({
    nodes: [box('a'), box('b'), box('c'), box('d')],
    edges: [
      { source: 'a', target: 'b' },
      { source: 'b', target: 'c' },
      { source: 'c', target: 'd' },
      { source: 'a', target: 'd' },
    ],
    options: { maxVirtualWaypoints: 0 },
  });

  expect(result.positions.size).to.equal(4);
  expect(result.truncated).to.be.true;
  expect(result.virtualWaypointCount).to.equal(0);
});

it('normalizes fractional, negative, and non-finite waypoint budgets', () => {
  const input = {
    nodes: [box('a'), box('b'), box('c'), box('d')],
    edges: [
      { source: 'a', target: 'b' },
      { source: 'b', target: 'c' },
      { source: 'c', target: 'd' },
      { source: 'a', target: 'd' },
    ],
  };
  const fractional = layeredLayout({ ...input, options: { maxVirtualWaypoints: 1.9 } });
  const negative = layeredLayout({ ...input, options: { maxVirtualWaypoints: -1 } });
  const nonFinite = layeredLayout({ ...input, options: { maxVirtualWaypoints: Number.NaN } });

  expect(fractional.truncated).to.be.true;
  expect(fractional.virtualWaypointCount).to.equal(0);
  expect(negative.truncated).to.be.true;
  expect(negative.virtualWaypointCount).to.equal(0);
  expect(nonFinite.truncated).to.be.false;
  expect(nonFinite.virtualWaypointCount).to.equal(2);
});

it('allocates one waypoint chain per node pair, however many parallel or reciprocal edges there are', () => {
  const nodes = [box('a'), box('b'), box('c')];
  const spine = [{ source: 'a', target: 'b' }, { source: 'b', target: 'c' }, { source: 'a', target: 'c' }];
  const single = layeredLayout({ nodes, edges: spine });
  expect(single.virtualWaypointCount).to.equal(1);
  for (const extra of [{ source: 'a', target: 'c' }, { source: 'c', target: 'a' }]) {
    const result = layeredLayout({ nodes, edges: [...spine, extra] });
    expect(result.virtualWaypointCount, `${extra.source}->${extra.target}`).to.equal(1);
    expect([...result.positions.values()]).to.deep.equal([...single.positions.values()]);
  }
});

it('deduplicates duplicate node IDs before layering, slot allocation, and fixed-extent calculation', () => {
  const uniqueDag = layeredLayout({
    nodes: [box('a'), box('x1'), box('x2'), box('b'), box('c')],
    edges: [
      { source: 'a', target: 'x1' },
      { source: 'x1', target: 'x2' },
      { source: 'x2', target: 'b' },
      { source: 'a', target: 'b' },
      { source: 'b', target: 'c' },
    ],
  });
  const duplicateDag = layeredLayout({
    nodes: [box('a'), box('a'), box('x1'), box('x2'), box('b'), box('c')],
    edges: [
      { source: 'a', target: 'x1' },
      { source: 'x1', target: 'x2' },
      { source: 'x2', target: 'b' },
      { source: 'a', target: 'b' },
      { source: 'b', target: 'c' },
    ],
  });
  expect(duplicateDag.positions.get('c')!.y, 'child c stays below b despite duplicate source a')
    .to.be.greaterThan(duplicateDag.positions.get('b')!.y);
  expect([...duplicateDag.positions.entries()]).to.deep.equal([...uniqueDag.positions.entries()]);

  const uniqueLayer = layeredLayout({ nodes: [box('a'), box('b')], edges: [] });
  const duplicateLayer = layeredLayout({ nodes: [box('a'), box('a'), box('b')], edges: [] });
  expect([...duplicateLayer.positions.entries()], 'no ghost slot shifts siblings')
    .to.deep.equal([...uniqueLayer.positions.entries()]);

  const fixedOptions = { fixedPositions: new Map([['fixed', { x: 10, y: 10 }]]) };
  const uniqueFixed = layeredLayout({
    nodes: [{ id: 'fixed', width: 20, height: 20 }, box('computed')],
    edges: [],
    options: fixedOptions,
  });
  const duplicateFixed = layeredLayout({
    nodes: [{ id: 'fixed', width: 200, height: 200 }, { id: 'fixed', width: 20, height: 20 }, box('computed')],
    edges: [],
    options: fixedOptions,
  });
  expect([...duplicateFixed.positions.entries()], 'discarded duplicate dimensions do not inflate fixed extent')
    .to.deep.equal([...uniqueFixed.positions.entries()]);
});
