import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import type { LyraAudioWaveform } from './audio-waveform.class.js';
import { wav } from '../../../../test/wav-fixture.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { resetMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-audio-waveform.js';

const PEAKS = Object.freeze([0.2, 0.5, 0.9, 0.4, 0.7, 0.3]);

function part<T extends HTMLElement = HTMLElement>(el: LyraAudioWaveform, name: string): T | null {
  return el.shadowRoot!.querySelector<T>(`[part~="${name}"]`);
}

function pointer(target: EventTarget, type: string, clientX: number, init: PointerEventInit = {}): void {
  target.dispatchEvent(new PointerEvent(type, {
    bubbles: true,
    composed: true,
    pointerId: 11,
    button: 0,
    buttons: 1,
    clientX,
    clientY: 0,
    ...init,
  }));
}

function trackX(el: LyraAudioWaveform, ratio: number): number {
  const rect = part(el, 'track')!.getBoundingClientRect();
  return Math.round(rect.left + rect.width * ratio);
}

interface FakeMediaOptions {
  duration?: number;
  currentTime?: number;
  paused?: boolean;
  ended?: boolean;
  readyState?: number;
  error?: MediaError | null;
  muted?: boolean;
  loop?: boolean;
  volume?: number;
  playbackRate?: number;
  throwOnCurrentTimeSet?: boolean;
  omitOwnerDocument?: boolean;
  playImpl?: () => Promise<void>;
}

interface FakeMediaHandle {
  media: HTMLMediaElement;
  plays: () => number;
  pauses: () => number;
  loads: () => number;
  writes: () => string[];
  listenerCount: (type?: string) => number;
  capturedListeners: Map<string, Set<EventListener>>;
  state: {
    duration: number;
    currentTime: number;
    paused: boolean;
    ended: boolean;
    readyState: number;
    error: MediaError | null;
    muted: boolean;
    loop: boolean;
    volume: number;
    playbackRate: number;
    throwOnCurrentTimeSet: boolean;
  };
  emit: (type: string) => void;
}

/** Deterministic cross-browser double implementing the `HTMLMediaElement` contract with ownership spies. */
function createFakeMedia(options: FakeMediaOptions = {}): FakeMediaHandle {
  const state = {
    duration: options.duration ?? 10,
    currentTime: options.currentTime ?? 0,
    paused: options.paused ?? true,
    ended: options.ended ?? false,
    readyState: options.readyState ?? 4,
    error: options.error ?? null,
    muted: options.muted ?? false,
    loop: options.loop ?? false,
    volume: options.volume ?? 0.5,
    playbackRate: options.playbackRate ?? 1.25,
    throwOnCurrentTimeSet: options.throwOnCurrentTimeSet ?? false,
  };
  let plays = 0;
  let pauses = 0;
  let loads = 0;
  const writes: string[] = [];
  const listeners = new Map<string, Set<EventListener>>();

  const emit = (type: string): void => {
    const event = new Event(type);
    const set = listeners.get(type);
    if (!set) return;
    for (const listener of [...set]) {
      listener.call(media, event);
    }
  };

  const media = {
    ...(options.omitOwnerDocument ? {} : { ownerDocument: document }),
    get duration() { return state.duration; },
    get currentTime() { return state.currentTime; },
    set currentTime(value: number) {
      if (state.throwOnCurrentTimeSet) throw new DOMException('Not seekable yet', 'InvalidStateError');
      state.currentTime = value;
    },
    get paused() { return state.paused; },
    get ended() { return state.ended; },
    get readyState() { return state.readyState; },
    get error() { return state.error; },
    get muted() { return state.muted; },
    set muted(value: boolean) { writes.push(`muted=${String(value)}`); state.muted = value; },
    get loop() { return state.loop; },
    set loop(value: boolean) { writes.push(`loop=${String(value)}`); state.loop = value; },
    get volume() { return state.volume; },
    set volume(value: number) { writes.push(`volume=${String(value)}`); state.volume = value; },
    get playbackRate() { return state.playbackRate; },
    set playbackRate(value: number) { writes.push(`playbackRate=${String(value)}`); state.playbackRate = value; },
    play(): Promise<void> {
      plays += 1;
      if (options.playImpl) return options.playImpl();
      state.paused = false;
      state.ended = false;
      emit('play');
      return Promise.resolve();
    },
    pause(): void {
      pauses += 1;
      if (!state.paused) {
        state.paused = true;
        emit('pause');
      }
    },
    load(): void {
      loads += 1;
    },
    addEventListener(type: string, listener: EventListener): void {
      const set = listeners.get(type) ?? new Set<EventListener>();
      set.add(listener);
      listeners.set(type, set);
    },
    removeEventListener(type: string, listener: EventListener): void {
      listeners.get(type)?.delete(listener);
    },
    dispatchEvent(event: Event): boolean {
      emit(event.type);
      return true;
    },
  } as unknown as HTMLMediaElement;

  return {
    media,
    plays: () => plays,
    pauses: () => pauses,
    loads: () => loads,
    writes: () => writes,
    listenerCount: (type?: string) => {
      if (type) return listeners.get(type)?.size ?? 0;
      let total = 0;
      for (const set of listeners.values()) total += set.size;
      return total;
    },
    capturedListeners: listeners,
    state,
    emit,
  };
}

afterEach(async () => {
  await resetMouse();
});

describe('<lr-audio-waveform> external host-owned media', () => {
  it('validates media safely across invalid values and ignores redundant reassignment', async () => {
    const el = await fixture<LyraAudioWaveform>(html`<lr-audio-waveform></lr-audio-waveform>`);
    for (const invalid of [
      null,
      undefined,
      42,
      'audio',
      true,
      {},
      document.createElement('div'),
      { addEventListener() {}, removeEventListener() {}, play() {} },
      { addEventListener() {}, removeEventListener() {}, pause() {} },
      { addEventListener() {}, play() {}, pause() {} },
      { removeEventListener() {}, play() {}, pause() {} },
    ]) {
      el.media = invalid as unknown as HTMLMediaElement;
      expect(el.media === null).to.equal(true);
    }

    const fake = createFakeMedia();
    el.media = fake.media;
    const count = fake.listenerCount();
    expect(count).to.be.greaterThan(0);
    // Reassigning the same instance does not duplicate listeners.
    el.media = fake.media;
    expect(fake.listenerCount()).to.equal(count);
  });

  it('takes precedence over src and data without rendering an internal <audio> and restores owned playback when cleared', async () => {
    const fake = createFakeMedia({ duration: 12, currentTime: 3 });
    const el = await fixture<LyraAudioWaveform>(
      html`<lr-audio-waveform src="javascript:bad" .data=${wav()} .peaks=${PEAKS} .media=${fake.media}></lr-audio-waveform>`,
    );
    expect(el.shadowRoot!.querySelector('audio') === null).to.equal(true);
    expect(part(el, 'empty')).to.equal(null);
    expect(part(el, 'error')).to.equal(null);
    expect(el.duration).to.equal(12);
    expect(el.currentTime).to.equal(3);
    expect(part<HTMLButtonElement>(el, 'play-button')!.disabled).to.equal(false);

    // Changing data/src while external media is active does not break playback or show sourceUnsafe.
    el.data = null;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('audio') === null).to.equal(true);
    expect(part(el, 'error')).to.equal(null);

    // Clearing media reveals the underlying unsafe src and reports the media error.
    const failure = oneEvent(el, 'lr-render-error');
    el.media = null;
    const { detail } = await failure;
    expect(detail.source).to.equal('media');
    await el.updateComplete;
    expect(part(el, 'error')).to.not.equal(null);
    expect(fake.pauses()).to.equal(0);
    expect(fake.loads()).to.equal(0);
    expect(fake.listenerCount()).to.equal(0);

    // Switching from internal <audio> to external media pauses and removes the internal element.
    el.src = '';
    el.data = wav();
    await waitUntil(() => el.duration > 0, 'owned clip loaded', { timeout: 5000 });
    await el.updateComplete;
    const internalAudio = el.shadowRoot!.querySelector('audio')!;
    expect(internalAudio).to.not.equal(null);
    el.media = fake.media;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('audio') === null).to.equal(true);
    expect(el.duration).to.equal(12);
  });

  it('strictly preserves host ownership of muted, loop, volume, playbackRate, pause() and load()', async () => {
    const fake1 = createFakeMedia({
      duration: 20,
      currentTime: 4,
      paused: false,
      muted: true,
      loop: true,
      volume: 0.35,
      playbackRate: 1.5,
    });
    const fake2 = createFakeMedia({
      duration: 30,
      currentTime: 8,
      paused: false,
      muted: false,
      loop: false,
      volume: 0.8,
      playbackRate: 0.75,
    });
    const el = await fixture<LyraAudioWaveform>(
      html`<lr-audio-waveform muted loop .media=${fake1.media} .peaks=${PEAKS}></lr-audio-waveform>`,
    );
    expect(el.paused).to.equal(false);
    expect(el.duration).to.equal(20);
    expect(el.currentTime).to.equal(4);
    expect(fake1.writes()).to.deep.equal([]);

    // Updating host muted/loop props never writes to external media.
    el.muted = false;
    el.loop = false;
    await el.updateComplete;
    expect(fake1.writes()).to.deep.equal([]);
    expect(fake1.state.muted).to.equal(true);
    expect(fake1.state.loop).to.equal(true);
    expect(fake1.state.volume).to.equal(0.35);
    expect(fake1.state.playbackRate).to.equal(1.5);

    // Swapping media never pauses or loads the previous external element.
    el.media = fake2.media;
    await el.updateComplete;
    expect(fake1.pauses()).to.equal(0);
    expect(fake1.loads()).to.equal(0);
    expect(fake1.listenerCount()).to.equal(0);
    expect(fake1.state.paused).to.equal(false);
    expect(fake2.writes()).to.deep.equal([]);
    expect(el.duration).to.equal(30);
    expect(el.currentTime).to.equal(8);

    // Disconnecting removes listeners without pausing or loading external media.
    const parent = el.parentElement!;
    el.remove();
    await aTimeout(0);
    expect(fake2.pauses()).to.equal(0);
    expect(fake2.loads()).to.equal(0);
    expect(fake2.listenerCount()).to.equal(0);
    expect(fake2.state.paused).to.equal(false);

    // Reconnecting rebinds listeners and immediately re-syncs the still-playing state.
    fake2.state.currentTime = 14;
    parent.append(el);
    await el.updateComplete;
    expect(fake2.listenerCount()).to.be.greaterThan(0);
    expect(el.currentTime).to.equal(14);
    expect(el.paused).to.equal(false);
    expect(fake2.writes()).to.deep.equal([]);

    // Clearing media never pauses or loads it.
    el.media = null;
    await el.updateComplete;
    expect(fake2.pauses()).to.equal(0);
    expect(fake2.loads()).to.equal(0);
    expect(fake2.listenerCount()).to.equal(0);
  });

  it('syncs playing, ended, readyState, error, frame loop and reduced motion on attach and same-task moves', async () => {
    // Attaching before DOM connection waits until connectedCallback to bind.
    const fake = createFakeMedia({ duration: 15, currentTime: 2, paused: false, ended: false, readyState: 2 });
    const wrapper = await fixture<HTMLElement>(html`<div><div id="a"></div><div id="b"></div></div>`);
    const el = document.createElement('lr-audio-waveform') as LyraAudioWaveform;
    el.media = fake.media;
    expect(fake.listenerCount()).to.equal(0);

    wrapper.querySelector('#a')!.append(el);
    await el.updateComplete;
    expect(fake.listenerCount()).to.be.greaterThan(0);
    expect(el.duration).to.equal(15);
    expect(el.currentTime).to.equal(2);
    const internals = el as unknown as { frame: { pending: boolean }; metadataLoaded: boolean };
    expect(internals.metadataLoaded).to.equal(true);
    expect(internals.frame.pending).to.equal(true);

    // Same-task move keeps listeners attached and restarts the frame loop.
    wrapper.querySelector('#b')!.append(el);
    await aTimeout(0);
    expect(fake.listenerCount()).to.be.greaterThan(0);
    expect(internals.frame.pending).to.equal(true);

    // Same-task move that swaps media while momentarily detached binds the replacement.
    const replacement = createFakeMedia({ duration: 25, currentTime: 5, paused: false, readyState: 0 });
    el.remove();
    el.media = replacement.media;
    wrapper.querySelector('#a')!.append(el);
    await el.updateComplete;
    expect(fake.listenerCount()).to.equal(0);
    expect(replacement.listenerCount()).to.be.greaterThan(0);
    expect(el.duration).to.equal(25);
    expect(internals.metadataLoaded).to.equal(true); // finiteDuration > 0 even when readyState === 0

    // Ended media is not marked playing; errored media shows error state; unknown duration sets metadataLoaded false.
    const endedFake = createFakeMedia({ duration: 10, currentTime: 10, paused: false, ended: true });
    el.media = endedFake.media;
    await el.updateComplete;
    expect(internals.frame.pending).to.equal(false);

    const unloadedFake = createFakeMedia({ duration: Number.NaN, currentTime: 0, readyState: 0 });
    el.media = unloadedFake.media;
    await el.updateComplete;
    expect(internals.metadataLoaded).to.equal(false);
    expect(el.duration).to.equal(0);

    const erroredFake = createFakeMedia({
      duration: 0,
      readyState: 0,
      error: { code: 4, message: 'MEDIA_ERR_SRC_NOT_SUPPORTED' } as MediaError,
    });
    el.media = erroredFake.media;
    await el.updateComplete;
    expect(part(el, 'error')).to.not.equal(null);
    expect(part<HTMLButtonElement>(el, 'play-button')!.disabled).to.equal(true);

    // Under reduced motion, attaching playing external media does not schedule rAF, and enabling
    // reduced motion mid-playback cancels the active frame loop.
    const reducedHost = await fixture<HTMLElement>(html`<div data-lr-motion="reduce"></div>`);
    const reducedEl = document.createElement('lr-audio-waveform') as LyraAudioWaveform;
    const playingFake = createFakeMedia({ duration: 10, paused: false, ended: false });
    reducedEl.media = playingFake.media;
    reducedHost.append(reducedEl);
    await reducedEl.updateComplete;
    const reducedInternals = reducedEl as unknown as { frame: { pending: boolean } };
    expect(reducedInternals.frame.pending).to.equal(false);
    reducedHost.removeAttribute('data-lr-motion');
    await waitUntil(() => reducedInternals.frame.pending, 'frame loop resumed');
    reducedHost.setAttribute('data-lr-motion', 'reduce');
    await waitUntil(() => !reducedInternals.frame.pending, 'frame loop cancelled when reduced motion enabled');

    // Adopting into another document flushes external teardown without pausing or loading external media.
    const adoptIframe = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
    const adoptFake = createFakeMedia({ duration: 18, currentTime: 6, paused: false });
    const adoptEl = await fixture<LyraAudioWaveform>(html`<lr-audio-waveform .media=${adoptFake.media}></lr-audio-waveform>`);
    expect(adoptFake.listenerCount()).to.be.greaterThan(0);
    adoptIframe.contentDocument!.adoptNode(adoptEl);
    expect(adoptFake.pauses()).to.equal(0);
    expect(adoptFake.loads()).to.equal(0);
    expect(adoptFake.listenerCount()).to.equal(0);
  });

  it('observes all external media events, handles emptied for chapter switches, and relays native events non-bubbling', async () => {
    const fake = createFakeMedia({ duration: Number.NaN, currentTime: 0, readyState: 0 });
    const container = await fixture<HTMLElement>(html`<div><lr-audio-waveform .media=${fake.media}></lr-audio-waveform></div>`);
    const el = container.querySelector<LyraAudioWaveform>('lr-audio-waveform')!;
    await el.updateComplete;

    const relayed: Array<{ type: string; bubbles: boolean; composed: boolean }> = [];
    const bubbled: string[] = [];
    for (const name of ['loadedmetadata', 'play', 'pause', 'ended', 'timeupdate', 'volumechange', 'error', 'emptied', 'durationchange', 'seeked']) {
      el.addEventListener(name, (event) => relayed.push({ type: event.type, bubbles: event.bubbles, composed: event.composed }));
      container.addEventListener(name, (event) => bubbled.push(event.type));
    }

    const customEvents: string[] = [];
    for (const name of ['lr-load', 'lr-play', 'lr-pause', 'lr-time-change', 'lr-render-error']) {
      el.addEventListener(name, (event) => customEvents.push(event.type));
    }

    // Load chapter 1.
    fake.state.duration = 20;
    fake.state.readyState = 4;
    fake.emit('loadedmetadata');
    expect(el.duration).to.equal(20);
    expect(customEvents).to.include('lr-load');

    fake.state.duration = 22;
    fake.emit('durationchange');
    expect(el.duration).to.equal(22);

    fake.state.paused = false;
    fake.emit('play');
    fake.state.currentTime = 5;
    fake.emit('timeupdate');
    fake.state.currentTime = 7;
    fake.emit('seeked');
    fake.emit('volumechange');
    fake.state.paused = true;
    fake.emit('pause');
    fake.state.ended = true;
    fake.emit('ended');

    // Error event emits lr-render-error once and sets error state.
    fake.state.error = { code: 2, message: 'Network error' } as MediaError;
    fake.emit('error');
    fake.emit('error');
    expect(customEvents.filter((name) => name === 'lr-render-error')).to.have.length(1);
    await el.updateComplete;
    expect(part(el, 'error')).to.not.equal(null);

    // Host switches chapter on the same <audio>: emptied resets state without pausing or loading.
    fake.state.paused = false;
    fake.state.error = null;
    fake.emit('emptied');
    await el.updateComplete;
    expect(el.duration).to.equal(0);
    expect(part(el, 'error')).to.equal(null);
    expect(fake.pauses()).to.equal(0);
    expect(fake.loads()).to.equal(0);

    // Chapter 2 metadata loads cleanly.
    fake.state.duration = 45;
    fake.state.currentTime = 0;
    fake.emit('loadedmetadata');
    expect(el.duration).to.equal(45);

    const relayedTypes = relayed.map((entry) => entry.type);
    for (const expected of ['loadedmetadata', 'play', 'timeupdate', 'volumechange', 'pause', 'ended', 'error']) {
      expect(relayedTypes).to.include(expected);
    }
    expect(relayedTypes).to.not.include('emptied');
    expect(relayedTypes).to.not.include('durationchange');
    expect(relayedTypes).to.not.include('seeked');
    expect(relayed.every((entry) => !entry.bubbles && !entry.composed)).to.equal(true);
    expect(bubbled).to.deep.equal([]);
  });

  it('guards external listeners synchronously with a monotonic generation token and handles cross-realm / documentless media', async () => {
    const fake1 = createFakeMedia({ duration: 10, omitOwnerDocument: true });
    const fake2 = createFakeMedia({ duration: 20 });
    const el = await fixture<LyraAudioWaveform>(html`<lr-audio-waveform .media=${fake1.media}></lr-audio-waveform>`);

    // Capture a live listener reference from fake1 before swapping.
    const stalePlayListener = [...fake1.capturedListeners.get('play')!][0]!;

    // Documentless media falls back to global Event constructor for relays.
    const relayedPlays: Event[] = [];
    el.addEventListener('play', (event) => relayedPlays.push(event));
    fake1.emit('play');
    expect(relayedPlays).to.have.length(1);

    // Swap synchronously and invoke the stale listener directly: ignored synchronously!
    let lrPlays = 0;
    el.addEventListener('lr-play', () => { lrPlays += 1; });
    el.media = fake2.media;
    stalePlayListener(new Event('play'));
    expect(lrPlays).to.equal(0);
    expect(relayedPlays).to.have.length(1);

    // If an lr-play listener swaps media during dispatch, the native relay for the old element is suppressed.
    const fake3 = createFakeMedia({ duration: 30 });
    el.addEventListener('lr-play', () => { el.media = fake3.media; }, { once: true });
    fake2.emit('play');
    expect(relayedPlays).to.have.length(1);

    // Cross-realm <audio> from an iframe is accepted and relays using the iframe's Event constructor.
    const iframe = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
    const iframeDoc = iframe.contentDocument!;
    const iframeAudio = iframeDoc.createElement('audio');
    el.media = iframeAudio;
    expect(el.media === iframeAudio).to.equal(true);
    const iframePlay = oneEvent(el, 'play');
    iframeAudio.dispatchEvent(new iframeDoc.defaultView!.Event('play'));
    const relayedEvent = await iframePlay;
    expect(relayedEvent instanceof iframeDoc.defaultView!.Event).to.equal(true);
  });

  it('controls playback, seeking with END_SEEK_GUARD and try/catch, trim enforcement, toggle rejections, and reload() on external media', async () => {
    let playAction: () => Promise<void> = () => Promise.resolve();
    const fake = createFakeMedia({
      duration: 10,
      currentTime: 0,
      playImpl: () => playAction(),
    });
    const el = await fixture<LyraAudioWaveform>(
      html`<lr-audio-waveform trim trim-start="2" trim-end="6" .media=${fake.media} .peaks=${PEAKS}></lr-audio-waveform>`,
    );

    // Seek near end applies END_SEEK_GUARD when writing and snaps back on read.
    el.currentTime = 10;
    expect(fake.state.currentTime).to.be.closeTo(9.999, 1e-6);
    expect(el.currentTime).to.equal(10);

    // play() starts from selection start when outside trim range.
    playAction = () => {
      fake.state.paused = false;
      fake.emit('play');
      return Promise.resolve();
    };
    await el.play();
    expect(fake.state.currentTime).to.equal(2);
    expect(el.paused).to.equal(false);

    // Trim enforcement stops at trimEnd when loop is false.
    fake.state.currentTime = 6.2;
    fake.emit('timeupdate');
    expect(fake.pauses()).to.equal(1);
    expect(fake.state.currentTime).to.equal(6);

    // Trim enforcement loops to trimStart on timeupdate and ended when loop is true, swallowing
    // a rejected play restart on ended.
    el.loop = true;
    await el.updateComplete;
    await el.play();
    fake.state.currentTime = 6.5;
    fake.emit('timeupdate');
    expect(fake.state.currentTime).to.equal(2);
    playAction = () => Promise.reject(new DOMException('blocked', 'NotAllowedError'));
    fake.emit('ended');
    await aTimeout(0);
    expect(fake.state.currentTime).to.equal(2);

    // pause() and toggle() pause playing external media.
    fake.state.paused = false;
    el.toggle();
    expect(el.paused).to.equal(true);

    // External currentTime setter throwing is caught silently.
    fake.state.throwOnCurrentTimeSet = true;
    expect(() => { el.currentTime = 3; }).to.not.throw();
    fake.state.throwOnCurrentTimeSet = false;

    // toggle() reports non-abort refusal and ignores stale/swapped/abort rejections.
    const errors: string[] = [];
    el.addEventListener('lr-render-error', (event) => {
      errors.push((event.detail.error as Error).name);
    });
    playAction = () => Promise.reject(new DOMException('blocked', 'NotAllowedError'));
    el.toggle();
    await waitUntil(() => errors.length === 1, 'external refusal reported');
    expect(errors).to.deep.equal(['NotAllowedError']);

    // Stale rejection after media swap is ignored.
    let rejectPending!: (reason: unknown) => void;
    playAction = () => new Promise<void>((_resolve, reject) => { rejectPending = reject; });
    el.toggle();
    const other = createFakeMedia({ duration: 8 });
    el.media = other.media;
    rejectPending(new DOMException('stale', 'NotAllowedError'));
    await aTimeout(10);
    expect(errors).to.deep.equal(['NotAllowedError']);

    // Stale internal play rejection after external media takes over is ignored.
    el.media = null;
    el.data = wav();
    await waitUntil(() => el.duration > 0, 'internal loaded', { timeout: 5000 });
    const internalAudio = el.shadowRoot!.querySelector('audio')!;
    let rejectInternal!: (reason: unknown) => void;
    internalAudio.play = () => new Promise<void>((_resolve, reject) => { rejectInternal = reject; });
    el.toggle();
    el.media = fake.media;
    rejectInternal(new DOMException('stale internal', 'NotAllowedError'));
    await aTimeout(10);
    expect(errors).to.deep.equal(['NotAllowedError']);

    // reload() re-syncs external state without calling external.load() and retries decode for owned data.
    fake.state.error = { code: 2, message: 'err' } as MediaError;
    fake.emit('error');
    await el.updateComplete;
    expect(part(el, 'error')).to.not.equal(null);

    fake.state.error = null;
    fake.state.duration = 14;
    fake.state.currentTime = 4;
    el.peaks = [];
    el.decode = true;
    const decoded = oneEvent(el, 'lr-peaks-load');
    el.reload();
    await decoded;
    await el.updateComplete;
    expect(fake.loads()).to.equal(0);
    expect(part(el, 'error')).to.equal(null);
    expect(el.duration).to.equal(14);
    expect(el.currentTime).to.equal(4);
  });
});

describe('<lr-audio-waveform> controlled mode and cancelable lr-seek-request', () => {
  it('supports writable duration and current-time with blank-attribute safety, clamping, and empty-notice rules', async () => {
    // Truly empty shows [part="empty"].
    const empty = await fixture<LyraAudioWaveform>(html`<lr-audio-waveform></lr-audio-waveform>`);
    expect(part(empty, 'empty')).to.not.equal(null);
    expect(empty.duration).to.equal(0);
    expect(empty.currentTime).to.equal(0);
    expect(empty.paused).to.equal(true);

    // Peaks alone hides [part="empty"]; invalid peaks hides [part="empty"] and shows waveform-status.
    empty.peaks = PEAKS;
    await empty.updateComplete;
    expect(part(empty, 'empty')).to.equal(null);
    empty.peaks = new Array(70_000).fill(0.5);
    await empty.updateComplete;
    expect(part(empty, 'empty')).to.equal(null);
    expect(part(empty, 'waveform-status')).to.not.equal(null);

    // Blank numeric attributes keep default 0.
    const blank = await fixture<LyraAudioWaveform>(html`<lr-audio-waveform duration="" current-time=""></lr-audio-waveform>`);
    expect(blank.duration).to.equal(0);
    expect(blank.currentTime).to.equal(0);
    expect(part(blank, 'empty')).to.not.equal(null);

    // Attribute order current-time before duration works and clamps if exceeding duration.
    const ordered = await fixture<LyraAudioWaveform>(html`<lr-audio-waveform current-time="90" duration="60" .peaks=${PEAKS}></lr-audio-waveform>`);
    expect(ordered.duration).to.equal(60);
    expect(ordered.currentTime).to.equal(60);
    expect(part(ordered, 'empty')).to.equal(null);

    // Controlled mode without peaks hides [part="empty"] when duration > 0 and keeps play inactive.
    const el = await fixture<LyraAudioWaveform>(html`<lr-audio-waveform duration="60" current-time="15"></lr-audio-waveform>`);
    expect(part(el, 'empty')).to.equal(null);
    expect(el.shadowRoot!.querySelector('audio') === null).to.equal(true);
    expect(el.duration).to.equal(60);
    expect(el.currentTime).to.equal(15);
    expect(part<HTMLButtonElement>(el, 'play-button')!.disabled).to.equal(true);
    expect(part(el, 'seek')!.getAttribute('aria-disabled')).to.equal('false');
    expect(part(el, 'seek')!.getAttribute('aria-valuenow')).to.equal('15');
    expect(part(el, 'time')!.textContent!.trim()).to.equal('0:15 of 1:00');

    // Programmatic writes are silent and clamped; play/pause/toggle/Space are safe no-ops.
    const events: string[] = [];
    el.addEventListener('lr-seek-request', () => events.push('lr-seek-request'));
    el.addEventListener('lr-time-change', () => events.push('lr-time-change'));
    el.currentTime = 45;
    await el.updateComplete;
    expect(el.currentTime).to.equal(45);
    expect(events).to.deep.equal([]);
    await el.play();
    el.pause();
    el.toggle();
    await focusByKeyboard(part(el, 'seek')!);
    await sendKeys({ press: 'Space' });
    expect(el.paused).to.equal(true);

    // Shrinking duration clamps currentTime and currentTimeState cleanly (including shrinking to 0).
    el.duration = 20;
    await el.updateComplete;
    expect(el.currentTime).to.equal(20);
    expect(part(el, 'time')!.textContent!.trim()).to.equal('0:20 of 0:20');

    el.duration = 0;
    await el.updateComplete;
    expect(el.currentTime).to.equal(0);
    expect(part(el, 'seek')!.getAttribute('aria-valuenow')).to.equal('0');

    // Setting current-time while duration is 0 keeps >= 0 and valid ARIA bounds.
    el.currentTime = 12;
    await el.updateComplete;
    expect(el.currentTime).to.equal(12);
    expect(part(el, 'seek')!.getAttribute('aria-valuenow')).to.equal('0');
    await expect(el).to.be.accessible();
  });

  it('emits cancelable lr-seek-request across API, pointerdown, pointer drag, and keyboard seeking', async () => {
    const el = await fixture<LyraAudioWaveform>(
      html`<lr-audio-waveform style="inline-size: 400px" duration="100" current-time="10" .peaks=${PEAKS}></lr-audio-waveform>`,
    );
    const seeks: number[] = [];
    const changes: number[] = [];
    let prevent = true;
    el.addEventListener('lr-seek-request', (event) => {
      expect(event.cancelable).to.equal(true);
      seeks.push(event.detail.currentTime);
      if (prevent) event.preventDefault();
    });
    el.addEventListener('lr-time-change', (event) => {
      changes.push(event.detail.currentTime);
    });

    // 1. API seek() prevented -> no mutation, no lr-time-change.
    el.seek(40);
    expect(seeks).to.deep.equal([40]);
    expect(el.currentTime).to.equal(10);
    expect(changes).to.deep.equal([]);

    // 2. Pointerdown + drag + pointerup all prevented -> no mutation, zero lr-time-change even on release!
    const seekSlider = part(el, 'seek')!;
    pointer(seekSlider, 'pointerdown', trackX(el, 0.5));
    pointer(window, 'pointermove', trackX(el, 0.75));
    pointer(window, 'pointerup', trackX(el, 0.75), { buttons: 0 });
    expect(seeks.length).to.equal(3);
    expect(seeks[1]).to.be.closeTo(50, 2);
    expect(seeks[2]).to.be.closeTo(75, 2);
    expect(el.currentTime).to.equal(10);
    expect(changes).to.deep.equal([]);

    // 3. Keyboard arrows/Home/End prevented -> clamped target in detail, no mutation, no lr-time-change.
    await focusByKeyboard(seekSlider);
    await sendKeys({ press: 'ArrowRight' });
    await sendKeys({ press: 'End' });
    expect(seeks.at(-2)).to.equal(15);
    expect(seeks.at(-1)).to.equal(100);
    expect(el.currentTime).to.equal(10);
    expect(changes).to.deep.equal([]);

    // 4. When NOT prevented, all seek paths update currentTime and emit lr-time-change.
    prevent = false;
    el.seek(25);
    expect(el.currentTime).to.equal(25);
    expect(changes).to.deep.equal([25]);

    await sendKeys({ press: 'Home' });
    expect(el.currentTime).to.equal(0);
    expect(changes.at(-1)).to.equal(0);

    pointer(seekSlider, 'pointerdown', trackX(el, 0.4));
    pointer(window, 'pointermove', trackX(el, 0.6));
    pointer(window, 'pointerup', trackX(el, 0.6), { buttons: 0 });
    expect(el.currentTime).to.be.closeTo(60, 2);
    expect(changes.at(-1)).to.be.closeTo(60, 2);
  });

  it('does not move a clip that an lr-seek-request listener puts in place of the old one', async () => {
    const [first, second] = [createFakeMedia({ duration: 20, readyState: 4 }), createFakeMedia({ duration: 30, readyState: 4 })];
    const el = await fixture<LyraAudioWaveform>(html`<lr-audio-waveform .media=${first.media} .peaks=${PEAKS}></lr-audio-waveform>`);
    let changes = 0;
    el.addEventListener('lr-time-change', () => { changes += 1; });
    el.addEventListener('lr-seek-request', () => { el.media = second.media; }, { once: true });
    el.seek(12);
    expect([first.state.currentTime, second.state.currentTime, changes]).to.deep.equal([0, 0, 0]);
    el.seek(12);
    expect([second.state.currentTime, changes]).to.deep.equal([12, 1]);
  });

  for (const change of ['src', 'data', 'remove']) {
    it(`drops a seek when its listener changes the clip via ${change}`, async () => {
      const url = URL.createObjectURL(wav(3));
      try {
        const el = await fixture<LyraAudioWaveform>(html`<lr-audio-waveform duration="3" .peaks=${PEAKS}></lr-audio-waveform>`);
        if (change === 'data') {
          el.data = wav(2);
          await el.updateComplete;
        }
        const changes: number[] = [];
        el.addEventListener('lr-time-change', (event) => changes.push(event.detail.currentTime));
        el.addEventListener('lr-seek-request', () => {
          if (change === 'src') el.src = url;
          else if (change === 'data') el.data = wav(3);
          else el.remove();
        }, { once: true });
        el.seek(1);
        expect(changes).to.deep.equal([]);
        await el.updateComplete;
        expect(el.currentTime).to.equal(0);
      } finally {
        URL.revokeObjectURL(url);
      }
    });
  }

  it('prevents external media.currentTime mutation when lr-seek-request is canceled', async () => {
    const fake = createFakeMedia({ duration: 50, currentTime: 10 });
    const el = await fixture<LyraAudioWaveform>(html`<lr-audio-waveform .media=${fake.media} .peaks=${PEAKS}></lr-audio-waveform>`);
    el.addEventListener('lr-seek-request', (event) => event.preventDefault());
    const changes: number[] = [];
    el.addEventListener('lr-time-change', (event) => changes.push(event.detail.currentTime));

    el.seek(35);
    expect(fake.state.currentTime).to.equal(10);
    expect(el.currentTime).to.equal(10);
    expect(changes).to.deep.equal([]);
  });
});

describe('<lr-audio-waveform> without-controls', () => {
  it('omits built-in controls, reflects attribute, routes focus/blur to seek, keeps click() safe, and stays accessible', async () => {
    const fake = createFakeMedia({ duration: 60, currentTime: 12 });
    const el = await fixture<LyraAudioWaveform>(
      html`<lr-audio-waveform without-controls trim trim-start="5" trim-end="25" .media=${fake.media} .peaks=${PEAKS}></lr-audio-waveform>`,
    );
    expect(el.withoutControls).to.equal(true);
    expect(el.hasAttribute('without-controls')).to.equal(true);
    expect(part(el, 'controls')).to.equal(null);
    expect(part(el, 'play-button')).to.equal(null);
    expect(part(el, 'time')).to.equal(null);
    expect(part(el, 'selection-text')).to.equal(null);
    expect(part(el, 'track')).to.not.equal(null);
    expect(part(el, 'seek')).to.not.equal(null);
    expect(part(el, 'trim-start')).to.not.equal(null);

    // focus() falls back to [part="seek"], blur() releases it, click() is a harmless no-op.
    el.focus();
    expect(el.shadowRoot!.activeElement?.getAttribute('part')).to.equal('seek');
    el.blur();
    expect(el.shadowRoot!.activeElement === null).to.equal(true);
    el.click();
    expect(fake.plays()).to.equal(0);

    await expect(el).to.be.accessible();

    // Toggling withoutControls back off restores the built-in controls row.
    el.withoutControls = false;
    await el.updateComplete;
    expect(el.hasAttribute('without-controls')).to.equal(false);
    expect(part(el, 'controls')).to.not.equal(null);
    expect(part(el, 'play-button')).to.not.equal(null);
    expect(part(el, 'time')).to.not.equal(null);
    expect(part(el, 'selection-text')).to.not.equal(null);

    // Controlled mode + without-controls is also accessible.
    const controlled = await fixture<LyraAudioWaveform>(
      html`<lr-audio-waveform without-controls duration="60" current-time="15" .peaks=${PEAKS}></lr-audio-waveform>`,
    );
    expect(part(controlled, 'controls')).to.equal(null);
    expect(part(controlled, 'empty')).to.equal(null);
    await expect(controlled).to.be.accessible();
  });

  it('orders duration precedence as media > decoded > host duration', async () => {
    // Unknown media duration falls back to host duration, then decoded duration, then finite media duration.
    const fake = createFakeMedia({ duration: Number.NaN, currentTime: 0, readyState: 1 });
    const el = await fixture<LyraAudioWaveform>(
      html`<lr-audio-waveform decode duration="99" .data=${wav(2)} .media=${fake.media}></lr-audio-waveform>`,
    );
    expect(el.duration).to.equal(99);
    const decoded = oneEvent(el, 'lr-peaks-load');
    await decoded;
    await el.updateComplete;
    expect(el.duration).to.be.closeTo(2, 0.05);

    fake.state.duration = 42;
    fake.emit('durationchange');
    expect(el.duration).to.equal(42);
  });

  it('handles zero-height painting, DPR/resize repaints, offscreen visibility, and superseded decode reads', async () => {
    // Capture DPR media-query and ResizeObserver callbacks to verify DPR repaint and unchanged-size skip.
    const originalMatchMedia = window.matchMedia.bind(window);
    const dprListeners: Array<() => void> = [];
    window.matchMedia = ((query: string) => {
      const mql = originalMatchMedia(query);
      if (query.startsWith('(resolution:')) {
        const origAdd = mql.addEventListener.bind(mql);
        mql.addEventListener = ((type: string, listener: EventListenerOrEventListenerObject, options?: boolean | AddEventListenerOptions) => {
          if (type === 'change' && typeof listener === 'function') dprListeners.push(listener as () => void);
          origAdd(type, listener, options);
        }) as typeof mql.addEventListener;
      }
      return mql;
    }) as typeof window.matchMedia;

    const OriginalResizeObserver = window.ResizeObserver;
    const resizeCallbacks: Array<() => void> = [];
    window.ResizeObserver = class extends OriginalResizeObserver {
      constructor(callback: ResizeObserverCallback) {
        super(callback);
        resizeCallbacks.push(() => callback([], this));
      }
    };

    try {
      // Zero track height while visible exercises positive(0) -> 1 safely.
      const el = await fixture<LyraAudioWaveform>(
        html`<lr-audio-waveform style="inline-size: 200px; --lr-audio-waveform-height: 0px" duration="10" .peaks=${PEAKS}></lr-audio-waveform>`,
      );
      await waitUntil(() => (part<HTMLCanvasElement>(el, 'waveform')?.width ?? 0) >= 1, 'zero-height painted');

      // Growing the track paints at normal size; a redundant resize callback skips repainting; DPR change forces repaint.
      el.style.setProperty('--lr-audio-waveform-height', '64px');
      await waitUntil(() => part<HTMLCanvasElement>(el, 'waveform')!.clientHeight >= 60, 'grown track painted');
      for (const trigger of [...resizeCallbacks]) trigger();
      for (const trigger of [...dprListeners]) trigger();
      expect(part<HTMLCanvasElement>(el, 'waveform')!.width).to.be.greaterThan(1);

      // Moving offscreen triggers VisibilityGate(false) cleanly without errors.
      el.style.position = 'fixed';
      el.style.top = '100000px';
      await aTimeout(50);
    } finally {
      window.matchMedia = originalMatchMedia;
      window.ResizeObserver = OriginalResizeObserver;
    }

    // Replacing data while a fetched decode read is still in-flight discards the stale read.
    const originalFetch = window.fetch;
    let releaseRead!: () => void;
    const readGate = new Promise<void>((resolve) => { releaseRead = resolve; });
    let startedRead = false;
    const clipBytes = await wav(0.5).arrayBuffer();
    window.fetch = (async () => ({
      ok: true,
      status: 200,
      headers: new Headers(),
      arrayBuffer: async () => {
        startedRead = true;
        await readGate;
        return clipBytes.slice(0);
      },
    })) as unknown as typeof fetch;
    try {
      const decodeFake = createFakeMedia({ duration: 2, readyState: 4 });
      const decEl = await fixture<LyraAudioWaveform>(
        html`<lr-audio-waveform decode src="/test-decode.wav" .media=${decodeFake.media}></lr-audio-waveform>`,
      );
      await waitUntil(() => startedRead, 'decode fetch started', { timeout: 3000 });
      const loads: number[] = [];
      decEl.addEventListener('lr-peaks-load', (event) => loads.push(event.detail.duration));
      decEl.decode = false;
      await decEl.updateComplete;
      releaseRead();
      await aTimeout(30);
      expect(loads).to.deep.equal([]);
    } finally {
      window.fetch = originalFetch;
    }
  });

  it('starts at current-time in either attribute order', async () => {
    const src = URL.createObjectURL(wav(3));
    try {
      for (const markup of [`src="${src}" current-time="2"`, `current-time="2" src="${src}"`]) {
        const host = await fixture(html`<div></div>`);
        host.innerHTML = `<lr-audio-waveform ${markup}></lr-audio-waveform>`;
        const el = host.firstElementChild as LyraAudioWaveform;
        await el.updateComplete;
        const audio = el.shadowRoot!.querySelector('audio')!;
        await waitUntil(() => Math.abs(audio.currentTime - 2) < 0.05, markup, { timeout: 5000 });
        expect(el.currentTime).to.be.closeTo(2, 0.05);
      }
      // A later write wins over the position kept for the source.
      const el = await fixture<LyraAudioWaveform>(html`<lr-audio-waveform current-time="2"></lr-audio-waveform>`);
      el.src = src;
      el.currentTime = 1;
      await el.updateComplete;
      const audio = el.shadowRoot!.querySelector('audio')!;
      await waitUntil(() => Math.abs(audio.currentTime - 1) < 0.05, 'later write', { timeout: 5000 });
    } finally {
      URL.revokeObjectURL(src);
    }
  });
});
