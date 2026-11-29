import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import { admitPlaybackTrack, trackPosition } from './map-track-playback.js';

it('preserves valid observations and interpolates the shortest longitude arc', () => {
  fc.assert(fc.property(fc.integer({ min: -180, max: 180 }), fc.integer({ min: -180, max: 180 }),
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
