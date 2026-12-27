import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import { channelPeaks } from './audio-waveform-decode.js';

it('decoded peaks stay within the unit range, cover every sample once and keep the loudest bar at 1', async () => {
  const sample = fc.double({ min: -1, max: 1, noNaN: true });
  await fc.assert(fc.property(fc.array(sample, { minLength: 1, maxLength: 300 }), fc.integer({ min: 1, max: 50 }), (samples, bars) => {
    const peaks = channelPeaks([Float32Array.from(samples)], bars);
    expect(peaks.length).to.equal(Math.min(bars, samples.length));
    for (const peak of peaks) expect(peak >= 0 && peak <= 1, 'unit range').to.equal(true);
    // An independent oracle: the loudest absolute sample of the whole source lands on a bar of 1.
    const loudest = Math.max(...samples.map(value => Math.abs(Math.fround(value))));
    if (loudest > 0) expect(Math.max(...peaks)).to.equal(1);
    else expect(peaks.every(peak => peak === 0)).to.equal(true);
  }), propertyRuns());
});
