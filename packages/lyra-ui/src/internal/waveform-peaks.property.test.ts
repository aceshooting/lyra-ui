import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../test/property-options.js';
import { reduceWaveformPeaks } from './waveform-peaks.js';

it('a reduction never exceeds its bar budget, never invents energy, and keeps the overall peak', async () => {
  const peaks = fc.array(fc.double({ min: 0, max: 1, noNaN: true }), { minLength: 1, maxLength: 400 });
  await fc.assert(fc.property(peaks, fc.integer({ min: 1, max: 64 }), (input, bars) => {
    const reduced = reduceWaveformPeaks(input, bars);
    expect(reduced.length).to.be.at.most(Math.max(bars, 1));
    const max = Math.max(...input);
    expect(Math.max(...reduced)).to.be.at.most(max);
    // The final sample keeps its own column, and with two or more columns no maximum is lost.
    expect(reduced.at(-1)).to.equal(input.at(-1));
    if (input.length <= bars) expect(reduced).to.equal(input);
    else if (bars >= 2) expect(Math.max(...reduced)).to.equal(max);
  }), propertyRuns());
});
