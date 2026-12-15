import { expect } from '@open-wc/testing';
import {
  localeDateOrder,
  normalizeLocaleDigits,
  resolveRelativeTimeState,
  stripBidiFormattingMarks,
} from './locale-date.js';

it('derives date field order from the requested locale and calendar', () => {
  expect(localeDateOrder('en-GB')).to.deep.equal(['day', 'month', 'year']);
  expect(localeDateOrder('en-US', 'gregory')).to.deep.equal(['month', 'day', 'year']);
});

it('normalizes Unicode decimal digits and strips bidi formatting marks', () => {
  expect(normalizeLocaleDigits('२०२६\u200f-०७-१५', 'en-US')).to.equal('2026-07-15');
  expect(stripBidiFormattingMarks('\u200e٢٧\u200f')).to.equal('٢٧');
});

it('guards non-finite seconds while preserving signed zero in resolveRelativeTimeState', () => {
  for (const bad of [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]) {
    expect(resolveRelativeTimeState(bad, 'auto')).to.deep.equal({
      seconds: 0,
      requestedUnit: 'auto',
      selected: 'second',
      value: 0,
    });
    expect(resolveRelativeTimeState(bad, 'minute')).to.deep.equal({
      seconds: 0,
      requestedUnit: 'minute',
      selected: 'minute',
      value: 0,
    });
  }
  const negZero = resolveRelativeTimeState(-0, 'auto');
  expect(Object.is(negZero.seconds, -0)).to.equal(true);
  expect(Object.is(negZero.value, -0)).to.equal(true);
  const subSecondPast = resolveRelativeTimeState(-0.4, 'auto');
  expect(Object.is(subSecondPast.value, -0)).to.equal(true);
  const posZero = resolveRelativeTimeState(0, 'auto');
  expect(Object.is(posZero.seconds, 0)).to.equal(true);
  expect(Object.is(posZero.value, 0)).to.equal(true);
});
