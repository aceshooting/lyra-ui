import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-stepper.js';
import '../../lr-step.js';
import type { LyraStepper } from '../../lr-stepper.js';
import type { LyraStep } from '../../lr-step.js';

describe('lr-step focus() and blur()', () => {
  it('forwards focus() to its button, including before the first render, and blur() releases it', async () => {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    const stepper = document.createElement('lr-stepper') as LyraStepper;
    stepper.clickable = true;
    stepper.label = 'Checkout';
    const step = document.createElement('lr-step') as LyraStep;
    step.name = 'cart';
    step.textContent = 'Cart';
    stepper.append(step);
    host.append(stepper);
    step.focus();
    await step.updateComplete;
    await Promise.resolve();
    const button = step.shadowRoot!.querySelector('[part="button"]');
    expect(button !== null, 'button rendered').to.equal(true);
    expect(step.shadowRoot!.activeElement === button, 'button focused').to.equal(true);
    step.blur();
    expect(step.shadowRoot!.activeElement === null, 'blurred').to.equal(true);
  });
});

describe('lr-step neutral variant', () => {
  it('paints a completed neutral marker from the neutral normal fill, not the brand', async () => {
    const stepper = await fixture<LyraStepper>(html`<lr-stepper label="Checkout" active="pay">
      <lr-step name="cart" completed variant="neutral">Cart</lr-step>
      <lr-step name="ship" completed>Shipping</lr-step>
      <lr-step name="pay">Pay</lr-step>
    </lr-stepper>`);
    const [neutral, brand] = [...stepper.querySelectorAll<LyraStep>('lr-step')];
    await neutral!.updateComplete;
    const marker = (step: LyraStep) => getComputedStyle(step.shadowRoot!.querySelector('[part="marker"]')!);
    const probe = document.createElement('span');
    probe.style.backgroundColor = 'var(--lr-color-neutral-fill-normal)';
    document.body.append(probe);
    const neutralFill = getComputedStyle(probe).backgroundColor;
    probe.remove();
    expect(marker(neutral!).backgroundColor).to.equal(neutralFill);
    expect(marker(neutral!).backgroundColor).to.not.equal(marker(brand!).backgroundColor);
  });
});

describe('lr-step localized status', () => {
  it('a .strings override reaches the status text', async () => {
    const stepper = await fixture<LyraStepper>(html`<lr-stepper label="Checkout" active="cart">
      <lr-step name="cart">Cart</lr-step>
      <lr-step name="pay" .strings=${{ stepperStatePending: 'Pas commencé' }}>Pay</lr-step>
    </lr-stepper>`);
    const pay = stepper.querySelectorAll<LyraStep>('lr-step')[1]!;
    await pay.updateComplete;
    expect(pay.shadowRoot!.querySelector('[part="status"]')!.textContent!.trim()).to.equal('Pas commencé');
  });
});
