import { expect, fixture, fixtureCleanup, html, waitUntil } from '@open-wc/testing';
import { ControlMapEngine, FakeAttributionControl, FakeGeolocateControl, FakeMapControl } from '../../../../test/map-control-engine.js';
import { LyraMap, LYRA_MAP_EMPTY_STYLE } from '../../lr-map.js';
import { pendingPromiseObserverCount } from './map-pending-load.js';
void LyraMap;

const originalContext = HTMLCanvasElement.prototype.getContext;

describe('lr-map multi-cycle mount/unmount cleanup', () => {
  beforeEach(() => {
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, id: string, ...rest: unknown[]) {
      return id === 'webgl2' ? {} : originalContext.call(this, id as never, ...(rest as []));
    } as typeof originalContext;
  });

  afterEach(() => {
    fixtureCleanup();
    HTMLCanvasElement.prototype.getContext = originalContext;
  });

  it('detaches pending shared engine-loader subscriptions, observers, and listeners across 20 cycles', async () => {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    // A never-resolving shared promise simulates slow module import during rapid mount/unmount.
    const neverSettlingEngine = new Promise<null>(() => undefined);

    const OriginalIO = window.IntersectionObserver;
    const OriginalRO = window.ResizeObserver;
    const OriginalMO = window.MutationObserver;
    let activeIO = 0;
    let activeRO = 0;
    let activeMO = 0;

    class TrackedIO {
      #connected = false;
      observe(): void { if (!this.#connected) { this.#connected = true; activeIO += 1; } }
      unobserve(): void { /* tracked via disconnect */ }
      disconnect(): void { if (this.#connected) { this.#connected = false; activeIO -= 1; } }
      takeRecords(): IntersectionObserverEntry[] { return []; }
    }
    class TrackedRO {
      #targets = new Set<Element>();
      observe(target: Element): void { if (!this.#targets.has(target)) { this.#targets.add(target); if (this.#targets.size === 1) activeRO += 1; } }
      unobserve(target: Element): void { if (this.#targets.delete(target) && this.#targets.size === 0) activeRO -= 1; }
      disconnect(): void { if (this.#targets.size > 0) { this.#targets.clear(); activeRO -= 1; } }
    }
    class TrackedMO {
      #connected = false;
      observe(): void { if (!this.#connected) { this.#connected = true; activeMO += 1; } }
      disconnect(): void { if (this.#connected) { this.#connected = false; activeMO -= 1; } }
      takeRecords(): MutationRecord[] { return []; }
    }

    const windowAdd = window.addEventListener.bind(window);
    const windowRemove = window.removeEventListener.bind(window);
    const docAdd = document.addEventListener.bind(document);
    const docRemove = document.removeEventListener.bind(document);
    let windowListenerDelta = 0;
    let docListenerDelta = 0;

    window.addEventListener = function (this: Window, ...args: Parameters<Window['addEventListener']>) {
      windowListenerDelta += 1;
      return windowAdd(...args);
    };
    window.removeEventListener = function (this: Window, ...args: Parameters<Window['removeEventListener']>) {
      windowListenerDelta -= 1;
      return windowRemove(...args);
    };
    document.addEventListener = function (this: Document, ...args: Parameters<Document['addEventListener']>) {
      docListenerDelta += 1;
      return docAdd(...args);
    };
    document.removeEventListener = function (this: Document, ...args: Parameters<Document['removeEventListener']>) {
      docListenerDelta -= 1;
      return docRemove(...args);
    };
    Object.defineProperty(window, 'IntersectionObserver', { configurable: true, writable: true, value: TrackedIO });
    Object.defineProperty(window, 'ResizeObserver', { configurable: true, writable: true, value: TrackedRO });
    Object.defineProperty(window, 'MutationObserver', { configurable: true, writable: true, value: TrackedMO });

    const obstacle = document.createElement('div');
    obstacle.style.cssText = 'position:fixed;left:0;top:0;width:80px;height:40px';
    host.append(obstacle);

    const runCycle = async (label: string): Promise<void> => {
      const el = document.createElement('lr-map') as LyraMap;
      el.legend = [{ color: '#0066cc', label: 'Category', pattern: 'solid' }];
      el.legendAvoidElements = [obstacle, { top: 0, right: 40, bottom: 20, left: 0 }];
      el.controlsAvoid = [obstacle];
      el.anchorAvoid = [obstacle];
      (el as unknown as { loadLibrary: () => Promise<null> }).loadLibrary = () => neverSettlingEngine;
      host.append(el);
      await el.updateComplete;
      expect(pendingPromiseObserverCount(neverSettlingEngine), `${label} registered observer`).to.equal(1);
      el.remove();
      // DeferredTeardown runs one microtask after genuine disconnection.
      await Promise.resolve();
      await Promise.resolve();
      expect(pendingPromiseObserverCount(neverSettlingEngine), `${label} detached observer`).to.equal(0);
      expect(el['session'].pendingLoads.pendingCount, `${label} tracker empty`).to.equal(0);
    };

    try {
      // Warm up one-time page-level library singletons before measuring per-cycle retention.
      await runCycle('warmup');
      windowListenerDelta = 0;
      docListenerDelta = 0;

      for (let cycle = 0; cycle < 20; cycle += 1) {
        await runCycle(`cycle ${cycle}`);
      }

      expect(activeIO, 'zero leaked IntersectionObservers').to.equal(0);
      expect(activeRO, 'zero leaked ResizeObservers').to.equal(0);
      expect(activeMO, 'zero leaked MutationObservers').to.equal(0);
      expect(windowListenerDelta, 'zero leaked window listeners').to.equal(0);
      expect(docListenerDelta, 'zero leaked document listeners').to.equal(0);
    } finally {
      window.addEventListener = windowAdd;
      window.removeEventListener = windowRemove;
      document.addEventListener = docAdd;
      document.removeEventListener = docRemove;
      Object.defineProperty(window, 'IntersectionObserver', { configurable: true, writable: true, value: OriginalIO });
      Object.defineProperty(window, 'ResizeObserver', { configurable: true, writable: true, value: OriginalRO });
      Object.defineProperty(window, 'MutationObserver', { configurable: true, writable: true, value: OriginalMO });
    }
  });

  it('clears peer canvas aria-describedby and disposes map instances cleanly across cycles', async () => {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    const canvases: HTMLCanvasElement[] = [];
    let removedCount = 0;

    class DisposableEngine extends ControlMapEngine {
      static override initialReady = true;
      constructor(options: Record<string, unknown>) {
        super(options);
        canvases.push(this.canvas);
        (options['container'] as HTMLElement).append(this.canvas);
      }
      override remove(): void {
        removedCount += 1;
        this.canvas.remove();
        super.remove();
      }
    }

    const sharedPeer = Promise.resolve({
      Map: DisposableEngine,
      NavigationControl: FakeMapControl,
      ScaleControl: FakeMapControl,
      GeolocateControl: FakeGeolocateControl,
      AttributionControl: FakeAttributionControl,
    });

    for (let cycle = 0; cycle < 5; cycle += 1) {
      const el = document.createElement('lr-map') as LyraMap;
      el.style.cssText = 'inline-size:320px;block-size:240px';
      el.engine = 'maplibre';
      el.initialization = 'eager';
      el.mapStyle = LYRA_MAP_EMPTY_STYLE;
      el.controls = { navigation: true, scale: true, attribution: true };
      el.legend = [{ color: '#0066cc', label: 'Series A', pattern: 'solid' }];
      (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () => sharedPeer;
      host.append(el);
      await waitUntil(() => el.map !== undefined);
      await el.updateComplete;
      expect(canvases[cycle]!.getAttribute('aria-describedby')).to.equal('map-legend');
      el.remove();
      await Promise.resolve();
      await Promise.resolve();
      expect(canvases[cycle]!.hasAttribute('aria-describedby')).to.equal(false);
    }

    expect(removedCount).to.equal(5);
    expect(pendingPromiseObserverCount(sharedPeer)).to.equal(0);
  });
});
