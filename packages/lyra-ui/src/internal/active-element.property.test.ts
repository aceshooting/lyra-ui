import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../test/property-options.js';
import { safeDeepActiveElement } from './active-element.js';

it('never accepts plain provider data as a genuine focused element', async () => {
  const lookalike = fc.record({ nodeType: fc.constant(1), ownerDocument: fc.constant(null), tagName: fc.string() });
  await fc.assert(fc.property(fc.oneof(fc.jsonValue(), lookalike), value => {
    expect(safeDeepActiveElement({ activeElement: value } as unknown as Document) === null).to.equal(true);
  }), propertyRuns());
});
