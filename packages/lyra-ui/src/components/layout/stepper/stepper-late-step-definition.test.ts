import { expect, fixture, html } from '@open-wc/testing';
import type { LyraStepper } from './stepper.class.js';
import { twoFrames } from '../../../../test/frames.js';
// Deliberately registers only the stepper: lr-step stays undefined in this file.
import '../../lr-stepper.js';

describe('lr-stepper with lr-step not yet defined', () => {
  it('survives hiding the step that holds focus', async () => {
    expect(customElements.get('lr-step') === undefined, 'lr-step starts undefined').to.equal(true);
    const errors: string[] = [];
    const record = (event: ErrorEvent) => errors.push(String(event.message));
    window.addEventListener('error', record);
    try {
      const el = await fixture<LyraStepper>(html`<lr-stepper clickable label="Checkout">
        <lr-step name="cart">Cart</lr-step>
        <lr-step name="ship">Shipping <button id="edit">Edit</button></lr-step>
      </lr-stepper>`);
      await el.updateComplete;
      el.querySelector<HTMLElement>('#edit')!.focus();
      el.querySelectorAll<HTMLElement>('lr-step')[1]!.hidden = true;
      await twoFrames();
      expect(errors).to.deep.equal([]);
    } finally {
      window.removeEventListener('error', record);
    }
  });
});
