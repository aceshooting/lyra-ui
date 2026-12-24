import { expect } from '@open-wc/testing';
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

function target(): CanvasRenderingContext2D {
  const canvas = document.createElement('canvas');
  canvas.width = viewport.width;
  canvas.height = viewport.height;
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

    expect(cache.draw(ctx, { x: 400, y: 0, k: 1 }, large, viewport, options)).to.equal('cached-build');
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

describe('graph label grid', () => {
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
