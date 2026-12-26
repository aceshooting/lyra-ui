import { expect, fixtureCleanup, waitUntil } from '@open-wc/testing';
import {
  FakeAttributionControl as Attribution,
  FakeGeolocateControl as Geolocate,
  FakeMapControl as Control,
  HarnessControlMap as ControlMap,
  installMapTestEnv,
  mountControlMap,
} from '../../../../test/map-test-harness.js';
import '../../lr-map.js';
import { type LyraMap } from '../../lr-map.js';
import { loadMapControlRuntime, loadMapHashRuntime } from './map-feature-loader.js';
import { MapControlsLifecycle } from './map-controls-lifecycle.js';

let restoreEnv: (() => void) | undefined;
function mount(configure: (element: LyraMap) => void = () => undefined) {
  return mountControlMap({
    mapClass: ControlMap,
    library: { GeolocateControl: Geolocate, AttributionControl: Attribution },
    configure,
  });
}
describe('lr-map controls and named URL ownership', () => {
  // Exercises the steady state after the on-demand runtime has loaded; map-lazy-runtimes.test.ts covers the loading itself.
  before(() => loadMapHashRuntime());
  beforeEach(() => {
    ControlMap.initialReady = true;
    ControlMap.beforeGetCenter = undefined;
    restoreEnv = installMapTestEnv({ preserveHistory: true });
  });
  afterEach(() => {
    ControlMap.beforeGetCenter = undefined;
    fixtureCleanup();
    restoreEnv?.();
    restoreEnv = undefined;
  });
  it('keeps readiness pending until requested native controls finish installation', async () => {
    await loadMapControlRuntime();
    const { element, peer } = await mount(el => { el.controls = { attribution: false }; });
    peer.idle = true; peer.fire('idle'); await element.whenIdle();
    let release!: (constructor: typeof Control) => void;
    const pending = new Promise<typeof Control>(resolve => { release = resolve; });
    let requested = false;
    // Delay only this instance's native constructor load, leaving readiness and lifecycle real.
    element['session'].controls.controlLifecycle =
      new MapControlsLifecycle(() => { requested = true; return pending; });
    element.controls = { navigation: true, attribution: false };
    await element.updateComplete;
    await waitUntil(() => requested);
    let resolved = false;
    const idle = element.whenIdle().then(() => { resolved = true; });
    peer.fire('idle');
    try {
      // Cross the microtask checkpoint where an untracked control load would publish idle.
      await new Promise<void>(resolve => setTimeout(resolve, 0));
      expect(peer.controls.size).to.equal(0);
      expect(resolved).to.equal(false);
      release(Control);
      await idle;
      expect(peer.controls.size).to.equal(1);
      expect([...peer.controls][0] instanceof Control).to.equal(true);
    } finally {
      release(Control);
      await idle;
    }
  });
  it('keeps hash unset and default attribution singular without triggering location', async () => {
    history.replaceState({}, '', '#section&map=9/40/20');
    const { element, peer } = await mount(); await waitUntil(() => peer.controls.size === 1);
    expect(peer.options['attributionControl']).to.equal(false); expect([...peer.controls][0] instanceof Attribution).to.equal(true);
    expect(peer.zoom).to.equal(element.zoom); expect(peer.zoom).not.to.equal(9); expect(location.hash).to.equal('#section&map=9/40/20');
    expect([...peer.controls].some(control => control instanceof Geolocate)).to.equal(false);
  });
  it('seeds an initially enabled missing URL field after map construction', async () => {
    history.replaceState({}, '', '#section'); const { peer } = await mount(el => { el.hash = true; });
    expect(location.hash).to.equal(`#section&map=${peer.zoom}/${peer.center.lat}/${peer.center.lng}`);
  });
  it('gives a valid initial hash precedence over a queued fit and retains bearing/pitch', async () => {
    history.replaceState({}, '', '#section&map=9/40/20/45/30');
    const { element, peer } = await mount(el => { el.hash = true; el.fitBounds([[1, 2], [3, 4]]); });
    await element.updateComplete; expect(peer.fits).to.equal(0); expect(peer.center).to.deep.equal({ lng: 20, lat: 40 });
    expect(peer.zoom).to.equal(9); expect(peer.bearing).to.equal(45); expect(peer.pitch).to.equal(30); expect(element.center).to.deep.equal([20, 40]);
  });
  it('gives a valid initial hash precedence over a queued camera command at the authored camera', async () => {
    history.replaceState({}, '', '#map=9/40/20/45/30');
    const { element, peer } = await mount(el => { el.hash = true; el.center = [20, 40]; el.zoom = 9; el.jumpTo({ bearing: 10 }); });
    await element.updateComplete;
    await new Promise<void>(resolve => setTimeout(resolve, 0));
    expect([peer.bearing, peer.pitch]).to.deep.equal([45, 30]);
  });
  it('preserves a newer authored camera when an initial native hash read reenters', async () => {
    history.replaceState({}, '', '#map=9/40/20');
    let reads = 0;
    const { element, peer } = await mount(el => {
      el.hash = true;
      ControlMap.beforeGetCenter = () => {
        ControlMap.beforeGetCenter = undefined;
        reads++;
        el.center = [7, 8]; el.zoom = 11;
      };
    });
    await element.updateComplete;
    expect(reads).to.equal(1);
    expect(element.center).to.deep.equal([7, 8]); expect(element.zoom).to.equal(11);
    await waitUntil(() => peer.center.lng === 7 && peer.center.lat === 8 && peer.zoom === 11);
  });
  it('keeps initial hash under maxBounds and malformed hashes preserve queued fit', async () => {
    history.replaceState({}, '', '#map=9/40/20');
    const first = await mount(el => { el.hash = true; el.maxBounds = [[-5, -5], [5, 5]]; });
    expect(first.peer.center).to.deep.equal({ lng: 5, lat: 5 }); first.element.remove();
    history.replaceState({}, '', '#map=bad');
    const next = await mount(el => { el.hash = true; el.fitBounds([[1, 2], [3, 4]]); });
    await waitUntil(() => next.peer.fits === 1); expect(location.hash).to.equal('#map=bad');
  });
  it('reads and writes the engine unnamed fragment, which beats a queued fit and keeps named fields', async () => {
    history.replaceState({}, '', '#9/40/20&layer=solar');
    const { element, peer } = await mount(el => { el.hashFormat = 'unnamed'; el.hash = true; el.fitBounds([[1, 2], [3, 4]]); });
    await element.updateComplete;
    expect(element.getAttribute('hash-format')).to.equal(null); expect(element.hashFormat).to.equal('unnamed');
    expect(peer.fits).to.equal(0); expect(peer.zoom).to.equal(9); expect(peer.center).to.deep.equal({ lng: 20, lat: 40 });
    peer.zoom = 7; peer.fire('moveend', { originalEvent: {} });
    expect(location.hash).to.equal('#7/40/20&layer=solar');
    history.replaceState({}, '', '#5/1/2&layer=solar'); window.dispatchEvent(new HashChangeEvent('hashchange'));
    expect(peer.zoom).to.equal(5); expect(peer.center).to.deep.equal({ lng: 2, lat: 1 });
  });
  it('keeps the initial fit and leaves an unrelated or malformed unnamed fragment untouched', async () => {
    for (const fragment of ['#section', '#9/40', '#layer=solar']) {
      history.replaceState({}, '', fragment);
      const { element, peer } = await mount(el => { el.setAttribute('hash-format', 'unnamed'); el.hash = true; el.fitBounds([[1, 2], [3, 4]]); });
      await waitUntil(() => peer.fits === 1, fragment);
      peer.zoom = 6; peer.fire('moveend', { originalEvent: {} });
      expect(location.hash, fragment).to.equal(fragment === '#layer=solar' ? `#6/${peer.center.lat}/${peer.center.lng}&layer=solar` : fragment);
      element.remove();
    }
  });
  it('rejects a named key under the unnamed format with localized feedback and no URL change', async () => {
    history.replaceState({}, '', '#9/40/20');
    const { element, peer } = await mount(el => { el.hashFormat = 'unnamed'; el.hash = 'camera'; el.strings = { mapHashInvalid: 'Invalid URL field' }; });
    await element.updateComplete;
    await waitUntil(() => element.shadowRoot!.textContent!.includes('Invalid URL field')); expect(peer.zoom).not.to.equal(9);
    peer.zoom = 4; peer.fire('moveend', { originalEvent: {} }); expect(location.hash).to.equal('#9/40/20');
    element.hash = true; await element.updateComplete; expect(peer.zoom).to.equal(9);
    await waitUntil(() => !element.shadowRoot!.textContent!.includes('Invalid URL field'));
  });
  it('owns one connected window/key and exposes localized conflict without takeover', async () => {
    const first = await mount(el => { el.hash = true; });
    const second = await mount(el => { el.hash = true; el.strings = { mapHashConflict: 'URL field occupied' }; });
    expect(second.element.shadowRoot!.textContent).to.include('URL field occupied'); first.element.remove();
    history.replaceState({}, '', '#map=8/1/2'); window.dispatchEvent(new HashChangeEvent('hashchange'));
    expect(second.peer.zoom).not.to.equal(8); second.element.hash = false; await second.element.updateComplete;
    second.element.hash = true; await second.element.updateComplete; expect(second.peer.zoom).to.equal(8);
  });
  it('reads history navigation and writes only its current named fragment', async () => {
    const { element, peer } = await mount(el => { el.hash = 'camera'; });
    history.replaceState({ preserved: true }, '', '#section&camera=8/2/1'); window.dispatchEvent(new PopStateEvent('popstate'));
    expect(peer.center).to.deep.equal({ lng: 1, lat: 2 }); expect(peer.zoom).to.equal(8);
    history.replaceState({ preserved: true }, '', '#new-section&camera=8/2/1'); peer.zoom = 7; peer.fire('moveend', { originalEvent: {} });
    expect(location.hash).to.equal('#new-section&camera=7/2/1'); expect(history.state).to.deep.equal({ preserved: true });
    element.hash = false; await element.updateComplete; peer.zoom = 6; peer.fire('moveend'); expect(location.hash).to.equal('#new-section&camera=7/2/1');
  });
  it('seeds a newly enabled or renamed field while leaving the former field intact', async () => {
    history.replaceState({}, '', '#section'); const { element, peer } = await mount();
    element.hash = true; await element.updateComplete;
    expect(location.hash).to.equal(`#section&map=${peer.zoom}/${peer.center.lat}/${peer.center.lng}`);
    const prior = location.hash; element.hash = 'second'; await element.updateComplete;
    expect(location.hash).to.equal(`${prior}&second=${peer.zoom}/${peer.center.lat}/${peer.center.lng}`);
  });
  it('does not apply or publish a hash camera after native getters disconnect its owner', async () => {
    const first = await mount(el => { el.hash = true; }); let writes = 0;
    first.peer.getBearing = () => { first.element.remove(); return 0; };
    first.peer.jumpTo = () => { writes++; };
    history.replaceState({}, '', '#map=9/2/1'); window.dispatchEvent(new HashChangeEvent('hashchange'));
    expect(writes).to.equal(0);
    const second = await mount(el => { el.hash = true; });
    history.replaceState({}, '', '#section&map=8/2/1'); second.peer.zoom = 4;
    second.peer.getPitch = () => { second.element.remove(); return 0; };
    second.peer.fire('moveend'); expect(location.hash).to.equal('#section&map=8/2/1');
  });
  it('changes live attribution without duplicates and sanitizes custom text', async () => {
    const { element, peer } = await mount(); await waitUntil(() => peer.controls.size === 1);
    element.controls = { attribution: false }; await element.updateComplete; await waitUntil(() => peer.controls.size === 0);
    element.controls = { attribution: { customAttribution: '<b>Provider</b>' } }; await element.updateComplete;
    await waitUntil(() => peer.controls.size === 1); expect([...peer.controls][0]!.options?.['customAttribution']).to.equal('&lt;b&gt;Provider&lt;/b&gt;');
    element.controls = undefined; await element.updateComplete; await waitUntil(() => peer.controls.size === 1);
    expect([...peer.controls][0]!.options?.['customAttribution']).to.equal(undefined);
  });
  it('emits sanitized location failures, localizes feedback and retires callbacks on reconfigure', async () => {
    const { element, peer } = await mount(el => { el.controls = { geolocate: true, attribution: false }; el.strings = { mapGeolocatePermissionDenied: 'Location denied' }; });
    await waitUntil(() => peer.controls.size === 1); const control = [...peer.controls][0]!;
    const errors: unknown[] = [], bounds: unknown[] = [];
    element.addEventListener('lr-map-geolocate-error', event => errors.push((event as CustomEvent).detail));
    element.addEventListener('lr-map-geolocate-out-of-bounds', event => bounds.push((event as CustomEvent).detail));
    control.fire('error', { code: 1, message: 'private native detail', coords: { latitude: 42 } }); await element.updateComplete;
    expect(errors).to.deep.equal([{ code: 'permission-denied' }]); expect(element.shadowRoot!.textContent).to.include('Location denied');
    expect(element.shadowRoot!.textContent).not.to.include('private native detail');
    control.fire('outofmaxbounds', { coords: { latitude: 42 } }); expect(bounds).to.deep.equal([{ code: 'out-of-bounds' }]);
    control.fire('geolocate', { coords: { latitude: 42 } }); await element.updateComplete;
    expect(element.shadowRoot!.querySelector('[part=configuration-error]') === null).to.equal(true);
    expect(errors.length).to.equal(1);
    element.controls = { attribution: false }; await element.updateComplete; control.fire('error', { code: 2 }); expect(errors.length).to.equal(1); expect(control.removed).to.equal(true);
  });
  it('updates geolocation and scale chrome labels through live string overrides', async () => {
    const { element } = await mount();
    const container = element.shadowRoot!.querySelector('[part="container"]')!;
    const button = document.createElement('button'); button.className = 'maplibregl-ctrl-geolocate';
    const scale = document.createElement('div'); scale.className = 'maplibregl-ctrl-scale'; scale.textContent = '10 km';
    container.append(button, scale); element.strings = { mapGeolocateFindLocation: 'Locate here', mapGeolocateUnavailable: 'Unavailable here', mapScaleKilometers: 'kilometres' };
    await element.updateComplete; expect(button.getAttribute('aria-label')).to.equal('Locate here'); expect(scale.textContent).to.equal('10 kilometres');
    button.disabled = true; await waitUntil(() => button.getAttribute('aria-label') === 'Unavailable here');
  });
  it('retains provider attribution and localized diagnostics when one custom link is invalid', async () => {
    const { element, peer } = await mount(el => {
      el.strings = { mapControlUnavailable: 'Credit unavailable' };
      el.controls = { attribution: { customAttribution: ['Allowed', { label: 'Blocked', url: 'javascript:alert(1)' }] } };
    });
    await waitUntil(() => peer.controls.size === 1);
    expect([...peer.controls][0]!.options?.['customAttribution']).to.equal(undefined);
    await waitUntil(() => element.shadowRoot!.textContent!.includes('Credit unavailable'));
    element.controls = { attribution: { customAttribution: { label: 'Linked', url: 'https://example.com/credits' } } };
    await element.updateComplete;
    await waitUntil(() => {
      if (peer.controls.size !== 1) return false;
      const content = document.createElement('template');
      content.innerHTML = String([...peer.controls][0]!.options?.['customAttribution']);
      return content.content.querySelector('a')?.getAttribute('href') === 'https://example.com/credits';
    });
    expect(element.shadowRoot!.textContent).not.to.include('javascript:');
  });

});
