import { aTimeout, expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import type { LyraStepper, LyraStepChangeDetail } from './stepper.class.js';
import type { LyraStep } from './step.class.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-stepper.js';
import '../../lr-step.js';

const stepsOf = (el: Element): LyraStep[] => [...el.querySelectorAll<LyraStep>('lr-step')];

describe('lr-stepper child-mode boundaries', () => {
  it('treats previous() on the first step and next() on the last as silent no-ops', async () => {
    const el = await fixture<LyraStepper>(html`
      <lr-stepper><lr-step name="a">A</lr-step><lr-step name="b">B</lr-step></lr-stepper>
    `);
    await el.updateComplete;
    const requests: string[] = [];
    el.addEventListener('lr-before-step-change', ({ detail }) => requests.push(detail.name));
    el.previous();
    expect(el.active).to.equal('');
    el.goTo('b');
    await el.updateComplete;
    el.next();
    expect(el.active).to.equal('b');
    expect(requests).to.deep.equal(['b']);
  });

  it('reports the initial step as previous for a goTo() issued before the first render', async () => {
    const el = document.createElement('lr-stepper') as LyraStepper;
    el.innerHTML = '<lr-step name="cart">Cart</lr-step><lr-step name="pay">Pay</lr-step>';
    document.body.append(el);
    try {
      const change = oneEvent(el, 'lr-step-change');
      el.goTo('pay');
      const { detail } = (await change) as CustomEvent<LyraStepChangeDetail>;
      expect(detail.name).to.equal('pay');
      expect(detail.previousName).to.equal('cart');
      expect(detail.previousStep === stepsOf(el)[0]).to.equal(true);
    } finally {
      el.remove();
    }
  });

  it('does not move focus into a stepper that stops being clickable while its focused step hides', async () => {
    const el = await fixture<LyraStepper>(html`
      <lr-stepper clickable active="b">
        <lr-step name="a">A</lr-step><lr-step name="b">B</lr-step><lr-step name="c">C</lr-step>
      </lr-stepper>
    `);
    const [, b, c] = stepsOf(el) as [LyraStep, LyraStep, LyraStep];
    await Promise.all(stepsOf(el).map(step => step.updateComplete));
    await focusByKeyboard(b.shadowRoot!.querySelector<HTMLButtonElement>('button')!);
    b.hidden = true;
    el.clickable = false;
    await waitUntil(() => c.active, 'the next visible step becomes current');
    // wait-reason: negative assertion, the deferred focus repair must not run once clickable is off
    await aTimeout(50);
    expect(document.activeElement === c, 'focus moved into a non-interactive stepper').to.equal(false);
  });
});
