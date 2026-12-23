import { expect, fixture, html } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../../translations/fr.js';
import '../../../translations/ar.js';
import '../../lr-date-input.js';
import type { LyraDateInput } from '../../lr-date-input.js';
import {
  extractDateInputDates,
  formatDateInputDisplayText,
  normalizeDateInputValue,
  rebaseWeekSourceValue,
  type DateInputFormatContext,
} from './date-input-format.js';

describe('lr-date-input explicit date format', () => {
  it('uses the requested order for keyboard entry and keeps calendar controls localized', async () => {
    const form = await fixture<HTMLFormElement>(html`<form lang="fr"><lr-date-input
      name="date" date-format="MM/DD/YYYY" value="2024-06-03"></lr-date-input></form>`);
    form.addEventListener('submit', (event) => event.preventDefault());
    const host = form.querySelector<LyraDateInput>('lr-date-input')!;
    const input = host.input!;
    expect(input.value).to.equal('06/03/2024');
    expect(host.shadowRoot!.querySelector('[part="expand-button"]')!.getAttribute('aria-label'))
      .to.equal('Ouvrir le calendrier');
    await focusByKeyboard(input);
    input.select();
    await sendKeys({ type: '03/04/2028' });
    await sendKeys({ press: 'Enter' });
    await host.updateComplete;
    expect(host.value).to.equal('2028-03-04');
    expect(new FormData(form).get('date')).to.equal('2028-03-04');
    expect(host.validity.valid).to.equal(true);
  });

  it('reformats the current value and restores the locale default on removal or unsupported input', async () => {
    const host = await fixture<LyraDateInput>(html`<lr-date-input locale="en-US" value="2024-06-03"></lr-date-input>`);
    expect(host.dateFormat).to.equal('auto');
    expect(host.input!.value).to.equal('6/3/2024');
    host.dateFormat = 'YYYY-MM-DD';
    await host.updateComplete;
    expect(host.input!.value).to.equal('2024-06-03');
    host.setAttribute('date-format', 'DD/MM/YYYY');
    await host.updateComplete;
    expect(host.input!.value).to.equal('03/06/2024');
    host.removeAttribute('date-format');
    await host.updateComplete;
    expect(host.input!.value).to.equal('6/3/2024');
    host.setAttribute('date-format', 'unsupported');
    await host.updateComplete;
    expect(host.dateFormat).to.equal('auto');
    expect(host.input!.value).to.equal('6/3/2024');
  });

  it('offers the selected pattern as the empty-field hint and honors an authored placeholder', async () => {
    const host = await fixture<LyraDateInput>(html`<lr-date-input date-format="MM/DD/YYYY"></lr-date-input>`);
    expect(host.input!.placeholder).to.equal('MM/DD/YYYY');
    host.mode = 'range';
    await host.updateComplete;
    expect(host.input!.placeholder).to.equal('MM/DD/YYYY – MM/DD/YYYY');
    host.placeholder = 'Choose a period';
    await host.updateComplete;
    expect(host.input!.placeholder).to.equal('Choose a period');
  });

  it('round-trips localized digits and a four-digit year below 100', async () => {
    const host = await fixture<LyraDateInput>(html`<lr-date-input locale="ar-EG" dir="rtl" date-format="YYYY-MM-DD"
      value="0004-02-29"></lr-date-input>`);
    expect(host.input!.value).to.equal('٠٠٠٤-٠٢-٢٩');
    expect(getComputedStyle(host.input!).direction).to.equal('ltr');
    expect(getComputedStyle(host.input!).unicodeBidi).to.equal('isolate-override');
    expect(getComputedStyle(host).direction).to.equal('rtl');
    host.input!.value = '٠٠٠٨-٠٢-٢٩';
    host.input!.dispatchEvent(new Event('change'));
    await host.updateComplete;
    expect(host.value).to.equal('0008-02-29');
    expect(host.validity.valid).to.equal(true);
  });

  it('validates against the selected order, accepts ISO, and commits dates outside a bound', async () => {
    const host = await fixture<LyraDateInput>(html`<lr-date-input locale="fr" date-format="MM/DD/YYYY"
      max="2024-12-31" value="2024-04-03"></lr-date-input>`);
    for (const invalid of ['14/03/2024', '02/30/2024', '03/2024']) {
      host.input!.value = invalid;
      host.input!.dispatchEvent(new Event('change'));
      await host.updateComplete;
      expect(host.validity.badInput, invalid).to.equal(true);
      expect(host.value).to.equal('2024-04-03');
      expect(host.input!.value).to.equal('04/03/2024');
    }
    host.input!.value = host.value;
    host.input!.dispatchEvent(new Event('change'));
    await host.updateComplete;
    expect(host.input!.value).to.equal('04/03/2024');
    expect(host.validity.badInput).to.equal(false);
    host.input!.value = '2025-01-02';
    host.input!.dispatchEvent(new Event('change'));
    await host.updateComplete;
    expect(host.value).to.equal('2025-01-02');
    expect(host.input!.value).to.equal('01/02/2025');
    expect(host.validity.rangeOverflow).to.equal(true);
    expect(host.validity.badInput).to.equal(false);
  });

  it('displays and parses both endpoints of a range, including reversed and ISO input', async () => {
    const host = await fixture<LyraDateInput>(html`<lr-date-input locale="en-US" mode="range"
      date-format="DD/MM/YYYY" value="2024-05-01/2024-05-02"></lr-date-input>`);
    const input = host.input!;
    expect(input.value).to.equal('01/05/2024 – 02/05/2024');
    input.value = '08/05/2024 – 04/05/2024';
    input.dispatchEvent(new Event('change'));
    await host.updateComplete;
    expect(host.value).to.equal('2024-05-04/2024-05-08');
    expect(input.value).to.equal('04/05/2024 – 08/05/2024');
    input.value = '2024-02-01/2024-02-04';
    input.dispatchEvent(new Event('change'));
    await host.updateComplete;
    expect(input.value).to.equal('01/02/2024 – 04/02/2024');
    expect(host.validity.valid).to.equal(true);
  });
});

describe('date input open ranges', () => {
  const ctx: DateInputFormatContext = {
    granularity: 'day', rangeMode: true, allowOpenRange: true, dateFormat: 'YYYY-MM-DD',
    firstDayOfWeek: 'auto', effectiveLocale: 'en-US',
    formatLocaleNumber: (value, options) => new Intl.NumberFormat('en-US', options).format(value),
  };

  it('normalizes, extracts and displays a range with either end missing', () => {
    expect(normalizeDateInputValue('/', ctx)).to.equal('');
    expect(normalizeDateInputValue('2024-01-02/', ctx)).to.equal('2024-01-02/');
    expect(normalizeDateInputValue('/2024-01-02', ctx)).to.equal('/2024-01-02');
    expect(normalizeDateInputValue('nope/', ctx)).to.equal('');
    expect(normalizeDateInputValue('/nope', ctx)).to.equal('');
    expect(extractDateInputDates('2024-01-02/', ctx)?.length).to.equal(1);
    expect(extractDateInputDates('/2024-01-02', ctx)?.length).to.equal(1);
    expect(extractDateInputDates('nope/', ctx)).to.equal(null);
    expect(extractDateInputDates('/nope', ctx)).to.equal(null);
    expect(extractDateInputDates('nope', { ...ctx, granularity: 'month' })).to.equal(null);
    expect(formatDateInputDisplayText('2024-01-02/', ctx)).to.equal('2024-01-02 –');
    expect(formatDateInputDisplayText('/2024-01-02', ctx)).to.equal('– 2024-01-02');
  });

  it('keeps unparseable week parts while rebasing', () => {
    expect(rebaseWeekSourceValue('nope', 1)).to.equal('nope');
  });
});

describe('lr-date-input open range typing', () => {
  it('commits an open start or end typed in ISO form and rejects impossible dates', async () => {
    const host = await fixture<LyraDateInput>(html`<lr-date-input mode="range" allow-open-bounds locale="en-US"></lr-date-input>`);
    const input = host.input!;
    await focusByKeyboard(input);
    for (const [typed, value] of [
      ['2024-03-04/', '2024-03-04/'],
      ['/2024-03-05', '/2024-03-05'],
      ['2024-02-31/', ''],
      ['/2024-02-31', ''],
    ]) {
      input.select();
      await sendKeys({ type: typed! });
      await sendKeys({ press: 'Enter' });
      await host.updateComplete;
      expect(host.value, typed).to.equal(value);
      host.value = '';
      await host.updateComplete;
    }
  });
});

it('keeps a week source whose rebased anchor falls after the last supported year', () => {
  expect(rebaseWeekSourceValue('9999-12-31', 5)).to.equal('9999-12-31');
});
