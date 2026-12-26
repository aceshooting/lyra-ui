import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-video-playlist.js';
import type { LyraVideoPlaylist } from '../../lr-video-playlist.js';
import type { LyraVideo } from '../../lr-video.js';
import { childVideos, media, settle } from '../../../../test/video-playlist-fixtures.js';

interface PlaylistMediaSessionProbe {
  readonly map: Map<MediaSessionAction, MediaSessionActionHandler | null>;
  readonly positionLog: Array<MediaPositionState | undefined>;
  currentMeta: MediaMetadataInit | null;
  currentState: MediaSessionPlaybackState;
  touchCount: number;
  cleanup(): void;
}

function mountPlaylistMediaSessionProbe(): PlaylistMediaSessionProbe {
  const map = new Map<MediaSessionAction, MediaSessionActionHandler | null>();
  const positionLog: Array<MediaPositionState | undefined> = [];
  const probe: PlaylistMediaSessionProbe = {
    map,
    positionLog,
    currentMeta: null,
    currentState: 'none',
    touchCount: 0,
    cleanup() {},
  };
  const mockSession = {
    get metadata() { return probe.currentMeta; },
    set metadata(next: MediaMetadataInit | null) { probe.touchCount += 1; probe.currentMeta = next; },
    get playbackState() { return probe.currentState; },
    set playbackState(next: MediaSessionPlaybackState) { probe.touchCount += 1; probe.currentState = next; },
    setActionHandler(action: MediaSessionAction, callback: MediaSessionActionHandler | null) {
      probe.touchCount += 1;
      map.set(action, callback);
    },
    setPositionState(pos?: MediaPositionState) {
      probe.touchCount += 1;
      positionLog.push(pos ? { ...pos } : undefined);
    },
  };
  class ProbeMetadata {
    title: string;
    artist: string;
    album: string;
    artwork: MediaImage[];
    constructor(init: MediaMetadataInit = {}) {
      this.title = init.title ?? '';
      this.artist = init.artist ?? '';
      this.album = init.album ?? '';
      this.artwork = (init.artwork ?? []).map((img) => ({ ...img }));
    }
  }
  const origNav = Object.getOwnPropertyDescriptor(navigator, 'mediaSession');
  const origMeta = Object.getOwnPropertyDescriptor(window, 'MediaMetadata');
  Object.defineProperty(navigator, 'mediaSession', { configurable: true, get: () => mockSession });
  Object.defineProperty(window, 'MediaMetadata', { configurable: true, writable: true, value: ProbeMetadata });
  probe.cleanup = () => {
    if (origNav) Object.defineProperty(navigator, 'mediaSession', origNav);
    else delete (navigator as unknown as Record<string, unknown>)['mediaSession'];
    if (origMeta) Object.defineProperty(window, 'MediaMetadata', origMeta);
    else delete (window as unknown as Record<string, unknown>)['MediaMetadata'];
  };
  return probe;
}

function stubTrackVideo(video: LyraVideo, duration: number) {
  const native = media(video);
  let paused = true;
  let currentTime = 0;
  let rate = 1;
  Object.defineProperties(native, {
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
        paused = false;
        native.dispatchEvent(new Event('play'));
        return Promise.resolve();
      },
    },
    pause: {
      configurable: true,
      value: () => {
        paused = true;
        native.dispatchEvent(new Event('pause'));
      },
    },
    load: { configurable: true, value: () => {} },
  });
  return {
    get paused() { return paused; },
    get currentTime() { return currentTime; },
  };
}

describe('lr-video-playlist Media Session API', () => {
  let probe: PlaylistMediaSessionProbe;

  beforeEach(() => {
    probe = mountPlaylistMediaSessionProbe();
  });

  afterEach(() => {
    probe.cleanup();
  });

  it('performs zero navigator.mediaSession writes while disabled', async () => {
    const el = await fixture<LyraVideoPlaylist>(html`
      <lr-video-playlist>
        <lr-video title="One"></lr-video>
        <lr-video title="Two"></lr-video>
      </lr-video-playlist>
    `);
    await settle(el);
    expect(el.mediaSession).to.be.null;
    const [first, second] = childVideos(el);
    stubTrackVideo(first!, 60);
    stubTrackVideo(second!, 90);
    await first!.play();
    el.next();
    await settle(el);
    el.remove();
    expect(probe.touchCount).to.equal(0);
  });

  it('coordinates track metadata, playlist fallbacks, playback/seek proxies, previoustrack/nexttrack, and cleanup', async () => {
    const lessonPoster = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
    const el = await fixture<LyraVideoPlaylist>(html`
      <lr-video-playlist>
        <lr-video title="Lesson 1" poster=${lessonPoster}></lr-video>
        <lr-video title="Skipped" inert></lr-video>
        <lr-video title="Lesson 2"></lr-video>
        <lr-video title="Lesson 3" poster="javascript:alert(1)"></lr-video>
      </lr-video-playlist>
    `);
    await settle(el);
    const videos = childVideos(el);
    const firstMock = stubTrackVideo(videos[0]!, 100);
    stubTrackVideo(videos[2]!, 200);
    stubTrackVideo(videos[3]!, 300);

    el.mediaSession = {
      artist: 'Course Author',
      album: 'Foundations',
      artwork: [{ src: 'https://example.test/series.png', sizes: '512x512', type: 'image/png' }],
      skipSeconds: 15,
    };
    await el.updateComplete;

    media(videos[0]!).dispatchEvent(new Event('loadedmetadata'));
    await videos[0]!.play();

    // First track: no previous enabled track, next enabled track exists (index 2).
    expect(probe.currentState).to.equal('playing');
    expect(probe.currentMeta).to.deep.equal({
      title: 'Lesson 1',
      artist: 'Course Author',
      album: 'Foundations',
      artwork: [{ src: lessonPoster }],
    });
    expect(probe.map.get('previoustrack')).to.be.null;
    expect(probe.map.get('nexttrack')).to.be.a('function');
    expect(probe.positionLog.at(-1)).to.deep.equal({ duration: 100, playbackRate: 1, position: 0 });

    // Seek and play/pause proxy to active child video.
    probe.map.get('seekforward')?.({ action: 'seekforward' });
    expect(firstMock.currentTime).to.equal(15);
    probe.map.get('seekbackward')?.({ action: 'seekbackward', seekOffset: 5 });
    expect(firstMock.currentTime).to.equal(10);
    probe.map.get('seekto')?.({ action: 'seekto', seekTime: 40 });
    expect(firstMock.currentTime).to.equal(40);
    probe.map.get('pause')?.({ action: 'pause' });
    expect(firstMock.paused).to.be.true;
    expect(probe.currentState).to.equal('paused');
    probe.map.get('play')?.({ action: 'play' });
    expect(firstMock.paused).to.be.false;
    expect(probe.currentState).to.equal('playing');

    // nexttrack advances past inert video to index 2 and falls back to playlist artwork.
    probe.map.get('nexttrack')?.({ action: 'nexttrack' });
    await settle(el);
    expect(videos[2]!.hidden).to.be.false;
    expect(probe.currentMeta).to.deep.equal({
      title: 'Lesson 2',
      artist: 'Course Author',
      album: 'Foundations',
      artwork: [{ src: 'https://example.test/series.png', sizes: '512x512', type: 'image/png' }],
    });
    expect(probe.map.get('previoustrack')).to.be.a('function');
    expect(probe.map.get('nexttrack')).to.be.a('function');

    // Advancing to final track disables nexttrack and rejects unsafe track poster (falls back to playlist artwork).
    probe.map.get('nexttrack')?.({ action: 'nexttrack' });
    await settle(el);
    expect(videos[3]!.hidden).to.be.false;
    expect(probe.currentMeta).to.deep.equal({
      title: 'Lesson 3',
      artist: 'Course Author',
      album: 'Foundations',
      artwork: [{ src: 'https://example.test/series.png', sizes: '512x512', type: 'image/png' }],
    });
    expect(probe.map.get('previoustrack')).to.be.a('function');
    expect(probe.map.get('nexttrack')).to.be.null;

    // previoustrack returns to Lesson 2.
    probe.map.get('previoustrack')?.({ action: 'previoustrack' });
    await settle(el);
    expect(videos[2]!.hidden).to.be.false;
    expect(probe.currentMeta?.title).to.equal('Lesson 2');

    // Rate change on active video updates playlist MediaSession position state.
    videos[2]!.setPlaybackRate(1.5);
    await videos[2]!.updateComplete;
    expect(probe.positionLog.at(-1)?.playbackRate).to.equal(1.5);

    // Child metadata mutation refreshes playlist MediaSession metadata.
    videos[2]!.title = 'Lesson 2 Revised';
    await videos[2]!.updateComplete;
    expect(probe.currentMeta?.title).to.equal('Lesson 2 Revised');

    // Rejected play() via Media Session action handler is absorbed safely.
    Object.defineProperty(media(videos[2]!), 'play', {
      configurable: true,
      value: () => Promise.reject(new DOMException('Blocked', 'NotAllowedError')),
    });
    probe.map.get('play')?.({ action: 'play' });
    await Promise.resolve();

    // Disconnect clears Media Session completely.
    el.remove();
    expect(probe.currentMeta).to.be.null;
    expect(probe.currentState).to.equal('none');
    expect(probe.map.get('play')).to.be.null;
    expect(probe.map.get('nexttrack')).to.be.null;
    expect(probe.map.get('previoustrack')).to.be.null;
  });

  it('releases Media Session when disabled or when all tracks become unavailable, and hands control back to child', async () => {
    const el = await fixture<LyraVideoPlaylist>(html`
      <lr-video-playlist>
        <lr-video title="Solo Track"></lr-video>
      </lr-video-playlist>
    `);
    await settle(el);
    const [only] = childVideos(el);
    stubTrackVideo(only!, 45);
    only!.mediaSession = { title: 'Child Override', artist: 'Guest' };
    await only!.updateComplete;

    // Enabling playlist while child is playing claims playlist ownership cleanly.
    await only!.play();
    expect(probe.currentMeta?.title).to.equal('Child Override');

    el.mediaSession = { album: 'Playlist Album' };
    await el.updateComplete;
    expect(probe.currentMeta).to.deep.equal({
      title: 'Child Override',
      artist: 'Guest',
      album: 'Playlist Album',
      artwork: [],
    });

    // Disabling playlist hands ownership back to the playing child when child has mediaSession enabled.
    el.mediaSession = false;
    await el.updateComplete;
    expect(probe.currentMeta).to.deep.equal({
      title: 'Child Override',
      artist: 'Guest',
      album: '',
      artwork: [],
    });

    // Re-enabling playlist then making all children inert releases Media Session cleanly.
    el.mediaSession = true;
    await el.updateComplete;
    only!.inert = true;
    await settle(el);
    expect(probe.currentMeta).to.be.null;
    expect(probe.currentState).to.equal('none');
  });
});
