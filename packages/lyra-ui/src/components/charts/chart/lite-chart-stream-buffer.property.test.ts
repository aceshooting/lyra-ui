import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import { scanSeriesExtrema } from './chart-table-sampling.js';
import { decimateLinearPath2D } from './lite-chart-canvas-fast.js';
import { LiteChartStreamBuffer } from './lite-chart-stream-buffer.js';

const values = fc.array(fc.option(fc.integer({ min: -20, max: 20 }), { freq: 6 }), { minLength: 1, maxLength: 60 });

describe('streamed point scans', () => {
  it('finds the same extrema in the ring as in its materialized copy', async () => {
    await fc.assert(fc.property(values, fc.integer({ min: 1, max: 40 }), fc.nat(60), fc.nat(60), fc.integer({ min: -9, max: 9 }), (data, capacity, a, b, shift) => {
      const buffer = new LiteChartStreamBuffer(capacity, [], [{ label: 'S', data: [] }]);
      const start = Math.min(a, b) % capacity;
      const end = Math.max(start, Math.min(capacity, Math.max(a, b)));
      for (const value of data) {
        buffer.push('', [value]);
        // Asked after every point, so most answers build on the previous one.
        if (end <= buffer.count) expect(buffer.extremaAt(0, start, end, shift))
          .to.deep.equal(scanSeriesExtrema(buffer.materializeDatasets()[0]!.data, start, end, shift));
      }
    }), propertyRuns());
  });

  it('reads only the new points of a bucket after an append', () => {
    const capacity = 5_120;
    const buffer = new LiteChartStreamBuffer(capacity, [], [{ label: 'S', data: Array.from({ length: capacity }, (_, i) => Math.sin(i)) }]);
    const scan = () => { for (let start = 0; start < capacity; start += 256) buffer.extremaAt(0, start, start + 256); };
    scan();
    const original = Number.isFinite;
    let reads = 0;
    Number.isFinite = (value) => { reads += 1; return original(value); };
    try {
      for (let i = 0; i < 20; i += 1) {
        buffer.push('', [Math.sin(capacity + i)]);
        scan();
      }
    } finally { Number.isFinite = original; }
    expect(reads).to.be.lessThan(20 * capacity / 10);
  });

  it('decimates a typed column to the same path as a plain array', async () => {
    const original = window.Path2D;
    const record = (data: ArrayLike<number | null>, reversed: boolean): string => {
      const commands: string[] = [];
      window.Path2D = class {
        moveTo(x: number, y: number): void { commands.push(`M${x},${y}`); }
        lineTo(x: number, y: number): void { commands.push(`L${x},${y}`); }
        closePath(): void { commands.push('Z'); }
      } as unknown as typeof Path2D;
      try {
        decimateLinearPath2D({
          values: data as never, startIndex: 0, endIndex: data.length - 1, plotX: 3, plotY: 2, plotW: 7, plotH: 50,
          dpr: 1, reversed, bandCentered: false, valueToY: value => value, fillBaselineY: 50,
        });
      } finally { window.Path2D = original; }
      return commands.join('');
    };
    await fc.assert(fc.property(values, fc.boolean(), (data, reversed) => {
      expect(record(Float64Array.from(data, value => value ?? Number.NaN), reversed)).to.equal(record(data, reversed));
    }), propertyRuns());
  });
});
