import { expect, fixture, html } from '@open-wc/testing';
import '../components/lr-button.js';
import '../components/lr-currency-picker.js';
import '../components/lr-date-time-input.js';
import '../components/lr-file-input.js';
import '../components/lr-number-input.js';
import '../components/lr-popover.js';
import '../components/lr-select.js';
import '../components/lr-swatch-picker.js';
import type { LyraCurrencyPicker } from '../components/lr-currency-picker.js';
import type { LyraDateTimeInput } from '../components/lr-date-time-input.js';
import type { LyraFileInput } from '../components/lr-file-input.js';
import type { LyraNumberInput } from '../components/lr-number-input.js';
import type { LyraPopover } from '../components/lr-popover.js';
import type { LyraSelect } from '../components/lr-select.js';
import type { LyraSwatchPicker } from '../components/lr-swatch-picker.js';
import { expectLocaleFallback } from '../../test/expected-locale-fallbacks.js';
import { chooseCurrency, chooseFiles, chooseOption, chooseSwatch, closePopover, openPopover, typeIntoControl } from './index.js';

const failure = (work: Promise<unknown>): Promise<string> => work.then(() => 'resolved', (error: unknown) => (error as Error).message);

describe('interaction drivers interrupted while they wait for rendering', () => {
  it('reports a control removed or disabled after the call instead of driving it', async () => {
    const root = await fixture<HTMLElement>(html`<div>
      <lr-select><lr-option value="a">A</lr-option></lr-select>
      <lr-swatch-picker .swatches=${[{ value: '#f00', label: 'Red' }]}></lr-swatch-picker>
      <lr-currency-picker id="removed"></lr-currency-picker>
      <lr-currency-picker id="disabled"></lr-currency-picker>
    </div>`);
    const select = root.querySelector<LyraSelect>('lr-select')!;
    const swatches = root.querySelector<LyraSwatchPicker>('lr-swatch-picker')!;
    const removed = root.querySelector<LyraCurrencyPicker>('#removed')!;
    const disabled = root.querySelector<LyraCurrencyPicker>('#disabled')!;
    const attempts = [chooseOption(select, 'a'), chooseSwatch(swatches, '#f00'), chooseCurrency(removed, 'EUR'), chooseCurrency(disabled, 'EUR')].map(failure);
    select.remove();
    swatches.remove();
    removed.remove();
    disabled.disabled = true;
    expect(await Promise.all(attempts)).to.deep.equal([
      'chooseOption(): the control must be mounted and enabled.',
      'chooseSwatch(): the swatch picker must be mounted and enabled.',
      'chooseCurrency(): the currency picker must be mounted and enabled.',
      'chooseCurrency(): the currency picker is disabled and will not open.',
    ]);
    expect(select.value).to.equal('');
  });

  it('sends no edit events when the native editor rejects the text', async () => {
    const el = await fixture<LyraNumberInput>(html`<lr-number-input></lr-number-input>`);
    let edits = 0;
    el.addEventListener('lr-input', () => { edits += 1; });
    await typeIntoControl(el, 'not a number');
    expect([edits, el.value]).to.deep.equal([0, '']);
    await typeIntoControl(el, '4');
    expect([edits, el.value]).to.deep.equal([1, '4']);
  });

  it('stops before the time when entering the date makes the control read-only', async () => {
    const el = await fixture<LyraDateTimeInput>(html`<lr-date-time-input></lr-date-time-input>`);
    el.addEventListener('input', () => { el.readonly = true; }, { once: true });
    expect(await failure(typeIntoControl(el, '2026-03-04T10:30'))).to.equal('typeIntoControl(): the editor must be mounted, enabled and writable.');
    expect(el.value).to.not.include('10:30');
  });

  it('leaves the time alone when a listener refuses or replaces the date', async () => {
    const el = await fixture<LyraDateTimeInput>(html`<lr-date-time-input value="2026-03-04T10:00"></lr-date-time-input>`);
    let changes = 0;
    el.addEventListener('lr-change', () => { changes += 1; });
    el.addEventListener('beforeinput', (event) => event.preventDefault(), { once: true });
    await typeIntoControl(el, '2026-03-05T13:45');
    expect([el.value, changes]).to.deep.equal(['2026-03-04T10:00', 0]);

    el.addEventListener('input', () => { el.value = '2026-07-01T08:15'; }, { once: true });
    await typeIntoControl(el, '2026-03-05T13:45');
    expect(el.value).to.equal('2026-07-01T08:15');

    await typeIntoControl(el, '2026-03-05T13:45');
    expect(el.value).to.equal('2026-03-05T13:45');
  });

  for (const locale of ['sv-SE', 'fr-CA', 'ja-JP']) {
    expectLocaleFallback(locale, ['chooseDate', 'clear', 'date', 'fieldRequired', 'openCalendar', 'timeInputDayPeriod', 'timeInputEmptySegment',
      'timeInputHour', 'timeInputLabel', 'timeInputMinute', 'timeInputNow', 'timeInputOpen', 'timeInputPopup', 'timeInputSecond']);
  }
  // In the first three the date already reads as it is typed, so only the time is edited.
  for (const lang of ['sv-SE', 'en-CA', 'fr-CA', 'en-US', 'ja-JP']) {
    it(`leaves the time alone when a listener refuses the edit or writes a value first (${lang})`, async () => {
      const el = await fixture<LyraDateTimeInput>(html`<lr-date-time-input lang=${lang} value="2026-03-04T10:00"></lr-date-time-input>`);
      const refuse = (event: Event): void => event.preventDefault();
      el.addEventListener('beforeinput', refuse);
      await typeIntoControl(el, '2026-03-04T13:45');
      expect(el.value).to.equal('2026-03-04T10:00');
      el.removeEventListener('beforeinput', refuse);

      el.addEventListener('beforeinput', () => { el.value = '2026-07-01T08:15'; }, { once: true });
      await typeIntoControl(el, '2026-03-04T13:45');
      expect(el.value).to.equal('2026-07-01T08:15');

      await typeIntoControl(el, '2026-03-04T13:45');
      expect(el.value).to.equal('2026-03-04T13:45');
    });
  }

  it('puts back a files property the test environment had installed', async () => {
    const el = await fixture<LyraFileInput>(html`<lr-file-input without-announcements></lr-file-input>`);
    const native = el.shadowRoot!.querySelector<HTMLInputElement>('input[type="file"]')!;
    const installed = [new File(['x'], 'installed.txt')];
    Object.defineProperty(native, 'files', { configurable: true, value: installed });
    await chooseFiles(el, [new File(['y'], 'chosen.txt')]);
    expect(el.files.map((file) => file.name)).to.deep.equal(['chosen.txt']);
    expect((native.files as unknown) === installed).to.equal(true);
  });

  it('refuses an open popover that was never mounted and accepts one that closes while its trigger renders', async () => {
    const unmounted = document.createElement('lr-popover') as LyraPopover;
    unmounted.open = true;
    expect(await failure(closePopover(unmounted))).to.equal('closePopover(): the popover must be mounted.');

    const el = await fixture<LyraPopover>(html`<lr-popover style="--show-duration: 0ms; --hide-duration: 0ms">
      <lr-button slot="trigger">Open</lr-button><p>Details</p></lr-popover>`);
    await openPopover(el);
    const trigger = el.querySelector('lr-button')!;
    let clicks = 0;
    trigger.addEventListener('click', () => { clicks += 1; });
    Object.defineProperty(trigger, 'updateComplete', { configurable: true, get: () => el.hide() });
    await closePopover(el, { via: 'trigger' });
    expect([el.open, clicks]).to.deep.equal([false, 0]);
  });
});

it('reports a currency picker whose control is gone', async () => {
  const picker = await fixture<LyraCurrencyPicker>(html`<lr-currency-picker></lr-currency-picker>`);
  picker.renderRoot.replaceChildren();
  expect(await failure(chooseCurrency(picker, 'EUR'))).to.equal('chooseCurrency(): the currency picker has not rendered its control yet.');
});
