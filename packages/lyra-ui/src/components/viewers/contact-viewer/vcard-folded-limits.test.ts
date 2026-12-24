import { expect } from '@open-wc/testing';
import { LyraResourceLimitError } from '../../../internal/resource-loader.js';
import { parseVCards } from './vcard.js';

describe('parseVCards folded continuation limits', () => {
  it('rejects a card whose folded continuation lines exceed the block scanning ceiling', () => {
    const lines = ['BEGIN:VCARD', 'VERSION:4.0', 'NOTE:start', ...Array.from({ length: 20_001 }, () => ' x'), 'END:VCARD'];
    expect(() => parseVCards(lines.join('\r\n'))).to.throw(LyraResourceLimitError);
  });

  it('still joins a long run of folded continuation lines below that ceiling', () => {
    const lines = ['BEGIN:VCARD', 'VERSION:4.0', 'FN:Ada', 'NOTE:a', ...Array.from({ length: 500 }, () => ' b'), 'END:VCARD'];
    const [contact] = parseVCards(lines.join('\r\n'));
    expect(contact?.fn).to.equal('Ada');
  });

  it('stops looking for a parameter list once its folded header is too long', () => {
    const card = (...property: string[]) => ['BEGIN:VCARD', 'VERSION:4.0', 'FN:Ada', ...property, 'END:VCARD'].join('\r\n');
    const filler = Array.from({ length: 90 }, () => ` ${'x'.repeat(50)}`);
    const [contact] = parseVCards(card('X-LONG;X=', ...filler, ' ;ENCODING=QUOTED-PRINTABLE:a=', 'TEL:1'));
    expect(contact?.tel.map((entry) => entry.value)).to.deep.equal(['1']);
    expect(() => parseVCards(card('TEL;TYPE=""x\\":1'))).to.throw('unterminated quoted parameter');
  });
});
