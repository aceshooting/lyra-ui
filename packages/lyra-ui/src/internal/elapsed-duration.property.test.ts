import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../test/property-options.js';
import { formatDuration } from './elapsed-duration.js';

it('retains the signed whole-second magnitude across unit boundaries', async () => {
  await fc.assert(fc.property(fc.integer({ min: -1_000_000, max: 1_000_000 }), (seconds) => {
    const text = formatDuration(seconds, 'en', { style: 'long' }) ?? '';
    const scale = { day: 86400, hour: 3600, minute: 60, second: 1 };
    const pieces = [...text.matchAll(/(\d+) (day|hour|minute|second)/g)];
    const total = pieces.reduce((sum, match) => sum + Number(match[1]) * scale[match[2] as keyof typeof scale], 0);
    expect(total).to.equal(Math.abs(seconds));
    expect(text.startsWith('-')).to.equal(seconds < 0);
  }), propertyRuns());
});


it('truncates to whole minutes and rolls days into hours when requested', async () => {
  await fc.assert(fc.property(fc.integer({ min: -1_000_000, max: 1_000_000 }), (seconds) => {
    const text = formatDuration(seconds, 'en', { style: 'long', largestUnit: 'hour', smallestUnit: 'minute' }) ?? '';
    const pieces = [...text.matchAll(/(\d+) (hour|minute)/g)];
    const total = pieces.reduce((sum, match) => sum + Number(match[1]) * (match[2] === 'hour' ? 60 : 1), 0);
    expect(total).to.equal(Math.floor(Math.abs(seconds) / 60));
    expect(text.startsWith('-')).to.equal(seconds <= -60);
  }), propertyRuns());
});
