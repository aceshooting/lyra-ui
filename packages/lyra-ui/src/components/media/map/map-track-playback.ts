import { createSimulationClock, type ClockSnapshot } from '../../../simulation-clock.js';
import { readOwnDataValue } from '../../../internal/data-descriptors.js';
import { boundedOwnArrayLength } from './map-descriptor-values.js';

/** A GPS observation with an epoch-millisecond timestamp and WGS84 coordinates in degrees. */
export interface LyraMapTrackPoint {
  readonly time: number;
  readonly longitude: number;
  readonly latitude: number;
}

/** Playback time in milliseconds and the original index of the last reached observation. */
export interface LyraMapPlaybackProgressDetail {
  readonly time: number;
  readonly index: number;
}

const limit = 4096;
const empty: readonly LyraMapTrackPoint[] = Object.freeze([]);

export function admitPlaybackTrack(input: unknown): readonly LyraMapTrackPoint[] {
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
    if (typeof time !== 'number' || !Number.isFinite(time) || Math.abs(time) > 8.64e15 || time <= previous ||
        typeof longitude !== 'number' || !Number.isFinite(longitude) || Math.abs(longitude) > 180 ||
        typeof latitude !== 'number' || !Number.isFinite(latitude) || Math.abs(latitude) > 90) return empty;
    points.push(Object.freeze({ time, longitude, latitude }));
    previous = time;
  }
  return Object.freeze(points);
}

const source = 'lyra-track-playback';
const layers = [
  { layer: { id: source + '-trail', source, type: 'line', filter: ['==', '$type', 'LineString'],
    paint: { 'line-color': 'var(--lr-color-brand)', 'line-width': 3 } } },
  { layer: { id: source + '-head', source, type: 'circle', filter: ['==', '$type', 'Point'],
    paint: { 'circle-color': 'var(--lr-color-brand)', 'circle-radius': 6, 'circle-stroke-color': 'var(--lr-color-surface)', 'circle-stroke-width': 2 } } },
];

export function trackPosition(points: readonly LyraMapTrackPoint[], { time, index }: LyraMapPlaybackProgressDetail, reduced: boolean): [number, number] {
  const start = points[index]!, end = points[index + 1];
  if (reduced || !end || start.time === time) return [start.longitude, start.latitude];
  const fraction = (time - start.time) / (end.time - start.time);
  const delta = ((end.longitude - start.longitude + 540) % 360) - 180;
  const longitude = ((start.longitude + delta * fraction + 540) % 360) - 180;
  return [longitude, start.latitude + (end.latitude - start.latitude) * fraction];
}

export function trackOverlay(points: readonly LyraMapTrackPoint[], index: number, position: [number, number]) {
  const coordinates = points.slice(0, index + 1).map(point => [point.longitude, point.latitude]);
  const last = points[index]!;
  if (position[0] !== last.longitude || position[1] !== last.latitude) coordinates.push([...position]);
  // Keep successive trail vertices in the same world copy across the antimeridian.
  for (let i = 1; i < coordinates.length; i++) {
    const previous = coordinates[i - 1]![0]!, next = coordinates[i]!;
    const longitude = next[0]!;
    next[0] = longitude + 360 * Math.round((previous - longitude) / 360);
  }
  const head = { type: 'Point', coordinates: [...position] };
  const geometries = coordinates.length > 1 ? [{ type: 'LineString', coordinates }, head] : [head];
  const features = geometries.map(geometry => ({ type: 'Feature', properties: {}, geometry }));
  return { layers, sources: [{ id: source, source: { type: 'geojson', data: { type: 'FeatureCollection', features } } }] };
}

/** A clock exists only while an attached map owns a nonempty admitted track. */
export function createTrackPlayback(points: readonly LyraMapTrackPoint[], rate: number,
  update: (detail: LyraMapPlaybackProgressDetail, moved: boolean, tick: boolean) => void) {
  const first = points[0]!.time, last = points[points.length - 1]!.time;
  const clock = createSimulationClock({ range: [first, last], instant: first, rate });
  let disposed = false;
  let index = -1, previousPaint = -Infinity;
  function render(snapshot: ClockSnapshot): void {
    const time = snapshot.instant;
    const tick = snapshot.reason === 'tick' && snapshot.playing;
    const now = performance.now();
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
    update({ time, index }, moved, tick);
  }
  return {
    start() { clock.subscribe(render); },
    play() {
      if (last === first) return false;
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
