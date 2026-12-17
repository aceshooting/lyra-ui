import { fixture, fixtureCleanup, expect, html, waitUntil } from '@open-wc/testing';
import { type PropertyValues } from 'lit';
import '../../lr-map.js';
import { loadMapDataLayerRuntime } from './map-feature-loader.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import '../../../translations/ar.js';
import '../../../translations/fr.js';
import { requireWebgl2 } from '../../../../test/webgl2.js';
import { type TestMapInstance, type LyraMap, setCanvasGetContext, LOCAL_STYLE } from '../../../../test/map-fixtures.js';
import { CATEGORY_LEGEND, legendToggles, interactiveLegendMap } from '../../../../test/map-fixtures.js';

// The private paint seams below run synchronously, so the on-demand projection runtime loads first.
before(() => loadMapDataLayerRuntime());

// maplibre-gl requires a real WebGL2 context; headless Firefox/WebKit don't reliably provide one,
// so any test that needs a map to actually construct goes through requireWebgl2 (test/webgl2.ts):
// it skips there, unless the run requires WebGL2, which turns a missing context into a failure.
// The component's own supportsWebGL2() guard (map.class.ts) is covered separately, below, by
// forcing this same detection to report unsupported regardless of the real engine.
function assertiveAnnouncements(): string[] {
  const sink = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`,
  );
  return sink ? Array.from(sink.children, (child) => child.textContent ?? '') : [];
}

// MapLibre owns WebGL contexts and workers outside the fixture's DOM subtree. Clearing fixtures
// after every test exercises the component's disconnect cleanup before the next map is mounted.
afterEach(() => fixtureCleanup());

// Regression coverage for the lifecycle-optional-peer-missing-fails-silently defect class --
// when the optional peer `maplibre-gl` fails to load, <lr-map engine="maplibre"> must fail closed into a visible,
// accessible error state instead of silently rendering an empty container with no on-page
// indication anything is wrong. Its interrupting announcement belongs in the pre-mounted shared
// light-DOM sink, not in a shadow-root live region.
it('renders a visible, accessible error state instead of a blank container when the maplibre-gl peer fails to load', async () => {
  // Deliberately not using `fixture()` (which connects the element and fires its own real
  // connectedCallback() immediately): `loadLibrary` must be overridden *before* the element ever
  // connects, since connectedCallback() calls it unconditionally and synchronously on connect --
  // same technique box-plot.test.ts uses for the identical "construct detached, stub the loader,
  // then connect" need.
  const el = document.createElement('lr-map') as unknown as LyraMap;
  el.engine = 'maplibre';
  (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () => Promise.resolve(null);
  el.strings = { mapMissingLibrary: 'Map peer is unavailable' };
  document.body.appendChild(el);
  try {
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="error"]') != null,
      'error state never rendered',
      { timeout: 2000 },
    );
    const errorEl = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
    expect(errorEl.getAttribute('role')).to.equal(null);
    expect(errorEl.textContent!.trim()).to.equal('Map peer is unavailable');
    expect(assertiveAnnouncements()).to.deep.equal([errorEl.textContent!.trim()]);
    expect(el.getAttribute('aria-busy')).to.equal('false');
    expect(el.map == null).to.be.true;
    expect(el.shadowRoot!.querySelectorAll('[part="container"]').length).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('lr-skeleton').length).to.equal(0);
  } finally {
    el.remove();
  }
});

it('classifies a rejected optional-peer import the same as an unavailable module', async () => {
  const el = document.createElement('lr-map') as unknown as LyraMap;
  el.engine = 'maplibre';
  (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () =>
    Promise.reject(new Error('network import failure'));
  el.strings = { mapMissingLibrary: 'Map peer is unavailable' };
  document.body.appendChild(el);
  try {
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="error"]') != null,
      'error state never rendered after a rejected peer import',
      { timeout: 2000 },
    );
    const errorEl = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
    expect(errorEl.textContent!.trim()).to.equal('Map peer is unavailable');
    expect(assertiveAnnouncements()).to.deep.equal([errorEl.textContent!.trim()]);
    expect(el.map == null).to.be.true;
  } finally {
    el.remove();
  }
});

it('requires explicit mapStyle without constructing a peer map or making an implicit provider choice', async () => {
  let constructorCalls = 0;
  class NeverConstructedMap {
    constructor() {
      constructorCalls += 1;
    }
  }
  const el = document.createElement('lr-map') as LyraMap;
  el.engine = 'maplibre';
  (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () => Promise.resolve({
    Map: NeverConstructedMap,
  });
  el.strings = { mapStyleRequired: 'Choose a map provider explicitly' };
  document.body.append(el);
  try {
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="error"]') != null,
      'explicit-style error state never rendered',
      { timeout: 2000 },
    );
    expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent!.trim()).to.equal(
      'Choose a map provider explicitly',
    );
    expect(assertiveAnnouncements()).to.deep.equal(['Choose a map provider explicitly']);
    expect(constructorCalls).to.equal(0);
    expect(el.map).to.equal(undefined);
  } finally {
    el.remove();
  }
});

for (const failureStage of ['constructor', 'setup'] as const) {
  it(`rolls back a ${failureStage} failure, reports it locally, retries, reconnects, and disposes`, async () => {
    const OriginalIntersectionObserver = window.IntersectionObserver;
    const originalGetContext = HTMLCanvasElement.prototype.getContext;
    Object.defineProperty(window, 'IntersectionObserver', { configurable: true, value: undefined });
    setCanvasGetContext(
      HTMLCanvasElement.prototype,
      function (this: HTMLCanvasElement, contextId: string, ...rest: unknown[]) {
        if (contextId === 'webgl2') return {};
        return originalGetContext.call(this, contextId as never, ...(rest as []));
      },
    );

    let attempts = 0;
    let removals = 0;
    const unhandled: PromiseRejectionEvent[] = [];
    const onUnhandled = (event: PromiseRejectionEvent): void => {
      unhandled.push(event);
    };
    window.addEventListener('unhandledrejection', onUnhandled);
    class TransactionMap {
      private readonly callbacks = new Map<string, Array<(event: unknown) => void>>();
      private readonly canvas = document.createElement('canvas');

      constructor() {
        attempts += 1;
        if (attempts === 1 && failureStage === 'constructor') {
          throw new Error('private constructor failure');
        }
      }

      on(name: string, callback: (event: unknown) => void): this {
        if (attempts === 1 && failureStage === 'setup') {
          throw new Error('private setup failure');
        }
        const callbacks = this.callbacks.get(name) ?? [];
        callbacks.push(callback);
        this.callbacks.set(name, callbacks);
        return this;
      }

      getCanvas(): HTMLCanvasElement {
        return this.canvas;
      }

      remove(): void {
        removals += 1;
      }
    }

    const el = document.createElement('lr-map') as LyraMap;
    el.engine = 'maplibre';
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () => Promise.resolve({
      Map: TransactionMap,
    });
    el.mapStyle = LOCAL_STYLE;
    el.strings = { mapInitializationFailed: 'Map setup could not finish' };
    document.body.append(el);
    try {
      await waitUntil(
        () => el.shadowRoot!.querySelector('[part="error"]') != null,
        `${failureStage} failure never reached error state`,
        { timeout: 2000 },
      );
      expect(el.map).to.equal(undefined);
      expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent!.trim()).to.equal(
        'Map setup could not finish',
      );
      expect(removals).to.equal(failureStage === 'setup' ? 1 : 0);
      expect(unhandled).to.deep.equal([]);

      el.mapStyle = { ...LOCAL_STYLE, name: `retry-${failureStage}` };
      await waitUntil(() => el.map != null, `${failureStage} retry never initialized`, {
        timeout: 2000,
      });
      expect(attempts).to.equal(2);

      el.remove();
      await Promise.resolve();
      expect(removals).to.equal(failureStage === 'setup' ? 2 : 1);
      document.body.append(el);
      await waitUntil(() => el.map != null, `${failureStage} reconnect never initialized`, {
        timeout: 2000,
      });
      expect(attempts).to.equal(3);
    } finally {
      el.remove();
      window.removeEventListener('unhandledrejection', onUnhandled);
      HTMLCanvasElement.prototype.getContext = originalGetContext;
      Object.defineProperty(window, 'IntersectionObserver', {
        configurable: true,
        value: OriginalIntersectionObserver,
      });
    }
  });
}

it('classifies an initial peer style error and disposes the published candidate transaction', async () => {
  const OriginalIntersectionObserver = window.IntersectionObserver;
  const originalGetContext = HTMLCanvasElement.prototype.getContext;
  Object.defineProperty(window, 'IntersectionObserver', { configurable: true, value: undefined });
  setCanvasGetContext(
    HTMLCanvasElement.prototype,
    function (this: HTMLCanvasElement, contextId: string, ...rest: unknown[]) {
      if (contextId === 'webgl2') return {};
      return originalGetContext.call(this, contextId as never, ...(rest as []));
    },
  );
  let errorCallback: ((event: unknown) => void) | undefined;
  let removals = 0;
  class StyleErrorMap {
    private readonly canvas = document.createElement('canvas');
    on(name: string, callback: (event: unknown) => void): this {
      if (name === 'error') errorCallback = callback;
      return this;
    }
    getCanvas(): HTMLCanvasElement { return this.canvas; }
    remove(): void { removals += 1; }
  }
  const el = document.createElement('lr-map') as LyraMap;
  el.engine = 'maplibre';
  (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () => Promise.resolve({
    Map: StyleErrorMap,
  });
  el.mapStyle = LOCAL_STYLE;
  el.strings = { mapInitializationFailed: 'Initial style failed' };
  document.body.append(el);
  try {
    await waitUntil(() => el.map != null && errorCallback !== undefined, 'fake map never initialized');
    errorCallback?.({ error: new Error('private style parser detail') });
    await el.updateComplete;
    expect(el.map).to.equal(undefined);
    expect(removals).to.equal(1);
    expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent!.trim()).to.equal(
      'Initial style failed',
    );
  } finally {
    el.remove();
    HTMLCanvasElement.prototype.getContext = originalGetContext;
    Object.defineProperty(window, 'IntersectionObserver', {
      configurable: true,
      value: OriginalIntersectionObserver,
    });
  }
});

it('logs a post-load runtime map error via console.error instead of failing an already-loaded map', async () => {
  const originalIntersectionObserver = window.IntersectionObserver;
  const originalGetContext = HTMLCanvasElement.prototype.getContext;
  Object.defineProperty(window, 'IntersectionObserver', { configurable: true, value: undefined });
  setCanvasGetContext(
    HTMLCanvasElement.prototype,
    function (this: HTMLCanvasElement, contextId: string, ...rest: unknown[]) {
      if (contextId === 'webgl2') return {};
      return originalGetContext.call(this, contextId as never, ...(rest as []));
    },
  );
  const handlers: Record<string, ((event: unknown) => void) | undefined> = {};
  class RuntimeErrorMap {
    private readonly canvas = document.createElement('canvas');
    on(name: string, callback: (event: unknown) => void): this {
      handlers[name] = callback;
      return this;
    }
    getCanvas(): HTMLCanvasElement { return this.canvas; }
    remove(): void {}
  }
  const el = document.createElement('lr-map') as LyraMap;
  el.engine = 'maplibre';
  (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () => Promise.resolve({
    Map: RuntimeErrorMap,
  });
  el.mapStyle = LOCAL_STYLE;
  document.body.append(el);
  const originalConsoleError = console.error;
  const calls: unknown[][] = [];
  console.error = (...args: unknown[]) => { calls.push(args); };
  try {
    await waitUntil(() => el.map != null, 'fake map never initialized');
    handlers['load']?.(undefined);
    const runtimeError = new Error('runtime tile error');
    handlers['error']?.({ error: runtimeError });

    expect(el.map != null).to.be.true;
    expect(calls.length).to.equal(1);
    expect(calls[0]?.[0]).to.equal('lr-map:');
    expect((calls[0]?.[1] as Error)?.message).to.equal('runtime tile error');
    expect(el.shadowRoot!.querySelectorAll('[part="error"]').length).to.equal(0);
  } finally {
    console.error = originalConsoleError;
    el.remove();
    HTMLCanvasElement.prototype.getContext = originalGetContext;
    Object.defineProperty(window, 'IntersectionObserver', {
      configurable: true,
      value: originalIntersectionObserver,
    });
  }
});

it('rolls back a synchronous dynamic style failure and retries with a fresh map', async () => {
  const originalIntersectionObserver = window.IntersectionObserver;
  const originalGetContext = HTMLCanvasElement.prototype.getContext;
  Object.defineProperty(window, 'IntersectionObserver', { configurable: true, value: undefined });
  setCanvasGetContext(
    HTMLCanvasElement.prototype,
    function (this: HTMLCanvasElement, contextId: string, ...rest: unknown[]) {
      if (contextId === 'webgl2') return {};
      return originalGetContext.call(this, contextId as never, ...(rest as []));
    },
  );
  let constructions = 0;
  let removals = 0;
  class DynamicStyleMap {
    private readonly canvas = document.createElement('canvas');
    private readonly generation = ++constructions;
    on(): this { return this; }
    once(): this { return this; }
    getCanvas(): HTMLCanvasElement { return this.canvas; }
    setStyle(): void {
      if (this.generation === 1) throw new Error('private dynamic style parser detail');
    }
    remove(): void { removals += 1; }
  }
  const el = document.createElement('lr-map') as LyraMap;
  el.engine = 'maplibre';
  (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () => Promise.resolve({
    Map: DynamicStyleMap,
  });
  el.mapStyle = LOCAL_STYLE;
  el.strings = { mapInitializationFailed: 'Map style could not be applied' };
  document.body.append(el);
  try {
    await waitUntil(() => el.map != null, 'initial fake map never initialized');
    el.mapStyle = { ...LOCAL_STYLE, name: 'throws' };
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="error"]') != null,
      'dynamic style failure never reached the localized error state',
    );
    expect(el.map).to.equal(undefined);
    expect(removals).to.equal(1);
    expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent!.trim()).to.equal(
      'Map style could not be applied',
    );

    el.mapStyle = { ...LOCAL_STYLE, name: 'retry' };
    await waitUntil(() => el.map != null, 'dynamic style retry never initialized');
    expect(constructions).to.equal(2);
  } finally {
    el.remove();
    HTMLCanvasElement.prototype.getContext = originalGetContext;
    Object.defineProperty(window, 'IntersectionObserver', {
      configurable: true,
      value: originalIntersectionObserver,
    });
  }
});

// Regression coverage for a real crash: maplibre-gl doesn't fail construction cleanly when
// WebGL2 is unavailable (a genuine, non-CI-specific browser/hardware limitation) -- it fires a
// GPUInitializationError internally and still returns a Map instance with no `painter`, which
// then throws out of disconnectedCallback()'s `this._map.remove()` as an uncaught error instead of
// a normal, catchable failure. Forces the same detection map.class.ts's supportsWebGL2() uses to
// report unsupported, independent of this engine's real capability, so the assertion is
// deterministic everywhere rather than depending on whether the test runner's own WebGL2 support
// happens to be available.
it('renders a distinct accessible error state instead of crashing when WebGL2 is unavailable', async () => {
  const originalGetContext = HTMLCanvasElement.prototype.getContext;
  setCanvasGetContext(
    HTMLCanvasElement.prototype,
    function (this: HTMLCanvasElement, contextId: string, ...rest: unknown[]) {
      if (contextId === 'webgl2') return null;
      return originalGetContext.call(this, contextId as never, ...(rest as []));
    },
  );
  const el = document.createElement('lr-map') as LyraMap;
  el.engine = 'maplibre';
  el.mapStyle = LOCAL_STYLE;
  el.strings = { mapWebglUnavailable: 'Owner realm has no WebGL2' };
  document.body.append(el);
  try {
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="error"]') != null,
      'error state never rendered',
      { timeout: 2000 },
    );
    expect(el.map == null).to.be.true;
    expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent!.trim()).to.equal(
      'Owner realm has no WebGL2',
    );
    expect(el.shadowRoot!.querySelectorAll('[part="container"]').length).to.equal(0);
    // The regression: disconnecting must not throw even though a WebGL2-unavailable environment
    // was detected and construction was skipped entirely.
    expect(() => el.remove()).to.not.throw();
  } finally {
    HTMLCanvasElement.prototype.getContext = originalGetContext;
  }
});

it('fails closed when the WebGL2 capability probe itself throws', async () => {
  const originalGetContext = HTMLCanvasElement.prototype.getContext;
  let webgl2ProbeCalls = 0;
  setCanvasGetContext(
    HTMLCanvasElement.prototype,
    function (this: HTMLCanvasElement, contextId: string, ...rest: unknown[]) {
      if (contextId === 'webgl2') {
        webgl2ProbeCalls++;
        throw new Error('WebGL2 probing is blocked');
      }
      return originalGetContext.call(this, contextId as never, ...(rest as []));
    },
  );
  const el = document.createElement('lr-map') as LyraMap;
  el.engine = 'maplibre';
  (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () => Promise.resolve({});
  el.mapStyle = LOCAL_STYLE;
  document.body.append(el);
  try {
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="error"]') != null,
      'error state never rendered after a capability-probe failure',
      { timeout: 2000 },
    );
    expect(webgl2ProbeCalls).to.be.greaterThan(0);
    expect(el.map == null).to.be.true;
    expect(el.getAttribute('aria-busy')).to.equal('false');
    expect(el.shadowRoot!.querySelectorAll('[part="container"]').length).to.equal(0);
  } finally {
    el.remove();
    HTMLCanvasElement.prototype.getContext = originalGetContext;
  }
});

// Regression coverage for the lifecycle-super-call-omitted defect class -- no user-visible
// symptom today, but a future shared updated() behavior on LyraElement would silently never run
// for <lr-map engine="maplibre"> if its own override shadows the base hook instead of calling it. Scoped by
// tagName (not the fixture()-returned element reference): <lr-map engine="maplibre"> renders an <lr-skeleton>
// child in its shadow DOM, which itself extends LyraElement directly and overrides updated() on
// its own, so an unscoped check risks conflating a *different* element's own call.
it('calls super.updated so a future LyraElement/mixin lifecycle hook stays wired in', async () => {
  const proto = LyraElement.prototype as unknown as { updated: (changed: PropertyValues) => void };
  const original = proto.updated;
  let calledOnSelf = false;
  proto.updated = function (this: LyraElement, changed: PropertyValues): void {
    if (this.tagName === 'LR-MAP') calledOnSelf = true;
    original.call(this, changed);
  };
  try {
    const el = (await fixture(html`<lr-map engine="maplibre" .mapStyle=${LOCAL_STYLE}></lr-map>`)) as LyraMap;
    await el.updateComplete;
    expect(calledOnSelf).to.be.true;
  } finally {
    proto.updated = original;
  }
});

it('calls setCenter/setZoom on the underlying map when center/zoom change after mount', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });

  let centerArg: unknown;
  let zoomArg: unknown;
  el.map!.setCenter = ((c: unknown) => {
    centerArg = c;
    return el.map;
  }) as TestMapInstance['setCenter'];
  el.map!.setZoom = ((z: unknown) => {
    zoomArg = z;
    return el.map;
  }) as TestMapInstance['setZoom'];

  el.center = [3, 4];
  el.zoom = 7;
  await el.updateComplete;

  expect(centerArg).to.deep.equal([3, 4]);
  expect(zoomArg).to.equal(7);
});

// Regression coverage for the shared finite-number normalization layer (`src/internal/numbers.ts`)
// -- a non-finite/out-of-range `zoom` used to flow straight into the maplibregl.Map constructor's
// `zoom` option and a live `setZoom()` call instead of clamping into the range ([0, 22]) the
// underlying map itself is configured with (no minZoom/maxZoom option is passed here, so those
// are maplibre-gl's own defaults).
it('normalizes a non-finite initial zoom before constructing the underlying maplibregl.Map', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre" zoom="NaN"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  expect(Number.isFinite(el.map!.getZoom())).to.be.true;
});

it('clamps a non-finite/out-of-range zoom passed to setZoom on the live map after mount', async function () {
  requireWebgl2.call(this);
  // Starts away from the fallback zoom (2): a value the map already shows is never pushed, so the
  // NaN case must resolve to a real change to reach `setZoom()` at all.
  const el = (await fixture(html`<lr-map engine="maplibre" zoom="5"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });

  let zoomArg: unknown;
  el.map!.setZoom = ((z: unknown) => {
    zoomArg = z;
    return el.map;
  }) as TestMapInstance['setZoom'];

  el.zoom = Number.NaN;
  await el.updateComplete;
  expect(Number.isFinite(zoomArg as number)).to.be.true;

  el.zoom = 999;
  await el.updateComplete;
  expect(zoomArg).to.equal(22);

  el.zoom = -5;
  await el.updateComplete;
  expect(zoomArg).to.equal(0);
});

it('normalizes malformed and out-of-range center values before live map updates', async function () {
  requireWebgl2.call(this);
  // Starts away from the fallback center ([0, 0]) for the same reason: a center the map already
  // shows is never pushed.
  const el = (await fixture(html`<lr-map engine="maplibre" center="[10, 10]"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  let centerArg: unknown;
  el.map!.setCenter = ((center: unknown) => {
    centerArg = center;
    return el.map;
  }) as TestMapInstance['setCenter'];
  el.center = [Number.POSITIVE_INFINITY, -999];
  await el.updateComplete;
  expect(centerArg).to.deep.equal([0, -90]);
  el.center = ['bad', 25] as unknown as [number, number];
  await el.updateComplete;
  expect(centerArg).to.deep.equal([0, 25]);

  el.center = { longitude: 3, latitude: 4 } as unknown as [number, number];
  await el.updateComplete;
  expect(centerArg).to.deep.equal([0, 0]);
});

it('does not leak a second maplibregl.Map when disconnected and reconnected before the loader promise resolves', async function () {
  requireWebgl2.call(this);
  const el = document.createElement('lr-map') as LyraMap;
  el.engine = 'maplibre';
  el.mapStyle = LOCAL_STYLE;
  // Disconnect + reconnect synchronously, in the same tick as the initial
  // connect — before the (cached) loadMaplibre() promise has any chance to
  // settle — to reproduce a fast remount racing the lazy-loaded peer dep.
  document.body.appendChild(el);
  document.body.removeChild(el);
  document.body.appendChild(el);

  try {
    await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
    await waitUntil(() => el.map!.isStyleLoaded(), 'style never loaded', { timeout: 2000 });

    // Only the final (reconnected) attempt should have constructed a live
    // maplibregl.Map/canvas — the superseded attempt(s) must never have
    // constructed their own Map against the same container.
    expect(el.shadowRoot!.querySelectorAll('.maplibregl-canvas').length).to.equal(1);
  } finally {
    el.remove();
  }
});

it('fires lr-map-load exactly once when the underlying map loads', async function () {
  requireWebgl2.call(this);
  const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
  const el = document.createElement('lr-map') as LyraMap;
  el.engine = 'maplibre';
  el.mapStyle = LOCAL_STYLE;
  let loads = 0;
  el.addEventListener('lr-map-load', () => { loads++; });
  wrapper.append(el);
  await waitUntil(() => loads === 1, 'map never emitted its initial load', { timeout: 2000 });
  expect(el.map != null).to.be.true;
  el.map!.fire('load');
  await el.whenStyleReady();
  expect(loads).to.equal(1);
});

it('renders a legend swatch per entry', async () => {
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.legend = [
    { color: '#f00', label: 'High', pattern: 'diagonal' },
    { color: '#0f0', label: 'Low', pattern: 'dots' },
  ];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="legend-swatch"]').length).to.equal(2);
  const legend = el.shadowRoot!.querySelector('[part="legend"]') as HTMLElement;
  expect(legend.getAttribute('role')).to.equal('group');
  expect(legend.getAttribute('aria-label')).to.equal('Map legend');
  // The peer has not settled in this fixture, so there is no `#map-container` to control yet and
  // the attribute is withheld rather than left dangling.
  expect(legend.hasAttribute('aria-controls')).to.be.false;
  expect(legend.querySelector('[role="list"]') != null).to.be.true;
  expect(legend.querySelectorAll('[role="listitem"]')).to.have.length(2);
  expect([...legend.querySelectorAll('[part="legend-swatch"]')].every(
    (swatch) => swatch.getAttribute('aria-hidden') === 'true',
  )).to.be.true;
  expect([...legend.querySelectorAll<HTMLElement>('[part="legend-swatch"]')].every(
    (swatch) => swatch.inert,
  )).to.be.true;
  expect([...legend.querySelectorAll<HTMLElement>('[part="legend-swatch"]')].map(
    (swatch) => swatch.dataset['pattern'],
  )).to.deep.equal(['diagonal', 'dots']);
});

it('owns a bounded frozen legend snapshot and exposes an exact truncation result', async () => {
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  const input = Array.from({ length: 150 }, (_, index) => ({
    color: index % 2 ? '#f00' : '#00f',
    label: `Category ${index}`,
    pattern: 'solid' as const,
  }));
  el.strings = {
    paginationSummary: 'Showing {start} through {end} of {total} {itemLabel}',
    items: 'categories',
  };
  el.legend = input;
  input[0]!.label = 'Caller mutation';
  await el.updateComplete;

  expect(el.legend.length).to.equal(100);
  expect(el.legend[0]!.label).to.equal('Category 0');
  expect(Object.isFrozen(el.legend)).to.be.true;
  expect(Object.isFrozen(el.legend[0])).to.be.true;
  expect(Object.isFrozen(el.legendProjection)).to.be.true;
  expect(el.legendProjection.inputCount).to.equal(150);
  expect(el.legendProjection.renderedCount).to.equal(100);
  expect(el.legendProjection.omittedCount).to.equal(50);
  expect(el.legendProjection.truncatedLabelCount).to.equal(0);
  expect(el.legendProjection.truncated).to.be.true;
  const legend = el.shadowRoot!.querySelector('[part="legend"]') as HTMLElement;
  expect(legend.getAttribute('data-truncated')).to.equal('true');
  expect(legend.querySelectorAll('[role="listitem"]').length).to.equal(100);
  expect(legend.querySelector('[role="listitem"]')?.getAttribute('aria-setsize')).to.equal('150');
  expect(legend.querySelector('[part="legend-limit"]')?.textContent?.trim()).to.equal(
    'Showing 1 through 100 of 150 categories',
  );
  el.strings = { paginationSummary: '{total} {itemLabel}', items: { one: 'category', other: '{count} categories' } };
  await el.updateComplete;
  expect(legend.querySelector('[part="legend-limit"]')?.textContent?.trim()).to.equal('150 150 categories');
});

it('does not throw when legendProjection is assigned, e.g. from a lit-html property binding', async () => {
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  const before = el.legendProjection;
  expect(() => {
    (el as unknown as { legendProjection: unknown }).legendProjection = {
      inputCount: 1,
      renderedCount: 1,
      omittedCount: 0,
      truncatedLabelCount: 0,
      truncated: false,
    };
  }).to.not.throw();
  // The assignment is inert -- legendProjection stays live-derived from the latest `legend`.
  expect(el.legendProjection).to.equal(before);
});

it('bounds labels and contains malformed or hostile legend records', async () => {
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  const hostile = new Proxy({}, {
    get(): never {
      throw new Error('hostile legend getter');
    },
  });
  el.legend = [
    { color: '#f00', label: 'x'.repeat(400), pattern: 'diagonal' },
    { color: '#0f0', label: 'Unsupported pattern', pattern: 'stripe' },
    hostile,
    { color: '#00f', label: 'Valid', pattern: 'dots' },
  ] as never;
  await el.updateComplete;

  expect(el.legend.length).to.equal(2);
  expect(el.legend[0]!.label.length).to.equal(256);
  expect(el.legend[0]!.label.endsWith('…')).to.be.true;
  expect(el.legendProjection.inputCount).to.equal(4);
  expect(el.legendProjection.omittedCount).to.equal(2);
  expect(el.legendProjection.truncatedLabelCount).to.equal(1);
  expect(el.legendProjection.truncated).to.be.true;
});

// ---------------------------------------------------------------------------
// The row-level category key. Distinct from the point-icon record's own `value`, which
// `projectIconPaint()` still drops -- a row's key is never derived from its glyph's.
// ---------------------------------------------------------------------------

it('retains a legend row category key on the frozen readback', async () => {
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.legend = [{ color: 'red', label: 'Home', pattern: 'solid', value: 'home' }];
  await el.updateComplete;

  expect(el.legend[0]!.value).to.equal('home');
  expect(Object.isFrozen(el.legend[0])).to.be.true;
});

it('leaves no value key at all for a non-string, empty, or whitespace-only legend category key', async () => {
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.legend = [
    { color: '#f00', label: 'Plain', pattern: 'solid' },
    { color: '#0f0', label: 'Numeric', pattern: 'solid', value: 7 },
    { color: '#00f', label: 'Empty', pattern: 'solid', value: '' },
    { color: '#ff0', label: 'Blank', pattern: 'solid', value: '   ' },
  ] as never;
  await el.updateComplete;

  expect(el.legend.length).to.equal(4);
  expect(el.legend.map((row) => 'value' in row)).to.deep.equal([false, false, false, false]);
  expect(el.legend.every((row) => row.value === undefined)).to.be.true;
});

it('bounds a legend category key without counting it as a truncated label', async () => {
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.legend = [{ color: '#f00', label: 'Long key', pattern: 'solid', value: 'k'.repeat(1000) }];
  await el.updateComplete;

  expect(el.legend.length).to.equal(1);
  expect(el.legend[0]!.value).to.equal('k'.repeat(256));
  expect(el.legend[0]!.value!.length).to.equal(256);
  expect(el.legendProjection.truncatedLabelCount).to.equal(0);
  expect(el.legendProjection.truncated).to.be.false;
  expect(el.shadowRoot!.querySelectorAll('[role="listitem"]').length).to.equal(1);
});

it('never derives a legend row category key from its icon record', async () => {
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.legend = [
    { color: '#f00', label: 'Home', pattern: 'solid', icon: { value: 'home', path: 'M0 0H24V24H0Z' } },
  ];
  await el.updateComplete;

  expect(el.legend[0]!.icon).to.not.equal(undefined);
  expect('value' in (el.legend[0]!.icon as object)).to.be.false;
  expect(el.legend[0]!.value).to.equal(undefined);
  expect('value' in el.legend[0]!).to.be.false;
});

it('contains a legend record whose own value getter throws', async () => {
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  const hostileValue = { color: '#f00', label: 'Hostile', pattern: 'solid' as const };
  Object.defineProperty(hostileValue, 'value', {
    enumerable: true,
    get(): never {
      throw new Error('hostile legend value getter');
    },
  });
  el.legend = [
    hostileValue,
    { color: '#00f', label: 'Valid', pattern: 'dots', value: 'valid' },
  ];
  await el.updateComplete;

  expect(el.legend.length).to.equal(1);
  expect(el.legend[0]!.label).to.equal('Valid');
  expect(el.legend[0]!.value).to.equal('valid');
  expect(el.legendProjection.inputCount).to.equal(2);
  expect(el.legendProjection.omittedCount).to.equal(1);
});

// ---------------------------------------------------------------------------
// The opt-in interactive legend's two controlled properties. Both are inert until
// `legendInteractive` is set, and the unset-regression test below is what pins that.
// ---------------------------------------------------------------------------

it('defaults legendInteractive off and reflects it as a dash-cased attribute', async () => {
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  expect(el.legendInteractive).to.equal(false);
  expect(el.hasAttribute('legend-interactive')).to.be.false;

  el.legendInteractive = true;
  await el.updateComplete;
  expect(el.hasAttribute('legend-interactive')).to.be.true;
  expect(el.hasAttribute('legendinteractive')).to.be.false;

  el.legendInteractive = false;
  await el.updateComplete;
  expect(el.hasAttribute('legend-interactive')).to.be.false;
});

it('owns a frozen, deduplicated, first-wins hiddenCategories snapshot', async () => {
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  expect(el.hiddenCategories).to.deep.equal([]);
  expect(Object.isFrozen(el.hiddenCategories)).to.be.true;

  const input = ['b', 'a', 'a', '', '  ', 1 as never, 'b'];
  el.hiddenCategories = input;
  await el.updateComplete;
  expect(el.hiddenCategories).to.deep.equal(['b', 'a']);
  expect(Object.isFrozen(el.hiddenCategories)).to.be.true;

  input.push('c');
  input[0] = 'mutated';
  expect(el.hiddenCategories).to.deep.equal(['b', 'a']);
});

it('bounds hiddenCategories to the legend item limit', async () => {
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.hiddenCategories = Array.from({ length: 150 }, (_, index) => `category-${index}`);
  await el.updateComplete;
  expect(el.hiddenCategories.length).to.equal(100);
  expect(el.hiddenCategories[0]).to.equal('category-0');
  expect(el.hiddenCategories.at(-1)).to.equal('category-99');
});

it('normalizes a hostile hiddenCategories assignment to empty instead of throwing', async () => {
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  const { proxy, revoke } = Proxy.revocable([], {});
  revoke();
  el.hiddenCategories = proxy as never;
  await el.updateComplete;
  expect(el.hiddenCategories).to.deep.equal([]);

  const hostileLength = new Proxy(['work'], {
    get(target, prop, receiver) {
      if (prop === 'length') throw new Error('hostile length getter');
      return Reflect.get(target, prop, receiver);
    },
  });
  el.hiddenCategories = hostileLength as never;
  await el.updateComplete;
  expect(el.hiddenCategories).to.deep.equal([]);
});

it('renders a byte-identical read-only legend while legendInteractive is unset', async () => {
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.legend = [
    { color: '#f00', label: 'Home', pattern: 'solid', value: 'home' },
    { color: '#00f', label: 'Work', pattern: 'dots', value: 'work' },
  ];
  await el.updateComplete;
  const legend = el.shadowRoot!.querySelector('[part="legend"]')!;
  const readOnlyMarkup = legend.innerHTML;

  expect(legend.querySelectorAll('button').length).to.equal(0);
  expect(legend.querySelectorAll('[part~="legend-toggle"]').length).to.equal(0);
  const rows = [...legend.querySelectorAll('.legend-row')];
  expect(rows.length).to.equal(2);
  expect(rows.every((row) => row.matches('[role="listitem"]'))).to.be.true;
  expect(rows.map((row) => row.getAttribute('aria-posinset'))).to.deep.equal(['1', '2']);
  expect(rows.map((row) => row.getAttribute('aria-setsize'))).to.deep.equal(['2', '2']);

  // A hidden set alone never changes the DOM: only `legendInteractive` does.
  el.hiddenCategories = ['home'];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="legend"]')!.innerHTML).to.equal(readOnlyMarkup);
});

it('renders one toggle button per keyed legend row when legendInteractive is set', async () => {
  const el = await interactiveLegendMap();
  const buttons = legendToggles(el);

  expect(buttons.length).to.equal(2);
  expect(buttons.map((button) => button.type)).to.deep.equal(['button', 'button']);
  expect(buttons.map((button) => button.getAttribute('aria-pressed'))).to.deep.equal(['true', 'true']);
  expect(buttons.map((button) => button.getAttribute('part'))).to.deep.equal([
    'legend-toggle',
    'legend-toggle',
  ]);
  expect(buttons[0]!.textContent).to.contain('Home');
  expect(buttons[1]!.textContent).to.contain('Work');
  // The decorative swatch stays inside the button and contributes nothing to its accessible name.
  expect(buttons[0]!.querySelector('[part="legend-swatch"]')!.getAttribute('aria-hidden')).to.equal('true');
  expect(buttons[0]!.hasAttribute('aria-label')).to.be.false;
});

it('honours hiddenCategories on the first interactive legend render', async () => {
  const el = await interactiveLegendMap(CATEGORY_LEGEND, ['work']);
  const buttons = legendToggles(el);

  expect(buttons.map((button) => button.getAttribute('aria-pressed'))).to.deep.equal(['true', 'false']);
  expect(buttons[1]!.getAttribute('part')).to.equal('legend-toggle legend-toggle-hidden');
  expect(buttons[0]!.getAttribute('part')).to.equal('legend-toggle');
});
