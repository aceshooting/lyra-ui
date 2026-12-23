import { getOwnDataDescriptor, isPlainDataRecord, MISSING_OWN_DATA_DESCRIPTOR, readOwnDataValueOr, UNSAFE_OWN_DATA_DESCRIPTOR } from '../../../internal/data-descriptors.js';

/** Declarative shorthand projection override. */
export type LyraMapProjection = 'mercator' | 'globe';
/** A current-style raster elevation source and its nonnegative vertical scale. */
export interface LyraMapTerrain {
  readonly source: string;
  readonly exaggeration?: number | undefined;
}
type MapTone = 'accent' | 'success' | 'warning' | 'danger' | 'neutral';

export function normalizeMapProjection(value: unknown): LyraMapProjection | undefined {
  return value === 'mercator' || value === 'globe' ? value : undefined;
}

/** Admit a detached bounded terrain value without executing caller accessors. */
export function admitMapTerrain(input: unknown): LyraMapTerrain | null | undefined {
  if (input === undefined || input === null) return input;
  if (!isPlainDataRecord(input)) throw new TypeError('Invalid map terrain');
  const source = readOwnDataValueOr(input, 'source', () => { throw new TypeError('Invalid map scene descriptor'); });
  const scale = readOwnDataValueOr(input, 'exaggeration', () => { throw new TypeError('Invalid map scene descriptor'); });
  if (typeof source !== 'string' || source.trim().length === 0 || source.length > 4096 ||
    (scale !== undefined && (typeof scale !== 'number' || !Number.isFinite(scale) || scale < 0))) {
    throw new TypeError('Invalid map terrain');
  }
  return Object.freeze({ source, exaggeration: scale === undefined ? 1 : scale });
}

/** Lit's server DOM intentionally gives custom elements no browser-owned document. */
export function ownerWindow(host: Element): (Window & typeof globalThis) | null {
  return (host.ownerDocument as Document | undefined)?.defaultView ?? null;
}

export const TONE_TOKEN: Record<MapTone, string> = {
  accent: '--lr-color-brand',
  success: '--lr-color-success',
  warning: '--lr-color-warning',
  danger: '--lr-color-danger',
  neutral: '--lr-color-text-quiet',
};

/** Foreground pairing for each `tone`, used by cluster count labels and theme sync. */
export const ON_TONE_TOKEN: Record<MapTone, string> = {
  accent: '--lr-color-on-brand',
  success: '--lr-color-on-success',
  warning: '--lr-color-on-warning',
  danger: '--lr-color-on-danger',
  neutral: '--lr-color-on-neutral',
};

/** An own data property of a caller or peer value, read without invoking accessors. */
export function mapOwnValue(value: unknown, key: string): unknown {
  if (value === null || typeof value !== 'object') return undefined;
  const descriptor = getOwnDataDescriptor(value, key);
  return descriptor === MISSING_OWN_DATA_DESCRIPTOR || descriptor === UNSAFE_OWN_DATA_DESCRIPTOR ? undefined : descriptor.value;
}

/** A frozen finite `[longitude, latitude]` read from a peer `{ lng, lat }` value. */
export function mapCoordinates(value: unknown): readonly [number, number] | undefined {
  const lng = mapOwnValue(value, 'lng'), lat = mapOwnValue(value, 'lat');
  return typeof lng === 'number' && Number.isFinite(lng) && typeof lat === 'number' && Number.isFinite(lat) && Math.abs(lat) <= 90
    ? Object.freeze([lng, lat] as const) : undefined;
}

/** A rendered box size key; observers compare it so their initial notification is not a resize. */
export function renderedSizeKey(element: Element): string {
  const box = element.getBoundingClientRect();
  return `${box.width}x${box.height}`;
}
