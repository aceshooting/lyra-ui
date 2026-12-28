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

  for (const [outer, inner] of [['closed', undefined], ['open', undefined], ['closed', 'open'], ['open', 'closed']] as const) {
    it(`moves one step per click in ${inner ? `an ${inner} root inside ` : ''}a root with mode ${outer}`, async () => {
      const wrap = await fixture<HTMLElement>(html`<div data-stepper="next elsewhere"><div></div></div>`);
      let root = wrap.firstElementChild!.attachShadow({ mode: outer });
      if (inner) root = root.appendChild(document.createElement('div')).attachShadow({ mode: inner });
      root.innerHTML = `<button data-stepper="next wizard">Next</button><lr-stepper id="wizard" active="a">
        <lr-step name="a">A</lr-step><lr-step name="b">B</lr-step><lr-step name="c">C</lr-step></lr-stepper>`;
      const el = root.querySelector<LyraStepper>('lr-stepper')!;
      await settled(el);
      root.querySelector('button')!.click();
      expect(el.active).to.equal('b');
    });
  }

  it('listens to the document only while connected', async () => {
    const el = await fixture<LyraStepper>(html`<lr-stepper><lr-step name="a">A</lr-step></lr-stepper>`);
    await settled(el);
    el.remove();
    const added: string[] = [];
    const original = document.addEventListener;
    document.addEventListener = function (this: Document, ...args: Parameters<Document['addEventListener']>) {
      added.push(args[0]);
      return original.apply(this, args);
    } as typeof document.addEventListener;
    try {
      el.label = 'Changed';
      await el.updateComplete;
      expect(added.filter((type) => type === 'click')).to.deep.equal([]);
    } finally {
      document.addEventListener = original;
    }
  });
});
