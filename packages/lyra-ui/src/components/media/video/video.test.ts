import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { aTimeout, fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-video.js';
import '../../lr-video-playlist.js';
import type { LyraVideo } from '../../lr-video.js';
import { sinkTexts } from '../../../../test/announcements.js';
import { VIDEO_SRC, nativeVideo, restoreOwnProperty, stubPlayback } from '../../../../test/video-fixtures.js';

expectLocaleFallback('ar-EG', ['avPlayerPosition', 'play', 'playbackPosition', 'videoEnterFullscreen', 'videoMute', 'videoPlayerLabel', 'videoTimeReadout', 'videoVolume']);

describe('lr-video public contract', () => {
  it('exposes the documented defaults and always opts into inline playback', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
    const media = nativeVideo(el);
    expect(el.autoplay).to.be.false;
    expect(el.autoplayMuted).to.be.false;
    expect(el.autoplayOnVisible).to.be.false;
    expect(el.controls).to.equal('standard');
    expect(el.currentTime).to.equal(0);
    expect(el.duration).to.equal(0);
    expect(el.iconLibrary).to.equal('system');
    expect(el.loop).to.be.false;
    expect(el.muted).to.be.false;
    expect(el.playing).to.be.false;
    expect(el.poster).to.equal('');
    expect(el.preload).to.equal('metadata');
    expect(el.src).to.equal('');
    expect(el.thumbnails).to.equal('');
    expect(el.title).to.equal('');
    expect(el.volume).to.equal(1);
    expect(media.hasAttribute('playsinline')).to.be.true;
    expect(media.controls).to.be.false;
    expect(media.preload).to.equal('metadata');
    expect(media.getAttribute('aria-label')).to.equal('Video player');
  });

  it('keeps an explicitly empty host aria-label empty on the native video instead of a fallback name', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video aria-label=""></lr-video>`);
    expect(nativeVideo(el).getAttribute('aria-label')).to.equal('');
    el.setAttribute('aria-label', 'Lecture');
    await el.updateComplete;
    // A non-empty host name stays on the host; the inner video gets the generic role name.
    expect(nativeVideo(el).getAttribute('aria-label')).to.equal('Video player');
    el.removeAttribute('aria-label');
    el.title = 'Keynote';
    await el.updateComplete;
    expect(nativeVideo(el).getAttribute('aria-label')).to.equal('Keynote');
  });

  it('does not re-seek when the current-time attribute is rewritten with the same value', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video current-time="4"></lr-video>`);
    expect(el.currentTime).to.equal(4);
    el.currentTime = 9;
    el.setAttribute('current-time', '4');
    await el.updateComplete;
    expect(el.currentTime).to.equal(9);
    el.removeAttribute('current-time');
    await el.updateComplete;
    expect(el.currentTime).to.equal(0);
  });

  it('returns a fresh, synchronous, exact state snapshot and the native video', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
    const media = nativeVideo(el);
    Object.defineProperties(media, {
      paused: { configurable: true, get: () => false },
      currentTime: { configurable: true, value: 7, writable: true },
      duration: { configurable: true, value: 42 },
      volume: { configurable: true, value: 0.4, writable: true },
      muted: { configurable: true, value: true, writable: true },
      playbackRate: { configurable: true, value: 1.5, writable: true },
    });
    media.dispatchEvent(new Event('loadedmetadata'));
    const first = el.getState();
    const second = el.getState();
    expect(Object.keys(first)).to.deep.equal([
      'playing',
      'currentTime',
      'duration',
      'volume',
      'muted',
      'playbackRate',
    ]);
    expect(first).to.deep.equal({
      playing: true,
      currentTime: 7,
      duration: 42,
      volume: 0.4,
      muted: true,
      playbackRate: 1.5,
    });
    expect(first === second).to.be.false;
    expect(el.getVideoElement() === media).to.be.true;
  });

  it('attaches an iframe-realm native video after adoption before its first render', async () => {
    const iframe = document.createElement('iframe');
    const loaded = new Promise<void>((resolve) =>
      iframe.addEventListener('load', () => resolve(), { once: true }),
    );
    document.body.append(iframe);
    await loaded;
    const frameDocument = iframe.contentDocument!;
    const frameWindow = iframe.contentWindow!;
    const el = document.createElement('lr-video') as LyraVideo;

    try {
      frameDocument.adoptNode(el);
      const media = frameDocument.createElement('video');
      expect(media instanceof frameWindow.HTMLVideoElement).to.be.true;
      expect(el.hasUpdated, 'the host has not rendered before the ref is attached').to.be.false;
      (el as unknown as { mediaRef: (element?: Element) => void }).mediaRef(media);

      expect(el.getVideoElement() === media).to.be.true;
    } finally {
      (el as unknown as { mediaRef: (element?: Element) => void }).mediaRef(undefined);
      iframe.remove();
    }
  });

  it('releases its document listeners from the document they were added to when moved to another document', async () => {
    const iframe = document.createElement('iframe');
    const loaded = new Promise<void>((resolve) =>
      iframe.addEventListener('load', () => resolve(), { once: true }),
    );
    document.body.append(iframe);
    await loaded;
    const frameDocument = iframe.contentDocument!;
    const watched = new Set(['fullscreenchange', 'enterpictureinpicture', 'leavepictureinpicture']);
    const live = new Map<Document, number>([[document, 0], [frameDocument, 0]]);
    const restore: Array<() => void> = [];
    for (const doc of live.keys()) {
      const add = doc.addEventListener;
      const remove = doc.removeEventListener;
      Object.defineProperty(doc, 'addEventListener', {
        configurable: true,
        value(this: Document, type: string, ...rest: unknown[]) {
          if (watched.has(type)) live.set(doc, live.get(doc)! + 1);
          return (add as (...args: unknown[]) => void).call(this, type, ...rest);
        },
      });
      Object.defineProperty(doc, 'removeEventListener', {
        configurable: true,
        value(this: Document, type: string, ...rest: unknown[]) {
          if (watched.has(type)) live.set(doc, live.get(doc)! - 1);
          return (remove as (...args: unknown[]) => void).call(this, type, ...rest);
        },
      });
      restore.push(() => {
        delete (doc as unknown as Record<string, unknown>)['addEventListener'];
        delete (doc as unknown as Record<string, unknown>)['removeEventListener'];
      });
    }
    try {
      const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
      frameDocument.body.append(el);
      await el.updateComplete;
      expect(live.get(document)).to.equal(0);
      expect(live.get(frameDocument)).to.equal(1);
      el.remove();
    } finally {
      for (const undo of restore) undo();
      iframe.remove();
    }
  });

  it('uses owner-realm fullscreen/PiP probes and owner-branded unsupported errors across adoption', async () => {
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    const frameDocument = iframe.contentDocument!;
    const frameWindow = iframe.contentWindow!;
    const ambientFullscreenEnabled = Object.getOwnPropertyDescriptor(document, 'fullscreenEnabled');
    const frameFullscreenEnabled = Object.getOwnPropertyDescriptor(frameDocument, 'fullscreenEnabled');
    const ambientPipEnabled = Object.getOwnPropertyDescriptor(document, 'pictureInPictureEnabled');
    const framePipEnabled = Object.getOwnPropertyDescriptor(frameDocument, 'pictureInPictureEnabled');
    const ambientRequestFullscreen = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      'requestFullscreen',
    );
    const frameRequestFullscreen = Object.getOwnPropertyDescriptor(
      frameWindow.HTMLElement.prototype,
      'requestFullscreen',
    );
    const ambientRequestPip = Object.getOwnPropertyDescriptor(
      HTMLVideoElement.prototype,
      'requestPictureInPicture',
    );
    const frameRequestPip = Object.getOwnPropertyDescriptor(
      frameWindow.HTMLVideoElement.prototype,
      'requestPictureInPicture',
    );
    const el = document.createElement('lr-video') as LyraVideo;
    el.controls = 'full';
    const capabilities = el as unknown as {
      canRenderFullscreen: () => boolean;
      canRenderPictureInPicture: () => boolean;
    };

    try {
      Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: false });
      Object.defineProperty(document, 'pictureInPictureEnabled', { configurable: true, value: false });
      Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', {
        configurable: true,
        value: undefined,
      });
      Object.defineProperty(HTMLVideoElement.prototype, 'requestPictureInPicture', {
        configurable: true,
        value: undefined,
      });
      Object.defineProperty(frameDocument, 'fullscreenEnabled', { configurable: true, value: true });
      Object.defineProperty(frameDocument, 'pictureInPictureEnabled', { configurable: true, value: true });
      Object.defineProperty(frameWindow.HTMLElement.prototype, 'requestFullscreen', {
        configurable: true,
        value: () => Promise.resolve(),
      });
      Object.defineProperty(frameWindow.HTMLVideoElement.prototype, 'requestPictureInPicture', {
        configurable: true,
        value: () => Promise.resolve(),
      });

      frameDocument.adoptNode(el);
      expect(capabilities.canRenderFullscreen()).to.be.true;
      expect(capabilities.canRenderPictureInPicture()).to.be.true;
      let rejection: unknown;
      try {
        await el.requestFullscreen();
      } catch (error) {
        rejection = error;
      }
      expect(rejection instanceof frameWindow.DOMException).to.be.true;
      expect(rejection instanceof DOMException, 'the error is not ambient-branded').to.be.false;
      expect((rejection as DOMException).name).to.equal('NotSupportedError');

      document.adoptNode(el);
      expect(capabilities.canRenderFullscreen()).to.be.false;
      expect(capabilities.canRenderPictureInPicture()).to.be.false;
    } finally {
      restoreOwnProperty(document, 'fullscreenEnabled', ambientFullscreenEnabled);
      restoreOwnProperty(frameDocument, 'fullscreenEnabled', frameFullscreenEnabled);
      restoreOwnProperty(document, 'pictureInPictureEnabled', ambientPipEnabled);
      restoreOwnProperty(frameDocument, 'pictureInPictureEnabled', framePipEnabled);
      restoreOwnProperty(HTMLElement.prototype, 'requestFullscreen', ambientRequestFullscreen);
      restoreOwnProperty(frameWindow.HTMLElement.prototype, 'requestFullscreen', frameRequestFullscreen);
      restoreOwnProperty(HTMLVideoElement.prototype, 'requestPictureInPicture', ambientRequestPip);
      restoreOwnProperty(
        frameWindow.HTMLVideoElement.prototype,
        'requestPictureInPicture',
        frameRequestPip,
      );
      iframe.remove();
    }
  });

  it('matches the documented attribute mapping and reflection contract', async () => {
    const el = await fixture<LyraVideo>(html`
      <lr-video currentTime="3" duration="12" controls="full"></lr-video>
    `);
    expect(el.currentTime).to.equal(3);
    expect(el.duration).to.equal(12);
    expect(el.getAttribute('controls')).to.equal('full');

    el.setAttribute('current-time', '5');
    await el.updateComplete;
    expect(el.currentTime).to.equal(5);
    el.currentTime = 7;
    await el.updateComplete;
    expect(nativeVideo(el).currentTime).to.equal(7);
    expect(el.getAttribute('currenttime'), 'the public attribute is not reflected from IDL writes').to.equal('3');

    el.muted = true;
    nativeVideo(el).dispatchEvent(new Event('play'));
    await el.updateComplete;
    expect(el.hasAttribute('muted')).to.be.true;
    expect(el.hasAttribute('playing')).to.be.true;
    el.muted = false;
    nativeVideo(el).dispatchEvent(new Event('pause'));
    await el.updateComplete;
    expect(el.hasAttribute('muted')).to.be.false;
    expect(el.hasAttribute('playing')).to.be.false;
  });

  it('keeps consumer source/track nodes in light DOM and inserts only safe allowlisted clones', async () => {
    const el = await fixture<LyraVideo>(html`
      <lr-video src=${VIDEO_SRC}>
        <source id="owned" src="https://example.test/alternate.webm" type="video/webm" data-secret="no">
        <source src="javascript:alert(1)">
        <track src="https://example.test/en.vtt" kind="captions" srclang="en" label="English" default data-secret="no">
      </lr-video>
    `);
    const media = nativeVideo(el);
    const lightSource = el.querySelector('#owned');
    const privateSource = media.querySelector('source');
    const privateTrack = media.querySelector('track');
    expect(el.querySelectorAll('source').length).to.equal(2);
    expect(lightSource?.parentElement === el).to.be.true;
    expect(privateSource?.getAttribute('src')).to.equal('https://example.test/alternate.webm');
    expect(privateSource?.hasAttribute('data-secret')).to.be.false;
    expect(media.querySelectorAll('source').length).to.equal(1);
    expect(privateTrack?.getAttribute('kind')).to.equal('captions');
    expect(privateTrack?.hasAttribute('data-secret')).to.be.false;
    expect(media.getAttribute('src')).to.equal(VIDEO_SRC);
  });

  it('re-clones changed declarative sources when the Lyra load extension is called', async () => {
    const el = await fixture<LyraVideo>(html`
      <lr-video><source src="https://example.test/first.mp4" type="video/mp4"></lr-video>
    `);
    const source = el.querySelector('source')!;
    source.src = 'https://example.test/second.webm';
    source.type = 'video/webm';
    el.load();
    const clone = nativeVideo(el).querySelector('source');
    expect(clone?.getAttribute('src')).to.equal('https://example.test/second.webm');
    expect(clone?.getAttribute('type')).to.equal('video/webm');
  });

  it('rejects executable src and poster URLs before they reach native sinks', async () => {
    const el = await fixture<LyraVideo>(html`
      <lr-video src="javascript:alert(1)" poster="javascript:alert(2)"></lr-video>
    `);
    expect(nativeVideo(el).hasAttribute('src')).to.be.false;
    expect((el.shadowRoot!.querySelector('img')) === (null)).to.equal(true);
  });

  it('reports a rejected source with the host error event, a visible notice and an announcement', async () => {
    const el = document.createElement('lr-video') as LyraVideo;
    el.src = 'javascript:alert(1)';
    let errors = 0;
    el.addEventListener('error', () => { errors += 1; });
    const host = await fixture(html`<div></div>`);
    host.append(el);
    await waitUntil(() => errors === 1, 'the rejected source fired an error event');
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="error"]')?.textContent).to.equal('The media failed to load.');
    await waitUntil(() => sinkTexts('assertive').includes('The media failed to load.'), 'the failure was announced');
    el.src = '';
    await waitUntil(() => el.shadowRoot!.querySelector('[part="error"]') === null, 'clearing the source clears the notice');
    expect(errors).to.equal(1);
  });

  it('proxies playback methods, preserves the native play promise, and guards numeric inputs', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
    const media = nativeVideo(el);
    const stub = stubPlayback(media);
    Object.defineProperties(media, {
      duration: { configurable: true, value: 10 },
      currentTime: { configurable: true, value: 0, writable: true },
      volume: { configurable: true, value: 1, writable: true },
      muted: { configurable: true, value: false, writable: true },
      playbackRate: { configurable: true, value: 1, writable: true },
    });
    media.dispatchEvent(new Event('loadedmetadata'));
    expect(el.play() === stub.playResult).to.be.true;
    el.pause();
    el.load();
    expect(stub.playCalls).to.equal(1);
    expect(stub.pauseCalls).to.equal(2);
    expect(stub.loadCalls).to.equal(1);
    media.dispatchEvent(new Event('loadedmetadata'));
    el.seek(999);
    expect(media.currentTime).to.equal(10);
    el.seek(Number.NaN);
    expect(media.currentTime).to.equal(0);
    el.setVolume(0.25);
    expect(media.volume).to.equal(0.25);
    el.setVolume(Number.POSITIVE_INFINITY);
    expect(media.volume).to.equal(0.25);
    el.setPlaybackRate(2);
    expect(media.playbackRate).to.equal(2);
    el.setPlaybackRate(Number.NaN);
    expect(media.playbackRate).to.equal(1);
    el.toggleMute();
    expect(media.muted).to.be.true;
    stub.paused = true;
    el.togglePlay();
    expect(stub.playCalls).to.equal(2);
    stub.paused = false;
    el.togglePlay();
    expect(stub.pauseCalls).to.equal(3);
  });

  it('preserves the exact native autoplay/play rejection for callers', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video autoplay></lr-video>`);
    const media = nativeVideo(el);
    const failure = new DOMException('Autoplay was blocked', 'NotAllowedError');
    const nativePromise = Promise.reject(failure);
    Object.defineProperty(media, 'play', { configurable: true, value: () => nativePromise });
    const returned = el.play();
    const caught = returned.catch((error: unknown) => error);
    expect(returned === nativePromise).to.be.true;
    expect((await caught) === failure).to.equal(true);
  });

  it('reports an internal play-toggle rejection with lr-render-error, a visible notice and an announcement', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video src=${VIDEO_SRC}></lr-video>`);
    const media = nativeVideo(el);
    const failure = new DOMException('Playback was blocked', 'NotAllowedError');
    Object.defineProperty(media, 'play', { configurable: true, value: () => Promise.reject(failure) });
    const reported = oneEvent(el, 'lr-render-error');
    el.togglePlay();
    const event = await reported as CustomEvent<{ error: unknown }>;
    expect(event.detail.error === failure).to.equal(true);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="error"]')?.textContent).to.equal('The media failed to load.');
    await waitUntil(() => sinkTexts('assertive').includes('The media failed to load.'), 'the failure was announced');
    // An interrupted play (pause() before it started) is not a failure.
    let interruptions = 0;
    el.addEventListener('lr-render-error', () => { interruptions += 1; });
    Object.defineProperty(media, 'play', {
      configurable: true,
      value: () => Promise.reject(new DOMException('Interrupted by pause()', 'AbortError')),
    });
    el.togglePlay();
    await aTimeout(0);
    expect(interruptions).to.equal(0);
  });

  it('maps autoplay-muted to native autoplay and muted state without changing the authored muted property', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video autoplay-muted></lr-video>`);
    const media = nativeVideo(el);
    expect(el.muted).to.be.false;
    expect(media.autoplay).to.be.true;
    expect(media.muted).to.be.true;
    expect(el.getState().muted).to.be.true;
    el.toggleMute();
    expect(media.muted).to.be.false;
  });

  it('does not let the native volumechange caused by autoplay-muted overwrite the authored muted property', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video autoplay-muted></lr-video>`);
    const media = nativeVideo(el);
    expect(el.muted, 'authored muted stays false immediately after the forced mute').to.be.false;
    expect(media.muted, 'the native element is actually muted').to.be.true;

    // The forced `mediaController.muted = true` above queues a real native 'volumechange' the
    // same way any other native mute toggle would; simulate its arrival explicitly, matching this
    // file's existing convention of dispatching synthetic native events on a src-less <video>
    // fixture (see the "relays X once" loop above) since no real media pipeline runs here.
    media.dispatchEvent(new Event('volumechange'));
    await el.updateComplete;

    expect(el.muted, 'the authored muted property must stay false per the documented contract').to.be.false;
    expect(el.getState().muted, 'the effective/native mute state still reports true').to.be.true;
  });

  for (const type of ['ended', 'error', 'loadedmetadata', 'pause', 'play', 'timeupdate', 'volumechange']) {
    it(`relays ${type} once as a native non-crossing Event`, async () => {
      const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
      const received: Event[] = [];
      el.addEventListener(type, (event) => received.push(event));
      nativeVideo(el).dispatchEvent(new Event(type));
      expect(received.length).to.equal(1);
      expect(received[0] instanceof Event).to.be.true;
      expect(received[0]!.constructor === Event).to.be.true;
      expect(received[0]!.bubbles).to.be.false;
      expect(received[0]!.composed).to.be.false;
      expect(received[0]!.cancelable).to.be.false;
    });
  }

  it('fires exactly one host timeupdate per programmatic seek() with a real loaded <video>, not a duplicate from the native relay', async function () {
    this.timeout(20000);
    // A property-mocked <video> (as used elsewhere in this file) never actually fires a native
    // 'timeupdate'/'seeked' pair on its own -- setting `.currentTime` is just a plain property
    // assignment there, so it cannot exercise the real double-relay this test guards against. This
    // loads the genuine, small (2s h264) fixture the repo already ships for media-card/Storybook
    // so the real HTML seeking algorithm (which queues BOTH a 'timeupdate' and a 'seeked' native
    // event once a seek completes) actually runs.
    const response = await fetch(new URL('../media-card/fixtures/sample.mp4', import.meta.url));
    expect(response.ok).to.equal(true);
    // A complete blob remains seekable when the test server answers range requests with 200.
    const fixtureUrl = URL.createObjectURL(new Blob([await response.arrayBuffer()], { type: 'video/mp4' }));
    let media: HTMLVideoElement | undefined;
    const received: Event[] = [];
    const events: string[] = [];
    const cleanups: (() => void)[] = [];
    let phase = 'fixture';
    const diagnostic = () => JSON.stringify({
      phase, readyState: media?.readyState, networkState: media?.networkState,
      error: media?.error && { code: media.error.code, message: media.error.message },
      duration: String(media?.duration), currentTime: media?.currentTime, seeking: media?.seeking,
      preload: media?.preload, hostTimeupdates: received.length, events,
    });
    let rejectFailure!: (error: Error) => void;
    const failure = new Promise<never>((_resolve, reject) => { rejectFailure = reject; });
    // Leave time for an actionable failure and cleanup before the runner's outer deadline.
    const deadline = window.setTimeout(() => {
      rejectFailure(new Error(`Real video phase deadline: ${diagnostic()}`));
    }, 15000);
    try {
      const el = await Promise.race([
        fixture<LyraVideo>(html`<lr-video src=${fixtureUrl}></lr-video>`), failure,
      ]);
      const native = nativeVideo(el);
      media = native;
      phase = 'metadata';
      const nextNativeEvent = (type: string) => new Promise<Event>((resolve) => {
        const listener = (event: Event) => { events.push(event.type); resolve(event); };
        native.addEventListener(type, listener, { once: true });
        cleanups.push(() => native.removeEventListener(type, listener));
      });
      const onError = () => rejectFailure(new Error(`Real video media error: ${diagnostic()}`));
      native.addEventListener('error', onError);
      cleanups.push(() => native.removeEventListener('error', onError));
      if (media.error) onError();
      await Promise.race([
        media.readyState >= HTMLMediaElement.HAVE_METADATA
          ? Promise.resolve() : nextNativeEvent('loadedmetadata'),
        failure,
      ]);
      expect(Number.isFinite(media.duration), 'the real fixture must report a finite duration').to.be.true;
      expect(media.duration, 'the real fixture must report a positive duration').to.be.greaterThan(0);

      const collect = (event: Event) => received.push(event);
      el.addEventListener('timeupdate', collect);
      cleanups.push(() => el.removeEventListener('timeupdate', collect));
      const target = media.duration / 2;
      const nativeTimeupdate = nextNativeEvent('timeupdate');
      const seeked = nextNativeEvent('seeked');
      phase = 'seek-completion';
      el.seek(target);
      expect(received.length, 'seek() dispatches its own synchronous host timeupdate').to.equal(1);

      // Both native listeners must exist before currentTime changes; a fast seek can finish early.
      await Promise.race([Promise.all([nativeTimeupdate, seeked]), failure]);
      expect(received.length, 'seek() must not double-fire host timeupdate via the native relay').to.equal(1);
    } finally {
      window.clearTimeout(deadline);
      for (const cleanup of cleanups) cleanup();
      media?.pause();
      URL.revokeObjectURL(fixtureUrl);
    }
  });

  it('mirrors advancing native playback without turning snapshots into seeks', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
    const media = nativeVideo(el);
    let position = 0;
    const writes: number[] = [];
    const descriptor = Object.getOwnPropertyDescriptor(media, 'currentTime');
    Object.defineProperty(media, 'currentTime', {
      configurable: true,
      get: () => position,
      set: (value: number) => { writes.push(value); position = value; },
    });
    try {
      for (const [index, type] of ['timeupdate', 'seeked', 'durationchange', 'loadedmetadata'].entries()) {
        const snapshot = index + 1;
        position = snapshot;
        media.dispatchEvent(new Event(type));
        // Native playback continues before Lit processes the mirrored snapshot.
        position += 0.125;
        await el.updateComplete;
        expect(el.currentTime, type).to.equal(snapshot);
        expect(position, `${type} must preserve native progress`).to.equal(snapshot + 0.125);
        expect(writes, `${type} must not seek`).to.deep.equal([]);
      }
    } finally {
      restoreOwnProperty(media, 'currentTime', descriptor);
    }
  });

  it('does not replay a stale native snapshot over a later direct native seek', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
    const media = nativeVideo(el);
    let position = 3;
    const writes: number[] = [];
    const descriptor = Object.getOwnPropertyDescriptor(media, 'currentTime');
    Object.defineProperty(media, 'currentTime', {
      configurable: true,
      get: () => position,
      set: (value: number) => { writes.push(value); position = value; },
    });
    try {
      expect(media.paused).to.be.true;
      media.dispatchEvent(new Event('timeupdate'));
      // Direct native seeks need not deliver their next event before Lit flushes.
      media.currentTime = 7;
      await el.updateComplete;
      expect(position).to.equal(7);
      expect(writes).to.deep.equal([7]);
      media.dispatchEvent(new Event('seeked'));
      await el.updateComplete;
      expect(el.currentTime).to.equal(7);
      expect(writes).to.deep.equal([7]);
    } finally {
      restoreOwnProperty(media, 'currentTime', descriptor);
    }
  });

  it('preserves same-batch authored time overrides, including the native snapshot value', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
    const media = nativeVideo(el);
    let position = 0;
    const writes: number[] = [];
    const descriptor = Object.getOwnPropertyDescriptor(media, 'currentTime');
    Object.defineProperty(media, 'currentTime', {
      configurable: true,
      get: () => position,
      set: (value: number) => { writes.push(value); position = value; },
    });
    try {
      for (const kind of ['property', 'attribute', 'same-value']) {
        position = 3;
        media.dispatchEvent(new Event('timeupdate'));
        position = 3.125;
        const target = kind === 'same-value' ? 3 : kind === 'attribute' ? 8 : 9;
        if (kind === 'attribute') el.setAttribute('currenttime', String(target));
        else el.currentTime = target;
        await el.updateComplete;
        expect(position, kind).to.equal(target);
        expect(writes.splice(0), kind).to.deep.equal([target]);
      }
    } finally {
      restoreOwnProperty(media, 'currentTime', descriptor);
    }
  });
});
