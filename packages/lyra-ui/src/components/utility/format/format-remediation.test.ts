import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-format-number.js';
import '../../lr-format-date.js';
import '../../lr-format-duration.js';
import '../../lr-relative-time.js';
import type { LyraFormatDate } from '../../lr-format-date.js';
import type { LyraFormatNumber } from '../../lr-format-number.js';
import type { LyraRelativeTime } from '../../lr-relative-time.js';
import { getLyraLocale, setLyraLocale } from '../../../internal/localization-runtime.js';
import { formatDuration } from '../../../utilities/format.js';

it('uses the declared USD fallback after currency attribute removal without changing readback', async () => {
  const viewer = await fixture<LyraFormatNumber>(html`<lr-format-number lang="en-US" type="currency" value="12.5" currency="EUR"></lr-format-number>`);
  const format = (currency: string) => new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(12.5);
  expect(viewer.shadowRoot!.textContent?.trim()).to.equal(format('EUR'));
  viewer.removeAttribute('currency');
  await viewer.updateComplete;
  expect(viewer.currency).to.equal(null);
  expect(viewer.shadowRoot!.textContent?.trim()).to.equal(format('USD'));
  viewer.setAttribute('currency', '');
  await viewer.updateComplete;
  expect(viewer.currency).to.equal('');
  expect(viewer.shadowRoot!.textContent?.trim()).to.equal(format('USD'));
  viewer.setAttribute('currency', 'JPY');
  await viewer.updateComplete;
  expect(viewer.shadowRoot!.textContent?.trim()).to.equal(format('JPY'));
});

it('uses USD for nonstring currency data without invoking string-like hooks', async () => {
  let calls = 0;
  const foreign = { trim() { calls += 1; throw new Error('trim denied'); } };
  const expected = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(12.5);
  for (const currency of [7, {}, [], foreign]) {
    const el = await fixture<LyraFormatNumber>(html`
      <lr-format-number lang="en-US" type="currency" value="12.5" .currency=${currency}></lr-format-number>
    `);
    expect(el.shadowRoot!.textContent?.trim()).to.equal(expected);
    expect(Object.is(el.currency, currency)).to.equal(true);
  }
  expect(calls).to.equal(0);
});

it('omits nonstring time-zone data while preserving local date formatting', async () => {
  let calls = 0;
  const foreign = { trim() { calls += 1; throw new Error('trim denied'); } };
  const date = new Date('2024-03-05T12:00:00Z');
  const expected = new Intl.DateTimeFormat('en-US').format(date);
  for (const timeZone of [7, {}, [], foreign]) {
    const el = await fixture<LyraFormatDate>(html`
      <lr-format-date lang="en-US" .date=${date} .timeZone=${timeZone}></lr-format-date>
    `);
    expect(el.shadowRoot!.textContent?.trim()).to.equal(expected);
    expect(Object.is(el.timeZone, timeZone)).to.equal(true);
  }
  expect(calls).to.equal(0);
});

it('takes the surrounding text color and font instead of the library text defaults', async () => {
  const paragraph = await fixture<HTMLElement>(html`
    <p style="color: rgb(1, 2, 3); font: italic 700 13px monospace">
      <lr-format-number value="1"></lr-format-number><lr-format-date></lr-format-date
      ><lr-format-duration value="5"></lr-format-duration><lr-relative-time></lr-relative-time>
    </p>
  `);
  for (const host of [...paragraph.children]) {
    const style = getComputedStyle(host);
    expect([style.color, style.fontFamily, style.fontStyle, style.fontWeight, style.fontSize], host.localName)
      .to.deep.equal(['rgb(1, 2, 3)', 'monospace', 'italic', '700', '13px']);
  }
});

it('isolates formatted date and relative-time text inside its semantic time element', async () => {
  const root = await fixture<HTMLElement>(html`
    <div dir="rtl">
      <lr-format-date date="2024-03-05T12:00:00Z" locale="en-US"></lr-format-date>
      <lr-relative-time date="2030-01-01T00:00:00Z" locale="en-US"></lr-relative-time>
    </div>
  `);
  for (const host of [...root.children]) {
    const isolate = host.shadowRoot!.querySelector('time > bdi');
    expect(isolate !== null, host.localName).to.equal(true);
    expect(getComputedStyle(isolate!).unicodeBidi, host.localName).to.match(/isolate/);
    expect(isolate!.getAttribute('dir'), host.localName).to.equal('auto');
  }
});

it('formats a non-string SI separator as the default without calling its conversion hooks', async () => {
  let calls = 0;
  const hostile = { toString() { calls += 1; throw new Error('denied'); } };
  const el = await fixture<LyraFormatNumber>(html`
    <lr-format-number locale="en" scale="si" unit="Wh" value="1500000" .unitSeparator=${hostile as never}></lr-format-number>
  `);
  expect(el.shadowRoot!.querySelector('bdi')?.textContent).to.equal('1.5\u202fMWh');
  expect(calls).to.equal(0);
});

it('scales a beyond-float SI amount whose minor units leave a nonzero remainder', async () => {
  const el = await fixture<LyraFormatNumber>(html`
    <lr-format-number locale="en" scale="si" unit="Wh" minor-units="2" .value=${10n ** 315n + 5n}>?</lr-format-number>
  `);
  expect(el.shadowRoot!.querySelector('bdi')?.textContent)
    .to.equal(new Intl.NumberFormat('en').format(10n ** 301n) + '\u202fTWh');
});

describe('formatter engine rejection of the requested and active locale', () => {
  const REJECTED = 'tcy-IN';
  const names = ['DateTimeFormat', 'NumberFormat', 'RelativeTimeFormat', 'ListFormat', 'DurationFormat'] as const;
  const intl = Intl as unknown as Record<string, unknown>;
  const originals = new Map<string, unknown>();
  let previousLocale = '';

  beforeEach(() => {
    previousLocale = getLyraLocale();
    for (const name of names) {
      const original = intl[name];
      if (typeof original !== 'function') continue;
      originals.set(name, original);
      intl[name] = new Proxy(original, {
        construct(target, args: unknown[]) {
          if (args[0] === REJECTED) throw new RangeError('locale unavailable');
          return Reflect.construct(target, args);
        },
      });
    }
  });

  afterEach(() => {
    for (const [name, original] of originals) intl[name] = original;
    originals.clear();
    setLyraLocale(previousLocale);
  });

  it('falls back to English instead of throwing out of render', async () => {
    const date = new Date('2024-03-05T12:00:00Z');
    const days = Date.now() + 10 * 86_400_000;
    const duration = formatDuration(3661, 'en');
    setLyraLocale(REJECTED);
    const root = await fixture<HTMLElement>(html`
      <div>
        <lr-format-date locale=${REJECTED} time-zone="UTC" .date=${date}></lr-format-date>
        <lr-format-number locale=${REJECTED} value="1234.5"></lr-format-number>
        <lr-format-number locale=${REJECTED} scale="si" unit="Wh" value="1500000"></lr-format-number>
        <lr-format-duration locale=${REJECTED} value="3661"></lr-format-duration>
        <lr-relative-time locale=${REJECTED} unit="day" .date=${days}></lr-relative-time>
      </div>
    `);
    const text = (index: number) => root.children[index]!.shadowRoot!.textContent!.trim();
    const DateTimeFormat = originals.get('DateTimeFormat') as typeof Intl.DateTimeFormat;
    expect(text(0)).to.equal(new DateTimeFormat('en').format(date));
    expect(text(1)).to.equal('1,234.5');
    expect(text(2)).to.equal('1.5\u202fMWh');
    expect(text(3)).to.equal(duration);
    expect(text(4)).to.equal('in 10 days');
    expect((root.children[4] as LyraRelativeTime).shadowRoot!.querySelector('time') !== null).to.equal(true);
  });
});

it('lr-relative-time with sync shows the current phrase when it returns to the page', async () => {
  const now = Date.now;
  const start = now();
  const el = await fixture<LyraRelativeTime>(html`<lr-relative-time sync unit="hour" numeric="always" locale="en-US"
    .date=${new Date(start - 3_600_000)}></lr-relative-time>`);
  const parent = el.parentElement!;
  try {
    expect(el.shadowRoot!.textContent).to.contain('1 hour ago');
    el.remove();
    Date.now = () => start + 3 * 3_600_000;
    parent.append(el);
    await el.updateComplete;
    expect(el.shadowRoot!.textContent).to.contain('4 hours ago');
  } finally {
    Date.now = now;
    el.remove();
  }
});
