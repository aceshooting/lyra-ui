import { expect, fixture, fixtureCleanup, html, waitUntil } from '@open-wc/testing';
import { HarnessControlMap, installMapTestEnv } from '../../../../test/map-test-harness.js';
import { MapReadiness, type MapReadinessOptions } from './map-readiness.js';
import '../../lr-map.js';
import { LYRA_MAP_EMPTY_STYLE, type LyraMap } from '../../lr-map.js';
import { loadMapOwnedFeatureRuntime } from './map-feature-loader.js';

function deferred() {
  let resolve!: () => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<void>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

function outcome(promise: Promise<void>) {
  const state: { settled: boolean; error?: unknown } = { settled: false };
  void promise.then(() => { state.settled = true; }, error => { state.settled = true; state.error = error; });
  return state;
}

async function settled(state: ReturnType<typeof outcome>): Promise<void> {
  await waitUntil(() => state.settled, 'readiness did not settle');
}

function scriptedReadiness(overrides: Partial<MapReadinessOptions> = {}) {
  const listeners = new Map<string, Set<() => void>>();
  let idle = false;
  let pending = false;
  let readyEvents = 0;
  let idleEvents = 0;
  const controller = new MapReadiness();
  const options: MapReadinessOptions = {
    subscribe(event, listener) {
      const set = listeners.get(event) ?? new Set();
      listeners.set(event, set); set.add(listener);
      return () => { set.delete(listener); };
    },
    restore: () => undefined,
    isStyleReady: () => false,
    isIdle: () => idle,
    ownerPending: () => pending,
    onStyleReady: () => { readyEvents += 1; },
    onIdle: () => { idleEvents += 1; },
    ...overrides,
  };
  const fire = (event: string) => { for (const listener of [...(listeners.get(event) ?? [])]) listener(); };
  controller.reset(); controller.bind(options);
  return {
    controller, options, listeners, fire,
    setIdle(value: boolean) { idle = value; },
    setPending(value: boolean) { pending = value; },
    get readyEvents() { return readyEvents; },
    get idleEvents() { return idleEvents; },
  };
}

describe('map current readiness', () => {
  it('waits through initial binding and recognizes already-ready peers once', async () => {
    const controller = new MapReadiness();
    controller.reset();
    const ready = outcome(controller.whenStyleReady());
    let count = 0;
    controller.bind({ subscribe: () => () => undefined, restore: () => undefined,
      isStyleReady: () => true, isIdle: () => true, ownerPending: () => false,
      onStyleReady: () => { count += 1; }, onIdle: () => undefined });
    await settled(ready);
    expect(ready.error).to.equal(undefined);
    expect(count).to.equal(1);
    await controller.whenIdle();
    controller.cancel();
  });

  it('ignores early idle and awaits asynchronous restoration', async () => {
    const work = deferred();
    const h = scriptedReadiness({ restore: () => work.promise });
    const ready = outcome(h.controller.whenStyleReady());
    const idle = outcome(h.controller.whenIdle());
    h.fire('style-ready'); h.fire('idle');
    await Promise.resolve();
    expect(ready.settled).to.equal(false);
    work.resolve(); await settled(ready);
    expect(idle.settled).to.equal(false);
    h.setIdle(true); h.fire('idle'); await settled(idle);
    expect(h.readyEvents).to.equal(1); expect(h.idleEvents).to.equal(1);
    h.controller.cancel();
  });

  it('waits for owner work started between restoration and public readiness publication', async () => {
    const work = deferred();
    const h = scriptedReadiness({ restore: () => work.promise });
    h.fire('style-ready');
    const ready = outcome(h.controller.whenStyleReady());
    await Promise.resolve();
    work.resolve(); h.setPending(true);
    await Promise.resolve(); await Promise.resolve(); await Promise.resolve();
    expect(ready.settled).to.equal(false); expect(h.readyEvents).to.equal(0);
    h.setPending(false); h.controller.check(); await settled(ready);
    expect(h.readyEvents).to.equal(1);
    h.controller.cancel();
  });

  it('retains idle observation and invalidates old evidence for later camera and source work', async () => {
    const h = scriptedReadiness();
    h.fire('style-ready'); await h.controller.whenStyleReady();
    h.setIdle(true); h.fire('idle'); await h.controller.whenIdle();
    expect(h.listeners.get('idle')?.size).to.equal(1);
    h.setIdle(false); h.fire('busy');
    const camera = outcome(h.controller.whenIdle());
    await Promise.resolve(); expect(camera.settled).to.equal(false);
    h.setIdle(true); h.fire('idle'); await settled(camera);
    h.setPending(true); h.controller.invalidate();
    const source = outcome(h.controller.whenIdle());
    h.fire('idle'); await Promise.resolve(); expect(source.settled).to.equal(false);
    h.setPending(false); h.setIdle(false); h.controller.check();
    await Promise.resolve(); expect(source.settled).to.equal(false);
    h.setIdle(true); h.fire('idle'); await settled(source);
    expect(h.idleEvents).to.equal(3);
    h.controller.cancel();
    expect([...h.listeners.values()].reduce((sum, value) => sum + value.size, 0)).to.equal(0);
  });

  it('requires a fresh peer idle when an old peer has no idle probe', async () => {
    const h = scriptedReadiness({ isIdle: undefined });
    h.fire('style-ready'); await h.controller.whenStyleReady();
    h.fire('idle'); await h.controller.whenIdle();
    h.controller.invalidate();
    const next = outcome(h.controller.whenIdle());
    await Promise.resolve(); expect(next.settled).to.equal(false);
    h.fire('idle'); await settled(next);
    h.controller.cancel();
  });

  it('aborts A and B, ignores old failures and publishes only C', async () => {
    const first = deferred();
    const h = scriptedReadiness({ restore: () => first.promise });
    const a = outcome(h.controller.whenStyleReady());
    h.fire('style-ready'); await Promise.resolve();
    const oldError = [...h.listeners.get('error')!];
    h.controller.reset(); h.controller.bind({ ...h.options, restore: () => undefined });
    const b = outcome(h.controller.whenStyleReady());
    h.controller.reset(); h.controller.bind({ ...h.options, restore: () => undefined });
    const c = outcome(h.controller.whenStyleReady());
    oldError.forEach(listener => listener()); first.reject(new Error('obsolete payload'));
    h.fire('style-ready'); await settled(a); await settled(b); await settled(c);
    expect((a.error as Error).name).to.equal('AbortError');
    expect((b.error as Error).name).to.equal('AbortError');
    expect(c.error).to.equal(undefined); expect(h.readyEvents).to.equal(1);
    h.controller.cancel();
  });

  it('sanitizes a current failure even after first idle and releases subscriptions', async () => {
    const h = scriptedReadiness();
    h.fire('style-ready'); await h.controller.whenStyleReady();
    h.setIdle(true); h.fire('idle'); await h.controller.whenIdle();
    h.controller.invalidate(); h.setIdle(false);
    const idle = outcome(h.controller.whenIdle());
    h.fire('error'); await settled(idle);
    expect((idle.error as Error).name).to.equal('MapReadinessError');
    expect((idle.error as Error).message).to.equal('Map readiness failed.');
    expect([...h.listeners.values()].reduce((sum, value) => sum + value.size, 0)).to.equal(0);
    h.controller.cancel();
  });

  it('does not settle an idle callback that starts new work', async () => {
    let calls = 0;
    const h = scriptedReadiness({ onIdle: () => {
      calls += 1;
      if (calls === 1) { h.setIdle(false); h.controller.invalidate(); }
    } });
    h.fire('style-ready'); await h.controller.whenStyleReady();
    const idle = outcome(h.controller.whenIdle());
    h.setIdle(true); h.fire('idle'); await Promise.resolve(); await Promise.resolve();
    expect(idle.settled).to.equal(false);
    h.setIdle(true); h.fire('idle'); await settled(idle);
    expect(calls).to.equal(2);
    h.controller.cancel();
  });

  it('does not report an old failure when aborting restoration starts a newer generation', async () => {
    let errors = 0;
    let freshReady = 0;
    const work = deferred();
    const h = scriptedReadiness({
      restore: signal => {
        signal.addEventListener('abort', () => {
          h.controller.reset();
          h.controller.bind({ ...h.options, restore: () => undefined, isStyleReady: () => true,
            onStyleReady: () => { freshReady += 1; } });
        }, { once: true });
        return work.promise;
      },
      onError: () => { errors += 1; },
    });
    h.fire('style-ready'); await Promise.resolve();
    h.controller.fail();
    await h.controller.whenStyleReady();
    expect(errors).to.equal(0); expect(freshReady).to.equal(1);
    h.controller.cancel(); work.resolve();
  });

  it('aborts a ready callback that starts another style and disconnect waiters', async () => {
    const h = scriptedReadiness({ onStyleReady: () => { h.controller.reset(); } });
    const ready = outcome(h.controller.whenStyleReady());
    h.fire('style-ready'); await settled(ready);
    expect((ready.error as Error).name).to.equal('AbortError');
    const reconnect = outcome(h.controller.whenStyleReady());
    h.controller.cancel(); await settled(reconnect);
    expect((reconnect.error as Error).name).to.equal('AbortError');
  });
});

class ReadinessMap extends HarnessControlMap {}

let restoreEnv: (() => void) | undefined;
const POINTS = { type: 'FeatureCollection' as const, features: [
  { type: 'Feature' as const, properties: {}, geometry: { type: 'Point' as const, coordinates: [1, 2] } },
] };

async function mount(configure?: (element: LyraMap) => void) {
  const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
  const element = document.createElement('lr-map') as LyraMap;
  element.mapStyle = LYRA_MAP_EMPTY_STYLE;
  (element as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => ({ Map: ReadinessMap });
  configure?.(element); wrapper.append(element);
  await waitUntil(() => element.map !== undefined, 'map did not initialize');
  await element.updateComplete;
  return { element, peer: element.map as unknown as ReadinessMap, wrapper };
}

async function load(element: LyraMap, peer: ReadinessMap) {
  peer.ready = true; peer.fire('load'); await element.whenStyleReady();
}

describe('lr-map public readiness', () => {
  // Exercises the steady state after the on-demand runtime has loaded; map-lazy-runtimes.test.ts covers the loading itself.
  before(() => loadMapOwnedFeatureRuntime());
  beforeEach(() => {
    ReadinessMap.initialReady = false; ReadinessMap.prepare = undefined;
    restoreEnv = installMapTestEnv();
  });
  afterEach(() => {
    fixtureCleanup();
    restoreEnv?.(); restoreEnv = undefined;
  });

  it('only fails style changes for a context that stays lost past the notice deadline', async function () {
    this.timeout(15000);
    const recovered = await mount(el => { el.dataLayers = [{ sourceId: 'points', geojson: POINTS }]; });
    const { element, peer } = await mount(el => { el.strings = { mapWebglUnavailable: 'Graphics unavailable' }; });
    await load(element, peer);

    // Restoration can arrive while a peer handles cancellation, before the loss notice is armed.
    recovered.peer.prepareFeatures = (_requirements: unknown, options?: { signal?: AbortSignal }) => {
      options?.signal?.addEventListener('abort', () => recovered.peer.fire('webglcontextrestored'), { once: true });
      return Promise.resolve();
    };
    recovered.peer.ready = true;
    recovered.peer.fire('load');
    recovered.peer.ready = false;
    recovered.peer.fire('webglcontextlost');
    recovered.peer.ready = true;
    recovered.peer.fire('style.load');
    await recovered.element.whenStyleReady();

    // The later loss also gives the first map's notice time to run.
    peer.ready = false;
    peer.fire('webglcontextlost');
    const pending = outcome(element.whenStyleReady());
    const notice = () => element.shadowRoot!.querySelector('[part="error"]')?.textContent;
    await waitUntil(() => notice()?.includes('Graphics unavailable') === true, 'missing loss notice', { timeout: 8000 });
    expect((pending.error as Error)?.name).to.equal('MapReadinessError');
    recovered.peer.idle = true;
    await recovered.element.whenIdle();
    expect(recovered.element.shadowRoot!.querySelectorAll('[part="error"]').length).to.equal(0);

    element.mapStyle = { version: 8, sources: {}, layers: [], name: 'Replacement' };
    const replacement = outcome(element.whenStyleReady());
    await element.updateComplete;
    await settled(replacement);
    expect((replacement.error as Error)?.name).to.equal('MapReadinessError');
    peer.fire('webglcontextrestored');
    await element.whenStyleReady();
    await element.updateComplete;
    expect(notice()).to.equal(undefined);
    expect(peer.removed).to.equal(false);
  });

  it('publishes a load received during a same-task move before reporting idle', async () => {
    const { element, peer, wrapper } = await mount();
    const events: string[] = [];
    element.addEventListener('lr-map-style-load', () => {
      element.remove();
      peer.fire('load');
      wrapper.append(element);
      events.push('moved');
    }, { once: true });
    element.addEventListener('lr-map-load', () => events.push('load'));
    element.addEventListener('lr-map-idle', () => events.push('idle'));
    peer.ready = true;
    peer.idle = true;
    peer.fire('style.load');
    await element.whenStyleReady();
    expect(events).to.deep.equal(['moved', 'load', 'idle']);
    peer.fire('load');
    expect(events).to.deep.equal(['moved', 'load', 'idle']);
  });

  it('keeps waits pending through a context loss and ignores obsolete idle events', async () => {
    const { element, peer } = await mount();
    await load(element, peer);
    peer.idle = false;
    const waiting = outcome(element.whenIdle());
    peer.ready = false;
    peer.fire('webglcontextlost');
    const ready = outcome(element.whenStyleReady());
    peer.idle = true;
    peer.fire('idle');
    await element.updateComplete;
    await Promise.resolve();
    expect([waiting.settled, ready.settled]).to.deep.equal([false, false]);
    peer.idle = false;
    peer.fire('webglcontextrestored');
    peer.ready = true;
    peer.fire('style.load');
    await settled(ready);
    expect(ready.error).to.equal(undefined);
    expect(waiting.settled).to.equal(false);
    peer.idle = true;
    peer.fire('idle');
    await settled(waiting);
    expect(waiting.error).to.equal(undefined);
  });

  it('defers style replacements until context restoration and applies only the latest style', async () => {
    const { element, peer } = await mount();
    await load(element, peer);
    const styles: unknown[] = [];
    const setStyle = peer.setStyle.bind(peer);
    peer.setStyle = (style?: unknown) => { styles.push(style); return setStyle(); };
    peer.ready = false;
    peer.fire('webglcontextlost');
    element.mapStyle = { version: 8, sources: {}, layers: [] };
    await element.updateComplete;
    const first = outcome(element.whenStyleReady());
    const next = { version: 8 as const, sources: {}, layers: [{ id: 'new', type: 'background' }] };
    element.mapStyle = next;
    await element.updateComplete;
    await settled(first);
    expect((first.error as Error)?.name).to.equal('AbortError');
    expect(styles.length).to.equal(0);
    const ready = outcome(element.whenStyleReady());
    peer.fire('webglcontextrestored');
    await settled(ready);
    expect(ready.error).to.equal(undefined);
    expect(styles).to.deep.equal([next]);
  });

  it('restarts a replacement whose preparation was interrupted by a lost context', async () => {
    const { element, peer } = await mount();
    await load(element, peer);
    const styles: unknown[] = [];
    const setStyle = peer.setStyle.bind(peer);
    peer.setStyle = (style?: unknown) => { styles.push(style); return setStyle(); };
    peer.synchronousStyle = false;
    const next = { version: 8 as const, sources: {}, layers: [{ id: 'later', type: 'background' }] };
    element.mapStyle = next;
    await element.updateComplete;
    expect(styles.length).to.equal(1);
    const ready = outcome(element.whenStyleReady());
    peer.fire('webglcontextlost');
    peer.ready = true;
    peer.fire('webglcontextrestored');
    expect(styles).to.deep.equal([next, next]);
    peer.ready = true;
    peer.fire('style.load');
    await settled(ready);
    expect(ready.error).to.equal(undefined);
  });

  it('lets a style assigned in the restore task own the next readiness wait', async () => {
    const { element, peer } = await mount();
    await load(element, peer);
    const styles: unknown[] = [];
    const setStyle = peer.setStyle.bind(peer);
    peer.setStyle = (style?: unknown) => { styles.push(style); return setStyle(); };
    peer.fire('webglcontextlost');
    element.mapStyle = { version: 8, sources: {}, layers: [] };
    await element.updateComplete;
    const next = { version: 8 as const, sources: {}, layers: [{ id: 'last', type: 'background' }] };
    element.mapStyle = next;
    const ready = outcome(element.whenStyleReady());
    peer.fire('webglcontextrestored');
    await element.updateComplete;
    await settled(ready);
    expect(ready.error).to.equal(undefined);
    expect(styles).to.deep.equal([next]);
  });

  it('keeps a loaded map through a second loss before the restored style loads', async () => {
    let loads = 0;
    const { element, peer } = await mount(el => el.addEventListener('lr-map-load', () => { loads++; }));
    Object.defineProperty(peer, 'prepareFeatures', { value: undefined });
    await load(element, peer);
    expect(loads).to.equal(1);
    peer.ready = false;
    peer.fire('webglcontextlost');
    const ready = outcome(element.whenStyleReady());
    peer.fire('webglcontextrestored');
    peer.fire('webglcontextlost');
    peer.fire('webglcontextrestored');
    const original = console.error;
    let errors = 0;
    console.error = (...args: unknown[]) => {
      if (args[0] === 'lr-map:') errors++;
      else Reflect.apply(original, console, args);
    };
    try {
      peer.fire('error', { error: new Error('tile request failed'), sourceId: 'basemap', tile: {} });
    } finally { console.error = original; }
    expect(errors).to.equal(1);
    peer.ready = true;
    peer.fire('style.load');
    await settled(ready);
    expect(ready.error).to.equal(undefined);
    expect(peer.removed).to.equal(false);
    expect(loads).to.equal(1);
  });

  it('replaces an interrupted object style and waits for its own style.load after recovery', async () => {
    const { element, peer } = await mount();
    Object.defineProperty(peer, 'prepareFeatures', { value: undefined });
    await load(element, peer);
    const calls: unknown[] = [];
    peer.setStyle = (style?: unknown, options?: unknown) => {
      calls.push([style, options]);
      // The peer can report the restored snapshot ready while it prepares the replacement.
      peer.ready = calls.length > 1;
      return peer;
    };
    const next = { version: 8 as const, sources: {}, layers: [], name: 'new basemap' };
    element.mapStyle = next;
    await element.updateComplete;
    const ready = outcome(element.whenStyleReady());
    peer.fire('webglcontextlost');
    peer.fire('webglcontextrestored');
    await element.updateComplete;
    expect(calls).to.deep.equal([[next, undefined], [next, { diff: false }]]);
    expect(ready.settled).to.equal(false);
    peer.fire('style.load');
    await settled(ready);
    expect(ready.error).to.equal(undefined);
  });

  it('delivers the only peer load after the context and style recover', async () => {
    let loads = 0;
    const { element, peer } = await mount(el => el.addEventListener('lr-map-load', () => { loads++; }));
    Object.defineProperty(peer, 'prepareFeatures', { value: undefined });
    peer.fire('webglcontextlost');
    peer.fire('load');
    expect(loads).to.equal(0);
    peer.fire('webglcontextrestored');
    expect(loads).to.equal(0);
    peer.ready = true;
    peer.fire('style.load');
    await element.whenStyleReady();
    await element.updateComplete;
    expect(loads).to.equal(1);
    peer.fire('style.load');
    expect(loads).to.equal(1);
  });

  it('retains the initial load wait through loss and aborts recovery on disconnect', async () => {
    const { element, peer } = await mount();
    const ready = outcome(element.whenStyleReady());
    peer.fire('webglcontextlost');
    peer.fire('load');
    await element.updateComplete;
    await Promise.resolve();
    expect(ready.settled).to.equal(false);
    peer.ready = true;
    peer.fire('webglcontextrestored');
    peer.fire('load');
    await settled(ready);
    expect(ready.error).to.equal(undefined);
    peer.fire('webglcontextlost');
    const pending = outcome(element.whenIdle());
    element.remove();
    await settled(pending);
    expect((pending.error as Error)?.name).to.equal('AbortError');
    peer.fire('webglcontextrestored');
    expect(element.map === undefined).to.equal(true);
  });

  it('starts native preparation synchronously on load while style publication waits for completion', async () => {
    const pending = deferred(); let calls = 0; let ready = 0;
    ReadinessMap.prepare = () => { calls++; return pending.promise; };
    const { element, peer } = await mount(el => { el.dataLayers = [{ sourceId: 'points', geojson: POINTS }];
      el.addEventListener('lr-map-style-load', () => { ready++; }); });
    peer.ready = true; peer.fire('load');
    expect(calls).to.equal(1); expect(peer.layers.size).to.equal(0); expect(ready).to.equal(0);
    peer.fire('style.load'); expect(calls).to.equal(1);
    pending.resolve(); await element.whenStyleReady(); expect(ready).to.equal(1);
  });

  it('preserves synchronous load publication for an event-only native peer with unset owned options', async () => {
    let loads = 0;
    const { element, peer, wrapper } = await mount(el => el.addEventListener('lr-map-load', () => { loads++; }));
    Object.defineProperty(peer, 'prepareFeatures', { value: undefined });
    peer.ready = true; peer.fire('load'); expect(loads).to.equal(1);
    peer.fire('load'); expect(loads).to.equal(1);
    element.remove(); await Promise.resolve(); wrapper.append(element); await waitUntil(() => element.map !== undefined);
    const replacement = element.map as unknown as ReadinessMap;
    Object.defineProperty(replacement, 'prepareFeatures', { value: undefined });
    replacement.ready = true; replacement.fire('load'); expect(loads).to.equal(2);
    await element.whenStyleReady();
  });

  it('keeps an already-ready initialization failure visible after synchronous restoration fails', async () => {
    ReadinessMap.initialReady = true;
    const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
    const element = document.createElement('lr-map') as LyraMap;
    element.mapStyle = LYRA_MAP_EMPTY_STYLE;
    element.overlays = { sources: [{ id: 'invalid', source: { type: 'geojson', data: () => undefined } }] };
    element.strings = { mapInitializationFailed: 'Map restoration unavailable' };
    let observations = 0; let peer: ReadinessMap | undefined;
    const seam = element as unknown as { loadLibrary: () => Promise<unknown> };
    seam.loadLibrary = async () => ({ Map: class extends ReadinessMap {
      constructor(options: Record<string, unknown>) { super(options); this.idle = true; peer = this; }
    } });
    element['session'].engine['observeMapAllocation'] = () => { observations++; };
    wrapper.append(element);
    await waitUntil(() => element.shadowRoot?.querySelector('[part="error"]') !== null && element.shadowRoot?.querySelector('[part="error"]') !== undefined);
    await element.updateComplete;
    expect(element.map === undefined).to.equal(true);
    expect(peer?.removed).to.equal(true); expect(observations).to.equal(0);
    expect(element.shadowRoot?.querySelector('[part="error"]')?.textContent).to.include('Map restoration unavailable');
  });

  it('does not substitute a loaded-state probe for the native load event', async () => {
    let loads = 0;
    const { element, peer } = await mount(el => {
      el.addEventListener('lr-map-load', () => { loads++; });
      (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => ({ Map: class extends ReadinessMap {
        constructor(options: Record<string, unknown>) { super(options); this.ready = true; this.idle = true; }
      } });
    });
    await element.whenStyleReady(); expect(loads).to.equal(0);
    peer.fire('load'); expect(loads).to.equal(1);
    peer.fire('load'); expect(loads).to.equal(1);
  });

  it('handles constructor-ready state, synchronous style swaps and exactly one ready event per style', async () => {
    ReadinessMap.initialReady = true;
    const events: number[] = [];
    const { element, peer } = await mount(el => el.addEventListener('lr-map-style-load', event => {
      events.push((event as CustomEvent<{ generation: number }>).detail.generation);
    }));
    await element.whenStyleReady();
    peer.fire('load'); peer.fire('style.load'); await Promise.resolve();
    expect(events.length).to.equal(1);
    element.mapStyle = { version: 8, sources: {}, layers: [] };
    await element.whenStyleReady();
    expect(events.length).to.equal(2); expect(events[1]!).to.be.greaterThan(events[0]!);
    peer.idle = true; peer.fire('idle'); await element.whenIdle();
  });

  it('awaits real feature preparation and follows a newer same-style data request', async () => {
    const first = deferred(); const second = deferred(); let calls = 0;
    ReadinessMap.prepare = () => (++calls === 1 ? first.promise : second.promise);
    const { element, peer } = await mount(el => { el.dataLayers = [{ sourceId: 'a', geojson: POINTS }]; });
    peer.ready = true; peer.fire('load');
    const ready = outcome(element.whenStyleReady());
    await waitUntil(() => calls === 1);
    element.dataLayers = [{ sourceId: 'b', geojson: POINTS }]; await element.updateComplete;
    await waitUntil(() => calls === 2);
    peer.idle = true; peer.fire('idle'); first.resolve();
    await Promise.resolve(); expect(ready.settled).to.equal(false);
    second.resolve(); await settled(ready);
    expect(ready.error).to.equal(undefined); expect(peer.sources.size).to.equal(1);
    const idle = outcome(element.whenIdle()); await Promise.resolve(); expect(idle.settled).to.equal(false);
    peer.idle = true; peer.fire('idle'); await settled(idle);
  });

  it('waits again after the initial idle for camera and incremental source updates', async () => {
    let idleEvents = 0;
    const { element, peer } = await mount(el => {
      el.dataLayers = [{ sourceId: 'points', geojson: POINTS }];
      el.addEventListener('lr-map-idle', () => { idleEvents += 1; });
    });
    await load(element, peer); peer.idle = true; peer.fire('idle'); await element.whenIdle();
    element.jumpTo({ center: [4, 5] });
    const camera = outcome(element.whenIdle()); await Promise.resolve(); expect(camera.settled).to.equal(false);
    peer.idle = true; peer.fire('idle'); await settled(camera);
    element.dataLayers = [{ sourceId: 'points', geojson: { ...POINTS, features: [] } }];
    const source = outcome(element.whenIdle());
    await element.updateComplete; await Promise.resolve(); expect(source.settled).to.equal(false);
    peer.idle = true; peer.fire('idle'); await settled(source);
    expect(idleEvents).to.equal(3);
    expect(element.updateSourceData('points', { removeAll: true })).to.equal(true);
    const incremental = outcome(element.whenIdle());
    await Promise.resolve(); expect(incremental.settled).to.equal(false);
    peer.idle = true; peer.fire('idle'); await settled(incremental);
    expect(idleEvents).to.equal(4);
  });

  it('aborts rapid styles and old callbacks, then reconnects with fresh promises', async () => {
    const { element, peer, wrapper } = await mount(); await load(element, peer);
    peer.synchronousStyle = false;
    element.mapStyle = { version: 8, sources: {}, layers: [] }; await element.updateComplete;
    const a = outcome(element.whenStyleReady());
    const oldCallbacks = [...(peer.listeners.get('error') ?? [])];
    element.mapStyle = { version: 8, sources: {}, layers: [] }; await element.updateComplete;
    const b = outcome(element.whenStyleReady());
    element.mapStyle = { version: 8, sources: {}, layers: [] }; await element.updateComplete;
    const c = outcome(element.whenStyleReady());
    oldCallbacks.forEach(callback => callback({ error: new Error('obsolete') }));
    peer.ready = true; peer.fire('style.load');
    await settled(a); await settled(b); await settled(c);
    expect((a.error as Error).name).to.equal('AbortError'); expect((b.error as Error).name).to.equal('AbortError');
    expect(c.error).to.equal(undefined);
    const idle = outcome(element.whenIdle()); element.remove(); await settled(idle);
    expect((idle.error as Error).name).to.equal('AbortError'); expect(peer.listeners.size).to.equal(0);
    wrapper.append(element);
    const again = outcome(element.whenStyleReady());
    await waitUntil(() => element.map !== undefined);
    const replacement = element.map as unknown as ReadinessMap;
    replacement.ready = true; replacement.fire('load'); await settled(again);
    expect(again.error).to.equal(undefined); expect(replacement === peer).to.equal(false);
  });

  it('publishes native map load once when a later peer listener queues a non-data update', async () => {
    let loads = 0;
    const { element, peer } = await mount(el => el.addEventListener('lr-map-load', () => { loads += 1; }));
    peer.ready = true; peer.fire('style.load'); await element.whenStyleReady();
    expect(loads).to.equal(0);
    peer.on('load', () => { element.zoom = 4; });
    peer.fire('load');
    await element.updateComplete;
    await waitUntil(() => loads === 1, 'native map load was lost during a pending update');
    peer.fire('load'); await element.updateComplete; await Promise.resolve();
    expect(loads).to.equal(1);
  });

  it('makes captured old readiness callbacks inert on a legacy peer without off', async () => {
    let readyEvents = 0;
    const { element, peer } = await mount(el => el.addEventListener('lr-map-style-load', () => { readyEvents += 1; }));
    await load(element, peer);
    Object.defineProperty(peer, 'off', { configurable: true, value: undefined });
    const oldErrors = [...(peer.listeners.get('error') ?? [])];
    const oldStyles = [...(peer.listeners.get('style.load') ?? [])];
    element.mapStyle = { version: 8, sources: {}, layers: [] };
    await element.whenStyleReady(); expect(readyEvents).to.equal(2);
    const idle = outcome(element.whenIdle());
    oldErrors.forEach(callback => callback({ error: new Error('obsolete callback') }));
    await Promise.resolve(); expect(idle.settled).to.equal(false);
    peer.idle = true; peer.fire('idle'); await settled(idle);
    element.remove();
    oldStyles.forEach(callback => callback({}));
    await Promise.resolve(); expect(readyEvents).to.equal(2);
  });

  it('does not publish idle or settle an old style from a reentrant style-ready listener', async () => {
    let readyEvents = 0;
    const { element, peer } = await mount(el => el.addEventListener('lr-map-style-load', () => {
      readyEvents += 1;
      if (readyEvents === 1) el.mapStyle = { version: 8, sources: {}, layers: [] };
    }));
    const first = outcome(element.whenStyleReady());
    peer.ready = true; peer.fire('load'); await settled(first);
    expect((first.error as Error).name).to.equal('AbortError');
    await element.whenStyleReady(); expect(readyEvents).to.equal(2);
    peer.idle = true; peer.fire('idle'); await element.whenIdle();
  });

  it('waits through an idle listener that starts a new camera move', async () => {
    const { element, peer } = await mount(); await load(element, peer);
    let events = 0;
    element.addEventListener('lr-map-idle', () => {
      events += 1;
      if (events === 1) element.jumpTo({ center: [8, 9] });
    });
    const idle = outcome(element.whenIdle());
    peer.idle = true; peer.fire('idle');
    await waitUntil(() => events === 1); expect(idle.settled).to.equal(false);
    peer.idle = true; peer.fire('idle'); await settled(idle);
    expect(events).to.equal(2);
  });

  it('sanitizes a preparation rejection and ignores its stale predecessor', async () => {
    const first = deferred(); const second = deferred(); let calls = 0;
    ReadinessMap.prepare = () => (++calls === 1 ? first.promise : second.promise);
    const { element, peer } = await mount();
    peer.ready = true; peer.fire('load'); await waitUntil(() => calls === 1);
    const old = outcome(element.whenStyleReady());
    element.mapStyle = { version: 8, sources: {}, layers: [] }; await element.updateComplete;
    const current = outcome(element.whenStyleReady());
    await waitUntil(() => calls === 2);
    first.reject(new Error('obsolete preparation')); await Promise.resolve();
    expect(current.settled).to.equal(false);
    second.reject(new Error('private preparation payload')); await settled(current); await settled(old);
    expect((old.error as Error).name).to.equal('AbortError');
    expect((current.error as Error).message).to.equal('Map readiness failed.');
  });

  it('rejects later idle waits on a tile error without removing a rendered map', async () => {
    const { element, peer } = await mount(); await load(element, peer);
    peer.idle = true; peer.fire('idle'); await element.whenIdle();
    peer.idle = false; peer.fire('dataloading');
    const idle = outcome(element.whenIdle());
    const diagnostic = new Error('tile request failed');
    const originalError = console.error; let diagnostics = 0;
    console.error = (...args: unknown[]) => {
      if (args.length === 2 && args[0] === 'lr-map:' && args[1] === diagnostic) { diagnostics++; return; }
      Reflect.apply(originalError, console, args);
    };
    try { peer.fire('error', { error: diagnostic }); await settled(idle); }
    finally { console.error = originalError; }
    expect(diagnostics).to.equal(1);
    expect((idle.error as Error).name).to.equal('MapReadinessError');
    expect(peer.removed).to.equal(false);
    element.mapStyle = { version: 8, sources: {}, layers: [] };
    await element.whenStyleReady();
    peer.idle = true; peer.fire('idle'); await element.whenIdle();
  });

  for (const failure of ['style', 'sprite', 'tile'] as const) {
    it(`keeps a loaded map alive through a ${failure} error reported during a basemap swap`, async () => {
      let loads = 0;
      const { element, peer } = await mount(el => {
        el.addEventListener('lr-map-load', () => { loads += 1; });
        el.strings = { mapInitializationFailed: 'Basemap unavailable' };
      });
      await load(element, peer); await waitUntil(() => loads === 1, 'map loaded');
      const originalError = console.error; let diagnostics = 0;
      console.error = (...args: unknown[]) => {
        if (args[0] === 'lr-map:') { diagnostics++; return; }
        Reflect.apply(originalError, console, args);
      };
      try {
        peer.synchronousStyle = false;
        element.mapStyle = { version: 8, sources: {}, layers: [], name: `${failure} swap` };
        await element.updateComplete;
        const ready = outcome(element.whenStyleReady());
        // A sprite or glyph fails after its style has loaded; a tile names its source.
        if (failure === 'sprite') { peer.ready = true; peer.fire('style.load'); }
        peer.fire('error', failure === 'tile'
          ? { error: new Error('tile request failed'), sourceId: 'basemap', tile: {} }
          : { error: new Error(`${failure} request failed`) });
        await element.updateComplete; await new Promise(resolve => setTimeout(resolve, 0)); await element.updateComplete;
        expect(diagnostics).to.equal(1);
        expect(peer.removed, 'the engine is kept').to.equal(false);
        expect(element.map === (peer as unknown), 'the public map is kept').to.equal(true);
        expect(element.shadowRoot!.querySelector('[part="error"]') === null, 'no initialization failure').to.equal(true);
        if (failure === 'style') {
          await settled(ready);
          expect((ready.error as Error).name).to.equal('MapReadinessError');
          await waitUntil(() => element.shadowRoot!.querySelector('[part="configuration-error"]')?.textContent?.includes('Basemap unavailable') === true,
            'recoverable feedback is shown');
          // A later basemap recovers the same engine.
          peer.synchronousStyle = true;
          element.mapStyle = { version: 8, sources: {}, layers: [], name: 'recovered' };
          await element.whenStyleReady();
        } else {
          if (failure === 'tile') { peer.ready = true; peer.fire('style.load'); }
          await settled(ready);
          expect(ready.error).to.equal(undefined);
        }
        await element.updateComplete;
        expect(element.shadowRoot!.querySelector('[part="configuration-error"]') === null, 'feedback clears once a style loads').to.equal(true);
        expect(element.map === (peer as unknown)).to.equal(true);
        expect(loads).to.equal(1);
      } finally { console.error = originalError; }
    });
  }

  it('still fails initialization when the engine reports an error before its first style loads', async () => {
    const { element, peer } = await mount();
    const ready = outcome(element.whenStyleReady());
    const originalError = console.error;
    console.error = (...args: unknown[]) => { if (args[0] !== 'lr-map:') Reflect.apply(originalError, console, args); };
    try { peer.fire('error', { error: new Error('style request failed') }); await settled(ready); }
    finally { console.error = originalError; }
    await waitUntil(() => element.shadowRoot!.querySelector('[part="error"]') !== null, 'initialization failure shown');
    expect(peer.removed).to.equal(true);
  });

  it('rejects current peer failures with a stable error rather than peer message text', async () => {
    const { element, peer } = await mount();
    const ready = outcome(element.whenStyleReady());
    peer.fire('error', { error: new Error('sensitive peer payload') }); await settled(ready);
    expect((ready.error as Error).name).to.equal('MapReadinessError');
    expect((ready.error as Error).message).to.equal('Map readiness failed.');
  });
});

describe('map current readiness boundaries', () => {
  const optionsWith = (overrides: Partial<MapReadinessOptions> = {}): MapReadinessOptions => ({
    subscribe: () => () => undefined, restore: () => undefined, isStyleReady: () => false, ownerPending: () => false,
    onStyleReady: () => undefined, onIdle: () => undefined, ...overrides,
  });

  it('rejects waits when no style is pending and ignores a bind without one', async () => {
    const controller = new MapReadiness(); let subscriptions = 0;
    controller.bind(optionsWith({ subscribe: () => { subscriptions++; return () => undefined; } }));
    expect(subscriptions).to.equal(0);
    const waits = [outcome(controller.whenStyleReady()), outcome(controller.whenIdle())];
    for (const state of waits) {
      await settled(state);
      expect((state.error as Error).name).to.equal('AbortError');
    }
  });

  it('binds a pending style once and never after it failed', () => {
    const controller = new MapReadiness(); let subscriptions = 0;
    const options = optionsWith({ subscribe: () => { subscriptions++; return () => undefined; } });
    controller.reset(); controller.bind(options);
    const bound = subscriptions;
    expect(bound).to.be.greaterThan(0);
    controller.bind(options);
    expect(subscriptions).to.equal(bound);
    controller.reset(); controller.fail(); controller.bind(options);
    expect(subscriptions).to.equal(bound);
    controller.cancel();
  });

  it('fails a style whose error is already reported while its listeners are installed', async () => {
    const controller = new MapReadiness(); const installed: string[] = [], removed: string[] = []; let errors = 0;
    controller.reset();
    const ready = outcome(controller.whenStyleReady());
    controller.bind(optionsWith({
      subscribe(event, listener) { installed.push(event); if (event === 'error') listener(); return () => { removed.push(event); }; },
      onError: () => { errors++; },
    }));
    await settled(ready);
    expect((ready.error as Error).name).to.equal('MapReadinessError');
    expect(installed).to.deep.equal(['error']); expect(removed).to.deep.equal(['error']); expect(errors).to.equal(1);
    controller.cancel();
  });

  it('fails a style when the peer refuses a subscription, without exposing its message', async () => {
    const controller = new MapReadiness(); let errors = 0;
    controller.reset();
    const ready = outcome(controller.whenStyleReady());
    controller.bind(optionsWith({ subscribe(event) { if (event === 'busy') throw new Error('native detail'); return () => undefined; }, onError: () => { errors++; } }));
    await settled(ready);
    expect((ready.error as Error).message).to.equal('Map readiness failed.'); expect(errors).to.equal(1);
    controller.cancel();
  });

  it('fails without leaking the message when an owner callback throws', async () => {
    const h = scriptedReadiness({ onStyleReady: () => { throw new Error('owner detail'); } });
    const ready = outcome(h.controller.whenStyleReady());
    h.fire('style-ready'); await settled(ready);
    expect((ready.error as Error).name).to.equal('MapReadinessError'); expect((ready.error as Error).message).to.equal('Map readiness failed.');
    h.controller.cancel();
  });

  it('withholds idle while the owner starts work during the style-ready publication', async () => {
    const h = scriptedReadiness({ onStyleReady: () => { h.setPending(true); } });
    h.setIdle(true);
    const idle = outcome(h.controller.whenIdle());
    h.fire('style-ready'); await h.controller.whenStyleReady();
    await Promise.resolve(); await Promise.resolve();
    expect(idle.settled).to.equal(false); expect(h.idleEvents).to.equal(0);
    h.setPending(false); h.controller.check(); await settled(idle);
    expect(h.idleEvents).to.equal(1);
    h.controller.cancel();
  });

  it('releases every subscription even when one remover throws', () => {
    const controller = new MapReadiness(); const removed: string[] = [];
    controller.reset();
    controller.bind(optionsWith({ subscribe: (event) => () => { removed.push(event); if (event === 'busy') throw new Error('native detail'); } }));
    expect(() => controller.cancel()).not.to.throw();
    expect(removed).to.include.members(['error', 'busy', 'idle']);
  });

  it('keeps a style started by a subscription remover during the reset that released it', async () => {
    const controller = new MapReadiness(); let nested = false;
    const fresh = optionsWith({ isStyleReady: () => true, isIdle: () => true });
    controller.reset();
    controller.bind(optionsWith({ subscribe: () => () => { if (!nested) { nested = true; controller.reset(); controller.bind(fresh); } } }));
    controller.reset();
    expect(nested).to.equal(true);
    await controller.whenStyleReady();
    await controller.whenIdle();
    controller.cancel();
  });
});
