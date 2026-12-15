import { expect } from '@open-wc/testing';
import { setOptionalNamespaceImporter } from '../../test/map-feature-loader-fixtures.js';
import {
  isMapSceneLayerHandle,
  loadMapSceneLayerRuntime,
  resolveMapSceneLayerRuntime,
  type MapSceneLayerHandle,
  type MapSceneLayerRuntime,
} from './map-scene-layer-runtime.js';

const validHandle = (): MapSceneLayerHandle => ({
  invalidateStyle() {},
  styleReady() {},
  requestFrame() {},
  setVisible() {},
  pick: async () => null,
  dispose() {},
});

describe('map-scene-layer-runtime', () => {
  afterEach(() => {
    setOptionalNamespaceImporter(loadMapSceneLayerRuntime, resolveMapSceneLayerRuntime);
  });

  it('populates loaded on resolution, shares in-flight loads, and retries after failures', async () => {
    const runtime: MapSceneLayerRuntime = {
      createSceneLayer: () => validHandle(),
    };

    // First attempt rejects: loaded remains undefined and next attempt retries.
    let attempts = 0;
    setOptionalNamespaceImporter(loadMapSceneLayerRuntime, resolveMapSceneLayerRuntime, async () => {
      attempts += 1;
      if (attempts === 1) throw new Error('offline');
      return { default: runtime };
    });

    expect(loadMapSceneLayerRuntime.loaded).to.equal(undefined);
    let rejected = false;
    try {
      await loadMapSceneLayerRuntime();
    } catch {
      rejected = true;
    }
    expect(rejected).to.equal(true);
    expect(loadMapSceneLayerRuntime.loaded).to.equal(undefined);

    const [first, second] = await Promise.all([loadMapSceneLayerRuntime(), loadMapSceneLayerRuntime()]);
    expect(attempts).to.equal(2);
    expect(first === runtime).to.equal(true);
    expect(second === runtime).to.equal(true);
    expect(loadMapSceneLayerRuntime.loaded === runtime).to.equal(true);
  });

  it('validates map scene layer handles and runtime capabilities', () => {
    expect(isMapSceneLayerHandle(validHandle())).to.equal(true);
    expect(isMapSceneLayerHandle(null)).to.equal(false);
    expect(isMapSceneLayerHandle({})).to.equal(false);
    for (const method of ['invalidateStyle', 'styleReady', 'requestFrame', 'setVisible', 'pick', 'dispose'] as const) {
      const incomplete = { ...validHandle() } as Record<string, unknown>;
      delete incomplete[method];
      expect(isMapSceneLayerHandle(incomplete), `missing ${method}`).to.equal(false);
    }

    const runtime: MapSceneLayerRuntime = { createSceneLayer: () => validHandle() };
    expect(resolveMapSceneLayerRuntime(runtime) === runtime).to.equal(true);
    expect(resolveMapSceneLayerRuntime({ default: runtime }) === runtime).to.equal(true);
    expect(() => resolveMapSceneLayerRuntime({})).to.throw(TypeError);
  });
});
