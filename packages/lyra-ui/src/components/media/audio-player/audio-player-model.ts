import {
  getOwnDataDescriptor,
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from '../../../internal/data-descriptors.js';
import type { LyraEventDetailSnapshot } from '../../../internal/lyra-element.js';
import {
  MAX_NATIVE_PLAYBACK_RATE,
  MIN_NATIVE_PLAYBACK_RATE,
} from '../../../internal/media-controller.js';

/** Repeat modes supported by `<lr-audio-player>`. */
export const AUDIO_PLAYER_REPEATS = ['none', 'one', 'all'] as const;

/** Preload hints supported by `<lr-audio-player>`. */
export const AUDIO_PLAYER_PRELOADS = ['none', 'metadata', 'auto'] as const;

/** Default playback-rate choices shown in the rate selector. */
export const DEFAULT_PLAYBACK_RATES: readonly number[] = Object.freeze([
  0.5, 0.75, 1, 1.25, 1.5, 1.75, 2,
]);

/** Default skip-backward interval in seconds. */
export const DEFAULT_SKIP_BACKWARD_SECONDS = 15;

/** Default skip-forward interval in seconds. */
export const DEFAULT_SKIP_FORWARD_SECONDS = 30;

/** Minimum configurable skip interval in seconds. */
export const MIN_SKIP_SECONDS = 1;

/** Maximum configurable skip interval in seconds. */
export const MAX_SKIP_SECONDS = 300;

/** Maximum playlist items retained from a single `items` assignment. */
export const MAX_AUDIO_PLAYER_ITEMS = 10_000;

/** Maximum playback-rate choices retained from a single `playbackRates` assignment. */
const MAX_AUDIO_PLAYER_RATES = 32;

/** Repeat mode union for `<lr-audio-player>`. */
export type LyraAudioPlayerRepeat = (typeof AUDIO_PLAYER_REPEATS)[number];

/** Preload mode union for `<lr-audio-player>`. */
export type LyraAudioPlayerPreload = (typeof AUDIO_PLAYER_PRELOADS)[number];

/** Structured error codes reported by `lr-render-error`. */
export type LyraAudioPlayerErrorCode = 'unsafe-src' | 'load-failed' | 'playback-failed';

/** One immutable audio playlist track entry. */
export interface LyraAudioPlayerItem {
  readonly id?: string | undefined;
  readonly src: string;
  readonly title: string;
  readonly artist?: string | undefined;
  readonly album?: string | undefined;
  readonly duration?: number | undefined;
  readonly downloadUrl?: string | undefined;
}

/** Detail carried by `lr-time-change`. */
export interface LyraAudioPlayerTimeChangeDetail {
  readonly currentTime: number;
  readonly duration: number;
}

/** Detail carried by `lr-seek`. */
export interface LyraAudioPlayerSeekDetail {
  readonly currentTime: number;
}

/** Detail carried by `lr-rate-change`. */
export interface LyraAudioPlayerRateChangeDetail {
  readonly rate: number;
}

/** Detail carried by `lr-track-change`. */
export interface LyraAudioPlayerTrackChangeDetail {
  readonly previousIndex: number;
  readonly currentIndex: number;
  readonly item: LyraAudioPlayerItem | null;
}

/** Detail carried by `lr-render-error`. */
export interface LyraAudioPlayerErrorDetail {
  readonly error: unknown;
  readonly code: LyraAudioPlayerErrorCode;
}

/** Event map for `<lr-audio-player>`. */
export interface LyraAudioPlayerEventMap {
  'lr-play': CustomEvent<null>;
  'lr-pause': CustomEvent<null>;
  'lr-ended': CustomEvent<null>;
  'lr-time-change': CustomEvent<LyraAudioPlayerTimeChangeDetail>;
  'lr-seek': CustomEvent<LyraAudioPlayerSeekDetail>;
  'lr-rate-change': CustomEvent<LyraAudioPlayerRateChangeDetail>;
  'lr-track-change': CustomEvent<LyraEventDetailSnapshot<LyraAudioPlayerTrackChangeDetail>>;
  'lr-playlist-end': CustomEvent<null>;
  'lr-close': CustomEvent<null>;
  'lr-render-error': CustomEvent<LyraAudioPlayerErrorDetail>;
}

/** Resolution for a native `ended` event when automatic advancement is enabled. */
export type EndedTrackTransition =
  | { readonly kind: 'restart' }
  | { readonly kind: 'advance'; readonly nextIndex: number }
  | { readonly kind: 'playlist-end' }
  | { readonly kind: 'stop' };

const OWNED_ITEM_COLLECTIONS = new WeakSet<object>();
const OWNED_RATE_COLLECTIONS = new WeakSet<object>();

export const EMPTY_AUDIO_ITEMS: readonly LyraAudioPlayerItem[] = Object.freeze([]);
OWNED_ITEM_COLLECTIONS.add(EMPTY_AUDIO_ITEMS);
OWNED_RATE_COLLECTIONS.add(DEFAULT_PLAYBACK_RATES);

function readOwnField(source: object, key: string): unknown {
  const descriptor = getOwnDataDescriptor(source, key);
  return descriptor === MISSING_OWN_DATA_DESCRIPTOR || descriptor === UNSAFE_OWN_DATA_DESCRIPTOR
    ? undefined
    : descriptor.value;
}

/**
 * Copies up to `MAX_AUDIO_PLAYER_ITEMS` plain track records into a detached, frozen snapshot using
 * only own data descriptors so getter traps or hostile proxies fail closed.
 */
export function snapshotAudioPlayerItems(value: unknown): readonly LyraAudioPlayerItem[] {
  try {
    if (!Array.isArray(value)) return EMPTY_AUDIO_ITEMS;
    if (OWNED_ITEM_COLLECTIONS.has(value)) return value as readonly LyraAudioPlayerItem[];
    const length = readOwnField(value, 'length');
    if (typeof length !== 'number' || !Number.isSafeInteger(length) || length <= 0) {
      return EMPTY_AUDIO_ITEMS;
    }
    const limit = Math.min(length, MAX_AUDIO_PLAYER_ITEMS);
    const items: LyraAudioPlayerItem[] = [];
    for (let index = 0; index < limit; index += 1) {
      const entry = readOwnField(value, String(index));
      if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) continue;
      const id = readOwnField(entry, 'id');
      const src = readOwnField(entry, 'src');
      const title = readOwnField(entry, 'title');
      const artist = readOwnField(entry, 'artist');
      const album = readOwnField(entry, 'album');
      const duration = readOwnField(entry, 'duration');
      const downloadUrl = readOwnField(entry, 'downloadUrl');
      items.push(
        Object.freeze({
          ...(typeof id === 'string' ? { id } : {}),
          src: typeof src === 'string' ? src : '',
          title: typeof title === 'string' ? title : '',
          ...(typeof artist === 'string' ? { artist } : {}),
          ...(typeof album === 'string' ? { album } : {}),
          ...(typeof duration === 'number' && Number.isFinite(duration) && duration >= 0
            ? { duration }
            : {}),
          ...(typeof downloadUrl === 'string' ? { downloadUrl } : {}),
        }),
      );
    }
    const frozen = Object.freeze(items);
    OWNED_ITEM_COLLECTIONS.add(frozen);
    return frozen;
  } catch {
    return EMPTY_AUDIO_ITEMS;
  }
}

/**
 * Normalizes, deduplicates, sorts ascending, and bounds selectable playback rates to the native
 * media range `[0.0625, 16]`. An explicit empty array hides the rate selector; non-array inputs
 * fall back to `DEFAULT_PLAYBACK_RATES`.
 */
export function normalizePlaybackRates(value: unknown): readonly number[] {
  try {
    if (!Array.isArray(value)) return DEFAULT_PLAYBACK_RATES;
    if (OWNED_RATE_COLLECTIONS.has(value)) return value as readonly number[];
    const length = readOwnField(value, 'length');
    if (typeof length !== 'number' || !Number.isSafeInteger(length) || length < 0) {
      return DEFAULT_PLAYBACK_RATES;
    }
    const seen = new Set<number>();
    const rates: number[] = [];
    const limit = Math.min(length, MAX_AUDIO_PLAYER_RATES);
    for (let index = 0; index < limit; index += 1) {
      const candidate = readOwnField(value, String(index));
      if (
        typeof candidate === 'number' &&
        Number.isFinite(candidate) &&
        candidate >= MIN_NATIVE_PLAYBACK_RATE &&
        candidate <= MAX_NATIVE_PLAYBACK_RATE &&
        !seen.has(candidate)
      ) {
        seen.add(candidate);
        rates.push(candidate);
      }
    }
    rates.sort((a, b) => a - b);
    const frozen = Object.freeze(rates);
    OWNED_RATE_COLLECTIONS.add(frozen);
    return frozen;
  } catch {
    return DEFAULT_PLAYBACK_RATES;
  }
}

/** Resolves what happens when the native `<audio>` element fires `ended` and auto-advance is on. */
export function resolveEndedTransition(
  itemCount: number,
  activeIndex: number,
  repeat: LyraAudioPlayerRepeat,
): EndedTrackTransition {
  if (itemCount <= 0) {
    return repeat === 'none' ? { kind: 'stop' } : { kind: 'restart' };
  }
  if (repeat === 'one') {
    return { kind: 'restart' };
  }
  if (activeIndex + 1 < itemCount) {
    return { kind: 'advance', nextIndex: activeIndex + 1 };
  }
  if (repeat === 'all') {
    return itemCount === 1 ? { kind: 'restart' } : { kind: 'advance', nextIndex: 0 };
  }
  return { kind: 'playlist-end' };
}

/** Resolves the target index for manual Previous / Next navigation, or `-1` when unavailable. */
export function resolveAdjacentTrackIndex(
  itemCount: number,
  activeIndex: number,
  direction: 'previous' | 'next',
  repeat: LyraAudioPlayerRepeat,
): number {
  if (itemCount <= 1) return -1;
  if (direction === 'next') {
    if (activeIndex + 1 < itemCount) return activeIndex + 1;
    return repeat === 'all' ? 0 : -1;
  }
  if (activeIndex > 0) return activeIndex - 1;
  return repeat === 'all' ? itemCount - 1 : -1;
}

/** Joins non-empty artist and album strings with the localized separator. */
export function formatTrackSubtitle(
  artist: string | undefined,
  album: string | undefined,
  separator: string,
): string {
  const cleanArtist = artist?.trim() ?? '';
  const cleanAlbum = album?.trim() ?? '';
  if (cleanArtist !== '' && cleanAlbum !== '') {
    return `${cleanArtist}${separator}${cleanAlbum}`;
  }
  return cleanArtist || cleanAlbum;
}

/** True when a rejected media promise was intentionally aborted by a superseding pause or load. */
export function isAbortError(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { name?: unknown }).name === 'AbortError';
}

/** Returns a finite positive duration in seconds, or `0` when absent/non-finite. */
export function finitePositiveDuration(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
}

/** Produces a fresh frozen copy of an admitted track item for event payloads. */
export function cloneFrozenAudioItem(item: LyraAudioPlayerItem): LyraAudioPlayerItem {
  return Object.freeze({ ...item });
}
