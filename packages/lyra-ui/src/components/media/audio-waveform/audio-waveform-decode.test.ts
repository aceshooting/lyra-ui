import { expect } from '@open-wc/testing';
import { channelPeaks } from './audio-waveform-decode.js';

describe('channelPeaks', () => {
  it('takes the loudest absolute sample of each interval across channels, normalized to the loudest bar', () => {
    const left = Float32Array.from([0.1, -0.2, 0, 0.05, 0, 0]);
    const right = Float32Array.from([0, 0, -0.4, 0, 0, 0.1]);
    expect(channelPeaks([left, right], 3)).to.deep.equal([0.5, 1, 0.25]);
  });

  it('uses one bar per sample for a short source and keeps silence flat', () => {
    expect(channelPeaks([Float32Array.from([0.5, -1])], 8)).to.deep.equal([0.5, 1]);
    expect(channelPeaks([new Float32Array(4)], 2)).to.deep.equal([0, 0]);
    expect(channelPeaks([], 4)).to.deep.equal([]);
  });

  it('ignores non-finite samples instead of letting them poison the scale', () => {
    expect(channelPeaks([Float32Array.from([Number.NaN, 0.5, Number.POSITIVE_INFINITY, 0.25])], 4)).to.deep.equal([0, 1, 0, 0.5]);
  });
});
