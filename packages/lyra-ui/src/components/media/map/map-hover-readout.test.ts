import { expect, fixtureCleanup, nextFrame, waitUntil } from '@open-wc/testing';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { sendKeys } from '@web/test-runner-commands';
import { AnchorMapEngine, mountMap, restoreMapEnvironment, stubMapEnvironment } from '../../../../test/map-anchors.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraMap, LyraMapHoverReadoutDetail } from '../../lr-map.js';
import { nothing } from 'lit';
import { MapHoverReadout } from './map-hover-readout.js';

function sample(engine: AnchorMapEngine, x: number, y: number, lng = 20, lat = 45): void {
  engine.fire('mousemove', { point: { x, y }, lngLat: { lng, lat } });
}
function readout(map: LyraMap): HTMLElement | null {
  return map.shadowRoot!.querySelector('[part="hover-readout"]');
}

describe('map hover readout', () => {
  beforeEach(stubMapEnvironment);
  afterEach(() => { fixtureCleanup(); restoreMapEnvironment(); });

  for (const refused of ['MutationObserver', 'ResizeObserver'] as const) {
    it(`shows and clears a reading in a realm that refuses ${refused}`, async () => {
      const { map } = await mountMap();
      const saved = Object.getOwnPropertyDescriptor(window, refused)!;
      let updates = 0;
      const readings = new MapHoverReadout<{ point: readonly [number, number] }>(map, () => { updates += 1; });
      const container = map.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
      Object.defineProperty(window, refused, { configurable: true, writable: true,
        value: class { observe(): void { throw new Error('Observation refused'); } disconnect(): void {} } });
      try {
        readings.sample(container, () => 'reading', { point: [5, 5] }, () => true, true);
        expect(readings.keyboardActive).to.equal(true);
        expect(updates).to.equal(1);
        window.dispatchEvent(new Event('blur'));
        expect(readings.keyboardActive).to.equal(false);
        expect(updates).to.equal(2);
      } finally { Object.defineProperty(window, refused, saved); readings.clear(); }
    });
  }

  it('is opt-in and samples the latest wrapped coordinate even when no feature is hit', async () => {
    const { map, engine } = await mountMap();
    sample(engine, 20, 20);
    await nextFrame();
    expect(readout(map) === null).to.equal(true);
    const samples: LyraMapHoverReadoutDetail[] = [];
    map.hoverReadoutFormatter = detail => {
      samples.push(detail);
      return detail.lngLat[1] > 45 ? '<b>82 kWh/m²</b>' : null;
    };
    await map.updateComplete;
    sample(engine, 20, 20);
    sample(engine, 30, 40, 190, 46);
    await waitUntil(() => readout(map)?.textContent === '<b>82 kWh/m²</b>');
    expect(samples).to.deep.equal([{ lngLat: [-170, 46], point: [30, 40] }]);
    expect(Object.isFrozen(samples[0]) && Object.isFrozen(samples[0]!.lngLat) && Object.isFrozen(samples[0]!.point))
      .to.equal(true);
    expect(readout(map)?.querySelectorAll('b').length).to.equal(0);
    expect(readout(map)?.getAttribute('role')).to.equal('tooltip');
    expect(getComputedStyle(readout(map)!).pointerEvents).to.equal('none');
    sample(engine, 20, 20);
    await waitUntil(() => readout(map) === null);
    expect(samples).to.have.length(2);
    sample(engine, 30, 40, 190, 46);
    engine.fire('contextmenu', { point: { x: 30, y: 40 }, lngLat: { lng: 190, lat: 46 } });
    await nextFrame();
    expect(readout(map) === null).to.equal(true);
    expect(samples).to.have.length(2);
  });

  it('passes admitted choropleth values and clears when the renderer rejects a hit', async () => {
    const hits: LyraMapHoverReadoutDetail[] = [];
    const { map, engine } = await mountMap(el => {
      el.choropleth = { sourceId: 'density', geojson: { type: 'FeatureCollection', features: [] },
        field: 'density', stops: [[0, '#ffffff'], [100, '#102040']] };
      el.hoverReadoutFormatter = detail => {
        hits.push(detail);
        return detail.hit ? `${String(detail.hit.properties['density'])} people/km²` : null;
      };
    });
    await map.whenIdle();
    const layer = engine.order.find(id => id.endsWith('-fill'));
    expect(typeof layer).to.equal('string');
    engine.hits = [{ id: 8, layer: { id: layer }, properties: { density: 77 } }];
    sample(engine, 40, 30);
    await waitUntil(() => readout(map)?.textContent === '77 people/km²');
    expect(hits[0]?.hit).to.include({ origin: 'choropleth', id: 8 });
    expect(Object.isFrozen(hits[0]?.hit?.properties)).to.equal(true);
    engine.queryError = true;
    sample(engine, 40, 30);
    await waitUntil(() => readout(map) === null);
    expect(hits).to.have.length(1);
    engine.queryError = false;
    sample(engine, 42, 30);
    await waitUntil(() => readout(map)?.textContent === '77 people/km²');
  });

  it('keeps the readout inside either map edge in RTL and clears it on leave, blur and hide', async () => {
    const { map, engine, wrapper } = await mountMap(el => {
      el.style.inlineSize = '320px';
      el.setAttribute('dir', 'rtl');
      el.hoverReadoutFormatter = () => 'A measured point near the map edge';
    });
    const bounds = map.shadowRoot!.querySelector('[part="container"]')!.getBoundingClientRect();
    for (const [x, y] of [[2, 2], [bounds.width - 2, bounds.height - 2]] as const) {
      sample(engine, x, y);
      await waitUntil(() => readout(map) !== null);
      await nextFrame();
      const tooltip = readout(map)!.getBoundingClientRect();
      expect(tooltip.left).to.be.at.least(bounds.left);
      expect(tooltip.right).to.be.at.most(bounds.right);
      expect(tooltip.top).to.be.at.least(bounds.top);
      expect(tooltip.bottom).to.be.at.most(bounds.bottom);
      if (x === 2) expect(tooltip.left).to.be.greaterThan(bounds.left + x);
      else expect(tooltip.right).to.be.lessThan(bounds.left + x);
      engine.fire('mouseout');
      await waitUntil(() => readout(map) === null);
    }
    sample(engine, 60, 60);
    await waitUntil(() => readout(map) !== null);
    window.dispatchEvent(new Event('blur'));
    await waitUntil(() => readout(map) === null);
    sample(engine, 60, 60);
    await waitUntil(() => readout(map) !== null);
    wrapper.hidden = true;
    await waitUntil(() => readout(map) === null);
    sample(engine, 60, 60);
    await nextFrame();
    expect(readout(map) === null).to.equal(true);
  });

  it('retains the legend description and inspects the camera center on keyboard focus', async () => {
    class KeyboardMap extends AnchorMapEngine {
      constructor(options: Record<string, unknown>) {
        super(options);
        this.canvas.tabIndex = 0;
        (options['container'] as HTMLElement).append(this.canvas);
      }
    }
    const { map, engine } = await mountMap(el => {
      el.legend = [{ color: '#304050', label: 'Legend' }];
      el.center = [12, 45];
      el.hoverReadoutFormatter = ({ lngLat }) => `Latitude ${lngLat[1]}`;
    }, KeyboardMap);
    await focusByKeyboard(engine.canvas);
    await waitUntil(() => readout(map)?.textContent === 'Latitude 45');
    expect(engine.canvas.getAttribute('aria-describedby')).to.equal('map-legend map-hover-readout');
    await expect(map).to.be.accessible();
    engine.pan(12, 47);
    await waitUntil(() => readout(map)?.textContent === 'Latitude 47');
    await sendKeys({ press: 'Escape' });
    await waitUntil(() => readout(map) === null);
    expect(engine.canvas.getAttribute('aria-describedby')).to.equal('map-legend');
    await focusByKeyboard(engine.canvas);
    await waitUntil(() => readout(map)?.textContent === 'Latitude 47');
    await sendKeys({ press: 'Tab' });
    await waitUntil(() => readout(map) === null);
  });

  it('discards queued work after interaction is blocked and results from a retired formatter', async () => {
    let calls = 0;
    const { map, engine, wrapper } = await mountMap(el => {
      el.hoverReadoutFormatter = () => { calls++; return 'Initial'; };
    });
    sample(engine, 40, 30);
    wrapper.inert = true;
    await nextFrame();
    expect(calls).to.equal(0);
    wrapper.inert = false;
    await nextFrame();
    map.hoverReadoutFormatter = () => {
      calls++;
      map.hoverReadoutFormatter = () => { throw new Error('Sample temporarily unavailable'); };
      return 'Retired';
    };
    await map.updateComplete;
    sample(engine, 40, 30);
    await nextFrame();
    await map.updateComplete;
    expect(calls).to.equal(1);
    expect(readout(map) === null).to.equal(true);
    sample(engine, 40, 30);
    await nextFrame();
    expect(readout(map) === null).to.equal(true);
    map.hoverReadoutFormatter = () => 'Current';
    await map.updateComplete;
    sample(engine, 40, 30);
    await waitUntil(() => readout(map)?.textContent === 'Current');
    sample(engine, 45, 40);
    map.remove();
    await nextFrame();
    wrapper.append(map);
    await map.updateComplete;
    expect(readout(map) === null).to.equal(true);
  });
});

describe('map hover readout observation', () => {
  it('queues a sample for a windowless container without throwing and clears it', async () => {
    const host = document.createElement('div');
    document.body.append(host);
    try {
      let updates = 0;
      const readout = new MapHoverReadout<{ readonly point: readonly [number, number] }>(host, () => { updates++; });
      const container = document.implementation.createHTMLDocument('').createElement('div');
      expect(() => readout.queue(container, () => 'value', { point: [1, 1] }, () => true)).to.not.throw();
      await nextFrame();
      await nextFrame();
      expect(updates).to.equal(0);
      readout.clear();
    } finally {
      host.remove();
    }
  });

  it('treats a non-finite point as outside and follows a replaced container', async () => {
    const host = document.createElement('div');
    const first = document.createElement('div'), second = document.createElement('div');
    first.style.cssText = second.style.cssText = 'width:40px;height:40px';
    document.body.append(host, first, second);
    try {
      let updates = 0;
      const readout = new MapHoverReadout<{ readonly point: readonly [number, number] }>(host, () => { updates++; });
      for (const point of [[Number.NaN, 5], [5, Number.NaN]] as const) {
        readout.sample(first, () => 'value', { point }, () => true);
        expect(readout.render(first, 'ltr'), `point ${String(point)}`).to.equal(nothing);
      }
      readout.sample(first, () => 'value', { point: [1, 1] }, () => true);
      readout.sample(second, () => 'value', { point: [2, 2] }, () => true);
      expect(readout.render(second, 'ltr') === nothing).to.equal(false);
      const before = updates;
      second.hidden = true;
      await waitUntil(() => updates > before, 'hiding the current container clears the readout');
      expect(readout.render(second, 'ltr')).to.equal(nothing);
      readout.clear();
    } finally { host.remove(); first.remove(); second.remove(); }
  });

  it('bounds the readout with a system edge under forced colors', async function () {
    await setForcedColors('active');
    stubMapEnvironment();
    try {
      if (!matchMedia('(forced-colors: active)').matches) this.skip();
      const { map, engine } = await mountMap(el => { el.hoverReadoutFormatter = () => 'Edge'; });
      sample(engine, 20, 20);
      await waitUntil(() => readout(map) !== null);
      expect(getComputedStyle(readout(map)!).borderTopStyle).to.equal('solid');
    } finally { fixtureCleanup(); restoreMapEnvironment(); await setForcedColors('none'); }
  });

  it('keeps sampling when the owner window refuses to construct observers', async () => {
    const host = document.createElement('div');
    const container = document.createElement('div');
    container.style.cssText = 'width:40px;height:40px';
    document.body.append(host, container);
    const original = { mutation: window.MutationObserver, resize: window.ResizeObserver };
    const refuse = function () { throw new Error('observer refused'); } as unknown as typeof MutationObserver;
    try {
      let updates = 0;
      const readout = new MapHoverReadout<{ readonly point: readonly [number, number] }>(host, () => { updates++; });
      window.MutationObserver = refuse;
      window.ResizeObserver = refuse as unknown as typeof ResizeObserver;
      expect(() => readout.sample(container, () => 'value', { point: [1, 1] }, () => true)).to.not.throw();
      expect(updates).to.equal(1);
      window.MutationObserver = original.mutation;
      window.ResizeObserver = original.resize;
      readout.clear();
      expect(updates).to.equal(2);
    } finally {
      window.MutationObserver = original.mutation;
      window.ResizeObserver = original.resize;
      host.remove();
      container.remove();
    }
  });
});
