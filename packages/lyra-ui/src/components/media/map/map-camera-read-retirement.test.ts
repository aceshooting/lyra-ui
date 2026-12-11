import { expect, fixture, fixtureCleanup, html, waitUntil } from '@open-wc/testing';
import { twoFrames } from '../../../../test/frames.js';
import { installCameraPeerEnvironment } from '../../../../test/map-camera-peer.js';
import { ControlMapEngine } from '../../../../test/map-control-engine.js';
import { LYRA_MAP_EMPTY_STYLE, type LyraMap } from '../../lr-map.js';

class ReadRetirementMap extends ControlMapEngine {
  beforeBounds?: () => void;
  getBounds() {
    this.beforeBounds?.();
    return { getWest: () => -10, getSouth: () => -20, getEast: () => 10, getNorth: () => 20 };
  }
}

type Report = { center: readonly number[]; zoom: number; bounds?: readonly (readonly number[])[] };

function reports(element: LyraMap, name: 'lr-map-move' | 'lr-map-view-change'): Report[] {
  const captured: Report[] = [];
  // Listen on the element: a retired dispatch would no longer bubble to its former parent.
  element.addEventListener(name, event => { captured.push((event as CustomEvent<Report>).detail); });
  return captured;
}

async function ready(element: LyraMap): Promise<ReadRetirementMap> {
  await waitUntil(() => element.map !== undefined, 'the current peer is constructed');
  const peer = element.map as unknown as ReadRetirementMap;
  peer.ready = true; peer.fire('load');
  await element.whenStyleReady(); await element.updateComplete; await twoFrames();
  return peer;
}

async function mount() {
  const wrapper = await fixture<HTMLDivElement>(html`<div style="width:320px;height:240px"></div>`);
  const element = document.createElement('lr-map') as LyraMap;
  element.style.cssText = 'width:100%;height:100%';
  element.engine = 'maplibre'; element.initialization = 'eager';
  element.mapStyle = LYRA_MAP_EMPTY_STYLE; element.controls = { attribution: false };
  element.center = [12, 34]; element.zoom = 5;
  (element as unknown as { loadLibrary: () => Promise<unknown> }).loadLibrary = async () => ({ Map: ReadRetirementMap });
  wrapper.append(element);
  return { wrapper, element, peer: await ready(element) };
}

function settleUserCamera(peer: ReadRetirementMap): void {
  // No queued move: this reaches settled reflection independently of the frame-report path.
  peer.fire('moveend', { originalEvent: new MouseEvent('mouseup') });
}

describe('lr-map camera reporting after native read retirement', () => {
  let restore: () => void;
  beforeEach(() => {
    restore = installCameraPeerEnvironment();
    ReadRetirementMap.initialReady = false; ReadRetirementMap.prepare = undefined;
  });
  afterEach(() => { fixtureCleanup(); restore(); });

  it('ignores queued input and camera events from the previous peer after reconnection', async () => {
    const { wrapper, element, peer } = await mount();
    const events = ['click', 'mousemove', 'move', 'moveend', 'boxzoomend', 'load', 'error'];
    const queued = events.map(type => ({ type, listeners: [...peer.listeners.get(type) ?? []] }));
    expect(queued.every(entry => entry.listeners.length > 0)).to.equal(true);
    element.remove();
    await twoFrames();
    wrapper.append(element);
    const replacement = await ready(element);
    const moves = reports(element, 'lr-map-move'), views = reports(element, 'lr-map-view-change');
    let clicks = 0, loads = 0;
    element.addEventListener('lr-map-click', () => { clicks++; });
    element.addEventListener('lr-map-load', () => { loads++; });
    for (const { type, listeners } of queued) {
      for (const listener of listeners) listener({ type, point: { x: 1, y: 1 }, lngLat: { lng: 2, lat: 3 },
        originalEvent: new MouseEvent('mouseup') });
    }
    await twoFrames();
    expect([clicks, loads, moves.length, views.length]).to.deep.equal([0, 0, 0, 0]);
    replacement.center = { lng: 7, lat: 9 };
    settleUserCamera(replacement);
    expect(views.map(view => view.center)).to.deep.equal([[7, 9]]);
  });

  it('retires old playback progress when a follow camera observer replaces the track', async () => {
    const { element } = await mount();
    element.playbackFollow = true;
    element.playbackTrack = [{ time: 0, longitude: 1, latitude: 2 }, { time: 100, longitude: 4, latitude: 5 }];
    await element.updateComplete; await twoFrames();
    const times: number[] = [];
    element.addEventListener('lr-map-playback-progress', event => { times.push(event.detail.time); });
    element.addEventListener('lr-map-view-change', () => {
      element.playbackTrack = [{ time: 1000, longitude: 6, latitude: 7 }, { time: 2000, longitude: 8, latitude: 9 }];
    }, { once: true });
    expect(element.seekTrack(100)).to.equal(true);
    await element.updateComplete; await twoFrames();
    expect(times).to.deep.equal([1000]);
    expect(element.center).to.deep.equal([6, 7]);
  });

  for (const method of ['getCenter', 'getBounds'] as const) {
    it(`does not publish a queued move when ${method} retires the peer while returning valid data`, async () => {
      const { wrapper, element, peer } = await mount();
      const moves = reports(element, 'lr-map-move');
      peer.center = { lng: 23, lat: 45 }; peer.fire('move');
      await waitUntil(() => moves.length === 1, 'ordinary queued movement reports its camera');
      expect(moves[0]!.center).to.deep.equal([23, 45]);
      expect(moves[0]!.bounds).to.deep.equal([[-10, -20], [10, 20]]);
      moves.length = 0;
      let retired = false;
      const retire = () => {
        peer.beforeGetCenter = undefined; peer.beforeBounds = undefined;
        retired = true; element.remove();
      };
      if (method === 'getCenter') peer.beforeGetCenter = retire;
      else peer.beforeBounds = retire;
      peer.fire('move');
      await waitUntil(() => retired, 'the queued report reached the retiring native read');
      await twoFrames();
      expect(peer.removed).to.equal(true);
      expect(moves.length, 'successful native data cannot authorize a retired movement event').to.equal(0);

      wrapper.append(element);
      const replacement = await ready(element);
      expect(replacement === peer).to.equal(false);
      moves.length = 0;
      replacement.center = { lng: 31, lat: 42 }; replacement.fire('move');
      await waitUntil(() => moves.length === 1, 'a replacement peer can report movement');
      expect(moves[0]!.center).to.deep.equal([31, 42]);
    });
  }

  for (const edge of ['getWest', 'getSouth', 'getEast', 'getNorth'] as const) {
    it(`stops reading and publishing bounds when ${edge} retires the peer`, async () => {
      const { element, peer } = await mount();
      const views = reports(element, 'lr-map-view-change');
      const bounds = peer.getBounds();
      const reads: string[] = [];
      for (const method of ['getWest', 'getSouth', 'getEast', 'getNorth'] as const) {
        const original = bounds[method];
        bounds[method] = () => {
          reads.push(method);
          if (method === edge) element.remove();
          return original();
        };
      }
      peer.getBounds = () => bounds;
      settleUserCamera(peer);
      expect(reads.at(-1)).to.equal(edge);
      expect(views.length).to.equal(0);
      await Promise.resolve();
      expect(peer.removed).to.equal(true);
    });
  }

  it('does not overwrite newly authored camera state when a settled camera getter retires its peer', async () => {
    const { wrapper, element, peer } = await mount();
    const views = reports(element, 'lr-map-view-change');
    peer.center = { lng: 23, lat: 45 }; peer.zoom = 6;
    settleUserCamera(peer);
    expect(views.length).to.equal(1);
    expect(element.center).to.deep.equal([23, 45]); expect(element.zoom).to.equal(6);
    await element.updateComplete; await twoFrames(); views.length = 0;
    let retired = false;
    peer.beforeGetCenter = () => {
      peer.beforeGetCenter = undefined;
      retired = true; element.remove();
      element.center = [70, 20]; element.zoom = 9;
    };
    settleUserCamera(peer);
    expect(retired, 'the settled camera read actually retired its peer').to.equal(true);
    expect(element.center, 'retired native coordinates cannot replace a newer authored camera').to.deep.equal([70, 20]);
    expect(element.zoom).to.equal(9);
    expect(views.length).to.equal(0);
    await Promise.resolve();
    expect(peer.removed).to.equal(true);

    wrapper.append(element);
    const replacement = await ready(element);
    expect(replacement === peer).to.equal(false);
    expect(element.center).to.deep.equal([70, 20]); expect(element.zoom).to.equal(9);
    views.length = 0;
    replacement.center = { lng: 31, lat: 42 }; replacement.zoom = 7;
    settleUserCamera(replacement);
    expect(views.length).to.equal(1);
    expect(views[0]!.center).to.deep.equal([31, 42]);
    expect(element.center).to.deep.equal([31, 42]); expect(element.zoom).to.equal(7);
  });

  it('does not publish settled camera notification when its bounds read retires the peer', async () => {
    const { wrapper, element, peer } = await mount();
    const views = reports(element, 'lr-map-view-change');
    settleUserCamera(peer);
    expect(views.length).to.equal(1);
    expect(views[0]!.bounds).to.deep.equal([[-10, -20], [10, 20]]);
    views.length = 0;
    let retired = false;
    peer.beforeBounds = () => {
      peer.beforeBounds = undefined;
      retired = true; element.remove();
    };
    settleUserCamera(peer);
    expect(retired, 'the settled bounds read actually retired its peer').to.equal(true);
    expect(views.length, 'camera data collected before retirement cannot publish afterward').to.equal(0);
    await Promise.resolve();
    expect(peer.removed).to.equal(true);

    wrapper.append(element);
    const replacement = await ready(element);
    expect(replacement === peer).to.equal(false);
    views.length = 0;
    replacement.center = { lng: 31, lat: 42 }; settleUserCamera(replacement);
    expect(views.length).to.equal(1);
    expect(views[0]!.center).to.deep.equal([31, 42]);
    expect(views[0]!.bounds).to.deep.equal([[-10, -20], [10, 20]]);
  });
  it('discards a padded viewport if the renderer disconnects while projecting a corner', async () => {
    const { element, peer, wrapper } = await mount();
    let padding: unknown;
    Object.assign(peer, { setPadding(value: unknown) { padding = value; } });
    element.cameraPadding = { left: 12, right: 12, top: 8, bottom: 8 };
    await element.updateComplete;
    expect(padding).to.deep.equal(element.cameraPadding);
    let corners = 0;
    Object.assign(peer, { unproject() {
      if (++corners === 2) element.remove();
      return { lng: 1, lat: 2 };
    } });
    expect(element.getVisibleBounds()).to.equal(null);
    expect(corners).to.equal(2);
    await twoFrames();
    wrapper.append(element);
    await ready(element);
    expect(element.getVisibleBounds({ padded: false })).to.deep.equal([[-10, -20], [10, 20]]);
  });

  for (const late of ['resolve', 'reject'] as const) {
    it(`keeps the replacement renderer and camera when a previous library load settles by ${late}`, async () => {
      const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
      const element = document.createElement('lr-map') as LyraMap;
      element.initialization = 'eager'; element.mapStyle = LYRA_MAP_EMPTY_STYLE;
      element.controls = { attribution: false };
      let settleOld!: () => void;
      const pending = new Promise((resolve, reject) => {
        settleOld = late === 'resolve' ? () => resolve({ Map: ReadRetirementMap }) : () => reject(new Error('Previous renderer unavailable'));
      });
      let connections = 0;
      (element as unknown as { loadLibrary(): Promise<unknown> }).loadLibrary = async () =>
        ++connections === 1 ? pending : { Map: ReadRetirementMap };
      let loads = 0;
      element.addEventListener('lr-map-load', () => { loads++; });
      wrapper.append(element);
      await waitUntil(() => connections === 1);
      element.remove();
      await twoFrames();
      element.center = [8, 9];
      wrapper.append(element);
      const replacement = await ready(element);
      settleOld();
      await twoFrames();
      expect(element.map === replacement).to.equal(true);
      expect(element.center).to.deep.equal([8, 9]);
      expect(loads).to.equal(1);
      expect(element.shadowRoot!.querySelectorAll('[part="error"]').length).to.equal(0);
    });
  }

});
