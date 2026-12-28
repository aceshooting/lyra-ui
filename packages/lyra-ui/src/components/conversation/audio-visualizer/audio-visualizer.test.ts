import { fixture, expect, html, waitUntil } from '@open-wc/testing';
import { LitElement, type PropertyValues } from 'lit';
import '../../lr-audio-visualizer.js';
import type { LyraAudioVisualizer } from '../../lr-audio-visualizer.js';
import {
  frameHandle,
  cancelCurrentFrame,
  invokeDrawFrame,
  visibilityOf,
  waitFrame,
  usableAudioStream,
  replaceOwnProperty,
  settleRaf,
  withForcedReducedMotion,
} from '../../../../test/audio-visualizer-fixtures.js';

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

it('follows audio tracks that a stream gains and loses, until it is replaced or the element leaves', async () => {
  const sources: { connected: boolean }[] = [];
  class TrackAudioContext extends EventTarget {
    state = 'running';
    createMediaStreamSource() {
      const source = { connected: false, connect: () => { source.connected = true; }, disconnect: () => { source.connected = false; } };
      sources.push(source);
      return source;
    }
    createAnalyser() { return { fftSize: 256, frequencyBinCount: 128, getByteTimeDomainData() {}, getByteFrequencyData() {} }; }
    resume() { return Promise.resolve(); }
    suspend() { return Promise.resolve(); }
    close() { return Promise.resolve(); }
  }
  class TrackStream extends EventTarget {
    tracks: { kind: string; readyState: string }[] = [];
    getAudioTracks() { return this.tracks; }
    change(type: 'addtrack' | 'removetrack', kind = 'audio') {
      const track = { kind, readyState: 'live' };
      if (kind === 'audio') this.tracks = type === 'addtrack' ? [...this.tracks, track] : this.tracks.slice(1);
      this.dispatchEvent(Object.assign(new Event(type), { track }));
    }
  }
  const restore = replaceOwnProperty(window, 'AudioContext', TrackAudioContext);
  try {
    const stream = new TrackStream();
    const el = (await fixture(html`<lr-audio-visualizer .stream=${stream as unknown as MediaStream}></lr-audio-visualizer>`)) as LyraAudioVisualizer;
    const state = () => sources.map((source) => source.connected);
    expect(state()).to.deep.equal([]);
    stream.change('addtrack', 'video');
    expect(state()).to.deep.equal([]);
    stream.change('addtrack');
    expect(state()).to.deep.equal([true]);
    stream.change('addtrack');
    stream.change('removetrack');
    expect(state()).to.deep.equal([false, false, true]);
    stream.change('removetrack');
    expect(state()).to.deep.equal([false, false, false]);
    const parent = el.parentElement!;
    el.remove();
    stream.change('addtrack');
    expect(sources.length).to.equal(3);
    parent.append(el);
    expect(state().at(-1)).to.equal(true);
    el.stream = null;
    await el.updateComplete;
    stream.change('addtrack');
    expect(state().includes(true)).to.equal(false);
  } finally {
    restore();
  }
});
