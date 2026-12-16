import { createSimulationClock, type ClockSnapshot } from '../../../simulation-clock.js';
import { isPlainDataRecord, readOwnDataValue } from '../../../internal/data-descriptors.js';
import { finiteRange } from '../../../internal/numbers.js';
import { sanitizeCssColor } from '../../../internal/safe-css.js';
import { boundedOwnArrayLength } from './map-descriptor-values.js';

/** A GPS observation with an epoch or elapsed time in milliseconds and WGS84 coordinates in degrees. */
export interface LyraMapTrackPoint {
  readonly time: number;
  readonly longitude: number;
  readonly latitude: number;
}

/** Options for assigning a playback track without changing the strict property setter. */
export interface LyraMapPlaybackTrackOptions {
  /** Preserve observations that share a timestamp, keeping them in input order. */
  readonly allowEqualTimestamps?: boolean | undefined;
}

/** Playback time in milliseconds and the original index of the last reached observation. */
export interface LyraMapPlaybackProgressDetail {
  readonly time: number;
  readonly index: number;
}

/** Appearance of the route trail and moving head. Colors may use CSS variables. */
export interface LyraMapPlaybackPaint {
  readonly trailColor?: string | undefined;
  readonly trailWidth?: number | undefined;
  readonly trailOpacity?: number | undefined;
  readonly headColor?: string | undefined;
  readonly headRadius?: number | undefined;
  readonly headStrokeColor?: string | undefined;
  readonly headStrokeWidth?: number | undefined;
}

type CanonicalPlaybackPaint = { readonly [Key in keyof LyraMapPlaybackPaint]-?: NonNullable<LyraMapPlaybackPaint[Key]> };
type TrackCoordinate = readonly [number, number];
const limit = 16_384;
const empty: readonly LyraMapTrackPoint[] = Object.freeze([]);
const trackCoordinates = new WeakMap<readonly LyraMapTrackPoint[], TrackCoordinate[]>();
const defaultPaint: CanonicalPlaybackPaint = Object.freeze({
  trailColor: 'var(--lr-color-brand)', trailWidth: 3, trailOpacity: 1,
  headColor: 'var(--lr-color-brand)', headRadius: 6, headStrokeColor: 'var(--lr-color-surface)', headStrokeWidth: 2,
});

export function projectTrackPlaybackPaint(input: unknown): CanonicalPlaybackPaint {
  if (!isPlainDataRecord(input)) return defaultPaint;
  const color = (key: 'trailColor' | 'headColor' | 'headStrokeColor'): string => {
    const value = readOwnDataValue(input, key);
    return (typeof value === 'string' && value.length <= 1024 ? sanitizeCssColor(value) : undefined) ?? defaultPaint[key];
  };
  const number = (key: 'trailWidth' | 'trailOpacity' | 'headRadius' | 'headStrokeWidth', max: number): number => {
    const value = readOwnDataValue(input, key);
    return typeof value === 'number' ? finiteRange(value, defaultPaint[key], 0, max) : defaultPaint[key];
  };
  return Object.freeze({
    trailColor: color('trailColor'), trailWidth: number('trailWidth', 200), trailOpacity: number('trailOpacity', 1),
    headColor: color('headColor'), headRadius: number('headRadius', 200),
    headStrokeColor: color('headStrokeColor'), headStrokeWidth: number('headStrokeWidth', 200),
  });
}

export function admitPlaybackTrack(input: unknown, allowEqualTimestamps = false): readonly LyraMapTrackPoint[] {
  const length = boundedOwnArrayLength(input, limit + 1);
  if (!length || length > limit) return empty;
  const points: LyraMapTrackPoint[] = [];
  let previous = -Infinity;
  for (let index = 0; index < length; index++) {
    const point = readOwnDataValue(input as object, index);
    if (!point || typeof point !== 'object') return empty;
    const time = readOwnDataValue(point, 'time');
    const longitude = readOwnDataValue(point, 'longitude');
    const latitude = readOwnDataValue(point, 'latitude');
    if (typeof time !== 'number' || !Number.isFinite(time) || Math.abs(time) > 8.64e15 ||
        time < previous || (time === previous && !allowEqualTimestamps) ||
        typeof longitude !== 'number' || !Number.isFinite(longitude) || Math.abs(longitude) > 180 ||
        typeof latitude !== 'number' || !Number.isFinite(latitude) || Math.abs(latitude) > 90) return empty;
    points.push(Object.freeze({ time, longitude, latitude }));
    previous = time;
  }
  trackCoordinates.set(points, []);
  return Object.freeze(points);
}

const source = 'lyra-track-playback';

export function trackPosition(points: readonly LyraMapTrackPoint[], { time, index }: LyraMapPlaybackProgressDetail, reduced: boolean): [number, number] {
  const start = points[index]!, end = points[index + 1];
  if (reduced || !end || start.time === time) return [start.longitude, start.latitude];
  const fraction = (time - start.time) / (end.time - start.time);
  const delta = ((end.longitude - start.longitude + 540) % 360) - 180;
  const longitude = ((start.longitude + delta * fraction + 540) % 360) - 180;
  return [longitude, start.latitude + (end.latitude - start.latitude) * fraction];
}

function trailCoordinate(longitude: number, latitude: number, previous: TrackCoordinate | undefined): TrackCoordinate {
  // Keep successive trail vertices in the same world copy across the antimeridian.
  return Object.freeze([!previous ? longitude : longitude + 360 * Math.round((previous[0] - longitude) / 360), latitude]);
}

export function trackOverlay(points: readonly LyraMapTrackPoint[], index: number, position: [number, number],
  paint: CanonicalPlaybackPaint = defaultPaint) {
  const observed = trackCoordinates.get(points) ?? [];
  // Unwrap each admitted observation once. Frame snapshots share those immutable tuples.
  for (let step = observed.length; step <= index; step++) {
    const { longitude, latitude } = points[step]!;
    observed.push(trailCoordinate(longitude, latitude, observed.at(-1)));
  }
  const coordinates = observed.slice(0, index + 1);
  const last = points[index]!;
  if (position[0] !== last.longitude || position[1] !== last.latitude) {
    coordinates.push(trailCoordinate(position[0], position[1], coordinates.at(-1)));
  }
  const layers = [
    { layer: { id: source + '-trail', source, type: 'line', filter: ['==', '$type', 'LineString'],
      paint: { 'line-color': paint.trailColor, 'line-width': paint.trailWidth, 'line-opacity': paint.trailOpacity } } },
    { layer: { id: source + '-head', source, type: 'circle', filter: ['==', '$type', 'Point'],
      paint: { 'circle-color': paint.headColor, 'circle-radius': paint.headRadius,
        'circle-stroke-color': paint.headStrokeColor, 'circle-stroke-width': paint.headStrokeWidth } } },
  ];
  const head = { type: 'Point', coordinates: [...position] };
  const geometries = coordinates.length > 1 ? [{ type: 'LineString', coordinates }, head] : [head];
  const features = geometries.map(geometry => ({ type: 'Feature', properties: {}, geometry }));
  return { layers, sources: [{ id: source, source: { type: 'geojson', data: { type: 'FeatureCollection', features } } }] };
}

/** A clock exists only while an attached map owns a nonempty admitted track. Frames and paint
 * throttling use `view`, the map's own window, when given; otherwise the module realm's. A `null`
 * view (a document without a window) has no frames, so the track can be positioned but not played. */
export function createTrackPlayback(points: readonly LyraMapTrackPoint[], rate: number,
  update: (detail: LyraMapPlaybackProgressDetail, moved: boolean, tick: boolean, ended: boolean) => void,
  view?: Window | null) {
  const first = points[0]!.time, last = points[points.length - 1]!.time;
  const owner = view && typeof view.requestAnimationFrame === 'function' ? view : undefined;
  const scheduler = owner ? {
    monotonicNow: () => owner.performance.now(), epochNow: () => Date.now(),
    requestFrame: (callback: () => void) => owner.requestAnimationFrame(callback),
    cancelFrame: (handle: unknown) => { owner.cancelAnimationFrame(handle as number); },
  } : undefined;
  const clock = createSimulationClock({ range: [first, last], instant: first, rate }, scheduler ? { scheduler } : {});
  let disposed = false;
  let index = -1, previousPaint = -Infinity;
  function render(snapshot: ClockSnapshot): void {
    const time = snapshot.instant;
    const tick = snapshot.reason === 'tick' && snapshot.playing;
    const now = (owner ?? globalThis).performance.now();
    if (tick && now - previousPaint < 80) return;
    previousPaint = now;
    let lo = 0, hi = points.length;
    while (lo + 1 < hi) {
      const mid = Math.floor((lo + hi) / 2);
      if (points[mid]!.time <= time) lo = mid;
      else hi = mid;
    }
    const moved = index !== lo;
    index = lo;
    const ended = snapshot.reason === 'tick' && !snapshot.playing && time === last && first < last;
    update({ time, index }, moved, tick, ended);
  }
  return {
    get playing() { return clock.snapshot.playing; },
    start() { clock.subscribe(render); },
    play() {
      if (last === first || view === null) return false;
      if (clock.snapshot.playing) return true;
      if (clock.snapshot.instant === last) clock.seek(first);
      if (disposed) return false;
      clock.play();
      return true;
    },
    pause() { clock.pause(); },
    seek(time: number) { clock.stepTo(Math.max(first, Math.min(last, time))); },
    setRate(rate: number) { clock.setRate(rate); },
    dispose() { disposed = true; clock.dispose(); },
  };
}
