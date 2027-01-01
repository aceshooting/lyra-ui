import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { ControlMapEngine, FakeGeolocateControl, installMapTestEnv } from '../../../../test/map-test-harness.js';
import '../../lr-map.js';
import { LYRA_MAP_EMPTY_STYLE, type LyraMap } from '../../lr-map.js';
import { defineLazyChildren } from '../../../internal/lazy-children.js';
import { oncePerPage } from '../../../../test/once-per-page.js';

class MenuMapEngine extends ControlMapEngine {
  getBounds() { return { getWest: () => -10, getSouth: () => -10, getEast: () => 10, getNorth: () => 10 }; }
  unproject(point: readonly [number, number]) { return { lng: point[0] / 10, lat: -point[1] / 10 }; }
}
class StubMarker {
  private readonly element = document.createElement('div');
  setLngLat(): this { return this; }
  setPopup(): this { return this; }
  addTo(): this { return this; }
  getElement(): HTMLElement { return this.element; }
  remove(): void {}
}
class StubPopup {
  setText(): this { return this; }
  setHTML(): this { return this; }
  on(): this { return this; }
  isOpen(): boolean { return false; }
  getElement(): undefined { return undefined; }
}

// Its own file: lr-context-menu and lr-menu-item register once per page, and must start undefined here.
describe('lr-map deferred coordinate menu reveal', () => {
  let restoreEnv: (() => void) | undefined;
  beforeEach(() => { restoreEnv = installMapTestEnv(); });
  afterEach(() => { restoreEnv?.(); restoreEnv = undefined; });

  it('does not paint undefined coordinate menu items before lr-context-menu and lr-menu-item are defined', async function () {
    oncePerPage(this);
    let releaseMenu!: () => void;
    let menuRequests = 0;
    const heldMenu = new Promise<void>((resolve) => { releaseMenu = resolve; });
    defineLazyChildren('map', {
      'context-menu': () => {
        menuRequests += 1;
        return heldMenu.then(() => import('../../lr-context-menu.js'));
      },
      'menu-item': () => heldMenu.then(() => import('../../lr-menu-item.js')),
      skeleton: () => import('../../lr-skeleton.js'),
    });
    expect(customElements.get('lr-context-menu') === undefined, 'lr-context-menu starts undefined').to.equal(true);
    expect(customElements.get('lr-menu-item') === undefined, 'lr-menu-item starts undefined').to.equal(true);

    const wrapper = await fixture<HTMLDivElement>(html`<div style="width:320px;height:240px"></div>`);
    const el = document.createElement('lr-map') as LyraMap;
    el.style.cssText = 'width:100%;height:100%';
    el.engine = 'maplibre';
    el.initialization = 'eager';
    el.mapStyle = LYRA_MAP_EMPTY_STYLE;
    el.controls = { attribution: false };
    el.coordinateMenu = true;
    (el as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => ({
      Map: MenuMapEngine, Marker: StubMarker, Popup: StubPopup, GeolocateControl: FakeGeolocateControl,
    });
    wrapper.append(el);
    await waitUntil(() => el.map !== undefined);
    await el.updateComplete;

    const peer = el.map as unknown as MenuMapEngine;
    peer.ready = true;
    peer.fire('load');
    await el.whenStyleReady();
    peer.triggerRepaint();
    await el.whenIdle();

    const at = { point: { x: 20, y: 20 }, lngLat: { lng: 1, lat: 2 }, originalEvent: new MouseEvent('contextmenu') };
    peer.fire('contextmenu', at);

    await waitUntil(() => menuRequests === 1, 'context-menu import requested');
    // wait-reason: confirm undefined coordinate menu items never paint while loading.
    await new Promise((resolve) => setTimeout(resolve, 60));
    const undefinedMenu = el.shadowRoot!.querySelector<HTMLElement>('[data-coordinate-menu]:not(:defined)');
    expect(
      undefinedMenu === null || getComputedStyle(undefinedMenu).display === 'none',
      'no visible undefined lr-context-menu while loading',
    ).to.equal(true);
    expect(
      el.shadowRoot!.querySelectorAll('[data-coordinate-menu] lr-menu-item:not(:defined)').length === 0
        || (undefinedMenu !== null && getComputedStyle(undefinedMenu).display === 'none'),
      'no visible undefined menu items while loading',
    ).to.equal(true);

    // A click while pending cancels the coordinate menu; a fresh contextmenu opens once resolved.
    peer.fire('click', { point: { x: 25, y: 25 }, lngLat: { lng: 1, lat: 2 }, originalEvent: new MouseEvent('click') });
    await el.updateComplete;
    peer.fire('contextmenu', at);

    releaseMenu();
    await waitUntil(
      () => el.shadowRoot!.querySelector<HTMLElement & { open?: boolean }>('[data-coordinate-menu]:defined')?.open === true,
      'coordinate menu opens once defined',
      { timeout: 5000 },
    );
    expect(el.shadowRoot!.querySelectorAll('[data-coordinate-menu] lr-menu-item:not(:defined)').length).to.equal(0);
  });
});
