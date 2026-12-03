import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-format-duration.js';
import '../../lr-format-bytes.js';
import { formatBytes, formatDuration } from '../../../utilities/format.js';
import type { LyraFormatDuration } from './format-duration.class.js';
import type { LyraFormatBytes } from './format-bytes.class.js';

it('renders localized durations and exposes fallback content for invalid input', async () => {
  const el = await fixture<LyraFormatDuration>(html`<lr-format-duration locale="fr" value="1047600" display="long">?</lr-format-duration>`);
  const result = formatDuration(1047600, 'fr', { style: 'long' });
  expect(result).to.match(/12\s+jours/);
  expect(result).to.match(/3\s+heures/);
  expect(el.shadowRoot?.textContent?.trim()).to.equal(result);
  await expect(el).to.be.accessible();
  el.value = Infinity;
  await el.updateComplete;
  expect(el.shadowRoot?.querySelector('slot')?.assignedNodes()[0]?.textContent).to.equal('?');
});

it('formats zero seconds explicitly and rejects non-finite durations', () => {
  expect(formatDuration(0, 'en', { style: 'long' })).to.equal('0 seconds');
  expect(formatDuration(NaN)).to.equal(undefined);
  expect(formatDuration(Number.MAX_VALUE, 'en', { style: 'long' })).to.include('days');
});

it('preserves byte scaling with localized compound units and restores ordinary sizes when unset', async () => {
  const el = await fixture<LyraFormatBytes>(html`<lr-format-bytes locale="fr" unit-step="1024" value="1536" per="minute"></lr-format-bytes>`);
  const expected = new Intl.NumberFormat('fr', { style: 'unit', unit: 'kilobyte-per-minute' }).format(1.5);
  expect(el.shadowRoot?.textContent?.trim()).to.equal(expected);
  expect(formatBytes('1536', 'fr', { unitStep: 1024, per: 'minute' })).to.equal(expected);
  el.removeAttribute('per');
  await el.updateComplete;
  expect(el.shadowRoot?.textContent?.trim()).to.equal(formatBytes(1536, 'fr', { unitStep: 1024 }));
});

it('formats each localized unit and a single sign without native duration formatting', () => {
  const descriptor = Object.getOwnPropertyDescriptor(Intl, 'DurationFormat');
  try {
    Object.defineProperty(Intl, 'DurationFormat', { configurable: true, value: undefined });
    const text = formatDuration(-3661.9, 'fr', { style: 'long' });
    const labels = ['hour', 'minute', 'second'].map((unit, index) =>
      new Intl.NumberFormat('fr', { style: 'unit', unit, unitDisplay: 'long' }).format(index === 0 ? -1 : 1));
    expect(text).to.equal(new Intl.ListFormat('fr', { style: 'long', type: 'unit' }).format(labels));
  } finally {
    if (descriptor) Object.defineProperty(Intl, 'DurationFormat', descriptor);
    else Reflect.deleteProperty(Intl, 'DurationFormat');
  }
});

it('rolls larger units into the chosen ceiling and truncates below the requested precision', () => {
  const options = { largestUnit: 'hour', smallestUnit: 'minute', style: 'long' } as const;
  const text = formatDuration(-90_119.9, 'en', options);
  expect(text).to.match(/^-25 hours.*1 minute$/);
  expect(formatDuration(-59.9, 'en', options)).to.equal('0 minutes');
  expect(formatDuration(90_119.9, 'en', { ...options, smallestUnit: 'day' })).to.equal('25 hours');
  expect(formatDuration(3_661, 'en', { ...options, maxUnits: 0 })).to.equal('1 hour');
  expect(formatDuration(3_661, 'en', { ...options, maxUnits: NaN })).to.match(/1 hour.*1 minute/);
});

it('counts nonzero units toward the compact limit in native and fallback paths', () => {
  const seconds = 28 * 86400 + 12 * 60 + 31;
  const options = { largestUnit: 'day', smallestUnit: 'second', maxUnits: 2, style: 'long' } as const;
  const check = () => {
    const text = formatDuration(-seconds, 'en', options);
    expect(text).to.match(/^-28 days.*12 minutes$/);
    expect(formatDuration(-seconds, 'en', { ...options, maxUnits: 4 })).to.match(/^-28 days.*12 minutes.*31 seconds$/);
  };
  check();
  const descriptor = Object.getOwnPropertyDescriptor(Intl, 'DurationFormat');
  try {
    Object.defineProperty(Intl, 'DurationFormat', { configurable: true, value: undefined });
    check();
    const text = formatDuration(312, 'ar', { smallestUnit: 'minute', style: 'long' });
    const fiveMinutes = new Intl.NumberFormat('ar', { style: 'unit', unit: 'minute', unitDisplay: 'long' }).format(5);
    expect(text).to.equal(fiveMinutes);
  } finally {
    if (descriptor) Object.defineProperty(Intl, 'DurationFormat', descriptor);
    else Reflect.deleteProperty(Intl, 'DurationFormat');
  }
});

it('supports duration precision attributes and restores the default unit range', async () => {
  const el = await fixture<LyraFormatDuration>(html`
    <lr-format-duration value="91929" display="long" locale="en" largest-unit="hour"
      smallest-unit="minute" max-units="1"></lr-format-duration>
  `);
  const text = () => el.shadowRoot?.querySelector('bdi')?.textContent;
  expect(text()).to.equal('25 hours');
  el.setAttribute('max-units', '');
  await el.updateComplete;
  expect(text()).to.match(/25 hours.*32 minutes/);
  el.removeAttribute('smallest-unit');
  el.removeAttribute('largest-unit');
  await el.updateComplete;
  expect(text()).to.match(/1 day.*1 hour.*32 minutes.*9 seconds/);
});
