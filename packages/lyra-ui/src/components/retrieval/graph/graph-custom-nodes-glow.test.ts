import { expect, fixture, waitUntil, nextFrame } from '@open-wc/testing';
import { createEngine } from '@aceshooting/lyra-3d/graph';
import type { Engine3dInstance } from '../../../internal/engine-3d-loader.js';
import { GraphSpatialController } from './graph-spatial-controller.js';
import { LyraGraph } from '../../lr-graph.js';
import { admitGraphNodeRenderer, type LyraGraphNodeMesh } from './graph-node-renderer.js';
import { sinkTexts } from '../../../../test/announcements.js';
void LyraGraph;
const mesh = (): LyraGraphNodeMesh => ({ positions: new Float32Array([0,0,0, .5,0,0, 0,.5,0]), normals: new Float32Array([0,0,1]) });
function setup(capabilities = true, admitMeshes?: (rows: readonly (LyraGraphNodeMesh | null)[] | undefined) => void, admission?: typeof admitGraphNodeRenderer) {
  const meshes: (readonly (LyraGraphNodeMesh | null)[] | undefined)[] = [], glows: boolean[] = [], appearances: unknown[] = [];
  let data = 0;
  const engine: Engine3dInstance & { setAppearance(value: unknown): void; setNodeMeshes?: (value: readonly (LyraGraphNodeMesh | null)[] | undefined) => void; setGlow?: (value: boolean) => Promise<void> } = {
    contract: 1, async mount() {}, setData() { data++; }, setAppearance(value) { appearances.push(value); }, setStyle() {}, resize() {}, setCamera() {}, dispose() {},
  };
  if (capabilities) { engine.setNodeMeshes = value => { admitMeshes?.(value); meshes.push(value); }; engine.setGlow = async value => { glows.push(value); }; }
  class Spatial extends GraphSpatialController { constructor(...args: ConstructorParameters<typeof GraphSpatialController>) { super(args[0], { ...args[1], engineServices: { available: () => true, create: async () => engine } }); }
    protected override admitNodeRenderer(...args: Parameters<typeof admitGraphNodeRenderer>): ReturnType<typeof admitGraphNodeRenderer> { return admission ? admission(...args) : super.admitNodeRenderer(...args); }
  }
  const graph = document.createElement('lr-graph') as LyraGraph;
  graph.style.cssText = 'display:block;inline-size:360px;block-size:280px'; graph.width = 360; graph.height = 280; graph.nodes = [{ id: 'a' }, { id: 'b' }];
  (graph as unknown as { loadSpatialController(): Promise<{ GraphSpatialController: typeof GraphSpatialController }> }).loadSpatialController = async () => ({ GraphSpatialController: Spatial });
  return { graph, meshes, glows, appearances, data: () => data };
}
async function mount(value: ReturnType<typeof setup>) { value.graph.engine = 'webgl'; value.graph.view = '3d'; await fixture(value.graph); await waitUntil(() => value.data() > 0); await nextFrame(); }
describe('graph custom node and glow opt-ins', () => {
  for (const option of [
    { property: 'nodeRenderer', part: 'custom-node-notice', key: 'graphCustomNodesUnavailable', english: 'Custom 3D nodes require the WebGL view. Showing standard nodes.' },
    { property: 'glow', part: 'glow-notice', key: 'graphGlowUnavailable', english: 'Glow requires the WebGL view.' },
  ] as const) {
    it(`announces a live unsupported ${option.property} opt-in and keeps the 2D graph usable`, async () => {
      const { graph } = setup();
      let callbacks = 0;
      const enable = () => {
        if (option.property === 'glow') graph.glow = true;
        else graph.nodeRenderer = () => { callbacks++; return mesh(); };
      };
      const disable = () => {
        if (option.property === 'glow') graph.glow = false;
        else graph.nodeRenderer = undefined;
      };
      const notice = () => graph.shadowRoot!.querySelector(`[part="${option.part}"]`);
      try {
        await fixture(graph);
        await waitUntil(() => graph.shadowRoot!.querySelectorAll('[part="node"]').length === 2, 'The standard SVG graph is populated', { timeout: 5000 });
        expect(notice() === null).to.equal(true);
        expect(sinkTexts('assertive')).not.to.include(option.english);
        enable();
        await graph.updateComplete;
        await waitUntil(() => sinkTexts('assertive').includes(option.english));
        expect(notice()?.textContent).to.equal(option.english);
        expect(graph.shadowRoot!.querySelectorAll('[part="node"]').length).to.equal(2);
        expect(callbacks).to.equal(0);
        await expect(graph).to.be.accessible();
        disable();
        await graph.updateComplete;
        expect(notice() === null).to.equal(true);
        const localized = `Unavailable option: ${option.property}`;
        graph.strings = { [option.key]: localized };
        enable();
        await graph.updateComplete;
        await waitUntil(() => sinkTexts('assertive').includes(localized));
        expect(notice()?.textContent).to.equal(localized);
        expect(callbacks).to.equal(0);
      } finally { graph.remove(); }
    });

    it(`shows an initially configured ${option.property} notice without a mount-time announcement`, async () => {
      const { graph } = setup();
      if (option.property === 'glow') graph.glow = true;
      else graph.nodeRenderer = () => mesh();
      try {
        await fixture(graph);
        await waitUntil(() => graph.shadowRoot!.querySelectorAll('[part="node"]').length === 2, 'The standard SVG graph is populated', { timeout: 5000 });
        expect(graph.shadowRoot!.querySelector(`[part="${option.part}"]`)?.textContent).to.equal(option.english);
        expect(sinkTexts('assertive')).not.to.include(option.english);
      } finally { graph.remove(); }
    });
  }
  it('does not request optional capabilities by default', async () => { const value = setup(false); await mount(value); expect(value.graph.nodeRenderer).to.equal(undefined); expect(value.graph.glow).to.equal(false); expect(value.graph.shadowRoot!.querySelector('[part="engine-notice"]') === null).to.equal(true); });
  it('owns meshes and retains them across appearance and selection updates without callbacks', async () => {
    const value = setup(), original = mesh(); let calls = 0;
    value.graph.nodeRenderer = context => { calls++; expect(Object.isFrozen(context)).to.equal(true); expect(context.id).to.equal(context.index === 0 ? 'a' : 'b'); return original; };
    await mount(value); await waitUntil(() => value.meshes.some(rows => rows?.length === 2));
    original.positions[0] = .3; expect(value.meshes.at(-1)![0]!.positions[0]).to.equal(0);
    value.graph.selectedNodeIds = ['a']; await value.graph.updateComplete; await nextFrame(); expect(calls).to.equal(2);
    value.graph.nodeRenderer = undefined; await value.graph.updateComplete; await waitUntil(() => value.meshes.at(-1) === undefined);
  });
  it('re-applies the admitted meshes to the renderer a retry mounts, without re-running the callback', async () => {
    const value = setup(); let calls = 0;
    value.graph.nodeRenderer = () => { calls++; return mesh(); };
    await mount(value); await waitUntil(() => value.meshes.some(rows => rows?.length === 2));
    const admitted = value.meshes.at(-1), applied = value.meshes.length, loads = value.data();
    expect(calls).to.equal(2);
    // Reassigning the current engine preference is the documented retry: the renderer is replaced.
    value.graph.engine = 'webgl'; await value.graph.updateComplete;
    await waitUntil(() => value.data() > loads && value.meshes.length > applied, 'the replacement renderer receives the meshes');
    expect(value.meshes.at(-1)).to.equal(admitted);
    expect(calls).to.equal(2);
  });
  it('rejects a whole callback batch once without fabricating engine fallback', async () => {
    const value = setup(); let errors = 0, fallbacks = 0;
    value.graph.addEventListener('lr-node-render-error', () => { errors++; }); value.graph.addEventListener('lr-engine-fallback', () => { fallbacks++; });
    value.graph.nodeRenderer = () => { throw new Error('private callback text'); };
    await mount(value); await waitUntil(() => errors === 1); expect(fallbacks).to.equal(0); expect(value.graph.shadowRoot!.textContent).not.to.contain('private callback text');
  });
  it('does not invoke callbacks in builtin or list paths', async () => { const value = setup(); let calls = 0; value.graph.nodeRenderer = () => { calls++; return mesh(); }; value.graph.view = 'list'; await fixture(value.graph); await value.graph.updateComplete; expect(calls).to.equal(0); });
  it('forwards glow enable and reset only when requested', async () => { const value = setup(); await mount(value); expect(value.glows).to.deep.equal([]); value.graph.glow = true; await value.graph.updateComplete; await waitUntil(() => value.glows.includes(true)); value.graph.glow = false; await value.graph.updateComplete; await waitUntil(() => value.glows.at(-1) === false); });
  it('stops a stale reentrant callback before invoking later rows', async () => {
    const value = setup(); let calls = 0, errors = 0;
    value.graph.addEventListener('lr-node-render-error', () => { errors++; });
    value.graph.nodeRenderer = () => { calls++; value.graph.nodeRenderer = undefined; return mesh(); };
    await mount(value); await waitUntil(() => calls > 0, 'the renderer code has loaded'); await nextFrame();
    expect(calls).to.equal(1); expect(errors).to.equal(0);
    expect(value.meshes.filter(rows => rows !== undefined).length).to.equal(0);
  });
  it('does not execute customization until a hidden engine surface becomes visible', async () => {
    const value = setup(); let calls = 0;
    value.graph.nodeRenderer = () => { calls++; return mesh(); };
    value.graph.engine = 'webgl'; value.graph.view = '3d'; value.graph.hidden = true;
    await fixture(value.graph); await value.graph.updateComplete; await nextFrame(); expect(calls).to.equal(0);
    value.graph.hidden = false; await value.graph.updateComplete;
    await waitUntil(() => calls === 2);
  });
  it('maps filtered typed identities without exposing record rows', async () => {
    const value = setup(); const contexts: { id: string; index: number; node?: unknown }[] = [];
    value.graph.graphColumns = { ids: ['hidden', 'kept'], source: new Uint32Array(), target: new Uint32Array(), category: new Uint16Array([0, 1]), categories: ['hide', 'keep'] };
    value.graph.hiddenTypes = ['hide'];
    value.graph.nodeRenderer = context => { contexts.push(context); return mesh(); };
    await mount(value); await waitUntil(() => contexts.length === 1);
    expect(contexts.map(context => ({ id: context.id, index: context.index, hasNode: Object.hasOwn(context, 'node') }))).to.deep.equal([{ id: 'kept', index: 0, hasNode: false }]);
    value.graph.nodeRenderer = null; await value.graph.updateComplete; await waitUntil(() => value.meshes.at(-1) === undefined);
  });

  it('reports an older companion customization capability without executing callbacks', async () => {
    const value = setup(false); let calls = 0, fallbacks = 0;
    value.graph.strings = { graphCustomNodesUnavailable: 'Custom geometry unavailable here' };
    value.graph.nodeRenderer = () => { calls++; return mesh(); };
    value.graph.addEventListener('lr-engine-fallback', () => { fallbacks++; });
    await mount(value); await nextFrame();
    expect(calls).to.equal(0); expect(fallbacks).to.equal(0);
    expect(value.graph.shadowRoot!.textContent).to.contain('Custom geometry unavailable here');
  });
  it('uses sanitized customized localization after a rejected callback batch', async () => {
    const value = setup(); value.graph.strings = { graphCustomNodesError: 'Geometry refused' };
    value.graph.nodeRenderer = () => ({ positions: new Float32Array([NaN,0,0, .5,0,0, 0,.5,0]), normals: new Float32Array([0,0,1]) });
    await mount(value); await waitUntil(() => value.graph.shadowRoot!.textContent!.includes('Geometry refused'));
    expect(value.graph.shadowRoot!.querySelector('[role="alert"], [role="status"]') === null).to.equal(true);
  });

  it('reports a real companion expanded primitive refusal as budget and retains the ordinary scene', async () => {
    const real = createEngine();
    const edgeCount = 124_999 + 14;
    const source = new Uint32Array(edgeCount), target = new Uint32Array(edgeCount).fill(1);
    const edgeCurvatures = new Float32Array(edgeCount); edgeCurvatures.fill(0.5, 0, 124_999);
    const value = setup(true, rows => real.setNodeMeshes(rows));
    const errors: string[] = []; let fallbacks = 0;
    value.graph.addEventListener('lr-node-render-error', event => { errors.push(event.detail.reason); });
    value.graph.addEventListener('lr-engine-fallback', () => { fallbacks++; });
    value.graph.nodeRenderer = context => context.index === 0 ? mesh() : null;
    try {
      real.setData({ nodeCount: 2, positions: new Float32Array([-40, 0, 0, 40, 0, 0]), source, target,
        spatialAppearance: { edgeCurvatures } }, 1);
      expect(typeof real.positionOf).to.equal('function');
      if (typeof real.positionOf !== 'function') throw new Error('Graph position capability is required');
      const positionOf = real.positionOf.bind(real);
      const before = positionOf(0);
      await mount(value); await waitUntil(() => errors.length === 1);
      expect(errors).to.deep.equal(['budget']);
      expect(fallbacks).to.equal(0); expect(value.data()).to.equal(1);
      expect(value.graph.view).to.equal('3d'); expect(value.graph.engine).to.equal('webgl');
      expect(value.graph.shadowRoot!.querySelector('[data-webgl-host]')?.hasAttribute('hidden')).to.equal(false);
      expect(positionOf(0)).to.deep.equal(before);
      value.graph.nodeRenderer = undefined; await value.graph.updateComplete; await nextFrame();
      expect(() => real.setNodeMeshes(undefined)).not.to.throw();
      expect(errors.length).to.equal(1); expect(fallbacks).to.equal(0);
    } finally { value.graph.remove(); real.dispose(); }
  });

  it('stops immediately when a callback switches the authored engine to builtin', async () => {
    const value = setup(); let calls = 0, errors = 0, fallbacks = 0;
    value.graph.nodeRenderer = () => { calls++; value.graph.engine = 'builtin'; return mesh(); };
    value.graph.addEventListener('lr-node-render-error', () => { errors++; });
    value.graph.addEventListener('lr-engine-fallback', () => { fallbacks++; });
    await mount(value); await waitUntil(() => calls > 0, 'the renderer code has loaded'); await nextFrame();
    expect(calls).to.equal(1);
    expect(value.meshes.filter(rows => rows !== undefined).length).to.equal(0);
    expect(errors).to.equal(0); expect(fallbacks).to.equal(0);
  });

  it('retires each held candidate before allocating the newest renderer generation', async () => {
    const held = new Promise<void>(() => {});
    const order: string[] = []; let active = 0, maximum = 0, generation = 0, errors = 0;
    const value = setup(true, undefined, async (...args) => {
      const owner = generation; active++; maximum = Math.max(maximum, active); order.push(`start:${owner}`);
      try { return await admitGraphNodeRenderer(args[0], args[1], args[2], args[3], () => held, args[5]); }
      finally { active--; order.push(`retire:${owner}`); }
    });
    value.graph.nodes = Array.from({ length: 129 }, (_, index) => ({ id: String(index) }));
    const renderer = (owner: number) => () => { order.push(`callback:${owner}`); return mesh(); };
    value.graph.nodeRenderer = renderer(0);
    value.graph.addEventListener('lr-node-render-error', () => { errors++; });
    try {
      await mount(value); await waitUntil(() => order.filter(item => item === 'callback:0').length === 128);
      for (generation = 1; generation <= 3; generation++) {
        value.graph.nodeRenderer = renderer(generation); await value.graph.updateComplete;
        const current = generation;
        await waitUntil(() => order.filter(item => item === `callback:${current}`).length === 128);
        expect(order.indexOf(`retire:${current - 1}`)).to.be.lessThan(order.indexOf(`start:${current}`));
      }
      value.graph.nodeRenderer = undefined; await value.graph.updateComplete; await waitUntil(() => active === 0);
      expect(maximum).to.equal(1); expect(errors).to.equal(0);
      expect(value.meshes.filter(rows => rows !== undefined).length).to.equal(0);
    } finally { value.graph.remove(); }
  });

  it('yields during a large custom geometry batch and publishes owned meshes only after completion', async () => {
    const value = setup(), original = mesh();
    let calls = 0, yielded = false, lastObservedYield = false, errors = 0;
    value.graph.nodes = Array.from({ length: 129 }, (_, index) => ({ id: String(index) }));
    value.graph.nodeRenderer = context => {
      calls++;
      if (context.index === 127) queueMicrotask(() => { yielded = true; });
      if (context.index === 128) lastObservedYield = yielded;
      return original;
    };
    value.graph.addEventListener('lr-node-render-error', () => { errors++; });
    await mount(value);
    await waitUntil(() => value.meshes.some(rows => rows?.length === 129));
    expect(calls).to.equal(129); expect(lastObservedYield).to.equal(true); expect(errors).to.equal(0);
    expect(value.meshes.filter(rows => rows !== undefined).length).to.equal(1);
    original.positions[0] = .4;
    expect(value.meshes.at(-1)!.every(row => row?.positions[0] === 0)).to.equal(true);
  });

  for (const interruption of ['disconnect', 'list', 'hidden', 'renderer'] as const) {
    it(`abandons a custom geometry batch interrupted by ${interruption} during its native yield and recovers`, async () => {
      const value = setup(); let calls = 0, errors = 0;
      value.graph.nodes = Array.from({ length: 129 }, (_, index) => ({ id: String(index) }));
      value.graph.nodeRenderer = context => {
        calls++;
        if (context.index === 127) queueMicrotask(() => {
          if (interruption === 'disconnect') value.graph.remove();
          else if (interruption === 'list') value.graph.view = 'list';
          else if (interruption === 'hidden') value.graph.hidden = true;
          else value.graph.nodeRenderer = undefined;
        });
        return mesh();
      };
      value.graph.addEventListener('lr-node-render-error', () => { errors++; });
      await mount(value); await waitUntil(() => calls > 0, 'the renderer code has loaded'); await value.graph.updateComplete;
      expect(calls).to.equal(128);
      expect(value.meshes.filter(rows => rows !== undefined).length).to.equal(0);
      if (interruption === 'hidden') {
        let hiddenObserved = false;
        const observer = new IntersectionObserver(entries => { hiddenObserved = entries.some(entry => !entry.isIntersecting); });
        observer.observe(value.graph);
        try { await waitUntil(() => hiddenObserved, 'the hidden phase reaches native intersection observers before restoration'); }
        finally { observer.disconnect(); }
      }
      value.graph.nodes = [{ id: 'fresh-a' }, { id: 'fresh-b' }];
      value.graph.nodeRenderer = () => mesh();
      value.graph.view = '3d'; value.graph.hidden = false;
      if (!value.graph.isConnected) await fixture(value.graph);
      await value.graph.updateComplete;
      await waitUntil(() => value.meshes.some(rows => rows?.length === 2));
      expect(value.meshes.filter(rows => rows !== undefined).map(rows => rows!.length)).to.deep.equal([2]);
      expect(calls).to.equal(128); expect(errors).to.equal(0);
    });
  }

  it('retires a completed mesh batch when the last renderer callback schedules a newer option', async () => {
    const value = setup();
    let calls = 0, errors = 0;
    value.graph.addEventListener('lr-node-render-error', () => { errors++; });
    value.graph.nodeRenderer = context => {
      calls++;
      if (context.index === 1) queueMicrotask(() => { value.graph.nodeRenderer = undefined; });
      return mesh();
    };
    await mount(value); await waitUntil(() => calls > 0, 'the renderer code has loaded'); await nextFrame();
    expect(calls).to.equal(2);
    expect(value.meshes.filter(rows => rows !== undefined).length).to.equal(0);
    expect(errors).to.equal(0);
    value.graph.nodeRenderer = () => mesh();
    await value.graph.updateComplete;
    await waitUntil(() => value.meshes.some(rows => rows?.length === 2));
    expect(value.meshes.filter(rows => rows !== undefined).length).to.equal(1);
    expect(errors).to.equal(0);
  });

  for (const refusal of ['none', 'throw', 'descriptor'] as const) {
    it(`keeps a replacement renderer authoritative when a companion mesh commit retires with ${refusal}`, async () => {
      let armed = true, retired = 0, errors = 0, fallbacks = 0;
      const value = setup(true, rows => {
        if (!rows || !armed) return;
        armed = false;
        const retire = () => { retired++; value.graph.nodeRenderer = undefined; };
        if (refusal === 'descriptor') {
          throw new Proxy({}, { getOwnPropertyDescriptor(_target, key) {
            if (key === 'reason') retire();
            return undefined;
          } });
        }
        retire();
        if (refusal === 'throw') throw new Error('private companion failure');
      });
      value.graph.addEventListener('lr-node-render-error', () => { errors++; });
      value.graph.addEventListener('lr-engine-fallback', () => { fallbacks++; });
      value.graph.nodeRenderer = () => mesh();
      await mount(value);
      await waitUntil(() => retired === 1);
      await value.graph.updateComplete; await nextFrame();
      expect(errors).to.equal(0); expect(fallbacks).to.equal(0);
      expect(value.meshes.at(-1) === undefined, 'retired custom geometry is removed from the companion').to.equal(true);
      expect(value.graph.shadowRoot!.querySelector('[part="custom-node-notice"]') === null).to.equal(true);
      const before = value.meshes.filter(rows => rows !== undefined).length;
      value.graph.nodeRenderer = () => mesh();
      await value.graph.updateComplete;
      await waitUntil(() => value.meshes.filter(rows => rows !== undefined).length === before + 1);
      expect(value.meshes.at(-1)?.length).to.equal(2);
      expect(errors).to.equal(0); expect(fallbacks).to.equal(0);
      expect(value.data()).to.equal(1);
    });
  }

  it('does not announce a failed renderer after companion cleanup installs a replacement', async () => {
    let replaced = 0, errors = 0, fallbacks = 0;
    const value = setup(true, rows => {
      if (rows !== undefined || replaced !== 0) return;
      replaced++;
      value.graph.nodeRenderer = () => mesh();
    });
    value.graph.addEventListener('lr-node-render-error', () => { errors++; });
    value.graph.addEventListener('lr-engine-fallback', () => { fallbacks++; });
    value.graph.nodeRenderer = () => { throw new Error('private failed renderer'); };
    await mount(value);
    await waitUntil(() => value.meshes.some(rows => rows?.length === 2));
    expect(replaced).to.equal(1);
    expect(errors).to.equal(0); expect(fallbacks).to.equal(0);
    expect(value.graph.shadowRoot!.querySelector('[part="custom-node-notice"]') === null).to.equal(true);
    expect(value.meshes.filter(rows => rows !== undefined).length).to.equal(1);
    expect(value.data()).to.equal(1);
  });

  it('retains the ordinary scene and reports a sanitized error when companion cleanup also refuses', async () => {
    let cleanups = 0, errors = 0, fallbacks = 0;
    const details: unknown[] = [];
    const value = setup(true, rows => {
      if (rows !== undefined) return;
      cleanups++;
      throw new Error('private cleanup failure');
    });
    value.graph.strings = { graphCustomNodesError: 'Custom geometry refused' };
    value.graph.addEventListener('lr-node-render-error', event => {
      errors++;
      details.push(event.detail);
    });
    value.graph.addEventListener('lr-engine-fallback', () => { fallbacks++; });
    value.graph.nodeRenderer = () => { throw new Error('private renderer failure'); };
    await mount(value);
    await waitUntil(() => errors === 1);
    expect(cleanups).to.equal(1); expect(fallbacks).to.equal(0);
    expect(details).to.deep.equal([{ reason: 'callback', nodeId: 'a' }]);
    expect(value.data()).to.equal(1);
    expect(value.graph.shadowRoot!.textContent).to.contain('Custom geometry refused');
    expect(value.graph.shadowRoot!.textContent).not.to.contain('private');
    expect(value.graph.shadowRoot!.querySelector('[data-webgl-host]')?.hasAttribute('hidden')).to.equal(false);
    value.graph.nodeRenderer = () => mesh();
    await value.graph.updateComplete;
    await waitUntil(() => value.meshes.some(rows => rows?.length === 2));
    expect(value.graph.shadowRoot!.querySelector('[part="custom-node-notice"]') === null).to.equal(true);
    expect(errors).to.equal(1); expect(fallbacks).to.equal(0);
  });

});

it('lays a 2D notice out inside the fixed-height host as quiet small text', async () => {
  const { graph } = setup();
  graph.glow = true;
  try {
    await fixture(graph);
    await waitUntil(() => graph.shadowRoot!.querySelectorAll('[part="node"]').length === 2, 'The standard SVG graph is populated', { timeout: 5000 });
    const notice = graph.shadowRoot!.querySelector<HTMLElement>('[part="glow-notice"]')!;
    const host = graph.getBoundingClientRect();
    expect(notice.getBoundingClientRect().bottom).to.be.at.most(host.bottom + 0.5);
    expect(graph.shadowRoot!.querySelector('svg')!.getBoundingClientRect().bottom).to.be.at.most(notice.getBoundingClientRect().top + 0.5);
    const probe = document.createElement('span');
    probe.style.cssText = 'color: var(--lr-color-text-quiet); font-size: var(--lr-font-size-sm)';
    graph.shadowRoot!.append(probe);
    expect(getComputedStyle(notice).color).to.equal(getComputedStyle(probe).color);
    expect(getComputedStyle(notice).fontSize).to.equal(getComputedStyle(probe).fontSize);
    probe.remove();
  } finally { graph.remove(); }
});
