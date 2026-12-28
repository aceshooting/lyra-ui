import { expect } from '@open-wc/testing';
import { formatMediaTime, formatMediaTimePrecise, formatPlaybackRate, mediaTimeFractionDigits, withCurrentRate } from './media-time.js';

it('formats whole media seconds, rounded down', () => {
  for (const [seconds, expected] of [
    [0, '0:00'],
    [9, '0:09'],
    [60, '1:00'],
    [3599, '59:59'],
    [3600, '1:00:00'],
    [3661.9, '1:01:01'],
    [-7, '0:00'],
    [Number.NaN, '0:00'],
    [Number.POSITIVE_INFINITY, '0:00'],
  ] as const) {
    expect(formatMediaTime(seconds, 'en-US')).to.equal(expected);
  }
  expect(formatMediaTime(59.6, 'en-US')).to.equal('0:59');
  expect(formatMediaTime(3599.6, 'en-US')).to.equal('59:59');
});

it('keeps locale digits and minute padding for hour-bearing media time', () => {
  const regular = new Intl.NumberFormat('ar-EG', { maximumFractionDigits: 0, useGrouping: false });
  const padded = new Intl.NumberFormat('ar-EG', {
    maximumFractionDigits: 0,
    minimumIntegerDigits: 2,
    useGrouping: false,
  });
  expect(formatMediaTime(65, 'ar-EG')).to.equal(`${regular.format(1)}:${padded.format(5)}`);
  expect(formatMediaTime(3665, 'ar-EG')).to.equal(
    `${regular.format(1)}:${padded.format(1)}:${padded.format(5)}`,
  );
});

it('inserts an off-list playback rate in order and keeps the list identity otherwise', () => {
  const rates = [0.5, 1, 2] as const;
  expect(withCurrentRate(rates, 1.25)).to.deep.equal([0.5, 1, 1.25, 2]);
  expect(withCurrentRate(rates, 3)).to.deep.equal([0.5, 1, 2, 3]);
  expect(withCurrentRate([2, 1], 1.5), 'an order of the caller is kept').to.deep.equal([1.5, 2, 1]);
  expect(withCurrentRate(rates, 1) === rates).to.equal(true);
  for (const bad of [Number.NaN, 0, -1, Number.POSITIVE_INFINITY]) {
    expect(withCurrentRate(rates, bad) === rates).to.equal(true);
  }
  expect(rates).to.deep.equal([0.5, 1, 2]);
});

it('formats playback rates with two fraction digits, widening so a slow rate never reads as zero', () => {
  expect(formatPlaybackRate(1.5, 'en-US')).to.equal('1.5');
  expect(formatPlaybackRate(0.0625, 'en-US')).to.equal('0.0625');
  expect(formatPlaybackRate(0.004, 'en-US')).to.equal('0.004');
});

it('formats fractional media seconds truncated to the requested digits in the locale', () => {
  expect(formatMediaTimePrecise(1.25, 'en-US', 1)).to.equal('0:01.2');
  expect(formatMediaTimePrecise(0.3, 'en-US', 1)).to.equal('0:00.3');
  expect(formatMediaTimePrecise(59.99, 'en-US', 2)).to.equal('0:59.99');
  expect(formatMediaTimePrecise(3661.5, 'en-US', 1)).to.equal('1:01:01.5');
  expect(formatMediaTimePrecise(Number.NaN, 'en-US', 1)).to.equal('0:00.0');
  expect(formatMediaTimePrecise(7.9, 'en-US', 0)).to.equal('0:07');
  expect(formatMediaTimePrecise(1.5, 'de-DE', 1)).to.equal('0:01,5');
  expect(formatMediaTimePrecise(59.9999999, 'en-US', 2)).to.equal('0:59.99');
  expect(formatMediaTimePrecise(59.999999995, 'en-US', 2)).to.equal('1:00.00');
  expect(formatMediaTimePrecise(3599.999999995, 'en-US', 2)).to.equal('1:00:00.00');
});

it('keeps large finite durations finite without overflowing fractional scaling', () => {
  for (const seconds of [1e20, 1e307, Number.MAX_VALUE]) {
    for (const digits of [1, 2, 3]) {
      const formatted = formatMediaTimePrecise(seconds, 'en-US', digits);
      expect(formatted).to.not.contain('∞');
      expect(formatted).to.not.contain('NaN');
      expect(formatted).to.not.contain('Infinity');
      const parts = formatted.split(':');
      expect(parts).to.have.length(3);
      expect(parts[1]).to.match(/^\d{2}$/u);
      expect(parts[2]).to.match(new RegExp(`^\\d{2}\\.\\d{${digits}}$`, 'u'));
    }
  }
});

it('derives the fraction digits a step needs, capped at milliseconds', () => {
  expect(mediaTimeFractionDigits(1)).to.equal(0);
  expect(mediaTimeFractionDigits(5)).to.equal(0);
  expect(mediaTimeFractionDigits(1.5)).to.equal(1);
  expect(mediaTimeFractionDigits(2.0625)).to.equal(3);
  expect(mediaTimeFractionDigits(0.1)).to.equal(1);
  expect(mediaTimeFractionDigits(0.25)).to.equal(2);
  expect(mediaTimeFractionDigits(0.0001)).to.equal(3);
  expect(mediaTimeFractionDigits(Number.NaN)).to.equal(0);
});
