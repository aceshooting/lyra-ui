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
  const hostWindow = view === null ? undefined : (view && typeof view.requestAnimationFrame === 'function' ? view : typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function' ? window : undefined);
  const perfNow = (): number => (hostWindow ?? globalThis).performance.now();
  let disposed = false, started = false, playing = false, dispatching = false, currentRate = rate;
  let instant = first, anchorInstant = first, anchorMono = 0;
  let frameHandle: number | undefined, frameGeneration = 0;
  let index = -1, previousPaint = -Infinity;
  let deferred: (() => void) | undefined;

  const clamp = (time: number): number => Math.max(first, Math.min(last, time));

  const sampleNow = (): { readonly time: number; readonly mono: number } => {
    const mono = perfNow();
    return {
      mono,
      time: playing ? clamp(anchorInstant + Math.max(0, mono - anchorMono) * currentRate) : instant,
    };
  };

  const cancelFrame = (): void => {
    frameGeneration += 1;
    if (frameHandle !== undefined) {
      const handle = frameHandle;
      frameHandle = undefined;
      try { hostWindow?.cancelAnimationFrame(handle); } catch { /* ignore */ }
    }
  };

  const deliver = (nextTime: number, isTick: boolean, ended: boolean): void => {
    if (!started || disposed) return;
    const now = perfNow();
    if (isTick && !ended && now - previousPaint < 80) return;
    previousPaint = now;
    let lo = 0, hi = points.length;
    while (lo + 1 < hi) {
      const mid = (lo + hi) >>> 1;
      if (points[mid]!.time <= nextTime) lo = mid;
      else hi = mid;
    }
    const moved = index !== lo;
    index = lo;
    const prevDispatching = dispatching;
    dispatching = true;
    try {
      update({ time: nextTime, index }, moved, isTick && playing, ended);
    } finally {
      dispatching = prevDispatching;
    }
  };

  const scheduleFrame = (): void => {
    if (disposed || frameHandle !== undefined || !hostWindow || (!playing && !deferred)) return;
    const generation = frameGeneration;
    frameHandle = hostWindow.requestAnimationFrame(() => {
      if (disposed || generation !== frameGeneration) return;
      frameHandle = undefined;
      if (deferred) {
        const pending = deferred;
        deferred = undefined;
        pending();
        if (!disposed) scheduleFrame();
        return;
      }
      if (!playing) return;
      const sampled = sampleNow().time;
      const changed = sampled !== instant;
      instant = sampled;
      const ended = sampled >= last && first < last;
      if (ended) playing = false;
      if (changed || ended) deliver(instant, true, ended);
      if ((playing || deferred) && !disposed) scheduleFrame();
    });
  };

  const runOrDefer = (operation: () => void): void => {
    if (dispatching) {
      deferred = operation;
      scheduleFrame();
    } else {
      deferred = undefined;
      operation();
    }
  };

  return {
    get playing() { return playing; },
    start() {
      if (started || disposed) return;
      started = true;
      deliver(instant, false, false);
    },
    play() {
      if (last === first || view === null || !hostWindow || disposed) return false;
      if (playing) return true;
      if (instant === last) {
        runOrDefer(() => {
          instant = first;
          anchorInstant = first;
          playing = false;
          cancelFrame();
          deliver(instant, false, false);
        });
        if (disposed) return false;
      }
      runOrDefer(() => {
        if (disposed || playing) return;
        const { time, mono } = sampleNow();
        instant = time;
        playing = instant < last;
        anchorInstant = instant;
        anchorMono = mono;
        if (playing) scheduleFrame();
        deliver(instant, false, false);
      });
      return true;
    },
    pause() {
      if (disposed) return;
      runOrDefer(() => {
        if (disposed || !playing) return;
        instant = sampleNow().time;
        playing = false;
        cancelFrame();
        deliver(instant, false, false);
      });
    },
    seek(time: number) {
      if (disposed) return;
      const target = clamp(time);
      runOrDefer(() => {
        if (disposed) return;
        const nextPlaying = playing && target < last;
        const changed = target !== instant || nextPlaying !== playing;
        instant = target;
        anchorInstant = target;
        anchorMono = perfNow();
        playing = nextPlaying;
        if (playing) scheduleFrame();
        else cancelFrame();
        if (changed) deliver(instant, false, false);
      });
    },
    setRate(nextRate: number) {
      if (disposed || !(nextRate > 0) || !Number.isFinite(nextRate)) return;
      runOrDefer(() => {
        if (disposed || nextRate === currentRate) return;
        const { time, mono } = sampleNow();
        instant = time;
        anchorInstant = instant;
        anchorMono = mono;
        currentRate = nextRate;
        deliver(instant, false, false);
      });
    },
    dispose() {
      disposed = true;
      playing = false;
      deferred = undefined;
      cancelFrame();
    },
  };
}
