import { expect, waitUntil } from '@open-wc/testing';
import { setOptionalNamespaceImporter } from '../../test/map-feature-loader-fixtures.js';
import {
  registerMapCustomLayers,
  type MapCustomLayerActivation,
  type MapCustomLayerCallbacks,
  type MapCustomLayerLease,
} from './map-custom-layer-attachment.js';
import { createMapCustomLayerController } from './map-custom-layer-controller.js';
import type { LyraMapCustomLayer, LyraMapCustomLayerPick, LyraMapCustomLayerStatus } from './map-custom-layer-types.js';
import {
  loadMapSceneLayerRuntime,
  resolveMapSceneLayerRuntime,
  type MapSceneLayerHandle,
  type MapSceneLayerRuntime,
} from './map-scene-layer-runtime.js';

interface FakeMap {
  readonly listeners: Map<string, Set<(event: unknown) => void>>;
  on(type: string, listener: (event: unknown) => void): void;
  off(type: string, listener: (event: unknown) => void): void;
  fire(type: string, event: unknown): void;
}

function createFakeMap(): FakeMap {
  const listeners = new Map<string, Set<(event: unknown) => void>>();
  return {
    listeners,
    on(type, listener) {
      let set = listeners.get(type);
      if (!set) listeners.set(type, set = new Set());
      set.add(listener);
    },
    off(type, listener) {
      listeners.get(type)?.delete(listener);
    },
    fire(type, event) {
      for (const listener of [...(listeners.get(type) ?? [])]) listener(event);
    },
  };
}

function createHostHarness(element: HTMLElement, initialMap?: FakeMap) {
  let activeCallbacks: MapCustomLayerCallbacks | undefined;
  let currentMap: FakeMap | undefined = initialMap;
  const activations: MapCustomLayerActivation[] = [];
  let released = false;
  const unregister = registerMapCustomLayers(element, {
    acquire(callbacks): MapCustomLayerLease {
      activeCallbacks = callbacks;
      return {
        nativeMap: () => currentMap,
        reducedMotion: () => false,
        activate: (detail) => { activations.push(detail); },
        release: () => { released = true; },
      };
    },
  });
  return {
    activations,
    get callbacks() { return activeCallbacks!; },
    get released() { return released; },
    setMap(map: FakeMap | undefined) { currentMap = map; },
    unregister,
  };
}

const sampleLayer = (): LyraMapCustomLayer => ({
  id: 'custom-1',
  label: 'Custom layer',
  create: () => ({ render() {}, dispose() {} }),
});

function createLayerHandle(overrides: Partial<MapSceneLayerHandle> = {}): MapSceneLayerHandle {
  return {
    invalidateStyle() {},
    styleReady() {},
    requestFrame() {},
    setVisible() {},
    pick: async () => null,
    dispose() {},
    ...overrides,
  };
}

describe('createMapCustomLayerController', () => {
  afterEach(() => {
    setOptionalNamespaceImporter(loadMapSceneLayerRuntime, resolveMapSceneLayerRuntime);
  });

  it('does not bind click listeners when onStateChange removes the layer synchronously on loading transition', async () => {
    const element = document.body.appendChild(document.createElement('div'));
    const firstMap = createFakeMap();
    const secondMap = createFakeMap();
    const harness = createHostHarness(element, firstMap);
    let creates = 0;
    let firstHostOnState: ((state: 'loading' | 'ready' | 'unavailable') => void) | undefined;
    setOptionalNamespaceImporter(loadMapSceneLayerRuntime, resolveMapSceneLayerRuntime, async (): Promise<MapSceneLayerRuntime> => ({
      createSceneLayer: (_map, _layer, host) => {
        creates += 1;
        firstHostOnState = host.onState;
        return createLayerHandle();
      },
    }));
    try {
      let removeOnLoading = false;
      const handle = createMapCustomLayerController(element, sampleLayer(), {
        onStateChange(status) {
          if (removeOnLoading && status.state === 'loading') handle.remove();
        },
      });
      await waitUntil(() => creates === 1);
      firstHostOnState?.('ready');
      expect(handle.status.state).to.equal('ready');

      removeOnLoading = true;
      harness.callbacks.styleReady(secondMap);
      await Promise.resolve();
      expect(handle.status.state).to.equal('removed');
      expect(secondMap.listeners.get('click')?.size ?? 0).to.equal(0);
      expect(creates).to.equal(1);
    } finally {
      harness.unregister();
      element.remove();
    }
  });

  it('catches throwing post-create dispose() and throwing setVisible(false), transitioning to unavailable', async () => {
    const element = document.body.appendChild(document.createElement('div'));
    const map = createFakeMap();
    const harness = createHostHarness(element, map);

    // Case 1: layer removed during createSceneLayer and post-create dispose() throws.
    let disposeCalls = 0;
    setOptionalNamespaceImporter(loadMapSceneLayerRuntime, resolveMapSceneLayerRuntime, async (): Promise<MapSceneLayerRuntime> => ({
      createSceneLayer: (_map, _layer, host) => {
        host.onState?.('ready');
        return createLayerHandle({
          dispose() {
            disposeCalls += 1;
            throw new Error('dispose boom');
          },
        });
      },
    }));
    try {
      const removedDuringCreate = createMapCustomLayerController(element, sampleLayer(), {
        onStateChange(status) {
          if (status.state === 'ready') removedDuringCreate.remove();
        },
      });
      await waitUntil(() => disposeCalls === 1);
      expect(removedDuringCreate.status.state).to.equal('removed');

      // Case 2: hidden before import resolves and setVisible(false) throws.
      let hiddenDisposed = 0;
      let hiddenSignal: AbortSignal | undefined;
      const statuses: LyraMapCustomLayerStatus[] = [];
      setOptionalNamespaceImporter(loadMapSceneLayerRuntime, resolveMapSceneLayerRuntime, async (): Promise<MapSceneLayerRuntime> => ({
        createSceneLayer: (_map, _layer, host) => {
          hiddenSignal = host.signal;
          return createLayerHandle({
            setVisible() { throw new Error('visibility boom'); },
            dispose() {
              hiddenDisposed += 1;
              throw new Error('cleanup boom');
            },
          });
        },
      }));
      const failingVisible = createMapCustomLayerController(element, sampleLayer(), {
        onStateChange: (status) => { statuses.push(status); },
      });
      failingVisible.setVisible(false);
      await waitUntil(() => failingVisible.status.state === 'unavailable');
      expect(failingVisible.status).to.deep.equal({ state: 'unavailable', code: 'engine' });
      expect(hiddenDisposed).to.equal(1);
      expect(hiddenSignal?.aborted).to.equal(true);
      expect(statuses.at(-1)).to.deep.equal({ state: 'unavailable', code: 'engine' });
      failingVisible.remove();
    } finally {
      harness.unregister();
      element.remove();
    }
  });

  it('guards synchronous pick() throws and re-checks visibility after async pick resolves', async () => {
    const element = document.body.appendChild(document.createElement('div'));
    const map = createFakeMap();
    const harness = createHostHarness(element, map);
    let resolvePick: ((hit: LyraMapCustomLayerPick | null) => void) | undefined;
    let mode: 'sync-throw' | 'async' = 'sync-throw';
    let created = false;
    setOptionalNamespaceImporter(loadMapSceneLayerRuntime, resolveMapSceneLayerRuntime, async () => ({
      createSceneLayer: () => {
        created = true;
        return createLayerHandle({
          pick() {
            if (mode === 'sync-throw') throw new Error('sync pick failure');
            return new Promise<LyraMapCustomLayerPick | null>((resolve) => { resolvePick = resolve; });
          },
        });
      },
    }));
    try {
      const handle = createMapCustomLayerController(element, sampleLayer());
      await waitUntil(() => created);

      // Synchronous throw during map click and explicit pick must not escape.
      expect(() => map.fire('click', { point: { x: 10, y: 20 } })).to.not.throw();
      expect(await handle.pick([10, 20])).to.equal(null);

      // Becoming hidden while pick is in flight suppresses activation and resolves null.
      mode = 'async';
      map.fire('click', { point: { x: 1, y: 2 } });
      await waitUntil(() => resolvePick !== undefined);
      handle.setVisible(false);
      resolvePick!({ id: 'hidden-hit' });
      await Promise.resolve();
      await Promise.resolve();
      expect(harness.activations).to.have.length(0);

      // Explicit pick while hidden returns null; hiding mid-pick also resolves null.
      resolvePick = undefined;
      expect(await handle.pick([1, 2])).to.equal(null);
      handle.setVisible(true);
      const pending = handle.pick([3, 4]);
      await waitUntil(() => resolvePick !== undefined);
      handle.setVisible(false);
      resolvePick!({ id: 'stale-hidden' });
      expect(await pending).to.equal(null);
      handle.remove();
    } finally {
      harness.unregister();
      element.remove();
    }
  });

  it('tracks styleInvalidated while dynamic runtime import is pending so style-ready installation is not dropped', async () => {
    const element = document.body.appendChild(document.createElement('div'));
    const map = createFakeMap();
    const harness = createHostHarness(element, map);
    let finishImport: (() => void) | undefined;
    let creates = 0;
    setOptionalNamespaceImporter(loadMapSceneLayerRuntime, resolveMapSceneLayerRuntime, async () => {
      await new Promise<void>((resolve) => { finishImport = resolve; });
      return {
        createSceneLayer: () => {
          creates += 1;
          return createLayerHandle();
        },
      };
    });
    try {
      const handle = createMapCustomLayerController(element, sampleLayer());
      await waitUntil(() => finishImport !== undefined);
      // Style invalidates before runtime resolves.
      harness.callbacks.styleInvalidated();
      finishImport!();
      await Promise.resolve();
      await Promise.resolve();
      expect(creates, 'must not install onto an invalidated style').to.equal(0);

      // New style finishes loading: controller must install instead of dropping it.
      harness.callbacks.styleReady(map);
      await waitUntil(() => creates === 1);
      handle.remove();

      // Also verify styleInvalidated -> styleReady while the import is still pending installs cleanly once resolved.
      finishImport = undefined;
      creates = 0;
      setOptionalNamespaceImporter(loadMapSceneLayerRuntime, resolveMapSceneLayerRuntime, async () => {
        await new Promise<void>((resolve) => { finishImport = resolve; });
        return {
          createSceneLayer: () => {
            creates += 1;
            return createLayerHandle();
          },
        };
      });
      const second = createMapCustomLayerController(element, sampleLayer());
      await waitUntil(() => finishImport !== undefined);
      harness.callbacks.styleInvalidated();
      harness.callbacks.styleReady(map);
      finishImport!();
      await waitUntil(() => creates === 1);
      second.remove();
    } finally {
      harness.unregister();
      element.remove();
    }
  });

  it('constructs AbortController from the element owner document realm', async () => {
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    const frameDoc = iframe.contentDocument!;
    const frameWin = iframe.contentWindow! as Window & typeof globalThis;
    const element = frameDoc.body.appendChild(frameDoc.createElement('div'));
    const map = createFakeMap();
    const harness = createHostHarness(element, map);
    let capturedSignal: AbortSignal | undefined;
    setOptionalNamespaceImporter(loadMapSceneLayerRuntime, resolveMapSceneLayerRuntime, async (): Promise<MapSceneLayerRuntime> => ({
      createSceneLayer: (_map, _layer, host) => {
        capturedSignal = host.signal;
        return createLayerHandle();
      },
    }));
    try {
      const handle = createMapCustomLayerController(element, sampleLayer());
      await waitUntil(() => capturedSignal !== undefined);
      expect(capturedSignal instanceof frameWin.AbortSignal).to.equal(true);
      handle.remove();
      expect(capturedSignal!.aborted).to.equal(true);
    } finally {
      harness.unregister();
      element.remove();
      iframe.remove();
    }
  });

  it('aborts context signal before disposing and restores loading status when style invalidates synchronously during createSceneLayer', async () => {
    const element = document.body.appendChild(document.createElement('div'));
    const map = createFakeMap();
    const harness = createHostHarness(element, map);
    let capturedSignal: AbortSignal | undefined;
    let abortedBeforeDispose: boolean | undefined;
    let disposeCalls = 0;
    let staleOnState: ((state: 'loading' | 'ready' | 'unavailable') => void) | undefined;
    let creates = 0;
    const statuses: LyraMapCustomLayerStatus[] = [];
    setOptionalNamespaceImporter(loadMapSceneLayerRuntime, resolveMapSceneLayerRuntime, async (): Promise<MapSceneLayerRuntime> => ({
      createSceneLayer: (_map, _layer, host) => {
        creates += 1;
        if (creates === 1) {
          capturedSignal = host.signal;
          staleOnState = host.onState;
          host.onState?.('ready');
          harness.callbacks.styleInvalidated();
          return createLayerHandle({
            dispose() {
              abortedBeforeDispose = host.signal.aborted;
              disposeCalls += 1;
            },
          });
        }
        host.onState?.('ready');
        return createLayerHandle();
      },
    }));
    try {
      const handle = createMapCustomLayerController(element, sampleLayer(), {
        onStateChange(status) { statuses.push(status); },
      });
      await waitUntil(() => disposeCalls === 1);
      expect(capturedSignal?.aborted).to.equal(true);
      expect(abortedBeforeDispose).to.equal(true);
      expect(handle.status).to.deep.equal({ state: 'loading' });
      expect(statuses.map((entry) => entry.state)).to.deep.equal(['ready', 'loading']);

      // Late callbacks from the discarded attempt must not flip status back to ready.
      staleOnState?.('ready');
      expect(handle.status).to.deep.equal({ state: 'loading' });

      // Subsequent styleReady installs cleanly on a fresh attempt.
      harness.callbacks.styleReady(map);
      await waitUntil(() => creates === 2 && handle.status.state === 'ready');
      handle.remove();
    } finally {
      harness.unregister();
      element.remove();
    }
  });
});
