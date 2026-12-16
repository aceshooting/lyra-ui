import { expect, fixture, html } from '@open-wc/testing';
import { sceneArc, sceneMarker, scenePath } from '../../../../test/map-scene-admission-fixtures.js';
import type { MapLibreMapCapability } from './map-loader.js';
import { createMapSceneOwner } from './map-scene-owner.js';
import {
  createMapSceneRenderController,
  type MapSceneBridgeRuntime,
  type MapSceneRenderBridge,
} from './map-scene-render-controller.js';

function createFakeMap(container: HTMLElement, options: {
  styleLoaded?: boolean;
  onGetPadding?: () => { top: number; right: number; bottom: number; left: number };
  onGetContainer?: () => HTMLElement;
} = {}) {
  const canvas = container.ownerDocument.createElement('canvas');
  canvas.width = 400;
  canvas.height = 300;
  container.append(canvas);
  const listeners = new Map<string, Set<(...args: unknown[]) => void>>();
  const sources = new Map<string, { setData?: (data: unknown) => void }>();
  const layers = new Map<string, unknown>();
  let styleLoaded = options.styleLoaded ?? true;
  const map: MapLibreMapCapability = {
    getContainer: () => (options.onGetContainer ? options.onGetContainer() : container),
    getCanvas: () => canvas,
    getPixelRatio: () => 1,
    getPadding: () => (options.onGetPadding ? options.onGetPadding() : { top: 0, right: 0, bottom: 0, left: 0 }),
    isStyleLoaded: () => styleLoaded,
    getTerrain: () => null,
    getSource: (id: string) => sources.get(id) as never,
    addSource: (id: string) => { sources.set(id, { setData: () => undefined }); },
    removeSource: (id: string) => { sources.delete(id); },
    getLayer: (id: string) => layers.get(id) as never,
    addLayer: (layer: { id: string }) => { layers.set(layer.id, layer); },
    removeLayer: (id: string) => { layers.delete(id); },
    setPaintProperty: () => undefined,
    setLayoutProperty: () => undefined,
    on: (event: string, fn: (...args: unknown[]) => void) => {
      const set = listeners.get(event) ?? new Set();
      set.add(fn);
      listeners.set(event, set);
    },
    off: (event: string, fn: (...args: unknown[]) => void) => {
      listeners.get(event)?.delete(fn);
    },
    triggerRepaint: () => undefined,
  } as unknown as MapLibreMapCapability;
  return {
    map,
    canvas,
    setStyleLoaded(next: boolean) { styleLoaded = next; },
    fire(event: string) { for (const fn of [...(listeners.get(event) ?? [])]) fn(); },
  };
}

function makeOwner(element: Element) {
  return createMapSceneOwner({
    element,
    connection: {},
    isCurrentConnection: () => true,
    changed: () => undefined,
  });
}

function groundedPath(id: string) {
  return { ...scenePath(id), color: 'rgb(20, 100, 200)' };
}

function elevatedPath(id: string) {
  return { ...sceneArc(id), color: 'rgb(200, 40, 20)' };
}

function markerObject(id: string, color = 'rgb(10, 20, 30)') {
  return { ...sceneMarker(id), color };
}

describe('map-scene-render-controller coverage', () => {
  it('handles throwing onStatusChange, fallback styleLoaded, double dispose, and post-dispose calls', async () => {
    const host = await fixture<HTMLElement>(html`<div style="width:400px;height:300px"></div>`);
    const container = document.createElement('div');
    container.style.cssText = 'width:400px;height:300px';
    host.append(container);
    const fake = createFakeMap(container);
    const owner = makeOwner(host);
    owner.assign({ objects: [groundedPath('p1')] });

    // Without styleLoaded option (falls back to map.isStyleLoaded()) and with throwing onStatusChange.
    let statusCalls = 0;
    const ctrl1 = createMapSceneRenderController({
      element: host,
      map: fake.map,
      container,
      owner,
      accentToken: '--lr-color-primary',
      loadBridge: () => Promise.reject(new Error('unused')),
      isCurrent: () => true,
      onStatusChange: () => {
        statusCalls += 1;
        throw new Error('observer threw');
      },
    });
    expect(statusCalls).to.be.greaterThan(0);

    // Advance owner revision while flat line outcome was recorded for previous revision -> captureOutcomes sees pending.
    const beforeAdvance = ctrl1.captureOutcomes();
    expect(beforeAdvance.lines.state).to.equal('drawn');
    owner.assign({ objects: [groundedPath('p1'), groundedPath('p2')] });
    const pendingFlat = ctrl1.captureOutcomes();
    expect(pendingFlat.lines.state).to.be.oneOf(['drawn', 'pending']);

    // Double dispose and post-dispose invalidateStyle/styleReady/sync are no-ops.
    ctrl1.dispose();
    ctrl1.dispose();
    ctrl1.invalidateStyle();
    ctrl1.styleReady();
    ctrl1.sync();

    // Throwing styleLoaded option falls back to false safely.
    const ctrl2 = createMapSceneRenderController({
      element: host,
      map: fake.map,
      container,
      owner,
      accentToken: '--lr-color-primary',
      loadBridge: () => Promise.reject(new Error('unused')),
      isCurrent: () => true,
      styleLoaded: () => { throw new Error('styleLoaded boom'); },
    });
    expect(ctrl2.captureOutcomes().lines.state).to.equal('pending');
    ctrl2.dispose();
  });

  it('handles line limit failures, bridge retry dedup for same revision, and reentrant allocation/presentation errors', async () => {
    const host = await fixture<HTMLElement>(html`<div style="width:400px;height:300px"></div>`);
    const container = document.createElement('div');
    container.style.cssText = 'width:400px;height:300px';
    host.append(container);

    // Bridge rejects once -> subsequent sync for the same revision does not reload bridge (attemptedRevision === revision).
    let bridgeLoads = 0;
    const owner = makeOwner(host);
    owner.assign({ objects: [markerObject('m1')] });
    const fake = createFakeMap(container);
    const ctrl = createMapSceneRenderController({
      element: host,
      map: fake.map,
      container,
      owner,
      accentToken: '--lr-color-primary',
      loadBridge: () => {
        bridgeLoads += 1;
        return Promise.reject(new Error('bridge unavailable'));
      },
      isCurrent: () => true,
    });
    await Promise.resolve();
    await Promise.resolve();
    ctrl.sync();
    expect(bridgeLoads).to.equal(1);
    expect(ctrl.captureOutcomes().markers).to.deep.equal({ state: 'failed', code: 'engine' });
    ctrl.dispose();

    // Reentrant presentation invalidation loop hits the 32-pass cap in prepare() and fails presentation.
    const loopOwner = makeOwner(host);
    loopOwner.assign({ objects: [markerObject('m-loop')] });
    loopOwner.setViewport({ width: 400, height: 300, pixelRatio: 1, padding: { top: 0, right: 0, bottom: 0, left: 0 } });
    let invalidations = 0;
    const stopLoopSub = loopOwner.subscribeRenderPublication(() => {
      if (loopOwner.captureRenderPublication().phase === 'resolved' && invalidations < 40) {
        invalidations += 1;
        loopOwner.invalidatePresentation();
      }
    });
    const loopCtrl = createMapSceneRenderController({
      element: host,
      map: fake.map,
      container,
      owner: loopOwner,
      accentToken: '--lr-color-primary',
      loadBridge: () => new Promise<MapSceneBridgeRuntime>(() => undefined),
      isCurrent: () => true,
    });
    expect(loopOwner.captureRenderPublication().phase).to.equal('unavailable');
    stopLoopSub();
    loopCtrl.dispose();

    // No-op commitPresentation hits prepare() unchanged-publication guard (line 307).
    const noopOwner = makeOwner(host);
    noopOwner.assign({ objects: [markerObject('m-noop')] });
    const patchedNoopOwner = { ...noopOwner, commitPresentation: () => false };
    const noopCtrl = createMapSceneRenderController({
      element: host,
      map: fake.map,
      container,
      owner: patchedNoopOwner,
      accentToken: '--lr-color-primary',
      loadBridge: () => new Promise<MapSceneBridgeRuntime>(() => undefined),
      isCurrent: () => true,
    });
    expect(noopOwner.captureRenderPublication().phase).to.equal('pending');
    noopCtrl.dispose();

    // Allocation read invalidated mid-call during getPadding() and during throwing getContainer().
    let alive = true;
    const padOwner = makeOwner(host);
    padOwner.assign({ objects: [markerObject('m-pad')] });
    const padFake = createFakeMap(container, {
      onGetPadding: () => {
        alive = false;
        return { top: 0, right: 0, bottom: 0, left: 0 };
      },
    });
    const padCtrl = createMapSceneRenderController({
      element: host,
      map: padFake.map,
      container,
      owner: padOwner,
      accentToken: '--lr-color-primary',
      loadBridge: () => new Promise<MapSceneBridgeRuntime>(() => undefined),
      isCurrent: () => alive,
    });
    padCtrl.dispose();

    let throwAlive = true;
    const throwFake = createFakeMap(container, {
      onGetContainer: () => {
        throwAlive = false;
        throw new Error('container read failed');
      },
    });
    const throwCtrl = createMapSceneRenderController({
      element: host,
      map: throwFake.map,
      container,
      owner: padOwner,
      accentToken: '--lr-color-primary',
      loadBridge: () => new Promise<MapSceneBridgeRuntime>(() => undefined),
      isCurrent: () => throwAlive,
    });
    throwCtrl.dispose();
  });

  it('falls back safely when realm AbortController is missing, matchMedia throws, getComputedStyle throws, and elevated runtime loads twice', async () => {
    const iframe = await fixture<HTMLIFrameElement>(html`<iframe title="Scene ctrl realm" style="width:400px;height:300px"></iframe>`);
    const view = iframe.contentWindow!;
    const doc = iframe.contentDocument!;
    const host = doc.createElement('div');
    const container = doc.createElement('div');
    container.style.cssText = 'width:400px;height:300px';
    host.append(container);
    doc.body.append(host);

    const savedAbort = view.AbortController;
    const savedMatchMedia = view.matchMedia;
    const savedGetComputedStyle = view.getComputedStyle.bind(view);
    const fake = createFakeMap(container);
    const owner = makeOwner(host);

    try {
      Object.defineProperty(view, 'AbortController', { configurable: true, value: undefined });
      Object.defineProperty(view, 'matchMedia', {
        configurable: true,
        value: () => { throw new Error('matchMedia unavailable'); },
      });

      // Elevated path triggers startElevatedRuntime; a second sync while elevatedLoading is true hits early return.
      owner.assign({ objects: [elevatedPath('e1')] });
      const ctrl = createMapSceneRenderController({
        element: host,
        map: fake.map,
        container,
        owner,
        accentToken: '--lr-color-primary',
        loadBridge: () => new Promise<MapSceneBridgeRuntime>(() => undefined),
        isCurrent: () => true,
      });
      ctrl.refreshPresentation();
      // Dispose while elevated runtime import is still in flight -> linesInvalidated sees !current().
      ctrl.dispose();
      await Promise.resolve();

      // getComputedStyle throwing during syncLines and preparePublication hits catch blocks cleanly.
      // Opaque literal colors resolve without a style read, so both rows use a theme token.
      Object.defineProperty(view, 'getComputedStyle', {
        configurable: true,
        value: () => { throw new Error('style unavailable'); },
      });
      const errOwner = makeOwner(host);
      const token = 'var(--lr-color-primary)';
      errOwner.assign({ objects: [markerObject('m-err', token), { ...groundedPath('p-err'), color: token }] });
      const errCtrl = createMapSceneRenderController({
        element: host,
        map: fake.map,
        container,
        owner: errOwner,
        accentToken: '--lr-color-primary',
        loadBridge: () => Promise.resolve({
          createSceneBridge: (): MapSceneRenderBridge => ({
            dispose: () => undefined,
            invalidateStyle: () => undefined,
            setVisible: () => undefined,
            requestFrame: () => undefined,
          }),
        }),
        isCurrent: () => true,
      });
      expect(errCtrl.captureOutcomes().lines).to.deep.equal({ state: 'failed', code: 'engine' });
      expect(errOwner.captureRenderPublication().phase).to.equal('unavailable');
      errCtrl.dispose();

      // Reentrant isCurrent becoming false during keep() registration with throwing release.
      Object.defineProperty(view, 'getComputedStyle', { configurable: true, value: savedGetComputedStyle });
      let currentFlag = true;
      const keepOwner = makeOwner(host);
      const origSub = keepOwner.subscribeRenderPublication.bind(keepOwner);
      const patchedOwner = {
        ...keepOwner,
        subscribeRenderPublication(listener: () => void) {
          currentFlag = false;
          origSub(listener);
          return () => { throw new Error('release boom'); };
        },
      };
      const keepCtrl = createMapSceneRenderController({
        element: host,
        map: fake.map,
        container,
        owner: patchedOwner,
        accentToken: '--lr-color-primary',
        loadBridge: () => new Promise<MapSceneBridgeRuntime>(() => undefined),
        isCurrent: () => currentFlag,
      });
      keepCtrl.dispose();
    } finally {
      Object.defineProperty(view, 'AbortController', { configurable: true, value: savedAbort });
      Object.defineProperty(view, 'matchMedia', { configurable: true, value: savedMatchMedia });
      Object.defineProperty(view, 'getComputedStyle', { configurable: true, value: savedGetComputedStyle });
      host.remove();
    }
  });

  it('handles line geometry limit failures and reentrant owner mutations during color resolution', async () => {
    const iframe = await fixture<HTMLIFrameElement>(html`<iframe title="Scene limit realm" style="width:400px;height:300px"></iframe>`);
    const view = iframe.contentWindow!;
    const doc = iframe.contentDocument!;
    const host = doc.createElement('div');
    const container = doc.createElement('div');
    container.style.cssText = 'width:400px;height:300px';
    host.append(container);
    doc.body.append(host);

    const fake = createFakeMap(container);
    // Exceed traceSceneLines vertex budget (262,144) via accepted snapshot -> failure: 'limit'.
    const bigPositions = Object.freeze(
      Array.from({ length: 1000 }, (_, i) => Object.freeze({ lngLat: Object.freeze([i * 0.001, 0]) as readonly [number, number] })),
    );
    const manyPaths = Object.freeze(
      Array.from({ length: 263 }, (_, i) => Object.freeze({
        id: `big-${i}`,
        label: `big-${i}`,
        kind: 'path' as const,
        positions: bigPositions,
        altitudeMode: 'clamp-to-ground' as const,
        color: 'rgb(10, 80, 160)',
        opacity: 1,
        width: 2,
      })),
    );
    const limitBase = makeOwner(host);
    const limitSnapshot = Object.freeze({ acceptedSceneRevision: 1, objects: manyPaths });
    const limitOwner = { ...limitBase, captureAccepted: () => limitSnapshot } as unknown as ReturnType<typeof makeOwner>;
    const limitCtrl = createMapSceneRenderController({
      element: host,
      map: fake.map,
      container,
      owner: limitOwner,
      accentToken: '--lr-color-primary',
      loadBridge: () => new Promise<MapSceneBridgeRuntime>(() => undefined),
      isCurrent: () => true,
    });
    expect(limitCtrl.captureOutcomes().lines).to.deep.equal({ state: 'failed', code: 'limit' });
    limitCtrl.dispose();

    // Mutate owner inside getComputedStyle during syncLines -> hits mid-loop reentrant return.
    const savedGetComputedStyle = view.getComputedStyle.bind(view);
    const reentrantOwner = makeOwner(host);
    reentrantOwner.assign({ objects: [groundedPath('r1')] });
    let mutated = false;
    try {
      Object.defineProperty(view, 'getComputedStyle', {
        configurable: true,
        value: (target: Element) => {
          if (!mutated) {
            mutated = true;
            reentrantOwner.assign({ objects: [groundedPath('r2')] });
          }
          return savedGetComputedStyle(target);
        },
      });
      const reentrantCtrl = createMapSceneRenderController({
        element: host,
        map: fake.map,
        container,
        owner: reentrantOwner,
        accentToken: '--lr-color-primary',
        loadBridge: () => new Promise<MapSceneBridgeRuntime>(() => undefined),
        isCurrent: () => true,
      });
      reentrantCtrl.dispose();
    } finally {
      Object.defineProperty(view, 'getComputedStyle', { configurable: true, value: savedGetComputedStyle });
      host.remove();
    }
  });
});
