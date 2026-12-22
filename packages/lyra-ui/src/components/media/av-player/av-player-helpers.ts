import { literalSetConverter } from '../../../internal/converters.js';
import {
  getOwnDataDescriptor,
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from '../../../internal/data-descriptors.js';
import type { LyraHighlight } from '../../../internal/document-anchors.js';
import { snapshotLyraHighlightAnchorKind } from '../../../internal/highlight-collection.js';
import {
  MAX_NATIVE_PLAYBACK_RATE as MAX_PLAYBACK_RATE,
  MIN_NATIVE_PLAYBACK_RATE as MIN_PLAYBACK_RATE,
} from '../../../internal/media-controller.js';

/** Surface treatment for the player-owned playback-rate controls. */
export type LyraAvControlsSurface = 'regular' | 'clear';
export const CONTROLS_SURFACE = literalSetConverter<LyraAvControlsSurface>(['regular', 'clear'], 'regular');

export type LyraAvKind = 'audio' | 'video';
export type LyraAvPreload = 'none' | 'metadata' | 'auto';

export interface LyraAvCueChangeDetail {
  readonly cueId: string | null;
  readonly index: number;
}

export interface TimeRangeProjection {
  readonly start: number;
  readonly end?: number;
}

const MAX_AV_RATES = 32;
const OWNED_RATE_COLLECTIONS = new WeakSet<object>();

function ownedRates(values: number[]): readonly number[] {
  const snapshot = Object.freeze(values);
  OWNED_RATE_COLLECTIONS.add(snapshot);
  return snapshot;
}

const EMPTY_AV_RATES = ownedRates([]);
export const DEFAULT_AV_RATES = ownedRates([0.75, 1, 1.25, 1.5, 2]);

/** Normalizes, deduplicates, and bounds selectable playback rates to `[MIN_PLAYBACK_RATE, MAX_PLAYBACK_RATE]`. */
export function normalizeAvRates(value: unknown): readonly number[] {
  try {
    if (!Array.isArray(value)) return EMPTY_AV_RATES;
    if (OWNED_RATE_COLLECTIONS.has(value)) return value as readonly number[];
    const seen = new Set<number>();
    const result: number[] = [];
    const length = Math.min(value.length, MAX_AV_RATES);
    for (let index = 0; index < length; index += 1) {
      try {
        const candidate = value[index];
        if (
          typeof candidate === 'number' &&
          Number.isFinite(candidate) &&
          candidate >= MIN_PLAYBACK_RATE &&
          candidate <= MAX_PLAYBACK_RATE &&
          !seen.has(candidate)
        ) {
          seen.add(candidate);
          result.push(candidate);
        }
      } catch {
        // A hostile entry does not discard earlier valid entries.
      }
    }
    return ownedRates(result);
  } catch {
    return EMPTY_AV_RATES;
  }
}

/** An own data field of a caller-owned anchor, never through an accessor or proxy trap. */
function anchorField(anchor: object, key: string): unknown {
  const descriptor = getOwnDataDescriptor(anchor, key);
  return descriptor === MISSING_OWN_DATA_DESCRIPTOR || descriptor === UNSAFE_OWN_DATA_DESCRIPTOR
    ? undefined
    : descriptor.value;
}

/**
 * Reads a `time-range` anchor's seconds without invoking caller code: highlight anchors stay
 * caller-owned objects, so a getter or revoked proxy must not reach render or seeking.
 */
export function projectTimeRange(anchor: unknown, kind?: string): TimeRangeProjection | null {
  if (anchor === null || typeof anchor !== 'object') return null;
  if ((kind ?? anchorField(anchor, 'kind')) !== 'time-range') return null;
  const start = anchorField(anchor, 'start');
  if (typeof start !== 'number' || !Number.isFinite(start) || start < 0) return null;
  const end = anchorField(anchor, 'end');
  return typeof end === 'number' && Number.isFinite(end) && end >= start ? { start, end } : { start };
}

/** One projection per admitted highlight record; the snapshot is immutable, so this never goes stale. */
const highlightTimeRanges = new WeakMap<LyraHighlight, TimeRangeProjection | null>();

export function highlightTimeRange(highlight: LyraHighlight): TimeRangeProjection | null {
  let range = highlightTimeRanges.get(highlight);
  if (range === undefined) {
    range = projectTimeRange(highlight.anchor, snapshotLyraHighlightAnchorKind(highlight));
    highlightTimeRanges.set(highlight, range);
  }
  return range;
}
