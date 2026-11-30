import { admitMapTerrain, type LyraMapTerrain } from './map-scene-configuration.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { escapeHtml } from '../../../internal/escape-html.js';
import { resolveGuardedRel } from '../../../internal/link-rel.js';
import { isPlainDataRecord, readOwnDataValueOr } from '../../../internal/data-descriptors.js';
import type { LyraMapAttributionOrder } from './map-attribution-order.js';

export type MapOwnedControlKind = 'navigation' | 'scale' | 'geolocate' | 'globe' | 'terrain' | 'attribution';
/** Corner a declarative control is added to. The corners follow text direction under RTL. */
export type LyraMapControlPosition = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';
/** Unit system of the scale control. */
export type LyraMapScaleUnit = 'metric' | 'imperial';
/** Options of the declarative navigation control (zoom buttons and compass). */
export interface LyraMapNavigationControlOptions {
  /** Corner to add the control to. Defaults to `'top-right'`. */
  readonly position?: LyraMapControlPosition | undefined;
  /** Ascending visual and keyboard order within the corner. Defaults to 0; ties use navigation, scale, geolocate, globe, terrain, attribution. */
  readonly order?: number | undefined;
}
/** Placement of the component-owned globe toggle; scene state follows the map projection. */
export interface LyraMapGlobeControlOptions extends LyraMapNavigationControlOptions {}
/** Explicit elevation source requested when the component-owned terrain toggle enables terrain. */
export interface LyraMapTerrainControlOptions extends LyraMapNavigationControlOptions, LyraMapTerrain {}
/** Options of the declarative scale control. */
export interface LyraMapScaleControlOptions {
  /** Corner to add the control to. Defaults to `'bottom-left'`. */
  readonly position?: LyraMapControlPosition | undefined;
  /** Ascending visual and keyboard order within the corner. Defaults to 0; ties use navigation, scale, geolocate, globe, terrain, attribution. */
  readonly order?: number | undefined;
  /** Unit system. Defaults to `'metric'`. */
  readonly unit?: LyraMapScaleUnit | undefined;
}
/** Options of the declarative geolocation control. */
export interface LyraMapGeolocateControlOptions extends LyraMapNavigationControlOptions {
  readonly trackUserLocation?: boolean | undefined;
  readonly showUserLocation?: boolean | undefined;
  readonly showAccuracyCircle?: boolean | undefined;
  readonly zoomToUserAccuracy?: boolean | undefined;
  readonly positionOptions?: { readonly enableHighAccuracy?: boolean | undefined; readonly timeout?: number | undefined; readonly maximumAge?: number | undefined } | undefined;
  readonly fitBoundsOptions?: { readonly maxZoom?: number | undefined } | undefined;
}
/** A text credit linked to an absolute HTTP(S) URL; admission takes an immutable own-data snapshot. */
export interface LyraMapAttributionLink {
  /** Escaped display text, at most 4,096 characters. A blank label uses the URL hostname. */
  readonly label: string;
  /** Absolute HTTP(S) URL, at most 2,048 characters, without credentials or control characters. */
  readonly url: string;
}
/** Options of the declarative attribution control. */
export interface LyraMapAttributionControlOptions extends LyraMapNavigationControlOptions {
  /** Omission retains the peer's automatic compact layout. */
  readonly compact?: boolean | undefined;
  /** Text or guarded links; at most 32 items and 16 KiB of labels and URLs. Caller HTML is never interpreted. */
  readonly customAttribution?: string | LyraMapAttributionLink | readonly (string | LyraMapAttributionLink)[] | undefined;
  /**
   * Sets the disclosure once, the first time the installed control becomes compact. This can happen
   * when source credits arrive or the map narrows. Noncompact credits stay visible. Omit this option
   * to keep the native initial state. Later resizing, dragging and user activation stay native.
   * Changing the option or reconnecting installs a fresh control. Observe `lr-map-attribution-toggle`
   * to persist the user's choice for a later installation.
   */
  readonly initialExpanded?: boolean | undefined;
  /**
   * Credit order of the control and of image exports. `'length'` (default) keeps the renderer's
   * shortest-markup-first order. `'declared'` lists `customAttribution` first in array order, then
   * the credit of every style source in source declaration order, dropping exact-markup and
   * normalized-text duplicates. Changing it replaces the control.
   */
  readonly attributionOrder?: LyraMapAttributionOrder | undefined;
}
export interface NormalizedMapControlOptions {
  readonly kind: MapOwnedControlKind;
  readonly position: LyraMapControlPosition;
  readonly order: number;
  readonly unit: LyraMapScaleUnit | undefined;
  readonly options: Readonly<Record<string, unknown>>;
  readonly key: string;
  /** Escaped labels only, for text export without URLs or link markup. */
  readonly attributionText?: readonly string[];
  /** Attribution wrapper metadata: the compact disclosure seed, never a native constructor option. */
  readonly initialExpanded?: boolean;
  /** Attribution wrapper metadata: `'declared'` when credits keep declaration order; omitted for the renderer's order. */
  readonly attributionOrder?: 'declared';
}
export interface MapControlOptionsResult {
  readonly controls: ReadonlyMap<MapOwnedControlKind, NormalizedMapControlOptions>;
  readonly diagnostics: readonly { readonly kind: MapOwnedControlKind; readonly code: 'invalid-options' }[];
}
const positions = new Set<LyraMapControlPosition>(['top-left', 'top-right', 'bottom-left', 'bottom-right']);
function runtimeRecord(input: unknown): input is object { try { return input !== null && typeof input === 'object' && !Array.isArray(input); } catch { return false; } }
function own(input: object, key: string): unknown {
  return readOwnDataValueOr(input, key, () => { throw new TypeError('Unsafe control option'); });
}
function optionalLegacy(input: object, key: string): unknown { try { return own(input, key); } catch { return undefined; } }
function plain(input: unknown): object { if (!isPlainDataRecord(input)) throw new TypeError('Expected plain control options'); return input; }
function bool(input: object, key: string, fallback: boolean): boolean {
  const value = own(input, key); if (value === undefined) return fallback;
  if (typeof value !== 'boolean') throw new TypeError('Invalid boolean control option'); return value;
}
function number(input: object, key: string, fallback: number, maximum: number): number {
  const value = own(input, key); if (value === undefined) return fallback;
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > maximum) throw new RangeError('Invalid numeric control option'); return value;
}
function controlOrder(input: object): number {
  const value = own(input, 'order');
  if (value === undefined) return 0;
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new TypeError('Invalid control order');
  return value;
}
function position(input: object, fallback: LyraMapControlPosition): LyraMapControlPosition {
  const value = own(input, 'position'); if (value === undefined) return fallback;
  if (!positions.has(value as LyraMapControlPosition)) throw new TypeError('Invalid control position'); return value as LyraMapControlPosition;
}
function attributionText(input: unknown): { readonly html: string | readonly string[]; readonly text: readonly string[] } {
  let total = 0;
  const labels: string[] = [];
  const text = (value: unknown): string => {
    if (typeof value !== 'string' || value.length > 4096 || (total += value.length) > 16384) throw new RangeError('Attribution text limit');
    return escapeHtml(value);
  };
  const item = (value: unknown): string => {
    if (typeof value === 'string') { const label = text(value); labels.push(label); return label; }
    const record = plain(value);
    const authored = own(record, 'label'), raw = own(record, 'url');
    if (typeof raw !== 'string' || raw.length > 2048 || /[\u0000-\u0020\u007f-\u009f]/.test(raw)) throw new TypeError('Invalid attribution URL');
    const url = new URL(raw);
    if ((url.protocol !== 'http:' && url.protocol !== 'https:') || url.username || url.password ||
      url.href.length > 2048 || (total += url.href.length) > 16384) throw new TypeError('Invalid attribution URL');
    const escaped = text(authored);
    const label = normalizeLabel(escaped) ?? text(url.hostname);
    const snapshot = Object.freeze({ label, url: url.href });
    labels.push(snapshot.label);
    return `<a href="${escapeHtml(snapshot.url)}" target="_blank" rel="${resolveGuardedRel(undefined, '_blank')}">${snapshot.label}</a>`;
  };
  let html: string | readonly string[];
  if (!Array.isArray(input)) html = item(input);
  else {
    const length = own(input, 'length'); if (typeof length !== 'number' || !Number.isSafeInteger(length) || length < 0 || length > 32) throw new RangeError('Attribution count limit');
    const result: string[] = []; for (let index = 0; index < length; index++) result.push(item(own(input, String(index))));
    html = Object.freeze(result);
  }
  return Object.freeze({ html, text: Object.freeze(labels) });
}
/**
 * Detached constructor options only. No permission requests, geolocation calls, DOM work or
 * activation occur here. Navigation/scale preserve their existing malformed-field defaults;
 * malformed new controls are excluded with stable diagnostics. Unknown fields are not forwarded.
 */
export function normalizeMapControlOptions(input: unknown): MapControlOptionsResult {
  const controls = new Map<MapOwnedControlKind, NormalizedMapControlOptions>();
  const diagnostics: { kind: MapOwnedControlKind; code: 'invalid-options' }[] = [];
  const done = (): MapControlOptionsResult => Object.freeze({ controls, diagnostics: Object.freeze(diagnostics.map((item) => Object.freeze(item))) });
  if (!runtimeRecord(input)) return done();
  for (const kind of ['navigation', 'scale', 'geolocate', 'globe', 'terrain', 'attribution'] as const) {
    try {
      const value = kind === 'navigation' || kind === 'scale' ? optionalLegacy(input, kind) : own(input, kind);
      if (value === undefined || value === false) continue;
      if (kind === 'navigation' || kind === 'scale') {
        if (value !== true && !runtimeRecord(value)) continue;
        const entry = value === true ? {} : value;
        const order = controlOrder(entry);
        const fallback = kind === 'navigation' ? 'top-right' : 'bottom-left';
        const requested = optionalLegacy(entry, 'position');
        const corner = positions.has(requested as LyraMapControlPosition) ? requested as LyraMapControlPosition : fallback;
        const unit = kind === 'scale' ? optionalLegacy(entry, 'unit') === 'imperial' ? 'imperial' : 'metric' : undefined;
        controls.set(kind, Object.freeze({ kind, position: corner, order, unit, options: Object.freeze(kind === 'scale' ? { unit } : {}), key: `${corner}:${order}:${unit ?? ''}` }));
        continue;
      }
      if (kind === 'terrain' && value === true) throw new TypeError('Terrain control source is required');
      const entry = value === true ? {} : plain(value);
      const order = controlOrder(entry);
      const corner = position(entry, kind === 'attribution' ? 'bottom-right' : 'top-right');
      let options: Readonly<Record<string, unknown>>;
      let attributionLabels: readonly string[] | undefined;
      let initialExpanded: boolean | undefined;
      let attributionOrder: 'declared' | undefined;
      if (kind === 'globe') {
        options = Object.freeze({});
      } else if (kind === 'terrain') {
        const terrain = admitMapTerrain(entry);
        if (!terrain) throw new TypeError('Terrain control source is required');
        options = Object.freeze({ source: terrain.source, exaggeration: terrain.exaggeration });
      } else if (kind === 'geolocate') {
        const rawPosition = own(entry, 'positionOptions'), rawFit = own(entry, 'fitBoundsOptions');
        const positionOptions = rawPosition === undefined ? {} : plain(rawPosition), fit = rawFit === undefined ? {} : plain(rawFit);
        const showUserLocation = bool(entry, 'showUserLocation', true), showAccuracyCircle = bool(entry, 'showAccuracyCircle', true);
        const zoomToUserAccuracy = own(entry, 'zoomToUserAccuracy');
        if (zoomToUserAccuracy !== undefined && typeof zoomToUserAccuracy !== 'boolean') throw new TypeError('Invalid zoom option');
        options = Object.freeze({ trackUserLocation: bool(entry, 'trackUserLocation', false), showUserLocation, showAccuracyCircle: showUserLocation && showAccuracyCircle,
          positionOptions: Object.freeze({ enableHighAccuracy: bool(positionOptions, 'enableHighAccuracy', false), timeout: number(positionOptions, 'timeout', 6000, 86400000), maximumAge: number(positionOptions, 'maximumAge', 0, 86400000) }),
          fitBoundsOptions: Object.freeze({ maxZoom: number(fit, 'maxZoom', 15, 24) }),
          ...(zoomToUserAccuracy === undefined ? {} : { zoomToUserAccuracy }),
        });
      } else {
        const compact = own(entry, 'compact'), custom = own(entry, 'customAttribution'), seed = own(entry, 'initialExpanded');
        if (compact !== undefined && typeof compact !== 'boolean') throw new TypeError('Invalid attribution mode');
        if (seed !== undefined && typeof seed !== 'boolean') throw new TypeError('Invalid attribution expansion');
        const creditOrder = own(entry, 'attributionOrder');
        if (creditOrder !== undefined && creditOrder !== 'length' && creditOrder !== 'declared') throw new TypeError('Invalid attribution order');
        initialExpanded = seed;
        if (creditOrder === 'declared') attributionOrder = creditOrder;
        const credits = custom === undefined ? undefined : attributionText(custom);
        attributionLabels = credits?.text;
        options = Object.freeze({ ...(compact === undefined ? {} : { compact }), ...(credits === undefined ? {} : { customAttribution: credits.html }) });
      }
      controls.set(kind, Object.freeze({ kind, position: corner, order, unit: undefined, options, ...(attributionLabels ? { attributionText: attributionLabels } : {}),
        ...(initialExpanded === undefined ? {} : { initialExpanded }), ...(attributionOrder ? { attributionOrder } : {}),
        key: `${corner}:${order}:${JSON.stringify(options)}${initialExpanded === undefined ? '' : `:${initialExpanded}`}${attributionOrder ? `:${attributionOrder}` : ''}` }));
    } catch { diagnostics.push({ kind, code: 'invalid-options' }); }
  }
  return done();
}
export type LyraMapGeolocationErrorCode = 'permission-denied' | 'position-unavailable' | 'timeout' | 'unknown';
/** Map an already extracted native numeric error code; do not inspect native messages or locations. */
export function mapGeolocationErrorCode(code: unknown): LyraMapGeolocationErrorCode {
  return code === 1 ? 'permission-denied' : code === 2 ? 'position-unavailable' : code === 3 ? 'timeout' : 'unknown';
}
