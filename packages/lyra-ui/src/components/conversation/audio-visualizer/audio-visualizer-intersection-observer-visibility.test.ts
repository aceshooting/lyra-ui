import { fixture, expect, html, aTimeout, waitUntil } from '@open-wc/testing';
import '../../lr-audio-visualizer.js';
import type { LyraAudioVisualizer } from '../../lr-audio-visualizer.js';
import { nextFrame } from '../../../../test/frames.js';
import {
  frameHandle,
  cancelCurrentFrame,
  invokeDrawFrame,
  ambientAmplitudes,
  visibilityOf,
  setDisplayed,
  waitFrame,
  usableAudioStream,
  restoreOwnProperty,
  replaceOwnProperty,
  settleRaf,
} from '../../../../test/audio-visualizer-fixtures.js';

describe('ambient (no stream, no level) amplitude patterns', () => {
  it('idle is a flat, quiet pattern', async () => {
    const el = (await fixture(html`<lr-audio-visualizer state="idle"></lr-audio-visualizer>`)) as LyraAudioVisualizer;
    const amps = ambientAmplitudes(el, 0, false);
    expect(amps.every((a) => a > 0 && a < 0.2)).to.be.true;
  });

  it('thinking sweeps over time when motion is not reduced, but is a static mid-height pattern under prefers-reduced-motion', async () => {
    const el = (await fixture(html`<lr-audio-visualizer state="thinking"></lr-audio-visualizer>`)) as LyraAudioVisualizer;
    const a1 = ambientAmplitudes(el, 0, false);
    const a2 = ambientAmplitudes(el, 400, false);
    expect(a1).to.not.deep.equal(a2); // the sweep moved

    const r1 = ambientAmplitudes(el, 0, true);
    const r2 = ambientAmplitudes(el, 400, true);
    expect(r1).to.deep.equal(r2); // static under reduced motion
    expect(new Set(r1).size).to.equal(1); // uniform mid-height, no sweep shape at all
  });
});

describe('ambient duration token', () => {
  it('retimes the non-reduced ambient cycle from time-only millisecond and second values', async () => {
    const milliseconds = (await fixture(html`
      <lr-audio-visualizer
        state="listening"
        style="--lr-audio-visualizer-ambient-duration: 800ms"
      ></lr-audio-visualizer>
    `)) as LyraAudioVisualizer;
    const seconds = (await fixture(html`
      <lr-audio-visualizer
        state="listening"
        style="--lr-audio-visualizer-ambient-duration: 1.2s"
      ></lr-audio-visualizer>
    `)) as LyraAudioVisualizer;

    expect(ambientAmplitudes(milliseconds, 200, false)[0]).to.be.closeTo(0.4, 0.000_001);
    expect(ambientAmplitudes(seconds, 300, false)[0]).to.be.closeTo(0.4, 0.000_001);
    expect((milliseconds as unknown as { ambientDurationMs?: number }).ambientDurationMs).to.equal(800);
    expect((seconds as unknown as { ambientDurationMs?: number }).ambientDurationMs).to.equal(1200);
  });

  it('falls back to the shared time-only ambient duration for a compound or invalid token', async () => {
    for (const value of ['1.2s ease-in-out', '0ms', '-1s', 'not-a-time']) {
      const el = (await fixture(html`
        <lr-audio-visualizer
          state="listening"
          style="--lr-audio-visualizer-ambient-duration: ${value}"
        ></lr-audio-visualizer>
      `)) as LyraAudioVisualizer;

      expect(ambientAmplitudes(el, 450, false)[0]).to.be.closeTo(0.4, 0.000_001);
      expect((el as unknown as { ambientDurationMs?: number }).ambientDurationMs).to.equal(1800);
    }
  });

  it('re-resolves a cached duration after a theme refresh while keeping reduced-motion ambient output static', async () => {
    const el = (await fixture(html`
      <lr-audio-visualizer
        state="listening"
        style="--lr-audio-visualizer-ambient-duration: 800ms"
      ></lr-audio-visualizer>
    `)) as LyraAudioVisualizer;
    const priv = el as unknown as { ambientDurationMs?: number };

    const before = ambientAmplitudes(el, 200, false);
    const reducedBefore = ambientAmplitudes(el, 0, true);
    expect(priv.ambientDurationMs).to.equal(800);

    el.style.setProperty('--lr-audio-visualizer-ambient-duration', '1.2s');
    el.refreshTheme();
    expect(priv.ambientDurationMs).to.be.undefined;

    const after = ambientAmplitudes(el, 200, false);
    const reducedAfter = ambientAmplitudes(el, 900, true);
    expect(after).to.not.deep.equal(before);
    expect(priv.ambientDurationMs).to.equal(1200);
    expect(reducedAfter).to.deep.equal(reducedBefore);
  });

  it('drops a cached duration on reconnect so a new theme scope takes effect', async () => {
    const firstScope = document.createElement('div');
    const secondScope = document.createElement('div');
    firstScope.setAttribute('data-lr-theme-scope', '');
    firstScope.style.setProperty('--lr-theme-duration-slow', '800ms');
    secondScope.setAttribute('data-lr-theme-scope', '');
    secondScope.style.setProperty('--lr-theme-duration-slow', '1.2s');
    document.body.append(firstScope, secondScope);
    const el = document.createElement('lr-audio-visualizer') as LyraAudioVisualizer;
    el.state = 'listening';
    const priv = el as unknown as { ambientDurationMs?: number };

    try {
      firstScope.append(el);
      await el.updateComplete;
      expect(ambientAmplitudes(el, 200, false)[0]).to.be.closeTo(0.4, 0.000_001);
      expect(priv.ambientDurationMs).to.equal(800);

      el.remove();
      secondScope.append(el);
      expect(priv.ambientDurationMs).to.be.undefined;
      expect(ambientAmplitudes(el, 300, false)[0]).to.be.closeTo(0.4, 0.000_001);
      expect(priv.ambientDurationMs).to.equal(1200);
    } finally {
      el.remove();
      firstScope.remove();
      secondScope.remove();
    }
  });
});

describe('level-driven amplitude', () => {
  it('a numeric level produces a uniform amplitude array scaled by gain, independent of state', async () => {
    const el = (await fixture(
      html`<lr-audio-visualizer level="0.5" gain="2" state="idle"></lr-audio-visualizer>`,
    )) as LyraAudioVisualizer;
    const amps = (el as unknown as { currentAmplitudes: (nowMs: number) => number[] }).currentAmplitudes(0);
    expect(amps.every((a) => a === 0.5)).to.be.true; // gain is applied at draw time, not baked into the amplitude array
  });

  it('clamps an out-of-range level into [0, 1], and a NaN level still counts as level-driven but clamps to 0', async () => {
    const tooHigh = (await fixture(html`<lr-audio-visualizer level="5"></lr-audio-visualizer>`)) as LyraAudioVisualizer;
    expect((tooHigh as unknown as { effectiveLevel: number | null }).effectiveLevel).to.equal(1);

    const negative = (await fixture(html`<lr-audio-visualizer level="-5"></lr-audio-visualizer>`)) as LyraAudioVisualizer;
    expect((negative as unknown as { effectiveLevel: number | null }).effectiveLevel).to.equal(0);

    const nan = (await fixture(html`<lr-audio-visualizer .level=${NaN}></lr-audio-visualizer>`)) as LyraAudioVisualizer;
    // A non-null-but-NaN level (e.g. an unparsable attribute) still means "an external level is
    // set" -- not the ambient/no-signal case -- so it should keep driving amplitude, just safely
    // clamped to 0 rather than poisoning the draw with NaN.
    expect((nan as unknown as { effectiveLevel: number | null }).effectiveLevel).to.equal(0);
    const amps = (nan as unknown as { currentAmplitudes: (nowMs: number) => number[] }).currentAmplitudes(0);
    expect(amps.every((a) => a === 0)).to.be.true;
  });

  it('falls back to gain=1 for a NaN gain instead of poisoning the drawn amplitude with NaN', async () => {
    const el = (await fixture(
      html`<lr-audio-visualizer level="0.5" .gain=${NaN}></lr-audio-visualizer>`,
    )) as LyraAudioVisualizer;
    expect((el as unknown as { effectiveGain: number }).effectiveGain).to.equal(1);
  });
});

describe('reduced motion behaves at 320px', () => {
  it('renders without throwing in a 320px-wide container', async () => {
    const el = (await fixture(
      html`<lr-audio-visualizer
        state="speaking"
        mode="waveform"
        style="inline-size: 320px"
      ></lr-audio-visualizer>`,
    )) as LyraAudioVisualizer;
    expect((el.shadowRoot!.querySelector('canvas')) != null).to.equal(true);
  });
});

describe('draw-loop scheduling', () => {
  const rafId = frameHandle;
  // Waits until no frame has been scheduled for two consecutive frames (the initial
  // ResizeObserver delivery legitimately schedules one extra draw after the first frame), or
  // gives up after `frames` frames so an always-running loop still fails the assertion below.
  const settle = async (el: LyraAudioVisualizer, frames = 20): Promise<void> => {
    for (let i = 0; i < frames; i++) {
      await nextFrame();
      if (rafId(el) === undefined) {
        await nextFrame();
        if (rafId(el) === undefined) return;
      }
    }
  };

  it('parks the animation loop after drawing the static idle pattern', async () => {
    const el = (await fixture(html`<lr-audio-visualizer state="idle"></lr-audio-visualizer>`)) as LyraAudioVisualizer;
    await settle(el);
    expect(rafId(el)).to.be.undefined;
    // The single settled draw still sized the backing store.
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    expect(canvas.width).to.be.greaterThan(0);
  });

  it('parks the animation loop after drawing a constant level', async () => {
    const el = (await fixture(
      html`<lr-audio-visualizer level="0.4" state="idle"></lr-audio-visualizer>`,
    )) as LyraAudioVisualizer;
    await settle(el);
    expect(rafId(el)).to.be.undefined;
  });

  it('resumes scheduling on a property change and keeps animating time-driven ambient states', async () => {
    const el = (await fixture(html`<lr-audio-visualizer state="idle"></lr-audio-visualizer>`)) as LyraAudioVisualizer;
    await settle(el);
    expect(rafId(el)).to.be.undefined;

    el.state = 'thinking';
    await el.updateComplete;
    expect(rafId(el)).to.not.be.undefined; // a frame is scheduled again
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) {
      await nextFrame();
      await nextFrame();
      expect(rafId(el)).to.not.be.undefined; // the ambient sweep keeps the loop alive
    }
  });

  it('skips scheduling a redraw while scrolled off-screen (visible=false), even on a property change that would otherwise re-enter the loop', async () => {
    const el = (await fixture(html`<lr-audio-visualizer state="idle"></lr-audio-visualizer>`)) as LyraAudioVisualizer;
    await settle(el);
    expect(rafId(el)).to.be.undefined;

    await setDisplayed(el, false);
    el.state = 'thinking';
    await el.updateComplete;
    expect(rafId(el)).to.be.undefined; // scheduleDraw() no-ops while off-screen
  });

  it('cancels an in-flight time-driven loop as soon as drawFrame observes visible=false, instead of re-arming itself', async () => {
    const el = (await fixture(html`<lr-audio-visualizer state="idle"></lr-audio-visualizer>`)) as LyraAudioVisualizer;
    await settle(el);
    // Force the time-driven branch deterministically -- state='thinking' alone depends on the test
    // environment's prefers-reduced-motion, which this test isn't about.
    Object.defineProperty(el, 'isTimeDriven', { configurable: true, get: () => true });
    try {
      invokeDrawFrame(el, 0);
      expect(frameHandle(el)).to.not.be.undefined; // still looping while visible and time-driven

      cancelCurrentFrame(el);
      await setDisplayed(el, false);
      invokeDrawFrame(el, 16);
      expect(frameHandle(el)).to.be.undefined; // stops re-arming once off-screen, despite isTimeDriven
    } finally {
      delete (el as unknown as { isTimeDriven?: unknown }).isTimeDriven;
    }
  });

  it('resumes the loop once scheduleDraw() is called again after visible flips back to true', async () => {
    const el = (await fixture(html`<lr-audio-visualizer state="idle"></lr-audio-visualizer>`)) as LyraAudioVisualizer;
    await settle(el);
    const priv = el as unknown as { scheduleDraw: () => void };
    await setDisplayed(el, false);
    priv.scheduleDraw();
    expect(frameHandle(el)).to.be.undefined;

    await setDisplayed(el, true);
    priv.scheduleDraw();
    expect(frameHandle(el)).to.not.be.undefined;
  });
});

describe('IntersectionObserver visibility state machine', () => {
  interface VisibilityObserverRecord {
    callback: IntersectionObserverCallback;
    target?: Element;
    disconnects: number;
  }

  it('does not paint before a valid owner-observer entry, parks on false, and catches up on true', async () => {
    const descriptor = Object.getOwnPropertyDescriptor(window, 'IntersectionObserver');
    const records: VisibilityObserverRecord[] = [];
    class ControlledIntersectionObserver {
      readonly record: VisibilityObserverRecord;
      constructor(callback: IntersectionObserverCallback) {
        this.record = { callback, disconnects: 0 };
        records.push(this.record);
      }
      observe(target: Element): void {
        this.record.target = target;
      }
      unobserve(): void {}
      disconnect(): void {
        this.record.disconnects++;
      }
      takeRecords(): IntersectionObserverEntry[] {
        return [];
      }
    }
    Object.defineProperty(window, 'IntersectionObserver', {
      configurable: true,
      value: ControlledIntersectionObserver,
    });

    let el: LyraAudioVisualizer | undefined;
    try {
      el = (await fixture(html`<lr-audio-visualizer state="idle"></lr-audio-visualizer>`)) as LyraAudioVisualizer;
      const state = visibilityOf(el);
      expect(records).to.have.length(1);
      expect(records[0]!.target === el).to.be.true;
      expect(state.visible).to.be.false;
      expect(state.known).to.be.false;
      expect(frameHandle(el)).to.be.undefined;

      const observer = records[0]!;
      observer.callback([], {} as IntersectionObserver);
      observer.callback([{} as IntersectionObserverEntry], {} as IntersectionObserver);
      const hostileEntry = Object.defineProperty({}, 'target', {
        get: () => { throw new Error('malformed observer entry'); },
      });
      observer.callback(
        [null, hostileEntry] as unknown as IntersectionObserverEntry[],
        {} as IntersectionObserver,
      );
      const { proxy: revokedEntries, revoke } = Proxy.revocable([], {});
      revoke();
      observer.callback(revokedEntries as unknown as IntersectionObserverEntry[], {} as IntersectionObserver);
      const throwingEntries = new Proxy([], {
        get(target, key, receiver) {
          if (key === Symbol.iterator) throw new Error('throwing observer entries container');
          return Reflect.get(target, key, receiver);
        },
      });
      observer.callback(throwingEntries as unknown as IntersectionObserverEntry[], {} as IntersectionObserver);
      expect(state.visible).to.be.false;
      expect(state.known).to.be.false;

      observer.callback(
        [{ target: el, isIntersecting: false } as unknown as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
      expect(state.visible).to.be.false;
      expect(state.known).to.be.true;

      el.state = 'thinking';
      await el.updateComplete;
      expect(frameHandle(el)).to.be.undefined;

      observer.callback(
        [{ target: el, isIntersecting: true } as unknown as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
      expect(state.visible).to.be.true;
      expect(frameHandle(el)).to.not.be.undefined;

      cancelCurrentFrame(el);
      observer.callback(
        [{ target: el, isIntersecting: true } as unknown as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
      expect(frameHandle(el)).to.be.undefined;
    } finally {
      el?.remove();
      restoreOwnProperty(window, 'IntersectionObserver', descriptor);
    }
  });

  const eagerFallbackCases: ReadonlyArray<readonly [string, () => void]> = [
    [
      'the capability lookup throws',
      () => Object.defineProperty(window, 'IntersectionObserver', {
        configurable: true,
        get: () => { throw new Error('unavailable observer capability'); },
      }),
    ],
    [
      'the constructor throws',
      () => Object.defineProperty(window, 'IntersectionObserver', {
        configurable: true,
        value: class {
          constructor() { throw new Error('observer constructor failed'); }
        },
      }),
    ],
    [
      'observe throws',
      () => Object.defineProperty(window, 'IntersectionObserver', {
        configurable: true,
        value: class {
          constructor(_callback: IntersectionObserverCallback) {}
          observe(): void { throw new Error('observer rejected target'); }
          unobserve(): void {}
          disconnect(): void {}
          takeRecords(): IntersectionObserverEntry[] { return []; }
        },
      }),
    ],
  ];

  for (const [name, install] of eagerFallbackCases) {
    it(`falls back to eager drawing when ${name}`, async () => {
      const descriptor = Object.getOwnPropertyDescriptor(window, 'IntersectionObserver');
      install();
      let el: LyraAudioVisualizer | undefined;
      try {
        el = (await fixture(html`<lr-audio-visualizer></lr-audio-visualizer>`)) as LyraAudioVisualizer;
        const state = visibilityOf(el);
        expect(state.visible).to.be.true;
        expect(state.known).to.be.true;
        await waitFrame();
        const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
        expect(canvas.width).to.be.greaterThan(0);
      } finally {
        el?.remove();
        restoreOwnProperty(window, 'IntersectionObserver', descriptor);
      }
    });
  }
});

describe('AudioContext resume on stream attach', () => {
  // Real browsers can create a brand-new AudioContext already `suspended` under autoplay
  // policy, and nothing spontaneously transitions it to `running` without an explicit
  // `resume()` call. This fake starts `suspended` and only flips to `running` (and fires
  // `statechange`, mirroring the real API) when `resume()` is actually called, so it catches a
  // regression where `resume()` is only invoked on a reused context, never a freshly-created one.
  class FakeAudioContext extends EventTarget {
    state: 'suspended' | 'running' | 'closed' = 'suspended';
    resumeCalls = 0;
    createMediaStreamSource(_stream: unknown): { connect: () => void; disconnect: () => void } {
      return { connect: () => {}, disconnect: () => {} };
    }
    createAnalyser(): { fftSize: number; frequencyBinCount: number; getByteTimeDomainData: () => void } {
      return { fftSize: 256, frequencyBinCount: 128, getByteTimeDomainData: () => {} };
    }
    resume(): Promise<void> {
      this.resumeCalls++;
      this.state = 'running';
      this.dispatchEvent(new Event('statechange'));
      return Promise.resolve();
    }
    suspend(): Promise<void> {
      this.state = 'suspended';
      return Promise.resolve();
    }
    close(): Promise<void> {
      this.state = 'closed';
      return Promise.resolve();
    }
  }

  it('resumes a freshly-created AudioContext when a stream is first attached, not only a reused one', async () => {
    const restoreAudioContext = replaceOwnProperty(window, 'AudioContext', FakeAudioContext);
    try {
      const el = (await fixture(html`<lr-audio-visualizer></lr-audio-visualizer>`)) as LyraAudioVisualizer;
      el.stream = usableAudioStream();
      await el.updateComplete;
      const ctx = (el as unknown as { audioCtx?: FakeAudioContext }).audioCtx;
      expect(ctx !== undefined).to.equal(true);
      expect(ctx!.resumeCalls).to.be.greaterThan(0);
      expect(ctx!.state).to.equal('running');
      expect((el as unknown as { hasLiveSignal: boolean }).hasLiveSignal).to.be.true;
    } finally {
      restoreAudioContext();
    }
  });
});

describe('transactional stream attachment', () => {
  class TransactionAudioContext extends EventTarget {
    static constructions = 0;
    static closes = 0;
    state: 'suspended' | 'running' | 'closed' = 'suspended';

    constructor() {
      super();
      TransactionAudioContext.constructions += 1;
    }

    createMediaStreamSource(): never {
      throw new DOMException('No usable source', 'InvalidStateError');
    }

    createAnalyser(): never {
      throw new Error('unreachable');
    }

    resume(): Promise<void> {
      return Promise.resolve();
    }

    suspend(): Promise<void> {
      return Promise.resolve();
    }

    close(): Promise<void> {
      TransactionAudioContext.closes += 1;
      this.state = 'closed';
      return Promise.resolve();
    }
  }

  it('does not construct Web Audio while detached or for an empty stream', async () => {
    TransactionAudioContext.constructions = 0;
    const restoreAudioContext = replaceOwnProperty(window, 'AudioContext', TransactionAudioContext);
    try {
      const detached = document.createElement('lr-audio-visualizer') as LyraAudioVisualizer;
      detached.stream = usableAudioStream();
      (detached as unknown as { syncAnalyser(): void }).syncAnalyser();
      expect(TransactionAudioContext.constructions).to.equal(0);

      const el = (await fixture(html`<lr-audio-visualizer></lr-audio-visualizer>`)) as LyraAudioVisualizer;
      el.stream = new MediaStream();
      await el.updateComplete;
      expect(TransactionAudioContext.constructions).to.equal(0);
      expect((el as unknown as { audioCtx?: unknown }).audioCtx).to.be.undefined;
    } finally {
      restoreAudioContext();
    }
  });

  it('closes and clears every partial graph when source construction fails', async () => {
    TransactionAudioContext.constructions = 0;
    TransactionAudioContext.closes = 0;
    const restoreAudioContext = replaceOwnProperty(window, 'AudioContext', TransactionAudioContext);
    try {
      const el = (await fixture(html`<lr-audio-visualizer></lr-audio-visualizer>`)) as LyraAudioVisualizer;
      el.stream = usableAudioStream();
      await el.updateComplete;
      expect(TransactionAudioContext.constructions).to.equal(1);
      expect(TransactionAudioContext.closes).to.equal(1);
      expect((el as unknown as { audioCtx?: unknown }).audioCtx).to.be.undefined;
      expect((el as unknown as { sourceNode?: unknown }).sourceNode).to.be.undefined;
      expect((el as unknown as { analyser?: unknown }).analyser).to.be.undefined;
    } finally {
      restoreAudioContext();
    }
  });
});

describe('media-query change handlers', () => {
  it('onDprChange rebuilds the DPR MediaQueryList and reschedules a draw', async () => {
    const original = window.matchMedia;
    const resolutions: MediaQueryList[] = [];
    window.matchMedia = query => {
      const result = original.call(window, query);
      if (query.startsWith('(resolution:')) resolutions.push(result);
      return result;
    };
    try {
      const el = await fixture<LyraAudioVisualizer>(html`<lr-audio-visualizer></lr-audio-visualizer>`);
      await settleRaf(el);
      expect(frameHandle(el)).to.be.undefined;
      expect(resolutions).to.have.length(1);
      resolutions[0]!.dispatchEvent(new Event('change'));
      expect(resolutions).to.have.length(2);
      expect(resolutions[1] === resolutions[0]).to.equal(false);
      expect(frameHandle(el)).to.not.be.undefined;
    } finally { window.matchMedia = original; }
  });

  it('onMotionPreferenceChange reschedules a draw when the reduced-motion preference flips', async () => {
    const el = (await fixture(html`<lr-audio-visualizer></lr-audio-visualizer>`)) as LyraAudioVisualizer;
    await settleRaf(el);
    expect(frameHandle(el)).to.be.undefined;
    let scheduled = false;
    const internal = el as unknown as { scheduleDraw(): void };
    const original = internal.scheduleDraw;
    internal.scheduleDraw = function (): void {
      scheduled = true;
      original.call(this);
    };
    try {
      el.setAttribute('data-lr-motion', 'reduce');
      await waitUntil(() => scheduled);
    } finally {
      internal.scheduleDraw = original;
    }
  });

  it('refreshes cached colors and ambient duration when a theme input mutates', async () => {
    const el = (await fixture(html`
      <lr-audio-visualizer data-lr-theme-scope
        style="color: var(--visualizer-probe); --visualizer-probe: rgb(1, 2, 3); --lr-audio-visualizer-color: currentColor; --lr-theme-duration-slow: 800ms;"
      ></lr-audio-visualizer>
    `)) as LyraAudioVisualizer;
    await settleRaf(el);
    const priv = el as unknown as {
      resolvedColors?: { active: string; quiet: string };
      ambientDurationMs?: number;
      resolveColors: () => { active: string; quiet: string };
    };
    priv.resolvedColors = priv.resolveColors();
    expect(priv.resolvedColors.active).to.equal('rgb(1, 2, 3)');
    ambientAmplitudes(el, 0, false);
    expect(priv.ambientDurationMs).to.equal(800);
    el.style.setProperty('--visualizer-probe', 'rgb(4, 5, 6)');
    el.setAttribute('data-lr-theme-scope', '');
    el.style.setProperty('--lr-theme-duration-slow', '1.2s');
    el.setAttribute('data-theme', 'dark');
    await aTimeout(0); // let the ThemeWatcher's coalesced microtask run
    expect(priv.resolvedColors).to.be.undefined; // refreshTheme() reset the cache
    expect(priv.ambientDurationMs).to.be.undefined;
    expect(priv.resolveColors().active).to.equal('rgb(4, 5, 6)');
    ambientAmplitudes(el, 0, false);
    expect(priv.ambientDurationMs).to.equal(1200);
  });
});

describe('refreshTheme() public API', () => {
  it('resets cached colors and reschedules a draw', async () => {
    const el = (await fixture(html`<lr-audio-visualizer></lr-audio-visualizer>`)) as LyraAudioVisualizer;
    await settleRaf(el);
    const priv = el as unknown as { resolvedColors?: unknown };
    priv.resolvedColors = { active: 'stale', quiet: 'stale' };
    expect(frameHandle(el)).to.be.undefined;
    el.refreshTheme();
    expect(priv.resolvedColors).to.be.undefined;
    expect(frameHandle(el)).to.not.be.undefined;
  });
});

describe('theme-attribute coalescing (via the shared ThemeWatcher)', () => {
  it('coalesces a burst of watched-attribute writes into a single refreshTheme()', async () => {
    const el = (await fixture(html`<lr-audio-visualizer></lr-audio-visualizer>`)) as LyraAudioVisualizer;
    await settleRaf(el);
    let refreshes = 0;
    const realRefresh = (el as unknown as { refreshTheme: () => void }).refreshTheme.bind(el);
    (el as unknown as { refreshTheme: () => void }).refreshTheme = () => {
      refreshes++;
      realRefresh();
    };
    el.setAttribute('data-theme', 'a');
    el.setAttribute('data-color-scheme', 'b');
    el.setAttribute('class', 'c');
    await aTimeout(0);
    expect(refreshes).to.equal(1);
  });
});

// Theme-watching defensive branches (no defaultView, no MutationObserver) are covered by the
// shared controller's own suite in src/internal/theme-watcher.test.ts.

describe('AudioContext constructor fallback', () => {
  class FakeWebkitAudioContext extends EventTarget {
    state: 'suspended' | 'running' | 'closed' = 'suspended';
    createMediaStreamSource(_stream: unknown): { connect: () => void; disconnect: () => void } {
      return { connect: () => {}, disconnect: () => {} };
    }
    createAnalyser(): { fftSize: number; frequencyBinCount: number; getByteTimeDomainData: () => void } {
      return { fftSize: 256, frequencyBinCount: 128, getByteTimeDomainData: () => {} };
    }
    resume(): Promise<void> {
      this.state = 'running';
      this.dispatchEvent(new Event('statechange'));
      return Promise.resolve();
    }
    suspend(): Promise<void> {
      this.state = 'suspended';
      return Promise.resolve();
    }
    close(): Promise<void> {
      this.state = 'closed';
      return Promise.resolve();
    }
  }

  it('falls back to webkitAudioContext when window.AudioContext is unavailable', async () => {
    const restoreAudioContext = replaceOwnProperty(window, 'AudioContext', undefined);
    const restoreWebkitAudioContext = replaceOwnProperty(
      window,
      'webkitAudioContext',
      FakeWebkitAudioContext,
    );
    try {
      const el = (await fixture(html`<lr-audio-visualizer></lr-audio-visualizer>`)) as LyraAudioVisualizer;
      el.stream = usableAudioStream();
      await el.updateComplete;
      const ctx = (el as unknown as { audioCtx?: unknown }).audioCtx;
      expect(ctx).to.be.instanceOf(FakeWebkitAudioContext);
    } finally {
      restoreWebkitAudioContext();
      restoreAudioContext();
    }
  });

  it('no-ops (leaves audioCtx unset) when neither AudioContext nor webkitAudioContext exist', async () => {
    const restoreAudioContext = replaceOwnProperty(window, 'AudioContext', undefined);
    const restoreWebkitAudioContext = replaceOwnProperty(window, 'webkitAudioContext', undefined);
    try {
      const el = (await fixture(html`<lr-audio-visualizer></lr-audio-visualizer>`)) as LyraAudioVisualizer;
      el.stream = usableAudioStream();
      await el.updateComplete;
      expect((el as unknown as { audioCtx?: unknown }).audioCtx).to.be.undefined;
    } finally {
      restoreWebkitAudioContext();
      restoreAudioContext();
    }
  });

  it('restores exact AudioContext and webkitAudioContext descriptors across sequential test leases', () => {
    const originalAudioContext = Object.getOwnPropertyDescriptor(window, 'AudioContext');
    const originalWebkitAudioContext = Object.getOwnPropertyDescriptor(window, 'webkitAudioContext');
    const webkitSentinel = Symbol('webkit-audio-context-sentinel');
    let getterReads = 0;
    const audioGetter = (): unknown => {
      getterReads++;
      return undefined;
    };

    Object.defineProperty(window, 'AudioContext', {
      configurable: true,
      enumerable: false,
      get: audioGetter,
    });
    Object.defineProperty(window, 'webkitAudioContext', {
      configurable: true,
      enumerable: true,
      writable: false,
      value: webkitSentinel,
    });
    const expectedAudioContext = Object.getOwnPropertyDescriptor(window, 'AudioContext')!;
    const expectedWebkitAudioContext = Object.getOwnPropertyDescriptor(window, 'webkitAudioContext')!;

    try {
      const restoreFirstAudio = replaceOwnProperty(window, 'AudioContext', FakeWebkitAudioContext);
      const restoreFirstWebkit = replaceOwnProperty(window, 'webkitAudioContext', undefined);
      restoreFirstWebkit();
      restoreFirstAudio();
      const afterFirstAudio = Object.getOwnPropertyDescriptor(window, 'AudioContext')!;
      const afterFirstWebkit = Object.getOwnPropertyDescriptor(window, 'webkitAudioContext')!;
      expect(afterFirstAudio.get === expectedAudioContext.get).to.be.true;
      expect(afterFirstAudio.enumerable).to.equal(false);
      expect(afterFirstWebkit.value === webkitSentinel).to.be.true;
      expect(afterFirstWebkit.writable).to.equal(false);

      const restoreSecondWebkit = replaceOwnProperty(window, 'webkitAudioContext', FakeWebkitAudioContext);
      const restoreSecondAudio = replaceOwnProperty(window, 'AudioContext', undefined);
      restoreSecondAudio();
      restoreSecondWebkit();
      const afterSecondAudio = Object.getOwnPropertyDescriptor(window, 'AudioContext')!;
      const afterSecondWebkit = Object.getOwnPropertyDescriptor(window, 'webkitAudioContext')!;
      expect(afterSecondAudio.get === expectedAudioContext.get).to.be.true;
      expect(afterSecondWebkit.value === expectedWebkitAudioContext.value).to.be.true;
      expect(getterReads).to.equal(0);
    } finally {
      restoreOwnProperty(window, 'webkitAudioContext', originalWebkitAudioContext);
      restoreOwnProperty(window, 'AudioContext', originalAudioContext);
    }
  });
});

describe('stream lifecycle: reattach and clear', () => {
  class TrackingFakeAudioContext extends EventTarget {
    state: 'suspended' | 'running' | 'closed' = 'suspended';
    disconnectCalls = 0;
    createMediaStreamSource(_stream: unknown): { connect: () => void; disconnect: () => void } {
      return {
        connect: () => {},
        disconnect: () => {
          this.disconnectCalls++;
        },
      };
    }
    createAnalyser(): { fftSize: number; frequencyBinCount: number; getByteTimeDomainData: () => void } {
      return { fftSize: 256, frequencyBinCount: 128, getByteTimeDomainData: () => {} };
    }
    resume(): Promise<void> {
      this.state = 'running';
      this.dispatchEvent(new Event('statechange'));
      return Promise.resolve();
    }
    suspend(): Promise<void> {
      this.state = 'suspended';
      return Promise.resolve();
    }
    close(): Promise<void> {
      this.state = 'closed';
      return Promise.resolve();
    }
  }

  it('disconnects the previous source on reattach, and disconnects + suspends on clear', async () => {
    const restoreAudioContext = replaceOwnProperty(window, 'AudioContext', TrackingFakeAudioContext);
    try {
      const el = (await fixture(html`<lr-audio-visualizer></lr-audio-visualizer>`)) as LyraAudioVisualizer;
      el.stream = usableAudioStream();
      await el.updateComplete;
      const ctx = (el as unknown as { audioCtx?: TrackingFakeAudioContext }).audioCtx;
      expect(ctx !== undefined).to.equal(true);
      expect(ctx!.disconnectCalls).to.equal(0); // first attach: nothing to disconnect yet

      // Reattach a new stream while one is already connected: disconnects the previous source.
      el.stream = usableAudioStream();
      await el.updateComplete;
      expect(ctx!.disconnectCalls).to.equal(1);
      expect(ctx!.state).to.equal('running');

      // Clear the stream: disconnects the current source and suspends the still-live context.
      el.stream = null;
      await el.updateComplete;
      expect(ctx!.disconnectCalls).to.equal(2);
      expect(ctx!.state).to.equal('suspended');
      expect((el as unknown as { analyser?: unknown }).analyser).to.be.undefined;
      expect((el as unknown as { sourceNode?: unknown }).sourceNode).to.be.undefined;
    } finally {
      restoreAudioContext();
    }
  });
});

describe('live analyser draw loop', () => {
  class FakeRunningAudioContext extends EventTarget {
    state: 'suspended' | 'running' | 'closed' = 'suspended';
    createMediaStreamSource(_stream: unknown): { connect: () => void; disconnect: () => void } {
      return { connect: () => {}, disconnect: () => {} };
    }
    createAnalyser(): {
      fftSize: number;
      frequencyBinCount: number;
      getByteTimeDomainData: (arr: Uint8Array) => void;
    } {
      return {
        fftSize: 256,
        frequencyBinCount: 128,
        getByteTimeDomainData: (arr: Uint8Array) => {
          for (let i = 0; i < arr.length; i++) arr[i] = (i * 7) % 256;
        },
      };
    }
    resume(): Promise<void> {
      this.state = 'running';
      this.dispatchEvent(new Event('statechange'));
      return Promise.resolve();
    }
    suspend(): Promise<void> {
      this.state = 'suspended';
      return Promise.resolve();
    }
    close(): Promise<void> {
      this.state = 'closed';
      return Promise.resolve();
    }
  }

  it('keeps the loop alive and draws bars from real analyser time-domain data while the AudioContext is running', async () => {
    const restoreAudioContext = replaceOwnProperty(window, 'AudioContext', FakeRunningAudioContext);
    try {
      const el = (await fixture(html`<lr-audio-visualizer></lr-audio-visualizer>`)) as LyraAudioVisualizer;
      el.stream = usableAudioStream();
      await el.updateComplete;
      await waitFrame();
      await waitFrame();
      const priv = el as unknown as { isTimeDriven: boolean };
      expect(priv.isTimeDriven).to.be.true; // a live, running analyser is always time-driven
      expect(frameHandle(el)).to.not.be.undefined; // still animating
      const amps = (el as unknown as { currentAmplitudes: (nowMs: number) => number[] }).currentAmplitudes(0);
      expect(amps).to.have.length(5); // default bar-count
      expect(amps.some((a) => a > 0)).to.be.true;
    } finally {
      restoreAudioContext();
    }
  });

  it('parks the loop and suspends the context once every analysed track has ended', async () => {
    const restoreAudioContext = replaceOwnProperty(window, 'AudioContext', FakeRunningAudioContext);
    try {
      const el = (await fixture(html`<lr-audio-visualizer></lr-audio-visualizer>`)) as LyraAudioVisualizer;
      const track = { readyState: 'live' as MediaStreamTrackState };
      let trackReads = 0;
      el.stream = { getAudioTracks: () => { trackReads++; return [track]; } } as unknown as MediaStream;
      await el.updateComplete;
      await waitFrame();
      await waitFrame();
      expect(frameHandle(el)).to.not.be.undefined;
      const now = performance.now() + 1000;
      invokeDrawFrame(el, now);
      const readsBeforeBurst = trackReads;
      for (let i = 1; i <= 5; i++) invokeDrawFrame(el, now + i * 16);
      expect(trackReads).to.equal(readsBeforeBurst);
      track.readyState = 'ended';
      invokeDrawFrame(el, now + 600);
      expect(frameHandle(el)).to.be.undefined;
      expect((el as unknown as { audioCtx?: { state: string } }).audioCtx?.state).to.equal('suspended');
    } finally {
      restoreAudioContext();
    }
  });

  it('draws waveform samples directly from analyser time-domain data when mode is waveform', async () => {
    const restoreAudioContext = replaceOwnProperty(window, 'AudioContext', FakeRunningAudioContext);
    try {
      const el = (await fixture(
        html`<lr-audio-visualizer mode="waveform"></lr-audio-visualizer>`,
      )) as LyraAudioVisualizer;
      el.stream = usableAudioStream();
      await el.updateComplete;
      const analyser = (el as unknown as { analyser?: { fftSize: number } }).analyser;
      expect(analyser?.fftSize).to.equal(2048); // waveform mode requests a finer FFT
      const amps = (el as unknown as { currentAmplitudes: (nowMs: number) => number[] }).currentAmplitudes(0);
      expect(amps).to.have.length(128); // frequencyBinCount from the fake analyser
      expect((el as unknown as { currentAmplitudes(time: number): number[] }).currentAmplitudes(16) === amps).to.equal(true);
      expect(amps.some((a) => a !== 0)).to.be.true;
      const endpoints = [amps[0], amps[amps.length - 1]];
      const limited = (el as unknown as { currentAmplitudes(time: number, maxPoints: number): number[] }).currentAmplitudes(32, 2);
      expect(limited).to.deep.equal(endpoints);
    } finally {
      restoreAudioContext();
    }
  });
});
