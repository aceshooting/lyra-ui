import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import { admitMapOverlays } from './map-overlay-admission.js';
import { admitPlaybackTrack, projectTrackPlaybackPaint, trackOverlay, trackPosition } from './map-track-playback.js';

it('preserves every vertex of a long playback track and bounds admission', () => {
  const points = Array.from({ length: 11_001 }, (_, time) => ({
    time, longitude: time % 2 ? -179 : 179, latitude: time / 1000,
  }));
  const track = admitPlaybackTrack(points);
  expect(track).to.deep.equal(points);
  const overlay = trackOverlay(track, points.length - 1, [179, 11]);
  expect(admitMapOverlays(overlay).ok).to.equal(true);
  const coordinates = overlay.sources[0]!.source.data.features[0]!.geometry.coordinates;
  expect(coordinates).to.have.length(points.length);
  expect(coordinates[0]).to.deep.equal([179, 0]);
  expect(coordinates[1]).to.deep.equal([181, 0.001]);
  expect(coordinates.at(-1)).to.deep.equal([179, 11]);
  expect(Object.isFrozen(coordinates[1])).to.equal(true);
  const rewind = trackOverlay(track, 1, [-179, 0.001]).sources[0]!.source.data.features[0]!.geometry.coordinates;
  expect(rewind).to.deep.equal([[179, 0], [181, 0.001]]);
  expect(coordinates).to.have.length(points.length);
  const beyondLimit = Array.from({ length: 16_385 }, (_, time) => ({ time, longitude: 0, latitude: 0 }));
  expect(admitPlaybackTrack(beyondLimit.slice(0, -1))).to.have.length(16_384);
  expect(admitPlaybackTrack(beyondLimit)).to.deep.equal([]);
});

it('keeps the completed trail on the same semicircle as the moving head for a 180° leg', () => {
  const track = admitPlaybackTrack([
    { time: 0, longitude: 30, latitude: 0 },
    { time: 2, longitude: -150, latitude: 0 },
  ]);
  const midpoint = trackPosition(track, { time: 1, index: 0 }, false);
  const trail = trackOverlay(track, 1, [-150, 0]).sources[0]!.source.data.features[0]!.geometry.coordinates;
  expect(midpoint).to.deep.equal([-60, 0]);
  expect(trail).to.deep.equal([[30, 0], [-150, 0]]);
});

it('bounds paint and reads only own data fields', () => {
  const paint = projectTrackPlaybackPaint({
    trailColor: 'red', trailWidth: 1000, trailOpacity: -1, headColor: 'url(bad)',
    get headRadius(): number { throw new Error('accessor'); },
    headStrokeColor: 'blue', headStrokeWidth: 4,
  });
  expect(paint).to.deep.equal({
    trailColor: 'red', trailWidth: 200, trailOpacity: 0,
    headColor: 'var(--lr-color-brand)', headRadius: 6, headStrokeColor: 'blue', headStrokeWidth: 4,
  });
  const track = admitPlaybackTrack([{ time: 0, longitude: 0, latitude: 0 }]);
  const { layers } = trackOverlay(track, 0, [0, 0], paint);
  expect(layers[0]!.layer.paint).to.deep.equal({ 'line-color': 'red', 'line-width': 200, 'line-opacity': 0 });
  expect(layers[1]!.layer.paint).to.deep.equal({
    'circle-color': 'var(--lr-color-brand)', 'circle-radius': 6, 'circle-stroke-color': 'blue', 'circle-stroke-width': 4,
  });
});

it('preserves valid observations and interpolates the shortest longitude arc', async () => {
  await fc.assert(fc.property(fc.integer({ min: -180, max: 180 }), fc.integer({ min: -180, max: 180 }),
    fc.integer({ min: -90, max: 90 }), fc.integer({ min: -90, max: 90 }), fc.integer({ min: 1, max: 999 }),
    (a, b, y, z, time) => {
      const points = [{ time: 0, latitude: y, longitude: a }, { time: 1000, latitude: z, longitude: b }];
      const admitted = admitPlaybackTrack(points);
      expect(admitted).to.deep.equal(points);
      const [longitude, latitude] = trackPosition(admitted, { time, index: 0 }, false);
      const distance = Math.abs(((longitude - a + 540) % 360) - 180);
      expect(distance).to.be.closeTo(Math.min(Math.abs(b - a), 360 - Math.abs(b - a)) * time / 1000, 1e-9);
      expect(latitude).to.be.closeTo(y + (z - y) * time / 1000, 1e-9);
      expect(trackPosition(admitted, { time, index: 0 }, true)).to.deep.equal([a, y]);
    }), propertyRuns());
});
