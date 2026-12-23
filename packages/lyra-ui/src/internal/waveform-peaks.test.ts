import { expect } from '@open-wc/testing';
import { admitWaveformPeaks, MAX_WAVEFORM_PEAKS, paintWaveformBars, reduceWaveformPeaks } from './waveform-peaks.js';

describe('admitWaveformPeaks', () => {
  it('keeps every position, clamping finite values and zeroing invalid entries', () => {
    const admitted = admitWaveformPeaks([0.5, -1, 2, Number.NaN, 'x', 0.25, Number.POSITIVE_INFINITY]);
    expect(admitted.invalid).to.equal(false);
    expect([...admitted.peaks]).to.deep.equal([0.5, 0, 1, 0, 0, 0.25, 0]);
    expect(Object.isFrozen(admitted.peaks)).to.equal(true);
  });

  it('treats a non-array as no peaks and an oversized array as invalid without reading it', () => {
    expect(admitWaveformPeaks(null)).to.deep.equal({ peaks: [], invalid: false });
    expect(admitWaveformPeaks({ length: 3 }).peaks.length).to.equal(0);
    const reads: number[] = [];
    const huge = new Proxy(new Array<number>(MAX_WAVEFORM_PEAKS + 1).fill(0), {
      get(target, key, receiver) {
        if (typeof key === 'string' && /^\d+$/.test(key)) reads.push(Number(key));
        return Reflect.get(target, key, receiver);
      },
    });
    const admitted = admitWaveformPeaks(huge);
    expect(admitted.invalid).to.equal(true);
    expect(admitted.peaks.length).to.equal(0);
    expect(reads.length).to.equal(0);
  });

  it('survives a hostile entry getter and a revoked proxy', () => {
    const hostile = [0.1, 0.2];
    Object.defineProperty(hostile, 1, { get() { throw new Error('boom'); } });
    expect([...admitWaveformPeaks(hostile).peaks]).to.deep.equal([0.1, 0]);
    const { proxy, revoke } = Proxy.revocable([0.3], {});
    revoke();
    expect(admitWaveformPeaks(proxy)).to.deep.equal({ peaks: [], invalid: true });
  });
});

describe('reduceWaveformPeaks', () => {
  it('returns the input when it already fits, and keeps the loudest sample of each group', () => {
    const peaks = [0.1, 0.2];
    expect(reduceWaveformPeaks(peaks, 4) === peaks).to.equal(true);
    expect([...reduceWaveformPeaks([0.1, 0.9, 0.2, 0.3, 0.4], 3)]).to.deep.equal([0.9, 0.3, 0.4]);
  });
});

describe('paintWaveformBars', () => {
  it('paints one centred bar per peak with at least one pixel of height', () => {
    const calls: number[][] = [];
    const ctx = { fillRect: (...args: number[]) => { calls.push(args); } } as unknown as CanvasRenderingContext2D;
    paintWaveformBars(ctx, [0, 1], 10, 20, 1);
    expect(calls).to.deep.equal([[0, 9.5, 4, 1], [5, 0, 4, 20]]);
  });
});

it('paints nothing without peaks', () => {
  const context = document.createElement('canvas').getContext('2d')!;
  context.fillStyle = '#f00';
  paintWaveformBars(context, [], 10, 10, 1);
  expect([...context.getImageData(0, 0, 10, 10).data].some((channel) => channel !== 0)).to.equal(false);
});
