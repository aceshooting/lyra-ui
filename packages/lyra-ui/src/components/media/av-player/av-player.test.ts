import { aTimeout, fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-av-player.js';
import '../../lr-virtual-list.js';
import type { LyraAvPlayer, LyraAvCue } from '../../lr-av-player.js';
import { recordInlineStyleWrites } from '../../../../test/inline-style-writes.js';
import { hoverUntilMatched, resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import { invalidateLyraTheme } from '../../../internal/theme-watcher.js';
import { ANNOUNCEMENT_SINK_ATTRIBUTE } from '../../../internal/announcer.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';

const MP3_SRC = 'https://example.test/podcast.mp3';
const MP4_SRC = 'https://example.test/clip.mp4';

/**
 * Waits until `target`'s bounding rect stops changing for two consecutive samples. Most fixtures in
 * this file point `src` at a host that never resolves (the rate-select test, the timeline/marker/cue
 * hover-feedback test, and the withCues()-based cue-hover-bg fixture all do), so the native `error`
 * event that follows lands asynchronously and swaps in a `part="error"` banner above the
 * toolbar/timeline, shifting every control below it. That shift can land after a pointer has already
 * been landed on a hover target, silently dropping `:hover` mid-poll -- worse under coverage
 * instrumentation, which slows the event loop enough to widen the race window. Not every fixture
 * carries a `src` (the marker/press test below renders `kind="audio"` with none), but the wait is
 * cheap and a no-op once the rect is already quiet, so call it before the first hover/press in every
 * test rather than tracking which fixtures are actually exposed to the race.
 */
async function waitForStableLayout(
  target: Element,
  { quietMs = 150, timeoutMs = 2000 }: { quietMs?: number; timeoutMs?: number } = {},
): Promise<void> {
  const settle = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));
  let previous = target.getBoundingClientRect();
  let stableSince = Date.now();
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    // wait-reason: quiet-period layout detection polls the rect at a fixed cadence (no event signals layout stability)
    await settle(30);
    const rect = target.getBoundingClientRect();
    if (
      rect.top !== previous.top ||
      rect.left !== previous.left ||
      rect.width !== previous.width ||
      rect.height !== previous.height
    ) {
      previous = rect;
      stableSince = Date.now();
      continue;
    }
    if (Date.now() - stableSince >= quietMs) return;
  }
}

/**
 * Lands the pointer on `target` and polls `predicate` for the transitioned hover/active paint it
 * is expected to produce. Tolerant of the late layout shift `waitForStableLayout` documents: waits
 * the layout out before the first hover, and re-lands the pointer if the poll ever observes
 * `:hover` lost rather than letting the predicate race a target that moved out from under an
 * already-landed pointer.
 */
async function hoverAndAwaitPaint(
  target: Element,
  hoverMessage: string,
  predicate: () => boolean,
  paintMessage: string,
  options: { timeout?: number; point?: (rect: DOMRect) => [number, number] } = {},
): Promise<void> {
  const { timeout = 2000, point } = options;
  await waitForStableLayout(target);
  await hoverUntilMatched(target, hoverMessage, point);
  await waitUntil(
    async () => {
      if (!target.matches(':hover')) {
        await hoverUntilMatched(target, hoverMessage, point);
      }
      return predicate();
    },
    paintMessage,
    { timeout },
  );
}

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

/**
 * Presses `target` and polls `predicate` for the transitioned pressed/active paint it is expected
 * to produce. Same re-landing tolerance as `hoverAndAwaitPaint`, extended to the pressed state:
 * waits for layout to settle, lands the hover, presses, and if the poll ever observes `:active`
 * lost (the same late layout shift `waitForStableLayout` documents can strand an already-landed
 * pointer, or a stray release) releases and re-lands both the hover and the press rather than
 * letting the predicate race a target that moved out from under an already-pressed pointer.
 */
async function pressAndAwaitPaint(
  target: Element,
  hoverMessage: string,
  predicate: () => boolean,
  paintMessage: string,
  options: { timeout?: number; point?: (rect: DOMRect) => [number, number] } = {},
): Promise<void> {
  const { timeout = 2000, point } = options;
  const land = async (): Promise<void> => {
    await waitForStableLayout(target);
    await hoverUntilMatched(target, hoverMessage, point);
    await sendMouse({ type: 'down' });
  };
  await land();
  await waitUntil(
    async () => {
      if (!target.matches(':active')) {
        await land();
      }
      return predicate();
    },
    paintMessage,
    { timeout },
  );
}

function assertiveAnnouncements(): string[] {
  const sink = document.querySelector<HTMLElement>(
    `[${ANNOUNCEMENT_SINK_ATTRIBUTE}="assertive"]`,
  );
  return sink ? Array.from(sink.children, (child) => child.textContent ?? '') : [];
}

/** Canvas-unit tests own visibility explicitly; observer lifecycle is covered in its dedicated
 * suite above. Disconnecting the real observer prevents a late browser delivery from racing the
 * geometry/theme assertion under test. */
function enableWaveformPainting(el: LyraAvPlayer): void {
  const internals = el as unknown as {
    unbindWaveformVisibilityObserver(): void;
    waveformVisible: boolean;
    drawWaveform(): void;
  };
  internals.unbindWaveformVisibilityObserver();
  internals.waveformVisible = true;
  internals.drawWaveform();
}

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

function resizeEntry(target: Element): ResizeObserverEntry {
  const contentRect = target.getBoundingClientRect();
  const size: ResizeObserverSize = {
    inlineSize: contentRect.width,
    blockSize: contentRect.height,
  };
  return {
    target,
    contentRect,
    borderBoxSize: [size],
    contentBoxSize: [size],
    devicePixelContentBoxSize: [size],
  };
}

const CUES: LyraAvCue[] = [
  { cueId: 'c1', start: 0, end: 10, text: 'Welcome to the show', speaker: 'Host' },
  { cueId: 'c2', start: 10, end: 25, text: 'Today we discuss agents', speaker: 'Host' },
  { cueId: 'c3', start: 25, end: 40, text: 'Thanks for having me', speaker: 'Guest' },
];

it('redraws a token-colored waveform after an out-of-band theme invalidation', async () => {
  const el = (await fixture(
    html`<lr-av-player .peaks=${[0.25, 0.75]}></lr-av-player>`,
  )) as LyraAvPlayer;
  await el.updateComplete;
  enableWaveformPainting(el);
  let redraws = 0;
  const internals = el as unknown as { drawWaveform: () => void };
  const originalDraw = internals.drawWaveform;
  internals.drawWaveform = () => {
    redraws += 1;
  };
  try {
    invalidateLyraTheme(el);
    await aTimeout(0);
    expect(redraws).to.equal(1);
  } finally {
    internals.drawWaveform = originalDraw;
  }
});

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

function mediaEl(el: LyraAvPlayer): HTMLMediaElement {
  return el.shadowRoot!.querySelector('audio, video') as HTMLMediaElement;
}

// `renderItem`'s output (the `[part~="cue"]` rows) renders inside `<lr-virtual-list>`'s own nested
// shadow root, not directly in `el.shadowRoot` -- same pattern documented/used by pdf-viewer.test.ts
// for its `[part="page"]` rows.
function cueRows(el: LyraAvPlayer): HTMLButtonElement[] {
  const list = el.shadowRoot!.querySelector('lr-virtual-list');
  return [...(list?.shadowRoot?.querySelectorAll('[part~="cue"]') ?? [])] as HTMLButtonElement[];
}

type TranscriptList = HTMLElement & {
  activeItemId: string | number | '';
  keyFunction?: (item: unknown, index: number) => string | number;
  renderItem: (item: unknown, index: number) => unknown;
  renderedRows: HTMLElement[];
  scrollToIndex(
    index: number,
    options?: { align?: 'start' | 'end' | 'auto'; behavior?: ScrollBehavior },
  ): void;
  updateComplete: Promise<boolean>;
};

function transcriptList(el: LyraAvPlayer): TranscriptList {
  return el.shadowRoot!.querySelector('lr-virtual-list') as TranscriptList;
}

function renderedTranscriptRow(list: TranscriptList, index: number): HTMLElement | undefined {
  return list.renderedRows.find((row) => row.dataset['rowIndex'] === String(index));
}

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

it('canonicalizes invalid closed kind and preload values without rejecting updateComplete', async () => {
  const el = (await fixture(html`<lr-av-player></lr-av-player>`)) as LyraAvPlayer;
  el.kind = 'movie' as typeof el.kind;
  el.preload = 'eager' as typeof el.preload;
  await el.updateComplete;
  expect(el.kind).to.be.undefined;
  expect(el.preload).to.equal('metadata');
  expect(mediaEl(el).preload).to.equal('metadata');
});

it('forwards both non-default preload modes without widening their closed vocabulary', async () => {
  const el = await fixture<LyraAvPlayer>(html`<lr-av-player preload="none"></lr-av-player>`);
  expect(el.preload).to.equal('none');
  expect(mediaEl(el).preload).to.equal('none');

  el.preload = 'auto';
  await el.updateComplete;
  expect(el.preload).to.equal('auto');
  expect(mediaEl(el).preload).to.equal('auto');
});

it('clone-owns bounded AV collections and retains valid entries around hostile records', async () => {
  const el = (await fixture(html`<lr-av-player></lr-av-player>`)) as LyraAvPlayer;
  const hostileCue = new Proxy({}, {
    get() {
      throw new Error('hostile cue getter');
    },
  });
  const cues = [
    { cueId: 'valid', start: 1, text: 'Valid' },
    { cueId: 'implicit-start', text: 'Starts at zero' },
    { cueId: 'missing-text', start: 2 },
    hostileCue,
    null,
    { cueId: '', start: 2, text: 'Missing identity' },
  ];
  el.cues = cues as unknown as readonly LyraAvCue[];
  el.rates = [1, 1, Number.NaN, 2];
  el.peaks = [0.25, Number.NaN, 2];
  el.tracks = [
    { src: 'captions.vtt', kind: 'captions', srclang: 'en', label: 'English' },
    null,
    { src: 'bad.vtt', kind: 'bogus', srclang: 'en', label: 'Bad' },
  ] as unknown as typeof el.tracks;

  // Admission is synchronous: no caller-owned collection is observable between assignment and
  // the next Lit update.
  expect(el.cues.map((cue) => cue.cueId)).to.deep.equal(['valid', 'implicit-start']);
  expect(el.cues[1]!.start).to.equal(0);
  expect(el.rates).to.deep.equal([1, 2]);
  expect(el.peaks).to.deep.equal([0.25, 0, 1]);
  expect(el.tracks).to.have.length(1);
  for (const value of [el.cues, el.rates, el.peaks, el.tracks]) {
    expect(Object.isFrozen(value)).to.be.true;
  }
  expect(el.cues).not.to.equal(cues);
  await el.updateComplete;
});

it('fails closed when hostile collection containers hide their length or an admitted entry', async () => {
  const el = (await fixture(html`<lr-av-player></lr-av-player>`)) as LyraAvPlayer;
  const unreadableLength = new Proxy([], {
    get(target, key, receiver) {
      if (key === 'length') throw new Error('unreadable collection length');
      return Reflect.get(target, key, receiver);
    },
  });
  const unreadableEntry = new Proxy([0.5], {
    get(target, key, receiver) {
      if (key === '0') throw new Error('unreadable collection entry');
      return Reflect.get(target, key, receiver);
    },
  });

  expect(() => {
    el.cues = unreadableLength as unknown as readonly LyraAvCue[];
    el.rates = unreadableLength as unknown as readonly number[];
    el.peaks = unreadableEntry;
    el.tracks = null as unknown as typeof el.tracks;
  }).to.not.throw();
  expect(el.cues).to.deep.equal([]);
  expect(el.rates).to.deep.equal([]);
  expect(el.peaks).to.deep.equal([]);
  expect(el.tracks).to.deep.equal([]);
});

it('skips renormalization when an already-owned normalized collection is reassigned to itself', async () => {
  const el = (await fixture(html`<lr-av-player></lr-av-player>`)) as LyraAvPlayer;
  el.rates = [1, 1, Number.NaN, 2];
  const normalizedRates = el.rates;
  el.rates = normalizedRates;
  expect(el.rates).to.equal(normalizedRates);

  el.peaks = [0.25, Number.NaN, 2];
  const normalizedPeaks = el.peaks;
  el.peaks = normalizedPeaks;
  expect(el.peaks).to.equal(normalizedPeaks);
});

it('shows cue times rounded down like the other players', async () => {
  const el = (await fixture(html`
    <lr-av-player src=${MP3_SRC} .cues=${[{ cueId: 'a', start: 59.6, text: 'Late' }]}></lr-av-player>
  `)) as LyraAvPlayer;
  await waitUntil(() => cueRows(el).length === 1);
  expect(cueRows(el)[0]!.querySelector('[part="cue-time"]')!.textContent).to.equal('0:59');
});

it('keeps its snapshots and requests no update when a parent re-assigns the same collections', async () => {
  const el = (await fixture(html`<lr-av-player></lr-av-player>`)) as LyraAvPlayer;
  const cues = [{ cueId: 'a', start: 0, text: 'Hello' }];
  const peaks = [0.25, 0.5];
  const rates = [1, 2];
  const tracks = [{ src: 'https://example.test/en.vtt', kind: 'captions' as const, srclang: 'en', label: 'English' }];
  const assign = (): void => {
    el.cues = cues;
    el.peaks = peaks;
    el.rates = rates;
    el.tracks = tracks;
  };
  assign();
  await el.updateComplete;
  const snapshots = [el.cues, el.peaks, el.rates, el.tracks];
  assign();
  expect(el.isUpdatePending).to.equal(false);
  expect([el.cues === snapshots[0], el.peaks === snapshots[1], el.rates === snapshots[2], el.tracks === snapshots[3]])
    .to.deep.equal([true, true, true, true]);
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

describe('cues and transcript', () => {
  it('renders one transcript row per cue with speaker and text', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .cues=${CUES}></lr-av-player>`)) as LyraAvPlayer;
    await el.updateComplete;
    const rows = cueRows(el);
    expect(rows.length).to.equal(3);
    expect(rows[0]!.querySelector('[part="cue-speaker"]')!.textContent).to.equal('Host');
    expect(rows[2]!.querySelector('[part="cue-text"]')!.textContent).to.equal('Thanks for having me');
  });

  it('emits lr-cue-change and marks the active cue as currentTime crosses cue boundaries', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .cues=${CUES}></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'currentTime', { value: 12, writable: true, configurable: true });
    const eventPromise = oneEvent(el, 'lr-cue-change');
    media.dispatchEvent(new Event('timeupdate'));
    const detail = (await eventPromise).detail;
    expect(detail).to.deep.equal({ cueId: 'c2', index: 1 });
    expect(Object.isFrozen(detail)).to.equal(true);
    await el.updateComplete;
    const rows = cueRows(el);
    expect(rows[1]!.getAttribute('aria-current')).to.equal('true');
  });

  it("clicking a transcript row seeks to that cue's start", async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .cues=${CUES}></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    const rows = cueRows(el);
    rows[2]!.click();
    expect(media.currentTime).to.equal(25);
  });

  it('formats a cue timestamp with an hours component once start reaches 1 hour', async () => {
    const longCues: LyraAvCue[] = [{ cueId: 'long', start: 3661, text: 'An hour in' }];
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .cues=${longCues}></lr-av-player>`)) as LyraAvPlayer;
    await el.updateComplete;
    const rows = cueRows(el);
    expect(rows[0]!.querySelector('[part="cue-time"]')!.textContent).to.equal('1:01:01');
  });

  it('formats cue times and playback-rate labels with the effective locale', async () => {
    const el = (await fixture(html`
      <lr-av-player
        lang="ar-EG"
        src=${MP3_SRC}
        .cues=${[{ cueId: 'c1', start: 61, text: 'Localized time' }]}
        .rates=${[1, 1.5]}
      ></lr-av-player>
    `)) as LyraAvPlayer;
    const time = cueRows(el)[0]!.querySelector('[part="cue-time"]')!.textContent!;
    const labels = [...el.shadowRoot!.querySelectorAll('[part="rate-select"] option')].map(
      (option) => option.textContent,
    );
    expect(time).to.equal('١:٠١');
    expect(labels).to.include('١٫٥×');
  });

  it('retains the first valid cue for each unique nonempty cue id', async () => {
    const cues: LyraAvCue[] = [
      { cueId: ' duplicate ', start: 0, end: 10, text: 'First' },
      { cueId: 'duplicate', start: 2, end: 10, text: 'Second' },
    ];
    const el = (await fixture(html`
      <lr-av-player src=${MP3_SRC} .cues=${cues}></lr-av-player>
    `)) as LyraAvPlayer;
    await el.updateComplete;
    const list = transcriptList(el);
    await list.updateComplete;
    const rows = cueRows(el);
    expect(el.cues).to.have.length(1);
    expect(el.cues[0]!.cueId).to.equal('duplicate');
    expect(el.cues[0]!.text).to.equal('First');
    expect(rows).to.have.length(1);
    expect(Object.isFrozen(el.cues)).to.be.true;
    expect(el.cues).not.to.equal(cues);
  });

  it('ends an omitted cue at the next chronological start without mutating caller order', async () => {
    const cues: LyraAvCue[] = [
      { cueId: 'later', start: 10, end: 20, text: 'Later finite cue' },
      { cueId: 'open', start: 0, text: 'Open until later' },
    ];
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .cues=${cues}></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: 100, configurable: true });
    Object.defineProperty(media, 'currentTime', { value: 5, writable: true, configurable: true });
    const initial = oneEvent(el, 'lr-cue-change');
    media.dispatchEvent(new Event('loadedmetadata'));
    expect((await initial).detail).to.deep.equal({ cueId: 'open', index: 1 });

    const atLater = oneEvent(el, 'lr-cue-change');
    media.currentTime = 12;
    media.dispatchEvent(new Event('timeupdate'));
    expect((await atLater).detail).to.deep.equal({ cueId: 'later', index: 0 });

    const afterLater = oneEvent(el, 'lr-cue-change');
    media.currentTime = 25;
    media.dispatchEvent(new Event('timeupdate'));
    expect((await afterLater).detail).to.deep.equal({ cueId: null, index: -1 });
    expect(cues.map((cue) => cue.cueId)).to.deep.equal(['later', 'open']);
  });

  it('reconciles cue identity immediately on a paused seek and cue replacement', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .cues=${CUES}></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: 100, configurable: true });
    Object.defineProperty(media, 'currentTime', { value: 0, writable: true, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;

    const seekChange = oneEvent(el, 'lr-cue-change');
    el.seek(12);
    expect((await seekChange).detail).to.deep.equal({ cueId: 'c2', index: 1 });

    const replacementChange = oneEvent(el, 'lr-cue-change');
    el.cues = [{ cueId: 'replacement', start: 0, end: 20, text: 'Replacement' }];
    await el.updateComplete;
    expect((await replacementChange).detail).to.deep.equal({ cueId: 'replacement', index: 0 });
    expect(cueRows(el)[0]?.getAttribute('aria-current')).to.equal('true');
  });
});

describe('transcript virtualization', () => {
  it('keeps cue keys and retained row identity stable across unrelated updates and insertion', async () => {
    const first: LyraAvCue = { cueId: 'first', start: 0, text: 'First' };
    const retained: LyraAvCue = { cueId: 'retained', start: 5, text: 'Retained' };
    const el = (await fixture(html`
      <lr-av-player src=${MP3_SRC} .cues=${[first, retained]}></lr-av-player>
    `)) as LyraAvPlayer;
    const list = transcriptList(el);
    await list.updateComplete;
    const originalKeyFunction = list.keyFunction;
    if (!originalKeyFunction) throw new Error('transcript should provide a key function');
    const originalRenderItem = list.renderItem;
    const retainedKey = originalKeyFunction(retained, 1);
    const originalRow = renderedTranscriptRow(list, 1);
    expect(originalRow !== undefined).to.be.true;

    el.playbackRate = 1.5;
    await el.updateComplete;
    await list.updateComplete;
    expect(list.keyFunction === originalKeyFunction).to.be.true;
    expect(list.renderItem === originalRenderItem).to.be.true;

    el.cues = [{ cueId: 'inserted', start: 0, text: 'Inserted' }, first, retained];
    await el.updateComplete;
    await list.updateComplete;
    expect(list.keyFunction === originalKeyFunction).to.be.true;
    expect(list.keyFunction?.(retained, 2)).to.equal(retainedKey);
    const retainedRow = renderedTranscriptRow(list, 2);
    expect(retainedRow === originalRow).to.be.true;
  });

  it('uses the unique cue id as stable row identity and ignores a duplicate replacement', async () => {
    const first: LyraAvCue = { cueId: 'duplicate', start: 0, text: 'First duplicate' };
    const duplicate: LyraAvCue = { cueId: 'duplicate', start: 5, text: 'Ignored duplicate' };
    const el = (await fixture(html`
      <lr-av-player src=${MP3_SRC} .cues=${[first]}></lr-av-player>
    `)) as LyraAvPlayer;
    const list = transcriptList(el);
    await list.updateComplete;
    const keyFunction = list.keyFunction;
    if (!keyFunction) throw new Error('transcript should provide a key function');
    const firstKey = keyFunction(first, 0);
    const firstRow = renderedTranscriptRow(list, 0);
    expect(firstRow !== undefined).to.be.true;

    el.cues = [first, duplicate];
    await el.updateComplete;
    await list.updateComplete;
    expect(keyFunction(first, 0)).to.equal(firstKey);
    expect(el.cues).to.have.length(1);
    expect(renderedTranscriptRow(list, 0) === firstRow).to.be.true;

    const replacement: LyraAvCue = { cueId: 'duplicate', start: 8, text: 'Replacement' };
    el.cues = [replacement];
    await el.updateComplete;
    await list.updateComplete;
    expect(keyFunction(replacement, 0)).to.equal(firstKey);
    expect(renderedTranscriptRow(list, 0) === firstRow).to.be.true;
  });

  it('refreshes rendered transcript cues for search state and locale changes without replacing its key function', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .cues=${CUES}></lr-av-player>`)) as LyraAvPlayer;
    const list = transcriptList(el);
    await list.updateComplete;
    const keyFunction = list.keyFunction;
    const initialRenderItem = list.renderItem;

    await el.search('host');
    await list.updateComplete;
    expect(list.keyFunction === keyFunction).to.be.true;
    expect(list.renderItem === initialRenderItem).to.be.false;
    expect(cueRows(el)[0]?.hasAttribute('data-active-match')).to.be.true;

    const searchedRenderItem = list.renderItem;
    expect(await el.searchNext()).to.be.true;
    await list.updateComplete;
    expect(list.keyFunction === keyFunction).to.be.true;
    expect(list.renderItem === searchedRenderItem).to.be.false;
    expect(cueRows(el)[1]?.hasAttribute('data-active-match')).to.be.true;

    const beforeLocaleRenderItem = list.renderItem;
    el.lang = 'ar-EG';
    await el.updateComplete;
    await list.updateComplete;
    expect(list.keyFunction === keyFunction).to.be.true;
    expect(list.renderItem === beforeLocaleRenderItem).to.be.false;
    expect(cueRows(el)[0]?.querySelector('[part="cue-time"]')?.textContent).to.equal('٠:٠٠');
  });
});

describe('search', () => {
  it('search() matches cue text/speaker case-insensitively and returns the match count', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .cues=${CUES}></lr-av-player>`)) as LyraAvPlayer;
    const listener = oneEvent(el, 'lr-search-change');
    const count = await el.search('HOST');
    expect(count).to.equal(2);
    // search() reduces over the already-loaded cues array with no ceiling -- the count is always
    // exact.
    const event = (await listener) as CustomEvent<{ matchCount: number; matchCountExact: boolean }>;
    expect(event.detail.matchCount).to.equal(2);
    expect(event.detail.matchCountExact).to.equal(true);
  });

  it('reveals each active search result in the transcript without seeking playback', async () => {
    const cues = Array.from({ length: 80 }, (_unused, index): LyraAvCue => ({
      cueId: `cue-${index}`,
      start: index,
      text: index === 21 || index === 67 ? `Needle ${index}` : `Cue ${index}`,
    }));
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .cues=${cues}></lr-av-player>`)) as LyraAvPlayer;
    const list = transcriptList(el);
    await list.updateComplete;
    const media = mediaEl(el);
    Object.defineProperty(media, 'currentTime', { value: 12, writable: true, configurable: true });
    const calls: Array<{ index: number; align?: string; behavior?: ScrollBehavior }> = [];
    const originalScrollToIndex = list.scrollToIndex;
    list.scrollToIndex = (index, options) => {
      calls.push({ index, align: options?.align, behavior: options?.behavior });
    };
    try {
      expect(await el.search('needle')).to.equal(2);
      expect(calls.map((call) => call.index)).to.deep.equal([21]);
      expect(calls[0]?.align).to.equal('auto');
      expect(calls[0]?.behavior).to.equal('auto');
      expect(media.currentTime).to.equal(12);

      expect(await el.searchNext()).to.be.true;
      expect(calls.map((call) => call.index)).to.deep.equal([21, 67]);
      expect(await el.searchPrevious()).to.be.true;
      expect(calls.map((call) => call.index)).to.deep.equal([21, 67, 21]);

      expect(await el.search('not-present')).to.equal(0);
      expect(calls.length).to.equal(3);
      expect(media.currentTime).to.equal(12);
    } finally {
      list.scrollToIndex = originalScrollToIndex;
    }
  });

  it('uses locale-aware case folding for Turkish cue searches', async () => {
    const cues: LyraAvCue[] = [{ cueId: 'tr', start: 0, text: 'İSTANBUL' }];
    const el = (await fixture(html`
      <lr-av-player lang="tr" src=${MP3_SRC} .cues=${cues}></lr-av-player>
    `)) as LyraAvPlayer;
    expect(await el.search('istanbul')).to.equal(1);
  });

  it('reconciles search matches when cues are replaced instead of transferring the active index', async () => {
    const el = (await fixture(html`
      <lr-av-player src=${MP3_SRC} .cues=${CUES}></lr-av-player>
    `)) as LyraAvPlayer;
    await el.search('host');
    el.searchNext();
    el.cues = [
      { cueId: 'new-1', start: 0, text: 'No match' },
      { cueId: 'new-2', start: 5, text: 'Host replacement' },
    ];
    await el.updateComplete;
    const rows = cueRows(el);
    expect(rows.filter((row) => row.hasAttribute('data-match')).length).to.equal(1);
    expect(rows[1]!.hasAttribute('data-active-match')).to.be.true;
  });

  it('retains the active search result by cue id when matching cues are reordered', async () => {
    const el = (await fixture(html`
      <lr-av-player src=${MP3_SRC} .cues=${CUES}></lr-av-player>
    `)) as LyraAvPlayer;
    await el.search('host');
    await el.searchNext();

    el.cues = [CUES[1]!, CUES[0]!, CUES[2]!];
    await el.updateComplete;

    const active = cueRows(el).filter((row) => row.hasAttribute('data-active-match'));
    expect(active).to.have.lengthOf(1);
    expect(active[0]!.querySelector('[part="cue-text"]')!.textContent).to.equal(
      'Today we discuss agents',
    );
  });

  it('search() with an empty/whitespace-only query clears matches instead of matching everything', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .cues=${CUES}></lr-av-player>`)) as LyraAvPlayer;
    await el.search('host');
    const count = await el.search('   ');
    expect(count).to.equal(0);
  });

  it('searchNext/searchPrevious wrap and emit lr-search-change with the active index', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .cues=${CUES}></lr-av-player>`)) as LyraAvPlayer;
    await el.search('host');
    const eventPromise = oneEvent(el, 'lr-search-change');
    el.searchNext();
    expect((await eventPromise).detail).to.deep.equal({
      query: 'host',
      matchCount: 2,
      matchCountExact: true,
      activeIndex: 1,
    });
    const wrapPromise = oneEvent(el, 'lr-search-change');
    el.searchNext();
    expect((await wrapPromise).detail.activeIndex).to.equal(0);
  });

  it('searchPrevious() wraps to the last match and emits lr-search-change with the active index', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .cues=${CUES}></lr-av-player>`)) as LyraAvPlayer;
    await el.search('host'); // 2 matches, activeIndex starts at 0
    const eventPromise = oneEvent(el, 'lr-search-change');
    el.searchPrevious();
    expect((await eventPromise).detail).to.deep.equal({
      query: 'host',
      matchCount: 2,
      matchCountExact: true,
      activeIndex: 1,
    });
    const wrapPromise = oneEvent(el, 'lr-search-change');
    el.searchPrevious();
    expect((await wrapPromise).detail.activeIndex).to.equal(0);
  });

  it('clearSearch() resets state and emits a zero-match lr-search-change', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .cues=${CUES}></lr-av-player>`)) as LyraAvPlayer;
    await el.search('host');
    const eventPromise = oneEvent(el, 'lr-search-change');
    el.clearSearch();
    expect((await eventPromise).detail).to.deep.equal({
      query: '',
      matchCount: 0,
      matchCountExact: true,
      activeIndex: -1,
    });
  });
});

describe('search highlighting', () => {
  it('reaches the DOM: data-match on every match, data-active-match only on the active one, cleared by clearSearch()', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .cues=${CUES}></lr-av-player>`)) as LyraAvPlayer;
    await el.search('host');
    await el.updateComplete;
    let rows = cueRows(el);
    expect(rows[0]!.hasAttribute('data-match')).to.be.true;
    expect(rows[0]!.hasAttribute('data-active-match')).to.be.true;
    expect(rows[1]!.hasAttribute('data-match')).to.be.true;
    expect(rows[1]!.hasAttribute('data-active-match')).to.be.false;
    expect(rows[2]!.hasAttribute('data-match')).to.be.false;

    el.searchNext();
    await el.updateComplete;
    rows = cueRows(el);
    expect(rows[0]!.hasAttribute('data-active-match'), 'active match moved off row 0').to.be.false;
    expect(rows[1]!.hasAttribute('data-active-match'), 'active match moved onto row 1').to.be.true;

    el.clearSearch();
    await el.updateComplete;
    rows = cueRows(el);
    expect(rows.some((row) => row.hasAttribute('data-match'))).to.be.false;
    expect(rows.some((row) => row.hasAttribute('data-active-match'))).to.be.false;
  });
});

describe('timeline marker RTL positioning', () => {
  it('keeps a time-range marker pinned to the physical start (left) edge under a RTL ancestor', async () => {
    const el = (await fixture(
      html`<lr-av-player
        dir="rtl"
        src=${MP3_SRC}
        .highlights=${[{ id: 'h1', anchor: { kind: 'time-range', start: 10, end: 20 } }]}
      ></lr-av-player>`,
    )) as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: 100, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const timeline = el.shadowRoot!.querySelector('[part="timeline"]') as HTMLElement;
    const marker = el.shadowRoot!.querySelector('[part="timeline-marker"]') as HTMLElement;
    const timelineRect = timeline.getBoundingClientRect();
    const markerRect = marker.getBoundingClientRect();
    // start=10/duration=100 -> 10% in from the physical left edge, not the right, regardless of the
    // RTL ancestor -- the timeline's own `direction: ltr` pins its logical-inset children physically.
    const distFromLeft = markerRect.left - timelineRect.left;
    const distFromRight = timelineRect.right - markerRect.right;
    expect(distFromLeft).to.be.lessThan(distFromRight);
  });
});

describe('timeline marker activation', () => {
  it('keeps the loaded timeline rendered when a highlight omits its anchor', async () => {
    const el = await fixture<LyraAvPlayer>(
      html`<lr-av-player src=${MP3_SRC}></lr-av-player>`,
    );
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: 60, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));

    el.highlights = [{ id: 'missing-anchor' }] as unknown as LyraAvPlayer['highlights'];
    await el.updateComplete;

    expect(el.highlights.map((highlight) => highlight.id)).to.deep.equal([]);
    expect(el.shadowRoot!.querySelectorAll('[part="timeline"]').length).to.equal(1);
  });

  it('clicking a marker seeks to its start, sets activeHighlightId, and emits lr-highlight-activate', async () => {
    const el = (await fixture(html`
      <lr-av-player
        src=${MP3_SRC}
        .highlights=${[{ id: 'h1', anchor: { kind: 'time-range', start: 30 } }]}
      ></lr-av-player>
    `)) as LyraAvPlayer;
    const media = mediaEl(el);
    // No `end` on this highlight -- exercises the `h.anchor.end ?? h.anchor.start` fallback used to
    // position the marker's inline-size.
    Object.defineProperty(media, 'duration', { value: 100, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const marker = el.shadowRoot!.querySelector('[part="timeline-marker"]') as HTMLButtonElement;
    const eventPromise = oneEvent(el, 'lr-highlight-activate');
    marker.click();
    expect((await eventPromise).detail).to.deep.equal({ highlightId: 'h1' });
    expect(media.currentTime).to.equal(30);
    expect(el.activeHighlightId).to.equal('h1');
  });

  it('retains the first unique nonempty time-range highlight id for markers and activation', async () => {
    const el = await fixture<LyraAvPlayer>(html`<lr-av-player src=${MP3_SRC}></lr-av-player>`);
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: 60, configurable: true });
    el.highlights = [
      { id: '', label: 'Empty', anchor: { kind: 'time-range', start: 1 } },
      { id: ' chapter ', label: 'First', anchor: { kind: 'time-range', start: 5 } },
      { id: 'chapter', label: 'Duplicate', anchor: { kind: 'time-range', start: 20 } },
    ];
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;

    const markers = [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="timeline-marker"]')];
    expect(markers).to.have.length(1);
    expect(markers[0]!.getAttribute('aria-label')).to.contain('First');

    const activated = oneEvent(el, 'lr-highlight-activate');
    markers[0]!.click();
    expect((await activated).detail).to.deep.equal({ highlightId: 'chapter' });
    expect(el.activeHighlightId).to.equal('chapter');
  });

  it('keeps a very short timeline marker visually addressable with a compliant hit target', async () => {
    const el = (await fixture(html`
      <lr-av-player
        src=${MP3_SRC}
        .highlights=${[{ id: 'point', anchor: { kind: 'time-range', start: 5000 } }]}
      ></lr-av-player>
    `)) as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: 10_000, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const marker = el.shadowRoot!.querySelector('[part="timeline-marker"]')!;
    const rect = marker.getBoundingClientRect();
    expect(rect.width).to.be.greaterThan(0);
    expect(rect.width).to.be.lessThan(8);
    expect(rect.height).to.be.at.least(36);
    const centreY = rect.top + rect.height / 2;
    const centreX = rect.left + rect.width / 2;
    for (const dx of [-16, 0, 16]) {
      expect(el.shadowRoot!.elementFromPoint(centreX + dx, centreY) === marker, `hit at ${dx}px`).to.be.true;
    }
  });

  it('paints each ranged marker at its true width and keeps edge hit targets inside the timeline', async () => {
    const el = (await fixture(html`
      <lr-av-player
        style="inline-size: 400px"
        src=${MP3_SRC}
        .highlights=${[
          { id: 'range', anchor: { kind: 'time-range', start: 10, end: 20 } },
          { id: 'end', anchor: { kind: 'time-range', start: 100 } },
          { id: 'start', anchor: { kind: 'time-range', start: 0 } },
        ]}
      ></lr-av-player>
    `)) as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: 100, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const layer = el.shadowRoot!.querySelector('.timeline-markers')!.getBoundingClientRect();
    const [range, end, start] = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="timeline-marker"]')];
    const rangeRect = range!.getBoundingClientRect();
    expect(Math.abs(rangeRect.width - layer.width * 0.1) < 1).to.be.true;
    expect(Math.abs(rangeRect.left - (layer.left + layer.width * 0.1)) < 1).to.be.true;
    const endRect = end!.getBoundingClientRect();
    expect(endRect.right <= layer.right + 0.5).to.be.true;
    const y = layer.top + layer.height / 2;
    expect(el.shadowRoot!.elementFromPoint(layer.right - 30, y) === end).to.be.true;
    expect(el.shadowRoot!.elementFromPoint(layer.left + 30, y) === start).to.be.true;
    for (const marker of [range!, end!, start!]) {
      const before = getComputedStyle(marker, '::before');
      const offset = Number.parseFloat(before.left);
      expect(offset >= -0.5 && offset + Number.parseFloat(before.width) <= layer.width + 0.5).to.be.true;
    }
  });
});

it('renders marker actions as siblings of the slider and passes populated accessibility checks', async () => {
  const el = (await fixture(html`
    <lr-av-player
      src=${MP3_SRC}
      .highlights=${[{ id: 'marker', label: 'Chapter', anchor: { kind: 'time-range', start: 5 } }]}
    ></lr-av-player>
  `)) as LyraAvPlayer;
  const media = mediaEl(el);
  Object.defineProperty(media, 'duration', { value: 60, configurable: true });
  media.dispatchEvent(new Event('loadedmetadata'));
  await el.updateComplete;
  const slider = el.shadowRoot!.querySelector('[part="timeline"]')!;
  const marker = el.shadowRoot!.querySelector('[part="timeline-marker"]')!;
  expect(slider.contains(marker)).to.be.false;
  expect(marker.closest('[role="slider"]') === null).to.be.true;
  expect(slider.parentElement!.contains(marker)).to.be.true;
  await expect(el).to.be.accessible();
});

describe('hover feedback for click-to-seek/clickable parts', () => {
  it('renders hover treatment on the timeline, highlight markers, and transcript cue rows', async function () {
    // Three synthesized hovers, each with its own bounded re-dispatch budget, can exceed the
    // 6000ms Mocha timeout web-test-runner.config.js sets for the whole suite.
    this.timeout(25000);
    const el = await fixture<LyraAvPlayer>(html`
      <lr-av-player data-lr-theme-scope
        src=${MP3_SRC}
        style="--lr-transition-fast: 0ms linear; --lr-color-brand: rgb(1, 2, 3); --lr-color-brand-quiet: rgb(4, 5, 6); --lr-color-mix-partner: rgb(255, 255, 255); --lr-color-mix-hover: 50%"
        .cues=${CUES}
        .highlights=${[{ id: 'chapter', anchor: { kind: 'time-range', start: 5 } }]}
      ></lr-av-player>
    `);
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: 60, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    await waitUntil(() => cueRows(el).length > 1);
    el.shadowRoot!.querySelector<HTMLElement>('lr-virtual-list')!
      .style.setProperty('--lr-color-brand-quiet', 'rgb(4, 5, 6)');
    const timeline = el.shadowRoot!.querySelector<HTMLElement>('[part="timeline"]')!;
    const marker = el.shadowRoot!.querySelector<HTMLElement>('[part="timeline-marker"]')!;
    const cue = cueRows(el)[1]!;

    try {
      await hoverAndAwaitPaint(
        timeline,
        'the timeline never registered :hover',
        () => getComputedStyle(timeline).borderTopColor === 'rgb(1, 2, 3)',
        'the timeline hover border never appeared',
        { point: (rect) => [rect.right - 5, rect.top + rect.height / 2] },
      );
    } finally {
      await resetMouse();
    }

    const restingMarker = getComputedStyle(marker).backgroundColor;
    try {
      await hoverAndAwaitPaint(
        marker,
        'the timeline marker never registered :hover',
        () => getComputedStyle(marker).backgroundColor !== restingMarker,
        'the timeline marker hover fill never appeared',
      );
    } finally {
      await resetMouse();
    }

    try {
      await hoverAndAwaitPaint(
        cue,
        'the transcript cue row never registered :hover',
        () => getComputedStyle(cue).backgroundColor === 'rgb(4, 5, 6)',
        'the transcript cue hover background never appeared',
      );
    } finally {
      await resetMouse();
    }
  });
});

describe('focus-visible feedback for keyboard-operable parts', () => {
  for (const direction of ['ltr', 'rtl']) for (const offset of [0, 4]) {
    it(`keeps the first transcript cue's keyboard outline inside its clipping scrollport in ${direction} with offset ${offset}`, async () => {
      const el = await fixture<LyraAvPlayer>(html`<lr-av-player data-lr-theme-scope
        dir=${direction} style="inline-size:320px;--lr-theme-focus-ring-width:5px;--lr-theme-focus-ring-offset:${offset}px"
        .cues=${CUES}
      ></lr-av-player>`);
      await waitUntil(() => cueRows(el).length > 0);
      const cue = cueRows(el)[0]!;
      await focusByKeyboard(cue);
      expect(cue.matches(':focus-visible')).to.equal(true);
      const paint = getComputedStyle(cue);
      expect(paint.outlineStyle).to.equal('solid');
      expect(paint.outlineWidth).to.equal('5px');
      expect(paint.outlineOffset).to.equal(`${-(5 + offset)}px`);
      const viewport = transcriptList(el).shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
      const clip = viewport.getBoundingClientRect();
      const bounds = cue.getBoundingClientRect();
      const outset = Number.parseFloat(paint.outlineWidth) + Number.parseFloat(paint.outlineOffset);
      expect(bounds.left - outset).to.be.at.least(clip.left + viewport.clientLeft);
      expect(bounds.right + outset).to.be.at.most(clip.left + viewport.clientLeft + viewport.clientWidth);
      expect(bounds.top - outset).to.be.at.least(clip.top + viewport.clientTop);
      expect(bounds.bottom + outset).to.be.at.most(clip.top + viewport.clientTop + viewport.clientHeight);
    });
  }

  it('honors the composite focus-ring shorthand on every AV keyboard target', async () => {
    const el = await fixture<LyraAvPlayer>(html`
      <lr-av-player
        src=${MP3_SRC}
        style="--lr-focus-ring: 5px dashed rgb(1, 2, 3)"
        .cues=${CUES}
        .highlights=${[{ id: 'chapter', anchor: { kind: 'time-range', start: 5 } }]}
      ></lr-av-player>
    `);
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: 60, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    await waitUntil(() => cueRows(el).length > 0);
    // The cue lives behind lr-virtual-list's own token-reset boundary. Setting the exposed
    // transcript part itself models `lr-av-player::part(transcript) { --lr-focus-ring: ... }`.
    const transcript = el.shadowRoot!.querySelector('lr-virtual-list') as HTMLElement;
    transcript.style.setProperty('--lr-focus-ring', '5px dashed rgb(1, 2, 3)');

    const targets = [
      el.shadowRoot!.querySelector('[part="rate-select"]'),
      el.shadowRoot!.querySelector('[part="timeline"]'),
      el.shadowRoot!.querySelector('[part="timeline-marker"]'),
      cueRows(el)[0],
    ] as HTMLElement[];
    for (const target of targets) {
      await focusByKeyboard(target);
      expect(target.matches(':focus-visible'), target.getAttribute('part') ?? target.localName).to.equal(true);
      const computed = getComputedStyle(target);
      const label = target.getAttribute('part') ?? target.localName;
      expect(computed.outlineStyle, label).to.equal('dashed');
      expect(computed.outlineWidth, label).to.equal('5px');
      expect(computed.outlineColor, label).to.equal('rgb(1, 2, 3)');
    }
  });
});

describe('timeline click-to-seek', () => {
  it('clicking the timeline seeks proportionally to the click position', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC}></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: 100, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const timeline = el.shadowRoot!.querySelector('[part="timeline"]') as HTMLElement;
    const rect = timeline.getBoundingClientRect();
    expect(rect.width, 'the timeline needs real layout for this test to be meaningful').to.be.greaterThan(0);
    timeline.dispatchEvent(new MouseEvent('click', { clientX: rect.left + rect.width / 2, bubbles: true }));
    expect(media.currentTime).to.be.closeTo(50, 1);
  });

  it('is a no-op before duration is known', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC}></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    const timeline = el.shadowRoot!.querySelector('[part="timeline"]') as HTMLElement;
    timeline.dispatchEvent(new MouseEvent('click', { clientX: 10, bubbles: true }));
    expect(media.currentTime).to.equal(0);
  });

  it('does not seek when the allocated timeline has no measurable width', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC}></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: 100, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const timeline = el.shadowRoot!.querySelector('[part="timeline"]') as HTMLElement;
    Object.defineProperty(timeline, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        x: 10,
        y: 0,
        top: 0,
        right: 10,
        bottom: 10,
        left: 10,
        width: 0,
        height: 10,
        toJSON: () => ({}),
      } satisfies DOMRect),
    });

    timeline.dispatchEvent(new MouseEvent('click', { clientX: 10, bubbles: true }));
    expect(media.currentTime).to.equal(0);
  });
});

it('removes an inactive zero-duration timeline from sequential focus and ignores shortcuts', async () => {
  const el = (await fixture(html`<lr-av-player></lr-av-player>`)) as LyraAvPlayer;
  const timeline = el.shadowRoot!.querySelector('[part="timeline"]') as HTMLElement;
  expect(timeline.getAttribute('aria-disabled')).to.equal('true');
  expect(timeline.tabIndex).to.equal(-1);
  const key = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true });
  timeline.dispatchEvent(key);
  expect(key.defaultPrevented).to.be.false;

  const media = mediaEl(el);
  Object.defineProperty(media, 'duration', { value: 30, configurable: true });
  media.dispatchEvent(new Event('loadedmetadata'));
  await el.updateComplete;
  expect(timeline.getAttribute('aria-disabled')).to.equal('false');
  expect(timeline.tabIndex).to.equal(0);
});

describe('timeline keyboard seeking', () => {
  it('ArrowRight/ArrowLeft seek by 5s, or 15s with Shift', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC}></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: 100, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const timeline = el.shadowRoot!.querySelector('[part="timeline"]') as HTMLElement;
    el.currentTime = 50;

    for (const modifier of ['altKey', 'ctrlKey', 'metaKey'] as const) {
      const shortcut = new KeyboardEvent('keydown', { key: 'ArrowLeft', [modifier]: true, bubbles: true, cancelable: true });
      timeline.dispatchEvent(shortcut);
      expect(shortcut.defaultPrevented, modifier).to.be.false;
      expect(media.currentTime).to.equal(50);
    }

    const right = new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true, bubbles: true });
    timeline.dispatchEvent(right);
    expect(media.currentTime).to.equal(55);
    expect(right.defaultPrevented, 'a handled key calls preventDefault()').to.be.true;

    const left = new KeyboardEvent('keydown', { key: 'ArrowLeft', shiftKey: true, cancelable: true, bubbles: true });
    timeline.dispatchEvent(left);
    expect(media.currentTime).to.equal(40);
  });

  it('keeps elapsed-time ArrowRight advancing and ArrowLeft rewinding under RTL', async () => {
    const el = (await fixture(html`<lr-av-player dir="rtl" src=${MP3_SRC}></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: 100, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const timeline = el.shadowRoot!.querySelector('[part="timeline"]') as HTMLElement;
    expect(getComputedStyle(timeline).direction).to.equal('ltr');
    el.currentTime = 50;

    timeline.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true, bubbles: true }));
    expect(media.currentTime).to.equal(55);
    timeline.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', cancelable: true, bubbles: true }));
    expect(media.currentTime).to.equal(50);
  });

  it('Home/End jump to the start/duration', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC}></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: 100, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const timeline = el.shadowRoot!.querySelector('[part="timeline"]') as HTMLElement;

    timeline.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', cancelable: true, bubbles: true }));
    expect(media.currentTime).to.equal(100);
    timeline.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', cancelable: true, bubbles: true }));
    expect(media.currentTime).to.equal(0);
  });

  it('Space toggles playback', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC}></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    const timeline = el.shadowRoot!.querySelector('[part="timeline"]') as HTMLElement;
    let played = false;
    Object.defineProperty(media, 'play', { value: () => { played = true; return Promise.resolve(); }, configurable: true });
    Object.defineProperty(media, 'duration', { value: 100, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;

    timeline.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', cancelable: true, bubbles: true }));
    expect(played).to.be.true;
  });

  it('an unhandled key is a no-op', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC}></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: 100, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const timeline = el.shadowRoot!.querySelector('[part="timeline"]') as HTMLElement;
    el.currentTime = 50;
    const event = new KeyboardEvent('keydown', { key: 'a', cancelable: true, bubbles: true });
    timeline.dispatchEvent(event);
    expect(media.currentTime).to.equal(50);
    expect(event.defaultPrevented).to.be.false;
  });
});

describe('time-range anchors', () => {
  it('applyAnchor seeks to the anchor start once metadata is loaded', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .cues=${CUES}></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    expect(await el.scrollToAnchor({ kind: 'time-range', start: 25 })).to.be.true;
    expect(media.currentTime).to.equal(25);
    const anchorTiming = el as unknown as {
      anchorRetryIntervalMs: number;
      anchorTimeoutMs: number;
    };
    anchorTiming.anchorRetryIntervalMs = 0;
    anchorTiming.anchorTimeoutMs = 0;
    expect(await el.scrollToAnchor({ kind: 'page', page: 1 })).to.be.false;
  });
});

describe('numeric safety (finite clamping)', () => {
  it('clamps playbackRate to a finite, HTMLMediaElement-supported range instead of an unsanitized assignment (regression)', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC}></lr-av-player>`)) as LyraAvPlayer;
    el.playbackRate = NaN;
    expect(el.playbackRate).to.equal(1);
    el.playbackRate = -5;
    expect(el.playbackRate).to.equal(0.0625);
    el.playbackRate = 999;
    expect(el.playbackRate).to.equal(16);
    // A value already within range passes through unchanged.
    el.playbackRate = 1.5;
    expect(el.playbackRate).to.equal(1.5);
  });

  it('clamps currentTime to a non-negative value, preserving an oversized pending seek until a real duration is known (regression)', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC}></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    // Before metadata loads, `duration` is still 0 (not yet real) -- clamping the upper bound to it
    // would wrongly zero out a legitimate pending seek, so only the lower bound applies here.
    el.currentTime = -5;
    expect(media.currentTime).to.equal(0);
    el.currentTime = NaN;
    expect(media.currentTime).to.equal(0);
    el.currentTime = 500;
    expect(media.currentTime).to.equal(500);

    // Once a real, positive duration is known, an oversized value clamps to it.
    Object.defineProperty(media, 'duration', { value: 100, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    el.currentTime = 99999;
    expect(media.currentTime).to.equal(100);
    el.currentTime = -20;
    expect(media.currentTime).to.equal(0);
  });

  it('normalizes a non-finite native duration before it reaches state, events, ARIA, or time labels', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC}></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: Number.POSITIVE_INFINITY, configurable: true });
    const loadEvent = oneEvent(el, 'lr-load');
    media.dispatchEvent(new Event('loadedmetadata'));
    const loaded = await loadEvent;
    await el.updateComplete;
    const timeline = el.shadowRoot!.querySelector('[part="timeline"]') as HTMLElement;

    expect(loaded.detail.duration).to.equal(0);
    expect(timeline.getAttribute('aria-valuemax')).to.equal('0');
    expect(timeline.getAttribute('aria-valuetext')).to.not.match(/Infinity|NaN|∞/);
  });

  it('withdraws the native controls before they read a non-finite native position, until the source changes', async () => {
    const errors: string[] = [];
    const onError = (event: ErrorEvent): void => { errors.push(String(event.message)); };
    window.addEventListener('error', onError);
    try {
      const el = (await fixture(html`<lr-av-player src=${MP3_SRC} mime-type="audio/mpeg" .cues=${[{ cueId: 'a', start: 0.6, text: 'A' }]}></lr-av-player>`)) as LyraAvPlayer;
      const media = mediaEl(el);
      expect(media.controls).to.equal(true);
      // A source the engine cannot decode can report an infinite position on its first notifications.
      Object.defineProperty(media, 'currentTime', { get: () => Number.POSITIVE_INFINITY, set: () => { /* the broken position ignores writes */ }, configurable: true });
      media.dispatchEvent(new Event('progress'));
      expect(media.controls, 'withdrawn synchronously, before native layout').to.equal(false);
      media.dispatchEvent(new Event('durationchange'));
      media.dispatchEvent(new Event('timeupdate'));
      await el.updateComplete;
      expect(media.hasAttribute('controls')).to.equal(false);
      const timeline = el.shadowRoot!.querySelector('[part="timeline"]') as HTMLElement;
      expect(timeline.getAttribute('aria-valuetext')).to.not.match(/Infinity|NaN|∞/);
      expect(el.currentTime).to.equal(0);
      el.src = MP4_SRC; el.mimeType = 'audio/mp4';
      await el.updateComplete;
      const next = mediaEl(el);
      expect(next === media).to.equal(false);
      expect(next.controls).to.equal(true);
      expect(errors).to.deep.equal([]);
    } finally {
      window.removeEventListener('error', onError);
    }
  });

  it('keeps the native controls while the native position stays finite', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} mime-type="audio/mpeg"></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: 125.75, configurable: true });
    Object.defineProperty(media, 'currentTime', { value: 61.9, writable: true, configurable: true });
    for (const type of ['loadstart', 'progress', 'durationchange', 'loadedmetadata', 'timeupdate']) media.dispatchEvent(new Event(type));
    await el.updateComplete;
    expect(media.controls).to.equal(true);
    expect(media.hasAttribute('controls')).to.equal(true);
  });

  it('formats fractional positions, durations, cue starts and highlight ranges as whole seconds', async () => {
    const errors: string[] = [];
    const onError = (event: ErrorEvent): void => { errors.push(String(event.message)); };
    window.addEventListener('error', onError);
    try {
      const el = (await fixture(html`<lr-av-player
        src=${MP3_SRC}
        mime-type="audio/mpeg"
        .cues=${[{ cueId: 'a', start: 0.6, end: 1.4, text: 'A' }, { cueId: 'b', start: 61.4, text: 'B' }]}
        .highlights=${[
          { id: 'r', anchor: { kind: 'time-range', start: 0.6, end: 61.4 }, label: 'Range' },
          { id: 'p', anchor: { kind: 'time-range', start: 1.5 }, label: 'Point' },
        ]}
      ></lr-av-player>`)) as LyraAvPlayer;
      const media = mediaEl(el);
      Object.defineProperty(media, 'duration', { value: 125.75, configurable: true });
      Object.defineProperty(media, 'currentTime', { value: 61.9, writable: true, configurable: true });
      media.dispatchEvent(new Event('loadedmetadata'));
      media.dispatchEvent(new Event('timeupdate'));
      await el.updateComplete;
      const timeline = el.shadowRoot!.querySelector('[part="timeline"]') as HTMLElement;
      expect(timeline.getAttribute('aria-valuetext')).to.equal('1:01 of 2:05');
      await waitUntil(() => cueRows(el).length === 2, 'both cue rows render');
      const cueTimes = cueRows(el).map((row) => row.querySelector('[part="cue-time"]')?.textContent);
      expect(cueTimes).to.deep.equal(['0:00', '1:01']);
      const markers = [...el.shadowRoot!.querySelectorAll('[part~="timeline-marker"]')].map((node) => node.getAttribute('aria-label'));
      expect(markers[0]).to.contain('0:00 to 1:01');
      expect(markers[1]).to.contain('at 0:01');
      expect(errors).to.deep.equal([]);
    } finally {
      window.removeEventListener('error', onError);
    }
  });

  it('clamps a pending seek to the finite duration when metadata becomes available', async () => {
    const el = document.createElement('lr-av-player') as LyraAvPlayer;
    el.src = MP3_SRC;
    el.currentTime = 500;
    try {
      document.body.append(el);
      await el.updateComplete;
      const media = mediaEl(el);
      Object.defineProperty(media, 'duration', { value: 100, configurable: true });
      media.dispatchEvent(new Event('loadedmetadata'));
      expect(media.currentTime).to.equal(100);
    } finally {
      el.remove();
    }
  });

  it('drops non-finite/out-of-range/duplicate public rate options', async () => {
    const el = (await fixture(html`
      <lr-av-player
        src=${MP3_SRC}
        .rates=${[Number.NaN, Number.POSITIVE_INFINITY, -1, 0, 1, 2, 2]}
      ></lr-av-player>
    `)) as LyraAvPlayer;
    const values = [...el.shadowRoot!.querySelectorAll('[part="rate-select"] option')].map(
      (option) => (option as HTMLOptionElement).value,
    );
    expect(values).to.deep.equal(['1', '2']);
  });

  it('normalizes non-finite cue times and waveform peaks before visible/canvas math', async () => {
    const cues: LyraAvCue[] = [{
      cueId: 'bad-time',
      start: Number.POSITIVE_INFINITY,
      end: Number.NaN,
      text: 'Still renderable',
    }];
    const el = (await fixture(html`
      <lr-av-player
        src=${MP3_SRC}
        .cues=${cues}
        .peaks=${[Number.NaN, Number.POSITIVE_INFINITY, -1, 2]}
      ></lr-av-player>
    `)) as LyraAvPlayer;
    enableWaveformPainting(el);
    const list = el.shadowRoot!.querySelector('lr-virtual-list') as HTMLElement & {
      updateComplete: Promise<boolean>;
    };
    await list.updateComplete;
    const cueTime = cueRows(el)[0]!.querySelector('[part~="cue-time"]')!.textContent!;
    expect(cueTime).to.not.match(/Infinity|NaN|∞/);

    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    const context = canvas.getContext('2d')!;
    const originalFillRect = context.fillRect.bind(context);
    const calls: number[][] = [];
    context.fillRect = (...args: [number, number, number, number]) => {
      calls.push(args);
    };
    try {
      window.dispatchEvent(new Event('resize'));
      expect(calls.length).to.equal(4);
      expect(calls.every((args) => args.every(Number.isFinite))).to.be.true;
    } finally {
      context.fillRect = originalFillRect;
    }
  });
});

it('contains unbroken transcript text inside a 320px allocation', async () => {
  const wrapper = (await fixture(html`
    <div style="inline-size: 320px">
      <lr-av-player
        src=${MP3_SRC}
        .cues=${[{ cueId: 'long', start: 0, text: 'Transcript'.repeat(250) }]}
      ></lr-av-player>
    </div>
  `)) as HTMLElement;
  const el = wrapper.querySelector('lr-av-player') as LyraAvPlayer;
  const list = el.shadowRoot!.querySelector('lr-virtual-list') as HTMLElement & {
    updateComplete: Promise<boolean>;
  };
  await list.updateComplete;
  expect(wrapper.scrollWidth).to.be.at.most(wrapper.clientWidth);
});

for (const dir of ['ltr', 'rtl'] as const) {
  it(`contains AV chrome and actions in a 320px ${dir} allocation`, async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div dir=${dir} style="inline-size:320px; max-inline-size:320px; overflow:auto">
        <lr-av-player
          style="max-inline-size:100%"
          src=${MP3_SRC}
          .strings=${{ avPlayerRateOption: `Extremely long localized playback rate {rate}` }}
          .highlights=${[
            { id: 'first', anchor: { kind: 'time-range', start: 5 } },
            { id: 'second', anchor: { kind: 'time-range', start: 20 } },
          ]}
        ></lr-av-player>
      </div>
    `);
    const el = wrapper.querySelector('lr-av-player') as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: 60, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    expect(wrapper.scrollWidth).to.be.at.most(wrapper.clientWidth);
    const bounds = wrapper.getBoundingClientRect();
    for (const control of el.shadowRoot!.querySelectorAll<HTMLElement>('select, [part="timeline"], [part="timeline-marker"]')) {
      const rect = control.getBoundingClientRect();
      expect(rect.left).to.be.at.least(bounds.left - 0.5);
      expect(rect.right).to.be.at.most(bounds.right + 0.5);
    }
  });
}

describe('seeking before the media element mounts', () => {
  it('queues a currentTime set before mount as a pending seek and applies it once metadata loads', async () => {
    const el = document.createElement('lr-av-player') as LyraAvPlayer;
    el.src = MP3_SRC;
    // Not yet connected: Lit creates `renderRoot` lazily on first connect/update, so the
    // `@query('audio, video')`-backed `mediaEl` genuinely resolves to nothing here, exercising the
    // pendingSeek branch instead of writing straight through to a native element.
    el.currentTime = 42;
    try {
      document.body.append(el);
      await el.updateComplete;
      const media = mediaEl(el);
      expect(media.currentTime, 'not yet applied to the native element').to.equal(0);

      Object.defineProperty(media, 'duration', { value: 100, configurable: true });
      media.dispatchEvent(new Event('loadedmetadata'));
      expect(media.currentTime, 'the pending seek is flushed once metadata loads').to.equal(42);
    } finally {
      el.remove();
    }
  });

  it('drops a pending seek when the source changes before metadata loads', async () => {
    const el = document.createElement('lr-av-player') as LyraAvPlayer;
    el.src = MP3_SRC;
    el.currentTime = 42;
    try {
      document.body.append(el);
      await el.updateComplete;
      el.src = MP4_SRC;
      await el.updateComplete;
      const media = mediaEl(el);
      Object.defineProperty(media, 'duration', { value: 100, configurable: true });
      media.dispatchEvent(new Event('loadedmetadata'));
      expect(media.currentTime).to.equal(0);
    } finally {
      el.remove();
    }
  });
});

describe('waveform', () => {
  it('renders a plain seek rail when peaks is empty, and a canvas when peaks is set', async () => {
    const withoutPeaks = (await fixture(html`<lr-av-player src=${MP3_SRC}></lr-av-player>`)) as LyraAvPlayer;
    expect((withoutPeaks.shadowRoot!.querySelector('canvas')) == null).to.equal(true);
    const withPeaks = (await fixture(html`<lr-av-player src=${MP3_SRC} .peaks=${[0.1, 0.5, 0.9, 0.3]}></lr-av-player>`)) as LyraAvPlayer;
    expect((withPeaks.shadowRoot!.querySelector('canvas')) != null).to.equal(true);
  });

  it('draws eagerly when the owner window has no IntersectionObserver', async () => {
    const original = Object.getOwnPropertyDescriptor(window, 'IntersectionObserver');
    Object.defineProperty(window, 'IntersectionObserver', {
      configurable: true,
      value: undefined,
    });
    let el: LyraAvPlayer | undefined;
    try {
      el = (await fixture(html`<lr-av-player></lr-av-player>`)) as LyraAvPlayer;
      const internals = el as unknown as { waveformVisible: boolean };
      internals.waveformVisible = false;
      el.peaks = [0.25, 0.75];
      await el.updateComplete;

      const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
      expect(internals.waveformVisible).to.be.true;
      expect(canvas.width).to.be.greaterThan(0);
    } finally {
      el?.remove();
      if (original) Object.defineProperty(window, 'IntersectionObserver', original);
      else delete (window as unknown as { IntersectionObserver?: typeof IntersectionObserver })
        .IntersectionObserver;
    }
  });

  it('ignores a resize-observer delivery after the waveform host disconnects', async () => {
    const original = Object.getOwnPropertyDescriptor(window, 'ResizeObserver');
    const observations: Array<{
      callback: ResizeObserverCallback;
      target?: Element;
    }> = [];
    class TestResizeObserver {
      private readonly observation: { callback: ResizeObserverCallback; target?: Element };
      constructor(callback: ResizeObserverCallback) {
        this.observation = { callback };
        observations.push(this.observation);
      }
      observe(target: Element): void {
        this.observation.target = target;
      }
      unobserve(): void {}
      disconnect(): void {}
    }
    Object.defineProperty(window, 'ResizeObserver', {
      configurable: true,
      value: TestResizeObserver,
    });
    let el: LyraAvPlayer | undefined;
    try {
      el = (await fixture(html`<lr-av-player .peaks=${[0.25, 0.75]}></lr-av-player>`)) as LyraAvPlayer;
      const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
      const observation = observations.find((candidate) => candidate.target === canvas);
      expect(observation === undefined).to.be.false;

      el.remove();
      let redraws = 0;
      (el as unknown as { drawWaveform: () => void }).drawWaveform = () => {
        redraws += 1;
      };
      observation!.callback(
        [resizeEntry(canvas)],
        {} as ResizeObserver,
      );
      expect(redraws).to.equal(0);
    } finally {
      el?.remove();
      if (original) Object.defineProperty(window, 'ResizeObserver', original);
      else delete (window as unknown as { ResizeObserver?: typeof ResizeObserver }).ResizeObserver;
    }
  });

  it('still redraws on window resize after a disconnect/reconnect (regression)', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .peaks=${[0.2, 0.8]}></lr-av-player>`)) as LyraAvPlayer;
    const parent = el.parentElement!;

    // A reparent runs disconnectedCallback (which removes the window resize
    // listener) then connectedCallback, with no new firstUpdated pass.
    el.remove();
    parent.append(el);
    await el.updateComplete;

    // The resize handler dispatches through `this.drawWaveform()` at call
    // time, so an own-property spy shadows the prototype method and records
    // whether the window listener is still attached.
    let redraws = 0;
    (el as unknown as { drawWaveform: () => void }).drawWaveform = () => {
      redraws += 1;
    };
    window.dispatchEvent(new Event('resize'));
    expect(redraws, 'the resize listener should be re-attached on reconnect').to.equal(1);
  });

  it('resizes the waveform backing store when sibling allocation changes without a window resize', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="display:flex; inline-size:640px">
        <div id="sibling" style="flex:0 0 0"></div>
        <lr-av-player style="flex:1 1 auto; min-inline-size:0" .peaks=${[0.2, 0.8]}></lr-av-player>
      </div>
    `);
    const el = wrapper.querySelector('lr-av-player') as LyraAvPlayer;
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    enableWaveformPainting(el);
    await waitUntil(() => canvas.width > 100);
    const initialWidth = canvas.width;

    (wrapper.querySelector('#sibling') as HTMLElement).style.flexBasis = '480px';
    await waitUntil(() => canvas.width < initialWidth / 2);
    expect(canvas.width).to.be.greaterThan(0);
  });

  it('caps huge CSS-size and DPR signals before allocating the waveform backing store', async () => {
    const el = (await fixture(html`<lr-av-player .peaks=${[0.25, 0.75]}></lr-av-player>`)) as LyraAvPlayer;
    enableWaveformPainting(el);
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    const originalDpr = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio');
    Object.defineProperty(window, 'devicePixelRatio', { value: 1000, configurable: true });
    Object.defineProperty(canvas, 'clientWidth', { value: 10_000, configurable: true });
    Object.defineProperty(canvas, 'clientHeight', { value: 10_000, configurable: true });
    try {
      window.dispatchEvent(new Event('resize'));
      expect(canvas.width).to.be.at.most(4096);
      expect(canvas.height).to.be.at.most(4096);
      expect(canvas.width * canvas.height).to.be.at.most(8_388_608);
    } finally {
      if (originalDpr) Object.defineProperty(window, 'devicePixelRatio', originalDpr);
      else delete (window as unknown as { devicePixelRatio?: number }).devicePixelRatio;
    }
  });

  it('moves resize, DPR, and computed-style work to the adopted owner window', async () => {
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    const frameDocument = iframe.contentDocument!;
    const frameWindow = iframe.contentWindow!;
    const originalDpr = Object.getOwnPropertyDescriptor(frameWindow, 'devicePixelRatio');
    const originalGetComputedStyle = frameWindow.getComputedStyle.bind(frameWindow);
    const originalGetComputedStyleDescriptor = Object.getOwnPropertyDescriptor(
      frameWindow,
      'getComputedStyle',
    );
    let ownerStyleReads = 0;
    Object.defineProperty(frameWindow, 'devicePixelRatio', { value: 2, configurable: true });
    Object.defineProperty(frameWindow, 'getComputedStyle', {
      configurable: true,
      value: (element: Element, pseudo?: string | null) => {
        ownerStyleReads += 1;
        return originalGetComputedStyle(element, pseudo);
      },
    });

    const el = document.createElement('lr-av-player') as LyraAvPlayer;
    el.src = MP3_SRC;
    el.peaks = [0.25, 0.75];
    try {
      document.body.append(el);
      await el.updateComplete;
      frameDocument.body.append(frameDocument.adoptNode(el));
      await el.updateComplete;
      enableWaveformPainting(el);

      const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
      Object.defineProperty(canvas, 'clientWidth', { value: 12, configurable: true });
      Object.defineProperty(canvas, 'clientHeight', { value: 6, configurable: true });
      canvas.width = 1;
      ownerStyleReads = 0;

      frameWindow.dispatchEvent(new frameWindow.Event('resize'));
      expect(canvas.width).to.equal(24);
      expect(canvas.height).to.equal(12);
      expect(ownerStyleReads).to.be.greaterThan(0);

      canvas.width = 5;
      window.dispatchEvent(new Event('resize'));
      expect(canvas.width, 'the original window listener should have been removed').to.equal(5);
    } finally {
      el.remove();
      if (originalDpr) Object.defineProperty(frameWindow, 'devicePixelRatio', originalDpr);
      else delete (frameWindow as unknown as { devicePixelRatio?: number }).devicePixelRatio;
      if (originalGetComputedStyleDescriptor) {
        Object.defineProperty(frameWindow, 'getComputedStyle', originalGetComputedStyleDescriptor);
      } else {
        delete (frameWindow as unknown as { getComputedStyle?: typeof getComputedStyle })
          .getComputedStyle;
      }
      iframe.remove();
    }
  });

  it('falls back to devicePixelRatio 1 and 1px dimensions when those signals are unavailable', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .peaks=${[0.2, 0.6]}></lr-av-player>`)) as LyraAvPlayer;
    enableWaveformPainting(el);
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    const originalDpr = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio');
    Object.defineProperty(window, 'devicePixelRatio', { value: 0, configurable: true });
    Object.defineProperty(canvas, 'clientWidth', { value: 0, configurable: true });
    Object.defineProperty(canvas, 'clientHeight', { value: 0, configurable: true });
    try {
      window.dispatchEvent(new Event('resize'));
      expect(canvas.width).to.equal(1);
      expect(canvas.height).to.equal(1);
    } finally {
      if (originalDpr) Object.defineProperty(window, 'devicePixelRatio', originalDpr);
      else delete (window as unknown as { devicePixelRatio?: number }).devicePixelRatio;
    }
  });

  it('is a no-op when the canvas cannot provide a 2d context', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .peaks=${[0.2, 0.6]}></lr-av-player>`)) as LyraAvPlayer;
    enableWaveformPainting(el);
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    Object.defineProperty(canvas, 'getContext', { value: () => null, configurable: true });
    expect(() => window.dispatchEvent(new Event('resize'))).to.not.throw();
  });

  it('decimates waveform painting to physical canvas columns without changing peaks', async () => {
    const source = Array.from({ length: 41 }, () => 0);
    source[9] = 1;
    source[40] = 0.3;
    const peaks = Object.freeze([...source]) as unknown as number[];
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .peaks=${peaks}></lr-av-player>`)) as LyraAvPlayer;
    enableWaveformPainting(el);
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    const context = canvas.getContext('2d')!;
    const originalFillRect = context.fillRect.bind(context);
    const originalDpr = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio');
    const calls: Array<[number, number, number, number]> = [];

    Object.defineProperty(window, 'devicePixelRatio', { value: 2, configurable: true });
    Object.defineProperty(canvas, 'clientWidth', { value: 4, configurable: true });
    Object.defineProperty(canvas, 'clientHeight', { value: 10, configurable: true });
    context.fillRect = (...args: [number, number, number, number]) => {
      calls.push(args);
    };
    try {
      window.dispatchEvent(new Event('resize'));

      expect(canvas.width).to.equal(8);
      expect(calls.length).to.equal(8);
      expect(el.peaks).not.to.equal(peaks);
      expect(el.peaks).to.deep.equal(source);
      expect(Object.isFrozen(el.peaks)).to.be.true;
      expect(calls.some(([, , , barHeight]) => barHeight === 10)).to.equal(true);
      expect(calls[calls.length - 1]![3]).to.equal(3);
      expect(calls.every((args) => args.every(Number.isFinite))).to.equal(true);
    } finally {
      context.fillRect = originalFillRect;
      if (originalDpr) Object.defineProperty(window, 'devicePixelRatio', originalDpr);
      else delete (window as unknown as { devicePixelRatio?: number }).devicePixelRatio;
    }
  });

  it('paints a single physical waveform column from only the final peak sample when the canvas is too narrow to decimate (barCount=1)', async () => {
    const peaks = [0.9, 0.9, 0.9, 0.1];
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .peaks=${peaks}></lr-av-player>`)) as LyraAvPlayer;
    enableWaveformPainting(el);
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    const context = canvas.getContext('2d')!;
    const originalFillRect = context.fillRect.bind(context);
    const originalDpr = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio');
    const calls: Array<[number, number, number, number]> = [];

    Object.defineProperty(window, 'devicePixelRatio', { value: 1, configurable: true });
    Object.defineProperty(canvas, 'clientWidth', { value: 1, configurable: true });
    Object.defineProperty(canvas, 'clientHeight', { value: 10, configurable: true });
    context.fillRect = (...args: [number, number, number, number]) => {
      calls.push(args);
    };
    try {
      window.dispatchEvent(new Event('resize'));

      expect(canvas.width).to.equal(1);
      expect(calls.length).to.equal(1);
      // Only the FINAL peak (0.1) determines the single bar's height, never the max across every
      // sample -- which would wrongly paint the tall 0.9 spikes into a canvas too narrow to show them.
      expect(calls[0]![3]).to.equal(1);
    } finally {
      context.fillRect = originalFillRect;
      if (originalDpr) Object.defineProperty(window, 'devicePixelRatio', originalDpr);
      else delete (window as unknown as { devicePixelRatio?: number }).devicePixelRatio;
    }
  });

  it('uses finite waveform geometry when canvas measurements or devicePixelRatio are non-finite', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .peaks=${[0.2, 0.6, 0.8]}></lr-av-player>`)) as LyraAvPlayer;
    enableWaveformPainting(el);
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    const context = canvas.getContext('2d')!;
    const originalFillRect = context.fillRect.bind(context);
    const originalDpr = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio');
    const calls: Array<[number, number, number, number]> = [];

    Object.defineProperty(window, 'devicePixelRatio', { value: Number.POSITIVE_INFINITY, configurable: true });
    Object.defineProperty(canvas, 'clientWidth', { value: Number.POSITIVE_INFINITY, configurable: true });
    Object.defineProperty(canvas, 'clientHeight', { value: Number.NaN, configurable: true });
    context.fillRect = (...args: [number, number, number, number]) => {
      calls.push(args);
    };
    try {
      expect(() => window.dispatchEvent(new Event('resize'))).to.not.throw();
      expect(canvas.width).to.equal(1);
      expect(canvas.height).to.equal(1);
      expect(calls.length).to.equal(1);
      expect(calls.every((args) => args.every(Number.isFinite))).to.equal(true);
    } finally {
      context.fillRect = originalFillRect;
      if (originalDpr) Object.defineProperty(window, 'devicePixelRatio', originalDpr);
      else delete (window as unknown as { devicePixelRatio?: number }).devicePixelRatio;
    }
  });

  it('keeps a stable canvas ref callback identity, so an unrelated re-render does not redraw the waveform (regression)', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .peaks=${[0.2, 0.8]}></lr-av-player>`)) as LyraAvPlayer;
    enableWaveformPainting(el);
    let redraws = 0;
    (el as unknown as { drawWaveform: () => void }).drawWaveform = () => {
      redraws += 1;
    };
    // A re-render triggered by something other than `peaks` (playbackRate here) must not re-fire
    // the canvas ref callback -- a fresh arrow-function literal per render() call would make Lit
    // treat the persisting canvas element as an unmount+remount, redundantly redrawing every peak
    // bar on every unrelated update (e.g. each `timeupdate` tick while playing).
    el.playbackRate = 1.5;
    await el.updateComplete;
    expect(redraws, 'an unrelated re-render should not redraw the waveform').to.equal(0);
  });

  it('uses the --lr-color-brand custom property for the waveform fill when the host defines it', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .peaks=${[1, 1]}></lr-av-player>`)) as LyraAvPlayer;
    el.setAttribute('data-lr-theme-scope', '');
    el.style.setProperty('--lr-color-brand', 'rgb(0, 200, 0)');
    enableWaveformPainting(el);
    window.dispatchEvent(new Event('resize'));
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    const ctx = canvas.getContext('2d')!;
    const probe = document.createElement('canvas').getContext('2d')!;
    probe.fillStyle = 'rgb(0, 200, 0)';
    expect(ctx.fillStyle).to.equal(probe.fillStyle);
  });

  it('hands the canvas a concrete color resolved from a themed token', async () => {
    const el = (await fixture(html`
      <lr-av-player src=${MP3_SRC} .peaks=${[1, 1]}></lr-av-player>
    `)) as LyraAvPlayer;
    enableWaveformPainting(el);
    const ctx = (el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement).getContext('2d')!;
    const accessor = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, 'fillStyle')!;
    const assigned: unknown[] = [];
    Object.defineProperty(ctx, 'fillStyle', {
      configurable: true,
      get() { return accessor.get!.call(this); },
      set(value: unknown) { assigned.push(value); accessor.set!.call(this, value); },
    });
    el.style.setProperty('--lr-color-brand', 'color-mix(in srgb, rgb(0, 200, 0) 50%, rgb(0, 0, 200))');
    window.dispatchEvent(new Event('resize'));
    expect(assigned.at(-1)).to.be.a('string').and.not.include('color-mix');
  });

  it('resolves an invalid waveform token to a valid color instead of reusing the prior fill', async () => {
    const el = (await fixture(html`
      <lr-av-player src=${MP3_SRC} .peaks=${[1, 1]}></lr-av-player>
    `)) as LyraAvPlayer;
    enableWaveformPainting(el);
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    const ctx = canvas.getContext('2d')!;
    el.setAttribute('data-lr-theme-scope', '');
    el.style.setProperty('--lr-color-brand', 'rgb(0, 200, 0)');
    window.dispatchEvent(new Event('resize'));
    const prior = ctx.fillStyle;

    el.style.setProperty('--lr-color-brand', 'definitely-not-a-color');
    window.dispatchEvent(new Event('resize'));
    expect(ctx.fillStyle).to.not.equal(prior);
    const probe = document.createElement('canvas').getContext('2d')!;
    const before = probe.fillStyle;
    probe.fillStyle = ctx.fillStyle;
    expect(probe.fillStyle).to.equal(ctx.fillStyle);
    expect(probe.fillStyle).to.not.equal(before);
  });
});

describe('tracks', () => {
  it('renders a <track> for each safe source and silently drops unsafe ones', async () => {
    const el = (await fixture(html`
      <lr-av-player
        src=${MP3_SRC}
        .tracks=${[
          { src: 'https://example.test/en.vtt', kind: 'subtitles', srclang: 'en', label: 'English', default: true },
          { src: 'javascript:alert(1)', kind: 'captions', srclang: 'fr', label: 'French' },
        ]}
      ></lr-av-player>
    `)) as LyraAvPlayer;
    const media = mediaEl(el);
    const trackEls = [...media.querySelectorAll('track')];
    expect(trackEls.length).to.equal(1);
    expect(trackEls[0]!.src).to.equal('https://example.test/en.vtt');
    expect(trackEls[0]!.label).to.equal('English');
    expect(trackEls[0]!.default).to.be.true;
  });
});

describe('accessibility', () => {
  it('is accessible with cues and peaks set', async () => {
    const el = await fixture(html`<lr-av-player src=${MP3_SRC} name="Episode 1" .cues=${CUES} .peaks=${[0.2, 0.6, 0.4]}></lr-av-player>`);
    await expect(el).to.be.accessible();
  });

  it('uses distinct aggregate and native-media names', async () => {
    const named = (await fixture(html`<lr-av-player src=${MP3_SRC} name="Episode 1"></lr-av-player>`)) as LyraAvPlayer;
    expect(named.shadowRoot!.querySelector('[part="base"]')!.getAttribute('aria-label')).to.equal('Episode 1');
    expect(mediaEl(named).getAttribute('aria-label')).to.equal('Audio/video player');

    // With no name/aria-label, the localized default still applies to the media element.
    const unnamed = (await fixture(html`<lr-av-player></lr-av-player>`)) as LyraAvPlayer;
    const label = mediaEl(unnamed).getAttribute('aria-label');
    expect(label).to.be.a('string').and.to.not.equal('');
  });

  it('keeps an authored host name on the host and avoids a duplicate named shadow region', async () => {
    const el = (await fixture(html`
      <lr-av-player src=${MP3_SRC} aria-label="Episode controls"></lr-av-player>
    `)) as LyraAvPlayer;
    const base = el.shadowRoot!.querySelector('[part="base"]')!;
    expect(el.getAttribute('aria-label')).to.equal('Episode controls');
    expect(
      (el as unknown as { semanticInternals: ElementInternals }).semanticInternals.role,
      'the authored host name belongs to a real aggregate region',
    ).to.equal('region');
    expect(base.hasAttribute('role')).to.be.false;
    expect(base.hasAttribute('aria-label')).to.be.false;
    expect(mediaEl(el).getAttribute('aria-label')).to.equal('Audio/video player');
  });

  it('keeps an explicitly empty host aria-label but names the native media control', async () => {
    const el = (await fixture(html`
      <lr-av-player src=${MP3_SRC} aria-label=""></lr-av-player>
    `)) as LyraAvPlayer;
    expect(el.getAttribute('aria-label')).to.equal('');
    expect(mediaEl(el).getAttribute('aria-label')).to.equal('Audio/video player');
  });
});

describe('source identity', () => {
  it('replaces the media generation and clears stale state when src changes', async () => {
    const el = (await fixture(html`
      <lr-av-player src=${MP3_SRC} .cues=${CUES}></lr-av-player>
    `)) as LyraAvPlayer;
    const oldMedia = mediaEl(el);
    Object.defineProperty(oldMedia, 'duration', { value: 100, configurable: true });
    Object.defineProperty(oldMedia, 'currentTime', { value: 12, writable: true, configurable: true });
    oldMedia.dispatchEvent(new Event('loadedmetadata'));
    oldMedia.dispatchEvent(new Event('timeupdate'));
    oldMedia.dispatchEvent(new Event('error'));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="error"]')).to.exist;

    el.src = MP4_SRC;
    await el.updateComplete;
    const replacement = mediaEl(el);
    expect((replacement) !== (oldMedia)).to.equal(true);
    expect(el.shadowRoot!.querySelectorAll('[part="error"]').length).to.equal(0);
    const timeline = el.shadowRoot!.querySelector('[part="timeline"]')!;
    expect(timeline.getAttribute('aria-valuemax')).to.equal('0');
    expect(timeline.getAttribute('aria-valuenow')).to.equal('0');
    expect(cueRows(el).some((row) => row.getAttribute('aria-current') === 'true')).to.be.false;

    Object.defineProperty(oldMedia, 'duration', { value: 999, configurable: true });
    oldMedia.dispatchEvent(new Event('loadedmetadata'));
    oldMedia.dispatchEvent(new Event('error'));
    await el.updateComplete;
    expect(timeline.getAttribute('aria-valuemax')).to.equal('0');
    expect(el.shadowRoot!.querySelectorAll('[part="error"]').length).to.equal(0);
  });

  it('clears an earlier native error after the current source loads successfully', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC}></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    media.dispatchEvent(new Event('error'));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="error"]')).to.exist;
    Object.defineProperty(media, 'duration', { value: 60, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="error"]').length).to.equal(0);
  });

  it('preserves valid native playback preferences across a source generation', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC}></lr-av-player>`)) as LyraAvPlayer;
    const oldMedia = mediaEl(el);
    oldMedia.volume = 0.4;
    oldMedia.muted = true;
    oldMedia.playbackRate = 1.5;
    oldMedia.dispatchEvent(new Event('volumechange'));
    oldMedia.dispatchEvent(new Event('ratechange'));

    el.src = MP4_SRC;
    await el.updateComplete;
    const replacement = mediaEl(el);

    expect(replacement.volume).to.equal(0.4);
    expect(replacement.muted).to.be.true;
    expect(replacement.playbackRate).to.equal(1.5);
  });

  it('pauses and rejects native events while disconnected, then listens once after reconnect', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC}></lr-av-player>`)) as LyraAvPlayer;
    const parent = el.parentElement!;
    const media = mediaEl(el);
    let pauses = 0;
    Object.defineProperty(media, 'pause', {
      configurable: true,
      value: () => { pauses += 1; },
    });
    let timeUpdates = 0;
    el.addEventListener('timeupdate', () => { timeUpdates += 1; });

    el.remove();
    await aTimeout(0);
    media.dispatchEvent(new Event('timeupdate'));
    parent.append(el);
    await el.updateComplete;
    media.dispatchEvent(new Event('timeupdate'));

    expect(pauses).to.equal(1);
    expect(timeUpdates).to.equal(1);
  });
});

describe('i18n', () => {
  for (const locale of ['tr', 'ar-EG']) {
    it(`uses the declared ${locale} fallback for native media failures`, async () => {
      const el = (await fixture(html`<lr-av-player lang=${locale}></lr-av-player>`)) as LyraAvPlayer;
      const error = oneEvent(el, 'lr-render-error');
      mediaEl(el).dispatchEvent(new Event('error'));
      await error;
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal('The media failed to load.');
      expect(assertiveAnnouncements()).to.deep.equal(['The media failed to load.']);
    });
  }

  it('routes every localized string through a .strings override, reaching the rendered DOM', async () => {
    const el = (await fixture(html`
      <lr-av-player
        src=${MP3_SRC}
        .cues=${CUES}
        .highlights=${[{ id: 'h1', anchor: { kind: 'time-range', start: 5 } }]}
        .strings=${{
          avPlayerLabel: 'Lecteur audio/vidéo',
          avPlayerFailedToLoad: 'Échec du chargement du média.',
          avPlayerPlaybackRate: 'Vitesse de lecture',
          avPlayerTimeline: 'Chercher',
          avPlayerPosition: '{current} sur {duration}',
          avPlayerTranscript: 'Transcription',
          viewerHighlightLabel: 'Surligner',
        }}
      ></lr-av-player>
    `)) as LyraAvPlayer;
    await el.updateComplete;

    const media = mediaEl(el);
    expect(media.getAttribute('aria-label')).to.equal('Lecteur audio/vidéo');

    const rateSelect = el.shadowRoot!.querySelector('[part="rate-select"]') as HTMLSelectElement;
    expect(rateSelect.getAttribute('aria-label')).to.equal('Vitesse de lecture');

    const timeline = el.shadowRoot!.querySelector('[part="timeline"]') as HTMLElement;
    expect(timeline.getAttribute('aria-label')).to.equal('Chercher');
    expect(timeline.getAttribute('aria-valuetext')).to.equal('0:00 sur 0:00');

    const transcript = el.shadowRoot!.querySelector('[part="transcript"]') as HTMLElement;
    expect(transcript.getAttribute('aria-label')).to.equal('Transcription');

    Object.defineProperty(media, 'duration', { value: 100, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const marker = el.shadowRoot!.querySelector('[part="timeline-marker"]') as HTMLElement;
    expect(marker.getAttribute('aria-label')).to.equal('Surligner at 0:05');

    const errorPromise = oneEvent(el, 'lr-render-error');
    media.dispatchEvent(new Event('error'));
    await errorPromise;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="error"]')!.textContent).to.equal('Échec du chargement du média.');
  });
});

describe('render error', () => {
  it('fires one lr-render-error and announcement for duplicate native failures in one generation', async () => {
    const el = (await fixture(html`<lr-av-player></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    let count = 0;
    el.addEventListener('lr-render-error', () => count++);
    media.dispatchEvent(new Event('error'));
    media.dispatchEvent(new Event('error'));
    await el.updateComplete;
    expect(count).to.equal(1);
    expect(assertiveAnnouncements()).to.deep.equal(['The media failed to load.']);
    const error = el.shadowRoot!.querySelector('[part="error"]')!;
    expect(error.getAttribute('role')).to.equal(null);
    expect(el.shadowRoot!.querySelectorAll('[role="alert"], [role="status"], [aria-live]').length).to.equal(0);
  });

  it('preserves native MediaError identity and emits again only for a replacement error', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC}></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    const first = { code: 3, message: 'Decode failed' } as MediaError;
    const second = { code: 4, message: 'Unsupported source' } as MediaError;
    const reported: unknown[] = [];
    el.addEventListener('lr-render-error', (event) => reported.push(event.detail.error));
    Object.defineProperty(media, 'error', { value: first, configurable: true });
    media.dispatchEvent(new Event('error'));
    media.dispatchEvent(new Event('error'));
    Object.defineProperty(media, 'error', { value: second, configurable: true });
    media.dispatchEvent(new Event('error'));
    expect(reported).to.deep.equal([first, second]);
  });
});

describe('render branches', () => {
  it('renders an error region instead of a media element when src is unsafe', async () => {
    const el = (await fixture(html`
      <lr-av-player src="javascript:alert(1)" aria-label="Episode controls"></lr-av-player>
    `)) as LyraAvPlayer;
    const base = el.shadowRoot!.querySelector('[part="base"]')!;
    expect(el.shadowRoot!.querySelectorAll('audio, video').length).to.equal(0);
    expect(el.shadowRoot!.querySelectorAll('[part="error"]').length).to.equal(1);
    expect(base.hasAttribute('role')).to.be.false;
    expect(base.hasAttribute('aria-label')).to.be.false;
    expect(el.getAttribute('aria-label')).to.equal('Episode controls');
    expect(el.shadowRoot!.querySelector('[part="error"]')!.getAttribute('role')).to.equal(null);
    expect(assertiveAnnouncements(), 'an already-invalid mount is not a live transition').to.deep.equal([]);
    await expect(el).to.be.accessible();
  });

  it('drops unsafe video poster URLs while retaining safe media schemes', async () => {
    const blobPoster = URL.createObjectURL(
      new Blob(['<svg xmlns="http://www.w3.org/2000/svg"/>'], { type: 'image/svg+xml' }),
    );
    try {
      const el = (await fixture(html`<lr-av-player src=${MP4_SRC}></lr-av-player>`)) as LyraAvPlayer;
      for (const poster of [
        '#poster',
        'http://example.test/cover.jpg',
        blobPoster,
        'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==',
      ]) {
        el.poster = poster;
        await el.updateComplete;
        expect(mediaEl(el).getAttribute('poster'), poster).to.equal(poster);
      }

      for (const poster of ['javascript:alert(1)', 'java\tscript:alert(1)']) {
        el.poster = poster;
        await el.updateComplete;
        expect(mediaEl(el).hasAttribute('poster'), poster).to.be.false;
      }
    } finally {
      URL.revokeObjectURL(blobPoster);
    }
  });

  it('announces a post-mount transition to an unsafe source without losing the named region', async () => {
    const el = (await fixture(html`<lr-av-player aria-label="Episode controls"></lr-av-player>`)) as LyraAvPlayer;
    const rejection = oneEvent(el, 'lr-render-error');
    el.src = 'javascript:alert(1)';
    await el.updateComplete;
    expect((await rejection).detail.error).to.be.instanceOf(TypeError);
    const base = el.shadowRoot!.querySelector('[part="base"]')!;
    expect(base.hasAttribute('role')).to.be.false;
    expect(base.hasAttribute('aria-label')).to.be.false;
    expect(el.getAttribute('aria-label')).to.equal('Episode controls');
    expect(assertiveAnnouncements()).to.deep.equal(['The media failed to load.']);
  });

  it('treats detached and first-reconnect unsafe source writes as state, not observable transitions', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC}></lr-av-player>`)) as LyraAvPlayer;
    const parent = el.parentElement!;
    let failures = 0;
    el.addEventListener('lr-render-error', () => failures++);

    el.remove();
    el.src = 'javascript:detached()';
    await el.updateComplete;
    expect(failures).to.equal(0);
    parent.append(el);
    await el.updateComplete;
    expect(failures).to.equal(0);
    expect(assertiveAnnouncements()).to.deep.equal([]);

    el.src = MP3_SRC;
    await el.updateComplete;
    el.remove();
    el.src = 'javascript:queued-before-reconnect()';
    parent.append(el);
    await el.updateComplete;
    expect(failures).to.equal(0);
    expect(assertiveAnnouncements()).to.deep.equal([]);
  });

  it('does not report source absence as an unsafe-source failure', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC}></lr-av-player>`)) as LyraAvPlayer;
    let failures = 0;
    el.addEventListener('lr-render-error', () => failures++);
    el.src = '';
    await el.updateComplete;
    expect(failures).to.equal(0);
  });

  it('omits the src attribute entirely when kind is forced to audio with no src set', async () => {
    const el = (await fixture(html`<lr-av-player kind="audio"></lr-av-player>`)) as LyraAvPlayer;
    await el.updateComplete;
    const audio = el.shadowRoot!.querySelector('audio');
    // A present-but-empty src makes the element resolve the page URL as media and fire `error`
    // (MediaError.code 4), which would paint a role="alert" failure state for a component the
    // consumer has not configured yet.
    expect(audio!.hasAttribute('src'), 'src must be absent, not empty').to.be.false;
    expect(el.shadowRoot!.querySelectorAll('[part="error"]').length).to.equal(0);
  });
});

describe('active-state cssprop escape hatches', () => {
  function resolvedIn(root: DocumentFragment | ShadowRoot, declaration: string, property: string): string {
    const probe = document.createElement('span');
    probe.setAttribute('style', declaration);
    (root as ShadowRoot).appendChild(probe);
    const value = getComputedStyle(probe).getPropertyValue(property);
    probe.remove();
    return value;
  }
  const cueRoot = (el: LyraAvPlayer): ShadowRoot => el.shadowRoot!.querySelector('lr-virtual-list')!.shadowRoot!;
  // Every cue-current end value used below is fully opaque (a literal rgb() override, or the
  // opaque --lr-color-brand-quiet fallback), so mid-transition frames are the only ones that ever
  // report a fractional alpha -- polling for full opacity is a generic "the transition settled"
  // signal that works regardless of which color it settles on. Opacity alone is not enough, though:
  // Gecko's final interpolated frame carries an alpha a hair under 1 that serializes as
  // `rgba(r, g, b, 1)`, so the caller also waits for the element's running transitions to finish.
  function isFullyOpaqueColor(color: string): boolean {
    const match = /^rgba\(\s*[\d.]+\s*,\s*[\d.]+\s*,\s*[\d.]+\s*,\s*([\d.]+)\s*\)$/.exec(color);
    return match === null || Number(match[1]) === 1;
  }

  async function withMarker(style = ''): Promise<{ el: LyraAvPlayer; marker: HTMLElement }> {
    const wrapper = (await fixture(html`<div style=${style}>
      <lr-av-player
        src=${MP3_SRC}
        .highlights=${[{ id: 'h1', anchor: { kind: 'time-range', start: 10, end: 20 } }]}
        active-highlight-id="h1"
      ></lr-av-player>
    </div>`)) as HTMLElement;
    const el = wrapper.querySelector('lr-av-player') as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: 100, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const marker = el.shadowRoot!.querySelector('[part="timeline-marker"][data-active]') as HTMLElement;
    return { el, marker };
  }

  // `renderCue`'s rows are committed into `<lr-virtual-list>`'s own shadow root, so this component's
  // stylesheet reaches them through `lr-virtual-list::part(...)` rather than a bare `[part='cue']`
  // selector, and the state variants ride a part list (`cue cue-current`) since Shadow Parts forbids
  // an attribute selector after `::part()`. Every assertion below is on the real cue button in the
  // real state -- a stylesheet-text or probe-element assertion cannot tell a matching selector apart
  // from an inert one. `[part='timeline-marker']` renders directly in av-player's own shadow root.
  async function withCues(style = ''): Promise<LyraAvPlayer> {
    const wrapper = (await fixture(html`<div style=${style}><lr-av-player src=${MP3_SRC} .cues=${CUES}></lr-av-player></div>`)) as HTMLElement;
    const el = wrapper.querySelector('lr-av-player') as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'currentTime', { value: 12, writable: true, configurable: true });
    media.dispatchEvent(new Event('timeupdate')); // 12s lands inside cue c2 -> aria-current
    await el.search('host'); // matches c1/c2, activeIndex 0 -> c1 carries data-active-match
    await el.updateComplete;
    expect(cueRoot(el).querySelector('[part~="cue"][aria-current="true"]'), 'a cue is current').to.exist;
    expect(cueRoot(el).querySelector('[part~="cue"][data-active-match]'), 'a cue is the active match').to.exist;
    // The cue-current part list is added well after the initial paint (this timeupdate), so its
    // background-color change is a real transition from the base ::part(cue) `transparent` --
    // poll until the interpolation reaches its fully-opaque end value rather than reading
    // synchronously (which would sample a starting or mid-interpolation, partially transparent
    // value) or merely checking it moved off transparent (still mid-interpolation).
    const current = cueRoot(el).querySelector('[part~="cue-current"]') as HTMLElement;
    await waitUntil(
      () => current.getAnimations().length === 0 && isFullyOpaqueColor(getComputedStyle(current).backgroundColor),
      'the current cue background-color transition never settled',
    );
    return el;
  }

  const currentCue = (el: LyraAvPlayer): HTMLElement => cueRoot(el).querySelector('[part~="cue-current"]') as HTMLElement;
  const activeMatchCue = (el: LyraAvPlayer): HTMLElement => cueRoot(el).querySelector('[part~="cue-active-match"]') as HTMLElement;

  it('renders a cue with the component chrome rather than the raw UA button appearance', async () => {
    const el = await withCues();
    const cue = cueRows(el)[2]!; // neither current nor a search match: the plain `cue` treatment
    const style = getComputedStyle(cue);
    // A raw UA button computes to padding 1px 6px, a grey background and a visible border here.
    expect(style.padding).to.not.equal('1px 6px');
    expect(style.backgroundColor).to.equal('rgba(0, 0, 0, 0)');
    expect(style.borderStyle).to.equal('none');
    expect(style.display).to.equal('block');
    expect(style.textAlign).to.equal('start');
    expect(style.cursor).to.equal('pointer');
    expect(style.color).to.equal(resolvedIn(cueRoot(el), 'color: var(--lr-color-text)', 'color'));
  });

  it('styles a cue time and speaker label', async () => {
    const el = await withCues();
    const time = cueRoot(el).querySelector('[part="cue-time"]') as HTMLElement;
    expect(getComputedStyle(time).color).to.equal(resolvedIn(cueRoot(el), 'color: var(--lr-color-text)', 'color'));
    const speaker = cueRoot(el).querySelector('[part="cue-speaker"]') as HTMLElement;
    expect(getComputedStyle(speaker).fontWeight).to.equal(
      getComputedStyle(speaker).getPropertyValue('--lr-font-weight-semibold').trim(),
    );
  });

  it('outlines every search match, and the active match with the heavier solid treatment', async () => {
    const el = await withCues();
    const match = activeMatchCue(el);
    expect(getComputedStyle(match).outlineStyle).to.equal('solid');
    const plainMatch = cueRows(el).find((row) => row.hasAttribute('data-match') && !row.hasAttribute('data-active-match'))!;
    expect(getComputedStyle(plainMatch).outlineStyle).to.equal('dashed');
    const warning = resolvedIn(cueRoot(el), 'outline: 1px solid var(--lr-color-warning)', 'outline-color');
    expect(getComputedStyle(plainMatch).outlineColor).to.equal(warning);
  });

  it('--lr-av-player-marker-active-color recolors the active timeline-marker outline', async () => {
    const { marker } = await withMarker('--lr-av-player-marker-active-color: rgb(0, 51, 102)');
    expect(getComputedStyle(marker).outlineColor).to.equal('rgb(0, 51, 102)');
  });

  it('--lr-av-player-marker-bg / --lr-av-player-marker-<tone>-bg retint each timeline-marker tone independently of the shared success/warning/danger tokens', async () => {
    const wrapper = (await fixture(html`<div style="--lr-av-player-marker-bg: rgb(10, 20, 30); --lr-av-player-marker-success-bg: rgb(40, 50, 60)">
      <lr-av-player
        src=${MP3_SRC}
        .highlights=${[
          { id: 'h1', anchor: { kind: 'time-range', start: 5 } },
          { id: 'h2', anchor: { kind: 'time-range', start: 20 }, tone: 'success' },
        ]}
      ></lr-av-player>
    </div>`)) as HTMLElement;
    const el = wrapper.querySelector('lr-av-player') as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: 100, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const markers = [...el.shadowRoot!.querySelectorAll('[part="timeline-marker"]')] as HTMLElement[];
    expect(markers.length).to.equal(2);
    expect(getComputedStyle(markers[0]!).backgroundColor, 'the untoned marker reads --lr-av-player-marker-bg').to.equal('rgb(10, 20, 30)');
    expect(getComputedStyle(markers[1]!).backgroundColor, 'the success-toned marker reads --lr-av-player-marker-success-bg').to.equal('rgb(40, 50, 60)');
  });

  it('mixes a timeline marker hover and pressed fill from its own tone, and makes pressed the stronger step', async () => {
    // The interaction states used to be a brightness filter, which needed no knowledge of the fill
    // and so could not be got wrong per tone. A colour mix can be: written against the untoned
    // default it would flatten every toned marker to brand the moment the pointer arrived. Hence
    // the two halves below -- each marker mixes from ITS OWN resting fill, and pressed is a further
    // step rather than a repeat of hover.
    const wrapper = (await fixture(html`<div data-lr-theme-scope style="--lr-transition-fast: 0ms linear">
      <lr-av-player
        kind="audio"
        .highlights=${[
          { id: 'h1', anchor: { kind: 'time-range', start: 5 } },
          { id: 'h2', anchor: { kind: 'time-range', start: 60 }, tone: 'danger' },
        ]}
      ></lr-av-player>
    </div>`)) as HTMLElement;
    const el = wrapper.querySelector('lr-av-player') as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: 100, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const markers = [...el.shadowRoot!.querySelectorAll('[part="timeline-marker"]')] as HTMLElement[];
    expect(markers.length).to.equal(2);

    const plainFill = getComputedStyle(markers[0]!).backgroundColor;
    const dangerFill = getComputedStyle(markers[1]!).backgroundColor;
    expect(plainFill, 'the untoned fill is not empty').to.not.equal('');
    expect(dangerFill, 'the danger tone supplies its own fill for the mixes to read').to.not.equal(plainFill);

    const target = markers[1]!;
    target.scrollIntoView({ block: 'center', inline: 'center' });
    await aTimeout(0);
    const rect = target.getBoundingClientRect();
    expect(rect.width, 'the marker has real geometry to point at').to.be.greaterThan(0);
    const resting = getComputedStyle(target).backgroundColor;
    try {
      await hoverAndAwaitPaint(
        target,
        'the native pointer never reached the marker',
        () => getComputedStyle(target).backgroundColor !== resting,
        'hover moves the marker off its resting fill',
      );
      const hovered = getComputedStyle(target).backgroundColor;

      await pressAndAwaitPaint(
        target,
        'the native pointer never reached the marker',
        () => getComputedStyle(target).backgroundColor !== hovered,
        'pressed is a further step, not a repeat of hover',
      );
      await sendMouse({ type: 'up' });
    } finally {
      await resetMouse();
    }
  });

  it('--lr-av-player-cue-current-bg retints the current transcript cue', async () => {
    const el = await withCues('--lr-av-player-cue-current-bg: rgb(0, 51, 102)');
    expect(getComputedStyle(currentCue(el)).backgroundColor).to.equal('rgb(0, 51, 102)');
  });

  it('--lr-av-player-cue-hover-bg retints transcript cue row hover feedback, and the press mix reuses the same hook, independently of the shared --lr-color-brand-quiet token', async () => {
    const el = await withCues(
      '--lr-transition-fast: 0ms linear; --lr-av-player-cue-hover-bg: rgb(7, 8, 9); --lr-color-brand-quiet: rgb(4, 5, 6); --lr-color-mix-partner: rgb(255, 255, 255); --lr-color-mix-active: 75%',
    );
    const cue = cueRows(el)[2]!; // plain cue: neither current nor a search match
    try {
      await hoverAndAwaitPaint(
        cue,
        'the transcript cue row never registered :hover',
        () => getComputedStyle(cue).backgroundColor === 'rgb(7, 8, 9)',
        'cue hover never read --lr-av-player-cue-hover-bg over the shared --lr-color-brand-quiet token',
      );

      await pressAndAwaitPaint(
        cue,
        'the transcript cue row never registered :hover',
        () => getComputedStyle(cue).backgroundColor !== 'rgb(7, 8, 9)',
        'pressed mixes further from --lr-av-player-cue-hover-bg rather than repeating hover',
      );
      await sendMouse({ type: 'up' });
    } finally {
      await resetMouse();
    }
  });

  it('--lr-av-player-cue-match-color recolors the other search-match cue outlines', async () => {
    const el = await withCues('--lr-av-player-cue-match-color: rgb(0, 102, 51)');
    const other = [...cueRoot(el).querySelectorAll<HTMLElement>('[part~="cue-match"]')]
      .find((cue) => !cue.part.contains('cue-active-match'));
    expect(other !== undefined).to.be.true;
    expect(getComputedStyle(other!).outlineColor).to.equal('rgb(0, 102, 51)');
    expect(getComputedStyle(activeMatchCue(el)).outlineColor).to.not.equal('rgb(0, 102, 51)');
  });

  it('--lr-av-player-rate-select-hover-bg paints the hovered rate select', async () => {
    const el = (await fixture(html`
      <lr-av-player data-lr-theme-scope src=${MP4_SRC} style="--lr-transition-fast: 0ms linear; --lr-av-player-rate-select-hover-bg: rgb(4, 5, 6)"></lr-av-player>
    `)) as LyraAvPlayer;
    await el.updateComplete;
    const select = el.shadowRoot!.querySelector('[part="rate-select"]') as HTMLSelectElement;
    try {
      await hoverAndAwaitPaint(
        select,
        'the rate-select never registered :hover',
        () => getComputedStyle(select).backgroundColor === 'rgb(4, 5, 6)',
        'the rate-select hover token never painted',
      );
    } finally {
      await resetMouse();
    }
  });

  it('--lr-av-player-cue-active-match-color recolors the active search-match cue outline', async () => {
    const el = await withCues('--lr-av-player-cue-active-match-color: rgb(0, 51, 102)');
    expect(getComputedStyle(activeMatchCue(el)).outlineColor).to.equal('rgb(0, 51, 102)');
  });

  it('renders byte-identical to the pre-hatch tokens when unset', async () => {
    const { el: elM, marker } = await withMarker();
    expect(getComputedStyle(marker).outlineColor).to.equal(
      resolvedIn(elM.shadowRoot!, 'outline: 1px solid var(--lr-color-brand)', 'outline-color'),
    );
    expect(getComputedStyle(marker).backgroundColor).to.equal(
      resolvedIn(elM.shadowRoot!, 'background: color-mix(in srgb, var(--lr-color-brand) 35%, transparent)', 'background-color'),
    );
    const el = await withCues();
    expect(getComputedStyle(currentCue(el)).backgroundColor).to.equal(
      resolvedIn(cueRoot(el), 'background: var(--lr-color-brand-quiet)', 'background-color'),
    );
    expect(getComputedStyle(activeMatchCue(el)).outlineColor).to.equal(
      resolvedIn(cueRoot(el), 'outline: 1px solid var(--lr-color-warning)', 'outline-color'),
    );
  });

  it('exposes the cue parts to a consumer through exportparts', async () => {
    const style = document.createElement('style');
    style.textContent = `
      lr-av-player::part(cue) { letter-spacing: 3px; }
      lr-av-player::part(cue-current) { background: rgb(1, 2, 3); }
      lr-av-player::part(cue-active-match) { outline-color: rgb(4, 5, 6); }
      lr-av-player::part(cue-time) { color: rgb(7, 8, 9); }
      lr-av-player::part(cue-text) { color: rgb(10, 11, 12); }
    `;
    document.head.append(style);
    try {
      const el = await withCues();
      expect(getComputedStyle(cueRows(el)[0]!).letterSpacing).to.equal('3px');
      expect(getComputedStyle(currentCue(el)).backgroundColor).to.equal('rgb(1, 2, 3)');
      expect(getComputedStyle(activeMatchCue(el)).outlineColor).to.equal('rgb(4, 5, 6)');
      expect(getComputedStyle(cueRoot(el).querySelector('[part="cue-time"]') as HTMLElement).color).to.equal('rgb(7, 8, 9)');
      expect(getComputedStyle(cueRoot(el).querySelector('[part="cue-text"]') as HTMLElement).color).to.equal('rgb(10, 11, 12)');
    } finally {
      style.remove();
    }
  });

  // Light themed values: the cue rules now genuinely paint, so a dark background would put the
  // cue's own quiet-toned timestamp below the contrast threshold.
  it('is accessible with every active-state prop themed', async () => {
    const el = await withCues(
      '--lr-av-player-marker-active-color: rgb(0, 51, 102); --lr-av-player-cue-current-bg: rgb(255, 255, 240); --lr-av-player-cue-active-match-color: rgb(0, 34, 68)',
    );
    expect(getComputedStyle(currentCue(el)).backgroundColor).to.equal('rgb(255, 255, 240)');
    await expect(el).to.be.accessible();
  });
});

it('honors inherited and direct-host AV theme hooks', async () => {
  const wrapper = await fixture<HTMLElement>(html`
    <div data-lr-theme-scope style="--lr-transition-fast:0ms linear; --lr-av-player-marker-bg:rgb(1, 2, 3); --lr-av-player-transcript-height:123px">
      <lr-av-player
        src=${MP3_SRC}
        .cues=${CUES}
        .highlights=${[{ id: 'h1', anchor: { kind: 'time-range', start: 5 } }]}
      ></lr-av-player>
    </div>
  `);
  const el = wrapper.querySelector('lr-av-player') as LyraAvPlayer;
  const media = mediaEl(el);
  Object.defineProperty(media, 'duration', { value: 60, configurable: true });
  media.dispatchEvent(new Event('loadedmetadata'));
  await el.updateComplete;
  const marker = el.shadowRoot!.querySelector('[part="timeline-marker"]') as HTMLElement;
  const transcript = el.shadowRoot!.querySelector('[part="transcript"]') as HTMLElement;
  expect(getComputedStyle(marker).backgroundColor).to.equal('rgb(1, 2, 3)');
  expect(getComputedStyle(transcript).getPropertyValue('--lr-virtual-list-height').trim()).to.equal('123px');

  el.style.setProperty('--lr-av-player-marker-bg', 'rgb(4, 5, 6)');
  await waitUntil(() => getComputedStyle(marker).backgroundColor === 'rgb(4, 5, 6)');
});

it('keeps every marker category distinguishable in forced colors', async () => {
  await setForcedColors('active');
  try {
    const el = (await fixture(html`
      <lr-av-player
        src=${MP3_SRC}
        .highlights=${[
          { id: 'accent', anchor: { kind: 'time-range', start: 1 } },
          { id: 'success', tone: 'success', anchor: { kind: 'time-range', start: 2 } },
          { id: 'warning', tone: 'warning', anchor: { kind: 'time-range', start: 3 } },
          { id: 'danger', tone: 'danger', anchor: { kind: 'time-range', start: 4 } },
          { id: 'neutral', tone: 'neutral', anchor: { kind: 'time-range', start: 5 } },
        ]}
      ></lr-av-player>
    `)) as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: 60, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const markers = [...el.shadowRoot!.querySelectorAll('[part="timeline-marker"]')] as HTMLElement[];
    expect(markers.map((marker) => getComputedStyle(marker).borderStyle)).to.deep.equal([
      'solid', 'double', 'dashed', 'dotted', 'solid',
    ]);
    expect(getComputedStyle(markers[4]!).outlineStyle).to.equal('dashed');
  } finally {
    await setForcedColors('none');
  }
});

it('keeps rate hover visible in forced colors', async function () {
  this.timeout(20000);
  await setForcedColors('active');
  try {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC}></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: 60, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const select = el.shadowRoot!.querySelector('[part="rate-select"]') as HTMLSelectElement;
    // A native media error can insert a banner between pointer commands and move this control.
    await hoverAndAwaitPaint(
      select,
      'the playback-rate select never registered :hover',
      () => getComputedStyle(select).outlineStyle === 'solid',
      'the playback-rate select never painted its forced-colors outline',
    );
    expect(select.matches(':hover')).to.equal(true);
    expect(getComputedStyle(select).outlineStyle).to.equal('solid');
  } finally {
    await resetMouse();
    await setForcedColors('none');
  }
});

// -- Document-renderer registry entry ---------------------------------------

it('registers one shared audio/video renderer across every AV MIME type', async () => {
  const {
    adaptDocumentRenderer,
    getDefaultDocumentRendererRegistry,
    loadDocumentRenderer,
    snapshotLyraDocumentRendererPayload,
  } = await import('../../viewers/document-viewer/registry.js');
  const registry = getDefaultDocumentRendererRegistry();
  const def = registry.get('audio/mpeg');
  expect(def, 'importing lr-av-player.js registers the renderer').to.exist;
  expect(registry.get('audio/wav'), 'audio MIME types share one definition').to.equal(def);
  const resolvedDefinition = await loadDocumentRenderer(def!);

  expect(def!.matches!({ name: 'talk.MP3', mimeType: 'audio/mpeg', src: MP3_SRC })).to.be.true;
  expect(def!.matches!({ name: 'no-extension', mimeType: 'video/webm', src: MP3_SRC })).to.be.true;
  expect(def!.matches!({ name: 'notes.txt', mimeType: 'text/plain', src: MP3_SRC })).to.be.false;

  const file = { name: 'talk.mp3', mimeType: 'audio/mpeg', src: MP3_SRC };
  const legacyInvocation = adaptDocumentRenderer(resolvedDefinition, file);
  expect(legacyInvocation.capabilities).to.deep.equal({ anchors: ['time-range'], search: false });
  const legacyHost = (await fixture(html`<div>${legacyInvocation.render()}</div>`)) as HTMLElement;
  const legacyPlayer = legacyHost.querySelector('lr-av-player') as LyraAvPlayer;
  expect(legacyPlayer).to.exist;
  expect(legacyPlayer.name).to.equal('talk.mp3');
  expect(legacyPlayer.cues.length).to.equal(0);
  expect(await legacyPlayer.search('unreachable document transcript')).to.equal(0);

  const richPayload = snapshotLyraDocumentRendererPayload({
    kind: 'av',
    file,
    cues: [{ cueId: 'cue-1', start: 0, text: 'Reachable document transcript' }],
    tracks: [{
      src: 'https://example.test/en.vtt',
      kind: 'captions',
      srclang: 'en',
      label: 'English',
    }],
  });
  const richInvocation = adaptDocumentRenderer(resolvedDefinition, file, richPayload);
  expect(richInvocation.capabilities).to.deep.equal({ anchors: ['time-range'], search: true });
  const richHost = (await fixture(html`<div>${richInvocation.render()}</div>`)) as HTMLElement;
  const richPlayer = richHost.querySelector('lr-av-player') as LyraAvPlayer;
  await richPlayer.updateComplete;
  expect(richPlayer.cues.map((cue) => cue.cueId)).to.deep.equal(['cue-1']);
  expect(richPlayer.tracks.map((track) => track.label)).to.deep.equal(['English']);
  expect(await richPlayer.search('reachable')).to.equal(1);

  const truncatedPayload = snapshotLyraDocumentRendererPayload({
    kind: 'av',
    file,
    cues: [
      ...Array.from({ length: 10_000 }, (_unused, index) => ({
        cueId: `empty-${index}`,
        start: index,
        text: '',
      })),
      { cueId: 'omitted-searchable', start: 10_000, text: 'Only omitted content is searchable' },
    ],
    tracks: [],
  });
  expect(adaptDocumentRenderer(resolvedDefinition, file, truncatedPayload).capabilities)
    .to.deep.equal({ anchors: ['time-range'], search: false });
});

it('searchNext/searchPrevious resolve a boolean, matching the shared viewer search contract', async () => {
  // `internal/text-viewer-target.ts`'s `LyraTextViewerTarget` declares both as
  // `Promise<boolean>`. These returned `void`, so a host driving several viewers through that one
  // typed surface -- `if (await viewer.searchNext())` -- got `undefined` here and took the
  // "nothing to move to" branch on every press, while every other viewer returned a real boolean.
  const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .cues=${CUES}></lr-av-player>`)) as LyraAvPlayer;
  await el.updateComplete;

  expect(await el.search('HOST')).to.be.greaterThan(0);
  expect(await el.searchNext(), 'moved to the next match').to.be.true;
  expect(await el.searchPrevious(), 'moved to the previous match').to.be.true;

  expect(await el.search('__definitely_absent__')).to.equal(0);
  expect(await el.searchNext(), 'no matches to move to').to.be.false;
  expect(await el.searchPrevious(), 'no matches to move to').to.be.false;
});

it('forwards host focus()/blur()/click() to the native media element and re-dispatches its focus/blur with no prefixed alias', async () => {
  const wrapper = await fixture<HTMLElement>(
    html`<div><lr-av-player src=${MP3_SRC}></lr-av-player></div>`,
  );
  const el = wrapper.querySelector('lr-av-player') as LyraAvPlayer;
  await el.updateComplete;
  const media = el.shadowRoot!.querySelector('[part="media"]') as HTMLMediaElement;
  const nativeEvents: FocusEvent[] = [];
  const aliases: string[] = [];
  const sequence: string[] = [];
  wrapper.addEventListener('focus', (event) => {
    nativeEvents.push(event as FocusEvent);
    sequence.push('focus');
  });
  wrapper.addEventListener('blur', (event) => {
    nativeEvents.push(event as FocusEvent);
    sequence.push('blur');
  });
  wrapper.addEventListener('lr-focus', () => {
    aliases.push('lr-focus');
  });
  wrapper.addEventListener('lr-blur', () => {
    aliases.push('lr-blur');
  });

  el.focus();
  expect(el.shadowRoot!.activeElement === media).to.equal(true);

  let clicks = 0;
  media.addEventListener('click', () => {
    clicks += 1;
  });
  el.click();
  expect(clicks).to.equal(1);

  el.blur();
  expect(el.shadowRoot!.activeElement === null).to.equal(true);
  expect(nativeEvents.map((event) => event.type)).to.deep.equal(['focus', 'blur']);
  expect(nativeEvents.every((event) => event instanceof FocusEvent)).to.be.true;
  expect(nativeEvents.every((event) => event.target === el && event.bubbles && event.composed)).to.be.true;
  expect(sequence).to.deep.equal(['focus', 'blur']);
  expect(aliases, 'lr-focus/lr-blur compatibility aliases must not fire').to.deep.equal([]);
});

describe('lr-av-player remediation', () => {
  it('toggles playback once while Space is held on the timeline', async () => {
    const el = (await fixture(html`<lr-av-player kind="audio"></lr-av-player>`)) as LyraAvPlayer;
    const media = mediaEl(el);
    let plays = 0;
    Object.defineProperty(media, 'play', { value: () => { plays += 1; return Promise.resolve(); }, configurable: true });
    Object.defineProperty(media, 'duration', { value: 60, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    const timeline = el.shadowRoot!.querySelector('[part="timeline"]') as HTMLElement;
    for (const repeat of [false, true, true]) {
      timeline.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', repeat, bubbles: true, cancelable: true }));
    }
    expect(plays).to.equal(1);
  });

  async function withDuration(html_: ReturnType<typeof html>, duration = 100): Promise<LyraAvPlayer> {
    const el = (await fixture(html_)) as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: duration, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
    return el;
  }

  it('seeks with ArrowUp/ArrowDown and PageUp/PageDown on the timeline slider', async () => {
    const el = await withDuration(html`<lr-av-player src=${MP3_SRC}></lr-av-player>`);
    const media = mediaEl(el);
    const timeline = el.shadowRoot!.querySelector('[part="timeline"]') as HTMLElement;
    el.currentTime = 50;
    const press = (key: string) => {
      const event = new KeyboardEvent('keydown', { key, cancelable: true, bubbles: true });
      timeline.dispatchEvent(event);
      return event;
    };
    expect(press('ArrowUp').defaultPrevented).to.equal(true);
    expect(media.currentTime).to.equal(55);
    press('ArrowDown');
    expect(media.currentTime).to.equal(50);
    press('PageUp');
    expect(media.currentTime).to.equal(65);
    press('PageDown');
    expect(media.currentTime).to.equal(50);
  });

  it('shows the playback position on the timeline with a playhead', async () => {
    const el = await withDuration(html`<lr-av-player src=${MP3_SRC}></lr-av-player>`);
    const media = mediaEl(el);
    Object.defineProperty(media, 'currentTime', { value: 25, writable: true, configurable: true });
    media.dispatchEvent(new Event('timeupdate'));
    await el.updateComplete;
    const playhead = el.shadowRoot!.querySelector<HTMLElement>('[part="timeline-playhead"]')!;
    const positioner = el.shadowRoot!.querySelector<HTMLElement>('.timeline-positioner')!;
    const centre = playhead.getBoundingClientRect().left + playhead.getBoundingClientRect().width / 2;
    const expected = positioner.getBoundingClientRect().left + positioner.getBoundingClientRect().width * 0.25;
    expect(Math.abs(centre - expected) < 2).to.equal(true);
  });

  it('names each highlight marker with its time range', async () => {
    const el = await withDuration(html`<lr-av-player src=${MP3_SRC} .highlights=${[
      { id: 'a', label: 'Intro', anchor: { kind: 'time-range', start: 5, end: 10 } },
      { id: 'b', label: 'Point', anchor: { kind: 'time-range', start: 20 } },
    ]}></lr-av-player>`);
    const markers = [...el.shadowRoot!.querySelectorAll('[part="timeline-marker"]')];
    expect(markers.map((marker) => marker.getAttribute('aria-label'))).to.deep.equal([
      'Intro 0:05 to 0:10',
      'Point at 0:20',
    ]);
  });

  it('matches transcript search regardless of accents', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .cues=${[
      { cueId: 'x', start: 0, end: 5, text: 'Un café noir', speaker: 'Élodie' },
    ]}></lr-av-player>`)) as LyraAvPlayer;
    expect(await el.search('CAFE')).to.equal(1);
    expect(await el.search('elodie')).to.equal(1);
  });

  it('keeps the current transcript cue visibly distinct under forced colors', async () => {
    await setForcedColors('active');
    try {
      const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .cues=${CUES}></lr-av-player>`)) as LyraAvPlayer;
      const media = mediaEl(el);
      Object.defineProperty(media, 'currentTime', { value: 12, writable: true, configurable: true });
      media.dispatchEvent(new Event('timeupdate'));
      await el.updateComplete;
      await waitUntil(() => cueRows(el).some((row) => row.getAttribute('aria-current') === 'true'), 'no current cue');
      const current = cueRows(el).find((row) => row.getAttribute('aria-current') === 'true')!;
      const plain = cueRows(el).find((row) => row.getAttribute('aria-current') === 'false')!;
      const a = getComputedStyle(current);
      const b = getComputedStyle(plain);
      expect(a.outlineStyle).to.not.equal('none');
      expect(b.outlineStyle).to.equal('none');
    } finally {
      await setForcedColors('none');
    }
  });

  it('isolates caller cue text and speaker direction', async () => {
    const el = (await fixture(html`<lr-av-player src=${MP3_SRC} .cues=${CUES}></lr-av-player>`)) as LyraAvPlayer;
    await waitUntil(() => cueRows(el).length > 0, 'no cues');
    const row = cueRows(el)[0]!;
    expect(row.querySelector('[part="cue-text"]')!.getAttribute('dir')).to.equal('auto');
    expect(row.querySelector('[part="cue-speaker"]')!.getAttribute('dir')).to.equal('auto');
  });
});

it('does not name the player region with a whitespace-only name', async () => {
  const el = (await fixture(html`<lr-av-player name="   " src="https://example.com/a.mp3"></lr-av-player>`)) as LyraAvPlayer;
  const base = el.shadowRoot!.querySelector('[part="base"]')!;
  expect(base.getAttribute('aria-label')?.trim() ?? 'none').to.not.equal('');
});

it('renders timeline markers and the playhead without inline style attribute writes (style-src CSP)', async () => {
  let el!: LyraAvPlayer;
  const writes = await recordInlineStyleWrites(async () => {
    el = (await fixture(
      html`<lr-av-player
        src=${MP3_SRC}
        .highlights=${[{ id: 'h1', anchor: { kind: 'time-range', start: 10, end: 30 } }]}
      ></lr-av-player>`,
    )) as LyraAvPlayer;
    const media = mediaEl(el);
    Object.defineProperty(media, 'duration', { value: 100, configurable: true });
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.updateComplete;
  });
  expect(writes).to.deep.equal([]);
  const marker = el.shadowRoot!.querySelector<HTMLElement>('[part="timeline-marker"]')!;
  expect(marker.style.getPropertyValue('--_lr-av-player-marker-start')).to.equal('10%');
  expect(marker.style.getPropertyValue('--_lr-av-player-marker-width')).to.equal('20%');
  const playhead = el.shadowRoot!.querySelector<HTMLElement>('[part="timeline-playhead"]')!;
  expect(playhead.style.getPropertyValue('--_lr-playhead-position')).to.equal('0%');
});
