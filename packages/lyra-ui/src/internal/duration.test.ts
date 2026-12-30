import { expect } from '@open-wc/testing';
import { formatShortDuration, safeDurationMs } from './duration.js';

it('omits absent or non-finite durations and clamps finite negative durations to zero', () => {
  expect(safeDurationMs(undefined)).to.equal(null);
  expect(safeDurationMs(Number.NaN)).to.equal(null);
  expect(safeDurationMs(Number.POSITIVE_INFINITY)).to.equal(null);
  expect(safeDurationMs(-4)).to.equal(0);
  expect(safeDurationMs(4)).to.equal(4);
});

it('shows milliseconds below one second, rounded seconds above, and never less than zero', () => {
  const shown = (key: string, _fallback: undefined, values: { value: string }) => `${key} ${values.value}`;
  expect(formatShortDuration(shown, 'en', 820)).to.equal('durationMilliseconds 820');
  expect(formatShortDuration(shown, 'en', 1500)).to.equal('durationSeconds 1.5');
  expect(formatShortDuration(shown, 'en', 2000)).to.equal('durationSeconds 2');
  expect(formatShortDuration(shown, 'en', -20)).to.equal('durationMilliseconds 0');
  expect(formatShortDuration(shown, 'en', Number.NaN)).to.equal('durationMilliseconds 0');
});

it('formats the normalized duration with the caller locale and localization key', () => {
  const calls: Array<{ key: string; value: string }> = [];
  const localize = (_key: string, _fallback: undefined, values: { value: string }) => {
    calls.push({ key: _key, value: values.value });
    return `${_key}:${values.value}`;
  };

  expect(formatShortDuration(localize, 'de-DE', 1500)).to.equal('durationSeconds:1,5');
  expect(formatShortDuration(localize, 'en-US', -2)).to.equal('durationMilliseconds:0');
  expect(calls.map(({ key }) => key)).to.deep.equal(['durationSeconds', 'durationMilliseconds']);
});
