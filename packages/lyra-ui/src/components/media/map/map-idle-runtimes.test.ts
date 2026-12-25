import { expect } from '@open-wc/testing';
import '../../lr-map.js';
import type { LyraMap } from '../../lr-map.js';
import { installMapEnvironment } from '../../../../test/map-environment.js';
import { ScriptedOverlayMap, liveScriptedMap, loadStyle } from '../../../../test/map-scripted-engine.js';
import { loadMapDataLayerRuntime, loadMapDrawingRuntime, loadMapOwnedFeatureRuntime } from './map-feature-loader.js';

/** A value whose every reflection throws, as after its owner revoked it. */
function revoked<T>(target: object): T {
  const { proxy, revoke } = Proxy.revocable(target, {});
  revoke();
  return proxy as T;
}
const layerRuntimes = () => [loadMapDataLayerRuntime.loaded, loadMapDrawingRuntime.loaded, loadMapOwnedFeatureRuntime.loaded]
  .filter(runtime => runtime !== undefined).length;

describe('lr-map without a loaded layer runtime', () => {
  let restoreEnvironment: (() => void) | undefined;
  beforeEach(() => { ScriptedOverlayMap.instances = []; restoreEnvironment = installMapEnvironment(); });
  afterEach(() => { restoreEnvironment?.(); restoreEnvironment = undefined; });

  // First: no test before it may have loaded a layer runtime into this page.
  it('answers a cluster lookup with nothing and loads no runtime for it', async () => {
    const harness = await liveScriptedMap();
    await loadStyle(harness);
    expect(layerRuntimes()).to.equal(0);
    expect(await harness.el.getClusterLeaves('places', 1)).to.deep.equal([]);
    harness.el['session'].fill.applyChoropleth();
    expect(harness.engine.layers.size).to.equal(0);
    expect(layerRuntimes()).to.equal(0);
  });
});

describe('lr-map with revoked inputs', () => {
  let restoreEnvironment: (() => void) | undefined;
  beforeEach(() => { ScriptedOverlayMap.instances = []; restoreEnvironment = installMapEnvironment(); });
  afterEach(() => { restoreEnvironment?.(); restoreEnvironment = undefined; });

  it('keeps the map and draws no layer', async () => {
    const harness = await liveScriptedMap(el => { el.dataLayers = revoked<LyraMap['dataLayers']>([]); });
    await loadStyle(harness);
    expect(harness.el.map === (harness.engine as unknown)).to.equal(true);
    expect(harness.engine.layers.size).to.equal(0);
    expect(harness.el['session'].model.canonicalDataLayers.length).to.equal(0);
  });
});

describe('lr-map view state', () => {
  it('requests no update when a state is set to the value it already has', async () => {
    const restore = installMapEnvironment();
    try {
      const { el } = await liveScriptedMap();
      await el.updateComplete;
      const { view } = el['session'];
      const requested: unknown[] = [];
      const original = el.requestUpdate.bind(el);
      el.requestUpdate = (...args: Parameters<LyraMap['requestUpdate']>) => { requested.push(args[0]); original(...args); };
      const again = <K extends keyof typeof view>(...keys: K[]) => { for (const key of keys) view[key] = view[key]; };
      again('activeMapStyle', 'controlIssue', 'controlOutlines', 'coordinateFeedback', 'coordinateTarget', 'dataLayerIssue',
        'hashIssue', 'loading', 'sceneControlIssue', 'scenePage');
      expect(requested).to.deep.equal([]);
      view.hashIssue = 'unavailable' as typeof view.hashIssue;
      expect(requested).to.deep.equal(['hashIssue']);
    } finally { restore(); }
  });
});
