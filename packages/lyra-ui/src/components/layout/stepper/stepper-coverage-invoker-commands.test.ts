import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraStepper } from './stepper.class.js';
import type { LyraStep } from './step.class.js';
import '../../lr-stepper.js';
import '../../lr-step.js';

async function settled(el: LyraStepper): Promise<void> {
  await el.updateComplete;
  const steps = [...el.querySelectorAll<LyraStep>('lr-step')];
  await waitUntil(() => steps.every((step) => step.position > 0), 'steps numbered');
  await Promise.all(steps.map((step) => step.updateComplete));
}

describe('lr-stepper data-stepper invoker commands', () => {
  it('ignores blank, unknown, argument-less goto and unowned invokers, and matches commands case-insensitively', async () => {
    const wrap = await fixture<HTMLElement>(html`<div>
      <button id="unowned" data-stepper="next">Next outside</button>
      <lr-stepper label="Checkout">
        <lr-step name="a">A
          <button id="blank" data-stepper="">Blank</button>
          <button id="unknown" data-stepper="jump c">Jump</button>
          <button id="bare-goto" data-stepper="goto">Go</button>
          <button id="mixed-case" data-stepper="GoTo c">Go to C</button>
        </lr-step>
        <lr-step name="b">B</lr-step>
        <lr-step name="c">C</lr-step>
      </lr-stepper>
    </div>`);
    const el = wrap.querySelector<LyraStepper>('lr-stepper')!;
    await settled(el);
    const changes: string[] = [];
    el.addEventListener('lr-step-change', (event) => changes.push(event.detail.name));
    for (const id of ['unowned', 'blank', 'unknown', 'bare-goto']) {
      wrap.querySelector<HTMLElement>(`#${id}`)!.click();
      await el.updateComplete;
      expect(el.active, id).to.equal('');
    }
    expect(changes).to.deep.equal([]);

    wrap.querySelector<HTMLElement>('#mixed-case')!.click();
    await waitUntil(() => changes.length === 1, 'the case-insensitive goto command moved the stepper');
    expect([el.active, changes]).to.deep.equal(['c', ['c']]);
  });
});
