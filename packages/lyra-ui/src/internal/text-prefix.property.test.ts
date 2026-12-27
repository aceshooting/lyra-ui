import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../test/property-options.js';
import { extendsText, ownText } from './text-prefix.js';

it('copies any text unchanged and recognises exactly the texts that extend it', async () => {
  await fc.assert(fc.property(fc.string({ unit: 'binary' }), fc.string(), (text, more) => {
    expect(ownText(text) === text).to.equal(true);
    expect(extendsText(text + more, text)).to.equal(true);
    expect(extendsText(text, more)).to.equal(text.startsWith(more));
  }), propertyRuns());
});
