import { expect, fixture, html } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-time-input.js';
import type { LyraTimeInput } from './time-input.class.js';

const segment = (el: LyraTimeInput, name: string): HTMLElement =>
  el.shadowRoot!.querySelector<HTMLElement>(`[data-segment="${name}"]`)!;
const focusedSegment = (el: LyraTimeInput): string | null =>
  el.shadowRoot!.activeElement?.getAttribute('data-segment') ?? null;
const key = (target: Element, value: string): void => {
  target.dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true, composed: true, cancelable: true }));
};

expectLocaleFallback('ko', [
  'timeInputDayPeriod', 'timeInputHour', 'timeInputMinute', 'timeInputSecond', 'timeInputLabel', 'timeInputOpen',
  'timeInputPopup', 'timeInputEmptySegment', 'timeInputInvalid', 'fieldRequired', 'clearEntry',
]);

describe('lr-time-input segment navigation and localized periods', () => {
  it('moves between segments with both horizontal arrows in rendered order', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input label="Start" hour-format="24" value="09:30"></lr-time-input>`);
    await focusByKeyboard(segment(el, 'minute'));
    await sendKeys({ press: 'ArrowLeft' });
    await el.updateComplete;
    expect(focusedSegment(el)).to.equal('hour');
    await sendKeys({ press: 'ArrowLeft' });
    expect(focusedSegment(el), 'the first segment is a boundary').to.equal('hour');
    await sendKeys({ press: 'ArrowRight' });
    expect(focusedSegment(el)).to.equal('minute');
    expect(el.value, 'navigation never edits the value').to.equal('09:30');
  });

  it('names midnight and noon bounds with hour 12 in a 12-hour constraint message', async () => {
    const el = await fixture<LyraTimeInput>(html`
      <lr-time-input label="Start" locale="en-US" hour-format="12" min="00:30" value="00:10"></lr-time-input>
    `);
    expect(el.validity.rangeUnderflow).to.equal(true);
    expect(el.validationMessage).to.include('12:30');
    expect(el.validationMessage).not.to.include('0:30 ');

    el.min = '';
    el.max = '12:15';
    el.value = '13:00';
    await el.updateComplete;
    expect(el.validity.rangeOverflow).to.equal(true);
    expect(el.validationMessage).to.include('12:15');
  });

  it('ignores a typed period initial that both localized labels share', async () => {
    const el = await fixture<LyraTimeInput>(html`
      <lr-time-input label="Start" locale="ko" hour-format="12" value="09:30"></lr-time-input>
    `);
    const period = segment(el, 'dayPeriod');
    const labels = new Intl.DateTimeFormat('ko', { hour: 'numeric', hour12: true }).formatToParts(new Date(2024, 0, 1, 9))
      .find((part) => part.type === 'dayPeriod')!.value;
    const initial = Array.from(labels)[0]!;
    key(period, initial);
    await el.updateComplete;
    expect(el.value, 'an ambiguous initial selects neither period').to.equal('09:30');
    expect(period.getAttribute('aria-valuenow')).to.equal('0');

    key(period, 'p');
    await el.updateComplete;
    expect(el.value, 'the ASCII period shortcut still applies').to.equal('21:30');
  });

  it('re-validates an opening request a show listener made read-only', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input label="Start" hour-format="24" value="10:00"></lr-time-input>`);
    let shows = 0;
    el.addEventListener('lr-show', () => {
      shows += 1;
      el.readonly = true;
    });
    await el.show();
    await el.updateComplete;
    expect([shows, el.open, el.hasAttribute('open')]).to.deep.equal([1, false, false]);

    el.readonly = false;
    await el.updateComplete;
    await el.show();
    expect([shows, el.open]).to.deep.equal([2, false]);
  });

  it('settles a closing request a hide listener already completed by making the field read-only', async () => {
    const el = await fixture<LyraTimeInput>(html`
      <lr-time-input label="Start" hour-format="24" value="10:00" style="--lr-duration-base: 0ms"></lr-time-input>
    `);
    await el.show();
    expect(el.open).to.equal(true);
    let hides = 0;
    el.addEventListener('lr-hide', () => {
      hides += 1;
      el.readonly = true;
    });
    await el.hide();
    await el.updateComplete;
    expect([hides, el.open, el.hasAttribute('open'), el.value]).to.deep.equal([1, false, false, '10:00']);
  });
});
