import { expect, fixture, fixtureCleanup, html, waitUntil } from '@open-wc/testing';
import '../../lr-input.js';
import { getWorkerUrl, setWorkerUrl } from '@aceshooting/lyra-map';
import { sendKeys } from '@web/test-runner-commands';
import {
  ControlMapEngine,
  FakeAttributionControl,
  installMapTestEnv,
} from '../../../../test/map-test-harness.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { requireWebgl2 } from '../../../../test/webgl2.js';
import { deepActiveElementIn } from '../../../internal/active-element.js';
import { LyraMap, LYRA_MAP_EMPTY_STYLE, type LyraMapMarkerActivationDetail } from '../../lr-map.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';

// A press that fails mid-test must not leave the pointer down or hovering for the next test.
afterEach(() => resetMouse());
void LyraMap;

/** Mirrors the peer popup: opening appends it to the map and focuses its first control. */
class FakePopup {
  readonly options: { focusAfterOpen?: boolean };
  private readonly handlers = new Map<string, (() => void)[]>();
  private container?: HTMLElement;
  private map?: PopupMap;
  private text = '';
  constructor(options: Record<string, unknown> = {}) { this.options = { focusAfterOpen: true, ...options }; }
  setHTML(value: string): this { this.text = value; return this; }
  setText(value: string): this { this.text = value; return this; }
  setLngLat(): this { return this; }
  on(type: string, listener: () => void): this { this.handlers.set(type, [...this.handlers.get(type) ?? [], listener]); return this; }
  isOpen(): boolean { return this.map !== undefined; }
  getElement(): HTMLElement | undefined { return this.container; }
  addTo(map: PopupMap): this {
    this.map = map;
    const container = document.createElement('div');
    container.className = 'maplibregl-popup';
    const content = document.createElement('div');
    content.className = 'maplibregl-popup-content';
    content.textContent = this.text;
    const close = document.createElement('button');
    close.className = 'maplibregl-popup-close-button';
    content.append(close); container.append(content);
    (map.options['container'] as HTMLElement).append(container);
    this.container = container;
    if (this.options.focusAfterOpen) close.focus();
    for (const listener of this.handlers.get('open') ?? []) listener();
    return this;
  }
  remove(): this {
    this.container?.remove(); this.container = undefined; this.map = undefined;
    for (const listener of this.handlers.get('close') ?? []) listener();
    return this;
  }
}

/** Where each marker element was last placed. */
const markerPositions = new WeakMap<HTMLElement, unknown>();

/** Mirrors the peer marker: keypress and the map container's click toggle the bound popup. */
class FakeMarker {
  readonly element = document.createElement('div');
  private popup?: FakePopup;
  private map?: PopupMap;
  constructor() { this.element.className = 'maplibregl-marker'; }
  setLngLat(position: unknown): this { markerPositions.set(this.element, position); return this; }
  setPopup(popup?: FakePopup): this { this.popup = popup; return this; }
  getPopup(): FakePopup | undefined { return this.popup; }
  getElement(): HTMLElement { return this.element; }
  addTo(map: PopupMap): this {
    this.map = map;
    const container = map.options['container'] as HTMLElement;
    container.append(this.element);
    this.element.addEventListener('keypress', event => {
      if (event.code === 'Space' || event.code === 'Enter') this.togglePopup();
    });
    container.addEventListener('click', event => {
      if (this.popup && this.element.contains(event.target as Node)) this.togglePopup();
    });
    return this;
  }
  togglePopup(): this {
    if (!this.popup || !this.map) return this;
    if (this.popup.isOpen()) this.popup.remove(); else this.popup.addTo(this.map);
    return this;
  }
  remove(): void { this.popup?.remove(); this.element.remove(); }
}

class PopupMap extends ControlMapEngine {
  static override initialReady = true;
  setPadding(): void {}
}

let restoreEnv: (() => void) | undefined;
const settle = async () => {
  for (let frame = 0; frame < 3; frame++) await new Promise(resolve => requestAnimationFrame(resolve));
  await new Promise(resolve => setTimeout(resolve, 20));
};
const active = () => deepActiveElementIn(document);

async function mount(onActivate?: (event: CustomEvent<LyraMapMarkerActivationDetail>, input: HTMLInputElement) => void) {
  const wrapper = await fixture<HTMLDivElement>(html`<div><input aria-label="Rename"></div>`);
  const input = wrapper.querySelector('input')!;
  const element = document.createElement('lr-map') as LyraMap;
  element.engine = 'maplibre'; element.initialization = 'eager'; element.mapStyle = LYRA_MAP_EMPTY_STYLE;
  element.style.cssText = 'inline-size:400px;block-size:300px'; element.controls = { attribution: false };
  (element as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => ({
    Map: PopupMap, AttributionControl: FakeAttributionControl, Marker: FakeMarker, Popup: FakePopup,
  });
  const events: CustomEvent<LyraMapMarkerActivationDetail>[] = [];
  element.addEventListener('lr-map-marker-activate', event => {
    events.push(event);
    onActivate?.(event, input);
  });
  wrapper.append(element);
  await waitUntil(() => element.map !== undefined); await element.updateComplete;
  (element.map as unknown as PopupMap).fire('load'); await element.updateComplete;
  element.markers = [{ id: 'station', lngLat: [6.13, 49.61], label: 'Station' }];
  await element.updateComplete;
  const marker = await waitUntil(() => element.shadowRoot!.querySelector<HTMLElement>('.maplibregl-marker'))
    .then(() => element.shadowRoot!.querySelector<HTMLElement>('.maplibregl-marker')!);
  const popup = () => element.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]');
  return { element, input, marker, events, popup };
}

describe('lr-map marker activation and popup focus', () => {
  it('writes no marker attribute when only the position changes, and activates with the new position', async () => {
    const { element, marker, events } = await mount();
    const before = [...marker.attributes].map(attribute => `${attribute.name}=${attribute.value}`);
    const records: MutationRecord[] = [];
    const observer = new MutationObserver(delivered => { records.push(...delivered); });
    observer.observe(marker, { attributes: true, subtree: true, childList: true });
    const next = { id: 'station', lngLat: [7, 50] as [number, number], label: 'Station' };
    element.markers = [next];
    await element.updateComplete;
    records.push(...observer.takeRecords());
    expect(records.map(record => record.attributeName ?? record.type)).to.deep.equal([]);
    expect(markerPositions.get(marker)).to.deep.equal([7, 50]);
    observer.disconnect();
    expect([...marker.attributes].map(attribute => `${attribute.name}=${attribute.value}`)).to.deep.equal(before);
    marker.click();
    expect(events[0]!.detail.lngLat).to.deep.equal([7, 50]);
    expect(events[0]!.detail.marker.lngLat).to.deep.equal([7, 50]);
  });

  it('updates marker presentation and activation without reprojecting a stationary marker', async () => {
    const { element, marker, events, popup } = await mount();
    const position = markerPositions.get(marker);
    expect(position).to.deep.equal([6.13, 49.61]);
    element.markers = [{ id: 'station', lngLat: [6.13, 49.61], label: 'Depot', color: 'red' }];
    await element.updateComplete;
    expect(markerPositions.get(marker)).to.equal(position);
    expect(marker.getAttribute('aria-label')).to.equal('Depot');
    marker.click();
    expect(popup()?.textContent).to.equal('Depot');
    expect(events[0]!.detail.marker.color).to.equal('red');
  });

  it('updates the name and the selection of a marker that moves at the same time', async () => {
    const { element, marker } = await mount();
    element.markers = [{ id: 'station', lngLat: [7, 50], label: 'Depot' }];
    element.selectedMarkerId = 'station';
    await element.updateComplete;
    expect(marker.getAttribute('aria-label')).to.equal('Depot');
    expect(marker.getAttribute('aria-current')).to.equal('location');
    element.markers = [{ id: 'station', lngLat: [8, 51], label: 'Depot' }];
    element.selectedMarkerId = '';
    await element.updateComplete;
    expect(marker.hasAttribute('aria-current')).to.equal(false);
    element.markers = [{ id: 'station', lngLat: [9, 52], label: 'Depot' }];
    element.selectedMarkerId = 'station';
    await element.updateComplete;
    expect(marker.getAttribute('aria-current')).to.equal('location');
  });

  beforeEach(() => {
    restoreEnv = installMapTestEnv();
  });
  afterEach(() => {
    fixtureCleanup();
    restoreEnv?.();
    restoreEnv = undefined;
  });

  it('keeps explicit marker selection independent from focus, activation and data refresh', async () => {
    const h = await mount();
    const engine = h.element.map as unknown as PopupMap;
    const center = { ...engine.getCenter() };
    const zoom = engine.getZoom();
    const other = { id: 'other', lngLat: [4, 5] as const };
    h.element.dir = 'rtl';
    h.element.markers = [...h.element.markers, other, { lngLat: [6, 7] }];
    await h.element.updateComplete;
    expect(h.marker.hasAttribute('aria-current')).to.equal(false);
    await focusByKeyboard(h.input);
    h.element.setAttribute('selected-marker-id', ' station ');
    await h.element.updateComplete;
    expect(h.marker.getAttribute('aria-current')).to.equal('location');
    expect(getComputedStyle(h.marker, '::after').borderTopStyle).to.equal('solid');
    expect(active() === h.input).to.equal(true);
    expect(h.element.focusMarker(' other ')).to.equal(true);
    const otherElement = active();
    expect(otherElement === h.marker).to.equal(false);
    expect(h.marker.getAttribute('aria-current')).to.equal('location');
    h.element.markers = [other, { id: 'station', lngLat: [2, 3], color: 'red', label: 'New station' }];
    await h.element.updateComplete;
    expect(h.marker.isConnected).to.equal(true);
    expect(h.marker.getAttribute('aria-label')).to.equal('New station');
    expect(h.marker.getAttribute('aria-current')).to.equal('location');
    expect(active() === otherElement).to.equal(true);
    h.marker.style.display = 'none';
    for (const id of ['', 'missing', 'station']) expect(h.element.focusMarker(id)).to.equal(false);
    expect(active() === otherElement).to.equal(true);
    h.element.selectedMarkerId = 'other';
    await h.element.updateComplete;
    expect(h.marker.hasAttribute('aria-current')).to.equal(false);
    expect(otherElement?.getAttribute('aria-current')).to.equal('location');
    h.element.markers = [];
    await h.element.updateComplete;
    expect(h.element.focusMarker('other')).to.equal(false);
    h.element.markers = [other];
    await h.element.updateComplete;
    expect(h.element.shadowRoot!.querySelector('[aria-current="location"]') !== null).to.equal(true);
    h.element.selectedMarkerId = '';
    await h.element.updateComplete;
    expect(h.element.shadowRoot!.querySelector('[aria-current="location"]') === null).to.equal(true);
    expect(h.events.length).to.equal(0);
    expect(h.popup() === null).to.equal(true);
    expect(engine.getCenter()).to.deep.equal(center);
    expect(engine.getZoom()).to.equal(zoom);
  });

  it('keeps the selection ring visible in forced colors without moving focus', async () => {
    const h = await mount();
    await focusByKeyboard(h.input);
    await setForcedColors('active');
    try {
      h.element.selectedMarkerId = 'station';
      await h.element.updateComplete;
      const ring = getComputedStyle(h.marker, '::after');
      expect(ring.borderTopStyle).to.equal('solid');
      expect(parseFloat(ring.borderTopWidth)).to.be.greaterThan(0);
      expect(active() === h.input).to.equal(true);
    } finally {
      await setForcedColors('none');
    }
  });

  it('opens the popup and focuses it after an unprevented keyboard activation', async () => {
    const h = await mount();
    await focusByKeyboard(h.marker);
    await sendKeys({ press: 'Enter' });
    expect(h.events.length).to.equal(1);
    expect(h.events[0]!.cancelable).to.equal(true);
    expect(h.events[0]!.defaultPrevented).to.equal(false);
    await settle();
    expect(h.popup() !== null).to.equal(true);
    expect(h.marker.getAttribute('aria-expanded')).to.equal('true');
    expect(active() === h.popup()!.querySelector('[part~="popup-close-button"]')).to.equal(true);
  });

  it('toggles the popup once per Enter or Space', async () => {
    const h = await mount();
    await focusByKeyboard(h.marker);
    await sendKeys({ press: 'Space' });
    h.marker.dispatchEvent(new KeyboardEvent('keypress', { key: ' ', code: 'Space', bubbles: true }));
    expect(h.popup() !== null).to.equal(true);
    await focusByKeyboard(h.marker);
    await sendKeys({ press: 'Enter' });
    h.marker.dispatchEvent(new KeyboardEvent('keypress', { key: 'Enter', code: 'Enter', bubbles: true }));
    await settle();
    expect(h.events.length).to.equal(2);
    expect(h.popup() === null).to.equal(true);
    expect(h.marker.getAttribute('aria-expanded')).to.equal('false');
  });

  it('keeps the popup closed and focus on the marker when the activation is canceled', async () => {
    const h = await mount(event => event.preventDefault());
    await focusByKeyboard(h.marker);
    for (const key of ['Enter', 'Space']) await sendKeys({ press: key });
    await settle();
    expect(h.events.length).to.equal(2);
    expect(h.events.every(event => event.defaultPrevented)).to.equal(true);
    expect(h.popup() === null).to.equal(true);
    expect(h.marker.getAttribute('aria-expanded')).to.equal('false');
    expect(active() === h.marker).to.equal(true);
  });

  it('keeps focus on a host control focused inside the activation listener', async () => {
    const h = await mount((_event, input) => input.focus());
    await focusByKeyboard(h.marker);
    await sendKeys({ press: 'Enter' });
    await settle();
    expect(active() === h.input).to.equal(true);
    expect(h.popup() !== null, 'the unprevented popup still opens').to.equal(true);
    expect(h.marker.getAttribute('aria-expanded')).to.equal('true');
  });

  for (const source of ['pointer', 'keyboard'] as const) {
    it(`preserves focus inside a newly rendered field after ${source} activation`, async () => {
      const h = await mount();
      const field = document.createElement('lr-input');
      field.label = 'Rename station';
      h.element.addEventListener('lr-map-marker-activate', () => {
        h.element.after(field);
        void field.updateComplete.then(() => field.focus());
      });
      if (source === 'keyboard') {
        await focusByKeyboard(h.marker);
        await sendKeys({ press: 'Enter' });
      } else {
        h.marker.style.cssText = 'position: absolute; inset: 20px auto auto 20px; width: 30px; height: 30px;';
        const box = h.marker.getBoundingClientRect();
        await sendMouse({ type: 'click', position: [Math.floor(box.x + box.width / 2), Math.floor(box.y + box.height / 2)] });
      }
      await settle();
      expect(h.events.length).to.equal(1);
      expect(h.popup() !== null).to.equal(true);
      expect(active() === field.shadowRoot!.querySelector('input')).to.equal(true);
    });
  }

  it('keeps a host focus move and a cancel for pointer activation', async () => {
    const moved = await mount((_event, input) => input.focus());
    moved.marker.click();
    await settle();
    expect(active() === moved.input).to.equal(true);
    expect(moved.popup() !== null).to.equal(true);
    fixtureCleanup();
    const canceled = await mount(event => event.preventDefault());
    canceled.marker.click();
    await settle();
    expect(canceled.popup() === null).to.equal(true);
    const vetoedClick = new MouseEvent('click', { bubbles: true, composed: true, cancelable: true });
    vetoedClick.preventDefault();
    canceled.marker.dispatchEvent(vetoedClick);
    expect(canceled.events.length, 'a click canceled before activation does not activate').to.equal(1);
    expect(canceled.popup() !== null, 'and leaves the peer toggle untouched').to.equal(true);
  });
});

describe('lr-map marker activation on the real engine', () => {
  let previousWorkerUrl: string;
  beforeEach(() => {
    previousWorkerUrl = getWorkerUrl();
    setWorkerUrl(new URL('/__lyra-map-worker__/worker.mjs', location.origin).href);
  });
  afterEach(() => { fixtureCleanup(); setWorkerUrl(previousWorkerUrl); });

  for (const engine of ['maplibre', 'modular'] as const) {
    it(`preserves the ${engine} pin and its paint precedence through color changes`, async function () {
      requireWebgl2.call(this);
      const wrapper = await fixture<HTMLDivElement>(html`<div>
        <style>.test-pin-paint::part(marker) { color: rgb(1, 2, 3) !important; }</style>
        <lr-map class="test-pin-paint" .engine=${engine} .mapStyle=${LYRA_MAP_EMPTY_STYLE}></lr-map>
      </div>`);
      const el = wrapper.querySelector<LyraMap>('lr-map')!;
      await waitUntil(() => el.map != null, 'map never initialized', { timeout: 4000 });
      (el.map as unknown as { fire(type: string): void }).fire('load');
      el.markers = [{ id: 'a', lngLat: [0, 0] }];
      await el.updateComplete;
      const marker = el.shadowRoot!.querySelector<HTMLElement>('.maplibregl-marker')!;
      const pin = marker.querySelector<SVGElement>('[fill="currentColor"]')!;
      for (const [color, expected] of [
        [undefined, 'rgb(1, 2, 3)'], ['invalid-color', 'rgb(63, 177, 206)'],
        ['currentColor', 'rgb(1, 2, 3)'], ['red', 'rgb(255, 0, 0)'], [undefined, 'rgb(1, 2, 3)'],
      ] as const) {
        el.markers = [{ id: 'a', lngLat: [0, 0], color }];
        await el.updateComplete;
        expect(pin.isConnected).to.equal(true);
        expect(getComputedStyle(pin).fill).to.equal(expected);
      }
    });
  }

  for (const engine of ['maplibre', 'modular'] as const) it(`honors cancel and host focus moves on ${engine}`, async function () {
    requireWebgl2.call(this);
    let mode: 'default' | 'cancel' | 'focus' = 'cancel';
    const wrapper = await fixture<HTMLDivElement>(html`<div><input aria-label="Rename">
      <lr-map engine=${engine} style="inline-size:400px;block-size:300px"></lr-map></div>`);
    const input = wrapper.querySelector('input')!;
    const el = wrapper.querySelector('lr-map') as LyraMap;
    el.addEventListener('lr-map-marker-activate', event => {
      if (mode === 'cancel') event.preventDefault();
      else if (mode === 'focus') input.focus();
    });
    el.mapStyle = LYRA_MAP_EMPTY_STYLE;
    await waitUntil(() => el.map != null, 'map never initialized', { timeout: 5000 });
    (el.map as unknown as { fire(type: string): void }).fire('load');
    el.markers = [{ id: 'station', lngLat: [0, 0], label: 'Station' }];
    await el.updateComplete;
    const marker = await waitUntil(() => el.shadowRoot!.querySelector<HTMLElement>('.maplibregl-marker'))
      .then(() => el.shadowRoot!.querySelector<HTMLElement>('.maplibregl-marker')!);
    const popup = () => el.shadowRoot!.querySelector('.maplibregl-popup');

    await focusByKeyboard(marker);
    await sendKeys({ press: 'Enter' }); await settle();
    expect(popup() === null).to.equal(true);
    expect(active() === marker).to.equal(true);

    mode = 'focus';
    await sendKeys({ press: 'Enter' }); await settle();
    expect(popup() !== null).to.equal(true);
    expect(active() === input).to.equal(true);

    mode = 'default';
    await focusByKeyboard(marker);
    await sendKeys({ press: 'Enter' }); await settle();
    expect(popup() === null, 'Enter closes the open popup exactly once').to.equal(true);
    await sendKeys({ press: 'Enter' }); await settle();
    expect(popup() !== null).to.equal(true);
    expect(popup()!.contains(active())).to.equal(true);

    await focusByKeyboard(marker);
    await sendKeys({ press: 'Enter' });
    const field = document.createElement('lr-input');
    field.label = 'Rename station';
    el.addEventListener('lr-map-marker-activate', () => {
      el.after(field);
      void field.updateComplete.then(() => field.focus());
    }, { once: true });
    const box = marker.getBoundingClientRect();
    await sendMouse({ type: 'click', position: [Math.floor(box.x + box.width / 2), Math.floor(box.y + box.height / 2)] });
    await settle();
    expect(popup() !== null).to.equal(true);
    expect(active() === field.shadowRoot!.querySelector('input')).to.equal(true);
  });
});
