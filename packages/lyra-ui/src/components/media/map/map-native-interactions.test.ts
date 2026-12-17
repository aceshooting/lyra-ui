import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { twoFrames } from '../../../../test/frames.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { centerPixel, clickCanvas, color, geometry, localStyle, mount, overlays, peer, setupNativeMap } from '../../../../test/map-native-fixtures.js';
import { LyraMap } from '../../lr-map.js';
import type { LyraMapPickDetail, LyraMapDrawingSnapshot, LyraMapInteractionDetail, LyraMapPointerDetail } from './map.class.js';

async function click(element: HTMLElement): Promise<void> {
  const box = element.getBoundingClientRect();
  await sendMouse({ type: 'click', position: [Math.round(box.left + box.width / 2), Math.round(box.top + box.height / 2)] });
}
function button(el: LyraMap, part: string): HTMLButtonElement {
  const result = el.shadowRoot!.querySelector<HTMLButtonElement>(`[part~="${part}"]`);
  expect(result !== null).to.equal(true); return result!;
}
async function keyboardAction(el: LyraMap, part: string): Promise<void> {
  const target = button(el, part); await waitUntil(() => !target.disabled);
  await focusByKeyboard(target); await sendKeys({ press: 'Enter' }); await el.updateComplete;
}

describe('lr-map actual modular companion integration', function () {
  this.timeout(45000);
  const cleanup = setupNativeMap();
  afterEach(async () => {
    try { await resetMouse(); } finally { cleanup(); }
  });

  it('M01 settles real controls and camera hash ownership across reconnect', async () => {
    const originalUrl = location.href, originalState = history.state;
    let el: LyraMap | undefined;
    try {
      history.replaceState(originalState, '', `${location.pathname}${location.search}#unrelated=preserved`);
      const mounted = await mount(map => { map.controls = { navigation: true }; map.hash = 'nativeMap'; }); el = mounted.el;
      color(await centerPixel(el), [255, 0, 0, 255]);
      const oldMap = el.map!, oldCanvas = oldMap.getCanvas();
      const zoom = el.zoom; const moved = oneEvent(el, 'lr-map-view-change');
      await click(button(el, 'zoom-in')); const detail = (await moved).detail; await el.whenIdle();
      expect(detail.source).to.equal('user'); expect(el.zoom).to.be.greaterThan(zoom);
      expect(Math.abs(el.zoom - oldMap.getZoom()) < 0.001).to.equal(true);
      const fragment = new URLSearchParams(location.hash.slice(1));
      expect(fragment.get('unrelated')).to.equal('preserved'); expect(fragment.has('nativeMap')).to.equal(true);
      expect(Number(fragment.get('nativeMap')!.split('/')[0])).to.be.closeTo(el.zoom, 0.001);
      el.remove(); await Promise.resolve(); expect(oldCanvas.isConnected).to.equal(false); expect(el.map).to.equal(undefined);
      history.replaceState(originalState, '', `${location.pathname}${location.search}#unrelated=preserved&nativeMap=4/0/0`);
      const loaded = oneEvent(el, 'lr-map-load'); mounted.wrapper.append(el); await loaded; await el.whenIdle();
      expect(el.map === oldMap).to.equal(false); expect(el.zoom).to.be.closeTo(4, 0.001);
      expect(el.shadowRoot!.querySelectorAll('[part~="navigation"]').length).to.equal(1);
    } finally { el?.remove(); history.replaceState(originalState, '', originalUrl); }
  });

  it('M02 highlights typed feature identity, distinguishes coordinate picking and retires replaced state', async () => {
    const data = geometry(); const { el } = await mount(map => { map.overlays = overlays(data); });
    const target = { origin: 'overlay' as const, source: 'local-area', id: 7 };
    color(await centerPixel(el), [255, 0, 0, 255]);
    expect(el.setFeatureState(target, { selected: true })).to.equal(true); await el.whenIdle();
    expect(el.getFeatureState(target)).to.deep.equal({ selected: true }); color(await centerPixel(el), [0, 0, 255, 255]);
    el.pickMode = true; await el.updateComplete;
    const picks: LyraMapPickDetail[] = []; el.addEventListener('lr-map-pick', event => picks.push(event.detail));
    const picked = oneEvent(el, 'lr-map-pick'); await clickCanvas(el); const detail = (await picked).detail;
    expect(detail.trigger).to.equal('pointer'); expect(detail.hit?.id).to.equal(7);
    expect(detail.hit?.source).to.equal('local-area'); expect(detail.hit?.origin).to.equal('overlay'); expect(picks.length).to.equal(1);
    const background = oneEvent(el, 'lr-map-pick'); await clickCanvas(el, 0.08, 0.15);
    expect((await background).detail.hit).to.equal(undefined); expect(picks.length).to.equal(2);
    const centered = oneEvent(el, 'lr-map-pick'); await keyboardAction(el, 'pick-center'); const center = (await centered).detail;
    expect(center.trigger).to.equal('keyboard'); expect(center.hit).to.equal(undefined);
    expect(center.lngLat[0]).to.be.closeTo(0, 0.001); expect(center.lngLat[1]).to.be.closeTo(0, 0.001);
    el.mapStyle = localStyle(); await el.updateComplete; await el.whenIdle();
    expect(el.getFeatureState(target)).to.deep.equal({ selected: true }); color(await centerPixel(el), [0, 0, 255, 255]);
    const source = peer(el).getSource('local-area'); expect(source !== undefined).to.equal(true);
    const updated = geometry(); updated.features[0]!.properties.name = 'Updated local area';
    el.overlays = overlays(updated); await el.updateComplete; await el.whenIdle();
    expect(peer(el).getSource('local-area') === source).to.equal(true);
    expect(el.getFeatureState(target)).to.equal(undefined); color(await centerPixel(el), [255, 0, 0, 255]);
    expect(el.setFeatureState(target, { selected: true })).to.equal(true); await el.whenIdle();
    color(await centerPixel(el), [0, 0, 255, 255]);
    el.overlays = overlays(geometry(8)); await el.updateComplete; await el.whenIdle();
    expect(peer(el).getSource('local-area') === source).to.equal(true);
    expect(el.getFeatureState(target)).to.equal(undefined); color(await centerPixel(el), [255, 0, 0, 255]);
  });

  it('M03 draws through real center controls and restores native gestures after complete and cancel', async () => {
    const { el } = await mount(); const map = peer(el);
    const baseline = map.getStyle().layers.map(layer => layer.id).sort(); const doubleClick = map.doubleClickZoom.isEnabled();
    el.drawMode = 'line'; await el.updateComplete;
    await waitUntil(() => !button(el, 'drawing-add').disabled); expect(map.doubleClickZoom.isEnabled()).to.equal(false);
    for (const center of [[-1, 0], [0, 0], [1, 1]] as const) {
      expect(el.jumpTo({ center })).to.equal(true); await el.whenIdle(); await keyboardAction(el, 'drawing-add'); await el.whenIdle();
    }
    expect(map.getStyle().layers.length).to.be.greaterThan(baseline.length);
    await keyboardAction(el, 'drawing-undo'); await el.whenIdle();
    const completed = oneEvent(el, 'lr-map-draw-complete'); await keyboardAction(el, 'drawing-complete');
    const detail = (await completed).detail as LyraMapDrawingSnapshot;
    expect(detail.phase).to.equal('completed'); expect(detail.geometry?.type).to.equal('LineString');
    expect(detail.vertices).to.deep.equal([[-1, 0], [0, 0]]); expect(detail.metrics!.length).to.be.closeTo(111195, 100);
    expect(Object.isFrozen(detail) && Object.isFrozen(detail.vertices) && Object.isFrozen(detail.vertices[0])).to.equal(true);
    await el.whenIdle(); expect(map.getStyle().layers.map(layer => layer.id).sort()).to.deep.equal(baseline);
    expect(map.doubleClickZoom.isEnabled()).to.equal(doubleClick);
    el.drawMode = 'polygon'; await el.updateComplete; await waitUntil(() => !button(el, 'drawing-add').disabled);
    await keyboardAction(el, 'drawing-add');
    const escaped = oneEvent(el, 'lr-map-draw-cancel'); await sendKeys({ press: 'Escape' });
    expect((await escaped).detail.reason).to.equal('escape'); expect(el.drawMode).to.equal('none');
    expect(map.doubleClickZoom.isEnabled()).to.equal(doubleClick);
    el.drawMode = 'line'; await el.updateComplete; await waitUntil(() => !button(el, 'drawing-add').disabled);
    const superseded = oneEvent(el, 'lr-map-draw-cancel'); el.pickMode = true;
    expect((await superseded).detail.reason).to.equal('pick-mode'); await el.updateComplete; await el.whenIdle();
    expect(map.getStyle().layers.map(layer => layer.id).sort()).to.deep.equal(baseline);
    expect(map.doubleClickZoom.isEnabled()).to.equal(doubleClick);
  });

  it('M04 places an RTL anchor inside real boundaries without passive focus and closes once on Escape', async () => {
    const { el, wrapper, outside } = await mount(); wrapper.dir = 'rtl';
    const box = el.getBoundingClientRect(), wrapperBox = wrapper.getBoundingClientRect();
    const boundary = document.createElement('div');
    boundary.style.cssText = `position:absolute;left:${box.left - wrapperBox.left + 12}px;top:${box.top - wrapperBox.top + 12}px;width:${box.width - 24}px;height:${box.height - 24}px;pointer-events:none`;
    wrapper.append(boundary);
    const action = document.createElement('button'); action.slot = 'anchor'; action.textContent = 'Anchor action';
    action.style.cssText = 'inline-size:150px;block-size:44px'; el.append(action);
    el.anchorBoundary = boundary; el.anchorSafeArea = { inlineStart: 80, inlineEnd: 12, blockStart: 12, blockEnd: 12 }; el.anchorClosable = true;
    await focusByKeyboard(outside); el.anchorLngLat = [8, 0]; await el.updateComplete;
    const anchor = el.shadowRoot!.querySelector<HTMLElement>('[part="anchor"]')!;
    await waitUntil(() => !anchor.hidden && anchor.style.left !== '' && getComputedStyle(anchor).visibility !== 'hidden' && anchor.getBoundingClientRect().width > 0, 'Real projected anchor is placed');
    expect(document.activeElement === outside).to.equal(true);
    const first = anchor.getBoundingClientRect(), mapBox = el.getBoundingClientRect(), clip = boundary.getBoundingClientRect();
    expect(first.left).to.be.at.least(clip.left - 1); expect(first.right).to.be.at.most(clip.right + 1);
    expect(first.right).to.be.at.most(mapBox.right - 80 - 7);
    expect(first.top).to.be.at.least(clip.top - 1); expect(first.bottom).to.be.at.most(clip.bottom + 1);
    expect(el.jumpTo({ center: [6, 0] })).to.equal(true); await el.whenIdle();
    await waitUntil(() => Math.abs(anchor.getBoundingClientRect().left - first.left) > 10, 'Anchor follows native projection');
    expect(el.focusAnchor()).to.equal(true); expect(document.activeElement === action).to.equal(true);
    let count = 0; el.addEventListener('lr-map-anchor-close', () => { count++; });
    const closed = oneEvent(el, 'lr-map-anchor-close'); await sendKeys({ press: 'Escape' });
    expect((await closed).detail.reason).to.equal('escape'); await el.updateComplete;
    expect(anchor.hidden).to.equal(true); expect(document.activeElement === outside).to.equal(true);
    expect(el.closeAnchor()).to.equal(false); expect(count).to.equal(1);
  });

  it('M06 defers visible construction, admits eager and idle, and retires disconnected admission', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="position:absolute;left:-10000px;top:0;width:480px;height:360px"></div>`);
    const el = document.createElement('lr-map') as LyraMap;
    el.style.cssText = 'inline-size:480px;block-size:360px'; el.mapStyle = localStyle(); el.engine = 'modular';
    let loads = 0; el.addEventListener('lr-map-load', () => { loads++; });
    expect(el.initialization).to.equal('visible');
    expect(await LyraMap.preload('modular')).to.equal(true); expect(el.map).to.equal(undefined);
    wrapper.append(el); await el.updateComplete;
    await new Promise<void>(resolve => {
      const observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.target === el && !entry.isIntersecting)) { observer.disconnect(); resolve(); }
      }); observer.observe(el);
    });
    expect(el.map).to.equal(undefined); expect(loads).to.equal(0);
    el.remove(); el.initialization = 'idle'; await Promise.resolve(); wrapper.append(el); el.remove();
    await el.updateComplete;
    await new Promise<void>(resolve => {
      if (typeof window.requestIdleCallback === 'function') window.requestIdleCallback(() => resolve(), { timeout: 1500 });
      else window.setTimeout(resolve, 0);
    });
    expect(el.map).to.equal(undefined); expect(loads).to.equal(0);
    el.initialization = 'eager'; const eager = oneEvent(el, 'lr-map-load'); wrapper.append(el); await eager; await el.whenIdle();
    const first = el.map!, canvas = first.getCanvas(); expect(loads).to.equal(1);
    el.remove(); await Promise.resolve(); expect(canvas.isConnected).to.equal(false); expect(el.map).to.equal(undefined);
    el.initialization = 'idle'; const idle = oneEvent(el, 'lr-map-load'); wrapper.append(el); await idle; await el.whenIdle();
    expect(el.map === first).to.equal(false); expect(loads).to.equal(2);
    expect(el.shadowRoot!.querySelectorAll('canvas.maplibregl-canvas').length).to.equal(1);
  });

  it('M07 edits a completed drawing through real vertex dragging and keyboard handles without moving the camera', async () => {
    const { el } = await mount(), map = peer(el);
    const baseline = Object.keys(map.getStyle().sources).sort(), pan = map.dragPan.isEnabled(), zoom = map.doubleClickZoom.isEnabled();
    el.drawMode = 'line'; await el.updateComplete; await waitUntil(() => !button(el, 'drawing-add').disabled);
    for (const center of [[-2, 0], [2, 1]] as const) { el.jumpTo({ center }); await el.whenIdle(); await keyboardAction(el, 'drawing-add'); }
    const done = oneEvent(el, 'lr-map-draw-complete'); await keyboardAction(el, 'drawing-complete');
    const original = (await done).detail as LyraMapDrawingSnapshot; await el.whenIdle();
    expect(Object.keys(map.getStyle().sources).sort()).to.deep.equal(baseline);
    el.jumpTo({ center: [0, 0] }); await el.whenIdle();
    expect(el.editDrawing(original)).to.equal(true); await el.whenIdle(); await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="drawing-vertex"]').length === 2);
    const retainedSources = Object.keys(map.getStyle().sources).sort(), camera = { ...map.getCenter() };
    const changes: LyraMapDrawingSnapshot[] = []; let completions = 0;
    el.addEventListener('lr-map-draw-change', event => { changes.push((event as CustomEvent<LyraMapDrawingSnapshot>).detail); });
    el.addEventListener('lr-map-draw-complete', () => { completions++; });
    const handle = button(el, 'drawing-vertex'), rect = handle.getBoundingClientRect();
    const x = Math.round(rect.left + rect.width / 2), y = Math.round(rect.top + rect.height / 2);
    await sendMouse({ type: 'move', position: [x, y] }); await sendMouse({ type: 'down' });
    expect(map.dragPan.isEnabled()).to.equal(false);
    try { await sendMouse({ type: 'move', position: [x + 12, y + 6] }); await sendMouse({ type: 'move', position: [x + 24, y + 12] }); }
    finally { await sendMouse({ type: 'up' }); }
    await waitUntil(() => changes.length > 0); await el.whenIdle();
    const dragged = changes.at(-1)!;
    expect(dragged.phase).to.equal('completed'); expect(dragged.vertices[0]).not.to.deep.equal(original.vertices[0]);
    expect(dragged.geometry?.type).to.equal('LineString'); expect(dragged.metrics!.length).not.to.equal(original.metrics!.length);
    expect(Object.isFrozen(dragged) && Object.isFrozen(dragged.metrics) && Object.isFrozen(dragged.geometry)).to.equal(true);
    expect(map.getCenter().lng).to.be.closeTo(camera.lng, 1e-9); expect(map.getCenter().lat).to.be.closeTo(camera.lat, 1e-9);
    expect(map.dragPan.isEnabled()).to.equal(pan); expect(completions).to.equal(0);
    expect(Object.keys(map.getStyle().sources).sort()).to.deep.equal(retainedSources);
    await focusByKeyboard(button(el, 'drawing-vertex')); await sendKeys({ press: 'ArrowUp' }); await el.whenIdle();
    expect(changes.at(-1)!.vertices[0]).not.to.deep.equal(dragged.vertices[0]);
    await keyboardAction(el, 'drawing-complete'); await el.whenIdle();
    expect(completions).to.equal(1); expect(Object.keys(map.getStyle().sources).sort()).to.deep.equal(baseline);
    expect(map.doubleClickZoom.isEnabled()).to.equal(zoom); expect(map.dragPan.isEnabled()).to.equal(pan);
    expect(el.shadowRoot!.querySelector('[part="drawing-vertex"]') === null).to.equal(true);
  });

  it('builds an interaction-initialized map from a real press on its activation button', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size:480px"></div>`);
    const el = document.createElement('lr-map') as LyraMap;
    el.style.cssText = 'inline-size:480px;block-size:360px'; el.engine = 'modular'; el.mapStyle = localStyle();
    el.initialization = 'interaction'; wrapper.append(el);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="initialization-activate"]') !== null);
    // Two frames after the placeholder rendered, interaction mode must still be unconstructed without input.
    await twoFrames(); expect(el.map).to.equal(undefined);
    const loaded = oneEvent(el, 'lr-map-load'); await click(button(el, 'initialization-activate')); await loaded;
    expect(el.map!.getCanvas().getContext('webgl2') !== null).to.equal(true);
  });

  it('closes a polygon on its first vertex, measures it, keeps it across a style swap and edits by keyboard', async () => {
    const { el } = await mount(map => { map.overlays = {}; map.drawingMeasurements = true; }); const map = peer(el);
    const doubleClick = map.doubleClickZoom.isEnabled();
    el.drawMode = 'polygon'; await el.updateComplete; await waitUntil(() => !button(el, 'drawing-add').disabled);
    const box = () => map.getCanvas().getBoundingClientRect();
    const at = async (lngLat: [number, number], type: 'click' | 'move' = 'click') => {
      const point = map.project(lngLat), rect = box();
      await sendMouse({ type, position: [Math.round(rect.left + point.x), Math.round(rect.top + point.y)] }); await el.updateComplete;
    };
    const changes: LyraMapDrawingSnapshot[] = []; el.addEventListener('lr-map-draw-change', event => { changes.push(event.detail); });
    for (const lngLat of [[-4, -4], [4, -4], [4, 4]] as [number, number][]) { await at(lngLat); await waitUntil(() => changes.at(-1)?.vertices.length === changes.length); }
    await at([0, 6], 'move');
    await waitUntil(() => map.getStyle().layers.some(layer => layer.id.endsWith('-preview')), 'rubber band layer');
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="drawing-measurement"]').length === 4, 'measurement labels');
    el.mapStyle = localStyle(); await el.updateComplete; await el.whenIdle();
    expect(el.drawMode).to.equal('polygon'); expect(map.doubleClickZoom.isEnabled()).to.equal(false);
    await waitUntil(() => map.getStyle().layers.some(layer => layer.id.startsWith('lr-drawing-')), 'drawing restored on the new style');
    map.getCanvas().focus(); await sendKeys({ press: 'Backspace' }); await waitUntil(() => changes.at(-1)!.vertices.length === 2);
    await at([4, 4]);
    const completed = oneEvent(el, 'lr-map-draw-complete'); await at([-4, -4]);
    const detail = (await completed).detail as LyraMapDrawingSnapshot;
    expect(detail.geometry?.type).to.equal('Polygon'); expect(detail.vertices.length).to.equal(3); expect(detail.metrics!.area).to.be.greaterThan(1e11);
    await el.whenIdle(); expect(map.doubleClickZoom.isEnabled()).to.equal(doubleClick);
    expect(map.getStyle().layers.some(layer => layer.id.startsWith('lr-drawing-'))).to.equal(false);
    el.drawMode = 'line'; await el.updateComplete; await waitUntil(() => !button(el, 'drawing-add').disabled);
    await at([-2, 0]); await at([2, 0]);
    const line = oneEvent(el, 'lr-map-draw-complete'); map.getCanvas().focus(); await sendKeys({ press: 'Enter' });
    expect(((await line).detail as LyraMapDrawingSnapshot).geometry?.type).to.equal('LineString');
  });

  it('reports frame-throttled pointer positions and hover features with real geometry', async () => {
    const { el } = await mount(); const map = peer(el);
    const enters: LyraMapInteractionDetail[] = []; el.addEventListener('lr-map-feature-enter', event => { enters.push(event.detail); });
    const moved = oneEvent(el, 'lr-map-pointer-move');
    const point = map.project([0, 0]), rect = map.getCanvas().getBoundingClientRect();
    await sendMouse({ type: 'move', position: [Math.round(rect.left + point.x), Math.round(rect.top + point.y)] });
    const detail = (await moved).detail as LyraMapPointerDetail;
    expect(detail.lngLat[0]).to.be.closeTo(0, 0.5); expect(detail.lngLat[1]).to.be.closeTo(0, 0.5);
    expect(detail.point[0]).to.be.closeTo(point.x, 1.5); expect(detail.point[1]).to.be.closeTo(point.y, 1.5);
    await waitUntil(() => enters.length === 1, 'hover enters the overlay feature');
    const feature = enters[0]!.feature!;
    expect(feature.id).to.equal(7); expect(feature.properties).to.deep.equal({ name: 'Local area' });
    expect(feature.geometry?.type).to.equal('Polygon'); expect(Object.isFrozen(feature.geometry)).to.equal(true);
    const left = oneEvent(el, 'lr-map-pointer-leave'); await sendMouse({ type: 'move', position: [2, 2] }); await left;
  });

  it('reports the position of a user-activated real geolocate control', async () => {
    const geolocation = navigator.geolocation;
    const own = Object.getOwnPropertyDescriptor(geolocation, 'getCurrentPosition');
    try {
      Object.defineProperty(geolocation, 'getCurrentPosition', { configurable: true, value(success: PositionCallback) {
        setTimeout(() => success({ coords: { longitude: 1.5, latitude: 2.5, accuracy: 30, altitude: null, altitudeAccuracy: null, heading: null, speed: null,
          toJSON() { return {}; } }, timestamp: Date.now(), toJSON() { return {}; } } as GeolocationPosition), 0);
      } });
      const { el } = await mount(map => { map.controls = { geolocate: true }; });
      await waitUntil(() => el.shadowRoot!.querySelector('[part~="geolocate"]') !== null, 'geolocate control installed');
      const located = oneEvent(el, 'lr-map-geolocate'); await click(button(el, 'geolocate'));
      expect((await located).detail).to.deep.equal({ lngLat: [1.5, 2.5], accuracy: 30 });
    } finally {
      if (own) Object.defineProperty(geolocation, 'getCurrentPosition', own); else Reflect.deleteProperty(geolocation, 'getCurrentPosition');
    }
  });

  it('orders linked native controls, moves focused roots and reconnects in both peers and directions', async () => {
    for (const engine of ['modular', 'maplibre'] as const) for (const direction of ['ltr', 'rtl']) {
      const controls = (position: 'top-right' | 'bottom-left') => ({
        navigation: { position }, scale: { position }, geolocate: { position },
        attribution: { position, compact: true, customAttribution: { label: 'Survey <team>', url: 'https://example.com/credits' } },
      });
      const { el, wrapper } = await mount(map => { map.engine = engine; map.dir = direction; map.controls = controls('bottom-left'); });
      const roots = () => [
        el.shadowRoot!.querySelector<HTMLElement>('[part~="navigation"]'),
        el.shadowRoot!.querySelector<HTMLElement>('[part~="scale"]'),
        el.shadowRoot!.querySelector<HTMLElement>('[part~="geolocate"]')?.closest<HTMLElement>('.maplibregl-ctrl'),
        el.shadowRoot!.querySelector<HTMLElement>('[part~="attribution"]'),
      ];
      try {
        try {
          await waitUntil(() => roots().every(root => root?.isConnected), `${engine}/${direction} controls connected`);
        } catch (error) {
          throw new Error(`Control setup failed: ${JSON.stringify({ engine, direction, connected: roots().map(root => root?.isConnected ?? false),
            nativeControls: [...el.shadowRoot!.querySelectorAll('.maplibregl-ctrl')].map(root => root.className) })}`, { cause: error });
        }
        const assertOrder = () => {
          const boxes = roots().map(root => root!.getBoundingClientRect());
          for (let index = 1; index < boxes.length; index++) expect(boxes[index]!.top).to.be.at.least(boxes[index - 1]!.bottom);
        };
        assertOrder();
        const initial = roots();
        const zoom = button(el, 'zoom-in'); await focusByKeyboard(zoom);
        el.controls = controls('top-right'); await el.updateComplete;
        await waitUntil(() => roots().every(root => root?.parentElement?.classList.contains('maplibregl-ctrl-top-right')));
        expect(roots().every((root, index) => root === initial[index])).to.equal(true);
        expect(el.shadowRoot!.activeElement === zoom).to.equal(true); assertOrder();
        const mapBox = el.getBoundingClientRect(), navBox = roots()[0]!.getBoundingClientRect();
        expect(navBox.left < mapBox.left + mapBox.width / 2).to.equal(direction === 'rtl');
        const attribution = roots()[3] as HTMLDetailsElement;
        const disclosure = button(el, 'attribution-toggle'); await focusByKeyboard(disclosure);
        // Compact native attribution can start expanded. Establish the closed state with the keyboard.
        if (attribution.open) {
          await sendKeys({ press: 'Enter' });
          await waitUntil(() => !attribution.open, 'keyboard closes compact attribution');
        }
        const link = attribution.querySelector<HTMLAnchorElement>('a[href="https://example.com/credits"]')!;
        expect(link !== null).to.equal(true); expect(link.textContent).to.equal('Survey <team>');
        expect(link.target).to.equal('_blank'); expect(link.rel).to.equal('noopener noreferrer');
        expect(roots()[3]!.textContent).to.include('Local test geometry');
        expect(link.getClientRects().length, 'closed attribution hides its link').to.equal(0);
        await sendKeys({ press: 'Enter' });
        await waitUntil(() => attribution.open && link.getBoundingClientRect().width > 0 &&
          link.getBoundingClientRect().height > 0, 'keyboard opens a visible attribution link');
        await sendKeys({ press: 'Tab' });
        expect(el.shadowRoot!.activeElement === link, 'Tab reaches the visible attribution link').to.equal(true);
        el.remove(); const loaded = oneEvent(el, 'lr-map-load'); await Promise.resolve(); wrapper.append(el); await loaded;
        await waitUntil(() => roots().every(root => root?.isConnected));
        for (const part of ['navigation', 'scale', 'geolocate', 'attribution']) expect(el.shadowRoot!.querySelectorAll(`[part~="${part}"]`).length).to.equal(1);
        assertOrder();
      } finally { el.remove(); }
    }
  });
});
