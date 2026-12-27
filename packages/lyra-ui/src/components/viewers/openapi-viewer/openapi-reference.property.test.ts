import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import { firstEntries, resolveReference } from './openapi-reference.js';

describe('OpenAPI local references', () => {
  it('preserves entry order without reading past a display limit', async () => {
    await fc.assert(fc.property(fc.array(fc.string(), { maxLength: 40 }), fc.constantFrom(4, 12, 32), (values, limit) => {
      const record = Object.fromEntries(values.map((value, i) => [i % 2 ? 'field' + i : String(i), value]));
      const expected = Object.entries(record).slice(0, limit);
      if (values.length >= limit) {
        Object.defineProperty(record, 'tail', { enumerable: true, get: () => { throw new Error('Unnecessary read'); } });
      }
      expect(firstEntries(record, limit)).to.deep.equal(expected);
    }), propertyRuns());
  });

  it('resolves escaped property names through own properties', async () => {
    await fc.assert(fc.property(fc.string(), name => {
      const target = { type: 'string' };
      const token = encodeURIComponent(name.replace(/~/g, '~0').replace(/\//g, '~1'));
      expect(resolveReference({ [name]: target }, { $ref: '#/' + token })).to.equal(target);
    }), propertyRuns());
  });
});
