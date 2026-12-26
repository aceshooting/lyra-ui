import { fixture, fixtureCleanup, expect, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-map.js';
import { LyraMap as LyraMapElement } from '../../lr-map.js';
import { loadMaplibre } from './map-loader.js';
import { loadMapDataLayerRuntime } from './map-feature-loader.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { toRgba } from '../../../../test/color-contrast.js';
import '../../../translations/ar.js';
import '../../../translations/fr.js';
import { requireWebgl2 } from '../../../../test/webgl2.js';
import { adoptStyles } from '../../../internal/adopted-styles.js';
import { mapMarkerRuntimeStyles } from './map-marker-runtime.styles.js';
import { type LyraMap, setCanvasGetContext, LOCAL_STYLE, choropleth } from '../../../../test/map-fixtures.js';
import { connectedMapWithoutMaplibre } from '../../../../test/map-fixtures.js';

// The private paint seams below run synchronously, so the on-demand projection runtime loads first.
before(() => loadMapDataLayerRuntime());

// MapLibre owns WebGL contexts and workers outside the fixture's DOM subtree. Clearing fixtures
// after every test exercises the component's disconnect cleanup before the next map is mounted.
afterEach(() => fixtureCleanup());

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
  adoptStyles(el.shadowRoot!, mapMarkerRuntimeStyles.cssText);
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
  adoptStyles(el.shadowRoot!, mapMarkerRuntimeStyles.cssText);
  el.setAttribute('data-lr-surface', 'solid');
  el.legend = Array.from({ length: 101 }, (_, index) => ({
    color: '#ff0000',
    label: `Item ${index}`,
    pattern: 'solid' as const,
  }));
  await el.updateComplete;
  const popup = document.createElement('div');
  popup.className = 'maplibregl-popup-content';
  const legend = el.shadowRoot!.querySelector<HTMLElement>('[part="legend"]')!;
  const limit = el.shadowRoot!.querySelector<HTMLElement>('[part="legend-limit"]')!;
  const group = document.createElement('div');
  group.className = 'maplibregl-ctrl-group';
  const first = document.createElement('button');
  const second = document.createElement('button');
  group.append(first, second);
  el.shadowRoot!.append(popup, group);

  expect(getComputedStyle(popup).borderTopColor).to.equal('rgb(1, 2, 3)');
  expect(getComputedStyle(legend).borderTopColor).to.equal('rgb(1, 2, 3)');
  expect(getComputedStyle(limit).borderBlockStartColor).to.equal('rgb(1, 2, 3)');
  // The group edge and the divider between its borderless buttons are those buttons' only boundary.
  expect(toRgba(getComputedStyle(group).borderTopColor)).to.deep.equal([7, 8, 9, 255]);
  expect(toRgba(getComputedStyle(second).borderBlockStartColor)).to.deep.equal([7, 8, 9, 255]);
});

it('caps marker popup content to the map height and scrolls the overflow', async () => {
  const { el } = await connectedMapWithoutMaplibre();
  adoptStyles(el.shadowRoot!, mapMarkerRuntimeStyles.cssText);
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
    adoptStyles(el.shadowRoot!, mapMarkerRuntimeStyles.cssText);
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
  const privateMap = el['session'] as unknown as { map?: unknown; engine: { observeMapAllocation(map: unknown, container: HTMLElement): void; }; };

  try {
    privateMap.map = firstMap;
    privateMap.engine.observeMapAllocation(firstMap, container);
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
    privateMap.map = secondMap;
    privateMap.engine.observeMapAllocation(secondMap, container);
    callbacks[1]!([], {} as ResizeObserver);
    expect(secondResizes).to.equal(1);
    callbacks[0]!([], {} as ResizeObserver);
    expect(firstResizes, 'the replaced observer remains inert after reconnect').to.equal(1);
  } finally {
    privateMap.map = undefined;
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
  const privateMap = el['session'].chrome;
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
  const privateMap = el['session'].chrome as unknown as {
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
      const privateMap = el['session'] as unknown as { map?: typeof fakeMap; fill: { applyChoropleth(): void; }; };
      privateMap.map = fakeMap;
      el.choropleth = choropleth('owner-realm', [[0, '#000000']]);
      privateMap.fill.applyChoropleth();
      expect(ownerStyleReads).to.be.greaterThan(0);
      expect(addedLayer?.paint?.['fill-opacity']).to.equal(0.42);
      privateMap.map = undefined;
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
