import { graphWork } from '../../../../test/graph-test-support.js';
import { expect, fixture, html, nextFrame, oneEvent, waitUntil } from '@open-wc/testing';
import { twoFrames } from '../../../../test/frames.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { LyraGraph } from '../../lr-graph.js';
import { setGraphSourceComposition, focusGraphSourceComposition } from '../../../internal/graph-source-composition.js';
import type { LyraGraphSource, LyraGraphRecord, LyraSourceRecord, LyraGraphSceneRequest } from '../../../data-sources.js';
import type { LyraGraphNode, LyraGraphEdge, LyraGraphCommunity } from '../../lr-graph.js';

const spatialNodes = [
  { id: 'near', label: 'Near', position: { x: 0, y: 0, z: 80 } },
  { id: 'far', label: 'Far', position: { x: 0, y: 0, z: -80 } },
];
const camera = { yaw: 0, pitch: 0, distance: 300, target: { x: 0, y: 0, z: 0 } };

const spatialCanvas = (el: LyraGraph) => el.shadowRoot!.querySelector<HTMLCanvasElement>('[part="spatial-canvas"]')!;
const listItems = (el: LyraGraph) => [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="spatial-list-item"]')];
const control = (el: LyraGraph, action: string) => el.shadowRoot!.querySelector<HTMLButtonElement>(`[data-spatial-action="${action}"]`)!;

describe('graph spatial list focus and navigation', () => {
  it('keeps keyboard focus on a list item when the focused node leaves the data set', async () => {
    const el = await fixture<LyraGraph>(html`<lr-graph view="list" .nodes=${[
      { id: 'a', label: 'Alpha' }, { id: 'b', label: 'Beta' },
    ]}></lr-graph>`);
    const first = listItems(el).find((item) => item.dataset['nodeId'] === 'a')!;
    await focusByKeyboard(first);
    expect(el.shadowRoot!.activeElement === first).to.equal(true);
    el.nodes = [{ id: 'b', label: 'Beta' }];
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.activeElement?.getAttribute('part') === 'spatial-list-item', 'focus stays inside the list');
    expect(el.shadowRoot!.activeElement?.getAttribute('data-node-id')).to.equal('b');
  });

  it('returns focus to the 3D canvas after switching to the 3D view from the toolbar', async () => {
    const el = await fixture<LyraGraph>(html`<lr-graph view="3d" .nodes=${spatialNodes} .camera=${camera}></lr-graph>`);
    control(el, 'list').click();
    await el.updateComplete;
    await waitUntil(() => listItems(el).length === 2);
    control(el, '3d').click();
    await el.updateComplete;
    await waitUntil(() => spatialCanvas(el) !== null);
    await waitUntil(() => el.shadowRoot!.activeElement === spatialCanvas(el), 'canvas receives focus');
  });

  it('returns focus to the 3D toggle when the empty list has nothing else to focus', async () => {
    const el = await fixture<LyraGraph>(html`<lr-graph view="3d" .nodes=${[]}></lr-graph>`);
    control(el, 'list').click();
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelector('[part="spatial-list"]') !== null);
    await waitUntil(() => el.shadowRoot!.activeElement === control(el, '3d'), 'toggle receives focus');
    expect(listItems(el).length).to.equal(0);
  });

  it('activates link and community rows with their own events', async () => {
    const el = await fixture<LyraGraph>(html`<lr-graph view="list"
      .nodes=${[{ id: 'a', label: 'Alpha', communityId: 'g' }, { id: 'b', label: 'Beta', communityId: 'g' }]}
      .edges=${[{ id: 'ab', source: 'a', target: 'b' }]}
      .communities=${[{ id: 'g', label: 'Group', memberIds: ['a', 'b'] }]}></lr-graph>`);
    const rows = listItems(el);
    expect(rows.length).to.equal(4);
    const edge = oneEvent(el, 'lr-edge-activate');
    rows[2]!.click();
    expect((await edge).detail).to.include({ sourceNodeId: 'a', targetNodeId: 'b', edgeId: 'ab' });
    const community = oneEvent(el, 'lr-community-activate');
    rows[3]!.click();
    expect((await community).detail.communityId).to.equal('g');
  });
});

describe('graph spatial list selection and labels', () => {
  it('clears a controlled selection on Escape from a list row and names an unlabeled community by its id', async () => {
    const el = await fixture<LyraGraph>(html`<lr-graph view="list" selection-mode="multiple"
      .nodes=${[{ id: 'a', label: 'Alpha', communityId: 'team-g' }, { id: 'b', label: 'Beta', communityId: 'team-g' }]}
      .communities=${[{ id: 'team-g', memberIds: ['a', 'b'] }]}
      .selectedNodeIds=${['a']}></lr-graph>`);
    await waitUntil(() => listItems(el).length === 3);
    const rows = listItems(el);
    expect(rows[0]!.getAttribute('aria-pressed')).to.equal('true');
    expect(rows[2]!.textContent, 'an unlabeled community row falls back to its id').to.contain('team-g');
    await focusByKeyboard(rows[1]!);
    const cleared = oneEvent(el, 'lr-selection-change');
    rows[1]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true, cancelable: true }));
    expect((await cleared).detail).to.deep.equal({ selectedNodeIds: [], selectedEdgeIds: [] });
  });
});

describe('graph spatial canvas input', () => {
  it('orbits the camera with a plain pointer drag and leaves its target alone', async () => {
    const el = await fixture<LyraGraph>(html`<lr-graph view="3d" .nodes=${spatialNodes} .camera=${camera}></lr-graph>`);
    const canvas = spatialCanvas(el);
    canvas.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 7, clientX: 20, clientY: 20, button: 0 }));
    const changed = oneEvent(el, 'lr-camera-change');
    canvas.dispatchEvent(new PointerEvent('pointermove', { pointerId: 7, clientX: 90, clientY: 40 }));
    const next = (await changed).detail.camera;
    expect(next.yaw).to.be.greaterThan(0);
    expect(next.pitch).to.not.equal(camera.pitch);
    expect(next.target).to.deep.equal(camera.target);
    canvas.dispatchEvent(new PointerEvent('pointerup', { pointerId: 7, clientX: 90, clientY: 40, button: 0 }));
  });

  it('zooms with the plus and minus keys', async () => {
    const el = await fixture<LyraGraph>(html`<lr-graph view="3d" .nodes=${spatialNodes} .camera=${camera}></lr-graph>`);
    const canvas = spatialCanvas(el);
    await focusByKeyboard(canvas);
    const zoomedIn = oneEvent(el, 'lr-camera-change');
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: '+', bubbles: true, cancelable: true }));
    const inward = (await zoomedIn).detail.camera;
    expect(inward.distance).to.be.lessThan(camera.distance);
    const zoomedOut = oneEvent(el, 'lr-camera-change');
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: '-', bubbles: true, cancelable: true }));
    expect((await zoomedOut).detail.camera.distance).to.be.greaterThan(inward.distance);
  });

  it('clears the selection when Escape is pressed on the canvas', async () => {
    const el = await fixture<LyraGraph>(html`<lr-graph view="3d" selection-mode="single" .selectedNodeIds=${['near']}
      .nodes=${spatialNodes} .camera=${camera}></lr-graph>`);
    const canvas = spatialCanvas(el);
    await focusByKeyboard(canvas);
    const cleared = oneEvent(el, 'lr-selection-change');
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect((await cleared).detail).to.deep.equal({ selectedNodeIds: [], selectedEdgeIds: [] });
  });
});

describe('graph spatial rendering and positions', () => {
  async function paintedUrl(expandable: boolean): Promise<string> {
    const el = await fixture<LyraGraph>(html`<lr-graph view="3d" style="inline-size:320px;block-size:240px" .height=${240}
      .nodes=${[{ id: 'only', label: 'Only', expandable, position: { x: 0, y: 0, z: 0 } }]} .camera=${camera}></lr-graph>`);
    const canvas = spatialCanvas(el);
    await waitUntil(() => canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data.some(value => value > 0), 'the graph is painted');
    return canvas.toDataURL();
  }

  it('marks an expandable node on the 3D canvas and nothing else', async () => {
    const plain = await paintedUrl(false);
    const expandable = await paintedUrl(true);
    expect(expandable === plain, 'the expand marker is painted').to.equal(false);
  });

  it('reports world coordinates through getNodePosition in 3D and list views', async () => {
    const el = await fixture<LyraGraph>(html`<lr-graph view="3d" .nodes=${spatialNodes} .camera=${camera}></lr-graph>`);
    expect(el.getNodePosition('near')).to.deep.equal({ x: 0, y: 0 });
    expect(el.getNodePosition('missing')).to.equal(undefined);
    el.view = 'list';
    await el.updateComplete;
    expect(el.getNodePosition('far')).to.deep.equal({ x: 0, y: 0 });
  });

  it('fit() requested before the spatial renderer has loaded frames the nodes once it has', async () => {
    const spread = [{ id: 'left', position: { x: -1000, y: 0, z: 0 } }, { id: 'right', position: { x: 1000, y: 0, z: 0 } }];
    const host = await fixture<HTMLElement>(html`<div></div>`);
    const el = document.createElement('lr-graph') as LyraGraph;
    el.view = '3d';
    el.style.inlineSize = '320px';
    el.height = 400;
    el.nodes = spread;
    el.camera = camera;
    host.append(el);
    const framed = oneEvent(el, 'lr-camera-change');
    el.fit({ padding: 20 });
    const next = (await framed).detail.camera;
    expect(next.distance, 'the camera backs away to frame the spread nodes').to.be.greaterThan(camera.distance);
  });
});

/** Counts painted canvas pixels in an annular sector around a node, in CSS pixels and degrees (0 = east, y down). */
function paintedPixels(el: LyraGraph, id: string, inner: number, outer: number, fromDegrees: number, toDegrees: number): number {
  const canvas = el.shadowRoot!.querySelector<HTMLCanvasElement>('canvas')!;
  const point = el.getNodeScreenPosition(id)!;
  const host = el.getBoundingClientRect(), box = canvas.getBoundingClientRect();
  const scale = canvas.width / box.width;
  const cx = (host.left + point.x - box.left) * scale, cy = (host.top + point.y - box.top) * scale;
  const span = Math.ceil(outer * scale);
  const left = Math.max(0, Math.floor(cx - span)), top = Math.max(0, Math.floor(cy - span));
  const width = Math.min(canvas.width - left, span * 2 + 1), height = Math.min(canvas.height - top, span * 2 + 1);
  // The camera may still be on its way to a node outside the canvas; an empty rectangle cannot be read.
  if (width <= 0 || height <= 0) return 0;
  const data = canvas.getContext('2d')!.getImageData(left, top, width, height).data;
  let count = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const dx = (left + x - cx) / scale, dy = (top + y - cy) / scale;
      const radius = Math.hypot(dx, dy);
      if (radius < inner || radius > outer) continue;
      const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
      if (angle < fromDegrees || angle > toDegrees) continue;
      if (data[(y * width + x) * 4 + 3]! > 24) count++;
    }
  }
  return count;
}

describe('graph canvas renderer overlays and screen positions', () => {
  const canvasNodes: LyraGraphNode[] = [
    { id: 'a', label: 'A', radius: 12, expandable: true },
    { id: 'b', label: 'B', radius: 12 },
  ];

  it('keeps the label, expand badge and focus halo attached during a native node drag', async () => {
    const el = await fixture<LyraGraph>(html`<lr-graph renderer="canvas" seed="7" width="400" height="300"
      style="inline-size:400px;block-size:300px" focus-node-id="moving"
      .nodes=${[{ id: 'moving', label: 'Moving label', radius: 12, expandable: true }]}
    ></lr-graph>`);
    await waitUntil(() => el.getNodeScreenPosition('moving') !== undefined && paintedPixels(el, 'moving', 15.5, 21, 50, 130) > 0,
      'the seeded node and its focus halo are painted', { timeout: 5000 });
    const start = el.getNodeScreenPosition('moving')!;
    const box = el.getBoundingClientRect();
    const x = Math.round(box.left + start.x), y = Math.round(box.top + start.y);
    try {
      await sendMouse({ type: 'move', position: [x, y] });
      await sendMouse({ type: 'down', button: 'left' });
      await sendMouse({ type: 'move', position: [x + 70, y + 45] });
      await waitUntil(() => {
        const point = el.getNodeScreenPosition('moving')!;
        return point.x > start.x + 60 && point.y > start.y + 35 &&
          paintedPixels(el, 'moving', 15.5, 21, 50, 130) > 0 &&
          paintedPixels(el, 'moving', 14.5, 17, -60, -30) > 0 &&
          paintedPixels(el, 'moving', 24, 60, -10, 10) > 0;
      }, 'the dragged node and each decoration paint at the new position');
      expect(paintedPixels(el, 'moving', 15.5, 21, 50, 130), 'focus halo moved').to.be.greaterThan(0);
      expect(paintedPixels(el, 'moving', 14.5, 17, -60, -30), 'expand badge moved').to.be.greaterThan(0);
      expect(paintedPixels(el, 'moving', 24, 60, -10, 10), 'label moved').to.be.greaterThan(0);
    } finally { await resetMouse(); }
  });

  it('paints the focus halo and expand badge where the settled nodes are, and moves the halo with focus-node-id', async () => {
    const el = await fixture<LyraGraph>(html`<lr-graph renderer="canvas" seed="7" node-labels="none" width="400" height="300"
      style="inline-size:400px;block-size:300px" focus-node-id="b" .nodes=${canvasNodes}></lr-graph>`);
    await waitUntil(() => !!el.shadowRoot!.querySelector('canvas') && el.getNodeScreenPosition('a') !== undefined && el.getNodeScreenPosition('b') !== undefined,
      'the seeded canvas layout is ready', { timeout: 5000 });
    await waitUntil(() => paintedPixels(el, 'b', 15.5, 21, 50, 130) > 0, 'the focus halo is painted', { timeout: 5000 });
    expect(paintedPixels(el, 'b', 15.5, 21, 50, 130), 'halo ring below the focused node').to.be.greaterThan(0);
    expect(paintedPixels(el, 'a', 15.5, 21, 50, 130), 'no halo on the unfocused node').to.equal(0);

    el.focusNodeId = 'a';
    await waitUntil(() => paintedPixels(el, 'a', 15.5, 21, 50, 130) > 0 && paintedPixels(el, 'b', 15.5, 21, 50, 130) === 0, 'halo follows focus-node-id', { timeout: 5000 });
    el.focusNodeId = null;
    await waitUntil(() => paintedPixels(el, 'a', 15.5, 21, 50, 130) === 0 && paintedPixels(el, 'a', 14.5, 17, -60, -30) > 0,
      'halo removed while the expand badge remains painted', { timeout: 5000 });
    expect(paintedPixels(el, 'a', 14.5, 17, -60, -30), 'the expandable node has an upper-right badge').to.be.greaterThan(0);
    expect(paintedPixels(el, 'b', 14.5, 17, -60, -30), 'a plain node has no badge').to.equal(0);
    el.nodes = canvasNodes.map(node => ({ ...node, expandable: false }));
    await waitUntil(() => paintedPixels(el, 'a', 14.5, 17, -60, -30) === 0, 'the badge clears when expansion is unavailable');
    expect(paintedPixels(el, 'a', 0, 9, -180, 180), 'the node remains painted after its badge clears').to.be.greaterThan(20);
  });

  it('projects a canvas node to its painted position', async () => {
    const el = await fixture<LyraGraph>(html`<lr-graph renderer="canvas" node-labels="none" width="400" height="300"
      style="inline-size:400px;block-size:300px" .nodes=${[{ id: 'solo', label: 'Solo', radius: 12 }]}></lr-graph>`);
    await waitUntil(() => !!el.shadowRoot!.querySelector('canvas') && el.getNodeScreenPosition('solo') !== undefined, 'canvas projection ready', { timeout: 5000 });
    await waitUntil(() => paintedPixels(el, 'solo', 0, 9, -180, 180) > 20, 'the node is painted', { timeout: 5000 });
    await twoFrames();
    const point = el.getNodeScreenPosition('solo')!;
    expect(Number.isFinite(point.x) && Number.isFinite(point.y)).to.equal(true);
    expect(paintedPixels(el, 'solo', 0, 9, -180, 180), 'the node paints under its projected position').to.be.greaterThan(20);
    expect(paintedPixels(el, 'solo', 40, 60, -180, 180), 'nothing paints away from it').to.equal(0);
  });
});

type SourceNode = LyraGraphNode;
type SourceEdge = LyraGraphEdge & { readonly id: string };
type Source = LyraGraphSource<SourceNode, SourceEdge>;
type SourceRecord = LyraSourceRecord<LyraGraphRecord<SourceNode, SourceEdge>>;
const total = { nodes: 1_000_000, edges: 1_000_000 };
const nodeRecord = (index: number): SourceRecord => ({ key: `node:${index}`, order: index, value: { kind: 'node', value: { id: String(index), label: `Node ${index}` } } });

function sourceProvider(): Source {
  return {
    revision: 1,
    records: {
      revision: 1,
      query: async (request) => {
        const start = (request.pageNumber - 1) * request.pageSize;
        return { rows: Array.from({ length: request.pageSize }, (_, offset) => nodeRecord(start + offset)), total: 1_000_000, summary: total };
      },
      locate: async (key) => Number(key.slice(key.indexOf(':') + 1)),
      lookup: async (keys) => keys.map((key) => nodeRecord(Number(key.slice(key.indexOf(':') + 1)))),
    },
    scene: async (request: LyraGraphSceneRequest) => {
      const keys = request.includeKeys.length ? request.includeKeys : ['node:0'];
      return {
        nodes: keys.map((key) => ({ key, value: { id: key.slice(5), label: `Node ${key.slice(5)}` }, position: { x: 0, y: 0, z: 0 } })),
        edges: [], total, coverage: 'neighborhood' as const, worldBounds: null,
      };
    },
  };
}

describe('graph source mode', () => {
  it('reveals the declarative focus-node-id record in the navigator', async () => {
    const el = document.createElement('lr-graph') as LyraGraph;
    el.view = 'list'; el.focusNodeId = '500000'; el.graphSource = sourceProvider();
    const lifecycle = el as unknown as { updated(changes: Map<PropertyKey, unknown>): void };
    const originalUpdated = lifecycle.updated, originalFocus = el.focusNode;
    let inUpdated = false;
    const focusDuringUpdate: boolean[] = [];
    lifecycle.updated = function(changes) {
      inUpdated = true;
      try { originalUpdated.call(el, changes); } finally { inUpdated = false; }
    };
    el.focusNode = function(...args) { focusDuringUpdate.push(inUpdated); return originalFocus.apply(this, args); };
    try {
      await fixture(el);
      await waitUntil(() => el.shadowRoot!.querySelector('[data-source-key="node:500000"]') !== null, 'focused record page is shown', { timeout: 5000 });
      expect(focusDuringUpdate).to.deep.equal([false]);
    } finally { lifecycle.updated = originalUpdated; el.focusNode = originalFocus; }
  });

  it('emits activation and selection for a clicked diagram node of a source graph', async () => {
    const el = await fixture<LyraGraph>(html`<lr-graph selection-mode="single" seed="3" width="360" height="260"
      style="inline-size:360px;block-size:260px" .graphSource=${sourceProvider()}></lr-graph>`);
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="node"]').length >= 1, 'source diagram node rendered', { timeout: 8000 });
    const activate = oneEvent(el, 'lr-node-activate');
    const selection = oneEvent(el, 'lr-selection-change');
    el.shadowRoot!.querySelector('[part="node"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect((await activate).detail.nodeId).to.equal('0');
    expect((await selection).detail.selectedNodeIds).to.deep.equal(['0']);
  });

  it('retires source scene error via the Retry button, handles programmatic sourcePageNumber/sourcePageSize changes, and activates nodes without explicit positions', async () => {
    let failScene = true;
    const provider: Source = {
      revision: 1,
      records: {
        revision: 1,
        query: async (request) => {
          const start = (request.pageNumber - 1) * request.pageSize;
          return {
            rows: Array.from({ length: request.pageSize }, (_, offset) => nodeRecord(start + offset)),
            total: 1000,
            summary: { nodes: 1000, edges: 0 },
          };
        },
        locate: async (key) => Number(key.slice(key.indexOf(':') + 1)),
        lookup: async (keys) => keys.map((key) => nodeRecord(Number(key.slice(key.indexOf(':') + 1)))),
      },
      scene: async (request) => {
        if (failScene) throw new Error('Transient scene error');
        const keys = request.includeKeys.length ? request.includeKeys : ['node:0'];
        return {
          nodes: keys.map((key) => ({ key, value: { id: key.slice(5), label: `Node ${key.slice(5)}` } })),
          edges: [],
          total: { nodes: 1000, edges: 0 },
          coverage: 'neighborhood' as const,
          worldBounds: null,
        };
      },
    };
    const el = await fixture<LyraGraph>(html`<lr-graph selection-mode="single" width="360" height="260"
      style="inline-size:360px;block-size:260px" .graphSource=${provider}></lr-graph>`);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="source-status"] button') !== null, 'scene error retry button shown', { timeout: 5000 });

    // Retry recovers once scene succeeds.
    failScene = false;
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="source-status"] button')!.click();
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="node"]').length >= 1, 'scene recovered after retry', { timeout: 8000 });

    // Composition focus in diagram view focuses the scene node and returns an acceptance predicate.
    setGraphSourceComposition(el, { search: '', nodeTypes: [], empty: false, accepted: () => undefined });
    const accepted = await focusGraphSourceComposition(el, 'node:0');
    expect(typeof accepted === 'function' && accepted()).to.equal(true);
    setGraphSourceComposition(el, undefined);

    // Programmatic sourcePageNumber / sourcePageSize changes in list view preserve navigation and activate records with omitted positions.
    el.view = 'list';
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelector('[data-source-key="node:0"]') !== null, 'list row 0 shown');
    const firstRow = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-source-key="node:0"]')!;
    await focusByKeyboard(firstRow);
    const activated = oneEvent(el, 'lr-node-activate');
    firstRow.click();
    expect((await activated).detail).to.deep.equal({ nodeId: '0', ...el.getNodePosition3d('0') });

    el.sourcePageNumber = 2;
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelector('[data-source-key="node:100"]') !== null, 'page 1 shown');
    el.sourcePageSize = 50;
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[data-source-key]').length === 50, 'page size updated to 50');

    // Disconnecting during revealSourceKey aborts cleanly and returns false.
    const revealing = el.revealSourceKey('node:400');
    el.remove();
    expect(await revealing).to.equal(false);
  });
});

describe('graph layered failure, SVG shapes, transparent links, and keyboard/camera contracts', () => {
  it('enters error state when layered layout fails to load and recovers cleanly when switching back to force', async () => {
    const el = await fixture<LyraGraph>(html`<lr-graph .nodes=${[{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }]}
      .edges=${[{ source: 'a', target: 'b' }]}></lr-graph>`);
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="node"]').length === 2, 'force SVG rendered', { timeout: 8000 });

    (el as unknown as { loadLayeredLayout(): Promise<never> }).loadLayeredLayout = () =>
      Promise.reject(new Error('layered chunk unavailable'));
    el.layout = 'layered';
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') !== null, 'layered failure error shown', { timeout: 5000 });
    expect(el.getAttribute('aria-busy')).to.equal('false');

    // Switching back to force clears optionalLoadFailure and restores the SVG nodes.
    el.layout = 'force';
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') === null &&
      el.shadowRoot!.querySelectorAll('[part="node"]').length === 2, 'recovered back to force layout', { timeout: 8000 });
  });

  it('filters transparent edge color forms from keyboard-navigable links while keeping opaque 4-digit and 8-digit hex links', async () => {
    const el = await fixture<LyraGraph>(html`<lr-graph seed="2" width="360" height="240"
      .nodes=${[{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }]}
      .edges=${[
        { id: 'hex4-trans', source: 'a', target: 'b', color: '#f000' },
        { id: 'hex8-trans', source: 'a', target: 'b', color: '#ff000000' },
        { id: 'slash-trans', source: 'a', target: 'b', color: 'rgb(255 0 0 / 0)' },
        { id: 'rgba-trans', source: 'a', target: 'b', color: 'rgba(255, 0, 0, 0)' },
        { id: 'hex4-vis', source: 'a', target: 'b', color: '#f00f' },
        { id: 'hex8-vis', source: 'a', target: 'b', color: '#ff0000ff' },
      ]}></lr-graph>`);
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="node"]').length === 2, 'SVG rendered', { timeout: 8000 });
    const navigable = el.shadowRoot!.querySelectorAll('[data-hit-area="link"]:not([data-inert])');
    expect(navigable.length).to.equal(2);
  });

  it('renders SVG square and diamond nodes with and without custom fill, ignores modifier nav keys, handles non-string labels, communities without memberIds, neighbor spawn, and camera tween superseding', async () => {
    const el = await fixture<LyraGraph>(html`<lr-graph seed="5" width="360" height="260"
      style="inline-size:360px;block-size:260px"
      .nodeTypes=${[
        { id: 'box', label: 'Box', shape: 'square', color: '#336699' },
        { id: 'gem', label: 'Gem', shape: 'diamond' },
      ]}
      .nodes=${[
        { id: 'a', label: 'Alpha', type: 'box', communityId: 'c1' },
        { id: 'b', label: 12345 as unknown as string, type: 'gem', communityId: 'c1' },
      ]}
      .edges=${[{ id: 'ab', source: 'a', target: 'b' }]}
      .communities=${[{ id: 'c1', label: 'Team' } as unknown as LyraGraphCommunity]}></lr-graph>`);
    await waitUntil(() => el.shadowRoot!.querySelectorAll('path[part="node"]').length === 2, 'square and diamond SVG paths rendered', { timeout: 8000 });

    const paths = [...el.shadowRoot!.querySelectorAll<SVGPathElement>('path[part="node"]')];
    expect(paths[0]!.style.getPropertyValue('--lr-graph-node-fill')).to.equal('#336699');
    expect(paths[1]!.style.getPropertyValue('--lr-graph-node-fill')).to.equal('var(--lr-graph-cat-2)');

    // Click, hover, and modifier-ignored keyboard navigation on non-circle SVG nodes.
    const activated = oneEvent(el, 'lr-node-activate');
    paths[0]!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect((await activated).detail.nodeId).to.equal('a');
    paths[0]!.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
    paths[0]!.dispatchEvent(new MouseEvent('mouseleave', { bubbles: true }));

    await focusByKeyboard(paths[0]!);
    const ctrlRight = new KeyboardEvent('keydown', { key: 'ArrowRight', ctrlKey: true, bubbles: true, cancelable: true });
    paths[0]!.dispatchEvent(ctrlRight);
    expect(ctrlRight.defaultPrevented).to.equal(false);

    // Superseding a camera tween: fit() followed immediately by focusNode('b').
    el.fit({ padding: 20 });
    expect(await el.focusNode('b', { zoom: 1.5 })).to.equal(true);

    // Adding a new neighbor node spawns relative to positioned neighbor (both seeded and unseeded).
    el.nodes = [...el.nodes, { id: 'c', label: 'Gamma', type: 'box' }];
    el.edges = [...el.edges, { id: 'ac', source: 'a', target: 'c' }];
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelectorAll('path[part="node"]').length === 3, 'seeded neighbor spawned');

    el.seed = undefined;
    el.nodes = [...el.nodes, { id: 'd', label: 'Delta', type: 'gem' }];
    el.edges = [...el.edges, { id: 'ad', source: 'a', target: 'd' }];
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelectorAll('path[part="node"]').length === 4, 'unseeded neighbor spawned');
  });

  it('treats fit() on 2D graphColumns as a no-op and announces focused column nodes in 3D view', async () => {
    const el = await fixture<LyraGraph>(html`<lr-graph view="2d"
      .graphColumns=${{ ids: ['c0', 'c1'], labels: ['Col Zero', 'Col One'], source: new Uint32Array([0]), target: new Uint32Array([1]) }}
    ></lr-graph>`);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="error"]') !== null).to.equal(true);
    expect(() => el.fit()).to.not.throw();

    el.view = 'list';
    await el.updateComplete;
    const before = sinkTexts('polite').length;
    expect(await el.focusNode('c1')).to.equal(true);
    expect(sinkTexts('polite').length).to.be.greaterThan(before);
    expect(sinkTexts('polite').at(-1)).to.include('Col One');
  });
});

describe('graph canvas incremental state updates, probe caching, edge-label length gate, and drag/hover guards', () => {
  it('updates selected/dimmed canvas flags in place, caches CSS color probe lookups, gates long edge labels, and cancels drag/hover safely', async () => {
    const el = await fixture<LyraGraph>(html`<lr-graph renderer="canvas" seed="9" with-edge-labels
      width="400" height="300" style="inline-size:400px;block-size:300px"
      .nodeTypes=${[
        { id: 't1', label: 'T1', color: 'color-mix(in oklab, rgb(20, 120, 200) 80%, white)' },
        { id: 't2', label: 'T2', color: 'color-mix(in oklab, rgb(20, 120, 200) 80%, white)' },
      ]}
      .nodes=${[
        { id: 'a', label: 'Alpha', type: 't1', radius: 12 },
        { id: 'b', label: 'Beta', type: 't2', radius: 12 },
      ]}
      .edges=${[
        { id: 'short', source: 'a', target: 'b', label: 'x' },
        { id: 'long', source: 'a', target: 'b', label: 'VeryLongUnbrokenEdgeLabelExceedingTheEdgeLengthGateRatioThreshold'.repeat(3) },
      ]}></lr-graph>`);
    const internals = graphWork(el);
    await waitUntil(() => internals.canvasSurface.canvasScene !== undefined && el.getNodeScreenPosition('a') !== undefined, 'canvas scene ready', { timeout: 8000 });
    const scene = internals.canvasSurface.canvasScene!;
    // Long edge label was gated out while short edge label can render once distance permits.
    expect(scene.edgeLabels.every((label) => label.text.length < 10)).to.equal(true);

    // Incremental selection/dimmed flag updates reuse the exact same canvasScene instance.
    el.selectedNodeIds = ['a'];
    el.selectedEdgeIds = ['short'];
    el.dimmedNodeIds = ['b'];
    el.dimmedEdgeIds = ['long'];
    await el.updateComplete;
    expect(internals.canvasSurface.canvasScene === scene).to.equal(true);
    expect(scene.nodes[0]?.selected).to.equal(true);
    expect(scene.nodes[1]?.dimmed).to.equal(true);
    expect(scene.links[0]?.selected).to.equal(true);
    expect(scene.links[1]?.dimmed).to.equal(true);

    // Clearing those flags resets them in place.
    el.selectedNodeIds = [];
    el.selectedEdgeIds = [];
    el.dimmedNodeIds = [];
    el.dimmedEdgeIds = [];
    await el.updateComplete;
    expect(internals.canvasSurface.canvasScene === scene).to.equal(true);
    expect(scene.nodes.every((n) => !n.selected && !n.dimmed)).to.equal(true);
    expect(scene.links.every((l) => !l.selected && !l.dimmed)).to.equal(true);

    // Removing the dragged node mid-drag handles flushCanvasDrag (!node) and drag cancellation cleanly.
    const canvas = el.shadowRoot!.querySelector<HTMLCanvasElement>('canvas')!;
    const hostRect = el.getBoundingClientRect();
    const posA = el.getNodeScreenPosition('a')!;
    canvas.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 11, clientX: hostRect.left + posA.x, clientY: hostRect.top + posA.y, button: 0, bubbles: true }));
    canvas.dispatchEvent(new PointerEvent('pointermove', { pointerId: 11, clientX: hostRect.left + posA.x + 25, clientY: hostRect.top + posA.y + 15, bubbles: true }));
    el.nodes = [{ id: 'b', label: 'Beta', type: 't2', radius: 12 }];
    await el.updateComplete;
    await nextFrame();
    canvas.dispatchEvent(new PointerEvent('pointerup', { pointerId: 11, clientX: hostRect.left + posA.x + 25, clientY: hostRect.top + posA.y + 15, button: 0, bubbles: true }));

    // Queueing a canvas hover and immediately switching to 3d cancels the pending hover rAF.
    canvas.dispatchEvent(new PointerEvent('pointermove', { pointerId: 12, clientX: hostRect.left + 40, clientY: hostRect.top + 40, bubbles: true }));
    el.view = '3d';
    await el.updateComplete;
    await nextFrame();
    expect(el.shadowRoot!.querySelector('[part="spatial-canvas"]') !== null).to.equal(true);
  });
});
