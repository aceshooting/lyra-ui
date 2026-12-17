import { expect, fixture, fixtureCleanup, html, nextFrame, waitUntil } from '@open-wc/testing';
import type { FeatureCollection } from 'geojson';
import { ControlMapEngine, FakeGeolocateControl } from '../../../../test/map-control-engine.js';
import { captureDevWarnings } from '../../../../test/expected-dev-warnings.js';
import { sceneMarker } from '../../../../test/map-scene-admission-fixtures.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { mapCameraSessionAttachment } from '../../../internal/map-camera-session.js';
import { mapCustomLayerAttachment } from '../../../internal/map-custom-layer-attachment.js';
import { MAP_ANCHOR_SEAM, type MapAnchorChild } from './map-anchor-seam.js';
import '../../lr-map.js';
import { LYRA_MAP_EMPTY_STYLE, type LyraMap } from './map.class.js';

const GLYPH_STYLE = {
  ...LYRA_MAP_EMPTY_STYLE,
  glyphs: 'https://example.test/glyphs/{fontstack}/{range}.pbf',
} as const;

const TINY_PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

const SAMPLE_POINTS: FeatureCollection = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', id: 'p1', properties: { name: 'Alpha', pop: 10, kind: 'a', iconUrl: TINY_PNG }, geometry: { type: 'Point', coordinates: [0, 0] } },
    { type: 'Feature', id: 'p2', properties: { name: 'Beta', pop: 80, kind: 'b', iconUrl: TINY_PNG }, geometry: { type: 'Point', coordinates: [1, 1] } },
  ],
};

class BackfillMap extends ControlMapEngine {
  moving = false;
  keepMovingAfterStop = false;
  throwGetCenter = false;
  throwRemoveControl = false;
  alwaysSourceTaken = false;
  omitSetLayerZoomRange = false;
  omitSetMinZoom = false;
  failMoveLayer = false;
  prepareCalls = 0;
  zoomRanges = new Map<string, readonly [number, number]>();

  constructor(options: Record<string, unknown>) {
    super(options);
    this.seedBasemap();
  }

  private seedBasemap(): void {
    this.sourceDescriptors.set('base-vec', { type: 'vector', tiles: ['https://example.test/tiles/{z}/{x}/{y}.pbf'] });
    this.layers.set('base-places', { id: 'base-places', type: 'circle', source: 'base-vec', 'source-layer': 'places' });
    this.layers.set('base-a', { id: 'base-a', type: 'line', source: 'base-vec', 'source-layer': 'a' });
    this.layers.set('base-b', { id: 'base-b', type: 'line', source: 'base-vec', 'source-layer': 'b' });
    this.order.push('base-places', 'base-a', 'base-b');
  }

  override setStyle(): this {
    this.sources.clear();
    this.layers.clear();
    this.sourceDescriptors.clear();
    this.nativeStates.clear();
    this.order = [];
    this.idle = false;
    this.seedBasemap();
    this.ready = this.synchronousStyle;
    if (this.ready) this.fire('style.load');
    return this;
  }

  override isMoving(): boolean { return this.moving; }
  stop(): void { if (!this.keepMovingAfterStop) this.moving = false; }
  flyTo(): void {}
  easeTo(): void {}

  override getCenter(): { lng: number; lat: number } {
    if (this.throwGetCenter) throw new Error('center unavailable');
    return super.getCenter();
  }

  override getSource(id: string) {
    if (this.alwaysSourceTaken) return { type: 'geojson' } as never;
    return super.getSource(id);
  }

  override removeControl(control: unknown): void {
    if (this.throwRemoveControl) throw new Error('removeControl failed');
    super.removeControl(control as never);
  }

  override moveLayer(id: string, before?: string): void {
    if (this.failMoveLayer) throw new Error('moveLayer refused');
    super.moveLayer(id, before);
    this.triggerRepaint();
  }

  setLayerZoomRange(id: string, minzoom: number, maxzoom: number): void {
    if (this.omitSetLayerZoomRange) throw new Error('bounds unavailable');
    this.zoomRanges.set(id, [minzoom, maxzoom]);
    const layer = this.layers.get(id) as Record<string, unknown> | undefined;
    if (layer) {
      layer['minzoom'] = minzoom;
      layer['maxzoom'] = maxzoom;
    }
    this.triggerRepaint();
  }

  setMinZoom(value: number): void {
    if (!this.omitSetMinZoom) this.zoom = Math.max(this.zoom, value);
  }
  setMaxZoom(value: number): void {
    if (!this.omitSetMinZoom) this.zoom = Math.min(this.zoom, value);
  }
  getMaxZoom(): number { return 22; }
  setPadding(): void {}

  setLayoutProperty(): this { this.triggerRepaint(); return this; }
  getPaintProperty(): unknown { return undefined; }
  getLayoutProperty(): unknown { return undefined; }

  override prepareFeatures(requirements: unknown): Promise<void> {
    this.prepareCalls += 1;
    return super.prepareFeatures(requirements);
  }

  getBounds() {
    return { getWest: () => -10, getSouth: () => -10, getEast: () => 10, getNorth: () => 10 };
  }

  unproject(point: readonly [number, number]) {
    return { lng: point[0] / 10, lat: -point[1] / 10 };
  }
}

class FakeMarker {
  private lngLat: [number, number] = [0, 0];
  private popup?: FakePopup;
  private el = document.createElement('div');
  removed = false;

  setLngLat(coords: [number, number]): this { this.lngLat = coords; return this; }
  getLngLat() { return { lng: this.lngLat[0], lat: this.lngLat[1] }; }
  setPopup(popup?: FakePopup): this { this.popup = popup; return this; }
  getPopup(): FakePopup | undefined { return this.popup; }
  addTo(): this { return this; }
  remove(): void { this.removed = true; }
  getElement(): HTMLElement { return this.el; }
  togglePopup(): this { return this; }
}

class FakePopup {
  options = { focusAfterOpen: true };
  setText(): this { return this; }
  setHTML(): this { return this; }
  setDOMContent(): this { return this; }
  on(): this { return this; }
  isOpen(): boolean { return false; }
  getElement(): HTMLElement { return document.createElement('div'); }
}

const observerDescriptor = Object.getOwnPropertyDescriptor(window, 'IntersectionObserver');
const contextDescriptor = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, 'getContext');
const originalContext = HTMLCanvasElement.prototype.getContext;

async function mountMap(configure: (el: LyraMap) => void = () => undefined, style: unknown = GLYPH_STYLE) {
  const wrapper = await fixture<HTMLDivElement>(html`<div style="width:360px;height:260px"></div>`);
  const element = document.createElement('lr-map') as LyraMap;
  element.style.cssText = 'width:100%;height:100%';
  element.engine = 'maplibre';
  element.initialization = 'eager';
  element.mapStyle = style as typeof LYRA_MAP_EMPTY_STYLE;
  element.controls = { attribution: false };
  (element as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => ({
    Map: BackfillMap,
    Marker: FakeMarker,
    Popup: FakePopup,
    GeolocateControl: FakeGeolocateControl,
  });
  configure(element);
  wrapper.append(element);
  await waitUntil(() => element.map !== undefined);
  const peer = element.map as unknown as BackfillMap;
  await element.updateComplete;
  peer.ready = true;
  peer.fire('load');
  await element.whenStyleReady();
  await element.updateComplete;
  return { wrapper, element, peer };
}

describe('lr-map coverage backfill', () => {
  beforeEach(() => {
    BackfillMap.initialReady = false;
    BackfillMap.prepare = undefined;
    Object.defineProperty(window, 'IntersectionObserver', { configurable: true, value: undefined });
    Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', {
      configurable: true,
      writable: true,
      value(this: HTMLCanvasElement, id: string, ...rest: unknown[]) {
        return id === 'webgl2' ? {} : originalContext.call(this, id as never, ...(rest as []));
      },
    });
  });

  afterEach(() => {
    fixtureCleanup();
    if (observerDescriptor) Object.defineProperty(window, 'IntersectionObserver', observerDescriptor);
    else Reflect.deleteProperty(window, 'IntersectionObserver');
    if (contextDescriptor) Object.defineProperty(HTMLCanvasElement.prototype, 'getContext', contextDescriptor);
  });

  it('renders legend icons with default/custom geometry, equal-endpoint gradients, nested theme tokens, and color cache overflow', async () => {
    const { element } = await mountMap((el) => {
      el.style.setProperty('--test-nested-a', 'var(--test-nested-b)');
      el.style.setProperty('--test-nested-b', '#123456');
      el.legend = [
        { label: 'Default Icon', color: '', icon: { path: 'M0 0 L10 10' } },
        {
          label: 'Custom Stroke Icon',
          color: '#112233',
          icon: { path: 'M0 0 L10 10', viewBox: [0, 0, 16, 16], mode: 'stroke', strokeWidth: 3, lineCap: 'square', lineJoin: 'miter' },
        },
      ];
      // Equal endpoints exercise `hasRange === false` in choroplethLegendGradientImage and renderLegendGradient.
      el.legendGradient = [[10, '#ffffff'], [10, '#000000']];
      el.legendGradientTicks = [10];
    });
    expect(element.shadowRoot!.querySelectorAll('.legend-icon').length).to.equal(2);
    expect(element.shadowRoot!.querySelectorAll('[part="legend-tick"]').length).to.equal(0);

    // Trigger nested var() token discovery in syncPaintTheme and overflow the 512-entry paint color cache.
    const dataLayers = Array.from({ length: 1 }, () => ({
      sourceId: 'colors-layer',
      geojson: SAMPLE_POINTS,
      color: 'var(--test-nested-a)',
    }));
    element.dataLayers = dataLayers;
    await element.updateComplete;
    await element.whenIdle();

    // Resolve >512 distinct colors via styleOverrides to exercise paintColorCache clear at 512.
    const colorSteps: unknown[] = ['match', ['get', 'kind']];
    for (let i = 0; i < 520; i += 1) {
      const hex = `#${i.toString(16).padStart(6, '0')}`;
      colorSteps.push(`k-${i}`, `color-mix(in srgb, ${hex} 90%, white)`);
    }
    colorSteps.push('#000000');
    element.styleOverrides = [{ layerId: 'base-places', paint: { 'circle-color': colorSteps as never } }];
    await element.updateComplete;
    await element.whenIdle();
    expect(element.shadowRoot!.querySelectorAll('.legend-icon').length).to.equal(2);
  });

  it('handles playback scrubber keyboard keys, modifiers, defaultPrevented, and zero-span tracks', async () => {
    const { element } = await mountMap((el) => {
      el.playbackControls = true;
      el.playbackTrack = [
        { time: 1_000, longitude: 0, latitude: 0 },
        { time: 11_000, longitude: 10, latitude: 10 },
      ];
    });
    await waitUntil(() => element.shadowRoot!.querySelector('[part="playback-position"]') !== null);
    const slider = element.shadowRoot!.querySelector<HTMLInputElement>('[part="playback-position"]')!;
    const progressTimes: number[] = [];
    element.addEventListener('lr-map-playback-progress', (e: Event) => {
      progressTimes.push((e as CustomEvent<{ time: number }>).detail.time);
    });
    slider.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, cancelable: true }));
    await element.updateComplete;
    const atEnd = progressTimes.at(-1)!;
    expect(atEnd).to.equal(11_000);

    // ArrowDown and PageDown step backwards.
    slider.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true }));
    const afterDown = progressTimes.at(-1)!;
    expect(afterDown).to.be.lessThan(atEnd);
    slider.dispatchEvent(new KeyboardEvent('keydown', { key: 'PageDown', bubbles: true, cancelable: true }));
    const afterPageDown = progressTimes.at(-1)!;
    expect(afterPageDown).to.be.lessThan(afterDown);

    // Unhandled key, modifier key, and already-prevented event leave playback time unchanged.
    const countBefore = progressTimes.length;
    slider.dispatchEvent(new KeyboardEvent('keydown', { key: 'x', bubbles: true, cancelable: true }));
    slider.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', ctrlKey: true, bubbles: true, cancelable: true }));
    const prevented = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true });
    prevented.preventDefault();
    slider.dispatchEvent(prevented);
    expect(progressTimes.length).to.equal(countBefore);

    // Zero-span track ignores arrow keys cleanly.
    element.playbackTrack = [{ time: 5_000, longitude: 0, latitude: 0 }, { time: 5_000, longitude: 1, latitude: 1 }];
    await element.updateComplete;
    const countZero = progressTimes.length;
    slider.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true }));
    expect(progressTimes.length).to.equal(countZero);
  });

  it('handles controlsAvoid before mount and on dir changes, plus peer chrome corner measurements and scale units', async () => {
    const obstacle = await fixture<HTMLDivElement>(html`<div style="position:fixed;top:0;left:0;width:80px;height:40px"></div>`);
    const { element, peer } = await mountMap((el) => {
      // Assign controlsAvoid before connection to exercise applyControlsAvoid without base.
      el.controlsAvoid = [obstacle];
    });
    await nextFrame();
    element.dir = 'rtl';
    await element.updateComplete;
    element.dir = 'ltr';
    await element.updateComplete;

    // Populate peer control chrome corner with a child carrying margins and a scale control with units.
    const container = element.shadowRoot!.querySelector<HTMLElement>('[part="container"]')!;
    const ctrlWrap = document.createElement('div');
    ctrlWrap.className = 'maplibregl-control-container';
    const topLeft = document.createElement('div');
    topLeft.className = 'maplibregl-ctrl-top-left';
    topLeft.style.cssText = 'position:relative;width:120px;height:60px';
    const childCtrl = document.createElement('div');
    childCtrl.className = 'maplibregl-ctrl maplibregl-ctrl-scale';
    childCtrl.style.cssText = 'margin-top:4px;margin-bottom:6px;height:20px;width:72px';
    childCtrl.textContent = '100 m';
    topLeft.append(childCtrl);
    ctrlWrap.append(topLeft);
    container.append(ctrlWrap);
    try {
      const seam = element['session'].chrome as unknown as {
        observePeerChrome(): void;
        measurePeerControlInsets(c: HTMLElement): void;
      };
      seam.observePeerChrome();
      // Second call exercises already-observing early return (line 10195).
      seam.observePeerChrome();
      seam.measurePeerControlInsets(container);
      const base = element.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
      expect(base.style.getPropertyValue('--_lr-map-controls-top-left')).to.equal('30px');
      expect(peer.ready).to.equal(true);
    } finally {
      ctrlWrap.remove();
    }
  });

  it('handles custom layers, camera session active release/stop-failure/interrupt, same-task move with canvasTarget, and cross-document adoption', async () => {
    const { wrapper, element, peer } = await mountMap((el) => {
      el.canvasTarget = 'viewport';
      el.scene = { objects: [sceneMarker('s1')] };
    });

    // Custom layer attachment: dedupe repeated activation on same event, block when disabled, and contain throwing callback.
    const customAttachment = mapCustomLayerAttachment(element)!;
    let activated = 0;
    element.addEventListener('lr-map-scene-activate', () => { activated += 1; });
    const throwingLease = customAttachment.acquire({
      styleReady: () => undefined,
      styleInvalidated: () => undefined,
      mapRemoved: () => { throw new Error('custom mapRemoved boom'); },
      released: () => { throw new Error('custom released boom'); },
    });
    const pointerEvent = {};
    throwingLease.activate({ id: 'obj-1', layerId: 'custom-1' }, pointerEvent);
    throwingLease.activate({ id: 'obj-1', layerId: 'custom-1' }, pointerEvent);
    expect(activated).to.equal(1);
    element.setAttribute('disabled', '');
    throwingLease.activate({ id: 'obj-2', layerId: 'custom-1' }, {});
    expect(activated).to.equal(1);
    element.removeAttribute('disabled');

    // Same-task DOM move with canvasTarget exercises resumeAfterMove -> releaseCanvasAllocation/syncCanvasAllocation (line 6488).
    const otherParent = await fixture<HTMLDivElement>(html`<div style="width:360px;height:260px"></div>`);
    otherParent.append(element);
    await element.updateComplete;

    // Camera session: commit an animated action when isMoving stays true after stop() (line 5425), then commit cleanly and release while active (line 5453).
    const camAttachment = mapCameraSessionAttachment(element)!;
    const interrupts: string[] = [];
    const lease = camAttachment.acquire({
      complete: () => undefined,
      interrupt: (reason) => { interrupts.push(reason); return true; },
      motion: () => undefined,
    });
    const action1 = {};
    expect(lease.start(action1)).to.equal(true);
    peer.moving = true;
    peer.keepMovingAfterStop = true;
    const prepared1 = lease.prepare(action1, { center: [5, 5], zoom: 4, bearing: 0, pitch: 0 }, { kind: 'fly', duration: 200 });
    expect(lease.commit(prepared1)).to.equal(false);
    peer.keepMovingAfterStop = false;
    peer.moving = false;
    const prepared2 = lease.prepare(action1, { center: [5, 5], zoom: 4, bearing: 0, pitch: 0 }, { kind: 'fly', duration: 200 });
    expect(lease.commit(prepared2)).to.equal(true);
    // Release while animated action is still active -> retires and calls map.stop().
    lease.release();

    // Acquire a new session whose interrupt callback disconnects the map -> fitBounds sees !interrupt (line 5262).
    const lease2 = camAttachment.acquire({
      complete: () => undefined,
      interrupt: () => { element.remove(); return true; },
      motion: () => undefined,
    });
    expect(element.fitBounds([[-10, -10], [10, 10]])).to.equal(false);
    lease2.release();
    // Reconnect before cross-document adoption test.
    wrapper.append(element);
    await waitUntil(() => element.map !== undefined);
    const nextPeer = element.map as unknown as BackfillMap;
    nextPeer.ready = true;
    nextPeer.fire('load');
    await element.whenStyleReady();

    // Cross-document adoption exercises adoptedCallback lines 6653-6670.
    const iframe = await fixture<HTMLIFrameElement>(html`<iframe title="Map adopt realm" style="width:360px;height:260px"></iframe>`);
    const doc = iframe.contentDocument!;
    doc.adoptNode(element);
    doc.body.append(element);
    await element.updateComplete;
    element.remove();
  });

  it('handles post-load peer errors, hoverReadoutFormatter, interaction activation focus, layers control throw, anchor disconnect, and duplicate markers', async () => {
    const { element, peer } = await mountMap((el) => {
      el.markers = [
        { id: 'dup', lngLat: [0, 0], unsafeHtml: '<b>Hello   world</b>' },
        { id: 'dup', lngLat: [1, 1], label: 'Second' },
      ];
      el.coordinateMenu = true;
    });

    // Post-load peer error logs via console.error (line 6751).
    const errors: unknown[] = [];
    const savedError = console.error;
    console.error = (...args: unknown[]) => { errors.push(args); };
    try {
      peer.fire('error', { error: new Error('tile failure') });
    } finally {
      console.error = savedError;
    }
    expect(errors.length).to.equal(1);

    // hoverReadoutFormatter non-function, assign fn, re-assign same fn, keyboard focus readout when getCenter throws.
    element.hoverReadoutFormatter = 'not-a-fn' as unknown as undefined;
    const fmt = () => 'Readout';
    element.hoverReadoutFormatter = fmt;
    element.hoverReadoutFormatter = fmt;
    await element.updateComplete;

    peer.throwGetCenter = true;
    const canvas = peer.getCanvas();
    canvas.tabIndex = 0;
    await focusByKeyboard(canvas);
    await element.updateComplete;
    peer.throwGetCenter = false;

    // Non-finite mousemove point clears hover readout (line 8198).
    peer.fire('mousemove', { point: { x: Number.NaN, y: 10 }, lngLat: { lng: 1, lat: 2 } });

    // Open coordinate menu via right-click, click to dismiss (line 8128), re-open and disable coordinateMenu (line 7132).
    peer.fire('contextmenu', { point: { x: 20, y: 20 }, lngLat: { lng: 1, lat: 2 }, originalEvent: new MouseEvent('contextmenu') });
    await element.updateComplete;
    peer.fire('click', { point: { x: 25, y: 25 }, lngLat: { lng: 1, lat: 2 }, originalEvent: new MouseEvent('click') });
    await element.updateComplete;
    peer.fire('contextmenu', { point: { x: 20, y: 20 }, lngLat: { lng: 1, lat: 2 }, originalEvent: new MouseEvent('contextmenu') });
    await element.updateComplete;
    // Disabling the menu closes it within the same update, with no warning to hide.
    element.coordinateMenu = false;
    await element.updateComplete;

    // Anchor disconnect seam emits lr-map-anchor-disconnect for both reasons (line 5999).
    const disconnectReasons: string[] = [];
    element.addEventListener('lr-map-anchor-disconnect', (event: Event) => {
      disconnectReasons.push((event as CustomEvent<{ reason: string }>).detail.reason);
    });
    const fakeAnchor = document.createElement('div') as unknown as MapAnchorChild;
    element[MAP_ANCHOR_SEAM](fakeAnchor, 'disconnect', 'map-removed');
    element[MAP_ANCHOR_SEAM](fakeAnchor, 'disconnect', 'other');
    expect(disconnectReasons).to.deep.equal(['map-removed', 'disconnect']);

    // Layers control whose removeControl throws is caught cleanly (line 5674).
    element.controls = {
      attribution: false,
      layers: {
        basemap: 'light',
        basemaps: [{ id: 'light', label: 'Light' }],
      },
    };
    await element.updateComplete;
    peer.throwRemoveControl = true;
    element.controls = { attribution: false };
    await element.updateComplete;
    peer.throwRemoveControl = false;

    // Suppress drawing click & keyboard Enter while pickMode is active (lines 7790, 7799).
    element.pickMode = true;
    element.keyboardActivation = true;
    await element.updateComplete;
    const seam = element['session'].drawing;
    seam.suppressDrawingClick = true;
    const clickEvt = new MouseEvent('click', { bubbles: true, cancelable: true });
    canvas.dispatchEvent(clickEvt);
    expect(clickEvt.defaultPrevented).to.equal(true);
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));

    // Interaction initialization mode: activate from the focused button transfers focus to the canvas (line 6408).
    const wrapper2 = await fixture<HTMLDivElement>(html`<div style="width:320px;height:220px"></div>`);
    const interMap = document.createElement('lr-map') as LyraMap;
    interMap.engine = 'maplibre';
    interMap.initialization = 'interaction';
    interMap.mapStyle = GLYPH_STYLE;
    interMap.controls = { attribution: false };
    (interMap as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => ({
      Map: BackfillMap,
      Marker: FakeMarker,
      Popup: FakePopup,
    });
    wrapper2.append(interMap);
    await waitUntil(() => interMap.shadowRoot!.querySelector('[part="initialization-activate"]') !== null);
    const activateBtn = interMap.shadowRoot!.querySelector<HTMLButtonElement>('[part="initialization-activate"]')!;
    await focusByKeyboard(activateBtn);
    activateBtn.click();
    await waitUntil(() => interMap.map !== undefined);
    expect(interMap.map !== undefined).to.equal(true);
  });

  it('covers choropleth swaps/noData/namespace-exhaustion, cluster count contrast, zoom bounds, layer ordering warnings, external vector/canvas layers, and unmounted guards', async () => {
    const { element, peer } = await mountMap();

    // 1. Clustered layer with glyph style + light/dark colorSteps and no explicit countColor -> exercises clusterCountColorExpression contrast picking (lines 9421-9430).
    // Plus point image, label minZoom, and missing-anchor warning (lines 8330, 8622, 9010).
    const beforePrepare = peer.prepareCalls;
    const warnings = await captureDevWarnings(async () => {
      element.dataLayers = [
        {
          sourceId: 'clustered',
          geojson: SAMPLE_POINTS,
          minZoom: 2,
          maxZoom: 18,
          before: 'nonexistent-anchor-id',
          cluster: {
            colorSteps: [[0, '#ffffff'], [10, '#000000']],
            zoomOnClick: true,
          },
          label: { field: 'name', minZoom: 5 },
          point: { image: { field: 'iconUrl' } },
        },
        {
          kind: 'vector',
          sourceId: 'ext-vec',
          sourceLayer: 'roads',
          render: 'line',
          source: { tiles: ['https://example.test/roads/{z}/{x}/{y}.pbf'] },
        },
      ];
      element.overlays = {
        sources: [{ id: 'ov-vec', source: { type: 'vector', tiles: ['https://example.test/ov/{z}/{x}/{y}.pbf'] } }],
        layers: [{ layer: { id: 'ov-line', type: 'line', source: 'ov-vec', 'source-layer': 'water' } }],
      };
      element.interactiveBasemapLayers = [{ layerId: 'base-places' }];
      await element.updateComplete;
      await waitUntil(() => peer.prepareCalls > beforePrepare && peer.getLayer('ov-line') !== undefined, 'layers applied');
      await waitUntil(() => !element['session'].resources.preparingFeatures, 'features settled');
      peer.idle = true;
      peer.fire('idle');
      await element.whenIdle();
    }, ['lyra-map-missing-layer-anchor']);
    expect(warnings).to.have.length(1);
    expect(warnings[0]).to.include('missing layer anchor');
    expect(peer.prepareCalls).to.be.greaterThan(beforePrepare);

    // Update label options in place (diffing layout/paint/filter/zoom range, lines 9120-9134) and remove point.image (line 9057),
    // while removing the missing `before` anchor so later updates stay warning-free.
    element.dataLayers = [
      {
        sourceId: 'clustered',
        geojson: SAMPLE_POINTS,
        minZoom: 3,
        maxZoom: 16,
        cluster: { colorSteps: [[0, '#ffffff'], [10, '#000000']], zoomOnClick: true },
        label: { field: 'pop', minZoom: 6, color: '#ff0000' },
      },
      {
        kind: 'vector',
        sourceId: 'ext-vec',
        sourceLayer: 'roads',
        render: 'line',
        source: { tiles: ['https://example.test/roads/{z}/{x}/{y}.pbf'] },
      },
    ];
    await element.updateComplete;
    await waitUntil(() => !element['session'].resources.preparingFeatures, 'label update settled');
    peer.idle = true;
    peer.fire('idle');
    await element.whenIdle();

    // Trigger zoomIntoCluster edge guards (non-number cluster_id, non-Point geometry, missing source).
    const seam = element['session'] as unknown as {
      camera: { zoomIntoCluster(id: string, hit: unknown): void; syncHash(): void; applyPendingCommand(): void; applyPendingFit(): void; };
      layers: { removeDataLayer(id: string): void; applyDataLayers(): void; applyDataLayerOrder(groups: unknown, current: () => boolean): void; };
      pointer: { refreshKeyboardReadout(map: unknown): void; pickMapCenter(): void; activateMapCenter(): void; };
      paint: { refreshThemePaintBatch(): void; };
      state: { flushFeatureState(): void; mapStateDefinitions(owned: unknown): unknown[]; };
      fill: { applyChoropleth(): void; syncNoDataOutline(ch: unknown, id: string): void; };
      symbols: { applyClusterLayers(id: string, layer: unknown, cluster: unknown): void; paintClusterLayers(id: string, layer: unknown, cluster: unknown): void; applyHeatmapLayer(id: string, layer: unknown): void; paintHeatmapLayer(id: string, layer: unknown): void; };
      markers: { apply(): void; };
      controls: { syncSceneConfiguration(): void; syncControls(): void; };
      resources: { syncImageProvider(): void; };
    };
    seam.camera.zoomIntoCluster('clustered', { type: 'Feature', properties: { cluster_id: 'bad' }, geometry: { type: 'Point', coordinates: [0, 0] } });
    seam.camera.zoomIntoCluster('clustered', { type: 'Feature', properties: { cluster_id: 1 }, geometry: { type: 'LineString', coordinates: [[0, 0], [1, 1]] } });
    seam.layers.removeDataLayer('unknown-source-id');

    // 2. Choropleth with invalid noData strokeColor, feature state, then sourceId swap (lines 8750-8751, 8859, 8914).
    element.choropleth = {
      sourceId: 'ch-1',
      geojson: SAMPLE_POINTS,
      field: 'pop',
      stops: [[0, '#ffffff'], [100, '#ff0000']],
      noData: { strokeColor: 'not-a-valid-color' },
    };
    await element.updateComplete;
    await waitUntil(() => !element['session'].resources.preparingFeatures, 'ch-1 settled');
    peer.idle = true;
    peer.fire('idle');
    await element.whenIdle();
    // First setFeatureState loads feature-state runtime asynchronously; wait for it to admit.
    await waitUntil(() => element.setFeatureState({ origin: 'choropleth', source: 'ch-1', id: 'p1' }, { selected: true }));
    expect(element.getFeatureState({ origin: 'choropleth', source: 'ch-1', id: 'p1' })).to.deep.equal({ selected: true });

    // Swap choropleth sourceId -> calls removeChoropleth() and refreshes feature states.
    element.choropleth = {
      sourceId: 'ch-2',
      geojson: SAMPLE_POINTS,
      field: 'pop',
      stops: [[0, '#ffffff'], [100, '#0000ff']],
    };
    await element.updateComplete;
    await waitUntil(() => !element['session'].resources.preparingFeatures, 'ch-2 settled');
    peer.idle = true;
    peer.fire('idle');
    await element.whenIdle();

    // 3. Choropleth namespace exhaustion (512 attempts) throws cleanly into initialization failure.
    peer.alwaysSourceTaken = true;
    element.choropleth = {
      sourceId: 'ch-exhaust',
      geojson: SAMPLE_POINTS,
      field: 'pop',
      stops: [[0, '#ffffff'], [100, '#00ff00']],
    };
    await element.updateComplete;
    await nextFrame();
    peer.alwaysSourceTaken = false;

    // 4. Detached iframe realm usesDarkBasemap (line 3711) and hostile dataLayers proxy (lines 135-138).
    const darkFrame = await fixture<HTMLIFrameElement>(html`<iframe title="Dark scheme realm" style="width:320px;height:200px"></iframe>`);
    const darkMap = document.createElement('lr-map') as LyraMap;
    darkMap.mapStyle = LYRA_MAP_EMPTY_STYLE;
    darkMap.mapStyleDark = GLYPH_STYLE;
    darkFrame.contentDocument!.body.append(darkMap);
    darkFrame.remove();
    (darkMap['session'].engine as unknown as { usesDarkBasemap(): boolean }).usesDarkBasemap();
    const revokedLayers = Proxy.revocable([], {});
    revokedLayers.revoke();
    darkMap.dataLayers = revokedLayers.proxy as unknown as LyraMap['dataLayers'];
    darkMap.remove();

    // 5. Unmounted <lr-map> private `!this.map` / `!this.isConnected` guards.
    const bare = document.createElement('lr-map') as LyraMap;
    const bareSeam = bare['session'] as unknown as typeof seam;
    bareSeam.controls.syncSceneConfiguration();
    bareSeam.resources.syncImageProvider();
    bareSeam.controls.syncControls();
    bareSeam.camera.syncHash();
    bareSeam.camera.applyPendingCommand();
    bareSeam.camera.applyPendingFit();
    bareSeam.paint.refreshThemePaintBatch();
    bareSeam.state.flushFeatureState();
    bareSeam.fill.applyChoropleth();
    bareSeam.fill.syncNoDataOutline({}, 'x');
    bareSeam.layers.applyDataLayers();
    bareSeam.symbols.applyClusterLayers('x', {}, {});
    bareSeam.symbols.paintClusterLayers('x', {}, {});
    bareSeam.symbols.applyHeatmapLayer('x', {});
    bareSeam.symbols.paintHeatmapLayer('x', {});
    bareSeam.layers.removeDataLayer('x');
    bareSeam.markers.apply();
    bareSeam.pointer.pickMapCenter();
    bareSeam.pointer.activateMapCenter();
    bareSeam.pointer.refreshKeyboardReadout(peer);
    bareSeam.layers.applyDataLayerOrder([], () => true);
    expect(bareSeam.state.mapStateDefinitions({ sources: [], layers: [] })).to.deep.equal([]);
  });

  it('covers basemap order rollback, external canvas redrawRevision, overlay ID collision, style swap pointImages cleanup, and zoom-limit guards', async () => {
    const { element, peer } = await mountMap();
    // Add a second basemap layer so basemap ordering has a real move to attempt and roll back.
    peer.layers.set('base-roads', { id: 'base-roads', type: 'line', source: 'base-vec', 'source-layer': 'roads' });
    peer.order.push('base-roads');
    // Re-capture style catalog by firing style.load after adding base-roads.
    peer.fire('style.load');
    await element.updateComplete;

    // External canvas data layer with redrawRevision (line 8666) + point image on a GeoJSON layer.
    const canvasSource = document.createElement('canvas');
    canvasSource.width = 16;
    canvasSource.height = 16;
    element.dataLayers = [
      { sourceId: 'photos', geojson: SAMPLE_POINTS, point: { image: { field: 'iconUrl' } } },
      {
        kind: 'canvas',
        sourceId: 'radar',
        canvas: canvasSource,
        coordinates: [[-10, 10], [10, 10], [10, -10], [-10, -10]],
        redrawRevision: 2,
      },
    ];
    await element.updateComplete;
    await waitUntil(() => !element['session'].resources.preparingFeatures);
    peer.idle = true;
    peer.fire('idle');
    await element.whenIdle();

    // Theme paint batch while preparingFeatures is true clears appliedLayerPaintKeys (lines 7434-7436).
    const seam = element['session'] as unknown as {
      resources: { preparingFeatures: boolean; };
      paint: { refreshThemePaintBatch(): void; };
      camera: { applyZoomLimits(): void; };
    };
    seam.resources.preparingFeatures = true;
    seam.paint.refreshThemePaintBatch();
    seam.resources.preparingFeatures = false;

    // Style swap clears pointImages (line 7192) and clears old layers cleanly.
    element.mapStyle = { ...GLYPH_STYLE, name: 'Swapped' };
    await element.updateComplete;
    await element.whenStyleReady();

    // Basemap ordering rollback when moveLayer throws on the move (lines 8401-8425).
    const { element: orderEl, peer: orderPeer } = await mountMap();
    let moveCount = 0;
    const origMove = orderPeer.moveLayer.bind(orderPeer);
    orderPeer.moveLayer = (id: string, before?: string) => {
      moveCount += 1;
      if (moveCount === 1) throw new Error('moveLayer boom');
      origMove(id, before);
    };
    orderEl.styleOverrides = [{ layerId: 'base-b', before: 'base-a' }];
    await orderEl.updateComplete;
    await waitUntil(() => moveCount > 0, 'moveLayer attempted');
    orderPeer.moveLayer = origMove;
    expect(moveCount).to.be.greaterThan(0);

    // Zoom limits on a peer whose setMinZoom is removed (line 5125) and when zoom already equals shown.zoom (line 5145).
    const { element: el2, peer: peer2 } = await mountMap();
    el2.zoom = 5;
    peer2.zoom = 5;
    el2.minZoom = 3;
    el2.maxZoom = 12;
    await el2.updateComplete;
    (peer2 as unknown as { setMinZoom?: unknown }).setMinZoom = undefined;
    el2.minZoom = 4;
    await el2.updateComplete;
    expect(el2.zoom).to.equal(5);
  });
});
