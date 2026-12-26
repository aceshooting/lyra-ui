import type { ReactiveController, ReactiveControllerHost } from 'lit';
import { readOwnArrayLength, readOwnDataValue } from './data-descriptors.js';
import { finiteRange } from './numbers.js';
import { safeMediaSrcFor, type UrlOwner } from './safe-url.js';

/** One artwork image entry passed to the browser's `MediaMetadata`. */
export interface LyraMediaSessionArtwork {
  readonly src: string;
  readonly sizes?: string | undefined;
  readonly type?: string | undefined;
}

/** Explicit opt-in configuration for Media Session API integration. */
export interface LyraMediaSessionConfig {
  readonly title?: string | undefined;
  readonly artist?: string | undefined;
  readonly album?: string | undefined;
  readonly artwork?: readonly LyraMediaSessionArtwork[] | undefined;
  readonly skipSeconds?: number | undefined;
}

/** Opt-in Media Session input: `true` enables integration with element metadata fallbacks,
 *  an object supplies explicit metadata and skip step, and `false` or `null` disables all
 *  `navigator.mediaSession` writes. */
export type LyraMediaSessionInput = LyraMediaSessionConfig | boolean | null;

/** Notification kinds forwarded from a child player to an enclosing coordinator. */
export type MediaSessionNotifyKind = 'play' | 'pause' | 'position' | 'metadata';

export interface MediaSessionHostAdapter {
  readonly getConfig: () => LyraMediaSessionInput | undefined;
  readonly getState: () => {
    readonly playing: boolean;
    readonly currentTime: number;
    readonly duration: number;
    readonly playbackRate: number;
  };
  readonly getMedia?: (() => HTMLMediaElement | undefined) | undefined;
  readonly getFallbackMetadata?: (() => {
    readonly title?: string | undefined;
    readonly poster?: string | undefined;
  }) | undefined;
  readonly getTrackMetadata?: (() => {
    readonly title?: string | undefined;
    readonly poster?: string | undefined;
    readonly config?: LyraMediaSessionInput | undefined;
  } | undefined) | undefined;
  readonly play: () => void;
  readonly pause: () => void;
  readonly seek: (seconds: number) => void;
  readonly onPreviousTrack?: (() => void) | undefined;
  readonly onNextTrack?: (() => void) | undefined;
  readonly canPreviousTrack?: (() => boolean) | undefined;
  readonly canNextTrack?: (() => boolean) | undefined;
}

const DEFAULT_SKIP_SECONDS = 10;
const MAX_ARTWORK_ENTRIES = 16;
const EMPTY_ARTWORK: readonly MediaImage[] = /* @__PURE__ */ Object.freeze([]);
const SAFE_DATA_IMAGE_URL = /^data:image\/[a-z0-9.+-]+(?:;|,)/i;
const ALL_ACTIONS: readonly MediaSessionAction[] = /* @__PURE__ */ Object.freeze([
  'play',
  'pause',
  'seekbackward',
  'seekforward',
  'seekto',
  'previoustrack',
  'nexttrack',
]);

const activeOwners = /* @__PURE__ */ new WeakMap<MediaSession, MediaSessionController>();
/** Owners another player displaced, oldest first; a release hands the session back to the latest
 *  one that still plays. */
const displacedOwners = /* @__PURE__ */ new WeakMap<MediaSession, Set<MediaSessionController>>();
/** Sessions that currently show a position. */
const positionedSessions = /* @__PURE__ */ new WeakSet<MediaSession>();

type MediaSessionHost = ReactiveControllerHost & HTMLElement;

interface OwnerMediaSessionEnv {
  readonly mediaSession: MediaSession;
  readonly MediaMetadataCtor: (new (init?: MediaMetadataInit) => MediaMetadata) | undefined;
}

interface NormalizedMediaSessionConfig {
  readonly title: string | undefined;
  readonly artist: string | undefined;
  readonly album: string | undefined;
  readonly artwork: readonly MediaImage[] | undefined;
  readonly skipSeconds: number | undefined;
}

function resolveMediaSessionEnv(host: HTMLElement): OwnerMediaSessionEnv | null {
  const view = host.ownerDocument?.defaultView as
    | (Window & { MediaMetadata?: new (init?: MediaMetadataInit) => MediaMetadata })
    | null
    | undefined;
  let mediaSession: MediaSession | undefined;
  try {
    mediaSession = view?.navigator?.mediaSession;
  } catch {
    return null;
  }
  if (!mediaSession || typeof mediaSession.setActionHandler !== 'function') return null;
  const MediaMetadataCtor = typeof view?.MediaMetadata === 'function' ? view.MediaMetadata : undefined;
  return { mediaSession, MediaMetadataCtor };
}

function sanitizeArtworkUrl(owner: UrlOwner, raw: unknown): string | null {
  const safe = safeMediaSrcFor(owner, raw);
  if (safe === null) return null;
  if (/^data:/i.test(safe) && !SAFE_DATA_IMAGE_URL.test(safe)) return null;
  return safe;
}

function normalizeText(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
}

function readTrimmedString(source: object, key: string): string | undefined {
  return normalizeText(readOwnDataValue(source, key));
}

function readPositiveSeconds(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
}

function normalizeArtwork(owner: UrlOwner, value: unknown): readonly MediaImage[] {
  if (!Array.isArray(value)) return EMPTY_ARTWORK;
  const length = readOwnArrayLength(value);
  if (length === undefined || length === 0) return EMPTY_ARTWORK;
  const entries: MediaImage[] = [];
  const limit = Math.min(length, MAX_ARTWORK_ENTRIES);
  for (let index = 0; index < limit; index += 1) {
    const raw = readOwnDataValue(value, String(index));
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const src = sanitizeArtworkUrl(owner, readOwnDataValue(raw, 'src'));
    if (src === null) continue;
    const sizes = readTrimmedString(raw, 'sizes');
    const type = readTrimmedString(raw, 'type');
    entries.push(
      Object.freeze({
        src,
        ...(sizes !== undefined ? { sizes } : {}),
        ...(type !== undefined ? { type } : {}),
      }),
    );
  }
  return entries.length > 0 ? Object.freeze(entries) : EMPTY_ARTWORK;
}

function normalizeConfig(owner: UrlOwner, input: unknown): NormalizedMediaSessionConfig | null {
  if (input === true) {
    return {
      title: undefined,
      artist: undefined,
      album: undefined,
      artwork: undefined,
      skipSeconds: undefined,
    };
  }
  if (input === null || typeof input !== 'object' || Array.isArray(input)) return null;
  const rawArtwork = readOwnDataValue(input, 'artwork');
  return {
    title: readTrimmedString(input, 'title'),
    artist: readTrimmedString(input, 'artist'),
    album: readTrimmedString(input, 'album'),
    artwork: rawArtwork !== undefined ? normalizeArtwork(owner, rawArtwork) : undefined,
    skipSeconds: readPositiveSeconds(readOwnDataValue(input, 'skipSeconds')),
  };
}

function posterArtwork(owner: UrlOwner, poster: unknown): readonly MediaImage[] | undefined {
  const safe = sanitizeArtworkUrl(owner, poster);
  return safe !== null ? Object.freeze([Object.freeze({ src: safe })]) : undefined;
}

/**
 * Shared opt-in Media Session API controller for media players and playlists.
 * Performs zero `navigator.mediaSession` reads or writes while disabled, coordinates ownership
 * per `MediaSession` instance across players, sanitizes artwork URLs, guards every platform call,
 * and cleans up cleanly on disconnect or disable without clobbering a newer owner.
 */
export class MediaSessionController implements ReactiveController {
  private ownedSession: MediaSession | null = null;
  private lastMetadataKey: string | null = null;
  private effectiveSkipSeconds = DEFAULT_SKIP_SECONDS;
  private externalOwner: ((kind: MediaSessionNotifyKind) => void) | null = null;

  constructor(
    private readonly host: MediaSessionHost,
    private readonly adapter: MediaSessionHostAdapter,
  ) {
    host.addController(this);
  }

  /** Whether the host's current `mediaSession` property opts into Media Session integration. */
  get enabled(): boolean {
    return normalizeConfig(this.host, this.adapter.getConfig()) !== null;
  }

  hostConnected(): void {
    if (this.externalOwner) return;
    if (this.adapter.getState().playing) this.claim('playing');
  }

  hostDisconnected(): void {
    this.release();
  }

  /** Delegates Media Session notifications to an enclosing coordinator (such as a playlist). */
  setExternalOwner(owner: ((kind: MediaSessionNotifyKind) => void) | null): void {
    this.externalOwner = owner;
    if (owner) {
      this.release();
    } else if (this.host.isConnected && this.adapter.getState().playing) {
      this.claim('playing');
    }
  }

  /** Claims ownership when opted in and publishes active playing metadata, handlers, and position. */
  handlePlay(): void {
    if (this.externalOwner) {
      this.externalOwner('play');
      return;
    }
    this.claim('playing');
  }

  /** Updates playback state to `'paused'` and refreshes position while this controller owns the session. */
  handlePause(): void {
    if (this.externalOwner) {
      this.externalOwner('pause');
      return;
    }
    const active = this.resolveActiveOwned();
    if (!active) return;
    try {
      active.env.mediaSession.playbackState = 'paused';
    } catch {
      // Ignore restricted MediaSession state assignment.
    }
    this.writePositionState(active.env.mediaSession);
  }

  /** Reconciles a change to the host's `mediaSession` configuration property. */
  syncConfig(): void {
    if (this.externalOwner) {
      this.externalOwner('metadata');
      return;
    }
    const config = normalizeConfig(this.host, this.adapter.getConfig());
    if (!config) {
      this.release();
      return;
    }
    if (this.activeOwnedSession()) {
      this.syncTrack();
      return;
    }
    if (this.host.isConnected && this.adapter.getState().playing) {
      this.claim('playing');
    }
  }

  /** Refreshes `MediaMetadata` when fallback or explicit metadata changed while owning. */
  syncMetadata(): void {
    if (this.externalOwner) {
      this.externalOwner('metadata');
      return;
    }
    const active = this.resolveActiveOwned();
    if (!active) return;
    this.writeMetadata(active.env, active.config, false);
  }

  /** Refreshes metadata, track navigation handlers, and position state while owning. */
  syncTrack(): void {
    const active = this.resolveActiveOwned();
    if (!active) return;
    this.writeMetadata(active.env, active.config, false);
    this.registerHandlers(active.env.mediaSession);
    this.writePositionState(active.env.mediaSession);
  }

  /** Refreshes `setPositionState()` while this controller owns the session. */
  syncPositionState(): void {
    if (this.externalOwner) {
      this.externalOwner('position');
      return;
    }
    const ms = this.activeOwnedSession();
    if (!ms) return;
    this.writePositionState(ms);
  }

  /** Clears session metadata, state, action handlers, and position only if still the active owner,
   *  then hands the session back to a displaced player that is still playing. */
  release(): void {
    const ms = this.ownedSession;
    this.ownedSession = null;
    this.lastMetadataKey = null;
    if (!ms) return;
    displacedOwners.get(ms)?.delete(this);
    if (activeOwners.get(ms) !== this) return;
    activeOwners.delete(ms);
    try {
      ms.metadata = null;
    } catch {
      // Ignore restricted MediaSession metadata reset.
    }
    try {
      ms.playbackState = 'none';
    } catch {
      // Ignore restricted MediaSession state reset.
    }
    for (const action of ALL_ACTIONS) {
      try {
        ms.setActionHandler(action, null);
      } catch {
        // Ignore unsupported action types on teardown.
      }
    }
    this.clearPositionState(ms);
    for (const candidate of [...(displacedOwners.get(ms) ?? [])].reverse()) {
      if (
        candidate.externalOwner || !candidate.host.isConnected || !candidate.enabled || !candidate.adapter.getState().playing
        || resolveMediaSessionEnv(candidate.host)?.mediaSession !== ms
      ) continue;
      candidate.claim('playing');
      return;
    }
  }

  private clearPositionState(ms: MediaSession): void {
    positionedSessions.delete(ms);
    if (typeof ms.setPositionState !== 'function') return;
    try {
      ms.setPositionState();
    } catch {
      // Ignore engines that reject clearing position state with no arguments.
    }
  }

  private activeOwnedSession(): MediaSession | null {
    const ms = this.ownedSession;
    return ms && activeOwners.get(ms) === this ? ms : null;
  }

  private resolveActiveOwned(): {
    readonly env: OwnerMediaSessionEnv;
    readonly config: NormalizedMediaSessionConfig;
  } | null {
    const ms = this.activeOwnedSession();
    if (!ms) return null;
    const config = normalizeConfig(this.host, this.adapter.getConfig());
    if (!config) {
      this.release();
      return null;
    }
    const env = resolveMediaSessionEnv(this.host);
    if (!env || env.mediaSession !== ms) return null;
    return { env, config };
  }

  private claim(playbackState: MediaSessionPlaybackState): void {
    const config = normalizeConfig(this.host, this.adapter.getConfig());
    if (!config) {
      this.release();
      return;
    }
    const env = resolveMediaSessionEnv(this.host);
    if (!env) return;
    if (this.ownedSession && this.ownedSession !== env.mediaSession) {
      this.release();
    }
    const displaced = activeOwners.get(env.mediaSession);
    const newlyClaimed = displaced !== this;
    if (newlyClaimed) {
      let waiting = displacedOwners.get(env.mediaSession);
      if (!waiting) displacedOwners.set(env.mediaSession, (waiting = new Set()));
      waiting.delete(this);
      if (displaced) waiting.add(displaced);
    }
    activeOwners.set(env.mediaSession, this);
    this.ownedSession = env.mediaSession;
    this.writeMetadata(env, config, newlyClaimed);
    try {
      env.mediaSession.playbackState = playbackState;
    } catch {
      // Ignore restricted MediaSession state assignment.
    }
    this.registerHandlers(env.mediaSession);
    this.writePositionState(env.mediaSession);
  }

  private resolveMetadata(config: NormalizedMediaSessionConfig): {
    readonly init: MediaMetadataInit;
    readonly skipSeconds: number;
  } {
    const track = this.adapter.getTrackMetadata?.();
    if (track) {
      const trackConfig = normalizeConfig(this.host, track.config);
      const title = trackConfig?.title ?? normalizeText(track.title) ?? config.title ?? '';
      const artist = trackConfig?.artist ?? config.artist ?? '';
      const album = trackConfig?.album ?? config.album ?? '';
      const artwork =
        trackConfig?.artwork ?? posterArtwork(this.host, track.poster) ?? config.artwork ?? EMPTY_ARTWORK;
      const skipSeconds = trackConfig?.skipSeconds ?? config.skipSeconds ?? DEFAULT_SKIP_SECONDS;
      return {
        init: { title, artist, album, artwork: artwork.map((item) => ({ ...item })) },
        skipSeconds,
      };
    }
    const fallback = this.adapter.getFallbackMetadata?.();
    const title = config.title ?? normalizeText(fallback?.title) ?? '';
    const artist = config.artist ?? '';
    const album = config.album ?? '';
    const artwork = config.artwork ?? posterArtwork(this.host, fallback?.poster) ?? EMPTY_ARTWORK;
    const skipSeconds = config.skipSeconds ?? DEFAULT_SKIP_SECONDS;
    return {
      init: { title, artist, album, artwork: artwork.map((item) => ({ ...item })) },
      skipSeconds,
    };
  }

  private writeMetadata(
    env: OwnerMediaSessionEnv,
    config: NormalizedMediaSessionConfig,
    force: boolean,
  ): void {
    const { init, skipSeconds } = this.resolveMetadata(config);
    this.effectiveSkipSeconds = skipSeconds;
    const MetadataCtor = env.MediaMetadataCtor;
    if (!MetadataCtor) return;
    const key = JSON.stringify([init.title, init.artist, init.album, init.artwork]);
    if (!force && key === this.lastMetadataKey) return;
    try {
      env.mediaSession.metadata = new MetadataCtor(init);
      this.lastMetadataKey = key;
    } catch {
      // Ignore environments where MediaMetadata construction or assignment is restricted.
    }
  }

  private setAction(
    ms: MediaSession,
    action: MediaSessionAction,
    handler: MediaSessionActionHandler | null,
  ): void {
    try {
      ms.setActionHandler(
        action,
        handler === null
          ? null
          : (details) => {
              if (this.ownedSession !== ms || activeOwners.get(ms) !== this) return;
              handler(details);
            },
      );
    } catch {
      // Ignore unsupported Media Session action types.
    }
  }

  private registerHandlers(ms: MediaSession): void {
    this.setAction(ms, 'play', () => this.adapter.play());
    this.setAction(ms, 'pause', () => this.adapter.pause());
    this.setAction(ms, 'seekbackward', (details) => {
      const state = this.adapter.getState();
      const offset = readPositiveSeconds(details?.seekOffset) ?? this.effectiveSkipSeconds;
      const current = finiteRange(state.currentTime, 0, 0);
      this.adapter.seek(Math.max(0, current - offset));
      this.writePositionState(ms);
    });
    this.setAction(ms, 'seekforward', (details) => {
      const state = this.adapter.getState();
      const offset = readPositiveSeconds(details?.seekOffset) ?? this.effectiveSkipSeconds;
      const current = finiteRange(state.currentTime, 0, 0);
      const max =
        Number.isFinite(state.duration) && state.duration > 0
          ? state.duration
          : Number.POSITIVE_INFINITY;
      this.adapter.seek(Math.min(max, current + offset));
      this.writePositionState(ms);
    });
    this.setAction(ms, 'seekto', (details) => {
      const seekTime = details?.seekTime;
      if (typeof seekTime !== 'number' || !Number.isFinite(seekTime)) return;
      const state = this.adapter.getState();
      const max =
        Number.isFinite(state.duration) && state.duration > 0
          ? state.duration
          : Number.POSITIVE_INFINITY;
      const target = finiteRange(seekTime, 0, 0, max);
      const media = this.adapter.getMedia?.();
      if (details.fastSeek && media && typeof media.fastSeek === 'function') {
        media.fastSeek(target);
      } else {
        this.adapter.seek(target);
      }
      this.writePositionState(ms);
    });
    const prev = this.adapter.onPreviousTrack;
    const canPrev = prev !== undefined && (this.adapter.canPreviousTrack ? this.adapter.canPreviousTrack() : true);
    this.setAction(ms, 'previoustrack', canPrev ? () => prev() : null);
    const next = this.adapter.onNextTrack;
    const canNext = next !== undefined && (this.adapter.canNextTrack ? this.adapter.canNextTrack() : true);
    this.setAction(ms, 'nexttrack', canNext ? () => next() : null);
  }

  private writePositionState(ms: MediaSession): void {
    if (typeof ms.setPositionState !== 'function') return;
    const { duration, playbackRate, currentTime } = this.adapter.getState();
    if (!Number.isFinite(duration) || duration <= 0 || !Number.isFinite(playbackRate) || playbackRate <= 0) {
      // A live or still loading source must not keep the position of the previous one.
      if (positionedSessions.has(ms)) this.clearPositionState(ms);
      return;
    }
    const position = finiteRange(currentTime, 0, 0, duration);
    try {
      ms.setPositionState({ duration, playbackRate, position });
      positionedSessions.add(ms);
    } catch {
      // Ignore unsupported or rejected position state payloads.
    }
  }
}
