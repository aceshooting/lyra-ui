import { expect, fixture, html } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-number-input.js';
import '../../lr-input.js';
import '../../lr-token-input.js';
import '../../lr-signature-pad.js';
import '../../lr-segmented.js';
import '../../lr-swatch-picker.js';

describe('focus handoff after form actions', () => {
  const cases = [
    { field: html`<lr-number-input value="1"></lr-number-input>`, part: 'stepper-increment', event: 'lr-change' },
    { field: html`<lr-token-input with-clear .value=${['alpha']}></lr-token-input>`, part: 'clear-button', event: 'lr-clear' },
    { field: html`<lr-signature-pad .strokes=${[[[0, 0], [1, 1]]]}></lr-signature-pad>`, part: 'clear-button', event: 'lr-clear' },
    { field: html`<lr-swatch-picker .items=${[{ value: 'r', label: 'Red', color: 'red' }, { value: 'b', label: 'Blue', color: 'blue' }]}></lr-swatch-picker>`, part: 'swatch', event: 'lr-activate' },
    { field: html`<lr-segmented .items=${[{ value: 'a', label: 'A' }, { value: 'b', label: 'B' }]}></lr-segmented>`, part: 'segment', event: 'lr-activate' },
  ];
  for (const { field, part, event } of cases) {
    it(`preserves the listener's destination after ${event} on ${part}`, async () => {
      const row = await fixture<HTMLElement>(html`<div>${field}<lr-input label="Next"></lr-input></div>`);
      const owner = row.firstElementChild!;
      const destination = row.querySelector('lr-input')!;
      const control = owner.shadowRoot!.querySelector<HTMLButtonElement>(`[part~="${part}"]`)!;
      await focusByKeyboard(control);
      owner.addEventListener(event, () => destination.focus(), { once: true });
      if (part === 'segment' || part === 'swatch') await sendKeys({ press: 'ArrowRight' });
      else control.click();
      expect(document.activeElement === destination).to.equal(true);
    });
  }
});
