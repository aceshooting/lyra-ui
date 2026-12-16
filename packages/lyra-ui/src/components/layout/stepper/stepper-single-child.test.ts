import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-stepper.js';
import '../../lr-step.js';
import type { LyraStepper } from './stepper.class.js';

const press = (target: Element, key: string): boolean => {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true });
  target.dispatchEvent(event);
  return event.defaultPrevented;
};

it('claims only movement keys that come from its own steps', async () => {
  const el = await fixture<LyraStepper>(html`<lr-stepper orientation="auto" clickable style="inline-size:80px"><lr-step name="only">Only step</lr-step><span slot="other">Note</span></lr-stepper>`);
  await el.updateComplete;
  const step = el.querySelector('lr-step')!;
  expect(press(step, 'x')).to.equal(false);
  expect(press(el.querySelector('span')!, 'ArrowRight')).to.equal(false);
  step.addEventListener('keydown', (event) => event.preventDefault(), { once: true });
  press(step, 'End');
  expect(el.active).to.equal('');
  el.clickable = false;
  await el.updateComplete;
  expect(press(step, 'End')).to.equal(false);
});
