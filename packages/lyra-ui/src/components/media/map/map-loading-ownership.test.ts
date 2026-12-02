import { expect, fixture, fixtureCleanup, html, waitUntil } from '@open-wc/testing';
import { ControlMapEngine } from '../../../../test/map-control-engine.js';
import { LYRA_MAP_EMPTY_STYLE, type LyraMap } from '../../lr-map.js';

class BusyTestMap extends ControlMapEngine {
  static override initialReady = true;
}

describe('lr-map loading-state ownership', () => {
  const getContext = HTMLCanvasElement.prototype.getContext;

  beforeEach(() => {
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, id: string, ...rest: unknown[]) {
      return id === 'webgl2' ? {} : getContext.call(this, id as never, ...(rest as []));
    } as typeof getContext;
  });
  afterEach(() => {
    fixtureCleanup();
    HTMLCanvasElement.prototype.getContext = getContext;
    window.scrollTo(0, 0);
  });

  type Peer = { Map: typeof BusyTestMap };
  /** A map whose peer import stays pending until `finish()`, placed `offset` below the viewport. */
  async function deferredMap(initialization: LyraMap['initialization'], offset = '300vh') {
    const wrapper = await fixture<HTMLElement>(html`<div style=${`margin-top:${offset};width:320px;height:240px`}></div>`);
    const element = document.createElement('lr-map') as LyraMap;
    element.engine = 'maplibre';
    element.initialization = initialization;
    element.mapStyle = LYRA_MAP_EMPTY_STYLE;
    let resolvePeer: ((peer: Peer) => void) | undefined;
    (element as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary =
      () => new Promise<Peer>(resolve => { resolvePeer = resolve; });
    const host = () => element.getAttribute('aria-busy');
    const base = () => element.shadowRoot?.querySelector('[part="base"]')?.getAttribute('aria-busy');
    const prefetch = () => resolvePeer!({ Map: BusyTestMap });
    const finish = async () => {
      prefetch();
      await waitUntil(() => element.map !== undefined, 'the map engine did not finish loading');
      await element.updateComplete;
    };
    wrapper.append(element);
    await element.updateComplete;
    return { wrapper, element, host, base, finish, prefetch };
  }
  // wait-reason: asserting a deferred map stays not busy over time (nothing happens to await)
  const settle = () => new Promise(resolve => setTimeout(resolve, 100));

  it('is not busy while an off-screen visible map is merely deferred, then busy from admission until built', async () => {
    const { wrapper, element, host, base, finish } = await deferredMap('visible');
    await waitUntil(() => host() === 'false', 'an off-screen deferred map stayed busy');
    expect(base()).to.equal('false');
    await settle();
    expect(host()).to.equal('false');
    expect(base()).to.equal('false');
    expect(element.map).to.equal(undefined);
    expect(element.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);

    wrapper.scrollIntoView();
    await waitUntil(() => host() === 'true', 'admitted construction did not report busy');
    expect(base()).to.equal('true');
    expect(element.map).to.equal(undefined);

    await finish();
    expect(host()).to.equal('false');
    expect(base()).to.equal('false');
  });

  it('stays deferred and not busy when the peer arrives off-screen, then builds when scrolled into view', async () => {
    const { wrapper, element, host, base, finish } = await deferredMap('visible');
    await waitUntil(() => host() === 'false', 'an off-screen deferred map stayed busy');
    const ready = finish();
    await settle();
    expect(element.map).to.equal(undefined);
    expect(host()).to.equal('false');
    expect(base()).to.equal('false');
    wrapper.scrollIntoView();
    await ready;
    expect(host()).to.equal('false');
    expect(base()).to.equal('false');
  });

  it('reports an on-screen visible map busy from its first render until built', async () => {
    const { host, base, finish } = await deferredMap('visible', '0px');
    expect(host()).to.equal('true');
    expect(base()).to.equal('true');
    await settle();
    expect(host()).to.equal('true');
    await finish();
    expect(host()).to.equal('false');
    expect(base()).to.equal('false');
  });

  for (const initialization of ['eager', 'idle'] as const) {
    it(`keeps an off-screen ${initialization} map busy until built`, async () => {
      const { element, host, base, finish } = await deferredMap(initialization);
      expect(host()).to.equal('true');
      expect(base()).to.equal('true');
      await settle();
      expect(host()).to.equal('true');
      expect(base()).to.equal('true');
      await finish();
      expect(element.map !== undefined).to.equal(true);
      expect(host()).to.equal('false');
      expect(base()).to.equal('false');
    });
  }

  it('is not busy while an interaction map waits for input, even while the peer prefetches', async () => {
    const { element, host, base, finish } = await deferredMap('interaction', '0px');
    expect(host()).to.equal('false');
    expect(base()).to.equal('false');
    element.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await element.updateComplete;
    expect(host()).to.equal('true');
    expect(base()).to.equal('true');
    await finish();
    expect(host()).to.equal('false');
    expect(base()).to.equal('false');
  });

  it('recovers when the style is cleared between peer prefetch and interaction', async () => {
    const { element, prefetch } = await deferredMap('interaction', '0px');
    element.strings = { mapStyleRequired: 'Choose a map style' };
    prefetch();
    await waitUntil(() => element.shadowRoot!.querySelector('[part="initialization-activate"]') !== null);
    element.mapStyle = undefined;
    element.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await waitUntil(() => element.shadowRoot!.querySelector('[part="error"]')?.textContent?.trim() === 'Choose a map style');
    expect(element.map === undefined).to.equal(true);
    element.mapStyle = LYRA_MAP_EMPTY_STYLE;
    await waitUntil(() => element.map !== undefined, 'restoring the style constructs the prefetched engine');
    expect(element.shadowRoot!.querySelectorAll('[part="error"]').length).to.equal(0);
  });

  it('follows a sought track before interaction admits the renderer', async () => {
    const { element, finish } = await deferredMap('interaction', '0px');
    element.zoom = 3;
    element.playbackFollowMinZoom = 7;
    element.playbackFollow = true;
    element.playbackTrack = [{ time: 0, longitude: 1, latitude: 2 }, { time: 100, longitude: 4, latitude: 6 }];
    await element.updateComplete;
    expect(element.seekTrack(100)).to.equal(true);
    expect(element.map === undefined).to.equal(true);
    element.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await finish();
    const peer = element.map as unknown as BusyTestMap;
    await waitUntil(() => peer.center.lng === 4 && peer.center.lat === 6 && peer.zoom === 7,
      'renderer did not apply the most recent track position and zoom floor');
  });

  it('preserves an authored false while loading and across reconnect until the attribute is removed', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div style="width:320px;height:240px"></div>`);
    const element = document.createElement('lr-map') as LyraMap;
    element.engine = 'maplibre';
    element.initialization = 'eager';
    element.mapStyle = LYRA_MAP_EMPTY_STYLE;
    type Peer = { Map: typeof BusyTestMap };
    const pending: Array<(peer: Peer) => void> = [];
    (element as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary =
      () => new Promise<Peer>(resolve => { pending.push(resolve); });
    const hostBusy = () => element.getAttribute('aria-busy');
    const baseBusy = () => element.shadowRoot?.querySelector('[part="base"]')?.getAttribute('aria-busy');
    const finish = async (index: number) => {
      pending[index]!({ Map: BusyTestMap });
      await waitUntil(() => element.map !== undefined, 'the map engine did not finish loading');
      await element.updateComplete;
    };

    element.setAttribute('aria-busy', 'false');
    wrapper.append(element);
    await element.updateComplete;
    expect(hostBusy()).to.equal('false');
    expect(baseBusy()).to.equal('true');

    element.removeAttribute('aria-busy');
    await element.updateComplete;
    expect(hostBusy()).to.equal('true');
    expect(baseBusy()).to.equal('true');

    element.ariaBusy = 'true';
    await finish(0);
    expect(hostBusy()).to.equal('true');
    expect(baseBusy()).to.equal('false');

    element.ariaBusy = 'false';
    element.pickMode = true;
    await element.updateComplete;
    expect(hostBusy()).to.equal('false');
    expect(baseBusy()).to.equal('false');

    element.remove();
    await Promise.resolve();
    wrapper.append(element);
    await element.updateComplete;
    expect(hostBusy()).to.equal('false');
    expect(baseBusy()).to.equal('true');

    element.removeAttribute('aria-busy');
    await element.updateComplete;
    expect(hostBusy()).to.equal('true');
    expect(baseBusy()).to.equal('true');

    await finish(1);
    expect(hostBusy()).to.equal('false');
    expect(baseBusy()).to.equal('false');
  });
});
