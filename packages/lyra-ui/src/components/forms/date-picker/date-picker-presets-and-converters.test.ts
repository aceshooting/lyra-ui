import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-date-picker.js';
import '../../lr-date-input.js';
import type { LyraDatePicker, LyraDateRangePreset } from './date-picker.class.js';
import type { LyraDateInput } from './date-input.class.js';

describe('lr-date-picker open-bound presets, presetCommit, and reflected converters', () => {
  it('supports per-preset and host openBounds presets without min/max and commits immediately', async () => {
    const allTime: LyraDateRangePreset = { label: 'All time', id: 'all', openBounds: true };
    const sinceJan: LyraDateRangePreset = { label: 'Since Jan 1', start: '2026-01-01', openBounds: true };
    const untilAug: LyraDateRangePreset = { label: 'Up to Aug 19', end: '2026-08-19', openBounds: true };
    const el = await fixture<LyraDatePicker>(html`
      <lr-date-picker
        mode="range"
        value="2026-08-10/2026-08-15"
        .presets=${[allTime, sinceJan, untilAug]}
      ></lr-date-picker>
    `);
    const buttons = () => Array.from(el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="preset-button"]'));
    expect(buttons().map((b) => b.disabled)).to.deep.equal([false, false, false]);

    const changes: string[] = [];
    el.addEventListener('lr-change', (event) => {
      changes.push(event.detail.value);
    });

    buttons()[0]!.click();
    await el.updateComplete;
    expect(el.value).to.equal('');
    expect(el.appliedPreset?.id).to.equal('all');
    expect(buttons()[0]!.getAttribute('aria-pressed')).to.equal('true');
    expect(changes).to.deep.equal(['']);

    buttons()[1]!.click();
    await el.updateComplete;
    expect(el.value).to.equal('2026-01-01/');
    expect(el.selection.from?.getFullYear()).to.equal(2026);
    expect(el.selection.to).to.equal(null);
    expect(buttons()[1]!.getAttribute('aria-pressed')).to.equal('true');

    buttons()[2]!.click();
    await el.updateComplete;
    expect(el.value).to.equal('/2026-08-19');
    expect(el.selection.from).to.equal(null);
    expect(el.selection.to?.getDate()).to.equal(19);
    expect(buttons()[2]!.getAttribute('aria-pressed')).to.equal('true');
    expect(changes).to.deep.equal(['', '2026-01-01/', '/2026-08-19']);
  });

  it('enables plain unbounded presets when allow-open-bounds is set on the host', async () => {
    const el = await fixture<LyraDatePicker>(html`
      <lr-date-picker
        mode="range"
        allow-open-bounds
        value="2026-08-10/2026-08-15"
        .presets=${[{ label: 'All time' }]}
      ></lr-date-picker>
    `);
    const button = el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="preset-button"]')!;
    expect(button.disabled).to.equal(false);
    button.click();
    await el.updateComplete;
    expect(el.value).to.equal('');
    expect(el.appliedPreset?.label).to.equal('All time');
  });

  it('stages preset edits without firing change when preset-commit="staged"', async () => {
    const el = await fixture<LyraDatePicker>(html`
      <lr-date-picker
        mode="range"
        preset-commit="staged"
        .presets=${[{ label: 'Week', start: '2026-08-10', end: '2026-08-16' }]}
      ></lr-date-picker>
    `);
    let inputCount = 0;
    let changeCount = 0;
    el.addEventListener('lr-input', () => { inputCount++; });
    el.addEventListener('lr-change', () => { changeCount++; });

    el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="preset-button"]')!.click();
    await el.updateComplete;

    expect(el.value).to.equal('2026-08-10/2026-08-16');
    expect(el.appliedPreset?.label).to.equal('Week');
    expect(inputCount).to.equal(1);
    expect(changeCount).to.equal(0);
  });

  it('normalizes reflected closed-set attributes on removal or invalid writes', async () => {
    const el = await fixture<LyraDatePicker>(html`
      <lr-date-picker size="l" frame="plain" first-day-of-week="mon" preset-commit="staged"></lr-date-picker>
    `);
    el.removeAttribute('size');
    el.removeAttribute('frame');
    el.removeAttribute('first-day-of-week');
    el.removeAttribute('preset-commit');
    await el.updateComplete;

    expect(el.size).to.equal('m');
    expect(el.frame).to.equal('card');
    expect(el.firstDayOfWeek).to.equal('auto');
    expect(el.presetCommit).to.equal('immediate');

    el.setAttribute('frame', 'bogus');
    el.setAttribute('first-day-of-week', 'funday');
    el.setAttribute('preset-commit', 'bogus');
    await el.updateComplete;

    expect(el.frame).to.equal('card');
    expect(el.firstDayOfWeek).to.equal('auto');
    expect(el.presetCommit).to.equal('immediate');
  });
});

describe('lr-date-input open-bound presets, live input sync, range validation messages, and converters', () => {
  it('forwards open-bound presets and preset-commit through the popup calendar', async () => {
    const el = await fixture<LyraDateInput>(html`
      <lr-date-input
        mode="range"
        open
        allow-open-bounds
        date-format="YYYY-MM-DD"
        value="2026-08-10/2026-08-15"
        .presets=${[
          { label: 'All time' },
          { label: 'Since Jan 1', start: '2026-01-01' },
        ]}
      ></lr-date-input>
    `);
    await el.updateComplete;
    const picker = el.shadowRoot!.querySelector<LyraDatePicker>('[part="date-picker"]')!;
    await picker.updateComplete;

    const buttons = Array.from(picker.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="preset-button"]'));
    expect(buttons.length).to.equal(2);
    expect(buttons[1]!.disabled).to.equal(false);

    buttons[1]!.click();
    await el.updateComplete;

    expect(el.value).to.equal('2026-01-01/');
    expect(el.appliedPreset?.label).to.equal('Since Jan 1');
    expect(el.input!.value).to.equal('2026-01-01 –');
    expect(el.open).to.equal(false);
  });

  it('keeps popup open when preset-commit="staged"', async () => {
    const el = await fixture<LyraDateInput>(html`
      <lr-date-input
        mode="range"
        open
        preset-commit="staged"
        .presets=${[{ label: 'Week', start: '2026-08-10', end: '2026-08-16' }]}
      ></lr-date-input>
    `);
    await el.updateComplete;
    const picker = el.shadowRoot!.querySelector<LyraDatePicker>('[part="date-picker"]')!;
    await picker.updateComplete;

    let changes = 0;
    el.addEventListener('lr-change', () => { changes++; });

    picker.shadowRoot!.querySelector<HTMLButtonElement>('[part~="preset-button"]')!.click();
    await el.updateComplete;

    expect(el.value).to.equal('2026-08-10/2026-08-16');
    expect(el.appliedPreset?.label).to.equal('Week');
    expect(changes).to.equal(0);
    expect(el.open).to.equal(true);
  });

  it('reverts rejected input synchronously when fieldset disables in the same task', async () => {
    const fieldset = await fixture<HTMLFieldSetElement>(html`
      <fieldset>
        <lr-date-input date-format="YYYY-MM-DD" value="2026-08-10"></lr-date-input>
      </fieldset>
    `);
    const el = fieldset.querySelector('lr-date-input') as LyraDateInput;
    await el.updateComplete;

    const native = el.input!;
    fieldset.disabled = true;
    native.value = '2026-09-01';
    native.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    await el.updateComplete;

    expect(native.value).to.equal('2026-08-10');
    expect(el.value).to.equal('2026-08-10');
  });

  it('reports specific localized range duration messages for minRange and maxRange violations', async () => {
    const short = await fixture<LyraDateInput>(html`
      <lr-date-input mode="range" locale="en" min-range="3" value="2026-06-01/2026-06-02"></lr-date-input>
    `);
    expect(short.validity.rangeUnderflow).to.equal(true);
    expect(short.validationMessage).to.include('3');
    expect(short.validationMessage).to.not.equal('Enter a valid date.');

    const long = await fixture<LyraDateInput>(html`
      <lr-date-input mode="range" locale="en" max-range="5" value="2026-06-01/2026-06-10"></lr-date-input>
    `);
    expect(long.validity.rangeOverflow).to.equal(true);
    expect(long.validationMessage).to.include('5');
    expect(long.validationMessage).to.not.equal('Enter a valid date.');
  });

  it('normalizes reflected closed-set attributes on lr-date-input', async () => {
    const el = await fixture<LyraDateInput>(html`
      <lr-date-input
        size="l"
        label-display="hidden"
        label-placement="start"
        first-day-of-week="mon"
        preset-commit="staged"
      ></lr-date-input>
    `);
    el.removeAttribute('size');
    el.removeAttribute('label-display');
    el.removeAttribute('label-placement');
    el.removeAttribute('first-day-of-week');
    el.removeAttribute('preset-commit');
    await el.updateComplete;

    expect(el.size).to.equal('m');
    expect(el.labelDisplay).to.equal('visible');
    expect(el.labelPlacement).to.equal('top');
    expect(el.firstDayOfWeek).to.equal('auto');
    expect(el.presetCommit).to.equal('immediate');
  });
});

it('refuses an open-bound preset on a disabled day, before or while it is being requested', async () => {
  const presets: LyraDateRangePreset[] = [
    { label: 'From', start: '2026-01-05', openBounds: true }, { label: 'Until', end: '2026-01-20', openBounds: true },
  ];
  const el = await fixture<LyraDatePicker>(html`<lr-date-picker mode="range" value="2026-01-10/2026-01-12"
    .presets=${presets}></lr-date-picker>`);
  const buttons = () => [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part~="preset-button"]')];
  const reactions: Array<() => void> = [
    () => { el.disabledDates = ['2026-01-05', '2026-01-20']; },
    () => { el.min = '2026-02-01'; el.max = '2026-01-01'; },
  ];
  for (const react of reactions) {
    for (const index of [0, 1]) {
      el.addEventListener('lr-change-request', react, { once: true });
      buttons()[index]!.click();
      expect(el.value).to.equal('2026-01-10/2026-01-12');
      await el.updateComplete;
      expect(buttons().map((button) => button.disabled)).to.deep.equal([true, true]);
      el.disabledDates = [];
      el.min = el.max = '';
      await el.updateComplete;
    }
  }
});
