import { expect, fixture, fixtureCleanup, html, oneEvent, waitUntil } from '@open-wc/testing';
import { getWorkerUrl, setWorkerUrl } from '@aceshooting/lyra-map';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { LyraMap, LYRA_MAP_EMPTY_STYLE } from '../../lr-map.js';
import { requireWebgl2 } from '../../../../test/webgl2.js';
void LyraMap;

function part<T extends Element = HTMLElement>(element: LyraMap, name: string): T {
  const node = element.shadowRoot!.querySelector<T>(`[part~="${name}"]`);
  if (!node) throw new Error(`Missing native ${name}`);
  return node;
}

/** The real renderer applies a style, credit or size on its own frames, which a busy machine delays. */
const settled = (check: () => boolean, message?: string): Promise<void> => waitUntil(check, message, { timeout: 10000 });

describe('lr-map native peer chrome hooks', function () {
  this.timeout(30000);
  let workerUrl: string;
  before(requireWebgl2);
  beforeEach(() => {
    workerUrl = getWorkerUrl();
    setWorkerUrl(new URL('/__lyra-map-worker__/worker.mjs', location.origin).href);
  });
  afterEach(() => { fixtureCleanup(); setWorkerUrl(workerUrl); });

  for (const engine of ['modular', 'maplibre'] as const) {
    for (const cause of ['late source credits', 'a narrower map'] as const) {
      it(`seeds ${engine} compact attribution silently after ${cause}`, async () => {
        const lateCredits = cause === 'late source credits';
        const element = document.createElement('lr-map') as LyraMap;
        element.engine = engine; element.initialization = 'eager'; element.mapStyle = LYRA_MAP_EMPTY_STYLE;
        element.style.cssText = `inline-size:${lateCredits ? 390 : 800}px;block-size:300px`;
        element.controls = { attribution: false };
        const wrapper = await fixture<HTMLElement>(html`<section></section>`); wrapper.append(element);
        await element.whenIdle();
        element.controls = { attribution: lateCredits ? { compact: true, initialExpanded: false }
          : { initialExpanded: false, customAttribution: 'Map contributors' } };
        const events: boolean[] = [];
        element.addEventListener('lr-map-attribution-toggle', event => events.push(event.detail.expanded));
        await element.whenControlsReady();
        const disclosure = part<HTMLDetailsElement>(element, 'attribution');
        expect(disclosure.classList.contains('maplibregl-compact')).to.equal(false);
        if (lateCredits) {
          element.mapStyle = { version: 8, sources: { survey: {
            type: 'geojson', data: { type: 'FeatureCollection', features: [] }, attribution: 'Map contributors',
          } }, layers: [{ id: 'survey', type: 'circle', source: 'survey' }] };
        } else {
          expect(disclosure.open).to.equal(true);
          element.style.inlineSize = '390px';
        }
        await settled(() => disclosure.classList.contains('maplibregl-compact'));
        expect(part(element, 'attribution-content').textContent).to.include('Map contributors');
        expect(disclosure.open).to.equal(false);
        expect(disclosure.classList.contains('maplibregl-compact-show')).to.equal(false);
        expect(disclosure.part.contains('attribution-expanded')).to.equal(false);
        expect(events).to.deep.equal([]);
        await focusByKeyboard(part(element, 'attribution-toggle'));
        await sendKeys({ press: 'Enter' });
        await settled(() => disclosure.open && disclosure.part.contains('attribution-expanded'));
        expect(events).to.deep.equal([true]);
        if (!lateCredits) {
          element.style.inlineSize = '800px';
          await settled(() => !disclosure.classList.contains('maplibregl-compact'));
          element.style.inlineSize = '390px';
          await settled(() => disclosure.classList.contains('maplibregl-compact'));
          expect(disclosure.open).to.equal(true);
          expect(events).to.deep.equal([true]);
        }
      });
    }
    it(`seeds ${engine} compact attribution without consuming the next native activation`, async () => {
      const element = document.createElement('lr-map') as LyraMap;
      element.engine = engine; element.initialization = 'eager'; element.mapStyle = LYRA_MAP_EMPTY_STYLE;
      element.style.cssText = 'inline-size:390px;block-size:300px';
      const attribution = { compact: true, initialExpanded: false, customAttribution: 'Map contributors' };
      element.controls = { attribution };
      const events: boolean[] = [];
      element.addEventListener('lr-map-attribution-toggle', event => {
        events.push((event as CustomEvent<{ expanded: boolean }>).detail.expanded);
      });
      const wrapper = await fixture<HTMLElement>(html`<section></section>`); wrapper.append(element);
      await element.whenControlsReady();
      const disclosure = part<HTMLDetailsElement>(element, 'attribution');
      expect(disclosure.open).to.equal(false);
      expect(disclosure.classList.contains('maplibregl-compact-show')).to.equal(false);
      expect(events).to.deep.equal([]);
      await focusByKeyboard(part(element, 'attribution-toggle'));
      for (const expanded of [true, false]) {
        await sendKeys({ press: 'Enter' });
        await settled(() => disclosure.open === expanded);
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
        expect(events.at(-1)).to.equal(expanded);
      }
      expect(events).to.deep.equal([true, false]);
      expect(part(element, 'attribution-content').textContent).to.include('Map contributors');
    });
    it(`reports ${engine} native attribution changes once outside the shadow root`, async () => {
      const element = document.createElement('lr-map') as LyraMap;
      element.engine = engine; element.initialization = 'eager'; element.mapStyle = LYRA_MAP_EMPTY_STYLE;
      element.style.cssText = 'inline-size:390px;block-size:300px';
      element.controls = { attribution: { compact: true, customAttribution: 'Map contributors' } };
      const wrapper = await fixture<HTMLElement>(html`<section></section>`);
      const events: { expanded: boolean; bubbles: boolean; composed: boolean; cancelable: boolean }[] = [];
      wrapper.addEventListener('lr-map-attribution-toggle', event => {
        events.push({ ...(event as CustomEvent<{ expanded: boolean }>).detail,
          bubbles: event.bubbles, composed: event.composed, cancelable: event.cancelable });
      });
      wrapper.append(element); await element.whenControlsReady();
      const disclosure = part<HTMLDetailsElement>(element, 'attribution');
      expect(disclosure.open).to.equal(true);
      expect(events).to.deep.equal([]);
      await focusByKeyboard(part(element, 'attribution-toggle'));
      await sendKeys({ press: 'Enter' });
      await settled(() => !disclosure.open);
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      expect(events).to.deep.equal([{ expanded: false, bubbles: true, composed: true, cancelable: false }]);
    });
    it(`keeps ${engine} compass rotation, keyboard disclosure and replacement controls behind public parts`, async () => {
      const wrapper = await fixture<HTMLElement>(html`<section style="inline-size:390px"></section>`);
      const element = document.createElement('lr-map') as LyraMap;
      element.engine = engine; element.initialization = 'eager'; element.mapStyle = LYRA_MAP_EMPTY_STYLE;
      element.style.cssText = 'inline-size:100%;block-size:400px';
      element.controls = {
        navigation: { position: 'bottom-right' }, scale: { position: 'bottom-left' },
        geolocate: { position: 'bottom-right' },
        attribution: { position: 'bottom-right', compact: true, customAttribution: { label: 'Map contributors', url: 'https://example.com/credits' } },
      };
      const loaded = oneEvent(element, 'lr-map-load');
      wrapper.append(element); await loaded; await element.whenIdle();
      await settled(() => !!element.shadowRoot!.querySelector('[part~="compass-icon"]'));
      const compass = part(element, 'compass-icon');
      expect(element.jumpTo({ bearing: 37 })).to.equal(true);
      await settled(() => compass.style.transform.includes('-37deg'), 'native compass rotation reaches exposed span');
      expect(getComputedStyle(compass, '::before').maskImage).to.contain('data:image/svg+xml');
      expect(part(element, 'controls').contains(part(element, 'controls-bottom-right'))).to.equal(true);
      expect(part(element, 'geolocate-icon').parentElement === part(element, 'geolocate')).to.equal(true);

      const attribution = part<HTMLDetailsElement>(element, 'attribution');
      const toggle = part(element, 'attribution-toggle');
      await focusByKeyboard(toggle);
      const initial = attribution.open;
      await sendKeys({ press: 'Enter' });
      await settled(() => attribution.open !== initial && toggle.part.contains('attribution-expanded') === attribution.open);
      if (!attribution.open) {
        await sendKeys({ press: 'Enter' });
        await settled(() => attribution.open && toggle.part.contains('attribution-expanded'));
      }
      const link = part<HTMLAnchorElement>(element, 'attribution-link');
      expect(link.href).to.equal('https://example.com/credits');
      expect(link.getBoundingClientRect().height).to.be.at.least(24);
      expect(part(element, 'attribution-content').part.contains('attribution-expanded')).to.equal(true);
      await sendKeys({ press: 'Tab' });
      expect(element.shadowRoot!.activeElement === link).to.equal(true);

      element.controls = { attribution: false };
      await settled(() => !compass.isConnected, 'retired native controls removed');
      element.controls = { navigation: true, attribution: false };
      await settled(() => !!element.shadowRoot!.querySelector('[part~="compass-icon"]'), 'replacement native control projected');
      const replacement = part(element, 'compass-icon');
      expect(replacement === compass).to.equal(false);
      expect(replacement.style.transform).to.contain('-37deg');
    });
  }
});
