import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-video.js';
import type { LyraVideo } from '../../lr-video.js';
import { VIDEO_SRC, nativeVideo } from '../../../../test/video-fixtures.js';

interface VideoStubSession {
  readonly actions: Map<MediaSessionAction, MediaSessionActionHandler | null>;
  readonly states: Array<MediaPositionState | undefined>;
  meta: MediaMetadataInit | null;
  playback: MediaSessionPlaybackState;
  writes: number;
  teardown(): void;
}

function attachMediaSessionSpy(): VideoStubSession {
  const actions = new Map<MediaSessionAction, MediaSessionActionHandler | null>();
  const states: Array<MediaPositionState | undefined> = [];
  const spy: VideoStubSession = {
    actions,
    states,
    meta: null,
    playback: 'none',
    writes: 0,
    teardown() {},
  };
  const session = {
    get metadata() { return spy.meta; },
    set metadata(value: MediaMetadataInit | null) { spy.writes += 1; spy.meta = value; },
    get playbackState() { return spy.playback; },
    set playbackState(value: MediaSessionPlaybackState) { spy.writes += 1; spy.playback = value; },
    setActionHandler(action: MediaSessionAction, handler: MediaSessionActionHandler | null) {
      spy.writes += 1;
      actions.set(action, handler);
    },
    setPositionState(state?: MediaPositionState) {
      spy.writes += 1;
      states.push(state ? { ...state } : undefined);
    },
  };
  class MockMetadata {
    title: string;
    artist: string;
    album: string;
    artwork: MediaImage[];
    constructor(init: MediaMetadataInit = {}) {
      this.title = init.title ?? '';
      this.artist = init.artist ?? '';
      this.album = init.album ?? '';
      this.artwork = (init.artwork ?? []).map((item) => ({ ...item }));
    }
  }
  const prevNav = Object.getOwnPropertyDescriptor(navigator, 'mediaSession');
  const prevMeta = Object.getOwnPropertyDescriptor(window, 'MediaMetadata');
  Object.defineProperty(navigator, 'mediaSession', { configurable: true, get: () => session });
  Object.defineProperty(window, 'MediaMetadata', { configurable: true, writable: true, value: MockMetadata });
  spy.teardown = () => {
    if (prevNav) Object.defineProperty(navigator, 'mediaSession', prevNav);
    else delete (navigator as unknown as Record<string, unknown>)['mediaSession'];
    if (prevMeta) Object.defineProperty(window, 'MediaMetadata', prevMeta);
    else delete (window as unknown as Record<string, unknown>)['MediaMetadata'];
  };
  return spy;
}

function wireNativeVideo(video: HTMLVideoElement, duration = 180) {
  let paused = true;
  let currentTime = 0;
  let rate = 1;
  let playCalls = 0;
  let pauseCalls = 0;
  let fastSeekTarget: number | null = null;
  Object.defineProperties(video, {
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
      get: () => rate,
      set: (value: number) => { rate = value; },
    },
    play: {
      configurable: true,
      value: () => {
        playCalls += 1;
        paused = false;
        video.dispatchEvent(new Event('play'));
        return Promise.resolve();
      },
    },
    pause: {
      configurable: true,
      value: () => {
        pauseCalls += 1;
        paused = true;
        video.dispatchEvent(new Event('pause'));
      },
    },
    fastSeek: {
      configurable: true,
      value: (time: number) => {
        fastSeekTarget = time;
        currentTime = time;
      },
    },
  });
  return {
    get playCalls() { return playCalls; },
    get pauseCalls() { return pauseCalls; },
    get fastSeekTarget() { return fastSeekTarget; },
  };
}

describe('lr-video Media Session API', () => {
  let spy: VideoStubSession;

  beforeEach(() => {
    spy = attachMediaSessionSpy();
  });

  afterEach(() => {
    spy.teardown();
  });

  it('performs zero navigator.mediaSession writes when opted out', async () => {
    const el = await fixture<LyraVideo>(html`<lr-video src=${VIDEO_SRC} title="Demo"></lr-video>`);
    expect(el.mediaSession).to.be.null;
    const video = nativeVideo(el);
    wireNativeVideo(video, 90);
    video.dispatchEvent(new Event('loadedmetadata'));
    await el.play();
    el.seek(15);
    el.setPlaybackRate(1.25);
    el.pause();
    el.remove();
    expect(spy.writes).to.equal(0);
  });

  it('publishes fallback title/poster, handles all actions, syncs position, and cleans up', async () => {
    const posterDataUrl = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
    const el = await fixture<LyraVideo>(
      html`<lr-video src=${VIDEO_SRC} title="Product Tour" poster=${posterDataUrl}></lr-video>`,
    );
    const video = nativeVideo(el);
    const mock = wireNativeVideo(video, 180);
    el.mediaSession = true;
    await el.updateComplete;

    video.dispatchEvent(new Event('loadedmetadata'));
    await el.play();

    expect(spy.playback).to.equal('playing');
    expect(spy.meta).to.deep.equal({
      title: 'Product Tour',
      artist: '',
      album: '',
      artwork: [{ src: posterDataUrl }],
    });
    expect(spy.states.at(-1)).to.deep.equal({ duration: 180, playbackRate: 1, position: 0 });
    expect(spy.actions.get('previoustrack')).to.be.null;
    expect(spy.actions.get('nexttrack')).to.be.null;

    // Updating title/poster updates metadata live.
    el.title = 'Updated Tour';
    el.poster = 'javascript:alert(1)';
    await el.updateComplete;
    expect(spy.meta).to.deep.equal({
      title: 'Updated Tour',
      artist: '',
      album: '',
      artwork: [],
    });

    // Explicit config overrides metadata and skipSeconds.
    el.mediaSession = {
      title: 'Director Cut',
      artist: 'Acme Studio',
      album: 'Launches',
      artwork: [
        { src: 'data:text/html,<b>bad</b>' },
        { src: 'https://example.test/art.webp', sizes: '512x512', type: 'image/webp' },
      ],
      skipSeconds: 20,
    };
    await el.updateComplete;
    expect(spy.meta).to.deep.equal({
      title: 'Director Cut',
      artist: 'Acme Studio',
      album: 'Launches',
      artwork: [{ src: 'https://example.test/art.webp', sizes: '512x512', type: 'image/webp' }],
    });

    // Action handlers drive playback and seeking.
    spy.actions.get('seekforward')?.({ action: 'seekforward' });
    expect(el.currentTime).to.equal(20);
    spy.actions.get('seekbackward')?.({ action: 'seekbackward', seekOffset: 8 });
    expect(el.currentTime).to.equal(12);
    spy.actions.get('seekto')?.({ action: 'seekto', seekTime: 75, fastSeek: true });
    expect(mock.fastSeekTarget).to.equal(75);

    // Rate changes and direct currentTime updates sync position state.
    el.setPlaybackRate(1.5);
    await el.updateComplete;
    expect(spy.states.at(-1)).to.deep.equal({ duration: 180, playbackRate: 1.5, position: 75 });
    el.currentTime = 90;
    await el.updateComplete;
    expect(spy.states.at(-1)).to.deep.equal({ duration: 180, playbackRate: 1.5, position: 90 });

    spy.actions.get('pause')?.({ action: 'pause' });
    expect(mock.pauseCalls).to.equal(1);
    expect(spy.playback).to.equal('paused');
    spy.actions.get('play')?.({ action: 'play' });
    expect(mock.playCalls).to.equal(2);

    // Rejected play() triggered via Media Session play handler is absorbed without unhandled rejection.
    Object.defineProperty(video, 'play', {
      configurable: true,
      value: () => Promise.reject(new DOMException('Blocked', 'NotAllowedError')),
    });
    spy.actions.get('play')?.({ action: 'play' });
    await Promise.resolve();

    // Disconnect cleans up Media Session immediately.
    el.remove();
    expect(spy.meta).to.be.null;
    expect(spy.playback).to.equal('none');
    expect(spy.actions.get('play')).to.be.null;
  });

  it('skips setPositionState for Infinity duration and preserves newer player on handoff', async () => {
    const container = await fixture<HTMLDivElement>(html`
      <div>
        <lr-video src=${VIDEO_SRC} title="Live Stream"></lr-video>
        <lr-video src=${VIDEO_SRC} title="VOD Clip"></lr-video>
      </div>
    `);
    const [live, vod] = [...container.querySelectorAll<LyraVideo>('lr-video')];
    wireNativeVideo(nativeVideo(live!), Number.POSITIVE_INFINITY);
    wireNativeVideo(nativeVideo(vod!), 60);
    live!.mediaSession = true;
    vod!.mediaSession = true;
    await live!.updateComplete;
    await vod!.updateComplete;

    await live!.play();
    expect(spy.meta?.title).to.equal('Live Stream');
    expect(spy.states).to.deep.equal([]);

    await vod!.play();
    expect(spy.meta?.title).to.equal('VOD Clip');
    expect(spy.states.at(-1)).to.deep.equal({ duration: 60, playbackRate: 1, position: 0 });

    // Removing the older player leaves the active player untouched.
    live!.remove();
    expect(spy.meta?.title).to.equal('VOD Clip');
    expect(spy.playback).to.equal('playing');

    // Disabling the active player cleans up completely.
    vod!.mediaSession = null;
    await vod!.updateComplete;
    expect(spy.meta).to.be.null;
    expect(spy.playback).to.equal('none');
  });
});
