import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import '../../lr-time-input.js';
import type { LyraTimeInput } from './time-input.class.js';

const segment = (el: LyraTimeInput, name: string): HTMLElement =>
  el.shadowRoot!.querySelector<HTMLElement>(`[data-segment="${name}"]`)!;
const key = (target: Element, value: string, init: KeyboardEventInit = {}): void => {
  target.dispatchEvent(new KeyboardEvent('keydown', { key: value, bubbles: true, composed: true, ...init }));
};
const typeDigits = (el: LyraTimeInput, name: string, digits: string): void => {
  for (const digit of digits) key(segment(el, name), digit);
};
const valueNow = (el: LyraTimeInput, name: string): string | null =>
  segment(el, name).getAttribute('aria-valuenow');

describe('lr-time-input draft and committed value agreement', () => {
  it('fills a newly shown seconds segment from a value typed while seconds were hidden', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="24"></lr-time-input>`);
    typeDigits(el, 'hour', '14');
    typeDigits(el, 'minute', '30');
    expect(el.value).to.equal('14:30');
    el.step = 30;
    await el.updateComplete;
    expect([el.value, valueNow(el, 'second')]).to.deep.equal(['14:30:00', '0']);
    key(segment(el, 'minute'), 'ArrowUp');
    await el.updateComplete;
    expect([el.value, el.validity.badInput]).to.deep.equal(['14:31:00', false]);
  });

  it('keeps the hidden day period in step with 24-hour edits across a 12-hour switch', async () => {
    const typed = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="24"></lr-time-input>`);
    typeDigits(typed, 'hour', '14');
    typeDigits(typed, 'minute', '30');
    typed.hourFormat = '12';
    await typed.updateComplete;
    expect([typed.value, valueNow(typed, 'hour'), valueNow(typed, 'dayPeriod')]).to.deep.equal(['14:30', '2', '1']);

    const edited = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="24" value="14:30"></lr-time-input>`);
    typeDigits(edited, 'hour', '09');
    expect(edited.value).to.equal('09:30');
    edited.hourFormat = '12';
    await edited.updateComplete;
    expect([edited.value, valueNow(edited, 'hour'), valueNow(edited, 'dayPeriod')]).to.deep.equal(['09:30', '9', '0']);
  });

  it('commits the displayed time when a format switch completes a partial draft', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="12" value="14:30"></lr-time-input>`);
    key(segment(el, 'dayPeriod'), 'Backspace');
    await el.updateComplete;
    expect([el.value, el.validity.badInput]).to.deep.equal(['', true]);
    let events = 0;
    el.addEventListener('input', () => events++);
    el.addEventListener('change', () => events++);
    el.hourFormat = '24';
    await el.updateComplete;
    expect([el.value, el.validity.badInput, events]).to.deep.equal(['14:30', false, 0]);
  });
});

describe('lr-time-input picker focus ownership', () => {
  it('keeps one tab stop per column after a selection change follows keyboard roving', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="24" value="10:00"></lr-time-input>`);
    await el.show();
    await el.updateComplete;
    const selected = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-column="hour"][aria-selected="true"]')!;
    const column = selected.closest<HTMLElement>('[role="listbox"]')!;
    selected.focus();
    key(selected, 'ArrowDown');
    await el.updateComplete;
    expect(column.querySelector('[tabindex="0"]')?.getAttribute('data-value')).to.equal('11');
    el.value = '12:00';
    await el.updateComplete;
    const stops = [...column.querySelectorAll('[tabindex="0"]')].map((option) => option.getAttribute('data-value'));
    expect(stops).to.deep.equal(['12']);
    await el.hide();
  });

  it('leaves focus alone when a change listener disables the control or moves focus away', async () => {
    const disabling = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="24" value="10:00"></lr-time-input>`);
    disabling.addEventListener('lr-change', () => { disabling.disabled = true; });
    await disabling.show();
    disabling.shadowRoot!.querySelector<HTMLButtonElement>('[data-column="hour"][data-value="11"]')!.click();
    await disabling.updateComplete;
    await nextFrame();
    expect([disabling.value, disabling.shadowRoot!.activeElement?.getAttribute('data-segment') ?? 'none'])
      .to.deep.equal(['11:00', 'none']);

    const wrapper = await fixture<HTMLDivElement>(html`
      <div><button id="time-input-elsewhere">Elsewhere</button><lr-time-input hour-format="24" value="10:00"></lr-time-input></div>
    `);
    const moving = wrapper.querySelector<LyraTimeInput>('lr-time-input')!;
    const elsewhere = wrapper.querySelector<HTMLButtonElement>('button')!;
    moving.addEventListener('lr-change', () => elsewhere.focus());
    await moving.show();
    moving.shadowRoot!.querySelector<HTMLButtonElement>('[data-column="hour"][data-value="11"]')!.click();
    await moving.updateComplete;
    await nextFrame();
    expect(document.activeElement?.id).to.equal('time-input-elsewhere');
    await moving.hide();
  });
});

describe('lr-time-input picker focus return after a format change', () => {
  it('returns focus to a surviving segment when the segment active before opening was removed', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div><button>Outside</button><lr-time-input hour-format="24" step="30" value="10:00"></lr-time-input></div>
    `);
    const el = wrapper.querySelector<LyraTimeInput>('lr-time-input')!;
    await focusByKeyboard(segment(el, 'second'));
    wrapper.querySelector<HTMLButtonElement>('button')!.focus();
    el.step = 60;
    await el.updateComplete;
    await el.show();
    el.shadowRoot!.querySelector<HTMLButtonElement>('[data-column="minute"][aria-selected="true"]')!.focus();
    await el.hide();
    await el.updateComplete;
    expect(el.shadowRoot!.activeElement?.getAttribute('data-segment')).to.equal('hour');
  });
});

describe('lr-time-input autofill seam', () => {
  it('restores the committed value after a synthetic input event without an inputType', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input value="10:00"></lr-time-input>`);
    const autofill = el.shadowRoot!.querySelector<HTMLInputElement>('input[data-autofill]')!;
    autofill.value = '';
    autofill.dispatchEvent(new Event('input', { bubbles: true }));
    expect([autofill.value, el.value]).to.deep.equal(['10:00', '10:00']);
  });
});

describe('lr-time-input action paint', () => {
  it('eases the Now action and paints its disabled affordance', async () => {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input with-now></lr-time-input>`);
    const now = el.shadowRoot!.querySelector<HTMLElement>('[part="now-button"]')!;
    expect(getComputedStyle(now).transitionProperty).to.contain('background-color');
    el.disabled = true;
    await el.updateComplete;
    const style = getComputedStyle(now);
    expect([style.cursor, style.opacity]).to.deep.equal(['not-allowed', '0.5']);
  });

  it('keeps the forced-colors selection pair on a hovered selected option', async function () {
    const el = await fixture<LyraTimeInput>(html`<lr-time-input hour-format="24" value="10:00"></lr-time-input>`);
    await el.show();
    await el.updateComplete;
    try {
      await setForcedColors('active');
    } catch {
      this.skip();
    }
    try {
      if (!matchMedia('(forced-colors: active)').matches) this.skip();
      const probe = document.createElement('span');
      probe.style.cssText = 'forced-color-adjust: none; background: Highlight';
      el.shadowRoot!.append(probe);
      const highlight = getComputedStyle(probe).backgroundColor;
      probe.remove();
      const selected = el.shadowRoot!.querySelector<HTMLElement>('[data-column="hour"][aria-selected="true"]')!;
      await hoverUntilMatched(selected, 'the pointer reaches the selected option');
      await waitUntil(
        () => getComputedStyle(selected).backgroundColor === highlight,
        'the hovered selected option keeps Highlight',
        { timeout: 3000 },
      );
    } finally {
      await resetMouse();
      await setForcedColors('none');
      await el.hide();
    }
  });
});
