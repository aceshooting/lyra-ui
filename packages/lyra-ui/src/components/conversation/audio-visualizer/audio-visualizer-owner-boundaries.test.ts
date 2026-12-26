import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraAudioVisualizer } from './audio-visualizer.class.js';
import '../../lr-audio-visualizer.js';

async function paintedCanvas(el: LyraAudioVisualizer): Promise<HTMLCanvasElement> {
  const canvas = el.shadowRoot!.querySelector<HTMLCanvasElement>('canvas')!;
  await waitUntil(() => {
    const context = canvas.getContext('2d');
    return !!context && context.getImageData(Math.floor(canvas.width / 2), Math.floor(canvas.height / 2), 1, 1).data[3]! > 0;
  }, 'the external level draws a visible bar');
  return canvas;
}

function replaceOwnProperty(target: object, name: PropertyKey, value: unknown): () => void {
  const descriptor = Object.getOwnPropertyDescriptor(target, name);
  Object.defineProperty(target, name, { configurable: true, writable: true, value });
  return () => {
    if (descriptor) Object.defineProperty(target, name, descriptor);
    else delete (target as Record<PropertyKey, unknown>)[name];
  };
}

describe('audio visualizer owner boundaries', () => {
  it('waits for a usable intersection entry after malformed observer callbacks', async () => {
    class MalformedObserver {
      readonly root = null;
      readonly rootMargin = '0px';
      readonly thresholds = [0];
      constructor(private readonly callback: IntersectionObserverCallback) {}
      observe(target: Element): void {
        queueMicrotask(() => {
          this.callback(undefined as unknown as IntersectionObserverEntry[], this as unknown as IntersectionObserver);
          this.callback([{ target, isIntersecting: true } as IntersectionObserverEntry], this as unknown as IntersectionObserver);
        });
      }
      unobserve(): void {}
      takeRecords(): IntersectionObserverEntry[] { return []; }
      disconnect(): void {}
    }
    const restore = replaceOwnProperty(window, 'IntersectionObserver', MalformedObserver);
    let el: LyraAudioVisualizer | undefined;
    try {
      el = await fixture<LyraAudioVisualizer>(html`<lr-audio-visualizer style="width:120px;height:48px" .level=${1}></lr-audio-visualizer>`);
      const canvas = await paintedCanvas(el);
      expect(canvas.width).to.be.greaterThan(0);
    } finally {
      el?.remove();
      restore();
    }
  });

  it('survives a window-less document and draws again when returned to a window', async () => {
    const el = await fixture<LyraAudioVisualizer>(html`<lr-audio-visualizer style="width:120px;height:48px" .level=${1}></lr-audio-visualizer>`);
    await paintedCanvas(el);
    const windowless = document.implementation.createHTMLDocument('windowless');

    let constructions = 0;
    class CountingContext extends EventTarget {
      state = 'suspended';
      constructor() {
        super();
        constructions += 1;
      }
      createMediaStreamSource(): never { throw new Error('unreachable'); }
      createAnalyser(): never { throw new Error('unreachable'); }
      resume(): Promise<void> { return Promise.resolve(); }
      suspend(): Promise<void> { return Promise.resolve(); }
      close(): Promise<void> { return Promise.resolve(); }
    }
    const restoreContext = replaceOwnProperty(window, 'AudioContext', CountingContext);

    try {
      el.remove();
      windowless.body.append(windowless.adoptNode(el));
      expect(el.isConnected).to.equal(true);
      el.stream = { getAudioTracks: () => [{ readyState: 'live' } as MediaStreamTrack] } as MediaStream;
      await el.updateComplete;
      expect(constructions, 'no audio graph is built where there is no window').to.equal(0);
      el.stream = null;
      windowless.body.removeChild(el);

      document.body.append(document.adoptNode(el));
      restoreContext();
      await paintedCanvas(el);
    } finally {
      el.remove();
      restoreContext();
    }
  });

  it('draws in an owner window that has no media-query support', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe style="width:200px;height:120px"></iframe>`);
    const frameWindow = frame.contentWindow!;
    const frameDocument = frame.contentDocument!;
    const el = await fixture<LyraAudioVisualizer>(html`<lr-audio-visualizer style="width:120px;height:48px" .level=${1}></lr-audio-visualizer>`);
    const restore = replaceOwnProperty(frameWindow, 'matchMedia', undefined);
    try {
      el.remove();
      frameDocument.body.append(frameDocument.adoptNode(el));
      await paintedCanvas(el);
    } finally {
      el.remove();
      restore();
    }
  });
});

describe('audio visualizer stream attachment rollback', () => {
  it('disconnects a created source node when the analyser cannot be built', async () => {
    let sourceDisconnects = 0;
    let closes = 0;
    class PartialGraphContext extends EventTarget {
      state: 'suspended' | 'running' | 'closed' = 'suspended';
      createMediaStreamSource(): MediaStreamAudioSourceNode {
        return { connect() {}, disconnect() { sourceDisconnects += 1; } } as unknown as MediaStreamAudioSourceNode;
      }
      createAnalyser(): never {
        throw new Error('No analyser');
      }
      resume(): Promise<void> { return Promise.resolve(); }
      suspend(): Promise<void> { return Promise.resolve(); }
      close(): Promise<void> {
        closes += 1;
        this.state = 'closed';
        return Promise.resolve();
      }
    }
    const restore = replaceOwnProperty(window, 'AudioContext', PartialGraphContext);
    try {
      const el = await fixture<LyraAudioVisualizer>(html`<lr-audio-visualizer></lr-audio-visualizer>`);
      el.stream = { getAudioTracks: () => [{ readyState: 'live' } as MediaStreamTrack] } as MediaStream;
      await el.updateComplete;

      expect(sourceDisconnects).to.equal(1);
      expect(closes).to.equal(1);
    } finally {
      restore();
    }
  });
});

for (const operation of ['mode change', 'stream replacement'] as const) {
  it(`retires a failed audio graph after a ${operation} and draws with a new stream`, async () => {
    let builds = 0, closes = 0, disconnects = 0, samples = 0;
    let reject = false;
    class AudioContextProbe extends EventTarget {
      state = 'running';
      constructor() { super(); builds++; }
      createMediaStreamSource() {
        return {
          connect() {},
          disconnect() {
            disconnects++;
            if (reject && operation === 'stream replacement') throw new Error('Audio source is already unavailable');
          },
        };
      }
      createAnalyser() {
        if (reject && operation === 'stream replacement') throw new Error('Replacement analyser unavailable');
        let size = 0;
        return {
          get frequencyBinCount() { return size / 2; },
          set fftSize(value: number) {
            if (reject && operation === 'mode change') throw new Error('Requested analyser size unavailable');
            size = value;
          },
          getByteTimeDomainData(data: Uint8Array) { samples++; data.fill(255); },
        };
      }
      resume(): Promise<void> { return Promise.resolve(); }
      suspend(): Promise<void> { return Promise.resolve(); }
      close(): Promise<void> { closes++; this.state = 'closed'; return Promise.resolve(); }
    }
    const stream = (): MediaStream => ({ getAudioTracks: () => [{ readyState: 'live' } as MediaStreamTrack] } as MediaStream);
    const restore = replaceOwnProperty(window, 'AudioContext', AudioContextProbe);
    let el: LyraAudioVisualizer | undefined;
    try {
      el = await fixture<LyraAudioVisualizer>(html`<lr-audio-visualizer style="width:120px;height:48px" .stream=${stream()}></lr-audio-visualizer>`);
      await waitUntil(() => samples > 0, 'the original stream is sampled');
      const originalSamples = samples;
      reject = true;
      if (operation === 'mode change') el.mode = 'waveform';
      else el.stream = stream();
      await el.updateComplete;
      expect(closes).to.equal(1);
      expect(disconnects).to.equal(operation === 'mode change' ? 1 : 2);
      reject = false;
      el.stream = stream();
      await waitUntil(() => samples > originalSamples, 'the replacement graph samples its stream');
      expect(builds).to.equal(2);
      expect(closes).to.equal(1);
    } finally { reject = false; el?.remove(); restore(); }
  });
}

describe('audio visualizer lifecycle rejections, same-mode updates, reduced-motion retry, and blank ambient duration', () => {
  it('swallows rejected AudioContext resume, suspend, and close promises and skips redundant mode rewires', async () => {
    let resumes = 0;
    let suspends = 0;
    let closes = 0;
    let analyserCreates = 0;
    let throwAnalyser = false;
    class RejectingLifecycleContext extends EventTarget {
      state = 'running';
      createMediaStreamSource() {
        return { connect() {}, disconnect() {} };
      }
      createAnalyser() {
        analyserCreates += 1;
        if (throwAnalyser) throw new Error('analyser creation failed');
        return {
          fftSize: 256,
          frequencyBinCount: 128,
          getByteTimeDomainData(data: Uint8Array) { data.fill(200); },
        };
      }
      resume(): Promise<void> {
        resumes += 1;
        return Promise.reject(new Error('resume denied'));
      }
      suspend(): Promise<void> {
        suspends += 1;
        return Promise.reject(new Error('suspend denied'));
      }
      close(): Promise<void> {
        closes += 1;
        this.state = 'closed';
        return Promise.reject(new Error('close denied'));
      }
    }
    const stream = { getAudioTracks: () => [{ readyState: 'live' } as MediaStreamTrack] } as MediaStream;
    const restore = replaceOwnProperty(window, 'AudioContext', RejectingLifecycleContext);
    let el: LyraAudioVisualizer | undefined;
    try {
      el = await fixture<LyraAudioVisualizer>(html`<lr-audio-visualizer style="width:120px;height:48px" .stream=${stream}></lr-audio-visualizer>`);
      await waitUntil(() => resumes === 1, 'resume was attempted');

      // Switch bars -> waveform -> bars on the live analyser so both fftSize branches execute.
      el.mode = 'waveform';
      await el.updateComplete;
      el.mode = 'bars';
      await el.updateComplete;

      // Same-task mode round-trip hits the wiredStream/wiredMode no-op guard without rebuilding analyser.
      el.mode = 'waveform';
      el.mode = 'bars';
      await el.updateComplete;
      expect(analyserCreates).to.equal(1);

      // Clearing stream suspends with a rejected promise cleanly.
      el.stream = null;
      await el.updateComplete;
      expect(suspends).to.equal(1);

      // Re-attaching stream and disconnecting closes via closeAudioContext() with a rejected promise.
      el.stream = stream;
      await el.updateComplete;
      el.remove();
      expect(closes).to.equal(1);

      // Failed analyser construction closes via syncAnalyser()'s catch block with a rejected promise.
      throwAnalyser = true;
      const closesBeforeBroken = closes;
      const broken = await fixture<LyraAudioVisualizer>(html`<lr-audio-visualizer style="width:120px;height:48px" .stream=${stream}></lr-audio-visualizer>`);
      await broken.updateComplete;
      expect(closes).to.be.greaterThan(closesBeforeBroken);
      broken.remove();
    } finally {
      el?.remove();
      restore();
    }
  });

  it('retries throttled reduced-motion ambient frames and falls back cleanly when ambient duration tokens are blank', async () => {
    const origMatchMedia = window.matchMedia.bind(window);
    const restoreMatchMedia = replaceOwnProperty(window, 'matchMedia', (query: string) => {
      if (query.includes('prefers-reduced-motion')) {
        return Object.assign(new EventTarget(), {
          matches: true,
          media: query,
          onchange: null,
          addListener() {},
          removeListener() {},
        }) as unknown as MediaQueryList;
      }
      return origMatchMedia(query);
    });
    let el: LyraAudioVisualizer | undefined;
    try {
      el = await fixture<LyraAudioVisualizer>(html`
        <lr-audio-visualizer style="width:120px;height:48px" state="listening"></lr-audio-visualizer>
      `);
      await paintedCanvas(el);
      // Trigger a second ambient draw immediately within the 500ms reduced-motion throttle window.
      el.state = 'speaking';
      await el.updateComplete;
      // wait-reason: reduced-motion ambient redraws throttle on a 500ms retry timer before repainting.
      await new Promise((resolve) => setTimeout(resolve, 600));
      const canvas = await paintedCanvas(el);
      expect(canvas.width).to.be.greaterThan(0);
    } finally {
      el?.remove();
      restoreMatchMedia();
    }

    // Blank ambient duration custom property falls through both CSS properties to DEFAULT_AMBIENT_DURATION_MS.
    const blank = await fixture<LyraAudioVisualizer>(html`
      <lr-audio-visualizer style="width:120px;height:48px;--lr-duration-ambient: ;" state="thinking"></lr-audio-visualizer>
    `);
    try {
      const canvas = await paintedCanvas(blank);
      expect(canvas.width).to.be.greaterThan(0);
    } finally {
      blank.remove();
    }
  });
});
