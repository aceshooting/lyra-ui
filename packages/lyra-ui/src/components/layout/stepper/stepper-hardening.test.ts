import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraStepper } from './stepper.class.js';
import type { LyraStep } from './step.class.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import '../../lr-stepper.js';
import '../../lr-step.js';

const stepsOf = (el: Element): LyraStep[] => [...el.querySelectorAll<LyraStep>('lr-step')];
const button = (step: LyraStep): HTMLButtonElement => step.shadowRoot!.querySelector<HTMLButtonElement>('button')!;
const settle = async (el: LyraStepper): Promise<void> => {
  await el.updateComplete;
  await Promise.all(stepsOf(el).map((step) => step.updateComplete));
};
const activeStepName = (): string => (document.activeElement as LyraStep | null)?.name ?? document.activeElement?.localName ?? '';

describe('lr-stepper child-mode focus repair', () => {
  it('moves focus to the tab stop when enabling linear locks the focused step', async () => {
    const el = await fixture<LyraStepper>(html`<lr-stepper clickable>
      <lr-step name="a">A</lr-step><lr-step name="b">B</lr-step><lr-step name="c">C</lr-step>
    </lr-stepper>`);
    await settle(el);
    const [, , c] = stepsOf(el) as [LyraStep, LyraStep, LyraStep];
    await focusByKeyboard(button(c));
    el.linear = true;
    await settle(el);
    await waitUntil(() => activeStepName() === 'a', 'focus did not move to the reachable tab stop', { timeout: 1000 });
    expect(c.locked).to.equal(true);
  });

  it('moves focus once the focused step has locked after an earlier step is un-completed', async () => {
    const el = await fixture<LyraStepper>(html`<lr-stepper clickable linear>
      <lr-step name="a" completed>A</lr-step><lr-step name="b" completed>B</lr-step><lr-step name="c">C</lr-step>
    </lr-stepper>`);
    await settle(el);
    const [a, , c] = stepsOf(el) as [LyraStep, LyraStep, LyraStep];
    await focusByKeyboard(button(c));
    a.completed = false;
    await waitUntil(() => c.locked, 'step did not lock', { timeout: 1000 });
    await settle(el);
    await waitUntil(() => activeStepName() === 'a', 'focus did not move to the reachable tab stop', { timeout: 1000 });
  });
});

describe('lr-stepper next()/previous() read the live children', () => {
  it('next() reaches a step appended in the same turn', async () => {
    const el = await fixture<LyraStepper>(html`<lr-stepper><lr-step name="a">A</lr-step></lr-stepper>`);
    await settle(el);
    const b = document.createElement('lr-step') as LyraStep;
    b.setAttribute('name', 'b');
    b.textContent = 'B';
    el.append(b);
    el.next();
    expect(el.active).to.equal('b');
  });

  it('next() and previous() reach a step un-hidden in the same turn', async () => {
    const el = await fixture<LyraStepper>(html`<lr-stepper>
      <lr-step name="x" hidden>X</lr-step><lr-step name="a">A</lr-step><lr-step name="b" hidden>B</lr-step>
    </lr-stepper>`);
    await settle(el);
    const [x, , b] = stepsOf(el) as [LyraStep, LyraStep, LyraStep];
    expect(el.active === '' || el.active === 'a').to.equal(true);
    b.hidden = false;
    el.next();
    expect(el.active).to.equal('b');
    await settle(el);
    el.active = 'a';
    await settle(el);
    x.hidden = false;
    el.previous();
    expect(el.active).to.equal('x');
  });
});

describe('lr-stepper and lr-step closed-set and string normalization', () => {
  it('normalizes unsupported script writes of the stepper axis properties', async () => {
    const el = await fixture<LyraStepper>(html`<lr-stepper orientation-breakpoint="400"
      ><lr-step name="a">A</lr-step></lr-stepper>`);
    el.orientationBreakpointBasis = 'bogus' as never;
    el.orientation = 'diagonal' as never;
    el.narrowOrientation = 'sideways' as never;
    await el.updateComplete;
    expect([el.orientationBreakpointBasis, el.orientation, el.narrowOrientation]).to.deep.equal(['container', 'horizontal', 'vertical']);
    expect(el.getAttribute('orientation-breakpoint-basis')).to.equal('container');
    expect(el.getAttribute('orientation')).to.equal('horizontal');
  });

  it('restores the empty default when a string attribute is removed', async () => {
    const el = await fixture<LyraStepper>(html`<lr-stepper active="a"
      ><lr-step name="a" custom-states="error">A</lr-step></lr-stepper>`);
    const [a] = stepsOf(el) as [LyraStep];
    el.removeAttribute('active');
    a.removeAttribute('name');
    a.removeAttribute('custom-states');
    expect([el.active, a.name, a.customStates]).to.deep.equal(['', '', '']);
  });

  it('normalizes unsupported script writes of step attention and variant', async () => {
    const el = await fixture<LyraStepper>(html`<lr-stepper><lr-step name="a">A</lr-step></lr-stepper>`);
    const [a] = stepsOf(el) as [LyraStep];
    a.attention = 'bogus' as never;
    a.variant = 'rainbow' as never;
    await a.updateComplete;
    expect([a.attention, a.variant]).to.deep.equal(['none', 'brand']);
    expect(a.shadowRoot!.querySelector('[part="marker"]')!.getAttribute('data-attention')).to.equal('none');
  });
});

describe('lr-stepper child-mode scroll overflow', () => {
  it('neither fades nor adds a scroll tab stop to the child-mode step list', async () => {
    const el = await fixture<LyraStepper>(html`<div style="inline-size: 240px">
      <lr-stepper readonly orientation-breakpoint="10">
        <lr-step name="a" style="min-inline-size: 400px">A</lr-step>
        <lr-step name="b" style="min-inline-size: 400px">B</lr-step>
      </lr-stepper>
    </div>`).then((wrap) => wrap.querySelector<LyraStepper>('lr-stepper')!);
    await settle(el);
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    await el.updateComplete;
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!;
    expect(base.classList.contains('child-steps')).to.equal(true);
    expect(base.scrollWidth > base.clientWidth).to.equal(true);
    expect(base.hasAttribute('tabindex')).to.equal(false);
    expect(base.hasAttribute('data-scroll-overflow')).to.equal(false);
    expect(getComputedStyle(base).maskImage === 'none' || getComputedStyle(base).maskImage === '').to.equal(true);
  });
});

describe('lr-stepper and lr-step template whitespace', () => {
  it('renders no template whitespace under a preserving ancestor', async () => {
    const wrap = await fixture<HTMLElement>(html`<div style="white-space: pre-wrap"><lr-stepper clickable label="Checkout"
      ><lr-step name="a" completed>A<span slot="description">Done</span></lr-step><lr-step name="b">B</lr-step></lr-stepper
      ><lr-stepper readonly></lr-stepper></div>`);
    const [el, data] = wrap.querySelectorAll<LyraStepper>('lr-stepper') as unknown as [LyraStepper, LyraStepper];
    data.steps = [
      { stepId: 'one', label: 'One', state: 'completed' },
      { stepId: 'two', label: 'Two', state: 'current', icon: '*' },
    ];
    await settle(el);
    await data.updateComplete;
    expect(renderedTemplateWhitespace(el.shadowRoot!)).to.deep.equal([]);
    for (const step of stepsOf(el)) expect(renderedTemplateWhitespace(step.shadowRoot!)).to.deep.equal([]);
    expect(renderedTemplateWhitespace(data.shadowRoot!)).to.deep.equal([]);
    data.readonly = false;
    await data.updateComplete;
    expect(renderedTemplateWhitespace(data.shadowRoot!)).to.deep.equal([]);
  });
});

describe('lr-stepper and lr-step closed-set accessors', () => {
  it('repairs unsupported markup, reads back defaults at once and reflects them initially', async () => {
    const bare = await fixture<LyraStepper>(html`<lr-stepper><lr-step name="a">A</lr-step></lr-stepper>`);
    const axis = [['orientation', 'orientation', 'horizontal'], ['orientationBreakpointBasis', 'orientation-breakpoint-basis', 'container'],
      ['narrowOrientation', 'narrow-orientation', 'vertical']] as const;
    const look = [['variant', 'variant', 'brand'], ['attention', 'attention', 'none']] as const;
    const el = await fixture<LyraStepper>(html`<lr-stepper orientation="diagonal" orientation-breakpoint-basis="page"
      narrow-orientation="sideways"><lr-step name="a" variant="rainbow" attention="shake">A</lr-step></lr-stepper>`);
    for (const [clean, repaired, rows] of [[bare, el, axis], [stepsOf(bare)[0]!, stepsOf(el)[0]!, look]] as const) {
      for (const [property, attribute, fallback] of rows) {
        expect(clean.getAttribute(attribute), `${attribute} initially`).to.equal(fallback);
        expect(repaired.getAttribute(attribute), `${attribute} from markup`).to.equal(fallback);
        const loose = repaired as unknown as Record<string, unknown>;
        loose[property] = 'bogus';
        expect(loose[property], `${property} reads back`).to.equal(fallback);
      }
    }
  });
});
