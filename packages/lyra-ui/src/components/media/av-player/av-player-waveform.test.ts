import { aTimeout, fixture, expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import '../../lr-av-player.js';
import '../../lr-virtual-list.js';
import type { LyraAvPlayer, LyraAvCue } from '../../lr-av-player.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { MP3_SRC, MP4_SRC, enableWaveformPainting, CUES, mediaEl, cueRows } from '../../../../test/av-player-fixtures.js';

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
