// Hostile inputs, boundary weeks, bounded availability scans, keyboard paging, read-only previews
// and forced-colors focus for lr-date-picker.
import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-date-picker.js';
import type { LyraDatePicker } from '../../lr-date-picker.js';
import { localDate } from '../../../internal/calendar-date.js';
import { dateRangeValue, parseDisabledWeekdays, projectDisabledDateKeys } from './date-picker-disabled-dates.js';
import { selectionWeekEnd, selectionWeekStart } from './date-selection-period.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors } from '../../../../test/wtr-media.js';

const day = (el: LyraDatePicker, iso: string): HTMLButtonElement =>
  el.shadowRoot!.querySelector<HTMLButtonElement>(`[part~="day"][data-date="${iso}"]`)!;

const rovingDay = (el: LyraDatePicker): string | undefined =>
  el.shadowRoot!.querySelector<HTMLElement>('[part~="day"][tabindex="0"]')?.dataset['date'];

const pressGridKey = (el: LyraDatePicker, key: string): void => {
  const target = el.shadowRoot!.querySelector<HTMLElement>('[part~="day"][tabindex="0"]')!;
  target.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true }));
};

describe('lr-date-picker disabled-date parsing', () => {
  it('ignores hostile disabledDaysOfWeek values and keeps a numeric Sunday', async () => {
    const throwing = { toString(): string { throw new Error('hostile'); } };
    expect([...parseDisabledWeekdays(Object.create(null))]).to.deep.equal([]);
    expect([...parseDisabledWeekdays(throwing)]).to.deep.equal([]);
    expect([...parseDisabledWeekdays(0)]).to.deep.equal([0]);
    expect([...parseDisabledWeekdays(7)]).to.deep.equal([]);
    expect([...parseDisabledWeekdays(['sat', 0, 'constructor'])].sort()).to.deep.equal([0, 6]);
    expect([...parseDisabledWeekdays('Sat, sun __proto__ tostring')].sort()).to.deep.equal([0, 6]);

    const el = await fixture<LyraDatePicker>(html`<lr-date-picker value="2026-07-15"></lr-date-picker>`);
    (el as unknown as { disabledDaysOfWeek: unknown }).disabledDaysOfWeek = Object.create(null);
    await el.updateComplete;
    expect(day(el, '2026-07-15').disabled).to.equal(false);
    (el as unknown as { disabledDaysOfWeek: unknown }).disabledDaysOfWeek = 3;
    await el.updateComplete;
    expect(day(el, '2026-07-15').disabled, '2026-07-15 is a Wednesday').to.equal(true);
  });

  it('drops dates outside 0000-9999 and caps string lists at 10,000 entries', () => {
    expect(projectDisabledDateKeys([new Date(10000, 0, 1), new Date(2026, 6, 15)])).to.deep.equal(['2026-07-15']);
    const many = Array.from({ length: 12_000 }, () => '2026-07-15').join(',');
    expect(projectDisabledDateKeys(many)).to.have.lengthOf(10_000);
  });
});

describe('lr-date-picker boundary weeks', () => {
  it('ends a week clamped at 0000-01-01 on its own last day', async () => {
    // 0000-01-01 is a Saturday, so its Sunday-first week is that single supported day.
    const first = localDate(0, 0, 1);
    expect(selectionWeekStart(first, 0).getTime()).to.equal(first.getTime());
    expect(selectionWeekEnd(first, 0).getTime()).to.equal(first.getTime());
    expect(selectionWeekEnd(first, 1).getDate(), 'Monday-first week ends on Sunday 0000-01-02').to.equal(2);
    const el = await fixture<LyraDatePicker>(html`<lr-date-picker granularity="week" first-day-of-week="sun"></lr-date-picker>`);
    el.valueAsLocalDate = first;
    expect(el.value).to.equal('0000-01-01/0000-01-01');
  });
});

describe('lr-date-picker value accessors', () => {
  it('never writes half a range or a half week for dates outside 0000-9999', async () => {
    const el = await fixture<LyraDatePicker>(html`<lr-date-picker mode="range"></lr-date-picker>`);
    el.valueAsRange = { from: new Date(2026, 6, 15), to: new Date(10000, 0, 1) };
    expect(el.value).to.equal('2026-07-15');
    el.valueAsRange = { from: new Date(10000, 0, 1), to: new Date(2026, 6, 15) };
    expect(el.value).to.equal('');
    el.valueAsRange = new Proxy({}, { get(): never { throw new Error('hostile'); } }) as never;
    expect(el.value).to.equal('');
    el.mode = 'single';
    el.granularity = 'week';
    el.valueAsLocalDate = new Date(10000, 0, 1);
    expect(el.value).to.equal('');
  });

  it('goToDate() reads a Date through its native slot', async () => {
    class TamperedDate extends Date {
      override getTime(): number { throw new Error('tampered'); }
    }
    const el = await fixture<LyraDatePicker>(html`<lr-date-picker value="2026-01-10"></lr-date-picker>`);
    el.goToDate(new TamperedDate(2026, 6, 20));
    await el.updateComplete;
    expect(rovingDay(el)).to.equal('2026-07-20');
  });
});

describe('lr-date-picker bounded availability scans', () => {
  it('answers an all-weekdays-disabled decades view without scanning days', async () => {
    const el = document.createElement('lr-date-picker') as LyraDatePicker;
    const priv = el as unknown as { isDisabled: (...args: unknown[]) => boolean };
    let calls = 0;
    const original = priv.isDisabled;
    priv.isDisabled = function (this: unknown, ...args: unknown[]) { calls++; return original.apply(this, args); };
    el.setAttribute('disabled-days-of-week', 'sun mon tue wed thu fri sat');
    el.setAttribute('view', 'decades');
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    host.append(el);
    await el.updateComplete;
    expect(calls).to.be.below(2_000);
  });

  for (const reason of ['disabled', 'weekdays'] as const) {
    it(`scans no days for a tab stop when every date is unavailable (${reason})`, async () => {
      const el = await fixture<LyraDatePicker>(html`<lr-date-picker value="2026-07-15"></lr-date-picker>`);
      const priv = el as unknown as { isDisabled: (...args: unknown[]) => boolean };
      let calls = 0;
      const original = priv.isDisabled;
      priv.isDisabled = function (this: unknown, ...args: unknown[]) { calls++; return original.apply(this, args); };
      if (reason === 'disabled') el.disabled = true;
      else el.disabledDaysOfWeek = 'sun mon tue wed thu fri sat';
      await el.updateComplete;
      expect(rovingDay(el)).to.equal(undefined);
      // The rendered month asks once or twice per cell; a search would add hundreds more.
      expect(calls, 'the update').to.be.below(150);
      calls = 0;
      day(el, '2026-07-15').parentElement!.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, composed: true, cancelable: true }),
      );
      expect(calls, 'a grid key press').to.be.below(10);
    });
  }

  it('caps the days a predicate rejecting every day costs a decades view', async () => {
    let calls = 0;
    const el = await fixture<LyraDatePicker>(html`<lr-date-picker view="decades"
      .isDateDisabled=${() => { calls++; return true; }}></lr-date-picker>`);
    await el.updateComplete;
    expect(calls).to.be.below(200_000);
  });

  it('lists at most 100 years on each side in a wide year select', async () => {
    let calls = 0;
    const el = await fixture<LyraDatePicker>(html`<lr-date-picker caption-layout="dropdown"
      min="0000-01-01" max="9999-12-31" value="2026-07-15"
      .isDateDisabled=${() => { calls++; return true; }}></lr-date-picker>`);
    const options = el.shadowRoot!.querySelectorAll('[part="year-select"] option');
    expect(options.length).to.equal(201);
    expect(calls).to.be.below(120_000);
  });

  it('keeps period availability across a single-mode pick', async () => {
    let calls = 0;
    // Only July 2026 and each year's last day are enabled, so every year option scans its days.
    const predicate = (date: Date): boolean => {
      calls++;
      const lastDay = date.getMonth() === 11 && date.getDate() === 31;
      return !lastDay && !(date.getFullYear() === 2026 && date.getMonth() === 6);
    };
    const el = await fixture<LyraDatePicker>(html`<lr-date-picker caption-layout="dropdown"
      value="2026-07-10" .isDateDisabled=${predicate}></lr-date-picker>`);
    calls = 0;
    day(el, '2026-07-15').click();
    await el.updateComplete;
    expect(el.value).to.equal('2026-07-15');
    expect(calls).to.be.below(5_000);
  });

  it('asks a predicate that reads the value again after a range pick', async () => {
    const el = await fixture<LyraDatePicker>(html`<lr-date-picker caption-layout="dropdown" mode="range"
      focused-date="2026-07-10"></lr-date-picker>`);
    el.isDateDisabled = (date) => !!el.value && date.getMonth() === 7;
    await el.updateComplete;
    const august = (): boolean =>
      el.shadowRoot!.querySelector<HTMLSelectElement>('[part="month-select"]')!.options[7]!.disabled;
    expect(august()).to.equal(false);
    day(el, '2026-07-15').click();
    await el.updateComplete;
    expect([el.value, august()]).to.deep.equal(['2026-07-15', true]);
  });

  for (const [action, value, run] of [
    ['a day hover', '2026-07-10', (cell: HTMLElement) => cell.dispatchEvent(new PointerEvent('pointerenter'))],
    ['a range pick without length limits', '', (cell: HTMLElement) => cell.click()],
  ] as const) {
    it(`formats no caption option for ${action}`, async () => {
      const el = await fixture<LyraDatePicker>(html`<lr-date-picker caption-layout="dropdown" mode="range"
        focused-date="2026-07-10" value=${value}></lr-date-picker>`);
      const native = Object.getOwnPropertyDescriptor(Intl.DateTimeFormat.prototype, 'format')!;
      let formats = 0;
      Object.defineProperty(Intl.DateTimeFormat.prototype, 'format', {
        configurable: true,
        get(this: Intl.DateTimeFormat) {
          formats++;
          return native.get!.call(this) as unknown;
        },
      });
      try {
        run(day(el, '2026-07-14'));
        await el.updateComplete;
      } finally {
        Object.defineProperty(Intl.DateTimeFormat.prototype, 'format', native);
      }
      expect(el.shadowRoot!.querySelectorAll('[part~="day-range-preview"], [part~="day-selected"], [part~="day-range-start"]').length).to.be.above(0);
      expect(formats).to.be.below(100);
    });
  }
});

for (const when of ['later', 'in lr-change']) {
  it(`asks isDateDisabled again for requestUpdate('isDateDisabled') ${when}`, async () => {
    const el = await fixture<LyraDatePicker>(html`<lr-date-picker caption-layout="dropdown"
      focused-date="2026-07-10"></lr-date-picker>`);
    el.isDateDisabled = (date) => !!el.value && date.getMonth() === 7;
    await el.updateComplete;
    if (when === 'in lr-change') el.addEventListener('lr-change', () => el.requestUpdate('isDateDisabled'));
    day(el, '2026-07-15').click();
    await el.updateComplete;
    if (when === 'later') {
      el.requestUpdate('isDateDisabled');
      await el.updateComplete;
    }
    expect(el.shadowRoot!.querySelector<HTMLSelectElement>('[part="month-select"]')!.options[7]!.disabled).to.equal(true);
  });
}

describe('lr-date-picker keyboard paging and caption selects', () => {
  it('PageUp walks back from a disabled day instead of returning to the current month', async () => {
    const disabled = Array.from({ length: 16 }, (_, index) => `2026-06-${String(15 + index).padStart(2, '0')}`);
    const el = await fixture<LyraDatePicker>(html`<lr-date-picker value="2026-07-15"
      .disabledDates=${disabled}></lr-date-picker>`);
    pressGridKey(el, 'PageUp');
    await el.updateComplete;
    expect(rovingDay(el)).to.equal('2026-06-14');
  });

  it('PageUp still lands on the earliest enabled day when nothing before the target is enabled', async () => {
    const el = await fixture<LyraDatePicker>(html`<lr-date-picker value="2026-07-15" min="2026-06-20"></lr-date-picker>`);
    pressGridKey(el, 'PageUp');
    await el.updateComplete;
    expect(rovingDay(el)).to.equal('2026-06-20');
  });

  it('PageDown lands on the latest enabled day when nothing after the target is enabled', async () => {
    const el = await fixture<LyraDatePicker>(html`<lr-date-picker value="2026-05-25" max="2026-06-15"></lr-date-picker>`);
    pressGridKey(el, 'PageDown');
    await el.updateComplete;
    expect(rovingDay(el)).to.equal('2026-06-15');
  });

  it('restores a caption select whose pick leaves the view unchanged', async () => {
    const el = await fixture<LyraDatePicker>(html`<lr-date-picker caption-layout="dropdown" months="2"
      value="9999-11-15"></lr-date-picker>`);
    const month = el.shadowRoot!.querySelector<HTMLSelectElement>('[part="month-select"]')!;
    expect(month.value).to.equal('10');
    month.value = '11';
    month.dispatchEvent(new Event('change', { bubbles: true }));
    await el.updateComplete;
    expect(month.value, 'December clamps back onto the shown November').to.equal('10');

    el.value = '2026-07-15';
    el.disabled = true;
    await el.updateComplete;
    const months = el.shadowRoot!.querySelector<HTMLSelectElement>('[part="month-select"]')!;
    const shown = months.value;
    months.value = '2';
    months.dispatchEvent(new Event('change', { bubbles: true }));
    await el.updateComplete;
    expect(months.value, 'a disabled picker keeps its month').to.equal(shown);
  });
});

it('shows the year in view again when a listener undoes a caption pick', async () => {
  const el = await fixture<LyraDatePicker>(html`<lr-date-picker caption-layout="dropdown"
    value="2026-07-15"></lr-date-picker>`);
  el.addEventListener('lr-view-change', () => { el.focusedDate = '2026-07-15'; });
  const year = el.shadowRoot!.querySelector<HTMLSelectElement>('[part="year-select"]')!;
  year.value = '2030';
  year.dispatchEvent(new Event('change', { bubbles: true }));
  await el.updateComplete;
  expect(year.value).to.equal('2026');
});

describe('lr-date-picker read-only previews', () => {
  it('previews no pending range while readonly and clears a preview on becoming readonly', async () => {
    const el = await fixture<LyraDatePicker>(html`<lr-date-picker mode="range" value="2026-07-10"></lr-date-picker>`);
    const previewCount = (): number => el.shadowRoot!.querySelectorAll('[part~="day-range-preview"]').length;
    day(el, '2026-07-14').dispatchEvent(new PointerEvent('pointerenter'));
    await el.updateComplete;
    expect(previewCount()).to.be.above(0);
    el.readonly = true;
    await el.updateComplete;
    expect(previewCount(), 'becoming readonly clears the preview').to.equal(0);
    day(el, '2026-07-16').dispatchEvent(new PointerEvent('pointerenter'));
    await el.updateComplete;
    expect(previewCount(), 'a readonly hover previews nothing').to.equal(0);
  });

  it('marks week numbers selectable only on rows with an enabled day of an editable picker', async () => {
    const el = await fixture<LyraDatePicker>(html`<lr-date-picker granularity="week" with-week-numbers first-day-of-week="sun"
      value="2026-07-15" min="2026-07-12"></lr-date-picker>`);
    const selectable = (): boolean[] => [...el.shadowRoot!.querySelectorAll('[part="weeknumber"]')]
      .map((number) => number.hasAttribute('data-selectable'));
    const rows = selectable();
    expect(rows[0], 'every day of the first row precedes min').to.equal(false);
    expect(rows.slice(2).every(Boolean)).to.equal(true);
    el.readonly = true;
    await el.updateComplete;
    expect(selectable().some(Boolean)).to.equal(false);
    el.readonly = false;
    el.disabled = true;
    await el.updateComplete;
    expect(selectable().some(Boolean)).to.equal(false);
  });
});

const outlineOf = (element: HTMLElement): string[] => {
  const { outlineStyle, outlineWidth, outlineOffset } = getComputedStyle(element);
  return [outlineStyle, outlineWidth, outlineOffset];
};

/** The focus outline of the today period and of another enabled period in the same grid. */
async function periodFocusOutlines(el: LyraDatePicker): Promise<{ today: string[]; other: string[] }> {
  const items = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="view-item"]')];
  const todayItem = items.find((item) => item.matches('[part~="view-item-today"]'))!;
  const otherItem = items.find((item) => item !== todayItem && !item.matches('[part~="view-item-selected"]'))!;
  await focusByKeyboard(otherItem);
  const other = outlineOf(otherItem);
  await focusByKeyboard(todayItem);
  expect(todayItem.matches(':focus-visible')).to.equal(true);
  return { today: outlineOf(todayItem), other };
}

describe('lr-date-picker period focus ring', () => {
  it('gives a focused today period the same ring as any other period', async () => {
    const el = await fixture<LyraDatePicker>(html`<lr-date-picker view="months" today="2026-07-15"></lr-date-picker>`);
    const resting = outlineOf(el.shadowRoot!.querySelector<HTMLElement>('[part~="view-item-today"]')!);
    const { today, other } = await periodFocusOutlines(el);
    expect(other[0]).to.equal('solid');
    expect(today).to.deep.equal(other);
    expect(today, 'the ring replaces the today outline').to.not.deep.equal(resting);
  });
});

describe('lr-date-picker forced colors', () => {
  it('keeps the focus ring on a focused today period under forced colors', async function () {
    try {
      await setForcedColors('active');
    } catch {
      this.skip();
    }
    try {
      if (!matchMedia('(forced-colors: active)').matches) this.skip();
      const el = await fixture<LyraDatePicker>(html`<lr-date-picker view="months" today="2026-07-15"></lr-date-picker>`);
      const { today, other } = await periodFocusOutlines(el);
      expect(today[0]).to.equal('solid');
      expect(today).to.deep.equal(other);
    } finally {
      await setForcedColors('none');
    }
  });
});

it('ignores delegated events from text nodes, unreadable dates and disabled presets', async () => {
  const el = await fixture<LyraDatePicker>(html`<lr-date-picker value="2024-06-10" min="2024-06-01" max="2024-06-30"
    .presets=${[{ label: 'Old', start: '2000-01-01', end: '2000-01-02' }]} mode="range"></lr-date-picker>`);
  const root = el.shadowRoot!;
  const before = el.value;
  const text = document.createTextNode('x');
  root.querySelector('[part~="day"]')!.append(text);
  for (const type of ['click', 'focus', 'pointerenter', 'pointerleave']) text.dispatchEvent(new Event(type, { bubbles: true }));
  text.remove();
  const cell = day(el, '2024-06-12');
  cell.dataset['date'] = 'nope';
  cell.click();
  expect(el.value).to.equal(before);
  el.disabled = true;
  await el.updateComplete;
  root.querySelector('[part="preset-button"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  expect(el.value).to.equal(before);
});

it('skips the holes of a sparse weekday list and reads no range from a value that is not an object', () => {
  const sparse: unknown[] = [];
  sparse[2] = 'mon';
  expect([...parseDisabledWeekdays(sparse)]).to.deep.equal([1]);
  expect([dateRangeValue(null, ''), dateRangeValue('2024-01-01', '')]).to.deep.equal(['', '']);
});
