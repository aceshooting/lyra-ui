import { expect } from '@open-wc/testing';
import { toAsciiDigits, unicodeDigitValue } from './unicode-digits.js';

describe('unicode digits', () => {
  it('reads the digits of every script and leaves other text alone', () => {
    expect(toAsciiDigits('+١٢٣ (٠٩٨) ۴۵۶ ०९ ７')).to.equal('+123 (098) 456 09 7');
    expect(toAsciiDigits('\u{1D7CE}\u{1D7D9}')).to.equal('01');
    expect(toAsciiDigits('abc ½ Ⅷ ٪')).to.equal('abc ½ Ⅷ ٪');
    expect(unicodeDigitValue('٩')).to.equal(9);
    expect(unicodeDigitValue('9')).to.equal(9);
    expect(unicodeDigitValue('x')).to.equal(undefined);
    expect(unicodeDigitValue('')).to.equal(undefined);
  });
});
