import { aTimeout, expect, waitUntil } from '@open-wc/testing';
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

  it('keeps engine pick failures and hidden picks out of the click handler while explicit pick() keeps its contract', async () => {
    const element = document.body.appendChild(document.createElement('div'));
    const map = createFakeMap();
    const harness = createHostHarness(element, map);
    let resolvePick: ((hit: LyraMapCustomLayerPick | null) => void) | undefined;
    let mode: 'sync-throw' | 'reject' | 'async' = 'sync-throw';
    let created = false;
    setOptionalNamespaceImporter(loadMapSceneLayerRuntime, resolveMapSceneLayerRuntime, async () => ({
      createSceneLayer: () => {
        created = true;
        return createLayerHandle({
          pick() {
            if (mode === 'sync-throw') throw new Error('sync pick failure');
            if (mode === 'reject') return Promise.reject(new Error('async pick failure'));
            return new Promise<LyraMapCustomLayerPick | null>((resolve) => { resolvePick = resolve; });
          },
        });
      },
    }));
    const failure = (pending: Promise<unknown>): Promise<string | undefined> =>
      pending.then(() => undefined, (error: unknown) => (error instanceof Error ? error.message : String(error)));
    try {
      const handle = createMapCustomLayerController(element, sampleLayer());
      await waitUntil(() => created);

      // A synchronous engine throw never escapes the map click; an explicit pick() still rejects.
      expect(() => map.fire('click', { point: { x: 10, y: 20 } })).to.not.throw();
      expect(await failure(handle.pick([10, 20]))).to.equal('sync pick failure');

      // An async engine rejection is swallowed by the click handler; an explicit pick() still rejects.
      mode = 'reject';
      map.fire('click', { point: { x: 10, y: 20 } });
      await Promise.resolve();
      await Promise.resolve();
      expect(harness.activations).to.have.length(0);
      expect(await failure(handle.pick([10, 20]))).to.equal('async pick failure');

      // Becoming hidden while a click's pick is in flight suppresses activation.
      mode = 'async';
      map.fire('click', { point: { x: 1, y: 2 } });
      await waitUntil(() => resolvePick !== undefined);
      handle.setVisible(false);
      resolvePick!({ id: 'hidden-hit' });
      await Promise.resolve();
      await Promise.resolve();
      expect(harness.activations).to.have.length(0);

      // A hidden layer ignores clicks without asking the engine.
      resolvePick = undefined;
      map.fire('click', { point: { x: 1, y: 2 } });
      expect(resolvePick).to.equal(undefined);

      // Explicit pick() is unchanged by visibility: it asks the installed instance.
      const pending = handle.pick([3, 4]);
      await waitUntil(() => resolvePick !== undefined);
      resolvePick!({ id: 'explicit-hidden' });
      expect(await pending).to.deep.equal({ id: 'explicit-hidden' });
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

  for (const via of ['dispose()', 'the abort signal'] as const) {
    for (const reentry of ['remove', 'styleReady'] as const) {
      it(`removes once and stays removed when ${via} reenters ${reentry}()`, async () => {
        const element = document.body.appendChild(document.createElement('div'));
        const map = createFakeMap();
        const otherMap = createFakeMap();
        const harness = createHostHarness(element, map);
        const states: string[] = [];
        let creates = 0;
        let reentries = 0;
        const reenter = () => {
          reentries += 1;
          if (reentry === 'remove') handle.remove();
          else harness.callbacks.styleReady(otherMap);
        };
        setOptionalNamespaceImporter(loadMapSceneLayerRuntime, resolveMapSceneLayerRuntime, async (): Promise<MapSceneLayerRuntime> => ({
          createSceneLayer: (_map, _layer, host) => {
            creates += 1;
            if (via !== 'dispose()') host.signal.addEventListener('abort', reenter);
            host.onState?.('ready');
            return createLayerHandle(via === 'dispose()' ? { dispose: reenter } : {});
          },
        }));
        const handle = createMapCustomLayerController(element, sampleLayer(), {
          onStateChange: (status) => { states.push(status.state); },
        });
        try {
          await waitUntil(() => handle.status.state === 'ready');
          await aTimeout(0);
          handle.remove();
          await aTimeout(0);
          expect(reentries).to.equal(1);
          expect(states).to.deep.equal(['ready', 'removed']);
          expect(creates, 'a removed layer is not created again').to.equal(1);
          expect([map, otherMap].map((each) => each.listeners.get('click')?.size ?? 0)).to.deep.equal([0, 0]);
          expect(harness.released).to.equal(true);
        } finally {
          harness.unregister();
          element.remove();
        }
      });
    }
  }

  it('keeps only the newest map when dispose() reenters styleReady() during a map change', async () => {
    const element = document.body.appendChild(document.createElement('div'));
    const [first, second, third] = [createFakeMap(), createFakeMap(), createFakeMap()];
    const harness = createHostHarness(element, first);
    const created: object[] = [];
    setOptionalNamespaceImporter(loadMapSceneLayerRuntime, resolveMapSceneLayerRuntime, async (): Promise<MapSceneLayerRuntime> => ({
      createSceneLayer: (map, _layer, host) => {
        created.push(map);
        host.onState?.('ready');
        return createLayerHandle(map === first ? { dispose: () => harness.callbacks.styleReady(third) } : {});
      },
    }));
    const handle = createMapCustomLayerController(element, sampleLayer());
    try {
      await waitUntil(() => handle.status.state === 'ready');
      await aTimeout(0);
      harness.callbacks.styleReady(second);
      await aTimeout(0);
      expect(created.map((map) => [first, second, third].indexOf(map as FakeMap))).to.deep.equal([0, 2]);
      expect([first, second, third].map((map) => map.listeners.get('click')?.size ?? 0)).to.deep.equal([0, 0, 1]);
    } finally {
      handle.remove();
      harness.unregister();
      element.remove();
    }
    expect(third.listeners.get('click')?.size).to.equal(0);
  });

  it('ignores a click without a position, and keeps nothing of the map once removed', async () => {
    const element = document.body.appendChild(document.createElement('div'));
    const map = createFakeMap();
    const harness = createHostHarness(element, map);
    const creates: object[] = [];
    let picks = 0;
    let reducedMotion: (() => boolean) | undefined;
    setOptionalNamespaceImporter(loadMapSceneLayerRuntime, resolveMapSceneLayerRuntime, async (): Promise<MapSceneLayerRuntime> => ({
      createSceneLayer: (target, _layer, host) => {
        creates.push(target);
        reducedMotion = host.reducedMotion;
        host.onState?.('ready');
        return createLayerHandle({ pick: async () => { picks += 1; return null; } });
      },
    }));
    const handle = createMapCustomLayerController(element, sampleLayer());
    try {
      await waitUntil(() => handle.status.state === 'ready');
      await aTimeout(0);
      for (const event of [null, 'click', {}, { point: null }, { point: { x: 1 } }]) map.fire('click', event);
      expect(picks).to.equal(0);
      const { callbacks } = harness;
      handle.remove();
      expect(reducedMotion!()).to.equal(false);
      callbacks.styleReady(createFakeMap());
      await aTimeout(0);
      expect(creates).to.have.length(1);
      expect(handle.status.state).to.equal('removed');
    } finally {
      handle.remove();
      harness.unregister();
      element.remove();
    }
  });
});
