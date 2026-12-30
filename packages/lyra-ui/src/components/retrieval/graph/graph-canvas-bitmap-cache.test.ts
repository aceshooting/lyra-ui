import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import { holdFrames, nextFrame, twoFrames } from '../../../../test/frames.js';
import { graphWork } from '../../../../test/graph-test-support.js';
import type { LyraGraph } from './graph.class.js';
import '../../lr-graph.js';
import { LabelGrid, ViewportBitmapCache, type CanvasNodeLabel, type CanvasScene } from './graph-canvas.js';

function scene(nodeCount: number, overrides: Partial<CanvasScene> = {}): CanvasScene {
  return {
    hulls: [], links: [], edgeLabels: [], nodeLabels: [],
    nodes: Array.from({ length: nodeCount }, (_, i) => ({
      x: (i % 25) * 8, y: Math.floor(i / 25) * 8, r: 3, shape: 'circle' as const, fill: 'rgb(255, 0, 0)',
    })),
    showNodeLabels: false, haloColor: 'blue', selectedColor: 'red', labelColor: 'black',
    labelHaloColor: 'white', font: '12px sans-serif', ...overrides,
  };
}

const viewport = { width: 200, height: 160 };
const options = { interactive: true, layoutRevision: 1, scaleX: 1, scaleY: 1 };
const camera = { x: 0, y: 0, k: 1 };

function target({ width, height } = viewport): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas.getContext('2d')!;
}

const red = (ctx: CanvasRenderingContext2D, x: number, y: number): boolean => {
  const [r, g, , a] = ctx.getImageData(x, y, 1, 1).data;
  return r! > 200 && g! < 60 && a! > 200;
};

describe('graph viewport bitmap cache', () => {
  it('builds once, pans and zooms from the bitmap, and asks for a crisp repaint after drift', () => {
    const cache = new ViewportBitmapCache();
    const ctx = target();
    const large = scene(500);
    expect(cache.draw(ctx, camera, large, viewport, options)).to.equal('cached-build');
    expect(red(ctx, 80, 80)).to.equal(true);
    expect(cache.needsSettleRepaint()).to.equal(false);

    ctx.clearRect(0, 0, viewport.width, viewport.height);
    expect(cache.draw(ctx, camera, large, viewport, options)).to.equal('cached-blit');
    expect(red(ctx, 80, 80)).to.equal(true);
    expect(cache.needsSettleRepaint()).to.equal(false);

    ctx.clearRect(0, 0, viewport.width, viewport.height);
    expect(cache.draw(ctx, { x: 20, y: 10, k: 1 }, large, viewport, options)).to.equal('cached-blit');
    expect(red(ctx, 100, 90)).to.equal(true);
    expect(cache.needsSettleRepaint()).to.equal(true);

    cache.invalidate();
    expect(cache.needsSettleRepaint(), 'still due').to.equal(true);
    cache.draw(ctx, camera, large, viewport, options);
    cache.draw(ctx, { x: 20, y: 10, k: 1 }, large, viewport, options);
    // Every node lies on the bitmap, so no pan needs another one.
    expect(cache.draw(ctx, { x: 400, y: 0, k: 1 }, large, viewport, options)).to.equal('cached-blit');
    expect(cache.draw(ctx, { x: 400, y: 0, k: 4 }, large, viewport, options)).to.equal('cached-build');
  });

  it('rebuilds when the scene, layout, viewport or scale changes and after invalidation', () => {
    const cache = new ViewportBitmapCache();
    const ctx = target();
    const large = scene(500);
    cache.draw(ctx, camera, large, viewport, options);
    const labelled = scene(500, { edgeLabels: [{ x: 1, y: 1, text: 'edge' }] as unknown as CanvasScene['edgeLabels'] });
    expect(cache.draw(ctx, camera, labelled, viewport, options)).to.equal('cached-build');
    expect(cache.draw(ctx, camera, labelled, viewport, { ...options, layoutRevision: 2 })).to.equal('cached-build');
    expect(cache.draw(ctx, camera, labelled, { width: 180, height: 160 }, { ...options, layoutRevision: 2 })).to.equal('cached-build');
    expect(cache.draw(ctx, camera, large, viewport, { ...options, scaleX: 2, scaleY: 2 })).to.equal('cached-build');
    cache.invalidate();
    expect(cache.needsSettleRepaint()).to.equal(false);
    expect(cache.draw(ctx, camera, large, viewport, { ...options, scaleX: 2, scaleY: 2 })).to.equal('cached-build');
    cache.dispose();
    expect(cache.draw(ctx, camera, large, viewport, options)).to.equal('cached-build');
  });

  it('shows and hides zoom-dependent node labels without rebuilding the bitmap', () => {
    const cache = new ViewportBitmapCache();
    const ctx = target();
    // One wide label right of the nodes, so its pixels cannot be mistaken for a node.
    const large = scene(500, {
      nodes: scene(500).nodes.map(node => ({ ...node, x: node.x / 4 })),
      nodeLabels: [{ x: 100, y: 80, text: '\u2588\u2588\u2588\u2588' }],
      labelColor: 'rgb(255, 0, 0)', labelHaloColor: 'rgb(255, 0, 0)',
      showNodeLabels: true, nodeLabelsFollowZoom: true,
    });
    const paint = (): string => {
      ctx.clearRect(0, 0, viewport.width, viewport.height);
      return cache.draw(ctx, camera, large, viewport, options);
    };
    expect(paint()).to.equal('cached-build');
    expect(red(ctx, 110, 80)).to.equal(true);
    large.showNodeLabels = false;
    expect(paint()).to.equal('cached-blit');
    expect(red(ctx, 110, 80)).to.equal(false);
    expect(red(ctx, 30, 80)).to.equal(true);
    large.showNodeLabels = true;
    expect(paint()).to.equal('cached-blit');
    expect(red(ctx, 110, 80)).to.equal(true);
  });

  it('shows the focus halo above zoom-dependent labels, and the nodes without a second surface', () => {
    const ctx = target();
    const large = scene(500, {
      nodeLabels: [{ x: 100, y: 80, text: 'a' }], showNodeLabels: true, nodeLabelsFollowZoom: true,
      focusHalo: { x: 180, y: 140, r: 10 }, haloColor: 'rgb(255, 0, 0)', nodes: scene(500).nodes.map(node => ({ ...node, x: node.x / 2 })),
    });
    const cache = new ViewportBitmapCache();
    for (const mode of ['cached-build', 'cached-blit']) {
      ctx.clearRect(0, 0, viewport.width, viewport.height);
      expect(cache.draw(ctx, camera, large, viewport, options)).to.equal(mode);
      expect(red(ctx, 190, 140)).to.equal(true);
    }
    let surfaces = 0;
    const createSurface = (width: number, height: number): HTMLCanvasElement | undefined =>
      surfaces++ ? undefined : Object.assign(document.createElement('canvas'), { width, height });
    ctx.clearRect(0, 0, viewport.width, viewport.height);
    expect(new ViewportBitmapCache().draw(ctx, camera, large, viewport, { ...options, createSurface })).to.equal('cached-build');
    expect(red(ctx, 40, 80)).to.equal(true);
    expect(surfaces).to.equal(2);
  });

  it('has every label after the view settles, even without a usable second surface', () => {
    const makeSurface = (width: number, height: number): HTMLCanvasElement =>
      Object.assign(document.createElement('canvas'), { width, height });
    const cases: Record<string, (surface: HTMLCanvasElement) => void> = {
      'no context': surface => { surface.getContext = () => null; },
      'lost while painting': (surface) => {
        const context = surface.getContext('2d')!;
        let lost = false;
        Object.assign(context, { fillText: () => { lost = true; }, isContextLost: () => lost });
      },
    };
    for (const [name, spoil] of Object.entries(cases)) {
      let surfaces = 0;
      const createSurface = (width: number, height: number): HTMLCanvasElement => {
        const surface = makeSurface(width, height);
        if (surfaces++) spoil(surface);
        return surface;
      };
      const ctx = target();
      const cache = new ViewportBitmapCache();
      const large = scene(500, {
        nodes: scene(500).nodes.map(node => ({ ...node, x: node.x / 4 })),
        nodeLabels: [{ x: 100, y: 80, text: '\u2588\u2588\u2588\u2588' }],
        labelColor: 'rgb(255, 0, 0)', labelHaloColor: 'rgb(255, 0, 0)',
        showNodeLabels: true, nodeLabelsFollowZoom: true,
      });
      const paint = (interactive: boolean): string => {
        ctx.clearRect(0, 0, viewport.width, viewport.height);
        return cache.draw(ctx, camera, large, viewport, { ...options, interactive, createSurface });
      };
      for (const mode of ['cached-build', 'cached-blit', 'cached-blit']) {
        expect(paint(true), name).to.equal(mode);
        expect(red(ctx, 30, 80), name).to.equal(true);
        expect(cache.needsSettleRepaint(), name).to.equal(true);
      }
      expect(surfaces, `${name}: one try per gesture`).to.equal(2);
      cache.releaseLabels();
      expect(cache.needsSettleRepaint(), name).to.equal(true);
      cache.invalidate();
      expect(cache.needsSettleRepaint(), name).to.equal(true);
      paint(false);
      expect(red(ctx, 110, 80), name).to.equal(true);
      expect(cache.needsSettleRepaint(), name).to.equal(false);
    }
  });

  it('moves the focus ring during a gesture, also over a bitmap with labels', () => {
    const ctx = target();
    const nodes = scene(500).nodes.map(node => ({ ...node, x: node.x / 2 }));
    const badge = { expandIndicators: [{ x: 60, y: 60, r: 10 }], nodeLabelsFollowZoom: true };
    for (const overrides of [{ showNodeLabels: true }, badge]) {
      const cache = new ViewportBitmapCache();
      const large = scene(500, { nodes, nodeLabels: [{ x: 20, y: 80, text: 'a' }], haloColor: 'rgb(255, 0, 0)', ...overrides });
      for (const [y, mode] of [[140, 'cached-build'], [60, 'cached-blit']] as const) {
        large.keyboardFocusRing = { x: 180, y, r: 10 };
        ctx.clearRect(0, 0, viewport.width, viewport.height);
        expect(cache.draw(ctx, camera, large, viewport, options)).to.equal(mode);
        expect([60, 140].filter(at => red(ctx, 190, at))).to.deep.equal([y]);
      }
    }
  });

  it('frees the labelled surface after a gesture and both on disposal', () => {
    const made: HTMLCanvasElement[] = [];
    const createSurface = (width: number, height: number): HTMLCanvasElement => {
      const surface = Object.assign(document.createElement('canvas'), { width, height });
      made.push(surface);
      return surface;
    };
    const cache = new ViewportBitmapCache();
    const ctx = target();
    const large = scene(500, { nodeLabels: [{ x: 100, y: 80, text: 'a' }], nodeLabelsFollowZoom: true });
    const paint = (): string => cache.draw(ctx, camera, large, viewport, { ...options, createSurface });
    paint();
    expect(made.length).to.equal(1);
    large.showNodeLabels = true;
    expect(paint()).to.equal('cached-blit');
    expect(made.map(surface => surface.width > 0)).to.deep.equal([true, true]);
    cache.releaseLabels();
    expect(made.map(surface => surface.width > 0)).to.deep.equal([true, false]);
    expect(paint()).to.equal('cached-blit');
    cache.dispose();
    expect(made.map(surface => surface.width)).to.deep.equal([0, 0, 0]);
  });

  it('never shows the surface of a lost context', () => {
    const lost = new Set<HTMLCanvasElement>();
    const made: HTMLCanvasElement[] = [];
    let loseNew = false;
    const createSurface = (width: number, height: number): HTMLCanvasElement => {
      const surface = Object.assign(document.createElement('canvas'), { width, height });
      const context = surface.getContext('2d')!;
      const { fill } = context;
      Object.assign(context, {
        isContextLost: () => lost.has(surface),
        fill: (...args: unknown[]) => { if (!lost.has(surface)) Reflect.apply(fill, context, args); },
      });
      if (loseNew) lost.add(surface);
      made.push(surface);
      return surface;
    };
    const ctx = target();
    const cache = new ViewportBitmapCache();
    const large = scene(500);
    const near = { x: 10, y: 0, k: 1 };
    const paint = (view: typeof camera): string => {
      ctx.clearRect(0, 0, viewport.width, viewport.height);
      const mode = cache.draw(ctx, view, large, viewport, { ...options, createSurface });
      expect(red(ctx, 80 + view.x, 80), `${mode} on surface ${made.length}`).to.equal(true);
      return mode;
    };
    expect(paint(camera)).to.equal('cached-build');
    expect(paint(near)).to.equal('cached-blit');
    // Lost with its event: the stretched frame on screen still gets its crisp repaint.
    lost.add(made[0]!);
    made[0]!.dispatchEvent(new Event('contextlost'));
    expect(made[0]!.width).to.equal(0);
    expect(cache.needsSettleRepaint()).to.equal(true);
    // The next surface is lost before anything is painted on it.
    loseNew = true;
    expect(paint(near)).to.equal('direct');
    expect(cache.needsSettleRepaint()).to.equal(false);
    loseNew = false;
    expect(paint(near)).to.equal('cached-build');
    // Lost before the browser has sent the event.
    lost.add(made[2]!);
    expect(paint(near)).to.equal('cached-build');
    expect(made.length).to.equal(4);
    // The late event of a surface that is no longer used changes nothing.
    made[2]!.dispatchEvent(new Event('contextlost'));
    expect(paint(near)).to.equal('cached-blit');
  });

  it('zooms out past the edge of the bitmap while everything drawn lies on it', () => {
    const ctx = target();
    const centred = { x: 60, y: 50, k: 0.4 };
    const far = { x: 78, y: 65, k: 0.22 };
    // Large nodes, so that a pixel inside one is fully covered at every zoom level.
    const inside = scene(500, { nodes: scene(500).nodes.map(node => ({ ...node, r: 20 })) });
    const cache = new ViewportBitmapCache();
    expect(cache.draw(ctx, centred, inside, viewport, options)).to.equal('cached-build');
    ctx.clearRect(0, 0, viewport.width, viewport.height);
    expect(cache.draw(ctx, far, inside, viewport, options)).to.equal('cached-blit');
    expect(red(ctx, Math.round(78 + 96 * 0.22), Math.round(65 + 80 * 0.22))).to.equal(true);
    // Something just outside the first picture has to appear.
    const outlier = { x: 900, y: 80, r: 40, shape: 'circle' as const, fill: 'rgb(255, 0, 0)' };
    const wide = scene(500, { nodes: [...scene(500).nodes, outlier] });
    const wideCache = new ViewportBitmapCache();
    expect(wideCache.draw(ctx, centred, wide, viewport, options)).to.equal('cached-build');
    expect(wideCache.draw(ctx, { ...far, x: -60 }, wide, viewport, options)).to.equal('cached-build');
    expect(red(ctx, Math.round(900 * 0.22 - 60), Math.round(65 + 80 * 0.22))).to.equal(true);
    // A hull may reach anywhere, so the whole view has to lie on the bitmap.
    const hull = scene(500, { hulls: [{ d: 'M0 0L190 0L190 150Z', fill: 'rgb(0, 0, 255)' }] });
    const hullCache = new ViewportBitmapCache();
    hullCache.draw(ctx, centred, hull, viewport, options);
    expect(hullCache.draw(ctx, far, hull, viewport, options)).to.equal('cached-build');
  });

  it('paints again when a pan shows something that reaches beyond the bitmap', () => {
    // The bitmap ends at x = 250 and the pan shows x = 100 to 300. Except for the far node, each item
    // starts inside the bitmap and only its outline, arrow or text crosses that edge.
    const color = 'rgb(255, 0, 0)';
    const node = { x: 240, y: 80, r: 10, shape: 'circle' as const, fill: 'rgb(0, 0, 255)' };
    const withNode = (extra: object): Partial<CanvasScene> => ({ nodes: [...scene(500).nodes, { ...node, ...extra }] });
    const cases: Record<string, [overrides: Partial<CanvasScene>, x: number, y: number]> = {
      'far node': [withNode({ x: 300, r: 40, fill: color }), 280, 80],
      'wide link': [{ links: [{ x1: 240, y1: 40, x2: 240, y2: 120, color, width: 40 }] }, 255, 80],
      'arrowhead': [{ links: [{ x1: 225, y1: 0, x2: 225, y2: 150, color, width: 30, directed: true }] }, 254, 66],
      'selection ring': [{ ...withNode({ selected: true }), selectedColor: color, borderWidths: [1, 20, 3] }, 255, 80],
      'label': [{ nodeLabels: [{ x: 230, y: 80, text: '\u2588'.repeat(8) }], showNodeLabels: true, labelColor: color, labelHaloColor: color }, 254, 80],
    };
    const ctx = target();
    const pan = { x: -100, y: 0, k: 1 };
    for (const [name, [overrides, x, y]] of Object.entries(cases)) {
      const cache = new ViewportBitmapCache();
      const large = scene(500, overrides);
      cache.draw(ctx, camera, large, viewport, options);
      ctx.clearRect(0, 0, viewport.width, viewport.height);
      expect(cache.draw(ctx, pan, large, viewport, options), name).to.equal('cached-build');
      expect(red(ctx, x - 100, y), name).to.equal(true);
    }
    // A node that moves during the gesture moves the limit with it.
    const moving = scene(500);
    const cache = new ViewportBitmapCache();
    cache.draw(ctx, camera, moving, viewport, options);
    expect(cache.draw(ctx, pan, moving, viewport, options)).to.equal('cached-blit');
    Object.assign(moving.nodes[0]!, { x: 240, y: 80, r: 20 });
    const moved = { ...options, layoutRevision: 2 };
    expect(cache.draw(ctx, camera, moving, viewport, moved)).to.equal('cached-build');
    ctx.clearRect(0, 0, viewport.width, viewport.height);
    expect(cache.draw(ctx, pan, moving, viewport, moved)).to.equal('cached-build');
    expect(red(ctx, 155, 80)).to.equal(true);
  });

  it('starts a gesture from the settled frame while that holds everything the view shows', () => {
    const blue = 'rgb(0, 0, 255)';
    const nodeLabels = [{ x: 100, y: 80, text: 'a' }];
    const start = (overrides: Partial<CanvasScene>, next: typeof camera, change?: (cache: ViewportBitmapCache, large: CanvasScene) => void): string => {
      const cache = new ViewportBitmapCache();
      const ctx = target();
      const large = scene(500, overrides);
      expect(cache.draw(ctx, camera, large, viewport, { ...options, interactive: false })).to.equal('direct');
      change?.(cache, large);
      const mode = cache.draw(ctx, next, large, viewport, options);
      // The node at 80, 80 shows where the camera puts it, whichever way the frame was painted.
      if (!change) expect(red(ctx, Math.round(80 * next.k + next.x), Math.round(80 * next.k + next.y))).to.equal(true);
      // Back at the settled camera nothing has to be painted again.
      cache.draw(ctx, camera, large, viewport, options);
      if (mode === 'cached-blit') expect(cache.needsSettleRepaint()).to.equal(false);
      return mode;
    };
    const closer = { x: -20, y: -20, k: 1.2 };
    expect(start({}, closer)).to.equal('cached-blit');
    expect(start({}, { x: -5, y: 0, k: 1 })).to.equal('cached-blit');
    // Something outside the settled frame comes into view: the cut half of the first column, or a node.
    expect(start({}, { x: 10, y: 0, k: 1 })).to.equal('cached-build');
    const far = { x: 230, y: 80, r: 20, shape: 'circle' as const, fill: blue };
    expect(start({ nodes: [...scene(500).nodes, far] }, { x: -40, y: 0, k: 1 })).to.equal('cached-build');
    // Labels that the zoom level hides, and focus cues, must not get into the bitmap.
    expect(start({ nodeLabels, showNodeLabels: true, nodeLabelsFollowZoom: true }, closer)).to.equal('cached-build');
    expect(start({ focusHalo: { x: 30, y: 30, r: 9 } }, closer)).to.equal('cached-build');
    expect(start({ nodeLabels, showNodeLabels: true }, closer)).to.equal('cached-blit');
    // The state has changed since the settled frame.
    expect(start({}, closer, cache => cache.invalidate())).to.equal('cached-build');
    expect(start({}, closer, (_, large) => { large.nodeLabelsFollowZoom = true; })).to.equal('cached-build');
    // Focus cues are painted on top.
    expect(start({}, closer, (_, large) => { large.keyboardFocusRing = { x: 30, y: 30, r: 9 }; })).to.equal('cached-blit');
    expect(start({ nodeLabels }, closer, (_, large) => { large.showNodeLabels = true; })).to.equal('cached-build');
  });

  it('paints again when a pan shows the corner of a slanted wide arrow', () => {
    const size = { width: 400, height: 300 };
    const ctx = target(size);
    const slanted = scene(500, {
      nodes: scene(500).nodes.map(node => ({ ...node, x: node.x + 140 })),
      links: [{ x1: 140, y1: 100, x2: 150, y2: 104, color: 'rgb(255, 0, 0)', width: 80, directed: true }],
    });
    const cache = new ViewportBitmapCache();
    // The bitmap starts at x = -100 and the corner of the arrow lies at -108.49.
    expect(cache.draw(ctx, camera, slanted, size, options)).to.equal('cached-build');
    ctx.clearRect(0, 0, size.width, size.height);
    expect(cache.draw(ctx, { x: 130, y: 0, k: 1 }, slanted, size, options)).to.equal('cached-build');
    expect(red(ctx, 27, 100)).to.equal(true);
  });

  it('keeps node labels in the bitmap when zoom does not control them or expand badges cover them', () => {
    const ctx = target();
    const badge = { expandIndicators: [{ x: 60, y: 60, r: 10 }], nodeLabelsFollowZoom: true };
    for (const overrides of [{}, badge]) {
      const cache = new ViewportBitmapCache();
      const large = scene(500, { nodeLabels: [{ x: 100, y: 80, text: 'a' }], showNodeLabels: true, ...overrides });
      expect(cache.draw(ctx, camera, large, viewport, options)).to.equal('cached-build');
      expect(cache.draw(ctx, camera, large, viewport, options)).to.equal('cached-blit');
      large.showNodeLabels = false;
      expect(cache.draw(ctx, camera, large, viewport, options)).to.equal('cached-build');
    }
  });

  it('drops the overscan margin when it would cost pixel density', () => {
    const cache = new ViewportBitmapCache();
    const ctx = target();
    let size: [number, number] | undefined;
    const createSurface = (width: number, height: number): HTMLCanvasElement => {
      size = [width, height];
      return Object.assign(document.createElement('canvas'), { width: 1, height: 1 });
    };
    // The surface is stubbed small, so only the requested allocation is measured.
    cache.draw(ctx, camera, scene(500), { width: 3_600, height: 3_600 }, { ...options, createSurface });
    expect(size).to.deep.equal([3_600, 3_600]);
    cache.dispose();
  });

  it('paints directly for a small graph, an idle frame, or without a 2D surface', () => {
    const cache = new ViewportBitmapCache();
    const ctx = target();
    expect(cache.draw(ctx, camera, scene(10), viewport, options)).to.equal('direct');
    expect(cache.draw(ctx, camera, scene(500), viewport, { ...options, interactive: false })).to.equal('direct');
    const createSurface = (() => ({ width: 0, height: 0, getContext: () => null })) as unknown as () => HTMLCanvasElement;
    ctx.clearRect(0, 0, viewport.width, viewport.height);
    expect(cache.draw(ctx, camera, scene(500), viewport, { ...options, createSurface })).to.equal('direct');
    expect(red(ctx, 80, 80)).to.equal(true);
    const offscreen = window.OffscreenCanvas;
    Object.defineProperty(window, 'OffscreenCanvas', { configurable: true, writable: true, value: undefined });
    try { expect(new ViewportBitmapCache().draw(ctx, camera, scene(500), viewport, options)).to.equal('direct'); }
    finally { Object.defineProperty(window, 'OffscreenCanvas', { configurable: true, writable: true, value: offscreen }); }
  });
});

describe('graph gesture bitmap', () => {
  /** Counts what a wheel gesture paints into the bitmap of a graph with 500 nodes, four to a label cell. */
  async function gestureGraph(nodeLabels: 'always' | 'zoom'): Promise<{
    el: LyraGraph;
    wheel(deltaY: number): Promise<void>;
    dispatchWheel(deltaY: number): void;
  }> {
    const el = await fixture<LyraGraph>(html`<lr-graph renderer="canvas" layout="preset" width="600" height="400"
      style="width:600px;height:400px"></lr-graph>`);
    el.nodeLabels = nodeLabels;
    el.nodes = Array.from({ length: 500 }, (_, i) => ({ id: `n${i}`, label: `n${i}`, x: (i % 25) * 60, y: Math.floor(i / 25) * 60 }));
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelector('[part="canvas"]') && graphWork(el).viewport.canvasCamera.k > 0);
    const canvas = el.shadowRoot!.querySelector('[part="canvas"]')!;
    const { left, top } = canvas.getBoundingClientRect();
    const dispatchWheel = (deltaY: number): void => {
      canvas.dispatchEvent(new WheelEvent('wheel', { deltaY, clientX: left + 300, clientY: top + 200, bubbles: true, cancelable: true }));
    };
    return { el, dispatchWheel, wheel: async (deltaY) => { dispatchWheel(deltaY); await twoFrames(); } };
  }

  /** Every full paint of the scene fills its 500 nodes. */
  async function countingPaints(
    proto: Pick<CanvasRenderingContext2D, 'fill' | 'fillText'>,
    run: (counts: { nodes: number; labels: number }) => void | Promise<void>,
  ): Promise<void> {
    const { fill, fillText } = proto;
    const counts = { nodes: 0, labels: 0 };
    proto.fill = function (...args: unknown[]) { counts.nodes += 1; return Reflect.apply(fill, this, args); };
    proto.fillText = function (...args: unknown[]) { counts.labels += 1; return Reflect.apply(fillText, this, args); };
    try { await run(counts); } finally { Object.assign(proto, { fill, fillText }); }
  }

  it('starts from the settled frame, and paints always-visible labels again only for a zoom that has settled', async () => {
    const { el, wheel } = await gestureGraph('always');
    await el.focusNode('n262', { zoom: 1 });
    // wait-reason: a camera gesture settles after a rest.
    await aTimeout(400);
    await countingPaints(OffscreenCanvasRenderingContext2D.prototype, async (buffer) => {
      await wheel(1);
      expect(buffer).to.deep.equal({ nodes: 0, labels: 0 });
      await countingPaints(CanvasRenderingContext2D.prototype, async (visible) => {
        await wheel(160);
        expect(graphWork(el).viewport.canvasCamera.k).to.be.within(0.75, 0.85);
        expect(visible).to.deep.equal({ nodes: 0, labels: 0 });
        const before = { ...buffer };
        await wheel(20);
        expect(buffer).to.deep.equal(before);
        await waitUntil(() => visible.nodes > 0, 'paints the settled zoom');
        expect(visible.labels).to.be.greaterThan(0);
      });
      const before = { ...buffer };
      await wheel(1);
      expect(buffer).to.deep.equal(before);
    });
  });

  it('zooms across the label threshold without painting the nodes or labels again', async () => {
    const { el, dispatchWheel } = await gestureGraph('zoom');
    await el.focusNode('n262', { zoom: 0.52 });
    // wait-reason: a camera gesture settles after a rest.
    await aTimeout(400);
    await twoFrames();
    // Run each queued draw in the same task as the wheel burst. A real rest releases the label copy.
    const step = (deltaY: number): void => {
      const release = holdFrames();
      try { dispatchWheel(deltaY); } finally { release(); }
    };
    await countingPaints(OffscreenCanvasRenderingContext2D.prototype, (counts) => {
      step(1);
      const first = { ...counts };
      expect(first.nodes).to.be.greaterThan(0);
      expect(first.labels).to.be.greaterThan(0);
      for (const deltaY of [60, -60, 60, -60]) {
        step(deltaY);
        const { canvasSurface } = graphWork(el);
        expect(canvasSurface.canvasNodeLabelsVisible()).to.equal(deltaY < 0);
        expect(canvasSurface.canvasScene?.showNodeLabels).to.equal(deltaY < 0);
        expect(counts).to.deep.equal(first);
      }
    });
  });

  for (const [action, labels] of [['hover', 'moved'], ['hover', 'missing'], ['press', 'moved']] as const) {
    it(`repaints the settled view with its labels after a ${action} that comes first, when they were ${labels}`, async () => {
      const Native = window.OffscreenCanvas;
      const { el } = await gestureGraph('zoom');
      await el.focusNode('n262', { zoom: 1 });
      // wait-reason: a camera gesture settles after a rest.
      await aTimeout(400);
      // The camera move above has made the main surface, so the next one is for the labels.
      let refused = 0;
      if (labels === 'missing') window.OffscreenCanvas = class extends Native {
        constructor(width: number, height: number) {
          super(width, height);
          refused += 1;
          this.getContext = () => null;
        }
      };
      try {
        const canvas = el.shadowRoot!.querySelector('[part="canvas"]')!;
        const { left, top } = canvas.getBoundingClientRect();
        const mouse = async (target: EventTarget, type: string, x: number): Promise<void> => {
          target.dispatchEvent(new MouseEvent(type, { view: window, clientX: left + x, clientY: top + 20, bubbles: true, cancelable: true }));
          await nextFrame();
        };
        await countingPaints(CanvasRenderingContext2D.prototype, async (visible) => {
          await mouse(canvas, 'mousedown', 50);
          await mouse(window, 'mousemove', 80);
          // The first frame is painted in its place, so it lacks at most the labels. The next one is moved.
          if (labels === 'moved') await mouse(window, 'mousemove', 110);
          await mouse(window, 'mouseup', labels === 'moved' ? 110 : 80);
          expect(refused).to.equal(labels === 'missing' ? 1 : 0);
          // Only a force layout lets a press take hold of a node.
          if (action === 'press') Object.defineProperty(el, 'layout', { configurable: true, get: () => 'force' });
          const { k, x, y } = graphWork(el).viewport.canvasCamera;
          canvas.dispatchEvent(new PointerEvent(action === 'press' ? 'pointerdown' : 'pointermove', {
            pointerId: 1, isPrimary: true, clientX: left + 720 * k + x, clientY: top + 600 * k + y, bubbles: true, composed: true,
          }));
          if (action === 'hover') await waitUntil(() => graphWork(el).actions.canvasHover?.id === 'n262', 'hovers the node');
          await waitUntil(() => visible.labels > 0, 'paints the settled view with its labels');
        });
      } finally { window.OffscreenCanvas = Native; }
    });
  }

  it('frees both bitmaps when the view changes before the gesture has settled', async () => {
    const Native = window.OffscreenCanvas;
    const made: OffscreenCanvas[] = [];
    window.OffscreenCanvas = class extends Native {
      constructor(width: number, height: number) { super(width, height); made.push(this); }
    };
    const held = (): number => made.filter(({ width, height }) => width * height > 0).length;
    try {
      const { el, wheel } = await gestureGraph('zoom');
      await el.focusNode('n262', { zoom: 1 });
      await wheel(20);
      expect(held()).to.equal(2);
      el.view = 'list';
      await el.updateComplete;
      expect(held()).to.equal(0);
    } finally { window.OffscreenCanvas = Native; }
  });
});

describe('graph label grid', () => {
  it('shows the label of a node that is selected after the first paint, and hides it again', async () => {
    const el = await fixture<LyraGraph>(html`<lr-graph renderer="canvas" layout="preset" node-labels="always" width="600"
      height="400" style="width:600px;height:400px"></lr-graph>`);
    // Five equal labels share one cell, which has room for four. The others only make the graph dense.
    el.nodes = Array.from({ length: 70 }, (_, i) => ({ id: `n${i}`, label: `n${i}`, x: i < 5 ? 10 : 2_000, y: 10 + i * 20 }));
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelector('[part="canvas"]') && graphWork(el).viewport.canvasCamera.k > 0);
    await el.focusNode('n2', { zoom: 1 });
    const proto = CanvasRenderingContext2D.prototype;
    const { fillText } = proto;
    let shown: string[] = [];
    proto.fillText = function (...args) { shown.push(args[0]); fillText.apply(this, args); };
    try {
      for (const [selected, label, visible] of [[['n4'], 'n4', true], [['n3'], 'n4', false], [[], 'n3', true]] as const) {
        shown = [];
        el.selectedNodeIds = [...selected];
        await el.updateComplete;
        await waitUntil(() => shown.length > 0, 'paints the selection');
        expect(shown.includes(label), `${label} with [${selected.join()}] selected`).to.equal(visible);
      }
    } finally { proto.fillText = fillText; }
  });

  const spread = (count: number, priority: (i: number) => number): CanvasNodeLabel[] =>
    Array.from({ length: count }, (_, i) => ({ x: (i % 40) * 130, y: Math.floor(i / 40) * 130, text: `n${i}`, priority: priority(i) }));
  const visible = (grid: LabelGrid, box: [number, number, number, number], k: number, density = 1): string[] => {
    const seen: string[] = [];
    expect(grid.forEachVisible(...box, k, density, label => seen.push(label.text))).to.equal(seen.length);
    return seen;
  };

  it('keeps a selected label when a zoomed-out view thins its neighbours', () => {
    const labels = spread(1_600, i => (i === 41 ? 1_000_000 : 1));
    const grid = new LabelGrid(labels);
    const all = visible(grid, [0, 0, 5_200, 5_200], 0.1);
    expect(all).to.include('n41');
    expect(all.length).to.be.lessThan(401);
    expect(all).not.to.include('n42');
  });

  it('walks occupied cells when the view covers far more cells than labels', () => {
    const labels = Array.from({ length: 100 }, (_, i) => ({ x: i * 1_300, y: i * 1_300, text: `n${i}`, priority: i === 1 ? 1_000_000 : 1 }));
    const grid = new LabelGrid(labels);
    const seen = visible(grid, [0, 0, 130_000, 130_000], 0.1);
    expect(seen).to.include.members(['n0', 'n1']);
    expect(seen.length).to.be.lessThan(100);
    expect(visible(grid, [0, 0, 60_000, 60_000], 1).length).to.equal(47);
    const crowded = new LabelGrid([...labels, ...Array.from({ length: 500 }, (_, i) => ({ x: 1, y: 1, text: `c${i}` }))]);
    expect(visible(crowded, [0, 0, 130_000, 130_000], 2, 500).length).to.equal(400);
    expect(visible(grid, [-900, -900, -800, -800], 1)).to.deep.equal([]);
  });

  it('caps selected labels, tolerates an unusable zoom, and has nothing to show without labels', () => {
    expect(visible(new LabelGrid([]), [0, 0, 100, 100], 1)).to.deep.equal([]);
    const selected = new LabelGrid(spread(1_600, () => 1_000_000));
    expect(visible(selected, [0, 0, 5_200, 5_200], 0.1).length).to.equal(256);
    const few = new LabelGrid([{ x: 10, y: 10, text: 'only' }]);
    expect(visible(few, [0, 0, 100, 100], Number.NaN)).to.deep.equal(['only']);
  });
});
