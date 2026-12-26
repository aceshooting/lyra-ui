import { aTimeout, expect, fixture, html } from '@open-wc/testing';
import { wav } from '../../../../test/wav-fixture.js';
import '../../lr-audio-player.js';
import type {
  LyraAudioPlayer,
  LyraAudioPlayerItem,
  LyraMediaSessionArtwork,
  LyraMediaSessionConfig,
  LyraMediaSessionInput,
} from '../../lr-audio-player.js';

interface AudioSessionProbe {
  readonly handlers: Map<MediaSessionAction, MediaSessionActionHandler | null>;
  readonly positions: Array<MediaPositionState | undefined>;
  metadata: MediaMetadataInit | null;
  playbackState: MediaSessionPlaybackState;
  calls: number;
  restore(): void;
}

const createdUrls: string[] = [];

function createWavUrl(seconds = 2): string {
  const url = URL.createObjectURL(wav(seconds));
  createdUrls.push(url);
  return url;
}

function stubWindowMediaSession(): AudioSessionProbe {
  const handlers = new Map<MediaSessionAction, MediaSessionActionHandler | null>();
  const positions: Array<MediaPositionState | undefined> = [];
  const state: AudioSessionProbe = {
    handlers,
    positions,
    metadata: null,
    playbackState: 'none',
    calls: 0,
    restore() {},
  };
  const fakeSession = {
    get metadata() { return state.metadata; },
    set metadata(value: MediaMetadataInit | null) { state.calls += 1; state.metadata = value; },
    get playbackState() { return state.playbackState; },
    set playbackState(value: MediaSessionPlaybackState) { state.calls += 1; state.playbackState = value; },
    setActionHandler(action: MediaSessionAction, fn: MediaSessionActionHandler | null) {
      state.calls += 1;
      handlers.set(action, fn);
    },
    setPositionState(pos?: MediaPositionState) {
      state.calls += 1;
      positions.push(pos ? { ...pos } : undefined);
    },
  };
  class StubMetadata {
    title: string;
    artist: string;
    album: string;
    artwork: MediaImage[];
    constructor(init: MediaMetadataInit = {}) {
      this.title = init.title ?? '';
      this.artist = init.artist ?? '';
      this.album = init.album ?? '';
      this.artwork = (init.artwork ?? []).map((entry) => ({ ...entry }));
    }
  }
  const ownNav = Object.getOwnPropertyDescriptor(navigator, 'mediaSession');
  const ownMeta = Object.getOwnPropertyDescriptor(window, 'MediaMetadata');
  Object.defineProperty(navigator, 'mediaSession', { configurable: true, get: () => fakeSession });
  Object.defineProperty(window, 'MediaMetadata', { configurable: true, writable: true, value: StubMetadata });
  state.restore = () => {
    if (ownNav) Object.defineProperty(navigator, 'mediaSession', ownNav);
    else delete (navigator as unknown as Record<string, unknown>)['mediaSession'];
    if (ownMeta) Object.defineProperty(window, 'MediaMetadata', ownMeta);
    else delete (window as unknown as Record<string, unknown>)['MediaMetadata'];
  };
  return state;
}

function stubAudio(audio: HTMLAudioElement, initialDuration = 120) {
  let paused = true;
  let duration = initialDuration;
  let currentTime = 0;
  let playbackRate = 1;
  let playCalls = 0;
  let pauseCalls = 0;
  let fastSeekTime: number | null = null;
  let playImpl: () => Promise<void> = () => {
    playCalls += 1;
    paused = false;
    audio.dispatchEvent(new Event('play'));
    return Promise.resolve();
  };
  Object.defineProperties(audio, {
    readyState: { configurable: true, get: () => 4 },
    duration: { configurable: true, get: () => duration },
    paused: { configurable: true, get: () => paused },
    ended: { configurable: true, get: () => false },
    currentTime: {
      configurable: true,
      get: () => currentTime,
      set: (value: number) => { currentTime = value; },
    },
    playbackRate: {
      configurable: true,
      get: () => playbackRate,
      set: (value: number) => { playbackRate = value; },
    },
    play: {
      configurable: true,
      value: () => playImpl(),
    },
    pause: {
      configurable: true,
      value: () => {
        pauseCalls += 1;
        if (!paused) {
          paused = true;
          audio.dispatchEvent(new Event('pause'));
        }
      },
    },
    fastSeek: {
      configurable: true,
      value: (time: number) => {
        fastSeekTime = time;
        currentTime = time;
      },
    },
  });
  return {
    get playCalls() { return playCalls; },
    get pauseCalls() { return pauseCalls; },
    get fastSeekTime() { return fastSeekTime; },
    get currentTime() { return currentTime; },
    set duration(next: number) { duration = next; },
    set currentTime(next: number) { currentTime = next; },
    set playImpl(next: () => Promise<void>) { playImpl = next; },
  };
}

describe('<lr-audio-player> Media Session API', () => {
  let ms: AudioSessionProbe;

  beforeEach(() => {
    ms = stubWindowMediaSession();
  });

  afterEach(() => {
    ms.restore();
    while (createdUrls.length > 0) {
      URL.revokeObjectURL(createdUrls.pop()!);
    }
  });

  it('defaults to disabled with zero navigator.mediaSession writes across all disabled inputs', async () => {
    const src1 = createWavUrl(2);
    const src2 = createWavUrl(2);
    const el = await fixture<LyraAudioPlayer>(html`
      <lr-audio-player
        heading="Episode 1"
        subtitle="Host"
        .items=${[
          { id: '1', src: src1, title: 'Track 1', duration: 60 },
          { id: '2', src: src2, title: 'Track 2', duration: 90 },
        ]}
      ></lr-audio-player>
    `);
    expect(el.mediaSession).to.be.null;
    const audio = el.getAudioElement()!;
    stubAudio(audio, 60);

    for (const disabled of [null, false, [] as unknown as LyraMediaSessionInput]) {
      el.mediaSession = disabled;
      await el.updateComplete;
      await el.play();
      el.seek(12);
      el.setPlaybackRate(1.25);
      el.next();
      el.pause();
    }
    el.remove();
    await aTimeout(0);
    expect(ms.calls).to.equal(0);
  });

  it('uses heading/subtitle/aria-label fallbacks, merges explicit overrides, handles actions/events, and releases cleanly', async () => {
    const src1 = createWavUrl(2);
    const src2 = createWavUrl(2);
    const el = await fixture<LyraAudioPlayer>(html`
      <lr-audio-player
        src=${src1}
        heading="Chapter 1"
        subtitle="A. Writer"
        aria-label="Fallback Host Label"
        skip-backward-seconds="12"
      ></lr-audio-player>
    `);
    const audio = el.getAudioElement()!;
    const mock = stubAudio(audio, 120);
    el.mediaSession = true;
    await el.updateComplete;

    audio.dispatchEvent(new Event('loadedmetadata'));
    await el.play();

    expect(ms.playbackState).to.equal('playing');
    expect(ms.metadata).to.deep.equal({
      title: 'Chapter 1',
      artist: 'A. Writer',
      album: '',
      artwork: [],
    });
    expect(ms.positions.at(-1)).to.deep.equal({ duration: 120, playbackRate: 1, position: 0 });
    expect(ms.handlers.get('previoustrack')).to.be.null;
    expect(ms.handlers.get('nexttrack')).to.be.null;

    // Default skipSeconds comes from skipBackwardSeconds (12).
    ms.handlers.get('seekforward')?.({ action: 'seekforward' });
    expect(el.currentTime).to.equal(12);
    expect(ms.positions.at(-1)).to.deep.equal({ duration: 120, playbackRate: 1, position: 12 });

    // Updating skipBackwardSeconds updates Media Session skip step when not overridden.
    el.skipBackwardSeconds = 8;
    await el.updateComplete;
    ms.handlers.get('seekbackward')?.({ action: 'seekbackward' });
    expect(el.currentTime).to.equal(4);

    // Clearing heading falls back to host aria-label; clearing aria-label yields empty title.
    el.heading = '';
    el.subtitle = '';
    await el.updateComplete;
    expect(ms.metadata).to.deep.equal({
      title: 'Fallback Host Label',
      artist: '',
      album: '',
      artwork: [],
    });

    el.removeAttribute('aria-label');
    el.requestUpdate();
    await el.updateComplete;
    expect(ms.metadata?.title).to.equal('');

    // Explicit mediaSession config overrides metadata, sanitizes artwork, and overrides skipSeconds.
    const artwork: readonly LyraMediaSessionArtwork[] = [
      { src: 'javascript:alert(1)' },
      { src: 'https://example.test/cover.png', sizes: '512x512', type: 'image/png' },
    ];
    const config: LyraMediaSessionConfig = {
      title: 'Explicit Title',
      artist: 'Explicit Artist',
      album: 'Explicit Album',
      artwork,
      skipSeconds: 20,
    };
    el.mediaSession = config;
    await el.updateComplete;
    expect(ms.metadata).to.deep.equal({
      title: 'Explicit Title',
      artist: 'Explicit Artist',
      album: 'Explicit Album',
      artwork: [{ src: 'https://example.test/cover.png', sizes: '512x512', type: 'image/png' }],
    });

    // Action handlers: seekforward/seekbackward (with explicit skipSeconds & seekOffset), seekto (fastSeek + normal), pause, play.
    ms.handlers.get('seekforward')?.({ action: 'seekforward' });
    expect(el.currentTime).to.equal(24);
    ms.handlers.get('seekbackward')?.({ action: 'seekbackward', seekOffset: 5 });
    expect(el.currentTime).to.equal(19);
    ms.handlers.get('seekto')?.({ action: 'seekto', seekTime: 45, fastSeek: true });
    expect(mock.fastSeekTime).to.equal(45);
    audio.dispatchEvent(new Event('seeked'));
    expect(el.currentTime).to.equal(45);
    expect(ms.positions.at(-1)?.position).to.equal(45);

    ms.handlers.get('seekto')?.({ action: 'seekto', seekTime: 60, fastSeek: false });
    expect(el.currentTime).to.equal(60);

    ms.handlers.get('pause')?.({ action: 'pause' });
    expect(mock.pauseCalls).to.equal(1);
    expect(ms.playbackState).to.equal('paused');

    ms.handlers.get('play')?.({ action: 'play' });
    expect(mock.playCalls).to.equal(2);
    expect(ms.playbackState).to.equal('playing');

    // Rate changes (setPlaybackRate, property write, native ratechange) and durationchange sync position state.
    el.setPlaybackRate(1.5);
    expect(ms.positions.at(-1)?.playbackRate).to.equal(1.5);

    el.playbackRate = 1.75;
    await el.updateComplete;
    expect(ms.positions.at(-1)?.playbackRate).to.equal(1.75);

    audio.playbackRate = 2;
    audio.dispatchEvent(new Event('ratechange'));
    expect(ms.positions.at(-1)?.playbackRate).to.equal(2);

    mock.duration = 240;
    audio.dispatchEvent(new Event('durationchange'));
    expect(ms.positions.at(-1)?.duration).to.equal(240);

    // Direct currentTime property write syncs position state in updated().
    el.currentTime = 90;
    await el.updateComplete;
    expect(ms.positions.at(-1)?.position).to.equal(90);

    // Native error, playback rejection, and ended transition playbackState to paused.
    audio.dispatchEvent(new Event('error'));
    expect(ms.playbackState).to.equal('paused');

    await el.play();
    expect(ms.playbackState).to.equal('playing');
    audio.dispatchEvent(new Event('ended'));
    expect(ms.playbackState).to.equal('paused');

    await el.play();
    mock.playImpl = () => Promise.reject(new DOMException('Blocked', 'NotAllowedError'));
    ms.handlers.get('play')?.({ action: 'play' });
    await aTimeout(0);
    expect(ms.playbackState).to.equal('paused');

    // Swapping src while owning pauses & syncs track; clearing src releases session.
    mock.playImpl = () => {
      audio.dispatchEvent(new Event('play'));
      return Promise.resolve();
    };
    await el.play();
    expect(ms.playbackState).to.equal('playing');
    el.src = src2;
    await el.updateComplete;
    expect(ms.playbackState).to.equal('paused');

    el.src = '';
    await el.updateComplete;
    expect(ms.metadata).to.be.null;
    expect(ms.playbackState).to.equal('none');
    expect(ms.handlers.get('play')).to.be.null;

    // Re-enable with duration === 0 covers seeked with unknown duration, then disabling clears cleanly.
    el.src = src1;
    mock.duration = 0;
    await el.updateComplete;
    await el.play();
    mock.currentTime = 10;
    audio.dispatchEvent(new Event('seeked'));
    expect(el.currentTime).to.equal(10);

    el.mediaSession = false;
    await el.updateComplete;
    expect(ms.metadata).to.be.null;
    expect(ms.playbackState).to.equal('none');
  });

  it('coordinates playlist track metadata, previoustrack/nexttrack with repeat, and unsafe/paused track switches', async () => {
    const src1 = createWavUrl(2);
    const src2 = createWavUrl(2);
    const src3 = createWavUrl(2);
    const items: LyraAudioPlayerItem[] = [
      { id: 't1', src: src1, title: 'Track 1', artist: 'Artist 1', album: 'Album 1', duration: 100 },
      { id: 't2', src: src2, title: '', duration: 150 },
      { id: 't3', src: src3, title: 'Track 3', artist: 'Artist 3', album: 'Album 3', duration: 200 },
    ];
    const el = await fixture<LyraAudioPlayer>(html`
      <lr-audio-player
        heading="Fallback Heading"
        subtitle="Fallback Subtitle"
        .items=${items}
      ></lr-audio-player>
    `);
    const audio = el.getAudioElement()!;
    stubAudio(audio, 100);
    el.mediaSession = { artwork: [{ src: 'https://example.test/playlist.jpg' }] };
    await el.updateComplete;

    await el.play();
    expect(ms.metadata).to.deep.equal({
      title: 'Track 1',
      artist: 'Artist 1',
      album: 'Album 1',
      artwork: [{ src: 'https://example.test/playlist.jpg' }],
    });
    expect(ms.handlers.get('previoustrack')).to.be.null;
    expect(ms.handlers.get('nexttrack')).to.be.a('function');

    // nexttrack moves 0 -> 1; blank item title/artist fall back to heading/subtitle.
    ms.handlers.get('nexttrack')?.({ action: 'nexttrack' });
    await el.updateComplete;
    expect(el.activeIndex).to.equal(1);
    expect(ms.metadata).to.deep.equal({
      title: 'Fallback Heading',
      artist: 'Fallback Subtitle',
      album: '',
      artwork: [{ src: 'https://example.test/playlist.jpg' }],
    });
    expect(ms.handlers.get('previoustrack')).to.be.a('function');
    expect(ms.handlers.get('nexttrack')).to.be.a('function');

    // nexttrack moves 1 -> 2 (final track): nexttrack disabled under repeat="none".
    ms.handlers.get('nexttrack')?.({ action: 'nexttrack' });
    await el.updateComplete;
    expect(el.activeIndex).to.equal(2);
    expect(ms.metadata?.title).to.equal('Track 3');
    expect(ms.handlers.get('previoustrack')).to.be.a('function');
    expect(ms.handlers.get('nexttrack')).to.be.null;

    // Enabling repeat="all" while playing activates nexttrack without pausing playback and wraps 2 -> 0.
    el.repeat = 'all';
    await el.updateComplete;
    expect(ms.playbackState).to.equal('playing');
    expect(ms.handlers.get('nexttrack')).to.be.a('function');
    expect(ms.handlers.get('previoustrack')).to.be.a('function');

    ms.handlers.get('nexttrack')?.({ action: 'nexttrack' });
    await el.updateComplete;
    expect(el.activeIndex).to.equal(0);
    expect(ms.metadata?.title).to.equal('Track 1');

    // previoustrack wraps 0 -> 2 under repeat="all".
    ms.handlers.get('previoustrack')?.({ action: 'previoustrack' });
    await el.updateComplete;
    expect(el.activeIndex).to.equal(2);

    // Paused track switch via goTo() keeps playbackState paused and updates metadata.
    el.pause();
    expect(ms.playbackState).to.equal('paused');
    el.goTo(0);
    await el.updateComplete;
    expect(ms.playbackState).to.equal('paused');
    expect(ms.metadata?.title).to.equal('Track 1');

    // Switching to an unsafe track pauses Media Session and updates track metadata.
    el.items = [
      { id: 'ok', src: src1, title: 'Valid Track', duration: 80 },
      { id: 'bad', src: 'javascript:alert(1)', title: 'Bad Track', duration: 80 },
    ];
    await el.updateComplete;
    await el.play();
    expect(ms.playbackState).to.equal('playing');
    el.next();
    await el.updateComplete;
    expect(ms.playbackState).to.equal('paused');
    expect(ms.metadata?.title).to.equal('Bad Track');
  });

  it('hands off ownership across players, survives same-task DOM move, and releases on disconnect', async () => {
    const src1 = createWavUrl(2);
    const src2 = createWavUrl(2);
    const wrap = await fixture<HTMLDivElement>(html`
      <div>
        <lr-audio-player src=${src1} heading="First Player"></lr-audio-player>
        <lr-audio-player src=${src2} heading="Second Player"></lr-audio-player>
      </div>
    `);
    const [first, second] = [...wrap.querySelectorAll<LyraAudioPlayer>('lr-audio-player')];
    stubAudio(first!.getAudioElement()!, 60);
    stubAudio(second!.getAudioElement()!, 90);
    first!.mediaSession = true;
    second!.mediaSession = true;
    await first!.updateComplete;
    await second!.updateComplete;

    await first!.play();
    expect(ms.metadata?.title).to.equal('First Player');

    // Same-task DOM move preserves playback and re-claims Media Session.
    const holder = document.createElement('div');
    document.body.appendChild(holder);
    holder.appendChild(first!);
    await aTimeout(0);
    expect(first!.playing).to.equal(true);
    expect(ms.metadata?.title).to.equal('First Player');
    expect(ms.playbackState).to.equal('playing');

    // Second player claims ownership; removing first player must not clobber second player.
    await second!.play();
    expect(ms.metadata?.title).to.equal('Second Player');
    first!.remove();
    await aTimeout(0);
    expect(ms.metadata?.title).to.equal('Second Player');
    expect(ms.playbackState).to.equal('playing');

    // Disconnecting second player clears session completely.
    second!.remove();
    await aTimeout(0);
    expect(ms.metadata).to.be.null;
    expect(ms.playbackState).to.equal('none');
    expect(ms.handlers.get('play')).to.be.null;
    holder.remove();
  });
});
