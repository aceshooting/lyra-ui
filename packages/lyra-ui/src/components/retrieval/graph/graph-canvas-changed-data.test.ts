import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { holdFrames, twoFrames } from '../../../../test/frames.js';
import { graphWork, NODE_COUNT_TIMEOUT } from '../../../../test/graph-test-support.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import type { LyraGraph } from './graph.class.js';
import '../../lr-graph.js';

const node = (id: string) => ({ id, label: id, x: 200, y: 150, position: { x: 0, y: 0, z: 0 }, radius: 20 });
const camera = { yaw: 0, pitch: 0, distance: 300, target: { x: 0, y: 0, z: 0 } };

interface BuiltinPicture {
  world?: readonly { node: { id: string } }[];
  edges?: readonly { source: string }[];
  scene?: { nodes: readonly { node: { id: string } }[] };
}
const picture = (el: LyraGraph) => (el as unknown as { spatial?: { builtin?: BuiltinPicture } }).spatial?.builtin;

describe('graph canvas after a change of its nodes', () => {
  afterEach(resetMouse);

  it('keeps an unchanged offscreen 3D world but drops its node and edge references on replacement', async () => {
    const el = await fixture<LyraGraph>(html`<lr-graph view="3d" width="400" height="300" style="width:400px"
      .camera=${camera} .nodes=${[node('a'), { ...node('end'), position: { x: 70, y: 0, z: 0 } }]}
      .edges=${[{ id: 'old', source: 'a', target: 'end' }]}></lr-graph>`);
    await waitUntil(() => picture(el)?.scene?.nodes.length === 2, 'the first scene paints', { timeout: NODE_COUNT_TIMEOUT });
    const original = picture(el)!, world = original.world;
    expect(original.edges?.[0]?.source).to.equal('a');
    const spatial = (el as unknown as { spatial: { visible: boolean } }).spatial;
    el.style.display = 'none';
    await waitUntil(() => !spatial.visible, 'the 3D surface leaves view');
    expect(picture(el)?.world === world).to.equal(true);
    el.nodes = [node('b')];
    el.edges = [];
    await el.updateComplete;
    await twoFrames();
    expect(original.world?.length ?? 0).to.equal(0);
    expect(original.edges?.length ?? 0).to.equal(0);
    expect(picture(el)?.scene?.nodes.length ?? 0).to.equal(0);
    el.style.display = 'block';
    await waitUntil(() => picture(el)?.scene?.nodes[0]?.node.id === 'b', 'the replacement paints on reveal', { timeout: NODE_COUNT_TIMEOUT });
  });

  for (const view of ['2d', '3d'] as const) {
    it(`releases replaced ${view} data in a background tab before another frame runs`, async () => {
      const el = await fixture<LyraGraph>(html`<lr-graph renderer="canvas" layout="preset" view=${view} width="400" height="300"
        style="width:400px" .camera=${camera} .nodes=${[node('a')]}></lr-graph>`);
      const { canvasSurface, viewport } = graphWork(el);
      const painted = () => view === '3d' ? picture(el)?.scene?.nodes[0]?.node.id : canvasSurface.canvasScene?.nodeLabels[0]?.text;
      await waitUntil(() => painted() === 'a', 'the original scene is drawn', { timeout: NODE_COUNT_TIMEOUT });
      await twoFrames();
      expect(viewport.visible).to.equal(true);
      const original = picture(el);
      const bounds = el.getBoundingClientRect(), place = el.getNodeScreenPosition('a')!;
      const picked = () => {
        const hit = canvasSurface.hitTest(bounds.left + place.x, bounds.top + place.y);
        return hit?.kind === 'node' ? hit.node.id : undefined;
      };
      if (view === '2d') expect(picked()).to.equal('a');
      const doc = el.ownerDocument;
      const visibility = Object.getOwnPropertyDescriptor(doc, 'visibilityState');
      const hidden = Object.getOwnPropertyDescriptor(doc, 'hidden');
      const release = holdFrames();
      try {
        Object.defineProperty(doc, 'visibilityState', { configurable: true, value: 'hidden' });
        Object.defineProperty(doc, 'hidden', { configurable: true, value: true });
        doc.dispatchEvent(new Event('visibilitychange'));
        el.nodes = [node('b')];
        await el.updateComplete;
        if (view === '2d') {
          expect(canvasSurface.pickCanvas?.width ?? 0, 'old picking pixels released').to.equal(0);
          expect(picked(), 'the drawn rows are empty until the next paint').to.equal(undefined);
        } else {
          expect(original?.world?.length ?? 0).to.equal(0);
          expect(original?.scene?.nodes.length ?? 0).to.equal(0);
        }
      } finally {
        if (visibility) Object.defineProperty(doc, 'visibilityState', visibility); else Reflect.deleteProperty(doc, 'visibilityState');
        if (hidden) Object.defineProperty(doc, 'hidden', hidden); else Reflect.deleteProperty(doc, 'hidden');
        try { doc.dispatchEvent(new Event('visibilitychange')); } finally { release(); }
      }
      await waitUntil(() => painted() === 'b', 'the replacement paints on return', { timeout: NODE_COUNT_TIMEOUT });
      if (view === '2d') expect(picked()).to.equal('b');
    });
  }

  for (const view of ['2d', '3d'] as const) {
    it(`takes clicks on the ${view} canvas for the nodes it shows until it shows the new ones`, async () => {
      const el = await fixture<LyraGraph>(html`<lr-graph renderer="canvas" layout="preset" view=${view} width="400" height="300"
        style="width:400px" .camera=${camera} .nodes=${[node('old')]}></lr-graph>`);
      await waitUntil(() => el.getNodeScreenPosition('old') !== undefined, 'the node has a place', { timeout: NODE_COUNT_TIMEOUT });
      await twoFrames();
      const seen: string[] = [];
      for (const type of ['lr-node-activate', 'lr-node-expand'] as const) {
        el.addEventListener(type, (event) => seen.push(`${type} ${event.detail.nodeId}`));
      }
      const bounds = el.getBoundingClientRect(), place = el.getNodeScreenPosition('old')!;
      const clientX = Math.round(bounds.left + place.x), clientY = Math.round(bounds.top + place.y);
      const canvas = el.shadowRoot!.querySelector('canvas')!;
      const press = async (): Promise<void> => {
        await sendMouse({ type: 'click', position: [clientX, clientY] });
        canvas.dispatchEvent(new MouseEvent('dblclick', { clientX, clientY, bubbles: true, cancelable: true }));
      };
      await waitUntil(async () => { await press(); return seen.length > 1; }, 'the old node answers', { timeout: NODE_COUNT_TIMEOUT });
      seen.length = 0;
      await twoFrames();
      const release = holdFrames();
      try {
        el.nodes = [node('old')];
        await el.updateComplete;
        await press();
        expect(seen.splice(0), 'the shown node is still there').to.deep.equal(['lr-node-activate old', 'lr-node-expand old']);
        el.nodes = [node('new')];
        await el.updateComplete;
        await press();
        expect(seen, 'the shown node is gone').to.deep.equal([]);
      } finally {
        release();
      }
      await press();
      expect(seen).to.deep.equal(['lr-node-activate new', 'lr-node-expand new']);
    });
  }

  for (const view of ['2d', '3d'] as const) {
    it(`lets go of replaced nodes while the ${view} canvas is out of view`, async () => {
      const wrapper = await fixture<HTMLElement>(html`<div><lr-graph renderer="canvas" layout="preset" view=${view} width="400" height="300"
        style="width:400px" .camera=${camera} .nodes=${[node('kept')]}></lr-graph><div style="block-size:4000px"></div></div>`);
      const el = wrapper.querySelector<LyraGraph>('lr-graph')!;
      await waitUntil(() => el.getNodeScreenPosition('kept') !== undefined, 'the node has a place', { timeout: NODE_COUNT_TIMEOUT });
      let clicks = 0;
      el.addEventListener('lr-node-activate', () => { clicks++; });
      const bounds = el.getBoundingClientRect(), place = el.getNodeScreenPosition('kept')!;
      const click = (): Promise<void> => sendMouse({ type: 'click', position: [Math.round(bounds.left + place.x), Math.round(bounds.top + place.y)] });
      const answers = (): Promise<void> => waitUntil(async () => { await click(); return clicks > 0; }, 'the node answers', { timeout: NODE_COUNT_TIMEOUT });
      await answers();
      const away = new Promise<void>((resolve) => {
        const observer = new IntersectionObserver((entries) => {
          if (entries.at(-1)!.isIntersecting) return;
          observer.disconnect();
          resolve();
        });
        observer.observe(el);
      });
      window.scrollTo(0, 3000);
      await away;
      await twoFrames();
      el.nodes = [node('kept')];
      await el.updateComplete;
      await twoFrames();
      clicks = 0;
      const release = holdFrames();
      try {
        window.scrollTo(0, 0);
        await click();
        expect(clicks).to.equal(0);
      } finally {
        release();
      }
      await answers();
    });
  }

  it('finds the present node before the first picture of a canvas that comes back from the 3D view', async () => {
    const el = await fixture<LyraGraph>(html`<lr-graph renderer="canvas" layout="preset" width="400" height="300" style="width:400px"
      .camera=${camera} .nodes=${[node('old')]}></lr-graph>`);
    const { canvasSurface } = graphWork(el);
    await waitUntil(() => canvasSurface.canvasScene, 'the graph is painted', { timeout: NODE_COUNT_TIMEOUT });
    el.view = '3d';
    el.nodes = [node('new')];
    await waitUntil(() => el.getNodeScreenPosition('new') !== undefined, 'the 3D view is there', { timeout: NODE_COUNT_TIMEOUT });
    const release = holdFrames();
    try {
      el.view = '2d';
      await el.updateComplete;
      const place = el.getNodeScreenPosition('new')!, bounds = el.getBoundingClientRect();
      const hit = canvasSurface.hitTest(bounds.left + place.x, bounds.top + place.y);
      expect(hit?.kind === 'node' && hit.node.id).to.equal('new');
    } finally {
      release();
    }
  });

  it('looks up a point of a large picture without painting all its targets when a small graph follows', async () => {
    const many = Array.from({ length: 1000 }, (_, index) => ({ id: `n${index}`, x: (index % 40) * 10, y: Math.floor(index / 40) * 10, radius: 3 }));
    const el = await fixture<LyraGraph>(html`<lr-graph renderer="canvas" layout="preset" width="400" height="300" style="width:400px"
      .nodes=${many}></lr-graph>`);
    const { canvasSurface } = graphWork(el);
    await waitUntil(() => canvasSurface.canvasScene, 'the graph is painted', { timeout: NODE_COUNT_TIMEOUT });
    await twoFrames();
    const place = el.getNodeScreenPosition('n999')!, bounds = el.getBoundingClientRect();
    const release = holdFrames();
    try {
      el.nodes = [node('new')];
      await el.updateComplete;
      const hit = canvasSurface.hitTest(bounds.left + place.x, bounds.top + place.y);
      expect(hit?.kind === 'node' && hit.node.id).to.equal('n999');
      expect(canvasSurface.pickDirty, 'the targets are not painted').to.equal(true);
    } finally {
      release();
    }
  });

  it('takes a click on a hull for the community it shows', async () => {
    const corners = [[100, 80], [300, 80], [200, 240]].map(([x, y], index) => ({ id: `n${index}`, x, y }));
    const group = (id: string) => [{ id, label: id, memberIds: corners.map(({ id: member }) => member) }];
    const el = await fixture<LyraGraph>(html`<lr-graph renderer="canvas" layout="preset" width="400" height="300" style="width:400px"
      .nodes=${corners} .communities=${group('old')}></lr-graph>`);
    const { canvasSurface } = graphWork(el);
    await waitUntil(() => canvasSurface.canvasScene, 'the graph is painted', { timeout: NODE_COUNT_TIMEOUT });
    await twoFrames();
    const seen: string[] = [];
    el.addEventListener('lr-community-activate', (event) => seen.push(event.detail.communityId));
    const places = corners.map(({ id }) => el.getNodeScreenPosition(id)!), bounds = el.getBoundingClientRect();
    const middle = (axis: 'x' | 'y'): number => places.reduce((sum, place) => sum + place[axis], 0) / places.length;
    const click = (): Promise<void> => sendMouse({ type: 'click', position: [Math.round(bounds.left + middle('x')), Math.round(bounds.top + middle('y'))] });
    await click();
    expect(seen.splice(0)).to.deep.equal(['old']);
    const release = holdFrames();
    try {
      for (const [id, expected] of [['old', ['old']], ['new', []]] as const) {
        el.communities = group(id);
        await el.updateComplete;
        await click();
        expect(seen.splice(0), id).to.deep.equal(expected);
      }
    } finally {
      release();
    }
    await click();
    expect(seen).to.deep.equal(['new']);
  });

  it('starts no node drag on a canvas that shows the nodes before', async () => {
    const el = await fixture<LyraGraph>(html`<lr-graph renderer="canvas" seed="1" width="400" height="300" style="width:400px"
      .nodes=${[node('old')]}></lr-graph>`);
    const { canvasSurface } = graphWork(el);
    await waitUntil(() => canvasSurface.canvasScene, 'the graph is painted', { timeout: NODE_COUNT_TIMEOUT });
    await twoFrames();
    const press = (type: string): void => {
      const bounds = el.getBoundingClientRect(), place = el.getNodeScreenPosition('new')!;
      el.shadowRoot!.querySelector('canvas')!.dispatchEvent(new PointerEvent(type, {
        clientX: bounds.left + place.x, clientY: bounds.top + place.y, pointerId: 7, isPrimary: true, bubbles: true,
      }));
    };
    const release = holdFrames();
    try {
      el.nodes = [node('new')];
      await el.updateComplete;
      press('pointerdown');
      expect(canvasSurface.canvasDragNode?.id).to.equal(undefined);
      press('pointerup');
    } finally {
      release();
    }
    press('pointerdown');
    expect(canvasSurface.canvasDragNode?.id).to.equal('new');
    press('pointerup');
  });
});
