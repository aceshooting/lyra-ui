import { expect } from '@open-wc/testing';
import { normalizeLyraTimestamp } from './timestamp.js';

describe('normalizeLyraTimestamp', () => {
  it('returns a detached date, and nothing for values that are not a time', () => {
    const source = new Date(5);
    const normalized = normalizeLyraTimestamp(source);
    expect(normalized?.getTime()).to.equal(5);
    expect(normalized === source).to.equal(false);
    expect(normalizeLyraTimestamp('1970-01-01T00:00:00Z')?.getTime()).to.equal(0);
    for (const invalid of [undefined, 1e20, 'soon', new Date(Number.NaN), Symbol('time') as unknown as string]) {
      expect(normalizeLyraTimestamp(invalid), String(invalid)).to.equal(undefined);
    }
  });
});
