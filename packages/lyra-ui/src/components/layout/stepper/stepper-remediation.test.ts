import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { LyraStepper, type LyraStepItem } from './stepper.class.js';
import type { LyraStep } from './step.class.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { twoFrames } from '../../../../test/frames.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import '../../lr-stepper.js';
import '../../lr-step.js';

const stepsOf = (el: Element): LyraStep[] => [...el.querySelectorAll<LyraStep>('lr-step')];

async function settled(el: LyraStepper): Promise<LyraStep[]> {
  await el.updateComplete;
  const steps = stepsOf(el);
  await waitUntil(() => steps.every((step) => step.position > 0), 'steps numbered');
  await Promise.all(steps.map((step) => step.updateComplete));
  return steps;
}

const flowSteps = html`<lr-step name="a">A</lr-step><lr-step name="b">B</lr-step><lr-step name="c">C</lr-step>`;

/** Emulates a hydrating first render: the browser-only child and width reads run after it. */
class DeferredSeedStepper extends LyraStepper {
  protected override seedFirstRenderState(seed: () => void): void {
    if (this.hasUpdated) return;
    void this.updateComplete.then(seed);
  }
}
customElements.define('deferred-seed-stepper', DeferredSeedStepper);

describe('lr-stepper remediation: data-stepper invokers', () => {
  it('ignores a prevented click, an aria-disabled or inert invoker, and a next/previous naming no stepper', async () => {
    const wrap = await fixture<HTMLElement>(html`<div>
      <div @click=${(event: Event) => event.preventDefault()}>
        <button id="prevented" data-stepper="next flow">Next</button>
      </div>
      <button id="aria-disabled" aria-disabled="true" data-stepper="next flow">Next</button>
      <div inert><button id="inert" data-stepper="next flow">Next</button></div>
      <lr-stepper id="flow">
        <lr-step name="a">A<button id="missing" data-stepper="next missing">Go</button></lr-step>
        <lr-step name="b">B</lr-step>
      </lr-stepper>
    </div>`);
    const el = wrap.querySelector<LyraStepper>('lr-stepper')!;
    await settled(el);
    for (const id of ['prevented', 'aria-disabled', 'inert', 'missing']) {
      wrap.querySelector<HTMLElement>(`#${id}`)!.click();
      expect(el.active, id).to.equal('');
    }
  });

  it('resolves an invoker from another realm after the stepper moves into an iframe', async () => {
    const frame = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
    const frameDocument = frame.contentDocument;
    if (!frameDocument) throw new Error('The iframe document was unavailable.');
    const el = await fixture<LyraStepper>(html`<lr-stepper id="flow">${flowSteps}</lr-stepper>`);
    await settled(el);
    try {
      frameDocument.adoptNode(el);
      frameDocument.body.append(el);
      await el.updateComplete;
      const invoker = frameDocument.createElement('button');
      invoker.setAttribute('data-stepper', 'next flow');
      frameDocument.body.append(invoker);
      invoker.click();
      await waitUntil(() => el.active === 'b', 'the framed invoker drove the stepper');
    } finally {
      el.remove();
    }
  });
});

describe('lr-stepper remediation: child focus', () => {
  it('skips an inert step for the tab stop and restores it when inert is removed', async () => {
    const el = await fixture<LyraStepper>(html`<lr-stepper clickable label="Checkout">
      <lr-step name="a" inert>A</lr-step><lr-step name="b">B</lr-step><lr-step name="c">C</lr-step>
    </lr-stepper>`);
    const steps = await settled(el);
    expect(steps.map((step) => step.tabStop)).to.deep.equal([false, true, false]);
    steps[0]!.removeAttribute('inert');
    await waitUntil(() => steps[0]!.tabStop, 'tab stop returned to the first step');
    expect(steps.map((step) => step.tabStop)).to.deep.equal([true, false, false]);
  });

  it('skips an aria-hidden step for RTL arrow navigation and clicks without renumbering it', async () => {
    const el = await fixture<LyraStepper>(html`<lr-stepper clickable dir="rtl" active="a" label="Checkout">
      <lr-step name="a">A</lr-step><lr-step name="b" aria-hidden="true">B</lr-step><lr-step name="c">C</lr-step>
    </lr-stepper>`);
    const [a, b, c] = (await settled(el)) as [LyraStep, LyraStep, LyraStep];
    await focusByKeyboard(a);
    await sendKeys({ press: 'ArrowLeft' });
    expect(document.activeElement === c).to.equal(true);
    b.click();
    expect(el.active).to.equal('a');
    el.goTo('b');
    await el.updateComplete;
    expect(el.active).to.equal('b');
    expect(b.position).to.equal(2);
    expect([a.tabStop, b.tabStop, c.tabStop]).to.deep.equal([true, false, false]);
    b.setAttribute('aria-hidden', 'false');
    await waitUntil(() => b.tabStop, 'the current step takes the tab stop when exposed');
  });

  it('tracks aria-hidden even while a clickable step is outside the visible sequence', async () => {
    const el = await fixture<LyraStepper>(html`<lr-stepper clickable label="Checkout">${flowSteps}</lr-stepper>`);
    const [a, b, c] = (await settled(el)) as [LyraStep, LyraStep, LyraStep];
    const state = () => [b.matches(':state(clickable)'), b.shadowRoot!.querySelectorAll('button').length];
    expect(state()).to.deep.equal([true, 1]);
    b.hidden = true;
    await waitUntil(() => c.position === 2, 'the hidden step left the sequence');
    await b.updateComplete;
    expect(state()).to.deep.equal([true, 1]);
    expect(b.shadowRoot!.querySelector('button')!.tabIndex).to.equal(-1);
    b.setAttribute('aria-hidden', 'true');
    await waitUntil(() => !b.matches(':state(clickable)'), 'the excluded step lost its button');
    expect(state()).to.deep.equal([false, 0]);
    b.hidden = false;
    await waitUntil(() => c.position === 3, 'the step returned to the sequence');
    expect(state()).to.deep.equal([false, 0]);
    b.removeAttribute('aria-hidden');
    await waitUntil(() => b.matches(':state(clickable)'), 'the exposed step is clickable again');
    expect(state()).to.deep.equal([true, 1]);
    expect(a.tabStop).to.equal(true);
  });

  it('holds focus on the stepper when its last available step becomes aria-hidden', async () => {
    const el = await fixture<LyraStepper>(html`<lr-stepper clickable active="a" label="Checkout">
      <lr-step name="a">A</lr-step><lr-step name="b" inert>B</lr-step><lr-step name="c" disabled>C</lr-step>
    </lr-stepper>`);
    const steps = await settled(el);
    const current = steps[0]!;
    await focusByKeyboard(current);
    current.setAttribute('aria-hidden', 'true');
    await waitUntil(() => el.shadowRoot!.activeElement?.getAttribute('part') === 'stepper', 'focus held on navigation');
    expect(steps.some((step) => step.tabStop)).to.equal(false);
    expect(current.shadowRoot!.querySelectorAll('button').length).to.equal(0);
    current.removeAttribute('aria-hidden');
    await waitUntil(() => current.tabStop, 'tab stop restored after reveal');
    steps[1]!.click();
    expect(el.active).to.equal('a');
  });

  it('moves focus to the tab stop when the focused step is removed or disabled', async () => {
    const el = await fixture<LyraStepper>(html`<lr-stepper clickable label="Checkout">${flowSteps}</lr-stepper>`);
    const [a, b, c] = (await settled(el)) as [LyraStep, LyraStep, LyraStep];
    await focusByKeyboard(b);
    expect(document.activeElement === b, 'b focused').to.equal(true);
    b.remove();
    await waitUntil(() => document.activeElement === a, 'focus repaired after removal');
    await focusByKeyboard(c);
    expect(document.activeElement === c, 'c focused').to.equal(true);
    c.disabled = true;
    await waitUntil(() => document.activeElement === a, 'focus repaired after disabling');
  });
});

describe('lr-stepper remediation: orientation', () => {
  it('falls back to the declared defaults for unsupported axis attributes', async () => {
    const el = await fixture<LyraStepper>(html`<lr-stepper
      orientation="sideways"
      narrow-orientation="diagonal"
      orientation-breakpoint="99999px"
      orientation-breakpoint-basis="bogus"
    >${flowSteps}</lr-stepper>`);
    await settled(el);
    expect([el.orientation, el.narrowOrientation, el.orientationBreakpointBasis]).to.deep.equal([
      'horizontal',
      'vertical',
      'container',
    ]);
    expect([el.effectiveOrientation, el.getAttribute('data-effective-orientation')]).to.deep.equal(['vertical', 'vertical']);
  });

  it('keeps its axis and reports nothing while a hidden ancestor collapses it to zero width', async () => {
    const steps: LyraStepItem[] = [
      { stepId: 'a', label: 'Account', state: 'current' },
      { stepId: 'b', label: 'Billing', state: 'pending' },
    ];
    const wrap = await fixture<HTMLElement>(html`<div style="inline-size: 800px">
      <lr-stepper orientation-breakpoint="600px" .steps=${steps}></lr-stepper>
    </div>`);
    const el = wrap.querySelector<LyraStepper>('lr-stepper')!;
    await el.updateComplete;
    await twoFrames();
    expect(el.effectiveOrientation).to.equal('horizontal');
    const reported: string[] = [];
    el.addEventListener('lr-stepper-orientation-change', (event) => reported.push(event.detail.orientation));
    wrap.style.display = 'none';
    await twoFrames();
    await twoFrames();
    expect(el.effectiveOrientation, 'while hidden').to.equal('horizontal');
    wrap.style.display = '';
    await twoFrames();
    await twoFrames();
    expect(reported).to.deep.equal([]);
  });

  it('does not report the first child-derived axis when that read runs after the first render', async () => {
    const wrap = await fixture<HTMLElement>(html`<div style="inline-size: 160px"></div>`);
    const el = document.createElement('deferred-seed-stepper') as LyraStepper;
    el.setAttribute('orientation', 'auto');
    el.style.fontSize = '16px';
    el.innerHTML = '<lr-step name="a">A</lr-step><lr-step name="b">B</lr-step><lr-step name="c">C</lr-step>';
    const reported: string[] = [];
    el.addEventListener('lr-stepper-orientation-change', (event) => reported.push(event.detail.orientation));
    wrap.append(el);
    await waitUntil(() => el.effectiveOrientation === 'vertical', 'stacked');
    await twoFrames();
    expect(reported).to.deep.equal([]);
  });
});

describe('lr-stepper remediation: naming and description', () => {
  it('ignores a whitespace-only aria-label and follows later host aria-describedby changes', async () => {
    const root = await fixture<HTMLElement>(html`<div>
      <p id="first-note">First</p>
      <p id="second-note">Second</p>
      <lr-stepper aria-label="   " aria-describedby="first-note">${flowSteps}</lr-stepper>
    </div>`);
    const el = root.querySelector<LyraStepper>('lr-stepper')!;
    await settled(el);
    expect(el.shadowRoot!.querySelector('[part="stepper"]')!.getAttribute('aria-label')).to.equal('Steps');
    const base = el.shadowRoot!.querySelector('[part~="base"]') as HTMLElement & {
      ariaDescribedByElements?: Element[] | null;
    };
    if (!Reflect.has(base, 'ariaDescribedByElements')) return;
    const describedIds = () => (base.ariaDescribedByElements ?? []).map((element) => element.id).join(' ');
    expect(describedIds()).to.equal('first-note');
    el.setAttribute('aria-describedby', 'second-note');
    await waitUntil(() => describedIds() === 'second-note', 'description followed the host');
  });

  it('keeps the overflow fade off an overflowing strip under forced colors', async function () {
    await setForcedColors('active');
    try {
      if (!matchMedia('(forced-colors: active)').matches) this.skip();
      const steps: LyraStepItem[] = ['Account', 'Billing', 'Shipping', 'Review', 'Confirm'].map((label, index) => ({
        stepId: label.toLowerCase(),
        label,
        state: index === 0 ? 'current' : 'pending',
      }));
      const el = await fixture<LyraStepper>(html`<lr-stepper style="max-inline-size: 90px" .steps=${steps}></lr-stepper>`);
      const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
      await waitUntil(() => base.hasAttribute('data-scroll-overflow'), 'overflowing');
      const computed = getComputedStyle(base);
      expect(computed.getPropertyValue('mask-image') || computed.getPropertyValue('-webkit-mask-image')).to.equal('none');
    } finally {
      await setForcedColors('none');
    }
  });
});
