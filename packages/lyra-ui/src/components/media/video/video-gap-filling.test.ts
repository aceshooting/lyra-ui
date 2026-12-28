import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { aTimeout, fixture, expect, html, nextFrame, waitUntil } from '@open-wc/testing';
import '../../lr-video.js';
import '../../lr-video-playlist.js';
import type { LyraVideo } from '../../lr-video.js';
import { resetMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors, setReducedMotion } from '../../../../test/wtr-media.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { VIDEO_SRC, nativeVideo, button, restoreOwnProperty, testState, hover, stubPlayback } from '../../../../test/video-fixtures.js';

expectLocaleFallback('ar-EG', ['avPlayerPosition', 'play', 'playbackPosition', 'videoEnterFullscreen', 'videoMute', 'videoPlayerLabel', 'videoTimeReadout', 'videoVolume']);

describe('lr-video coverage gap-filling', () => {
  it('accepts every documented preload policy', async () => {
    const auto = await fixture<LyraVideo>(html`<lr-video preload="auto"></lr-video>`);
    expect(nativeVideo(auto).preload).to.equal('auto');
    const none = await fixture<LyraVideo>(html`<lr-video preload="none"></lr-video>`);
    expect(nativeVideo(none).preload).to.equal('none');
  });

  it('parses a valid three-part timestamp cue and skips malformed, reversed, unsafe, and structurally invalid ones', async () => {
    const originalFetch = window.fetch;
    const vtt = [
      'WEBVTT',
      '',
      '-->',
      'phantom.jpg',
      '',
      'abc --> 00:10.000',
      'badstart.jpg',
      '',
      '-1:30 --> 00:10.000',
      'negative.jpg',
      '',
      '00:10.000 --> 00:05.000',
      'reversed.jpg',
      '',
      '00:00.000 --> 00:10.000',
      'javascript:alert(1)',
      '',
      '00:00.000 --> 00:10.000',
      'sprite-invalid.jpg#xywh=0,0,0,0',
      '',
      '00:00.000 --> 00:10.000',
      'http://[',
      '',
      '01:00:00.000 --> 01:00:10.000',
      'hour.jpg',
      '',
    ].join('\n');
    window.fetch = (async () => new Response(vtt)) as typeof fetch;
    try {
      const el = await fixture<LyraVideo>(html`
        <lr-video thumbnails="https://example.test/cues/mixed.vtt"></lr-video>
      `);
      await waitUntil(
        () => (el as unknown as { thumbnailCues: unknown[] }).thumbnailCues.length > 0,
        'thumbnail cues did not load',
      );
      const internal = el as unknown as { thumbnailCues: Array<{ start: number; end: number; src: string }> };
      expect(internal.thumbnailCues.length, 'only the valid three-part cue should survive').to.equal(1);
      expect(internal.thumbnailCues[0]?.start).to.equal(3600);
      expect(internal.thumbnailCues[0]?.end).to.equal(3610);
      expect(internal.thumbnailCues[0]?.src).to.equal('https://example.test/cues/hour.jpg');
    } finally {
      window.fetch = originalFetch;
    }
  });

  it('renders an uncropped thumbnail image when the active cue has no sprite crop', async () => {
    const originalFetch = window.fetch;
    window.fetch = (async () => new Response(
      'WEBVTT\n\n00:00.000 --> 00:10.000\nplain.jpg\n',
    )) as typeof fetch;
    try {
      const el = await fixture<LyraVideo>(html`
        <lr-video thumbnails="https://example.test/cues/plain.vtt"></lr-video>
      `);
      await waitUntil(
        () => (el as unknown as { thumbnailCues: unknown[] }).thumbnailCues.length === 1,
        'the plain thumbnail cue did not load',
      );
      const media = nativeVideo(el);
      Object.defineProperties(media, {
        duration: { configurable: true, value: 20 },
        currentTime: { configurable: true, value: 0, writable: true },
      });
      media.dispatchEvent(new Event('loadedmetadata'));
      await el.updateComplete;
      const timeline = el.shadowRoot!.querySelector('[part="timeline"]') as HTMLElement;
      Object.defineProperty(timeline, 'getBoundingClientRect', {
        configurable: true,
        value: () => ({ left: 0, width: 200, right: 200, top: 0, bottom: 20, height: 20, x: 0, y: 0, toJSON() {} }),
      });
      timeline.dispatchEvent(new PointerEvent('pointermove', { clientX: 25, bubbles: true }));
      await el.updateComplete;
      const frame = el.shadowRoot!.querySelector('[part="thumbnail"] > div') as HTMLElement;
      const image = el.shadowRoot!.querySelector('[part="thumbnail"] img') as HTMLImageElement;
      expect(image?.src).to.equal('https://example.test/cues/plain.jpg');
      expect(image.style.transform).to.equal('');
      expect(frame.style.width).to.equal('');
      expect(frame.style.height).to.equal('');
    } finally {
      window.fetch = originalFetch;
    }
  });

  it('discards a thumbnail response whose fetch fails with a non-OK status', async () => {
    const originalFetch = window.fetch;
    window.fetch = (async () => new Response('WEBVTT', { status: 404 })) as typeof fetch;
    try {
      const el = await fixture<LyraVideo>(html`
        <lr-video thumbnails="https://example.test/missing.vtt"></lr-video>
      `);
      await aTimeout(0);
      const internal = el as unknown as { thumbnailCues: unknown[] };
      expect(internal.thumbnailCues.length).to.equal(0);
    } finally {
      window.fetch = originalFetch;
    }
  });

  it('drops the unread answer of a thumbnail request that a newer one replaced', async () => {
    const originalFetch = window.fetch;
    let answer: ((response: Response) => void) | undefined;
    let dropped = false;
    window.fetch = ((input: RequestInfo | URL) => (String(input).endsWith('stale.vtt')
      ? new Promise<Response>((resolve) => { answer = resolve; })
      : Promise.resolve(new Response('WEBVTT')))) as typeof fetch;
    try {
      const el = await fixture<LyraVideo>(html`<lr-video thumbnails="https://example.test/stale.vtt"></lr-video>`);
      await waitUntil(() => answer !== undefined, 'the first request');
      el.thumbnails = 'https://example.test/fresh.vtt';
      await el.updateComplete;
      answer!(new Response(new ReadableStream({ cancel() { dropped = true; } }, { highWaterMark: 0 })));
      await waitUntil(() => dropped, 'the old answer is dropped');
    } finally {
      window.fetch = originalFetch;
    }
  });

  it('discards a thumbnail response that finishes reading after a newer generation has started', async () => {
    const originalFetch = window.fetch;
    let controller!: ReadableStreamDefaultController<Uint8Array>;
    const staleBody = new ReadableStream<Uint8Array>({
      start(streamController) { controller = streamController; },
    });
    let calls = 0;
    window.fetch = (async (input: RequestInfo | URL) => {
      calls += 1;
      if (String(input).endsWith('stale.vtt')) {
        return new Response(staleBody);
      }
      return new Response('WEBVTT\n\n00:00.000 --> 00:10.000\nfresh.jpg\n');
    }) as typeof fetch;
    try {
      const el = await fixture<LyraVideo>(html`
        <lr-video thumbnails="https://example.test/stale.vtt"></lr-video>
      `);
      await waitUntil(() => calls === 1, 'the stale fetch did not start');

      el.thumbnails = 'https://example.test/fresh.vtt';
      await el.updateComplete;
      const internal = el as unknown as { thumbnailCues: Array<{ src: string }> };
      await waitUntil(() => internal.thumbnailCues.length === 1, 'the fresh generation did not load');
      expect(internal.thumbnailCues[0]?.src).to.equal('https://example.test/fresh.jpg');

      controller.enqueue(new TextEncoder().encode('WEBVTT\n\n00:00.000 --> 00:10.000\nstale.jpg\n'));
      controller.close();
      await aTimeout(0);
      expect(internal.thumbnailCues.length, 'a stale response must not overwrite fresher cues').to.equal(1);
      expect(internal.thumbnailCues[0]?.src).to.equal('https://example.test/fresh.jpg');
    } finally {
      window.fetch = originalFetch;
    }
  });

  it('clears any active thumbnail preview as soon as a new thumbnails source starts loading', async () => {
    const originalFetch = window.fetch;
    window.fetch = (async () => new Response(
      'WEBVTT\n\n00:00.000 --> 00:10.000\nfirst.jpg\n',
    )) as typeof fetch;
    try {
      const el = await fixture<LyraVideo>(html`
        <lr-video thumbnails="https://example.test/first.vtt"></lr-video>
      `);
      const internal = el as unknown as { thumbnailCues: unknown[]; activeThumbnail?: unknown };
      await waitUntil(() => internal.thumbnailCues.length === 1, 'first cues did not load');
      internal.activeThumbnail = { start: 0, end: 10, src: 'https://example.test/first.jpg' };
      el.thumbnails = 'https://example.test/second.vtt';
      await el.updateComplete;
      await aTimeout(0);
      expect(internal.activeThumbnail).to.equal(undefined);
    } finally {
      window.fetch = originalFetch;
    }
  });

  it('reloads thumbnails when reconnected after being disconnected with a thumbnails source set', async () => {
    const originalFetch = window.fetch;
    let calls = 0;
    window.fetch = (async () => {
      calls += 1;
      return new Response('WEBVTT\n\n00:00.000 --> 00:10.000\nthumb.jpg\n');
    }) as typeof fetch;
    try {
      const el = await fixture<LyraVideo>(html`
        <lr-video thumbnails="https://example.test/reconnect.vtt"></lr-video>
      `);
      await waitUntil(() => calls === 1, 'the initial thumbnail fetch did not start');
      const parent = el.parentElement!;
      parent.append(el);
      // wait-reason: a same-task DOM move must keep the loaded thumbnail track.
      await aTimeout(20);
      expect(calls, 'a same-task move does not refetch thumbnails').to.equal(1);
      el.remove();
      await aTimeout(0);
      parent.append(el);
      await waitUntil(() => calls === 2, 'reconnecting did not reload thumbnails');
      el.remove();
      await aTimeout(0);
      el.thumbnails = 'https://example.test/changed.vtt';
      await el.updateComplete;
      await aTimeout(0);
      expect(calls).to.equal(2);
      parent.append(el);
      await aTimeout(0);
      expect(calls, 'a deferred URL change and reconnect start one request').to.equal(3);
    } finally {
      window.fetch = originalFetch;
    }
  });

  it('renders the time readout in the translated order with each time in its own span', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video lang="en" .strings=${{ videoTimeReadout: '{duration} sur {current}' }}></lr-video>`);
    const media = nativeVideo(el);
    Object.defineProperties(media, {
      duration: { configurable: true, value: 61 },
      currentTime: { configurable: true, value: 5, writable: true },
    });
    media.dispatchEvent(new Event('loadedmetadata'));
    media.dispatchEvent(new Event('timeupdate'));
    await el.updateComplete;
    const times = [...el.shadowRoot!.querySelectorAll('[data-time]')].map((node) => node.textContent);
    expect(times).to.deep.equal(['1:01', '0:05']);
    const separators = [...el.shadowRoot!.querySelectorAll('[data-time] + [aria-hidden="true"]')].map((node) => node.textContent);
    expect(separators).to.deep.equal(['sur']);
  });

  it('renders no separator when the translated time readout has none', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video lang="en" .strings=${{ videoTimeReadout: '{current} {duration}' }}></lr-video>`);
    const times = [...el.shadowRoot!.querySelectorAll('[data-time]')].map((node) => node.textContent);
    expect(times).to.deep.equal(['0:00', '0:00']);
    expect(el.shadowRoot!.querySelectorAll('[data-time] + [aria-hidden="true"]').length).to.equal(0);
  });

  it('formats hour-scale durations with an hours segment', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video lang="en"></lr-video>`);
    const media = nativeVideo(el);
    Object.defineProperties(media, {
      duration: { configurable: true, value: 3661 },
      currentTime: { configurable: true, value: 3661, writable: true },
    });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const times = [...el.shadowRoot!.querySelectorAll('[data-time]')].map((node) => node.textContent);
    expect(times).to.deep.equal(['1:01:01', '1:01:01']);
  });

  it('leaves currentTime untouched when the current-time attribute is re-set to its existing value', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
    el.setAttribute('current-time', '5');
    await el.updateComplete;
    expect(el.currentTime).to.equal(5);
    el.currentTime = 9;
    await el.updateComplete;
    el.setAttribute('current-time', '5');
    await el.updateComplete;
    expect(el.currentTime, 're-setting the same attribute value must not reassign currentTime').to.equal(9);
  });

  it('clamps out-of-range volume, currentTime, and duration assigned directly on the IDL property', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
    el.volume = 5;
    await el.updateComplete;
    expect(el.volume).to.equal(1);

    el.currentTime = -5;
    await el.updateComplete;
    expect(el.currentTime).to.equal(0);

    el.duration = -10;
    await el.updateComplete;
    expect(el.duration).to.equal(0);
  });

  it('resets playback state and clears captions when src changes after mount', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video src=${VIDEO_SRC}></lr-video>`);
    const media = nativeVideo(el);
    Object.defineProperties(media, {
      duration: { configurable: true, value: 20 },
      currentTime: { configurable: true, value: 5, writable: true },
    });
    media.dispatchEvent(new Event('loadedmetadata'));
    media.dispatchEvent(new Event('play'));
    await el.updateComplete;
    expect(el.playing).to.be.true;
    expect(el.duration).to.equal(20);

    const track = new EventTarget() as EventTarget & {
      kind: string; label: string; language: string; mode: TextTrackMode; activeCues: Array<{ text: string }>;
    };
    Object.assign(track, {
      kind: 'captions', label: 'English', language: 'en', mode: 'showing', activeCues: [{ text: 'Hi' }],
    });
    Object.defineProperty(media, 'textTracks', { configurable: true, value: { 0: track, length: 1 } });
    (el as unknown as { bindCaptionTracks: () => void }).bindCaptionTracks();
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="caption"]')?.textContent).to.equal('Hi');

    el.src = 'https://example.test/other.mp4';
    await el.updateComplete;
    expect(el.playing).to.be.false;
    expect(el.duration).to.equal(0);
    expect(el.currentTime).to.equal(0);
    await aTimeout(0);
    expect((el.shadowRoot!.querySelector('[part="caption"]')) === (null)).to.equal(true);
    expect((el as unknown as { captionTracks: unknown[] }).captionTracks.length).to.equal(0);
  });

  it('reconfigures the visibility observer when autoplay-on-visible toggles after mount, tolerating empty and detached deliveries', async () => {
    const originalObserver = window.IntersectionObserver;
    let callback!: IntersectionObserverCallback;
    let observerCount = 0;
    let disconnectCount = 0;
    class FakeIntersectionObserver {
      constructor(next: IntersectionObserverCallback) { callback = next; observerCount += 1; }
      observe() {}
      unobserve() {}
      disconnect() { disconnectCount += 1; }
      takeRecords(): IntersectionObserverEntry[] { return []; }
      readonly root = null;
      readonly rootMargin = '';
      readonly thresholds = [0];
    }
    (window as unknown as { IntersectionObserver: typeof IntersectionObserver }).IntersectionObserver =
      FakeIntersectionObserver as unknown as typeof IntersectionObserver;
    try {
      const el = await fixture<LyraVideo>(html`<lr-video autoplay-on-visible></lr-video>`);
      expect(observerCount).to.equal(1);
      const playback = stubPlayback(nativeVideo(el), false);
      callback(
        [{ target: el as Element, isIntersecting: false } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
      expect(playback.pauseCalls, 'visibility owns the pause').to.equal(1);

      el.autoplayOnVisible = false;
      await el.updateComplete;
      await aTimeout(0);
      expect(disconnectCount, 'turning the feature off disconnects the existing observer').to.be.greaterThan(0);
      expect(playback.playCalls, 'disabling the feature releases its owned pause').to.equal(1);

      el.autoplayOnVisible = true;
      await el.updateComplete;
      await aTimeout(0);
      expect(observerCount).to.equal(2);

      expect(() => callback([], {} as IntersectionObserver)).to.not.throw();

      (el as unknown as { mediaRef: (element?: Element) => void }).mediaRef(undefined);
      expect(() => callback(
        [{ target: el as Element, isIntersecting: false } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      )).to.not.throw();
    } finally {
      (window as unknown as { IntersectionObserver: typeof IntersectionObserver }).IntersectionObserver = originalObserver;
    }
  });

  it('gracefully no-ops several internal media accessors when the native element is detached', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
    const internal = el as unknown as {
      mediaRef: (element?: Element) => void;
      bindCaptionTracks: () => void;
      syncSources: (force?: boolean) => void;
      onNativeMediaEvent: (event: Event) => void;
      captionTracks: unknown[];
    };
    internal.mediaRef(undefined);
    expect((el.getVideoElement()) === (undefined)).to.equal(true);

    expect(() => internal.bindCaptionTracks()).to.not.throw();
    expect(internal.captionTracks.length).to.equal(0);

    expect(() => internal.syncSources()).to.not.throw();
    expect(() => internal.onNativeMediaEvent(new Event('play'))).to.not.throw();
    expect(el.playing).to.be.false;
    expect(() => el.togglePlay()).to.not.throw();
  });

  it('seeks without an artificial upper bound before any duration is known', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
    const media = nativeVideo(el);
    Object.defineProperty(media, 'currentTime', { configurable: true, value: 0, writable: true });
    expect(el.duration).to.equal(0);
    el.seek(500);
    expect(media.currentTime).to.equal(500);
    expect(el.currentTime).to.equal(500);
  });

  it('rejects exitFullscreen when the document cannot exit fullscreen', async () => {
    const exitDescriptor = Object.getOwnPropertyDescriptor(document, 'exitFullscreen');
    try {
      Object.defineProperty(document, 'exitFullscreen', { configurable: true, value: undefined });
      const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
      let rejection: unknown;
      try {
        await el.exitFullscreen();
      } catch (error) {
        rejection = error;
      }
      expect(rejection instanceof DOMException).to.be.true;
      expect((rejection as DOMException).name).to.equal('NotSupportedError');
    } finally {
      restoreOwnProperty(document, 'exitFullscreen', exitDescriptor);
    }
  });

  it('drives exitFullscreen once fullscreen is active, updates its aria-label, and clears transient state on disconnect', async () => {
    const originalFsElement = Object.getOwnPropertyDescriptor(document, 'fullscreenElement');
    const preservedFullscreenElement = document.createElement('div');
    try {
      Object.defineProperty(document, 'fullscreenElement', {
        configurable: true,
        value: preservedFullscreenElement,
      });
      const fsEnabled = Object.getOwnPropertyDescriptor(document, 'fullscreenEnabled');
      const fsElement = Object.getOwnPropertyDescriptor(document, 'fullscreenElement');
      const exitFs = Object.getOwnPropertyDescriptor(Document.prototype, 'exitFullscreen');
      try {
        Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: true });
        let exits = 0;
        Object.defineProperty(Document.prototype, 'exitFullscreen', {
          configurable: true,
          value: () => { exits += 1; return Promise.resolve(); },
        });

        const el = await fixture<LyraVideo>(html`<lr-video controls="full"></lr-video>`);
        const wrapper = el.shadowRoot!.querySelector('[part~="video-wrapper"]');
        expect((wrapper) !== (null)).to.equal(true);
        expect(button(el, 'fullscreen')?.getAttribute('aria-label')).to.equal('Enter fullscreen');

        Object.defineProperty(document, 'fullscreenElement', { configurable: true, value: el });
        Object.defineProperty(el.shadowRoot!, 'fullscreenElement', { configurable: true, value: wrapper });
        document.dispatchEvent(new Event('fullscreenchange'));
        await el.updateComplete;
        expect(testState(el).fullscreen).to.be.true;
        expect(button(el, 'fullscreen')?.getAttribute('aria-label')).to.equal('Exit fullscreen');

        button(el, 'fullscreen')!.click();
        await el.updateComplete;
        expect(exits).to.equal(1);

        (el as unknown as { pictureInPicture: boolean }).pictureInPicture = true;
        el.remove();
        await aTimeout(0);
        expect((el as unknown as { fullscreen: boolean }).fullscreen).to.be.false;
        expect((el as unknown as { pictureInPicture: boolean }).pictureInPicture).to.be.false;
      } finally {
        restoreOwnProperty(document, 'fullscreenElement', fsElement);
        restoreOwnProperty(document, 'fullscreenEnabled', fsEnabled);
        restoreOwnProperty(Document.prototype, 'exitFullscreen', exitFs);
      }
      expect(document.fullscreenElement === preservedFullscreenElement).to.equal(true);
    } finally {
      restoreOwnProperty(document, 'fullscreenElement', originalFsElement);
    }
  });

  it('ignores a picture-in-picture toggle when the native element itself disables it', async () => {
    const pipEnabled = Object.getOwnPropertyDescriptor(document, 'pictureInPictureEnabled');
    const requestPip = Object.getOwnPropertyDescriptor(HTMLVideoElement.prototype, 'requestPictureInPicture');
    try {
      Object.defineProperty(document, 'pictureInPictureEnabled', { configurable: true, value: true });
      let requests = 0;
      Object.defineProperty(HTMLVideoElement.prototype, 'requestPictureInPicture', {
        configurable: true,
        value: () => { requests += 1; return Promise.resolve({} as PictureInPictureWindow); },
      });
      const el = await fixture<LyraVideo>(html`<lr-video controls="full"></lr-video>`);
      const media = nativeVideo(el);
      media.disablePictureInPicture = true;
      const pip = button(el, 'picture-in-picture');
      expect((pip) !== (null)).to.equal(true);
      pip!.click();
      await el.updateComplete;
      expect(requests, 'the guard must block the request when PiP is disabled on this element').to.equal(0);
    } finally {
      restoreOwnProperty(document, 'pictureInPictureEnabled', pipEnabled);
      restoreOwnProperty(HTMLVideoElement.prototype, 'requestPictureInPicture', requestPip);
    }
  });

  it('falls back from label to the language display name to a localized name for unlabeled caption tracks, and omits lang when unknown', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
    const media = nativeVideo(el);
    const languageOnly = new EventTarget() as EventTarget & {
      kind: string; label: string; language: string; mode: TextTrackMode; activeCues: null;
    };
    const blank = new EventTarget() as typeof languageOnly;
    Object.assign(languageOnly, { kind: 'subtitles', label: '', language: 'fr', mode: 'disabled', activeCues: null });
    Object.assign(blank, { kind: 'captions', label: '', language: '', mode: 'disabled', activeCues: null });
    Object.defineProperty(media, 'textTracks', {
      configurable: true,
      value: { 0: languageOnly, 1: blank, length: 2 },
    });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const select = el.shadowRoot!.querySelector<HTMLSelectElement>('[data-control="captions"]')!;
    expect(select.options[1]?.textContent).to.equal('French');
    expect(select.options[1]?.hasAttribute('lang')).to.be.true;
    expect(select.options[2]?.textContent).to.equal('Captions');
    expect(select.options[2]?.hasAttribute('lang')).to.be.false;
  });
});

describe('lr-video remediation', () => {
  it('exposes playbackRate as a property and playback-rate attribute applied to the native video', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video controls="full" playback-rate="1.5"></lr-video>`);
    const media = nativeVideo(el);
    expect(el.playbackRate).to.equal(1.5);
    expect(media.playbackRate).to.equal(1.5);
    const rate = el.shadowRoot!.querySelector<HTMLSelectElement>('[data-control="rate"]')!;
    expect(rate.value).to.equal('1.5');
    el.playbackRate = 99;
    await el.updateComplete;
    expect(el.playbackRate).to.equal(16);
    expect(media.playbackRate).to.equal(16);
    el.playbackRate = Number.NaN;
    await el.updateComplete;
    expect(el.playbackRate).to.equal(1);
    el.setAttribute('playback-rate', '2');
    await el.updateComplete;
    expect(media.playbackRate).to.equal(2);
    el.removeAttribute('playback-rate');
    await el.updateComplete;
    expect(el.playbackRate).to.equal(1);
    expect(media.playbackRate).to.equal(1);
    el.setPlaybackRate(0.5);
    await el.updateComplete;
    expect(el.playbackRate).to.equal(0.5);
  });

  it('names the native video from title whether it is set as an attribute or a property', async () => {
    const attribute = await fixture<LyraVideo>(html`<lr-video title="Keynote"></lr-video>`);
    expect(nativeVideo(attribute).getAttribute('aria-label')).to.equal('Keynote');
    const property = await fixture<LyraVideo>(html`<lr-video .title=${'Keynote'}></lr-video>`);
    expect(nativeVideo(property).getAttribute('aria-label')).to.equal('Keynote');
    const blank = await fixture<LyraVideo>(html`<lr-video title="   "></lr-video>`);
    expect(nativeVideo(blank).getAttribute('aria-label')).to.equal('Video player');
  });

  it('gives a host aria-label a region role to own it, and ignores a whitespace-only one', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video aria-label="Product tour" title="Keynote"></lr-video>`);
    const internals = (el as unknown as { semanticInternals: ElementInternals }).semanticInternals;
    expect(internals.role).to.equal('region');
    expect(nativeVideo(el).getAttribute('aria-label')).to.equal('Video player');
    el.setAttribute('aria-label', '   ');
    await el.updateComplete;
    expect(internals.role).to.equal(null);
    expect(nativeVideo(el).getAttribute('aria-label')).to.equal('Keynote');
    el.removeAttribute('aria-label');
    await el.updateComplete;
    expect(internals.role).to.equal(null);
    await expect(el).to.be.accessible();
  });

  function withDuration(el: LyraVideo, duration = 60): HTMLVideoElement {
    const media = nativeVideo(el);
    Object.defineProperties(media, {
      duration: { configurable: true, value: duration },
      currentTime: { configurable: true, value: 10, writable: true },
    });
    media.dispatchEvent(new Event('loadedmetadata'));
    return media;
  }

  it('paints a visible keyboard focus ring for the timeline range', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
    withDuration(el);
    await el.updateComplete;
    const progress = el.shadowRoot!.querySelector<HTMLInputElement>('[part="progress"]')!;
    const track = el.shadowRoot!.querySelector<HTMLElement>('[part="timeline-track"]')!;
    await focusByKeyboard(progress);
    expect(getComputedStyle(progress).opacity < '0.01' || Number(getComputedStyle(progress).opacity) < 0.01).to.equal(true);
    const style = getComputedStyle(track);
    expect(style.outlineStyle).to.not.equal('none');
    expect(Number.parseFloat(style.outlineWidth)).to.be.greaterThan(0);
  });

  it('keeps the timeline rail painted apart from the page under forced colors', async () => {
    await setForcedColors('active');
    try {
      if (!matchMedia('(forced-colors: active)').matches) return;
      const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
      withDuration(el);
      await el.updateComplete;
      const track = el.shadowRoot!.querySelector<HTMLElement>('[part="timeline-track"]')!;
      const probe = document.createElement('span');
      probe.style.backgroundColor = 'Canvas';
      document.body.append(probe);
      const canvas = getComputedStyle(probe).backgroundColor;
      probe.remove();
      expect(getComputedStyle(track).backgroundColor).to.not.equal(canvas);
    } finally {
      await setForcedColors('none');
    }
  });

  it('keeps pointer hover on the timeline visible under forced colors', async () => {
    await setForcedColors('active');
    try {
      const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
      withDuration(el);
      await el.updateComplete;
      const progress = el.shadowRoot!.querySelector<HTMLInputElement>('[part="progress"]')!;
      const track = el.shadowRoot!.querySelector<HTMLElement>('[part="timeline-track"]')!;
      await hover(progress);
      await waitUntil(() => progress.matches(':hover'), 'the timeline never registered :hover');
      expect(getComputedStyle(track).outlineStyle).to.not.equal('none');
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });

  it('moves focus to the control-bar play button when the poster play button is activated', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video poster="https://example.test/poster.jpg"></lr-video>`);
    const stub = stubPlayback(nativeVideo(el));
    const poster = el.shadowRoot!.querySelector<HTMLButtonElement>('[part="poster-play-button"]')!;
    await focusByKeyboard(poster);
    expect(el.shadowRoot!.activeElement === poster).to.equal(true);
    poster.click();
    await stub.playResult;
    nativeVideo(el).dispatchEvent(new Event('play'));
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement === button(el, 'play')).to.equal(true);
  });

  it('keeps the scrub preview inside the player at the timeline start', async () => {
    const originalFetch = window.fetch;
    window.fetch = (async () => new Response(
      'WEBVTT\n\n00:00.000 --> 00:30.000\nthumbs.jpg#xywh=0,0,160,90\n',
      { headers: { 'content-type': 'text/vtt' } },
    )) as typeof fetch;
    try {
      const el = await fixture<LyraVideo>(html`
        <lr-video style="inline-size: 320px" thumbnails="https://example.test/cues/thumbs.vtt"></lr-video>
      `);
      await waitUntil(() => (el as unknown as { thumbnailCues: unknown[] }).thumbnailCues.length === 1, 'cues');
      withDuration(el);
      await el.updateComplete;
      const timeline = el.shadowRoot!.querySelector<HTMLElement>('[part="timeline"]')!;
      const left = timeline.getBoundingClientRect().left;
      timeline.dispatchEvent(new PointerEvent('pointermove', { clientX: left + 1, bubbles: true }));
      await nextFrame();
      await el.updateComplete;
      const thumb = el.shadowRoot!.querySelector<HTMLElement>('[part="thumbnail"]')!;
      const wrapper = el.shadowRoot!.querySelector<HTMLElement>('[part~="video-wrapper"]')!;
      expect(thumb.getBoundingClientRect().left >= wrapper.getBoundingClientRect().left - 0.5).to.equal(true);
    } finally {
      window.fetch = originalFetch;
    }
  });

  it('restores the declared volume when the attribute is removed', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video volume="0.3"></lr-video>`);
    expect(el.volume).to.equal(0.3);
    el.removeAttribute('volume');
    await el.updateComplete;
    expect(el.volume).to.equal(1);
    expect(nativeVideo(el).volume).to.equal(1);
  });

  it('does not start muted autoplay when reduced motion is requested', async () => {
    await setReducedMotion('reduce');
    try {
      const el = await fixture<LyraVideo>(html`<lr-video autoplay-muted></lr-video>`);
      expect(nativeVideo(el).autoplay).to.equal(false);
    } finally {
      await setReducedMotion('no-preference');
    }
    const plain = await fixture<LyraVideo>(html`<lr-video autoplay-muted></lr-video>`);
    expect(nativeVideo(plain).autoplay).to.equal(true);
  });

  it('cancels the thumbnail body of a non-OK response', async () => {
    const originalFetch = window.fetch;
    let cancelled = false;
    window.fetch = (async () => new Response(
      new ReadableStream({ cancel() { cancelled = true; } }),
      { status: 404 },
    )) as typeof fetch;
    try {
      await fixture<LyraVideo>(html`<lr-video thumbnails="https://example.test/missing.vtt"></lr-video>`);
      await waitUntil(() => cancelled, 'thumbnail body was never cancelled');
    } finally {
      window.fetch = originalFetch;
    }
  });

  it('isolates the caller title and caption direction', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video title="عنوان"></lr-video>`);
    expect(el.shadowRoot!.querySelector('[part="video-title-overlay"]')!.getAttribute('dir')).to.equal('auto');
  });

  it('aligns Latin title overlays to the RTL inline-start edge and keeps rate controls LTR and compact', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div dir="rtl" style="inline-size: 480px">
        <lr-video controls="full" title="Full controls"></lr-video>
      </div>
    `);
    const el = wrapper.querySelector('lr-video') as LyraVideo;
    await el.updateComplete;
    const title = el.shadowRoot!.querySelector<HTMLElement>('[part="video-title-overlay"]')!;
    expect(title.getAttribute('dir')).to.equal('auto');
    expect(getComputedStyle(title).textAlign).to.equal('right');
    const range = document.createRange();
    range.selectNodeContents(title);
    const titleStyle = getComputedStyle(title);
    expect(
      title.getBoundingClientRect().right - parseFloat(titleStyle.paddingRight) - range.getBoundingClientRect().right,
    ).to.be.at.most(4);

    const rate = el.shadowRoot!.querySelector<HTMLSelectElement>('[data-control="rate"]')!;
    expect(getComputedStyle(rate).direction).to.equal('ltr');
    expect(getComputedStyle(rate).textAlign).to.equal('end');
    const compactWidth = rate.getBoundingClientRect().width;
    rate.value = '1.25';
    rate.dispatchEvent(new Event('change'));
    await el.updateComplete;
    if (CSS.supports('field-sizing', 'content')) {
      expect(compactWidth).to.be.lessThan(rate.getBoundingClientRect().width);
    }
  });

  it('toggle() plays and pauses like togglePlay()', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
    const stub = stubPlayback(nativeVideo(el));
    el.toggle();
    expect(stub.playCalls).to.equal(1);
    el.toggle();
    expect(stub.pauseCalls).to.equal(1);
  });
});

describe('lr-video aspect ratio and structural parts', () => {
  it('keeps 16 / 9 by default and follows --aspect-ratio', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video controls="none" style="inline-size: 320px"></lr-video>`);
    const player = el.shadowRoot!.querySelector<HTMLElement>('[part~="player"]')!;
    expect(Math.round(player.getBoundingClientRect().height)).to.equal(180);
    el.style.setProperty('--aspect-ratio', '2 / 1');
    await el.updateComplete;
    expect(Math.round(player.getBoundingClientRect().height)).to.equal(160);
    expect(getComputedStyle(player).aspectRatio).to.equal('2 / 1');
  });

  it('exposes player on the root and body on the media element, keeping the existing names', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
    const player = el.shadowRoot!.querySelector<HTMLElement>('[part~="player"]')!;
    expect(player.getAttribute('part')!.split(' ')).to.include.members(['base', 'video-wrapper', 'player']);
    const body = el.shadowRoot!.querySelector<HTMLElement>('[part~="body"]')!;
    expect(body.localName).to.equal('video');
    expect(body.getAttribute('part')!.split(' ')).to.include.members(['video', 'body']);
  });
});
