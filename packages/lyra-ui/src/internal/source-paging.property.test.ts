import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../test/property-options.js';
import { normalizeSourcePageNumber, normalizeSourcePageSize, rejectZeroBasedPage, sourcePageNumberOfRecord, sourcePageStart, SourceQueryInputs } from './source-paging.js';

const anyNumber = fc.oneof(fc.double(), fc.integer(), fc.constantFrom(Number.MAX_SAFE_INTEGER, -0, Infinity, -Infinity, NaN));

it('normalizes a page size to a whole number from 1 to 500', async () => {
  await fc.assert(fc.property(anyNumber, value => {
    const size = normalizeSourcePageSize(value);
    expect(Number.isInteger(size) && size >= 1 && size <= 500).to.equal(true);
    if (!Number.isFinite(value)) expect(size).to.equal(100);
  }), propertyRuns());
});

it('counts pages from 1 and keeps every record offset of a normalized page a safe integer', async () => {
  await fc.assert(fc.property(anyNumber, anyNumber, (page, pageSize) => {
    const normalized = normalizeSourcePageNumber(page, pageSize);
    expect(Number.isInteger(normalized) && normalized >= 1).to.equal(true);
    expect(Number.isSafeInteger(normalized * normalizeSourcePageSize(pageSize))).to.equal(true);
  }), propertyRuns());
});

it('locates a record on the page that contains it', async () => {
  await fc.assert(fc.property(fc.nat(), anyNumber, (index, pageSize) => {
    const size = normalizeSourcePageSize(pageSize);
    const start = sourcePageStart(sourcePageNumberOfRecord(index, pageSize), size);
    expect(start <= index && index < start + size).to.equal(true);
  }), propertyRuns());
});

it('throws when a payload is read under the zero-based name, and copies without it', () => {
  const payload = Object.freeze(rejectZeroBasedPage({ pageNumber: 1, pageSize: 10 }));
  expect(() => (payload as unknown as { page: number }).page).to.throw(TypeError, 'pageNumber');
  expect({ ...payload }).to.deep.equal({ pageNumber: 1, pageSize: 10 });
  expect(JSON.stringify(payload)).to.equal('{"pageNumber":1,"pageSize":10}');
});

it('reports a query change only after a previous request with different inputs', async () => {
  await fc.assert(fc.property(fc.array(fc.array(fc.constantFrom<unknown>('a', 'b', 1, null)), { minLength: 1, maxLength: 6 }), sequence => {
    const tracker = new SourceQueryInputs();
    sequence.forEach((inputs, index) => {
      const previous = sequence[index - 1];
      const expected = previous !== undefined && (previous.length !== inputs.length || inputs.some((value, at) => value !== previous[at]));
      expect(tracker.changed(inputs)).to.equal(expected);
    });
    tracker.clear();
    expect(tracker.changed(['other'])).to.equal(false);
  }), propertyRuns());
});
