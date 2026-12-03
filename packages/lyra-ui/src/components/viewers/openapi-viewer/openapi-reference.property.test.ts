import { expect } from '@open-wc/testing';
import fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import { resolveReference } from './openapi-reference.js';

describe('OpenAPI local references', () => {
  it('resolves escaped property names through own properties', () => {
    fc.assert(fc.property(fc.string(), name => {
      const target = { type: 'string' };
      const token = encodeURIComponent(name.replace(/~/g, '~0').replace(/\//g, '~1'));
      expect(resolveReference({ [name]: target }, { $ref: '#/' + token })).to.equal(target);
    }), propertyRuns());
  });
});
