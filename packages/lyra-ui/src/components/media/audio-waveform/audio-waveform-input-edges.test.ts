import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { wav } from '../../../../test/wav-fixture.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraAudioWaveform } from '../../lr-audio-waveform.js';
import '../../lr-audio-waveform.js';

const PEAKS = Object.freeze([0.2, 0.6, 1, 0.4]);
const part = <T extends HTMLElement = HTMLElement>(el: LyraAudioWaveform, name: string): T =>
  el.shadowRoot!.querySelector<T>(`[part~="${name}"]`)!;
const has = (el: LyraAudioWaveform, name: string): boolean => el.shadowRoot!.querySelector(`[part~="${name}"]`) !== null;
const media = (el: LyraAudioWaveform): HTMLAudioElement => el.shadowRoot!.querySelector('audio')!;

async function player(template = html`<lr-audio-waveform style="inline-size: 400px" trim trim-start="0.5" trim-end="1.5"
  .data=${wav()} .peaks=${PEAKS}></lr-audio-waveform>`): Promise<LyraAudioWaveform> {
  const el = await fixture<LyraAudioWaveform>(template);
  await waitUntil(() => el.duration > 0, 'clip metadata available', { timeout: 5000 });
  await el.updateComplete;
  return el;
}
function key(target: Element, init: KeyboardEventInit): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { bubbles: true, composed: true, cancelable: true, ...init });
  target.dispatchEvent(event);
  return event;
}
function pointer(target: EventTarget, type: string, clientX: number, init: PointerEventInit = {}): void {
  target.dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, pointerId: 7, button: 0, buttons: 1, clientX, ...init }));
}
const atTime = (el: LyraAudioWaveform, seconds: number): number => {
  const rect = part(el, 'track').getBoundingClientRect();
  return rect.left + (seconds / el.duration) * rect.width;
};

describe('<lr-audio-waveform> focus and idle state', () => {
  it('holds play and toggle until a hydrating first update finishes, and cancels pending play on second toggle', async () => {
    const url = URL.createObjectURL(wav());
    const originalPlay = HTMLMediaElement.prototype.play;
    const playedBy = new Set<HTMLMediaElement>();
    let playCalls = 0;
    HTMLMediaElement.prototype.play = function () {
      playCalls += 1;
      playedBy.add(this);
      return Promise.resolve();
    };
    try {
      const parent = await fixture<HTMLDivElement>(html`<div></div>`);
      const makeHydrating = (): LyraAudioWaveform => {
        const el = document.createElement('lr-audio-waveform') as LyraAudioWaveform;
        el.src = url;
        el.attachShadow({ mode: 'open' });
        return el;
      };
      const playedControl = makeHydrating();
      const canceled = makeHydrating();
      const toggledControl = makeHydrating();
      parent.append(playedControl, canceled, toggledControl);

      const heldPlay = playedControl.play();
      const canceledPlay = canceled.play();
      // A second toggle while play is held cancels the pending play instead of starting playback.
      canceled.toggle();
      toggledControl.toggle();
      expect(playCalls, 'play waits for the hydrating first update').to.equal(0);

      await Promise.all([heldPlay, canceledPlay, playedControl.updateComplete, canceled.updateComplete, toggledControl.updateComplete]);
      await waitUntil(() => playedBy.has(media(playedControl)) && playedBy.has(media(toggledControl)));
      expect(playedBy.has(media(playedControl)), 'held play() starts after hydration').to.equal(true);
      expect(playedBy.has(media(toggledControl)), 'held toggle() starts after hydration').to.equal(true);
      expect(playedBy.has(media(canceled)), 'second toggle() canceled held play').to.equal(false);
    } finally {
      HTMLMediaElement.prototype.play = originalPlay;
      URL.revokeObjectURL(url);
    }
  });

  it('focuses once rendered when asked right after connecting, and blur() releases it', async () => {
    const parent = await fixture<HTMLElement>(html`<div></div>`);
    const el = document.createElement('lr-audio-waveform') as LyraAudioWaveform;
    parent.append(el);
    el.focus();
    expect(el.paused).to.equal(true);
    await el.updateComplete;
    // Without a clip the play button is disabled, so the seek slider takes focus instead.
    await waitUntil(() => el.shadowRoot!.activeElement?.getAttribute('part') === 'seek', 'the seek slider was never focused');
    el.blur();
    expect(el.shadowRoot!.activeElement === null).to.equal(true);
  });

  it('leaves seek keys without effect until a clip has a duration', async () => {
    const el = await fixture<LyraAudioWaveform>(html`<lr-audio-waveform></lr-audio-waveform>`);
    let changes = 0;
    el.addEventListener('lr-time-change', () => { changes += 1; });
    expect(key(part(el, 'seek'), { key: 'ArrowRight' }).defaultPrevented).to.equal(false);
    expect([changes, el.currentTime]).to.deep.equal([0, 0]);
  });

  it('hands a position assigned before the duration is known to the media element unclamped by the missing end', async () => {
    const el = await player();
    const audio = media(el);
    const written: number[] = [];
    Object.defineProperty(audio, 'duration', { configurable: true, value: NaN });
    Object.defineProperty(audio, 'currentTime', { configurable: true, get: () => written.at(-1) ?? 0, set: (value: number) => { written.push(value); } });
    audio.dispatchEvent(new Event('durationchange'));
    expect(el.duration).to.equal(0);
    el.currentTime = 1.25;
    el.currentTime = -3;
    expect(written).to.deep.equal([1.25, 0]);
    expect(has(el, 'trim-start')).to.equal(true);
    await el.updateComplete;
    expect(has(el, 'trim-start')).to.equal(false);
  });

  it('treats an empty label as deliberately unnamed and keeps admitted peaks when the same array is assigned again', async () => {
    const peaks = [0.1, 0.9];
    const el = await player(html`<lr-audio-waveform label="" .data=${wav()} .peaks=${peaks}></lr-audio-waveform>`);
    expect(part(el, 'base').getAttribute('aria-label')).to.equal('');
    const admitted = el.peaks;
    peaks.push(1);
    el.peaks = peaks;
    expect(el.peaks === admitted).to.equal(true);
    el.peaks = [...peaks];
    expect(el.peaks).to.deep.equal([0.1, 0.9, 1]);
  });

  it('shows an unreadable local clip as an error and a non-string src as no clip', async () => {
    const el = await fixture<LyraAudioWaveform>(html`<lr-audio-waveform .data=${{} as Blob}></lr-audio-waveform>`);
    await waitUntil(() => has(el, 'error'), 'the unreadable clip was never reported');
    expect(part<HTMLButtonElement>(el, 'play-button').disabled).to.equal(true);
    el.data = null;
    (el as { src: unknown }).src = 5;
    await el.updateComplete;
    expect([has(el, 'error'), has(el, 'empty')]).to.deep.equal([false, true]);
  });

  it('reports repeated media errors once and ignores events that change nothing it shows', async () => {
    const el = await player();
    const errors: string[] = [];
    el.addEventListener('lr-render-error', (event) => { errors.push(event.detail.source); });
    const audio = media(el);
    audio.dispatchEvent(new Event('ratechange'));
    await el.updateComplete;
    expect(has(el, 'error')).to.equal(false);
    audio.dispatchEvent(new Event('error'));
    audio.dispatchEvent(new Event('error'));
    await el.updateComplete;
    expect(errors).to.deep.equal(['media']);
    expect(has(el, 'error')).to.equal(true);
  });

  it('stays usable where a 2D canvas context is unavailable', async () => {
    const native = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = (() => null) as typeof native;
    try {
      const el = await player();
      await waitUntil(() => part<HTMLCanvasElement>(el, 'waveform').width > 1, 'the canvas was never sized');
      expect(part<HTMLButtonElement>(el, 'play-button').disabled).to.equal(false);
    } finally {
      HTMLCanvasElement.prototype.getContext = native;
    }
  });
});

describe('<lr-audio-waveform> trim and seek input', () => {
  it('jumps the start handle with Home and End and ignores unbound, modified and disabled keys', async () => {
    const el = await player();
    const start = part(el, 'trim-start');
    await focusByKeyboard(start);
    await sendKeys({ press: 'End' });
    expect(el.trimRange.start).to.be.closeTo(1.4, 1e-6);
    await sendKeys({ press: 'Home' });
    expect(el.trimRange.start).to.equal(0);
    for (const init of [{ key: 'a' }, { key: 'ArrowRight', altKey: true }]) {
      expect(key(start, init).defaultPrevented).to.equal(false);
      expect(key(part(el, 'seek'), init).defaultPrevented).to.equal(false);
    }
    el.disabled = true;
    key(start, { key: 'ArrowRight' });
    key(part(el, 'seek'), { key: 'ArrowRight' });
    expect([el.trimRange.start, el.currentTime]).to.deep.equal([0, 0]);
  });

  it('rewrites an out-of-range start to the shown one when the end handle moves', async () => {
    const el = await player();
    el.trimStart = -4;
    await el.updateComplete;
    await focusByKeyboard(part(el, 'trim-end'));
    await sendKeys({ press: 'ArrowLeft' });
    expect(el.trimStart).to.equal(0);
    expect(el.trimEnd).to.be.closeTo(1.4, 1e-6);
  });

  it('drags only with the primary button and one handle at a time', async () => {
    const el = await player();
    const changes: number[][] = [];
    el.addEventListener('lr-trim-change', (event) => { changes.push([event.detail.start, event.detail.end]); });
    const start = part(el, 'trim-start');
    pointer(start, 'pointerdown', atTime(el, 0.5), { button: 2, buttons: 2 });
    pointer(window, 'pointermove', atTime(el, 1), { buttons: 2 });
    pointer(window, 'pointerup', atTime(el, 1), { button: 2, buttons: 0 });
    expect(el.trimStart).to.equal(0.5);
    pointer(start, 'pointerdown', atTime(el, 0.5));
    pointer(part(el, 'trim-end'), 'pointerdown', atTime(el, 1.5), { pointerId: 8 });
    pointer(window, 'pointermove', atTime(el, 1.2), { pointerId: 8 });
    pointer(window, 'pointermove', atTime(el, 0.8));
    pointer(window, 'pointerup', atTime(el, 1.2), { pointerId: 8, buttons: 0 });
    pointer(window, 'pointerup', atTime(el, 0.8), { buttons: 0 });
    expect(changes).to.have.length(1);
    expect(changes[0]![0]).to.be.closeTo(0.8, 0.051);
    expect(changes[0]![1]).to.equal(1.5);
  });

  it('puts the range back when a move arrives after the player was disabled', async () => {
    const el = await player();
    pointer(part(el, 'trim-start'), 'pointerdown', atTime(el, 0.5));
    pointer(window, 'pointermove', atTime(el, 1));
    expect(el.trimStart).to.be.closeTo(1, 0.051);
    el.disabled = true;
    pointer(window, 'pointermove', atTime(el, 1.2));
    expect(el.trimStart).to.equal(0.5);
    pointer(window, 'pointerup', atTime(el, 1.2), { buttons: 0 });
    await el.updateComplete;
    expect(el.trimRange).to.deep.equal({ start: 0.5, end: 1.5 });
  });

  it('ignores a handle move once the clip reports no duration', async () => {
    const el = await player();
    let inputs = 0;
    pointer(part(el, 'trim-start'), 'pointerdown', atTime(el, 0.5));
    el.addEventListener('lr-trim-input', () => { inputs += 1; });
    const x = atTime(el, 1);
    Object.defineProperty(media(el), 'duration', { configurable: true, value: NaN });
    media(el).dispatchEvent(new Event('durationchange'));
    pointer(window, 'pointermove', x);
    pointer(window, 'pointerup', x, { buttons: 0 });
    expect([inputs, el.trimStart]).to.deep.equal([0, 0.5]);
  });
});

describe('<lr-audio-waveform> decode lifetime', () => {
  it('drops the decoded waveform when decoding is switched off', async () => {
    const el = await fixture<LyraAudioWaveform>(html`<lr-audio-waveform style="inline-size: 400px" decode></lr-audio-waveform>`);
    const ready = oneEvent(el, 'lr-peaks-load');
    el.data = wav();
    await ready;
    await el.updateComplete;
    expect(has(el, 'waveform')).to.equal(true);
    el.decode = false;
    await el.updateComplete;
    expect([has(el, 'waveform'), has(el, 'rail')]).to.deep.equal([false, true]);
  });

  it('starts no read for a player removed as its loading status appears, and decodes after it returns', async () => {
    const el = await player(html`<lr-audio-waveform .data=${wav()}></lr-audio-waveform>`);
    const parent = el.parentElement!;
    const outcomes: string[] = [];
    for (const type of ['lr-peaks-load', 'lr-render-error']) el.addEventListener(type, () => { outcomes.push(type); });
    const removed = new Promise<void>((resolve) => {
      const observer = new MutationObserver(() => {
        if (!has(el, 'waveform-status')) return;
        observer.disconnect();
        el.remove();
        resolve();
      });
      observer.observe(el.shadowRoot!, { childList: true, subtree: true });
    });
    el.decode = true;
    await removed;
    await el.updateComplete;
    expect(outcomes).to.deep.equal([]);
    parent.append(el);
    await waitUntil(() => outcomes.length > 0, 'the returned player never decoded', { timeout: 5000 });
    expect(outcomes).to.deep.equal(['lr-peaks-load']);
  });

  it('paints a zero-sized visible waveform with minimum 1px DPR bounds and skips redundant non-forced repaints', async () => {
    const origResizeObserver = window.ResizeObserver;
    const resizeCallbacks: ResizeObserverCallback[] = [];
    window.ResizeObserver = class extends origResizeObserver {
      constructor(cb: ResizeObserverCallback) {
        super(cb);
        resizeCallbacks.push(cb);
      }
    };
    const originalClearRect = CanvasRenderingContext2D.prototype.clearRect;
    let clearCalls = 0;
    try {
      const el = await fixture<LyraAudioWaveform>(
        html`<lr-audio-waveform style="display: block; inline-size: 0px; block-size: 0px" .peaks=${PEAKS}></lr-audio-waveform>`,
      );
      const canvas = part<HTMLCanvasElement>(el, 'waveform');
      const dpr = Math.max(1, window.devicePixelRatio || 1);
      const expectedWidth = Math.max(1, Math.round(dpr));
      await el.updateComplete;
      await waitUntil(() => canvas.width === expectedWidth);
      const expectedHeight = Math.max(1, Math.round(Math.max(1, canvas.clientHeight) * dpr));
      expect(canvas.width).to.equal(expectedWidth);
      expect(canvas.height).to.equal(expectedHeight);
      expect(resizeCallbacks.length).to.be.greaterThan(0);

      CanvasRenderingContext2D.prototype.clearRect = function (...args: Parameters<typeof originalClearRect>) {
        clearCalls += 1;
        return originalClearRect.apply(this, args);
      };
      // Deliver a non-forced ResizeObserver notification while peaks and canvas dimensions are unchanged.
      for (const cb of resizeCallbacks) cb([], {} as ResizeObserver);
      expect(clearCalls, 'non-forced resize paint with unchanged peaks and canvas size skips repainting').to.equal(0);
    } finally {
      window.ResizeObserver = origResizeObserver;
      CanvasRenderingContext2D.prototype.clearRect = originalClearRect;
    }
  });

  it('applies a queued seek directly when an updated src resolves to the existing media URL', async () => {
    const url = URL.createObjectURL(wav());
    try {
      const el = await player(html`<lr-audio-waveform style="inline-size: 400px" .src=${url} .peaks=${PEAKS}></lr-audio-waveform>`);
      const audio = media(el);
      const writes: number[] = [];
      Object.defineProperty(audio, 'currentTime', {
        configurable: true,
        get: () => writes.at(-1) ?? 0,
        set: (value: number) => { writes.push(value); },
      });
      el.src = ` ${url} `;
      el.currentTime = 0.75;
      await el.updateComplete;
      expect(writes.includes(0.75)).to.equal(true);
      expect(el.currentTime).to.equal(0.75);
    } finally {
      URL.revokeObjectURL(url);
    }
  });

  it('discards decoded peaks when the source is replaced while AudioContext decoding is in flight', async () => {
    const proto = BaseAudioContext.prototype;
    const originalDecode = proto.decodeAudioData;
    let resolveDecode: ((buffer: AudioBuffer) => void) | undefined;
    let channelReads = 0;
    let decodeSettled = false;
    const fakeBuffer = {
      length: 4,
      duration: 1,
      numberOfChannels: 1,
      getChannelData: () => {
        channelReads += 1;
        return new Float32Array([0.2, 0.8, 0.4, 0.6]);
      },
    } as unknown as AudioBuffer;
    proto.decodeAudioData = function (
      _data: ArrayBuffer,
      success?: DecodeSuccessCallback | null,
    ): Promise<AudioBuffer> {
      return new Promise<AudioBuffer>((resolve) => {
        resolveDecode = (buffer) => {
          success?.(buffer);
          resolve(buffer);
          void Promise.resolve().then(() => { decodeSettled = true; });
        };
      });
    } as typeof originalDecode;
    try {
      const el = await fixture<LyraAudioWaveform>(html`<lr-audio-waveform style="inline-size: 400px" decode></lr-audio-waveform>`);
      let peakEvents = 0;
      let errorEvents = 0;
      el.addEventListener('lr-peaks-load', () => { peakEvents += 1; });
      el.addEventListener('lr-render-error', () => { errorEvents += 1; });
      el.data = wav();
      await waitUntil(() => resolveDecode !== undefined, 'decode never started', { timeout: 5000 });
      el.data = null;
      await el.updateComplete;
      resolveDecode!(fakeBuffer);
      await waitUntil(() => decodeSettled);
      await new Promise((resolve) => requestAnimationFrame(resolve));
      await el.updateComplete;
      expect([peakEvents, errorEvents, channelReads, has(el, 'waveform')]).to.deep.equal([0, 0, 0, false]);
    } finally {
      proto.decodeAudioData = originalDecode;
    }
  });
});
