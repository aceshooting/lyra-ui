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
});
