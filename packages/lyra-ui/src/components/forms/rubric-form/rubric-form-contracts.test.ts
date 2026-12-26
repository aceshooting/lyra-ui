import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-rubric-form.js';
import type { LyraRubricForm } from '../../lr-rubric-form.js';
import { enterForcedColors, setForcedColors } from '../../../../test/wtr-media.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';

describe('lr-rubric-form contracts', () => {
  it('omits aria-labelledby when label is whitespace-only or bare with-label is set', async () => {
    const whitespace = await fixture<LyraRubricForm>(html`
      <lr-rubric-form label="   " .keys=${[{ key: 'q', label: 'Quality', type: 'score', min: 0, max: 100 }]}></lr-rubric-form>
    `);
    await whitespace.updateComplete;
    const groupA = whitespace.shadowRoot!.querySelector('[part="base"]')!;
    expect(groupA.hasAttribute('aria-labelledby')).to.equal(false);

    const bare = await fixture<LyraRubricForm>(html`
      <lr-rubric-form with-label .keys=${[{ key: 'q', label: 'Quality', type: 'score', min: 0, max: 100 }]}></lr-rubric-form>
    `);
    await bare.updateComplete;
    const groupB = bare.shadowRoot!.querySelector('[part="base"]')!;
    expect(groupB.hasAttribute('aria-labelledby')).to.equal(false);
  });

  it('joins score control accessible labels with localized chartSummarySeparator without double periods', async () => {
    const el = await fixture<LyraRubricForm>(html`
      <lr-rubric-form
        .keys=${[{
          key: 'score',
          label: 'Accuracy',
          type: 'score',
          min: 0,
          max: 100,
          required: true,
          description: 'Rate accuracy carefully.',
        }]}
        .strings=${{ chartSummarySeparator: '。' }}
      ></lr-rubric-form>
    `);
    await el.updateComplete;
    el.reportValidity();
    await el.updateComplete;
    const slider = el.shadowRoot!.querySelector('lr-slider')!;
    const label = slider.getAttribute('aria-label') ?? '';
    expect(label).to.include('。');
    expect(label).to.not.include('..');
    expect(label).to.not.include('.。');
  });

  it('maintains distinct foreground and background contrast on submit button under forced colors', async () => {
    if (!(await enterForcedColors())) return;
    try {
      const el = await fixture<LyraRubricForm>(html`
        <lr-rubric-form
          label="Review"
          .keys=${[{ key: 'q', label: 'Quality', type: 'score', min: 1, max: 5 }]}
        ></lr-rubric-form>
      `);
      await el.updateComplete;
      const submit = el.shadowRoot!.querySelector<HTMLButtonElement>('button[part="submit"]')!;
      const rest = getComputedStyle(submit);
      expect(rest.color).to.not.equal(rest.backgroundColor);

      const rect = submit.getBoundingClientRect();
      await sendMouse({ type: 'move', position: [Math.round(rect.left + rect.width / 2), Math.round(rect.top + rect.height / 2)] });
      const hovered = getComputedStyle(submit);
      expect(hovered.color).to.not.equal(hovered.backgroundColor);

      await sendMouse({ type: 'down' });
      const pressed = getComputedStyle(submit);
      expect(pressed.color).to.not.equal(pressed.backgroundColor);
      await sendMouse({ type: 'up' });
    } finally {
      await resetMouse();
      await setForcedColors('none');
    }
  });

  it('exposes canonical hint and error parts on the aggregate wrappers alongside aggregate aliases', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <style>
          lr-rubric-form::part(hint) { color: rgb(12, 34, 56); }
          lr-rubric-form::part(error) { color: rgb(78, 90, 12); }
        </style>
        <lr-rubric-form
          label="Review"
          hint="Score all criteria"
          error-text="Missing score"
          .keys=${[{ key: 'q', label: 'Quality', type: 'score', min: 1, max: 5 }]}
        ></lr-rubric-form>
      </div>
    `);
    const el = wrapper.querySelector<LyraRubricForm>('lr-rubric-form')!;
    await el.updateComplete;
    const hint = el.shadowRoot!.querySelector<HTMLElement>('[part~="aggregate-hint"]')!;
    const error = el.shadowRoot!.querySelector<HTMLElement>('[part~="aggregate-error"]')!;
    expect(hint.getAttribute('part')!.split(/\s+/)).to.include.members(['hint', 'aggregate-hint', 'form-control-help-text']);
    expect(error.getAttribute('part')!.split(/\s+/)).to.include.members(['error', 'aggregate-error', 'form-control-error']);
    expect(getComputedStyle(hint).color).to.equal('rgb(12, 34, 56)');
    expect(getComputedStyle(error).color).to.equal('rgb(78, 90, 12)');
  });

  it('contains composed focus and blur events raised by internal field controls', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div>
        <lr-rubric-form
          label="Review"
          .keys=${[
            { key: 'score', label: 'Quality', type: 'score', min: 0, max: 100 },
            { key: 'notes', label: 'Notes', type: 'comment' },
          ]}
        ></lr-rubric-form>
        <button id="outside" type="button">Outside</button>
      </div>
    `);
    const el = wrapper.querySelector<LyraRubricForm>('lr-rubric-form')!;
    const outside = wrapper.querySelector<HTMLButtonElement>('#outside')!;
    await el.updateComplete;

    const slider = el.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<boolean> }>('lr-slider')!;
    const textarea = el.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<boolean> }>('lr-textarea')!;
    await Promise.all([slider.updateComplete, textarea.updateComplete]);

    const leaked: string[] = [];
    for (const type of ['focus', 'blur'] as const) {
      el.addEventListener(type, () => leaked.push(`host:${type}`));
      wrapper.addEventListener(type, (event) => {
        if (event.target === el) leaked.push(`ancestor:${type}`);
      });
    }

    slider.focus();
    expect(el.shadowRoot!.activeElement === slider).to.equal(true);
    textarea.focus();
    expect(el.shadowRoot!.activeElement === textarea).to.equal(true);
    outside.focus();

    expect(leaked).to.deep.equal([]);
  });

  it('supports label-display="hidden" and label-placement="start" form-control chrome', async () => {
    const el = await fixture<LyraRubricForm>(html`
      <lr-rubric-form
        style="inline-size: 40rem"
        label="Review"
        hint="Score every criterion"
        error-text="Missing score"
        label-placement="start"
        .keys=${[{ key: 'score', label: 'Quality', type: 'score', min: 0, max: 5 }]}
      ></lr-rubric-form>
    `);
    await el.updateComplete;
    expect(el.labelPlacement).to.equal('start');
    expect(el.getAttribute('label-placement')).to.equal('start');
    const control = el.shadowRoot!.querySelector<HTMLElement>('[part="form-control"]')!;
    expect(getComputedStyle(control).flexDirection).to.equal('row');

    el.labelDisplay = 'hidden';
    await el.updateComplete;
    expect(el.getAttribute('label-display')).to.equal('hidden');
    const label = el.shadowRoot!.querySelector<HTMLElement>('[part~="form-control-label"]')!;
    const box = label.getBoundingClientRect();
    expect(box.width).to.be.at.most(1);
    expect(box.height).to.be.at.most(1);
  });
});
