import { DEFAULT_CANVAS_COLOR, readCanvasRgba, resolveCanvasColor, toRgbaString } from '../../../internal/canvas-color.js';
import type { LyraMapGeoJsonDataLayer } from './map-types.js';
import { ownerWindow, TONE_TOKEN } from './map-readers.js';

// Resolves theme colors to concrete values the map engine can parse.

/**
 * Resolves a `LyraMapGeoJsonDataLayer.tone` to a real color via the matching
 * `--lr-color-*` token, read at apply time (not property-set time) so a
 * later retheme is picked up the next time `dataLayers` is (re)applied.
 */
export function dataLayerColor(host: Element, tone: LyraMapGeoJsonDataLayer['tone']): string {
  const token = TONE_TOKEN[tone ?? 'accent'];
  const raw = ownerWindow(host)?.getComputedStyle(host).getPropertyValue(token).trim() ?? '';
  return raw || DEFAULT_CANVAS_COLOR;
}

/** Basic CSS names accepted by MapLibre's parser; other named/system colors need the DOM probe. */
const BASIC_MAP_PAINT_COLOR_NAMES = new Set([
  'aqua', 'black', 'blue', 'fuchsia', 'gray', 'green', 'lime', 'maroon', 'navy',
  'olive', 'purple', 'red', 'silver', 'teal', 'white', 'yellow', 'transparent',
]);

const PAINT_COLOR_CACHE_LIMIT = 512;

export const paintColorCache = new WeakMap<Element, Map<string, string | undefined>>();

export function resolvedMapPaintColor(host: Element, color: string | undefined, preserveLegacy: boolean): string | undefined {
  let cache = paintColorCache.get(host);
  if (!cache) paintColorCache.set(host, cache = new Map());
  const key = `${preserveLegacy}:${color ?? ''}`;
  if (cache.has(key)) {
    const cached = cache.get(key);
    cache.delete(key);
    cache.set(key, cached);
    return cached;
  }
  const result = resolveMapPaintColor(host, color, preserveLegacy);
  if (cache.size >= PAINT_COLOR_CACHE_LIMIT) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, result);
  return result;
}

/**
 * Resolve CSS colors into MapLibre's narrower paint vocabulary. Its parser accepts legacy hex and
 * numeric rgb() but not modern color()/oklch()/color-mix(), even when the browser computes them.
 * Preserve already-supported layer-paint strings, and only pay for the DOM probe when needed.
 */
function resolveMapPaintColor(host: Element, color: string | undefined, preserveLegacy: boolean): string | undefined {
  const candidate = typeof color === 'string' ? color.trim() : '';
  if (!candidate) return undefined;
  if (preserveLegacy) {
    const reference = /^var\(\s*(--[\w-]+)\s*\)$/.exec(candidate);
    const plain = reference
      ? ownerWindow(host)?.getComputedStyle(host).getPropertyValue(reference[1]!).trim() ?? ''
      : candidate;
    const namedPeerColor = BASIC_MAP_PAINT_COLOR_NAMES.has(plain.toLowerCase());
    if (
      /^#(?:[\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.test(plain) ||
      ((/^rgba?\([\d\s.,/]+\)$/i.test(plain) || namedPeerColor) &&
        typeof CSS !== 'undefined' && CSS.supports('color', plain))
    ) return plain;
  }
  const resolved = resolveCanvasColor(host, candidate, '');
  if (!resolved) return undefined;
  if (/^rgba?\(/i.test(resolved)) return resolved;
  const rgba = readCanvasRgba(host.ownerDocument, resolved);
  return rgba && toRgbaString(rgba);
}

/** Resolve an author color, falling back to a concrete tone color on invalid paint. */
export function resolvedLayerColor(
  host: Element,
  explicit: string | undefined,
  tone: LyraMapGeoJsonDataLayer['tone'],
): string {
  return resolvedMapPaintColor(host, explicit, true)
    ?? resolvedMapPaintColor(host, dataLayerColor(host, tone), true)
    ?? DEFAULT_CANVAS_COLOR;
}

/** Keep the cluster's optional ring separate from the layer paint used by single points. */
export function resolvedClusterStrokeColor(
  host: Element,
  clusterStroke: string | undefined,
  layer: { readonly strokeColor?: string | undefined; readonly color?: string | undefined; readonly tone?: LyraMapGeoJsonDataLayer['tone'] },
): string {
  return resolvedMapPaintColor(host, clusterStroke, true)
    ?? resolvedLayerColor(host, layer.strokeColor ?? layer.color, layer.tone);
}
