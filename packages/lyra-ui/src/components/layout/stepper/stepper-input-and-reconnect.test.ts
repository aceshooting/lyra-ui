import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import type { LyraStepper, LyraStepItem } from './stepper.class.js';
import '../../lr-stepper.js';
import '../../lr-step.js';

const validSteps: LyraStepItem[] = [
  { stepId: 'review', label: 'Review', state: 'current' },
  { stepId: 'submit', label: 'Submit', state: 'pending' },
];

const stepButtons = (el: LyraStepper): HTMLElement[] => [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="step"]')];

function press(target: EventTarget, key: string): KeyboardEvent {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true });
  target.dispatchEvent(event);
  return event;
}

describe('lr-stepper input normalization', () => {
  it('treats a non-array steps value as an empty list', async () => {
    const el = await fixture<LyraStepper>(html`<lr-stepper .steps=${validSteps}></lr-stepper>`);
    expect(stepButtons(el)).to.have.length(2);
    el.steps = { length: 1, 0: validSteps[0] } as unknown as LyraStepItem[];
    await el.updateComplete;
    expect(el.steps).to.have.length(0);
    expect(stepButtons(el)).to.have.length(0);
  });

  it('skips null and primitive entries while keeping valid neighbours', async () => {
    const el = await fixture<LyraStepper>(html`<lr-stepper></lr-stepper>`);
    el.steps = [null, 'review', 3, validSteps[0], undefined, validSteps[1]] as unknown as LyraStepItem[];
    await el.updateComplete;
    expect(el.steps.map((step) => step.stepId)).to.deep.equal(['review', 'submit']);
    expect(stepButtons(el).map((step) => step.dataset['stepId'])).to.deep.equal(['review', 'submit']);
  });
});

describe('lr-stepper keyboard edges', () => {
  it('ignores navigation keys when every step is disabled', async () => {
    const el = await fixture<LyraStepper>(html`<lr-stepper
      .steps=${validSteps.map((step) => ({ ...step, disabled: true }))}
    ></lr-stepper>`);
    const event = press(stepButtons(el)[0]!, 'ArrowRight');
    expect(event.defaultPrevented).to.equal(false);
  });

  it('leaves an unrelated key to the page', async () => {
    const el = await fixture<LyraStepper>(html`<lr-stepper .steps=${validSteps}></lr-stepper>`);
    const first = stepButtons(el)[0]!;
    first.focus();
    const event = press(first, 'x');
    expect(event.defaultPrevented).to.equal(false);
    expect(el.shadowRoot!.activeElement === first).to.equal(true);
  });
});

describe('lr-stepper reconnect', () => {
  it('re-measures its container on reconnect so a width change while detached flips orientation', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div style="inline-size: 300px">
      <lr-stepper orientation-breakpoint="500" narrow-orientation="vertical" .steps=${validSteps}></lr-stepper>
    </div>`);
    const el = wrapper.querySelector<LyraStepper>('lr-stepper')!;
    await waitUntil(() => el.effectiveOrientation === 'vertical', 'a narrow container stacks the steps');
    el.remove();
    wrapper.style.inlineSize = '800px';
    wrapper.append(el);
    await waitUntil(() => el.effectiveOrientation === 'horizontal', 'the reconnected stepper observes its wider container');
    expect(el.getAttribute('orientation')).to.equal('horizontal');
  });
});

describe('lr-stepper steps that changed before their render', () => {
  const steps: LyraStepItem[] = [{ stepId: 'a', label: 'A', state: 'current' }, { stepId: 'b', label: 'B', state: 'pending' }];
  for (const [name, type, second] of [
    ['a click on a step that was just disabled', 'click', { ...steps[1]!, disabled: true }],
    ['a click on a step that was just replaced', 'click', { ...steps[1]!, stepId: 'c' }],
    ['Enter on a step that was just replaced', 'keydown', { ...steps[1]!, stepId: 'c' }],
  ] as const) {
    it(`ignores ${name}`, async () => {
      const el = await fixture<LyraStepper>(html`<lr-stepper .steps=${steps}></lr-stepper>`);
      const button = el.shadowRoot!.querySelector<HTMLElement>('[data-step-id="b"]')!;
      const selected: string[] = [];
      el.addEventListener('lr-step-select', (event) => selected.push(event.detail.stepId));
      const activate = (): unknown => type === 'click'
        ? button.click()
        : button.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true }));
      button.focus();
      activate();
      expect(selected).to.deep.equal(['b']);
      el.addEventListener(type, () => { el.steps = [steps[0]!, second]; }, { capture: true, once: true });
      activate();
      expect(selected).to.deep.equal(['b']);
    });
  }
});

it('makes a step that leaves its clickable stepper a standalone one, also when the stepper changes in the same task', async () => {
  const wrap = await fixture<HTMLElement>(html`<div><lr-stepper clickable active="a">
    <lr-step name="a">A</lr-step><lr-step name="b">B</lr-step></lr-stepper><div role="list"></div></div>`);
  const stepper = wrap.querySelector('lr-stepper')!;
  const step = wrap.querySelector('lr-step')!;
  await waitUntil(() => step.shadowRoot!.querySelector('button') !== null, 'the step is a button');
  stepper.active = 'b';
  wrap.querySelector('[role="list"]')!.append(step);
  await stepper.updateComplete;
  await nextFrame();
  await step.updateComplete;
  expect(step.shadowRoot!.querySelectorAll('button').length).to.equal(0);
  expect([step.active, step.position, step.getAttribute('aria-current')]).to.deep.equal([false, 0, null]);
  stepper.append(step);
  await waitUntil(() => step.position === 2, 'the stepper owns the step again');
});
