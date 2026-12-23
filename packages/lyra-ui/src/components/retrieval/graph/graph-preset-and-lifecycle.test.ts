import { aTimeout, expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-graph.js';
import type { LyraGraph } from '../../lr-graph.js';
import {
  clearLabelWidthCache,
  drawGraphScene,
  LABEL_WIDTH_CACHE_MAX,
  LabelGrid,
  labelWidthCacheSize,
  measuredLabelWidth,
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
});
