import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraStepper } from './stepper.class.js';
import { twoFrames } from '../../../../test/frames.js';
// Deliberately registers only the stepper: lr-step stays undefined until the final upgrade test.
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

  it('reads name, completed, disabled, loading and variant attributes from un-upgraded steps', async () => {
    expect(customElements.get('lr-step') === undefined, 'lr-step is still undefined').to.equal(true);
    const el = await fixture<LyraStepper>(html`<lr-stepper clickable linear active="cart" label="Checkout">
      <lr-step name="cart" completed variant="danger">Cart</lr-step>
      <lr-step name="ship" disabled>Shipping</lr-step>
      <lr-step name="pay" loading>Payment</lr-step>
    </lr-stepper>`);
    await el.updateComplete;
    type UnupgradedStep = HTMLElement & {
      active?: boolean;
      locked?: boolean;
      connectorStartVariant?: string;
    };
    const steps = [...el.querySelectorAll<UnupgradedStep>('lr-step')];
    expect(el.active).to.equal('cart');
    expect(steps[0]!.active).to.equal(true);
    expect(steps[1]!.connectorStartVariant).to.equal('danger');
    expect(steps[2]!.locked).to.equal(true);
    expect(el.matches(':state(loading)')).to.equal(true);
    // Disabled middle step cannot be targeted directly, and linear boundary stops at the first incomplete step.
    el.goTo('ship');
    expect(el.active).to.equal('cart');
    el.next();
    expect(el.active, 'next() does not activate a disabled step').to.equal('cart');
    el.linear = false;
    await el.updateComplete;
    el.goTo('pay');
    expect(el.active).to.equal('pay');
  });

  it('re-syncs child steps automatically once lr-step upgrades', async () => {
    expect(customElements.get('lr-step') === undefined, 'lr-step is still undefined before import').to.equal(true);
    const el = await fixture<LyraStepper>(html`<lr-stepper clickable active="ship" label="Checkout">
      <lr-step name="cart" completed variant="success">Cart</lr-step>
      <lr-step name="ship">Shipping</lr-step>
    </lr-stepper>`);
    await el.updateComplete;
    const [, ship] = [...el.querySelectorAll<HTMLElement & { active?: boolean; connectorStartVariant?: string }>('lr-step')];
    expect(ship!.active).to.equal(true);
    expect(ship!.connectorStartVariant).to.equal('success');
    await import('../../lr-step.js');
    await waitUntil(() => ship!.shadowRoot !== null, 'lr-step upgrades');
    await el.updateComplete;
    expect(el.active).to.equal('ship');
    expect(ship!.shadowRoot!.querySelector('[aria-current="step"]') !== null).to.equal(true);
  });
});
