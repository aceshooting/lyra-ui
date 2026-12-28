import { expect, fixtureCleanup, waitUntil } from '@open-wc/testing';
import { sceneArc, scenePath } from '../../../../test/map-scene-admission-fixtures.js';
import { renderEnvironment, renderTurns } from '../../../../test/map-scene-render-component-fixtures.js';
import type { RenderPeer } from '../../../../test/map-scene-render-component-fixtures.js';
import type { LyraMapCustomLayer } from '../../../internal/map-custom-layer-types.js';
import type { LyraMap } from '../../lr-map.js';

interface StateDetail { readonly revision: number; readonly state: string; readonly code?: string }
interface FakeSceneLayer {
  readonly map: unknown;
  readonly layer: LyraMapCustomLayer;
  readonly host: { readonly signal: AbortSignal; onState?(state: string, code?: string): void };
  readonly calls: string[];
  disposed: boolean;
}
interface LineData { readonly features: readonly { readonly properties: { readonly id: string } }[] }

function states(element: LyraMap): StateDetail[] {
  const values: StateDetail[] = [];
  element.addEventListener('lr-map-scene-state', event => { if (event instanceof CustomEvent) values.push(event.detail as StateDetail); });
  return values;
}
async function settled(values: StateDetail[], state: string, code?: string): Promise<void> {
  await waitUntil(() => values.at(-1)?.state === state && values.at(-1)?.code === code,
    `scene status ${state}${code ? `/${code}` : ''}`, { timeout: 2000 });
}
function fakeRuntime() {
  const layers: FakeSceneLayer[] = [];
  const module = {
    createSceneLayer(map: unknown, layer: LyraMapCustomLayer, host: FakeSceneLayer['host']) {
      const record: FakeSceneLayer = { map, layer, host, calls: [], disposed: false };
      layers.push(record);
      queueMicrotask(() => host.onState?.('loading'));
      return {
        invalidateStyle() { record.calls.push('style'); }, styleReady() { record.calls.push('ready'); },
        requestFrame() { record.calls.push('frame'); }, setVisible(value: boolean) { record.calls.push(`visible:${value}`); },
        pick: async () => null, dispose() { record.disposed = true; },
      };
    },
  };
  return { layers, module, live: () => layers.filter(layer => !layer.disposed) };
}
/** The scripted source ignores updates; record them so assertions read the latest draped data. */
function recordSourceData(peer: RenderPeer): void {
  const set = peer.sources.set.bind(peer.sources);
  peer.sources.set = (key, value) => {
    Object.defineProperty(value, 'setData', { configurable: true, value: (data: unknown) => { value.spec['data'] = data; } });
    return set(key, value);
  };
}
function flatIds(peer: RenderPeer): string[] {
  const id = [...peer.sources.keys()].find(key => key.startsWith('lr-scene-lines-'));
  return id ? (peer.sources.get(id)!.spec['data'] as LineData).features.map(feature => feature.properties.id) : [];
}

describe('lr-map elevated scene paths and arcs', () => {
  let env: Awaited<ReturnType<typeof renderEnvironment>>;
  beforeEach(async () => { env = await renderEnvironment(); });
  afterEach(async () => { await env.close(); fixtureCleanup(); });

  it('draws elevated arcs through the custom 3D layer bridge and reports ready', async () => {
    const runtime = fakeRuntime(); env.setLayerImporter(async () => runtime.module);
    let reported: StateDetail[] = [];
    const { element, peer } = await env.mount(element => {
      reported = states(element);
      element.scene = { objects: [sceneArc('raised'), { ...scenePath('ground'), width: 3 }] };
    }, recordSourceData);
    await waitUntil(() => runtime.live().length === 1, 'elevated layer created', { timeout: 2000 });
    const [layer] = runtime.live();
    expect(layer!.map === peer).to.equal(true);
    expect(layer!.layer.id).to.equal('lr-scene-elevated-lines');
    await waitUntil(() => flatIds(peer).join() === 'ground', 'grounded lines stay draped', { timeout: 2000 });
    expect(reported.at(-1)?.state).to.equal('loading');
    layer!.host.onState?.('ready');
    await settled(reported, 'ready');
    expect(element.shadowRoot!.querySelector('[part="scene-status"]') === null).to.equal(true);
  });

  it('keeps the ground-track fallback and partial altitude status without the bridge', async () => {
    let reported: StateDetail[] = [];
    const { peer } = await env.mount(element => { reported = states(element); element.scene = { objects: [sceneArc('raised')] }; });
    await settled(reported, 'partial', 'altitude');
    await waitUntil(() => flatIds(peer).join() === 'raised', 'ground-track fallback', { timeout: 2000 });
  });

  it('displays the localized partial status and restores all tracks after an elevated resource limit', async () => {
    const runtime = fakeRuntime(); env.setLayerImporter(async () => runtime.module);
    let reported: StateDetail[] = [];
    const { element, peer } = await env.mount(element => {
      reported = states(element);
      element.strings = { mapScenePartial: 'Ground tracks only' };
      element.scene = { objects: [sceneArc('first'), sceneArc('second'), scenePath('ground')] };
    }, recordSourceData);
    await waitUntil(() => runtime.live().length === 1, 'elevated layer created');
    runtime.live()[0]!.host.onState?.('unavailable', 'resource');
    await settled(reported, 'partial', 'altitude');
    await element.updateComplete;
    expect(element.shadowRoot!.querySelector('[part="scene-status"]')?.textContent?.trim()).to.equal('Ground tracks only');
    expect(flatIds(peer)).to.deep.equal(['first', 'second', 'ground']);
  });

  it('falls back to ground tracks when the elevated renderer fails, and keeps context loss distinct', async () => {
    const runtime = fakeRuntime(); env.setLayerImporter(async () => runtime.module);
    let reported: StateDetail[] = [];
    const { element, peer } = await env.mount(element => { reported = states(element); element.scene = { objects: [sceneArc('raised')] }; }, recordSourceData);
    await waitUntil(() => runtime.live().length === 1, 'elevated layer created', { timeout: 2000 });
    runtime.live()[0]!.host.onState?.('ready'); await settled(reported, 'ready');
    runtime.live()[0]!.host.onState?.('unavailable', 'context-lost'); await settled(reported, 'unavailable', 'context-lost');
    runtime.live()[0]!.host.onState?.('ready'); await settled(reported, 'ready');
    runtime.live()[0]!.host.onState?.('unavailable', 'render');
    await settled(reported, 'partial', 'altitude');
    expect(runtime.live().length).to.equal(0);
    await waitUntil(() => flatIds(peer).join() === 'raised', 'ground-track fallback', { timeout: 2000 });
    // A newer accepted scene retries the renderer.
    element.scene = { objects: [sceneArc('again')] };
    await waitUntil(() => runtime.live().length === 1, 'renderer retried', { timeout: 2000 });
  });

  it('forwards style replacement, replaces the layer for a new scene and disposes it on disconnect', async () => {
    const runtime = fakeRuntime(); env.setLayerImporter(async () => runtime.module);
    const { element } = await env.mount(element => { element.scene = { objects: [sceneArc('raised')] }; });
    await waitUntil(() => runtime.live().length === 1, 'elevated layer created', { timeout: 2000 });
    const first = runtime.live()[0]!, before = first.calls.length;
    element.mapStyle = { version: 8, sources: {}, layers: [] };
    await element.whenStyleReady(); await element.updateComplete;
    await waitUntil(() => first.calls.slice(before).includes('ready'), 'style replay forwarded', { timeout: 2000 });
    expect(first.calls.slice(before).filter(call => call === 'style' || call === 'ready')).to.deep.equal(['style', 'ready']);
    element.scene = { objects: [sceneArc('other')] };
    await waitUntil(() => first.disposed && runtime.live().length === 1, 'replacement layer', { timeout: 2000 });
    const second = runtime.live()[0]!;
    expect(second.host.signal.aborted).to.equal(false);
    element.scene = { objects: [{ ...scenePath('flat') }] };
    await waitUntil(() => second.disposed, 'flat-only scene retires the elevated layer', { timeout: 2000 });
    element.scene = { objects: [sceneArc('raised')] };
    await waitUntil(() => runtime.live().length === 1, 'elevated layer again', { timeout: 2000 });
    const third = runtime.live()[0]!;
    element.remove(); await Promise.resolve();
    expect(third.disposed).to.equal(true); expect(third.host.signal.aborted).to.equal(true);
  });

  it('treats a module without a valid handle as unavailable', async () => {
    env.setLayerImporter(async () => ({ createSceneLayer: () => ({}) }));
    let reported: StateDetail[] = [];
    await env.mount(element => { reported = states(element); element.scene = { objects: [sceneArc('raised')] }; });
    await settled(reported, 'partial', 'altitude');
  });

  it('leaves flat lines on the draped layer and never loads the bridge for them', async () => {
    let imports = 0; env.setLayerImporter(async () => { imports++; return {}; });
    let reported: StateDetail[] = [];
    await env.mount(element => { reported = states(element); element.scene = { objects: [scenePath('flat')] }; });
    await settled(reported, 'ready');
    expect(imports).to.equal(0);
  });
  for (const failure of ['missing capability', 'throwing capability', 'throwing cleanup'] as const) {
    it(`releases an elevated handle with ${failure} before falling back to ground tracks`, async () => {
      const runtime = fakeRuntime();
      let disposals = 0;
      env.setLayerImporter(async () => ({ createSceneLayer(...args: Parameters<typeof runtime.module.createSceneLayer>) {
        const handle = runtime.module.createSceneLayer(...args);
        if (failure === 'missing capability') Reflect.deleteProperty(handle, 'styleReady');
        else Object.defineProperty(handle, 'styleReady', { get() { throw new Error('Capability unavailable'); } });
        const dispose = handle.dispose;
        handle.dispose = () => {
          disposals++; dispose();
          if (failure === 'throwing cleanup') throw new Error('Cleanup refused');
        };
        return handle;
      } }));
      let reported: StateDetail[] = [];
      const { element, peer } = await env.mount(element => {
        reported = states(element); element.scene = { objects: [sceneArc('raised')] };
      }, recordSourceData);
      await settled(reported, 'partial', 'altitude');
      expect(disposals).to.equal(1);
      expect(runtime.layers[0]!.host.signal.aborted).to.equal(true);
      expect(runtime.live().length).to.equal(0);
      expect(flatIds(peer)).to.deep.equal(['raised']);
      expect(peer.removed).to.equal(false);
      element.remove(); expect(disposals).to.equal(1);
    });
  }

  for (const failedRenderer of ['ground', 'elevated'] as const) {
    it(`reports a ${failedRenderer} renderer failure in a mixed line scene and recovers`, async () => {
      const runtime = fakeRuntime(); env.setLayerImporter(async () => runtime.module);
      let reported: StateDetail[] = [];
      const { element, peer } = await env.mount(element => {
        reported = states(element); element.scene = { objects: [sceneArc('raised'), scenePath('ground')] };
      }, peer => {
        recordSourceData(peer);
        if (failedRenderer === 'ground') peer.prepareFeatures = (features?: { sources?: Record<string, unknown> }) =>
          Object.keys(features?.sources ?? {}).some(id => id.startsWith('lr-scene-lines'))
            ? Promise.reject(new Error('Preparation failed')) : Promise.resolve();
      });
      await waitUntil(() => runtime.live().length === 1, 'elevated renderer installed');
      const layer = runtime.live()[0]!;
      layer.host.onState?.('ready');
      if (failedRenderer === 'elevated') {
        await settled(reported, 'ready');
        layer.host.onState?.('unavailable', 'context-lost');
      }
      await settled(reported, 'unavailable', failedRenderer === 'ground' ? 'engine' : 'context-lost');
      if (failedRenderer === 'ground') {
        peer.prepareFeatures = () => Promise.resolve();
        element.scene = { objects: [sceneArc('raised-again'), scenePath('ground-again')] };
        await waitUntil(() => layer.disposed && runtime.live().length === 1, 'new intent replaces failed scene');
        runtime.live()[0]!.host.onState?.('ready');
      } else layer.host.onState?.('ready');
      await settled(reported, 'ready');
      expect(peer.removed).to.equal(false);
      expect(flatIds(peer)).to.deep.equal([failedRenderer === 'ground' ? 'ground-again' : 'ground']);
    });
  }

  it('ignores callbacks from a replaced elevated renderer after the replacement is ready', async () => {
    const runtime = fakeRuntime(); env.setLayerImporter(async () => runtime.module);
    let reported: StateDetail[] = [];
    const { element, peer } = await env.mount(element => {
      reported = states(element); element.scene = { objects: [sceneArc('old')] };
    });
    await waitUntil(() => runtime.live().length === 1, 'first renderer installed');
    const old = runtime.live()[0]!;
    element.scene = { objects: [sceneArc('new'), scenePath('ground')] };
    await waitUntil(() => old.disposed && runtime.live().length === 1, 'replacement renderer installed');
    const current = runtime.live()[0]!;
    current.host.onState?.('ready'); await settled(reported, 'ready');
    const count = reported.length;
    old.host.onState?.('loading'); old.host.onState?.('unavailable', 'context-lost'); old.host.onState?.('unavailable', 'render');
    await renderTurns(); await element.updateComplete;
    expect(reported.length).to.equal(count);
    expect(current.disposed || current.host.signal.aborted || peer.removed).to.equal(false);
    expect(flatIds(peer)).to.deep.equal(['ground']);
  });

  it('disposes a valid handle returned after its factory has already reported failure', async () => {
    const runtime = fakeRuntime();
    env.setLayerImporter(async () => ({ createSceneLayer(...args: Parameters<typeof runtime.module.createSceneLayer>) {
      const handle = runtime.module.createSceneLayer(...args);
      args[2].onState?.('unavailable', 'render');
      return handle;
    } }));
    let reported: StateDetail[] = [];
    const { peer } = await env.mount(element => {
      reported = states(element); element.scene = { objects: [sceneArc('raised')] };
    }, recordSourceData);
    await settled(reported, 'partial', 'altitude');
    expect(runtime.layers.length).to.equal(1);
    expect(runtime.live().length).to.equal(0);
    expect(runtime.layers[0]!.host.signal.aborted).to.equal(true);
    expect(flatIds(peer)).to.deep.equal(['raised']);
  });

  it('keeps flat lines and teardown usable when elevated lifecycle methods throw', async () => {
    const runtime = fakeRuntime();
    let invalidations = 0, ready = 0, disposals = 0;
    env.setLayerImporter(async () => ({ createSceneLayer(...args: Parameters<typeof runtime.module.createSceneLayer>) {
      const handle = runtime.module.createSceneLayer(...args), dispose = handle.dispose;
      return { ...handle,
        invalidateStyle() { invalidations++; throw new Error('Style invalidation refused'); },
        styleReady() { ready++; throw new Error('Style replay refused'); },
        dispose() { disposals++; dispose(); throw new Error('Cleanup refused'); },
      };
    } }));
    let reported: StateDetail[] = [];
    const { element, peer } = await env.mount(element => {
      reported = states(element); element.scene = { objects: [sceneArc('raised'), scenePath('ground')] };
    }, recordSourceData);
    await waitUntil(() => runtime.live().length === 1, 'elevated renderer installed');
    runtime.live()[0]!.host.onState?.('ready'); await settled(reported, 'ready');
    element.mapStyle = { version: 8, sources: {}, layers: [] };
    await element.updateComplete; await element.whenStyleReady();
    await waitUntil(() => ready > 0, 'style replay attempted');
    expect(invalidations).to.equal(1);
    await waitUntil(() => flatIds(peer).join() === 'ground', 'ground lines restored');
    element.scene = { objects: [scenePath('remaining')] };
    await settled(reported, 'ready');
    await waitUntil(() => flatIds(peer).join() === 'remaining', 'flat-only intent installed');
    expect(disposals).to.equal(1);
    expect(peer.removed).to.equal(false);
    element.remove(); await Promise.resolve(); expect(peer.removed).to.equal(true); expect(disposals).to.equal(1);
  });

  for (const failure of ['throw', 'null handle'] as const) {
    it(`recovers from a ${failure} during elevated renderer creation after explicit new intent`, async () => {
      const runtime = fakeRuntime();
      let rejected = true, attempts = 0;
      env.setLayerImporter(async () => ({ createSceneLayer(...args: Parameters<typeof runtime.module.createSceneLayer>) {
        attempts++;
        if (rejected) {
          if (failure === 'throw') throw new Error('Renderer creation failed');
          return null;
        }
        return runtime.module.createSceneLayer(...args);
      } }));
      let reported: StateDetail[] = [];
      const { element, peer } = await env.mount(element => {
        reported = states(element); element.scene = { objects: [sceneArc('raised')] };
      }, recordSourceData);
      await settled(reported, 'partial', 'altitude');
      expect(attempts).to.equal(1); expect(runtime.layers.length).to.equal(0);
      expect(flatIds(peer)).to.deep.equal(['raised']);
      expect(peer.removed).to.equal(false);
      rejected = false;
      element.scene = { objects: [sceneArc('replacement')] };
      await waitUntil(() => runtime.live().length === 1, 'replacement renderer installed');
      runtime.live()[0]!.host.onState?.('ready');
      await settled(reported, 'ready');
      expect(attempts).to.equal(2); expect(flatIds(peer)).to.deep.equal([]);
      expect(peer.removed).to.equal(false);
    });
  }

});

describe('lr-map elevated scene line state recovery', () => {
  let env: Awaited<ReturnType<typeof renderEnvironment>>;
  beforeEach(async () => { env = await renderEnvironment(); });
  afterEach(async () => { await env.close(); fixtureCleanup(); });

  it('settles a failed line revision instead of waiting for an elevated runtime it no longer needs', async () => {
    env.setLayerImporter(() => new Promise(() => {}));
    let reported: StateDetail[] = [];
    const { element } = await env.mount(element => { reported = states(element); element.scene = { objects: [sceneArc('raised')] }; });
    await settled(reported, 'loading');
    element.scene = { objects: [{ ...sceneArc('raised'), color: 'var(--scene-missing-color)' }] };
    await settled(reported, 'unavailable', 'engine');
  });

  it('stays loading, never undrawn, while a synchronously failed elevated layer falls back', async () => {
    env.setLayerImporter(async () => ({ createSceneLayer: () => { throw new Error('No custom layers'); } }));
    let reported: StateDetail[] = [];
    await env.mount(element => { reported = states(element); element.scene = { objects: [sceneArc('raised')] }; });
    await settled(reported, 'partial', 'altitude');
    expect(reported.slice(0, -1).map(state => state.state).filter(state => state !== 'loading')).to.deep.equal([]);
  });

  it('stays loading, never undrawn, while an installed elevated layer that reports failure falls back', async () => {
    const runtime = fakeRuntime();
    env.setLayerImporter(async () => runtime.module);
    let reported: StateDetail[] = [];
    await env.mount(element => { reported = states(element); element.scene = { objects: [sceneArc('raised')] }; }, recordSourceData);
    await waitUntil(() => runtime.live().length === 1, 'elevated renderer installed');
    const before = reported.length;
    runtime.live()[0]!.host.onState?.('unavailable', 'render');
    await settled(reported, 'partial', 'altitude');
    expect(reported.slice(before, -1).map(state => state.state).filter(state => state !== 'loading')).to.deep.equal([]);
    expect(reported.slice(0, -1).map(state => state.state).filter(state => state !== 'loading')).to.deep.equal([]);
  });

  it('reports elevated lines pending across a style replacement until the renderer is ready again', async () => {
    const runtime = fakeRuntime(); env.setLayerImporter(async () => runtime.module);
    let reported: StateDetail[] = [];
    const { element } = await env.mount(element => { reported = states(element); element.scene = { objects: [sceneArc('raised')] }; });
    await waitUntil(() => runtime.live().length === 1, 'elevated layer created', { timeout: 2000 });
    const layer = runtime.live()[0]!;
    layer.host.onState?.('ready'); await settled(reported, 'ready');
    element.mapStyle = { version: 8, sources: {}, layers: [] };
    await element.whenStyleReady(); await element.updateComplete; await renderTurns();
    expect(reported.at(-1)?.state).to.equal('loading');
    layer.host.onState?.('ready'); await settled(reported, 'ready');
  });

  it('retries a failed elevated renderer after the next style load', async () => {
    const runtime = fakeRuntime(); env.setLayerImporter(async () => runtime.module);
    let reported: StateDetail[] = [];
    const { element } = await env.mount(element => { reported = states(element); element.scene = { objects: [sceneArc('raised')] }; });
    await waitUntil(() => runtime.live().length === 1, 'elevated layer created', { timeout: 2000 });
    runtime.live()[0]!.host.onState?.('unavailable', 'render');
    await settled(reported, 'partial', 'altitude');
    expect(runtime.live().length).to.equal(0);
    element.mapStyle = { version: 8, sources: {}, layers: [] };
    await element.whenStyleReady(); await element.updateComplete;
    await waitUntil(() => runtime.live().length === 1, 'renderer retried on the new style', { timeout: 2000 });
  });

  it('installs elevated lines beneath an active scene marker layer when markers are mounted', async () => {
    const runtime = fakeRuntime(); env.setLayerImporter(async () => runtime.module);
    await env.mount(element => {
      element.scene = { objects: [sceneArc('raised')] };
    }, peer => {
      recordSourceData(peer);
      peer.layers.set('scene-markers-4', { id: 'scene-markers-4', type: 'custom', paint: {} });
      peer.getStyle = () => ({ version: 8, sources: {}, layers: [{ id: 'background' }, { id: 'scene-markers-4' }] }) as never;
    });
    await waitUntil(() => runtime.live().length === 1, 'elevated layer created', { timeout: 2000 });
    expect(runtime.live()[0]!.layer.before).to.equal('scene-markers-4');
  });
});
