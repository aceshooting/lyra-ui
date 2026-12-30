import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import '../../lr-audio-visualizer.js';
import type { LyraAudioVisualizer } from '../../lr-audio-visualizer.js';
import {
  type TestOwnedAnimationFrame,
  frameRequest,
  frameHandle,
  cancelCurrentFrame,
  invokeDrawFrame,
  ambientAmplitudes,
  visibilityOf,
  setDisplayed,
  usableAudioStream,
  restoreOwnProperty,
  replaceOwnProperty,
  withForcedReducedMotion,
} from '../../../../test/audio-visualizer-fixtures.js';

describe('reduced-motion ambient throttling in drawFrame', () => {
  it('throttles ambient (no-live-signal) redraws with a deferred timer instead of rAF busy-waiting, then draws once elapsed', async () => {
    await withForcedReducedMotion(async () => {
      const scheduledDelays: number[] = [];
      const originalSetTimeout = window.setTimeout;
      const restoreSetTimeout = replaceOwnProperty(
        window,
        'setTimeout',
        ((cb: TimerHandler, delay?: number, ...args: unknown[]) => {
          scheduledDelays.push(Number(delay ?? 0));
          return Reflect.apply(originalSetTimeout, window, [cb, delay, ...args]) as number;
        }) as typeof window.setTimeout,
      );
      try {
        const el = (await fixture(html`<lr-audio-visualizer state="idle"></lr-audio-visualizer>`)) as LyraAudioVisualizer;
        const priv = el as unknown as {
          lastAmbientDrawMs: number;
          reducedMotionRetry: TestOwnedAnimationFrame;
        };
        // Drive drawFrame by hand with controlled timestamps so the 500ms throttle window is deterministic.
        await waitUntil(() => visibilityOf(el).visible);
        cancelCurrentFrame(el);
        scheduledDelays.length = 0;
        priv.lastAmbientDrawMs = 1000;

        invokeDrawFrame(el, 1200); // 200ms later: still inside the throttle window
        expect(priv.lastAmbientDrawMs).to.equal(1000); // no real draw happened
        expect(frameHandle(el)).to.be.undefined; // no per-frame rAF busy-wait
        expect(priv.reducedMotionRetry.pending).to.equal(true);
        expect(scheduledDelays).to.deep.equal([300]);

        // Visibility hidden cancels the deferred retry timer.
        await setDisplayed(el, false);
        expect(priv.reducedMotionRetry.pending).to.equal(false);
        await setDisplayed(el, true);
        cancelCurrentFrame(el);
        priv.lastAmbientDrawMs = 1000;
        invokeDrawFrame(el, 1200);
        expect(priv.reducedMotionRetry.pending).to.equal(true);

        // Switching to a live signal cancels the deferred ambient retry timer.
        el.level = 0.4;
        await el.updateComplete;
        expect(priv.reducedMotionRetry.pending).to.equal(false);

        el.level = null;
        await el.updateComplete;
        cancelCurrentFrame(el);
        priv.lastAmbientDrawMs = 1000;
        invokeDrawFrame(el, 1200);
        expect(priv.reducedMotionRetry.pending).to.equal(true);

        cancelCurrentFrame(el);
        invokeDrawFrame(el, 1600); // 600ms after the last real draw: interval elapsed, draws for real
        expect(priv.lastAmbientDrawMs).to.equal(1600);
        expect(priv.reducedMotionRetry.pending).to.equal(false);

        // Disconnect cancels a pending retry timer.
        priv.lastAmbientDrawMs = 1600;
        invokeDrawFrame(el, 1700);
        expect(priv.reducedMotionRetry.pending).to.equal(true);
        el.remove();
        expect(priv.reducedMotionRetry.pending).to.equal(false);
      } finally {
        restoreSetTimeout();
      }
    });
  });
});

describe('drawFrame guards', () => {
  it('is a no-op (and clears the retained request) if the element is no longer connected when a stale frame fires', async () => {
    const el = (await fixture(html`<lr-audio-visualizer></lr-audio-visualizer>`)) as LyraAudioVisualizer;
    el.remove();
    expect(el.isConnected).to.be.false;
    invokeDrawFrame(el, 0);
    expect(frameRequest(el) === undefined).to.be.true;
  });
});

describe('ambient amplitude branches not covered by idle/thinking tests', () => {
  it('listening/speaking is a fixed pulse under reduced motion and a time-varying sine otherwise', async () => {
    const el = (await fixture(html`<lr-audio-visualizer state="listening"></lr-audio-visualizer>`)) as LyraAudioVisualizer;
    const reducedAmps = ambientAmplitudes(el, 250, true);
    expect(new Set(reducedAmps).size).to.equal(1);
    expect(reducedAmps[0]).to.equal(0.3);

    const a1 = ambientAmplitudes(el, 0, false);
    const a2 = ambientAmplitudes(el, 500, false);
    expect(a1).to.not.deep.equal(a2); // sine-driven, changes over time

    const speaking = (await fixture(html`<lr-audio-visualizer state="speaking"></lr-audio-visualizer>`)) as LyraAudioVisualizer;
    expect(ambientAmplitudes(speaking, 100, true)[0]).to.equal(0.3);
  });

  it('uses WAVEFORM_SAMPLES (64) instead of bar-count for waveform mode', async () => {
    const el = (await fixture(
      html`<lr-audio-visualizer mode="waveform" bar-count="7"></lr-audio-visualizer>`,
    )) as LyraAudioVisualizer;
    const amps = ambientAmplitudes(el, 0, false);
    expect(amps).to.have.length(64);
  });

  it('the thinking sweep stays finite when bar-count=1 (n - 1 === 0 fallback)', async () => {
    const el = (await fixture(
      html`<lr-audio-visualizer state="thinking" bar-count="1"></lr-audio-visualizer>`,
    )) as LyraAudioVisualizer;
    const amps = ambientAmplitudes(el, 300, false);
    expect(amps).to.have.length(1);
    expect(Number.isFinite(amps[0])).to.be.true;
  });
});

describe('level-driven amplitude: waveform mode', () => {
  it('fills WAVEFORM_SAMPLES entries instead of bar-count when mode is waveform', async () => {
    const el = (await fixture(
      html`<lr-audio-visualizer mode="waveform" level="0.3"></lr-audio-visualizer>`,
    )) as LyraAudioVisualizer;
    const amps = (el as unknown as { currentAmplitudes: (nowMs: number) => number[] }).currentAmplitudes(0);
    expect(amps).to.have.length(64);
    expect(amps.every((a) => a === 0.3)).to.be.true;
  });
});

describe('owner-window runtime after adoption', () => {
  it('rebinds observers, media queries, animation frames, drawing state, and AudioContext to the current owner', async () => {
    const el = (await fixture(html`<lr-audio-visualizer></lr-audio-visualizer>`)) as LyraAudioVisualizer;
    const iframe = document.createElement('iframe');
    document.body.append(iframe);
    const frameWindow = iframe.contentWindow!;
    const frameDocument = iframe.contentDocument!;

    interface ResizeRecord {
      callback: ResizeObserverCallback;
      disconnected: boolean;
    }
    interface IntersectionRecord {
      callback: IntersectionObserverCallback;
      disconnected: boolean;
    }
    interface QueryRecord {
      media: string;
      listeners: Set<EventListenerOrEventListenerObject>;
      removedListeners: EventListenerOrEventListenerObject[];
      removals: number;
    }

    const resizeRecords: ResizeRecord[] = [];
    const intersectionRecords: IntersectionRecord[] = [];
    const queryRecords: QueryRecord[] = [];
    const frameCallbacks = new Map<number, FrameRequestCallback>();
    const canceledFrames: number[] = [];
    let nextFrameHandle = 1;
    let computedStyleCalls = 0;
    let audioContextCreations = 0;
    let audioContextCloses = 0;

    class FrameResizeObserver {
      readonly record: ResizeRecord;
      constructor(callback: ResizeObserverCallback) {
        this.record = { callback, disconnected: false };
        resizeRecords.push(this.record);
      }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {
        this.record.disconnected = true;
      }
    }

    class FrameIntersectionObserver {
      readonly record: IntersectionRecord;
      readonly root = null;
      readonly rootMargin = '0px';
      readonly thresholds = [0];
      constructor(callback: IntersectionObserverCallback) {
        this.record = { callback, disconnected: false };
        intersectionRecords.push(this.record);
      }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {
        this.record.disconnected = true;
      }
      takeRecords(): IntersectionObserverEntry[] {
        return [];
      }
    }

    class FrameAudioContext extends EventTarget {
      state: AudioContextState = 'suspended';
      constructor() {
        super();
        audioContextCreations++;
      }
      createMediaStreamSource(): { connect: () => void; disconnect: () => void } {
        return { connect: () => {}, disconnect: () => {} };
      }
      createAnalyser(): {
        fftSize: number;
        frequencyBinCount: number;
        getByteTimeDomainData: (data: Uint8Array) => void;
      } {
        return {
          fftSize: 256,
          frequencyBinCount: 8,
          getByteTimeDomainData: (data) => data.fill(128),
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
        audioContextCloses++;
        return Promise.resolve();
      }
    }

    const originals = {
      resizeObserver: frameWindow.ResizeObserver,
      intersectionObserver: frameWindow.IntersectionObserver,
      matchMedia: frameWindow.matchMedia,
      requestAnimationFrame: frameWindow.requestAnimationFrame,
      cancelAnimationFrame: frameWindow.cancelAnimationFrame,
      getComputedStyle: frameWindow.getComputedStyle,
      audioContext: Object.getOwnPropertyDescriptor(frameWindow, 'AudioContext'),
      devicePixelRatio: Object.getOwnPropertyDescriptor(frameWindow, 'devicePixelRatio'),
    };
    const realGetComputedStyle = frameWindow.getComputedStyle.bind(frameWindow);

    try {
      (frameWindow as unknown as { ResizeObserver: typeof ResizeObserver }).ResizeObserver =
        FrameResizeObserver as unknown as typeof ResizeObserver;
      (frameWindow as unknown as { IntersectionObserver: typeof IntersectionObserver }).IntersectionObserver =
        FrameIntersectionObserver as unknown as typeof IntersectionObserver;
      frameWindow.matchMedia = ((media: string) => {
        const record: QueryRecord = { media, listeners: new Set(), removedListeners: [], removals: 0 };
        queryRecords.push(record);
        return {
          media,
          matches: media === '(prefers-reduced-motion: reduce)',
          onchange: null,
          addEventListener: (_type: string, listener: EventListenerOrEventListenerObject) => {
            record.listeners.add(listener);
          },
          removeEventListener: (_type: string, listener: EventListenerOrEventListenerObject) => {
            if (record.listeners.delete(listener)) {
              record.removedListeners.push(listener);
              record.removals++;
            }
          },
          addListener: () => {},
          removeListener: () => {},
          dispatchEvent: () => true,
        } as MediaQueryList;
      }) as typeof frameWindow.matchMedia;
      frameWindow.requestAnimationFrame = ((callback: FrameRequestCallback) => {
        const handle = nextFrameHandle++;
        frameCallbacks.set(handle, callback);
        return handle;
      }) as typeof frameWindow.requestAnimationFrame;
      frameWindow.cancelAnimationFrame = ((handle: number) => {
        canceledFrames.push(handle);
        frameCallbacks.delete(handle);
      }) as typeof frameWindow.cancelAnimationFrame;
      frameWindow.getComputedStyle = ((element: Element, pseudo?: string | null) => {
        computedStyleCalls++;
        return realGetComputedStyle(element, pseudo);
      }) as typeof frameWindow.getComputedStyle;
      Object.defineProperty(frameWindow, 'AudioContext', {
        configurable: true,
        value: FrameAudioContext,
      });
      Object.defineProperty(frameWindow, 'devicePixelRatio', { configurable: true, value: 2 });

      frameDocument.adoptNode(el);
      frameDocument.body.append(el);
      await el.updateComplete;

      expect(resizeRecords.length).to.equal(1);
      expect(intersectionRecords.length).to.equal(1);
      expect(queryRecords.some((record) => record.media.includes('prefers-reduced-motion'))).to.be.true;
      expect(queryRecords.some((record) => record.media.includes('resolution: 2dppx'))).to.be.true;
      intersectionRecords[0]!.callback(
        [{ target: el, isIntersecting: true } as unknown as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
      expect(frameRequest(el)?.owner === frameWindow).to.equal(true);

      const staleResize = resizeRecords[0]!;
      const staleIntersection = intersectionRecords[0]!;
      const staleQueries = queryRecords.filter((record) => record.listeners.size > 0);
      expect(staleQueries.some((record) => record.media.includes('prefers-reduced-motion'))).to.be.true;
      expect(staleQueries.some((record) => record.media.includes('resolution: 2dppx'))).to.be.true;
      el.remove();
      expect(staleResize.disconnected).to.be.true;
      expect(staleIntersection.disconnected).to.be.true;
      expect(staleQueries.every((record) => record.removals === 1)).to.be.true;
      expect(queryRecords.every((record) => record.listeners.size === 0)).to.be.true;
      expect(canceledFrames).to.not.be.empty;

      frameDocument.body.append(el);
      await el.updateComplete;
      expect(resizeRecords.length).to.equal(2);
      expect(intersectionRecords.length).to.equal(2);
      cancelCurrentFrame(el);
      for (const record of staleQueries) {
        for (const listener of record.removedListeners) {
          if (typeof listener === 'function') listener.call(frameWindow, new Event('change'));
          else listener.handleEvent(new Event('change'));
        }
      }
      expect(frameRequest(el) === undefined).to.be.true;
      const priv = el as unknown as {
        hostSize?: { width: number; height: number };
        resolvedColors?: { active: string; quiet: string };
        draw: (nowMs: number) => void;
      };
      priv.hostSize = undefined;
      const activeIntersection = intersectionRecords[1]!;
      activeIntersection.callback(
        [{ target: el, isIntersecting: true } as unknown as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
      cancelCurrentFrame(el);
      staleResize.callback(
        [{ contentRect: { width: 999, height: 999 } } as unknown as ResizeObserverEntry],
        {} as ResizeObserver,
      );
      staleIntersection.callback(
        [{ target: el, isIntersecting: false } as unknown as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
      expect(priv.hostSize).to.be.undefined;
      expect(visibilityOf(el).visible).to.be.true;
      expect(frameRequest(el) === undefined).to.be.true;

      activeIntersection.callback(
        [{ target: el, isIntersecting: false } as unknown as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
      expect(visibilityOf(el).visible).to.be.false;
      expect(frameRequest(el) === undefined).to.be.true;
      activeIntersection.callback(
        [{ target: el, isIntersecting: true } as unknown as IntersectionObserverEntry],
        {} as IntersectionObserver,
      );
      expect(visibilityOf(el).visible).to.be.true;
      expect(frameRequest(el)?.owner === frameWindow).to.equal(true);
      cancelCurrentFrame(el);

      priv.hostSize = { width: 20, height: 10 };
      priv.resolvedColors = undefined;
      priv.draw(0);
      const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
      expect(canvas.width).to.equal(40);
      expect(canvas.height).to.equal(20);
      expect(computedStyleCalls).to.be.greaterThan(0);

      el.stream = usableAudioStream();
      await el.updateComplete;
      expect(audioContextCreations).to.equal(1);
      expect(frameRequest(el)?.owner === frameWindow).to.equal(true);

      el.remove();
      expect(frameCallbacks).to.be.empty;
      expect(audioContextCloses).to.equal(1);
    } finally {
      el.remove();
      (frameWindow as unknown as { ResizeObserver: typeof ResizeObserver }).ResizeObserver =
        originals.resizeObserver;
      (frameWindow as unknown as { IntersectionObserver: typeof IntersectionObserver }).IntersectionObserver =
        originals.intersectionObserver;
      frameWindow.matchMedia = originals.matchMedia;
      frameWindow.requestAnimationFrame = originals.requestAnimationFrame;
      frameWindow.cancelAnimationFrame = originals.cancelAnimationFrame;
      frameWindow.getComputedStyle = originals.getComputedStyle;
      restoreOwnProperty(frameWindow, 'AudioContext', originals.audioContext);
      if (originals.devicePixelRatio) {
        Object.defineProperty(frameWindow, 'devicePixelRatio', originals.devicePixelRatio);
      }
      iframe.remove();
    }
  });
});

describe('resolveColors()', () => {
  it('inherits public color and duration hooks from an ancestor', async () => {
    const wrapper = await fixture(html`
      <div style="--lr-audio-visualizer-color: rgb(1, 2, 3); --lr-audio-visualizer-quiet-color: rgb(4, 5, 6); --lr-audio-visualizer-ambient-duration: 700ms;">
        <lr-audio-visualizer></lr-audio-visualizer>
      </div>
    `);
    const el = wrapper.querySelector('lr-audio-visualizer') as LyraAudioVisualizer;
    const internals = el as unknown as {
      resolveColors: () => { active: string; quiet: string };
      resolveAmbientDuration: () => number;
    };
    expect(internals.resolveColors()).to.deep.equal({ active: 'rgb(1, 2, 3)', quiet: 'rgb(4, 5, 6)' });
    expect(internals.resolveAmbientDuration()).to.equal(700);
  });

  it('picks up custom-property overrides instead of falling back to the hardcoded defaults', async () => {
    const el = (await fixture(html`
      <lr-audio-visualizer
        style="--lr-audio-visualizer-color: rgb(1, 2, 3); --lr-audio-visualizer-quiet-color: rgb(4, 5, 6);"
      ></lr-audio-visualizer>
    `)) as LyraAudioVisualizer;
    const colors = (
      el as unknown as { resolveColors: () => { active: string; quiet: string } }
    ).resolveColors();
    expect(colors.active).to.equal('rgb(1, 2, 3)');
    expect(colors.quiet).to.equal('rgb(4, 5, 6)');
  });

  it('materializes currentColor before assigning it to the canvas context', async () => {
    const el = (await fixture(html`
      <lr-audio-visualizer
        state="thinking"
        bar-count="1"
        style="color: rgb(10, 20, 30); --lr-audio-visualizer-color: currentColor; --lr-audio-visualizer-quiet-color: currentColor;"
      ></lr-audio-visualizer>
    `)) as LyraAudioVisualizer;
    const priv = el as unknown as {
      hostSize?: { width: number; height: number };
      resolveColors: () => { active: string; quiet: string };
      resolvedColors?: { active: string; quiet: string };
      draw: (nowMs: number) => void;
    };

    const colors = priv.resolveColors();
    expect(colors).to.deep.equal({ active: 'rgb(10, 20, 30)', quiet: 'rgb(10, 20, 30)' });
    priv.hostSize = { width: 40, height: 48 };
    priv.resolvedColors = undefined;
    priv.draw(0);
    const ctx = (el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement).getContext('2d')!;
    expect(ctx.fillStyle).to.equal('#0a141e');
    expect(ctx.strokeStyle).to.equal('#0a141e');
  });

  it('falls back to the hardcoded defaults when the custom properties resolve empty', async () => {
    // Both public hooks and their private token-backed defaults are empty only in an incomplete
    // style environment. Stubbing getComputedStyle() exercises the final canvas-safe fallback.
    const el = (await fixture(html`<lr-audio-visualizer></lr-audio-visualizer>`)) as LyraAudioVisualizer;
    const original = window.getComputedStyle;
    window.getComputedStyle = (() => ({
      getPropertyValue: () => '',
    })) as unknown as typeof window.getComputedStyle;
    try {
      const colors = (
        el as unknown as { resolveColors: () => { active: string; quiet: string } }
      ).resolveColors();
      // The opaque literal fallbacks resolve without a probe, in their computed rgb() form.
      expect(colors.active).to.equal('rgb(9, 105, 218)');
      expect(colors.quiet).to.equal('rgb(221, 244, 255)');
    } finally {
      window.getComputedStyle = original;
    }
  });

  it('uses the token-backed ambient duration when the public hook is empty', async () => {
    const el = (await fixture(html`
      <lr-audio-visualizer
        style="--lr-audio-visualizer-ambient-duration: ; --_lr-audio-visualizer-ambient-duration-default: 2.5s"
      ></lr-audio-visualizer>
    `)) as LyraAudioVisualizer;
    const duration = (
      el as unknown as { resolveAmbientDuration(): number }
    ).resolveAmbientDuration();
    expect(duration).to.equal(2500);
  });
});

// Round-tripping a raw token value (hex, or the hex canvas.fillStyle normalizes to) through a real
// element's backgroundColor normalizes it to rgb(), so it is directly comparable with any other
// computed colour string -- mirrors dialog.test.ts's toComputedColor().
function toComputedColor(rawColorValue: string): string {
  const probe = document.createElement('div');
  probe.style.backgroundColor = rawColorValue;
  document.body.append(probe);
  try {
    return getComputedStyle(probe).backgroundColor;
  } finally {
    probe.remove();
  }
}

function relativeLuminance(color: string): number {
  const channels = /^rgba?\((\d+),\s*(\d+),\s*(\d+)/u.exec(color);
  if (!channels) throw new Error(`unparseable computed colour: ${color}`);
  const rgb = [1, 2, 3].map((index) => {
    const channel = Number(channels[index]!) / 255;
    return channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  const r = rgb[0]!;
  const g = rgb[1]!;
  const b = rgb[2]!;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(a: string, b: string): number {
  const values = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  const lighter = values[0]!;
  const darker = values[1]!;
  return (lighter + 0.05) / (darker + 0.05);
}

describe('idle-state bar-fill contrast (WCAG 1.4.11 non-text contrast, >= 3:1)', () => {
  // The idle bars paint with the "quiet" colour (draw()'s `active` is false: no stream, no level,
  // and state !== listening/thinking/speaking). Forcing hostSize + a synchronous draw() reads the
  // exact colour real usage paints, instead of re-deriving it from stylesheet text.
  async function idleBarFillContrast(dark: boolean): Promise<number> {
    const el = (await fixture(
      dark
        ? html`<lr-audio-visualizer state="idle" data-lr-theme="dark"></lr-audio-visualizer>`
        : html`<lr-audio-visualizer state="idle"></lr-audio-visualizer>`,
    )) as LyraAudioVisualizer;
    const priv = el as unknown as {
      hostSize?: { width: number; height: number };
      resolvedColors?: { active: string; quiet: string };
      draw: (nowMs: number) => void;
    };
    priv.hostSize = { width: 200, height: 48 };
    priv.resolvedColors = undefined;
    priv.draw(0);
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    const ctx = canvas.getContext('2d')!;
    const barFill = toComputedColor(ctx.fillStyle as string);
    const background = toComputedColor(getComputedStyle(el).getPropertyValue('--lr-color-surface').trim());
    return contrastRatio(barFill, background);
  }

  it('meets the minimum against the page surface in light theme', async () => {
    const ratio = await idleBarFillContrast(false);
    expect(ratio, `computed contrast ratio was ${ratio.toFixed(3)}:1`).to.be.at.least(3);
  });

  it('meets the minimum against the page surface in dark theme', async () => {
    const ratio = await idleBarFillContrast(true);
    expect(ratio, `computed contrast ratio was ${ratio.toFixed(3)}:1`).to.be.at.least(3);
  });
});

describe('waveform draw with a single sample (division-by-zero guard)', () => {
  class SingleSampleAudioContext extends EventTarget {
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
        fftSize: 2048,
        frequencyBinCount: 1,
        getByteTimeDomainData: (arr: Uint8Array) => {
          arr[0] = 200;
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

  it('does not divide by zero when the waveform has exactly one sample', async () => {
    const restoreAudioContext = replaceOwnProperty(window, 'AudioContext', SingleSampleAudioContext);
    try {
      const el = (await fixture(
        html`<lr-audio-visualizer mode="waveform"></lr-audio-visualizer>`,
      )) as LyraAudioVisualizer;
      el.stream = usableAudioStream();
      await el.updateComplete;
      expect(() => (el as unknown as { draw: (nowMs: number) => void }).draw(0)).to.not.throw();
    } finally {
      restoreAudioContext();
    }
  });
});

describe('draw() defensive branches', () => {
  it('no-ops if the canvas is not yet in the render root (e.g. called before the first render)', () => {
    const el = document.createElement('lr-audio-visualizer') as LyraAudioVisualizer;
    expect(() => (el as unknown as { draw: (nowMs: number) => void }).draw(0)).to.not.throw();
  });

  it('no-ops if acquiring the 2D context fails', async () => {
    const el = (await fixture(html`<lr-audio-visualizer></lr-audio-visualizer>`)) as LyraAudioVisualizer;
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    (canvas as unknown as { getContext: () => null }).getContext = () => null;
    expect(() => (el as unknown as { draw: (nowMs: number) => void }).draw(0)).to.not.throw();
  });

  it('falls back to a 48px height when the measured host size has zero height', async () => {
    const el = (await fixture(html`<lr-audio-visualizer></lr-audio-visualizer>`)) as LyraAudioVisualizer;
    const priv = el as unknown as {
      hostSize?: { width: number; height: number };
      draw: (nowMs: number) => void;
    };
    priv.hostSize = { width: 100, height: 0 };
    expect(() => priv.draw(0)).to.not.throw();
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    const dpr = window.devicePixelRatio || 1;
    expect(canvas.height).to.equal(Math.floor(48 * dpr));
  });

  it('falls back to devicePixelRatio=1 when window.devicePixelRatio is unavailable', async () => {
    const el = (await fixture(html`<lr-audio-visualizer></lr-audio-visualizer>`)) as LyraAudioVisualizer;
    const original = window.devicePixelRatio;
    (window as unknown as { devicePixelRatio: number }).devicePixelRatio = 0;
    try {
      const priv = el as unknown as {
        hostSize?: { width: number; height: number };
        draw: (nowMs: number) => void;
      };
      priv.hostSize = { width: 100, height: 50 };
      priv.draw(0);
      const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
      expect(canvas.width).to.equal(100); // dpr fell back to 1, so the backing store matches CSS size
      expect(canvas.height).to.equal(50);
    } finally {
      (window as unknown as { devicePixelRatio: number }).devicePixelRatio = original;
    }
  });

  it('draws the waveform mode path (lineWidth/stroked path) without throwing', async () => {
    const el = (await fixture(html`<lr-audio-visualizer mode="waveform"></lr-audio-visualizer>`)) as LyraAudioVisualizer;
    expect(() => (el as unknown as { draw: (nowMs: number) => void }).draw(0)).to.not.throw();
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    expect(canvas.width).to.be.greaterThan(0);
  });

  it('fits all 64 supported bars in wide and compact drawing surfaces', async () => {
    const el = (await fixture(
      html`<lr-audio-visualizer bar-count="64" level="0.5"></lr-audio-visualizer>`,
    )) as LyraAudioVisualizer;
    const priv = el as unknown as {
      hostSize?: { width: number; height: number };
      draw: (nowMs: number) => void;
    };
    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    const ctx = canvas.getContext('2d')!;
    const originalFillRect = ctx.fillRect.bind(ctx);
    const rects: Array<{ x: number; width: number }> = [];
    ctx.fillRect = ((x: number, y: number, width: number, height: number) => {
      rects.push({ x, width });
      originalFillRect(x, y, width, height);
    }) as typeof ctx.fillRect;

    try {
      for (const width of [320, 80]) {
        priv.hostSize = { width, height: 48 };
        rects.length = 0;
        priv.draw(0);
        expect(rects, `${width}px`).to.have.length(64);
        expect(Math.max(...rects.map((rect) => rect.x + rect.width))).to.be.closeTo(width, 0.01);
        expect(rects[1]!.x - rects[0]!.width).to.be.greaterThan(0);
      }
    } finally {
      ctx.fillRect = originalFillRect;
    }
  });

  it('uses the active color while thinking', async () => {
    const el = (await fixture(
      html`<lr-audio-visualizer state="thinking" bar-count="1"></lr-audio-visualizer>`,
    )) as LyraAudioVisualizer;
    const priv = el as unknown as {
      hostSize?: { width: number; height: number };
      resolvedColors?: { active: string; quiet: string };
      draw: (nowMs: number) => void;
    };
    priv.hostSize = { width: 40, height: 48 };
    priv.resolvedColors = { active: 'rgb(1, 2, 3)', quiet: 'rgb(4, 5, 6)' };
    priv.draw(0);

    const ctx = (el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement).getContext('2d')!;
    expect(ctx.fillStyle).to.equal('#010203');
  });

  for (const mode of ['waveform', 'bars'] as const) {
    it(`keeps every ${mode} canvas coordinate finite and bounded with MAX_VALUE gain while leaving visible output`, async () => {
      const el = (await fixture(html`
        <lr-audio-visualizer mode=${mode} level="1" .gain=${Number.MAX_VALUE}></lr-audio-visualizer>
      `)) as LyraAudioVisualizer;
      const priv = el as unknown as {
        hostSize?: { width: number; height: number };
        draw: (nowMs: number) => void;
      };
      priv.hostSize = { width: 40, height: 20 };
      const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
      const ctx = canvas.getContext('2d')!;
      const coordinates: number[][] = [];
      const originalMoveTo = ctx.moveTo.bind(ctx);
      const originalLineTo = ctx.lineTo.bind(ctx);
      const originalFillRect = ctx.fillRect.bind(ctx);
      ctx.moveTo = ((x: number, y: number) => {
        coordinates.push([x, y]);
        originalMoveTo(x, y);
      }) as typeof ctx.moveTo;
      ctx.lineTo = ((x: number, y: number) => {
        coordinates.push([x, y]);
        originalLineTo(x, y);
      }) as typeof ctx.lineTo;
      ctx.fillRect = ((x: number, y: number, width: number, height: number) => {
        coordinates.push([x, y, width, height]);
        originalFillRect(x, y, width, height);
      }) as typeof ctx.fillRect;
      try {
        priv.draw(0);
        expect(coordinates.length).to.be.greaterThan(0);
        expect(coordinates.every((values) => values.every(Number.isFinite))).to.be.true;
        expect(coordinates.every((values) => values.every((value) => value >= 0 && value <= 40))).to.be.true;
        const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        expect(Array.from(pixels).some((value, index) => index % 4 === 3 && value > 0)).to.be.true;
      } finally {
        ctx.moveTo = originalMoveTo;
        ctx.lineTo = originalLineTo;
        ctx.fillRect = originalFillRect;
      }
    });
  }
});
