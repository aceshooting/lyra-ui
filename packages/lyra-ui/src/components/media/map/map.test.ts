import { readScrollbarWidth } from '../../../../test/scrollbar-reporting.js';
import {
  aTimeout,
  fixture,
  fixtureCleanup,
  expect,
  html,
  oneEvent,
  waitUntil,
} from '@open-wc/testing';
import { render, type PropertyValues } from 'lit';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-map.js';
import {
  LyraMap as LyraMapElement,
  type LyraMapBounds,
  type LyraMapInstance,
  type LyraMapMarker,
  type LyraMapMarkerActivationDetail,
  type LyraMapStyleSpecification } from '../../lr-map.js';
import { buildGeoJsonPropertyDiff } from './map.class.js';
import { loadMaplibre } from './map-loader.js';
import { loadMapDataLayerRuntime } from './map-feature-loader.js';
import { projectGeoJson } from './map-geojson-diff.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { setMapCanvasReadyCallback } from '../../../internal/map-canvas-ready.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { toRgba } from '../../../../test/color-contrast.js';
// Registers the real 'ar'/'fr' catalogs so the lang="ar"/"fr-FR" tests below -- which exercise
// RTL layout containment and localized-ownership plumbing, not string-catalog completeness --
// resolve the keys their renders incidentally touch (loading, mapStyleRequired, zoomIn, zoomOut,
// mapResetNorth, map, mapLegend, ...) instead of tripping the partial-catalog fallback warning.
// 'fr-FR' chains down to the registered base 'fr'.
import '../../../translations/ar.js';
import '../../../translations/fr.js';
import { requireWebgl2 } from '../../../../test/webgl2.js';
import { resolvedInShadow } from '../../../../test/shadow-style.js';

// The private paint seams below run synchronously, so the on-demand projection runtime loads first.
before(() => loadMapDataLayerRuntime());

interface TestMapSource {
  setData?(data: unknown): unknown;
}

interface TestMapInstance extends LyraMapInstance {
  addSource(id: string, source: unknown): unknown;
  fire(type: string, event?: unknown): unknown;
  getLayer(id: string): unknown;
  getPaintProperty(layerId: string, property: string): unknown;
  getSource(id: string): TestMapSource | undefined;
  isStyleLoaded(): boolean;
  queryRenderedFeatures(...args: unknown[]): unknown[];
  removeLayer(id: string): unknown;
  setStyle(style: unknown): unknown;
}

interface LyraMap extends LyraMapElement {
  readonly map: TestMapInstance | undefined;
}

type CanvasGetContextStub = (
  this: HTMLCanvasElement,
  contextId: string,
  ...rest: unknown[]
) => unknown;

function setCanvasGetContext(
  prototype: HTMLCanvasElement,
  implementation: CanvasGetContextStub,
): void {
  Object.defineProperty(prototype, 'getContext', {
    configurable: true,
    writable: true,
    value: implementation,
  });
}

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

function politeAnnouncements(): string[] {
  const sink = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`,
  );
  return sink ? Array.from(sink.children, (child) => child.textContent ?? '') : [];
}

const LOCAL_STYLE = {
  version: 8,
  sources: {
    demo: {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    },
  },
  layers: [{ id: 'demo', type: 'fill', source: 'demo' }],
} satisfies LyraMapStyleSpecification;

// MapLibre owns WebGL contexts and workers outside the fixture's DOM subtree. Clearing fixtures
// after every test exercises the component's disconnect cleanup before the next map is mounted.
afterEach(() => fixtureCleanup());

/** Connects a map without allowing its optional peer to construct a real WebGL map. */
async function connectedMapWithoutMaplibre(style = ''): Promise<{ wrapper: HTMLElement; el: LyraMap }> {
  const wrapper = (await fixture(html`<div data-lr-theme-scope style=${style}></div>`)) as HTMLElement;
  const el = document.createElement('lr-map') as LyraMap;
  el.engine = 'maplibre';
  (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () => new Promise(() => {});
  wrapper.append(el);
  await el.updateComplete;
  return { wrapper, el };
}

function dataLayerResourceId(el: LyraMap, publicSourceId: string): string {
  return (
    el as unknown as { _appliedDataLayerIds: Map<string, string> }
  )._appliedDataLayerIds.get(publicSourceId) ?? '';
}

function choroplethResourceId(el: LyraMap): string {
  return (el as unknown as { _appliedChoroplethSourceId?: string })._appliedChoroplethSourceId ?? '';
}

it('uses the same map-height token as the pre-upgrade reservation', async () => {
  const { el } = await connectedMapWithoutMaplibre('--lr-map-height: 275px');
  expect(getComputedStyle(el).blockSize).to.equal('275px');
  expect(el.getBoundingClientRect().height).to.be.closeTo(275, 1);
});

it('preloads the optional map peer without constructing a map', async () => {
  const loaded = await LyraMapElement.preload('maplibre');
  expect(typeof loaded).to.equal('boolean');
});

it('floors an empty peer-owned marker target to 24px in both axes without WebGL', async () => {
  const { el } = await connectedMapWithoutMaplibre();
  const marker = document.createElement('span');
  marker.className = 'maplibregl-marker';
  marker.setAttribute('part', 'marker');
  marker.setAttribute('role', 'button');
  marker.tabIndex = 0;
  el.shadowRoot!.append(marker);

  const rect = marker.getBoundingClientRect();
  expect(rect.width).to.be.at.least(24);
  expect(rect.height).to.be.at.least(24);
});

it('retunes the nav/zoom control group border and internal divider from the shared border-width-thin token', async () => {
  const { el } = await connectedMapWithoutMaplibre('--lr-theme-border-width-thin: 5px');
  const group = document.createElement('div');
  group.className = 'maplibregl-ctrl-group';
  const first = document.createElement('button');
  const second = document.createElement('button');
  group.append(first, second);
  el.shadowRoot!.append(group);

  expect(getComputedStyle(group).borderTopWidth).to.equal('5px');
  expect(getComputedStyle(second).borderBlockStartWidth).to.equal('5px');
});

it('draws popup and legend edges in the subtle border tier but keeps the control group control-grade', async () => {
  const { el } = await connectedMapWithoutMaplibre(
    '--lr-theme-color-surface-border-subtle: rgb(1, 2, 3); --lr-theme-color-surface-border: rgb(7, 8, 9)',
  );
  el.setAttribute('data-lr-surface', 'solid');
  const popup = document.createElement('div');
  popup.className = 'maplibregl-popup-content';
  const legend = document.createElement('div');
  legend.setAttribute('part', 'legend');
  const limit = document.createElement('div');
  limit.setAttribute('part', 'legend-limit');
  const group = document.createElement('div');
  group.className = 'maplibregl-ctrl-group';
  const first = document.createElement('button');
  const second = document.createElement('button');
  group.append(first, second);
  el.shadowRoot!.append(popup, legend, limit, group);

  expect(getComputedStyle(popup).borderTopColor).to.equal('rgb(1, 2, 3)');
  expect(getComputedStyle(legend).borderTopColor).to.equal('rgb(1, 2, 3)');
  expect(getComputedStyle(limit).borderBlockStartColor).to.equal('rgb(1, 2, 3)');
  // The group edge and the divider between its borderless buttons are those buttons' only boundary.
  expect(toRgba(getComputedStyle(group).borderTopColor)).to.deep.equal([7, 8, 9, 255]);
  expect(toRgba(getComputedStyle(second).borderBlockStartColor)).to.deep.equal([7, 8, 9, 255]);
});

it('caps marker popup content to the map height and scrolls the overflow', async () => {
  const { el } = await connectedMapWithoutMaplibre();
  el.style.blockSize = '200px';
  const container = document.createElement('div');
  container.setAttribute('part', 'container');
  const popup = document.createElement('div');
  popup.className = 'maplibregl-popup-content';
  popup.style.blockSize = '800px';
  container.append(popup);
  el.shadowRoot!.append(container);

  expect(popup.getBoundingClientRect().height).to.be.below(200);
  expect(getComputedStyle(popup).overflowY).to.equal('auto');
});

it('retunes the scale-bar bracket border from the shared border-width-medium token', async () => {
  const { el } = await connectedMapWithoutMaplibre('--lr-theme-border-width-medium: 6px');
  const scale = document.createElement('div');
  scale.className = 'maplibregl-ctrl-scale';
  el.shadowRoot!.append(scale);

  expect(getComputedStyle(scale, '::after').borderBottomWidth).to.equal('6px');
});

for (const treatment of ['solid', 'glass'] as const) {
  it(`gives an interactive marker a pointer cursor and ${treatment === 'solid' ? 'an ancestor theme focus input' : 'a direct public focus override under Glass'}`, async () => {
    const { el } = await connectedMapWithoutMaplibre(
      '--lr-theme-focus-ring-width: 5px; --lr-theme-color-focus: rgb(9, 8, 7)',
    );
    el.setAttribute('data-lr-surface', treatment);
    if (treatment === 'glass') el.style.setProperty('--lr-focus-ring-color', 'rgb(9, 8, 7)');
    const marker = document.createElement('div');
    marker.className = 'maplibregl-marker';
    marker.setAttribute('role', 'button');
    marker.tabIndex = 0;
    el.shadowRoot!.append(marker);

    expect(getComputedStyle(marker).cursor).to.equal('pointer');
    await sendKeys({ press: 'Tab' });
    await focusByKeyboard(marker);
    await waitUntil(() => marker.matches(':focus-visible'), 'the interactive marker did not receive keyboard focus');
    const paint = getComputedStyle(marker);
    expect(paint.outlineWidth).to.equal('5px');
    expect(toRgba(paint.outlineColor)).to.deep.equal([9, 8, 7, 255]);
  });
}

it('shows a loading skeleton and aria-busy while maplibre-gl loads, then swaps to the container', async function () {
  requireWebgl2.call(this);
  let resolveLibrary!: (value: Awaited<ReturnType<typeof loadMaplibre>>) => void;
  const el = document.createElement('lr-map') as LyraMap;
  el.engine = 'maplibre';
  (el as unknown as { loadLibrary: () => Promise<Awaited<ReturnType<typeof loadMaplibre>>> }).loadLibrary =
    () => new Promise((resolve) => {
      resolveLibrary = resolve;
    });
  el.strings = { loading: 'Chargement de la carte…' };
  el.mapStyle = LOCAL_STYLE;
  document.body.append(el);
  try {
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]')!;
    const skeleton = el.shadowRoot!.querySelector('lr-skeleton')!;
    expect(skeleton !== null).to.be.true;
    const updatedSkeleton = skeleton as HTMLElement & {
      announce: boolean;
      updateComplete: Promise<unknown>;
    };
    await updatedSkeleton.updateComplete;
    expect(el.getAttribute('aria-busy')).to.equal('true');
    expect(base.getAttribute('aria-busy')).to.equal('true');
    expect(updatedSkeleton.announce).to.be.false;
    expect(
      el.shadowRoot!.querySelectorAll('[role="alert"], [role="status"], [aria-live]').length,
    ).to.equal(0);
    expect(
      updatedSkeleton.shadowRoot!.querySelectorAll('[role="alert"], [role="status"], [aria-live]')
        .length,
    ).to.equal(0);
    expect(el.shadowRoot!.querySelector('.sr-only')?.textContent?.trim()).to.equal(
      'Chargement de la carte…',
    );
    expect(el.shadowRoot!.querySelectorAll('[part="container"]').length).to.equal(0);

    resolveLibrary(await loadMaplibre());
    await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });

    expect(el.getAttribute('aria-busy')).to.equal('false');
    expect(el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-busy')).to.equal('false');
    expect(el.shadowRoot!.querySelectorAll('lr-skeleton').length).to.equal(0);
    expect(el.shadowRoot!.querySelector('[part="container"]') != null).to.be.true;
  } finally {
    el.remove();
  }
});

it('constructs a maplibregl.Map and exposes it via the map getter', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  expect(el.map != null).to.be.true;
});

it('forwards renderWorldCopies only when explicitly authored, preserving the peer default', async () => {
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

  const constructed: Record<string, unknown>[] = [];
  class ConstructionMap {
    private readonly canvas = document.createElement('canvas');
    constructor(options: Record<string, unknown>) { constructed.push(options); }
    on(): this { return this; }
    getCanvas(): HTMLCanvasElement { return this.canvas; }
    resize(): void {}
    remove(): void {}
  }

  const connect = async (worldCopies: boolean | undefined): Promise<LyraMap> => {
    const el = document.createElement('lr-map') as LyraMap;
    el.engine = 'maplibre';
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () => Promise.resolve({
      Map: ConstructionMap,
    });
    if (worldCopies !== undefined) {
      (el as unknown as { renderWorldCopies?: boolean }).renderWorldCopies = worldCopies;
    }
    el.mapStyle = LOCAL_STYLE;
    document.body.append(el);
    await waitUntil(() => el.map != null, 'fake map never initialized', { timeout: 2000 });
    return el;
  };

  const elements: LyraMap[] = [];
  try {
    elements.push(await connect(undefined), await connect(false), await connect(true));
    expect(Object.prototype.hasOwnProperty.call(constructed[0], 'renderWorldCopies')).to.be.false;
    expect(constructed[1]!['renderWorldCopies']).to.equal(false);
    expect(constructed[2]!['renderWorldCopies']).to.equal(true);
  } finally {
    for (const el of elements) el.remove();
    HTMLCanvasElement.prototype.getContext = originalGetContext;
    Object.defineProperty(window, 'IntersectionObserver', {
      configurable: true,
      value: OriginalIntersectionObserver,
    });
  }
});

it('forwards refreshExpiredTiles only when refresh-expired-tiles="false" opts out', async () => {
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

  const constructed: Record<string, unknown>[] = [];
  class ConstructionMap {
    private readonly canvas = document.createElement('canvas');
    constructor(options: Record<string, unknown>) { constructed.push(options); }
    on(): this { return this; }
    getCanvas(): HTMLCanvasElement { return this.canvas; }
    resize(): void {}
    remove(): void {}
  }

  const connect = async (attribute: string | undefined): Promise<LyraMap> => {
    const el = document.createElement('lr-map') as LyraMap;
    el.engine = 'maplibre';
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () => Promise.resolve({
      Map: ConstructionMap,
    });
    if (attribute !== undefined) el.setAttribute('refresh-expired-tiles', attribute);
    el.mapStyle = LOCAL_STYLE;
    document.body.append(el);
    await waitUntil(() => el.map != null, 'fake map never initialized', { timeout: 2000 });
    return el;
  };

  const elements: LyraMap[] = [];
  try {
    elements.push(await connect(undefined), await connect('false'), await connect('true'));
    expect(elements.map(el => el.refreshExpiredTiles)).to.deep.equal([true, false, true]);
    expect(Object.prototype.hasOwnProperty.call(constructed[0], 'refreshExpiredTiles')).to.be.false;
    expect(constructed[1]!['refreshExpiredTiles']).to.equal(false);
    expect(Object.prototype.hasOwnProperty.call(constructed[2], 'refreshExpiredTiles')).to.be.false;
  } finally {
    for (const el of elements) el.remove();
    HTMLCanvasElement.prototype.getContext = originalGetContext;
    Object.defineProperty(window, 'IntersectionObserver', {
      configurable: true,
      value: OriginalIntersectionObserver,
    });
  }
});

it('resizes only the current connected map when its allocated container changes', async () => {
  const OriginalResizeObserver = window.ResizeObserver;
  const callbacks: ResizeObserverCallback[] = [];
  const observed: Element[] = [];
  let disconnects = 0;
  class FakeResizeObserver {
    constructor(callback: ResizeObserverCallback) { callbacks.push(callback); }
    observe(target: Element): void { observed.push(target); }
    unobserve(): void {}
    disconnect(): void { disconnects += 1; }
  }
  Object.defineProperty(window, 'ResizeObserver', {
    configurable: true,
    value: FakeResizeObserver,
  });

  const { el } = await connectedMapWithoutMaplibre();
  const container = document.createElement('div');
  container.setAttribute('part', 'container');
  el.shadowRoot!.append(container);
  let firstResizes = 0;
  let secondResizes = 0;
  const firstMap = { resize: () => { firstResizes += 1; }, remove(): void {} };
  const secondMap = { resize: () => { secondResizes += 1; }, remove(): void {} };
  const privateMap = el as unknown as {
    _map?: unknown;
    observeMapAllocation(map: unknown, container: HTMLElement): void;
  };

  try {
    privateMap._map = firstMap;
    privateMap.observeMapAllocation(firstMap, container);
    expect(observed[0] === container).to.be.true;
    callbacks[0]!([], {} as ResizeObserver);
    expect(firstResizes).to.equal(1);

    el.remove();
    callbacks[0]!([], {} as ResizeObserver);
    expect(firstResizes, 'a stale callback cannot resize a disconnected map').to.equal(1);
    await Promise.resolve();
    expect(disconnects).to.equal(1);

    document.body.append(el);
    await el.updateComplete;
    privateMap._map = secondMap;
    privateMap.observeMapAllocation(secondMap, container);
    callbacks[1]!([], {} as ResizeObserver);
    expect(secondResizes).to.equal(1);
    callbacks[0]!([], {} as ResizeObserver);
    expect(firstResizes, 'the replaced observer remains inert after reconnect').to.equal(1);
  } finally {
    privateMap._map = undefined;
    el.remove();
    Object.defineProperty(window, 'ResizeObserver', {
      configurable: true,
      value: OriginalResizeObserver,
    });
  }
});

it('keeps a constructed map usable when allocation observation throws and ignores its queued delivery', async () => {
  const OriginalResizeObserver = window.ResizeObserver;
  const OriginalIntersectionObserver = window.IntersectionObserver;
  const originalGetContext = HTMLCanvasElement.prototype.getContext;
  const observers: Array<{ callback: ResizeObserverCallback; instance: ResizeObserver; disconnected: number; target?: Element }> = [];
  class ThrowingResizeObserver {
    readonly record: typeof observers[number];
    constructor(callback: ResizeObserverCallback) {
      this.record = { callback, instance: this as unknown as ResizeObserver, disconnected: 0 };
      observers.push(this.record);
    }
    observe(target: Element): void {
      this.record.target = target;
      if (target.getAttribute('part') === 'container') throw new Error('allocation observation failed');
    }
    unobserve(): void {}
    disconnect(): void { this.record.disconnected += 1; }
  }
  let resizes = 0;
  let removals = 0;
  class AllocationMap {
    private readonly canvas = document.createElement('canvas');
    on(): this { return this; }
    getCanvas(): HTMLCanvasElement { return this.canvas; }
    resize(): void { resizes += 1; }
    remove(): void { removals += 1; }
  }
  const el = document.createElement('lr-map') as LyraMap;
  el.engine = 'maplibre';
  (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () => Promise.resolve({ Map: AllocationMap });
  el.mapStyle = LOCAL_STYLE;
  try {
    Object.defineProperty(window, 'ResizeObserver', { configurable: true, value: ThrowingResizeObserver });
    Object.defineProperty(window, 'IntersectionObserver', { configurable: true, value: undefined });
    setCanvasGetContext(HTMLCanvasElement.prototype, function (contextId, ...rest) {
      if (contextId === 'webgl2') return {};
      return originalGetContext.call(this, contextId as never, ...(rest as []));
    });
    document.body.append(el);
    await waitUntil(() => el.map != null, 'map did not survive the observer registration failure');
    await el.updateComplete;
    const container = el.shadowRoot!.querySelector('[part="container"]');
    const observer = observers.find((record) => record.target === container);
    if (!observer) throw new Error('The map allocation observer was not registered.');
    expect(observer.disconnected).to.equal(1);
    observer.callback([], observer.instance);
    expect(resizes, 'delivery from the rejected observer stays inert').to.equal(0);
    el.map!.resize();
    expect(resizes).to.equal(1);
    expect(el.shadowRoot!.querySelectorAll('[part="error"]').length).to.equal(0);
    el.remove();
    await Promise.resolve();
    expect(removals).to.equal(1);
  } finally {
    el.remove();
    HTMLCanvasElement.prototype.getContext = originalGetContext;
    Object.defineProperty(window, 'ResizeObserver', { configurable: true, value: OriginalResizeObserver });
    Object.defineProperty(window, 'IntersectionObserver', { configurable: true, value: OriginalIntersectionObserver });
  }
});

it('requires an explicit style when an offscreen map becomes visible in the same update that removes its style', async () => {
  const OriginalIntersectionObserver = window.IntersectionObserver;
  const originalGetContext = HTMLCanvasElement.prototype.getContext;
  let intersection: IntersectionObserverCallback | undefined;
  let observer: IntersectionObserver | undefined;
  class ControlledIntersectionObserver {
    constructor(callback: IntersectionObserverCallback) {
      intersection = callback;
      observer = this as unknown as IntersectionObserver;
    }
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
    takeRecords(): IntersectionObserverEntry[] { return []; }
  }
  let constructions = 0;
  class OffscreenMap {
    constructor() { constructions += 1; }
    on(): this { return this; }
    remove(): void {}
  }
  const el = document.createElement('lr-map') as LyraMap;
  el.engine = 'maplibre';
  (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () => Promise.resolve({ Map: OffscreenMap });
  el.mapStyle = LOCAL_STYLE;
  el.strings = { mapStyleRequired: 'Choose a style before opening the map' };
  try {
    Object.defineProperty(window, 'IntersectionObserver', { configurable: true, value: ControlledIntersectionObserver });
    setCanvasGetContext(HTMLCanvasElement.prototype, function (contextId, ...rest) {
      if (contextId === 'webgl2') return {};
      return originalGetContext.call(this, contextId as never, ...(rest as []));
    });
    document.body.append(el);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="container"]') != null, 'offscreen container never rendered');
    await el.updateComplete;
    expect(constructions).to.equal(0);
    el.mapStyle = undefined;
    if (!intersection || !observer) throw new Error('The visibility observer was not installed.');
    intersection([{ isIntersecting: true } as IntersectionObserverEntry], observer);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') != null, 'missing style never reached its error state');
    expect(constructions).to.equal(0);
    expect(el.map).to.equal(undefined);
    expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent!.trim()).to.equal('Choose a style before opening the map');
  } finally {
    el.remove();
    HTMLCanvasElement.prototype.getContext = originalGetContext;
    Object.defineProperty(window, 'IntersectionObserver', { configurable: true, value: OriginalIntersectionObserver });
  }
});

it('coalesces peer-control size deliveries and cancels stale work across disconnect and adoption', async () => {
  const { el } = await connectedMapWithoutMaplibre();
  const base = document.createElement('div');
  const container = document.createElement('div');
  container.setAttribute('part', 'container');
  const corner = document.createElement('div');
  corner.className = 'maplibregl-ctrl-bottom-right';
  corner.style.height = '40px';
  container.append(corner); base.append(container); el.shadowRoot!.append(base);
  const privateMap = el as unknown as { observePeerChrome(): void; stopObservingPeerChrome(): void };
  const originalObserver = window.ResizeObserver;
  const originalRequest = window.requestAnimationFrame;
  const originalCancel = window.cancelAnimationFrame;
  const callbacks: ResizeObserverCallback[] = [];
  const frames = new Map<number, FrameRequestCallback>();
  let sequence = 0;
  let canceled = 0;
  class FakeResizeObserver {
    constructor(callback: ResizeObserverCallback) { callbacks.push(callback); }
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  }
  window.ResizeObserver = FakeResizeObserver as unknown as typeof ResizeObserver;
  window.requestAnimationFrame = callback => { frames.set(++sequence, callback); return sequence; };
  window.cancelAnimationFrame = handle => { if (frames.delete(handle)) canceled += 1; };
  const deliver = (index: number) => callbacks[index]!([], {} as ResizeObserver);
  const flush = () => {
    const pending = [...frames]; frames.clear();
    for (const [, callback] of pending) callback(0);
  };
  try {
    privateMap.observePeerChrome();
    expect(base.style.getPropertyValue('--_lr-map-controls-bottom')).to.equal('40px');
    corner.style.height = '60px'; deliver(0); deliver(0);
    expect(frames.size).to.equal(1);
    expect(base.style.getPropertyValue('--_lr-map-controls-bottom')).to.equal('40px');
    corner.style.height = '80px'; flush();
    expect(base.style.getPropertyValue('--_lr-map-controls-bottom')).to.equal('80px');

    corner.style.height = '100px'; deliver(0);
    const stale = [...frames.values()][0]!;
    el.remove();
    await Promise.resolve();
    expect(canceled).to.equal(1); expect(frames.size).to.equal(0);
    stale(0); deliver(0);
    expect(frames.size).to.equal(0);
    expect(base.style.getPropertyValue('--_lr-map-controls-bottom')).to.equal('80px');
    document.body.append(el); await el.updateComplete;
    privateMap.observePeerChrome();
    const replacementIndex = callbacks.length - 1;
    deliver(0); expect(frames.size).to.equal(0);
    corner.style.height = '120px'; deliver(replacementIndex);
    expect(frames.size).to.equal(1); flush();
    expect(base.style.getPropertyValue('--_lr-map-controls-bottom')).to.equal('120px');

    corner.style.height = '140px'; deliver(replacementIndex);
    const adoptedStale = [...frames.values()][0]!;
    const foreign = document.implementation.createHTMLDocument('Observer adoption');
    foreign.adoptNode(el);
    expect(canceled).to.equal(2); expect(frames.size).to.equal(0);
    adoptedStale(0); deliver(replacementIndex);
    expect(frames.size).to.equal(0);
    expect(base.style.getPropertyValue('--_lr-map-controls-bottom')).to.equal('120px');
  } finally {
    privateMap.stopObservingPeerChrome(); el.remove();
    window.ResizeObserver = originalObserver;
    window.requestAnimationFrame = originalRequest;
    window.cancelAnimationFrame = originalCancel;
  }
});

it('reserves peer-control height in layout pixels when an ancestor scales the map', async () => {
  const { wrapper, el } = await connectedMapWithoutMaplibre();
  el.style.inlineSize = '320px';
  el.style.setProperty('--lr-map-height', '240px');
  const base = document.createElement('div');
  base.setAttribute('part', 'base');
  const container = document.createElement('div');
  container.setAttribute('part', 'container');
  const corner = document.createElement('div');
  corner.className = 'maplibregl-ctrl-bottom-right';
  corner.style.cssText = 'inline-size: 40px; block-size: 40px;';
  const legend = document.createElement('div');
  legend.setAttribute('part', 'legend');
  legend.textContent = 'Synthetic map legend';
  const controls = document.createElement('div');
  controls.className = 'maplibregl-control-container';
  for (const position of ['top-left', 'top-right', 'bottom-left']) {
    const emptyCorner = document.createElement('div');
    emptyCorner.className = `maplibregl-ctrl-${position}`;
    controls.append(emptyCorner);
  }
  controls.append(corner); container.append(controls);
  base.append(container, legend);
  el.shadowRoot!.append(base);
  const privateMap = el as unknown as {
    measurePeerControlInsets(container: HTMLElement): void;
    observePeerChrome(): void;
  };
  privateMap.observePeerChrome();
  const gap = () => corner.getBoundingClientRect().top - legend.getBoundingClientRect().bottom;
  privateMap.measurePeerControlInsets(container);
  const layoutGap = gap();
  expect(layoutGap).to.be.greaterThan(0);
  wrapper.style.transformOrigin = 'top left';
  wrapper.style.transform = 'scale(1.5)';
  privateMap.measurePeerControlInsets(container);
  expect(gap() / 1.5).to.be.closeTo(layoutGap, 1);
  if (CSS.supports('zoom', '1.5')) {
    wrapper.style.transform = '';
    wrapper.style.zoom = '1.5';
    privateMap.measurePeerControlInsets(container);
    expect(gap() / 1.5).to.be.closeTo(layoutGap, 1);
  }
});

it('does not construct the underlying maplibregl.Map (and its WebGL context) until the element is observed intersecting the viewport', async function () {
  requireWebgl2.call(this);
  // A real IntersectionObserver already reports this test's fixture-mounted
  // element as intersecting almost immediately (it's actually on-screen in
  // the headless test page), which would make this scenario impossible to
  // reproduce deterministically. Swap in a fully fake observer instead --
  // one that never delivers a real notification on its own -- so this test
  // controls exactly when (and whether) intersection is reported, the same
  // spy-the-observer-constructor technique lite-chart.test.ts uses for
  // ResizeObserver, but stubbed rather than extending the real class since
  // the real class's own genuine observation is exactly what must be ruled
  // out here.
  const observedTargets: Element[] = [];
  const callbacks: IntersectionObserverCallback[] = [];
  const OriginalIO = window.IntersectionObserver;
  class FakeIntersectionObserver {
    constructor(callback: IntersectionObserverCallback) {
      callbacks.push(callback);
    }
    observe(target: Element): void {
      observedTargets.push(target);
    }
    unobserve(): void {}
    disconnect(): void {}
    takeRecords(): IntersectionObserverEntry[] {
      return [];
    }
  }
  (window as unknown as { IntersectionObserver: typeof IntersectionObserver }).IntersectionObserver =
    FakeIntersectionObserver as unknown as typeof IntersectionObserver;

  try {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    el.mapStyle = LOCAL_STYLE;
    await el.updateComplete;
    expect(observedTargets).to.include(el);

    // maplibre-gl itself loads regardless of visibility -- only the actual
    // `new Map()` construction is gated on it -- so the container renders
    // (loading flips false) even though no intersection has been reported.
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="container"]') != null,
      'container never rendered',
      { timeout: 2000 },
    );
    // Let the microtask queue drain so connectedCallback()'s own internal
    // `await this.updateComplete` (which runs tryConstructMap() right after)
    // has had its chance to run and bail on `!this.visible`.
    await el.updateComplete;
    expect(el.map == null).to.be.true;

    // Now simulate the element scrolling into view.
    callbacks[0]!([{ target: observedTargets[0], isIntersecting: true } as unknown as IntersectionObserverEntry], new OriginalIO(() => {}));
    await waitUntil(() => el.map != null, 'map never constructed after becoming visible', { timeout: 2000 });
    expect(el.map != null).to.be.true;
  } finally {
    (window as unknown as { IntersectionObserver: typeof IntersectionObserver }).IntersectionObserver = OriginalIO;
  }
});

it('uses the adopted owner realm for intersection observation, token reads, and teardown', async () => {
  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  const frameDocument = iframe.contentDocument!;
  const frameWindow = iframe.contentWindow!;
  const originalIntersectionObserver = Object.getOwnPropertyDescriptor(
    frameWindow,
    'IntersectionObserver',
  );
  let observerConstructions = 0;
  let observerDisconnects = 0;
  let observedInOwnerRealm = false;
  class OwnerIntersectionObserver {
    constructor(_callback: IntersectionObserverCallback) {
      observerConstructions += 1;
    }
    observe(target: Element): void {
      observedInOwnerRealm = target.ownerDocument === frameDocument;
    }
    unobserve(): void {}
    disconnect(): void {
      observerDisconnects += 1;
    }
    takeRecords(): IntersectionObserverEntry[] {
      return [];
    }
  }
  Object.defineProperty(frameWindow, 'IntersectionObserver', {
    configurable: true,
    value: OwnerIntersectionObserver,
  });

  const el = document.createElement('lr-map') as LyraMap;
  el.engine = 'maplibre';
  (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () =>
    new Promise(() => {});
  try {
    document.body.append(el);
    await el.updateComplete;
    frameDocument.adoptNode(el);
    frameDocument.body.append(el);
    await el.updateComplete;
    expect(observerConstructions).to.equal(1);
    expect(observedInOwnerRealm).to.be.true;

    let addedLayer: { paint?: { 'fill-opacity'?: number } } | undefined;
    const fakeMap = {
      remove(): void {},
      getSource(): undefined {
        return undefined;
      },
      addSource(): void {},
      getLayer(): undefined {
        return undefined;
      },
      addLayer(layer: { paint?: { 'fill-opacity'?: number } }): void {
        addedLayer = layer;
      },
    };
    const originalGetComputedStyleDescriptor = Object.getOwnPropertyDescriptor(
      frameWindow,
      'getComputedStyle',
    );
    const originalGetComputedStyle = frameWindow.getComputedStyle.bind(frameWindow);
    let ownerStyleReads = 0;
    Object.defineProperty(frameWindow, 'getComputedStyle', {
      configurable: true,
      value: (element: Element, pseudo?: string | null) => {
        ownerStyleReads += 1;
        const style = originalGetComputedStyle(element, pseudo);
        return new Proxy(style, {
          get(target, property) {
            if (property === 'getPropertyValue') {
              return (name: string) =>
                name === '--lr-map-choropleth-fill-opacity'
                  ? '0.42'
                  : target.getPropertyValue(name);
            }
            const value = Reflect.get(target, property, target) as unknown;
            return typeof value === 'function' ? value.bind(target) : value;
          },
        });
      },
    });
    try {
      const privateMap = el as unknown as {
        _map?: typeof fakeMap;
        applyChoropleth(): void;
      };
      privateMap._map = fakeMap;
      el.choropleth = choropleth('owner-realm', [[0, '#000000']]);
      privateMap.applyChoropleth();
      expect(ownerStyleReads).to.be.greaterThan(0);
      expect(addedLayer?.paint?.['fill-opacity']).to.equal(0.42);
      privateMap._map = undefined;
    } finally {
      if (originalGetComputedStyleDescriptor) {
        Object.defineProperty(frameWindow, 'getComputedStyle', originalGetComputedStyleDescriptor);
      } else {
        delete (frameWindow as unknown as { getComputedStyle?: typeof getComputedStyle })
          .getComputedStyle;
      }
    }
  } finally {
    el.remove();
    await Promise.resolve();
    if (originalIntersectionObserver) {
      Object.defineProperty(frameWindow, 'IntersectionObserver', originalIntersectionObserver);
    } else {
      delete (frameWindow as unknown as { IntersectionObserver?: typeof IntersectionObserver })
        .IntersectionObserver;
    }
    iframe.remove();
    expect(observerDisconnects).to.equal(1);
  }
});

it('probes WebGL2 in the concrete owner realm before and after adoption', async () => {
  const iframe = document.createElement('iframe');
  document.body.append(iframe);
  const frameDocument = iframe.contentDocument!;
  const frameWindow = iframe.contentWindow!;
  const ambientGetContext = HTMLCanvasElement.prototype.getContext;
  const frameGetContext = frameWindow.HTMLCanvasElement.prototype.getContext;
  const ambientIntersectionObserver = Object.getOwnPropertyDescriptor(window, 'IntersectionObserver');
  const frameIntersectionObserver = Object.getOwnPropertyDescriptor(frameWindow, 'IntersectionObserver');
  let ambientProbes = 0;
  let frameProbes = 0;
  let frameProbeReleases = 0;
  let removals = 0;
  let loadCalls = 0;

  setCanvasGetContext(
    HTMLCanvasElement.prototype,
    function (this: HTMLCanvasElement, contextId: string, ...rest: unknown[]) {
      if (contextId === 'webgl2') {
        ambientProbes += 1;
        return null;
      }
      return ambientGetContext.call(this, contextId as never, ...(rest as []));
    },
  );
  setCanvasGetContext(
    frameWindow.HTMLCanvasElement.prototype,
    function (this: HTMLCanvasElement, contextId: string, ...rest: unknown[]) {
      if (contextId === 'webgl2') {
        frameProbes += 1;
        return {
          getExtension(name: string) {
            if (name !== 'WEBGL_lose_context') return null;
            return {
              loseContext: () => {
                frameProbeReleases += 1;
              },
            };
          },
        };
      }
      return frameGetContext.call(this, contextId as never, ...(rest as []));
    },
  );
  Object.defineProperty(window, 'IntersectionObserver', { configurable: true, value: undefined });
  Object.defineProperty(frameWindow, 'IntersectionObserver', { configurable: true, value: undefined });

  class OwnerRealmMap {
    private readonly canvas = frameDocument.createElement('canvas');
    on(): this { return this; }
    getCanvas(): HTMLCanvasElement { return this.canvas; }
    remove(): void { removals += 1; }
  }
  const module = { Map: OwnerRealmMap };
  const el = document.createElement('lr-map') as LyraMap;
  el.engine = 'maplibre';
  (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () => {
    loadCalls += 1;
    return loadCalls === 1 ? new Promise(() => {}) : Promise.resolve(module);
  };
  el.mapStyle = LOCAL_STYLE;
  el.strings = { mapWebglUnavailable: 'Current document lacks WebGL2' };

  try {
    // First render in the ambient document gives nested custom elements a stable original realm;
    // its intentionally pending peer load ensures no ambient capability probe runs.
    document.body.append(el);
    await el.updateComplete;
    frameDocument.body.append(frameDocument.adoptNode(el));
    await waitUntil(() => el.map != null, 'frame-owned map never initialized', { timeout: 2000 });
    expect(frameProbes).to.be.greaterThan(0);
    expect(frameProbeReleases).to.equal(frameProbes);
    expect(ambientProbes).to.equal(0);

    el.remove();
    document.body.append(document.adoptNode(el));
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="error"]')?.textContent?.trim() ===
        'Current document lacks WebGL2',
      'ambient owner did not replace the frame result',
      { timeout: 2000 },
    );
    expect(ambientProbes).to.be.greaterThan(0);
    expect(el.map).to.equal(undefined);
    expect(removals).to.equal(1);
  } finally {
    el.remove();
    HTMLCanvasElement.prototype.getContext = ambientGetContext;
    frameWindow.HTMLCanvasElement.prototype.getContext = frameGetContext;
    if (ambientIntersectionObserver) {
      Object.defineProperty(window, 'IntersectionObserver', ambientIntersectionObserver);
    } else {
      delete (window as unknown as { IntersectionObserver?: typeof IntersectionObserver })
        .IntersectionObserver;
    }
    if (frameIntersectionObserver) {
      Object.defineProperty(frameWindow, 'IntersectionObserver', frameIntersectionObserver);
    } else {
      delete (frameWindow as unknown as { IntersectionObserver?: typeof IntersectionObserver })
        .IntersectionObserver;
    }
    iframe.remove();
  }
});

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

const CATEGORY_LEGEND = [
  { color: '#f00', label: 'Home', pattern: 'solid' as const, value: 'home' },
  { color: '#00f', label: 'Work', pattern: 'dots' as const, value: 'work' },
];

function legendToggles(el: LyraMap): HTMLButtonElement[] {
  return [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('button[part~="legend-toggle"]')];
}

async function interactiveLegendMap(
  legend: LyraMap['legend'] = CATEGORY_LEGEND,
  hidden?: readonly string[],
): Promise<LyraMap> {
  const el = (await fixture(html`<lr-map engine="maplibre" legend-interactive></lr-map>`)) as LyraMap;
  el.legend = legend;
  if (hidden) el.hiddenCategories = hidden;
  await el.updateComplete;
  return el;
}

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

it('leaves a legend row with no category key inert under legendInteractive', async () => {
  const el = await interactiveLegendMap([
    { color: '#f00', label: 'Home', pattern: 'solid', value: 'home' },
    { color: '#0f0', label: 'Unkeyed', pattern: 'diagonal' },
  ]);
  const rows = [...el.shadowRoot!.querySelectorAll('.legend-row')];

  expect(rows.length).to.equal(2);
  expect(rows[0]!.querySelectorAll('button').length).to.equal(1);
  expect(rows[1]!.querySelectorAll('button').length).to.equal(0);
  expect(rows[1]!.querySelector('[part~="legend-toggle"]') === null).to.be.true;

  const readOnly = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  readOnly.legend = [{ color: '#0f0', label: 'Unkeyed', pattern: 'diagonal' }];
  await readOnly.updateComplete;
  expect(rows[1]!.innerHTML).to.equal(
    readOnly.shadowRoot!.querySelector('.legend-row')!.innerHTML,
  );
});

it('treats hiddenCategories as a key set shared by every row carrying that key', async () => {
  const el = await interactiveLegendMap([
    { color: '#f00', label: 'Home A', pattern: 'solid', value: 'home' },
    { color: '#0f0', label: 'Home B', pattern: 'dots', value: 'home' },
  ]);
  const buttons = legendToggles(el);
  expect(buttons.map((button) => button.getAttribute('aria-pressed'))).to.deep.equal(['true', 'true']);

  buttons[0]!.click();
  await el.updateComplete;
  expect(legendToggles(el).map((button) => button.getAttribute('aria-pressed'))).to.deep.equal([
    'false',
    'false',
  ]);

  legendToggles(el)[1]!.click();
  await el.updateComplete;
  expect(legendToggles(el).map((button) => button.getAttribute('aria-pressed'))).to.deep.equal([
    'true',
    'true',
  ]);
  expect(el.hiddenCategories).to.deep.equal([]);
});

it('toggles a legend category from a native pointer press', async () => {
  const el = await interactiveLegendMap();
  const button = legendToggles(el)[1]!;
  expect(button.getBoundingClientRect().width, 'the toggle has real geometry to point at').to.be.greaterThan(0);
  try {
    await hoverUntilMatched(button, 'the legend toggle never reported :hover');
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'up' });
    await waitUntil(
      () => legendToggles(el)[1]!.getAttribute('aria-pressed') === 'false',
      'the pressed legend toggle never reported aria-pressed="false"',
    );
    expect(el.hiddenCategories).to.deep.equal(['work']);
  } finally {
    await resetMouse();
  }
});

it('toggles a focused legend category with Enter and Space', async () => {
  const el = await interactiveLegendMap();
  await focusByKeyboard(legendToggles(el)[0]!);
  expect(el.shadowRoot!.activeElement === legendToggles(el)[0]).to.be.true;

  await sendKeys({ press: 'Enter' });
  await el.updateComplete;
  expect(el.hiddenCategories).to.deep.equal(['home']);
  expect(legendToggles(el)[0]!.getAttribute('aria-pressed')).to.equal('false');

  await sendKeys({ press: ' ' });
  await el.updateComplete;
  expect(el.hiddenCategories).to.deep.equal([]);
  expect(legendToggles(el)[0]!.getAttribute('aria-pressed')).to.equal('true');
});

it('gives every keyed legend row its own tab stop in DOM order and skips inert rows', async () => {
  const el = await interactiveLegendMap([
    { color: '#f00', label: 'Home', pattern: 'solid', value: 'home' },
    { color: '#0f0', label: 'Unkeyed', pattern: 'diagonal' },
    { color: '#00f', label: 'Work', pattern: 'dots', value: 'work' },
  ]);
  const buttons = legendToggles(el);
  expect(buttons.length).to.equal(2);

  await focusByKeyboard(buttons[0]!);
  await sendKeys({ press: 'Tab' });
  expect(el.shadowRoot!.activeElement === buttons[1]).to.be.true;
  expect(buttons.some((button) => button.hasAttribute('tabindex'))).to.be.false;
});

it('keeps the interactive legend accessible in both visible and hidden states', async () => {
  const el = await interactiveLegendMap();
  await expect(el).to.be.accessible();
  el.hiddenCategories = ['work'];
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

it('announces a legend visibility change through the shared polite light-DOM sink', async () => {
  const el = await interactiveLegendMap();
  legendToggles(el)[0]!.click();
  await el.updateComplete;
  await waitUntil(
    () => politeAnnouncements().includes('Home hidden'),
    'the hide announcement never reached the shared polite sink',
  );
  const sink = document.querySelector<HTMLElement>(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`)!;
  expect(
    sink.parentElement === document.body,
    'the live region lives in the light DOM, not a shadow root',
  ).to.be.true;
  expect(el.shadowRoot!.querySelector('[aria-live]') === null).to.be.true;

  legendToggles(el)[0]!.click();
  await el.updateComplete;
  await waitUntil(
    () => politeAnnouncements().includes('Home shown'),
    'the show announcement never reached the shared polite sink',
  );
});

it('honours a .strings override of legendTypeHidden in the legend toggle announcement', async () => {
  const el = (await fixture(html`<lr-map engine="maplibre" legend-interactive></lr-map>`)) as LyraMap;
  el.strings = { legendTypeHidden: '{label} masqué' };
  el.legend = CATEGORY_LEGEND;
  await el.updateComplete;

  legendToggles(el)[0]!.click();
  await el.updateComplete;
  await waitUntil(
    () => politeAnnouncements().includes('Home masqué'),
    'the overridden hide announcement never reached the shared polite sink',
  );
});

it('keeps a hidden legend toggle distinguishable without color in forced colors', async () => {
  await setForcedColors('active');
  try {
    const el = await interactiveLegendMap(CATEGORY_LEGEND, ['work']);
    const buttons = legendToggles(el);
    expect(getComputedStyle(buttons[1]!).textDecorationLine).to.equal('line-through');
    expect(getComputedStyle(buttons[0]!).textDecorationLine).to.equal('none');
  } finally {
    await setForcedColors('none');
  }
});

it('lays a legend toggle out from the inline start under RTL', async () => {
  const el = (await fixture(html`<lr-map engine="maplibre" dir="rtl" legend-interactive></lr-map>`)) as LyraMap;
  el.legend = CATEGORY_LEGEND;
  await el.updateComplete;
  const button = legendToggles(el)[0]!;

  // Engines report the logical keyword verbatim rather than resolving it, so this asserts that no
  // physical `left`/`right` was hardcoded; the rendered geometry below is the RTL proof.
  expect(getComputedStyle(button).textAlign).to.equal('start');
  const swatch = button.querySelector<HTMLElement>('[part="legend-swatch"]')!;
  const label = button.querySelector<HTMLElement>('span:last-child')!;
  expect(
    swatch.getBoundingClientRect().left,
    'the swatch stays at the inline start, which is the right edge under RTL',
  ).to.be.greaterThan(label.getBoundingClientRect().left);
});

it('floors an interactive legend toggle at the shared icon-button hit area', async () => {
  const el = await interactiveLegendMap();
  const rect = legendToggles(el)[0]!.getBoundingClientRect();
  const probe = document.createElement('span');
  probe.setAttribute('style', 'display:block;inline-size:var(--lr-icon-button-size)');
  el.shadowRoot!.append(probe);
  const floor = Number.parseFloat(getComputedStyle(probe).inlineSize);
  probe.remove();

  expect(floor).to.be.greaterThan(0);
  expect(rect.height).to.be.at.least(floor - 0.5);
  expect(rect.width).to.be.at.least(floor - 0.5);
});

it('emits one cancelable lr-map-legend-toggle-request proposal per legend activation', async () => {
  const el = await interactiveLegendMap();
  const button = legendToggles(el)[1]!;

  const hidePromise = oneEvent(el, 'lr-map-legend-toggle-request');
  button.click();
  const hide = await hidePromise;
  expect(hide.bubbles).to.be.true;
  expect(hide.composed).to.be.true;
  expect(hide.cancelable).to.be.true;
  expect(hide.detail).to.deep.equal({ value: 'work', visible: false, hiddenCategories: ['work'] });
  await el.updateComplete;

  const showPromise = oneEvent(el, 'lr-map-legend-toggle-request');
  legendToggles(el)[1]!.click();
  const show = await showPromise;
  expect(show.detail).to.deep.equal({ value: 'work', visible: true, hiddenCategories: [] });
  await el.updateComplete;
  expect(el.hiddenCategories).to.deep.equal([]);
});

it('lets a lr-map-legend-toggle-request listener veto the visibility change outright', async () => {
  const el = await interactiveLegendMap();
  const announcementsBefore = politeAnnouncements().length;
  el.addEventListener('lr-map-legend-toggle-request', (event) => {
    event.preventDefault();
  });

  legendToggles(el)[0]!.click();
  await el.updateComplete;

  expect(el.hiddenCategories).to.deep.equal([]);
  expect(legendToggles(el)[0]!.getAttribute('aria-pressed')).to.equal('true');
  expect(legendToggles(el)[0]!.getAttribute('part')).to.equal('legend-toggle');
  expect(politeAnnouncements().length).to.equal(announcementsBefore);
});

it('freezes the lr-map-legend-toggle-request detail and its proposed hidden set', async () => {
  const el = await interactiveLegendMap();
  const received = oneEvent(el, 'lr-map-legend-toggle-request');
  legendToggles(el)[0]!.click();
  const event = await received;
  await el.updateComplete;

  expect(Object.isFrozen(event.detail)).to.be.true;
  expect(Object.isFrozen(event.detail.hiddenCategories)).to.be.true;
  expect(() => {
    (event.detail.hiddenCategories as string[]).push('work');
  }).to.throw();
  expect(el.hiddenCategories).to.deep.equal(['home']);
});

it('emits nothing for a programmatic hiddenCategories assignment', async () => {
  const el = await interactiveLegendMap();
  let emitted = 0;
  el.addEventListener('lr-map-legend-toggle-request', () => {
    emitted += 1;
  });

  el.hiddenCategories = ['home'];
  await el.updateComplete;
  el.hiddenCategories = [];
  await el.updateComplete;

  expect(emitted).to.equal(0);
  expect(legendToggles(el)[0]!.getAttribute('aria-pressed')).to.equal('true');
});

// ---------------------------------------------------------------------------
// `legendControlRole` lets an interactive legend row present as a checkbox instead of the default
// toggle button. Default is 'button', which is exactly what 18.1.0 already renders -- these tests
// pin the unset case byte-identical, then check the 'checkbox' branch shares every other behavior
// (click, keyboard, veto, hiddenCategories, sections, collapsing) with the button branch, differing
// only in the exposed role and the aria-pressed/aria-checked attribute.
// ---------------------------------------------------------------------------

it('defaults legendControlRole to button and renders unchanged aria-pressed markup', async () => {
  const el = await interactiveLegendMap();
  expect(el.legendControlRole).to.equal('button');
  // Like every other accessor-backed closed-string reflect property in this codebase (e.g.
  // `lr-heatmap`'s `stickyLabels`), Lit reflects the default onto the attribute on first update
  // because the property is backed by a user-defined get/set pair; that host attribute is
  // unrelated to the LEGEND MARKUP byte-identity this test actually pins below.
  expect(el.getAttribute('legend-control-role')).to.equal('button');

  const buttons = legendToggles(el);
  expect(buttons.map((button) => button.getAttribute('role'))).to.deep.equal([null, null]);
  expect(buttons.map((button) => button.hasAttribute('aria-checked'))).to.deep.equal([false, false]);
  expect(buttons.map((button) => button.getAttribute('aria-pressed'))).to.deep.equal(['true', 'true']);

  el.hiddenCategories = ['work'];
  await el.updateComplete;
  expect(legendToggles(el).map((button) => button.getAttribute('aria-pressed'))).to.deep.equal([
    'true',
    'false',
  ]);
});

it('reflects legendControlRole as a dash-cased attribute and normalizes an unsupported value', async () => {
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.legendControlRole = 'checkbox';
  await el.updateComplete;
  expect(el.getAttribute('legend-control-role')).to.equal('checkbox');
  expect(el.hasAttribute('legendcontrolrole')).to.be.false;

  el.setAttribute('legend-control-role', 'radio');
  await el.updateComplete;
  expect(el.legendControlRole, 'an unsupported value falls back to button').to.equal('button');
  expect(el.getAttribute('legend-control-role')).to.equal('button');
});

function legendCheckboxes(el: LyraMap): HTMLButtonElement[] {
  return [
    ...el.shadowRoot!.querySelectorAll<HTMLButtonElement>(
      'button[part~="legend-toggle"][role="checkbox"]',
    ),
  ];
}

it('renders checkbox semantics with both aria-checked values under legendControlRole="checkbox"', async () => {
  const el = (await fixture(
    html`<lr-map engine="maplibre" legend-interactive legend-control-role="checkbox"></lr-map>`,
  )) as LyraMap;
  el.legend = CATEGORY_LEGEND;
  await el.updateComplete;

  const checkboxes = legendCheckboxes(el);
  expect(checkboxes.length).to.equal(2);
  expect(checkboxes.map((box) => box.getAttribute('role'))).to.deep.equal(['checkbox', 'checkbox']);
  expect(checkboxes.map((box) => box.getAttribute('aria-checked'))).to.deep.equal(['true', 'true']);
  expect(checkboxes.map((box) => box.hasAttribute('aria-pressed'))).to.deep.equal([false, false]);

  el.hiddenCategories = ['work'];
  await el.updateComplete;
  const afterHide = legendCheckboxes(el);
  expect(
    afterHide.map((box) => box.getAttribute('aria-checked')),
    'a hidden category renders unchecked',
  ).to.deep.equal(['true', 'false']);
  expect(afterHide[1]!.getAttribute('part')).to.equal('legend-toggle legend-toggle-hidden');
});

it('toggles a checkbox legend row from a click and round-trips hiddenCategories', async () => {
  const el = (await fixture(
    html`<lr-map engine="maplibre" legend-interactive legend-control-role="checkbox"></lr-map>`,
  )) as LyraMap;
  el.legend = CATEGORY_LEGEND;
  await el.updateComplete;

  legendCheckboxes(el)[0]!.click();
  await el.updateComplete;
  expect(el.hiddenCategories).to.deep.equal(['home']);
  expect(legendCheckboxes(el)[0]!.getAttribute('aria-checked')).to.equal('false');

  legendCheckboxes(el)[0]!.click();
  await el.updateComplete;
  expect(el.hiddenCategories).to.deep.equal([]);
  expect(legendCheckboxes(el)[0]!.getAttribute('aria-checked')).to.equal('true');
});

it('toggles a focused checkbox legend row with Enter and Space', async () => {
  const el = (await fixture(
    html`<lr-map engine="maplibre" legend-interactive legend-control-role="checkbox"></lr-map>`,
  )) as LyraMap;
  el.legend = CATEGORY_LEGEND;
  await el.updateComplete;
  await focusByKeyboard(legendCheckboxes(el)[0]!);
  expect(el.shadowRoot!.activeElement === legendCheckboxes(el)[0]).to.be.true;

  await sendKeys({ press: 'Enter' });
  await el.updateComplete;
  expect(el.hiddenCategories).to.deep.equal(['home']);
  expect(legendCheckboxes(el)[0]!.getAttribute('aria-checked')).to.equal('false');

  await sendKeys({ press: ' ' });
  await el.updateComplete;
  expect(el.hiddenCategories).to.deep.equal([]);
  expect(legendCheckboxes(el)[0]!.getAttribute('aria-checked')).to.equal('true');
});

it('ignores retired lr-map-legend-toggle vetoes while preserving the canonical proposal', async () => {
    const el = await interactiveLegendMap();
    let retired = 0;
    let requested = 0;
    el.addEventListener('lr-map-legend-toggle', (event) => { retired += 1; event.preventDefault(); });
    el.addEventListener('lr-map-legend-toggle-request', () => { requested += 1; });
    legendToggles(el)[0]!.click();
    await el.updateComplete;
    expect(retired).to.equal(0);
    expect(requested).to.equal(1);
    expect(el.hiddenCategories).to.deep.equal(['home']);
  });

it('lets a lr-map-legend-toggle-request listener veto a checkbox row activation outright', async () => {
  const el = (await fixture(
    html`<lr-map engine="maplibre" legend-interactive legend-control-role="checkbox"></lr-map>`,
  )) as LyraMap;
  el.legend = CATEGORY_LEGEND;
  await el.updateComplete;
  el.addEventListener('lr-map-legend-toggle-request', (event) => {
    event.preventDefault();
  });

  legendCheckboxes(el)[0]!.click();
  await el.updateComplete;

  expect(el.hiddenCategories).to.deep.equal([]);
  expect(legendCheckboxes(el)[0]!.getAttribute('aria-checked')).to.equal('true');
  expect(legendCheckboxes(el)[0]!.getAttribute('part')).to.equal('legend-toggle');
});

it('composes legendControlRole="checkbox" with grouped sections', async () => {
  const el = (await fixture(
    html`<lr-map engine="maplibre" legend-interactive legend-control-role="checkbox"></lr-map>`,
  )) as LyraMap;
  el.legend = [
    { color: '#f00', label: 'Bus', pattern: 'solid', value: 'bus', group: 'Transit' },
    { color: '#0f0', label: 'Tram', pattern: 'dots', value: 'tram', group: 'Transit' },
  ];
  await el.updateComplete;

  const checkboxes = legendCheckboxes(el);
  expect(checkboxes.length).to.equal(2);
  expect(checkboxes[0]!.closest('[part="legend-group"]'), 'the checkbox lives inside its section').to
    .exist;

  checkboxes[0]!.click();
  await el.updateComplete;
  expect(el.hiddenCategories).to.deep.equal(['bus']);
  expect(legendCheckboxes(el)[0]!.getAttribute('aria-checked')).to.equal('false');
});

it('composes legendControlRole="checkbox" with legendCollapsible', async () => {
  const el = (await fixture(
    html`<lr-map engine="maplibre" legend-interactive legend-control-role="checkbox" legend-collapsible></lr-map>`,
  )) as LyraMap;
  el.legend = CATEGORY_LEGEND;
  await el.updateComplete;

  expect(legendCheckboxes(el).length).to.equal(2);
  el.legendOpen = false;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('.legend-list')!.hasAttribute('hidden')).to.be.true;
  expect(legendCheckboxes(el).length, 'the checkbox rows still exist while collapsed').to.equal(2);
});

it('stays axe-clean with a checkbox legend, populated and collapsed', async () => {
  const el = (await fixture(
    html`<lr-map engine="maplibre" legend-interactive legend-control-role="checkbox" legend-collapsible></lr-map>`,
  )) as LyraMap;
  el.legend = CATEGORY_LEGEND;
  await el.updateComplete;
  await expect(el).to.be.accessible();

  el.legendOpen = false;
  await el.updateComplete;
  await expect(el).to.be.accessible();
});

it('normalizes a legend assignment that fails Array.isArray (a revoked Proxy) to empty instead of throwing', async () => {
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  const { proxy, revoke } = Proxy.revocable([], {});
  revoke();
  el.legend = proxy as never;
  await el.updateComplete;

  expect(el.legend.length).to.equal(0);
  expect(el.legendProjection.inputCount).to.equal(0);
  expect(el.legendProjection.renderedCount).to.equal(0);
  expect(el.legendProjection.omittedCount).to.equal(0);
  expect(el.legendProjection.truncated).to.be.false;
});

it('normalizes a legend assignment whose own length getter throws to empty instead of throwing', async () => {
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  const hostileLength = new Proxy([{ color: '#f00', label: 'Unreachable', pattern: 'solid' }], {
    get(target, prop, receiver) {
      if (prop === 'length') throw new Error('hostile length getter');
      return Reflect.get(target, prop, receiver);
    },
  });
  el.legend = hostileLength as never;
  await el.updateComplete;

  expect(el.legend.length).to.equal(0);
  expect(el.legendProjection.inputCount).to.equal(0);
  expect(el.legendProjection.renderedCount).to.equal(0);
});

it('keeps every color-only legend category pattern distinct in forced colors', async () => {
  await setForcedColors('active');
  try {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    el.legend = [
      { color: '#f00', label: 'Solid', pattern: 'solid' },
      { color: '#0f0', label: 'Diagonal', pattern: 'diagonal' },
      { color: '#00f', label: 'Dots', pattern: 'dots' },
      { color: '#ff0', label: 'Crosshatch', pattern: 'crosshatch' },
      { color: '#0ff', label: 'Second solid', pattern: 'solid' },
    ];
    await el.updateComplete;
    const swatches = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="legend-swatch"]')];
    const styles = swatches.map((swatch) => getComputedStyle(swatch).borderStyle);
    expect(styles).to.deep.equal(['solid', 'dashed', 'dotted', 'double', 'solid']);
    const widths = swatches.map((swatch) => getComputedStyle(swatch).borderTopWidth);
    expect(
      widths[4],
      'the second solid swatch keeps the same drawn border as the first',
    ).to.equal(widths[0]);
  } finally {
    await setForcedColors('none');
  }
});

it('projects stable parts onto every supported peer-chrome class without erasing tokens', async () => {
  const el = (await fixture(html`
    <lr-map engine="maplibre" .strings=${{ mapToggleAttribution: 'Afficher les attributions' }}></lr-map>
  `)) as LyraMap;
  const root = document.createElement('div');
  const cases = [
    ['maplibregl-marker', 'marker'],
    ['maplibregl-popup', 'popup'],
    ['maplibregl-popup-content', 'popup-content'],
    ['maplibregl-popup-close-button', 'popup-close-button'],
    ['maplibregl-ctrl-attrib', 'attribution'],
    ['maplibregl-ctrl-attrib-button', 'attribution-toggle'],
  ] as const;
  for (const [className] of cases) {
    const node = document.createElement(className.includes('button') ? 'button' : 'div');
    node.className = className;
    node.setAttribute('part', 'peer-token');
    root.append(node);
  }
  (el as unknown as { syncPeerChromeParts(root: ParentNode): void }).syncPeerChromeParts(root);
  for (const [className, part] of cases) {
    const tokens = root.querySelector(`.${className}`)!.getAttribute('part')!.split(/\s+/);
    expect(tokens.includes('peer-token')).to.be.true;
    expect(tokens.includes(part)).to.be.true;
  }
  const toggle = root.querySelector('.maplibregl-ctrl-attrib-button')!;
  expect(toggle.getAttribute('aria-label')).to.equal('Afficher les attributions');
  expect(toggle.getAttribute('title')).to.equal('Afficher les attributions');
});

it('uses the localized map-specific fallback name for unlabeled markers', async () => {
  const el = (await fixture(html`
    <lr-map engine="maplibre" .strings=${{ mapMarker: 'Repère cartographique' }}></lr-map>
  `)) as LyraMap;
  const marker = document.createElement('div');
  const privateMap = el as unknown as {
    configureMarkerInteraction(
      element: HTMLElement,
      activation: { id?: string; lngLat: readonly [number, number]; marker: LyraMapMarker },
    ): void;
  };
  privateMap.configureMarkerInteraction(marker, {
    id: undefined,
    lngLat: [0, 0],
    marker: { lngLat: [0, 0] },
  });
  expect(marker.getAttribute('aria-label')).to.equal('Repère cartographique');
});

it('projects parts onto peer chrome added after map construction', async () => {
  const { el } = await connectedMapWithoutMaplibre();
  const internals = el as unknown as {
    loading: boolean;
    observePeerChrome(): void;
  };
  internals.loading = false;
  el.requestUpdate();
  await el.updateComplete;
  internals.observePeerChrome();
  const container = el.shadowRoot!.querySelector('[part="container"]')!;
  const attribution = document.createElement('div');
  attribution.className = 'maplibregl-ctrl-attrib';
  const toggle = document.createElement('button');
  toggle.className = 'maplibregl-ctrl-attrib-button';
  attribution.append(toggle);
  container.append(attribution);
  await waitUntil(
    () => attribution.part.contains('attribution') && toggle.part.contains('attribution-toggle'),
    'late peer chrome never received stable parts',
  );
  expect(attribution.part.contains('attribution-expanded')).to.equal(true);
  expect(toggle.part.contains('attribution-expanded')).to.equal(true);
});

it('lets public CSS offset the geolocation control group without enlarging its button', async () => {
  const { wrapper, el } = await connectedMapWithoutMaplibre();
  el.classList.add('offset-geolocation');
  const style = document.createElement('style');
  style.textContent = 'lr-map.offset-geolocation::part(geolocate-control) { margin-block-end: 56px; }';
  wrapper.append(style);
  const internals = el as unknown as { loading: boolean; observePeerChrome(): void };
  internals.loading = false;
  el.requestUpdate();
  await el.updateComplete;
  internals.observePeerChrome();
  const group = document.createElement('div');
  group.className = 'maplibregl-ctrl maplibregl-ctrl-group';
  group.setAttribute('part', 'peer-group');
  const button = document.createElement('button');
  button.className = 'maplibregl-ctrl-geolocate';
  group.append(button);
  el.shadowRoot!.querySelector('[part="container"]')!.append(group);

  await waitUntil(() => getComputedStyle(group).marginBlockEnd === '56px', 'the public part offsets the whole geolocation control');
  expect(group.getAttribute('part')?.split(/\s+/)).to.include('peer-group');
  expect(button.getAttribute('part')?.split(/\s+/)).to.include('geolocate');
  expect(getComputedStyle(button).marginBlockEnd).to.equal('0px');
  expect(group.getBoundingClientRect().height).to.be.closeTo(button.getBoundingClientRect().height + 2 * parseFloat(getComputedStyle(group).borderTopWidth), 1);
});

for (const direction of ['ltr', 'rtl'] as const) {
  it(`lets public CSS bound expanded attribution independently of its compact toggle in ${direction}`, async () => {
    const { wrapper, el } = await connectedMapWithoutMaplibre();
    wrapper.dir = direction;
    el.classList.add('bounded-attribution');
    el.style.cssText = 'inline-size: 320px; block-size: 240px';
    const style = document.createElement('style');
    style.textContent = `lr-map.bounded-attribution::part(attribution-content) {
      position: absolute; inset-inline-end: 0; inset-block-end: calc(100% + 8px);
      inline-size: 200px; max-block-size: 64px; overflow: auto;
    }`;
    wrapper.append(style);
    const internals = el as unknown as { loading: boolean; observePeerChrome(): void };
    internals.loading = false;
    el.requestUpdate();
    await el.updateComplete;
    internals.observePeerChrome();
    const attribution = document.createElement('details');
    attribution.className = 'maplibregl-ctrl maplibregl-ctrl-attrib maplibregl-compact';
    const toggle = document.createElement('summary');
    toggle.className = 'maplibregl-ctrl-attrib-button';
    const credits = document.createElement('div');
    credits.className = 'maplibregl-ctrl-attrib-inner';
    credits.setAttribute('part', 'peer-credits');
    credits.textContent = 'Map data contributors and detailed licensing information. '.repeat(20);
    attribution.append(toggle, credits);
    el.shadowRoot!.querySelector('[part="container"]')!.append(attribution);
    await waitUntil(() => getComputedStyle(credits).position === 'absolute', 'the public part positions the credits independently');
    const closedHeight = attribution.getBoundingClientRect().height;
    const closedToggle = toggle.getBoundingClientRect();
    expect(attribution.open).to.be.false;
    attribution.open = true;
    attribution.classList.add('maplibregl-compact-show');

    expect(credits.getAttribute('part')?.split(/\s+/)).to.include('peer-credits');
    expect(getComputedStyle(credits).overflowY).to.equal('auto');
    expect(credits.getBoundingClientRect().height).to.be.closeTo(64, 1);
    expect(credits.scrollHeight).to.be.greaterThan(credits.clientHeight);
    expect(credits.getBoundingClientRect().bottom).to.be.at.most(attribution.getBoundingClientRect().top - 7);
    expect(attribution.getBoundingClientRect().height).to.be.closeTo(closedHeight, 1);
    expect(toggle.getBoundingClientRect().top).to.be.closeTo(closedToggle.top, 1);
    expect(toggle.getBoundingClientRect().width).to.be.closeTo(closedToggle.width, 1);
  });
}

it('paints a theme-aware compact attribution glyph while preserving native disclosure and compact hit targets', async function () {
  requireWebgl2.call(this);
  let loaded = false;
  const el = await fixture<LyraMap>(html`<lr-map engine="maplibre" .mapStyle=${LOCAL_STYLE} label="Attribution example"
    style="inline-size:320px;block-size:240px" @lr-map-load=${() => { loaded = true; }}></lr-map>`);
  await waitUntil(() => loaded, 'map loaded', { timeout: 5000 });
  const { AttributionControl } = await import('maplibre-gl');
  (el.map as unknown as import('maplibre-gl').Map).addControl(new AttributionControl({
    compact: true, customAttribution: '<a href="https://example.com">Example map data</a>',
  }));
  await waitUntil(() => [...el.shadowRoot!.querySelectorAll('[part~="attribution"]')]
    .some((node) => node.textContent?.includes('Example map data')), 'attribution parts ready');
  const attribution = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="attribution"]')]
    .find((node) => node.textContent?.includes('Example map data'))!;
  const summary = attribution.querySelector<HTMLElement>('[part~="attribution-toggle"]')!;
  const glyph = getComputedStyle(summary, '::before');
  expect(glyph.maskImage).to.not.equal('none');
  expect(parseFloat(glyph.width)).to.be.greaterThan(0);
  expect(glyph.backgroundColor).to.equal(getComputedStyle(summary).color);
  expect(summary.getAttribute('aria-label')).to.be.a('string').and.not.equal('');
  const details = summary.parentElement as HTMLDetailsElement;
  const opened = details.open;
  await focusByKeyboard(summary);
  await sendKeys({ press: 'Enter' });
  await waitUntil(() => details.open !== opened, 'native keyboard toggle');
  expect(attribution.querySelector('a')?.getAttribute('href')).to.equal('https://example.com');
  attribution.style.setProperty('--lr-icon-button-size', '24px');
  expect(summary.getBoundingClientRect().width).to.be.at.least(24);
  expect(summary.getBoundingClientRect().height).to.be.at.least(24);
  el.setAttribute('data-lr-theme-scope', '');
  el.style.setProperty('--lr-color-text', 'rgb(221, 238, 255)');
  el.style.setProperty('--lr-color-surface', 'rgb(17, 34, 51)');
  await waitUntil(() => getComputedStyle(summary, '::before').backgroundColor === 'rgb(221, 238, 255)', 'the glyph colour settles after the transition');
  expect(getComputedStyle(summary, '::before').backgroundColor).to.equal('rgb(221, 238, 255)');
  await setForcedColors('active');
  try {
    if (matchMedia('(forced-colors: active)').matches) {
      await waitUntil(() => getComputedStyle(summary, '::before').backgroundColor === getComputedStyle(summary).color, 'forced-colors glyph settles');
      expect(getComputedStyle(summary, '::before').backgroundColor).to.equal(getComputedStyle(summary).color);
    }
  } finally { await setForcedColors('none'); }
});

it('does not let a LyraMapLegendEntry.color value inject extra CSS declarations via the swatch style attribute', async () => {
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.legend = [{ color: 'red; position: fixed; top: 0px', label: 'Bad', pattern: 'solid' }];
  await el.updateComplete;
  const swatch = el.shadowRoot!.querySelector('[part="legend-swatch"]') as HTMLElement;
  // Read the parsed inline style declaration directly — this is what actually
  // detects a second CSS declaration having been injected into the style
  // attribute via string concatenation.
  expect(swatch.style.position).to.equal('');
  expect(swatch.style.top).to.equal('');
});

it('does not accept a non-color CSS value (e.g. url()) as a legend swatch background', async () => {
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.legend = [{ color: 'url(https://attacker.example/beacon.gif)', label: 'Bad', pattern: 'solid' }];
  await el.updateComplete;
  const swatch = el.shadowRoot!.querySelector('[part="legend-swatch"]') as HTMLElement;
  expect(swatch.style.background).to.equal('');
});

it('does not render the legend panel when legend is empty (the default)', async () => {
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  await el.updateComplete;
  // A Lit template's own whitespace/comment nodes mean `[part="legend"]:empty` in CSS
  // never matches (it always has child nodes), so the panel must be omitted from the
  // render output entirely rather than hidden via an `:empty` selector.
  expect(el.shadowRoot!.querySelector('[part="legend"]') == null).to.be.true;
});

it('renders the legend panel once entries are set, and removes it again once cleared', async () => {
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.legend = [{ color: '#f00', label: 'High', pattern: 'solid' }];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="legend"]') != null).to.be.true;

  el.legend = [];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelector('[part="legend"]') == null).to.be.true;
});

describe('aria-label forwarding', () => {
  it('falls back to the localized default when neither label nor a host aria-label is set', async function () {
    requireWebgl2.call(this);
    const el = (await fixture(html`<lr-map engine="maplibre" .mapStyle=${LOCAL_STYLE}></lr-map>`)) as LyraMap;
    await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.getAttribute('role')).to.equal(null);
    expect(base.getAttribute('aria-label')).to.equal(null);
    expect(el.map!.getCanvas().getAttribute('aria-label')).to.equal('Map');
  });

  it('reads back an omitted label as undefined, not the empty string', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    expect(el.label).to.equal(undefined);
  });

  it('uses a .strings override for the localized default when neither label nor a host aria-label is set', async function () {
    requireWebgl2.call(this);
    const el = (await fixture(html`
      <lr-map engine="maplibre" .mapStyle=${LOCAL_STYLE} .strings=${{ map: 'Carte' }}></lr-map>
    `)) as LyraMap;
    await el.updateComplete;
    await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
    expect(el.map!.getCanvas().getAttribute('aria-label')).to.equal('Carte');
  });

  it('uses the label prop when set', async function () {
    requireWebgl2.call(this);
    const el = (await fixture(html`
      <lr-map engine="maplibre" label="Delivery regions" .mapStyle=${LOCAL_STYLE}></lr-map>
    `)) as LyraMap;
    await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
    expect(el.map!.getCanvas().getAttribute('aria-label')).to.equal('Delivery regions');
  });

  it('suppresses the localized default label on the canvas when label is explicitly empty', async function () {
    requireWebgl2.call(this);
    const el = (await fixture(html`
      <lr-map engine="maplibre" label="" .mapStyle=${LOCAL_STYLE}></lr-map>
    `)) as LyraMap;
    await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
    expect(el.map!.getCanvas().getAttribute('aria-label')).to.equal('');
  });

  it('forwards a nonempty host aria-label to the canvas', async function () {
    requireWebgl2.call(this);
    const el = (await fixture(html`
      <lr-map engine="maplibre" aria-label="Forwarded label" .mapStyle=${LOCAL_STYLE}></lr-map>
    `)) as LyraMap;
    await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
    expect(el.map!.getCanvas().getAttribute('aria-label')).to.equal('Forwarded label');
  });

  it('lets a host aria-label win over the label prop', async function () {
    requireWebgl2.call(this);
    const el = (await fixture(
      html`<lr-map engine="maplibre"
        label="Delivery regions"
        aria-label="Forwarded label"
        .mapStyle=${LOCAL_STYLE}
      ></lr-map>`,
    )) as LyraMap;
    await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
    expect(el.map!.getCanvas().getAttribute('aria-label')).to.equal('Forwarded label');
  });

  it('preserves an explicit empty host aria-label on the MapLibre canvas, updates it live, and restores the label fallback after removal', async function () {
    requireWebgl2.call(this);
    const el = (await fixture(
      html`<lr-map engine="maplibre"
        label="Delivery regions"
        aria-label=""
        .mapStyle=${LOCAL_STYLE}
      ></lr-map>`,
    )) as LyraMap;
    await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
    const canvas = () => el.map?.getCanvas();

    expect(canvas()?.getAttribute('aria-label')).to.equal('');

    el.setAttribute('aria-label', 'Live delivery map');
    await el.updateComplete;
    expect(canvas()?.getAttribute('aria-label')).to.equal('Live delivery map');

    el.removeAttribute('aria-label');
    await el.updateComplete;
    expect(canvas()?.getAttribute('aria-label')).to.equal('Delivery regions');
  });
});

it('is accessible', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  el.legend = [
    { color: '#f00', label: 'High', pattern: 'diagonal' },
    { color: '#0f0', label: 'Low', pattern: 'dots' },
  ];
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  await expect(el).to.be.accessible();
});

it('adds a choropleth source + fill layer, and re-applies the color expression on update', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  await waitUntil(() => el.map!.isStyleLoaded(), 'style never loaded', { timeout: 2000 });

  el.choropleth = choropleth('demo-choropleth', [
    [0, '#000000'],
    [10, '#ffffff'],
  ]);
  await el.updateComplete;
  await waitUntil(() => el.map!.getLayer('demo-choropleth-fill') != null, 'layer never added', {
    timeout: 2000,
  });

  expect(el.map!.getSource('demo-choropleth') != null).to.be.true;
  expect(el.map!.getPaintProperty('demo-choropleth-fill', 'fill-color')).to.deep.equal([
    'interpolate',
    ['linear'],
    ['get', 'value'],
    0,
    '#000000',
    10,
    '#ffffff',
  ]);

  // Same sourceId, different stops — the fill-color expression must be re-applied,
  // not just the underlying GeoJSON data.
  el.choropleth = choropleth('demo-choropleth', [
    [0, '#111111'],
    [10, '#eeeeee'],
  ]);
  await el.updateComplete;
  await waitUntil(
    () => {
      const expr = el.map!.getPaintProperty('demo-choropleth-fill', 'fill-color') as unknown[];
      return expr[4] === '#111111';
    },
    'fill-color expression never updated',
    { timeout: 2000 },
  );

  expect(el.map!.getPaintProperty('demo-choropleth-fill', 'fill-color')).to.deep.equal([
    'interpolate',
    ['linear'],
    ['get', 'value'],
    0,
    '#111111',
    10,
    '#eeeeee',
  ]);
});

it('updates fill opacity when existing choropleth and data layers are reused', async () => {
  const { wrapper, el } = await connectedMapWithoutMaplibre('--lr-map-choropleth-fill-opacity: 0.42');
  try {
    const paintCalls: Array<{ layerId: string; name: string; value: unknown }> = [];
    const fakeSource = { setData(): void {} };
    const sources = new Map<string, typeof fakeSource>([
      ['regions', fakeSource],
      ['lr-data-layer-0', fakeSource],
    ]);
    const layers = new Set([
      'regions-fill',
      'lr-data-layer-0-fill',
      'lr-data-layer-0-line',
      'lr-data-layer-0-circle',
    ]);
    const fakeMap = {
      getSource(sourceId: string): typeof fakeSource | undefined {
        return sources.get(sourceId);
      },
      getLayer(layerId: string): object | undefined {
        return layers.has(layerId) ? {} : undefined;
      },
      setPaintProperty(layerId: string, name: string, value: unknown): void {
        paintCalls.push({ layerId, name, value });
      },
      remove(): void {},
    };
    const privateMap = el as unknown as {
      _map?: unknown;
      _styleLoaded: boolean;
      _appliedDataLayerIds: Map<string, string>;
      _appliedChoroplethSourceId?: string;
      _appliedFillLayerId?: string;
      applyChoropleth(): void;
      applyDataLayers(): void;
    };
    privateMap._map = fakeMap;
    privateMap._appliedChoroplethSourceId = 'regions';
    privateMap._appliedFillLayerId = 'regions-fill';
    privateMap._appliedDataLayerIds = new Map([['zones', 'lr-data-layer-0']]);
    el.choropleth = choropleth('regions', [[0, '#000000'], [10, '#ffffff']]);
    el.dataLayers = [{
      sourceId: 'zones',
      geojson: { type: 'FeatureCollection', features: [] },
    }];
    await el.updateComplete;

    privateMap._styleLoaded = true;
    privateMap.applyChoropleth();
    privateMap.applyDataLayers();

    expect(
      paintCalls.find((call) => call.layerId === 'regions-fill' && call.name === 'fill-opacity')?.value,
    ).to.equal(0.42);
    expect(
      paintCalls.find((call) => call.layerId === 'lr-data-layer-0-fill' && call.name === 'fill-opacity')
        ?.value,
    ).to.equal(0.42);
    expect(privateMap._map === fakeMap).to.equal(true);
    expect(sources.get('regions') === fakeSource).to.equal(true);
    expect(sources.get('lr-data-layer-0') === fakeSource).to.equal(true);
    expect(layers.size).to.equal(4);
  } finally {
    wrapper.remove();
  }
});

it('paints a data layer fill and stroke from separate colors when both are given', async () => {
  // A fill and its outline want opposite things on a choropleth-plus-overlay map: the fill competes
  // for area and must sit quiet, while the 1px outline competes with nothing and is the only thing
  // keeping a no-data region's shape readable. Deriving one from the other measured 1.41:1 against
  // a light basemap -- under WCAG 1.4.11's 3:1 floor for graphical objects.
  const { wrapper, el } = await connectedMapWithoutMaplibre();
  try {
    const added: { id: string; paint: Record<string, unknown> }[] = [];
    const fakeMap = {
      getSource: (): undefined => undefined,
      addSource(): void {},
      getLayer: (): undefined => undefined,
      addLayer(spec: { id: string; paint?: Record<string, unknown> }): void {
        added.push({ id: spec.id, paint: spec.paint ?? {} });
      },
      setPaintProperty(): void {},
      remove(): void {},
    };
    const privateMap = el as unknown as { _map?: unknown; applyDataLayers(): void };
    privateMap._map = fakeMap;
    el.dataLayers = [{
      sourceId: 'zones',
      geojson: { type: 'FeatureCollection', features: [] },
      color: 'rgb(1, 2, 3)',
      strokeColor: 'rgb(9, 8, 7)',
    }] as never;
    await el.updateComplete;
    privateMap.applyDataLayers();

    const fill = added.find((layer) => layer.id.endsWith('-fill'));
    const line = added.find((layer) => layer.id.endsWith('-line'));
    const circle = added.find((layer) => layer.id.endsWith('-circle'));
    expect(fill?.paint['fill-color'], 'the fill takes color').to.equal('rgb(1, 2, 3)');
    expect(line?.paint['line-color'], 'the outline takes strokeColor').to.equal('rgb(9, 8, 7)');
    expect(circle?.paint['circle-color'], 'points follow the stroke too').to.equal('rgb(9, 8, 7)');
  } finally {
    wrapper.remove();
  }
});

it('falls back through strokeColor to color to tone', async () => {
  const { wrapper, el } = await connectedMapWithoutMaplibre();
  try {
    const added: { id: string; paint: Record<string, unknown> }[] = [];
    const fakeMap = {
      getSource: (): undefined => undefined,
      addSource(): void {},
      getLayer: (): undefined => undefined,
      addLayer(spec: { id: string; paint?: Record<string, unknown> }): void {
        added.push({ id: spec.id, paint: spec.paint ?? {} });
      },
      setPaintProperty(): void {},
      remove(): void {},
    };
    const privateMap = el as unknown as { _map?: unknown; applyDataLayers(): void };
    privateMap._map = fakeMap;
    el.dataLayers = [{
      sourceId: 'zones',
      geojson: { type: 'FeatureCollection', features: [] },
      color: 'rgb(1, 2, 3)',
    }] as never;
    await el.updateComplete;
    privateMap.applyDataLayers();

    const line = added.find((layer) => layer.id.endsWith('-line'));
    expect(line?.paint['line-color'], 'an unset strokeColor follows color').to.equal('rgb(1, 2, 3)');
  } finally {
    wrapper.remove();
  }
});

it('leaves a tone-only data layer painting exactly as before', async () => {
  const { wrapper, el } = await connectedMapWithoutMaplibre();
  try {
    const added: { id: string; paint: Record<string, unknown> }[] = [];
    const fakeMap = {
      getSource: (): undefined => undefined,
      addSource(): void {},
      getLayer: (): undefined => undefined,
      addLayer(spec: { id: string; paint?: Record<string, unknown> }): void {
        added.push({ id: spec.id, paint: spec.paint ?? {} });
      },
      setPaintProperty(): void {},
      remove(): void {},
    };
    const privateMap = el as unknown as { _map?: unknown; applyDataLayers(): void };
    privateMap._map = fakeMap;
    el.dataLayers = [{
      sourceId: 'zones',
      tone: 'success',
      geojson: { type: 'FeatureCollection', features: [] },
    }];
    await el.updateComplete;
    privateMap.applyDataLayers();

    const fill = added.find((layer) => layer.id.endsWith('-fill'));
    const line = added.find((layer) => layer.id.endsWith('-line'));
    expect(
      fill?.paint['fill-color'] === line?.paint['line-color'],
      'with no explicit colors, fill and stroke still share the tone',
    ).to.be.true;
    expect(String(fill?.paint['fill-color'] ?? ''), 'and it is a real color').to.not.equal('');
  } finally {
    wrapper.remove();
  }
});

it('repaints applied layers once after an ancestor theme mutation without touching map structure or data', async () => {
  const { wrapper, el } = await connectedMapWithoutMaplibre();
  try {
    // Let connection/render mutations drain before arming the fake map; the assertion below then
    // belongs solely to the one synchronous ancestor-theme change batch.
    await aTimeout(0);
    const paintCalls: Array<{ layerId: string; name: string; value: unknown }> = [];
    const nonPaintCalls: string[] = [];
    const fakeMap = {
      getSource(): undefined {
        nonPaintCalls.push('getSource');
        return undefined;
      },
      addSource(): void {
        nonPaintCalls.push('addSource');
      },
      removeSource(): void {
        nonPaintCalls.push('removeSource');
      },
      getLayer(): undefined {
        nonPaintCalls.push('getLayer');
        return undefined;
      },
      addLayer(): void {
        nonPaintCalls.push('addLayer');
      },
      removeLayer(): void {
        nonPaintCalls.push('removeLayer');
      },
      setStyle(): void {
        nonPaintCalls.push('setStyle');
      },
      setPaintProperty(layerId: string, name: string, value: unknown): void {
        paintCalls.push({ layerId, name, value });
      },
      remove(): void {},
    };
    const privateMap = el as unknown as {
      _map?: unknown;
      _styleLoaded: boolean;
      _appliedFillLayerId?: string;
      _appliedDataLayerIds: Map<string, string>;
    };
    el.dataLayers = [{
      sourceId: 'zones',
      tone: 'success',
      geojson: { type: 'FeatureCollection', features: [] },
    }];
    await el.updateComplete;
    privateMap._map = fakeMap;
    privateMap._styleLoaded = true;
    privateMap._appliedFillLayerId = 'regions-fill';
    privateMap._appliedDataLayerIds = new Map([['zones', 'lr-data-layer-0']]);

    wrapper.setAttribute('data-theme', 'dark');
    wrapper.style.setProperty('--lr-map-choropleth-fill-opacity', '0.42');
    wrapper.setAttribute('data-lr-theme-scope', '');
    wrapper.style.setProperty('--lr-theme-color-success-fill-loud', 'rgb(4, 5, 6)');
    await aTimeout(0);

    const successColor = getComputedStyle(el).getPropertyValue('--lr-color-success').trim();
    expect(getComputedStyle(el).getPropertyValue('--lr-map-choropleth-fill-opacity').trim()).to.equal('0.42');
    expect(paintCalls).to.deep.equal([
      { layerId: 'regions-fill', name: 'fill-opacity', value: 0.42 },
      { layerId: 'lr-data-layer-0-fill', name: 'fill-color', value: successColor },
      { layerId: 'lr-data-layer-0-fill', name: 'fill-opacity', value: 0.42 },
      { layerId: 'lr-data-layer-0-line', name: 'line-color', value: successColor },
      { layerId: 'lr-data-layer-0-circle', name: 'circle-color', value: successColor },
    ]);
    expect(nonPaintCalls).to.deep.equal([]);
  } finally {
    wrapper.remove();
  }
});

it('does not mark an empty-stops choropleth as applied, so a later non-empty update for the same sourceId still creates the fill layer', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  await waitUntil(() => el.map!.isStyleLoaded(), 'style never loaded', { timeout: 2000 });

  el.choropleth = choropleth('empty-stops', []);
  await el.updateComplete;

  // An empty `stops` array can't build a valid `interpolate` expression, so no
  // fill layer should be considered applied for it.
  expect(el.map!.getLayer('empty-stops-fill') == null).to.be.true;

  el.choropleth = choropleth('empty-stops', [
    [0, '#000000'],
    [10, '#ffffff'],
  ]);
  await el.updateComplete;
  await waitUntil(
    () => el.map!.getLayer('empty-stops-fill') != null,
    'layer never added once stops became non-empty',
    { timeout: 2000 },
  );

  expect(el.map!.getSource('empty-stops') != null).to.be.true;
  expect(el.map!.getPaintProperty('empty-stops-fill', 'fill-color')).to.deep.equal([
    'interpolate',
    ['linear'],
    ['get', 'value'],
    0,
    '#000000',
    10,
    '#ffffff',
  ]);
});

it('adds the choropleth GeoJSON source without promoteId, so a top-level Feature.id is preserved instead of requiring a duplicate properties.id', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  await waitUntil(() => el.map!.isStyleLoaded(), 'style never loaded', { timeout: 2000 });

  let addSourceOptions: unknown;
  const originalAddSource = el.map!.addSource.bind(el.map);
  el.map!.addSource = ((id: string, options: unknown) => {
    addSourceOptions = options;
    return originalAddSource(id, options as never);
  }) as TestMapInstance['addSource'];

  el.choropleth = choropleth('promote-id-check', [
    [0, '#000000'],
    [10, '#ffffff'],
  ]);
  await el.updateComplete;
  await waitUntil(() => el.map!.getSource('promote-id-check') != null, 'source never added', {
    timeout: 2000,
  });

  expect(addSourceOptions).to.not.have.property('promoteId');
});

it('fires lr-map-click with the lngLat and no feature when there is no choropleth', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  // Pointer interaction starts once the style can be hit-tested.
  await el.whenStyleReady();

  let detail: { lngLat: [number, number]; feature?: unknown } | undefined;
  el.addEventListener('lr-map-click', (e) => (detail = (e as CustomEvent).detail));
  el.map!.fire('click', { lngLat: { lng: 1, lat: 2 }, point: { x: 0, y: 0 } });

  expect(detail).to.exist;
  expect(detail!.lngLat).to.deep.equal([1, 2]);
  expect(detail!.feature).to.be.undefined;
});

it('detaches and freezes lr-map-click coordinates while retaining the feature identity', () => {
  type MapClickDetail = {
    readonly lngLat: readonly [number, number];
    readonly feature: object | undefined;
  };
  type MapClickEmitter = {
    emit(name: 'lr-map-click', detail: MapClickDetail): CustomEvent<MapClickDetail>;
  };

  const el = document.createElement('lr-map') as LyraMap;
  el.engine = 'maplibre';
  const lngLat: [number, number] = [7, 8];
  const feature = { id: 'station' };
  const source = { lngLat, feature };
  const event = (el as unknown as MapClickEmitter).emit('lr-map-click', source);

  lngLat[0] = 99;
  expect(event.detail === source).to.equal(false);
  expect(event.detail.lngLat === lngLat).to.equal(false);
  expect(event.detail.lngLat).to.deep.equal([7, 8]);
  expect(event.detail.feature === feature).to.equal(true);
  expect(Object.isFrozen(event.detail)).to.equal(true);
  expect(Object.isFrozen(event.detail.lngLat)).to.equal(true);
});

it('attaches the clicked choropleth feature to lr-map-click when one exists at the point', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  await waitUntil(() => el.map!.isStyleLoaded(), 'style never loaded', { timeout: 2000 });

  el.choropleth = choropleth('click-choropleth', [
    [0, '#000000'],
    [10, '#ffffff'],
  ]);
  await el.updateComplete;
  await waitUntil(() => el.map!.getLayer('click-choropleth-fill') != null, 'layer never added', {
    timeout: 2000,
  });

  // queryRenderedFeatures requires the layer to actually be painted on screen,
  // which real raster/vector tiles aren't guaranteed to be in a headless test —
  // stub it to deterministically simulate a hit under the click point.
  const fakeFeature = {
    type: 'Feature',
    properties: { value: 5 },
    geometry: { type: 'Point', coordinates: [0, 0] },
    layer: { id: 'click-choropleth-fill' },
  };
  el.map!.queryRenderedFeatures = (() => [fakeFeature]) as TestMapInstance['queryRenderedFeatures'];

  let detail: { lngLat: [number, number]; feature?: unknown } | undefined;
  el.addEventListener('lr-map-click', (e) => (detail = (e as CustomEvent).detail));
  el.map!.fire('click', { lngLat: { lng: 3, lat: 4 }, point: { x: 10, y: 10 } });

  expect(detail).to.exist;
  expect(detail!.lngLat).to.deep.equal([3, 4]);
  expect(detail!.feature).to.equal(fakeFeature);
});

it('does not query the choropleth fill layer on click before it has been added to the style', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  el.choropleth = choropleth('vanishing-choropleth', [
    [0, '#000000'],
    [10, '#ffffff'],
  ]);
  await el.updateComplete;
  await waitUntilMapLoaded(el);
  await waitUntil(() => el.map!.getLayer('vanishing-choropleth-fill') != null, 'layer never added', {
    timeout: 2000,
  });
  // Deterministically reproduces "the click handler's own _appliedFillLayerId bookkeeping still
  // names a layer, but that id no longer exists in the live style" -- previously this test tried
  // to observe that same state by reading el.map before its real async 'load' event (and
  // therefore applyChoropleth()) had fired, racing real browser/GL timing. That race was the
  // actual cause of two separate CI failures (a WebKit full-engine shard, then Safari's "Test All
  // Browsers" job): on a fast runner 'load' can win before any poll notices, so the layer already
  // existed by the time the old assertion ran. Removing the real maplibre-gl layer directly, once
  // it has genuinely been added, exercises the exact same click-handler branch
  // (candidate!.getLayer(fillLayerId) ? query : []) with no timing dependency at all.
  el.map!.removeLayer('vanishing-choropleth-fill');
  expect(el.map!.getLayer('vanishing-choropleth-fill') == null).to.be.true;

  let queried = false;
  const original = el.map!.queryRenderedFeatures.bind(el.map);
  el.map!.queryRenderedFeatures = ((...args: Parameters<typeof original>) => {
    queried = true;
    return original(...args);
  }) as TestMapInstance['queryRenderedFeatures'];

  let detail: { lngLat: [number, number]; feature?: unknown } | undefined;
  el.addEventListener('lr-map-click', (e) => (detail = (e as CustomEvent).detail));
  el.map!.fire('click', { lngLat: { lng: 5, lat: 6 }, point: { x: 0, y: 0 } });

  // Querying a layer id that doesn't exist yet in the style fires a maplibre-gl
  // error event; the click handler must check the layer exists first instead.
  expect(queried).to.be.false;
  expect(detail).to.exist;
  expect(detail!.feature).to.be.undefined;
});

it('removes the choropleth layer and source when choropleth is cleared', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  await waitUntil(() => el.map!.isStyleLoaded(), 'style never loaded', { timeout: 2000 });

  el.choropleth = choropleth('regions', [
    [0, '#fff'],
    [10, '#000'],
  ]);
  await el.updateComplete;
  await waitUntil(() => el.map!.getLayer('regions-fill') != null, 'layer never added', {
    timeout: 2000,
  });

  expect(el.map!.getLayer('regions-fill') != null).to.be.true;
  expect(el.map!.getSource('regions') != null).to.be.true;

  el.choropleth = undefined;
  await el.updateComplete;

  expect(el.map!.getLayer('regions-fill') == null).to.be.true;
  expect(el.map!.getSource('regions') == null).to.be.true;
});

it('removes the old choropleth layer/source when sourceId changes', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  await waitUntil(() => el.map!.isStyleLoaded(), 'style never loaded', { timeout: 2000 });

  el.choropleth = choropleth('regions-a', [
    [0, '#fff'],
    [10, '#000'],
  ]);
  await el.updateComplete;
  await waitUntil(() => el.map!.getLayer('regions-a-fill') != null, 'layer never added', {
    timeout: 2000,
  });

  el.choropleth = choropleth('regions-b', [
    [0, '#fff'],
    [10, '#000'],
  ]);
  await el.updateComplete;

  expect(el.map!.getLayer('regions-a-fill') == null).to.be.true;
  expect(el.map!.getSource('regions-a') == null).to.be.true;
  expect(el.map!.getLayer('regions-b-fill') != null).to.be.true;
  expect(el.map!.getSource('regions-b') != null).to.be.true;
});

it('calls setStyle when mapStyle changes after the map has mounted', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  await waitUntil(() => el.map!.isStyleLoaded(), 'style never loaded', { timeout: 2000 });

  let calledWith: unknown;
  el.map!.setStyle = ((style: unknown) => {
    calledWith = style;
    return el.map;
  }) as TestMapInstance['setStyle'];

  const NEXT_STYLE = {
    ...LOCAL_STYLE,
    sources: { demo2: LOCAL_STYLE.sources.demo },
  } satisfies LyraMapStyleSpecification;
  el.mapStyle = NEXT_STYLE;
  await el.updateComplete;

  expect(calledWith).to.deep.equal(NEXT_STYLE);
  expect(calledWith).not.to.equal(NEXT_STYLE);
  expect(Object.isFrozen(calledWith)).to.be.true;
  expect(
    Object.isFrozen((calledWith as typeof NEXT_STYLE).sources)
  ).to.be.true;
});

it('accepts the string style-URL form of mapStyle and passes it through to setStyle, not just the StyleSpecification object form', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  await waitUntil(() => el.map!.isStyleLoaded(), 'style never loaded', { timeout: 2000 });

  let calledWith: unknown;
  el.map!.setStyle = ((style: unknown) => {
    calledWith = style;
    return el.map;
  }) as TestMapInstance['setStyle'];

  el.mapStyle = 'https://example.test/lr-map-style.json';
  await el.updateComplete;

  expect(calledWith).to.equal('https://example.test/lr-map-style.json');
});

it('constructs the underlying maplibregl.Map with a string style-URL mapStyle set from initial mount, and maplibre-gl actually requests and loads it as a style', async function () {
  requireWebgl2.call(this);
  // Fully stubbed (never touches the real network, so this doesn't depend on
  // outbound network access being available in CI) -- proves the string
  // flowed all the way into maplibre-gl's own style-loading request and
  // successfully loaded, not merely that `new Map({ style })` accepted a
  // string without throwing synchronously.
  const requestedUrls: string[] = [];
  const originalFetch = window.fetch.bind(window);
  window.fetch = ((input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url.includes('lr-map-style.json')) {
      requestedUrls.push(url);
      return Promise.resolve(
        new Response(JSON.stringify(LOCAL_STYLE), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        }),
      );
    }
    return originalFetch(input, init);
  }) as typeof window.fetch;

  const el = document.createElement('lr-map') as LyraMap;
  el.engine = 'maplibre';
  el.mapStyle = 'https://example.test/lr-map-style.json';
  document.body.appendChild(el);
  try {
    await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
    await waitUntil(
      () => requestedUrls.length > 0,
      'the string mapStyle was never requested as a style',
      { timeout: 2000 },
    );
    await waitUntil(
      () => el.map!.isStyleLoaded(),
      'the style loaded from the string mapStyle never finished loading',
      { timeout: 2000 },
    );
  } finally {
    el.remove();
    window.fetch = originalFetch;
  }
});

it('re-applies the choropleth once the new style finishes loading after a mapStyle change', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  await waitUntil(() => el.map!.isStyleLoaded(), 'style never loaded', { timeout: 2000 });

  el.choropleth = choropleth('style-reload', [
    [0, '#000000'],
    [10, '#ffffff'],
  ]);
  await el.updateComplete;
  await waitUntil(() => el.map!.getLayer('style-reload-fill') != null, 'layer never added', {
    timeout: 2000,
  });

  // A real setStyle() call wipes every layer/source maplibre-gl knows about;
  // once its own 'style.load' fires, the previously-applied choropleth must
  // be re-added rather than left missing. (Keeps the same "demo" source id
  // so the new style itself is valid — only the base layer's paint
  // changes — unlike the sibling "calls setStyle..." test above, which
  // stubs setStyle() out entirely and so never actually applies its
  // mismatched source/layer ids.)
  const NEXT_STYLE = {
    ...LOCAL_STYLE,
    layers: [{ id: 'demo', type: 'fill', source: 'demo', paint: { 'fill-opacity': 0.9 } }],
  } satisfies LyraMapStyleSpecification;
  el.mapStyle = NEXT_STYLE;
  await el.updateComplete;

  await waitUntil(() => el.map!.getLayer('style-reload-fill') != null, 'choropleth never re-applied', {
    timeout: 2000,
  });
  expect(el.map!.getSource('style-reload') != null).to.be.true;
});

describe('dataLayers', () => {
  const POLY_LAYER = {
    sourceId: 'zones',
    geojson: {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] },
          properties: {},
        },
      ],
    },
  } as unknown as import('../../lr-map.js').LyraMapGeoJsonDataLayer;

  it('defaults to an empty array with zero behavior change', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    expect(el.dataLayers).to.deep.equal([]);
  });

  it('retains the first unique nonempty data-layer sourceId before reconciliation', async function () {
    requireWebgl2.call(this);
    const el = await fixture<LyraMap>(html`<lr-map engine="maplibre"></lr-map>`);
    el.mapStyle = LOCAL_STYLE;
    el.dataLayers = [POLY_LAYER];
    await el.updateComplete;
    await waitUntilMapLoaded(el);
    await waitUntil(() => Boolean(dataLayerResourceId(el, 'zones')), 'source never added', { timeout: 2000 });

    const sourceId = dataLayerResourceId(el, 'zones');
    const source = el.map!.getSource(sourceId) as { setData: (geojson: unknown) => void };
    const updates: unknown[] = [];
    const originalSetData = source.setData.bind(source);
    source.setData = (geojson: unknown) => {
      updates.push(geojson);
      originalSetData(geojson);
    };
    const firstGeojson = { type: 'FeatureCollection', features: [] } as const;
    const duplicateGeojson = {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', geometry: null, properties: { duplicate: true } }],
    } as const;

    el.dataLayers = [
      { sourceId: '', geojson: firstGeojson },
      { sourceId: ' zones ', geojson: firstGeojson },
      { sourceId: 'zones', geojson: duplicateGeojson },
    ] as unknown as typeof el.dataLayers;
    await el.updateComplete;

    expect(updates).to.deep.equal([firstGeojson]);
    const applied = (el as unknown as { _appliedDataLayerIds: Map<string, string> })._appliedDataLayerIds;
    expect([...applied.keys()]).to.deep.equal(['zones']);
  });

  it('keeps a colliding base-style source owned by its style across add and removal', async function () {
    requireWebgl2.call(this);
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    el.mapStyle = LOCAL_STYLE;
    el.dataLayers = [{ ...POLY_LAYER, sourceId: 'demo' }];
    await el.updateComplete;
    await waitUntilMapLoaded(el);
    await waitUntil(() => {
      const dataSourceId = dataLayerResourceId(el, 'demo');
      return Boolean(dataSourceId && el.map!.getSource(dataSourceId));
    }, 'component-owned source never became available', { timeout: 2000 });

    const dataSourceId = dataLayerResourceId(el, 'demo');
    expect(dataSourceId === 'demo').to.be.false;
    expect(el.map!.getSource('demo') != null).to.be.true;
    expect(el.map!.getSource(dataSourceId) != null).to.be.true;

    el.dataLayers = [];
    await el.updateComplete;

    expect(el.map!.getSource('demo') != null).to.be.true;
    expect(el.map!.getSource(dataSourceId) == null).to.be.true;
  });

  it('adds a source and fill/line/circle layers per entry once the style loads', async function () {
    requireWebgl2.call(this);
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    el.mapStyle = LOCAL_STYLE;
    el.dataLayers = [POLY_LAYER];
    await el.updateComplete;
    await waitUntilMapLoaded(el);
    await waitUntil(() => {
      const sourceId = dataLayerResourceId(el, 'zones');
      return el.map!.getLayer(`${sourceId}-fill`) != null;
    }, 'fill layer never added', {
      timeout: 2000,
    });

    const sourceId = dataLayerResourceId(el, 'zones');
    expect(el.map!.getSource(sourceId) != null).to.be.true;
    expect(el.map!.getLayer(`${sourceId}-fill`) != null).to.be.true;
    expect(el.map!.getLayer(`${sourceId}-line`) != null).to.be.true;
  });

  it('removing an entry (dataLayers reassigned without it) removes its source/layers, leaking nothing', async function () {
    requireWebgl2.call(this);
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    el.mapStyle = LOCAL_STYLE;
    el.dataLayers = [POLY_LAYER];
    await el.updateComplete;
    await waitUntilMapLoaded(el);
    await waitUntil(() => {
      const sourceId = dataLayerResourceId(el, 'zones');
      return el.map!.getLayer(`${sourceId}-fill`) != null;
    }, 'fill layer never added', {
      timeout: 2000,
    });
    const sourceId = dataLayerResourceId(el, 'zones');

    el.dataLayers = [];
    await el.updateComplete;

    expect(el.map!.getSource(sourceId) == null).to.be.true;
    expect(el.map!.getLayer(`${sourceId}-fill`) == null).to.be.true;
    expect(el.map!.getLayer(`${sourceId}-line`) == null).to.be.true;
    expect(el.map!.getLayer(`${sourceId}-circle`) == null).to.be.true;
  });

  it('updates existing source data in place when the same sourceId is reassigned with new geojson', async function () {
    requireWebgl2.call(this);
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    el.mapStyle = LOCAL_STYLE;
    el.dataLayers = [POLY_LAYER];
    await el.updateComplete;
    await waitUntilMapLoaded(el);
    await waitUntil(() => {
      const sourceId = dataLayerResourceId(el, 'zones');
      return el.map!.getSource(sourceId) != null;
    }, 'source never added', { timeout: 2000 });

    const sourceId = dataLayerResourceId(el, 'zones');
    const source = el.map!.getSource(sourceId) as { setData: (g: unknown) => void };
    let called = 0;
    const originalSetData = source.setData.bind(source);
    source.setData = (g: unknown) => {
      called++;
      originalSetData(g);
    };

    el.dataLayers = [{ ...POLY_LAYER, geojson: { type: 'FeatureCollection', features: [] } }];
    await el.updateComplete;

    expect(called).to.equal(1);
    expect(el.map!.getSource(sourceId) === source).to.be.true;
  });

  it('re-applies dataLayers after a mapStyle change (style.load handshake)', async function () {
    requireWebgl2.call(this);
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    el.mapStyle = LOCAL_STYLE;
    el.dataLayers = [POLY_LAYER];
    await el.updateComplete;
    await waitUntilMapLoaded(el);
    await waitUntil(() => {
      const sourceId = dataLayerResourceId(el, 'zones');
      return el.map!.getLayer(`${sourceId}-fill`) != null;
    }, 'fill layer never added', {
      timeout: 2000,
    });

    // Same "demo" source id as LOCAL_STYLE so the new style itself stays valid --
    // only the base layer's paint changes -- mirroring the sibling choropleth
    // "re-applies the choropleth once the new style finishes loading" test above.
    const NEXT_STYLE = {
      ...LOCAL_STYLE,
      layers: [{ id: 'demo', type: 'fill', source: 'demo', paint: { 'fill-opacity': 0.9 } }],
    } satisfies LyraMapStyleSpecification;
    el.mapStyle = NEXT_STYLE;
    await el.updateComplete;

    await waitUntil(() => {
      const sourceId = dataLayerResourceId(el, 'zones');
      return el.map!.getLayer(`${sourceId}-fill`) != null;
    }, 'dataLayers never re-applied', {
      timeout: 2000,
    });
    expect(el.map!.getSource(dataLayerResourceId(el, 'zones')) != null).to.be.true;
  });

  it('caps dataLayers at MAX_MAP_DATA_LAYERS, only applying the capped count of sources/layers', async function () {
    requireWebgl2.call(this);
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    el.mapStyle = LOCAL_STYLE;
    const CAP = 100; // mirrors map.class.ts's private MAX_MAP_DATA_LAYERS
    el.dataLayers = Array.from({ length: CAP * 2 }, (_, index) => ({
      ...POLY_LAYER,
      sourceId: `zone-${index}`,
    })) as unknown as typeof el.dataLayers;
    await el.updateComplete;
    await waitUntilMapLoaded(el);
    await waitUntil(
      () => Boolean(dataLayerResourceId(el, `zone-${CAP - 1}`)),
      'last within-cap data layer never applied',
      { timeout: 5000 },
    );

    const applied = (el as unknown as { _appliedDataLayerIds: Map<string, string> })._appliedDataLayerIds;
    expect(applied.size).to.equal(CAP);
    expect(dataLayerResourceId(el, `zone-${CAP}`)).to.equal('');
  });
});

it('adds a maplibregl.Marker per entry in markers', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  el.map!.fire('load');

  el.markers = [
    { id: 'a', lngLat: [10, 20], label: 'Station A' },
    { id: 'b', lngLat: [11, 21], label: 'Station B' },
  ];
  await el.updateComplete;

  expect(el.shadowRoot!.querySelectorAll('.maplibregl-marker').length).to.equal(2);
  const labels = [...el.shadowRoot!.querySelectorAll('.maplibregl-marker')].map(
    (marker) => marker.getAttribute('aria-label'),
  );
  expect(labels).to.deep.equal(['Station A', 'Station B']);
  await expect(el).to.be.accessible();
});

it('exposes every declarative marker as a named button and emits one immutable activation per pointer, Enter, or Space action', async () => {
  const { el } = await connectedMapWithoutMaplibre();
  const markerElement = document.createElement('div');
  const authoredMarker = Object.freeze({
    id: ' station-a ',
    lngLat: Object.freeze([6.13, 49.61] as const),
    label: 'Station A',
    color: '#123456',
  });
  const details: LyraMapMarkerActivationDetail[] = [];
  const events: CustomEvent<LyraMapMarkerActivationDetail>[] = [];
  el.addEventListener('lr-map-marker-activate', (event) => {
    events.push(event);
    details.push(event.detail);
  });
  const privateMap = el as unknown as {
    configureMarkerInteraction(
      element: HTMLElement,
      activation: { id?: string; lngLat: readonly [number, number]; marker: LyraMapMarker },
    ): void;
  };
  privateMap.configureMarkerInteraction(markerElement, {
    id: 'station-a',
    lngLat: [6.13, 49.61],
    marker: authoredMarker,
  });

  expect(markerElement.getAttribute('role')).to.equal('button');
  expect(markerElement.getAttribute('tabindex')).to.equal('0');
  expect(markerElement.getAttribute('aria-label')).to.equal('Station A');

  for (const init of [{ key: ' ', ctrlKey: true }, { key: 'Enter', isComposing: true },
    { key: 'Enter', keyCode: 229 }]) {
    const key = new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true });
    markerElement.dispatchEvent(key);
    expect(key.defaultPrevented).to.equal(false);
  }
  expect(details).to.have.length(0);

  markerElement.click();
  markerElement.dispatchEvent(new KeyboardEvent('keydown', {
    key: 'Enter', bubbles: true, composed: true, cancelable: true,
  }));
  const space = new KeyboardEvent('keydown', {
    key: ' ', bubbles: true, composed: true, cancelable: true,
  });
  markerElement.dispatchEvent(space);

  expect(space.defaultPrevented, 'Space activates without scrolling the page').to.be.true;
  expect(details.map((detail) => detail.source)).to.deep.equal([
    'pointer',
    'keyboard',
    'keyboard',
  ]);
  expect(details.every((detail) => detail.id === 'station-a')).to.be.true;
  expect(details[0]!.lngLat).to.deep.equal([6.13, 49.61]);
  expect(details[0]!.marker.label).to.equal('Station A');
  expect(Object.isFrozen(details[0])).to.be.true;
  expect(Object.isFrozen(details[0]!.lngLat)).to.be.true;
  expect(Object.isFrozen(details[0]!.marker)).to.be.true;
  expect(events.every((event) => event.bubbles && event.composed)).to.be.true;
  expect(events.every((event) => event.cancelable)).to.be.true;

  const repeated = new KeyboardEvent('keydown', {
    key: 'Enter', repeat: true, bubbles: true, cancelable: true,
  });
  markerElement.dispatchEvent(repeated);
  const vetoed = new KeyboardEvent('keydown', {
    key: ' ', bubbles: true, cancelable: true,
  });
  vetoed.preventDefault();
  markerElement.dispatchEvent(vetoed);
  const canceledClick = new MouseEvent('click', { bubbles: true, cancelable: true });
  canceledClick.preventDefault();
  markerElement.dispatchEvent(canceledClick);
  markerElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  expect(
    details.length,
    'repeat, already-consumed, canceled pointer, and unrelated keys do not activate',
  ).to.equal(3);

  privateMap.configureMarkerInteraction(markerElement, {
    id: undefined,
    lngLat: [2.35, 48.86],
    marker: { lngLat: [2.35, 48.86], label: 'Updated marker' },
  });
  markerElement.click();
  expect(details[3]!['id']).to.equal(undefined);
  expect(details[3]!['lngLat']).to.deep.equal([2.35, 48.86]);
  expect((details[3]!['marker'] as { label?: string }).label).to.equal('Updated marker');
});

it('caps markers at MAX_MAP_MARKERS, creating only the capped count of marker DOM elements', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  el.map!.fire('load');

  const CAP = 2_000; // mirrors map.class.ts's private MAX_MAP_MARKERS
  el.markers = Array.from({ length: CAP * 2 }, (_, index) => ({
    id: `marker-${index}`,
    lngLat: [0, 0] as [number, number],
  }));
  await el.updateComplete;

  expect(el.shadowRoot!.querySelectorAll('.maplibregl-marker').length).to.equal(CAP);
});

it('provides shadow-local layout for MapLibre canvas, markers, and popups without document CSS', async function () {
  requireWebgl2.call(this);
  const module = await loadMaplibre();
  if (!module) throw new Error('maplibre-gl test peer is unavailable');
  const el = document.createElement('lr-map') as LyraMap;
  el.engine = 'maplibre';
  (el as unknown as { loadLibrary: () => Promise<typeof module> }).loadLibrary = () =>
    Promise.resolve(module);
  el.style.cssText = 'inline-size: 20rem; block-size: 12rem';
  el.mapStyle = LOCAL_STYLE;
  let resolveCanvas!: (canvas: HTMLCanvasElement) => void;
  const canvasReady = new Promise<HTMLCanvasElement>((resolve) => {
    resolveCanvas = resolve;
  });
  setMapCanvasReadyCallback(el, resolveCanvas);
  document.body.append(el);
  (el as unknown as { visible: boolean }).visible = true;

  try {
    const canvas = await canvasReady;
    expect(el.map != null).to.be.true;
    el.map!.fire('load');
    el.markers = [{ id: 'station', lngLat: [10, 20], label: 'Station A' }];
    await el.updateComplete;

    const container = el.shadowRoot!.querySelector('[part="container"]') as HTMLElement;
    const marker = el.shadowRoot!.querySelector('.maplibregl-marker') as HTMLElement;
    const controlCorner = el.shadowRoot!.querySelector(
      '.maplibregl-ctrl-bottom-right',
    ) as HTMLElement;

    expect(container.clientWidth).to.be.greaterThan(0);
    expect(container.clientHeight).to.be.greaterThan(0);
    expect(canvas.clientWidth).to.equal(container.clientWidth);
    expect(canvas.clientHeight).to.equal(container.clientHeight);
    expect(getComputedStyle(canvas).position).to.equal('absolute');
    expect(getComputedStyle(marker).position).to.equal('absolute');
    expect(controlCorner.parentElement?.part.contains('controls-bottom')).to.equal(true);
    expect(controlCorner.getBoundingClientRect().bottom).to.be.closeTo(container.getBoundingClientRect().bottom, 1);
    expect(controlCorner.getBoundingClientRect().right).to.be.closeTo(container.getBoundingClientRect().right, 1);
    expect(getComputedStyle(controlCorner).pointerEvents).to.equal('none');

    marker.click();
    await waitUntil(
      () => el.shadowRoot!.querySelector('.maplibregl-popup') != null,
      'popup never opened',
    );
    const popup = el.shadowRoot!.querySelector('.maplibregl-popup') as HTMLElement;
    const popupContent = el.shadowRoot!.querySelector('.maplibregl-popup-content') as HTMLElement;
    const popupClose = el.shadowRoot!.querySelector('.maplibregl-popup-close-button') as HTMLElement;
    expect(marker.getAttribute('part')?.split(/\s+/).includes('marker')).to.be.true;
    expect(popup.getAttribute('part')?.split(/\s+/).includes('popup')).to.be.true;
    expect(popupContent.getAttribute('part')?.split(/\s+/).includes('popup-content')).to.be.true;
    expect(popupClose.getAttribute('part')?.split(/\s+/).includes('popup-close-button')).to.be.true;
    expect(popupClose.getAttribute('aria-label')).to.equal('Close Station A');
    expect(getComputedStyle(popup).position).to.equal('absolute');
    expect(getComputedStyle(popup).display).to.equal('flex');
    expect(getComputedStyle(popup).pointerEvents).to.equal('none');
    expect(getComputedStyle(popupContent).pointerEvents).to.equal('auto');
    expect(getComputedStyle(popupClose).position).to.equal('absolute');
    for (const direction of ['rtl', 'ltr']) {
      el.dir = direction;
      await el.updateComplete;
      await aTimeout(0);
      const origin = container.getBoundingClientRect();
      for (const overlay of [marker, popup]) {
        const style = getComputedStyle(overlay);
        expect(style.transform).to.not.equal('none');
        const transform = new DOMMatrix(style.transform);
        const rect = overlay.getBoundingClientRect();
        expect(rect.left - origin.left, `${direction} peer overlay origin`).to.be.closeTo(transform.e, 1);
        expect(rect.top - origin.top, `${direction} peer overlay origin`).to.be.closeTo(transform.f, 1);
      }
    }
  } finally {
    setMapCanvasReadyCallback(el, null);
    el.remove();
  }
});

it('lets inherited CSS properties theme popup-close-button hover and active states without changing their defaults', async () => {
  const { wrapper, el } = await connectedMapWithoutMaplibre();
  const popup = document.createElement('div');
  const close = document.createElement('button');
  popup.className = 'maplibregl-popup-content';
  popup.style.inlineSize = '10rem';
  popup.style.blockSize = '8rem';
  close.className = 'maplibregl-popup-close-button';
  close.type = 'button';
  close.textContent = 'Close';
  popup.append(close);
  el.shadowRoot!.append(popup);

  const rect = close.getBoundingClientRect();
  expect(rect.width, 'the close button has real geometry to point at').to.be.greaterThan(0);
  try {
    await hoverUntilMatched(close, 'the popup close button never reported :hover');
    const expectedHoverBackground = resolvedInShadow(el, 'background: var(--lr-color-brand-quiet)', 'background-color');
    const expectedHoverColor = resolvedInShadow(el, 'color: var(--lr-color-brand)', 'color');
    // The hover rule retints background-color AND color, and both ease independently over
    // --lr-transition-fast. Polling only the background can therefore return on a frame whose
    // rounded color is still a step short of the brand token, so wait for the pair.
    await waitUntil(
      () =>
        getComputedStyle(close).backgroundColor === expectedHoverBackground &&
        getComputedStyle(close).color === expectedHoverColor,
      'close background color and text color never reached their hover values',
    );
    expect(getComputedStyle(close).color).to.equal(expectedHoverColor);
    await sendMouse({ type: 'down' });
    await waitUntil(() => getComputedStyle(close).backgroundColor === resolvedInShadow(el, 'background: color-mix(in oklab, var(--lr-color-brand-quiet), var(--lr-color-mix-partner) var(--lr-color-mix-active))', 'background-color', ), 'close background color never reached its pressed value');
    expect(getComputedStyle(close).color).to.equal(
      resolvedInShadow(el, 'color: var(--lr-color-brand)', 'color'),
    );
    await sendMouse({ type: 'up' });

    // The button is still hovered here, so this is a live value change on an already-rendered,
    // transition-eligible property (background-color/color both ease over --lr-transition-fast) --
    // poll for the retinted value rather than reading synchronously.
    wrapper.style.setProperty('--lr-map-popup-close-button-hover-bg', 'rgb(1, 2, 3)');
    wrapper.style.setProperty('--lr-map-popup-close-button-hover-color', 'rgb(4, 5, 6)');
    wrapper.style.setProperty('--lr-map-popup-close-button-active-bg', 'rgb(7, 8, 9)');
    wrapper.style.setProperty('--lr-map-popup-close-button-active-color', 'rgb(10, 11, 12)');
    await waitUntil(
      () =>
        getComputedStyle(close).backgroundColor === 'rgb(1, 2, 3)' &&
        getComputedStyle(close).color === 'rgb(4, 5, 6)',
      'close background color and text color never retinted to rgb(1, 2, 3) / rgb(4, 5, 6)',
    );
    expect(getComputedStyle(close).color).to.equal('rgb(4, 5, 6)');

    await sendMouse({ type: 'down' });
    await waitUntil(
      () =>
        getComputedStyle(close).backgroundColor === 'rgb(7, 8, 9)' &&
        getComputedStyle(close).color === 'rgb(10, 11, 12)',
      'close background color and text color never reached rgb(7, 8, 9) / rgb(10, 11, 12)',
    );
    expect(getComputedStyle(close).color).to.equal('rgb(10, 11, 12)');
    await sendMouse({ type: 'up' });
  } finally {
    await resetMouse();
    wrapper.remove();
  }
});

it('keeps popup anchor tip alignment tied to the physical MapLibre anchor class, not page direction', async () => {
  // maplibre-gl assigns maplibregl-popup-anchor-left/-right at runtime from physical viewport
  // collision detection (which side of the map has room for the popup relative to the marker's
  // screen position) -- it has nothing to do with page text direction. The same anchor class
  // must therefore produce the same flex-direction (tip alignment) under dir="ltr" and
  // dir="rtl" alike.
  const anchorFlexDirection = async (
    dir: 'ltr' | 'rtl',
    anchorClass: string,
  ): Promise<string> => {
    const wrapper = (await fixture(html`<div dir=${dir}></div>`)) as HTMLElement;
    const el = document.createElement('lr-map') as LyraMap;
    el.engine = 'maplibre';
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () =>
      new Promise(() => {});
    wrapper.append(el);
    await el.updateComplete;
    const popup = document.createElement('div');
    popup.className = `maplibregl-popup ${anchorClass}`;
    el.shadowRoot!.append(popup);
    return getComputedStyle(popup).flexDirection;
  };

  const leftLtr = await anchorFlexDirection('ltr', 'maplibregl-popup-anchor-left');
  const leftRtl = await anchorFlexDirection('rtl', 'maplibregl-popup-anchor-left');
  expect(leftLtr).to.equal('row');
  expect(leftRtl).to.equal(leftLtr);

  const rightLtr = await anchorFlexDirection('ltr', 'maplibregl-popup-anchor-right');
  const rightRtl = await anchorFlexDirection('rtl', 'maplibregl-popup-anchor-right');
  expect(rightLtr).to.equal('row-reverse');
  expect(rightRtl).to.equal(rightLtr);
});

it('keeps choropleth and data-layer sources distinct when their public sourceId collides', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  el.choropleth = choropleth('shared', [[0, '#000000'], [1, '#ffffff']]);
  el.dataLayers = [{
    sourceId: 'shared',
    geojson: { type: 'FeatureCollection', features: [] },
  }];
  await el.updateComplete;
  await waitUntilMapLoaded(el);
  await waitUntil(
    () => {
      const choroplethSourceId = choroplethResourceId(el);
      const dataSourceId = dataLayerResourceId(el, 'shared');
      return Boolean(
        choroplethSourceId &&
        dataSourceId &&
        choroplethSourceId !== dataSourceId &&
        el.map!.getLayer(`${choroplethSourceId}-fill`) &&
        el.map!.getLayer(`${dataSourceId}-line`),
      );
    },
    'colliding layers never became distinct',
    { timeout: 2000 },
  );
  expect(el.map!.getSource(choroplethResourceId(el)) != null).to.be.true;
  expect(el.map!.getSource(dataLayerResourceId(el, 'shared')) != null).to.be.true;
});

it('keeps the choropleth source distinct from every colliding public data source id', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  el.choropleth = choropleth('shared', [[0, '#000000'], [1, '#ffffff']]);
  el.dataLayers = [
    { sourceId: 'shared', geojson: { type: 'FeatureCollection', features: [] } },
    { sourceId: 'lr-choropleth-shared', geojson: { type: 'FeatureCollection', features: [] } },
  ];
  await el.updateComplete;
  await waitUntilMapLoaded(el);
  await waitUntil(
    () => {
      const first = dataLayerResourceId(el, 'shared');
      const second = dataLayerResourceId(el, 'lr-choropleth-shared');
      const choroplethSourceId = choroplethResourceId(el);
      return Boolean(
        first &&
        second &&
        choroplethSourceId &&
        first !== second &&
        choroplethSourceId !== first &&
        choroplethSourceId !== second &&
        el.map!.getSource(choroplethSourceId),
      );
    },
    'component-owned data source ids did not become distinct',
    { timeout: 2000 },
  );

  expect(el.map!.getSource(choroplethResourceId(el)) != null).to.be.true;
  expect(el.map!.getSource(dataLayerResourceId(el, 'shared')) != null).to.be.true;
  expect(el.map!.getSource(dataLayerResourceId(el, 'lr-choropleth-shared')) != null).to.be.true;
});

it('can replace a choropleth with a same-id data layer in one reactive update', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  el.choropleth = choropleth('shared', [[0, '#000000'], [1, '#ffffff']]);
  await el.updateComplete;
  await waitUntilMapLoaded(el);
  await waitUntil(() => Boolean(el.map!.getLayer('shared-fill')), 'choropleth never applied', {
    timeout: 2000,
  });

  el.choropleth = undefined;
  el.dataLayers = [{
    sourceId: 'shared',
    geojson: { type: 'FeatureCollection', features: [] },
  }];
  await el.updateComplete;

  const dataSourceId = dataLayerResourceId(el, 'shared');
  expect(el.map!.getSource('shared') == null).to.be.true;
  expect(el.map!.getSource(dataSourceId) != null).to.be.true;
  expect(el.map!.getLayer(`${dataSourceId}-fill`) != null).to.be.true;
  expect(el.map!.getLayer(`${dataSourceId}-line`) != null).to.be.true;
  expect(el.map!.getLayer(`${dataSourceId}-circle`) != null).to.be.true;
});

it('preserves colliding choropleth and data-layer namespaces across clear and style reload', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  el.choropleth = choropleth('shared', [[0, '#000000'], [1, '#ffffff']]);
  el.dataLayers = [{
    sourceId: 'shared',
    geojson: { type: 'FeatureCollection', features: [] },
  }];
  await el.updateComplete;
  await waitUntilMapLoaded(el);

  el.mapStyle = {
    ...LOCAL_STYLE,
    layers: [{ id: 'demo', type: 'fill', source: 'demo', paint: { 'fill-opacity': 0.8 } }],
  } satisfies LyraMapStyleSpecification;
  await el.updateComplete;
  await waitUntil(
    () => {
      const choroplethSourceId = choroplethResourceId(el);
      return Boolean(
        choroplethSourceId &&
        el.map!.getSource(choroplethSourceId) &&
        el.map!.getSource(dataLayerResourceId(el, 'shared')),
      );
    },
    'colliding sources were not restored after style reload',
    { timeout: 2000 },
  );

  const choroplethSourceId = choroplethResourceId(el);
  el.choropleth = undefined;
  await el.updateComplete;
  const dataSourceId = dataLayerResourceId(el, 'shared');
  expect(el.map!.getSource(choroplethSourceId) == null).to.be.true;
  expect(el.map!.getSource(dataSourceId) != null).to.be.true;
  expect(el.map!.getLayer(`${dataSourceId}-line`) != null).to.be.true;
});

it('removes markers no longer present and reuses markers that persist', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  el.map!.fire('load');

  el.markers = [
    { id: 'a', lngLat: [10, 20] },
    { id: 'b', lngLat: [11, 21] },
  ];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('.maplibregl-marker').length).to.equal(2);

  el.markers = [{ id: 'a', lngLat: [10, 20] }];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('.maplibregl-marker').length).to.equal(1);
});

it('updates the reused marker popup when label changes for a persisting id', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  el.map!.fire('load');

  el.markers = [{ id: 'a', lngLat: [10, 20], label: 'Station A' }];
  await el.updateComplete;

  el.markers = [{ id: 'a', lngLat: [10, 20], label: 'Station A renamed' }];
  await el.updateComplete;
  // Same id must reuse the marker instance, not remove/recreate it.
  expect(el.shadowRoot!.querySelectorAll('.maplibregl-marker').length).to.equal(1);

  const markerEl = el.shadowRoot!.querySelector('.maplibregl-marker') as HTMLElement;
  markerEl.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  await waitUntil(
    () => el.shadowRoot!.querySelector('.maplibregl-popup-content') != null,
    'popup never opened',
  );
  expect(el.shadowRoot!.querySelector('.maplibregl-popup-content')!.textContent).to.contain(
    'Station A renamed',
  );
});

it('updates the reused marker popup when unsafeHtml changes for a persisting id', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  el.map!.fire('load');

  el.markers = [{ id: 'a', lngLat: [10, 20], unsafeHtml: '<strong>Station A</strong>' }];
  await el.updateComplete;

  el.markers = [{ id: 'a', lngLat: [10, 20], unsafeHtml: '<strong>Station A2</strong>' }];
  await el.updateComplete;

  const markerEl = el.shadowRoot!.querySelector('.maplibregl-marker') as HTMLElement;
  markerEl.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  await waitUntil(
    () => el.shadowRoot!.querySelector('.maplibregl-popup-content') != null,
    'popup never opened',
  );
  expect(el.shadowRoot!.querySelector('.maplibregl-popup-content')!.textContent).to.contain('Station A2');
});

it('leaves focus and an open popup alone when markers are re-assigned unchanged', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  el.map!.fire('load');
  const outside = document.createElement('input');
  outside.setAttribute('aria-label', 'Search');
  document.body.append(outside);
  try {
    const markers: LyraMapMarker[] = [
      { id: 'a', lngLat: [10, 20], label: 'Station A' },
      { id: 'b', lngLat: [11, 21], unsafeHtml: '<strong>Station B</strong>' },
    ];
    el.markers = markers;
    await el.updateComplete;
    const markerEl = el.shadowRoot!.querySelector('.maplibregl-marker') as HTMLElement;
    markerEl.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await waitUntil(
      () => el.shadowRoot!.querySelector('.maplibregl-popup-content') != null,
      'popup never opened',
    );
    const content = el.shadowRoot!.querySelector('.maplibregl-popup-content');
    const closeButton = el.shadowRoot!.querySelector('.maplibregl-popup-close-button');
    await focusByKeyboard(outside);

    // A parent template re-commits its unchanged array, then rebuilds an equal one.
    el.markers = markers;
    await el.updateComplete;
    el.markers = markers.map((marker) => ({ ...marker }));
    await el.updateComplete;

    expect(document.activeElement === outside, 'focus stays in the outside field').to.equal(true);
    expect(
      el.shadowRoot!.querySelector('.maplibregl-popup-content') === content &&
        el.shadowRoot!.querySelector('.maplibregl-popup-close-button') === closeButton,
      'the open popup keeps its content nodes',
    ).to.equal(true);
  } finally {
    outside.remove();
  }
});

it('updates an open popup without moving focus into it when its marker content changes', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  el.map!.fire('load');
  const outside = document.createElement('input');
  outside.setAttribute('aria-label', 'Search');
  document.body.append(outside);
  try {
    el.markers = [{ id: 'a', lngLat: [10, 20], label: 'Truck 1' }];
    await el.updateComplete;
    const markerEl = el.shadowRoot!.querySelector('.maplibregl-marker') as HTMLElement;
    markerEl.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    await waitUntil(
      () => el.shadowRoot!.querySelector('.maplibregl-popup-content') != null,
      'popup never opened',
    );
    await focusByKeyboard(outside);

    el.markers = [{ id: 'a', lngLat: [10.5, 20.5], label: 'Truck 1 - arriving' }];
    await el.updateComplete;

    expect(el.shadowRoot!.querySelector('.maplibregl-popup-content')!.textContent).to.contain(
      'Truck 1 - arriving',
    );
    expect(document.activeElement === outside, 'a data update never moves focus').to.equal(true);
  } finally {
    outside.remove();
  }
});

it('adds popup semantics when persisted plain markers later gain label or unsafeHtml content', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  el.map!.fire('load');

  el.markers = [
    { id: 'text', lngLat: [10, 20] },
    { id: 'html', lngLat: [11, 21] },
  ];
  await el.updateComplete;
  const [initialTextMarker, initialHtmlMarker] = [
    ...el.shadowRoot!.querySelectorAll<HTMLElement>('.maplibregl-marker'),
  ];
  expect(Boolean(initialTextMarker)).to.be.true;
  expect(Boolean(initialHtmlMarker)).to.be.true;

  el.markers = [
    { id: 'text', lngLat: [10, 20], label: 'Text marker' },
    { id: 'html', lngLat: [11, 21], label: 'HTML marker', unsafeHtml: '<strong>Trusted HTML</strong>' },
  ];
  await el.updateComplete;

  const markers = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.maplibregl-marker')];
  const textMarker = markers.find(marker => marker.getAttribute('aria-label') === 'Text marker');
  const htmlMarker = markers.find(marker => marker.getAttribute('aria-label') === 'HTML marker');
  expect(Boolean(textMarker)).to.be.true;
  expect(Boolean(htmlMarker)).to.be.true;
  expect(textMarker === initialTextMarker).to.be.true;
  expect(htmlMarker === initialHtmlMarker).to.be.true;
  expect(textMarker!.getAttribute('aria-controls')).to.be.a('string').and.not.equal('');
  expect(htmlMarker!.getAttribute('aria-controls')).to.be.a('string').and.not.equal('');
  expect(textMarker!.getAttribute('aria-haspopup')).to.equal('dialog');
  expect(htmlMarker!.getAttribute('aria-haspopup')).to.equal('dialog');
  expect(textMarker!.getAttribute('aria-expanded')).to.equal('false');
  expect(htmlMarker!.getAttribute('aria-expanded')).to.equal('false');

  textMarker!.click();
  await waitUntil(
    () => [...el.shadowRoot!.querySelectorAll('.maplibregl-popup-content')]
      .some(popup => popup.textContent?.includes('Text marker') === true),
    'text popup never opened after the persisted marker gained a label',
  );
  expect(textMarker!.getAttribute('aria-expanded')).to.equal('true');
  htmlMarker!.click();
  await waitUntil(
    () => [...el.shadowRoot!.querySelectorAll('.maplibregl-popup-content')]
      .some(popup => popup.querySelector('strong')?.textContent === 'Trusted HTML'),
    'HTML popup never opened after the persisted marker gained unsafeHtml',
  );
  expect(htmlMarker!.getAttribute('aria-expanded')).to.equal('true');

  el.markers = [
    { id: 'text', lngLat: [10, 20], label: 'Text marker' },
    { id: 'html', lngLat: [11, 21] },
  ];
  await el.updateComplete;
  expect(htmlMarker!.getAttribute('aria-controls')).to.equal(null);
  expect(htmlMarker!.getAttribute('aria-haspopup')).to.equal(null);
  expect(htmlMarker!.getAttribute('aria-expanded')).to.equal(null);
  expect(htmlMarker!.getAttribute('role')).to.equal('button');
  expect(htmlMarker!.getAttribute('tabindex')).to.equal('0');
});

it('attaches an openable popup when label or html is provided', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  el.map!.fire('load');

  el.markers = [{ id: 'a', lngLat: [10, 20], label: 'Station A' }];
  await el.updateComplete;

  const markerEl = el.shadowRoot!.querySelector('.maplibregl-marker') as HTMLElement;
  const space = new KeyboardEvent('keydown', {
    key: ' ',
    bubbles: true,
    composed: true,
    cancelable: true,
  });
  markerEl.dispatchEvent(space);
  expect(space.defaultPrevented, 'Space activation must not also scroll the page').to.be.true;
  await waitUntil(
    () => el.shadowRoot!.querySelector('.maplibregl-popup-content') != null,
    'popup never opened',
  );
  expect(el.shadowRoot!.querySelector('.maplibregl-popup-content')!.textContent).to.contain('Station A');
  markerEl.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  await waitUntil(
    () => el.shadowRoot!.querySelector('.maplibregl-popup-content') == null,
    'pointer activation toggles the open popup closed',
  );
});

it('keeps one keyboard popup toggle while marker activation prevents Space scroll', async () => {
  const { el } = await connectedMapWithoutMaplibre();
  const markerElement = document.createElement('button');
  let hasPopup = true;
  let toggles = 0;
  markerElement.setAttribute('aria-expanded', 'false');
  const marker = {
    getPopup: (): object | undefined => hasPopup ? {} : undefined,
  };
  // Stand in for MapLibre's own target-phase keyboard activation. The component boundary handler
  // must suppress the browser Space scroll default without stopping this one peer-owned toggle.
  markerElement.addEventListener('keydown', (event) => {
    if ((event.key === ' ' || event.key === 'Enter') && marker.getPopup()) {
      toggles += 1;
      markerElement.setAttribute(
        'aria-expanded',
        markerElement.getAttribute('aria-expanded') === 'true' ? 'false' : 'true',
      );
    }
  });
  (el as unknown as {
    configureMarkerInteraction: (
      element: HTMLElement,
      activation: { id?: string; lngLat: readonly [number, number]; marker: unknown },
    ) => void;
  }).configureMarkerInteraction(markerElement, {
    id: 'keyboard-marker',
    lngLat: [0, 0],
    marker: { id: 'keyboard-marker', lngLat: [0, 0], label: 'Keyboard marker' },
  });

  const space = new KeyboardEvent('keydown', {
    key: ' ',
    bubbles: true,
    composed: true,
    cancelable: true,
  });
  markerElement.dispatchEvent(space);
  expect(space.defaultPrevented).to.be.true;
  expect(toggles).to.equal(1);
  expect(markerElement.getAttribute('aria-expanded')).to.equal('true');

  const enter = new KeyboardEvent('keydown', {
    key: 'Enter',
    bubbles: true,
    composed: true,
    cancelable: true,
  });
  markerElement.dispatchEvent(enter);
  expect(enter.defaultPrevented, 'Enter is consumed like Space, so no peer keypress toggles again').to.be.true;
  expect(toggles).to.equal(2);
  expect(markerElement.getAttribute('aria-expanded')).to.equal('false');

  hasPopup = false;
  const plainSpace = new KeyboardEvent('keydown', { key: ' ', cancelable: true });
  markerElement.dispatchEvent(plainSpace);
  expect(plainSpace.defaultPrevented).to.be.true;
  expect(toggles).to.equal(2);
});

it('removes all marker DOM on disconnect', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  el.map!.fire('load');
  el.markers = [{ id: 'a', lngLat: [10, 20] }];
  await el.updateComplete;
  const shadowRoot = el.shadowRoot!;
  expect(shadowRoot.querySelectorAll('.maplibregl-marker').length).to.equal(1);

  el.remove();
  await Promise.resolve();

  expect(shadowRoot.querySelectorAll('.maplibregl-marker').length).to.equal(0);
});

it('renders a colored marker and derives its accessible name from visible popup HTML', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  el.map!.fire('load');

  el.markers = [{
    id: 'a',
    lngLat: [10, 20],
    color: '#ff0000',
    unsafeHtml: '<strong>Station A</strong><script>hidden script name</script><span hidden>Hidden</span>',
  }];
  await el.updateComplete;

  const markerEl = el.shadowRoot!.querySelector('.maplibregl-marker') as HTMLElement;
  expect((markerEl) != null).to.equal(true);
  expect(markerEl.getAttribute('aria-label')).to.equal('Station A');
  markerEl.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  await waitUntil(
    () => el.shadowRoot!.querySelector('.maplibregl-popup-content') != null,
    'popup never opened',
  );
  const popupContent = el.shadowRoot!.querySelector('.maplibregl-popup-content')!;
  expect((popupContent.querySelector('strong')) != null).to.equal(true);
  expect(popupContent.textContent).to.contain('Station A');
});

it('forwards the host name to the real MapLibre focus owner and follows its changes', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`
    <lr-map engine="maplibre"
      aria-label="Delivery map"
      lang="fr-FR"
      .strings=${{ map: 'Carte', close: 'Fermer' }}
    ></lr-map>
  `)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });

  const canvas = el.map!.getCanvas() as HTMLCanvasElement;
  const container = el.shadowRoot!.querySelector('[part="container"]') as HTMLElement;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(canvas.getAttribute('aria-label')).to.equal('Delivery map');
  expect(container.getAttribute('lang')).to.equal('fr-FR');
  expect(base.getAttribute('role')).to.equal(null);
  expect(base.getAttribute('aria-label')).to.equal(null);

  el.setAttribute('aria-label', 'Carte des livraisons');
  await el.updateComplete;
  expect(canvas.getAttribute('aria-label')).to.equal('Carte des livraisons');
  el.removeAttribute('aria-label');
  await el.updateComplete;
  expect(canvas.getAttribute('aria-label')).to.equal('Carte');
});

it('synchronizes popup-capable marker disclosure semantics and localized popup ownership', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`
    <lr-map engine="maplibre" lang="fr-FR" .strings=${{ close: 'Fermer' }}></lr-map>
  `)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  el.map!.fire('load');
  el.markers = [{ id: 'station', lngLat: [10, 20], label: 'Gare centrale' }];
  await el.updateComplete;

  const marker = el.shadowRoot!.querySelector('.maplibregl-marker') as HTMLElement;
  const popupId = marker.getAttribute('aria-controls');
  expect(marker.getAttribute('aria-expanded')).to.equal('false');
  expect(popupId).to.be.a('string').and.not.equal('');

  marker.click();
  await waitUntil(() => el.shadowRoot!.querySelector('.maplibregl-popup') != null, 'popup never opened');
  const popup = el.shadowRoot!.querySelector('.maplibregl-popup') as HTMLElement;
  expect(popup.id).to.equal(popupId);
  expect(popup.getAttribute('role')).to.equal('dialog');
  expect(popup.closest('[lang="fr-FR"]') != null).to.be.true;
  expect(marker.getAttribute('aria-expanded')).to.equal('true');
  const popupClose = popup.querySelector('.maplibregl-popup-close-button') as HTMLButtonElement;
  expect(popupClose.getAttribute('part')).to.equal('popup-close-button');
  expect(getComputedStyle(popupClose).minInlineSize).to.equal('36px');
  expect(getComputedStyle(popupClose).minBlockSize).to.equal('36px');
  expect(
    popupClose.getAttribute('aria-label'),
  ).to.equal('Fermer Gare centrale');

  marker.click();
  await waitUntil(() => marker.getAttribute('aria-expanded') === 'false', 'marker never collapsed');
});

it('skips malformed/non-finite markers without aborting valid marker reconciliation', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  el.map!.fire('load');

  el.markers = [
    null,
    { id: 'missing', lngLat: undefined },
    { id: 'infinite', lngLat: [Number.POSITIVE_INFINITY, 20] },
    { id: 'bad-latitude', lngLat: [10, 91] },
    { id: 'bad-label', lngLat: [10, 20], label: 42 },
    { id: 'valid', lngLat: [11, 21], label: 'Valid' },
  ] as unknown as typeof el.markers;
  await el.updateComplete;

  const markers = [...el.shadowRoot!.querySelectorAll('.maplibregl-marker')];
  expect(markers.length).to.equal(1);
  expect(markers[0]!.getAttribute('aria-label')).to.equal('Valid');
});

it('clears stale markers without throwing when a non-array runtime value is assigned', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  el.map!.fire('load');

  el.markers = [{ id: 'valid', lngLat: [10, 20], label: 'Valid marker' }];
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('.maplibregl-marker').length).to.equal(1);

  el.markers = { entries: 'not an array' } as unknown as typeof el.markers;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('.maplibregl-marker').length).to.equal(0);
});

it('keeps explicit marker ids separate from synthesized idless-coordinate identities', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  el.map!.fire('load');

  el.markers = [
    { id: '0,0#0', lngLat: [10, 20], label: 'Explicit' },
    { lngLat: [0, 0], label: 'Idless' },
  ];
  await el.updateComplete;

  const labels = [...el.shadowRoot!.querySelectorAll('.maplibregl-marker')].map(
    (marker) => marker.getAttribute('aria-label'),
  );
  expect(labels).to.have.members(['Explicit', 'Idless']);
  expect(labels.length).to.equal(2);
});

it('contains long legend labels in paired 320px LTR and RTL allocations', async () => {
  const pair = (await fixture(html`
    <div style="display: grid; gap: var(--lr-space-l)">
      <div dir="ltr" style="inline-size: 320px; max-inline-size: 100%">
        <lr-map engine="maplibre"
          style="block-size: var(--lr-size-12rem)"
          .legend=${[{ color: '#f00', label: 'LongestUnbrokenLegendLabel'.repeat(80), pattern: 'solid' }]}
        ></lr-map>
      </div>
      <div dir="rtl" lang="ar" style="inline-size: 320px; max-inline-size: 100%">
        <lr-map engine="maplibre"
          style="block-size: var(--lr-size-12rem)"
          .legend=${[{ color: '#00f', label: 'أطولتسميةوسيلةإيضاحمتصلة'.repeat(80), pattern: 'dots' }]}
        ></lr-map>
      </div>
    </div>
  `)) as HTMLElement;
  const wrappers = [...pair.querySelectorAll<HTMLElement>('div[dir]')];
  expect(wrappers.length).to.equal(2);
  for (const wrapper of wrappers) {
    expect(wrapper.scrollWidth).to.be.at.most(wrapper.clientWidth);
  }
});

it('does not throw or leave a dangling marker when the element disconnects while applyMarkers is running', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  el.map!.fire('load');

  el.markers = [{ id: 'a', lngLat: [10, 20] }];

  // Invoke the internal marker-sync routine directly -- the same routine
  // `updated()` and the map's 'load' handler call fire-and-forget -- and
  // disconnect the element immediately after, in the same synchronous tick.
  // Before the fix, this routine re-awaited `loadMaplibre()` internally, which
  // always yields at least one microtask even once the module is cached;
  // resuming from that await after a disconnect had cleared `this._map`
  // threw (`marker.addTo(undefined)` dereferences the map), rejecting the
  // promise this call returned. Now the routine is fully synchronous, so no
  // such window -- or rejection -- exists; awaiting its (non-)result here
  // must not throw.
  const pending = (el as unknown as { applyMarkers(): Promise<void> | void }).applyMarkers();
  el.remove();

  await pending;
});

it("updates an existing marker's color when it changes", async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  el.map!.fire('load');

  el.markers = [{ id: 'a', lngLat: [0, 0], color: '#ff0000' }];
  await el.updateComplete;
  const marker = el.shadowRoot!.querySelector<HTMLElement>('.maplibregl-marker')!;
  const pin = marker.querySelector<SVGElement>('[fill="currentColor"]')!;
  expect(getComputedStyle(pin).fill).to.equal('rgb(255, 0, 0)');

  el.markers = [{ id: 'a', lngLat: [0, 0], color: '#00ff00' }];
  await el.updateComplete;
  expect(marker.isConnected).to.equal(true);
  expect(getComputedStyle(pin).fill).to.equal('rgb(0, 255, 0)');
});

it('rejects url paint servers from marker colors', async function () {
  requireWebgl2.call(this);
  const el = await fixture<LyraMap>(html`<lr-map engine="maplibre"></lr-map>`);
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  el.map!.fire('load');
  el.markers = [
    {
      id: 'unsafe',
      lngLat: [0, 0],
      color: 'url("data:image/svg+xml,<svg/>")',
    },
  ];
  await el.updateComplete;
  const marker = el.shadowRoot!.querySelector('.maplibregl-marker') as HTMLElement;
  expect(marker.innerHTML.toLowerCase()).to.not.contain('url(');
});

function stubMarkerConstruction(el: LyraMap): Array<{ color?: string } | undefined> {
  const constructedOptions: Array<{ color?: string } | undefined> = [];
  class FakeMarker {
    private element = document.createElement('button');
    constructor(options?: { color?: string }) {
      constructedOptions.push(options);
      this.element.className = 'maplibregl-marker';
    }

    setLngLat(): this {
      return this;
    }

    setPopup(): this {
      return this;
    }

    getPopup(): undefined {
      return undefined;
    }

    getElement(): HTMLElement {
      return this.element;
    }

    addTo(): this {
      el.shadowRoot!.append(this.element);
      return this;
    }

    remove(): void {}
  }
  const privateMap = el as unknown as { _map: unknown; _maplibreModule: unknown };
  privateMap._map = {};
  privateMap._maplibreModule = { Marker: FakeMarker, Popup: class {} };
  return constructedOptions;
}

it('defaults an omitted marker color to the themed brand token instead of the unthemed maplibre-gl default', async () => {
  const el = (await fixture(
    html`<lr-map engine="maplibre" data-lr-theme-scope style="--lr-color-brand: rgb(9, 8, 7)"></lr-map>`,
  )) as LyraMap;
  const constructedOptions = stubMarkerConstruction(el);

  el.markers = [{ id: 'unstyled', lngLat: [0, 0] }];
  await el.updateComplete;

  expect(constructedOptions).to.have.lengthOf(1);
  expect(constructedOptions[0]?.color).to.equal('currentColor');
  expect(getComputedStyle(el.shadowRoot!.querySelector('.maplibregl-marker')!).color).to.equal('rgb(9, 8, 7)');
});

it('retains default-coloured markers while CSS follows the brand token', async () => {
  const el = (await fixture(
    html`<lr-map engine="maplibre" data-lr-theme-scope style="--lr-color-brand: rgb(9, 8, 7)"></lr-map>`,
  )) as LyraMap;
  const constructedOptions = stubMarkerConstruction(el);
  el.markers = [
    { id: 'unstyled', lngLat: [0, 0] },
    { id: 'styled', lngLat: [1, 1], color: 'rgb(4, 5, 6)' },
  ];
  await el.updateComplete;
  expect(constructedOptions.map((options) => options?.color)).to.deep.equal([
    'currentColor',
    'currentColor',
  ]);

  el.setAttribute('data-lr-theme-scope', '');
  el.style.setProperty('--lr-color-brand', 'rgb(1, 2, 3)');
  const marker = el.shadowRoot!.querySelector('.maplibregl-marker')!;
  await waitUntil(() => getComputedStyle(marker).color === 'rgb(1, 2, 3)');
  expect(constructedOptions.length).to.equal(2);
});

it('does not collide two id-less markers placed at the same coordinates', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  el.map!.fire('load');

  el.markers = [
    { lngLat: [1, 1], label: 'first' },
    { lngLat: [1, 1], label: 'second' },
  ];
  await el.updateComplete;
  const instances = (el as unknown as { _markerInstances: Map<string, unknown> })._markerInstances;
  expect(instances.size).to.equal(2);
});

it('retains the first unique nonempty explicit marker id while preserving idless occurrences', async function () {
  requireWebgl2.call(this);
  const el = await fixture<LyraMap>(html`<lr-map engine="maplibre"></lr-map>`);
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
  el.map!.fire('load');

  el.markers = [
    { id: '', lngLat: [0, 0], label: 'Empty explicit id' },
    { id: ' station ', lngLat: [1, 1], label: 'First explicit id' },
    { id: 'station', lngLat: [2, 2], label: 'Duplicate explicit id' },
    { lngLat: [3, 3], label: 'First idless' },
    { lngLat: [3, 3], label: 'Second idless' },
  ];
  await el.updateComplete;

  const labels = [...el.shadowRoot!.querySelectorAll<HTMLElement>('.maplibregl-marker')]
    .map((marker) => marker.getAttribute('aria-label'));
  expect(labels).to.have.members(['First explicit id', 'First idless', 'Second idless']);
  expect(labels).to.have.length(3);
});

async function waitUntilMapLoaded(el: LyraMap): Promise<void> {
  const internal = el as unknown as { _styleLoaded: boolean };
  if (!internal._styleLoaded) await oneEvent(el, 'lr-map-load');
  if (!el.map || !internal._styleLoaded) {
    throw new Error('map load handshake completed without a map');
  }
}

function choropleth(sourceId: string, stops: [number, string][]) {
  return {
    sourceId,
    field: 'value',
    stops,
    geojson: {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          id: 1,
          properties: { value: 5 },
          geometry: { type: 'Point', coordinates: [0, 0] },
        },
      ],
    },
  } as unknown as import('../../lr-map.js').LyraMapChoroplethLayer;
}

describe('continuous choropleth legend', () => {
  const STOPS = [
    [0, '#f7fbff'],
    [50, '#6baed6'],
    [100, '#08306b'],
  ] as const;

  it('renders no legend panel at all when nothing asks for one', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    await el.updateComplete;
    // Compared as a boolean, never as a node: a failing chai assertion carrying a DOM node as
    // actual/expected hangs the whole file until the per-file watchdog.
    expect(
      el.shadowRoot!.querySelector('[part="legend"]') === null,
      'unset default is unchanged'
    ).to.be.true;
  });

  it('renders a gradient bar with endpoint captions from the choropleth stops', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    el.legendGradient = STOPS;
    await el.updateComplete;

    const bar = el.shadowRoot!.querySelector<HTMLElement>('[part="legend-gradient"]');
    expect(bar, 'the ramp bar renders').to.exist;
    const image = bar!.style.backgroundImage;
    expect(image, 'every stop reaches the gradient').to.contain('linear-gradient');
    expect(image).to.contain('0%');
    expect(image).to.contain('100%');
    // 50 of a 0..100 span sits at its true proportion, not at an evenly-spaced third.
    expect(image, 'intermediate stops sit at their value proportion').to.contain('50%');

    expect(
      el.shadowRoot!.querySelector('[part="legend-lo"]')!.textContent!.trim(),
      'low caption defaults to the lowest stop value'
    ).to.equal('0');
    expect(
      el.shadowRoot!.querySelector('[part="legend-hi"]')!.textContent!.trim(),
      'high caption defaults to the highest stop value'
    ).to.equal('100');
  });

  it('lets the endpoint captions be overridden', async () => {
    const el = (await fixture(
      html`<lr-map engine="maplibre"
        legend-gradient-lo-label="none"
        legend-gradient-hi-label="≥ 100"
      ></lr-map>`
    )) as LyraMap;
    el.legendGradient = STOPS;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="legend-lo"]')!.textContent!.trim()).to.equal('none');
    expect(el.shadowRoot!.querySelector('[part="legend-hi"]')!.textContent!.trim()).to.equal('≥ 100');
  });

  it('sorts stops ascending and drops unusable ones', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    el.legendGradient = [
      null,
      [50],
      [75, 42],
      [100, '#08306b'],
      [Number.NaN, '#ff0000'],
      [0, '#f7fbff'],
      [25, 'not-a-color'],
    ] as unknown as readonly (readonly [number, string])[];
    await el.updateComplete;
    expect(
      el.legendGradient.map(([value]) => value),
      'sorted ascending, non-finite and unparsable-colour stops removed'
    ).to.deep.equal([0, 100]);

    el.legendGradient = null as never;
    await el.updateComplete;
    expect(el.legendGradient).to.deep.equal([]);
  });

  it('renders no bar for fewer than two usable stops, since a flat block describes nothing', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    el.legendGradient = [[5, '#08306b']] as unknown as readonly (readonly [number, string])[];
    await el.updateComplete;
    expect(el.legendGradient.length).to.equal(0);
    expect(
      el.shadowRoot!.querySelector('[part="legend-gradient"]') === null,
      'no bar rendered'
    ).to.be.true;
  });

  it('hides the ramp bar from assistive tech, leaving the captions to carry the meaning', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    el.legendGradient = STOPS;
    await el.updateComplete;
    const bar = el.shadowRoot!.querySelector<HTMLElement>('[part="legend-gradient"]')!;
    expect(bar.getAttribute('aria-hidden')).to.equal('true');
    expect(bar.hasAttribute('inert'), 'not a tab stop either').to.be.true;
  });

  it('renders a logarithmic choropleth key with the same non-linear colour progression as its layer', async () => {
    const linear = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    linear.choropleth = {
      ...choropleth(
        'linear-regions',
        STOPS.map(([value, color]) => [value, color]),
      ),
      interpolation: 'linear',
    };
    linear.legendGradient = STOPS;
    await linear.updateComplete;

    const logarithmic = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    logarithmic.choropleth = {
      ...choropleth(
        'log-regions',
        STOPS.map(([value, color]) => [value, color]),
      ),
      interpolation: 'logarithmic',
    };
    logarithmic.legendGradient = STOPS;
    await logarithmic.updateComplete;

    const linearImage = linear.shadowRoot!
      .querySelector<HTMLElement>('[part="legend-gradient"]')!
      .style.backgroundImage;
    const logarithmicImage = logarithmic.shadowRoot!
      .querySelector<HTMLElement>('[part="legend-gradient"]')!
      .style.backgroundImage;
    expect(logarithmicImage, 'the key must not retain a CSS-linear colour progression').to.not.equal(
      linearImage
    );
    expect(
      logarithmicImage.includes('color-mix'),
      'the rendered key carries sampled ramp colors'
    ).to.be.true;
  });

  it('warns in dev mode when legendGradient does not describe the choropleth stops', async () => {
    const key = 'lyra-map-legend-choropleth-mismatch';
    (globalThis as unknown as { litIssuedWarnings?: Set<string> }).litIssuedWarnings?.delete(key);
    const warnings: string[] = [];
    const originalWarn = console.warn;
    console.warn = (...args: unknown[]) => warnings.push(args.map(String).join(' '));
    try {
      const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
      el.choropleth = choropleth('regions', [[0, '#f7fbff'], [100, '#08306b']]);
      el.legendGradient = [[0, '#f7fbff'], [100, '#ff0000']];
      await el.updateComplete;
    } finally {
      console.warn = originalWarn;
    }
    expect(
      warnings.some((message) => message.includes('legendGradient')),
      'a visually false key is made audible'
    ).to.be.true;
  });

  it('does not warn when legendGradient is built from the choropleth stops', async () => {
    const key = 'lyra-map-legend-choropleth-mismatch';
    (globalThis as unknown as { litIssuedWarnings?: Set<string> }).litIssuedWarnings?.delete(key);
    const warnings: string[] = [];
    const originalWarn = console.warn;
    console.warn = (...args: unknown[]) => warnings.push(args.map(String).join(' '));
    try {
      const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
      const layer = choropleth('regions', [[0, '#f7fbff'], [100, '#08306b']]);
      el.choropleth = layer;
      el.legendGradient = layer.stops;
      await el.updateComplete;
    } finally {
      console.warn = originalWarn;
    }
    expect(
      warnings.some((message) => message.includes('legendGradient')),
      'an agreed key is not a defect'
    ).to.be.false;
  });

  it('opens the legend panel for slotted legend content alone', async () => {
    const el = (await fixture(
      html`<lr-map engine="maplibre"><div slot="legend" id="custom">Custom key</div></lr-map>`
    )) as LyraMap;
    await el.updateComplete;
    await aTimeout(0);
    expect(
      el.shadowRoot!.querySelector('[part="legend"]'),
      'the panel renders so slotted content sits inside the map layout'
    ).to.exist;
    const slot = el.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="legend"]')!;
    expect(
      slot.assignedElements({ flatten: true }).map((node) => node.id),
      'the custom legend is assigned'
    ).to.deep.equal(['custom']);
  });
});

describe('choropleth interpolation', () => {
  const GEOJSON = {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        properties: { population: 5 },
        geometry: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] },
      },
    ],
  } as never;

  const paintExprFor = async (
    interpolation?: string,
    options: {
      stops?: readonly (readonly [number, string])[];
      stepBaseColor?: string;
      style?: string;
    } = {},
  ) => {
    const el = (await fixture(html`<lr-map engine="maplibre" style=${options.style ?? ''}></lr-map>`)) as LyraMap;
    const applied: unknown[] = [];
    // Stand in for the maplibre instance: applyChoropleth() only needs the handful of methods it
    // calls, and this keeps the assertion on the emitted expression rather than on a real GL context.
    (el as unknown as { _map: unknown })._map = {
      getSource: () => undefined,
      addSource: () => {},
      getLayer: () => undefined,
      addLayer: (spec: { paint?: Record<string, unknown> }) => {
        applied.push(spec.paint?.['fill-color']);
      },
      setPaintProperty: () => {},
      getStyle: () => ({ layers: [] }),
    };
    el.choropleth = {
      sourceId: 'regions',
      geojson: GEOJSON,
      field: 'population',
      stops: options.stops ?? [[0, '#eee'], [100, '#036']],
      ...(options.stepBaseColor ? { stepBaseColor: options.stepBaseColor } : {}),
      ...(interpolation ? { interpolation } : {}),
    } as never;
    (el as unknown as { applyChoropleth: () => void }).applyChoropleth();
    return applied[0] as unknown[];
  };

  it('interpolates linearly by default, unchanged', async () => {
    const expr = await paintExprFor();
    expect(expr[0]).to.equal('interpolate');
    expect(expr[1], 'the unset default stays linear').to.deep.equal(['linear']);
  });

  it('emits an exponential interpolation for logarithmic, compressing a heavy tail', async () => {
    // maplibre has no ['log'] interpolation; ['exponential', base<1] is the documented way to
    // weight the ramp toward the low end, which is the effect a log scale is wanted for.
    const expr = await paintExprFor('logarithmic');
    expect(expr[0]).to.equal('interpolate');
    expect((expr[1] as unknown[])[0]).to.equal('exponential');
    expect((expr[1] as unknown[])[1], 'a sub-1 base').to.be.lessThan(1);
  });

  it('emits a step expression for discrete bands rather than a ramp', async () => {
    // A continuous ramp puts colors on the map that appear nowhere in a banded legend, and renders
    // two regions in the same advertised band as visibly different colors.
    const expr = await paintExprFor('step' as never);
    expect(expr[0], 'discrete bands, not a ramp').to.equal('step');
    expect(expr[1]).to.deep.equal(['get', 'population']);
    expect(expr[2], 'the base output defaults to the first stop color').to.equal('#eee');
    expect(expr.slice(3), 'thresholds stay in the data own units').to.deep.equal([
      0,
      '#eee',
      100,
      '#036',
    ]);
  });

  it('keeps stops in the data own units under either interpolation', async () => {
    // The whole point: a consumer must not have to pre-transform to log10 and then hand-relabel
    // the legend back into real units.
    const linear = await paintExprFor();
    const log = await paintExprFor('logarithmic');
    expect(linear.slice(3), 'linear stop values').to.deep.equal([0, '#eee', 100, '#036']);
    expect(log.slice(3), 'identical stop values under log').to.deep.equal([0, '#eee', 100, '#036']);
  });

  it('resolves CSS token colors before emitting interpolate and step expressions', async () => {
    const options = {
      stops: [[0, 'var(--map-test-low)'], [100, 'var(--map-test-high)']] as const,
      stepBaseColor: 'var(--map-test-base)',
      style:
        '--map-test-low: rgb(1, 2, 3); --map-test-high: rgb(4, 5, 6); ' +
        '--map-test-base: rgb(7, 8, 9)',
    };
    const interpolate = await paintExprFor('linear', options);
    const step = await paintExprFor('step', options);

    expect(interpolate.slice(3), 'continuous ramp colors').to.deep.equal([
      0,
      'rgb(1, 2, 3)',
      100,
      'rgb(4, 5, 6)',
    ]);
    expect(step.slice(2), 'step base and band colors').to.deep.equal([
      'rgb(7, 8, 9)',
      0,
      'rgb(1, 2, 3)',
      100,
      'rgb(4, 5, 6)',
    ]);
  });

  it('resolves modern choropleth stop and base colors before building MapLibre expressions', async () => {
    const options = {
      stops: [[0, 'color(srgb 0.25 0.5 0.75)'], [100, 'color-mix(in srgb, red 50%, blue 50%)']] as const,
      stepBaseColor: 'oklch(70% 0.1 200)',
    };
    const interpolate = await paintExprFor('linear', options);
    const step = await paintExprFor('step', options);
    expect(interpolate.slice(3)).to.deep.equal([0, 'rgb(64, 128, 191)', 100, 'rgb(128, 0, 128)']);
    expect(step[2]).to.match(/^rgb\(\d+, \d+, \d+\)$/);
    expect(step.slice(3)).to.deep.equal([0, 'rgb(64, 128, 191)', 100, 'rgb(128, 0, 128)']);
  });
});

// `lr-map-click` used to query only the choropleth fill layer, so clicking a `dataLayers` polygon
// produced `feature: undefined` -- indistinguishable from clicking empty ocean. That broke the
// pattern the two properties invite: choropleth for features that have a value, a data layer for
// features that exist but have none.
describe('lr-map-click across choropleth and dataLayers', () => {
  const ZONES = {
    sourceId: 'zones',
    geojson: {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] },
          properties: {},
        },
      ],
    },
  } as unknown as import('../../lr-map.js').LyraMapGeoJsonDataLayer;

  async function readyMap(): Promise<LyraMap> {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    el.mapStyle = LOCAL_STYLE;
    await el.updateComplete;
    await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });
    await waitUntil(() => el.map!.isStyleLoaded(), 'style never loaded', { timeout: 2000 });
    return el;
  }

  /** Data layers get generated internal ids (`lr-data-layer-N`), so a test must resolve the
   *  authored `sourceId` through the component rather than assuming the public name. */
  const resolvedSourceId = (el: LyraMap, publicSourceId: string): string =>
    (el as unknown as { _appliedDataLayerIds: Map<string, string> })._appliedDataLayerIds.get(
      publicSourceId
    ) ?? '';

  async function withZones(): Promise<{ el: LyraMap; zones: string }> {
    const el = await readyMap();
    el.dataLayers = [ZONES];
    await el.updateComplete;
    await waitUntil(() => resolvedSourceId(el, 'zones') !== '', 'data layer never applied', {
      timeout: 2000,
    });
    const zones = resolvedSourceId(el, 'zones');
    await waitUntil(() => el.map!.getLayer(`${zones}-fill`) != null, 'fill layer never added', {
      timeout: 2000,
    });
    return { el, zones };
  }

  it('queries every applied dataLayers layer, not only the choropleth fill', async function () {
    requireWebgl2.call(this);
    const { el, zones } = await withZones();
    el.choropleth = choropleth('both-choropleth', [
      [0, '#000000'],
      [10, '#ffffff'],
    ]);
    await el.updateComplete;
    await waitUntil(() => el.map!.getLayer('both-choropleth-fill') != null, 'choropleth layer', {
      timeout: 2000,
    });

    let queried: string[] = [];
    el.map!.queryRenderedFeatures = ((_point: unknown, options?: { layers?: string[] }) => {
      queried = options?.layers ?? [];
      return [];
    }) as TestMapInstance['queryRenderedFeatures'];
    el.map!.fire('click', { lngLat: { lng: 1, lat: 2 }, point: { x: 5, y: 5 } });

    expect(queried, 'choropleth fill still queried').to.include('both-choropleth-fill');
    expect(queried, 'data layer fill queried').to.include(`${zones}-fill`);
    expect(queried, 'data layer line queried').to.include(`${zones}-line`);
    expect(queried, 'data layer circle queried').to.include(`${zones}-circle`);
  });

  it('attributes a data-layer hit to its authored sourceId', async function () {
    requireWebgl2.call(this);
    const { el, zones } = await withZones();
    const hit = {
      type: 'Feature',
      properties: { name: 'no data' },
      geometry: { type: 'Point', coordinates: [0, 0] },
      layer: { id: `${zones}-fill` },
    };
    el.map!.queryRenderedFeatures = (() => [hit]) as TestMapInstance['queryRenderedFeatures'];

    let detail: { feature?: unknown; origin?: string; sourceId?: string } | undefined;
    el.addEventListener('lr-map-click', (e) => (detail = (e as CustomEvent).detail));
    el.map!.fire('click', { lngLat: { lng: 0, lat: 0 }, point: { x: 5, y: 5 } });

    expect(detail!.feature, 'the data-layer polygon is now identifiable').to.equal(hit);
    expect(detail!.origin).to.equal('data-layer');
    expect(detail!.sourceId).to.equal('zones');
  });

  it('attributes a choropleth hit to the choropleth, with no sourceId', async function () {
    requireWebgl2.call(this);
    const el = await readyMap();
    el.choropleth = choropleth('attributed-choropleth', [
      [0, '#000000'],
      [10, '#ffffff'],
    ]);
    await el.updateComplete;
    await waitUntil(
      () => el.map!.getLayer('attributed-choropleth-fill') != null,
      'layer never added',
      { timeout: 2000 }
    );

    const hit = {
      type: 'Feature',
      properties: { value: 5 },
      geometry: { type: 'Point', coordinates: [0, 0] },
      layer: { id: 'attributed-choropleth-fill' },
    };
    el.map!.queryRenderedFeatures = (() => [hit]) as TestMapInstance['queryRenderedFeatures'];

    let detail: { origin?: string; sourceId?: string } | undefined;
    el.addEventListener('lr-map-click', (e) => (detail = (e as CustomEvent).detail));
    el.map!.fire('click', { lngLat: { lng: 0, lat: 0 }, point: { x: 5, y: 5 } });

    expect(detail!.origin).to.equal('choropleth');
    expect(detail!.sourceId).to.equal(undefined);
  });

  it('leaves origin and sourceId undefined when nothing was hit', async function () {
    requireWebgl2.call(this);
    const { el } = await withZones();
    el.map!.queryRenderedFeatures = (() => []) as TestMapInstance['queryRenderedFeatures'];

    let detail: { feature?: unknown; origin?: string; sourceId?: string } | undefined;
    el.addEventListener('lr-map-click', (e) => (detail = (e as CustomEvent).detail));
    el.map!.fire('click', { lngLat: { lng: 0, lat: 0 }, point: { x: 5, y: 5 } });

    expect(detail!.feature).to.equal(undefined);
    expect(detail!.origin).to.equal(undefined);
    expect(detail!.sourceId).to.equal(undefined);
  });
});

// setData() unconditionally re-tiles a whole source. For an animated choropleth -- advancing a step
// every few hundred milliseconds -- that re-tiles every polygon each frame when only the values
// driving the colour ramp changed.
describe('incremental GeoJSON updates', () => {
  const geometry = { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] };
  const collection = (value: number, geom: unknown = geometry) => ({
    type: 'FeatureCollection',
    features: [{ type: 'Feature', id: 'a', geometry: geom, properties: { value } }],
  });

  it('emits a property-only diff when geometry is reused', () => {
    const diff = buildGeoJsonPropertyDiff(collection(1), collection(2));
    expect(diff).to.not.equal(null);
    expect(diff!.update).to.have.length(1);
    expect(diff!.update[0]!.id).to.equal('a');
    expect(diff!.update[0]!.addOrUpdateProperties).to.deep.equal([{ key: 'value', value: 2 }]);
  });

  it('reports no updates when nothing changed, so the caller can skip the call entirely', () => {
    const diff = buildGeoJsonPropertyDiff(collection(1), collection(1));
    expect(diff!.update).to.have.length(0);
  });

  it('accepts semantically unchanged geometry after the ownership boundary detached it', () => {
    const moved = { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] };
    const diff = buildGeoJsonPropertyDiff(collection(1), collection(2, moved));
    expect(diff).to.not.equal(null);
    expect(diff!.update[0]!.addOrUpdateProperties).to.deep.equal([{ key: 'value', value: 2 }]);
  });

  it('carries changed retained geometry as newGeometry and refuses the fast path for a changed bbox', () => {
    const changedGeometry = {
      type: 'Polygon',
      coordinates: [[[0, 0], [2, 0], [2, 2], [0, 0]]],
    };
    expect(buildGeoJsonPropertyDiff(collection(1), collection(2, changedGeometry))?.update).to.deep.equal([
      { id: 'a', newGeometry: changedGeometry, addOrUpdateProperties: [{ key: 'value', value: 2 }], removeProperties: [] },
    ]);

    const withBbox = (bbox: readonly number[]) => ({
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', id: 'a', bbox, geometry, properties: { value: 1 } },
      ],
    });
    expect(buildGeoJsonPropertyDiff(withBbox([0, 0, 1, 1]), withBbox([0, 0, 2, 2]))).to.equal(
      null
    );
  });

  it('falls back when geometry only spoofs a plain-record constructor', () => {
    const forgedConstructor = function Object(): void {};
    Object.setPrototypeOf(forgedConstructor.prototype, null);
    const geometry = Object.create(forgedConstructor.prototype) as Record<string, unknown>;
    geometry['type'] = 'Point';
    geometry['coordinates'] = [0, 0];

    expect(buildGeoJsonPropertyDiff(collection(1, geometry), collection(2, geometry))).to.equal(null);
  });

  it('falls back when geometry has a cycle instead of admitting an in-progress projection', () => {
    const coordinates: unknown[] = [];
    coordinates.push(coordinates);
    const geometry = { type: 'Point', coordinates };

    expect(buildGeoJsonPropertyDiff(collection(1, geometry), collection(2, geometry))).to.equal(null);
  });

  it('retains completed repeated geometry aliases for the incremental path', () => {
    const beforePoint = [6.13, 49.61];
    const afterPoint = [6.13, 49.61];
    const before = { type: 'MultiPoint', coordinates: [beforePoint, beforePoint] };
    const after = { type: 'MultiPoint', coordinates: [afterPoint, afterPoint] };

    const diff = buildGeoJsonPropertyDiff(collection(1, before), collection(2, after));
    expect(diff).to.not.equal(null);
    expect(diff!.update[0]!.addOrUpdateProperties).to.deep.equal([{ key: 'value', value: 2 }]);
  });

  it('refuses the fast path when a feature has no addressable id', () => {
    const withoutId = {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', geometry, properties: { value: 1 } }],
    };
    expect(buildGeoJsonPropertyDiff(withoutId, withoutId)).to.equal(null);
  });

  it('adds and removes stable-id features without replacing the source', () => {
    const two = {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', id: 'a', geometry, properties: { value: 1 } },
        { type: 'Feature', id: 'b', geometry, properties: { value: 2 } },
      ],
    };
    const added = buildGeoJsonPropertyDiff(collection(1), two);
    expect(added).to.not.equal(null);
    expect(added!.add?.map((feature) => feature.id)).to.deep.equal(['b']);
    expect(added!.remove ?? []).to.deep.equal([]);

    const removed = buildGeoJsonPropertyDiff(two, collection(1));
    expect(removed).to.not.equal(null);
    expect(removed!.remove).to.deep.equal(['b']);
    expect(removed!.add ?? []).to.deep.equal([]);
  });

  it('preserves observable feature order by minimally removing and re-adding the changed suffix', () => {
    const feature = (id: string) => ({
      type: 'Feature',
      id,
      geometry,
      properties: { value: id },
    });
    const before = {
      type: 'FeatureCollection',
      features: [feature('a'), feature('b'), feature('c')],
    };
    const after = {
      type: 'FeatureCollection',
      features: [feature('b'), feature('a'), feature('c')],
    };

    const diff = buildGeoJsonPropertyDiff(before, after);
    expect(diff).to.not.equal(null);
    expect(diff!.remove).to.deep.equal(['a', 'c']);
    expect(diff!.add?.map((entry) => entry.id)).to.deep.equal(['a', 'c']);
    expect(diff!.update).to.deep.equal([]);
  });

  it('refuses duplicate ids because MapLibre cannot address them without dropping a feature', () => {
    const duplicate = {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', id: 'a', geometry, properties: { value: 1 } },
        { type: 'Feature', id: 'a', geometry, properties: { value: 2 } },
      ],
    };
    expect(buildGeoJsonPropertyDiff(collection(1), duplicate)).to.equal(null);
  });

  it('falls back once semantic geometry comparison exhausts its bounded work', () => {
    const geometryWith = (coordinates: readonly number[]) => ({
      type: 'LineString',
      coordinates,
    });
    const before = collection(1, geometryWith(Array.from({ length: 50_001 }, () => 0)));
    const after = collection(2, geometryWith(Array.from({ length: 50_001 }, () => 0)));
    expect(buildGeoJsonPropertyDiff(before, after)).to.equal(null);
  });

  it('reports removed properties so a stale key cannot survive the update', () => {
    const before = {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', id: 'a', geometry, properties: { value: 1, stale: true } }],
    };
    const diff = buildGeoJsonPropertyDiff(before, collection(1));
    expect(diff!.update[0]!.removeProperties).to.deep.equal(['stale']);
  });

  it('refuses non-collections rather than guessing', () => {
    expect(buildGeoJsonPropertyDiff(null, collection(1))).to.equal(null);
    expect(buildGeoJsonPropertyDiff(collection(1), undefined)).to.equal(null);
  });

  it('routes add/remove-only diffs through updateData instead of setData', () => {
    const el = document.createElement('lr-map') as LyraMap;
    el.engine = 'maplibre';
    const two = {
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', id: 'a', geometry, properties: { value: 1 } },
        { type: 'Feature', id: 'b', geometry, properties: { value: 2 } },
      ],
    };
    const diffs: unknown[] = [];
    let replacements = 0;
    type PushGeoJsonSource = {
      setData(): void;
      updateData(diff: unknown): void;
    };
    const source: PushGeoJsonSource = {
      setData: () => {
        replacements += 1;
      },
      updateData: (diff: unknown) => {
        diffs.push(diff);
      },
    };
    const push = (el as unknown as {
      pushGeoJson: (source: PushGeoJsonSource, id: string, value: unknown, projection: unknown) => void;
    }).pushGeoJson.bind(el);
    const pushValue = (value: unknown): void => push(source, 'source', value, projectGeoJson(value));

    pushValue(collection(1));
    replacements = 0;
    diffs.length = 0;
    pushValue(two);
    pushValue(collection(1));

    expect(replacements).to.equal(0);
    expect(diffs).to.have.length(2);
    expect((diffs[0] as { add?: unknown[] }).add).to.have.length(1);
    expect((diffs[1] as { remove?: unknown[] }).remove).to.deep.equal(['b']);
  });

  it('keeps incremental data updates when Lit rebinds unchanged map collections by identity', async () => {
    const mapStyle = LOCAL_STYLE;
    const center = [6, 49] as const;
    let choropleth = {
      sourceId: 'timeline-regions',
      geojson: collection(1),
      field: 'value',
      stops: [[0, '#000000'], [10, '#ffffff']] as const,
    };
    let dataLayers = [{ sourceId: 'timeline-points', geojson: collection(1) }];
    const mount = document.createElement('div');
    const view = () => html`
      <lr-map engine="maplibre"
        .mapStyle=${mapStyle}
        .center=${center}
        .choropleth=${choropleth}
        .dataLayers=${dataLayers}
      ></lr-map>
    `;

    // Render while detached so the instance loader can be replaced before connectedCallback.
    // Re-rendering this same template below exercises Lit's real declarative property writes.
    render(view(), mount);
    const el = mount.querySelector('lr-map') as LyraMap;
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () =>
      new Promise(() => {});
    document.body.append(mount);

    try {
      await el.updateComplete;
      let setStyleCalls = 0;
      let setDataCalls = 0;
      let updateDataCalls = 0;
      let setCenterCalls = 0;
      const sources = new Map<string, {
        data: unknown;
        setData(value: unknown): void;
        updateData(diff: unknown): void;
      }>();
      const layers = new Map<string, Record<string, unknown>>();
      const map = {
        once: () => map,
        setStyle: () => {
          setStyleCalls += 1;
          return map;
        },
        setCenter: () => {
          setCenterCalls += 1;
          return map;
        },
        getSource: (id: string) => sources.get(id),
        addSource: (id: string, spec: { data: unknown }) => {
          const source = {
            data: spec.data,
            setData(value: unknown) {
              setDataCalls += 1;
              this.data = value;
            },
            updateData(_diff: unknown) {
              updateDataCalls += 1;
            },
          };
          sources.set(id, source);
        },
        removeSource: (id: string) => sources.delete(id),
        getLayer: (id: string) => layers.get(id),
        addLayer: (layer: Record<string, unknown>) => layers.set(String(layer['id']), layer),
        removeLayer: (id: string) => layers.delete(id),
        setPaintProperty: () => map,
        getStyle: () => ({ layers: [] }),
        getCanvas: () => document.createElement('canvas'),
      };
      const privateMap = el as unknown as {
        _map: unknown;
        _styleLoaded: boolean;
        applyChoropleth(): void;
        applyDataLayers(): void;
      };
      privateMap._map = map;
      privateMap._styleLoaded = true;
      privateMap.applyDataLayers();
      privateMap.applyChoropleth();

      choropleth = { ...choropleth, geojson: collection(2) };
      dataLayers = [{ ...dataLayers[0]!, geojson: collection(2) }];
      render(view(), mount);
      await el.updateComplete;

      expect(setStyleCalls, 'the unchanged style must not win the update branch').to.equal(0);
      expect(setCenterCalls, 'the unchanged tuple must remain referentially stable').to.equal(0);
      expect(setDataCalls, 'neither source should be fully replaced').to.equal(0);
      expect(updateDataCalls, 'choropleth and dataLayers each update incrementally').to.equal(2);
    } finally {
      mount.remove();
    }
  });

  it('pushes no GeoJSON and repaints nothing when a parent re-renders unchanged configuration', async () => {
    const regions = collection(1);
    // Without feature ids every push of this source would be a full `setData()`.
    const points = {
      type: 'FeatureCollection',
      features: [{ type: 'Feature', geometry: { type: 'Point', coordinates: [1, 1] }, properties: {} }],
    };
    const legend = [{ label: 'Low', color: '#000000', pattern: 'solid' as const, value: 'low' }];
    const hidden = ['low'];
    const mount = document.createElement('div');
    const view = () => html`
      <lr-map engine="maplibre"
        .mapStyle=${LOCAL_STYLE}
        .choropleth=${{ sourceId: 'regions', geojson: regions, field: 'value', stops: [[0, '#000000'], [10, '#ffffff']] }}
        .dataLayers=${[{ sourceId: 'points', geojson: points, tone: 'success' }]}
        .legend=${legend}
        .hiddenCategories=${hidden}
      ></lr-map>
    `;
    render(view(), mount);
    const el = mount.querySelector('lr-map') as LyraMap;
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () =>
      new Promise(() => {});
    document.body.append(mount);

    try {
      await el.updateComplete;
      const calls = { setData: 0, updateData: 0, setPaintProperty: 0 };
      const sources = new Map<string, unknown>();
      const layers = new Map<string, Record<string, unknown>>();
      const map = {
        once: () => map,
        setStyle: () => map,
        setCenter: () => map,
        getSource: (id: string) => sources.get(id),
        addSource: (id: string) => {
          sources.set(id, {
            setData: () => { calls.setData += 1; },
            updateData: () => { calls.updateData += 1; },
          });
        },
        removeSource: (id: string) => sources.delete(id),
        getLayer: (id: string) => layers.get(id),
        addLayer: (layer: Record<string, unknown>) => layers.set(String(layer['id']), layer),
        removeLayer: (id: string) => layers.delete(id),
        setPaintProperty: () => {
          calls.setPaintProperty += 1;
          return map;
        },
        getStyle: () => ({ layers: [] }),
        getCanvas: () => document.createElement('canvas'),
      };
      const privateMap = el as unknown as {
        _map: unknown;
        _styleLoaded: boolean;
        applyChoropleth(): void;
        applyDataLayers(): void;
      };
      privateMap._map = map;
      privateMap._styleLoaded = true;
      privateMap.applyDataLayers();
      privateMap.applyChoropleth();
      calls.setData = 0;
      calls.updateData = 0;
      calls.setPaintProperty = 0;

      render(view(), mount);
      await el.updateComplete;
      render(view(), mount);
      await el.updateComplete;
      expect([calls.setData, calls.updateData]).to.deep.equal([0, 0]);

      calls.setPaintProperty = 0;
      el.hiddenCategories = hidden;
      el.legend = legend;
      await el.updateComplete;
      expect(calls.setPaintProperty).to.equal(0);
    } finally {
      mount.remove();
    }
  });
});

// `maxBounds` regression coverage. Both halves below shipped broken in 11.2.0 and were reported
// together because the first was the only thing hiding the second.
//
// 1. `maxBounds` is `attribute: false`, so a property binding is the only way to set it -- which
//    means its one and only appearance in `changed` is the FIRST update. <lr-map engine="maplibre"> builds its peer
//    asynchronously (a lazy `import('maplibre-gl')` plus WebGL init), so `this._map` is still
//    undefined then. `updated()`'s `&& this._map` guard short-circuited, the property never
//    changed again, and it was never retried: a documented property that read back as set and did
//    nothing, permanently, with no warning.
// 2. The guard reads the camera back AFTER `setMaxBounds()` to catch a non-finite zoom. At the
//    conditions its own warning text names (sub-1 fractional zooms in wide containers) maplibre-gl
//    6.x does not return a broken camera -- it THROWS, so the readback line is never reached and,
//    with no try/catch, the exception escapes `updated()` into the consumer's render cycle.
it('applies a declaratively-set maxBounds once the map exists, not only on a later change', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  // Set before the peer can possibly have loaded: this is the normal path for an `attribute:
  // false` property, not an edge case.
  el.maxBounds = [
    [-10, -10],
    [10, 10],
  ];
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });

  const applied = (el.map as unknown as { getMaxBounds?: () => unknown }).getMaxBounds?.();
  expect(applied, 'maxBounds never reached the peer').to.not.equal(null);
  expect(applied, 'maxBounds never reached the peer').to.not.equal(undefined);
});

async function captureMaxBoundsWarnings(run: () => Promise<void>): Promise<string[]> {
  const key = 'lyra-map-max-bounds-rejected';
  const store = (globalThis as { litIssuedWarnings?: Set<string> }).litIssuedWarnings;
  const wasWarned = store?.has(key);
  store?.delete(key);
  const warnings: string[] = [];
  const originalWarn = console.warn;
  console.warn = (...args: unknown[]) => {
    if (typeof args[0] === 'string' && args[0].startsWith('<lr-map>: maxBounds left maplibre-gl')) {
      warnings.push(args[0]);
    } else originalWarn.apply(console, args);
  };
  try {
    await run();
  } finally {
    console.warn = originalWarn;
    if (wasWarned) store?.add(key);
    else store?.delete(key);
  }
  return warnings;
}

it('routes a throwing setMaxBounds into the same revert-and-warn path as a non-finite camera', async function () {
  requireWebgl2.call(this);
  const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
  el.mapStyle = LOCAL_STYLE;
  await el.updateComplete;
  await waitUntil(() => el.map != null, 'map never initialized', { timeout: 2000 });

  const zoomBefore = el.map!.getZoom();
  const calls: unknown[] = [];
  (el.map as unknown as { setMaxBounds: (b: unknown) => unknown }).setMaxBounds = (bounds) => {
    calls.push(bounds);
    // Exactly what maplibre-gl 6.x does at a sub-1 fractional zoom in a wide container.
    if (bounds !== null) throw new TypeError("Cannot read properties of null (reading '0')");
    return el.map;
  };

  // Must not escape into the consumer's render cycle.
  const warnings = await captureMaxBoundsWarnings(async () => {
    el.maxBounds = [
      [-180, -85],
      [180, 85],
    ];
    await el.updateComplete;
  });
  expect(warnings.length, 'the reverted constraint emits its diagnostic').to.equal(1);

  expect(calls.length, 'the throw must be followed by a revert').to.be.at.least(2);
  expect(calls[calls.length - 1], 'the constraint must be dropped after a throw').to.equal(null);
  expect(Number.isFinite(el.map!.getZoom()), 'the camera must survive').to.be.true;
  expect(el.map!.getZoom()).to.be.closeTo(zoomBefore, 0.001);
});

it('restores the saved camera even when dropping rejected maxBounds also throws', async () => {
  const { el } = await connectedMapWithoutMaplibre();
  const boundsCalls: unknown[] = [];
  const centers: unknown[] = [];
  const zooms: number[] = [];
  const map = {
    getZoom: () => 3,
    getCenter: () => ({ lng: 1, lat: 2 }),
    setMaxBounds: (bounds: unknown): never => {
      boundsCalls.push(bounds);
      throw new Error('peer constraint mutation failed');
    },
    setZoom: (zoom: number) => { zooms.push(zoom); },
    setCenter: (center: unknown) => { centers.push(center); },
    remove(): void {},
  };
  (el as unknown as { _map: unknown })._map = map;
  const warnings = await captureMaxBoundsWarnings(async () => {
    el.maxBounds = [[-10, -10], [10, 10]];
    await el.updateComplete;
  });
  expect(boundsCalls).to.deep.equal([[[-10, -10], [10, 10]], null]);
  expect(zooms).to.deep.equal([3]);
  expect(centers).to.deep.equal([[1, 2]]);
  expect(warnings.length).to.equal(1);
  expect((el.map as unknown) === map).to.equal(true);
});

it('contains failures from both defensive camera snapshot reads', async () => {
  const failures: string[] = [];
  const revertCalls: Record<'getZoom' | 'getCenter', unknown[]> = {
    getZoom: [],
    getCenter: [],
  };

  const warnings = await captureMaxBoundsWarnings(async () => {
    for (const throwingRead of ['getZoom', 'getCenter'] as const) {
      const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
      el.maxBounds = [[-10, -10], [10, 10]];
      await el.updateComplete;
      const calls = revertCalls[throwingRead];
      const stub = {
        getZoom: () => {
          if (throwingRead === 'getZoom') throw new Error('getZoom snapshot failed');
          return 3;
        },
        getCenter: () => {
          if (throwingRead === 'getCenter') throw new Error('getCenter snapshot failed');
          return { lng: 1, lat: 2 };
        },
        setMaxBounds: (bounds: unknown) => calls.push(bounds),
        setZoom: () => {},
        setCenter: () => {},
      };
      const privateMap = el as unknown as { _map: unknown; applyMaxBounds(): void };
      privateMap._map = stub;
      try {
        privateMap.applyMaxBounds();
      } catch (error) {
        failures.push(`${throwingRead}: ${error instanceof Error ? error.message : String(error)}`);
      }
    }
  });
  expect(warnings.length, 'the shared diagnostic is deduplicated across both reads').to.equal(1);

  expect(
    failures,
    'camera reads stay inside the same defensive boundary as setMaxBounds'
  ).to.deep.equal([]);
  expect(revertCalls.getZoom, 'a failed zoom snapshot drops the constraint').to.deep.equal([null]);
  expect(revertCalls.getCenter, 'a failed center snapshot drops the constraint').to.deep.equal([
    null,
  ]);
});

// ---------------------------------------------------------------------------
// Marker clustering and the heatmap layer kind. Both are strictly additive: an entry that sets
// neither `cluster` nor `kind` must still emit exactly today's unclustered fill/line/circle split,
// which the first test below pins.
// ---------------------------------------------------------------------------
describe('dataLayers clustering and heatmap', () => {
  interface StubLayer {
    id: string;
    type: string;
    source: string;
    filter?: unknown;
    paint?: Record<string, unknown>;
    layout?: Record<string, unknown>;
  }

  /**
   * Stands in for the maplibre instance, exactly as the choropleth interpolation suite above does:
   * applyDataLayers() only needs the handful of methods it calls, and this keeps the assertions on
   * the emitted source options and layer specs rather than on a real GL context (so these run on
   * every engine, WebGL2 or not). `setPaintProperty` deliberately throws for an unknown layer --
   * the real peer fires an error event there, which is exactly the regression a theme repaint that
   * assumes fill/line/circle would cause for a heatmap or cluster entry.
   */
  function stubMaplibreMap(el: LyraMap, options: { glyphs?: string } = {}) {
    const sources = new Map<string, Record<string, unknown>>();
    const layers = new Map<string, StubLayer>();
    const images = new Map<string, ImageData>();
    const map = {
      hasImage: (id: string) => images.has(id),
      addImage: (id: string, image: ImageData) => { images.set(id, image); },
      updateImage: (id: string, image: ImageData) => { images.set(id, image); },
      removeImage: (id: string) => { images.delete(id); },
      getSource: (id: string) =>
        sources.has(id)
          ? {
              setData: (data: unknown) => {
                sources.get(id)!['data'] = data;
              },
            }
          : undefined,
      addSource: (id: string, source: Record<string, unknown>) => {
        if (sources.has(id)) throw new Error('duplicate source id');
        sources.set(id, { ...source });
      },
      removeSource: (id: string) => {
        sources.delete(id);
      },
      getLayer: (id: string) => layers.get(id),
      addLayer: (layer: StubLayer) => {
        layers.set(layer.id, { ...layer });
      },
      removeLayer: (id: string) => {
        layers.delete(id);
      },
      setPaintProperty: (layerId: string, name: string, value: unknown) => {
        const layer = layers.get(layerId);
        if (!layer) throw new Error(`setPaintProperty on missing layer ${layerId}`);
        layer.paint = { ...(layer.paint ?? {}), [name]: value };
      },
      getStyle: () => ({ layers: [], ...(options.glyphs ? { glyphs: options.glyphs } : {}) }),
    };
    (el as unknown as { _map: unknown })._map = map;
    (el as unknown as { _styleLoaded: boolean })._styleLoaded = true;
    return { sources, layers, images };
  }

  const POINTS = {
    type: 'FeatureCollection',
    features: [
      {
        type: 'Feature',
        id: 1,
        geometry: { type: 'Point', coordinates: [0, 0] },
        properties: { magnitude: 3 },
      },
      {
        type: 'Feature',
        id: 2,
        geometry: { type: 'Point', coordinates: [0.01, 0.01] },
        properties: { magnitude: 9 },
      },
    ],
  };

  const entry = (extra: Record<string, unknown>) =>
    [{ sourceId: 'pins', geojson: POINTS, ...extra }] as unknown as LyraMap['dataLayers'];

  it('skips color resolution for unused data-layer stops and fallbacks', async () => {
    const { el } = await connectedMapWithoutMaplibre();
    stubMaplibreMap(el);
    el.dataLayers = [
      { sourceId: 'plain', geojson: POINTS, strokeColor: 'red',
        line: { stops: [[0, 'var(--lr-color-success)'], [1, 'var(--lr-color-warning)']] },
        point: { colors: [['one', 'var(--lr-color-danger)']] } },
      { sourceId: 'cluster', geojson: POINTS, color: 'var(--lr-color-success)',
        cluster: { colorSteps: [[0, 'red']] } },
      { sourceId: 'heatmap', geojson: POINTS, kind: 'heatmap', heatmap: { stops: [[1, 'red']] } },
      { sourceId: 'default-ramp', geojson: POINTS, kind: 'heatmap', heatmap: { stops: [[0, 'red']] } },
    ] as unknown as LyraMap['dataLayers'];
    await el.updateComplete;

    const paint = el as unknown as {
      canonicalDataLayers: readonly { sourceId: string; cluster?: unknown }[];
      lineColor(layer: unknown): string | unknown[];
      paintPoints(sourceId: string, layer: unknown): void;
      clusterColorExpression(layer: unknown, cluster: unknown): string | unknown[];
      heatmapColorExpression(layer: unknown): unknown[];
    };
    const byId = (id: string) => paint.canonicalDataLayers.find((layer) => layer.sourceId === id)!;
    const originalDescriptor = Object.getOwnPropertyDescriptor(window, 'getComputedStyle');
    const originalGetComputedStyle = window.getComputedStyle.bind(window);
    let colorResolutions = 0;
    Object.defineProperty(window, 'getComputedStyle', {
      configurable: true,
      value: (element: Element, pseudo?: string | null) => {
        if (element === el) colorResolutions += 1;
        return originalGetComputedStyle(element, pseudo);
      },
    });
    try {
      const plain = byId('plain');
      expect(paint.lineColor(plain)).to.equal('red');
      paint.paintPoints(dataLayerResourceId(el, 'plain'), plain);
      expect(colorResolutions, 'absent fields leave line and point stops unresolved').to.equal(0);

      const cluster = byId('cluster');
      expect(paint.clusterColorExpression(cluster, cluster.cluster)).to.deep.equal([
        'step', ['get', 'point_count'], 'red', 0, 'red',
      ]);
      expect(colorResolutions, 'cluster steps do not read the unused fallback').to.equal(0);

      expect(paint.heatmapColorExpression(byId('heatmap'))).to.deep.equal([
        'interpolate', ['linear'], ['heatmap-density'], 0, 'rgba(0, 0, 0, 0)', 1, 'red',
      ]);
      expect(colorResolutions, 'a usable authored heatmap ramp skips default tokens').to.equal(0);

      expect(paint.heatmapColorExpression(byId('default-ramp')).length).to.be.greaterThan(6);
      expect(colorResolutions, 'the previously resolved default ramp reuses its cached colors').to.equal(0);
    } finally {
      if (originalDescriptor) Object.defineProperty(window, 'getComputedStyle', originalDescriptor);
      else delete (window as unknown as { getComputedStyle?: typeof getComputedStyle }).getComputedStyle;
    }
  });

  const suffixes = (layers: Map<string, StubLayer>, sourceId: string): string[] =>
    [...layers.keys()].filter((id) => id.startsWith(sourceId)).map((id) => id.slice(sourceId.length)).sort();

  it('styles categories and registers path icons on one shared clustered source', async () => {
    const { el } = await connectedMapWithoutMaplibre();
    const { sources, layers, images } = stubMaplibreMap(el);
    const point = { field: 'category', colors: [['home', 'red'], ['work', 'blue']], radius: 12,
      strokeWidth: 2, strokeColor: 'white', iconColor: 'black', iconSize: 18,
      icons: [{ value: 'home', path: 'M2 12L12 2L22 12V22H2Z' }] };
    el.dataLayers = entry({ cluster: {}, strokeColor: 'green', point });
    await el.updateComplete;
    const sourceId = dataLayerResourceId(el, 'pins');
    expect(sources.size).to.equal(1);
    expect(sources.get(sourceId)!['cluster']).to.equal(true);
    const paint = layers.get(`${sourceId}-circle`)!.paint!;
    expect(paint['circle-color']).to.deep.equal(['match', ['get', 'category'], 'home', 'red', 'work', 'blue', 'green']);
    expect(paint['circle-radius']).to.equal(12);
    expect(paint['circle-stroke-width']).to.equal(2);
    expect(paint['circle-stroke-color']).to.equal('white');
    const symbols = layers.get(`${sourceId}-point-icon`)!;
    expect(symbols.source).to.equal(sourceId);
    expect(symbols.filter).to.deep.equal(['all', ['==', ['geometry-type'], 'Point'], ['!', ['has', 'point_count']]]);
    expect(symbols.layout!['icon-size']).to.equal(18 / 32);
    expect(images.size).to.equal(1);
    expect([...images.values()][0]!.data.some((value, index) => index % 4 === 3 && value > 0)).to.equal(true);
    const source = sources.get(sourceId);
    point.icons[0]!.path = 'M0 0H1V1Z';
    el.requestUpdate();
    await el.updateComplete;
    expect(sources.get(sourceId) === source).to.equal(true);
    el.dataLayers = entry({ cluster: {} });
    await el.updateComplete;
    expect(sources.get(sourceId) === source).to.equal(true);
    expect(images.size).to.equal(0);
    expect(layers.has(`${sourceId}-point-icon`)).to.equal(false);
    expect(layers.get(`${sourceId}-circle`)!.paint!['circle-radius']).to.equal(5);
    expect(layers.get(`${sourceId}-circle`)!.paint!['circle-stroke-width']).to.equal(0);
  });

  it('maps numeric point radius independently of categories and cluster-count radius', async () => {
    const { el } = await connectedMapWithoutMaplibre();
    const { sources, layers } = stubMaplibreMap(el);
    const radius = { field: 'visits', stops: [[50, 14], [0, 10], [10, 12], [100, 16], [10, 99]], fallback: 8 };
    el.dataLayers = entry({ cluster: {}, point: { field: 'category', colors: [['home', 'red']], radius } });
    await el.updateComplete;
    const sourceId = dataLayerResourceId(el, 'pins');
    const circle = layers.get(`${sourceId}-circle`)!;
    const expression = circle.paint!['circle-radius'];
    expect(Array.isArray(expression)).to.equal(true);
    expect(JSON.stringify(expression)).to.include('visits');
    expect(JSON.stringify(expression)).to.include('["step",["number",["get","visits"],0],10,0,10,10,12,50,14,100,16]');
    expect((expression as unknown[]).at(-1)).to.equal(8);
    expect(JSON.stringify(layers.get(`${sourceId}-cluster`)!.paint!['circle-radius'])).to.include('point_count');
    expect(sources.size).to.equal(1);
    const source = sources.get(sourceId);
    radius.stops[0]![1] = 90;
    el.requestUpdate();
    await el.updateComplete;
    expect(circle.paint!['circle-radius']).to.deep.equal(expression);
    el.dataLayers = entry({ cluster: {}, point: { radius: 12 } });
    await el.updateComplete;
    expect(sources.get(sourceId) === source).to.equal(true);
    expect(circle.paint!['circle-radius']).to.equal(12);
    el.dataLayers = entry({ cluster: {} });
    await el.updateComplete;
    expect(circle.paint!['circle-radius']).to.equal(5);
  });

  it('normalizes linear radius scales and bounds descriptor reads and numeric outputs', async () => {
    const { el } = await connectedMapWithoutMaplibre();
    const { sources, layers } = stubMaplibreMap(el);
    const paint = () => layers.get(`${dataLayerResourceId(el, 'pins')}-circle`)!.paint!['circle-radius'];
    el.dataLayers = entry({ point: { radius: { field: ' visits ', interpolation: 'linear',
      stops: [[10, 300], [0, -1], [10, 6], [Infinity, 20], [20, NaN]], fallback: -2 } } });
    await el.updateComplete;
    expect((paint() as unknown[])[2]).to.deep.equal(['interpolate', ['linear'], ['number', ['get', 'visits'], 0], 0, 0, 10, 200]);
    expect((paint() as unknown[]).at(-1)).to.equal(0);
    expect(sources.size).to.equal(1);
    let reads = 0;
    const stops = [[0, 10], [10, 12]];
    Object.defineProperty(stops[1], '1', { get() { reads++; return 20; } });
    el.dataLayers = entry({ point: { radius: { field: 'visits', stops, fallback: Infinity } } });
    await el.updateComplete;
    expect(reads).to.equal(0);
    expect((paint() as unknown[])[2]).to.equal(10);
    expect((paint() as unknown[]).at(-1)).to.equal(5);
    el.dataLayers = entry({ point: { radius: { get field() { reads++; return 'visits'; }, stops, fallback: 9 } } });
    await el.updateComplete;
    expect(reads).to.equal(0);
    expect(paint()).to.equal(9);
    el.dataLayers = entry({ point: { radius: { field: 'visits', stops: [[0, Infinity]], fallback: 300 } } });
    await el.updateComplete;
    expect(paint()).to.equal(200);
    el.dataLayers = entry({ point: { radius: { field: 'visits', interpolation: 'unknown',
      stops: Array.from({ length: 100 }, (_, index) => [index, index]) } } });
    await el.updateComplete;
    expect(((paint() as unknown[])[2] as unknown[]).length).to.equal(3 + 32 * 2);
    el.dataLayers = entry({ point: { radius: { field: 'visits', interpolation: 'linear',
      stops: [[-Number.MAX_VALUE, 10], [Number.MAX_VALUE, 20]] } } });
    await el.updateComplete;
    expect((paint() as unknown[])[2]).to.deep.equal(['interpolate', ['linear'],
      ['/', ['number', ['get', 'visits'], 0], 2], -Number.MAX_VALUE / 2, 10, Number.MAX_VALUE / 2, 20]);
    el.dataLayers = entry({ point: { radius: { field: 'visits', interpolation: 'linear',
      stops: [[-Number.MAX_VALUE, 10], [0, 11], [Number.MIN_VALUE, 12], [Number.MAX_VALUE, 20]], fallback: 7 } } });
    await el.updateComplete;
    expect(paint()).to.equal(7);
  });

  it('rasterizes open stroke icons with viewBox-scaled ink and reactive theme colors', async () => {
    const { el } = await connectedMapWithoutMaplibre('--lr-theme-color-success-fill-loud: rgb(1, 2, 3)');
    const { sources, images } = stubMaplibreMap(el);
    el.dataLayers = entry({ point: { field: 'category', iconColor: 'var(--lr-color-success)', icons: [
      { value: 'outline', path: 'M4 12H20', mode: 'stroke', strokeWidth: 2 },
      { value: 'default', path: 'M4 12H20' },
      { value: 'filled', path: 'M0 0H24V24H0Z' },
    ] } });
    await el.updateComplete;
    const ids = [...images.keys()];
    const pixel = (id: string, x: number, y: number) => [...images.get(id)!.data.slice((y * 64 + x) * 4, (y * 64 + x) * 4 + 4)];
    expect(pixel(ids[0]!, 32, 32)).to.deep.equal([1, 2, 3, 255]);
    expect(pixel(ids[1]!, 32, 32)[3]).to.equal(0);
    expect(pixel(ids[2]!, 32, 32)).to.deep.equal([1, 2, 3, 255]);
    const source = sources.get(dataLayerResourceId(el, 'pins'));
    el.setAttribute('data-lr-theme-scope', '');
    el.style.setProperty('--lr-theme-color-success-fill-loud', 'rgb(4, 5, 6)');
    await waitUntil(() => pixel(ids[0]!, 32, 32)[0] === 4);
    expect(pixel(ids[0]!, 32, 32)).to.deep.equal([4, 5, 6, 255]);
    expect(sources.get(dataLayerResourceId(el, 'pins')) === source).to.equal(true);
    expect([...images.keys()]).to.deep.equal(ids);
    el.dataLayers = [];
    await el.updateComplete;
    expect(images.size).to.equal(0);
  });

  it('falls back to the tone color instead of black when iconColor is an unresolvable literal', async () => {
    const { el } = await connectedMapWithoutMaplibre('--lr-theme-color-success-fill-loud: rgb(1, 2, 3)');
    const { images } = stubMaplibreMap(el);
    el.dataLayers = entry({ tone: 'success', point: { field: 'category', iconColor: 'not-a-color',
      icons: [{ value: 'home', path: 'M0 0H24V24H0Z' }] } });
    await el.updateComplete;
    const imageId = [...images.keys()][0]!;
    expect([...images.get(imageId)!.data.slice(0, 4)]).to.deep.equal([1, 2, 3, 255]);
  });

  it('honors stroke caps, joins, fill mode and viewBox scaling while owning icon options', async () => {
    const { el } = await connectedMapWithoutMaplibre();
    const { images } = stubMaplibreMap(el);
    const icons = [
      { value: 'butt', path: 'M6 12H18', mode: 'stroke', strokeWidth: 4, lineCap: 'butt' },
      { value: 'round', path: 'M6 12H18', mode: 'stroke', strokeWidth: 4, lineCap: 'round' },
      { value: 'square', path: 'M6 12H18', mode: 'stroke', strokeWidth: 4, lineCap: 'square' },
      { value: 'scaled', path: 'M12 24H36', viewBox: [0, 0, 48, 48], mode: 'stroke', strokeWidth: 8, lineCap: 'round' },
      ...['miter', 'round', 'bevel'].map(lineJoin => ({ value: lineJoin + '-join',
        path: 'M6 18L12 6L18 18', mode: 'stroke', strokeWidth: 4, lineJoin })),
      { value: 'both', path: 'M6 6H18V18H6Z', mode: 'fill-stroke', strokeWidth: 4 },
      { value: 'zero', path: 'M6 12H18', mode: 'stroke', strokeWidth: -1 },
    ];
    el.dataLayers = entry({ point: { field: 'category', iconColor: 'red', icons } });
    await el.updateComplete;
    const rasters = [...images.values()];
    const alpha = (index: number, x: number, y: number) => rasters[index]!.data[(y * 64 + x) * 4 + 3];
    expect(alpha(0, 12, 32)).to.equal(0);
    expect(alpha(1, 12, 32)).to.equal(255);
    expect(alpha(2, 12, 28)).to.equal(255);
    expect([...rasters[1]!.data]).to.deep.equal([...rasters[3]!.data]);
    expect([...rasters[4]!.data]).to.not.deep.equal([...rasters[5]!.data]);
    expect([...rasters[5]!.data]).to.not.deep.equal([...rasters[6]!.data]);
    expect(alpha(7, 32, 32)).to.equal(255);
    expect(alpha(7, 12, 32)).to.equal(255);
    expect(rasters[8]!.data.some((value, index) => index % 4 === 3 && value > 0)).to.equal(false);
    const ids = [...images.keys()];
    icons[0]!.mode = 'fill';
    el.requestUpdate();
    await el.updateComplete;
    expect([...images.keys()]).to.deep.equal(ids);
    el.dataLayers = entry({ point: { field: 'category', icons: [
      { value: 'invalid', path: 'M0 0H24V24H0Z', mode: 'unknown', strokeWidth: Infinity, lineCap: 'unknown', lineJoin: 'unknown' },
    ] } });
    await el.updateComplete;
    expect(images.size).to.equal(1);
    expect(ids.some(id => images.has(id))).to.equal(false);
    expect([...images.values()][0]!.data[3]).to.equal(255);
  });

  it('bounds category/icon descriptors and keeps unknown categories on the circle fallback', async () => {
    const { el } = await connectedMapWithoutMaplibre();
    const { layers, images } = stubMaplibreMap(el);
    let reads = 0;
    const point = { field: 'category', colors: [['home', 'red'], ['home', 'blue'], ['bad', 'url(https://example.invalid)']],
      radius: Infinity, strokeWidth: -1, icons: [
        { get value() { reads++; return 'bad'; }, path: 'M0 0H24V24H0Z' },
        { value: 'script', path: '<svg onload="alert(1)"></svg>' },
        { value: 'large', path: 'M0 0'.repeat(9000) },
        { value: 'zero', path: 'M0 0H24V24H0Z', viewBox: [0, 0, 0, 24] },
        { value: 'home', path: 'M0 0H24V24H0Z' },
      ] };
    el.dataLayers = entry({ point, strokeColor: 'green' });
    await el.updateComplete;
    const sourceId = dataLayerResourceId(el, 'pins');
    const paint = layers.get(`${sourceId}-circle`)!.paint!;
    expect(reads).to.equal(0);
    expect(paint['circle-color']).to.deep.equal(['match', ['get', 'category'], 'home', 'red', 'green']);
    expect(paint['circle-radius']).to.equal(5);
    expect(paint['circle-stroke-width']).to.equal(0);
    expect(images.size).to.equal(1);
    expect((layers.get(`${sourceId}-point-icon`)!.layout!['icon-image'] as unknown[]).at(-1)).to.equal('');
    el.dataLayers = entry({ point: { icons: Array.from({ length: 100 }, (_, index) => ({
      value: String(index), path: 'M0 0H24V24H0Z',
    })), field: 'category' } });
    await el.updateComplete;
    expect(images.size).to.equal(32);
    el.dataLayers = [];
    await el.updateComplete;
    expect(images.size).to.equal(0);
  });

  it('rethemes category circles and icon pixels without rebuilding the source or layers', async () => {
    const { el } = await connectedMapWithoutMaplibre('--lr-theme-color-success-fill-loud: rgb(1, 2, 3)');
    const { sources, layers, images } = stubMaplibreMap(el);
    el.dataLayers = entry({ point: { field: 'category', colors: [['home', 'var(--lr-color-success)']],
      iconColor: 'var(--lr-color-success)', icons: [{ value: 'home', path: 'M0 0H24V24H0Z' }] } });
    await el.updateComplete;
    const sourceId = dataLayerResourceId(el, 'pins');
    const source = sources.get(sourceId);
    const circle = layers.get(`${sourceId}-circle`)!;
    const symbols = layers.get(`${sourceId}-point-icon`)!;
    const imageId = [...images.keys()][0]!;
    expect([...images.get(imageId)!.data.slice(0, 4)]).to.deep.equal([1, 2, 3, 255]);
    el.setAttribute('data-lr-theme-scope', '');
    el.style.setProperty('--lr-theme-color-success-fill-loud', 'rgb(4, 5, 6)');
    await waitUntil(() => JSON.stringify(circle.paint!['circle-color']).includes('rgb(4, 5, 6)'));
    expect([...images.get(imageId)!.data.slice(0, 4)]).to.deep.equal([4, 5, 6, 255]);
    expect(sources.get(sourceId) === source).to.equal(true);
    expect(layers.get(`${sourceId}-point-icon`) === symbols).to.equal(true);
  });

  it('paints a numeric line field with sorted continuous stops and a bounded width', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el);
    const stops = [[100, '#ff0000'], [0, '#0000ff'], [100, '#ffffff']];
    el.dataLayers = entry({ strokeColor: '#008000', line: { field: 'speed', stops, width: 6 } });
    await el.updateComplete;
    const paint = layers.get(`${dataLayerResourceId(el, 'pins')}-line`)!.paint!;
    expect(paint['line-width']).to.equal(6);
    expect(paint['line-color']).to.deep.equal([
      'case', ['==', ['typeof', ['get', 'speed']], 'number'],
      ['interpolate', ['linear'], ['number', ['get', 'speed']],
        0, '#0000ff', 100, '#ff0000'],
      '#008000',
    ]);
    expect(layers.get(`${dataLayerResourceId(el, 'pins')}-circle`)!.paint!['circle-color'])
      .to.equal('#008000');
  });

  it('resolves modern line stops and a CSS variable fallback before MapLibre paint', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el);
    el.dataLayers = entry({
      strokeColor: 'var(--lr-missing-line, #102030)',
      line: { field: 'speed', stops: [
        [0, 'color(srgb 0.25 0.5 0.75)'],
        [10, 'color-mix(in srgb, red 50%, blue 50%)'],
      ] },
    });
    await el.updateComplete;
    const expression = layers.get(`${dataLayerResourceId(el, 'pins')}-line`)!.paint!['line-color'] as unknown[];
    expect((expression[2] as unknown[]).slice(-4)).to.deep.equal([
      0, 'rgb(64, 128, 191)', 10, 'rgb(128, 0, 128)',
    ]);
    expect(expression[3]).to.equal('rgb(16, 32, 48)');
  });

  it('updates and clears line paint in place without recreating resources', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { sources, layers } = stubMaplibreMap(el);
    el.dataLayers = entry({ line: { field: 'speed', stops: [[0, 'blue'], [10, 'red']], width: 500 } });
    await el.updateComplete;
    const sourceId = dataLayerResourceId(el, 'pins');
    const source = sources.get(sourceId);
    const layer = layers.get(`${sourceId}-line`)!;
    expect(layer.paint!['line-width']).to.equal(200);
    el.dataLayers = entry({ strokeColor: 'red' });
    await el.updateComplete;
    expect(sources.get(sourceId) === source).to.equal(true);
    expect(layers.get(`${sourceId}-line`) === layer).to.equal(true);
    expect(layer.paint!['line-width']).to.equal(2);
    expect(layer.paint!['line-color']).to.equal('red');
  });

  it('bounds and clone-owns line options without invoking accessor stops', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el);
    let reads = 0;
    const hostile = { get field() { reads++; return 'speed'; }, width: Number.NaN };
    el.dataLayers = entry({ strokeColor: 'red', line: hostile });
    await el.updateComplete;
    const sourceId = dataLayerResourceId(el, 'pins');
    expect(reads).to.equal(0);
    expect(layers.get(`${sourceId}-line`)!.paint!['line-width']).to.equal(2);
    const line = { field: 'speed', stops: [[0, 'blue'], [10, 'red']], width: -1 };
    el.dataLayers = entry({ line });
    await el.updateComplete;
    line.stops[0]![1] = 'green';
    line.width = 9;
    await el.updateComplete;
    expect(layers.get(`${sourceId}-line`)!.paint!['line-width']).to.equal(0);
    expect(JSON.stringify(layers.get(`${sourceId}-line`)!.paint!['line-color'])).to.include('blue');
  });

  it('reconciles token-colored route paint and legend through theme changes without source churn', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre" data-lr-theme-scope style="--lr-theme-color-success-fill-loud: rgb(1, 2, 3)"></lr-map>`)) as LyraMap;
    const { sources, layers } = stubMaplibreMap(el);
    const stops = [[0, 'var(--lr-color-success)'], [100, 'red']] as const;
    el.legendGradient = stops;
    el.dataLayers = entry({ line: { field: 'speed', stops, width: 4, opacity: 0.9 } });
    await el.updateComplete;
    const sourceId = dataLayerResourceId(el, 'pins');
    const source = sources.get(sourceId);
    const layer = layers.get(`${sourceId}-line`)!;
    expect(JSON.stringify(layer.paint!['line-color'])).to.include('rgb(1, 2, 3)');
    expect(layer.paint!['line-opacity']).to.equal(0.9);
    el.setAttribute('data-lr-theme-scope', '');
    el.style.setProperty('--lr-theme-color-success-fill-loud', 'rgb(4, 5, 6)');
    await waitUntil(() => JSON.stringify(layer.paint!['line-color']).includes('rgb(4, 5, 6)'));
    expect(sources.get(sourceId) === source).to.equal(true);
    expect(getComputedStyle(el.shadowRoot!.querySelector('[part="legend-gradient"]')!).backgroundImage).to.include('rgb(4, 5, 6)');
    el.dataLayers = entry({});
    await el.updateComplete;
    expect(layer.paint!['line-opacity']).to.equal(1);
  });

  it('rejects unusable line ramps and bounds hostile stop collections', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el);
    el.dataLayers = entry({ strokeColor: 'red', line: { field: 'speed', stops: [[0, 'url(https://example.invalid)'], [1, 'blue']], opacity: -2 } });
    await el.updateComplete;
    const sourceId = dataLayerResourceId(el, 'pins');
    expect(layers.get(`${sourceId}-line`)!.paint!['line-color']).to.equal('red');
    expect(layers.get(`${sourceId}-line`)!.paint!['line-opacity']).to.equal(0);
    const stops = Array.from({ length: 100 }, (_, index) => [index, 'blue']);
    el.dataLayers = entry({ line: { field: 'speed', stops, width: Number.NaN, opacity: Infinity } });
    await el.updateComplete;
    const paint = layers.get(`${sourceId}-line`)!.paint!;
    const expression = paint['line-color'] as unknown[];
    expect((expression[2] as unknown[]).length).to.equal(3 + 64 * 2);
    expect(paint['line-width']).to.equal(2);
    expect(paint['line-opacity']).to.equal(1);
  });

  it('leaves a data layer unclustered and geometry-split when cluster and kind are unset', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { sources, layers } = stubMaplibreMap(el, { glyphs: 'https://example.invalid/{range}.pbf' });
    el.dataLayers = entry({});
    await el.updateComplete;

    const sourceId = dataLayerResourceId(el, 'pins');
    expect(sources.get(sourceId)!['cluster'], 'no clustering unless asked for').to.equal(undefined);
    expect(suffixes(layers, sourceId), 'exactly the pre-existing three layers').to.deep.equal([
      '-circle',
      '-fill',
      '-line',
    ]);
    expect(layers.get(`${sourceId}-circle`)!.filter, 'the plain point filter').to.deep.equal([
      '==',
      ['geometry-type'],
      'Point',
    ]);
  });

  it('clusters the source and emits cluster, count and unclustered-point layers', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { sources, layers } = stubMaplibreMap(el, { glyphs: 'https://example.invalid/{range}.pbf' });
    el.dataLayers = entry({ cluster: {} });
    await el.updateComplete;

    const sourceId = dataLayerResourceId(el, 'pins');
    const source = sources.get(sourceId)!;
    expect(source['cluster'], 'clustering is a source option').to.equal(true);
    expect(source['clusterRadius']).to.equal(50);
    expect(source['clusterMaxZoom']).to.equal(14);
    expect(suffixes(layers, sourceId)).to.deep.equal(['-circle', '-cluster', '-cluster-count']);
    expect(layers.get(`${sourceId}-cluster`)!.filter).to.deep.equal(['has', 'point_count']);
    expect(layers.get(`${sourceId}-circle`)!.filter, 'unclustered points only').to.deep.equal([
      'all',
      ['==', ['geometry-type'], 'Point'],
      ['!', ['has', 'point_count']],
    ]);
    expect(layers.get(`${sourceId}-cluster-count`)!.layout!['text-field']).to.deep.equal([
      'get',
      'point_count_abbreviated',
    ]);
  });

  it('pairs mixed cluster fill steps with a public count foreground and halo', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre" data-lr-theme-scope style="--lr-color-danger: rgb(80, 20, 40); --lr-color-brand: rgb(250, 240, 210)"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el, { glyphs: 'https://example.invalid/{range}.pbf' });
    el.dataLayers = entry({
      cluster: {
        colorSteps: [[0, '#f5f5dc'], [25, '#243344']],
        countColor: 'var(--lr-color-danger)',
        countHaloColor: 'var(--lr-color-brand)',
        countHaloWidth: 2,
      },
    });
    await el.updateComplete;

    const paint = layers.get(`${dataLayerResourceId(el, 'pins')}-cluster-count`)!.paint!;
    expect(paint['text-color']).to.equal('rgb(80, 20, 40)');
    expect(paint['text-halo-color']).to.equal('rgb(250, 240, 210)');
    expect(paint['text-halo-width']).to.equal(2);
  });

  it('derives a readable count foreground per caller cluster fill when countColor is unset', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre" data-lr-theme-scope style="--lr-color-on-brand: rgb(255, 255, 255)"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el, { glyphs: 'https://example.invalid/{range}.pbf' });
    el.dataLayers = entry({ cluster: { colorSteps: [[0, '#ffeb3b'], [25, '#1a237e']] } });
    await el.updateComplete;
    const id = `${dataLayerResourceId(el, 'pins')}-cluster-count`;
    expect(layers.get(id)!.paint!['text-color']).to.deep.equal(
      ['step', ['get', 'point_count'], 'rgb(0, 0, 0)', 0, 'rgb(0, 0, 0)', 25, 'rgb(255, 255, 255)']);
    el.dataLayers = entry({ color: '#ffeb3b', cluster: {} });
    await el.updateComplete;
    expect(layers.get(id)!.paint!['text-color']).to.equal('rgb(0, 0, 0)');
    el.dataLayers = entry({ color: '#ffeb3b', cluster: { countColor: '#123456' } });
    await el.updateComplete;
    expect(layers.get(id)!.paint!['text-color']).to.equal('rgb(18, 52, 86)');
  });

  it('scores a translucent on-tone count color as it looks over the cluster fill', async () => {
    const expected = { transparent: 'rgb(0, 0, 0)', 'rgba(0, 0, 0, 0.2)': 'rgb(0, 0, 0)', 'rgba(0, 0, 0, 0.8)': 'rgba(0, 0, 0, 0.8)' };
    for (const [onBrand, color] of Object.entries(expected)) {
      const el = (await fixture(html`<lr-map engine="maplibre" data-lr-theme-scope style=${`--lr-color-on-brand: ${onBrand}`}></lr-map>`)) as LyraMap;
      const { layers } = stubMaplibreMap(el, { glyphs: 'https://example.invalid/{range}.pbf' });
      el.dataLayers = entry({ color: '#ffffff', cluster: {} });
      await el.updateComplete;
      expect(layers.get(`${dataLayerResourceId(el, 'pins')}-cluster-count`)!.paint!['text-color'], onBrand).to.equal(color);
    }
  });

  it('keeps the default on-tone count with no halo and clears overrides on a retained cluster', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { layers, sources } = stubMaplibreMap(el, { glyphs: 'https://example.invalid/{range}.pbf' });
    el.dataLayers = entry({ cluster: {} });
    await el.updateComplete;
    const sourceId = dataLayerResourceId(el, 'pins');
    const source = sources.get(sourceId);
    const paint = () => layers.get(`${sourceId}-cluster-count`)!.paint!;
    const defaultColor = paint()['text-color'];
    expect(paint()['text-halo-color']).to.equal(null);
    expect(paint()['text-halo-width']).to.equal(null);

    el.dataLayers = entry({ cluster: { countColor: '#123456', countHaloColor: '#abcdef' } });
    await el.updateComplete;
    expect(sources.get(sourceId)).to.equal(source);
    expect(paint()['text-color']).to.equal('rgb(18, 52, 86)');
    expect(paint()['text-halo-color']).to.equal('rgb(171, 205, 239)');
    expect(paint()['text-halo-width']).to.equal(1);

    el.dataLayers = entry({ cluster: {} });
    await el.updateComplete;
    expect(sources.get(sourceId)).to.equal(source);
    expect(paint()['text-color']).to.equal(defaultColor);
    expect(paint()['text-halo-color']).to.equal(null);
    expect(paint()['text-halo-width']).to.equal(null);
  });

  it('bounds count halo width and rejects unsafe or inaccessible count paint', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el, { glyphs: 'https://example.invalid/{range}.pbf' });
    el.dataLayers = entry({ cluster: {} });
    await el.updateComplete;
    const paint = () => layers.get(`${dataLayerResourceId(el, 'pins')}-cluster-count`)!.paint!;
    const defaultColor = paint()['text-color'];
    el.dataLayers = entry({ cluster: {
      countColor: 'url(https://example.invalid/x)',
      countHaloColor: '#ffffff',
      countHaloWidth: 99,
    } });
    await el.updateComplete;
    expect(paint()['text-color']).to.equal(defaultColor);
    expect(paint()['text-halo-color']).to.equal('rgb(255, 255, 255)');
    expect(paint()['text-halo-width']).to.equal(3);

    el.dataLayers = entry({ cluster: { countHaloColor: '#ffffff', countHaloWidth: 0 } });
    await el.updateComplete;
    expect(paint()['text-halo-width']).to.equal(0);
    el.dataLayers = entry({ cluster: { countHaloColor: 'url(https://example.invalid/x)' } });
    await el.updateComplete;
    expect(paint()['text-halo-color']).to.equal(null);
    expect(paint()['text-halo-width']).to.equal(null);
  });

  it('resolves count foreground and halo tokens on add and theme repaint', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre" data-lr-theme-scope style="--lr-color-danger: rgb(1, 2, 3); --lr-color-brand: rgb(4, 5, 6)"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el, { glyphs: 'https://example.invalid/{range}.pbf' });
    const added = captureAddedLayerPaint(el);
    el.dataLayers = entry({ cluster: {
      countColor: 'var(--lr-color-danger)',
      countHaloColor: 'var(--lr-color-brand)',
    } });
    await el.updateComplete;
    const id = `${dataLayerResourceId(el, 'pins')}-cluster-count`;
    expect(added.get(id)!['text-color']).to.equal('rgb(1, 2, 3)');
    expect(added.get(id)!['text-halo-color']).to.equal('rgb(4, 5, 6)');
    el.setAttribute('data-lr-theme-scope', '');
    el.style.setProperty('--lr-color-danger', 'rgb(7, 8, 9)');
    el.style.setProperty('--lr-color-brand', 'rgb(10, 11, 12)');
    (el as unknown as { refreshThemePaint: () => void }).refreshThemePaint();
    expect(layers.get(id)!.paint!['text-color']).to.equal('rgb(7, 8, 9)');
    expect(layers.get(id)!.paint!['text-halo-color']).to.equal('rgb(10, 11, 12)');
  });

  it('trims count token whitespace and rejects invalid or missing token values on add and repaint', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre" style="--lr-test-count: rgb(1, 2, 3); --lr-test-halo: rgb(4, 5, 6)"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el, { glyphs: 'https://example.invalid/{range}.pbf' });
    const added = captureAddedLayerPaint(el);
    el.dataLayers = entry({ cluster: {
      countColor: '  var(--lr-test-count)  ',
      countHaloColor: '  var(--lr-test-halo)  ',
    } });
    await el.updateComplete;
    const id = `${dataLayerResourceId(el, 'pins')}-cluster-count`;
    const paint = () => layers.get(id)!.paint!;
    expect(added.get(id)!['text-color']).to.equal('rgb(1, 2, 3)');
    expect(added.get(id)!['text-halo-color']).to.equal('rgb(4, 5, 6)');

    el.style.setProperty('--lr-test-count', 'url(https://example.invalid/paint)');
    el.style.setProperty('--lr-test-halo', 'not-a-color');
    (el as unknown as { refreshThemePaint: () => void }).refreshThemePaint();
    const invalidFallback = paint()['text-color'];
    expect(invalidFallback).to.equal(getComputedStyle(el).getPropertyValue('--lr-color-on-brand').trim());
    expect(paint()['text-halo-color']).to.equal(null);
    expect(paint()['text-halo-width']).to.equal(null);

    el.style.removeProperty('--lr-test-count');
    el.style.removeProperty('--lr-test-halo');
    (el as unknown as { refreshThemePaint: () => void }).refreshThemePaint();
    expect(paint()['text-color']).to.equal(invalidFallback);
    expect(paint()['text-halo-color']).to.equal(null);
    expect(paint()['text-halo-width']).to.equal(null);
  });

  it('resolves count currentColor and CSS token fallbacks before MapLibre paint', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre" style="color: rgb(14, 15, 16)"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el, { glyphs: 'https://example.invalid/{range}.pbf' });
    el.dataLayers = entry({ cluster: {
      countColor: 'currentColor',
      countHaloColor: 'var(--lr-missing-count-halo, #ffffff)',
    } });
    await el.updateComplete;
    const paint = layers.get(`${dataLayerResourceId(el, 'pins')}-cluster-count`)!.paint!;
    expect(paint['text-color']).to.equal('rgb(14, 15, 16)');
    expect(paint['text-halo-color']).to.equal('rgb(255, 255, 255)');
    expect(paint['text-halo-width']).to.equal(1);
  });

  it('converts modern CSS count colors to MapLibre-compatible sRGB paint', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre" style="--lr-test-modern-halo: oklch(70% 0.1 200)"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el, { glyphs: 'https://example.invalid/{range}.pbf' });
    el.dataLayers = entry({ cluster: {
      countColor: 'color-mix(in srgb, red, blue)',
      countHaloColor: 'var(--lr-test-modern-halo)',
    } });
    await el.updateComplete;
    const paint = layers.get(`${dataLayerResourceId(el, 'pins')}-cluster-count`)!.paint!;
    expect(paint['text-color']).to.match(/^rgba?\(\d+, \d+, \d+/);
    expect(paint['text-halo-color']).to.match(/^rgba?\(\d+, \d+, \d+/);
    expect(paint['text-color']).to.not.equal(paint['text-halo-color']);
  });

  it('filters malformed cluster font fallbacks while preserving the usable font order', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el, { glyphs: 'https://example.invalid/{range}.pbf' });
    el.dataLayers = entry({
      cluster: {
        countFont: ['Inter', '', 42, 'Noto Sans'],
      },
    });
    await el.updateComplete;

    const sourceId = dataLayerResourceId(el, 'pins');
    expect(layers.get(`${sourceId}-cluster-count`)!.layout!['text-font']).to.deep.equal([
      'Inter',
      'Noto Sans',
    ]);
  });

  it('omits a hostile data-layer record without aborting later valid layers', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { sources } = stubMaplibreMap(el);
    const hostile = new Proxy({}, {
      get(_target, property): never {
        throw new Error(`hostile ${String(property)} getter`);
      },
    });
    el.dataLayers = [hostile, ...entry({})] as unknown as LyraMap['dataLayers'];
    await el.updateComplete;

    const sourceId = dataLayerResourceId(el, 'pins');
    expect(sourceId).to.not.equal('');
    expect(sources.has(sourceId)).to.be.true;
  });

  it('emits step expressions for cluster radius and colour keyed on point_count', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { sources, layers } = stubMaplibreMap(el);
    el.dataLayers = entry({
      cluster: {
        radius: 80,
        maxZoom: 9,
        radiusSteps: [[0, 10], [25, 20]],
        colorSteps: [[0, '#111111'], [25, '#222222']],
      },
    });
    await el.updateComplete;

    const sourceId = dataLayerResourceId(el, 'pins');
    expect(sources.get(sourceId)!['clusterRadius']).to.equal(80);
    expect(sources.get(sourceId)!['clusterMaxZoom']).to.equal(9);
    const paint = layers.get(`${sourceId}-cluster`)!.paint!;
    expect(paint['circle-radius']).to.deep.equal([
      'step',
      ['get', 'point_count'],
      10,
      0,
      10,
      25,
      20,
    ]);
    expect(paint['circle-color']).to.deep.equal([
      'step',
      ['get', 'point_count'],
      '#111111',
      0,
      '#111111',
      25,
      '#222222',
    ]);
  });

  it('uses declared glyphs when the peer cannot report its live style and omits counts when neither can', async () => {
    for (const declaredGlyphs of [undefined, 'https://example.invalid/{range}.pbf']) {
      const { el } = await connectedMapWithoutMaplibre();
      el.mapStyle = { ...LOCAL_STYLE, ...(declaredGlyphs ? { glyphs: declaredGlyphs } : {}) };
      await el.updateComplete;
      const { layers } = stubMaplibreMap(el);
      (el.map as unknown as { getStyle(): unknown }).getStyle = () => { throw new Error('live style is unavailable'); };
      el.dataLayers = entry({ cluster: {} });
      await el.updateComplete;
      const sourceId = dataLayerResourceId(el, 'pins');
      expect(layers.has(`${sourceId}-cluster`)).to.equal(true);
      expect(layers.has(`${sourceId}-cluster-count`)).to.equal(Boolean(declaredGlyphs));
    }
  });

  it('keeps geometry layers usable when point-icon raster readback throws and retries after re-adding the layer', async () => {
    const { el } = await connectedMapWithoutMaplibre();
    const { layers, images } = stubMaplibreMap(el);
    const originalGetImageData = CanvasRenderingContext2D.prototype.getImageData;
    const point = { field: 'category', icons: [{ value: 'home', path: 'M0 0H24V24H0Z' }] };
    let failures = 0;
    try {
      CanvasRenderingContext2D.prototype.getImageData = function (...args: Parameters<CanvasRenderingContext2D['getImageData']>): ImageData {
        if (this.canvas.width === 64 && this.canvas.height === 64) {
          failures += 1;
          throw new Error('atlas readback failed');
        }
        return originalGetImageData.apply(this, args);
      };
      el.dataLayers = entry({ point });
      await el.updateComplete;
      const sourceId = dataLayerResourceId(el, 'pins');
      expect(failures).to.be.greaterThan(0);
      expect(images.size).to.equal(0);
      expect(layers.has(`${sourceId}-circle`)).to.equal(true);
      expect(layers.has(`${sourceId}-point-icon`)).to.equal(false);
    } finally {
      CanvasRenderingContext2D.prototype.getImageData = originalGetImageData;
    }
    el.dataLayers = [];
    await el.updateComplete;
    el.dataLayers = entry({ point });
    await el.updateComplete;
    const sourceId = dataLayerResourceId(el, 'pins');
    expect(images.size).to.equal(1);
    expect(layers.has(`${sourceId}-point-icon`)).to.equal(true);
  });

  it('preserves the concrete theme fallback when explicit modern-color conversion throws', async () => {
    const { el } = await connectedMapWithoutMaplibre();
    const { layers } = stubMaplibreMap(el);
    el.dataLayers = entry({ tone: 'success' });
    await el.updateComplete;
    const sourceId = dataLayerResourceId(el, 'pins');
    const themeColor = layers.get(`${sourceId}-circle`)!.paint!['circle-color'];
    expect(typeof themeColor).to.equal('string');
    const originalGetContext = HTMLCanvasElement.prototype.getContext;
    let failures = 0;
    try {
      setCanvasGetContext(HTMLCanvasElement.prototype, function (contextId, ...rest) {
        if (contextId === '2d' && this.width === 1 && this.height === 1) {
          failures += 1;
          throw new Error('color conversion failed');
        }
        return originalGetContext.call(this, contextId as never, ...(rest as []));
      });
      el.dataLayers = entry({ tone: 'success', color: 'color(srgb 0.7 0.6 0.5)' });
      await el.updateComplete;
      expect(failures).to.be.greaterThan(0);
      expect(layers.get(`${sourceId}-fill`)!.paint!['fill-color']).to.equal(themeColor);
      expect(layers.get(`${sourceId}-circle`)!.paint!['circle-color']).to.equal(themeColor);
    } finally {
      HTMLCanvasElement.prototype.getContext = originalGetContext;
    }
  });

  it('omits the cluster count layer when the style provides no glyphs', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el);
    el.dataLayers = entry({ cluster: {} });
    await el.updateComplete;

    const sourceId = dataLayerResourceId(el, 'pins');
    expect(suffixes(layers, sourceId), 'no text layer without a glyph source').to.deep.equal([
      '-circle',
      '-cluster',
    ]);
  });

  it('emits a single heatmap layer, with weight, ramp and radius, when kind is heatmap', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { sources, layers } = stubMaplibreMap(el);
    el.dataLayers = entry({
      kind: 'heatmap',
      heatmap: {
        weightField: 'magnitude',
        weightRange: [0, 10],
        radius: 40,
        intensity: 2,
        opacity: 0.75,
        stops: [[0, 'rgba(0, 0, 0, 0)'], [1, '#ff0000']],
      },
    });
    await el.updateComplete;

    const sourceId = dataLayerResourceId(el, 'pins');
    expect(sources.get(sourceId)!['cluster'], 'a density surface is never clustered').to.equal(undefined);
    expect(suffixes(layers, sourceId)).to.deep.equal(['-heatmap']);
    const heatmap = layers.get(`${sourceId}-heatmap`)!;
    expect(heatmap.type).to.equal('heatmap');
    expect(heatmap.paint!['heatmap-weight']).to.deep.equal([
      'interpolate',
      ['linear'],
      ['get', 'magnitude'],
      0,
      0,
      10,
      1,
    ]);
    expect(heatmap.paint!['heatmap-radius']).to.equal(40);
    expect(heatmap.paint!['heatmap-intensity']).to.equal(2);
    expect(heatmap.paint!['heatmap-opacity']).to.equal(0.75);
    expect(heatmap.paint!['heatmap-color']).to.deep.equal([
      'interpolate',
      ['linear'],
      ['heatmap-density'],
      0,
      'rgba(0, 0, 0, 0)',
      1,
      '#ff0000',
    ]);
  });

  it('defaults an unconfigured heatmap to a fully transparent density floor and the peer weight', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el);
    el.dataLayers = entry({ kind: 'heatmap' });
    await el.updateComplete;

    const sourceId = dataLayerResourceId(el, 'pins');
    const paint = layers.get(`${sourceId}-heatmap`)!.paint!;
    const ramp = paint['heatmap-color'] as unknown[];
    expect(ramp[3], 'the ramp starts at density zero').to.equal(0);
    expect(ramp[4], 'and paints nothing there').to.equal('rgba(0, 0, 0, 0)');
    expect(ramp.length, 'a real multi-stop ramp').to.be.greaterThan(6);
    expect(paint['heatmap-weight'], 'no weight field means the peer default of 1').to.equal(undefined);
    expect(paint['heatmap-radius'], 'the existing scalar default remains').to.equal(30);
    expect(paint['heatmap-intensity'], 'the existing scalar default remains').to.equal(1);
    expect(
      Object.prototype.hasOwnProperty.call(paint, 'heatmap-opacity'),
      'unset opacity leaves MapLibre\'s established default untouched',
    ).to.be.false;
  });

  it('emits bounded zoom interpolation for heatmap radius and intensity', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el);
    el.dataLayers = entry({
      kind: 'heatmap',
      heatmap: {
        radius: [[13, 40], [7, 14]],
        intensity: [[13, 3], [7, 1]],
      },
    });
    await el.updateComplete;

    const sourceId = dataLayerResourceId(el, 'pins');
    const paint = layers.get(`${sourceId}-heatmap`)!.paint!;
    expect(paint['heatmap-radius']).to.deep.equal([
      'interpolate', ['linear'], ['zoom'], 7, 14, 13, 40,
    ]);
    expect(paint['heatmap-intensity']).to.deep.equal([
      'interpolate', ['linear'], ['zoom'], 7, 1, 13, 3,
    ]);
  });

  it('collapses one usable heatmap zoom stop to its bounded scalar value', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el);
    el.dataLayers = entry({
      kind: 'heatmap',
      heatmap: { radius: [[7, 250]], intensity: [[12, -1]] },
    });
    await el.updateComplete;

    const sourceId = dataLayerResourceId(el, 'pins');
    const paint = layers.get(`${sourceId}-heatmap`)!.paint!;
    expect(paint['heatmap-radius']).to.equal(200);
    expect(paint['heatmap-intensity']).to.equal(0);
  });

  it('normalizes hostile heatmap zoom stops and resets dropped opacity to the peer default', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el);
    el.dataLayers = entry({
      kind: 'heatmap',
      heatmap: {
        radius: [[Number.NaN, 20], [7, Number.POSITIVE_INFINITY]],
        intensity: [[25, 200], [-5, -4], [7, 2], [7, 5]],
        opacity: 9,
      },
    });
    await el.updateComplete;

    const sourceId = dataLayerResourceId(el, 'pins');
    const paint = layers.get(`${sourceId}-heatmap`)!.paint!;
    expect(paint['heatmap-radius'], 'no usable stops use the established scalar default').to.equal(30);
    expect(paint['heatmap-intensity']).to.deep.equal([
      'interpolate', ['linear'], ['zoom'], 0, 0, 7, 2, 24, 100,
    ]);
    expect(paint['heatmap-opacity']).to.equal(1);

    el.dataLayers = entry({ kind: 'heatmap' });
    await el.updateComplete;
    expect(
      layers.get(`${sourceId}-heatmap`)!.paint!['heatmap-opacity'],
      'dropping an authored value restores MapLibre\'s opacity default',
    ).to.equal(1);
  });

  it('ignores cluster on a heatmap entry rather than aggregating the density input', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { sources, layers } = stubMaplibreMap(el, { glyphs: 'https://example.invalid/{range}.pbf' });
    el.dataLayers = entry({ kind: 'heatmap', cluster: {} });
    await el.updateComplete;

    const sourceId = dataLayerResourceId(el, 'pins');
    expect(sources.get(sourceId)!['cluster']).to.equal(undefined);
    expect(suffixes(layers, sourceId)).to.deep.equal(['-heatmap']);
  });

  it('restores the uniform weight when an update drops the heatmap weight field', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el);
    el.dataLayers = entry({ kind: 'heatmap', heatmap: { weightField: 'magnitude' } });
    await el.updateComplete;
    const sourceId = dataLayerResourceId(el, 'pins');
    expect(layers.get(`${sourceId}-heatmap`)!.paint!['heatmap-weight']).to.deep.equal([
      'get',
      'magnitude',
    ]);

    el.dataLayers = entry({ kind: 'heatmap' });
    await el.updateComplete;

    expect(
      layers.get(`${sourceId}-heatmap`)!.paint!['heatmap-weight'],
      'a dropped weight field must stop weighting by it',
    ).to.equal(1);
  });

  it('recreates the source when clustering is switched on, since MapLibre cannot re-cluster in place', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { sources, layers } = stubMaplibreMap(el);
    el.dataLayers = entry({});
    await el.updateComplete;
    const firstId = dataLayerResourceId(el, 'pins');

    el.dataLayers = entry({ cluster: { radius: 30 } });
    await el.updateComplete;
    const secondId = dataLayerResourceId(el, 'pins');

    expect(secondId === firstId, 'a fresh private id, not a reused one').to.be.false;
    expect(sources.has(firstId), 'the unclustered source is torn down').to.be.false;
    expect(suffixes(layers, firstId), 'nothing leaks from the previous shape').to.deep.equal([]);
    expect(sources.get(secondId)!['cluster']).to.equal(true);
    expect(sources.get(secondId)!['clusterRadius']).to.equal(30);
  });

  it('keeps compatible cluster updates stable and never reuses a removed row identity', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { sources, layers } = stubMaplibreMap(el);
    el.dataLayers = entry({ cluster: { radius: 30 } });
    await el.updateComplete;
    const firstId = dataLayerResourceId(el, 'pins');
    el.dataLayers = entry({ cluster: { radius: 30 }, color: '#123456' });
    await el.updateComplete;
    expect(dataLayerResourceId(el, 'pins')).to.equal(firstId);
    el.dataLayers = entry({ cluster: { radius: 60 } });
    await el.updateComplete;
    const secondId = dataLayerResourceId(el, 'pins');
    expect(secondId === firstId).to.equal(false);
    expect(sources.has(firstId)).to.equal(false);
    expect(suffixes(layers, firstId)).to.deep.equal([]);
    expect(sources.get(secondId)!['clusterRadius']).to.equal(60);
    el.dataLayers = [];
    await el.updateComplete;
    expect(sources.has(secondId)).to.equal(false);
    el.dataLayers = entry({ cluster: { radius: 60 } });
    await el.updateComplete;
    const thirdId = dataLayerResourceId(el, 'pins');
    expect([firstId, secondId].includes(thirdId)).to.equal(false);
    expect(sources.get(thirdId)!['clusterRadius']).to.equal(60);
  });

  it('repaints heatmap and cluster layers on a theme change without touching layers they never created', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el);
    el.dataLayers = [
      { sourceId: 'pins', geojson: POINTS, cluster: {} },
      { sourceId: 'density', geojson: POINTS, kind: 'heatmap' },
    ] as unknown as LyraMap['dataLayers'];
    await el.updateComplete;

    // The stub throws on a paint write to a layer that was never added, which is what the peer's
    // own error event reports; a repaint that assumed fill/line/circle would hit it here.
    (el as unknown as { refreshThemePaint: () => void }).refreshThemePaint();

    const clusterId = dataLayerResourceId(el, 'pins');
    const densityId = dataLayerResourceId(el, 'density');
    expect(layers.get(`${clusterId}-cluster`)!.paint!['circle-color'] !== undefined).to.be.true;
    expect(layers.get(`${densityId}-heatmap`)!.paint!['heatmap-color'] !== undefined).to.be.true;
  });

  it('re-applies clustered and heatmap data layers after a mapStyle change', async function () {
    requireWebgl2.call(this);
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    el.mapStyle = LOCAL_STYLE;
    el.dataLayers = [
      { sourceId: 'pins', geojson: POINTS, cluster: {} },
      { sourceId: 'density', geojson: POINTS, kind: 'heatmap' },
    ] as unknown as LyraMap['dataLayers'];
    await el.updateComplete;
    await waitUntilMapLoaded(el);
    await waitUntil(
      () => el.map!.getLayer(`${dataLayerResourceId(el, 'pins')}-cluster`) != null,
      'cluster layer never added',
      { timeout: 2000 },
    );

    const NEXT_STYLE = {
      ...LOCAL_STYLE,
      layers: [{ id: 'demo', type: 'fill', source: 'demo', paint: { 'fill-opacity': 0.9 } }],
    } satisfies LyraMapStyleSpecification;
    el.mapStyle = NEXT_STYLE;
    await el.updateComplete;

    await waitUntil(
      () => {
        const clusterId = dataLayerResourceId(el, 'pins');
        const densityId = dataLayerResourceId(el, 'density');
        return (
          Boolean(clusterId) &&
          Boolean(densityId) &&
          el.map!.getLayer(`${clusterId}-cluster`) != null &&
          el.map!.getLayer(`${densityId}-heatmap`) != null
        );
      },
      'clustered/heatmap layers never re-applied after the style swap',
      { timeout: 3000 },
    );
    expect(el.map!.getSource(dataLayerResourceId(el, 'pins')) != null).to.be.true;
  });

  it('hit-tests the cluster circle but never the heatmap layer MapLibre cannot query', async function () {
    requireWebgl2.call(this);
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    el.mapStyle = LOCAL_STYLE;
    el.dataLayers = [
      { sourceId: 'pins', geojson: POINTS, cluster: {} },
      { sourceId: 'density', geojson: POINTS, kind: 'heatmap' },
    ] as unknown as LyraMap['dataLayers'];
    await el.updateComplete;
    await waitUntilMapLoaded(el);
    await waitUntil(
      () => el.map!.getLayer(`${dataLayerResourceId(el, 'pins')}-cluster`) != null,
      'cluster layer never added',
      { timeout: 2000 },
    );
    const clusterId = dataLayerResourceId(el, 'pins');
    const densityId = dataLayerResourceId(el, 'density');

    let queried: string[] = [];
    const hit = {
      type: 'Feature',
      properties: { point_count: 12, point_count_abbreviated: '12' },
      geometry: { type: 'Point', coordinates: [0, 0] },
      layer: { id: `${clusterId}-cluster` },
    };
    el.map!.queryRenderedFeatures = ((_point: unknown, options?: { layers?: string[] }) => {
      queried = options?.layers ?? [];
      return [hit];
    }) as TestMapInstance['queryRenderedFeatures'];

    let detail: { origin?: string; sourceId?: string; feature?: unknown } | undefined;
    el.addEventListener('lr-map-click', (e) => (detail = (e as CustomEvent).detail));
    el.map!.fire('click', { lngLat: { lng: 0, lat: 0 }, point: { x: 5, y: 5 } });

    expect(queried, 'the cluster circle is clickable').to.include(`${clusterId}-cluster`);
    expect(queried, 'a heatmap returns no features, so it is never queried').to.not.include(
      `${densityId}-heatmap`,
    );
    expect(detail!.origin, 'a cluster hit is attributable').to.equal('cluster');
    expect(detail!.sourceId).to.equal('pins');
    expect((detail!.feature as { properties?: { point_count?: number } }).properties!.point_count).to.equal(12);
  });

  /**
   * Records each layer's paint AS ADDED, before the paint-only half of the same apply overwrites it
   * through `setPaintProperty`. Both halves build the cluster colour independently, so a fix applied
   * to only one of them would still leave the observable end state correct -- this is what makes the
   * add-time expression assertable at all.
   */
  function captureAddedLayerPaint(el: LyraMap): Map<string, Record<string, unknown>> {
    const added = new Map<string, Record<string, unknown>>();
    const map = (el as unknown as { _map: { addLayer: (layer: StubLayer) => void } })._map;
    const addLayer = map.addLayer.bind(map);
    map.addLayer = (layer: StubLayer) => {
      added.set(layer.id, { ...(layer.paint ?? {}) });
      addLayer(layer);
    };
    return added;
  }

  it('resolves a var() colour in cluster.colorSteps against the host, on add and on repaint', async () => {
    const el = (await fixture(
      html`<lr-map engine="maplibre" data-lr-theme-scope style="--lr-color-brand: rgb(1, 2, 3); --lr-color-danger: rgb(4, 5, 6)"></lr-map>`,
    )) as LyraMap;
    const { layers } = stubMaplibreMap(el);
    const added = captureAddedLayerPaint(el);
    el.dataLayers = entry({
      cluster: {
        colorSteps: [[0, 'var(--lr-color-brand)'], [25, 'var(--lr-color-danger)']],
      },
    });
    await el.updateComplete;

    const sourceId = dataLayerResourceId(el, 'pins');
    const resolved = [
      'step',
      ['get', 'point_count'],
      'rgb(1, 2, 3)',
      0,
      'rgb(1, 2, 3)',
      25,
      'rgb(4, 5, 6)',
    ];
    expect(
      added.get(`${sourceId}-cluster`)!['circle-color'],
      'maplibre paints to a WebGL canvas and cannot parse a raw var()',
    ).to.deep.equal(resolved);
    expect(
      layers.get(`${sourceId}-cluster`)!.paint!['circle-color'],
      'the paint-only half resolves the same way',
    ).to.deep.equal(resolved);

    el.setAttribute('data-lr-theme-scope', '');
    el.style.setProperty('--lr-color-brand', 'rgb(7, 8, 9)');
    (el as unknown as { refreshThemePaint: () => void }).refreshThemePaint();
    expect(
      (layers.get(`${sourceId}-cluster`)!.paint!['circle-color'] as unknown[])[2],
      'a retheme moves the cluster breaks with everything else',
    ).to.equal('rgb(7, 8, 9)');
  });

  it('uses a cluster-only outline override and restores the layer stroke when it is unset', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre" style="--lr-test-cluster-ring: color(srgb 0.25 0.5 0.75)"></lr-map>`)) as LyraMap;
    const { layers, sources } = stubMaplibreMap(el);
    const added = captureAddedLayerPaint(el);
    el.dataLayers = entry({ strokeColor: '#102030', cluster: {
      strokeColor: 'var(--lr-test-cluster-ring)',
    } });
    await el.updateComplete;
    const sourceId = dataLayerResourceId(el, 'pins');
    const source = sources.get(sourceId);
    const clusterPaint = () => layers.get(`${sourceId}-cluster`)!.paint!;
    const pinPaint = () => layers.get(`${sourceId}-circle`)!.paint!;
    expect(added.get(`${sourceId}-cluster`)!['circle-stroke-color']).to.equal('rgb(64, 128, 191)');
    expect(clusterPaint()['circle-stroke-color']).to.equal('rgb(64, 128, 191)');
    expect(pinPaint()['circle-color']).to.equal('#102030');

    el.style.setProperty('--lr-test-cluster-ring', 'color(srgb 0.5 0.25 0.75)');
    (el as unknown as { refreshThemePaint: () => void }).refreshThemePaint();
    expect(clusterPaint()['circle-stroke-color']).to.equal('rgb(128, 64, 191)');
    expect(pinPaint()['circle-color']).to.equal('#102030');

    el.dataLayers = entry({ strokeColor: '#102030', cluster: {} });
    await el.updateComplete;
    expect(sources.get(sourceId)).to.equal(source);
    expect(clusterPaint()['circle-stroke-color']).to.equal('#102030');
    expect(pinPaint()['circle-color']).to.equal('#102030');
  });

  it('ignores unsafe cluster outline descriptors and invalid values without changing pins', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el);
    let getterCalls = 0;
    const cluster = {
      get strokeColor(): string {
        getterCalls++;
        return '#ffffff';
      },
    };
    el.dataLayers = entry({ color: '#123456', cluster });
    await el.updateComplete;
    const sourceId = dataLayerResourceId(el, 'pins');
    const aggregate = () => layers.get(`${sourceId}-cluster`)!.paint!['circle-stroke-color'];
    const pin = () => layers.get(`${sourceId}-circle`)!.paint!['circle-color'];
    expect(getterCalls).to.equal(0);
    expect(aggregate()).to.equal('#123456');
    expect(pin()).to.equal('#123456');

    el.dataLayers = entry({ color: '#123456', cluster: { strokeColor: 'url(https://example.invalid/ring)' } });
    await el.updateComplete;
    expect(aggregate()).to.equal('#123456');
    expect(pin()).to.equal('#123456');
    el.dataLayers = entry({ color: '#123456', cluster: { strokeColor: 42 } });
    await el.updateComplete;
    expect(aggregate()).to.equal('#123456');
    expect(pin()).to.equal('#123456');
    el.dataLayers = entry({ color: '#123456', cluster: { strokeColor: 'var(--lr-missing-ring)' } });
    await el.updateComplete;
    expect(aggregate()).to.equal('#123456');
    expect(pin()).to.equal('#123456');
  });

  it('snapshots cluster outline input until dataLayers is assigned again', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { layers, sources } = stubMaplibreMap(el);
    const cluster = { strokeColor: '#123456' };
    el.dataLayers = entry({ cluster });
    await el.updateComplete;
    const sourceId = dataLayerResourceId(el, 'pins');
    const source = sources.get(sourceId);
    const aggregate = () => layers.get(`${sourceId}-cluster`)!.paint!['circle-stroke-color'];
    expect(aggregate()).to.equal('#123456');
    cluster.strokeColor = '#abcdef';
    (el as unknown as { refreshThemePaint: () => void }).refreshThemePaint();
    expect(aggregate()).to.equal('#123456');
    el.dataLayers = entry({ cluster });
    await el.updateComplete;
    expect(sources.get(sourceId)).to.equal(source);
    expect(aggregate()).to.equal('#abcdef');
  });

  it('emits MapLibre-compatible paint for modern CSS colors in layer, point and cluster stops', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre" style="--lr-test-map-paint: color(srgb 0.25 0.5 0.75)"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el);
    el.dataLayers = entry({
      strokeColor: 'var(--lr-test-map-paint)',
      cluster: { colorSteps: [[0, 'oklch(70% 0.1 200)'], [25, 'rgba(1, 2, 3, 0.5)']] },
      point: { field: 'category', colors: [
        ['home', 'color(srgb 0.25 0.5 0.75)'],
        ['work', 'color-mix(in srgb, red 50%, blue 50%)'],
        ['mixed', 'rgb(100% 0 0)'],
        ['clear', 'color(srgb 1 0 0 / 0)'],
      ] },
    });
    await el.updateComplete;

    const sourceId = dataLayerResourceId(el, 'pins');
    const circle = layers.get(`${sourceId}-circle`)!.paint!;
    const cluster = layers.get(`${sourceId}-cluster`)!.paint!;
    const pointColor = circle['circle-color'] as unknown[];
    const clusterColor = cluster['circle-color'] as unknown[];
    expect(pointColor[3]).to.equal('rgb(64, 128, 191)');
    expect(pointColor[5]).to.equal('rgb(128, 0, 128)');
    expect(pointColor[7]).to.equal('rgb(255, 0, 0)');
    expect(pointColor[9]).to.match(/^rgba\(\d+, \d+, \d+, 0\)$/);
    expect(circle['circle-stroke-color']).to.equal('rgb(64, 128, 191)');
    expect(clusterColor[4]).to.match(/^rgb\(\d+, \d+, \d+\)$/);
    expect(clusterColor[6]).to.equal('rgba(1, 2, 3, 0.5)');

    el.style.setProperty('--lr-test-map-paint', 'color(srgb 0.5 0.25 0.75)');
    (el as unknown as { refreshThemePaint: () => void }).refreshThemePaint();
    expect(layers.get(`${sourceId}-circle`)!.paint!['circle-stroke-color']).to.equal('rgb(128, 64, 191)');
  });

  it('falls back to a valid tone when a map paint color cannot be resolved', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el);
    el.dataLayers = entry({ color: 'var(--lr-missing-map-color)', strokeColor: 'url(https://example.invalid/x)' });
    await el.updateComplete;
    const sourceId = dataLayerResourceId(el, 'pins');
    const fill = layers.get(`${sourceId}-fill`)!.paint!['fill-color'];
    const line = layers.get(`${sourceId}-line`)!.paint!['line-color'];
    expect(fill).to.equal(getComputedStyle(el).getPropertyValue('--lr-color-brand').trim());
    expect(line).to.equal(fill);
  });

  it('resolves a browser system color before passing it to MapLibre paint', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el);
    expect(CSS.supports('color', 'ButtonShadow')).to.be.true;
    el.dataLayers = entry({ strokeColor: 'ButtonShadow' });
    await el.updateComplete;
    const stroke = layers.get(`${dataLayerResourceId(el, 'pins')}-line`)!.paint!['line-color'];
    expect(stroke).to.match(/^rgba?\(/);
    expect(stroke).to.not.equal('ButtonShadow');
  });

  it('keeps map paint valid when modern-color sRGB readback has no canvas context', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el);
    const descriptor = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'getContext');
    const original = HTMLCanvasElement.prototype.getContext;
    setCanvasGetContext(HTMLCanvasElement.prototype, function(contextId, ...args) {
      return contextId === '2d' ? null : Reflect.apply(original, this, [contextId, ...args]);
    });
    try {
      el.dataLayers = entry({ color: 'color(srgb 0.25 0.5 0.75)' });
      await el.updateComplete;
      const fill = layers.get(`${dataLayerResourceId(el, 'pins')}-fill`)!.paint!['fill-color'];
      expect(fill).to.equal(getComputedStyle(el).getPropertyValue('--lr-color-brand').trim());
    } finally {
      if (descriptor) Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', descriptor);
      else delete (HTMLCanvasElement.prototype as unknown as { getContext?: unknown }).getContext;
    }
  });

  it('honours a single-stop heatmap ramp above the auto-prepended transparent floor', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el);
    el.dataLayers = entry({ kind: 'heatmap', heatmap: { stops: [[1, '#ff0000']] } });
    await el.updateComplete;

    const sourceId = dataLayerResourceId(el, 'pins');
    expect(
      layers.get(`${sourceId}-heatmap`)!.paint!['heatmap-color'],
      'one stop plus the floor is already a valid two-stop ramp',
    ).to.deep.equal(['interpolate', ['linear'], ['heatmap-density'], 0, 'rgba(0, 0, 0, 0)', 1, '#ff0000']);
  });

  it('resolves a var() colour in a single-stop heatmap ramp against the host', async () => {
    const el = (await fixture(
      html`<lr-map engine="maplibre" data-lr-theme-scope style="--lr-color-danger: rgb(4, 5, 6)"></lr-map>`,
    )) as LyraMap;
    const { layers } = stubMaplibreMap(el);
    el.dataLayers = entry({ kind: 'heatmap', heatmap: { stops: [[0.5, 'var(--lr-color-danger)']] } });
    await el.updateComplete;

    const sourceId = dataLayerResourceId(el, 'pins');
    expect(layers.get(`${sourceId}-heatmap`)!.paint!['heatmap-color']).to.deep.equal([
      'interpolate',
      ['linear'],
      ['heatmap-density'],
      0,
      'rgba(0, 0, 0, 0)',
      0.5,
      'rgb(4, 5, 6)',
    ]);
  });

  it('falls back to the token ramp for a lone heatmap stop at density zero', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { layers } = stubMaplibreMap(el);
    el.dataLayers = entry({ kind: 'heatmap', heatmap: { stops: [[0, '#ff0000']] } });
    await el.updateComplete;

    const sourceId = dataLayerResourceId(el, 'pins');
    const ramp = layers.get(`${sourceId}-heatmap`)!.paint!['heatmap-color'] as unknown[];
    expect(ramp.includes('#ff0000'), 'a lone floor stop describes no gradient at all').to.be.false;
    expect(ramp[3], 'the token ramp still starts at density zero').to.equal(0);
    expect(ramp[4]).to.equal('rgba(0, 0, 0, 0)');
    expect(ramp.length, 'a real multi-stop ramp').to.be.greaterThan(6);
  });

  // -------------------------------------------------------------------------
  // Muting a hidden legend category in the rendered MapLibre paint. `hiddenCategories` never
  // assigned must leave the paint object byte-identical -- no opacity key is written at all.
  // -------------------------------------------------------------------------

  const CATEGORY_POINT = {
    field: 'category',
    colors: [['home', 'red'], ['work', 'blue']],
  };

  it('mutes a hidden category through a circle-opacity match expression', async () => {
    const el = await interactiveLegendMap([]);
    const { layers } = stubMaplibreMap(el);
    el.hiddenCategories = ['work'];
    el.dataLayers = entry({ strokeColor: 'green', point: CATEGORY_POINT });
    await el.updateComplete;

    const paint = layers.get(`${dataLayerResourceId(el, 'pins')}-circle`)!.paint!;
    expect(paint['circle-opacity']).to.deep.equal(['match', ['get', 'category'], 'work', 0.15, 1]);
    expect(paint['circle-stroke-opacity']).to.deep.equal(paint['circle-opacity']);
    // Muting never touches color: the category expression is byte-identical to the unmuted one.
    expect(paint['circle-color']).to.deep.equal([
      'match', ['get', 'category'], 'home', 'red', 'work', 'blue', 'green',
    ]);
  });

  it('writes no opacity paint key at all while hiddenCategories is never assigned', async () => {
    const shapes = [
      { strokeColor: 'green', point: CATEGORY_POINT },
      { cluster: {}, strokeColor: 'green', point: CATEGORY_POINT },
      {
        point: {
          ...CATEGORY_POINT,
          icons: [{ value: 'home', path: 'M2 12L12 2L22 12V22H2Z' }],
        },
      },
    ];
    for (const shape of shapes) {
      const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
      const { layers } = stubMaplibreMap(el);
      el.dataLayers = entry(shape);
      await el.updateComplete;
      const sourceId = dataLayerResourceId(el, 'pins');
      const paint = layers.get(`${sourceId}-circle`)!.paint!;
      expect(Object.hasOwn(paint, 'circle-opacity'), JSON.stringify(shape)).to.be.false;
      expect(Object.hasOwn(paint, 'circle-stroke-opacity'), JSON.stringify(shape)).to.be.false;
      const icons = layers.get(`${sourceId}-point-icon`);
      if (icons) expect(Object.hasOwn(icons.paint ?? {}, 'icon-opacity')).to.be.false;
    }
  });

  it('restores opacity once on un-hide and writes nothing further afterwards', async () => {
    const el = await interactiveLegendMap([]);
    const { layers } = stubMaplibreMap(el);
    el.hiddenCategories = ['work'];
    el.dataLayers = entry({ point: CATEGORY_POINT });
    await el.updateComplete;
    const circleId = `${dataLayerResourceId(el, 'pins')}-circle`;

    const map = (el as unknown as { _map: { setPaintProperty: (a: string, b: string, c: unknown) => void } })._map;
    const original = map.setPaintProperty.bind(map);
    const written: string[] = [];
    map.setPaintProperty = (layerId: string, name: string, value: unknown): void => {
      if (layerId === circleId) written.push(name);
      original(layerId, name, value);
    };

    el.hiddenCategories = [];
    await el.updateComplete;
    expect(layers.get(circleId)!.paint!['circle-opacity']).to.equal(1);
    expect(written).to.include('circle-opacity');
    expect(written).to.include('circle-stroke-opacity');

    written.length = 0;
    el.hiddenCategories = [];
    el.requestUpdate('hiddenCategories', ['stale']);
    await el.updateComplete;
    expect(written, 'an already-unmuted source is not rewritten').to.not.include('circle-opacity');
  });

  it('mutes a clustered entry unclustered points without touching its aggregate layers', async () => {
    const el = await interactiveLegendMap([]);
    const { layers } = stubMaplibreMap(el);
    el.hiddenCategories = ['work'];
    el.dataLayers = entry({ cluster: {}, point: CATEGORY_POINT });
    await el.updateComplete;

    const sourceId = dataLayerResourceId(el, 'pins');
    expect(layers.get(`${sourceId}-circle`)!.paint!['circle-opacity']).to.deep.equal([
      'match', ['get', 'category'], 'work', 0.15, 1,
    ]);
    expect(Object.hasOwn(layers.get(`${sourceId}-cluster`)!.paint!, 'circle-opacity')).to.be.false;
    const count = layers.get(`${sourceId}-cluster-count`);
    if (count) expect(Object.hasOwn(count.paint ?? {}, 'icon-opacity')).to.be.false;
  });

  it('mutes point icons on their own iconField and rewrites them at an unchanged icon color', async () => {
    const el = await interactiveLegendMap([]);
    const { layers } = stubMaplibreMap(el);
    el.dataLayers = entry({ point: { ...CATEGORY_POINT, iconField: 'symbol',
      icons: [{ value: 'home', path: 'M2 12L12 2L22 12V22H2Z' }] } });
    await el.updateComplete;
    const iconLayerId = `${dataLayerResourceId(el, 'pins')}-point-icon`;
    expect(Object.hasOwn(layers.get(iconLayerId)!.paint ?? {}, 'icon-opacity')).to.be.false;

    el.hiddenCategories = ['work'];
    await el.updateComplete;
    expect(layers.get(iconLayerId)!.paint!['icon-opacity']).to.deep.equal([
      'match', ['get', 'symbol'], 'work', 0.15, 1,
    ]);

    // The icon color is unchanged across this second toggle, which is exactly the state
    // paintPointIcons() early-returns on before it ever reaches the color comparison.
    el.hiddenCategories = ['home'];
    await el.updateComplete;
    expect(layers.get(iconLayerId)!.paint!['icon-opacity']).to.deep.equal([
      'match', ['get', 'symbol'], 'home', 0.15, 1,
    ]);
  });

  it('reads the muted opacity from the cascade and falls back when it is unparseable', async () => {
    const { el } = await connectedMapWithoutMaplibre('--lr-map-hidden-category-opacity: 0.4');
    const { layers } = stubMaplibreMap(el);
    el.hiddenCategories = ['work'];
    el.dataLayers = entry({ point: CATEGORY_POINT });
    await el.updateComplete;
    const circleId = `${dataLayerResourceId(el, 'pins')}-circle`;
    expect(layers.get(circleId)!.paint!['circle-opacity']).to.deep.equal([
      'match', ['get', 'category'], 'work', 0.4, 1,
    ]);

    el.style.setProperty('--lr-map-hidden-category-opacity', 'not-a-number');
    el.hiddenCategories = ['home'];
    await el.updateComplete;
    expect(layers.get(circleId)!.paint!['circle-opacity']).to.deep.equal([
      'match', ['get', 'category'], 'home', 0.15, 1,
    ]);
  });

  it('preserves category muting across a live theme repaint', async () => {
    const { el } = await connectedMapWithoutMaplibre('--lr-theme-color-success-fill-loud: rgb(1, 2, 3)');
    const { layers } = stubMaplibreMap(el);
    el.hiddenCategories = ['work'];
    el.dataLayers = entry({ point: { field: 'category',
      colors: [['home', 'var(--lr-color-success)'], ['work', 'blue']] } });
    await el.updateComplete;
    const circle = layers.get(`${dataLayerResourceId(el, 'pins')}-circle`)!;

    el.setAttribute('data-lr-theme-scope', '');
    el.style.setProperty('--lr-theme-color-success-fill-loud', 'rgb(4, 5, 6)');
    await waitUntil(() => JSON.stringify(circle.paint!['circle-color']).includes('rgb(4, 5, 6)'));
    expect(circle.paint!['circle-opacity']).to.deep.equal([
      'match', ['get', 'category'], 'work', 0.15, 1,
    ]);
  });

  it('keeps a hidden key that matches no category harmless', async () => {
    const el = await interactiveLegendMap([]);
    const { layers } = stubMaplibreMap(el);
    el.hiddenCategories = ['nowhere'];
    el.dataLayers = entry({ point: CATEGORY_POINT });
    await el.updateComplete;

    const paint = layers.get(`${dataLayerResourceId(el, 'pins')}-circle`)!.paint!;
    expect(paint['circle-opacity']).to.deep.equal(['match', ['get', 'category'], 'nowhere', 0.15, 1]);
    expect((paint['circle-opacity'] as unknown[]).at(-1), 'every real feature keeps opacity 1').to.equal(1);
  });

  it('clears and re-establishes muting across a removeDataLayer and re-add', async () => {
    const el = await interactiveLegendMap([]);
    const { layers } = stubMaplibreMap(el);
    el.hiddenCategories = ['work'];
    el.dataLayers = entry({ point: CATEGORY_POINT });
    await el.updateComplete;
    expect(layers.get(`${dataLayerResourceId(el, 'pins')}-circle`)!.paint!['circle-opacity']).to.not.equal(undefined);

    el.dataLayers = [];
    await el.updateComplete;
    el.hiddenCategories = [];
    await el.updateComplete;
    el.dataLayers = entry({ point: CATEGORY_POINT });
    await el.updateComplete;

    const paint = layers.get(`${dataLayerResourceId(el, 'pins')}-circle`)!.paint!;
    expect(
      Object.hasOwn(paint, 'circle-opacity'),
      'no stale muting entry keeps a re-added source writing an opacity it does not need',
    ).to.be.false;
  });

  it('leaves the MapLibre paint untouched when a legend toggle is vetoed', async () => {
    const el = await interactiveLegendMap([
      { color: '#00f', label: 'Work', pattern: 'dots', value: 'work' },
    ]);
    const { layers } = stubMaplibreMap(el);
    el.dataLayers = entry({ point: CATEGORY_POINT });
    await el.updateComplete;
    el.addEventListener('lr-map-legend-toggle-request', (event) => {
      event.preventDefault();
    });

    legendToggles(el)[0]!.click();
    await el.updateComplete;

    const paint = layers.get(`${dataLayerResourceId(el, 'pins')}-circle`)!.paint!;
    expect(Object.hasOwn(paint, 'circle-opacity')).to.be.false;
    expect(el.hiddenCategories).to.deep.equal([]);
  });
});

describe('descriptor-safe map data projections', () => {
  interface StubLayer {
    id: string;
    type: string;
    source: string;
    paint?: Record<string, unknown>;
    layout?: Record<string, unknown>;
    filter?: unknown;
  }

  function descriptorProxy<T extends object>(
    target: T,
    reads: Record<string, number>,
  ): T {
    return new Proxy(target, {
      get(): never {
        throw new Error('projected map records must not be read directly');
      },
      getOwnPropertyDescriptor(value, property): PropertyDescriptor | undefined {
        const key = String(property);
        reads[key] = (reads[key] ?? 0) + 1;
        return Reflect.getOwnPropertyDescriptor(value, property);
      },
    });
  }

  function assertReadOnce(reads: Record<string, number>, keys: readonly string[]): void {
    for (const key of keys) {
      expect(reads[key], `${key} is projected once`).to.equal(1);
    }
  }

  function installProjectionMap(el: LyraMap): {
    sources: Map<string, Record<string, unknown>>;
    layers: Map<string, StubLayer>;
  } {
    const sources = new Map<string, Record<string, unknown>>();
    const layers = new Map<string, StubLayer>();
    const map = {
      getSource: (id: string) =>
        sources.has(id)
          ? {
              setData: (data: unknown) => {
                sources.get(id)!['data'] = data;
              },
              updateData: (diff: unknown) => {
                sources.get(id)!['diff'] = diff;
              },
            }
          : undefined,
      addSource: (id: string, source: Record<string, unknown>) => {
        sources.set(id, { ...source });
      },
      removeSource: (id: string) => {
        sources.delete(id);
      },
      getLayer: (id: string) => layers.get(id),
      addLayer: (layer: StubLayer) => {
        layers.set(layer.id, { ...layer });
      },
      removeLayer: (id: string) => {
        layers.delete(id);
      },
      setPaintProperty: (layerId: string, name: string, value: unknown) => {
        const layer = layers.get(layerId);
        if (!layer) throw new Error(`missing layer ${layerId}`);
        layer.paint = { ...(layer.paint ?? {}), [name]: value };
      },
      getStyle: () => ({ glyphs: 'https://example.invalid/{range}.pbf', layers: [] }),
    };
    const privateMap = el as unknown as { _map: unknown; _styleLoaded: boolean };
    privateMap._map = map;
    privateMap._styleLoaded = true;
    return { sources, layers };
  }

  it('skips hostile gradient stops by descriptor while retaining later valid stops in bounded order', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const stops: unknown[] = [];
    Object.defineProperty(stops, '0', {
      enumerable: true,
      get(): never {
        throw new Error('hostile gradient stop getter');
      },
    });
    stops[1] = [50, '#6baed6'];
    stops[2] = [100, '#08306b'];

    el.legendGradient = stops as unknown as typeof el.legendGradient;
    await el.updateComplete;

    expect(el.legendGradient).to.deep.equal([
      [50, '#6baed6'],
      [100, '#08306b'],
    ]);
    expect(
      el.shadowRoot!.querySelectorAll('[part="legend-gradient"]').length,
    ).to.equal(1);
  });

  it('projects a choropleth once, retaining its opaque GeoJSON identity without direct source reads', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { sources, layers } = installProjectionMap(el);
    const geojson = {
      type: 'FeatureCollection',
      features: [],
    } as const;
    const stopReads: Record<string, number> = {};
    const stops = descriptorProxy(
      [[0, '#000000'], [10, '#ffffff']] as unknown as { readonly [key: number]: unknown },
      stopReads,
    );
    const reads: Record<string, number> = {};
    const source = descriptorProxy(
      {
        sourceId: 'regions',
        geojson,
        field: 'score',
        stops,
        interpolation: 'step',
        stepBaseColor: '#101010',
      },
      reads,
    );

    el.choropleth = source as unknown as typeof el.choropleth;
    await el.updateComplete;

    const sourceId = choroplethResourceId(el);
    expect(sources.get(sourceId)!['data']).to.equal(geojson);
    expect(layers.get(`${sourceId}-fill`)!.paint!['fill-color']).to.deep.equal([
      'step',
      ['get', 'score'],
      '#101010',
      0,
      '#000000',
      10,
      '#ffffff',
    ]);
    assertReadOnce(reads, ['sourceId', 'geojson', 'field', 'stops', 'interpolation', 'stepBaseColor']);
    assertReadOnce(stopReads, ['length', '0', '1']);
  });

  it('keeps an admitted hostile GeoJSON payload opaque after its descriptor-safe projection', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { sources } = installProjectionMap(el);
    const geojsonReads: Record<string, number> = {};
    const geojson = descriptorProxy(
      {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            id: 'region',
            geometry: null,
            properties: { score: 1 },
          },
        ],
      },
      geojsonReads,
    );
    const reads: Record<string, number> = {};
    const source = descriptorProxy(
      {
        sourceId: 'opaque-regions',
        geojson,
        field: 'score',
        stops: [[0, '#000000'], [10, '#ffffff']],
      },
      reads,
    );

    el.choropleth = source as unknown as typeof el.choropleth;
    await el.updateComplete;

    expect(sources.get(choroplethResourceId(el))!['data']).to.equal(geojson);
    assertReadOnce(reads, ['sourceId', 'geojson', 'field', 'stops']);
    expect(geojsonReads['features'] ?? 0, 'the payload is never directly read').to.equal(1);
    expect(geojsonReads['type'] ?? 0, 'the payload type is copied once').to.equal(1);

    const nextGeojsonReads: Record<string, number> = {};
    const nextGeojson = descriptorProxy(
      {
        type: 'FeatureCollection',
        features: [
          {
            type: 'Feature',
            id: 'region',
            geometry: null,
            properties: { score: 2 },
          },
        ],
      },
      nextGeojsonReads,
    );
    const nextSource = descriptorProxy(
      {
        sourceId: 'opaque-regions',
        geojson: nextGeojson,
        field: 'score',
        stops: [[0, '#000000'], [10, '#ffffff']],
      },
      {},
    );

    el.choropleth = nextSource as unknown as typeof el.choropleth;
    await el.updateComplete;

    expect(sources.get(choroplethResourceId(el))!['diff']).to.deep.equal({
      update: [
        {
          id: 'region',
          addOrUpdateProperties: [{ key: 'score', value: 2 }],
          removeProperties: [],
        },
      ],
    });
    expect(nextGeojsonReads['features'] ?? 0, 'the update source is never directly read').to.equal(1);
    expect(nextGeojsonReads['type'] ?? 0, 'the update type is copied once').to.equal(1);
  });

  it('keeps the oversized-property diagnostic when a feature cannot use the id-based diff', async () => {
    const warningKey = 'lyra-map-untileable-property:choropleth:population';
    (globalThis as unknown as { litIssuedWarnings?: Set<string> }).litIssuedWarnings?.delete(warningKey);
    const warnings: string[] = [];
    const originalWarn = console.warn;
    console.warn = (...args: unknown[]) => warnings.push(args.map(String).join(' '));
    try {
      const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
      installProjectionMap(el);
      el.choropleth = {
        sourceId: 'unaddressable-diagnostic',
        geojson: {
          type: 'FeatureCollection',
          features: [
            {
              type: 'Feature',
              geometry: { type: 'Point', coordinates: [0, 0] },
              properties: { population: Number.MAX_SAFE_INTEGER + 1 },
            },
          ],
        },
        field: 'population',
        stops: [[0, '#000000'], [1, '#ffffff']],
      };
      await el.updateComplete;
    } finally {
      console.warn = originalWarn;
    }
    expect(warnings.some((warning) => warning.includes('population'))).to.be.true;
  });

  it('contains hostile nested layer branches, retains later first-valid duplicates, and keeps cluster and heatmap GeoJSON opaque', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const { sources, layers } = installProjectionMap(el);
    const clusterGeojson = { type: 'FeatureCollection', features: [] } as const;
    const heatmapGeojson = { type: 'FeatureCollection', features: [] } as const;
    const invalid = {
      sourceId: 'pins',
      get geojson(): never {
        throw new Error('invalid duplicate must not reserve its source id');
      },
    };
    const clusterReads: Record<string, number> = {};
    const cluster = descriptorProxy(
      {
        radius: 36,
        maxZoom: 12,
        radiusSteps: [[0, 12], [10, 20]],
        colorSteps: [[0, '#111111'], [10, '#222222']],
        countFont: ['Inter'],
        countColor: '#123456',
        countHaloColor: '#ffffff',
        countHaloWidth: 2,
      },
      clusterReads,
    );
    const clusterReadsTopLevel: Record<string, number> = {};
    const clustered = descriptorProxy(
      {
        sourceId: 'pins',
        geojson: clusterGeojson,
        cluster,
      },
      clusterReadsTopLevel,
    );
    const heatmapReads: Record<string, number> = {};
    const heatmap = descriptorProxy(
      {
        weightField: 'magnitude',
        weightRange: [0, 10],
        stops: [[0, 'rgba(0, 0, 0, 0)'], [1, '#ff0000']],
        radius: [[4, 12], [8, 24]],
        intensity: 2,
        opacity: 0.5,
      },
      heatmapReads,
    );
    const heatmapReadsTopLevel: Record<string, number> = {};
    const heatmapped = descriptorProxy(
      {
        sourceId: 'density',
        geojson: heatmapGeojson,
        kind: 'heatmap',
        heatmap,
      },
      heatmapReadsTopLevel,
    );

    el.dataLayers = [invalid, clustered, heatmapped] as unknown as typeof el.dataLayers;
    await el.updateComplete;

    const pinsId = dataLayerResourceId(el, 'pins');
    const densityId = dataLayerResourceId(el, 'density');
    expect(sources.get(pinsId)!['data']).to.equal(clusterGeojson);
    expect(sources.get(pinsId)!['clusterRadius']).to.equal(36);
    expect(sources.get(densityId)!['data']).to.equal(heatmapGeojson);
    expect(layers.get(`${densityId}-heatmap`)!.paint!['heatmap-opacity']).to.equal(0.5);
    expect([...sources.values()].map((source) => source['data'])).to.deep.equal([
      clusterGeojson,
      heatmapGeojson,
    ]);
    assertReadOnce(clusterReadsTopLevel, ['sourceId', 'geojson', 'cluster']);
    assertReadOnce(clusterReads, [
      'radius', 'maxZoom', 'radiusSteps', 'colorSteps', 'countFont',
      'countColor', 'countHaloColor', 'countHaloWidth',
    ]);
    assertReadOnce(heatmapReadsTopLevel, ['sourceId', 'geojson', 'kind', 'heatmap']);
    assertReadOnce(heatmapReads, ['weightField', 'weightRange', 'stops', 'radius', 'intensity', 'opacity']);
  });

  it('retains a valid marker after a hostile duplicate and keeps unsafeHtml opaque for peer and activation paths', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    const htmlValues: unknown[] = [];
    class FakePopup {
      setHTML(value: unknown): this {
        htmlValues.push(value);
        return this;
      }

      setText(): this {
        return this;
      }
    }
    class FakeMarker {
      private popup: FakePopup | undefined;
      readonly element = document.createElement('button');

      setLngLat(): this {
        return this;
      }

      setPopup(popup: FakePopup | undefined): this {
        this.popup = popup;
        return this;
      }

      getPopup(): FakePopup | undefined {
        return this.popup;
      }

      getElement(): HTMLElement {
        return this.element;
      }

      addTo(): this {
        return this;
      }

      remove(): void {}
    }
    const privateMap = el as unknown as {
      _map: unknown;
      _maplibreModule: unknown;
    };
    privateMap._map = {};
    privateMap._maplibreModule = { Marker: FakeMarker, Popup: FakePopup };
    const invalid = {
      id: 'station',
      lngLat: [0, 0],
      get label(): never {
        throw new Error('hostile marker must not reserve a duplicate id');
      },
    };
    let opaqueReflectionAttempts = 0;
    const unsafeHtml = new Proxy(Object.create(null), {
      ownKeys(): never {
        opaqueReflectionAttempts += 1;
        throw new Error('opaque unsafeHtml must not be reflected');
      },
    });
    const reads: Record<string, number> = {};
    const marker = descriptorProxy(
      {
        id: 'station',
        lngLat: [6.13, 49.61],
        label: 'Station',
        unsafeHtml,
      },
      reads,
    );

    el.markers = [invalid, marker] as unknown as typeof el.markers;
    await el.updateComplete;

    const instances = (el as unknown as { _markerInstances: Map<string, unknown> })._markerInstances;
    expect(instances.size).to.equal(1);
    expect(htmlValues.length).to.equal(1);
    expect(htmlValues[0]).to.equal(unsafeHtml);
    assertReadOnce(reads, ['id', 'lngLat', 'label', 'unsafeHtml']);

    const activationDetails: (LyraMapMarkerActivationDetail | null)[] = [];
    el.addEventListener('lr-map-marker-activate', (event) => {
      activationDetails.push(event.detail as LyraMapMarkerActivationDetail | null);
    });
    const markerInstance = [...instances.values()][0] as { getElement(): HTMLElement };
    markerInstance.getElement().click();

    expect(activationDetails).to.have.length(1);
    expect(activationDetails[0]).to.not.equal(null);
    expect(Object.isFrozen(activationDetails[0]!.marker)).to.be.true;
    expect(activationDetails[0]!.marker.unsafeHtml).to.equal(unsafeHtml);
    expect(opaqueReflectionAttempts).to.equal(0);
  });
});

describe('standard peer navigation and scale controls', () => {
  it('applies shared Glass and Solid to actual peer controls without changing native control geometry', async function () {
    requireWebgl2.call(this);
    const el = await fixture<LyraMap>(html`<lr-map engine="maplibre" data-lr-surface="glass" .mapStyle=${LOCAL_STYLE}
      .legendGradient=${[[0, 'blue'], [100, 'red']]}></lr-map>`);
    await waitUntil(() => !!el.map && el.map.isStyleLoaded(), 'map ready', { timeout: 5000 });
    const peer = await import('maplibre-gl');
    const map = el.map as unknown as import('maplibre-gl').Map;
    map.addControl(new peer.NavigationControl(), 'bottom-right');
    map.addControl(new peer.ScaleControl(), 'bottom-left');
    map.addControl(new peer.AttributionControl({ customAttribution: 'Example map data' }), 'bottom-right');
    await waitUntil(() => el.shadowRoot!.querySelector('[part~="scale"]') !== null);
    for (const direction of ['ltr', 'rtl']) {
      el.dir = direction;
      el.setAttribute('data-lr-surface', 'glass');
      await el.updateComplete;
      const surfaces = ['navigation', 'scale', 'attribution', 'legend'].map(part =>
        el.shadowRoot!.querySelector<HTMLElement>(`[part~="${part}"]`)!,
      );
      const geometry = surfaces.map(surface => [surface.clientWidth, surface.clientHeight]);
      for (const surface of surfaces) expect(toRgba(getComputedStyle(surface).backgroundColor)[3]).to.be.within(152, 154);
      const scale = surfaces[1]!;
      expect(getComputedStyle(scale, '::after').borderBottomStyle).to.equal('solid');
      el.setAttribute('data-lr-surface', 'solid');
      for (const surface of surfaces) expect(toRgba(getComputedStyle(surface).backgroundColor)[3]).to.equal(255);
      expect(surfaces.map(surface => [surface.clientWidth, surface.clientHeight])).to.deep.equal(geometry);
    }
  });

  it('keeps expanded attribution, opposite controls and legends separate in narrow layouts', async function () {
    requireWebgl2.call(this);
    const el = await fixture<LyraMap>(html`<lr-map engine="maplibre" style="inline-size: 320px"
      .mapStyle=${LOCAL_STYLE} .legendGradient=${[[0, 'blue'], [100, 'red']]}></lr-map>`);
    await waitUntil(() => !!el.map && el.map.isStyleLoaded(), 'map ready', { timeout: 5000 });
    const peer = await import('maplibre-gl');
    const map = el.map as unknown as import('maplibre-gl').Map;
    const attribution = new peer.AttributionControl({ compact: true,
      customAttribution: '<a href="https://example.com">Example map data contributors</a>' });
    map.addControl(attribution, 'bottom-right');
    await waitUntil(() => el.shadowRoot!.querySelector('[part~="attribution"]') !== null);
    const control = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="attribution"]')]
      .find((node) => node.textContent?.includes('Example map data contributors'))!;
    control.style.setProperty('--lr-icon-button-size', '24px');
    const toggle = control.querySelector<HTMLElement>('summary')!;
    const legend = el.shadowRoot!.querySelector<HTMLElement>('[part="legend"]')!;
    const openAttribution = async () => {
      if (!control.classList.contains('maplibregl-compact-show')) toggle.click();
      await waitUntil(() => control.classList.contains('maplibregl-compact-show'));
    };
    await openAttribution();
    await waitUntil(() => legend.getBoundingClientRect().bottom <= control.getBoundingClientRect().top,
      'attribution alone reserves legend space');
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part="legend-gradient"]')!
      .getBoundingClientRect().width).to.be.at.least(24);
    map.addControl(new peer.NavigationControl(), 'bottom-right');
    map.addControl(new peer.ScaleControl(), 'bottom-left');
    await waitUntil(() => el.shadowRoot!.querySelector('[part~="scale"]') !== null);
    const scale = el.shadowRoot!.querySelector<HTMLElement>('[part~="scale"]')!;
    const navigation = el.shadowRoot!.querySelector<HTMLElement>('[part~="navigation"]')!;
    scale.style.setProperty('--lr-font-size-xs', '20px');
    for (const width of [256, 320, 390, 740]) {
      el.style.inlineSize = `${width}px`;
      el.style.blockSize = width === 740 ? '240px' : '384px';
      for (const direction of ['ltr', 'rtl']) {
        el.dir = direction;
        await el.updateComplete;
        await openAttribution();
        await waitUntil(() => {
          const a = control.getBoundingClientRect();
          const s = scale.getBoundingClientRect();
          const n = navigation.getBoundingClientRect();
          const l = legend.getBoundingClientRect();
          return (a.right <= s.left || s.right <= a.left) && l.bottom <= Math.min(a.top, s.top, n.top);
        }, `controls and legend do not overlap at ${width}px ${direction}`);
        const host = el.getBoundingClientRect();
        for (const element of [control, scale, navigation, legend]) {
          const rect = element.getBoundingClientRect();
          expect(rect.left).to.be.at.least(host.left);
          expect(rect.right).to.be.at.most(host.right);
          expect(rect.top).to.be.at.least(host.top);
          expect(rect.bottom).to.be.at.most(host.bottom);
        }
        const a = control.getBoundingClientRect();
        const n = navigation.getBoundingClientRect();
        expect(direction === 'ltr' ? n.right : n.left)
          .to.be.closeTo(direction === 'ltr' ? a.right : a.left, 0.01);
        const scaleText = document.createRange();
        scaleText.selectNodeContents(scale);
        const textRect = scaleText.getBoundingClientRect();
        expect(textRect.left).to.be.at.least(scale.getBoundingClientRect().left);
        expect(textRect.right).to.be.at.most(scale.getBoundingClientRect().right);
        expect(parseFloat(getComputedStyle(scale, '::after').width))
          .to.be.closeTo(parseFloat(scale.style.width), 0.1);
        await focusByKeyboard(toggle);
        await sendKeys({ press: 'Enter' });
        await waitUntil(() => !control.classList.contains('maplibregl-compact-show'));
      }
    }
    const previousWidth = parseFloat(scale.style.width);
    map.jumpTo({ zoom: 3.2 });
    await waitUntil(() => parseFloat(scale.style.width) !== previousWidth &&
      Math.abs(parseFloat(getComputedStyle(scale, '::after').width) - parseFloat(scale.style.width)) < 0.1,
    'the ruler follows the native geographic width after zooming');
  });

  it('styles and localizes peer-added controls inside the shadow root', async function () {
    requireWebgl2.call(this);
    const el = await fixture<LyraMap>(html`<lr-map engine="maplibre" style="inline-size: 320px" .mapStyle=${LOCAL_STYLE}
      .legendGradient=${[[0, 'blue'], [100, 'red']]} .strings=${{ zoomIn: 'Agrandir', zoomOut: 'Réduire', mapResetNorth: 'Nord' }}></lr-map>`);
    await waitUntil(() => !!el.map && el.map.isStyleLoaded(), 'map ready', { timeout: 5000 });
    const peer = await import('maplibre-gl');
    const map = el.map as unknown as import('maplibre-gl').Map;
    map.addControl(new peer.NavigationControl(), 'bottom-right');
    map.addControl(new peer.ScaleControl(), 'bottom-left');
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part~="zoom-in"]').length === 1);
    const zoom = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="zoom-in"]')!;
    const compass = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="compass"]')!;
    const scale = el.shadowRoot!.querySelector<HTMLElement>('[part~="scale"]')!;
    expect(zoom.getAttribute('aria-label')).to.equal('Agrandir');
    expect(compass.getAttribute('aria-label')).to.equal('Nord');
    expect(zoom.getBoundingClientRect().width).to.be.at.least(24);
    expect(zoom.getBoundingClientRect().height).to.be.at.least(24);
    expect(getComputedStyle(scale, '::after').borderBottomStyle).to.equal('solid');
    const glyph = zoom.querySelector<HTMLElement>('.maplibregl-ctrl-icon')!;
    const paint = getComputedStyle(glyph, '::before');
    expect(paint.maskImage).to.contain('data:image/svg+xml');
    expect(paint.backgroundColor).to.equal(getComputedStyle(glyph).color);
    expect(parseFloat(paint.width)).to.be.greaterThan(0);
    expect(parseFloat(paint.height)).to.be.greaterThan(0);
    const legend = el.shadowRoot!.querySelector<HTMLElement>('[part="legend"]')!;
    // Peer parts are assigned before the next-frame measurement reserves both control corners.
    await waitUntil(() => legend.getBoundingClientRect().bottom <= Math.min(
      scale.getBoundingClientRect().top, zoom.getBoundingClientRect().top,
    ), 'the legend clears both the scale and the taller navigation control');
    expect(legend.getBoundingClientRect().bottom).to.be.at.most(scale.getBoundingClientRect().top);
    expect(legend.getBoundingClientRect().bottom).to.be.at.most(zoom.getBoundingClientRect().top);
    const before = map.getZoom();
    await focusByKeyboard(zoom);
    await sendKeys({ press: 'Enter' });
    await waitUntil(() => map.getZoom() > before);
    el.strings = { zoomIn: 'Zoom closer', mapResetNorth: 'North up' };
    await el.updateComplete;
    expect(zoom.getAttribute('aria-label')).to.equal('Zoom closer');
    expect(compass.getAttribute('aria-label')).to.equal('North up');
    el.dir = 'rtl';
    await el.updateComplete;
    const hostRect = el.getBoundingClientRect();
    expect(zoom.getBoundingClientRect().left - hostRect.left).to.be.lessThan(hostRect.width / 2);
    await expect(el).to.be.accessible();
  });
});

it('renders declarative route metrics, restores them after style changes, and exports painted pixels', async function () {
  requireWebgl2.call(this);
  let loaded = false;
  const el = await fixture<LyraMap>(html`<lr-map engine="maplibre" .mapStyle=${LOCAL_STYLE} zoom="14"
    @lr-map-load=${() => { loaded = true; }}
    .legendGradient=${[[0, 'blue'], [100, 'red']]}
    legend-gradient-lo-label="0 km/h" legend-gradient-hi-label="100 km/h"></lr-map>`);
  // MapLibre can report its style ready before the component's load handler installs data layers.
  // Wait for the public readiness event before capturing the generated resource identifiers.
  await waitUntil(() => loaded, 'component map loaded', { timeout: 5000 });
  const map = el.map as unknown as import('maplibre-gl').Map;
  expect(map.getCanvas().getAttribute('aria-describedby')).to.equal('map-legend');
  // The container exists once the peer has settled, so the legend advertises it in that state.
  expect(
    el.shadowRoot!.querySelector('[part="legend"]')?.getAttribute('aria-controls'),
  ).to.equal('map-container');
  const errors: string[] = [];
  map.on('error', (event) => errors.push(String(event.error)));
  for (const [field, speed] of [['instant', 30], ['average', 50], ['maximum', 90]] as const) {
    el.dataLayers = [{ sourceId: 'route', geojson: { type: 'FeatureCollection', features: [{
      type: 'Feature', id: 'trip', properties: { [field]: speed },
      geometry: { type: 'LineString', coordinates: [[-0.01, 0], [0.01, 0]] },
    }] }, line: { field, stops: [[0, 'blue'], [100, 'red']], width: 8, opacity: 0.9 } }];
    await el.updateComplete;
    const id = `${dataLayerResourceId(el, 'route')}-line`;
    await waitUntil(() => map.queryRenderedFeatures({ layers: [id] }).length > 0, 'route visible', { timeout: 5000 });
    expect(map.getPaintProperty(id, 'line-width')).to.equal(8);
    expect(map.getPaintProperty(id, 'line-opacity')).to.equal(0.9);
    expect(JSON.stringify(map.getPaintProperty(id, 'line-color'))).to.include(field);
  }
  expect(el.shadowRoot!.querySelector('[part="legend-hi"]')!.textContent).to.equal('100 km/h');
  el.mapStyle = { version: 8, sources: {}, layers: [] };
  await el.updateComplete;
  await waitUntil(() => map.isStyleLoaded() && map.getLayer(`${dataLayerResourceId(el, 'route')}-line`) != null,
    'route restored after style reload', { timeout: 5000 });
  await waitUntil(() => map.loaded(), 'route tiles loaded', { timeout: 5000 });
  const capture = await new Promise<{ png: string; painted: boolean }>((resolve) => {
    map.once('render', () => {
      const canvas = document.createElement('canvas');
      canvas.width = map.getCanvas().width;
      canvas.height = map.getCanvas().height;
      const context = canvas.getContext('2d')!;
      context.drawImage(map.getCanvas(), 0, 0);
      const painted = context.getImageData(0, 0, canvas.width, canvas.height).data.some((value, index) => index % 4 === 3 && value > 0);
      resolve({ png: canvas.toDataURL('image/png'), painted });
    });
    map.triggerRepaint();
  });
  expect(capture.png.startsWith('data:image/png;base64,')).to.equal(true);
  expect(capture.painted).to.equal(true);
  el.dataLayers = [];
  await el.updateComplete;
  expect(errors).to.deep.equal([]);
  expect(map.queryRenderedFeatures().length).to.equal(0);
});

it('clusters sized categories, restores filled and stroked icons after a style reload and exports them', async function () {
  requireWebgl2.call(this);
  let loaded = false;
  const el = await fixture<LyraMap>(html`<lr-map engine="maplibre" label="Classified locations" .mapStyle=${LOCAL_STYLE} zoom="8"
    @lr-map-load=${() => { loaded = true; }}></lr-map>`);
  await waitUntil(() => loaded, 'component map loaded', { timeout: 5000 });
  const map = el.map as unknown as import('maplibre-gl').Map;
  const errors: string[] = [];
  map.on('error', event => errors.push(String(event.error)));
  const categories = ['home', 'work', 'shop'];
  el.dataLayers = [{ sourceId: 'places', cluster: {}, geojson: { type: 'FeatureCollection',
    features: categories.map((category, index) => ({ type: 'Feature', id: index,
      properties: { category, visits: [1, 20, 100][index] }, geometry: { type: 'Point', coordinates: [index * 0.00015, 0] } })),
  }, point: { field: 'category', colors: [['home', 'red'], ['work', 'blue'], ['shop', 'green']],
    radius: { field: 'visits', stops: [[0, 10], [10, 12], [50, 14], [100, 16]], fallback: 7 },
    iconColor: 'black', iconSize: 8,
    icons: categories.map((value, index) => index === 1
      ? { value, path: 'M4 12H20', mode: 'stroke', strokeWidth: 6 }
      : { value, path: 'M0 0H24V24H0Z' }),
  } }];
  await el.updateComplete;
  let sourceId = dataLayerResourceId(el, 'places');
  await waitUntil(() => map.queryRenderedFeatures({ layers: [`${sourceId}-cluster`] })
    .some(feature => feature.properties['point_count'] === 3), 'one mixed-category cluster', { timeout: 5000 });
  map.setZoom(18);
  await waitUntil(() => map.queryRenderedFeatures({ layers: [`${sourceId}-point-icon`] }).length === 3,
    'individual icons rendered', { timeout: 5000 });
  const radiusMatches = (index: number, radius: number) => {
    const position = map.project([index * 0.00015, 0]);
    const hits = (offset: number) => map.queryRenderedFeatures([position.x + offset, position.y],
      { layers: [`${sourceId}-circle`] }).some(feature => feature.id === index);
    return hits(radius - 1) && !hits(radius + 1);
  };
  await waitUntil(() => [10, 12, 16].every((radius, index) => radiusMatches(index, radius)),
    'inclusive visit bands control rendered circle radii', { timeout: 5000 });
  const clicked = oneEvent(el, 'lr-map-click');
  map.fire('click', { point: map.project([0, 0]), lngLat: { lng: 0, lat: 0 } });
  const detail = (await clicked).detail;
  expect(detail.sourceId).to.equal('places');
  expect(detail.origin).to.equal('data-layer');
  expect(detail.feature.id).to.equal(0);
  expect(detail.feature.properties.category).to.equal('home');
  el.mapStyle = { version: 8, sources: {}, layers: [] };
  await el.updateComplete;
  await waitUntil(() => {
    sourceId = dataLayerResourceId(el, 'places');
    return map.isStyleLoaded() && !!map.getLayer(`${sourceId}-point-icon`);
  }, 'icon layer restored', { timeout: 5000 });
  await waitUntil(() => map.queryRenderedFeatures({ layers: [`${sourceId}-point-icon`] }).length === 3 && map.loaded(),
    'all restored icons are queryable', { timeout: 5000 });
  const idle = map.once('idle');
  map.triggerRepaint();
  await idle;
  const snapshot = await new Promise<{ png: string; center: number[]; circle: number[]; stroke: number[] }>(resolve => {
    map.once('render', () => {
      const canvas = document.createElement('canvas');
      canvas.width = map.getCanvas().width;
      canvas.height = map.getCanvas().height;
      const context = canvas.getContext('2d')!;
      context.drawImage(map.getCanvas(), 0, 0);
      const position = map.project([0, 0]);
      const ratio = canvas.width / map.getCanvas().clientWidth;
      const sample = (offset: number) => [...context.getImageData(
        Math.floor((position.x + offset) * ratio), Math.floor(position.y * ratio), 1, 1,
      ).data];
      const outlinePosition = map.project([0.00015, 0]);
      const stroke = [...context.getImageData(Math.floor(outlinePosition.x * ratio),
        Math.floor(outlinePosition.y * ratio), 1, 1).data];
      resolve({ png: canvas.toDataURL('image/png'), center: sample(0), circle: sample(8), stroke });
    });
    map.triggerRepaint();
  });
  expect(snapshot.png).to.match(/^data:image\/png;base64,/u);
  expect(snapshot.center).to.deep.equal([0, 0, 0, 255]);
  expect(snapshot.circle).to.deep.equal([255, 0, 0, 255]);
  expect(snapshot.stroke).to.deep.equal([0, 0, 0, 255]);
  await waitUntil(() => [10, 12, 16].every((radius, index) => radiusMatches(index, radius)),
    'radius scale restored after style reload', { timeout: 5000 });
  const entry = el.dataLayers[0]!;
  if (!('geojson' in entry)) throw new Error('Expected the GeoJSON point fixture.');
  const geojson = { type: 'FeatureCollection' as const, features: categories.map((category, index) => ({
    type: 'Feature' as const, id: index, properties: { category, visits: [5, 'invalid', Infinity][index] },
    geometry: { type: 'Point' as const, coordinates: [index * 0.00015, 0] },
  })) };
  el.dataLayers = [{ ...entry, geojson, point: { ...entry.point,
    radius: { field: 'visits', interpolation: 'linear', stops: [[0, 10], [10, 20]], fallback: 7 } } }];
  await el.updateComplete;
  await waitUntil(() => [15, 7, 7].every((radius, index) => radiusMatches(index, radius)),
    'linear interpolation and invalid/non-finite fallbacks repaint the same source', { timeout: 5000 });
  expect(dataLayerResourceId(el, 'places')).to.equal(sourceId);
  expect(el.shadowRoot!.querySelectorAll('.maplibregl-marker').length).to.equal(0);
  expect(errors).to.deep.equal([]);
  await expect(el).to.be.accessible();
});

describe('legend-start slot', () => {
  it('renders legend-start ahead of the gradient and the rows, and keeps legend last', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre">
      <div slot="legend-start" id="header">Layers</div>
      <div slot="legend" id="footer">Source: OSM</div>
    </lr-map>`)) as LyraMap;
    el.legend = [{ color: '#f00', label: 'High', pattern: 'solid' }];
    el.legendGradient = [[0, '#f7fbff'], [100, '#08306b']];
    await el.updateComplete;
    await aTimeout(0);

    const panel = el.shadowRoot!.querySelector('[part="legend"]')!;
    const startSlot = el.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="legend-start"]')!;
    const endSlot = el.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="legend"]')!;
    const gradient = el.shadowRoot!.querySelector('[part="legend-gradient"]')!;
    const firstRow = el.shadowRoot!.querySelector('.legend-row')!;
    const following = Node.DOCUMENT_POSITION_FOLLOWING;

    expect(
      startSlot.compareDocumentPosition(gradient) & following,
      'legend-start precedes the gradient bar',
    ).to.equal(following);
    expect(
      startSlot.compareDocumentPosition(firstRow) & following,
      'legend-start precedes the first legend row',
    ).to.equal(following);
    expect(
      firstRow.compareDocumentPosition(endSlot) & following,
      'the original legend slot still renders after the rows',
    ).to.equal(following);
    expect(panel.firstElementChild === startSlot, 'legend-start is the panel first child').to.be.true;
    expect(panel.lastElementChild === endSlot, 'legend is the panel last child').to.be.true;
    expect(
      startSlot.assignedElements({ flatten: true }).map((node) => node.id),
    ).to.deep.equal(['header']);
    expect(
      endSlot.assignedElements({ flatten: true }).map((node) => node.id),
    ).to.deep.equal(['footer']);
  });

  it('opens the legend panel for slotted legend-start content alone', async () => {
    const el = (await fixture(
      html`<lr-map engine="maplibre"><div slot="legend-start" id="only-header">Layers</div></lr-map>`,
    )) as LyraMap;
    await el.updateComplete;
    await aTimeout(0);
    expect(
      el.shadowRoot!.querySelector('[part="legend"]'),
      'a slotted header alone still renders a panel',
    ).to.exist;
    const slot = el.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="legend-start"]')!;
    expect(
      slot.assignedElements({ flatten: true }).map((node) => node.id),
      'the slotted header is assigned',
    ).to.deep.equal(['only-header']);
  });

  it('renders no legend-start slot content wrapper when nothing is slotted into it', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    el.legend = [{ color: '#f00', label: 'High', pattern: 'solid' }];
    await el.updateComplete;
    const slot = el.shadowRoot!.querySelector<HTMLSlotElement>('slot[name="legend-start"]')!;
    expect(slot, 'the slot itself always renders inside an open panel').to.exist;
    expect(slot.assignedNodes({ flatten: true }).length).to.equal(0);
  });
});

describe('collapsible legend panel', () => {
  const PANEL_LEGEND = [
    { color: '#f00', label: 'High', pattern: 'solid' as const },
    { color: '#00f', label: 'Low', pattern: 'dots' as const },
  ];

  function disclosure(el: LyraMap): HTMLButtonElement | null {
    return el.shadowRoot!.querySelector<HTMLButtonElement>('button[part="legend-disclosure"]');
  }

  function shown(el: LyraMap, selector: string): boolean {
    const node = el.shadowRoot!.querySelector<HTMLElement>(selector);
    return node !== null && getComputedStyle(node).display !== 'none';
  }

  async function collapsibleMap(open?: 'false'): Promise<LyraMap> {
    const el = (await fixture(
      open === 'false'
        ? html`<lr-map engine="maplibre" legend-collapsible legend-open="false"></lr-map>`
        : html`<lr-map engine="maplibre" legend-collapsible></lr-map>`,
    )) as LyraMap;
    el.legend = PANEL_LEGEND;
    await el.updateComplete;
    return el;
  }

  it('renders no disclosure and mints no list id when legendCollapsible is unset', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre"></lr-map>`)) as LyraMap;
    el.legend = PANEL_LEGEND;
    await el.updateComplete;

    expect(el.legendCollapsible, 'legendCollapsible defaults false').to.be.false;
    expect(el.legendOpen, 'legendOpen defaults true so an existing key never disappears').to.be.true;
    expect(disclosure(el) === null, 'no disclosure button exists').to.be.true;
    expect(
      el.shadowRoot!.querySelector('.legend-list')!.hasAttribute('id'),
      'no id is minted for a panel that cannot collapse',
    ).to.be.false;
    expect(el.shadowRoot!.querySelectorAll('[part="legend"] [hidden]').length).to.equal(0);
  });

  it('renders a localized disclosure whose aria-expanded is present in both states', async () => {
    const el = await collapsibleMap();
    const button = disclosure(el)!;

    expect(button.localName).to.equal('button');
    expect(button.type).to.equal('button');
    expect(button.textContent!.trim()).to.equal('Map legend');
    expect(button.getAttribute('aria-expanded')).to.equal('true');

    const list = el.shadowRoot!.getElementById('map-legend-list');
    expect(list, 'the controlled row list lives in the same shadow root').to.exist;
    expect(list!.classList.contains('legend-list')).to.be.true;
    expect(button.getAttribute('aria-controls')).to.equal('map-legend-list');

    button.click();
    await el.updateComplete;
    expect(el.legendOpen).to.be.false;
    expect(
      disclosure(el)!.getAttribute('aria-expanded'),
      'aria-expanded renders the literal "false" rather than being dropped',
    ).to.equal('false');
    expect(el.getAttribute('legend-open'), 'the collapsed state reflects').to.equal('false');
  });

  it('localizes the disclosure name through a strings override', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre" legend-collapsible></lr-map>`)) as LyraMap;
    el.legend = PANEL_LEGEND;
    el.strings = { mapLegend: 'Légende de la carte' };
    await el.updateComplete;
    expect(disclosure(el)!.textContent!.trim()).to.equal('Légende de la carte');
  });

  it('parses legend-open="false" and renders collapsed on first paint', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre" legend-collapsible legend-open="false">
      <div slot="legend-start" id="panel-head">Risk band</div>
    </lr-map>`)) as LyraMap;
    el.legend = [{ color: '#f00', label: 'x'.repeat(400), pattern: 'solid' }];
    el.legendGradient = [[0, '#f7fbff'], [100, '#08306b']];
    await el.updateComplete;
    await aTimeout(0);

    expect(el.legendOpen, 'the true-defaulting boolean parses "false"').to.be.false;
    expect(el.legendProjection.truncated, 'the fixture really renders a limit summary').to.be.true;
    expect(disclosure(el)!.getAttribute('aria-expanded')).to.equal('false');
    expect(shown(el, '.legend-list'), 'rows are hidden').to.be.false;
    expect(shown(el, '.legend-gradient'), 'the gradient is hidden').to.be.false;
    expect(shown(el, '[part="legend-limit"]'), 'the limit summary is hidden').to.be.false;
    expect(shown(el, 'slot[name="legend"]'), 'trailing slotted content is hidden').to.be.false;
    expect(shown(el, 'slot[name="legend-start"]'), 'the header slot survives the collapse').to.be.true;
    expect(
      getComputedStyle(el.querySelector<HTMLElement>('#panel-head')!).display,
      'slotted header content is still painted',
    ).to.not.equal('none');
    expect(shown(el, 'button[part="legend-disclosure"]'), 'the disclosure stays visible').to.be.true;

    disclosure(el)!.click();
    await el.updateComplete;
    expect(el.legendOpen).to.be.true;
    expect(shown(el, '.legend-list')).to.be.true;
    expect(shown(el, '.legend-gradient')).to.be.true;
    expect(shown(el, '[part="legend-limit"]')).to.be.true;
    expect(el.hasAttribute('legend-open'), 'the open default reflects as an absent attribute').to.be.false;
  });

  it('treats preventDefault on the panel disclosure as a real veto', async () => {
    const el = await collapsibleMap();
    const proposals: boolean[] = [];
    let cancelable = false;
    el.addEventListener('lr-map-legend-panel-toggle-request', (event) => {
      cancelable = event.cancelable;
      proposals.push((event as CustomEvent<{ readonly open: boolean }>).detail.open);
      event.preventDefault();
    });

    disclosure(el)!.click();
    await el.updateComplete;

    expect(cancelable, 'the disclosure proposal is cancelable').to.be.true;
    expect(proposals).to.deep.equal([false]);
    expect(el.legendOpen, 'the veto writes nothing').to.be.true;
    expect(disclosure(el)!.getAttribute('aria-expanded')).to.equal('true');
    expect(shown(el, '.legend-list'), 'the vetoed rows stay rendered').to.be.true;
    expect(el.shadowRoot!.querySelectorAll('.legend-row').length).to.equal(2);
  });

it('ignores retired lr-map-legend-panel-toggle vetoes while preserving the canonical proposal', async () => {
    const el = await collapsibleMap();
    let retired = 0;
    let requested = 0;
    el.addEventListener('lr-map-legend-panel-toggle', (event) => { retired += 1; event.preventDefault(); });
    el.addEventListener('lr-map-legend-panel-toggle-request', () => { requested += 1; });
    disclosure(el)!.click();
    await el.updateComplete;
    expect(retired).to.equal(0);
    expect(requested).to.equal(1);
    expect(el.legendOpen).to.deep.equal(false);
  });

  it('reconciles a programmatic legendOpen assignment without emitting', async () => {
    const el = await collapsibleMap();
    let emitted = 0;
    el.addEventListener('lr-map-legend-panel-toggle-request', () => {
      emitted += 1;
    });

    el.legendOpen = false;
    await el.updateComplete;
    expect(emitted, 'a controlled host cannot loop through its own write').to.equal(0);
    expect(disclosure(el)!.getAttribute('aria-expanded')).to.equal('false');

    el.legendOpen = true;
    await el.updateComplete;
    expect(emitted).to.equal(0);
    expect(disclosure(el)!.getAttribute('aria-expanded')).to.equal('true');
  });

  it('toggles the panel from the focused disclosure with Enter and Space', async () => {
    const el = await collapsibleMap();
    await focusByKeyboard(disclosure(el)!);
    expect(el.shadowRoot!.activeElement === disclosure(el)).to.be.true;

    await sendKeys({ press: 'Enter' });
    await el.updateComplete;
    expect(el.legendOpen).to.be.false;

    await sendKeys({ press: ' ' });
    await el.updateComplete;
    expect(el.legendOpen).to.be.true;
  });

  it('mirrors the collapsed disclosure chevron under RTL and points it down when open', async () => {
    const ltr = await collapsibleMap('false');
    const rtl = (await fixture(html`<lr-map engine="maplibre"
      dir="rtl"
      lang="ar"
      legend-collapsible
      legend-open="false"
    ></lr-map>`)) as LyraMap;
    rtl.legend = PANEL_LEGEND;
    await rtl.updateComplete;
    // The chevron transitions its rotation, and getComputedStyle reports the INTERPOLATED matrix
    // mid-flight, so the resting value is only readable with the transition flattened.
    for (const el of [ltr, rtl]) el.style.setProperty('--lr-transition-fast', '0s');

    const glyph = (el: LyraMap): string =>
      getComputedStyle(
        el.shadowRoot!.querySelector<HTMLElement>('[part="legend-disclosure-icon"]')!,
      ).transform;

    expect(glyph(ltr), 'the collapsed LTR chevron keeps the shared right-pointing glyph').to.equal('none');
    expect(glyph(rtl), 'the collapsed RTL chevron mirrors through the wrapping part').to.not.equal('none');

    ltr.legendOpen = true;
    rtl.legendOpen = true;
    await Promise.all([ltr.updateComplete, rtl.updateComplete]);
    await waitUntil(
      () => glyph(ltr) !== 'none' && glyph(ltr) === glyph(rtl),
      'an expanded chevron never settled on the same downward rotation in both directions',
    );
  });

  it('never hides a key that has no control to restore it', async () => {
    const el = (await fixture(html`<lr-map engine="maplibre" legend-open="false"></lr-map>`)) as LyraMap;
    el.legend = PANEL_LEGEND;
    await el.updateComplete;

    expect(el.legendOpen).to.be.false;
    expect(disclosure(el) === null, 'no disclosure without legendCollapsible').to.be.true;
    expect(shown(el, '.legend-list'), 'legendOpen alone never collapses anything').to.be.true;
    expect(el.shadowRoot!.querySelectorAll('[part="legend"] [hidden]').length).to.equal(0);
  });

  it('keeps the controlled legendOpen across a disconnect and reconnect', async () => {
    const el = await collapsibleMap();
    disclosure(el)!.click();
    await el.updateComplete;
    expect(el.legendOpen).to.be.false;

    const parent = el.parentNode!;
    const next = el.nextSibling;
    el.remove();
    parent.insertBefore(el, next);
    await el.updateComplete;

    expect(el.legendOpen, 'controlled public state survives a reconnect').to.be.false;
    expect(disclosure(el)!.getAttribute('aria-expanded')).to.equal('false');
  });

  it('keeps the collapsible legend accessible open and collapsed', async () => {
    const el = await collapsibleMap();
    await expect(el).to.be.accessible();
    el.legendOpen = false;
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });
});

describe('legend sections', () => {
  async function sectionedMap(
    legend: LyraMap['legend'],
    interactive = false,
  ): Promise<LyraMap> {
    const el = (await fixture(
      interactive ? html`<lr-map engine="maplibre" legend-interactive></lr-map>` : html`<lr-map engine="maplibre"></lr-map>`,
    )) as LyraMap;
    el.legend = legend;
    await el.updateComplete;
    return el;
  }

  function sections(el: LyraMap): HTMLElement[] {
    return [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="legend-group"]')];
  }

  it('renders entries with no group exactly as today, with no section wrapper or heading', async () => {
    const el = await sectionedMap([
      { color: '#f00', label: 'High', pattern: 'solid' },
      { color: '#00f', label: 'Low', pattern: 'dots' },
    ]);
    const list = el.shadowRoot!.querySelector('.legend-list')!;

    expect(el.legend.every((entry) => !('group' in entry)), 'no group key is minted').to.be.true;
    expect(sections(el).length).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('[part="legend-group-heading"]').length).to.equal(0);
    expect([...list.children].map((child) => child.className)).to.deep.equal([
      'legend-row',
      'legend-row',
    ]);
    expect([...list.children].map((child) => child.getAttribute('aria-posinset'))).to.deep.equal([
      '1',
      '2',
    ]);
  });

  it('renders one labelled section per consecutive run sharing a group', async () => {
    const el = await sectionedMap([
      { color: '#f00', label: 'Bus', pattern: 'solid', group: 'Transit' },
      { color: '#0f0', label: 'Tram', pattern: 'dots', group: 'Transit' },
    ]);
    const [section] = sections(el);

    expect(sections(el).length).to.equal(1);
    expect(section!.getAttribute('role')).to.equal('group');
    const heading = section!.querySelector<HTMLElement>('[part="legend-group-heading"]')!;
    expect(heading.textContent!.trim(), 'the group string renders verbatim').to.equal('Transit');
    expect(
      section!.getAttribute('aria-labelledby'),
      'the visible heading names the section',
    ).to.equal(heading.id);
    expect(heading.id).to.not.equal('');
    expect(
      el.shadowRoot!.querySelectorAll(`#${heading.id}`).length,
      'the heading id is unique inside the shadow root',
    ).to.equal(1);
    expect(
      [...section!.querySelectorAll('.legend-row')].map((row) => row.textContent!.trim()),
    ).to.deep.equal(['Bus', 'Tram']);
    expect(section!.parentElement!.classList.contains('legend-list')).to.be.true;
  });

  it('renders two groups as two sections in declaration order', async () => {
    const el = await sectionedMap([
      { color: '#f00', label: 'Bus', pattern: 'solid', group: 'Transit' },
      { color: '#0f0', label: 'Park', pattern: 'dots', group: 'Green space' },
      { color: '#00f', label: 'Wood', pattern: 'diagonal', group: 'Green space' },
    ]);

    expect(
      sections(el).map((section) =>
        section.querySelector('[part="legend-group-heading"]')!.textContent!.trim(),
      ),
    ).to.deep.equal(['Transit', 'Green space']);
    expect(
      sections(el).map((section) => section.querySelectorAll('.legend-row').length),
    ).to.deep.equal([1, 2]);
  });

  it('keeps an ungrouped entry in its declared position rather than hoisting or sinking it', async () => {
    const el = await sectionedMap([
      { color: '#f00', label: 'Bus', pattern: 'solid', group: 'Transit' },
      { color: '#0f0', label: 'Loose', pattern: 'dots' },
      { color: '#00f', label: 'Wood', pattern: 'diagonal', group: 'Green space' },
    ]);
    const list = el.shadowRoot!.querySelector('.legend-list')!;

    expect(
      [...list.children].map((child) =>
        child.classList.contains('legend-group')
          ? child.querySelector('[part="legend-group-heading"]')!.textContent!.trim()
          : child.textContent!.trim(),
      ),
    ).to.deep.equal(['Transit', 'Loose', 'Green space']);
    expect(
      [...el.shadowRoot!.querySelectorAll('.legend-row')].map((row) => row.textContent!.trim()),
      'declaration order is preserved across sections',
    ).to.deep.equal(['Bus', 'Loose', 'Wood']);
    expect(
      [...el.shadowRoot!.querySelectorAll('.legend-row')].map((row) =>
        row.getAttribute('aria-posinset'),
      ),
    ).to.deep.equal(['1', '2', '3']);
  });

  it('starts a new section when a group reappears after an interruption', async () => {
    const el = await sectionedMap([
      { color: '#f00', label: 'Bus', pattern: 'solid', group: 'Transit' },
      { color: '#0f0', label: 'Park', pattern: 'dots', group: 'Green space' },
      { color: '#00f', label: 'Tram', pattern: 'diagonal', group: 'Transit' },
    ]);

    expect(
      sections(el).map((section) =>
        section.querySelector('[part="legend-group-heading"]')!.textContent!.trim(),
      ),
      'rows are never reordered to merge a repeated group',
    ).to.deep.equal(['Transit', 'Green space', 'Transit']);
    expect(
      new Set(sections(el).map((section) => section.getAttribute('aria-labelledby'))).size,
      'each section still gets its own heading id',
    ).to.equal(3);
  });

  it('treats a non-string, empty or whitespace-only group as ungrouped', async () => {
    const el = await sectionedMap([
      { color: '#f00', label: 'A', pattern: 'solid', group: '' },
      { color: '#0f0', label: 'B', pattern: 'dots', group: '   ' },
      { color: '#00f', label: 'C', pattern: 'diagonal', group: 7 as unknown as string },
      { color: '#ff0', label: 'D', pattern: 'crosshatch', group: '  Padded  ' },
    ]);

    expect(el.legend.map((entry) => entry.group)).to.deep.equal([
      undefined,
      undefined,
      undefined,
      'Padded',
    ]);
    expect(sections(el).length, 'only the one real group renders a section').to.equal(1);
    expect(
      el.shadowRoot!.querySelector('[part="legend-group-heading"]')!.textContent!.trim(),
    ).to.equal('Padded');
    expect(
      el.legend[3]!.group!.length,
      'the group string is trimmed rather than left padded',
    ).to.equal('Padded'.length);
  });

  it('bounds a very long group name without dropping the row', async () => {
    const el = await sectionedMap([
      { color: '#f00', label: 'A', pattern: 'solid', group: 'g'.repeat(400) },
    ]);
    expect(el.legend.length).to.equal(1);
    expect(el.legend[0]!.group!.length).to.equal(256);
    expect(el.legend[0]!.group!.endsWith('…')).to.be.true;
  });

  it('composes with legendInteractive: a grouped row still toggles and round-trips hiddenCategories', async () => {
    const el = await sectionedMap(
      [
        { color: '#f00', label: 'Bus', pattern: 'solid', value: 'bus', group: 'Transit' },
        { color: '#0f0', label: 'Tram', pattern: 'dots', value: 'tram', group: 'Transit' },
      ],
      true,
    );
    const buttons = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>(
      'button[part~="legend-toggle"]',
    )];

    expect(buttons.length).to.equal(2);
    expect(buttons[0]!.closest('[part="legend-group"]'), 'the toggle lives inside its section').to.exist;
    buttons[0]!.click();
    await el.updateComplete;
    expect(el.hiddenCategories).to.deep.equal(['bus']);
    expect(
      el.shadowRoot!.querySelectorAll<HTMLButtonElement>('button[part~="legend-toggle"]')[0]!
        .getAttribute('aria-pressed'),
    ).to.equal('false');

    el.hiddenCategories = [];
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelectorAll<HTMLButtonElement>('button[part~="legend-toggle"]')[0]!
        .getAttribute('aria-pressed'),
    ).to.equal('true');
  });

  it('counts rows rather than sections against the legend limit', async () => {
    const el = await sectionedMap(
      Array.from({ length: 101 }, (_, index) => ({
        color: '#f00',
        label: `Row ${index}`,
        pattern: 'solid' as const,
        group: `Group ${index % 3}`,
      })),
    );

    expect(el.legend.length, 'the 100-row cap is unchanged by grouping').to.equal(100);
    expect(el.legendProjection.inputCount).to.equal(101);
    expect(el.legendProjection.renderedCount).to.equal(100);
    expect(el.legendProjection.truncated).to.be.true;
    expect(
      el.shadowRoot!.querySelector('[part="legend-limit"]')!.textContent!.trim(),
    ).to.contain('100');
    expect(
      el.shadowRoot!.querySelectorAll('.legend-row').length,
      'sections do not consume row budget',
    ).to.equal(100);
    expect(sections(el).length).to.be.greaterThan(1);
  });

  it('gives every run its own real list, and keeps the single list when nothing is grouped', async () => {
    const ungrouped = await sectionedMap([
      { color: '#f00', label: 'High', pattern: 'solid' },
    ]);
    expect(ungrouped.shadowRoot!.querySelector('.legend-list')!.getAttribute('role')).to.equal('list');
    expect(ungrouped.shadowRoot!.querySelectorAll('[role="list"]').length).to.equal(1);

    const grouped = await sectionedMap([
      { color: '#f00', label: 'Bus', pattern: 'solid', group: 'Transit' },
      { color: '#0f0', label: 'Loose', pattern: 'dots' },
    ]);
    const list = grouped.shadowRoot!.querySelector('.legend-list')!;
    expect(
      list.hasAttribute('role'),
      'role=list requires listitem children, so the outer element drops its own role',
    ).to.be.false;
    const lists = [...grouped.shadowRoot!.querySelectorAll('[role="list"]')];
    expect(lists.length, 'one list per run, including the ungrouped run').to.equal(2);
    expect(
      lists.every((node) =>
        [...node.children].every((child) => child.getAttribute('role') === 'listitem'),
      ),
      'every list owns listitems only',
    ).to.be.true;
    expect(lists[0]!.closest('[part="legend-group"]'), 'the first list sits inside its group').to.exist;
    expect(
      lists[1]!.closest('[part="legend-group"]') === null,
      'the ungrouped run has no group wrapper',
    ).to.be.true;
  });

  it('keeps a grouped legend and a grouped interactive legend accessible', async () => {
    const entries = [
      { color: '#f00', label: 'Bus', pattern: 'solid' as const, value: 'bus', group: 'Transit' },
      { color: '#0f0', label: 'Park', pattern: 'dots' as const, value: 'park', group: 'Green space' },
      { color: '#00f', label: 'Loose', pattern: 'diagonal' as const },
    ];
    const readOnly = await sectionedMap(entries);
    await expect(readOnly).to.be.accessible();

    const interactive = await sectionedMap(entries, true);
    await expect(interactive).to.be.accessible();
    interactive.hiddenCategories = ['bus'];
    await interactive.updateComplete;
    await expect(interactive).to.be.accessible();
  });
});

// ---------------------------------------------------------------------------
// fitBounds() and lr-map-view-change. `fitBounds()` and the view-change event are camera
// contracts between the element and its peer, so most of this block drives a scripted camera engine
// through the component's own `loadLibrary` seam. That keeps every assertion running in all three
// engines: headless Firefox/WebKit do not reliably provide the WebGL2 context a real maplibre-gl map
// needs. One test at the end checks the same contract against the real peer wherever WebGL2 exists.
// ---------------------------------------------------------------------------
describe('fitBounds and lr-map-view-change', () => {
  const EMPTY_STYLE = {
    version: 8,
    sources: {},
    layers: [],
  } satisfies LyraMapStyleSpecification;

  type Listener = (event: Record<string, unknown>) => void;

  interface FitCall {
    readonly bounds: unknown;
    readonly options: Record<string, unknown>;
  }

  /** A camera engine that answers `fitBounds()` deterministically: the box's midpoint at zoom 6
   *  (or `maxZoom`, when that is lower), settled synchronously the way MapLibre settles a jump. With
   *  `deferAnimatedFits`, an animated fit stays in flight -- halfway there, and `isMoving()` -- until
   *  `finishFit()`; as in MapLibre, whose `jumpTo()` calls `stop()` first, a `setCenter`/`setZoom`
   *  settles it early, wherever it has got to. */
  class ScriptedCameraMap {
    static instances: ScriptedCameraMap[] = [];
    deferAnimatedFits = false;
    private inFlight?: {
      readonly eventData: Record<string, unknown>;
      readonly center: { lng: number; lat: number };
      readonly zoom: number;
    };
    readonly options: Record<string, unknown>;
    readonly fitCalls: FitCall[] = [];
    readonly setCenterCalls: unknown[] = [];
    readonly setZoomCalls: unknown[] = [];
    private readonly listeners = new Map<string, Set<Listener>>();
    private readonly canvas = document.createElement('canvas');
    center: { lng: number; lat: number };
    zoom: number;

    constructor(options: Record<string, unknown>) {
      this.options = options;
      const [lng, lat] = options['center'] as [number, number];
      this.center = { lng, lat };
      this.zoom = options['zoom'] as number;
      ScriptedCameraMap.instances.push(this);
    }

    on(type: string, listener: Listener): this {
      let set = this.listeners.get(type);
      if (!set) this.listeners.set(type, (set = new Set()));
      set.add(listener);
      return this;
    }

    once(type: string, listener: Listener): this {
      return this.on(type, listener);
    }

    /** Mirrors MapLibre: movement events carry the caller's `eventData` merged into the event. */
    fire(type: string, eventData: Record<string, unknown> = {}): void {
      for (const listener of this.listeners.get(type) ?? []) listener({ type, target: this, ...eventData });
    }

    getCanvas(): HTMLCanvasElement {
      return this.canvas;
    }

    getCenter(): { lng: number; lat: number } {
      return { ...this.center };
    }

    getZoom(): number {
      return this.zoom;
    }

    isMoving(): boolean {
      return this.inFlight !== undefined;
    }

    /** Settles an in-flight fit where it currently is, firing its `moveend` with its event data. */
    stop(): void {
      const inFlight = this.inFlight;
      this.inFlight = undefined;
      if (inFlight) this.fire('moveend', inFlight.eventData);
    }

    finishFit(): void {
      if (!this.inFlight) return;
      this.center = { ...this.inFlight.center };
      this.zoom = this.inFlight.zoom;
      this.stop();
    }

    setCenter(center: [number, number], eventData?: Record<string, unknown>): this {
      this.stop();
      this.setCenterCalls.push(center);
      this.center = { lng: center[0], lat: center[1] };
      this.fire('moveend', eventData);
      return this;
    }

    setZoom(zoom: number, eventData?: Record<string, unknown>): this {
      this.stop();
      this.setZoomCalls.push(zoom);
      this.zoom = zoom;
      this.fire('moveend', eventData);
      return this;
    }

    fitBounds(
      bounds: readonly [readonly [number, number], readonly [number, number]],
      options: Record<string, unknown> = {},
      eventData: Record<string, unknown> = {},
    ): this {
      this.fitCalls.push({ bounds, options });
      const [[west, south], [east, north]] = bounds;
      const center = { lng: (west + east) / 2, lat: (south + north) / 2 };
      const maxZoom = options['maxZoom'];
      const zoom = typeof maxZoom === 'number' ? Math.min(6, maxZoom) : 6;
      if (this.deferAnimatedFits && options['animate'] === true) {
        this.center = {
          lng: (this.center.lng + center.lng) / 2,
          lat: (this.center.lat + center.lat) / 2,
        };
        this.zoom = (this.zoom + zoom) / 2;
        this.inFlight = { eventData, center, zoom };
      } else {
        this.center = center;
        this.zoom = zoom;
        this.fire('moveend', eventData);
      }
      return this;
    }

    resize(): void {}
    remove(): void {}
  }

  const OriginalIntersectionObserver = window.IntersectionObserver;
  const originalGetContext = HTMLCanvasElement.prototype.getContext;
  const originalMatchMedia = window.matchMedia;

  function preferReducedMotion(reduce: boolean): void {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      writable: true,
      value: (query: string) => ({
        matches: reduce && query.includes('prefers-reduced-motion: reduce'),
        media: query,
        onchange: null,
        addListener() {},
        removeListener() {},
        addEventListener() {},
        removeEventListener() {},
        dispatchEvent: () => false,
      }),
    });
  }

  interface Harness {
    readonly el: LyraMap;
    /** Resolves the peer import, letting the element construct its engine. */
    readonly load: () => Promise<ScriptedCameraMap>;
  }

  /** Connects a map whose engine is constructed only once `load()` runs, so a test can act first. */
  async function connectScriptedMap(): Promise<Harness> {
    let resolveLibrary!: (module: unknown) => void;
    const library = new Promise((resolve) => {
      resolveLibrary = resolve;
    });
    const wrapper = (await fixture(html`<div style="inline-size: 32rem"></div>`)) as HTMLElement;
    const el = document.createElement('lr-map') as LyraMap;
    el.engine = 'maplibre';
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () => library;
    el.mapStyle = EMPTY_STYLE;
    wrapper.append(el);
    await el.updateComplete;
    return {
      el,
      load: async () => {
        resolveLibrary({ Map: ScriptedCameraMap });
        await waitUntil(() => el.map != null, 'scripted map never initialized', { timeout: 2000 });
        return el.map as unknown as ScriptedCameraMap;
      },
    };
  }

  async function liveScriptedMap(): Promise<{ el: LyraMap; engine: ScriptedCameraMap }> {
    const { el, load } = await connectScriptedMap();
    const engine = await load();
    await el.updateComplete;
    return { el, engine };
  }

  /** Collects every `lr-map-view-change` detail dispatched while `run` executes and settles. */
  async function viewChanges(
    el: LyraMap,
    run: () => unknown | Promise<unknown>,
  ): Promise<Record<string, unknown>[]> {
    const details: Record<string, unknown>[] = [];
    const listener = (event: Event) =>
      details.push((event as CustomEvent<Record<string, unknown>>).detail);
    el.addEventListener('lr-map-view-change', listener);
    try {
      await run();
      await el.updateComplete;
      await new Promise((resolve) => setTimeout(resolve, 0));
      await el.updateComplete;
    } finally {
      el.removeEventListener('lr-map-view-change', listener);
    }
    return details;
  }

  describe('fitBounds', () => {
    beforeEach(() => {
      ScriptedCameraMap.instances = [];
      Object.defineProperty(window, 'IntersectionObserver', { configurable: true, value: undefined });
      setCanvasGetContext(
        HTMLCanvasElement.prototype,
        function (this: HTMLCanvasElement, contextId: string, ...rest: unknown[]) {
          if (contextId === 'webgl2') return {};
          return originalGetContext.call(this, contextId as never, ...(rest as []));
        },
      );
    });

    afterEach(() => {
      fixtureCleanup();
      Object.defineProperty(window, 'IntersectionObserver', {
        configurable: true,
        value: OriginalIntersectionObserver,
      });
      HTMLCanvasElement.prototype.getContext = originalGetContext;
      Object.defineProperty(window, 'matchMedia', {
        configurable: true,
        writable: true,
        value: originalMatchMedia,
      });
    });

    it('queues a fit requested before the map exists and applies it, unanimated, on construction', async () => {
      preferReducedMotion(false);
      const { el, load } = await connectScriptedMap();
      expect(el.map, 'precondition: no engine yet').to.equal(undefined);

      expect(el.fitBounds([[2, 48], [3, 49]], { padding: 24, maxZoom: 12 })).to.equal(true);
      const changed = oneEvent(el, 'lr-map-view-change');
      const engine = await load();
      const event = (await changed) as CustomEvent<{
        center: readonly [number, number];
        zoom: number;
        source: string;
      }>;

      expect(engine.fitCalls.length, 'the queued fit runs exactly once').to.equal(1);
      const [call] = engine.fitCalls;
      expect(call!.bounds).to.deep.equal([[2, 48], [3, 49]]);
      expect(call!.options['padding']).to.deep.equal({ top: 24, right: 24, bottom: 24, left: 24 });
      expect(call!.options['maxZoom']).to.equal(12);
      expect(call!.options['animate'], 'the first camera is set, not flown to').to.equal(false);

      expect(event.detail.center).to.deep.equal([2.5, 48.5]);
      expect(event.detail.zoom).to.equal(6);
      expect(event.detail.source).to.equal('fit');
      expect(Object.isFrozen(event.detail), 'the detail is immutable').to.equal(true);
      expect(Object.isFrozen(event.detail.center), 'the center tuple is detached and frozen').to.equal(true);
      expect(event.bubbles && event.composed).to.equal(true);
      expect(event.cancelable, 'a settled camera is a notification, not a veto point').to.equal(false);

      expect(el.center).to.deep.equal([2.5, 48.5]);
      expect(el.zoom).to.equal(6);
      await el.updateComplete;
      expect(engine.setCenterCalls, 'the reflected center is not pushed back').to.deep.equal([]);
      expect(engine.setZoomCalls, 'the reflected zoom is not pushed back').to.deep.equal([]);
    });

    it('fits a live map, animating by default, and reflects the settled camera without resetting it', async () => {
      preferReducedMotion(false);
      const { el, engine } = await liveScriptedMap();

      const details = await viewChanges(el, () => {
        expect(el.fitBounds([[-10, -5], [10, 5]])).to.equal(true);
      });

      expect(engine.fitCalls.length).to.equal(1);
      expect(engine.fitCalls[0]!.bounds).to.deep.equal([[-10, -5], [10, 5]]);
      expect(engine.fitCalls[0]!.options['animate']).to.equal(true);
      expect(engine.fitCalls[0]!.options['padding']).to.deep.equal({
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
      });
      expect('maxZoom' in engine.fitCalls[0]!.options, 'no maxZoom unless one is asked for').to.equal(false);
      expect(details).to.deep.equal([{ center: [0, 0], zoom: 6, source: 'fit' }]);
      expect(el.center).to.deep.equal([0, 0]);
      expect(el.zoom).to.equal(6);
      expect(engine.setCenterCalls).to.deep.equal([]);
      expect(engine.setZoomCalls).to.deep.equal([]);

      // A later, different declarative camera still wins: fitting did not take center/zoom over.
      el.center = [5, 5];
      el.zoom = 3;
      await el.updateComplete;
      expect(engine.setCenterCalls).to.deep.equal([[5, 5]]);
      expect(engine.setZoomCalls).to.deep.equal([3]);
    });

    it('does not animate under prefers-reduced-motion, or when asked not to', async () => {
      preferReducedMotion(true);
      const { el, engine } = await liveScriptedMap();
      el.fitBounds([[0, 0], [1, 1]], { animate: true });
      expect(engine.fitCalls[0]!.options['animate'], 'reduced motion overrides animate').to.equal(false);

      preferReducedMotion(false);
      el.fitBounds([[0, 0], [1, 1]], { animate: false });
      expect(engine.fitCalls[1]!.options['animate']).to.equal(false);
      el.fitBounds([[0, 0], [1, 1]]);
      expect(engine.fitCalls[2]!.options['animate']).to.equal(true);
    });

    it('reads west greater than east as a box crossing the antimeridian, as MapLibre does', async () => {
      preferReducedMotion(false);
      const { el, engine } = await liveScriptedMap();
      const details = await viewChanges(el, () => {
        expect(el.fitBounds([[175, -10], [-165, 10]])).to.equal(true);
      });

      // Passed on unwrapped past 180, so every supported peer major fits the short way round.
      expect(engine.fitCalls[0]!.bounds).to.deep.equal([[175, -10], [195, 10]]);
      // The engine settles at longitude 185; the declarative center is the same place, wrapped.
      expect(details.map((detail) => detail['center'])).to.deep.equal([[-175, 0]]);
      expect(el.center).to.deep.equal([-175, 0]);
      await el.updateComplete;
      expect(engine.setCenterCalls, 'an equivalent wrapped center is not pushed back').to.deep.equal([]);
    });

    it('accepts the unwrapped antimeridian form, east past 180, as the same box', async () => {
      preferReducedMotion(false);
      const { el, engine } = await liveScriptedMap();
      // `LngLatBounds#adjustAntiMeridian()` produces this form; it frames the same place as
      // `[[175, -10], [-165, 10]]`, so it reaches the peer unchanged.
      const details = await viewChanges(el, () => {
        expect(el.fitBounds([[175, -10], [195, 10]])).to.equal(true);
        expect(el.fitBounds([[-180, -10], [180, 10]]), 'a whole-world box').to.equal(true);
        expect(el.fitBounds([[10, -10], [370, 10]]), 'one full turn east of west').to.equal(true);
      });
      expect(engine.fitCalls.map((call) => call.bounds)).to.deep.equal([
        [[175, -10], [195, 10]],
        [[-180, -10], [180, 10]],
        [[10, -10], [370, 10]],
      ]);
      expect(details.map((detail) => detail['center'])).to.deep.equal([[-175, 0], [0, 0], [-170, 0]]);
    });

    it('accepts a single point as a zero-size box, so one marker still fits', async () => {
      preferReducedMotion(false);
      const { el, engine } = await liveScriptedMap();
      expect(el.fitBounds([[2.35, 48.85], [2.35, 48.85]], { maxZoom: 14 })).to.equal(true);
      expect(engine.fitCalls[0]!.bounds).to.deep.equal([[2.35, 48.85], [2.35, 48.85]]);
      expect(engine.fitCalls[0]!.options['maxZoom']).to.equal(14);
    });

    it('rejects an unusable box without moving, queueing, or reporting anything', async () => {
      preferReducedMotion(false);
      const warnings: string[] = [];
      const originalWarn = console.warn;
      console.warn = (...args: unknown[]) => warnings.push(args.map(String).join(' '));
      const rejected: unknown[] = [
        undefined,
        null,
        'world',
        [],
        [[0, 0]],
        [[0, 0], [1, 1], [2, 2]],
        [[0, 0], null],
        ['south-west', [1, 1]],
        [[0], [1, 1]],
        [[Number.NaN, 0], [1, 1]],
        [[0, 0], [Number.POSITIVE_INFINITY, 1]],
        [[0, '0'], [1, 1]],
        [[0, 10], [1, 5]],
        [[0, -91], [1, 1]],
        [[0, 0], [1, 91]],
        [[-181, 0], [1, 1]],
        [[0, 0], [-181, 1]],
        [[0, 0], [361, 1]],
        [[-10, 0], [351, 1]],
      ];
      try {
        const { el, load } = await connectScriptedMap();
        for (const bounds of rejected) {
          expect(el.fitBounds(bounds as LyraMapBounds), JSON.stringify(bounds)).to.equal(false);
        }
        const details = await viewChanges(el, async () => {
          const engine = await load();
          expect(engine.fitCalls, 'a rejected box is never queued').to.deep.equal([]);
          for (const bounds of rejected) el.fitBounds(bounds as LyraMapBounds);
          expect(engine.fitCalls, 'a rejected box never reaches a live map').to.deep.equal([]);
        });
        expect(details).to.deep.equal([]);
        expect(warnings.every((warning) => warning.includes('fitBounds'))).to.equal(true);
      } finally {
        console.warn = originalWarn;
      }
    });

    it('normalizes padding and maxZoom through the finite-number guards', async () => {
      preferReducedMotion(false);
      const { el, engine } = await liveScriptedMap();
      const box: LyraMapBounds = [[0, 0], [1, 1]];

      el.fitBounds(box, {
        padding: { top: -5, right: Number.NaN, bottom: 12, left: Number.POSITIVE_INFINITY },
        maxZoom: 99,
      });
      el.fitBounds(box, { padding: { bottom: 8 }, maxZoom: -3 });
      el.fitBounds(box, { padding: Number.NaN, maxZoom: Number.NaN });
      el.fitBounds(box, { padding: 'wide' as unknown as number });

      const [first, second, third, fourth] = engine.fitCalls.map((call) => call.options);
      expect(first!['padding']).to.deep.equal({ top: 0, right: 0, bottom: 12, left: 0 });
      expect(first!['maxZoom'], 'clamped to the peer default ceiling').to.equal(22);
      expect(second!['padding']).to.deep.equal({ top: 0, right: 0, bottom: 8, left: 0 });
      expect(second!['maxZoom']).to.equal(0);
      expect(third!['padding']).to.deep.equal({ top: 0, right: 0, bottom: 0, left: 0 });
      expect('maxZoom' in third!, 'a non-finite maxZoom sets no ceiling').to.equal(false);
      expect(fourth!['padding']).to.deep.equal({ top: 0, right: 0, bottom: 0, left: 0 });
    });

    it('lets a center or zoom assigned after a queued fit supersede it, and a later fit win again', async () => {
      preferReducedMotion(false);
      const superseded = await connectScriptedMap();
      superseded.el.fitBounds([[2, 48], [3, 49]]);
      superseded.el.zoom = 9;
      const first = await superseded.load();
      await superseded.el.updateComplete;
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(first.fitCalls, 'the newer zoom assignment dropped the queued fit').to.deep.equal([]);
      expect(first.options['zoom']).to.equal(9);

      const refit = await connectScriptedMap();
      refit.el.center = [10, 10];
      refit.el.fitBounds([[2, 48], [3, 49]]);
      const second = await refit.load();
      await waitUntil(() => second.fitCalls.length === 1, 'the newer fit never ran');
      expect(second.fitCalls[0]!.bounds).to.deep.equal([[2, 48], [3, 49]]);
    });

    it('keeps a queued fit when center or zoom is re-assigned the value it already holds', async () => {
      preferReducedMotion(false);
      const { el, load } = await connectScriptedMap();
      el.fitBounds([[2, 48], [3, 49]]);
      // A framework re-render rebuilds an equal array and re-sets an equal number: no new intent.
      el.zoom = el.zoom;
      el.center = [el.center[0], el.center[1]];
      const engine = await load();
      await el.updateComplete;
      await new Promise((resolve) => setTimeout(resolve, 0));
      await el.updateComplete;
      expect(engine.fitCalls.map((call) => call.bounds), 'the queued fit survived').to.deep.equal([
        [[2, 48], [3, 49]],
      ]);
      expect(el.center).to.deep.equal([2.5, 48.5]);
    });

    it('keeps a queued fit when an unchanged malformed center attribute is normalized at construction', async () => {
      const { el, load } = await connectScriptedMap();
      el.setAttribute('center', 'null');
      await el.updateComplete;
      expect(el.fitBounds([[2, 48], [3, 49]])).to.equal(true);
      const engine = await load();
      await waitUntil(() => engine.fitCalls.length === 1, 'the fit was discarded for an unchanged malformed center');
      await el.updateComplete;
      expect(engine.fitCalls[0]!.bounds).to.deep.equal([[2, 48], [3, 49]]);
      expect(el.center).to.deep.equal([2.5, 48.5]);
    });

    it('applies only the most recent of several queued fits', async () => {
      preferReducedMotion(false);
      const { el, load } = await connectScriptedMap();
      el.fitBounds([[0, 0], [1, 1]]);
      el.fitBounds([[20, 20], [30, 30]], { padding: 4 });
      const engine = await load();
      await waitUntil(() => engine.fitCalls.length > 0, 'the queued fit never ran');
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(engine.fitCalls.map((call) => call.bounds)).to.deep.equal([[[20, 20], [30, 30]]]);
    });

    it('keeps a user gesture and a fit when a parent template re-renders its unchanged center', async () => {
      preferReducedMotion(false);
      const home = Object.freeze([6, 49] as const);
      const wrapper = (await fixture(html`<div style="inline-size: 32rem"></div>`)) as HTMLElement;
      const mount = document.createElement('div');
      const view = () => html`<lr-map engine="maplibre" .center=${home} .zoom=${4} .mapStyle=${EMPTY_STYLE}></lr-map>`;
      // Rendered detached so the peer import can be replaced before connectedCallback runs.
      render(view(), mount);
      const el = mount.querySelector('lr-map') as LyraMap;
      (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = () =>
        Promise.resolve({ Map: ScriptedCameraMap });
      wrapper.append(mount);
      await el.updateComplete;
      await waitUntil(() => el.map != null, 'scripted map never initialized', { timeout: 2000 });
      const engine = el.map as unknown as ScriptedCameraMap;
      await el.updateComplete;

      const gesture = await viewChanges(el, () => {
        engine.center = { lng: 12, lat: 34 };
        engine.zoom = 5;
        engine.fire('moveend', { originalEvent: new MouseEvent('mouseup') });
      });
      expect(gesture.map((detail) => detail['source'])).to.deep.equal(['user']);
      // The parent re-renders for an unrelated reason and re-commits the same `home` array.
      render(view(), mount);
      await el.updateComplete;
      expect(engine.setCenterCalls, 'the re-render does not snap back after a gesture').to.deep.equal([]);
      expect(el.center).to.deep.equal([12, 34]);

      expect(el.fitBounds([[20, 20], [30, 30]], { animate: false })).to.equal(true);
      await el.updateComplete;
      render(view(), mount);
      await el.updateComplete;
      expect(engine.setCenterCalls, 'the re-render does not snap back after a fit').to.deep.equal([]);
      expect(el.center).to.deep.equal([25, 25]);

      // A different value is still a real request.
      el.center = [1, 2];
      await el.updateComplete;
      expect(engine.setCenterCalls).to.deep.equal([[1, 2]]);
    });

    it('skips the marker and peer-chrome semantics pass for a camera-only update', async () => {
      preferReducedMotion(false);
      const { el, engine } = await liveScriptedMap();
      await viewChanges(el, () => undefined);
      const privateMap = el as unknown as { syncMapSemantics(): void };
      const sync = privateMap.syncMapSemantics.bind(el);
      let syncs = 0;
      privateMap.syncMapSemantics = () => {
        syncs += 1;
        sync();
      };
      await viewChanges(el, () => {
        engine.center = { lng: 12, lat: 34 };
        engine.fire('moveend', { originalEvent: new MouseEvent('mouseup') });
      });
      expect(syncs, 'a settled gesture').to.equal(0);
      el.label = 'Depots';
      await el.updateComplete;
      expect(syncs).to.equal(1);
    });

    it('reflects a settled user gesture into center/zoom and reports it; programmatic moves stay silent', async () => {
      preferReducedMotion(false);
      const { el, engine } = await liveScriptedMap();

      const gesture = await viewChanges(el, () => {
        engine.center = { lng: 12, lat: 34 };
        engine.zoom = 5;
        engine.fire('moveend', { originalEvent: new MouseEvent('mouseup') });
      });
      expect(gesture).to.deep.equal([{ center: [12, 34], zoom: 5, source: 'user' }]);
      expect(el.center).to.deep.equal([12, 34]);
      expect(el.zoom).to.equal(5);
      expect(engine.setCenterCalls, 'a gesture is not pushed back').to.deep.equal([]);
      expect(engine.setZoomCalls).to.deep.equal([]);

      // Assigning center/zoom reconciles without an event, like every other controlled property.
      const programmatic = await viewChanges(el, () => {
        el.zoom = 3;
        el.center = [1, 2];
      });
      expect(programmatic).to.deep.equal([]);
      expect(engine.setZoomCalls).to.deep.equal([3]);
      expect(engine.setCenterCalls).to.deep.equal([[1, 2]]);

      // A move the element did not ask for and no user made is not reported either.
      const untracked = await viewChanges(el, () => engine.fire('moveend'));
      expect(untracked).to.deep.equal([]);
      expect(el.center).to.deep.equal([1, 2]);
    });

    it('applies a fit queued while off-screen once the map scrolls into view', async () => {
      preferReducedMotion(false);
      const callbacks: IntersectionObserverCallback[] = [];
      let observedTarget: Element | undefined;
      class FakeIntersectionObserver {
        constructor(callback: IntersectionObserverCallback) {
          callbacks.push(callback);
        }
        observe(target: Element): void { observedTarget = target; }
        unobserve(): void {}
        disconnect(): void {}
        takeRecords(): IntersectionObserverEntry[] {
          return [];
        }
      }
      Object.defineProperty(window, 'IntersectionObserver', {
        configurable: true,
        value: FakeIntersectionObserver,
      });
      const { el, load } = await connectScriptedMap();
      const loaded = load();
      await waitUntil(
        () => el.shadowRoot!.querySelector('[part="container"]') != null,
        'container never rendered',
      );
      await el.updateComplete;
      expect(el.map, 'precondition: an off-screen map is not constructed').to.equal(undefined);
      expect(el.fitBounds([[2, 48], [3, 49]])).to.equal(true);

      // Construction now runs from `updated()`; the fit it applies must not write `center`/`zoom`
      // back inside that update cycle (strict console turns Lit's warning into a failure).
      const changed = oneEvent(el, 'lr-map-view-change');
      callbacks[0]!(
        [{ target: observedTarget, isIntersecting: true } as unknown as IntersectionObserverEntry],
        new OriginalIntersectionObserver(() => {}),
      );
      const engine = await loaded;
      const event = (await changed) as CustomEvent<{ center: readonly [number, number]; source: string }>;
      expect(engine.fitCalls.length).to.equal(1);
      expect(engine.fitCalls[0]!.options['animate']).to.equal(false);
      expect(event.detail.source).to.equal('fit');
      expect(el.center).to.deep.equal([2.5, 48.5]);
    });

    it('reports an animated fit when it settles, and never writes one a center assignment interrupts', async () => {
      preferReducedMotion(false);
      const { el, engine } = await liveScriptedMap();
      engine.deferAnimatedFits = true;

      const interrupted = await viewChanges(el, async () => {
        el.fitBounds([[20, 20], [30, 30]]);
        el.center = [-40, -20];
        await el.updateComplete;
      });
      expect(interrupted, 'the superseded fit is not reported').to.deep.equal([]);
      expect(el.center).to.deep.equal([-40, -20]);
      expect(engine.setCenterCalls).to.deep.equal([[-40, -20]]);
      expect(engine.getCenter()).to.deep.equal({ lng: -40, lat: -20 });

      const settled = await viewChanges(el, () => {
        el.fitBounds([[-2, -2], [2, 2]]);
        expect(el.center, 'nothing is written while the fit is in flight').to.deep.equal([-40, -20]);
        engine.finishFit();
      });
      expect(settled).to.deep.equal([{ center: [0, 0], zoom: 6, source: 'fit' }]);
      expect(el.center).to.deep.equal([0, 0]);
      expect(engine.setCenterCalls.length, 'the settled fit is not pushed back').to.equal(1);
    });

    it('keeps a declarative camera assigned inside the listener', async () => {
      preferReducedMotion(false);
      const { el, engine } = await liveScriptedMap();
      el.addEventListener(
        'lr-map-view-change',
        (event) => {
          const { center } = (event as CustomEvent<{ center: readonly [number, number] }>).detail;
          // A controlled host echoing the reported camera back must not move the map.
          el.center = [center[0], center[1]];
        },
        { once: true },
      );
      el.fitBounds([[-4, -2], [4, 2]]);
      await el.updateComplete;
      expect(el.center).to.deep.equal([0, 0]);
      expect(engine.setCenterCalls).to.deep.equal([]);
    });

    it('reports a box zoom, which the peer settles without a DOM event, as a user change', async () => {
      preferReducedMotion(false);
      const { el, engine } = await liveScriptedMap();

      // MapLibre fires `boxzoomend` (carrying the mouseup), then animates with
      // `fitScreenCoordinates()` and no event data: that `moveend` names no DOM event.
      const boxZoom = await viewChanges(el, () => {
        engine.fire('boxzoomend', { originalEvent: new MouseEvent('mouseup') });
        engine.center = { lng: 3, lat: 4 };
        engine.zoom = 7;
        engine.fire('moveend');
      });
      expect(boxZoom).to.deep.equal([{ center: [3, 4], zoom: 7, source: 'user' }]);
      expect(el.center).to.deep.equal([3, 4]);
      expect(el.zoom).to.equal(7);
      expect(engine.setCenterCalls, 'the box zoom is not pushed back').to.deep.equal([]);
      expect(engine.setZoomCalls).to.deep.equal([]);

      // Only the move that settles the box zoom is attributed to it.
      const later = await viewChanges(el, () => engine.fire('moveend'));
      expect(later).to.deep.equal([]);

      // A fit the box zoom interrupts reports itself, and the box zoom still settles as the user's.
      engine.deferAnimatedFits = true;
      const interleaved = await viewChanges(el, () => {
        el.fitBounds([[20, 20], [30, 30]]);
        engine.fire('boxzoomend', { originalEvent: new MouseEvent('mouseup') });
        engine.stop();
        engine.center = { lng: -3, lat: -4 };
        engine.zoom = 8;
        engine.fire('moveend');
      });
      expect(interleaved.map((detail) => detail['source'])).to.deep.equal(['fit', 'user']);
      expect(el.center).to.deep.equal([-3, -4]);
      expect(el.zoom).to.equal(8);
    });

    it('does not push back a reported camera that a host echoes after the update completes', async () => {
      preferReducedMotion(false);
      const { el, engine } = await liveScriptedMap();

      const gesture = await viewChanges(el, () => {
        engine.center = { lng: 12, lat: 34 };
        engine.zoom = 5;
        engine.fire('moveend', { originalEvent: new MouseEvent('mouseup') });
      });
      await el.updateComplete;
      // A framework state round-trip assigns the detail's detached copy on a later render.
      el.center = gesture[0]!['center'] as readonly [number, number];
      el.zoom = gesture[0]!['zoom'] as number;
      await el.updateComplete;

      const fitted = await viewChanges(el, () => el.fitBounds([[-10, -5], [10, 5]]));
      await el.updateComplete;
      el.center = [...(fitted[0]!['center'] as readonly [number, number])] as [number, number];
      await el.updateComplete;

      expect(engine.setCenterCalls, 'an echo of the camera already shown moves nothing').to.deep.equal([]);
      expect(engine.setZoomCalls).to.deep.equal([]);

      // A different value still moves the map.
      el.center = [1, 1];
      await el.updateComplete;
      expect(engine.setCenterCalls).to.deep.equal([[1, 1]]);
    });

    it('applies the whole declared camera when an assignment interrupts a movement in flight', async () => {
      preferReducedMotion(false);
      const { el, engine } = await liveScriptedMap();
      engine.deferAnimatedFits = true;

      const details = await viewChanges(el, async () => {
        el.fitBounds([[20, 20], [30, 30]]);
        expect(engine.isMoving(), 'precondition: the fit is animating').to.equal(true);
        expect(engine.getZoom(), 'precondition: the fit is partway').to.equal(4);
        el.center = [-40, -20];
        await el.updateComplete;
      });

      expect(details, 'the interrupted fit is not reported').to.deep.equal([]);
      expect(engine.getCenter()).to.deep.equal({ lng: -40, lat: -20 });
      expect(
        engine.getZoom(),
        'the zoom the host did not assign is not left where the interrupted fit stopped',
      ).to.equal(el.zoom);
      expect(el.zoom).to.equal(2);

      // With nothing in flight, a one-axis assignment still moves only that axis.
      el.center = [7, 7];
      await el.updateComplete;
      expect(engine.setZoomCalls.length, 'no zoom push when nothing was interrupted').to.equal(1);
    });
  });

  describe('fitBounds against the real maplibre-gl peer', () => {
    afterEach(() => fixtureCleanup());

    it('frames the box, reports the resulting camera, and leaves it alone on the next update', async function () {
      requireWebgl2.call(this);
      const el = (await fixture(
        html`<lr-map engine="maplibre" style="inline-size: 32rem; block-size: 20rem" .mapStyle=${EMPTY_STYLE}></lr-map>`,
      )) as LyraMap;
      await waitUntil(() => el.map != null, 'map never initialized', { timeout: 4000 });
      const map = el.map!;
      const setCenterCalls: unknown[] = [];
      const setCenter = map.setCenter.bind(map);
      map.setCenter = ((center: [number, number]) => {
        setCenterCalls.push(center);
        return setCenter(center);
      }) as typeof map.setCenter;

      const changed = oneEvent(el, 'lr-map-view-change');
      expect(el.fitBounds([[-10, -10], [10, 10]], { padding: 16, animate: false })).to.equal(true);
      const event = (await changed) as CustomEvent<{ center: readonly [number, number]; zoom: number }>;

      const center = map.getCenter();
      expect(event.detail.center[0]).to.be.closeTo(center.lng, 1e-9);
      expect(event.detail.center[1]).to.be.closeTo(center.lat, 1e-9);
      expect(event.detail.zoom).to.equal(map.getZoom());
      expect(el.center[0]).to.be.closeTo(0, 1e-6);
      expect(el.center[1]).to.be.closeTo(0, 1e-6);
      expect(el.zoom).to.equal(map.getZoom());
      expect(el.zoom, 'the fit zoomed in from the default camera').to.be.greaterThan(2);
      const bounds = (map as unknown as {
        getBounds(): { getWest(): number; getEast(): number; getSouth(): number; getNorth(): number };
      }).getBounds();
      expect(bounds.getWest()).to.be.at.most(-10);
      expect(bounds.getEast()).to.be.at.least(10);
      expect(bounds.getSouth()).to.be.at.most(-10);
      expect(bounds.getNorth()).to.be.at.least(10);

      await el.updateComplete;
      expect(setCenterCalls, 'the element does not reset the fitted camera').to.deep.equal([]);
      expect(map.getZoom()).to.equal(el.zoom);

      // A host echoing the reported camera on a later render (a detached copy) moves nothing.
      el.center = [event.detail.center[0], event.detail.center[1]];
      el.zoom = event.detail.zoom;
      await el.updateComplete;
      expect(setCenterCalls, 'a late echo is not pushed back').to.deep.equal([]);
    });

    it('lands an assignment that interrupts an animated fit on the whole declared camera', async function () {
      requireWebgl2.call(this);
      const el = (await fixture(
        html`<lr-map engine="maplibre" style="inline-size: 32rem; block-size: 20rem" .mapStyle=${EMPTY_STYLE}></lr-map>`,
      )) as LyraMap;
      await waitUntil(() => el.map != null, 'map never initialized', { timeout: 4000 });
      const map = el.map as unknown as LyraMapInstance & { isMoving(): boolean };
      const views: unknown[] = [];
      el.addEventListener('lr-map-view-change', (event) => views.push((event as CustomEvent).detail));

      expect(el.fitBounds([[20, 20], [30, 30]], { animate: true })).to.equal(true);
      await waitUntil(
        () => map.getZoom() !== el.zoom,
        'precondition: the animated fit never started moving',
        { timeout: 2000 },
      );
      expect(map.isMoving(), 'precondition: the fit is still in flight').to.equal(true);

      el.center = [-40, -20];
      await el.updateComplete;
      expect(map.isMoving()).to.equal(false);
      expect(map.getCenter().lng).to.be.closeTo(-40, 1e-6);
      expect(map.getCenter().lat).to.be.closeTo(-20, 1e-6);
      expect(map.getZoom(), 'the unassigned zoom is not left mid-flight').to.equal(el.zoom);
      // wait-reason: asserting the interrupted fit is never reported (no event to await)
      await aTimeout(50);
      expect(views, 'the interrupted fit is never reported').to.deep.equal([]);
    });

    it('reports a real shift-drag box zoom as a user camera change', async function () {
      requireWebgl2.call(this);
      const el = (await fixture(
        html`<lr-map engine="maplibre" style="inline-size: 32rem; block-size: 20rem" .mapStyle=${EMPTY_STYLE}></lr-map>`,
      )) as LyraMap;
      await waitUntil(() => el.map != null, 'map never initialized', { timeout: 4000 });
      const map = el.map!;
      const zoomBefore = map.getZoom();
      const views: { center: readonly [number, number]; zoom: number; source: string }[] = [];
      el.addEventListener('lr-map-view-change', (event) => views.push((event as CustomEvent).detail));
      const rect = map.getCanvas().getBoundingClientRect();
      const x = Math.round(rect.left + rect.width / 2);
      const y = Math.round(rect.top + rect.height / 2);

      try {
        await sendKeys({ down: 'Shift' });
        await sendMouse({ type: 'move', position: [x - 40, y - 30] });
        await sendMouse({ type: 'down' });
        await sendMouse({ type: 'move', position: [x, y] });
        await sendMouse({ type: 'move', position: [x + 40, y + 30] });
        await sendMouse({ type: 'up' });
      } finally {
        await sendKeys({ up: 'Shift' });
        await resetMouse();
      }

      await waitUntil(() => views.length > 0, 'the box zoom was never reported', { timeout: 3000 });
      const [view] = views;
      expect(view!.source).to.equal('user');
      expect(view!.zoom, 'the box zoom zoomed in').to.be.greaterThan(zoomBefore);
      expect(el.zoom).to.equal(map.getZoom());
      expect(el.center).to.deep.equal(view!.center);
    });

    it('reports a real drag as a user camera change and keeps it on the next update', async function () {
      requireWebgl2.call(this);
      const el = (await fixture(
        html`<lr-map engine="maplibre" style="inline-size: 32rem; block-size: 20rem" .zoom=${4} .mapStyle=${EMPTY_STYLE}></lr-map>`,
      )) as LyraMap;
      await waitUntil(() => el.map != null, 'map never initialized', { timeout: 4000 });
      await el.whenIdle();
      const map = el.map!;
      const setCenterCalls: unknown[] = [];
      const setCenter = map.setCenter.bind(map);
      map.setCenter = ((center: [number, number]) => {
        setCenterCalls.push(center);
        return setCenter(center);
      }) as typeof map.setCenter;
      const rect = map.getCanvas().getBoundingClientRect();
      const x = Math.round(rect.left + rect.width / 2);
      const y = Math.round(rect.top + rect.height / 2);

      const changed = oneEvent(el, 'lr-map-view-change');
      try {
        await sendMouse({ type: 'move', position: [x, y] });
        await sendMouse({ type: 'down' });
        await sendMouse({ type: 'move', position: [x - 60, y] });
        await sendMouse({ type: 'move', position: [x - 120, y] });
        await sendMouse({ type: 'up' });
        const event = (await changed) as CustomEvent<{
          center: readonly [number, number];
          zoom: number;
          source: string;
        }>;
        expect(event.detail.source).to.equal('user');
        expect(event.detail.center[0], 'dragging west brings the east into view').to.be.greaterThan(0);
        expect(el.center).to.deep.equal(event.detail.center);
        expect(el.zoom).to.equal(event.detail.zoom);
        await el.updateComplete;
        expect(setCenterCalls, 'the element does not undo the gesture').to.deep.equal([]);
      } finally {
        await resetMouse();
      }
    });
  });
});

it('ignores a legend click if capture replaces its category before activation', async () => {
  const el = await interactiveLegendMap();
  const requested: string[] = [];
  el.addEventListener('lr-map-legend-toggle-request', (event) => requested.push(event.detail.value));
  el.addEventListener('click', () => {
    el.legend = [{ color: '#0a0', label: 'Replacement', pattern: 'solid', value: 'replacement' }];
  }, { capture: true, once: true });
  legendToggles(el)[0]!.click();
  expect(requested).to.deep.equal([]);
  expect([...el.hiddenCategories]).to.deep.equal([]);
  await el.updateComplete;
  legendToggles(el)[0]!.click();
  expect(requested).to.deep.equal(['replacement']);
  expect([...el.hiddenCategories]).to.deep.equal(['replacement']);
});

it('resolves a whitespace-only label to the localized map name but keeps an explicit empty label', async () => {
  const el = document.createElement('lr-map') as HTMLElement & { label?: string };
  const read = () => (el as unknown as { effectiveMapLabel: string }).effectiveMapLabel;
  el.label = '   ';
  expect(read().trim()).to.not.equal('');
  el.label = '';
  expect(read()).to.equal('');
});

it('lets the theme scrollbar tokens reach the scrolling legend', async () => {
  const el = (await fixture(html`<lr-map engine="maplibre" style="--lr-theme-scrollbar-width: thin; --lr-theme-scrollbar-gutter: auto"></lr-map>`)) as LyraMap;
  el.legend = [{ color: '#00f', label: 'One' }];
  await el.updateComplete;
  const legend = el.shadowRoot!.querySelector<HTMLElement>('[part="legend"]')!;
  expect(readScrollbarWidth(legend, '[part="legend"]')).to.equal('thin');
  if (CSS.supports('scrollbar-gutter', 'auto')) expect(getComputedStyle(legend).scrollbarGutter).to.equal('auto');
});

