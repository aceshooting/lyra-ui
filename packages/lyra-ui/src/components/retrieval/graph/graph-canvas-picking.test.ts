import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import { twoFrames } from '../../../../test/frames.js';
import { asTestGraph, graphWork, NODE_COUNT_TIMEOUT } from '../../../../test/graph-test-support.js';
import { loadD3 } from './graph-loader.js';
import type { LyraGraph } from './graph.class.js';
import '../../lr-graph.js';

type Work = ReturnType<typeof graphWork>;
type Hit = NonNullable<ReturnType<Work['canvasSurface']['hitTest']>>;
interface Point { x: number; y: number }

const COLUMNS = 6;
const ROWS = 9;
const shapes = ['circle', 'square', 'diamond'] as const;
const nodeId = (column: number, row: number): string => `n${column}-${row}`;

/** Enough items that the blend of any two pick colours is some third item's colour. */
async function denseGraph(): Promise<LyraGraph> {
  expect(await loadD3() !== null).to.equal(true);
  const el = await fixture<LyraGraph>(html`<lr-graph renderer="canvas" layout="layered" width="900" height="700"
    node-labels="none" style="width:900px;height:700px"></lr-graph>`);
  const cells = Array.from({ length: COLUMNS * ROWS }, (_, index) => [Math.floor(index / ROWS), index % ROWS] as const);
  el.nodeTypes = shapes.map((shape) => ({ id: shape, label: shape, shape }));
  el.nodes = cells.map(([column, row]) => ({ id: nodeId(column, row), label: nodeId(column, row), type: shapes[row % 3]!, radius: 6 + row }));
  el.edges = cells.filter(([column]) => column < COLUMNS - 1).flatMap(([column, row]) =>
    [row, (row + 1) % ROWS, (row + 4) % ROWS].map((to) => ({ id: `${nodeId(column, row)}>${to}`, source: nodeId(column, row), target: nodeId(column + 1, to), width: 1 + (row % 4) * 3 })));
  el.communities = [
    { id: 'area', label: 'Area', memberIds: [nodeId(0, 0), nodeId(2, 0), nodeId(1, 3), nodeId(2, 4)] },
    { id: 'pair', label: 'Pair', memberIds: [nodeId(4, 6), nodeId(5, 8)] },
  ];
  await el.updateComplete;
  await waitUntil(() => el.shadowRoot!.querySelector('canvas')?.width === 900 * window.devicePixelRatio, 'the graph paints', { timeout: NODE_COUNT_TIMEOUT });
  await waitUntil(() => asTestGraph(el).simNodes.length === COLUMNS * ROWS);
  return el;
}

function toSegment(p: Point, a: Point, b: Point): number {
  const length = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
  const t = length === 0 ? 0 : Math.min(1, Math.max(0, ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / length));
  return Math.hypot(p.x - a.x - t * (b.x - a.x), p.y - a.y - t * (b.y - a.y));
}

/** How far `p` lies inside (positive) or outside (negative) the pointer target of `item`, in CSS px. */
function depth({ scene, viewport }: Work, item: Hit, p: Point): number {
  const { k } = viewport.canvasCamera;
  if (item.kind === 'node') {
    const radius = Math.max(scene.nodeRadius(item.node) + 2, 13 / k);
    const [dx, dy] = [Math.abs(p.x - item.node.x!), Math.abs(p.y - item.node.y!)];
    const half = radius * Math.sqrt(Math.PI) / 2;
    const shape = scene.nodeShape(item.node);
    if (shape === 'circle') return (radius - Math.hypot(dx, dy)) * k;
    return (shape === 'square' ? half - Math.max(dx, dy) : half - (dx + dy) / Math.SQRT2) * k;
  }
  if (item.kind === 'link') {
    const { x1, y1, x2, y2 } = scene.linkCoordinates(item.link);
    return (Math.max(scene.safeLinkWidth(item.link) + 6, 8, 26 / k) / 2 - toSegment(p, { x: x1, y: y1 }, { x: x2, y: y2 })) * k;
  }
  const corners = scene.communityHull(item.entry.members);
  const sides = corners.map((corner, index) => ({ corner, next: corners[(index + 1) % corners.length]! }));
  const edge = Math.min(...sides.map(({ corner, next }) => toSegment(p, corner, next)));
  const turns = new Set(sides.map(({ corner, next }) =>
    Math.sign((next.x - corner.x) * (p.y - corner.y) - (next.y - corner.y) * (p.x - corner.x))));
  const reach = Math.max(48, 26 / k) / 2;
  return (corners.length > 2 && turns.size === 1 ? reach + edge : reach - edge) * k;
}

/** Points on both sides of the outline of nodes, links and hulls, a fifth of a pixel apart. */
function outlinePoints({ scene, viewport }: Work): Point[] {
  const { k } = viewport.canvasCamera;
  const points: Point[] = [];
  const across = (x: number, y: number, dx: number, dy: number): void => {
    for (let step = -8; step <= 8; step += 1) points.push({ x: x + dx * step / 5 / k, y: y + dy * step / 5 / k });
  };
  for (const node of scene.simNodes.filter((_, index) => index % 5 === 0)) {
    const radius = Math.max(scene.nodeRadius(node) + 2, 13 / k);
    const half = radius * Math.sqrt(Math.PI) / 2;
    for (let angle = 0.1; angle < Math.PI * 2; angle += 0.37) {
      const [dx, dy] = [Math.cos(angle), Math.sin(angle)];
      const shape = scene.nodeShape(node);
      const reach = shape === 'circle' ? radius : shape === 'square'
        ? half / Math.max(Math.abs(dx), Math.abs(dy)) : half * Math.SQRT2 / (Math.abs(dx) + Math.abs(dy));
      across(node.x! + dx * reach, node.y! + dy * reach, dx, dy);
    }
  }
  const beside = (a: Point, b: Point, reach: number): void => {
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const [nx, ny] = [-(b.y - a.y) / length, (b.x - a.x) / length];
    for (const t of [0.2, 0.35, 0.5, 0.65, 0.8]) for (const side of [-1, 1]) {
      across(a.x + (b.x - a.x) * t + nx * reach * side, a.y + (b.y - a.y) * t + ny * reach * side, nx * side, ny * side);
    }
  };
  for (const link of scene.navigableLinks().filter((_, index) => index % 7 === 0)) {
    const { x1, y1, x2, y2 } = scene.linkCoordinates(link);
    beside({ x: x1, y: y1 }, { x: x2, y: y2 }, Math.max(scene.safeLinkWidth(link) + 6, 8, 26 / k) / 2);
  }
  for (const { members } of scene.visibleCommunities()) {
    const corners = scene.communityHull(members);
    corners.forEach((corner, index) => beside(corner, corners[(index + 1) % corners.length]!, Math.max(48, 26 / k) / 2));
  }
  return points;
}

const nameOf = (item: Hit | undefined, { scene }: Work): string =>
  !item ? 'nothing' : item.kind === 'node' ? item.node.id : item.kind === 'link' ? scene.linkKey(item.link) : String(item.entry.community.id);

for (const ratio of [1, 2]) {
  describe(`canvas picking at a device pixel ratio of ${ratio}`, () => {
    const own = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio');
    before(() => Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: ratio }));
    after(() => {
      if (own) Object.defineProperty(window, 'devicePixelRatio', own);
      else delete (window as { devicePixelRatio?: number }).devicePixelRatio;
    });

    it('finds only an item whose target contains the point, and the topmost one', async function () {
      this.timeout(30_000);
      const el = await denseGraph();
      const work = graphWork(el);
      const canvas = el.shadowRoot!.querySelector('canvas')!;
      expect(window.devicePixelRatio).to.equal(ratio);
      const { scene } = work;
      const items: Hit[] = [
        ...scene.visibleCommunities().map((entry) => ({ kind: 'hull' as const, entry })),
        ...scene.navigableLinks().map((link) => ({ kind: 'link' as const, link })),
        ...scene.simNodes.map((node) => ({ kind: 'node' as const, node })),
      ];
      expect(items.length).to.be.greaterThan(150);
      for (const zoom of [undefined, 0.6, 1.7]) {
        if (zoom) expect(await el.focusNode(nodeId(2, 4), { zoom })).to.equal(true);
        const { k, x, y } = work.viewport.canvasCamera;
        const bounds = canvas.getBoundingClientRect();
        const wrong: string[] = [];
        const kinds = new Set<string>();
        let clear = 0;
        for (const point of outlinePoints(work)) {
          const [left, top] = [point.x * k + x, point.y * k + y];
          if (left < 3 || top < 3 || left > 897 || top > 697) continue;
          const depths = items.map((item) => depth(work, item, point));
          const hit = work.canvasSurface.hitTest(bounds.left + left, bounds.top + top);
          const found = hit ? items.findIndex((item) => nameOf(item, work) === nameOf(hit, work)) : -1;
          if (hit) kinds.add(hit.kind);
          // Which of two outlines closer than 2px is on top may go either way, as may the last part of a pixel.
          const alone = depths.filter((value) => Math.abs(value) < 2).length < 2;
          const topmost = depths.map((value) => value > 0.75).lastIndexOf(true);
          if (alone) clear += 1;
          if ((hit && depths[found]! < -0.1) || (alone && found < topmost)) {
            wrong.push(`${left.toFixed(1)},${top.toFixed(1)}: ${nameOf(hit, work)} (${depths[found]?.toFixed(2) ?? '-'} px), topmost ${nameOf(items[topmost], work)}`);
          }
        }
        expect(clear, `points at one outline, zoom ${zoom ?? 'initial'}`).to.be.greaterThan(500);
        expect(wrong.slice(0, 8), `${wrong.length} points, zoom ${zoom ?? 'initial'}`).to.deep.equal([]);
        expect([...kinds].sort()).to.deep.equal(['hull', 'link', 'node']);
      }
    });
  });
}

/** A preset grid of mixed shapes, large enough to hit-test by geometry rather than by colour. */
it('picks nodes, links and background of a very large canvas graph, and keeps painting through pan, zoom and state changes', async () => {
  const offscreen = window.OffscreenCanvas;
  Object.defineProperty(window, 'OffscreenCanvas', { configurable: true, writable: true, value: undefined });
  try {
    const el = await fixture<LyraGraph>(html`<lr-graph renderer="canvas" layout="preset" width="800" height="600"
      selection-mode="single" style="width:800px;height:600px"></lr-graph>`);
    el.nodeTypes = shapes.map((shape) => ({ id: shape, label: shape, shape }));
    el.nodes = Array.from({ length: 1200 }, (_, i) => ({
      id: `n${i}`, label: `Node ${i}`, type: shapes[i % 3]!, expandable: i < 3,
      x: (i % 40) * 120, y: Math.floor(i / 40) * 120,
    }));
    el.edges = [
      { id: 'first', source: 'n0', target: 'n1', label: 'First link' },
      { id: 'loop', source: 'n2', target: 'n2' },
    ];
    await el.updateComplete;
    await waitUntil(() => el.getNodeScreenPosition('n41') !== undefined, 'painted', { timeout: NODE_COUNT_TIMEOUT });
    const canvas = el.shadowRoot!.querySelector('canvas')!;
    const tooltip = () => el.shadowRoot!.querySelector<HTMLElement>('[part="tooltip"]')!;
    const clientOf = (id: string, dx = 0, dy = 0) => {
      const point = el.getNodeScreenPosition(id)!, bounds = el.getBoundingClientRect();
      return { clientX: bounds.left + point.x + dx, clientY: bounds.top + point.y + dy };
    };
    expect(await el.focusNode('n41', { zoom: 8 })).to.equal(true);
    const hover = async (at: { clientX: number; clientY: number }) => {
      canvas.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, ...at, bubbles: true }));
      await twoFrames();
      return tooltip().hidden ? '' : tooltip().textContent!.trim();
    };
    for (const id of ['n41', 'n42', 'n43']) {
      await el.focusNode(id);
      expect(await hover(clientOf(id)), id).to.contain(`Node ${id.slice(1)}`);
    }
    await el.focusNode('n0');
    const from = clientOf('n0'), to = clientOf('n1');
    expect(await hover({ clientX: (from.clientX + to.clientX) / 2, clientY: from.clientY })).to.contain('First link');
    await el.focusNode('n2');
    expect(await hover(clientOf('n2'))).to.contain('Node 2');
    expect(await hover(clientOf('n2', 150, 200))).to.equal('');

    el.selectedNodeIds = ['n1'];
    el.dimmedNodeIds = ['n2'];
    el.focusNodeId = 'n2';
    await el.updateComplete;
    el.selectedNodeIds = [];
    el.focusNodeId = 'n3';
    await el.updateComplete;
    el.focusNodeId = null;
    await el.updateComplete;

    const centre = clientOf('n2');
    canvas.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, cancelable: true, view: window, button: 0, ...centre }));
    window.dispatchEvent(new MouseEvent('mousemove', { view: window, clientX: centre.clientX + 40, clientY: centre.clientY + 20 }));
    await twoFrames();
    window.dispatchEvent(new MouseEvent('mouseup', { view: window, clientX: centre.clientX + 40, clientY: centre.clientY + 20 }));
    canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: -120, bubbles: true, cancelable: true, ...centre }));
    await twoFrames();
    await aTimeout(400); // wait-reason: the camera settle repaint runs on a fixed delay
    expect(el.getNodeScreenPosition('n2') !== undefined).to.equal(true);
  } finally {
    Object.defineProperty(window, 'OffscreenCanvas', { configurable: true, writable: true, value: offscreen });
  }
});

it('moves every painted mark while a large force layout is dragged', async () => {
  const el = await fixture<LyraGraph>(html`<lr-graph renderer="canvas" node-labels="always" with-edge-labels
    width="800" height="600" style="width:800px;height:600px"></lr-graph>`);
  el.nodes = Array.from({ length: 1500 }, (_, i) => ({ id: `n${i}`, label: `Node ${i}`, expandable: i < 4 }));
  el.edges = [{ source: 'n0', target: 'n1', label: 'edge' }];
  el.communities = [{ id: 'c', label: 'C', memberIds: ['n0', 'n1', 'n2'] }];
  el.focusNodeId = 'n0';
  await el.updateComplete;
  await waitUntil(() => el.getNodeScreenPosition('n0') !== undefined, 'painted', { timeout: NODE_COUNT_TIMEOUT });
  await twoFrames();
  const canvas = el.shadowRoot!.querySelector('canvas')!;
  const before = el.getNodeScreenPosition('n0')!, bounds = el.getBoundingClientRect();
  const at = { clientX: bounds.left + before.x, clientY: bounds.top + before.y };
  const pointer = (type: string, dx: number) => canvas.dispatchEvent(new PointerEvent(type,
    { pointerId: 1, button: 0, buttons: type === 'pointerup' ? 0 : 1, bubbles: true, clientX: at.clientX + dx, clientY: at.clientY }));
  const capture = canvas.setPointerCapture, release = canvas.releasePointerCapture;
  canvas.setPointerCapture = () => {};
  canvas.releasePointerCapture = () => {};
  try {
    pointer('pointerdown', 0);
    pointer('pointermove', 80);
    await twoFrames();
    await aTimeout(300); // wait-reason: the large force loop advances in scheduled slices
    pointer('pointerup', 80);
  } finally {
    canvas.setPointerCapture = capture;
    canvas.releasePointerCapture = release;
  }
  const after = el.getNodeScreenPosition('n0');
  expect(after !== undefined && (after.x !== before.x || after.y !== before.y)).to.equal(true);
});
