import { expect } from '@open-wc/testing';
import { formatUngroupedNumber, parseLocaleNumber } from './number-input-locale.js';

it('keeps formatting correct after more locales than it remembers were used', () => {
  expect(formatUngroupedNumber('-1234.5', 'de')).to.equal('-1234,5');
  for (let index = 0; index < 70; index += 1) {
    expect(formatUngroupedNumber('1.5', `en-x-l${index}`)).to.equal('1.5');
  }
  expect(formatUngroupedNumber('-1234.5', 'de')).to.equal('-1234,5');
  expect(parseLocaleNumber('1.234,5', 'de')).to.equal('1234.5');
});

it('writes a whole-number zero for a fraction that has none', () => {
  expect(formatUngroupedNumber('-.5', 'de')).to.equal('-0,5');
  expect(formatUngroupedNumber('.25', 'en')).to.equal('0.25');
});
