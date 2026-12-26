import { expect, fixture, fixtureCleanup, html, waitUntil } from '@open-wc/testing';
import {
  FakeAttributionControl as Attribution,
  FakeGeolocateControl as Geolocate,
  FakeMapControl as Control,
  HarnessControlMap as ControlMap,
  installMapTestEnv,
  mountControlMap,
} from '../../../../test/map-test-harness.js';
import '../../lr-map.js';
import { LYRA_MAP_EMPTY_STYLE, type LyraMap } from '../../lr-map.js';
import { loadMapControlRuntime } from './map-feature-loader.js';
import { MapControlsLifecycle } from './map-controls-lifecycle.js';
import { MapControlsReadiness } from './map-controls-readiness.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';

let restoreEnv: (() => void) | undefined;
function mount(configure: (element: LyraMap) => void = () => undefined) {
  return mountControlMap({
    mapClass: ControlMap,
    library: { GeolocateControl: Geolocate, AttributionControl: Attribution },
    configure,
  });
}
describe('lr-map controls readiness', () => {
  before(() => loadMapControlRuntime());
  beforeEach(() => {
    ControlMap.initialReady = true;
    restoreEnv = installMapTestEnv({ preserveHistory: true });
  });
  afterEach(() => {
    fixtureCleanup();
    restoreEnv?.();
    restoreEnv = undefined;
  });

  it('waits before interaction construction, installs default attribution, and does not activate location', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
    const element = document.createElement('lr-map') as LyraMap;
    element.engine = 'maplibre'; element.mapStyle = LYRA_MAP_EMPTY_STYLE; element.initialization = 'interaction';
    let triggered = 0;
    class PassiveGeolocate extends Geolocate { trigger() { triggered++; } }
    (element as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => ({
      Map: ControlMap, GeolocateControl: PassiveGeolocate, AttributionControl: Attribution,
    });
    element.controls = { geolocate: true };
    wrapper.append(element); await element.updateComplete;
    let ready = false;
    const pending = element.whenControlsReady().then(() => { ready = true; });
    await new Promise<void>(resolve => setTimeout(resolve, 0));
    expect(ready).to.equal(false); expect(element.map === undefined).to.equal(true);
    await waitUntil(() => element.shadowRoot!.querySelector('[part="initialization-activate"]') !== null);
    element.shadowRoot!.querySelector<HTMLButtonElement>('[part="initialization-activate"]')!.click();
    await pending;
    expect((element.map as unknown as ControlMap).controls.size).to.equal(2);
    expect(triggered).to.equal(0);
  });

  it('preserves installed controls readiness across a style-only replacement', async () => {
    const { element, peer } = await mount();
    await element.whenControlsReady();
    const installed = [...peer.controls];
    element.mapStyle = { version: 8, sources: {}, layers: [] };
    await element.whenControlsReady(); await element.updateComplete;
    expect(peer.controls.size).to.equal(1);
    expect([...peer.controls][0] === installed[0]).to.equal(true);
  });

  it('rejects a superseded wait immediately and ignores its late import completion', async () => {
    const { element, peer } = await mount(el => { el.controls = { attribution: false }; });
    await element.whenControlsReady();
    const releases: ((constructor: typeof Control) => void)[] = [];
    element['session'].controls.controlLifecycle =
      new MapControlsLifecycle(() => new Promise(resolve => { releases.push(resolve); }));
    element.controls = { navigation: true, attribution: false };
    const first = element.whenControlsReady().then(() => 'resolved', (error: Error) => error.name);
    await waitUntil(() => releases.length === 1);
    element.controls = { scale: true, attribution: false };
    expect(await first).to.equal('AbortError');
    let ready = false;
    const second = element.whenControlsReady().then(() => { ready = true; });
    await waitUntil(() => releases.length === 2);
    await new Promise<void>(resolve => setTimeout(resolve, 0));
    expect(ready).to.equal(false); expect(peer.controls.size).to.equal(0);
    releases[1]!(Control); await second; expect(peer.controls.size).to.equal(1);
    peer.idle = true; peer.fire('idle'); await element.whenIdle();
    releases[0]!(Control); await new Promise<void>(resolve => setTimeout(resolve, 0));
    expect(peer.controls.size).to.equal(1);
    element.controls = { attribution: false };
    await element.whenControlsReady(); expect(peer.controls.size).to.equal(0);
  });

  it('rejects pending controls on disconnect and starts a fresh map on reconnect', async () => {
    const { element, peer, wrapper } = await mount(el => { el.controls = { attribution: false }; });
    await element.whenControlsReady();
    let release!: (constructor: typeof Control) => void;
    element['session'].controls.controlLifecycle =
      new MapControlsLifecycle(() => new Promise(resolve => { release = resolve; }));
    element.controls = { navigation: true, attribution: false };
    const pending = element.whenControlsReady().then(() => 'resolved', (error: Error) => error.name);
    await waitUntil(() => release !== undefined);
    element.remove(); expect(await pending).to.equal('AbortError');
    expect(await element.whenControlsReady().then(() => 'resolved', (error: Error) => error.name)).to.equal('AbortError');
    element.controls = { attribution: false }; wrapper.append(element);
    await element.whenControlsReady();
    release(Control); await new Promise<void>(resolve => setTimeout(resolve, 0));
    expect(peer.removed).to.equal(true); expect(peer.controls.size).to.equal(0);
    expect(element.map !== undefined && (element.map as unknown) !== peer).to.equal(true);
  });

  it('rejects partial installation and exposes the unregistered English fallback without raw errors', async () => {
    expectLocaleFallback('zz', ['loading', 'map', 'mapMarker', 'close', 'mapToggleAttribution', 'mapFeedback',
      'zoomIn', 'zoomOut', 'mapResetNorth', 'mapGeolocateFindLocation', 'mapGeolocateUnavailable',
      'mapScaleFeet', 'mapScaleMeters', 'mapScaleKilometers', 'mapScaleMiles', 'mapScaleNauticalMiles',
      'mapControlUnavailable']);
    const { element, peer } = await mount(el => { el.controls = { attribution: false }; el.locale = 'zz'; });
    await element.whenControlsReady();
    element['session'].controls.controlLifecycle = new MapControlsLifecycle(async kind => {
      if (kind === 'navigation') throw new Error('Sensitive peer detail');
      return Control;
    });
    element.controls = { navigation: true, scale: true, attribution: false };
    expect(await element.whenControlsReady().then(() => 'resolved', (error: Error) => error.name)).to.equal('MapReadinessError');
    await waitUntil(() => peer.controls.size === 1);
    await waitUntil(() => Boolean(element.shadowRoot!.querySelector('[part="configuration-error"]')?.textContent?.trim()));
    const feedback = element.shadowRoot!.querySelector('[part="configuration-error"]')!.textContent!;
    expect(feedback).to.include('A map control could not be loaded');
    expect(feedback).not.to.include('Sensitive peer detail');
  });

  it('rejects missing native control capabilities and invalid configuration instead of hanging', async () => {
    const { element, peer } = await mount(el => { el.controls = { attribution: false }; });
    await element.whenControlsReady();
    Reflect.set(peer, 'addControl', undefined);
    element.controls = { navigation: true, attribution: false };
    expect(await element.whenControlsReady().then(() => 'resolved', (error: Error) => error.name)).to.equal('MapReadinessError');
    element.controls = { attribution: false };
    await element.whenControlsReady();
    Reflect.set(peer, 'addControl', ControlMap.prototype.addControl);
    element.controls = { navigation: { order: NaN }, attribution: false };
    expect(await element.whenControlsReady().then(() => 'resolved', (error: Error) => error.name)).to.equal('MapReadinessError');
  });

  it('rejects unavailable default attribution and initialization failures', async () => {
    const { element } = await mount(el => { el.controls = { attribution: false }; });
    await element.whenControlsReady();
    element['session'].controls.controlLifecycle = new MapControlsLifecycle(async () => undefined);
    element.controls = undefined;
    expect(await element.whenControlsReady().then(() => 'resolved', (error: Error) => error.name)).to.equal('MapReadinessError');
    const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
    const failed = document.createElement('lr-map') as LyraMap;
    failed.engine = 'maplibre'; failed.mapStyle = LYRA_MAP_EMPTY_STYLE;
    (failed as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => null;
    wrapper.append(failed);
    expect(await failed.whenControlsReady().then(() => 'resolved', (error: Error) => error.name)).to.equal('MapReadinessError');
  });
});

describe('MapControlsReadiness barrier', () => {
  const outcome = (promise: Promise<void>) => promise.then(() => 'resolved', (error: Error) => error.name);

  it('cancels waits and attempts made before any connection generation exists', async () => {
    const readiness = new MapControlsReadiness();
    expect(await outcome(readiness.whenReady())).to.equal('AbortError');
    const attempt = readiness.begin();
    expect(attempt.isCurrent()).to.equal(false);
    expect(await Promise.race([attempt.cancelled.then(() => 'cancelled'), new Promise(done => setTimeout(() => done('pending'), 50))])).to.equal('cancelled');
    attempt.resolve(); attempt.fail();
    expect(await outcome(readiness.whenReady())).to.equal('AbortError');
  });

  it('keeps reporting a failed generation to later waiters until it is reset', async () => {
    const readiness = new MapControlsReadiness(); readiness.reset();
    const pending = outcome(readiness.whenReady());
    const attempt = readiness.begin(); attempt.fail(); attempt.resolve();
    expect(await pending).to.equal('MapReadinessError');
    expect(await outcome(readiness.whenReady())).to.equal('MapReadinessError');
    readiness.reset(); const next = readiness.begin(); next.resolve();
    expect(await outcome(readiness.whenReady())).to.equal('resolved');
  });
});
