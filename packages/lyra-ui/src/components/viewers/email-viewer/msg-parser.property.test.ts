import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { buildCfbf } from '../../../../test/cfbf-fixture.js';
import { propertyRuns } from '../../../../test/property-options.js';
import { parseMsgBuffer } from './msg-parser.js';

const recipients = (text: string) => parseMsgBuffer(buildCfbf([
  { name: '__substg1.0_0E04001E', type: 2, data: new TextEncoder().encode(text) },
])).to;
const quoted = (text: string): string => `"${text.replace(/["\\]/g, '\\$&')}"`;
const text = (characters: string) => fc.string({ unit: fc.constantFrom(...characters), minLength: 1, maxLength: 12 });

describe('.msg display recipients', () => {
  it('gives back quoted names and quoted local parts with any separator, quote or backslash', async () => {
    const name = text('ab ,;"\\\'<>@').filter((value) => value.trim() === value);
    const address = fc.oneof(fc.constant('b@x.test'), text('ab ,;@').map((local) => `${quoted(local)}@x.test`));
    const entry = fc.record({ name, address });
    await fc.assert(fc.property(fc.array(entry, { minLength: 1, maxLength: 5 }), fc.constantFrom('; ', ', ', ';', ','), (entries, separator) => {
      const written = entries.map((item) => `${quoted(item.name)} <${item.address}>`).join(separator);
      expect(recipients(written), written).to.deep.equal(entries);
    }), propertyRuns());
  });

  it('never fails, and loses no letter, on damaged lists', async () => {
    await fc.assert(fc.property(text('ab ,;"\\<>@'), (written) => {
      const read = (recipients(written) ?? []).map((item) => `${item.name ?? ''}${item.address ?? ''}`).join('');
      expect(read.replace(/[^ab]/g, '')).to.equal(written.replace(/[^ab]/g, ''));
    }), propertyRuns());
  });
});
