import { twoFrames } from '../../../../test/frames.js';
import { fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-geojson-viewer.js';
import '../../../translations/ar/viewers.js';
import '../../../translations/ar/media.js';
import '../../../translations/ar/shared.js';
import { LyraGeoJsonViewer } from './geojson-viewer.class.js';
import { getDefaultDocumentRendererRegistry, loadDocumentRenderer } from '../document-viewer/registry.js';
import { nothing } from 'lit';
import type { LyraHighlight } from '../../../internal/document-anchors.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { viewerHostRole } from '../viewer-semantic-owner.js';
import {
  GEOJSON_URL,
  FEATURE_COLLECTION,
  OriginalIntersectionObserver,
  testObservers,
  TestIntersectionObserver,
  stubFetch,
} from '../../../../test/geojson-view-fixtures.js';

const EMPTY_MAP_STYLE = { version: 8, sources: {}, layers: [] };

describe('GeoJSON viewer identity', () => {
  it('registers only the canonical tag', () => {
    const canonical = document.createElement('lr-geojson-viewer');
    expect(canonical instanceof LyraGeoJsonViewer).to.equal(true);
    expect(customElements.get('lr-geojson-viewer') === LyraGeoJsonViewer).to.equal(true);
    expect(customElements.get('lr-geojson-view') === undefined).to.equal(true);
  });
});

class DeferredStyleMap {
  readonly canvas: HTMLCanvasElement;
  readonly listeners = new Map<string, Array<(event?: unknown) => void>>();
  readonly sources = new Map<string, { setData: (_data: unknown) => void }>();
  readonly layers = new Set<string>();
  readonly setCenterCalls: unknown[] = [];
  center: { lng: number; lat: number };
  zoom: number;

  constructor(options: {
    container: HTMLElement;
    locale?: Record<string, string>;
    center?: readonly [number, number];
    zoom?: number;
  }) {
    const [lng, lat] = options.center ?? [0, 0];
    this.center = { lng, lat };
    this.zoom = options.zoom ?? 0;
    this.canvas = options.container.ownerDocument.createElement('canvas');
    this.canvas.setAttribute('role', 'region');
    this.canvas.setAttribute(
      'aria-label',
      options.locale?.['Map.Title'] ?? 'Map'
    );
    options.container.append(this.canvas);
  }

  on(type: string, listener: (event?: unknown) => void): this {
    const listeners = this.listeners.get(type) ?? [];
    listeners.push(listener);
    this.listeners.set(type, listeners);
    return this;
  }

  once(type: string, listener: (event?: unknown) => void): this {
    const onceListener = (event?: unknown): void => {
      const listeners = this.listeners.get(type);
      if (listeners)
        this.listeners.set(
          type,
          listeners.filter((candidate) => candidate !== onceListener)
        );
      listener(event);
    };
    return this.on(type, onceListener);
  }

  getCanvas(): HTMLCanvasElement {
    return this.canvas;
  }

  getLayer(id: string): object | undefined {
    return this.layers.has(id) ? {} : undefined;
  }

  getSource(id: string): { setData: (_data: unknown) => void } | undefined {
    return this.sources.get(id);
  }

  addSource(id: string): void {
    this.sources.set(id, { setData: () => {} });
  }

  addLayer(layer: { id: string }): void {
    this.layers.add(layer.id);
  }

  removeLayer(id: string): void {
    this.layers.delete(id);
  }

  removeSource(id: string): void {
    this.sources.delete(id);
  }

  setStyle(): void {
    this.emit('style.load');
  }

  setPaintProperty(): void {}
  setCenter(center: unknown): void {
    this.setCenterCalls.push(center);
  }
  setZoom(): void {}
  getCenter(): { lng: number; lat: number } {
    return { ...this.center };
  }
  getZoom(): number {
    return this.zoom;
  }

  emit(type: string, event?: unknown): void {
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }

  remove(): void {
    this.canvas.remove();
  }
}

beforeEach(() => {
  (
    window as unknown as { IntersectionObserver: typeof IntersectionObserver }
  ).IntersectionObserver =
    TestIntersectionObserver as unknown as typeof IntersectionObserver;
});

afterEach(() => {
  (
    window as unknown as { IntersectionObserver: typeof IntersectionObserver }
  ).IntersectionObserver = OriginalIntersectionObserver;
});

async function useDeterministicMapStyle(el: LyraGeoJsonViewer): Promise<void> {
  const map = el.shadowRoot!.querySelector('lr-map') as
    | (HTMLElement & {
        mapStyle: unknown;
        loadLibrary: () => Promise<{ Map: typeof DeferredStyleMap }>;
        updateComplete: Promise<unknown>;
        map?: DeferredStyleMap;
      })
    | null;
  if (!map) return;
  const owner = map.ownerDocument;
  const Canvas = owner.defaultView!.HTMLCanvasElement;
  const originalGetContext = Canvas.prototype.getContext;
  Canvas.prototype.getContext = function (
    this: HTMLCanvasElement,
    contextId: string,
    ...args: unknown[]
  ) {
    if (contextId === 'webgl2') return {} as WebGL2RenderingContext;
    return (
      originalGetContext as (...values: unknown[]) => RenderingContext | null
    ).call(this, contextId, ...args);
  } as typeof Canvas.prototype.getContext;
  try {
    // Reconnect only after installing the instance loader. This exercises lr-map's real
    // owner-realm WebGL probe and generation guards without mutating private lifecycle state.
    map.remove();
    // The disconnect releases the map a microtask later; re-inserting sooner would be a move.
    await Promise.resolve();
    map.loadLibrary = () => Promise.resolve({ Map: DeferredStyleMap });
    map.mapStyle = EMPTY_MAP_STYLE;
    el.shadowRoot!.append(map);
    testObservers.get(map)?.reveal(map);
    await map.updateComplete;
    await waitUntil(
      () => map.map != null,
      'map never initialized with the deterministic test style',
      { timeout: 2000 }
    );
    map.map!.emit('load');
  } finally {
    Canvas.prototype.getContext = originalGetContext;
  }
}

async function constructMapBeforeStyleLoad(el: LyraGeoJsonViewer): Promise<{
  map: HTMLElement & { map?: DeferredStyleMap };
  instance: DeferredStyleMap;
}> {
  const map = el.shadowRoot!.querySelector('lr-map') as unknown as HTMLElement & {
    mapStyle: unknown;
    loadLibrary: () => Promise<{ Map: typeof DeferredStyleMap }>;
    map?: DeferredStyleMap;
    updateComplete: Promise<unknown>;
  };
  const owner = map.ownerDocument;
  const Canvas = owner.defaultView!.HTMLCanvasElement;
  const originalGetContext = Canvas.prototype.getContext;
  Canvas.prototype.getContext = function (
    this: HTMLCanvasElement,
    contextId: string,
    ...args: unknown[]
  ) {
    if (contextId === 'webgl2') return {} as WebGL2RenderingContext;
    return (
      originalGetContext as (...values: unknown[]) => RenderingContext | null
    ).call(this, contextId, ...args);
  } as typeof Canvas.prototype.getContext;
  try {
    map.remove();
    // The disconnect releases the map a microtask later; re-inserting sooner would be a move.
    await Promise.resolve();
    map.loadLibrary = () => Promise.resolve({ Map: DeferredStyleMap });
    map.mapStyle = EMPTY_MAP_STYLE;
    el.shadowRoot!.append(map);
    testObservers.get(map)?.reveal(map);
    await map.updateComplete;
    await waitUntil(
      () => map.map != null,
      'map never initialized before style load',
      { timeout: 2000 }
    );
    return { map, instance: map.map! };
  } finally {
    Canvas.prototype.getContext = originalGetContext;
  }
}

describe('fetching and parsing', () => {
  it('reports a current fetch AbortError and relocalizes the error without retrying', async () => {
    const el = await fixture<LyraGeoJsonViewer>(html`<lr-geojson-viewer></lr-geojson-viewer>`);
    const original = window.fetch;
    const failure = new DOMException('Transport canceled the request.', 'AbortError');
    let fetchCount = 0;
    window.fetch = async (_input, init) => {
      fetchCount++;
      expect(init?.signal?.aborted).to.equal(false);
      throw failure;
    };
    try {
      const errors: unknown[] = [];
      el.addEventListener('lr-render-error', (event) => errors.push(event.detail.error));
      el.src = 'https://example.test/document';
      const errorPart = () => el.shadowRoot!.querySelector('[part="error"]');
      await waitUntil(() => errorPart() !== null);
      expect(errors).to.deep.equal([failure]);
      expect(el.shadowRoot!.querySelectorAll('[aria-busy="true"]').length).to.equal(0);

      el.strings = { geojsonViewInvalid: 'Preview could not be opened.' };
      await el.updateComplete;
      expect(errorPart()?.textContent).to.equal('Preview could not be opened.');
      expect(errors).to.have.length(1);
      expect(fetchCount).to.equal(1);
    } finally {
      window.fetch = original;
    }
  });

  it('keeps the nested loading skeleton decorative while the shared sink owns announcements', async () => {
    const el = await fixture<LyraGeoJsonViewer>(
      html`<lr-geojson-viewer></lr-geojson-viewer>`
    );
    expect(
      el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-busy')
    ).to.equal('false');
    (el as unknown as { loadState: unknown }).loadState = { kind: 'loading' };
    el.requestUpdate();
    await el.updateComplete;
    const spinner = el.shadowRoot!.querySelector('[part="spinner"]')!;
    expect(spinner.getAttribute('role')).to.equal(null);
    expect(spinner.querySelector('.sr-only')?.textContent).to.equal(
      'Loading document…'
    );
    expect(
      el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-busy')
    ).to.equal('true');
    expect(spinner.querySelectorAll('lr-skeleton').length).to.equal(1);
    const skeleton = spinner.querySelector('lr-skeleton') as HTMLElement & {
      updateComplete: Promise<unknown>;
    };
    await skeleton.updateComplete;
    expect(
      el.shadowRoot!.querySelectorAll(
        '[role="status"], [role="alert"], [aria-live]'
      ).length
    ).to.equal(0);
  });

  it('fetches, parses, and computes a feature count for a FeatureCollection', async () => {
    stubFetch(FEATURE_COLLECTION);
    const el = (await fixture(
      html`<lr-geojson-viewer src=${GEOJSON_URL}></lr-geojson-viewer>`
    )) as LyraGeoJsonViewer;
    // `loadMaplibre()`'s real dynamic import of maplibre-gl takes well over a single
    // macrotask tick to settle in this test environment (measured ~300ms) -- poll for
    // the loaded-state marker rather than assuming one `setTimeout(0)` is enough, same
    // idiom `map.test.ts` already uses for this exact dependency.
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="status"]') != null,
      'geojson-view never reached the loaded state',
      { timeout: 2000 }
    );
    await useDeterministicMapStyle(el);
    const status = el.shadowRoot!.querySelector('[part="status"]');
    expect(status != null).to.equal(true);
    expect(status!.textContent).to.include('2');
    const politeMessages = Array.from(
      document.querySelector(`[${ANNOUNCEMENT_SINK_ATTRIBUTE}="polite"]`)
        ?.children ?? [],
      (message) => message.textContent
    );
    expect(politeMessages).to.include(status!.textContent);
    expect(
      el.shadowRoot!.querySelectorAll(
        '[role="status"], [role="alert"], [aria-live]'
      ).length
    ).to.equal(0);
  });

  it('formats the feature count with the effective locale', async () => {
    // Three features: the shipped Arabic catalog's dual (`two`) form spells the count out as a
    // word, while its `few` form interpolates the locale-formatted number this test pins.
    stubFetch({
      ...FEATURE_COLLECTION,
      features: [
        ...FEATURE_COLLECTION.features,
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [-122.6, 37.9] },
          properties: {},
        },
      ],
    });
    const el = (await fixture(
      html`<lr-geojson-viewer lang="ar" src=${GEOJSON_URL}></lr-geojson-viewer>`
    )) as LyraGeoJsonViewer;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="status"]') != null,
      'geojson-view never loaded',
      { timeout: 2000 }
    );
    expect(
      el.shadowRoot!.querySelector('[part="status"]')!.textContent
    ).to.include(`${new Intl.NumberFormat('ar').format(3)} معالم`);
  });

  it('fires lr-render-error and shows an error state for a non-GeoJSON shape', async () => {
    stubFetch({ not: 'geojson' });
    const el = (await fixture(
      html`<lr-geojson-viewer src=${GEOJSON_URL}></lr-geojson-viewer>`
    )) as LyraGeoJsonViewer;
    const eventPromise = oneEvent(el, 'lr-render-error');
    await eventPromise;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="error"]') !== null).to.be.true;
    const assertive = document.querySelector(
      `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`
    );
    expect(assertive?.lastElementChild?.textContent).to.equal(
      'This file is not valid GeoJSON.'
    );
  });

  it('resolves the invalid-GeoJSON error message through a .strings override for geojsonViewInvalid', async () => {
    // The error path localizes before maplibre-gl is ever touched, so this
    // exercises the .strings resolution without the optional peer.
    stubFetch({ not: 'geojson' });
    const el = (await fixture(
      html`<lr-geojson-viewer
        src=${GEOJSON_URL}
        .strings=${{ geojsonViewInvalid: 'Fichier GeoJSON invalide.' }}
      ></lr-geojson-viewer>`
    )) as LyraGeoJsonViewer;
    const eventPromise = oneEvent(el, 'lr-render-error');
    await eventPromise;
    await el.updateComplete;
    expect(
      el.shadowRoot!.querySelector('[part="error"]')!.textContent
    ).to.equal('Fichier GeoJSON invalide.');
  });
});

describe('missing maplibre-gl peer', () => {
  it('falls back to lr-json-viewer and reports only a recoverable diagnostic when loadMaplibre resolves null', async () => {
    stubFetch(FEATURE_COLLECTION);
    const el = (await fixture(
      html`<lr-geojson-viewer></lr-geojson-viewer>`
    )) as LyraGeoJsonViewer;
    (
      el as unknown as { forceMissingMaplibreForTesting: boolean }
    ).forceMissingMaplibreForTesting = true;
    let count = 0;
    el.addEventListener('lr-render-error', () => {
      count++;
    });
    const diagnostic = oneEvent(el, 'lr-viewer-diagnostic');
    el.src = GEOJSON_URL;
    await diagnostic;
    await waitUntil(
      () => el.shadowRoot!.querySelector('lr-json-viewer') !== null
    );
    const warning = (await diagnostic).detail.diagnostic;
    expect(warning.code).to.equal('geojson-map-unavailable');
    expect(warning.severity).to.equal('warning');
    expect(warning.fatal).to.equal(false);
    expect(warning.source).to.equal('maplibre-gl');
    expect(count).to.equal(0);
    expect(el.shadowRoot!.querySelector('lr-json-viewer')).to.exist;
    expect(el.shadowRoot!.querySelector('[part="missing-library"]')).to.exist;
  });

  it('ends map fallback notifications when the diagnostic listener removes the viewer', async () => {
    stubFetch(FEATURE_COLLECTION);
    const el = await fixture<LyraGeoJsonViewer>(html`<lr-geojson-viewer></lr-geojson-viewer>`);
    (el as unknown as { forceMissingMaplibreForTesting: boolean }).forceMissingMaplibreForTesting = true;
    let errors = 0;
    el.addEventListener('lr-render-error', () => { errors++; });
    el.addEventListener('lr-viewer-diagnostic', () => el.remove(), { once: true });
    const diagnostic = oneEvent(el, 'lr-viewer-diagnostic');
    el.src = GEOJSON_URL;
    await diagnostic;
    expect(el.isConnected).to.equal(false);
    expect(errors).to.equal(0);
  });

  it('suppresses undeclared composed events from the fallback JSON viewer', async () => {
    stubFetch(FEATURE_COLLECTION);
    const el = (await fixture(
      html`<lr-geojson-viewer></lr-geojson-viewer>`
    )) as LyraGeoJsonViewer;
    (
      el as unknown as { forceMissingMaplibreForTesting: boolean }
    ).forceMissingMaplibreForTesting = true;
    el.src = GEOJSON_URL;
    await waitUntil(
      () => el.shadowRoot!.querySelector('lr-json-viewer') !== null
    );
    const child = el.shadowRoot!.querySelector('lr-json-viewer')!;
    const leaked: string[] = [];
    el.addEventListener('lr-copy', () => leaked.push('lr-copy'));
    el.addEventListener('lr-search-change', () =>
      leaked.push('lr-search-change')
    );
    el.addEventListener('lr-error', () => leaked.push('lr-error'));
    el.addEventListener('lr-copy-error', () => leaked.push('lr-copy-error'));
    child.dispatchEvent(
      new CustomEvent('lr-copy', { bubbles: true, composed: true })
    );
    child.dispatchEvent(
      new CustomEvent('lr-search-change', { bubbles: true, composed: true })
    );
    // The fallback lr-json-viewer's own clipboard-failure events (lr-error/lr-copy-error) are
    // undocumented on lr-geojson-viewer and must be contained the same way lr-copy/lr-search-change
    // are, even though the copy button is currently unreachable (copyable defaults to false).
    child.dispatchEvent(
      new CustomEvent('lr-error', { bubbles: true, composed: true })
    );
    child.dispatchEvent(
      new CustomEvent('lr-copy-error', { bubbles: true, composed: true })
    );
    expect(leaked).to.deep.equal([]);
  });

  it('searches nested GeoJSON metadata exposed by the fallback', async () => {
    stubFetch({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [10, 20] },
      properties: { owner: { displayName: 'Ada Lovelace' } },
    });
    const el = await fixture<LyraGeoJsonViewer>(
      html`<lr-geojson-viewer></lr-geojson-viewer>`
    );
    (
      el as unknown as { forceMissingMaplibreForTesting: boolean }
    ).forceMissingMaplibreForTesting = true;
    el.src = GEOJSON_URL;
    await waitUntil(
      () => el.shadowRoot!.querySelector('lr-json-viewer') !== null
    );

    expect(await el.search('Ada Lovelace')).to.equal(1);
    expect(
      el.shadowRoot!.querySelector('[part="metadata"]')?.textContent
    ).to.contain('Ada Lovelace');
  });

  it('cycles forward and backward through repeated matches with searchNext/searchPrevious, then resets via clearSearch', async () => {
    stubFetch({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [10, 20] },
      properties: { owner: 'Ada Lovelace', reviewer: 'Ada Lovelace' },
    });
    const el = await fixture<LyraGeoJsonViewer>(
      html`<lr-geojson-viewer></lr-geojson-viewer>`
    );
    (
      el as unknown as { forceMissingMaplibreForTesting: boolean }
    ).forceMissingMaplibreForTesting = true;
    el.src = GEOJSON_URL;
    await waitUntil(
      () => el.shadowRoot!.querySelector('lr-json-viewer') !== null
    );

    expect(await el.search('Ada Lovelace')).to.equal(2);

    const nextChange = oneEvent(el, 'lr-search-change');
    const movedNext = await el.searchNext();
    const nextEvent = (await nextChange) as CustomEvent<{
      activeIndex: number;
    }>;
    expect(movedNext).to.equal(true);
    expect(nextEvent.detail.activeIndex).to.equal(1);

    const previousChange = oneEvent(el, 'lr-search-change');
    const movedPrevious = await el.searchPrevious();
    const previousEvent = (await previousChange) as CustomEvent<{
      activeIndex: number;
    }>;
    expect(movedPrevious).to.equal(true);
    expect(previousEvent.detail.activeIndex).to.equal(0);

    const clearChange = oneEvent(el, 'lr-search-change');
    el.clearSearch();
    const clearEvent = (await clearChange) as CustomEvent<{
      query: string;
      matchCount: number;
    }>;
    expect(clearEvent.detail.query).to.equal('');
    expect(clearEvent.detail.matchCount).to.equal(0);
  });
});

describe('document renderer contract', () => {
  it('reports found:false for generated GeoJSON output because its metadata and map surfaces have no ids', async () => {
    stubFetch({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [10, 20] },
      properties: { feature: 'target' },
    });
    const el = await fixture<LyraGeoJsonViewer>(
      html`<lr-geojson-viewer></lr-geojson-viewer>`,
    );
    (
      el as unknown as { forceMissingMaplibreForTesting: boolean }
    ).forceMissingMaplibreForTesting = true;
    el.src = GEOJSON_URL;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="metadata"]') !== null,
    );
    const timing = el as unknown as {
      anchorTimeoutMs: number;
      anchorRetryIntervalMs: number;
    };
    timing.anchorTimeoutMs = 20;
    timing.anchorRetryIntervalMs = 2;
    expect(
      el.shadowRoot!.querySelector('[part="metadata"]')!.hasAttribute('id'),
    ).to.equal(false);
    const resultEvent = oneEvent(el, 'lr-anchor-result');
    expect(
      await el.scrollToAnchor({ kind: 'fragment', id: 'feature' }),
    ).to.equal(false);
    expect((await resultEvent).detail).to.deep.equal({ found: false });
  });

  it('forwards anchor/highlights and advertises the implemented text capabilities', async () => {
    const definition = getDefaultDocumentRendererRegistry().get(
      'application/geo+json'
    )!;
    const loaded = await loadDocumentRenderer(definition);
    const highlights: LyraHighlight[] = [
      {
        id: 'feature',
        anchor: { kind: 'text-quote', quote: 'feature' },
      },
    ];
    const anchor = { kind: 'fragment' as const, id: 'feature' };
    const host = await fixture<HTMLElement>(html`<div>${'render' in loaded ? loaded.render!({
      name: 'zones.geojson',
      mimeType: 'application/geo+json',
      src: GEOJSON_URL,
      anchor,
      highlights,
    }) : nothing}</div>`);
    const rendered = host.querySelector('lr-geojson-viewer') as LyraGeoJsonViewer;
    expect(rendered.anchor).to.deep.equal(anchor);
    expect(rendered.anchor).not.to.equal(anchor);
    expect(Object.isFrozen(rendered.anchor)).to.be.true;
    expect(rendered.highlights).to.deep.equal(highlights);
    expect(definition.capabilities).to.deep.equal({
      anchors: ['text-quote', 'fragment'],
      search: true,
      textSelect: true,
    });
  });
});

describe('child map event ownership', () => {
  it('suppresses undeclared composed map events', async () => {
    stubFetch(FEATURE_COLLECTION);
    const el = (await fixture(
      html`<lr-geojson-viewer src=${GEOJSON_URL}></lr-geojson-viewer>`
    )) as LyraGeoJsonViewer;
    await waitUntil(
      () => el.shadowRoot!.querySelector('lr-map') !== null,
      'map branch never rendered',
      { timeout: 2000 }
    );
    const child = el.shadowRoot!.querySelector('lr-map')!;
    const leaked: string[] = [];
    // Every event lr-map documents; none is part of this viewer's own contract.
    const mapEvents = [
      'lr-map-anchor-close',
      'lr-map-anchor-close-request',
      'lr-map-anchor-disconnect',
      'lr-map-attribution-toggle',
      'lr-map-camera-interrupt',
      'lr-map-click',
      'lr-map-contextmenu',
      'lr-map-coordinate-copy',
      'lr-map-draw-cancel',
      'lr-map-draw-change',
      'lr-map-draw-complete',
      'lr-map-draw-start',
      'lr-map-draw-vertex-end',
      'lr-map-export-error',
      'lr-map-feature-enter',
      'lr-map-feature-leave',
      'lr-map-geolocate',
      'lr-map-geolocate-error',
      'lr-map-geolocate-out-of-bounds',
      'lr-map-idle',
      'lr-map-layer-change',
      'lr-map-legend-panel-toggle-request',
      'lr-map-legend-toggle-request',
      'lr-map-load',
      'lr-map-marker-activate',
      'lr-map-move',
      'lr-map-pick',
      'lr-map-pick-cancel',
      'lr-map-pick-cancel-request',
      'lr-map-playback-ended',
      'lr-map-playback-progress',
      'lr-map-pointer-leave',
      'lr-map-pointer-move',
      'lr-map-projection-change',
      'lr-map-projection-change-request',
      'lr-map-scene-activate',
      'lr-map-scene-state',
      'lr-map-style-load',
      'lr-map-terrain-change',
      'lr-map-terrain-change-request',
      'lr-map-view-change',
    ];
    for (const type of mapEvents) el.addEventListener(type, () => leaked.push(type));
    for (const type of mapEvents) {
      child.dispatchEvent(new CustomEvent(type, { bubbles: true, composed: true }));
    }
    expect(leaked).to.deep.equal([]);
  });
});

describe('child map camera', () => {
  it('keeps a user gesture when the viewer re-renders', async () => {
    stubFetch(FEATURE_COLLECTION);
    const el = await fixture<LyraGeoJsonViewer>(
      html`<lr-geojson-viewer src=${GEOJSON_URL}></lr-geojson-viewer>`
    );
    await waitUntil(() => el.shadowRoot!.querySelector('lr-map') !== null);
    await useDeterministicMapStyle(el);
    const map = el.shadowRoot!.querySelector('lr-map') as unknown as HTMLElement & {
      map?: DeferredStyleMap;
      center: readonly [number, number];
      updateComplete: Promise<unknown>;
    };
    await map.updateComplete;
    const engine = map.map!;
    engine.center = { lng: 40, lat: 10 };
    engine.zoom = 7;
    engine.emit('moveend', { originalEvent: new MouseEvent('mouseup') });
    await map.updateComplete;
    expect(map.center).to.deep.equal([40, 10]);
    engine.setCenterCalls.length = 0;

    // Searching the metadata re-renders the viewer, which re-commits the map's bindings.
    expect(await el.search('Point')).to.be.greaterThan(0);
    await el.updateComplete;
    await map.updateComplete;
    expect(engine.setCenterCalls, 'the map keeps where the user moved it').to.deep.equal([]);
  });
});

describe('aria-label forwarding', () => {
  it('makes a host named by aria-label the region instead of copying the name to [part="base"]', async () => {
    const el = (await fixture(
      html`<lr-geojson-viewer aria-label="Zones"></lr-geojson-viewer>`
    )) as LyraGeoJsonViewer;
    const base = el.shadowRoot!.querySelector('[part="base"]')!;
    expect([base.getAttribute('role'), base.getAttribute('aria-label')]).to.deep.equal([null, null]);
    expect(viewerHostRole(el)).to.equal('region');
  });

  it('names the region with the localized default when name is whitespace only', async () => {
    const el = (await fixture(
      html`<lr-geojson-viewer name="   "></lr-geojson-viewer>`
    )) as LyraGeoJsonViewer;
    const label = el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label');
    expect(label?.trim()).to.not.equal('');
  });

  it('lets a host aria-label override the name property', async () => {
    const el = (await fixture(
      html`<lr-geojson-viewer
        name="Named zones"
        aria-label="Zones"
      ></lr-geojson-viewer>`
    )) as LyraGeoJsonViewer;
    const base = el.shadowRoot!.querySelector('[part="base"]')!;
    expect(base.getAttribute('aria-label')).to.equal(null);
    expect(base.getAttribute('role')).to.equal(null);
    expect(viewerHostRole(el)).to.equal('region');
  });

  it('forwards the host aria-label to the nested map role owner', async () => {
    stubFetch(FEATURE_COLLECTION);
    const el = (await fixture(
      html`<lr-geojson-viewer
        name="Named zones"
        aria-label="Host zones"
        src=${GEOJSON_URL}
      ></lr-geojson-viewer>`
    )) as LyraGeoJsonViewer;
    await waitUntil(
      () => el.shadowRoot!.querySelector('lr-map') !== null,
      'map branch never rendered',
      { timeout: 2000 }
    );
    expect(
      el.shadowRoot!.querySelector('lr-map')!.getAttribute('label')
    ).to.equal('Host zones');
  });

  it('preserves an explicit empty host aria-label on the base region instead of falling back to name', async () => {
    const el = (await fixture(
      html`<lr-geojson-viewer name="Named zones" aria-label=""></lr-geojson-viewer>`
    )) as LyraGeoJsonViewer;
    const base = el.shadowRoot!.querySelector('[part="base"]')!;
    expect(base.hasAttribute('aria-label')).to.be.true;
    expect(base.getAttribute('aria-label')).to.equal('');
  });

  it('preserves an explicit empty host aria-label on the nested map label prop instead of falling back to name', async () => {
    stubFetch(FEATURE_COLLECTION);
    const el = (await fixture(
      html`<lr-geojson-viewer
        name="Named zones"
        aria-label=""
        src=${GEOJSON_URL}
      ></lr-geojson-viewer>`
    )) as LyraGeoJsonViewer;
    await waitUntil(
      () => el.shadowRoot!.querySelector('lr-map') !== null,
      'map branch never rendered',
      { timeout: 2000 }
    );
    const map = el.shadowRoot!.querySelector('lr-map')!;
    expect(map.hasAttribute('label')).to.be.true;
    expect(map.getAttribute('label')).to.equal('');
  });

  it('keeps the outer region until the lazy map is ready, then makes its canvas the sole named region', async () => {
    stubFetch(FEATURE_COLLECTION);
    const el = (await fixture(
      html`<lr-geojson-viewer
        name="Named zones"
        aria-label="Host zones"
        src=${GEOJSON_URL}
      ></lr-geojson-viewer>`
    )) as LyraGeoJsonViewer;
    await waitUntil(
      () => el.shadowRoot!.querySelector('lr-map') !== null,
      'map branch never rendered',
      { timeout: 2000 }
    );

    const base = el.shadowRoot!.querySelector('[part="base"]')!;
    const map = el.shadowRoot!.querySelector('lr-map') as HTMLElement & {
      map?: { getCanvas(): HTMLCanvasElement };
    };
    expect(map.map === undefined).to.equal(true);
    // Until the map owns the landmark, the named host is the region; the base never copies its name.
    expect(base.getAttribute('aria-label')).to.not.equal('Host zones');
    expect(viewerHostRole(el)).to.equal('region');

    const mapLoad = oneEvent(map, 'lr-map-load');
    await useDeterministicMapStyle(el);
    await mapLoad;
    await el.updateComplete;

    expect(base.getAttribute('role')).to.equal(null);
    expect(base.getAttribute('aria-label')).to.equal(null);
    expect(viewerHostRole(el)).to.equal(null);
    expect(map.map!.getCanvas().getAttribute('role')).to.equal('region');
    expect(map.map!.getCanvas().getAttribute('aria-label')).to.equal(
      'Host zones'
    );
  });

  it('hands landmark ownership to the canvas at construction, before the map style loads', async () => {
    stubFetch(FEATURE_COLLECTION);
    const el = await fixture<LyraGeoJsonViewer>(
      html`<lr-geojson-viewer
        name="Named zones"
        src=${GEOJSON_URL}
      ></lr-geojson-viewer>`
    );
    await waitUntil(() => el.shadowRoot!.querySelector('lr-map') !== null);
    const base = el.shadowRoot!.querySelector('[part="base"]')!;
    expect(base.getAttribute('role')).to.equal('region');

    let mapLoadCount = 0;
    el.shadowRoot!.querySelector('lr-map')!.addEventListener(
      'lr-map-load',
      () => mapLoadCount++
    );
    const { instance } = await constructMapBeforeStyleLoad(el);
    await el.updateComplete;

    expect(mapLoadCount).to.equal(0);
    expect(base.getAttribute('role')).to.equal(null);
    expect(base.getAttribute('aria-label')).to.equal(null);
    expect(instance.canvas.getAttribute('role')).to.equal('region');
    expect(instance.canvas.getAttribute('aria-label')).to.equal('Named zones');
  });

  it('keeps the live canvas as the sole named region across a same-task DOM move', async () => {
    stubFetch(FEATURE_COLLECTION);
    const el = await fixture<LyraGeoJsonViewer>(
      html`<lr-geojson-viewer name="Named zones" src=${GEOJSON_URL}></lr-geojson-viewer>`
    );
    await waitUntil(() => el.shadowRoot!.querySelector('lr-map') !== null);
    const { instance } = await constructMapBeforeStyleLoad(el);
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]')!;
    expect(base.getAttribute('role')).to.equal(null);

    el.parentElement!.append(el);
    await el.updateComplete;
    await twoFrames();

    expect([base.getAttribute('role'), base.getAttribute('aria-label'), instance.canvas.isConnected,
      instance.canvas.getAttribute('role')]).to.deep.equal([null, null, true, 'region']);
  });

  it('ignores a stale canvas construction and map-load event after src is replaced', async () => {
    stubFetch(FEATURE_COLLECTION);
    const el = await fixture<LyraGeoJsonViewer>(
      html`<lr-geojson-viewer
        name="Named zones"
        src=${GEOJSON_URL}
      ></lr-geojson-viewer>`
    );
    await waitUntil(() => el.shadowRoot!.querySelector('lr-map') !== null);
    const map = el.shadowRoot!.querySelector('lr-map')!;

    el.src = 'https://example.test/replacement.geojson';
    map.dispatchEvent(
      new CustomEvent('lr-map-load', { bubbles: true, composed: true })
    );
    expect((el as unknown as { mapReady: boolean }).mapReady).to.equal(false);

    await constructMapBeforeStyleLoad(el);
    expect((el as unknown as { mapReady: boolean }).mapReady).to.equal(false);
    expect(
      el.shadowRoot!.querySelector('[part="base"]')!.getAttribute('role')
    ).to.equal('region');
  });
});

describe('max-height', () => {
  it('applies no inline max-height custom property when unset (default)', async () => {
    const el = (await fixture(
      html`<lr-geojson-viewer></lr-geojson-viewer>`
    )) as LyraGeoJsonViewer;
    expect(
      (
        el.shadowRoot!.querySelector('[part="base"]') as HTMLElement
      ).style.getPropertyValue('--lr-geojson-viewer-max-height')
    ).to.equal('');
  });

  it('applies max-height as a custom property on the base part', async () => {
    const el = (await fixture(
      html`<lr-geojson-viewer max-height="20rem"></lr-geojson-viewer>`
    )) as LyraGeoJsonViewer;
    expect(
      (
        el.shadowRoot!.querySelector('[part="base"]') as HTMLElement
      ).style.getPropertyValue('--lr-geojson-viewer-max-height')
    ).to.equal('20rem');
  });

  it('caps the base part in the loaded map branch too', async () => {
    stubFetch(FEATURE_COLLECTION);
    const el = (await fixture(
      html`<lr-geojson-viewer
        max-height="20rem"
        src=${GEOJSON_URL}
      ></lr-geojson-viewer>`
    )) as LyraGeoJsonViewer;
    await waitUntil(
      () => el.shadowRoot!.querySelector('lr-map') !== null,
      'map branch never rendered',
      { timeout: 2000 }
    );
    expect(
      (
        el.shadowRoot!.querySelector('[part="base"]') as HTMLElement
      ).style.getPropertyValue('--lr-geojson-viewer-max-height')
    ).to.equal('20rem');
  });

  it('validates maxHeight before assigning the base custom property', async () => {
    const el = (await fixture(
      html`<lr-geojson-viewer></lr-geojson-viewer>`
    )) as LyraGeoJsonViewer;
    el.maxHeight = '10rem;position:fixed';
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
    expect(base.style.position).to.equal('');
    expect(
      base.style.getPropertyValue('--lr-geojson-viewer-max-height')
    ).to.equal('');
    el.maxHeight = 'calc(10rem + 2px)';
    await el.updateComplete;
    expect(
      base.style.getPropertyValue('--lr-geojson-viewer-max-height')
    ).to.equal('calc(10rem + 2px)');
  });
});

/** The metadata joins the tab order once its overflow is measured, a moment after the load. */
async function metadataReachable(el: LyraGeoJsonViewer): Promise<void> {
  const metadata = el.shadowRoot!.querySelector<HTMLElement>('[part="metadata"]')!;
  await waitUntil(
    () => metadata.tabIndex === 0 || (metadata.scrollHeight <= metadata.clientHeight && metadata.scrollWidth <= metadata.clientWidth),
    'the scrollable metadata never became keyboard reachable',
  );
}

describe('accessibility', () => {
  it('is accessible once loaded', async () => {
    stubFetch(FEATURE_COLLECTION);
    const el = (await fixture(
      html`<lr-geojson-viewer
        src=${GEOJSON_URL}
        name="zones.geojson"
      ></lr-geojson-viewer>`
    )) as LyraGeoJsonViewer;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="status"]') != null,
      'geojson-view never reached the loaded state',
      { timeout: 2000 }
    );
    await useDeterministicMapStyle(el);
    await metadataReachable(el);
    await expect(el).to.be.accessible();
  });

  it('is accessible once loaded through the canonical lr-geojson-viewer tag', async () => {
    stubFetch(FEATURE_COLLECTION);
    const el = (await fixture(
      html`<lr-geojson-viewer
        src=${GEOJSON_URL}
        name="zones.geojson"
      ></lr-geojson-viewer>`
    )) as LyraGeoJsonViewer;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="status"]') != null,
      'geojson-viewer never reached the loaded state',
      { timeout: 2000 }
    );
    await useDeterministicMapStyle(el);
    await metadataReachable(el);
    await expect(el).to.be.accessible();
  });
});

describe('responsive metadata', () => {
  it('contains long unbroken metadata at a 320px allocation', async () => {
    stubFetch({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [10, 20] },
      properties: { publicMetadata: 'x'.repeat(2_000) },
    });
    const wrapper = await fixture<HTMLElement>(
      html`<div style="inline-size: 320px">
        <lr-geojson-viewer></lr-geojson-viewer>
      </div>`
    );
    const el = wrapper.querySelector('lr-geojson-viewer') as LyraGeoJsonViewer;
    (
      el as unknown as { forceMissingMaplibreForTesting: boolean }
    ).forceMissingMaplibreForTesting = true;
    el.src = GEOJSON_URL;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="metadata"]') !== null
    );

    const metadata = el.shadowRoot!.querySelector(
      '[part="metadata"]'
    ) as HTMLElement;
    expect(wrapper.scrollWidth).to.be.at.most(wrapper.clientWidth);
    expect(getComputedStyle(metadata).overflowX).to.equal('auto');
  });

  it('bounds the metadata block and scrolls it on both axes', async () => {
    stubFetch({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [10, 20] },
      properties: {},
    });
    const el = await fixture<LyraGeoJsonViewer>(
      html`<lr-geojson-viewer></lr-geojson-viewer>`
    );
    (
      el as unknown as { forceMissingMaplibreForTesting: boolean }
    ).forceMissingMaplibreForTesting = true;
    el.src = GEOJSON_URL;
    await waitUntil(
      () => el.shadowRoot!.querySelector('[part="metadata"]') !== null
    );

    const metadata = el.shadowRoot!.querySelector(
      '[part="metadata"]'
    ) as HTMLElement;
    expect(getComputedStyle(metadata).overflowY).to.equal('auto');
    expect(getComputedStyle(metadata).maxBlockSize).not.to.equal('none');
  });
});
