import { aTimeout, fixture, expect, html, oneEvent } from '@open-wc/testing';
import '../../lr-av-player.js';
import '../../lr-virtual-list.js';
import type { LyraAvPlayer, LyraAvCue } from '../../lr-av-player.js';
import { resetMouse } from '../../../../test/wtr-mouse.js';
import { invalidateLyraTheme } from '../../../internal/theme-watcher.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { MP3_SRC, MP4_SRC, hoverAndAwaitPaint, assertiveAnnouncements, mediaEl, cueRows } from '../../../../test/av-player-fixtures.js';

expectLocaleFallback('ar-EG', [
  'avPlayerFailedToLoad',
  'avPlayerLabel',
  'avPlayerPlaybackRate',
  'avPlayerPosition',
  'avPlayerRateOption',
  'avPlayerTimeline',
  'avPlayerTranscript',
]);

expectLocaleFallback('tr', [
  'avPlayerFailedToLoad',
  'avPlayerLabel',
  'avPlayerPlaybackRate',
  'avPlayerPosition',
  'avPlayerRateOption',
  'avPlayerTimeline',
  'avPlayerTranscript',
]);

function intersectionEntry(target: Element, isIntersecting: boolean): IntersectionObserverEntry {
  const targetBounds = target.getBoundingClientRect();
  return {
    target,
    time: performance.now(),
    rootBounds: null,
    boundingClientRect: targetBounds,
    intersectionRect: isIntersecting ? targetBounds : new DOMRectReadOnly(),
    isIntersecting,
    intersectionRatio: isIntersecting ? 1 : 0,
  };
}

describe('visibility-gated waveform redraws', () => {
  it('waits for the first visibility result before the initial waveform paint', async () => {
    const originalIntersectionObserver = Object.getOwnPropertyDescriptor(window, 'IntersectionObserver');
    let callback: IntersectionObserverCallback | undefined;
    class TestIntersectionObserver {
      constructor(next: IntersectionObserverCallback) {
        callback = next;
      }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
      takeRecords(): IntersectionObserverEntry[] {
        return [];
      }
      readonly root = null;
      readonly rootMargin = '0px';
      readonly thresholds = [0];
    }
    Object.defineProperty(window, 'IntersectionObserver', {
      configurable: true,
      value: TestIntersectionObserver,
    });

    const prototype = customElements.get('lr-av-player')!.prototype as {
      paintWaveform(this: LyraAvPlayer): void;
    };
    const originalPaint = prototype.paintWaveform;
    let paints = 0;
    prototype.paintWaveform = function (this: LyraAvPlayer): void {
      paints += 1;
      originalPaint.call(this);
    };

    let el: LyraAvPlayer | undefined;
    try {
      el = (await fixture(html`<lr-av-player .peaks=${[0.25, 0.75]}></lr-av-player>`)) as LyraAvPlayer;
      await el.updateComplete;
      await aTimeout(0);
      expect(callback !== undefined, 'the initial observer is installed').to.equal(true);
      expect(paints, 'mount stays paint-free until visibility is known').to.equal(0);

      callback!([intersectionEntry(el, false)], {} as IntersectionObserver);
      await aTimeout(0);
      expect(paints, 'the initial hidden result keeps the waveform dirty').to.equal(0);

      callback!([intersectionEntry(el, false), intersectionEntry(el, true)], {} as IntersectionObserver);
      await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
      expect(paints, 'the newest visible result performs one coalesced paint').to.equal(1);
    } finally {
      el?.remove();
      prototype.paintWaveform = originalPaint;
      if (originalIntersectionObserver) {
        Object.defineProperty(window, 'IntersectionObserver', originalIntersectionObserver);
      } else {
        delete (window as unknown as { IntersectionObserver?: typeof IntersectionObserver })
          .IntersectionObserver;
      }
    }
  });

  it('defers hidden waveform paints and coalesces the visibility catch-up', async () => {
    const originalIntersectionObserver = Object.getOwnPropertyDescriptor(window, 'IntersectionObserver');
    let callback: IntersectionObserverCallback | undefined;
    let observed = false;
    let disconnected = false;
    class TestIntersectionObserver {
      constructor(next: IntersectionObserverCallback) {
        callback = next;
      }
      observe(target: Element): void {
        observed = target.localName === 'lr-av-player';
      }
      unobserve(): void {}
      disconnect(): void {
        disconnected = true;
      }
      takeRecords(): IntersectionObserverEntry[] {
        return [];
      }
      readonly root = null;
      readonly rootMargin = '0px';
      readonly thresholds = [0];
    }
    Object.defineProperty(window, 'IntersectionObserver', {
      configurable: true,
      value: TestIntersectionObserver,
    });

    let el: LyraAvPlayer | undefined;
    try {
      el = (await fixture(html`<lr-av-player .peaks=${[0.25, 0.75]}></lr-av-player>`)) as LyraAvPlayer;
      await el.updateComplete;
      expect(callback !== undefined, 'the owner-window visibility observer is installed').to.equal(true);
      expect(observed, 'the observer watches the player host').to.equal(true);

      callback!([intersectionEntry(el, false)], {} as IntersectionObserver);
      let paints = 0;
      const internals = el as unknown as { paintWaveform(): void };
      const originalPaint = internals.paintWaveform.bind(el);
      internals.paintWaveform = () => {
        paints += 1;
        originalPaint();
      };

      el.peaks = [0.5, 1];
      await el.updateComplete;
      invalidateLyraTheme(el);
      await aTimeout(0);
      window.dispatchEvent(new Event('resize'));
      expect(paints, 'hidden peaks, theme, and resize invalidations perform no canvas work').to.equal(0);

      callback!([intersectionEntry(el, true)], {} as IntersectionObserver);
      await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
      expect(paints, 'hidden invalidations coalesce into the visibility-entry paint').to.equal(1);

      el.remove();
      await aTimeout(0);
      expect(disconnected, 'the visibility observer is disconnected with its host').to.equal(true);
    } finally {
      el?.remove();
      if (originalIntersectionObserver) {
        Object.defineProperty(window, 'IntersectionObserver', originalIntersectionObserver);
      } else {
        delete (window as unknown as { IntersectionObserver?: typeof IntersectionObserver })
          .IntersectionObserver;
      }
    }
  });

  it('waits for a fresh same-realm visibility result after a visible player reconnects', async () => {
    const originalIntersectionObserver = Object.getOwnPropertyDescriptor(window, 'IntersectionObserver');
    const callbacks: IntersectionObserverCallback[] = [];
    class TestIntersectionObserver {
      constructor(callback: IntersectionObserverCallback) {
        callbacks.push(callback);
      }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
      takeRecords(): IntersectionObserverEntry[] {
        return [];
      }
      readonly root = null;
      readonly rootMargin = '0px';
      readonly thresholds = [0];
    }
    Object.defineProperty(window, 'IntersectionObserver', {
      configurable: true,
      value: TestIntersectionObserver,
    });

    let el: LyraAvPlayer | undefined;
    try {
      el = (await fixture(html`<lr-av-player .peaks=${[0.25, 0.75]}></lr-av-player>`)) as LyraAvPlayer;
      const parent = el.parentElement!;
      await el.updateComplete;
      expect(callbacks.length).to.equal(1);
      callbacks[0]!([intersectionEntry(el, true)], {} as IntersectionObserver);

      let paints = 0;
      const internals = el as unknown as { paintWaveform(): void };
      const originalPaint = internals.paintWaveform.bind(el);
      internals.paintWaveform = () => {
        paints += 1;
        originalPaint();
      };

      el.remove();
      await aTimeout(0);
      parent.append(el);
      await el.updateComplete;

      expect(callbacks.length).to.equal(2);
      expect(paints, 'a reconnect must not trust visibility from the detached placement').to.equal(0);

      callbacks[1]!([intersectionEntry(el, false)], {} as IntersectionObserver);
      window.dispatchEvent(new Event('resize'));
      expect(paints, 'the fresh off-screen observation keeps resize work deferred').to.equal(0);

      callbacks[1]!([intersectionEntry(el, true)], {} as IntersectionObserver);
      await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()));
      expect(paints, 'the new owner-realm observer catches up once on re-entry').to.equal(1);
    } finally {
      el?.remove();
      if (originalIntersectionObserver) {
        Object.defineProperty(window, 'IntersectionObserver', originalIntersectionObserver);
      } else {
        delete (window as unknown as { IntersectionObserver?: typeof IntersectionObserver })
          .IntersectionObserver;
      }
    }
  });

  it('rebuilds waveform observation in an adopted owner realm and ignores stale deliveries', async () => {
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    const frameDocument = iframe.contentDocument!;
    const frameWindow = iframe.contentWindow!;
    const originalMainIntersectionObserver = Object.getOwnPropertyDescriptor(
      window,
      'IntersectionObserver',
    );
    const originalIntersectionObserver = Object.getOwnPropertyDescriptor(
      frameWindow,
      'IntersectionObserver',
    );
    let mainCallback: IntersectionObserverCallback | undefined;
    let ownerCallback: IntersectionObserverCallback | undefined;
    let mainConstructions = 0;
    let mainDisconnects = 0;
    let ownerConstructions = 0;
    let ownerDisconnects = 0;
    let observedInOwnerRealm = false;
    class MainIntersectionObserver {
      constructor(next: IntersectionObserverCallback) {
        mainCallback = next;
        mainConstructions += 1;
      }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {
        mainDisconnects += 1;
      }
      takeRecords(): IntersectionObserverEntry[] {
        return [];
      }
      readonly root = null;
      readonly rootMargin = '0px';
      readonly thresholds = [0];
    }
    class OwnerIntersectionObserver {
      constructor(next: IntersectionObserverCallback) {
        ownerCallback = next;
        ownerConstructions += 1;
      }
      observe(target: Element): void {
        observedInOwnerRealm = target.ownerDocument === frameDocument;
      }
      unobserve(): void {}
      disconnect(): void {
        ownerDisconnects += 1;
      }
      takeRecords(): IntersectionObserverEntry[] {
        return [];
      }
      readonly root = null;
      readonly rootMargin = '0px';
      readonly thresholds = [0];
    }
    Object.defineProperty(window, 'IntersectionObserver', {
      configurable: true,
      value: MainIntersectionObserver,
    });
    Object.defineProperty(frameWindow, 'IntersectionObserver', {
      configurable: true,
      value: OwnerIntersectionObserver,
    });

    const el = document.createElement('lr-av-player') as LyraAvPlayer;
    el.peaks = [0.25, 0.75];
    try {
      document.body.append(el);
      await el.updateComplete;
      expect(mainConstructions).to.equal(1);
      mainCallback!(
        [intersectionEntry(el, false)],
        {} as IntersectionObserver,
      );
      frameDocument.body.append(frameDocument.adoptNode(el));
      await el.updateComplete;

      expect(mainDisconnects, 'the source-realm observer is disconnected').to.equal(1);
      expect(ownerConstructions).to.equal(1);
      expect(observedInOwnerRealm).to.equal(true);

      let paints = 0;
      const internals = el as unknown as { paintWaveform(): void };
      const originalPaint = internals.paintWaveform.bind(el);
      internals.paintWaveform = () => {
        paints += 1;
        originalPaint();
      };
      mainCallback!(
        [intersectionEntry(el, true)],
        {} as IntersectionObserver,
      );
      el.peaks = [0.5, 1];
      await el.updateComplete;
      expect(paints, 'a known-hidden player stays deferred after adoption').to.equal(0);

      ownerCallback!(
        [intersectionEntry(el, true)],
        {} as IntersectionObserver,
      );
      await new Promise<void>((resolve) => frameWindow.requestAnimationFrame(() => resolve()));
      expect(paints, 'the adopted owner realm performs the deferred paint').to.equal(1);

      mainCallback!(
        [intersectionEntry(el, false)],
        {} as IntersectionObserver,
      );
      el.peaks = [0.6, 0.4];
      await el.updateComplete;
      expect(paints, 'a queued source-realm callback cannot suppress owner-realm painting').to.equal(2);

      ownerCallback!(
        [intersectionEntry(el, false)],
        {} as IntersectionObserver,
      );
      el.peaks = [0.75, 0.25];
      await el.updateComplete;
      expect(paints, 'the current owner-realm callback still gates hidden painting').to.equal(2);
      ownerCallback!(
        [intersectionEntry(el, true)],
        {} as IntersectionObserver,
      );
      await new Promise<void>((resolve) => frameWindow.requestAnimationFrame(() => resolve()));
      expect(paints, 'the current owner-realm callback restores the deferred paint').to.equal(3);

      el.remove();
      await aTimeout(0);
      expect(ownerDisconnects, 'disconnect tears down the current-realm observer').to.equal(1);
    } finally {
      el.remove();
      if (originalMainIntersectionObserver) {
        Object.defineProperty(window, 'IntersectionObserver', originalMainIntersectionObserver);
      } else {
        delete (window as unknown as { IntersectionObserver?: typeof IntersectionObserver })
          .IntersectionObserver;
      }
      if (originalIntersectionObserver) {
        Object.defineProperty(frameWindow, 'IntersectionObserver', originalIntersectionObserver);
      } else {
        delete (frameWindow as unknown as { IntersectionObserver?: typeof IntersectionObserver })
          .IntersectionObserver;
      }
      iframe.remove();
    }
  });
});

describe('defaults', () => {
  it('defaults to empty src/name, metadata preload, playbackRate 1, empty cues/peaks/tracks', async () => {
    const el = (await fixture(html`<lr-av-player></lr-av-player>`)) as LyraAvPlayer;
    expect(el.src).to.equal('');
    expect(el.preload).to.equal('metadata');
    expect(el.playbackRate).to.equal(1);
    expect(el.rates).to.deep.equal([0.75, 1, 1.25, 1.5, 2]);
    expect(el.cues).to.deep.equal([]);
    expect(el.peaks).to.deep.equal([]);
    expect(el.tracks).to.deep.equal([]);
  });
});

describe('kind detection', () => {
  it('auto-detects audio from an audio/* mime-type', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} mime-type="audio/mpeg"></lr-av-player>`)) as LyraAvPlayer;
    expect((el.shadowRoot!.querySelector('audio')) != null).to.equal(true);
    expect((el.shadowRoot!.querySelector('video')) == null).to.equal(true);
  });

  it('defaults to video when mime-type is unset or non-audio', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP4_SRC} mime-type="video/mp4"></lr-av-player>`)) as LyraAvPlayer;
    expect((el.shadowRoot!.querySelector('video')) != null).to.equal(true);
  });

  it('an explicit kind overrides auto-detection', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} mime-type="audio/mpeg" kind="video"></lr-av-player>`)) as LyraAvPlayer;
    expect((el.shadowRoot!.querySelector('video')) != null).to.equal(true);
  });

  it('ignores an unrecognized kind and retains MIME auto-detection for rendering and lr-load', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} mime-type="audio/mpeg" kind="audio-file"></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    expect(media.localName).to.equal('audio');

    const loadPromise = oneEvent(el, 'lr-load');
    media.dispatchEvent(new Event('loadedmetadata'));
    const loaded = (await loadPromise) as CustomEvent<{ duration: number; kind: string }>;
    expect(loaded.detail.kind).to.equal('audio');
  });
});

describe('playback controls', () => {
  it('play()/pause()/toggle() proxy the native media element and emit lr-play/lr-pause', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC}></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'play', { value: () => { media.dispatchEvent(new Event('play')); return Promise.resolve(); } });
    Object.defineProperty(media, 'pause', { value: () => media.dispatchEvent(new Event('pause')) });
    const playPromise = oneEvent(el, 'lr-play');
    el.play();
    await playPromise;
    const pausePromise = oneEvent(el, 'lr-pause');
    el.pause();
    await pausePromise;
  });

  it('toggle() plays when the media element is paused, and pauses when it is not', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC}></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    let played = false;
    let paused = false;
    Object.defineProperty(media, 'play', { value: () => { played = true; return Promise.resolve(); }, configurable: true });
    Object.defineProperty(media, 'pause', { value: () => { paused = true; }, configurable: true });

    // A freshly-mounted, never-played native media element reports paused: true.
    expect(media.paused).to.be.true;
    el.toggle();
    expect(played, 'toggle() should play() while paused').to.be.true;
    expect(paused).to.be.false;

    Object.defineProperty(media, 'paused', { value: false, configurable: true });
    el.toggle();
    expect(paused, 'toggle() should pause() while playing').to.be.true;
  });

  it('seek() sets currentTime on the media element and playbackRate reflects to it', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC}></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    el.seek(42);
    expect(media.currentTime).to.equal(42);
    el.playbackRate = 1.5;
    await el.updateComplete;
    expect(media.playbackRate).to.equal(1.5);
    const eventPromise = oneEvent(el, 'lr-rate-change');
    el.playbackRate = 2;
    expect((await eventPromise).detail).to.deep.equal({ rate: 2 });
  });

  it('updates the duration and forces a final time notification when native seeking completes', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC}></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: 90, configurable: true });
    Object.defineProperty(media, 'currentTime', { value: 12, writable: true, configurable: true });

    media.dispatchEvent(new Event('durationchange'));
    await el.updateComplete;
    const timeline = el.shadowRoot!.querySelector('[part="timeline"]') as HTMLElement;
    expect(timeline.getAttribute('aria-valuemax')).to.equal('90');

    const times: number[] = [];
    el.addEventListener('lr-time-change', (event) => times.push(event.detail.currentTime));
    media.dispatchEvent(new Event('timeupdate'));
    media.currentTime = 13;
    media.dispatchEvent(new Event('timeupdate'));
    media.dispatchEvent(new Event('seeked'));

    expect(times).to.deep.equal([12, 13]);
  });

  it('keeps an open-ended cue current after native playback advances past its start', async () => {
    const cues: LyraAvCue[] = [{ cueId: 'open-ended', start: 10, text: 'Open-ended cue' }];
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .cues=${cues}></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'currentTime', { value: 60, writable: true, configurable: true });
    const change = oneEvent(el, 'lr-cue-change');
    media.dispatchEvent(new Event('timeupdate'));

    expect((await change).detail).to.deep.equal({ cueId: 'open-ended', index: 0 });
    await el.updateComplete;
    expect(cueRows(el)[0]?.getAttribute('aria-current')).to.equal('true');
  });

  it('fails closed to the current rate when rates receives a non-array runtime value', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC}></lr-av-player>`)) as LyraAvPlayer;
    el.rates = null as unknown as number[];
    await el.updateComplete;

    const select = el.shadowRoot!.querySelector('[part="rate-select"]') as HTMLSelectElement;
    expect([...select.options].map((option) => option.value)).to.deep.equal(['1']);
    expect(select.value).to.equal('1');
  });

  it('rate-select reflects the actual playbackRate even when it is not one of the offered rates (regression)', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .rates=${[1, 1.5, 2]}></lr-av-player>`)) as LyraAvPlayer;
    el.playbackRate = 1.75;
    await el.updateComplete;
    const select = el.shadowRoot!.querySelector('[part="rate-select"]') as HTMLSelectElement;
    expect(select.value).to.equal('1.75');
  });

  it('rate-select follows a programmatic playbackRate after the user has picked a rate', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .rates=${[1, 1.5, 2]}></lr-av-player>`)) as LyraAvPlayer;
    const select = el.shadowRoot!.querySelector('[part="rate-select"]') as HTMLSelectElement;
    select.value = '2';
    select.dispatchEvent(new Event('change', { bubbles: true }));
    await el.updateComplete;
    expect(el.playbackRate).to.equal(2);
    el.playbackRate = 1.5;
    await el.updateComplete;
    expect(select.value).to.equal('1.5');
  });

  it('floors the rate select at the icon-button hit area', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP4_SRC} style="--lr-icon-button-size: 44px"></lr-av-player>`)) as LyraAvPlayer;
    await el.updateComplete;
    const box = el.shadowRoot!.querySelector<HTMLElement>('[part="rate-select"]')!.getBoundingClientRect();
    expect(box.height).to.be.at.least(44);
    expect(box.width).to.be.at.least(44);
  });

  it('renders native rate-select theming, its hover state, and the decorative chevron', async function () {
    this.timeout(10000);
    const el = (await fixture(html`
      <lr-av-player data-lr-theme-scope
        src=${MP4_SRC}
        style="--lr-transition-fast: 0ms linear; --lr-color-surface: rgb(7, 8, 9); --lr-color-text: rgb(10, 11, 12); --lr-color-brand-quiet: rgb(1, 2, 3)"
      ></lr-av-player>
    `)) as LyraAvPlayer;
    await el.updateComplete;
    const select = el.shadowRoot!.querySelector('[part="rate-select"]') as HTMLSelectElement;
    expect(getComputedStyle(select).appearance).to.equal('none');
    expect(getComputedStyle(select).cursor).to.equal('pointer');
    const wrapper = select.closest('.rate-select-wrapper');
    expect((wrapper) != null, 'the select must be wrapped so a decorative chevron can be positioned over it').to.equal(true);
    expect(wrapper!.querySelector('.rate-select-chevron svg'), 'a decorative chevron must render since appearance:none removes the native one').to.exist;
    const optionStyle = getComputedStyle(select.options[0]!);
    expect(optionStyle.backgroundColor).to.equal('rgb(7, 8, 9)');
    expect(optionStyle.color).to.equal('rgb(10, 11, 12)');

    try {
      await hoverAndAwaitPaint(
        select,
        'the rate-select never registered :hover',
        () => getComputedStyle(select).backgroundColor === 'rgb(1, 2, 3)',
        'the rate-select hover background never appeared',
      );
    } finally {
      await resetMouse();
    }
  });

  it('returns the native play promise and preserves its rejection for imperative callers', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC}></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    const failure = new DOMException('Playback blocked', 'NotAllowedError');
    Object.defineProperty(media, 'play', {
      value: () => Promise.reject(failure),
      configurable: true,
    });
    const suppressUnhandled = (event: PromiseRejectionEvent): void => event.preventDefault();
    window.addEventListener('unhandledrejection', suppressUnhandled);
    try {
      const result = (el as unknown as { play(): Promise<void> }).play();
      const rejection = result ? await result.then(() => null, (error: unknown) => error) : null;
      await aTimeout(0);
      expect(result).to.be.instanceOf(Promise);
      expect(rejection).to.equal(failure);
    } finally {
      window.removeEventListener('unhandledrejection', suppressUnhandled);
    }
  });

  for (const operation of ['play', 'toggle'] as const) {
    it(`commits a replaced source before same-task ${operation}()`, async () => {
      const el = await fixture<LyraAvPlayer>(html`<lr-av-player kind="audio" preload="none" src=${MP3_SRC}></lr-av-player>`);
      const oldMedia = mediaEl(el);
      // The toggle must read paused from the fresh element, not pause the superseded source.
      if (operation === 'toggle') Object.defineProperty(oldMedia, 'paused', { value: false, configurable: true });
      const promise = Promise.resolve();
      const play = HTMLMediaElement.prototype.play;
      const played: Array<{ src: string | null; kind: string }> = [];
      HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
        played.push({ src: this.getAttribute('src'), kind: this.localName });
        return promise;
      };
      try {
        el.kind = 'video';
        el.src = MP4_SRC;
        const result = el[operation]();
        expect(played).to.deep.equal([{ src: MP4_SRC, kind: 'video' }]);
        expect(mediaEl(el) === oldMedia).to.equal(false);
        if (operation === 'play') expect(result).to.equal(promise);
        await el.updateComplete;
        expect(played).to.have.length(1);
        expect(mediaEl(el).getAttribute('src')).to.equal(MP4_SRC);
      } finally {
        HTMLMediaElement.prototype.play = play;
      }
    });
  }

  for (const operation of ['seek', 'currentTime'] as const) {
    it(`commits a replaced source before a same-task ${operation} write`, async () => {
      const el = await fixture<LyraAvPlayer>(html`<lr-av-player kind="audio" preload="none" src=${MP3_SRC}></lr-av-player>`);
      const oldMedia = mediaEl(el);
      const descriptor = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime')!;
      const writes: Array<{ src: string | null; value: number }> = [];
      Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', {
        ...descriptor,
        set(this: HTMLMediaElement, value: number) {
          writes.push({ src: this.getAttribute('src'), value });
          descriptor.set!.call(this, value);
        },
      });
      try {
        el.src = `${MP3_SRC}?next`;
        if (operation === 'seek') el.seek(12);
        else el.currentTime = 12;
        expect(mediaEl(el) === oldMedia).to.equal(false);
        expect(writes).to.deep.equal([{ src: `${MP3_SRC}?next`, value: 12 }]);
        await el.updateComplete;
        expect(el.currentTime).to.equal(12);
      } finally {
        Object.defineProperty(HTMLMediaElement.prototype, 'currentTime', descriptor);
      }
    });
  }

  it('never plays the superseded source when the pending URL is rejected', async () => {
    const el = await fixture<LyraAvPlayer>(html`<lr-av-player preload="none" src=${MP4_SRC}></lr-av-player>`);
    const media = mediaEl(el);
    let oldPlayback = 0;
    Object.defineProperty(media, 'play', {
      value: () => { oldPlayback++; return Promise.resolve(); },
      configurable: true,
    });
    let nestedPlay: Promise<void> | undefined;
    el.addEventListener('lr-render-error', () => { nestedPlay = el.play(); }, { once: true });
    el.src = 'javascript:alert(1)';
    await el.play();
    await nestedPlay;
    el.toggle();
    await el.updateComplete;
    expect(oldPlayback).to.equal(0);
    expect(el.shadowRoot!.querySelector('[part="media"]') === null).to.equal(true);
  });

  it('relays native media events from the host exactly once without bubbling or composing', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC}></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    let count = 0;
    let bubbles = true;
    let composed = true;
    el.addEventListener('play', (event) => {
      count += 1;
      bubbles = event.bubbles;
      composed = event.composed;
    });

    media.dispatchEvent(new Event('play'));

    expect(count).to.equal(1);
    expect(bubbles).to.be.false;
    expect(composed).to.be.false;
  });

  it('handles an internal keyboard-triggered play rejection through the localized render-error path', async () => {
    const el = (await fixture(html`<lr-av-player kind="audio"></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    const failure = new DOMException('Playback blocked', 'NotAllowedError');
    Object.defineProperty(media, 'play', {
      value: () => Promise.reject(failure),
      configurable: true,
    });
    const reported: unknown[] = [];
    el.addEventListener('lr-render-error', (event) => {
      reported.push(event.detail.error);
    });
    const timeline = el.shadowRoot!.querySelector('[part="timeline"]') as HTMLElement;
    Object.defineProperty(media, 'duration', { value: 60, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    timeline.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
    await aTimeout(0);
    await el.updateComplete;
    expect(reported.map((error) => error === failure)).to.deep.equal([true]);
    expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal(
      'The media failed to load.',
    );
  });

  it('ignores a late internal play rejection after its source generation is replaced', async () => {
    const el = (await fixture(html`<lr-av-player preload="none" src=${MP3_SRC}></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    let rejectPlay!: (error: unknown) => void;
    const pendingPlay = new Promise<void>((_resolve, reject) => {
      rejectPlay = reject;
    });
    Object.defineProperty(media, 'play', { value: () => pendingPlay, configurable: true });
    Object.defineProperty(media, 'duration', { value: 60, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;

    let failures = 0;
    el.addEventListener('lr-render-error', () => failures++);
    const timeline = el.shadowRoot!.querySelector('[part="timeline"]') as HTMLElement;
    timeline.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
    el.src = MP4_SRC;
    await el.updateComplete;
    rejectPlay(new DOMException('Stale playback rejection', 'NotAllowedError'));
    await aTimeout(0);
    await el.updateComplete;

    expect(failures).to.equal(0);
    expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
    expect(assertiveAnnouncements()).to.deep.equal([]);
  });

  it('clears a transient playback rejection after native playback succeeds', async () => {
    const el = (await fixture(html`<lr-av-player kind="audio"></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    const failure = new DOMException('Playback blocked', 'NotAllowedError');
    Object.defineProperty(media, 'duration', { value: 60, configurable: true });
    Object.defineProperty(media, 'play', { value: () => Promise.reject(failure), configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const timeline = el.shadowRoot!.querySelector('[part="timeline"]') as HTMLElement;
    const rejected = oneEvent(el, 'lr-render-error');
    timeline.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true, cancelable: true }));
    expect((await rejected).detail.error).to.equal(failure);
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="error"]') !== null).to.equal(true);

    media.dispatchEvent(new Event('play'));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.be.true;
  });

  it('keeps an independent source failure visible until the media loads again', async () => {
    const el = await fixture<LyraAvPlayer>(html`<lr-av-player kind="audio"></lr-av-player>`);
    const media = mediaEl(el);
    media.dispatchEvent(new Event('error'));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="error"]') !== null).to.equal(true);
    media.dispatchEvent(new Event('play'));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="error"]') !== null).to.equal(true);
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
  });

  it('synchronizes native and authored volume, mute, and rate state without drift', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC}></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    media.volume = 0.35;
    media.muted = true;
    media.playbackRate = 1.75;
    media.dispatchEvent(new Event('volumechange'));
    media.dispatchEvent(new Event('ratechange'));
    await el.updateComplete;
    expect(el.volume).to.equal(0.35);
    expect(el.muted).to.be.true;
    expect(el.playbackRate).to.equal(1.75);

    el.volume = 0.6;
    el.muted = false;
    el.playbackRate = 1.25;
    await el.updateComplete;
    expect(media.volume).to.equal(0.6);
    expect(media.muted).to.be.false;
    expect(media.playbackRate).to.equal(1.25);
  });

  it('emits one committed time for an unchanged seek completion and a correction when clamped', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC}></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: 100, configurable: true });
    Object.defineProperty(media, 'currentTime', { value: 0, writable: true, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    const times: number[] = [];
    el.addEventListener('lr-time-change', (event) => times.push(event.detail.currentTime));

    el.seek(25);
    media.dispatchEvent(new Event('seeked'));
    expect(times).to.deep.equal([25]);

    el.seek(40);
    media.currentTime = 39.5;
    media.dispatchEvent(new Event('seeked'));
    expect(times).to.deep.equal([25, 40, 39.5]);
  });

  it('localizes and reorders playback-rate option text through avPlayerRateOption', async () => {
    const el = (await fixture(html`
      <lr-av-player
        src=${MP3_SRC}
        .rates=${[1, 1.5]}
        .strings=${{ avPlayerRateOption: 'vitesse {rate}' }}
      ></lr-av-player>
    `)) as LyraAvPlayer;
    const labels = [...el.shadowRoot!.querySelectorAll('[part="rate-select"] option')].map(
      (option) => option.textContent,
    );
    expect(labels).to.deep.equal(['vitesse 1', 'vitesse 1.5']);
  });
});
