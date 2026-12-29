import { graphWork } from '../../../../test/graph-test-support.js';
import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import {
  hoverUntilMatched,
  resetMouse,
  sendMouse,
  sendWheel,
  settlePointer,
} from '../../../../test/wtr-mouse.js';
import { LyraGraph, type LyraGraphEdge } from '../../lr-graph.js';
import { drawGraphScene } from './graph-canvas.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

const nodes = [
  { id: 'a', label: 'Alpha', color: 'blue' },
  { id: 'b', label: 'Beta', color: 'blue' },
];

async function readyGraph(renderer: 'svg' | 'canvas', links: LyraGraphEdge[]) {
  const graph = await fixture<LyraGraph>(html`
    <lr-graph
      renderer=${renderer}
      layout="layered"
      width="400"
      height="360"
      style="width:400px;height:360px"
      .nodes=${nodes}
      .edges=${links}
    ></lr-graph>
  `);
  // The d3 peers load lazily; a busy runner can need longer than waitUntil's 1s default.
  await waitUntil(
    () => graph.getNodePosition('b') != null,
    'Layered nodes positioned',
    { timeout: 5000 }
  );
  await graph.updateComplete;
  await settlePointer();
  return graph;
}

function canvasPoint(graph: LyraGraph, nodeId?: string): [number, number] {
  const canvas = graph.shadowRoot!.querySelector('canvas')!;
  const rect = canvas.getBoundingClientRect();
  const a = graph.getNodePosition(nodeId ?? 'a')!;
  const b = nodeId ? a : graph.getNodePosition('b')!;
  return [
    Math.round(rect.left + (a.x + b.x) / 2),
    Math.round(rect.top + (a.y + b.y) / 2),
  ];
}

describe('graph rendered interaction contracts', () => {
  afterEach(async () => resetMouse());

  it('keeps a focused SVG link out of the tab order once it becomes invisible', async () => {
    const first = { id: 'first', source: 'a', target: 'b' };
    const second = { ...first, id: 'second' };
    const graph = await readyGraph('svg', [first, second]);
    const root = graph.shadowRoot!;
    const links = root.querySelectorAll<SVGElement>('[part="link"]');
    await focusByKeyboard(links[0]!);
    await graph.updateComplete;
    expect(links[0]!.getAttribute('tabindex')).to.equal('0');
    graph.edges = [{ ...first, width: 0 }, second];
    await graph.updateComplete;
    expect(links[0]!.getAttribute('aria-hidden')).to.equal('true');
    expect(links[0]!.hasAttribute('tabindex')).to.equal(false);
    graph.selectedNodeIds = ['a'];
    await graph.updateComplete;
    expect(root.activeElement === links[1]).to.equal(true);
    expect(links[1]!.getAttribute('tabindex')).to.equal('0');
  });

  for (const predecessor of [
    { name: 'zero-width', source: 'a', target: 'b', width: 0 },
    { name: 'transparent', source: 'a', target: 'b', color: 'transparent' },
    { name: 'dangling', source: 'a', target: 'missing' },
  ]) {
    it(`moves real SVG focus past a ${predecessor.name} link`, async () => {
      const dangling = predecessor.name === 'dangling';
      const graph = await readyGraph('svg', [
        { ...predecessor, id: 'hidden' },
        ...(dangling
          ? []
          : [
              {
                id: 'visible',
                source: 'a',
                target: 'b',
                label: 'Visible link',
              },
            ]),
      ]);
      graph.communities = [
        { id: 'community', label: 'Community', memberIds: ['a', 'b'] },
      ];
      await graph.updateComplete;
      const root = graph.shadowRoot!;
      const beta = root.querySelectorAll<SVGElement>('[part="node"]')[1]!;
      const hidden = root.querySelector<SVGElement>('[part="link"]')!;
      const target = root.querySelector<SVGElement>(
        dangling ? '[part="hull"]' : '[part="link"][role="button"]'
      )!;
      expect(hidden.hasAttribute('tabindex')).to.equal(false);
      expect(hidden.getAttribute('aria-hidden')).to.equal('true');
      beta.focus();
      await waitUntil(() => root.activeElement === beta, 'Beta receives focus');
      await sendKeys({ press: 'ArrowRight' });
      await waitUntil(
        () => target.getAttribute('tabindex') === '0',
        'Next operable item is the roving stop'
      );
      await settlePointer();
      expect(
        root.activeElement === target,
        'Focus follows the operable index'
      ).to.equal(true);
      await sendKeys({ press: 'ArrowLeft' });
      await waitUntil(
        () => root.activeElement === beta,
        'Backward navigation returns to Beta'
      );
      expect(hidden.hasAttribute('tabindex')).to.equal(false);
      expect(graph.edges.length).to.equal(dangling ? 1 : 2);
    });
  }

  for (const renderer of ['svg', 'canvas'] as const) {
    it(`applies live minimum and maximum zoom bounds to native ${renderer} wheel input`, async () => {
      const graph = await readyGraph(renderer, [{ source: 'a', target: 'b' }]);
      const surface = graph.shadowRoot!.querySelector(
        renderer === 'canvas' ? 'canvas' : 'svg'
      )!;
      const scales: number[] = [];
      graph.addEventListener('lr-viewport-change', (event) =>
        scales.push(event.detail.zoom)
      );
      graph.minZoom = 1;
      graph.maxZoom = 2;
      await graph.updateComplete;
      await hoverUntilMatched(surface, 'Zoom surface hovered', (rect) => [
        rect.left + 20,
        rect.top + 20,
      ]);
      await sendWheel({ deltaX: 0, deltaY: -10000 });
      await waitUntil(
        () => scales.some((scale) => scale > 1),
        'Native wheel emits a zoomed viewport'
      );
      expect(Math.max(...scales)).to.equal(2);
      scales.length = 0;
      await sendWheel({ deltaX: 0, deltaY: 10000 });
      await waitUntil(
        () => scales.length > 0,
        'Reverse wheel emits a viewport'
      );
      expect(Math.min(...scales)).to.equal(1);
    });
  }

  it('emits canvas hover events once per native node/link identity transition and exit', async () => {
    const graph = await readyGraph('canvas', [
      { id: 'ab', source: 'a', target: 'b' },
    ]);
    const root = graph.shadowRoot!;
    const canvas = root.querySelector('canvas')!;
    const tooltip = root.querySelector<HTMLElement>('[part="tooltip"]')!;
    const events: { type: string; detail: unknown }[] = [];
    for (const type of [
      'lr-node-enter',
      'lr-node-leave',
      'lr-edge-enter',
      'lr-edge-leave',
    ] as const) {
      graph.addEventListener(type, (event) =>
        events.push({ type, detail: event.detail })
      );
    }
    await hoverUntilMatched(canvas, 'Alpha is hovered', () =>
      canvasPoint(graph, 'a')
    );
    await waitUntil(
      () => tooltip.textContent === 'Alpha' && !tooltip.hidden,
      'Alpha tooltip visible'
    );
    const alpha = canvasPoint(graph, 'a');
    await sendMouse({ type: 'move', position: [alpha[0] + 1, alpha[1]] });
    await settlePointer();
    expect(events).to.deep.equal([
      { type: 'lr-node-enter', detail: { nodeId: 'a' } },
    ]);

    // Controlled updates and rebuilt pick objects preserve the same public hover identity.
    graph.dimmedNodeIds = ['b'];
    graph.nodes = nodes.map((node) => ({ ...node }));
    await graph.updateComplete;
    await sendMouse({ type: 'move', position: alpha });
    await settlePointer();
    expect(events.length).to.equal(1);
    await sendMouse({ type: 'move', position: canvasPoint(graph) });
    await waitUntil(
      () => tooltip.textContent === 'Link from Alpha to Beta',
      'Link tooltip visible'
    );
    await sendMouse({ type: 'move', position: canvasPoint(graph, 'b') });
    await waitUntil(
      () => tooltip.textContent === 'Beta',
      'Beta tooltip visible'
    );
    await resetMouse();
    await waitUntil(() => tooltip.hidden, 'Exit hides the tooltip');
    expect(events).to.deep.equal([
      { type: 'lr-node-enter', detail: { nodeId: 'a' } },
      { type: 'lr-node-leave', detail: { nodeId: 'a' } },
      {
        type: 'lr-edge-enter',
        detail: { sourceNodeId: 'a', targetNodeId: 'b', edgeId: 'ab' },
      },
      {
        type: 'lr-edge-leave',
        detail: { sourceNodeId: 'a', targetNodeId: 'b', edgeId: 'ab' },
      },
      { type: 'lr-node-enter', detail: { nodeId: 'b' } },
      { type: 'lr-node-leave', detail: { nodeId: 'b' } },
    ]);
  });

  it('retires canvas hover identity on reconnect and a renderer round trip', async () => {
    const graph = await readyGraph('canvas', [{ source: 'a', target: 'b' }]);
    let enters = 0;
    graph.addEventListener('lr-node-enter', () => enters++);
    const hoverAlpha = async () => {
      const before = enters;
      const canvas = graph.shadowRoot!.querySelector('canvas')!;
      await hoverUntilMatched(canvas, 'Alpha hovered', () =>
        canvasPoint(graph, 'a')
      );
      await waitUntil(
        () => enters === before + 1,
        'Fresh hover enters Alpha once'
      );
    };
    await hoverAlpha();
    const parent = graph.parentElement!;
    graph.remove();
    parent.append(graph);
    await graph.updateComplete;
    await settlePointer();
    await hoverAlpha();
    graph.renderer = 'svg';
    await graph.updateComplete;
    graph.renderer = 'canvas';
    await graph.updateComplete;
    await settlePointer();
    await hoverAlpha();
    expect(enters).to.equal(3);
  });

  it('keeps zero-width canvas topology without pixels, picking, or a keyboard cursor', async () => {
    const graph = await readyGraph('canvas', [
      {
        id: 'hidden',
        source: 'a',
        target: 'b',
        color: 'red',
        directed: true,
        width: 0,
      },
    ]);
    const root = graph.shadowRoot!;
    const canvas = root.querySelector('canvas')!;
    const context = canvas.getContext('2d')!;
    const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
    let redPixels = 0;
    let bluePixels = 0;
    for (let i = 0; i < pixels.length; i += 4) {
      if (
        pixels[i]! < 50 &&
        pixels[i + 1]! < 50 &&
        pixels[i + 2]! > 200 &&
        pixels[i + 3]! > 0
      )
        bluePixels++;
      if (
        pixels[i]! > 200 &&
        pixels[i + 1]! < 50 &&
        pixels[i + 2]! < 50 &&
        pixels[i + 3]! > 0
      )
        redPixels++;
    }
    expect(bluePixels, 'Visible nodes were painted').to.be.greaterThan(0);
    expect(redPixels).to.equal(0);
    expect(root.querySelectorAll('[part="cursor-item"]').length).to.equal(1);
    expect(graph.edges.length).to.equal(1);
    expect(root.querySelector('[part="data-list"]')!.textContent).to.include(
      'Link from Alpha to Beta'
    );
    let clicks = 0;
    graph.addEventListener('lr-edge-activate', () => clicks++);
    await hoverUntilMatched(canvas, 'Invisible link midpoint hovered', () =>
      canvasPoint(graph)
    );
    await sendMouse({ type: 'click', position: canvasPoint(graph) });
    await settlePointer();
    expect(clicks).to.equal(0);
    expect(
      root.querySelector<HTMLElement>('[part="tooltip"]')!.hidden
    ).to.equal(true);
  });
});

describe('graph activation and selection state', () => {
  const ab = [{ id: 'ab', source: 'a', target: 'b' }];

  it('ignores Enter auto-repeat for the double-activate expand gesture', async () => {
    const graph = await readyGraph('svg', ab);
    const node = graph.shadowRoot!.querySelector<SVGElement>('[part="node"]')!;
    let expands = 0;
    graph.addEventListener('lr-node-expand', () => (expands += 1));
    node.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    node.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true }));
    expect(expands).to.equal(0);
  });

  it('clears a selected edge on a quick second press, which expands nothing', async () => {
    const graph = await readyGraph('svg', ab);
    graph.selectionMode = 'single';
    await graph.updateComplete;
    const selections: (readonly string[])[] = [];
    graph.addEventListener('lr-selection-change', (event) => {
      selections.push(event.detail.selectedEdgeIds);
      graph.selectedEdgeIds = event.detail.selectedEdgeIds;
    });
    const link = graph.shadowRoot!.querySelector<SVGElement>('[part="link"][role="button"]')!;
    link.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    link.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(selections).to.deep.equal([['ab'], []]);
  });

  it('keeps a single-mode selection through the double-activate expand gesture', async () => {
    const graph = await readyGraph('svg', ab);
    graph.selectionMode = 'single';
    await graph.updateComplete;
    const selections: string[][] = [];
    graph.addEventListener('lr-selection-change', (event) => {
      const { selectedNodeIds } = event.detail;
      selections.push([...selectedNodeIds]);
      graph.selectedNodeIds = selectedNodeIds;
    });
    const node = graph.shadowRoot!.querySelector<SVGElement>('[part="node"]')!;
    node.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    node.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    node.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(selections).to.deep.equal([['a']]);
  });

  for (const renderer of ['svg', 'canvas'] as const) {
    it(`exposes a non-interactive ${renderer} selection as aria-current`, async () => {
      const graph = await readyGraph(renderer, ab);
      graph.selectedNodeIds = ['a'];
      await graph.updateComplete;
      const part = renderer === 'svg' ? 'node' : 'cursor-item';
      const items = [...graph.shadowRoot!.querySelectorAll(`[part="${part}"]`)].slice(0, 2);
      if (renderer === 'canvas') {
        expect(items[0]!.getAttribute('aria-current')).to.equal('true');
        items[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
        await graph.updateComplete;
        expect(items[0]!.getAttribute('aria-current')).to.equal(null);
      } else {
        expect(items.map((item) => item.getAttribute('aria-current'))).to.deep.equal(['true', null]);
      }
    });
  }

  it('repaints the canvas without the keyboard ring once focus leaves the graph', async () => {
    const graph = await readyGraph('canvas', ab);
    const outside = document.createElement('button');
    document.body.append(outside);

    try {
      const item = graph.shadowRoot!.querySelector<HTMLButtonElement>('[part="cursor-item"]')!;
      await focusByKeyboard(item);
      await waitUntil(() => !!graphWork(graph).canvasSurface.canvasScene?.keyboardFocusRing, 'ring drawn');
      await focusByKeyboard(outside);
      await waitUntil(() => !graphWork(graph).canvasSurface.canvasScene?.keyboardFocusRing, 'ring cleared');
    } finally {
      outside.remove();
    }
  });
});

describe('zero-width canvas link paint', () => {
  for (const directed of [false, true]) {
    it(`omits all pixels for a zero-width ${
      directed ? 'directed' : 'undirected'
    } link after a visible link`, () => {
      const canvas = document.createElement('canvas');
      canvas.width = 100;
      canvas.height = 100;
      const context = canvas.getContext('2d')!;
      drawGraphScene(
        context,
        { k: 1, x: 0, y: 0 },
        {
          hulls: [],
          links: [
            {
              x1: 10,
              y1: 20,
              x2: 90,
              y2: 20,
              width: 8,
              color: 'blue',
              directed: true,
            },
            {
              x1: 10,
              y1: 70,
              x2: 90,
              y2: 70,
              width: 0,
              color: 'red',
              directed,
            },
          ],
          nodes: [],
          edgeLabels: [],
          nodeLabels: [],
          showNodeLabels: false,
          haloColor: 'black',
          selectedColor: 'black',
          labelColor: 'black',
          labelHaloColor: 'white',
          font: '10px sans-serif',
        }
      );
      expect(context.getImageData(50, 20, 1, 1).data[3]).to.be.greaterThan(0);
      const omitted = context.getImageData(0, 50, 100, 50).data;
      expect(omitted.some((channel, i) => i % 4 === 3 && channel > 0)).to.equal(
        false
      );
    });
  }
});

it('resolves the canvas stroke widths from the border-width tokens', async () => {
  const graph = await readyGraph('canvas', [{ id: 'ab', source: 'a', target: 'b' }]);
  graph.style.setProperty('--lr-border-width-thick', '7px');
  const scene = graphWork(graph).canvasSurface.buildCanvasScene(getComputedStyle(graph));
  expect(scene.borderWidths).to.deep.equal([1, 2, 7]);
});

it('tints a hovered selected SVG link from the selected color', async () => {
  const graph = await readyGraph('svg', [{ id: 'ab', source: 'a', target: 'b' }]);
  graph.selectedEdgeIds = ['ab'];
  await graph.updateComplete;
  const link = graph.shadowRoot!.querySelector<SVGElement>('[part="link"]')!;
  link.style.transition = 'none';
  const resting = getComputedStyle(link).stroke;
  try {
    await hoverUntilMatched(link, 'selected link hovered');
    expect(getComputedStyle(link).stroke).to.not.equal(resting);
  } finally {
    await resetMouse();
  }
});

describe('graph input and lifecycle hardening', () => {
  afterEach(async () => resetMouse());

  it('keeps the default viewport for blank width and height attributes', async () => {
    const graph = await fixture<LyraGraph>(html`
      <lr-graph layout="layered" width="" height="  " .nodes=${nodes}></lr-graph>
    `);
    await waitUntil(() => graph.getNodePosition('a') != null, 'Nodes positioned', { timeout: 5000 });
    await graph.updateComplete;
    expect(graph.shadowRoot!.querySelector('svg')!.getAttribute('viewBox')).to.equal('0 0 800 600');
    expect(getComputedStyle(graph).blockSize).to.equal('600px');
  });

  it('ignores malformed edge dash values in the SVG and canvas renderers', async () => {
    const sparse: number[] = [];
    sparse[1] = 3;
    const links = [
      { id: 'dashed', source: 'a', target: 'b', dash: [4, 2] },
      { id: 'text', source: 'a', target: 'b', dash: '6 3' },
      { id: 'sparse', source: 'b', target: 'a', dash: sparse },
      { id: 'nan', source: 'a', target: 'b', dash: [Number.NaN] },
    ] as unknown as LyraGraphEdge[];
    const svg = await readyGraph('svg', links);
    expect(
      Array.from(
        svg.shadowRoot!.querySelectorAll('[part="link"]:not([data-dangling])'),
        (line) => line.getAttribute('stroke-dasharray')
      )
    ).to.deep.equal(['4 2', null, null, null]);

    const prototype = CanvasRenderingContext2D.prototype;
    const setLineDash = Object.getOwnPropertyDescriptor(prototype, 'setLineDash')!;
    const patterns: unknown[] = [];
    Object.defineProperty(prototype, 'setLineDash', {
      ...setLineDash,
      value(this: CanvasRenderingContext2D, segments: number[]) {
        patterns.push(Array.isArray(segments) ? [...segments] : segments);
        return (setLineDash.value as (value: number[]) => void).call(this, segments);
      },
    });
    try {
      await readyGraph('canvas', links);
      await waitUntil(() => patterns.some((value) => Array.isArray(value) && value.length === 2), 'Dashed link painted');
      expect(
        patterns.every(
          (value) =>
            Array.isArray(value) &&
            value.every((entry) => typeof entry === 'number' && Number.isFinite(entry) && entry >= 0)
        )
      ).to.equal(true);
    } finally {
      Object.defineProperty(prototype, 'setLineDash', setLineDash);
    }
  });

  it('releases node drag bindings when the layout switches to layered', async () => {
    const graph = await fixture<LyraGraph>(html`
      <lr-graph width="400" height="360" .nodes=${nodes} .edges=${[{ source: 'a', target: 'b' }]}></lr-graph>
    `);
    await waitUntil(() => graph.getNodePosition('a') != null, 'Force nodes positioned', { timeout: 5000 });
    await graph.updateComplete;
    graph.layout = 'layered';
    await graph.updateComplete;
    await waitUntil(() => !graph.hasAttribute('aria-busy') || graph.getAttribute('aria-busy') === 'false', 'Layered layout ready', { timeout: 5000 });
    const node = graph.shadowRoot!.querySelector('[part="node"]')!;
    // A bound d3-drag stops the press at the node, so it never bubbles to the node's parent.
    let bubbled = false;
    node.parentNode!.addEventListener('mousedown', () => { bubbled = true; });
    node.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, composed: true, view: window }));
    document.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, view: window }));
    expect(bubbled).to.equal(true);
  });

  it('forgets SVG hover across a reconnect instead of later reporting a stale leave', async () => {
    const graph = await readyGraph('svg', [{ id: 'ab', source: 'a', target: 'b' }]);
    const leaves: string[] = [];
    graph.addEventListener('lr-node-leave', (event) => leaves.push(event.detail.nodeId));
    graph.shadowRoot!.querySelector('[part="node"]')!.dispatchEvent(new MouseEvent('mouseenter'));
    expect(graph.shadowRoot!.querySelectorAll('[data-hovered]').length).to.equal(1);
    const parent = graph.parentElement!;
    graph.remove();
    parent.append(graph);
    await graph.updateComplete;
    expect(graph.shadowRoot!.querySelectorAll('[data-hovered]').length).to.equal(0);
    graph.nodes = [{ id: 'c', label: 'Gamma' }];
    await graph.updateComplete;
    expect(leaves).to.deep.equal([]);
  });

  it('starts a fresh canvas hover after a view round trip', async () => {
    const graph = await readyGraph('canvas', [{ source: 'a', target: 'b' }]);
    let enters = 0;
    graph.addEventListener('lr-node-enter', () => enters++);
    const hoverAlpha = async () => {
      const before = enters;
      await hoverUntilMatched(graph.shadowRoot!.querySelector('canvas')!, 'Alpha hovered', () => canvasPoint(graph, 'a'));
      await waitUntil(() => enters === before + 1, 'Hover enters Alpha once');
    };
    await hoverAlpha();
    graph.view = 'list';
    await graph.updateComplete;
    graph.view = '2d';
    await graph.updateComplete;
    await waitUntil(() => graph.getNodePosition('a') != null && !!graph.shadowRoot!.querySelector('canvas'), 'Canvas restored', { timeout: 5000 });
    await settlePointer();
    await hoverAlpha();
    expect(enters).to.equal(2);
  });

  it('re-gates SVG edge labels when edgeLabelMinZoom changes after mount', async () => {
    const graph = await readyGraph('svg', [{ id: 'ab', source: 'a', target: 'b', label: 'Link' }]);
    graph.withEdgeLabels = true;
    await graph.updateComplete;
    const display = () => getComputedStyle(graph.shadowRoot!.querySelector('[part="link-label"]')!).display;
    expect(display()).to.not.equal('none');
    graph.edgeLabelMinZoom = 5;
    await graph.updateComplete;
    expect(display()).to.equal('none');
    graph.edgeLabelMinZoom = 0.5;
    await graph.updateComplete;
    expect(display()).to.not.equal('none');
  });

  it('keeps selection state and arrowheads off an inert SVG link', async () => {
    const graph = await readyGraph('svg', [{ id: 'inert', source: 'a', target: 'b', width: 0, directed: true }]);
    graph.selectedEdgeIds = ['inert'];
    await graph.updateComplete;
    const link = graph.shadowRoot!.querySelector('[part="link"]')!;
    const state = () => ['aria-pressed', 'aria-current', 'marker-end'].filter((name) => link.hasAttribute(name));
    expect(state()).to.deep.equal([]);
    graph.selectionMode = 'multiple';
    await graph.updateComplete;
    expect(state()).to.deep.equal([]);
  });

  it('ends a canvas edge hover when its edge is removed', async () => {
    const graph = await readyGraph('canvas', [{ id: 'ab', source: 'a', target: 'b' }]);
    const tooltip = graph.shadowRoot!.querySelector<HTMLElement>('[part="tooltip"]')!;
    const leaves: (string | undefined)[] = [];
    graph.addEventListener('lr-edge-leave', (event) => leaves.push(event.detail.edgeId));
    await hoverUntilMatched(graph.shadowRoot!.querySelector('canvas')!, 'Link hovered', () => canvasPoint(graph));
    await waitUntil(() => tooltip.textContent === 'Link from Alpha to Beta', 'Link tooltip visible');
    graph.edges = [];
    await graph.updateComplete;
    expect(leaves).to.deep.equal(['ab']);
  });

  it('canonicalizes source-mode communities before projecting them', async () => {
    const node = { key: 'node:a', order: 0, value: { kind: 'node', value: { id: 'a', label: 'Alpha' } } };
    const graph = await fixture<LyraGraph>(html`<lr-graph
      .communities=${[null, { id: 'c' }, { id: 'c', memberIds: ['a'] }, { id: ' ', memberIds: ['a'] }] as unknown as LyraGraph['communities']}
      .graphSource=${{
        revision: 1,
        records: {
          revision: 1,
          query: async () => ({ rows: [node], total: 1, summary: { nodes: 1, edges: 0 } }),
          lookup: async () => [node],
          locate: async () => 0,
        },
        scene: async (request: { includeKeys: readonly string[] }) => ({
          nodes: (request.includeKeys.length ? request.includeKeys : ['node:a']).map((key) => ({ key, value: { id: key.slice(5) }, position: { x: 0, y: 0, z: 0 } })),
          edges: [],
          total: { nodes: 1, edges: 0 },
          coverage: 'neighborhood',
          worldBounds: null,
        }),
      } as unknown as LyraGraph['graphSource']}
    ></lr-graph>`);
    await waitUntil(() => graph.shadowRoot!.querySelectorAll('[part="node"]').length === 1, 'Source node rendered', { timeout: 5000 });
    expect(graph.shadowRoot!.querySelectorAll('[part="hull"]').length).to.be.at.most(1);
  });

  it('settles cleanly without looping when graphSource.revision keeps throwing and recovers on refresh', async () => {
    let broken = true;
    let reads = 0;
    const node = { key: 'node:a', order: 0, value: { kind: 'node', value: { id: 'a', label: 'Alpha' } } };
    const source = {
      get revision() {
        reads += 1;
        if (broken) throw new Error('revision unavailable');
        return 1;
      },
      records: {
        revision: 1,
        query: async () => ({ rows: [node], total: 1, summary: { nodes: 1, edges: 0 } }),
        lookup: async () => [node],
        locate: async () => 0,
      },
      scene: async () => ({
        nodes: [{ key: 'node:a', value: { id: 'a', label: 'Alpha' }, position: { x: 0, y: 0, z: 0 } }],
        edges: [],
        total: { nodes: 1, edges: 0 },
        coverage: 'complete' as const,
        worldBounds: null,
      }),
    };
    const graph = await fixture<LyraGraph>(html`<lr-graph .graphSource=${source as unknown as LyraGraph['graphSource']}></lr-graph>`);
    await waitUntil(() => graph.shadowRoot!.querySelector('[part="source-status"]') !== null, 'Source status rendered');
    const readsAtSettle = reads;
    await new Promise<void>((resolve) => setTimeout(resolve, 40));
    expect(reads, 'failed source does not loop re-reading revision').to.equal(readsAtSettle);

    broken = false;
    graph.requestUpdate();
    await waitUntil(() => graph.shadowRoot!.querySelectorAll('[part="node"]').length === 1, 'Source recovers after refresh', { timeout: 5000 });
  });

  it('settles an in-flight camera tween cleanly when adopted into another document', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Adopted graph host"></iframe>`);
    const frameDoc = frame.contentDocument!;
    const graph = await fixture<LyraGraph>(html`<lr-graph
      style="--lr-transition-base: 300ms"
      .nodes=${[{ id: 'a', label: 'Alpha' }, { id: 'b', label: 'Beta' }]}
      .edges=${[{ id: 'ab', source: 'a', target: 'b' }]}
    ></lr-graph>`);
    await waitUntil(() => graph.shadowRoot!.querySelectorAll('[part="node"]').length === 2, 'SVG nodes rendered', { timeout: 5000 });
    const pending = graph.focusNode('a', { zoom: 2 });
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    frameDoc.body.appendChild(frameDoc.adoptNode(graph));
    expect(await pending).to.equal(false);
  });
});

for (const renderer of ['svg', 'canvas'] as const) {
  it(`renders no template whitespace around the ${renderer} graph under an inherited preserving white-space`, async () => {
    const wrapper = await fixture<HTMLElement>(html`<div style="white-space: pre-wrap"
      ><lr-graph renderer=${renderer} .nodes=${nodes} .edges=${[{ source: 'a', target: 'b', label: 'links' }]}></lr-graph
      ><lr-graph renderer=${renderer}></lr-graph></div>`);
    const [graph, empty] = [...wrapper.querySelectorAll<LyraGraph>('lr-graph')];
    expect(renderedTemplateWhitespace(wrapper), 'before the layout engine is ready').to.deep.equal([]);
    await waitUntil(() => graph!.getNodePosition('b') != null && empty!.shadowRoot!.querySelector('[part="empty"]'),
      'graphs rendered', { timeout: 5000 });
    await graph!.updateComplete;
    expect(renderedTemplateWhitespace(wrapper)).to.deep.equal([]);
  });
}

it('renders no template whitespace around the source navigator under an inherited preserving white-space', async () => {
  const records = nodes.map((value, order) => ({ key: `node:${value.id}`, order, value: { kind: 'node' as const, value } }));
  const wrapper = await fixture<HTMLElement>(html`<div style="white-space: pre-wrap"><lr-graph></lr-graph></div>`);
  const graph = wrapper.querySelector<LyraGraph>('lr-graph')!;
  const total = { nodes: 2, edges: 0 };
  graph.graphSource = {
    revision: 1,
    records: {
      revision: 1,
      query: async () => ({ rows: records, total: 2, summary: total }),
      locate: async (key) => records.findIndex((record) => record.key === key),
      lookup: async (keys) => records.filter((record) => keys.includes(record.key)),
    },
    scene: async () => ({
      nodes: records.map((record, index) => ({ key: record.key, value: record.value.value, position: { x: index * 50, y: 0, z: 0 } })),
      edges: [], total, coverage: 'neighborhood', worldBounds: null,
    }),
  };
  await waitUntil(() => graph.shadowRoot!.querySelector('[data-source-key]'), 'source rows rendered', { timeout: 5000 });
  await graph.updateComplete;
  expect(renderedTemplateWhitespace(wrapper)).to.deep.equal([]);
});
