import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-rubric-form.js';
import type { LyraRubricForm, RubricKey } from '../../lr-rubric-form.js';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';

const base = (el: LyraRubricForm): HTMLElement => el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;

describe('lr-rubric-form interaction and barred validation', () => {
  it('matches user-invalid after reportValidity() when only a custom error holds it invalid', async () => {
    const el = await fixture<LyraRubricForm>(html`<lr-rubric-form
      .keys=${[{ key: 'note', type: 'comment' }] as RubricKey[]}></lr-rubric-form>`);
    el.setCustomValidity('Already annotated');
    expect(el.reportValidity()).to.equal(false);
    await el.updateComplete;
    expect(el.matches(':state(user-invalid)')).to.equal(true);
    expect(base(el).getAttribute('aria-invalid')).to.equal('true');
  });

  it('matches user-valid after reportValidity() on a valid rubric, until a reset', async () => {
    const form = await fixture<HTMLFormElement>(html`<form><lr-rubric-form
      .keys=${[{ key: 'note', type: 'comment' }] as RubricKey[]}></lr-rubric-form></form>`);
    const el = form.querySelector('lr-rubric-form')!;
    await el.updateComplete;
    expect(el.matches(':state(user-valid)')).to.equal(false);
    expect(el.reportValidity()).to.equal(true);
    expect(el.matches(':state(user-valid)')).to.equal(true);
    form.reset();
    expect(el.matches(':state(user-valid)')).to.equal(false);
  });

  it('neither reveals nor exposes validation errors while barred', async () => {
    const el = await fixture<LyraRubricForm>(html`<lr-rubric-form disabled
      .keys=${[{ key: 'accuracy', type: 'score', label: 'Accuracy', required: true, min: 1, max: 5 }] as RubricKey[]}
    ></lr-rubric-form>`);
    el.setCustomValidity('Server rejected');
    el.reportValidity();
    await el.updateComplete;
    expect(el.errors).to.deep.equal({});
    expect(base(el).getAttribute('aria-invalid')).to.equal('false');
    expect(el.shadowRoot!.querySelector<HTMLElement>('[part~="aggregate-error"]')!.hidden).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="field"] [part="error"]') === null).to.equal(true);

    el.setCustomValidity('');
    el.disabled = false;
    await el.updateComplete;
    expect(el.matches(':state(user-invalid)')).to.equal(false);
    expect(el.shadowRoot!.querySelector('[part="field"] [part="error"]') === null).to.equal(true);
    expect(Object.keys(el.errors)).to.deep.equal(['accuracy']);
  });
});

describe('lr-rubric-form score controls', () => {
  it('disables the segmented score group itself, not only its segments', async () => {
    const el = await fixture<LyraRubricForm>(html`<lr-rubric-form
      .keys=${[{ key: 'clarity', type: 'score', min: 0, max: 4 }] as RubricKey[]}></lr-rubric-form>`);
    el.disabled = true;
    await el.updateComplete;
    const segmented = el.shadowRoot!.querySelector<HTMLElement & { disabled: boolean; updateComplete: Promise<boolean> }>('[part="scale"]')!;
    expect(segmented.localName).to.equal('lr-segmented');
    await segmented.updateComplete;
    expect(segmented.disabled).to.equal(true);
    expect(segmented.shadowRoot!.querySelector('[role="radiogroup"]')!.getAttribute('aria-disabled')).to.equal('true');
  });

  it('renders a slider rather than colliding segments for scores beyond the safe-integer range', async () => {
    const el = await fixture<LyraRubricForm>(html`<lr-rubric-form
      .keys=${[{ key: 'huge', type: 'score', min: 2 ** 53, max: 2 ** 53 + 8, step: 1 }] as RubricKey[]}></lr-rubric-form>`);
    expect(el.shadowRoot!.querySelector('[part="scale"]')!.localName).to.equal('lr-slider');
  });
});

describe('lr-rubric-form template whitespace', () => {
  it('renders no template whitespace in its own chrome under a preserving white-space', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`<div><lr-rubric-form skippable has-next
      label="Review" hint="Score each criterion" error-text="Needs attention"
      .keys=${[{ key: 'accuracy', type: 'score', label: 'Accuracy', min: 1, max: 5, step: 0.5 }] as RubricKey[]}
    ></lr-rubric-form></div>`);
    wrapper.style.whiteSpace = 'pre-wrap';
    const el = wrapper.querySelector('lr-rubric-form')!;
    await el.updateComplete;
    expect(renderedTemplateWhitespace(wrapper, { allow: (text) => text.getRootNode() !== el.shadowRoot })).to.deep.equal([]);
  });
});
