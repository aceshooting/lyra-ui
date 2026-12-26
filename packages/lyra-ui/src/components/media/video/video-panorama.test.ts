import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-video.js';
import type { LyraVideo } from './video.class.js';
import type { Engine3dHost, Engine3dInstance } from '../../../internal/engine-3d-loader.js';
import { panoramaLoader, panoramaEnvironment } from '../image-viewer/image-viewer-panorama.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

const urls: string[] = [];
async function ready(el: LyraVideo): Promise<HTMLVideoElement> {
  const video = el.getVideoElement()!;
  const response = await fetch(new URL('../media-card/fixtures/sample.mp4', import.meta.url));
  expect(response.ok).to.equal(true);
  const blob = new Blob([await response.arrayBuffer()], { type: 'video/mp4' });
  const url = URL.createObjectURL(blob); urls.push(url);
  el.src = url;
  await waitUntil(() => video.readyState >= 2 && video.videoWidth > 0, 'Native media must decode before panorama admission', { timeout: 15000 });
  expect(video.error === null).to.equal(true);
  expect(video.duration, 'The complete MP4 fixture must expose its two-second timeline').to.equal(2);
  video.pause();
  return video;
}

describe('lr-video panorama', function () {
  // Native decoder startup has its own 15-second deadline in ready().
  this.timeout(20000);
  const available = panoramaEnvironment.available;
  let creates: number, disposed: number;
  let media: HTMLVideoElement | undefined;
  let host: Engine3dHost;
  beforeEach(async () => {
    // Let the previous fixture's deferred disconnect teardown land before the counters reset.
    await aTimeout(0);
    creates = disposed = 0; media = undefined;
    panoramaEnvironment.available = () => true;
    panoramaLoader.override(async () => ({ createEngine: (): Engine3dInstance => {
      creates++;
      return { contract: 1, async mount(_container, callbacks) { host = callbacks; },
        setData(data) { media = (data as { source: { video: HTMLVideoElement } }).source.video; },
        setCamera() {}, setStyle() {}, setState() {}, resize() {}, dispose() { disposed++; } };
    } }));
  });
  afterEach(() => { panoramaEnvironment.available = available; panoramaLoader.override(undefined); });
  afterEach(() => { for (const url of urls.splice(0)) URL.revokeObjectURL(url); });

  it('does not import an engine under default settings', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video style="inline-size:480px;block-size:320px"></lr-video>`);
    await ready(el); await el.updateComplete;
    expect(el.engine).to.equal('builtin'); expect(el.projection).to.equal('flat'); expect(creates).to.equal(0);
  });

  it('reuses the native player and preserves playback preferences and tracks across switches', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video style="inline-size:480px;block-size:320px" controls="full" .volume=${0.4}></lr-video>`);
    const video = await ready(el);
    const nativeVolume = video.volume; expect(nativeVolume).to.be.closeTo(0.4, 0.000001);
    const track = video.addTextTrack('captions', 'English', 'en'); track.mode = 'hidden';
    await waitUntil(() => {
      for (let index = 0; index < video.seekable.length; index++) {
        if (video.seekable.start(index) <= 0.7 && video.seekable.end(index) >= 0.7) return true;
      }
      return false;
    }, 'The native fixture must expose the requested position as seekable');
    const sought = oneEvent(video, 'seeked'); el.currentTime = 0.7; await sought;
    expect(Math.abs(video.currentTime - 0.7) < 0.01, 'The native seek must finish before switching engines').to.equal(true);
    expect(video.paused).to.equal(true);
    el.engine = 'webgl'; el.projection = 'equirectangular';
    await el.updateComplete;
    const viewport = el.shadowRoot!.querySelector<HTMLElement>('[part="panorama"]')!;
    const surface = el.shadowRoot!.querySelector<HTMLElement>('[part="panorama-engine"]')!;
    expect(surface.getBoundingClientRect().height).to.be.greaterThan(0);
    expect(surface.getBoundingClientRect().height).to.be.closeTo(viewport.getBoundingClientRect().height, 1);
    await waitUntil(() => media === video);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="panorama"]')?.hasAttribute('data-ready') === true, 'media readiness and renderer readiness reach the DOM');
    expect(el.shadowRoot!.querySelectorAll('video').length).to.equal(1);
    expect(video.volume).to.equal(nativeVolume);
    el.src = el.src; await el.updateComplete;
    expect(disposed).to.equal(0); expect(Math.abs(video.currentTime - 0.7) < 0.01).to.equal(true);
    el.projection = 'flat'; await el.updateComplete;
    expect(el.getVideoElement() === video).to.equal(true); expect(video.textTracks[0] === track).to.equal(true);
    expect(track.mode).to.equal('hidden'); expect(video.volume).to.equal(nativeVolume); expect(Math.abs(video.currentTime - 0.7) < 0.01).to.equal(true); expect(disposed).to.equal(1);
  });

  it('keeps the panorama in the media row when narrow controls drop below the picture', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video style="inline-size:320px" controls="full" engine="webgl" projection="equirectangular"></lr-video>`);
    const video = await ready(el);
    await el.updateComplete;
    const root = el.shadowRoot!;
    const viewport = root.querySelector<HTMLElement>('[part="panorama"]')!.getBoundingClientRect();
    const picture = video.getBoundingClientRect();
    const controls = root.querySelector<HTMLElement>('[part="controls-overlay"]')!.getBoundingClientRect();
    expect(picture.bottom).to.be.at.most(controls.top + 1);
    const box = (rect: DOMRect) => [rect.top, rect.height, rect.width].map(Math.round);
    expect(box(viewport)).to.deep.equal(box(picture));
  });

  it('restores context without replacing native video, and invalidates old media callbacks', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video style="inline-size:480px;block-size:320px" engine="webgl" projection="equirectangular" .hotspots=${[{ id: 'exit', yaw: 0, pitch: 0 }]}></lr-video>`);
    const video = await ready(el);
    await el.updateComplete;
    const viewport = el.shadowRoot!.querySelector<HTMLElement>('[part="panorama"]')!;
    const surface = el.shadowRoot!.querySelector<HTMLElement>('[part="panorama-engine"]')!;
    expect(surface.getBoundingClientRect().height).to.be.greaterThan(0);
    expect(surface.getBoundingClientRect().height).to.be.closeTo(viewport.getBoundingClientRect().height, 1);
    await waitUntil(() => media === video);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="panorama"]')?.hasAttribute('data-ready') === true, 'media readiness and renderer readiness reach the DOM');
    const previous = host;
    const fallback = oneEvent(el, 'lr-engine-fallback'); host.lost('context-lost');
    expect((await fallback).detail.reason).to.equal('context-lost'); await el.updateComplete;
    host.restored!(); await el.updateComplete;
    expect(el.getVideoElement() === video).to.equal(true);
    let selected = 0; el.addEventListener('lr-panorama-hotspot-select', () => { selected++; });
    el.src = 'data:video/mp4;base64,AAAA'; await el.updateComplete;
    previous.pick(0, { shift: false, ctrl: false, double: false });
    expect(selected).to.equal(0);
  });

  it('keeps the admitted panorama renderer through transient native buffering', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video style="inline-size:480px;block-size:320px" engine="webgl" projection="equirectangular"></lr-video>`);
    expect(creates).to.equal(0);
    const video = await ready(el);
    await waitUntil(() => media === video && el.shadowRoot!.querySelector('[part="panorama"]')?.hasAttribute('data-ready') === true);
    const admitted = host;
    const descriptor = Object.getOwnPropertyDescriptor(video, 'readyState');
    let readyState = 1;
    try {
      Object.defineProperty(video, 'readyState', { configurable: true, get: () => readyState });
      el.panoramaCamera = { ...el.panoramaCamera, yaw: 0.2 }; await el.updateComplete;
      expect(disposed, 'buffering must retain the admitted renderer').to.equal(0);
      expect(creates).to.equal(1); expect(host === admitted).to.equal(true);
      expect(el.getVideoElement() === video).to.equal(true);
      expect(el.shadowRoot!.querySelector('[part="panorama"]')?.hasAttribute('data-ready')).to.equal(true);
      readyState = 4;
      el.panoramaCamera = { ...el.panoramaCamera, yaw: 0.4 }; await el.updateComplete;
      expect(disposed).to.equal(0); expect(creates).to.equal(1); expect(host === admitted).to.equal(true);
      readyState = 1;
      host.lost('context-lost');
      await waitUntil(() => el.shadowRoot!.querySelector('[part="panorama-notice"]') !== null, 'context-lost notice renders while buffered');
      expect(disposed).to.equal(0); expect(host === admitted).to.equal(true);
      host.restored!(); await el.updateComplete;
      expect(disposed).to.equal(0); expect(creates).to.equal(1);
      video.dispatchEvent(new Event('emptied')); await el.updateComplete;
      expect(disposed).to.equal(1); expect(creates).to.equal(1);
      expect(el.getVideoElement() === video).to.equal(true);
      await waitUntil(() => el.shadowRoot!.querySelector('[part="panorama"]')?.hasAttribute('data-ready') === false);
      readyState = 4;
      video.dispatchEvent(new Event('loadeddata'));
      await waitUntil(() => creates === 2 && el.shadowRoot!.querySelector('[part="panorama"]')?.hasAttribute('data-ready') === true);
      expect(host === admitted).to.equal(false); expect(el.getVideoElement() === video).to.equal(true);
      const parent = el.parentNode!;
      el.remove(); await aTimeout(0); expect(disposed).to.equal(2);
      readyState = 1;
      parent.appendChild(el); await el.updateComplete;
      expect(creates, 'reconnection must wait for a decoded frame').to.equal(2);
      readyState = 4;
      el.panoramaCamera = { ...el.panoramaCamera, yaw: 0.6 };
      await waitUntil(() => creates === 3 && el.shadowRoot!.querySelector('[part="panorama"]')?.hasAttribute('data-ready') === true);
      expect(el.getVideoElement() === video).to.equal(true);
    } finally {
      if (descriptor) Object.defineProperty(video, 'readyState', descriptor);
      else Reflect.deleteProperty(video, 'readyState');
    }
  });

  it('publishes normalized native camera changes and ignores callbacks from retired media', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video style="inline-size:480px;block-size:320px" engine="webgl" projection="equirectangular"></lr-video>`);
    const video = await ready(el);
    await waitUntil(() => media === video && el.shadowRoot!.querySelector('[part="panorama"]')?.hasAttribute('data-ready') === true);
    const previous = host;
    const cameras: unknown[] = [];
    el.addEventListener('lr-panorama-camera-change', event => cameras.push(event.detail));
    previous.camera!({ yaw: Math.PI * 3, pitch: 100, fieldOfView: 200 });
    await el.updateComplete;
    expect(el.panoramaCamera).to.deep.equal({ yaw: -Math.PI, pitch: Math.PI / 2 - 0.01, fieldOfView: 100 });
    expect(cameras).to.deep.equal([{ camera: el.panoramaCamera }]);
    const accepted = el.panoramaCamera;
    el.projection = 'flat'; await el.updateComplete;
    previous.camera!({ yaw: 0, pitch: 0, fieldOfView: 75 });
    await el.updateComplete;
    expect(el.panoramaCamera).to.deep.equal(accepted);
    expect(cameras.length).to.equal(1);
    expect(el.getVideoElement() === video).to.equal(true);
    el.projection = 'equirectangular';
    await waitUntil(() => host !== previous && el.shadowRoot!.querySelector('[part="panorama"]')?.hasAttribute('data-ready') === true);
    host.camera!({ yaw: 0.5, pitch: -0.25, fieldOfView: 60 }); await el.updateComplete;
    expect(el.panoramaCamera).to.deep.equal({ yaw: 0.5, pitch: -0.25, fieldOfView: 60 });
    expect(cameras.length).to.equal(2);
  });
  it('restores the same native video and localized fallback when renderer cleanup throws', async () => {
    panoramaLoader.override(async () => ({ createEngine: (): Engine3dInstance => ({
      contract: 1, async mount(_target, callbacks) { host = callbacks; },
      setStyle() {}, setData() {}, setCamera() {}, resize() {},
      dispose() { disposed++; throw new Error('private cleanup detail'); },
    }) }));
    const el = await fixture<LyraVideo>(html`<lr-video engine="webgl" projection="equirectangular"
      style="inline-size:480px;block-size:320px"
      .strings=${{ engine3dError: 'Renderer unavailable', engine3dShowingBuiltin: 'Native video restored' }}></lr-video>`);
    const video = await ready(el);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="panorama"]')?.hasAttribute('data-ready') === true);
    const reasons: string[] = [];
    el.addEventListener('lr-engine-fallback', event => reasons.push(event.detail.reason));
    host.lost('error');
    await waitUntil(() => el.shadowRoot!.querySelector('[part="panorama-notice"]')?.textContent?.includes('Renderer unavailable') === true, 'the scheduled fallback reaches the DOM');
    expect(reasons).to.deep.equal(['error']);
    expect(disposed).to.equal(1);
    expect(el.getVideoElement() === video).to.equal(true);
    expect(video.hasAttribute('data-panorama')).to.equal(false);
    expect(video.hasAttribute('aria-hidden')).to.equal(false);
    const notice = el.shadowRoot!.querySelector('[part="panorama-notice"]')!;
    expect(notice.textContent).to.include('Renderer unavailable').and.to.include('Native video restored');
    expect(notice.textContent).not.to.include('private cleanup detail');
    el.remove(); expect(disposed).to.equal(1);
  });

  it('hands poster play focus to the control-bar play button even when hotspots are listed', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video style="inline-size:480px;block-size:320px" poster="https://example.test/poster.jpg"
      engine="webgl" projection="equirectangular" .hotspots=${[{ id: 'exit', yaw: 0, pitch: 0 }]}></lr-video>`);
    await el.updateComplete;
    const root = el.shadowRoot!;
    expect(root.querySelector('[part="panorama-hotspot"][tabindex="0"]') !== null, 'a hotspot is listed').to.equal(true);
    const video = el.getVideoElement()!;
    video.play = () => Promise.resolve();
    const poster = root.querySelector<HTMLButtonElement>('[part="poster-play-button"]')!;
    await focusByKeyboard(poster);
    poster.click();
    video.dispatchEvent(new Event('play'));
    await el.updateComplete;
    expect(root.querySelector('[part="poster-play-button"]') === null).to.equal(true);
    expect(root.activeElement?.getAttribute('data-control') ?? root.activeElement?.getAttribute('part')).to.equal('play');
  });

  it('supports keyboard panning, hotspot picking, and pagination focus handoff', async () => {
    const hotspots = Array.from({ length: 205 }, (_, index) => ({
      id: `spot-${index}`,
      label: `Spot ${index}`,
      yaw: (index % 12) * 0.2,
      pitch: 0,
    }));
    const el = await fixture<LyraVideo>(html`<lr-video style="inline-size:480px;block-size:320px"
      engine="webgl" projection="equirectangular" .hotspots=${hotspots}></lr-video>`);
    const video = await ready(el);
    await waitUntil(() => media === video && el.shadowRoot!.querySelector('[part="panorama"]')?.hasAttribute('data-ready') === true);

    const root = el.shadowRoot!;
    const viewport = root.querySelector<HTMLElement>('[part="panorama"]')!;
    const cameraChanged = oneEvent(el, 'lr-panorama-camera-change');
    viewport.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    expect((await cameraChanged).detail.camera.yaw).to.not.equal(0);

    const picked = oneEvent(el, 'lr-panorama-hotspot-select');
    host.pick(0, { shift: false, ctrl: false, double: false });
    expect((await picked).detail.id).to.equal('spot-0');

    const pageButtons = [...root.querySelectorAll<HTMLButtonElement>('[part="panorama-page"]')];
    expect(pageButtons.length).to.equal(2);
    const nextButton = pageButtons[1]!;
    await focusByKeyboard(nextButton);
    nextButton.click();
    await el.updateComplete;
    await waitUntil(() => nextButton.disabled === true, 'next page button disables on final page');
    const focused = root.activeElement;
    expect(focused?.getAttribute('part') === 'panorama-hotspot' || focused?.getAttribute('part') === 'panorama-page').to.equal(true);
  });

  it('withholds unready buffered media when no context-loss notice is active', async () => {
    let releaseMount!: () => void;
    panoramaLoader.override(async () => ({ createEngine: (): Engine3dInstance => {
      creates++;
      return {
        contract: 1,
        async mount(_container, callbacks) {
          host = callbacks;
          await new Promise<void>(resolve => { releaseMount = resolve; });
        },
        setData(data) { media = (data as { source: { video: HTMLVideoElement } }).source.video; },
        setCamera() {}, setStyle() {}, setState() {}, resize() {}, dispose() { disposed++; },
      };
    } }));
    const el = await fixture<LyraVideo>(html`<lr-video style="inline-size:480px;block-size:320px"
      engine="webgl" projection="equirectangular"></lr-video>`);
    const video = await ready(el);
    await waitUntil(() => releaseMount !== undefined, 'engine mount started');
    const descriptor = Object.getOwnPropertyDescriptor(video, 'readyState');
    try {
      Object.defineProperty(video, 'readyState', { configurable: true, get: () => 1 });
      el.panoramaCamera = { ...el.panoramaCamera, yaw: 0.3 };
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="panorama"]')?.hasAttribute('data-ready')).to.equal(false);
    } finally {
      releaseMount();
      if (descriptor) Object.defineProperty(video, 'readyState', descriptor);
      else Reflect.deleteProperty(video, 'readyState');
    }
  });

});
