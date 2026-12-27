import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import { formatDurationDraft, parseDurationDraft } from './duration-value.js';

it('round-trips whole seconds across formats, units and numbering systems', async () => {
  await fc.assert(fc.property(fc.integer({ min: 0, max: 1_000_000_000 }),
    fc.constantFrom('minutes' as const, 'seconds' as const),
    fc.constantFrom('h:mm' as const, 'hh:mm:ss' as const),
    fc.constantFrom('en', 'fi', 'fr-CA', 'ar-u-nu-arab', 'hi-u-nu-deva'),
    (seconds, unit, format, locale) => {
      const expected = unit === 'minutes' ? seconds / 60 : seconds;
      const text = formatDurationDraft(expected, unit, format, locale);
      expect(parseDurationDraft(text, unit, format, locale)).to.equal(expected);
    }), propertyRuns());
});

it('rejects overflowing and malformed durations without wrapping hours', () => {
  for (const draft of ['', '   ', '-1:15', '1:2', '1:60', '1:00:60', '1h', '1:00 pm', '9'.repeat(130), '999999999999999999999']) {
    expect(parseDurationDraft(draft, 'seconds', 'h:mm', 'en'), draft).to.equal(null);
  }
  expect(parseDurationDraft('27', 'minutes', 'h:mm', 'en')).to.equal(1620);
  expect(parseDurationDraft('01:30', 'seconds', 'hh:mm:ss', 'en')).to.equal(null);
  expect(formatDurationDraft(null, 'minutes', 'h:mm', 'en')).to.equal('');
  expect(formatDurationDraft(Infinity, 'minutes', 'h:mm', 'en')).to.equal('');
});

it('separates three fields with a colon when the locale time separator is a word, and drops a negative zero', () => {
  expect(formatDurationDraft(3661, 'seconds', 'hh:mm:ss', 'fr-CA')).to.equal('01:01:01');
  expect(formatDurationDraft(3675, 'seconds', 'h:mm', 'fr-CA')).to.equal('1:01:15');
  expect(parseDurationDraft(formatDurationDraft(90, 'minutes', 'h:mm', 'fr-CA'), 'minutes', 'h:mm', 'fr-CA')).to.equal(90);
  expect(formatDurationDraft(-0, 'seconds', 'hh:mm:ss', 'en')).to.equal('00:00:00');
  expect(formatDurationDraft(-0, 'minutes', 'h:mm', 'en')).to.equal('0:00');
});
