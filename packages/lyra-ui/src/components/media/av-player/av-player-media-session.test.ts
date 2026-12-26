import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-av-player.js';
import type { LyraAvPlayer } from '../../lr-av-player.js';
import { MP3_SRC, mediaEl } from '../../../../test/av-player-fixtures.js';

interface StubSession {
  readonly handlers: Map<MediaSessionAction, MediaSessionActionHandler | null>;
  readonly positions: Array<MediaPositionState | undefined>;
  metadata: MediaMetadataInit | null;
  playbackState: MediaSessionPlaybackState;
  calls: number;
  restore(): void;
}

function stubWindowMediaSession(): StubSession {
  const handlers = new Map<MediaSessionAction, MediaSessionActionHandler | null>();
  const positions: Array<MediaPositionState | undefined> = [];
  const state: StubSession = {
    handlers,
    positions,
    metadata: null,
    playbackState: 'none',
    calls: 0,
    restore() {},
  };
  const fakeSession = {
    get metadata() { return state.metadata; },
    set metadata(v: MediaMetadataInit | null) { state.calls += 1; state.metadata = v; },
    get playbackState() { return state.playbackState; },
    set playbackState(v: MediaSessionPlaybackState) { state.calls += 1; state.playbackState = v; },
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

function stubMedia(media: HTMLMediaElement, duration = 120) {
  let paused = true;
  let currentTime = 0;
  let playCalls = 0;
  let pauseCalls = 0;
  let fastSeekTime: number | null = null;
  Object.defineProperties(media, {
    duration: { configurable: true, get: () => duration },
    paused: { configurable: true, get: () => paused },
    ended: { configurable: true, get: () => false },
    currentTime: {
      configurable: true,
      get: () => currentTime,
      set: (value: number) => { currentTime = value; },
    },
    play: {
      configurable: true,
      value: () => {
        playCalls += 1;
        paused = false;
        media.dispatchEvent(new Event('play'));
        return Promise.resolve();
      },
    },
    pause: {
      configurable: true,
      value: () => {
        pauseCalls += 1;
        paused = true;
        media.dispatchEvent(new Event('pause'));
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
    set paused(v: boolean) { paused = v; },
  };
}

describe('lr-av-player Media Session API', () => {
  let ms: StubSession;

  beforeEach(() => {
    ms = stubWindowMediaSession();
  });

  afterEach(() => {
    ms.restore();
  });

  it('defaults to disabled with zero navigator.mediaSession writes', async () => {
    const el = await fixture<LyraAvPlayer>(html`<lr-av-player src=${MP3_SRC} name="Audio"></lr-av-player>`);
    expect(el.mediaSession).to.be.null;
    const media = mediaEl(el);
    stubMedia(media, 100);
    media.dispatchEvent(new Event('loadedmetadata'));
    await el.play();
    el.seek(20);
    el.pause();
    el.remove();
    expect(ms.calls).to.equal(0);
  });

  it('uses aria-label/name fallbacks with mediaSession=true, syncs position/handlers, and cleans up', async () => {
    const posterDataUrl = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
    const el = await fixture<LyraAvPlayer>(
      html`<lr-av-player src=${MP3_SRC} name="Keynote" aria-label="Opening Keynote" poster=${posterDataUrl}></lr-av-player>`,
    );
    const media = mediaEl(el);
    const mock = stubMedia(media, 120);
    el.mediaSession = true;
    await el.updateComplete;

    media.dispatchEvent(new Event('loadedmetadata'));
    await el.play();

    expect(ms.playbackState).to.equal('playing');
    expect(ms.metadata).to.deep.equal({
      title: 'Opening Keynote',
      artist: '',
      album: '',
      artwork: [{ src: posterDataUrl }],
    });
    expect(ms.positions.at(-1)).to.deep.equal({ duration: 120, playbackRate: 1, position: 0 });
    expect(ms.handlers.get('previoustrack')).to.be.null;
    expect(ms.handlers.get('nexttrack')).to.be.null;

    // Removing aria-label falls back to name; audio kind omits poster.
    el.removeAttribute('aria-label');
    el.kind = 'audio';
    await el.updateComplete;
    expect(ms.metadata).to.deep.equal({
      title: 'Keynote',
      artist: '',
      album: '',
      artwork: [],
    });

    // Clearing name too yields empty fallback title.
    el.name = '';
    await el.updateComplete;
    expect(ms.metadata?.title).to.equal('');

    // Re-attach stub on newly keyed <audio> element and verify explicit config + actions.
    const audio = mediaEl(el);
    const audioMock = stubMedia(audio, 120);
    el.mediaSession = {
      title: 'Explicit Title',
      artist: 'Speaker',
      album: 'Conf',
      artwork: [
        { src: 'javascript:alert(1)' },
        { src: 'https://example.test/cover.png', sizes: '256x256', type: 'image/png' },
      ],
      skipSeconds: 15,
    };
    await el.updateComplete;
    audio.dispatchEvent(new Event('loadedmetadata'));
    await el.play();

    expect(ms.metadata).to.deep.equal({
      title: 'Explicit Title',
      artist: 'Speaker',
      album: 'Conf',
      artwork: [{ src: 'https://example.test/cover.png', sizes: '256x256', type: 'image/png' }],
    });

    el.playbackRate = 1.5;
    await el.updateComplete;
    expect(ms.positions.at(-1)).to.deep.equal({ duration: 120, playbackRate: 1.5, position: 0 });

    ms.handlers.get('seekforward')?.({ action: 'seekforward' });
    expect(el.currentTime).to.equal(15);
    ms.handlers.get('seekbackward')?.({ action: 'seekbackward', seekOffset: 5 });
    expect(el.currentTime).to.equal(10);
    ms.handlers.get('seekto')?.({ action: 'seekto', seekTime: 40, fastSeek: true });
    expect(audioMock.fastSeekTime).to.equal(40);
    ms.handlers.get('pause')?.({ action: 'pause' });
    expect(audioMock.pauseCalls).to.equal(1);
    expect(ms.playbackState).to.equal('paused');
    ms.handlers.get('play')?.({ action: 'play' });
    expect(audioMock.playCalls).to.equal(2);
    expect(mock.playCalls).to.equal(1);

    // Rejected play() triggered via Media Session play handler does not surface unhandled rejection.
    Object.defineProperty(audio, 'play', {
      configurable: true,
      value: () => Promise.reject(new DOMException('Blocked', 'NotAllowedError')),
    });
    ms.handlers.get('play')?.({ action: 'play' });
    await Promise.resolve();

    // Native ended, ratechange, durationchange, and seeked sync state.
    audio.dispatchEvent(new Event('durationchange'));
    audio.dispatchEvent(new Event('ratechange'));
    audio.dispatchEvent(new Event('seeked'));
    audio.dispatchEvent(new Event('ended'));
    expect(ms.playbackState).to.equal('paused');

    // Disabling clears cleanly.
    el.mediaSession = false;
    await el.updateComplete;
    expect(ms.metadata).to.be.null;
    expect(ms.playbackState).to.equal('none');
    expect(ms.handlers.get('play')).to.be.null;
  });

  it('hands off ownership across players without clobbering the newer owner on disconnect', async () => {
    const wrap = await fixture<HTMLDivElement>(html`
      <div>
        <lr-av-player src=${MP3_SRC} name="First"></lr-av-player>
        <lr-av-player src=${MP3_SRC} name="Second"></lr-av-player>
      </div>
    `);
    const [first, second] = [...wrap.querySelectorAll<LyraAvPlayer>('lr-av-player')];
    stubMedia(mediaEl(first!), 60);
    stubMedia(mediaEl(second!), 90);
    first!.mediaSession = true;
    second!.mediaSession = true;
    await first!.updateComplete;
    await second!.updateComplete;

    await first!.play();
    expect(ms.metadata?.title).to.equal('First');
    await second!.play();
    expect(ms.metadata?.title).to.equal('Second');

    first!.remove();
    expect(ms.metadata?.title).to.equal('Second');
    expect(ms.playbackState).to.equal('playing');

    second!.remove();
    expect(ms.metadata).to.be.null;
    expect(ms.playbackState).to.equal('none');
  });
});
