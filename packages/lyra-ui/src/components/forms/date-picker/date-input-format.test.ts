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
  parseDateInputFieldText,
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

// The clock times and zones cover both ends of the day, so a shift shows in every browser time zone.
describe('typed timestamps and impossible dates', () => {
  const context = (locale: string, rangeMode = false): DateInputFormatContext => ({
    granularity: 'day', rangeMode, allowOpenRange: false, dateFormat: 'auto', firstDayOfWeek: 'auto',
    effectiveLocale: locale,
    formatLocaleNumber: (value, options) => new Intl.NumberFormat(locale, options).format(value),
  });
  const parse = (text: string, locale = 'en-US', rangeMode = false): string | null =>
    parseDateInputFieldText(text, '', '', context(locale, rangeMode));
  const LOCALES = ['en-US', 'sv-SE', 'de', 'th', 'fa', 'ar-SA', 'zh-TW', 'he-u-ca-hebrew', 'ja-u-ca-japanese', 'th-u-ca-buddhist'];

  it('keeps the written day of a timestamp', () => {
    const wrong: string[] = [];
    for (const [text, expected] of [
      ['2026-02-01T23:00:00Z', '2026-02-01'],
      ['2026-02-01t23:00:00Z', '2026-02-01'],
      ['2026-02-01T23', '2026-02-01'],
      ['2026-02-01T00:30+14:00[Pacific/Kiritimati]', '2026-02-01'],
      ['2026-02-01 23:00:00Z', '2026-02-01'],
      ['2026-02-01 00:30:00.123+14:00', '2026-02-01'],
      ['2026-02-01 23:30 -1200', '2026-02-01'],
      ['2026-02-01 23:00:00', '2026-02-01'],
      ['2026/02/01 23:00 UTC', '2026-02-01'],
      ['Jan 1, 2026 UTC', '2026-01-01'],
      ['Jan 1, 2026 GMT+14', '2026-01-01'],
      ['Jan 1, 2026 PST', '2026-01-01'],
      ['Jan 1, 2026, 11:30 PM GMT-12:00', '2026-01-01'],
      ['11:30 p.m. Jan 1, 2026', '2026-01-01'],
      ['Thu Jan 01 2026 23:30:00 GMT-1200 (International Date Line West)', '2026-01-01'],
      ['Thu, 01 Jan 2026 00:30:00 GMT', '2026-01-01'],
    ] as const) {
      const locales = /[A-Z][a-z]{2} /.test(text) ? ['en-US'] : LOCALES;
      for (const locale of locales) {
        const got = parse(text, locale);
        if (got !== expected) wrong.push(`${locale} ${text}: ${got}`);
      }
    }
    expect(wrong).to.deep.equal([]);
  });

  it('refuses a day that does not exist, whatever stands around it', () => {
    const accepted: string[] = [];
    for (const text of [
      '2026-02-30', '2026-02-30T12:00Z', '2026-02-30 12:00Z', '2026-02-30 12:00', '2026/02/30 12:00 UTC',
      'Feb 30, 2026', '02:00 Feb 30, 2026', '01:00 Feb 29, 2025', '01:00 Apr 31, 2026', 'Feb 30, 2026 UTC',
      '30 Feb 2026 02:00 GMT+0900',
    ]) {
      for (const locale of LOCALES) {
        const got = parse(text, locale);
        if (got !== null) accepted.push(`${locale} ${text}: ${got}`);
      }
    }
    expect(accepted).to.deep.equal([]);
  });

  it('never reads the clock time of a range as a date', () => {
    expect(parse('2026-02-01 10:05:06', 'en-US', true)).to.equal(null);
    for (const text of [
      '2026-02-01 10:05 – 2026-02-03 23:30Z',
      '2026-02-01T10:05Z/2026-02-03T23:30Z',
      'Feb 1, 2026 10:05 UTC – Feb 3, 2026 23:30 UTC',
    ]) expect(parse(text, 'en-US', true), text).to.equal('2026-02-01/2026-02-03');
    expect(parse('Feb 28, 2026 01:00 – Feb 30, 2026 02:00', 'en-US', true)).to.equal(null);
  });

  // Every written form of a time that may follow a date, and every sign between the dates of a range.
  const CLOCKS = ['10:00', '10:00:30', '10:00:30.123', '10:00:30,5'];
  const ZONES = ['', 'Z', 'UTC', '+14:00', '-12:00', '-0500', '+05', '-05', '-05:00[America/New_York]', '[Europe/Paris]', ' UTC', ' +02:00', ' GMT-3'];
  const TIMES = [
    'T10', 'T1000', 'T100030',
    ...['T', ' '].flatMap((lead) => CLOCKS.flatMap((clock) => ZONES.map((zone) => lead + clock + zone))),
    ' 10:00 PM', ' 10:00 p.m.', ' 10:00 am UTC',
  ];
  const SEPARATORS = ['–', '—', '-', '/', ',', ';'].flatMap((sign) => [sign, ` ${sign} `, `${sign} `, ` ${sign}`]);

  for (const locale of LOCALES) {
    it(`reads both dates of a range, whatever time and separator stand between them: ${locale}`, () => {
      const wrong: string[] = [];
      const known = ['en-US', 'sv-SE', 'de', 'zh-TW'].includes(locale);
      for (const separator of ['–', '—', '/', ' – ', ' — ', ' / ']) {
        const text = `2026-02-01T10:05Z${separator}2026-02-03T23:30Z`;
        const expected = known ? '2026-02-01/2026-02-03' : parse(`2026-02-01${separator}2026-02-03`, locale, true);
        const got = parse(text, locale, true);
        if (got !== expected) wrong.push(`${text}: ${got}, not ${expected}`);
      }
      for (const separator of SEPARATORS) {
        const plain = parse(`2026-02-01${separator}2026-02-05`, locale, true);
        const plainSingle = parse(`2026-02-01${separator}2026-02-05`, locale);
        if (known && plain !== '2026-02-01/2026-02-05') wrong.push(`without times "${separator}": ${plain}`);
        for (const time of TIMES) {
          for (const [first, second] of [[time, time], [time, ''], ['', time]]) {
            const text = `2026-02-01${first}${separator}2026-02-05${second}`;
            const got = parse(text, locale, true);
            if (got !== plain) wrong.push(`${text}: ${got}, not ${plain}`);
            // A single date field reads the pair as it reads it without times.
            const single = parse(text, locale);
            if (single !== plainSingle) wrong.push(`single ${text}: ${single}, not ${plainSingle}`);
          }
        }
      }
      expect(wrong.slice(0, 20), `${wrong.length} wrong`).to.deep.equal([]);
    });
  }

  it('reads one date with any time in every locale', () => {
    const wrong: string[] = [];
    for (const locale of LOCALES) {
      for (const time of TIMES) {
        const got = parse(`2026-02-01${time}`, locale);
        if (got !== '2026-02-01') wrong.push(`${locale} 2026-02-01${time}: ${got}`);
      }
    }
    expect(wrong.slice(0, 20), `${wrong.length} wrong`).to.deep.equal([]);
  });

  it('reads a second date that could start like an offset or a fraction', () => {
    for (const [locale, text] of [
      ['de', '2026-02-01T10:00-05.02.2026'],
      ['de', '01.02.2026 10:00-05.02.2026 11:00'],
      ['de', '01.02.2026 10:00:30,05.02.2026'],
      ['en-US', '2026-02-01T10:00-02/05/2026'],
      ['en-US', '02/01/2026 10:00:30,02/05/2026'],
      ['en-US', '02/01/2026 10:00 UTC-02/05/2026'],
      ['de', '2026-02-01T10:00Z-5.2.2026'],
      ['en-US', '2026-02-01T10:00:30.123-02/05/2026'],
      ['en-US', 'Feb 1, 2026 10:00–Feb 5, 2026 11:00'],
    ] as const) expect(parse(text, locale, true), text).to.equal('2026-02-01/2026-02-05');
    const open = { ...context('en-US', true), allowOpenRange: true };
    expect(parseDateInputFieldText('2026-02-01T10:00Z/', '', '', open)).to.equal('2026-02-01/');
    expect(parseDateInputFieldText('/2026-02-05 10:00', '', '', open)).to.equal('/2026-02-05');
  });

  it('refuses very long text at once, and still reads a date among long outer spaces', () => {
    const slow: string[] = [];
    for (const locale of [...LOCALES, 'bg', 'hr', 'ko', 'hu', 'lv']) {
      const plain = context(locale);
      const own = new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'numeric', day: 'numeric' }).format(new Date(2026, 1, 1));
      for (const filler of [' ', ',', '(', '[', '-', '–', '/', '.', ' -', ' ,', 'г', '1', '1:', '\u00a0']) {
        const run = filler.repeat(100_000 / filler.length);
        for (const text of [`2026-02-01${run}2026-02-05`, `${own}${run}x`, `x${run}${own}`]) {
          for (const settings of [plain, context(locale, true), { ...plain, dateFormat: 'DD/MM/YYYY' as const, rangeMode: true }, { ...plain, granularity: 'week' as const }]) {
            const start = performance.now();
            const got = parseDateInputFieldText(text, '', '', settings);
            const time = performance.now() - start;
            if (got !== null) slow.push(`${locale} ${JSON.stringify(text.slice(0, 14))}: ${got}`);
            if (time > 500) slow.push(`${locale} ${settings.rangeMode ? 'range' : 'single'} ${JSON.stringify(text.slice(0, 14))}: ${Math.round(time)} ms`);
          }
        }
      }
    }
    expect(slow).to.deep.equal([]);
    const outer = ' '.repeat(100_000);
    expect(parse(`${outer}2026-02-01T10:00Z${outer}`)).to.equal('2026-02-01');
  }).timeout(120_000);
});
