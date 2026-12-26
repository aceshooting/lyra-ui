import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { aTimeout, fixture, expect, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-video.js';
import '../../lr-video-playlist.js';
import type { LyraVideo } from '../../lr-video.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import { VIDEO_SRC, nativeVideo, button, restoreOwnProperty, stubPlayback, installVisibilityObserver } from '../../../../test/video-fixtures.js';

expectLocaleFallback('ar-EG', ['avPlayerPosition', 'play', 'playbackPosition', 'videoEnterFullscreen', 'videoMute', 'videoPlayerLabel', 'videoTimeReadout', 'videoVolume']);

describe('lr-video public contract: caption, thumbnail', () => {
  it('never fetches an unsafe thumbnail URL', async () => {
    const originalFetch = window.fetch;
    let calls = 0;
    window.fetch = (async () => {
      calls += 1;
      return new Response('WEBVTT');
    }) as typeof fetch;
    try {
      await fixture<LyraVideo>(html`<lr-video thumbnails="javascript:alert(1)"></lr-video>`);
      await aTimeout(0);
      expect(calls).to.equal(0);
    } finally {
      window.fetch = originalFetch;
    }
  });

  it('fails closed before retaining a thumbnail file above the byte ceiling', async () => {
    const originalFetch = window.fetch;
    window.fetch = (async () => new Response('WEBVTT', {
      headers: { 'content-length': String(256 * 1024 + 1) },
    })) as typeof fetch;
    try {
      const el = await fixture<LyraVideo>(html`
        <lr-video thumbnails="https://example.test/oversized.vtt"></lr-video>
      `);
      await aTimeout(0);
      const internal = el as unknown as { thumbnailCues: unknown[] };
      expect(internal.thumbnailCues.length).to.equal(0);
      expect((el.shadowRoot!.querySelector('[part="thumbnail"]')) === (null)).to.equal(true);
    } finally {
      window.fetch = originalFetch;
    }
  });

  it('caps parsed thumbnail entries even when the VTT remains below its byte ceiling', async () => {
    const originalFetch = window.fetch;
    const cues = Array.from(
      { length: 2_005 },
      (_value, index) => `00:00.000 --> 00:01.000\n${index}.jpg`,
    ).join('\n\n');
    window.fetch = (async () => new Response(`WEBVTT\n\n${cues}`)) as typeof fetch;
    try {
      const el = await fixture<LyraVideo>(html`
        <lr-video thumbnails="https://example.test/capped.vtt"></lr-video>
      `);
      const internal = el as unknown as { thumbnailCues: unknown[] };
      await waitUntil(
        () => internal.thumbnailCues.length === 2_000,
        'thumbnail cue cap did not load',
        { timeout: 5_000 },
      );
      expect(internal.thumbnailCues.length).to.equal(2_000);
    } finally {
      window.fetch = originalFetch;
    }
  });

  it('prevents a stale thumbnail response from overwriting a newer source', async () => {
    const originalFetch = window.fetch;
    let resolveOld!: (value: Response) => void;
    const oldResponse = new Promise<Response>((resolve) => { resolveOld = resolve; });
    window.fetch = ((input: RequestInfo | URL) => {
      if (String(input).includes('old.vtt')) return oldResponse;
      return Promise.resolve(new Response('WEBVTT\n\n00:00.000 --> 00:10.000\nnew.jpg\n'));
    }) as typeof fetch;
    try {
      const el = await fixture<LyraVideo>(html`<lr-video thumbnails="https://example.test/old.vtt"></lr-video>`);
      el.thumbnails = 'https://example.test/new.vtt';
      await el.updateComplete;
      await aTimeout(0);
      resolveOld(new Response('WEBVTT\n\n00:00.000 --> 00:10.000\nold.jpg\n'));
      await aTimeout(0);
      const internal = el as unknown as { thumbnailCues: Array<{ src: string }> };
      expect(internal.thumbnailCues.length).to.equal(1);
      expect(internal.thumbnailCues[0]!.src).to.equal('https://example.test/new.jpg');
    } finally {
      window.fetch = originalFetch;
    }
  });

  it('shows the active native caption even when custom controls are disabled', async () => {
    const el = await fixture<LyraVideo>(html`
      <lr-video controls="none">
        <track src="https://example.test/en.vtt" kind="captions" srclang="en" label="English" default>
      </lr-video>
    `);
    const media = nativeVideo(el);
    const track = new EventTarget() as EventTarget & {
      kind: string; label: string; language: string; mode: TextTrackMode; activeCues: Array<{ text: string }>;
    };
    Object.assign(track, {
      kind: 'captions', label: 'English', language: 'en', mode: 'showing', activeCues: [{ text: 'Hello world' }],
    });
    Object.defineProperty(media, 'textTracks', {
      configurable: true,
      value: { 0: track, length: 1 },
    });
    media.dispatchEvent(new Event('loadedmetadata'));
    track.dispatchEvent(new Event('cuechange'));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="caption"]')?.textContent).to.equal('Hello world');
    expect((el.shadowRoot!.querySelector('[part="controls-overlay"]')) === (null)).to.equal(true);
    await expect(el).to.be.accessible();
  });

  it('shows a caption selector only after selectable native tracks become available', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
    const media = nativeVideo(el);
    const first = new EventTarget() as EventTarget & {
      kind: string; label: string; language: string; mode: TextTrackMode; activeCues: null;
    };
    const second = new EventTarget() as typeof first;
    Object.assign(first, {
      kind: 'captions', label: 'English', language: 'en', mode: 'showing', activeCues: null,
    });
    Object.assign(second, {
      kind: 'subtitles', label: 'Français', language: 'fr', mode: 'disabled', activeCues: null,
    });
    Object.defineProperty(media, 'textTracks', {
      configurable: true,
      value: { 0: first, 1: second, length: 2 },
    });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const select = el.shadowRoot!.querySelector('[data-control="captions"]') as HTMLSelectElement;
    expect(select !== null).to.be.true;
    expect(select.options.length).to.equal(3);
    select.value = '1';
    select.dispatchEvent(new Event('change'));
    expect(first.mode).to.equal('disabled');
    expect(second.mode).to.equal('hidden');
  });

  it('names unlabeled caption tracks in the current locale and keeps an invalid language selectable', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video lang="en"></lr-video>`);
    const media = nativeVideo(el);
    const french = media.addTextTrack('captions', '', 'fr');
    const invalid = media.addTextTrack('subtitles', '', 'unknown language');
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const select = el.shadowRoot!.querySelector<HTMLSelectElement>('[data-control="captions"]')!;
    expect(select.options[1]?.textContent?.trim()).to.equal(new Intl.DisplayNames('en', { type: 'language' }).of('fr'));
    expect(select.options[2]?.textContent?.trim()).to.equal('unknown language');
    select.value = '1';
    select.dispatchEvent(new Event('change'));
    expect(french.mode).to.equal('disabled');
    expect(invalid.mode).to.equal('hidden');
  });

  it('keeps the chosen caption track after the element is moved', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video></lr-video>`);
    const media = nativeVideo(el);
    const first = new EventTarget() as EventTarget & {
      kind: string; label: string; language: string; mode: TextTrackMode; activeCues: null;
    };
    const second = new EventTarget() as typeof first;
    Object.assign(first, { kind: 'captions', label: 'English', language: 'en', mode: 'showing', activeCues: null });
    Object.assign(second, { kind: 'subtitles', label: 'Français', language: 'fr', mode: 'disabled', activeCues: null });
    Object.defineProperty(media, 'textTracks', { configurable: true, value: { 0: first, 1: second, length: 2 } });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const select = el.shadowRoot!.querySelector('[data-control="captions"]') as HTMLSelectElement;
    select.value = '1';
    select.dispatchEvent(new Event('change'));

    const parent = el.parentElement!;
    el.remove();
    parent.append(el);
    await el.updateComplete;
    await waitUntil(() => el.shadowRoot!.querySelector<HTMLSelectElement>('[data-control="captions"]') !== null);

    expect(first.mode).to.equal('disabled');
    expect(second.mode).to.equal('hidden');
    expect(el.shadowRoot!.querySelector<HTMLSelectElement>('[data-control="captions"]')!.value).to.equal('1');
  });

  it('formats the playback-rate options through the localized rate message', async () => {
    const el = await fixture<LyraVideo>(html`
      <lr-video controls="full" .strings=${{ avPlayerRateOption: '{rate}-fach' }}></lr-video>
    `);
    const labels = [...el.shadowRoot!.querySelectorAll('[data-control="rate"] option')]
      .map((option) => option.textContent!.trim());
    expect(labels).to.deep.equal(['0.5-fach', '0.75-fach', '1-fach', '1.25-fach', '1.5-fach', '2-fach']);
  });

  it('names the rate select from the shared playback-rate message', async () => {
    const el = await fixture<LyraVideo>(html`
      <lr-video controls="full" .strings=${{ avPlayerPlaybackRate: 'Vitesse' }}></lr-video>
    `);
    expect(el.shadowRoot!.querySelector('[data-control="rate"]')!.getAttribute('aria-label')).to.equal('Vitesse');
  });

  it('renders caption and rate selects with themed decorative chevrons', async () => {
    const el = await fixture<LyraVideo>(html`
      <lr-video
        controls="full"
        style="--controls-background: rgb(1, 2, 3); --controls-color: rgb(4, 5, 6); --lr-space-l: 37px"
      ></lr-video>
    `);
    const media = nativeVideo(el);
    const track = new EventTarget() as EventTarget & {
      kind: string; label: string; language: string; mode: TextTrackMode; activeCues: null;
    };
    Object.assign(track, {
      kind: 'captions', label: 'English', language: 'en', mode: 'showing', activeCues: null,
    });
    Object.defineProperty(media, 'textTracks', {
      configurable: true,
      value: { 0: track, length: 1 },
    });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;

    const selects = [...el.shadowRoot!.querySelectorAll<HTMLSelectElement>(
      '[data-control="captions"], [data-control="rate"]',
    )];
    expect(selects.length).to.equal(2);
    for (const select of selects) {
      const wrapper = select.closest<HTMLElement>('.select-control');
      const chevron = wrapper?.querySelector<HTMLElement>('.select-control-icon');
      expect(wrapper !== null).to.be.true;
      expect(chevron !== null).to.be.true;
      expect(chevron?.getAttribute('aria-hidden')).to.equal('true');
      expect(getComputedStyle(chevron!).pointerEvents).to.equal('none');
      expect(getComputedStyle(select).appearance).to.equal('none');
      expect(getComputedStyle(select).paddingInlineEnd).to.equal('37px');
      expect(getComputedStyle(select.options[0]!).backgroundColor).to.equal('rgb(1, 2, 3)');
      expect(getComputedStyle(select.options[0]!).color).to.equal('rgb(4, 5, 6)');
    }
  });

  it('pauses only visibility-owned playback and resumes it when visible again', async () => {
    const originalObserver = window.IntersectionObserver;
    let callback!: IntersectionObserverCallback;
    let observerCount = 0;
    let disconnectCount = 0;
    class FakeIntersectionObserver {
      constructor(next: IntersectionObserverCallback) {
        callback = next;
        observerCount += 1;
      }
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
      const stub = stubPlayback(nativeVideo(el), false);
      callback([{ target: el as Element, isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
      expect(stub.playCalls).to.equal(0);
      callback(
        [{ target: el as Element, isIntersecting: true } as IntersectionObserverEntry, { target: el as Element, isIntersecting: false } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
      expect(stub.pauseCalls).to.equal(1);
      callback([{ target: el as Element, isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
      await aTimeout(0);
      expect(stub.playCalls).to.equal(1);
      const parent = el.parentElement!;
      nativeVideo(el).dispatchEvent(new Event('play'));
      await el.updateComplete;
      expect(el.playing).to.be.true;
      el.remove();
      await aTimeout(0);
      expect(el.playing).to.be.false;
      parent.append(el);
      await aTimeout(0);
      expect(observerCount).to.equal(2);
      expect(disconnectCount).to.be.greaterThan(0);
      let relays = 0;
      el.addEventListener('pause', () => { relays += 1; });
      nativeVideo(el).dispatchEvent(new Event('pause'));
      expect(relays).to.equal(1);
    } finally {
      (window as unknown as { IntersectionObserver: typeof IntersectionObserver }).IntersectionObserver = originalObserver;
    }
  });

  it('does not resume after public pause() takes ownership from the visibility observer', async () => {
    const observer = installVisibilityObserver();
    try {
      const el = await fixture<LyraVideo>(html`<lr-video autoplay-on-visible></lr-video>`);
      const stub = stubPlayback(nativeVideo(el), false);

      observer.emit(false);
      expect(stub.pauseCalls).to.equal(1);
      el.pause();

      observer.emit(true);
      await aTimeout(0);
      expect(stub.playCalls).to.equal(0);
    } finally {
      observer.restore();
    }
  });

  it('does not resume after src replacement starts a new source generation', async () => {
    const observer = installVisibilityObserver();
    try {
      const el = await fixture<LyraVideo>(html`<lr-video autoplay-on-visible></lr-video>`);
      const stub = stubPlayback(nativeVideo(el), false);

      observer.emit(false);
      expect(stub.pauseCalls).to.equal(1);
      el.src = 'https://example.test/replacement.mp4';
      await el.updateComplete;
      await aTimeout(0);
      expect(stub.loadCalls).to.equal(1);

      observer.emit(true);
      await aTimeout(0);
      expect(stub.playCalls).to.equal(0);
    } finally {
      observer.restore();
    }
  });

  it('does not resume after load() starts a new source generation', async () => {
    const observer = installVisibilityObserver();
    try {
      const el = await fixture<LyraVideo>(html`<lr-video autoplay-on-visible></lr-video>`);
      const stub = stubPlayback(nativeVideo(el), false);

      observer.emit(false);
      expect(stub.pauseCalls).to.equal(1);
      el.load();
      expect(stub.loadCalls).to.equal(1);

      observer.emit(true);
      await aTimeout(0);
      expect(stub.playCalls).to.equal(0);
    } finally {
      observer.restore();
    }
  });

  it('reconstructs its visibility observer in the adopted iframe realm', async () => {
    const iframe = document.createElement('iframe');
    const loaded = new Promise<void>((resolve) =>
      iframe.addEventListener('load', () => resolve(), { once: true }),
    );
    document.body.append(iframe);
    await loaded;
    const frameDocument = iframe.contentDocument!;
    const frameWindow = iframe.contentWindow!;
    const OriginalMainObserver = window.IntersectionObserver;
    const OriginalFrameObserver = frameWindow.IntersectionObserver;
    let mainConstructions = 0;
    let frameConstructions = 0;
    let mainDisconnects = 0;
    let frameDisconnects = 0;
    let mainCallback: IntersectionObserverCallback | undefined;
    let frameCallback: IntersectionObserverCallback | undefined;
    class MainObserver {
      constructor(callback: IntersectionObserverCallback) {
        mainConstructions += 1;
        mainCallback = callback;
      }
      observe() {}
      unobserve() {}
      disconnect() { mainDisconnects += 1; }
      takeRecords(): IntersectionObserverEntry[] { return []; }
      readonly root = null;
      readonly rootMargin = '';
      readonly thresholds = [0];
    }
    class FrameObserver {
      constructor(callback: IntersectionObserverCallback) {
        frameConstructions += 1;
        frameCallback = callback;
      }
      observe() {}
      unobserve() {}
      disconnect() { frameDisconnects += 1; }
      takeRecords(): IntersectionObserverEntry[] { return []; }
      readonly root = null;
      readonly rootMargin = '';
      readonly thresholds = [0];
    }
    window.IntersectionObserver = MainObserver as unknown as typeof IntersectionObserver;
    frameWindow.IntersectionObserver = FrameObserver as unknown as typeof IntersectionObserver;
    let el: LyraVideo | undefined;

    try {
      el = await fixture<LyraVideo>(html`<lr-video autoplay-on-visible></lr-video>`);
      const playback = stubPlayback(nativeVideo(el), false);
      expect(mainConstructions).to.equal(1);
      frameDocument.body.append(frameDocument.adoptNode(el));
      await el.updateComplete;
      await aTimeout(0);
      await el.updateComplete;

      expect(mainDisconnects, 'the source-realm observer is disconnected').to.be.greaterThan(0);
      expect(frameConstructions, 'the observer is rebuilt from the owner window').to.equal(1);
      const pauseCallsBeforeStaleDelivery = playback.pauseCalls;
      mainCallback?.(
        [{ target: el as Element, isIntersecting: false } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
      expect(playback.pauseCalls, 'a queued source-realm delivery is ignored after adoption').to.equal(
        pauseCallsBeforeStaleDelivery,
      );
      playback.paused = false;
      frameCallback?.(
        [{ target: el as Element, isIntersecting: false } as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
      expect(playback.pauseCalls, 'the current owner-realm delivery still controls playback').to.equal(
        pauseCallsBeforeStaleDelivery + 1,
      );
      el.remove();
      await aTimeout(0);
      expect(frameDisconnects, 'disconnect tears down the current-realm observer').to.equal(1);
    } finally {
      el?.remove();
      window.IntersectionObserver = OriginalMainObserver;
      frameWindow.IntersectionObserver = OriginalFrameObserver;
      iframe.remove();
    }
  });

  it('applies caller strings to the semantic controls and native video name', async () => {
    const el = await fixture<LyraVideo>(html`
      <lr-video .strings=${{
        videoPlayerLabel: 'Lecteur vidéo',
        play: 'Lire',
        videoMute: 'Couper le son',
        videoVolume: 'Volume vidéo',
      }}></lr-video>
    `);
    expect(nativeVideo(el).getAttribute('aria-label')).to.equal('Lecteur vidéo');
    expect(button(el, 'play')?.getAttribute('aria-label')).to.equal('Lire');
    expect(button(el, 'mute')?.getAttribute('aria-label')).to.equal('Couper le son');
    expect(el.shadowRoot!.querySelector('[data-control="volume"]')?.getAttribute('aria-label')).to.equal('Volume vidéo');
  });

  it('keeps a host label on the host and gives the nested native video a purpose-specific name', async () => {
    const el = await fixture<LyraVideo>(html`
      <lr-video aria-label="Host-provided name" title="Visible title"></lr-video>
    `);
    expect(nativeVideo(el).getAttribute('aria-label')).to.equal('Video player');
  });

  it('lays out at a 320px allocation and remains accessible when populated', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="inline-size: 320px">
        <lr-video src=${VIDEO_SRC} poster="https://example.test/poster.jpg" title="A very long localized video title"></lr-video>
      </div>
    `);
    const el = wrapper.querySelector('lr-video') as LyraVideo;
    const controls = el.shadowRoot!.querySelector('[part="controls"]') as HTMLElement;
    expect(getComputedStyle(controls).flexWrap).to.equal('wrap');
    await expect(el).to.be.accessible();
  });

  it('places controls below the media strictly below the root-relative medium boundary', async () => {
    const originalRootSize = document.documentElement.style.fontSize;
    try {
      for (const rootSize of [16, 20]) {
        document.documentElement.style.fontSize = `${rootSize}px`;
        for (const delta of [-1, 0]) {
          const el = await fixture<LyraVideo>(html`
            <lr-video controls="full" style=${`inline-size: ${rootSize * 30 + delta}px`}></lr-video>
          `);
          const overlay = el.shadowRoot!.querySelector<HTMLElement>('[part="controls-overlay"]')!;
          expect(getComputedStyle(overlay).position, `${rootSize}px root, ${delta}px from boundary`).to.equal(
            delta < 0 ? 'relative' : 'absolute',
          );
          if (delta < 0) {
            const video = nativeVideo(el);
            expect(overlay.getBoundingClientRect().top).to.be.at.least(video.getBoundingClientRect().bottom);
          }
        }
      }
    } finally {
      document.documentElement.style.fontSize = originalRootSize;
    }
  });

  it('keeps a two-line caption clear of every full control around the compact allocation boundary', async () => {
    const originalRootSize = document.documentElement.style.fontSize;
    const fullscreenEnabled = Object.getOwnPropertyDescriptor(document, 'fullscreenEnabled');
    const pipEnabled = Object.getOwnPropertyDescriptor(document, 'pictureInPictureEnabled');
    const requestFullscreen = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'requestFullscreen');
    const requestPictureInPicture = Object.getOwnPropertyDescriptor(
      HTMLVideoElement.prototype,
      'requestPictureInPicture',
    );
    try {
      Object.defineProperty(document, 'fullscreenEnabled', { configurable: true, value: true });
      Object.defineProperty(document, 'pictureInPictureEnabled', { configurable: true, value: true });
      Object.defineProperty(HTMLElement.prototype, 'requestFullscreen', {
        configurable: true,
        value: () => Promise.resolve(),
      });
      Object.defineProperty(HTMLVideoElement.prototype, 'requestPictureInPicture', {
        configurable: true,
        value: () => Promise.resolve(),
      });
      for (const { rootSize, width } of [16, 20].flatMap((rootSize) =>
        [-1, 0].map((delta) => ({ rootSize, width: rootSize * 20 + delta })),
      )) {
        document.documentElement.style.fontSize = `${rootSize}px`;
        const wrapper = await fixture<HTMLElement>(html`
          <div style=${`inline-size: ${width}px`}><lr-video controls="full"></lr-video></div>
        `);
        const el = wrapper.querySelector('lr-video') as LyraVideo;
        const media = nativeVideo(el);
        const track = new EventTarget() as EventTarget & {
          kind: string; label: string; language: string; mode: TextTrackMode; activeCues: Array<{ text: string }>;
        };
        Object.assign(track, {
          kind: 'captions',
          label: 'English',
          language: 'en',
          mode: 'showing',
          activeCues: [{ text: 'A deliberately long first caption line\nand a second caption line' }],
        });
        Object.defineProperty(media, 'textTracks', {
          configurable: true,
          value: { 0: track, length: 1 },
        });
        media.dispatchEvent(new Event('loadedmetadata'));
        track.dispatchEvent(new Event('cuechange'));
        await el.updateComplete;
        await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

        const caption = el.shadowRoot!.querySelector<HTMLElement>('[part="caption"]')!;
        const video = el.shadowRoot!.querySelector<HTMLElement>('[part~="video"]')!;
        const captionRect = caption.getBoundingClientRect();
        const videoRect = video.getBoundingClientRect();
        const controls = [...el.shadowRoot!.querySelectorAll<HTMLElement>(
          '[part="controls"] button, [part="controls"] select, [part="controls"] input',
        )];
        expect(controls.length).to.equal(8);
        expect(captionRect.top >= videoRect.top).to.equal(true);
        expect(captionRect.bottom <= videoRect.bottom).to.equal(true);
        for (const control of controls) {
          const controlRect = control.getBoundingClientRect();
          expect(controlRect.width > 0 && controlRect.height > 0, `${control.localName} is visible`).to.equal(true);
          const overlaps =
            captionRect.left < controlRect.right &&
            captionRect.right > controlRect.left &&
            captionRect.top < controlRect.bottom &&
            captionRect.bottom > controlRect.top;
          expect(overlaps, `${width}px caption must clear ${control.localName}`).to.equal(false);
        }
      }
    } finally {
      document.documentElement.style.fontSize = originalRootSize;
      restoreOwnProperty(document, 'fullscreenEnabled', fullscreenEnabled);
      restoreOwnProperty(document, 'pictureInPictureEnabled', pipEnabled);
      restoreOwnProperty(HTMLElement.prototype, 'requestFullscreen', requestFullscreen);
      restoreOwnProperty(HTMLVideoElement.prototype, 'requestPictureInPicture', requestPictureInPicture);
    }
  });

  it('inherits RTL while keeping elapsed-time progression physical and animating only pointer feedback', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video dir="rtl"></lr-video>`);
    const controls = el.shadowRoot!.querySelector('[part="controls"]') as HTMLElement;
    const timeline = el.shadowRoot!.querySelector('[part="timeline"]') as HTMLElement;
    const play = button(el, 'play')!;
    expect(getComputedStyle(controls).direction).to.equal('rtl');
    expect(getComputedStyle(timeline).direction).to.equal('ltr');
    expect(getComputedStyle(play).animationName).to.equal('none');
    expect(getComputedStyle(play).transitionProperty).to.equal('background-color, color, border-color');
  });

  it('eases control hover feedback and stops under reduced motion', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video controls="full"></lr-video>`);
    const controls = [button(el, 'play')!, button(el, 'mute')!, button(el, 'volume')!, button(el, 'rate')!];
    expect(controls.every((control) => getComputedStyle(control).transitionDuration !== '0s')).to.equal(true);
    await setReducedMotion('reduce');
    try {
      expect(controls.every((control) => getComputedStyle(control).transitionDuration === '0s')).to.equal(true);
    } finally {
      await setReducedMotion('no-preference');
    }
  });

  it('uses native range ArrowRight/ArrowLeft behavior on the physical RTL timeline axis', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video dir="rtl"></lr-video>`);
    const media = nativeVideo(el);
    Object.defineProperties(media, {
      duration: { configurable: true, value: 60 },
      currentTime: { configurable: true, value: 20, writable: true },
    });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const progress = el.shadowRoot!.querySelector<HTMLInputElement>('[part="progress"]')!;
    progress.focus();
    await sendKeys({ press: 'ArrowRight' });
    await el.updateComplete;
    const advanced = el.currentTime;
    expect(advanced).to.be.greaterThan(20);
    await sendKeys({ press: 'ArrowLeft' });
    await el.updateComplete;
    expect(el.currentTime).to.be.lessThan(advanced);
  });

  it('is accessible with controls disabled', async () => {
    const el = await fixture<LyraVideo>(html`
      <lr-video controls="none" title="Captioned clip"></lr-video>
    `);
    await expect(el).to.be.accessible();
  });
});

it('names an unlabeled caption track by its language instead of the raw code', async () => {
  const el = (await fixture(html`<lr-video></lr-video>`)) as LyraVideo;
  const name = (el as unknown as { captionLanguageName(l: string): string | undefined }).captionLanguageName('fr');
  expect(name).to.equal('French');
  expect((el as unknown as { captionLanguageName(l: string): string | undefined }).captionLanguageName('  ')).to.equal(undefined);
});

it('paints control-bar hover from --lr-video-controls-hover-bg', async () => {
  const el = await fixture<LyraVideo>(html`<lr-video
    style="--lr-video-controls-hover-bg: rgb(1, 2, 3); --lr-video-controls-hover-border-color: rgb(4, 5, 6)"
  ></lr-video>`);
  const button = el.shadowRoot!.querySelector<HTMLElement>('[part="controls"] button')!;
  try {
    await hoverUntilMatched(button, 'the control button never hovered');
    await waitUntil(() => getComputedStyle(button).backgroundColor === 'rgb(1, 2, 3)', 'the controls hover token paints');
    await waitUntil(() => getComputedStyle(button).borderTopColor === 'rgb(4, 5, 6)', 'the controls hover border token paints');
  } finally {
    await resetMouse();
  }
});

it('scales a wide sprite crop to the player allocation at both scrub endpoints', async () => {
  const originalFetch = window.fetch;
  window.fetch = (async () => new Response(
    'WEBVTT\n\n00:00.000 --> 00:30.000\nthumbs.jpg#xywh=240,90,240,90\n',
    { headers: { 'content-type': 'text/vtt' } },
  )) as typeof fetch;
  try {
    const el = await fixture<LyraVideo>(html`
      <lr-video style="inline-size:160px" thumbnails="https://example.test/cues/thumbs.vtt"></lr-video>
    `);
    await waitUntil(() => (el as unknown as { thumbnailCues: unknown[] }).thumbnailCues.length === 1, 'cues');
    const media = nativeVideo(el);
    Object.defineProperty(media, 'duration', { configurable: true, value: 30 });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const timeline = el.shadowRoot!.querySelector<HTMLElement>('[part="timeline"]')!;
    const wrapper = el.shadowRoot!.querySelector<HTMLElement>('[part~="video-wrapper"]')!;
    const track = timeline.getBoundingClientRect();
    for (const x of [track.left + 1, track.right - 1]) {
      timeline.dispatchEvent(new PointerEvent('pointermove', { clientX: x, bubbles: true }));
      await nextFrame();
      await el.updateComplete;
      const thumb = el.shadowRoot!.querySelector<HTMLElement>('[part="thumbnail"]')!;
      const frame = thumb.firstElementChild!.getBoundingClientRect();
      const bounds = wrapper.getBoundingClientRect();
      const preview = thumb.getBoundingClientRect();
      expect(preview.left).to.be.at.least(bounds.left - 1);
      expect(preview.right).to.be.at.most(bounds.right + 1);
      expect(frame.width / frame.height).to.be.closeTo(240 / 90, 0.05);
      expect(frame.right).to.be.at.most(preview.right + 1);
    }
  } finally {
    window.fetch = originalFetch;
  }
});
