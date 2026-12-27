import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import { parseVCards } from './vcard.js';

const names = (...lines: string[]): string[] =>
  parseVCards(['BEGIN:VCARD', 'VERSION:2.1', ...lines, 'END:VCARD'].join('\r\n')).map(({ fn }) => fn);

/** One parameter and the encoding it sets, if any. */
const parameter = fc.constantFrom<readonly [string, string | null]>(
  ['QUOTED-PRINTABLE', 'qp'], ['quoted-printable', 'qp'], ['ENCODING=QUOTED-PRINTABLE', 'qp'], ['encoding="Quoted-Printable"', 'qp'],
  ['8BIT', 'plain'], ['ENCODING=7BIT', 'plain'], ['ENCODING=8bit', 'plain'],
  ['ENCODING=', 'broken'], ['ENCODING=""', 'broken'], ['encoding = ,', 'broken'], ['ENCODING="QUOTED-PRINTABLE"x', 'broken'], ['"HOME"x', null],
  ['HOME', null], ['TYPE=work,voice', null], ['X-A="a;QUOTED-PRINTABLE"', null], ['X-B="ENCODING=QUOTED-PRINTABLE:b"', null], ['X-C=QUOTED-PRINTABLE', null],
);

describe('vCard quoted-printable', () => {
  it('joins the next line only when the last encoding is quoted-printable', async () => {
    await fc.assert(fc.property(fc.array(parameter, { maxLength: 6 }), (parameters) => {
      const encoding = parameters.map(([, set]) => set).filter((set) => set !== null).at(-1);
      const line = ['NOTE', ...parameters.map(([text]) => text)].join(';');
      expect(names('FN:Bob', `${line}:hello=`, 'FN:Alice')).to.deep.equal([encoding === 'qp' ? 'Bob' : 'Alice']);
    }), propertyRuns());
  });

  it('gives back any encoded text, wherever its lines are broken', async () => {
    await fc.assert(fc.property(fc.string({ unit: 'binary', minLength: 1, maxLength: 12 }), fc.integer({ min: 1, max: 5 }), (text, width) => {
      const octets = [...new TextEncoder().encode(text)].map((byte) => `=${byte.toString(16).padStart(2, '0').toUpperCase()}`);
      const lines: string[] = [];
      for (let at = 0; at < octets.length; at += width) lines.push(octets.slice(at, at + width).join(''));
      // Backslash sequences are the vCard escapes, which apply after the decoding.
      fc.pre(!text.includes('\\') && !text.startsWith('\uFEFF'));
      expect(names(`FN;QUOTED-PRINTABLE:${lines.join('=\r\n')}`)).to.deep.equal([text]);
    }), propertyRuns());
  });
});
