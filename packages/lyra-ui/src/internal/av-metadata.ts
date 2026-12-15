import { finiteNumber } from './numbers.js';

/** One synced transcript entry. `end` is exclusive; an omitted `end` extends to the next strictly chronological
 * start (or forever, for the last one). Equal starts do not end one another; caller order is
 * retained. The player builds a bounded interval index so playback reconciliation uses logarithmic lookup. Cue collections require a trimmed nonempty `cueId` and retain the
 * first occurrence when IDs repeat. */
export interface LyraAvCue {
  readonly cueId: string;
  readonly start: number;
  readonly end?: number;
  readonly text: string;
  readonly speaker?: string;
}

/** A native `<track>` source (subtitles/captions/descriptions). */
export interface LyraAvTrack {
  readonly src: string;
  readonly kind: 'subtitles' | 'captions' | 'descriptions';
  readonly srclang: string;
  readonly label: string;
  readonly default?: boolean;
}

const MAX_LYRA_AV_CUES = 10_000;
const MAX_LYRA_AV_TRACKS = 64;
export const MAX_CUE_ID_CHARS = 256;
export const MAX_CUE_TEXT_CHARS = 100_000;
export const MAX_CUE_SPEAKER_CHARS = 4_096;
const MAX_TRACK_SRC_CHARS = 16_384;
const MAX_TRACK_LANGUAGE_CHARS = 128;
const MAX_TRACK_LABEL_CHARS = 4_096;
type AvMetadataKind = 'cues' | 'tracks';
const OWNED_AV_METADATA_COLLECTIONS = new WeakMap<object, AvMetadataKind>();

function ownedSnapshot<T>(values: T[], kind: AvMetadataKind): readonly T[] {
  const snapshot = Object.freeze(values);
  OWNED_AV_METADATA_COLLECTIONS.set(snapshot, kind);
  return snapshot;
}

export const EMPTY_LYRA_AV_CUES = ownedSnapshot<LyraAvCue>([], 'cues');
export const EMPTY_LYRA_AV_TRACKS = ownedSnapshot<LyraAvTrack>([], 'tracks');

function normalizeArray<T>(
  value: unknown,
  kind: AvMetadataKind,
  limit: number,
  normalize: (candidate: unknown) => T | undefined,
  fallback: readonly T[],
): readonly T[] {
  try {
    if (!Array.isArray(value)) return fallback;
    if (OWNED_AV_METADATA_COLLECTIONS.get(value) === kind) return value as readonly T[];
    const result: T[] = [];
    const length = Math.min(value.length, limit);
    for (let index = 0; index < length; index += 1) {
      try {
        const normalized = normalize(value[index]);
        if (normalized !== undefined) result.push(normalized);
      } catch {
        // A hostile entry does not discard earlier valid entries.
      }
    }
    return ownedSnapshot(result, kind);
  } catch {
    return fallback;
  }
}

/** Clones, validates, bounds, and freezes transcript cues. */
export function snapshotLyraAvCues(value: unknown): readonly LyraAvCue[] {
  const seenIds = new Set<string>();
  return normalizeArray(
    value,
    'cues',
    MAX_LYRA_AV_CUES,
    (candidate) => {
      if (candidate === null || typeof candidate !== 'object') return undefined;
      const record = candidate as Record<string, unknown>;
      const rawCueId = record['cueId'];
      const rawText = record['text'];
      if (typeof rawCueId !== 'string' || typeof rawText !== 'string') return undefined;
      const cueId = rawCueId.trim();
      if (!cueId || cueId.length > MAX_CUE_ID_CHARS || seenIds.has(cueId)) return undefined;
      const rawStart = record['start'];
      const start = Math.max(0, finiteNumber(typeof rawStart === 'number' ? rawStart : 0, 0));
      const rawEnd = record['end'];
      const end = typeof rawEnd === 'number' && Number.isFinite(rawEnd)
        ? Math.max(start, rawEnd)
        : undefined;
      const rawSpeaker = record['speaker'];
      const speaker = typeof rawSpeaker === 'string'
        ? rawSpeaker.slice(0, MAX_CUE_SPEAKER_CHARS)
        : undefined;
      const frozen = Object.freeze({
        cueId,
        start,
        text: rawText.slice(0, MAX_CUE_TEXT_CHARS),
        ...(end !== undefined ? { end } : {}),
        ...(speaker !== undefined ? { speaker } : {}),
      });
      seenIds.add(cueId);
      return frozen;
    },
    EMPTY_LYRA_AV_CUES,
  );
}

/** Clones, validates, bounds, and freezes native text-track metadata. */
export function snapshotLyraAvTracks(value: unknown): readonly LyraAvTrack[] {
  return normalizeArray(
    value,
    'tracks',
    MAX_LYRA_AV_TRACKS,
    (candidate) => {
      if (candidate === null || typeof candidate !== 'object') return undefined;
      const record = candidate as Record<string, unknown>;
      const rawSrc = record['src'];
      const rawKind = record['kind'];
      const rawSrclang = record['srclang'];
      const rawLabel = record['label'];
      if (
        typeof rawSrc !== 'string' ||
        (rawKind !== 'subtitles' && rawKind !== 'captions' && rawKind !== 'descriptions') ||
        typeof rawSrclang !== 'string' ||
        typeof rawLabel !== 'string'
      ) {
        return undefined;
      }
      return Object.freeze({
        src: rawSrc.slice(0, MAX_TRACK_SRC_CHARS),
        kind: rawKind,
        srclang: rawSrclang.slice(0, MAX_TRACK_LANGUAGE_CHARS),
        label: rawLabel.slice(0, MAX_TRACK_LABEL_CHARS),
        default: record['default'] === true,
      });
    },
    EMPTY_LYRA_AV_TRACKS,
  );
}

/** Whether the retained cue snapshot contains text or speaker content that `search()` can match. */
export function hasSearchableLyraAvCues(cues: readonly LyraAvCue[]): boolean {
  return cues.some((cue) => Boolean(cue.text.trim() || cue.speaker?.trim()));
}
