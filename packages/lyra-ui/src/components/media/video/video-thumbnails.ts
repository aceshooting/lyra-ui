import { passedLocation, safeMediaSrc, type SafeUrlDocumentLocation } from '../../../internal/safe-url.js';

/** One WebVTT thumbnail cue: a time range and an image, optionally a sprite region. */
export interface ThumbnailCue {
  start: number;
  end: number;
  src: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
}

const MAX_THUMBNAIL_CUES = 2_000;

// A WebVTT timestamp: optional hours, then two-digit minutes and seconds below 60, then an
// optional fraction. Hours are bounded so the total stays a finite, exactly representable number.
const VTT_TIMESTAMP = /^(?:(\d{1,9}):)?([0-5]\d):([0-5]\d)(?:\.(\d{1,3}))?$/u;

function parseVttTime(source: string): number | null {
  const match = VTT_TIMESTAMP.exec(source.trim());
  if (!match) return null;
  const [, hours = '0', minutes, seconds, fraction = ''] = match;
  const total = Number(hours) * 3600 + Number(minutes) * 60 + Number(seconds) + (fraction ? Number(`0.${fraction}`) : 0);
  return Number.isFinite(total) ? total : null;
}

function parseThumbnailUrl(
  source: string,
  baseUrl: string,
  URLCtor: typeof URL,
  documentLocation: SafeUrlDocumentLocation | null,
): Omit<ThumbnailCue, 'start' | 'end'> | null {
  const trimmed = source.trim();
  if (!trimmed) return null;
  try {
    const resolved = new URLCtor(trimmed, baseUrl);
    const sprite = /^#xywh=(\d+),(\d+),(\d+),(\d+)$/u.exec(resolved.hash);
    resolved.hash = '';
    const src = safeMediaSrc(resolved.href, URLCtor, documentLocation);
    if (!src) return null;
    if (!sprite) return { src };
    const [x, y, width, height] = sprite.slice(1).map(Number);
    if (
      !Number.isFinite(x) ||
      !Number.isFinite(y) ||
      !Number.isFinite(width) ||
      !Number.isFinite(height) ||
      width! <= 0 ||
      height! <= 0
    ) {
      return null;
    }
    return { src, x, y, width, height };
  } catch {
    return null;
  }
}

/** Parses a WebVTT thumbnail track into at most 2,000 safe cues, resolving URLs against the track.
 *  Image URLs are judged against `documentLocation`, the owning document's location, which decides
 *  whether a custom-scheme URL names that document's own origin. It defaults to
 *  `globalThis.location` only when omitted; `undefined` or `null` is no location. */
export function parseThumbnailVtt(
  source: string,
  sourceUrl: string,
  URLCtor: typeof URL,
  documentLocation?: SafeUrlDocumentLocation | null,
): ThumbnailCue[] {
  const cues: ThumbnailCue[] = [];
  const place = passedLocation(arguments.length, 3, documentLocation);
  const normalized = source.replace(/^\uFEFF/u, '').replaceAll('\r\n', '\n').replaceAll('\r', '\n');
  for (const block of normalized.split(/\n{2,}/u)) {
    if (cues.length >= MAX_THUMBNAIL_CUES) break;
    const lines = block.split('\n').map((line) => line.trim()).filter(Boolean);
    const timingIndex = lines.findIndex((line) => line.includes('-->'));
    if (timingIndex < 0 || !lines[timingIndex + 1]) continue;
    const match = /^(\S+)\s+-->\s+(\S+)/u.exec(lines[timingIndex]!);
    if (!match) continue;
    const start = parseVttTime(match[1]!);
    const end = parseVttTime(match[2]!);
    const thumbnail = parseThumbnailUrl(lines[timingIndex + 1]!, sourceUrl, URLCtor, place);
    if (start === null || end === null || end <= start || !thumbnail) continue;
    cues.push({ start, end, ...thumbnail });
  }
  return cues;
}
