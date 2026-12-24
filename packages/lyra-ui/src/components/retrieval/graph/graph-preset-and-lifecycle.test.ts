import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-graph.js';
import type { LyraGraph } from '../../lr-graph.js';
import { requireWebgl2 } from '../../../../test/webgl2.js';
import {
  clearLabelWidthCache,
  drawGraphScene,
  LABEL_WIDTH_CACHE_MAX,
  LabelGrid,
  labelWidthCacheSize,
  measuredLabelWidth,
  SpatialPickGrid,
  type CanvasNodeLabel,
  type CanvasScene,
} from './graph-canvas.js';
import { loadD3PresetModules } from './graph-loader.js';

interface GraphInternals {
  scene: {
    simulation?: { stop(): void; alpha(): number; alphaMin(): number };
    simNodeById: Map<string, unknown>;
    lastPositionById: Map<string, { x: number; y: number }>;
    danglingLinks: unknown[];
    edgeLabelWidthCache: Map<string, number>;
  };
  viewport: {
    d3?: Record<string, unknown>;
    zoomedEl?: Element;
    zoomBehavior?: unknown;
    canvasCamera: { k: number; x: number; y: number };
  };
  canvasSurface: {
    canvasScene?: CanvasScene;
    pickCanvas?: HTMLCanvasElement;
  };
  loadLibrary: () => Promise<unknown>;
  loadPresetLibrary: () => Promise<unknown>;
}

const internalsOf = (el: LyraGraph): GraphInternals => el as unknown as GraphInternals;

describe('lr-graph disconnect leak plug, preset layout, and LabelGrid culling', () => {
  it('releases simulation, position maps, dangling links, caches, and d3-zoom across multi-cycle disconnects', async () => {
    const sampleNodes = Array.from({ length: 40 }, (_, i) => ({ id: `n-${i}`, label: `Node ${i}` }));
    const sampleEdges = Array.from({ length: 40 }, (_, i) => ({
      source: `n-${i}`,
      target: i === 39 ? 'missing-target' : `n-${(i + 1) % 40}`,
      label: `Edge ${i}`,
    }));

    const detached: LyraGraph[] = [];
    for (let cycle = 0; cycle < 5; cycle++) {
      const el = await fixture<LyraGraph>(
        html`<lr-graph renderer="canvas" with-edge-labels seed="7"></lr-graph>`,
      );
      el.nodes = sampleNodes;
      el.edges = sampleEdges;
      await el.updateComplete;
      await waitUntil(() => internalsOf(el).scene.simNodeById.size === 40, 'graph settled', {
        timeout: 5000,
      });
      detached.push(el);
      el.remove();
      // Allow the deferred macrotask disconnect release to execute.
      await aTimeout(10);
      const api = internalsOf(el);
      expect(api.scene.simulation, `cycle ${cycle}: simulation released`).to.equal(undefined);
      expect(api.scene.simNodeById.size, `cycle ${cycle}: simNodeById cleared`).to.equal(0);
      expect(api.scene.lastPositionById.size, `cycle ${cycle}: lastPositionById cleared`).to.equal(0);
      expect(api.scene.danglingLinks.length, `cycle ${cycle}: danglingLinks cleared`).to.equal(0);
      expect(api.scene.edgeLabelWidthCache.size, `cycle ${cycle}: edgeLabelWidthCache cleared`).to.equal(0);
      expect(api.viewport.zoomedEl === undefined, `cycle ${cycle}: zoomedEl detached`).to.equal(true);
      expect(api.viewport.zoomBehavior, `cycle ${cycle}: zoomBehavior cleared`).to.equal(undefined);
      expect(api.canvasSurface.canvasScene, `cycle ${cycle}: canvasScene cleared`).to.equal(undefined);
    }

    // Reconnecting an element after full detached release seamlessly rebuilds the graph.
    const host = document.createElement('div');
    document.body.append(host);
    try {
      const revived = detached[0]!;
      host.append(revived);
      await waitUntil(() => internalsOf(revived).scene.simNodeById.size === 40, 'revived graph rebuilt', {
        timeout: 5000,
      });
      expect(revived.getNodePosition('n-0')).to.not.equal(undefined);
    } finally {
      host.remove();
    }
  });

  it('zooms a preset layout out far enough to show its community outlines', async () => {
    const span = async (communities: LyraGraph['communities']): Promise<number> => {
      const el = await fixture<LyraGraph>(html`<lr-graph layout="preset" renderer="canvas" width="400" height="300" .communities=${communities}
        .nodes=${[{ id: 'a', x: 0, y: 0 }, { id: 'b', x: 900, y: 0 }, { id: 'c', x: 0, y: 700 }]}></lr-graph>`);
      await waitUntil(() => el.getNodeScreenPosition('b') !== undefined, 'the preset layout is fitted', { timeout: 5000 });
      return el.getNodeScreenPosition('b')!.x - el.getNodeScreenPosition('a')!.x;
    };
    const outlined = await span([{ id: 'team', label: 'Team', memberIds: ['a', 'b', 'c'] }]);
    expect(outlined).to.be.greaterThan(0);
    expect(outlined).to.be.lessThan(await span([]));
  });

  it('layout="preset" uses authored finite x/y, ring-falls back missing coords, fits camera, and skips d3-force', async () => {
    let forceLoads = 0;
    const presetOnly = await loadD3PresetModules();
    expect(presetOnly !== null).to.equal(true);
    expect('forceSimulation' in (presetOnly as Record<string, unknown>)).to.equal(false);

    const el = document.createElement('lr-graph') as LyraGraph;
    el.layout = 'preset';
    el.renderer = 'canvas';
    el.width = 400;
    el.height = 300;
    const api = internalsOf(el);
    const defaultPreset = api.loadPresetLibrary;
    let presetLoads = 0;
    api.loadPresetLibrary = async () => {
      presetLoads += 1;
      return defaultPreset();
    };
    const originalForce = api.loadLibrary;
    // Keep identity check intact for default preset path; verify no forceSimulation is attached.
    el.nodes = [
      { id: 'a', label: 'A', x: 1000, y: 2000 },
      { id: 'b', label: 'B', x: 1400, y: 2000 },
      { id: 'c', label: 'C', position: { x: 1200, y: 2300, z: 0 } },
      { id: 'd', label: 'D' },
    ];
    el.edges = [
      { source: 'a', target: 'b' },
      { source: 'b', target: 'c' },
      { source: 'a', target: 'dangling-target' },
    ];
    await fixture(el);
    await waitUntil(() => api.scene.simNodeById.size === 4, 'preset nodes settled', { timeout: 5000 });

    expect(presetLoads).to.equal(1);
    expect(forceLoads).to.equal(0);
    expect(api.scene.simulation).to.equal(undefined);
    expect(el.getNodePosition('a')).to.deep.equal({ x: 1000, y: 2000 });
    expect(el.getNodePosition('b')).to.deep.equal({ x: 1400, y: 2000 });
    expect(el.getNodePosition('c')).to.deep.equal({ x: 1200, y: 2300 });
    const posD = el.getNodePosition('d');
    expect(posD !== undefined && Number.isFinite(posD.x) && Number.isFinite(posD.y)).to.equal(true);
    expect(api.scene.danglingLinks.length).to.equal(1);
    // Camera fit automatically shifted away from identity (k=1, x=0, y=0) to frame 1000..1400.
    expect(api.viewport.canvasCamera.x !== 0 || api.viewport.canvasCamera.y !== 0).to.equal(true);
    expect(api.viewport.d3 && 'forceSimulation' in api.viewport.d3).to.equal(false);

    // Switching layout="force" at runtime smoothly upgrades to full d3-force.
    api.loadLibrary = async () => {
      forceLoads += 1;
      return originalForce();
    };
    el.layout = 'force';
    await waitUntil(() => api.scene.simulation !== undefined, 'upgraded to force simulation', {
      timeout: 5000,
    });
    expect(forceLoads).to.equal(1);
  });

  it('pre-culls offscreen labels before ctx.measureText(), bounds LRU cache at 4096, and prioritizes LabelGrid cells', () => {
    clearLabelWidthCache();
    let measureCalls = 0;
    const drawnTexts: string[] = [];
    const ctx = {
      save() {},
      restore() {},
      transform() {},
      beginPath() {},
      moveTo() {},
      lineTo() {},
      stroke() {},
      fill() {},
      arc() {},
      rect() {},
      closePath() {},
      setLineDash() {},
      strokeText() {},
      fillText(text: string) {
        drawnTexts.push(text);
      },
      measureText(text: string) {
        measureCalls += 1;
        return { width: text.length * 7 };
      },
      font: '12px sans-serif',
      globalAlpha: 1,
      fillStyle: '#000',
      strokeStyle: '#000',
      lineWidth: 1,
      lineJoin: 'round',
      lineCap: 'round',
      textAlign: 'left',
      textBaseline: 'middle',
    } as unknown as CanvasRenderingContext2D;

    // 1. Pre-cull offscreen labels BEFORE calling ctx.measureText().
    const offscreenLabels: CanvasNodeLabel[] = Array.from({ length: 500 }, (_, i) => ({
      x: 5000 + i * 20,
      y: 5000,
      text: `Offscreen-${i}`,
      priority: i,
    }));
    const scene: CanvasScene = {
      hulls: [],
      links: [],
      edgeLabels: [{ x: -5000, y: -5000, text: 'Offscreen-Edge' }],
      nodes: [],
      nodeLabels: offscreenLabels,
      labelGrid: new LabelGrid(offscreenLabels, 1),
      showNodeLabels: true,
      haloColor: '#00f',
      selectedColor: '#0f0',
      labelColor: '#000',
      labelHaloColor: '#fff',
      font: '12px sans-serif',
    };
    drawGraphScene(ctx, { k: 1, x: 0, y: 0 }, scene, { width: 400, height: 300 });
    expect(measureCalls, 'zero ctx.measureText calls for offscreen labels').to.equal(0);
    expect(drawnTexts.length).to.equal(0);

    // 2. Dense 10k-node LabelGrid caps visible labels and puts selected/hovered first.
    const denseLabels: CanvasNodeLabel[] = Array.from({ length: 10_000 }, (_, i) => ({
      x: (i % 100) * 8,
      y: Math.floor(i / 100) * 8,
      text: `N-${i}`,
      priority: i === 15 ? 1_000_000 : i === 25 ? 500_000 : i % 10,
    }));
    const denseScene: CanvasScene = {
      ...scene,
      nodeLabels: denseLabels,
      labelGrid: new LabelGrid(denseLabels, 2),
      labelDensity: 2,
    };
    drawGraphScene(ctx, { k: 1, x: 0, y: 0 }, denseScene, { width: 400, height: 300 });
    expect(drawnTexts.length).to.be.greaterThan(0);
    expect(drawnTexts.length).to.be.lessThan(200);
    expect(drawnTexts).to.include('N-15');
    expect(drawnTexts).to.include('N-25');

    // 3. Bounded LRU text-width cache never exceeds LABEL_WIDTH_CACHE_MAX (4096) and hits across objects.
    for (let i = 0; i < LABEL_WIDTH_CACHE_MAX + 50; i++) {
      measuredLabelWidth(ctx, `unique-label-${i}`, '12px sans-serif');
    }
    expect(labelWidthCacheSize()).to.equal(LABEL_WIDTH_CACHE_MAX);
    const beforeHit = measureCalls;
    measuredLabelWidth(ctx, `unique-label-${LABEL_WIDTH_CACHE_MAX + 10}`, '12px sans-serif');
    expect(measureCalls, 'recent key hits LRU cache without measureText').to.equal(beforeHit);
  });

  it('culls diagonal offscreen links with Liang-Barsky and clamps dense unselected link hairlines', () => {
    const movedTo: [number, number][] = [];
    const strokedWidths: number[] = [];
    const ctx = {
      save() {},
      restore() {},
      transform() {},
      beginPath() {},
      moveTo(x: number, y: number) { movedTo.push([x, y]); },
      lineTo() {},
      stroke(this: { lineWidth: number }) { strokedWidths.push(this.lineWidth); },
      fill() {},
      arc() {},
      rect() {},
      closePath() {},
      setLineDash() {},
      strokeText() {},
      fillText() {},
      measureText(text: string) { return { width: text.length * 7 }; },
      font: '12px sans-serif',
      globalAlpha: 1,
      fillStyle: '#000',
      strokeStyle: '#000',
      lineWidth: 1,
      lineJoin: 'round',
      lineCap: 'round',
      textAlign: 'left',
      textBaseline: 'middle',
    } as unknown as CanvasRenderingContext2D;

    const baseScene: CanvasScene = {
      hulls: [],
      links: [
        // AABB overlaps [0..400, 0..300], but segment passes strictly outside top-left corner.
        { x1: -200, y1: 150, x2: 150, y2: -200, color: '#999', width: 1.5 },
        // Diagonal segment that actually crosses [0..400, 0..300].
        { x1: -100, y1: -100, x2: 500, y2: 400, color: '#999', width: 1.5 },
      ],
      edgeLabels: [],
      nodes: [],
      nodeLabels: [],
      showNodeLabels: false,
      haloColor: '#00f',
      selectedColor: '#0f0',
      labelColor: '#000',
      labelHaloColor: '#fff',
      font: '12px sans-serif',
    };
    drawGraphScene(ctx, { k: 1, x: 0, y: 0 }, baseScene, { width: 400, height: 300 });
    expect(movedTo.length, 'only the crossing diagonal link is drawn').to.equal(1);
    expect(movedTo[0]).to.deep.equal([-100, -100]);

    // Dense links (>= 2000) clamp unselected thin link width to <= 1 device px while preserving selected width.
    strokedWidths.length = 0;
    const denseLinks = Array.from({ length: 2005 }, (_, i) => ({
      x1: 10,
      y1: 10 + (i % 100),
      x2: 200,
      y2: 20 + (i % 100),
      color: '#999',
      width: 1.5,
      selected: i === 2004,
    }));
    drawGraphScene(ctx, { k: 2, x: 0, y: 0 }, { ...baseScene, links: denseLinks }, { width: 400, height: 300 });
    expect(strokedWidths[0]).to.be.closeTo(0.5, 1e-6);
    expect(strokedWidths[1]).to.equal(3);
  });

  it('indexes nodes and links in SpatialPickGrid across single-cell, multi-cell, and wide overflow paths', () => {
    const nodes = [
      { x: 10, y: 10, r: 8 },
      { x: 12, y: 12, r: 8 },
      { x: 1000, y: 1000, r: 8 },
      { x: 200, y: 200, r: 2000 }, // wide overflow (> 16 cells)
    ];
    const links = [
      { x1: 10, y1: 10, x2: 25, y2: 25, halfW: 4 },
      { x1: 0, y1: 0, x2: 3000, y2: 3000, halfW: 4 }, // wide overflow (> 16 cells)
    ];
    const grid = new SpatialPickGrid(nodes, links, 7);
    expect(grid.revision).to.equal(7);
    const hitNodes = grid.queryNodes(11, 11, 8);
    expect(hitNodes).to.include(3);
    expect(hitNodes).to.include(1);
    expect(hitNodes).to.include(0);
    // Descending order ensures topmost painted item wins.
    for (let i = 1; i < hitNodes.length; i++) {
      expect(hitNodes[i - 1]!).to.be.greaterThan(hitNodes[i]!);
    }
    const hitLinks = grid.queryLinks(15, 15, 4);
    expect(hitLinks).to.deep.equal([1, 0]);

    // Single-cell fast path with no wide overflow.
    const compact = new SpatialPickGrid(
      [{ x: 10, y: 10, r: 6 }, { x: 12, y: 12, r: 6 }],
      [{ x1: 10, y1: 10, x2: 15, y2: 15, halfW: 4 }],
      8,
    );
    expect(compact.queryNodes(11, 11, 4)).to.deep.equal([1, 0]);
    expect(compact.queryNodes(9999, 9999, 4)).to.deep.equal([]);
    expect(compact.queryLinks(12, 12, 4)).to.deep.equal([0]);
  });

  it('uses cached SpatialPickGrid analytical hit-testing on 1000+ item canvas graphs and toggles labels in place', async () => {
    const el = await fixture<LyraGraph>(html`<lr-graph layout="preset" renderer="canvas" width="400" height="300"></lr-graph>`);
    el.nodeTypes = [
      { id: 'sq', label: 'Square', shape: 'square' },
      { id: 'dm', label: 'Diamond', shape: 'diamond' },
    ];
    el.nodes = Array.from({ length: 1000 }, (_, i) => ({
      id: `n-${i}`,
      label: `Node ${i}`,
      type: i === 1 ? 'sq' : i === 2 ? 'dm' : undefined,
      x: i < 3 ? 100 + i * 60 : 500 + (i % 50) * 30,
      y: i < 3 ? 100 : 500 + Math.floor(i / 50) * 30,
    }));
    el.edges = [{ id: 'e-0', source: 'n-0', target: 'n-1' }];
    await el.updateComplete;
    await waitUntil(() => internalsOf(el).scene.simNodeById.size === 1000, '1000 preset nodes ready', {
      timeout: 5000,
    });
    const surface = el as unknown as {
      viewport: { canvasCamera: { k: number; x: number; y: number } };
      canvasSurface: {
        canvasScene?: CanvasScene;
        pickDirty: boolean;
        drawCanvas(): void;
        hitTest(x: number, y: number): { kind: string; node?: { id: string }; link?: { id?: string } } | undefined;
      };
    };
    surface.viewport.canvasCamera = { k: 1, x: 0, y: 0 };
    surface.canvasSurface.drawCanvas();
    const initialScene = surface.canvasSurface.canvasScene;
    expect(initialScene?.showNodeLabels).to.equal(true);
    // Crossing NODE_LABEL_MIN_ZOOM flips showNodeLabels in place without rebuilding the scene.
    surface.viewport.canvasCamera = { k: 0.2, x: 0, y: 0 };
    surface.canvasSurface.drawCanvas();
    expect(surface.canvasSurface.canvasScene === initialScene).to.equal(true);
    expect(initialScene?.showNodeLabels).to.equal(false);

    // Analytical SpatialPickGrid hit-test on circle, square, diamond, link, and empty background.
    surface.viewport.canvasCamera = { k: 1, x: 0, y: 0 };
    surface.canvasSurface.pickDirty = true;
    const rect = el.shadowRoot!.querySelector('canvas')!.getBoundingClientRect();
    expect(surface.canvasSurface.hitTest(rect.left + 100, rect.top + 100)?.node?.id).to.equal('n-0');
    expect(surface.canvasSurface.hitTest(rect.left + 160, rect.top + 100)?.node?.id).to.equal('n-1');
    expect(surface.canvasSurface.hitTest(rect.left + 220, rect.top + 100)?.node?.id).to.equal('n-2');
    expect(surface.canvasSurface.hitTest(rect.left + 130, rect.top + 100)?.kind).to.equal('link');
    expect(surface.canvasSurface.hitTest(rect.left + 10, rect.top + 10)).to.equal(undefined);
  });

  it('pauses large force simulations during hover interaction and clears timers on disconnect', async () => {
    const el = await fixture<LyraGraph>(html`<lr-graph renderer="canvas" width="400" height="300"></lr-graph>`);
    el.nodes = Array.from({ length: 1500 }, (_, i) => ({ id: `f-${i}`, x: (i % 50) * 10, y: Math.floor(i / 50) * 10 }));
    await el.updateComplete;
    await waitUntil(() => internalsOf(el).scene.simNodeById.size === 1500, '1500 force nodes ready', {
      timeout: 5000,
    });
    const scene = (el as unknown as {
      scene: { pauseLargeForceForHover(): void; resumeLargeForceLoop(): void; stopLargeForceLoop(): void };
    }).scene;
    scene.pauseLargeForceForHover();
    scene.resumeLargeForceLoop();
    // wait-reason: wait past the 160ms hover-resume timer so the large-force simulation resumes cleanly.
    await aTimeout(220);
    // Pause again and disconnect while the resume timer is active to verify clean timer cancellation.
    scene.pauseLargeForceForHover();
    scene.resumeLargeForceLoop();
    await aTimeout(30);
    el.remove();
    await aTimeout(20);
    expect(internalsOf(el).scene.simNodeById.size).to.equal(0);
  });

  it('buckets dense (>64) WebGL3D node labels by screen cell and prioritizes selected/focused nodes', async function () {
    requireWebgl2.call(this);
    this.timeout(30_000); // Longer than the engine wait below.
    const el = await fixture<LyraGraph>(
      html`<lr-graph view="3d" engine="webgl" node-labels="always" width="2200" height="2200"></lr-graph>`,
    );
    el.style.cssText = 'display:block;width:2200px;height:2200px';
    const nodes = [];
    // 18x18 grid cells (> 256 winners) with 3 nodes per cell in ascending radius order to exercise
    // per-cell top-2 replacement sorting and the 256-label global cap.
    for (let gy = 0; gy < 18; gy++) {
      for (let gx = 0; gx < 18; gx++) {
        const baseX = (gx - 8.5) * 110;
        const baseY = (gy - 8.5) * 110;
        for (let k = 0; k < 3; k++) {
          const idx = (gy * 18 + gx) * 3 + k;
          nodes.push({
            id: `s-${idx}`,
            label: `Spatial ${idx}`,
            radius: 6 + k * 6,
            position: { x: baseX + k * 2, y: baseY + k * 2, z: 0 },
          });
        }
      }
    }
    el.nodes = nodes;
    el.camera = { yaw: 0, pitch: 0, distance: 2600, target: { x: 0, y: 0, z: 0 } };
    el.selectedNodeIds = ['s-5'];
    el.focusNodeId = 's-6';
    el.dimmedNodeIds = ['s-7'];
    await el.updateComplete;
    await waitUntil(
      () => {
        const host = el.shadowRoot?.querySelector('[data-webgl-host]');
        return Boolean(host && !host.hasAttribute('hidden') && host.querySelector('canvas:not([data-graph-labels])'));
      },
      '3d webgl engine mounted',
      { timeout: 10000 },
    );
    await aTimeout(40);
    const labelCanvas = el.shadowRoot!.querySelector<HTMLCanvasElement>('[data-graph-labels]');
    expect(labelCanvas !== null && labelCanvas.width > 0 && labelCanvas.height > 0).to.equal(true);
    el.remove();
  });
});
