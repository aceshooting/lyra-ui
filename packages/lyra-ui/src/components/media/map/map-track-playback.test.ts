import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { LyraMap } from '../../lr-map.js';
import { createTrackPlayback, trackOverlay } from './map-track-playback.js';

const track = [
  { time: 1000, longitude: 2, latitude: 40 },
  { time: 1100, longitude: 3, latitude: 41 },
  { time: 1300, longitude: 5, latitude: 42 },
];

it('seeks by timestamp, reports original indices, and pauses or replaces a running track', async () => {
  const map = await fixture<LyraMap>(html`<lr-map></lr-map>`);
  const progress: { time: number; index: number }[] = [];
  map.addEventListener('lr-map-playback-progress', event => progress.push((event as CustomEvent).detail));
  expect(map.playTrack()).to.equal(false);
  map.playbackTrack = track;
  expect(map.seekTrack(1250)).to.equal(true);
  expect(progress.at(-1)).to.deep.equal({ time: 1250, index: 1 });
  expect(Object.isFrozen(progress.at(-1))).to.equal(true);
  map.playbackSpeed = 16;
  expect(map.playTrack()).to.equal(true);
  await waitUntil(() => progress.at(-1)?.time === 1300);
  expect(progress.at(-1)?.index).to.equal(2);
  map.playTrack();
  map.pauseTrack();
  map.playbackTrack = [];
  expect(map.seekTrack(1000)).to.equal(false);
  expect(map.playTrack()).to.equal(false);
});

it('reports natural completion once per replay after the final progress and exposes playing state', async () => {
  const map = await fixture<LyraMap>(html`<lr-map></lr-map>`);
  const progress: number[] = [];
  const endings: { time: number; index: number; progress: number | undefined; playing: boolean }[] = [];
  map.addEventListener('lr-map-playback-progress', event => progress.push(event.detail.time));
  map.addEventListener('lr-map-playback-ended', event => endings.push({
    ...event.detail, progress: progress.at(-1), playing: map.playbackPlaying,
  }));
  expect(map.playbackPlaying).to.equal(false);
  map.playbackTrack = track;
  expect(map.seekTrack(1300)).to.equal(true);
  expect(endings).to.have.lengthOf(0);
  map.playbackSpeed = 16;
  expect(map.playTrack()).to.equal(true);
  expect(map.playbackPlaying).to.equal(true);
  await waitUntil(() => endings.length === 1);
  expect(endings[0]).to.deep.equal({ time: 1300, index: 2, progress: 1300, playing: false });
  map.playTrack();
  expect(progress.at(-1)).to.equal(1000);
  expect(map.playbackPlaying).to.equal(true);
  await waitUntil(() => endings.length === 2);
  expect(endings[1]).to.deep.equal(endings[0]);
  map.playTrack();
  map.pauseTrack();
  expect(map.playbackPlaying).to.equal(false);
  map.playTrack();
  map.seekTrack(1300);
  expect(map.playbackPlaying).to.equal(false);
  expect(endings).to.have.lengthOf(2);
});

it('keeps ordered equal-time observations by opt-in and reports the last index at each tie', async () => {
  const map = await fixture<LyraMap>(html`<lr-map></lr-map>`);
  const ties = [track[0]!, { ...track[0]!, longitude: 2.5 }, track[1]!,
    { ...track[1]!, longitude: 3.5 }, track[2]!, { ...track[2]!, longitude: 5.5 }];
  let progress: { time: number; index: number } | undefined;
  let completed: typeof progress;
  map.addEventListener('lr-map-playback-progress', event => { progress = event.detail; });
  map.addEventListener('lr-map-playback-ended', event => { completed = event.detail; });
  map.playbackTrack = ties;
  expect(map.playbackTrack).to.have.lengthOf(0);
  map.setPlaybackTrack(ties, { allowEqualTimestamps: true });
  expect(map.playbackTrack).to.have.lengthOf(6);
  expect(progress).to.deep.equal({ time: 1_000, index: 1 });
  map.seekTrack(1_100);
  expect(progress).to.deep.equal({ time: 1_100, index: 3 });
  map.seekTrack(1_300);
  expect(progress).to.deep.equal({ time: 1_300, index: 5 });
  expect(completed).to.equal(undefined);
  map.playbackSpeed = 8;
  expect(map.playTrack()).to.equal(true);
  expect(progress).to.deep.equal({ time: 1_000, index: 1 });
  await waitUntil(() => completed !== undefined);
  expect(completed).to.deep.equal({ time: 1_300, index: 5 });
  expect(progress).to.deep.equal(completed);
  expect(map.playbackPlaying).to.equal(false);

  map.playbackTrack = map.playbackTrack;
  expect(map.playbackTrack).to.have.lengthOf(0);
  map.setPlaybackTrack(ties.slice(0, 2), { allowEqualTimestamps: true });
  expect(map.playbackTrack).to.have.lengthOf(2);
  expect(progress).to.deep.equal({ time: 1_000, index: 1 });
  expect(map.playTrack()).to.equal(false);
  map.setPlaybackTrack([track[1]!, track[0]!], { allowEqualTimestamps: true });
  expect(map.playbackTrack).to.have.lengthOf(0);
});

it('suppresses completion from a track replaced in its final progress handler', async () => {
  const map = await fixture<LyraMap>(html`<lr-map></lr-map>`);
  let replaced = false;
  let endings = 0;
  map.addEventListener('lr-map-playback-ended', () => { endings++; });
  map.addEventListener('lr-map-playback-progress', event => {
    if (event.detail.time === 1300) {
      map.playbackTrack = [];
      replaced = true;
    }
  });
  map.playbackTrack = track;
  map.playbackSpeed = 16;
  map.playTrack();
  await waitUntil(() => replaced);
  expect(map.playbackPlaying).to.equal(false);
  expect(endings).to.equal(0);
});

it('rejects duplicate, unordered, oversized and accessor-backed tracks and snapshots accepted points', async () => {
  const map = await fixture<LyraMap>(html`<lr-map></lr-map>`);
  for (const bad of [[track[0]!, track[0]!], [track[2]!, track[1]!],
    Array.from({ length: 16_385 }, (_value, time) => ({ ...track[0]!, time })),
    [{ ...track[0]!, get time(): number { throw new Error('accessor'); } }]]) {
    map.playbackTrack = bad;
    expect(map.playbackTrack.length).to.equal(0);
  }
  const point = { ...track[0]! };
  map.playbackTrack = [point];
  point.longitude = 99;
  expect(map.playbackTrack[0]?.longitude).to.equal(2);
  expect(map.playTrack()).to.equal(false);
  expect(map.seekTrack(Infinity)).to.equal(false);
});

it('clamps speed and seeks, stops delivering after disconnect, and reconnects paused at the start', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div><lr-map></lr-map></div>`);
  const map = wrapper.querySelector('lr-map') as LyraMap;
  let detail = { time: -1, index: -1 };
  let count = 0;
  map.addEventListener('lr-map-playback-progress', event => { detail = (event as CustomEvent).detail; count++; });
  expect(map.playbackSpeed).to.equal(1);
  expect(map.playbackFollow).to.equal(false);
  map.playbackSpeed = 10000;
  expect(map.playbackSpeed).to.equal(64);
  map.playbackSpeed = NaN;
  expect(map.playbackSpeed).to.equal(1);
  map.playbackTrack = track;
  map.seekTrack(-100);
  expect(detail).to.deep.equal({ time: 1000, index: 0 });
  map.seekTrack(9999);
  expect(detail).to.deep.equal({ time: 1300, index: 2 });
  map.playTrack();
  map.pauseTrack();
  const paused = count;
  // wait-reason: watch past the 80 ms paint interval to detect any tick after pausing.
  await new Promise(resolve => setTimeout(resolve, 100));
  expect(count).to.equal(paused);
  map.playTrack();
  map.remove();
  const removed = count;
  // wait-reason: allow deferred teardown and one paint interval for a stale tick to arrive.
  await new Promise(resolve => setTimeout(resolve, 125));
  expect(count).to.equal(removed);
  wrapper.append(map);
  expect(detail).to.deep.equal({ time: 1000, index: 0 });
  const reconnected = count;
  // wait-reason: watch past the paint interval to ensure reconnection leaves playback paused.
  await new Promise(resolve => setTimeout(resolve, 100));
  expect(count).to.equal(reconnected);
});

it('replaces a running route with a paused route in a disjoint time range', async () => {
  const map = await fixture<LyraMap>(html`<lr-map></lr-map>`);
  const updates: number[] = [];
  map.addEventListener('lr-map-playback-progress', event => updates.push(event.detail.time));
  map.playbackTrack = [{ time: 0, longitude: 2, latitude: 40 }, { time: 60_000, longitude: 5, latitude: 42 }];
  map.playTrack();
  await waitUntil(() => updates.some(time => time > 0));
  const before = updates.length;
  map.playbackTrack = [{ time: 90_000, longitude: 0, latitude: 0 }, { time: 95_000, longitude: 1, latitude: 1 }];
  // wait-reason: allow the old clock more than one 80 ms paint interval to expose a stale callback.
  await new Promise(resolve => setTimeout(resolve, 125));
  expect(updates.slice(before)).to.deep.equal([90_000]);
  map.seekTrack(92_500);
  expect(updates.at(-1)).to.equal(92_500);
});

it('preserves a paused position on self-assignment and retires a replay replaced during rewind', async () => {
  const map = await fixture<LyraMap>(html`<lr-map></lr-map>`);
  const progress: number[] = [];
  map.addEventListener('lr-map-playback-progress', event => { progress.push(event.detail.time); });
  map.playbackTrack = track;
  map.seekTrack(1250);
  map.playbackTrack = map.playbackTrack;
  expect(progress).to.deep.equal([1000, 1250]);
  map.seekTrack(1300);
  const replacement = [{ ...track[0]!, time: 2000 }, { ...track[1]!, time: 2200 }];
  map.addEventListener('lr-map-playback-progress', () => { map.playbackTrack = replacement; }, { once: true });
  expect(map.playTrack()).to.equal(false);
  expect(map.playbackPlaying).to.equal(false);
  expect(progress.slice(-2)).to.deep.equal([1000, 2000]);
  expect(map.playbackTrack.map(point => point.time)).to.deep.equal([2000, 2200]);
});

it('stops a running route on a missing observation and accepts a subsequent route', async () => {
  const map = await fixture<LyraMap>(html`<lr-map></lr-map>`);
  map.playbackTrack = track;
  expect(map.playTrack()).to.equal(true);
  expect(map.playTrack()).to.equal(true);
  const sparse = track.slice();
  delete sparse[1];
  map.playbackTrack = sparse;
  expect(map.playbackTrack.length).to.equal(0);
  expect(map.playbackPlaying).to.equal(false);
  expect(map.seekTrack(1100)).to.equal(false);
  map.playbackTrack = track;
  expect(map.seekTrack(1100)).to.equal(true);
});

it('runs its clock on the owner window it is given', async () => {
  const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Owner realm"></iframe>`);
  const view = frame.contentWindow!;
  let frames = 0, reads = 0;
  const request = view.requestAnimationFrame.bind(view), now = view.performance.now.bind(view.performance);
  view.requestAnimationFrame = (callback => { frames += 1; return request(callback); }) as typeof view.requestAnimationFrame;
  view.performance.now = () => { reads += 1; return now(); };
  const playback = createTrackPlayback(track, 1, () => undefined, view);
  try {
    playback.start();
    expect(playback.play()).to.equal(true);
    await waitUntil(() => frames > 0 && reads > 0, 'the owner realm schedules frames and paints');
  } finally { playback.dispose(); }
});

it('refuses to play in a document without a window and schedules nothing in the module realm', () => {
  const request = window.requestAnimationFrame;
  let frames = 0;
  window.requestAnimationFrame = callback => { frames += 1; return request.call(window, callback); };
  const positions: number[] = [];
  const playback = createTrackPlayback(track, 1, detail => { positions.push(detail.time); }, null);
  try {
    playback.start();
    expect(playback.play()).to.equal(false);
    expect(playback.playing).to.equal(false);
    playback.seek(track.at(-1)!.time);
    expect(positions.at(-1)).to.equal(track.at(-1)!.time);
    expect(frames).to.equal(0);
  } finally { playback.dispose(); window.requestAnimationFrame = request; }
});

/** A window whose clock and frames the test drives; cancellation is deliberately ineffective. */
function manualView() {
  const frames: FrameRequestCallback[] = [];
  let now = 0;
  const view = {
    performance: { now: () => now },
    requestAnimationFrame: (callback: FrameRequestCallback) => frames.push(callback),
    cancelAnimationFrame: () => { throw new Error('retired view'); },
  } as unknown as Window;
  return { view, frames, advance: (ms: number) => { now += ms; }, frame: () => frames.shift()?.(now) };
}

it('replays from the start when playback is restarted from its own final progress', () => {
  const clock = manualView();
  const seen: number[] = [];
  const playback = createTrackPlayback(track, 1, (detail, _moved, _tick, ended) => {
    seen.push(detail.time);
    if (ended) expect(playback.play()).to.equal(true);
  }, clock.view);
  playback.start();
  playback.play();
  clock.advance(1000);
  clock.frame();
  clock.frame();
  expect(playback.playing).to.equal(true);
  expect(seen.slice(-2)).to.deep.equal([1000, 1000]);
  playback.dispose();
});

it('ignores redundant commands, stale frames and commands after disposal', () => {
  const clock = manualView();
  const seen: number[] = [];
  const playback = createTrackPlayback(track, 1, detail => { seen.push(detail.time); }, clock.view);
  playback.seek(1100);
  expect(seen, 'nothing is reported before start').to.deep.equal([]);
  playback.start();
  playback.start();
  playback.pause();
  playback.setRate(1);
  playback.setRate(0);
  playback.setRate(Number.POSITIVE_INFINITY);
  expect(seen).to.deep.equal([1100]);
  playback.play();
  clock.frame();
  expect(seen.length, 'a frame without movement reports nothing').to.equal(2);
  playback.pause();
  clock.frame();
  expect(clock.frames.length, 'a cancelled frame does not reschedule').to.equal(0);
  playback.play();
  playback.dispose();
  const count = seen.length;
  clock.frame();
  playback.start();
  playback.seek(1200);
  playback.pause();
  playback.setRate(2);
  expect(playback.play()).to.equal(false);
  expect(seen.length).to.equal(count);
});

it('lets an immediate command supersede one deferred from a progress report', () => {
  const clock = manualView();
  let again = false;
  const playback = createTrackPlayback(track, 1, () => { if (again) { again = false; playback.seek(1200); } }, clock.view);
  playback.start();
  again = true;
  playback.seek(1100);
  playback.seek(1300);
  clock.frame();
  expect(playback.playing).to.equal(false);
  expect(clock.frames.length).to.equal(0);
  playback.dispose();
});

it('draws the trail up to a position between observations', () => {
  const overlay = trackOverlay(track, 1, [4, 41.5]);
  const [trail, head] = overlay.sources[0]!.source.data.features.map(feature => feature.geometry.coordinates);
  expect(trail).to.deep.equal([[2, 40], [3, 41], [4, 41.5]]);
  expect(head).to.deep.equal([4, 41.5]);
});
