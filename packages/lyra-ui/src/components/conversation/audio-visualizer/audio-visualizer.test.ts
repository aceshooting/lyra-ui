import { fixture, expect, html, aTimeout, waitUntil } from '@open-wc/testing';
import { LitElement, type PropertyValues } from 'lit';
import '../../lr-audio-visualizer.js';
import type { LyraAudioVisualizer } from '../../lr-audio-visualizer.js';
import { nextFrame } from '../../../../test/frames.js';

interface TestOwnedAnimationFrame {
  readonly pending: boolean;
  readonly owner?: Window;
  readonly handle?: number;
  cancel(): void;
}

function frameRequest(el: LyraAudioVisualizer): TestOwnedAnimationFrame | undefined {
  const request = (el as unknown as { drawFrameRequest: TestOwnedAnimationFrame }).drawFrameRequest;
  return request.pending ? request : undefined;
}

function frameHandle(el: LyraAudioVisualizer): number | undefined {
  return frameRequest(el)?.handle;
}

function cancelCurrentFrame(el: LyraAudioVisualizer): void {
  (el as unknown as { drawFrameRequest: TestOwnedAnimationFrame }).drawFrameRequest.cancel();
}

function invokeDrawFrame(el: LyraAudioVisualizer, nowMs: number): void {
  const priv = el as unknown as {
    drawFrameRequest: TestOwnedAnimationFrame;
    drawFrame: (nowMs: number) => void;
  };
  // A delivered OwnedFrame callback has already cleared its pending handle.
  priv.drawFrameRequest.cancel();
  priv.drawFrame(nowMs);
}

function ambientAmplitudes(el: LyraAudioVisualizer, nowMs: number, reduced: boolean): number[] {
  return (
    el as unknown as { ambientAmplitudes: (nowMs: number, reduced: boolean) => number[] }
  ).ambientAmplitudes(nowMs, reduced).slice();
}

function visibilityOf(el: LyraAudioVisualizer): { readonly visible: boolean; readonly known: boolean } {
  return (el as unknown as { visibility: { visible: boolean; known: boolean } }).visibility;
}

async function setDisplayed(el: LyraAudioVisualizer, displayed: boolean): Promise<void> {
  el.style.display = displayed ? '' : 'none';
  await waitUntil(() => visibilityOf(el).visible === displayed);
}

function waitFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}

function usableAudioStream(): MediaStream {
  return {
    getAudioTracks: () => [{ readyState: 'live' } as MediaStreamTrack],
  } as MediaStream;
}

function restoreOwnProperty(
  target: object,
  name: PropertyKey,
  descriptor: PropertyDescriptor | undefined,
): void {
  if (descriptor) Object.defineProperty(target, name, descriptor);
  else delete (target as Record<PropertyKey, unknown>)[name];
}

function replaceOwnProperty(target: object, name: PropertyKey, value: unknown): () => void {
  const descriptor = Object.getOwnPropertyDescriptor(target, name);
  Object.defineProperty(target, name, { configurable: true, writable: true, value });
  return () => restoreOwnProperty(target, name, descriptor);
}

/** Waits until no frame has been scheduled for two consecutive frames (mirrors the `settle` helper
 *  used by the draw-loop-scheduling tests below), or gives up after `frames` frames. */
async function settleRaf(el: LyraAudioVisualizer, frames = 20): Promise<void> {
  for (let i = 0; i < frames; i++) {
    await waitFrame();
    if (frameHandle(el) === undefined) {
      await waitFrame();
      if (frameHandle(el) === undefined) return;
    }
  }
}

/** Forces `prefersReducedMotion()` (internal/motion.ts) to report `true` for the duration of the
 *  callback, using the same "replace window.matchMedia entirely" technique as motion.test.ts. */
async function withForcedReducedMotion(fn: () => Promise<void>): Promise<void> {
  const original = window.matchMedia;
  window.matchMedia = (query: string) => {
    const nativeQuery = original.call(window, query);
    return new Proxy(nativeQuery, {
      get(target, property) {
        if (property === 'matches') return query === '(prefers-reduced-motion: reduce)';
        const value = Reflect.get(target, property, target);
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
  };
  try {
    await fn();
  } finally {
    window.matchMedia = original;
  }
}

it('defaults to state=idle, mode=bars, bar-count=5, gain=1, level=null, stream=null', async () => {
  const el = (await fixture(html`<lr-audio-visualizer></lr-audio-visualizer>`)) as LyraAudioVisualizer;
  expect(el.state).to.equal('idle');
  expect(el.mode).to.equal('bars');
  expect(el.barCount).to.equal(5);
  expect(el.gain).to.equal(1);
  expect(el.level).to.be.null;
  expect(el.stream).to.be.null;
});

it('normalizes invalid state/mode attribute and direct-property writes to their defaults', async () => {
  const el = (await fixture(html`
    <lr-audio-visualizer state="unknown" mode="unknown"></lr-audio-visualizer>
  `)) as LyraAudioVisualizer;
  expect(el.state).to.equal('idle');
  expect(el.mode).to.equal('bars');
  (el as unknown as { state: string; mode: string }).state = 'invalid';
  (el as unknown as { state: string; mode: string }).mode = 'invalid';
  await el.updateComplete;
  expect(el.state).to.equal('idle');
  expect(el.mode).to.equal('bars');
  expect(el.getAttribute('state')).to.equal('idle');
  expect(el.getAttribute('mode')).to.equal('bars');
});

it('chains willUpdate() to super.willUpdate() so a mixin layered under LyraElement would still run', async () => {
  // No shared mixin actually overrides willUpdate() today, so the only way to prove the chain is
  // live (rather than grepping source text for the call) is to patch the base-class hook itself --
  // the exact hook a future mixin would extend -- and confirm it actually fires.
  const hadOwn = Object.prototype.hasOwnProperty.call(LitElement.prototype, 'willUpdate');
  const original = (LitElement.prototype as unknown as { willUpdate?: (changed: PropertyValues) => void })
    .willUpdate;
  let called = false;
  (LitElement.prototype as unknown as { willUpdate: (changed: PropertyValues) => void }).willUpdate = function (
    this: LitElement,
    changed: PropertyValues,
  ) {
    called = true;
    original?.call(this, changed);
  };
  try {
    const el = (await fixture(html`<lr-audio-visualizer></lr-audio-visualizer>`)) as LyraAudioVisualizer;
    await el.updateComplete;
    expect(called).to.be.true;
  } finally {
    if (hadOwn) {
      (LitElement.prototype as unknown as { willUpdate: unknown }).willUpdate = original;
    } else {
      delete (LitElement.prototype as unknown as { willUpdate?: unknown }).willUpdate;
    }
  }
});

it('renders an aria-hidden canvas inside a role="img" host with an auto-generated aria-label', async () => {
  const el = (await fixture(html`<lr-audio-visualizer state="listening"></lr-audio-visualizer>`)) as LyraAudioVisualizer;
  expect(el.getAttribute('role')).to.equal('img');
  expect(el.getAttribute('aria-label')).to.equal('Voice activity: Listening');
  const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
  expect((canvas) != null).to.equal(true);
  expect(canvas.getAttribute('aria-hidden')).to.equal('true');
});

it('updates the auto-generated aria-label as state changes', async () => {
  const el = (await fixture(html`<lr-audio-visualizer></lr-audio-visualizer>`)) as LyraAudioVisualizer;
  expect(el.getAttribute('aria-label')).to.equal('Voice activity: Idle');
  el.state = 'thinking';
  await el.updateComplete;
  expect(el.getAttribute('aria-label')).to.equal('Voice activity: Thinking');
  el.state = 'speaking';
  await el.updateComplete;
  expect(el.getAttribute('aria-label')).to.equal('Voice activity: Speaking');
});

it('lets an author-supplied role/aria-label win, and lets the label prop override the auto-generated one', async () => {
  const el = (await fixture(
    html`<lr-audio-visualizer role="presentation" aria-label="Custom"></lr-audio-visualizer>`,
  )) as LyraAudioVisualizer;
  expect(el.getAttribute('role')).to.equal('presentation');
  expect(el.getAttribute('aria-label')).to.equal('Custom');

  const withLabelProp = (await fixture(
    html`<lr-audio-visualizer label="On air"></lr-audio-visualizer>`,
  )) as LyraAudioVisualizer;
  expect(withLabelProp.getAttribute('aria-label')).to.equal('On air');
});

it('uses the localized default label when label is omitted', async () => {
  const el = (await fixture(html`<lr-audio-visualizer></lr-audio-visualizer>`)) as LyraAudioVisualizer;
  expect(el.getAttribute('aria-label')).to.equal('Voice activity: Idle');
});

it('reads back an omitted label as undefined, not the empty string', async () => {
  const el = (await fixture(html`<lr-audio-visualizer></lr-audio-visualizer>`)) as LyraAudioVisualizer;
  expect(el.label).to.equal(undefined);
});

it('suppresses the localized default label when label is explicitly empty', async () => {
  const el = (await fixture(
    html`<lr-audio-visualizer label=""></lr-audio-visualizer>`,
  )) as LyraAudioVisualizer;
  expect(el.getAttribute('aria-label')).to.equal('');
  el.state = 'speaking';
  await el.updateComplete;
  expect(el.getAttribute('aria-label')).to.equal('');
});

it('preserves an explicitly empty aria-label across state changes', async () => {
  const el = (await fixture(
    html`<lr-audio-visualizer aria-label=""></lr-audio-visualizer>`,
  )) as LyraAudioVisualizer;
  expect(el.getAttribute('aria-label')).to.equal('');
  el.state = 'speaking';
  await el.updateComplete;
  expect(el.getAttribute('aria-label')).to.equal('');
});

it('preserves a role supplied after mount across later reactive updates', async () => {
  const el = (await fixture(html`<lr-audio-visualizer></lr-audio-visualizer>`)) as LyraAudioVisualizer;
  expect(el.getAttribute('role')).to.equal('img');

  el.setAttribute('role', 'presentation');
  el.state = 'thinking';
  await el.updateComplete;

  expect(el.getAttribute('role')).to.equal('presentation');
});

it('restores the default image role immediately when an authored role changes or is removed, including after reconnect', async () => {
  const el = (await fixture(html`<lr-audio-visualizer></lr-audio-visualizer>`)) as LyraAudioVisualizer;
  expect(el.getAttribute('role')).to.equal('img');

  el.setAttribute('role', 'presentation');
  expect(el.getAttribute('role')).to.equal('presentation');
  el.setAttribute('role', 'status');
  expect(el.getAttribute('role')).to.equal('status');

  // No reactive property update is involved: removing the authored role must synchronously restore
  // the host's default semantics rather than waiting for an unrelated state change.
  el.removeAttribute('role');
  expect(el.getAttribute('role')).to.equal('img');

  const parent = el.parentElement!;
  el.remove();
  parent.append(el);
  expect(el.getAttribute('role')).to.equal('img');
});

it('clamps bar-count to [1, 64]', async () => {
  const tooLow = (await fixture(html`<lr-audio-visualizer bar-count="0"></lr-audio-visualizer>`)) as LyraAudioVisualizer;
  expect((tooLow as unknown as { effectiveBarCount: number }).effectiveBarCount).to.equal(1);
  const tooHigh = (await fixture(
    html`<lr-audio-visualizer bar-count="500"></lr-audio-visualizer>`,
  )) as LyraAudioVisualizer;
  expect((tooHigh as unknown as { effectiveBarCount: number }).effectiveBarCount).to.equal(64);
  const fine = (await fixture(html`<lr-audio-visualizer bar-count="12"></lr-audio-visualizer>`)) as LyraAudioVisualizer;
  expect((fine as unknown as { effectiveBarCount: number }).effectiveBarCount).to.equal(12);
});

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

it('is accessible', async () => {
  const el = (await fixture(html`<lr-audio-visualizer state="listening"></lr-audio-visualizer>`)) as LyraAudioVisualizer;
  await expect(el).to.be.accessible();
});

it('localizes the auto-generated aria-label via this.localize()', async () => {
  const el = (await fixture(html`
    <lr-audio-visualizer
      state="speaking"
      .strings=${{ audioVisualizerLabel: 'Activité vocale : {state}', audioVisualizerSpeaking: 'Parle' }}
    ></lr-audio-visualizer>
  `)) as LyraAudioVisualizer;
  expect(el.getAttribute('aria-label')).to.equal('Activité vocale : Parle');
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

it('fails closed when a media stream throws while exposing its audio tracks', async () => {
  const el = (await fixture(html`<lr-audio-visualizer></lr-audio-visualizer>`)) as LyraAudioVisualizer;
  const hostileStream = {
    getAudioTracks(): never {
      throw new DOMException('Track access failed', 'InvalidStateError');
    },
  };

  expect(() => {
    el.stream = hostileStream as unknown as MediaStream;
  }).to.not.throw();
  await el.updateComplete;
  expect((el as unknown as { analyser?: AnalyserNode }).analyser).to.equal(undefined);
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

  it('fits all 64 supported bars inside a 320px drawing surface', async () => {
    const el = (await fixture(
      html`<lr-audio-visualizer bar-count="64" level="0.5"></lr-audio-visualizer>`,
    )) as LyraAudioVisualizer;
    const priv = el as unknown as {
      hostSize?: { width: number; height: number };
      draw: (nowMs: number) => void;
    };
    priv.hostSize = { width: 320, height: 48 };

    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    const ctx = canvas.getContext('2d')!;
    const originalFillRect = ctx.fillRect.bind(ctx);
    const rects: Array<{ x: number; width: number }> = [];
    ctx.fillRect = ((x: number, y: number, width: number, height: number) => {
      rects.push({ x, width });
      originalFillRect(x, y, width, height);
    }) as typeof ctx.fillRect;

    priv.draw(0);

    expect(rects).to.have.length(64);
    expect(Math.max(...rects.map((rect) => rect.x + rect.width))).to.be.at.most(320);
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

it('reads the reduced-motion preference on change, not on every animation frame', async () => {
  const el = (await fixture(html`<lr-audio-visualizer state="thinking"></lr-audio-visualizer>`)) as LyraAudioVisualizer;
  await waitFrame();
  const matchMedia = window.matchMedia;
  let calls = 0;
  window.matchMedia = ((query: string) => {
    calls += 1;
    return matchMedia.call(window, query);
  }) as typeof window.matchMedia;
  try {
    await waitFrame();
    await waitFrame();
    await waitFrame();
  } finally {
    window.matchMedia = matchMedia;
  }
  expect(frameHandle(el)).to.not.be.undefined;
  expect(calls).to.equal(0);
});

it('reads the reduced-motion preference once, not per drawn frame', async () => {
  const el = (await fixture(html`<lr-audio-visualizer state="listening"></lr-audio-visualizer>`)) as LyraAudioVisualizer;
  await settleRaf(el, 2);
  const original = window.matchMedia;
  let reads = 0;
  window.matchMedia = ((query: string) => {
    if (query.includes('prefers-reduced-motion')) reads += 1;
    return original.call(window, query);
  }) as typeof window.matchMedia;
  try {
    for (let frame = 0; frame < 5; frame++) invokeDrawFrame(el, 1000 + frame * 40);
  } finally {
    window.matchMedia = original;
  }
  expect(reads, 'cached preference, refreshed only by the media listener').to.equal(0);
});

it('falls back to a localized name for whitespace-only overrides', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-audio-visualizer']>(html`<lr-audio-visualizer
    aria-label="  " label="   " .strings=${{ audioVisualizerLabel: 'Localized name' }}></lr-audio-visualizer>`);
  expect(el.getAttribute('aria-label')).to.equal('Localized name');
  el.setAttribute('aria-label', '  Named control  ');
  await el.updateComplete;
  expect(el.getAttribute('aria-label')?.trim()).to.equal('Named control');
});

it('continues painting if a resolution media query cannot be created', async () => {
  const original = window.matchMedia;
  window.matchMedia = query => {
    if (query.startsWith('(resolution:')) throw new Error('Resolution queries unavailable');
    return original.call(window, query);
  };
  try {
    const el = await fixture<LyraAudioVisualizer>(html`<lr-audio-visualizer style="width:120px" level="1"></lr-audio-visualizer>`);
    await waitUntil(() => el.shadowRoot!.querySelector('canvas')!.style.width === '120px');
  } finally { window.matchMedia = original; }
});

it('restores its default for blank level and honors explicit numbers', async () => {
  const el = await fixture<HTMLElementTagNameMap['lr-audio-visualizer']>(html`<lr-audio-visualizer level=" "></lr-audio-visualizer>`);
  expect(el.level).to.equal(null);
  el.setAttribute('level', '0');
  await el.updateComplete;
  expect(el.level).to.equal(0);
  el.removeAttribute('level');
  await el.updateComplete;
  expect(el.level).to.equal(null);
});

it('reuses amplitude storage across successive samples', async () => {
  const el = await fixture<LyraAudioVisualizer>(html`<lr-audio-visualizer state="thinking"></lr-audio-visualizer>`);
  const samples = el as unknown as { currentAmplitudes(time: number): number[] };
  const first = samples.currentAmplitudes(0);
  expect(samples.currentAmplitudes(100) === first).to.equal(true);
  el.level = 0.7;
  expect(samples.currentAmplitudes(200) === first).to.equal(true);
  expect(first.every(value => value === 0.7)).to.equal(true);
});

it('keeps the declared default for a blank numeric attribute instead of coercing it to 0', async () => {
  const el = await fixture(html`<lr-audio-visualizer level="" bar-count="" gain=""></lr-audio-visualizer>`);
  const props = el as unknown as Record<string, unknown>;
  expect(['level', 'barCount', 'gain'].map((key) => props[key])).to.deep.equal([null, 5, 1]);
});

it('drops the img role while the accessible name is empty and restores it when a name returns', async () => {
  const el = (await fixture(html`<lr-audio-visualizer label=""></lr-audio-visualizer>`)) as LyraAudioVisualizer;
  expect(el.getAttribute('role')).to.equal('presentation');
  el.label = 'Mic level';
  await el.updateComplete;
  expect(el.getAttribute('role')).to.equal('img');
  expect(el.getAttribute('aria-label')).to.equal('Mic level');
});

it('paints the first reduced-motion ambient frame immediately even when nowMs < 500', async () => {
  await withForcedReducedMotion(async () => {
    const el = (await fixture(html`<lr-audio-visualizer state="idle"></lr-audio-visualizer>`)) as LyraAudioVisualizer;
    await waitUntil(() => visibilityOf(el).visible);
    cancelCurrentFrame(el);
    const priv = el as unknown as { lastAmbientDrawMs: number };
    priv.lastAmbientDrawMs = Number.NEGATIVE_INFINITY;
    invokeDrawFrame(el, 12);
    expect(priv.lastAmbientDrawMs).to.equal(12);
    // Subsequent draw within 500ms is throttled.
    cancelCurrentFrame(el);
    invokeDrawFrame(el, 200);
    expect(priv.lastAmbientDrawMs).to.equal(12);
  });
});

it('wires stream once on mount, updates fftSize in place on mode change, and disconnects prior source on failure', async () => {
  let sourceConstructions = 0;
  let priorDisconnects = 0;
  let shouldThrow = false;
  let createdAnalyser: { fftSize: number; frequencyBinCount: number; getByteTimeDomainData: () => void } | undefined;

  class TrackingAudioContext extends EventTarget {
    state: 'suspended' | 'running' | 'closed' = 'running';
    createMediaStreamSource(_stream: unknown): { connect: () => void; disconnect: () => void } {
      if (shouldThrow) throw new DOMException('Broken stream', 'InvalidStateError');
      sourceConstructions += 1;
      const isFirst = sourceConstructions === 1;
      return {
        connect: () => {},
        disconnect: () => {
          if (isFirst) priorDisconnects += 1;
        },
      };
    }
    createAnalyser(): { fftSize: number; frequencyBinCount: number; getByteTimeDomainData: () => void } {
      createdAnalyser = {
        fftSize: 256,
        get frequencyBinCount() {
          return this.fftSize / 2;
        },
        getByteTimeDomainData: () => {},
      };
      return createdAnalyser;
    }
    resume(): Promise<void> {
      this.state = 'running';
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

  const restoreAudioContext = replaceOwnProperty(window, 'AudioContext', TrackingAudioContext);
  try {
    const streamA = usableAudioStream();
    const el = document.createElement('lr-audio-visualizer') as LyraAudioVisualizer;
    el.stream = streamA;
    document.body.append(el);
    try {
      await el.updateComplete;
      expect(sourceConstructions).to.equal(1);
      expect(createdAnalyser?.fftSize).to.equal(256);

      el.mode = 'waveform';
      await el.updateComplete;
      expect(sourceConstructions).to.equal(1);
      expect(createdAnalyser?.fftSize).to.equal(2048);

      shouldThrow = true;
      el.stream = usableAudioStream();
      await el.updateComplete;
      expect(priorDisconnects).to.equal(1);
    } finally {
      el.remove();
    }
  } finally {
    restoreAudioContext();
  }
});

it('clamps extreme devicePixelRatio and keeps backing store dimensions at least 1px', async () => {
  const el = (await fixture(html`<lr-audio-visualizer></lr-audio-visualizer>`)) as LyraAudioVisualizer;
  const original = window.devicePixelRatio;
  const priv = el as unknown as {
    hostSize?: { width: number; height: number };
    draw: (nowMs: number) => void;
  };
  const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
  try {
    (window as unknown as { devicePixelRatio: number }).devicePixelRatio = 0.5;
    priv.hostSize = { width: 1, height: 1 };
    priv.draw(0);
    expect(canvas.width).to.equal(1);
    expect(canvas.height).to.equal(1);

    (window as unknown as { devicePixelRatio: number }).devicePixelRatio = 10;
    priv.hostSize = { width: 10, height: 10 };
    priv.draw(0);
    expect(canvas.width).to.equal(40);
    expect(canvas.height).to.equal(40);
  } finally {
    (window as unknown as { devicePixelRatio: number }).devicePixelRatio = original;
  }
});

it('repairs invalid state and mode attributes written post-mount while already at their defaults', async () => {
  const el = await fixture<LyraAudioVisualizer>(html`<lr-audio-visualizer></lr-audio-visualizer>`);
  expect(el.state).to.equal('idle');
  expect(el.mode).to.equal('bars');

  el.setAttribute('state', 'invalid');
  el.setAttribute('mode', 'invalid');
  await el.updateComplete;

  expect(el.state).to.equal('idle');
  expect(el.mode).to.equal('bars');
  expect(el.getAttribute('state')).to.equal('idle');
  expect(el.getAttribute('mode')).to.equal('bars');
});

it('tears down existing watchers before re-creating them on repeated connectedCallback()', async () => {
  const observers: Array<{ disconnected: boolean }> = [];
  class TrackingResizeObserver {
    disconnected = false;
    constructor() {
      observers.push(this);
    }
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {
      this.disconnected = true;
    }
  }
  const restoreResizeObserver = replaceOwnProperty(window, 'ResizeObserver', TrackingResizeObserver);
  try {
    const el = await fixture<LyraAudioVisualizer>(html`<lr-audio-visualizer></lr-audio-visualizer>`);
    expect(observers.length).to.equal(1);
    expect(observers[0]!.disconnected).to.equal(false);

    const priv = el as unknown as {
      stopDprWatch?: () => void;
      stopMotionWatch?: () => void;
    };
    const originalDprStop = priv.stopDprWatch;
    const originalMotionStop = priv.stopMotionWatch;
    let dprStops = 0;
    let motionStops = 0;
    priv.stopDprWatch = () => {
      dprStops += 1;
      originalDprStop?.();
    };
    priv.stopMotionWatch = () => {
      motionStops += 1;
      originalMotionStop?.();
    };

    el.connectedCallback();
    expect(observers.length).to.equal(2);
    expect(observers[0]!.disconnected).to.equal(true);
    expect(observers[1]!.disconnected).to.equal(false);
    expect(dprStops).to.equal(1);
    expect(motionStops).to.equal(1);

    el.remove();
    expect(observers[1]!.disconnected).to.equal(true);
  } finally {
    restoreResizeObserver();
  }
});

it('recreates an externally closed AudioContext and still closes context when sourceNode.disconnect() throws', async () => {
  const contexts: FakeAudioContext[] = [];
  let throwOnDisconnect = false;

  class FakeAudioContext extends EventTarget {
    state: 'suspended' | 'running' | 'closed' = 'running';
    stateChangeListeners = 0;
    closeCalls = 0;
    suspendCalls = 0;
    constructor() {
      super();
      contexts.push(this);
    }
    override addEventListener(type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions): void {
      if (type === 'statechange') this.stateChangeListeners += 1;
      super.addEventListener(type, listener, options);
    }
    override removeEventListener(type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | EventListenerOptions): void {
      if (type === 'statechange') this.stateChangeListeners -= 1;
      super.removeEventListener(type, listener, options);
    }
    createMediaStreamSource(): { connect: () => void; disconnect: () => void } {
      return {
        connect: () => {},
        disconnect: () => {
          if (throwOnDisconnect) throw new Error('disconnect failed');
        },
      };
    }
    createAnalyser(): { fftSize: number; frequencyBinCount: number; getByteTimeDomainData: () => void } {
      return { fftSize: 256, frequencyBinCount: 128, getByteTimeDomainData: () => {} };
    }
    resume(): Promise<void> {
      this.state = 'running';
      return Promise.resolve();
    }
    suspend(): Promise<void> {
      this.suspendCalls += 1;
      this.state = 'suspended';
      return Promise.resolve();
    }
    close(): Promise<void> {
      this.closeCalls += 1;
      this.state = 'closed';
      return Promise.resolve();
    }
  }

  const restoreAudioContext = replaceOwnProperty(window, 'AudioContext', FakeAudioContext);
  try {
    const el = await fixture<LyraAudioVisualizer>(html`<lr-audio-visualizer></lr-audio-visualizer>`);
    el.stream = usableAudioStream();
    await el.updateComplete;
    expect(contexts.length).to.equal(1);
    expect(contexts[0]!.stateChangeListeners).to.equal(1);

    // Externally close the context; syncing a new stream detaches its listener and builds a fresh context.
    contexts[0]!.state = 'closed';
    el.stream = usableAudioStream();
    await el.updateComplete;
    expect(contexts[0]!.stateChangeListeners).to.equal(0);
    expect(contexts.length).to.equal(2);
    expect(contexts[1]!.state).to.equal('running');
    expect(contexts[1]!.stateChangeListeners).to.equal(1);

    // A throwing sourceNode.disconnect() must not prevent suspend on stream removal or close on disconnect.
    throwOnDisconnect = true;
    el.stream = null;
    await el.updateComplete;
    expect(contexts[1]!.suspendCalls).to.equal(1);

    el.stream = usableAudioStream();
    await el.updateComplete;
    expect(() => el.remove()).to.not.throw();
    expect(contexts[1]!.closeCalls).to.equal(1);
    expect(contexts[1]!.stateChangeListeners).to.equal(0);
  } finally {
    restoreAudioContext();
  }
});
