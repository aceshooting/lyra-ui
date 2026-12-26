import { expect } from '@open-wc/testing';
import type { ReactiveController, ReactiveControllerHost } from 'lit';
import {
  MediaSessionController,
  type LyraMediaSessionInput,
  type MediaSessionNotifyKind,
} from './media-session.js';

interface RecordedMetadata {
  title: string;
  artist: string;
  album: string;
  artwork: MediaImage[];
}

class FakeMediaMetadata {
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

interface FakeMediaSessionRecord {
  readonly session: MediaSession;
  readonly handlers: Map<MediaSessionAction, MediaSessionActionHandler | null>;
  readonly positionStates: Array<MediaPositionState | undefined>;
  readonly metadataWrites: Array<RecordedMetadata | null>;
  readonly playbackStateWrites: MediaSessionPlaybackState[];
  setActionCalls: number;
}

function createFakeMediaSession(options: {
  readonly throwOnActions?: readonly MediaSessionAction[];
  readonly throwOnPositionState?: boolean;
  readonly omitPositionState?: boolean;
  readonly throwOnMetadataSet?: boolean;
  readonly throwOnPlaybackStateSet?: boolean;
} = {}): FakeMediaSessionRecord {
  const throwActions = new Set(options.throwOnActions ?? []);
  const handlers = new Map<MediaSessionAction, MediaSessionActionHandler | null>();
  const positionStates: Array<MediaPositionState | undefined> = [];
  const metadataWrites: Array<RecordedMetadata | null> = [];
  const playbackStateWrites: MediaSessionPlaybackState[] = [];
  let currentMetadata: RecordedMetadata | null = null;
  let currentPlaybackState: MediaSessionPlaybackState = 'none';

  const record: FakeMediaSessionRecord = {
    handlers,
    positionStates,
    metadataWrites,
    playbackStateWrites,
    setActionCalls: 0,
    session: {} as MediaSession,
  };

  const session: Record<string, unknown> = {
    setActionHandler(action: MediaSessionAction, handler: MediaSessionActionHandler | null) {
      record.setActionCalls += 1;
      if (throwActions.has(action)) throw new TypeError(`Unsupported action ${action}`);
      handlers.set(action, handler);
    },
  };

  Object.defineProperty(session, 'metadata', {
    configurable: true,
    get: () => currentMetadata,
    set: (value: RecordedMetadata | null) => {
      if (options.throwOnMetadataSet) throw new Error('metadata write blocked');
      currentMetadata = value;
      metadataWrites.push(value);
    },
  });

  Object.defineProperty(session, 'playbackState', {
    configurable: true,
    get: () => currentPlaybackState,
    set: (value: MediaSessionPlaybackState) => {
      if (options.throwOnPlaybackStateSet) throw new Error('playbackState write blocked');
      currentPlaybackState = value;
      playbackStateWrites.push(value);
    },
  });

  if (!options.omitPositionState) {
    session['setPositionState'] = (state?: MediaPositionState) => {
      if (options.throwOnPositionState) throw new TypeError('invalid position state');
      positionStates.push(state ? { ...state } : undefined);
    };
  }

  Object.defineProperty(record, 'session', { value: session as unknown as MediaSession });
  return record;
}

interface MockHostContext {
  readonly host: ReactiveControllerHost & HTMLElement;
  readonly controllers: ReactiveController[];
  setConnected(connected: boolean): void;
  setOwnerDocument(doc: Document | null | undefined): void;
}

function createMockHost(
  view: Record<string, unknown> | null | undefined,
  connected = true,
): MockHostContext {
  const controllers: ReactiveController[] = [];
  let isConnected = connected;
  let ownerDocument: Document | null | undefined =
    view === undefined ? undefined : ({ defaultView: view } as unknown as Document);

  const host = {
    get isConnected() { return isConnected; },
    get ownerDocument() { return ownerDocument; },
    addController(controller: ReactiveController) { controllers.push(controller); },
    removeController() {},
    requestUpdate() {},
    updateComplete: Promise.resolve(true),
  } as unknown as ReactiveControllerHost & HTMLElement;

  return {
    host,
    controllers,
    setConnected(next) { isConnected = next; },
    setOwnerDocument(doc) { ownerDocument = doc; },
  };
}

describe('MediaSessionController', () => {
  it('performs zero navigator.mediaSession writes when disabled (null, false, undefined, non-object)', () => {
    const fake = createFakeMediaSession();
    const { host } = createMockHost({ navigator: { mediaSession: fake.session }, MediaMetadata: FakeMediaMetadata });
    let config: LyraMediaSessionInput | undefined = null;
    let playing = false;
    const controller = new MediaSessionController(host, {
      getConfig: () => config,
      getState: () => ({ playing, currentTime: 5, duration: 60, playbackRate: 1 }),
      play: () => {},
      pause: () => {},
      seek: () => {},
    });

    for (const disabledValue of [null, false, undefined, '', 42, []] as unknown as Array<LyraMediaSessionInput | undefined>) {
      config = disabledValue;
      expect(controller.enabled).to.be.false;
      playing = true;
      controller.hostConnected();
      controller.handlePlay();
      controller.syncConfig();
      controller.syncMetadata();
      controller.syncTrack();
      controller.syncPositionState();
      controller.handlePause();
      controller.hostDisconnected();
    }

    expect(fake.setActionCalls).to.equal(0);
    expect(fake.metadataWrites).to.deep.equal([]);
    expect(fake.playbackStateWrites).to.deep.equal([]);
    expect(fake.positionStates).to.deep.equal([]);
  });

  it('gracefully no-ops in SSR or missing/hostile MediaSession environments', () => {
    const noDoc = createMockHost(undefined);
    const noView = createMockHost(null);
    const noNav = createMockHost({});
    const noSession = createMockHost({ navigator: {} });
    const badSession = createMockHost({ navigator: { mediaSession: {} } });
    const throwingNav = createMockHost({
      navigator: Object.defineProperty({}, 'mediaSession', {
        get() { throw new Error('blocked'); },
      }),
    });

    for (const ctx of [noDoc, noView, noNav, noSession, badSession, throwingNav]) {
      const controller = new MediaSessionController(ctx.host, {
        getConfig: () => true,
        getState: () => ({ playing: true, currentTime: 1, duration: 30, playbackRate: 1 }),
        play: () => {},
        pause: () => {},
        seek: () => {},
      });
      expect(controller.enabled).to.be.true;
      controller.handlePlay();
      controller.syncConfig();
      controller.syncMetadata();
      controller.syncPositionState();
      controller.handlePause();
      controller.hostDisconnected();
    }
  });

  it('works when MediaMetadata constructor is absent or throws while still updating skipSeconds and handlers', () => {
    const fakeNoCtor = createFakeMediaSession();
    const noCtorCtx = createMockHost({ navigator: { mediaSession: fakeNoCtor.session } });
    const seeks: number[] = [];
    const controller = new MediaSessionController(noCtorCtx.host, {
      getConfig: () => ({ title: 'No Metadata Ctor', skipSeconds: 15 }),
      getState: () => ({ playing: true, currentTime: 20, duration: 100, playbackRate: 1 }),
      play: () => {},
      pause: () => {},
      seek: (s) => seeks.push(s),
    });

    controller.handlePlay();
    expect(fakeNoCtor.metadataWrites).to.deep.equal([]);
    expect(fakeNoCtor.playbackStateWrites).to.deep.equal(['playing']);
    fakeNoCtor.handlers.get('seekforward')?.({ action: 'seekforward' });
    expect(seeks).to.deep.equal([35]);
    controller.release();

    const fakeThrowCtor = createFakeMediaSession();
    class ThrowingMetadata {
      constructor() { throw new Error('metadata failed'); }
    }
    const throwCtx = createMockHost({
      navigator: { mediaSession: fakeThrowCtor.session },
      MediaMetadata: ThrowingMetadata,
    });
    const controller2 = new MediaSessionController(throwCtx.host, {
      getConfig: () => ({ title: 'Throw Ctor' }),
      getState: () => ({ playing: true, currentTime: 0, duration: 10, playbackRate: 1 }),
      play: () => {},
      pause: () => {},
      seek: () => {},
    });
    controller2.handlePlay();
    expect(fakeThrowCtor.playbackStateWrites).to.deep.equal(['playing']);
    controller2.release();
  });

  it('sanitizes artwork URLs, drops hostile/malformed entries, caps at 16, and supports fallback metadata', () => {
    const fake = createFakeMediaSession();
    const { host } = createMockHost({
      navigator: { mediaSession: fake.session },
      MediaMetadata: FakeMediaMetadata,
      URL,
      location: { protocol: 'https:', host: 'example.test', origin: 'https://example.test' },
    });

    const hostileEntry = Object.defineProperty({}, 'src', {
      get() { throw new Error('getter trap'); },
    });
    const twentyArtworks = Array.from({ length: 20 }, (_, i) => ({
      src: `https://example.test/art-${i}.png`,
      sizes: i === 0 ? '  512x512  ' : '   ',
      type: i === 0 ? ' image/png ' : undefined,
    }));

    let config: LyraMediaSessionInput = {
      title: '  Episode 1  ',
      artist: '  Host  ',
      album: '  Show  ',
      artwork: [
        { src: 'javascript:alert(1)' },
        { src: 'java\tscript:alert(1)' },
        { src: 'data:text/html,<script>alert(1)</script>' },
        { src: 'data:text/javascript,alert(1)' },
        { src: 'data:image/png;base64,iVBORw0KGgo=' },
        { src: 'https://example.test/ok.jpg', sizes: '96x96', type: 'image/jpeg' },
        { src: '/relative/cover.webp' },
        null as unknown as { src: string },
        'bad' as unknown as { src: string },
        [] as unknown as { src: string },
        hostileEntry as unknown as { src: string },
      ],
    };
    let fallback: { title?: string; poster?: string } = { title: 'Fallback Title', poster: '/poster.jpg' };

    const controller = new MediaSessionController(host, {
      getConfig: () => config,
      getFallbackMetadata: () => fallback,
      getState: () => ({ playing: true, currentTime: 0, duration: 100, playbackRate: 1 }),
      play: () => {},
      pause: () => {},
      seek: () => {},
    });

    controller.handlePlay();
    expect(fake.session.metadata).to.deep.equal({
      title: 'Episode 1',
      artist: 'Host',
      album: 'Show',
      artwork: [
        { src: 'data:image/png;base64,iVBORw0KGgo=' },
        { src: 'https://example.test/ok.jpg', sizes: '96x96', type: 'image/jpeg' },
        { src: '/relative/cover.webp' },
      ],
    });

    // Cap at 16 entries and trim sizes/type.
    config = { artwork: twentyArtworks };
    controller.syncConfig();
    expect(fake.session.metadata?.artwork).to.have.lengthOf(16);
    expect(fake.session.metadata?.artwork[0]).to.deep.equal({
      src: 'https://example.test/art-0.png',
      sizes: '512x512',
      type: 'image/png',
    });
    expect(fake.session.metadata?.artwork[1]).to.deep.equal({
      src: 'https://example.test/art-1.png',
    });

    // Non-array, empty, unreadable-length, and all-unsafe artwork yield empty array (no fallback leak).
    const badLength = new Proxy([], {
      getOwnPropertyDescriptor(target, prop) {
        if (prop === 'length') throw new Error('blocked length');
        return Reflect.getOwnPropertyDescriptor(target, prop);
      },
    });
    for (const badArtwork of ['not-array', [], badLength, [{ src: 'javascript:void(0)' }]]) {
      config = { title: 'Safe', artwork: badArtwork as unknown as readonly { src: string }[] };
      controller.syncConfig();
      expect(fake.session.metadata?.artwork).to.deep.equal([]);
    }

    // `mediaSession = true` uses fallback title and safe poster.
    config = true;
    controller.syncConfig();
    expect(fake.session.metadata).to.deep.equal({
      title: 'Fallback Title',
      artist: '',
      album: '',
      artwork: [{ src: '/poster.jpg' }],
    });

    // Unsafe fallback poster and blank fallback title fall back to empty strings/artwork.
    fallback = { title: '   ', poster: 'javascript:alert(1)' };
    controller.syncMetadata();
    expect(fake.session.metadata).to.deep.equal({
      title: '',
      artist: '',
      album: '',
      artwork: [],
    });

    // Unchanged metadata does not rewrite MediaMetadata.
    const countBefore = fake.metadataWrites.length;
    controller.syncMetadata();
    expect(fake.metadataWrites.length).to.equal(countBefore);

    controller.release();
  });

  it('merges track metadata with playlist config fallbacks and per-track overrides', () => {
    const fake = createFakeMediaSession();
    const { host } = createMockHost({
      navigator: { mediaSession: fake.session },
      MediaMetadata: FakeMediaMetadata,
      URL,
    });

    let playlistConfig: LyraMediaSessionInput = {
      title: 'Playlist Default',
      artist: 'Channel',
      album: 'Season 1',
      artwork: [{ src: 'https://example.test/playlist.jpg' }],
      skipSeconds: 20,
    };
    let track: { title?: string; poster?: string; config?: LyraMediaSessionInput } | undefined = {
      title: 'Track 1',
      poster: 'https://example.test/track1.jpg',
    };
    const seeks: number[] = [];

    const controller = new MediaSessionController(host, {
      getConfig: () => playlistConfig,
      getTrackMetadata: () => track,
      getState: () => ({ playing: true, currentTime: 30, duration: 120, playbackRate: 1 }),
      play: () => {},
      pause: () => {},
      seek: (s) => seeks.push(s),
    });

    controller.handlePlay();
    expect(fake.session.metadata).to.deep.equal({
      title: 'Track 1',
      artist: 'Channel',
      album: 'Season 1',
      artwork: [{ src: 'https://example.test/track1.jpg' }],
    });
    fake.handlers.get('seekforward')?.({ action: 'seekforward' });
    expect(seeks).to.deep.equal([50]);

    // Track with no title/poster falls back to playlist config.
    track = { title: '', poster: '' };
    controller.syncTrack();
    expect(fake.session.metadata).to.deep.equal({
      title: 'Playlist Default',
      artist: 'Channel',
      album: 'Season 1',
      artwork: [{ src: 'https://example.test/playlist.jpg' }],
    });

    // Track with own mediaSession config overrides artist, title, artwork, and skipSeconds.
    track = {
      title: 'Ignored',
      poster: 'https://example.test/ignored.jpg',
      config: {
        title: 'Custom Track',
        artist: 'Guest',
        album: 'Special',
        artwork: [{ src: 'https://example.test/custom.png' }],
        skipSeconds: 7,
      },
    };
    controller.syncTrack();
    expect(fake.session.metadata).to.deep.equal({
      title: 'Custom Track',
      artist: 'Guest',
      album: 'Special',
      artwork: [{ src: 'https://example.test/custom.png' }],
    });
    fake.handlers.get('seekbackward')?.({ action: 'seekbackward' });
    expect(seeks.at(-1)).to.equal(23);

    // Track with `true` config and playlist with `true` config uses empty defaults and default 10s skip.
    playlistConfig = true;
    track = { config: true };
    controller.syncTrack();
    expect(fake.session.metadata).to.deep.equal({
      title: '',
      artist: '',
      album: '',
      artwork: [],
    });
    fake.handlers.get('seekbackward')?.({ action: 'seekbackward' });
    expect(seeks.at(-1)).to.equal(20);

    // Undefined track falls through to empty fallback when getFallbackMetadata is absent.
    track = undefined;
    controller.syncTrack();
    expect(fake.session.metadata).to.deep.equal({
      title: '',
      artist: '',
      album: '',
      artwork: [],
    });

    controller.release();
  });

  it('registers all 7 action handlers, supports fastSeek, clamps seeks, and guards invalid inputs', () => {
    const fake = createFakeMediaSession();
    const { host } = createMockHost({
      navigator: { mediaSession: fake.session },
      MediaMetadata: FakeMediaMetadata,
    });

    let state = { playing: true, currentTime: 25, duration: 100, playbackRate: 1 };
    let canPrev = true;
    let canNext = true;
    let playCount = 0;
    let pauseCount = 0;
    let prevCount = 0;
    let nextCount = 0;
    const seeks: number[] = [];
    const fastSeeks: number[] = [];
    let mediaObj: { fastSeek?: (time: number) => void } | undefined = {
      fastSeek: (t) => {
        fastSeeks.push(t);
        state.currentTime = t;
      },
    };

    const controller = new MediaSessionController(host, {
      getConfig: () => ({ title: 'Actions', skipSeconds: 12 }),
      getMedia: () => mediaObj as unknown as HTMLMediaElement,
      getState: () => state,
      play: () => { playCount += 1; },
      pause: () => { pauseCount += 1; },
      seek: (t) => {
        seeks.push(t);
        state.currentTime = t;
      },
      onPreviousTrack: () => { prevCount += 1; },
      onNextTrack: () => { nextCount += 1; },
      canPreviousTrack: () => canPrev,
      canNextTrack: () => canNext,
    });

    controller.handlePlay();
    fake.handlers.get('play')?.({ action: 'play' });
    fake.handlers.get('pause')?.({ action: 'pause' });
    expect(playCount).to.equal(1);
    expect(pauseCount).to.equal(1);

    // seekbackward: explicit offset, default skipSeconds, and clamp to 0.
    fake.handlers.get('seekbackward')?.({ action: 'seekbackward', seekOffset: 5 });
    expect(state.currentTime).to.equal(20);
    fake.handlers.get('seekbackward')?.({ action: 'seekbackward' });
    expect(state.currentTime).to.equal(8);
    fake.handlers.get('seekbackward')?.({ action: 'seekbackward', seekOffset: 50 });
    expect(state.currentTime).to.equal(0);

    // seekforward: explicit offset, default skipSeconds, and clamp to duration.
    fake.handlers.get('seekforward')?.({ action: 'seekforward', seekOffset: 30 });
    expect(state.currentTime).to.equal(30);
    fake.handlers.get('seekforward')?.({ action: 'seekforward' });
    expect(state.currentTime).to.equal(42);
    fake.handlers.get('seekforward')?.({ action: 'seekforward', seekOffset: 500 });
    expect(state.currentTime).to.equal(100);

    // seekto: invalid/missing seekTime is ignored; fastSeek uses media.fastSeek when available.
    const seeksBefore = seeks.length;
    fake.handlers.get('seekto')?.({ action: 'seekto' });
    fake.handlers.get('seekto')?.({ action: 'seekto', seekTime: Number.NaN });
    expect(seeks.length).to.equal(seeksBefore);

    fake.handlers.get('seekto')?.({ action: 'seekto', seekTime: 45, fastSeek: true });
    expect(fastSeeks).to.deep.equal([45]);

    // fastSeek without media.fastSeek falls back to seek(); fastSeek false calls seek().
    mediaObj = {};
    fake.handlers.get('seekto')?.({ action: 'seekto', seekTime: 60, fastSeek: true });
    expect(seeks.at(-1)).to.equal(60);

    fake.handlers.get('seekto')?.({ action: 'seekto', seekTime: 150, fastSeek: false });
    expect(seeks.at(-1)).to.equal(100);

    // Non-positive/infinite duration allows unclamped seekforward and seekto.
    state = { playing: true, currentTime: 10, duration: Number.POSITIVE_INFINITY, playbackRate: 1 };
    fake.handlers.get('seekforward')?.({ action: 'seekforward', seekOffset: 15 });
    expect(seeks.at(-1)).to.equal(25);
    fake.handlers.get('seekto')?.({ action: 'seekto', seekTime: 250 });
    expect(seeks.at(-1)).to.equal(250);

    // previoustrack and nexttrack respect availability flags.
    fake.handlers.get('previoustrack')?.({ action: 'previoustrack' });
    fake.handlers.get('nexttrack')?.({ action: 'nexttrack' });
    expect(prevCount).to.equal(1);
    expect(nextCount).to.equal(1);

    canPrev = false;
    canNext = false;
    controller.syncTrack();
    expect(fake.handlers.get('previoustrack')).to.be.null;
    expect(fake.handlers.get('nexttrack')).to.be.null;

    // Stale captured handler becomes a no-op after release.
    const capturedPlay = fake.handlers.get('play')!;
    controller.release();
    capturedPlay({ action: 'play' });
    expect(playCount).to.equal(1);
  });

  it('registers previoustrack/nexttrack unconditionally when callbacks omit canPreviousTrack/canNextTrack', () => {
    const fake = createFakeMediaSession();
    const { host } = createMockHost({
      navigator: { mediaSession: fake.session },
      MediaMetadata: FakeMediaMetadata,
    });
    let prev = 0;
    let next = 0;
    const controller = new MediaSessionController(host, {
      getConfig: () => true,
      getState: () => ({ playing: true, currentTime: 0, duration: 10, playbackRate: 1 }),
      play: () => {},
      pause: () => {},
      seek: () => {},
      onPreviousTrack: () => { prev += 1; },
      onNextTrack: () => { next += 1; },
    });
    controller.handlePlay();
    fake.handlers.get('previoustrack')?.({ action: 'previoustrack' });
    fake.handlers.get('nexttrack')?.({ action: 'nexttrack' });
    expect(prev).to.equal(1);
    expect(next).to.equal(1);
    controller.release();
  });

  it('guards setPositionState for Infinity/non-positive duration, invalid playbackRate, missing API, and throws', () => {
    const fake = createFakeMediaSession();
    const { host } = createMockHost({
      navigator: { mediaSession: fake.session },
      MediaMetadata: FakeMediaMetadata,
    });
    let state = { playing: true, currentTime: 10, duration: Number.POSITIVE_INFINITY, playbackRate: 1 };
    const controller = new MediaSessionController(host, {
      getConfig: () => true,
      getState: () => state,
      play: () => {},
      pause: () => {},
      seek: () => {},
    });

    controller.handlePlay();
    expect(fake.positionStates).to.deep.equal([]);

    state = { playing: true, currentTime: 10, duration: 0, playbackRate: 1 };
    controller.syncPositionState();
    state = { playing: true, currentTime: 10, duration: 60, playbackRate: 0 };
    controller.syncPositionState();
    state = { playing: true, currentTime: 10, duration: 60, playbackRate: Number.NaN };
    controller.syncPositionState();
    expect(fake.positionStates).to.deep.equal([]);

    // Valid state clamps position into [0, duration].
    state = { playing: true, currentTime: 90, duration: 60, playbackRate: 1.5 };
    controller.syncPositionState();
    expect(fake.positionStates).to.deep.equal([{ duration: 60, playbackRate: 1.5, position: 60 }]);

    // Missing setPositionState does not throw on play or release.
    controller.release();
    const noPosFake = createFakeMediaSession({ omitPositionState: true });
    const noPosCtx = createMockHost({
      navigator: { mediaSession: noPosFake.session },
      MediaMetadata: FakeMediaMetadata,
    });
    const noPosCtrl = new MediaSessionController(noPosCtx.host, {
      getConfig: () => true,
      getState: () => ({ playing: true, currentTime: 5, duration: 60, playbackRate: 1 }),
      play: () => {},
      pause: () => {},
      seek: () => {},
    });
    noPosCtrl.handlePlay();
    noPosCtrl.release();

    // Throwing setActionHandler, setPositionState, metadata, and playbackState are all swallowed safely.
    const hostileFake = createFakeMediaSession({
      throwOnActions: ['seekto', 'previoustrack'],
      throwOnPositionState: true,
      throwOnMetadataSet: true,
      throwOnPlaybackStateSet: true,
    });
    const hostileCtx = createMockHost({
      navigator: { mediaSession: hostileFake.session },
      MediaMetadata: FakeMediaMetadata,
    });
    const hostileCtrl = new MediaSessionController(hostileCtx.host, {
      getConfig: () => ({ title: 'Resilient' }),
      getState: () => ({ playing: true, currentTime: 5, duration: 60, playbackRate: 1 }),
      play: () => {},
      pause: () => {},
      seek: () => {},
    });
    hostileCtrl.handlePlay();
    expect(hostileFake.handlers.get('play')).to.be.a('function');
    expect(hostileFake.handlers.get('pause')).to.be.a('function');
    hostileCtrl.handlePause();
    hostileCtrl.release();
  });

  it('coordinates ownership handoff, cross-realm adoption, config toggling, and external delegation', () => {
    const fake = createFakeMediaSession();
    const view = { navigator: { mediaSession: fake.session }, MediaMetadata: FakeMediaMetadata };
    const ctxA = createMockHost(view, true);
    const ctxB = createMockHost(view, true);

    let configA: LyraMediaSessionInput = { title: 'Player A' };
    let playingA = true;
    const ctrlA = new MediaSessionController(ctxA.host, {
      getConfig: () => configA,
      getState: () => ({ playing: playingA, currentTime: 10, duration: 100, playbackRate: 1 }),
      play: () => {},
      pause: () => {},
      seek: () => {},
    });

    const ctrlB = new MediaSessionController(ctxB.host, {
      getConfig: () => ({ title: 'Player B' }),
      getState: () => ({ playing: true, currentTime: 20, duration: 200, playbackRate: 1 }),
      play: () => {},
      pause: () => {},
      seek: () => {},
    });

    // Player A claims on play; re-playing while owning keeps ownership without clobbering.
    ctrlA.handlePlay();
    expect(fake.session.metadata?.title).to.equal('Player A');
    ctrlA.handlePlay();
    expect(fake.session.playbackState).to.equal('playing');

    // Player B takes ownership; Player A pause/disconnect/disable must NOT wipe Player B!
    ctrlB.handlePlay();
    expect(fake.session.metadata?.title).to.equal('Player B');
    ctrlA.handlePause();
    ctrlA.syncPositionState();
    ctrlA.hostDisconnected();
    expect(fake.session.metadata?.title).to.equal('Player B');
    expect(fake.session.playbackState).to.equal('playing');
    expect(fake.handlers.get('play')).to.be.a('function');

    // Player B disconnects -> cleans up completely.
    ctrlB.hostDisconnected();
    expect(fake.session.metadata).to.be.null;
    expect(fake.session.playbackState).to.equal('none');
    expect(fake.handlers.get('play')).to.be.null;
    expect(fake.positionStates.at(-1)).to.be.undefined;

    // Disabling config via syncConfig when already playing claims once re-enabled.
    playingA = false;
    ctrlA.syncConfig(); // paused -> does not claim
    expect(fake.session.metadata).to.be.null;
    playingA = true;
    ctrlA.syncConfig(); // playing & connected -> claims
    expect(fake.session.metadata?.title).to.equal('Player A');

    // Re-claiming on a new realm releases the old MediaSession first.
    const fake2 = createFakeMediaSession();
    ctxA.setOwnerDocument({
      defaultView: { navigator: { mediaSession: fake2.session }, MediaMetadata: FakeMediaMetadata },
    } as unknown as Document);
    // While owning fake1, syncMetadata sees mismatched env and skips safely.
    ctrlA.syncMetadata();
    expect(fake2.session.metadata).to.be.null;
    // Playing on new realm releases fake1 and claims fake2.
    ctrlA.handlePlay();
    expect(fake.session.metadata).to.be.null;
    expect(fake2.session.metadata?.title).to.equal('Player A');

    // Config turning falsy outside syncConfig releases cleanly on handlePause/syncTrack.
    configA = false;
    ctrlA.handlePause();
    expect(fake2.session.metadata).to.be.null;

    // External owner delegation forwards all notifications and suppresses direct writes.
    configA = { title: 'Delegated' };
    ctrlA.handlePlay();
    expect(fake2.session.metadata?.title).to.equal('Delegated');
    const forwarded: MediaSessionNotifyKind[] = [];
    ctrlA.setExternalOwner((kind) => forwarded.push(kind));
    expect(fake2.session.metadata).to.be.null;

    ctrlA.hostConnected();
    ctrlA.handlePlay();
    ctrlA.handlePause();
    ctrlA.syncConfig();
    ctrlA.syncMetadata();
    ctrlA.syncPositionState();
    expect(forwarded).to.deep.equal(['play', 'pause', 'metadata', 'metadata', 'position']);

    // Clearing external owner re-claims if connected & playing, otherwise stays idle.
    ctrlA.setExternalOwner(null);
    expect(fake2.session.metadata?.title).to.equal('Delegated');
    ctrlA.release();

    playingA = false;
    ctrlA.setExternalOwner((kind) => forwarded.push(kind));
    ctrlA.setExternalOwner(null);
    expect(fake2.session.metadata).to.be.null;

    // Same-task reconnect while playing restores session.
    playingA = true;
    ctrlA.hostConnected();
    expect(fake2.session.metadata?.title).to.equal('Delegated');
    ctrlA.hostDisconnected();
    expect(fake2.session.metadata).to.be.null;
  });

  const playing = (
    view: Record<string, unknown>,
    title: string,
    state = { playing: true, currentTime: 10, duration: 100, playbackRate: 1 },
  ) => {
    const { host } = createMockHost(view);
    const controller = new MediaSessionController(host, {
      getConfig: () => ({ title }), getState: () => state, play: () => {}, pause: () => {}, seek: () => {},
    });
    return { controller, state };
  };

  it('clears the shown position when the next media has no known duration', () => {
    const fake = createFakeMediaSession();
    const view = { navigator: { mediaSession: fake.session }, MediaMetadata: FakeMediaMetadata };
    const a = playing(view, 'A');
    a.controller.handlePlay();
    a.state.duration = Number.POSITIVE_INFINITY;
    a.controller.syncTrack();
    a.controller.syncPositionState();
    expect(fake.positionStates).to.deep.equal([{ duration: 100, playbackRate: 1, position: 10 }, undefined]);

    // The same holds when a live player takes over from one that showed a position.
    a.state.duration = 100;
    a.controller.syncPositionState();
    playing(view, 'Live', { ...a.state, duration: Number.NaN }).controller.handlePlay();
    expect(fake.positionStates.at(-1)).to.equal(undefined);
  });

  it('hands the session back to the latest displaced player that still plays', () => {
    const fake = createFakeMediaSession();
    const view = { navigator: { mediaSession: fake.session }, MediaMetadata: FakeMediaMetadata };
    const [a, b, c, d] = ['A', 'B', 'C', 'D'].map((title) => playing(view, title));
    for (const player of [a, b, c, d]) player!.controller.handlePlay();
    c!.state.playing = false;
    d!.controller.hostDisconnected();
    expect(fake.session.metadata?.title, 'the paused player is passed over').to.equal('B');
    expect(fake.session.playbackState).to.equal('playing');
    expect(fake.handlers.get('pause')).to.be.a('function');
    a!.controller.hostDisconnected();
    b!.controller.hostDisconnected();
    expect(fake.session.metadata, 'a removed player never gets it back').to.equal(null);
    expect(fake.session.playbackState).to.equal('none');
  });
});
